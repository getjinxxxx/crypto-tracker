import { sendPush } from './webpush.js';

const ALLOWED_ORIGINS = ['https://getjinxxxx.github.io', 'http://localhost:3000'];
const MAX_DELAY_MS = 30 * 60 * 1000;
const MAX_BODY_BYTES = 4096;
const RATE_MAX = 20;            // schedules per subscription
const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 4;
const PUSH_HOST_SUFFIXES = [
  'push.apple.com',
  'fcm.googleapis.com',
  'push.services.mozilla.com',
  'notify.windows.com',
];

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...extra } });

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-FT-Token',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

async function sha256Hex(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const isStr = (v, max, min = 0) => typeof v === 'string' && v.length >= min && v.length <= max;

function validateSubscription(sub) {
  if (!sub || typeof sub !== 'object') return 'subscription required';
  if (!isStr(sub.endpoint, 1000, 10)) return 'bad endpoint';
  let u;
  try { u = new URL(sub.endpoint); } catch { return 'bad endpoint'; }
  if (u.protocol !== 'https:' || u.username || u.password) return 'bad endpoint';
  const host = u.hostname.toLowerCase();
  if (!PUSH_HOST_SUFFIXES.some((s) => host === s || host.endsWith('.' + s))) return 'endpoint host not allowed';
  const k = sub.keys;
  if (!k || !isStr(k.p256dh, 100, 80) || !isStr(k.auth, 40, 16)) return 'bad keys';
  if (!/^[A-Za-z0-9_-]+$/.test(k.p256dh) || !/^[A-Za-z0-9_-]+$/.test(k.auth)) return 'bad keys';
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    let cors = {};
    if (origin) {
      if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: 'origin not allowed' }, 403);
      cors = corsHeaders(origin);
    }
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const reply = (obj, status = 200) => json(obj, status, cors);

    if (url.pathname === '/health' && request.method === 'GET') return reply({ ok: true });

    if (request.method !== 'POST' || (url.pathname !== '/schedule' && url.pathname !== '/cancel')) {
      return reply({ error: 'not found' }, 404);
    }
    if (!env.FT_TOKEN || !safeEqual(request.headers.get('X-FT-Token') || '', env.FT_TOKEN)) {
      return reply({ error: 'unauthorized' }, 401);
    }

    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return reply({ error: 'body too large' }, 413);
    let data;
    try { data = JSON.parse(raw); } catch { return reply({ error: 'invalid json' }, 400); }
    if (!data || typeof data !== 'object') return reply({ error: 'invalid json' }, 400);

    if (url.pathname === '/cancel') {
      if (!isStr(data.id, 64, 64) || !/^[0-9a-f]{64}$/.test(data.id)) return reply({ error: 'bad id' }, 400);
      const stub = env.PUSH.get(env.PUSH.idFromString(data.id));
      await stub.fetch('https://do/cancel', { method: 'POST' });
      return reply({ ok: true });
    }

    // /schedule
    const subErr = validateSubscription(data.subscription);
    if (subErr) return reply({ error: subErr }, 400);
    const now = Date.now();
    if (typeof data.fireAt !== 'number' || !Number.isFinite(data.fireAt)) return reply({ error: 'fireAt must be ms epoch number' }, 400);
    if (data.fireAt > now + MAX_DELAY_MS) return reply({ error: 'fireAt too far (max 30 minutes)' }, 400);
    const fireAt = Math.max(data.fireAt, now);
    if (!isStr(data.title, 100, 1)) return reply({ error: 'bad title' }, 400);
    if (!isStr(data.body, 300)) return reply({ error: 'bad body' }, 400);
    if (data.tag !== undefined && !isStr(data.tag, 64)) return reply({ error: 'bad tag' }, 400);

    const subKey = await sha256Hex(data.subscription.endpoint);
    const limiter = env.LIMITER.get(env.LIMITER.idFromName(subKey));
    const lim = await (await limiter.fetch('https://do/hit', { method: 'POST' })).json();
    if (!lim.ok) return reply({ error: 'rate limited' }, 429);

    const id = env.PUSH.newUniqueId();
    const stub = env.PUSH.get(id);
    await stub.fetch('https://do/init', {
      method: 'POST',
      body: JSON.stringify({
        subscription: { endpoint: data.subscription.endpoint, keys: { p256dh: data.subscription.keys.p256dh, auth: data.subscription.keys.auth } },
        fireAt,
        payload: { title: data.title, body: data.body, tag: data.tag || 'fittrack-rest' },
      }),
    });
    return reply({ id: id.toString(), fireAt });
  },
};

// One Durable Object per scheduled push. The alarm sends the Web Push.
export class PushJob {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/init') {
      const job = await request.json();
      await this.state.storage.put({ job, attempts: 0 });
      await this.state.storage.setAlarm(job.fireAt);
      return new Response('ok');
    }
    if (path === '/cancel') {
      await this.state.storage.deleteAlarm();
      await this.state.storage.deleteAll();
      return new Response('ok');
    }
    return new Response('not found', { status: 404 });
  }

  async alarm() {
    const job = await this.state.storage.get('job');
    if (!job) return;
    const attempts = ((await this.state.storage.get('attempts')) || 0) + 1;
    let retry = false;
    try {
      const res = await sendPush(job.subscription, job.payload, this.env);
      // 404/410: subscription gone. Other 4xx: our request is bad. Don't retry those.
      retry = res.status === 429 || res.status >= 500;
    } catch {
      retry = true;
    }
    if (retry && attempts < MAX_ATTEMPTS) {
      await this.state.storage.put('attempts', attempts);
      await this.state.storage.setAlarm(Date.now() + 2000 * attempts);
      return;
    }
    await this.state.storage.deleteAll();
  }
}

// Per-subscription sliding-window rate limiter.
export class Limiter {
  constructor(state) {
    this.state = state;
  }

  async fetch() {
    const now = Date.now();
    const hits = ((await this.state.storage.get('hits')) || []).filter((t) => now - t < RATE_WINDOW_MS);
    if (hits.length >= RATE_MAX) return Response.json({ ok: false });
    hits.push(now);
    await this.state.storage.put('hits', hits);
    return Response.json({ ok: true });
  }
}

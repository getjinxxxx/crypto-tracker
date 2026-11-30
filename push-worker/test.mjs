// Local logic test: node test.mjs  (mocked Durable Objects + mocked push service fetch)
import assert from 'node:assert/strict';
import { generateKeyPairSync, webcrypto as wc } from 'node:crypto';
import worker, { PushJob, Limiter } from './src/index.js';
import { b64uToBytes, bytesToB64u } from './src/webpush.js';

const subtle = wc.subtle;
const ORIGIN = 'https://getjinxxxx.github.io';

// ---- fake Durable Object namespace
function makeNS(Cls, env) {
  const inst = new Map();
  const get = (key) => {
    if (!inst.has(key)) {
      const data = new Map();
      const state = {
        alarm: null,
        storage: {
          async get(k) { return data.get(k); },
          async put(k, v) { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) data.set(a, b); else data.set(k, v); },
          async deleteAll() { data.clear(); },
          async setAlarm(t) { state.alarm = t; },
          async deleteAlarm() { state.alarm = null; },
        },
      };
      inst.set(key, { state, obj: new Cls(state, env) });
    }
    return inst.get(key);
  };
  return {
    inst,
    newUniqueId: () => { const h = Buffer.from(wc.getRandomValues(new Uint8Array(32))).toString('hex'); return { toString: () => h }; },
    idFromString: (s) => ({ toString: () => s }),
    idFromName: (n) => ({ toString: () => n }),
    get: (id) => ({ fetch: (url, init) => get(id.toString()).obj.fetch(new Request(url, init)) }),
    _get: get,
  };
}

// ---- keys
const vapid = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const vj = vapid.publicKey.export({ format: 'jwk' });
const vpub = bytesToB64u(Buffer.concat([Buffer.from([4]), Buffer.from(vj.x, 'base64url'), Buffer.from(vj.y, 'base64url')]));
const env = { FT_TOKEN: 'tok123', VAPID_PUBLIC_KEY: vpub, VAPID_PRIVATE_KEY: vapid.privateKey.export({ format: 'jwk' }).d, VAPID_SUBJECT: 'mailto:test@example.com' };
env.PUSH = makeNS(PushJob, env);
env.LIMITER = makeNS(Limiter, env);

const uaKeys = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const uaPub = new Uint8Array(await subtle.exportKey('raw', uaKeys.publicKey));
const authSecret = wc.getRandomValues(new Uint8Array(16));
const sub = { endpoint: 'https://web.push.apple.com/fake-endpoint-1', keys: { p256dh: bytesToB64u(uaPub), auth: bytesToB64u(authSecret) } };

// ---- mock push service
const pushCalls = [];
let pushStatus = 201;
globalThis.fetch = async (url, init) => { pushCalls.push({ url, init }); return new Response(null, { status: pushStatus }); };

const call = (path, { method = 'POST', body, token = 'tok123', origin = ORIGIN } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['X-FT-Token'] = token;
  if (origin) headers.Origin = origin;
  return worker.fetch(new Request('https://w.example' + path, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
};
const good = () => ({ subscription: sub, fireAt: Date.now() + 60000, title: 'Rest over', body: 'Next set', tag: 'rest' });
let n = 0;
const t = async (name, fn) => { await fn(); console.log('ok -', name); n++; };

await t('health + CORS', async () => {
  const r = await call('/health', { method: 'GET', token: null });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  const l = await call('/health', { method: 'GET', token: null, origin: 'http://localhost:3000' });
  assert.equal(l.headers.get('Access-Control-Allow-Origin'), 'http://localhost:3000');
  const bad = await call('/health', { method: 'GET', token: null, origin: 'https://evil.example' });
  assert.equal(bad.status, 403);
  const pre = await call('/schedule', { method: 'OPTIONS', token: null });
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('Access-Control-Allow-Headers'), /X-FT-Token/);
});

await t('auth enforced', async () => {
  assert.equal((await call('/schedule', { body: good(), token: null })).status, 401);
  assert.equal((await call('/schedule', { body: good(), token: 'wrong' })).status, 401);
  assert.equal((await call('/cancel', { body: { id: 'a'.repeat(64) }, token: 'wrong' })).status, 401);
});

await t('validation: delay cap, sizes, endpoint host, json', async () => {
  const far = { ...good(), fireAt: Date.now() + 31 * 60000 };
  assert.equal((await call('/schedule', { body: far })).status, 400);
  assert.equal((await call('/schedule', { body: { ...good(), title: 'x'.repeat(101) } })).status, 400);
  assert.equal((await call('/schedule', { body: { ...good(), body: 'x'.repeat(301) } })).status, 400);
  assert.equal((await call('/schedule', { body: { ...good(), tag: 'x'.repeat(65) } })).status, 400);
  assert.equal((await call('/schedule', { body: { ...good(), fireAt: 'soon' } })).status, 400);
  assert.equal((await call('/schedule', { body: { ...good(), subscription: { ...sub, endpoint: 'https://evil.example/x' } } })).status, 400);
  assert.equal((await call('/schedule', { body: { ...good(), subscription: { ...sub, endpoint: 'http://web.push.apple.com/x' } } })).status, 400);
  assert.equal((await call('/schedule', { body: { ...good(), subscription: { endpoint: sub.endpoint } } })).status, 400);
  assert.equal((await call('/schedule', { body: 'x'.repeat(5000) })).status, 413);
  assert.equal((await call('/schedule', { body: '{nope' })).status, 400);
  assert.equal((await call('/cancel', { body: { id: 'zz' } })).status, 400);
  assert.equal(pushCalls.length, 0);
});

await t('schedule stores job + alarm; alarm sends decryptable VAPID push', async () => {
  const fireAt = Date.now() + 90000;
  const r = await call('/schedule', { body: { ...good(), fireAt } });
  assert.equal(r.status, 200);
  const { id } = await r.json();
  assert.match(id, /^[0-9a-f]{64}$/);
  const { state, obj } = env.PUSH._get(id);
  assert.equal(state.alarm, fireAt);
  assert.equal(pushCalls.length, 0);
  await obj.alarm();
  assert.equal(pushCalls.length, 1);
  const { url, init } = pushCalls[0];
  assert.equal(url, sub.endpoint);
  assert.equal(init.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(init.headers.Urgency, 'high');
  assert.ok(Number(init.headers.TTL) > 0);

  // VAPID header + signature
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(init.headers.Authorization);
  assert.ok(m);
  assert.equal(m[4], vpub);
  const claims = JSON.parse(Buffer.from(m[2], 'base64url').toString());
  assert.equal(claims.aud, 'https://web.push.apple.com');
  assert.equal(claims.sub, env.VAPID_SUBJECT);
  assert.ok(claims.exp > Date.now() / 1000 && claims.exp <= Date.now() / 1000 + 24 * 3600);
  const vkey = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: vj.x, y: vj.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vkey, Buffer.from(m[3], 'base64url'), Buffer.from(m[1] + '.' + m[2])));

  // RFC 8291 decrypt with the subscription private key
  const body = new Uint8Array(init.body);
  const salt = body.slice(0, 16);
  assert.equal(new DataView(body.buffer, body.byteOffset).getUint32(16), 4096);
  const idlen = body[20];
  assert.equal(idlen, 65);
  const asPub = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const asKey = await subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: asKey }, uaKeys.privateKey, 256));
  const hk = async (s, ikm, info, len) => new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), len * 8));
  const te = new TextEncoder();
  const prk = await hk(authSecret, ecdh, Buffer.concat([te.encode('WebPush: info\0'), uaPub, asPub]), 32);
  const cek = await hk(salt, prk, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, prk, te.encode('Content-Encoding: nonce\0'), 12);
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), cipher));
  assert.equal(plain[plain.length - 1], 2);
  assert.deepEqual(JSON.parse(Buffer.from(plain.slice(0, -1)).toString()), { title: 'Rest over', body: 'Next set', tag: 'rest' });
  // job cleaned up after success
  assert.equal(await state.storage.get('job'), undefined);
});

await t('cancel prevents firing', async () => {
  pushCalls.length = 0;
  const { id } = await (await call('/schedule', { body: good() })).json();
  const { state, obj } = env.PUSH._get(id);
  assert.ok(state.alarm);
  assert.equal((await call('/cancel', { body: { id } })).status, 200);
  assert.equal(state.alarm, null);
  await obj.alarm(); // even if the alarm somehow ran, nothing is sent
  assert.equal(pushCalls.length, 0);
});

await t('retry on 5xx, drop on 410', async () => {
  pushCalls.length = 0;
  pushStatus = 503;
  const { id } = await (await call('/schedule', { body: good() })).json();
  const { state, obj } = env.PUSH._get(id);
  await obj.alarm();
  assert.ok(state.alarm > Date.now());
  assert.ok(await state.storage.get('job'));
  pushStatus = 410;
  await obj.alarm();
  assert.equal(pushCalls.length, 2);
  assert.equal(await state.storage.get('job'), undefined);
  pushStatus = 201;
});

await t('rate limit per subscription', async () => {
  const other = { ...sub, endpoint: 'https://web.push.apple.com/fake-endpoint-2' };
  let limited = 0;
  for (let i = 0; i < 25; i++) {
    const r = await call('/schedule', { body: { ...good(), subscription: other } });
    if (r.status === 429) limited++;
  }
  assert.equal(limited, 5);
  // a different subscription is unaffected
  const third = { ...sub, endpoint: 'https://web.push.apple.com/fake-endpoint-3' };
  assert.equal((await call('/schedule', { body: { ...good(), subscription: third } })).status, 200);
});

console.log(`\nall ${n} test groups passed`);

# FitTrack push worker

A small Cloudflare Worker that sends the FitTrack rest-timer alert as a real Web Push at the scheduled time. iOS suspends the Home Screen web app when it is locked or minimized, so the in-page timer cannot fire. A push sent from this server still reaches the iPhone and mirrors to the Apple Watch.

Free plan is enough (SQLite-backed Durable Objects).

## API

All POST endpoints need header `X-FT-Token: <FT_TOKEN>`. CORS allows only `https://getjinxxxx.github.io` and `http://localhost:3000`.

| Endpoint | Body | Result |
|---|---|---|
| `GET /health` | none | `{ok:true}` |
| `POST /schedule` | `{subscription, fireAt (ms epoch), title, body, tag}` | `{id, fireAt}` |
| `POST /cancel` | `{id}` | `{ok:true}` |

Limits: `fireAt` at most 30 minutes ahead, title up to 100 chars, body up to 300, tag up to 64, request body up to 4 KB, 20 schedules per subscription per 10 minutes. Push endpoints are limited to Apple, Google FCM, Mozilla and Windows push hosts.

## Deploy (Windows, first time)

The AI agent cannot create your Cloudflare account or log in for you. You do steps 1 to 3 yourself.

1. Create a free account at https://dash.cloudflare.com/sign-up and verify your email. No card is needed.
2. Install Node.js LTS from https://nodejs.org (accept defaults). Open a new PowerShell window and check `node -v`.
3. Log in to Cloudflare. A browser opens, click Allow:
   ```powershell
   cd "D:\Crypto Tracker\push-worker"
   npx wrangler login
   ```
4. Generate the VAPID keys:
   ```powershell
   node gen-vapid.mjs
   ```
   Keep this window open. It prints `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. Do not save them in the repo.
5. Make up a long random token (for example 32+ random characters). This is `FT_TOKEN`.
6. Store the secrets. Each command asks you to paste the value:
   ```powershell
   npx wrangler secret put VAPID_PUBLIC_KEY
   npx wrangler secret put VAPID_PRIVATE_KEY
   npx wrangler secret put VAPID_SUBJECT      # e.g. mailto:you@example.com
   npx wrangler secret put FT_TOKEN
   ```
   If wrangler asks to create the Worker on the first `secret put`, answer yes.
7. Deploy:
   ```powershell
   npx wrangler deploy
   ```
   It prints a URL like `https://fittrack-push.<your-subdomain>.workers.dev`.
8. Check it: open `<worker url>/health` in a browser. You should see `{"ok":true}`.
9. In FitTrack on the iPhone: Settings, enter the worker URL, the `FT_TOKEN` and the `VAPID_PUBLIC_KEY`. Then turn on push and allow notifications.
10. Test: start a short rest timer (for example 15 seconds), lock the phone, and wait. The alert should arrive on time on the phone and the watch.

## Local checks

```powershell
node test.mjs
```
Runs the logic against mocked Durable Objects and a fake push service. It decrypts the push with the subscription key to check RFC 8291 encryption. For local runs with `npx wrangler dev`, put the four secrets in `.dev.vars` (already git-ignored).

## Security

- Never commit `.dev.vars`, the private key or the token. They are in `.gitignore`.
- The token lives in the FitTrack settings on your phone, so treat it as a low-value shared secret. Rotating it: `npx wrangler secret put FT_TOKEN`, then update FitTrack Settings.

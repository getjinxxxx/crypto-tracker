// Generates a VAPID key pair (P-256). Run: node gen-vapid.mjs
// Prints values to the terminal only. Never commit them.
import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pub = publicKey.export({ format: 'jwk' });
const priv = privateKey.export({ format: 'jwk' });
const b64u = (s) => s; // JWK values are already base64url
const x = Buffer.from(pub.x, 'base64url');
const y = Buffer.from(pub.y, 'base64url');
const publicKeyB64u = Buffer.concat([Buffer.from([4]), x, y]).toString('base64url');

console.log('VAPID_PUBLIC_KEY=' + publicKeyB64u);
console.log('VAPID_PRIVATE_KEY=' + b64u(priv.d));
console.log('\nPublic key goes into FitTrack Settings and `wrangler secret put VAPID_PUBLIC_KEY`.');
console.log('Keep the private key secret. Do not commit it.');

/* Verify Firebase ID tokens at the Worker boundary; never trust client-sent UID. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { webcrypto } from 'node:crypto';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(root, 'worker/cms.js')).href)).default;
const { subtle } = webcrypto, enc = new TextEncoder(), projectId = 'ssochuz-userdata', kid = 'firebase-test-kid';
const b64 = (x) => Buffer.from(x instanceof ArrayBuffer ? new Uint8Array(x) : x).toString('base64url');
const kp = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256' }, true, ['sign','verify']);
const pub = await subtle.exportKey('jwk', kp.publicKey);
const oldFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  assert.ok(String(url).includes('securetoken@system.gserviceaccount.com'), 'only Firebase JWKS fetch allowed');
  return new Response(JSON.stringify({ keys: [{ ...pub, kid, alg: 'RS256' }] }), { status: 200 });
};
const now = Math.floor(Date.now()/1000);
async function token(extra = {}, key = kp.privateKey) {
  const head = b64(enc.encode(JSON.stringify({ alg:'RS256', typ:'JWT', kid })));
  const payload = b64(enc.encode(JSON.stringify({ iss:'https://securetoken.google.com/'+projectId, aud:projectId, sub:'firebase-user-123', iat:now-20, exp:now+3600, auth_time:now-30, email:'reader@example.com', name:'Reader', ...extra })));
  const data = head+'.'+payload;
  return data+'.'+b64(await subtle.sign({ name:'RSASSA-PKCS1-v1_5' }, key, enc.encode(data)));
}
const env = { SESSION_SECRET:'test-session-secret-long-enough', FIREBASE_PROJECT_ID:projectId, ADMIN_EMAILS:'admin@example.com' };
async function call(idToken, overrides={}) {
  const r = await worker.fetch(new Request('https://worker.test/api/auth/firebase', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({idToken}) }), { ...env, ...overrides }, { waitUntil(){} });
  return { status:r.status, body:await r.json() };
}
let r = await call(await token());
assert.equal(r.status,200); assert.equal(r.body.user.uid,'firebase-user-123'); assert.ok(r.body.token);
assert.equal(r.body.user.provider,'firebase');
r = await call(await token({ aud:'wrong-project' })); assert.equal(r.status,401);
r = await call(await token({ exp:now-10 })); assert.equal(r.status,401);
r = await call(await token({ auth_time:undefined })); assert.equal(r.status,401);
r = await call(await token(), { FIREBASE_PROJECT_ID:'another-project' }); assert.equal(r.status,401);
r = await call(await token(), { SESSION_SECRET:'' }); assert.equal(r.status,503);
const kvRows = new Map([['uidmap', { ready:false, map:{}, byEmail:{}, missing:[{uid:'supabase-old-123',email:'reader@example.com',name:'Reader'}] }]]);
const fakeKV = { get: async (key) => kvRows.get(key) || null, put: async (key, value) => kvRows.set(key, JSON.parse(value)) };
r = await call(await token({ email_verified:true }), { CZ_KV:fakeKV });
assert.equal(r.status,200);
assert.equal(kvRows.get('uidmap').map['supabase-old-123'].uid,'firebase-user-123', 'verified Firebase email should populate the legacy UID map');
const kvUnverified = new Map([['uidmap', { ready:false, map:{}, missing:[{uid:'old-unverified',email:'reader@example.com'}] }]]);
const kvNoLearn = { get: async (key) => kvUnverified.get(key) || null, put: async (key, value) => kvUnverified.set(key, JSON.parse(value)) };
await call(await token({ email_verified:false }), { CZ_KV:kvNoLearn });
assert.equal(kvUnverified.get('uidmap').map['old-unverified'],undefined, 'unverified email must not map accounts');
console.log('ĐẠT: Firebase ID token ký RS256, kiểm project/hạn/auth_time, cấp Worker session; từ chối token giả và thiếu cấu hình.');
globalThis.fetch = oldFetch;

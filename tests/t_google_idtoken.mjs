/* ============================================================================
   ĐĂNG NHẬP GOOGLE TRỰC TIẾP — KIỂM `id_token` CHO ĐÚNG (03/12/2026)
   ----------------------------------------------------------------------------
   Đây là đường đăng nhập sẽ thay Supabase Auth khi rời Supabase, mà TRƯỚC BÀI
   NÀY không có phép kiểm nào chạm tới `verifyGoogleIdToken`. Bài khoá phần dễ
   sai nhất — những gì phải bị TỪ CHỐI:

     1. chữ ký sai (ký bằng khoá khác)              → từ chối
     2. `aud` không khớp GOOGLE_CLIENT_ID           → từ chối
     3. `iss` lạ                                     → từ chối
     4. hết hạn (`exp` quá khứ)                      → từ chối
     5. **KHÔNG có `exp`** — lỗ cũ: `if (payload.exp && …)` bỏ qua kiểm hạn
        ⇒ token dựng tay sống vĩnh viễn              → từ chối
     6. `iat` ở tương lai > 5 phút                   → từ chối
     7. thiếu `sub` (khoá uid gắn bình luận/phiếu)    → từ chối
     8. `email_verified: false`                      → từ chối
     9. token hợp lệ                                 → NHẬN, và uid = sub

   Cách làm: ký JWT thật bằng RS256 với khoá sinh tại chỗ, còn `googlePubKey`
   thì tráo bằng bộ khoá giả — nhưng `verifyGoogleIdToken` không export, nên
   bài này gọi qua ĐÚNG cửa công khai `POST /api/auth/google`, và tráo
   `globalThis.fetch` để trả JWKS của mình cho `www.googleapis.com`.

   Chạy: node tests/t_google_idtoken.mjs
   ========================================================================== */
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { webcrypto } from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;
const { subtle } = webcrypto;

const CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
const KID = 'test-kid-1';
const enc = new TextEncoder();
const b64u = (buf) => Buffer.from(buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf)
  .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encJson = (o) => enc.encode(JSON.stringify(o));

const kp = await subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true, ['sign', 'verify'],
);
const other = await subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true, ['sign', 'verify'],
);
const jwk = await subtle.exportKey('jwk', kp.publicKey);
const JWKS = { keys: [{ kty: 'RSA', kid: KID, n: jwk.n, e: jwk.e, alg: 'RS256' }] };

async function makeToken(payload, opt = {}) {
  const header = { alg: 'RS256', typ: 'JWT', kid: opt.kid === undefined ? KID : opt.kid };
  const data = b64u(encJson(header)) + '.' + b64u(encJson(payload));
  const sig = await subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, (opt.key || kp).privateKey, enc.encode(data));
  return data + '.' + b64u(sig);
}
const now = () => Math.floor(Date.now() / 1000);
const goodPayload = (extra = {}) => Object.assign({
  iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: 'google-sub-12345',
  email: 'a@b.c', email_verified: true, name: 'Người Thử',
  iat: now() - 30, exp: now() + 3600,
}, extra);

/* ---- giả lập mạng: JWKS của Google + chặn mọi thứ khác ---- */
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, init) => {
  const url = String(u);
  if (url.startsWith('https://www.googleapis.com/oauth2/v3/certs')) {
    return new Response(JSON.stringify(JWKS), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  throw new Error('bài kiểm không được gọi mạng ra ngoài: ' + url);
};

/* ---- KV giả tối thiểu cho luồng đăng nhập ---- */
class FakeKV {
  constructor() { this.m = new Map(); this.puts = []; }
  async get(k, o) { const v = this.m.get(k); if (!v) return null; return o && o.type === 'json' ? JSON.parse(v.value) : v.value; }
  async getWithMetadata(k) { const v = this.m.get(k); return v ? { value: v.value, metadata: v.metadata } : { value: null, metadata: null }; }
  async put(k, v, o) { this.puts.push(k); this.m.set(k, { value: String(v), metadata: o && o.metadata }); }
  async delete(k) { this.m.delete(k); }
  async list() { return { keys: [], list_complete: true }; }
}
const mkEnv = () => ({ CZ_KV: new FakeKV(), SESSION_SECRET: 'secret-thu-nghiem', GOOGLE_CLIENT_ID: CLIENT_ID, ADMIN_KEY: 'k' });
const call = (env, token) => worker.fetch(new Request('https://chuseoz-cms/api/auth/google', {
  method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7' },
  body: JSON.stringify({ credential: token }),
}), env, { waitUntil() {} });

async function expectReject(label, token, env) {
  const r = await call(env || mkEnv(), token);
  const j = await r.json().catch(() => ({}));
  assert.ok(!(r.status === 200 && j.ok), label + ' — PHẢI bị từ chối, nhưng nhận (status ' + r.status + ', body ' + JSON.stringify(j).slice(0, 120) + ')');
  return j;
}
async function expectAccept(label, token, env) {
  const r = await call(env || mkEnv(), token);
  const j = await r.json().catch(() => ({}));
  assert.ok(r.status === 200 && j.ok, label + ' — phải đăng nhập được, nhưng: status ' + r.status + ' ' + JSON.stringify(j).slice(0, 160));
  return j;
}

/* ── 1..8: phải bị từ chối ─────────────────────────────────────────────── */
await expectReject('chữ ký sai (khoá khác)', await makeToken(goodPayload(), { key: other }));
await expectReject('aud không khớp', await makeToken(goodPayload({ aud: 'ke-khac.apps.googleusercontent.com' })));
await expectReject('iss lạ', await makeToken(goodPayload({ iss: 'https://evil.example.com' })));
await expectReject('đã hết hạn', await makeToken(goodPayload({ exp: now() - 60 })));
await expectReject('KHÔNG có exp (lỗ cũ cho qua)', await makeToken(goodPayload({ exp: undefined })));
await expectReject('exp không phải số', await makeToken(goodPayload({ exp: 'mai' })));
await expectReject('iat ở tương lai', await makeToken(goodPayload({ iat: now() + 3600 })));
await expectReject('thiếu sub', await makeToken(goodPayload({ sub: undefined })));
await expectReject('email chưa xác thực', await makeToken(goodPayload({ email_verified: false })));
await expectReject('kid lạ (không có trong JWKS)', await makeToken(goodPayload(), { kid: 'khong-co' }));

/* env thiếu GOOGLE_CLIENT_ID ⇒ không được nhận ai */
{
  const env = mkEnv(); delete env.GOOGLE_CLIENT_ID;
  const r = await call(env, await makeToken(goodPayload()));
  assert.ok(r.status !== 200, 'thiếu GOOGLE_CLIENT_ID thì phải từ chối (status ' + r.status + ')');
}

/* ── 9: token hợp lệ ⇒ NHẬN, uid = sub ─────────────────────────────────── */
{
  const env = mkEnv();
  const j = await expectAccept('token hợp lệ', await makeToken(goodPayload()), env);
  assert.equal(j.user && j.user.uid, 'google-sub-12345',
    'uid PHẢI bằng `sub` của Google — đó là khoá gắn bình luận/phiếu/thông báo cũ, đổi là mồ côi hết (thực tế: ' + (j.user && j.user.uid) + ')');
  assert.ok(j.token, 'phải cấp session token của Worker');
  assert.equal(j.user.provider, 'google');
}

/* ── 10: session của Worker dùng lại được (không bắt đăng nhập lại) ────── */
{
  const env = mkEnv();
  const j = await expectAccept('lấy session', await makeToken(goodPayload()), env);
  const r = await worker.fetch(new Request('https://chuseoz-cms/api/auth/me', {
    headers: { authorization: 'Bearer ' + j.token },
  }), env, { waitUntil() {} });
  const me = await r.json().catch(() => ({}));
  assert.ok(r.status === 200 && me.ok, 'session vừa cấp phải dùng được cho /api/auth/me (status ' + r.status + ')');
  assert.equal(me.user && me.user.uid, 'google-sub-12345', 'uid trong session phải giữ nguyên');
}

globalThis.fetch = realFetch;
console.log('ĐẠT: id_token Google được kiểm đủ 9 điều kiện (chữ ký/aud/iss/hạn/exp bắt buộc/iat/sub/email), token hợp lệ cho uid = sub và session dùng lại được.');

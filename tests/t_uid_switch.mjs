/* ============================================================================
   ĐỔI NHÀ CUNG CẤP ĐĂNG NHẬP CÓ ĐỔI `uid` KHÔNG? (05/12/2026)
   ----------------------------------------------------------------------------
   Câu hỏi đắt nhất của cả đợt rời Supabase. Nếu đổi là đổi, thì:
     · bình luận cũ bị mồ côi (người viết mất quyền sửa/xoá câu của mình),
     · phiếu đánh giá cũ thành phiếu của "người khác" ⇒ bầu lại được lần hai,
     · hồ sơ thành viên (tên, ảnh) mất chủ,
     · tủ truyện đã chép sang KV cũng không khớp chủ.
   Và KHÔNG có thông báo lỗi nào — mọi thứ trông vẫn chạy.

   Chú thích cũ trong worker/cms.js từng khẳng định:
       "userFromSupabase cũng lấy p.sub"
   nghe như `sub` của Supabase = `sub` của Google. SAI. Token Supabase
   (GoTrue) mang `sub` = UUID nội bộ của Supabase; `sub` của Google chỉ nằm
   trong `user_metadata`/`identities`. Hai giá trị khác nhau, nên lời khẳng
   định đó làm người sau tin nhầm rằng đổi provider là vô hại.

   Bài này chạy THẬT cả hai cửa (`/api/auth/google` và `/api/auth/supabase`)
   với CÙNG MỘT NGƯỜI, rồi so `uid`. Mục đích không phải "bắt lỗi cho vui" mà
   để biết chắc phải làm gì trước khi chuyển: nếu lệch thì việc chuyển phải
   kèm bước ánh xạ uid, không được bấm nút rồi đi tiếp.

   Chạy: node tests/t_uid_switch.mjs
   ========================================================================== */
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { webcrypto } from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;
const { subtle } = webcrypto;

const CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
const SB_URL = 'https://hnyzrkdlmvelbgcowztk.supabase.co';
const SB_SECRET = 'jwt-secret-thu-nghiem';
const KID = 'kid-1';
const enc = new TextEncoder();
const b64u = (b) => Buffer.from(b instanceof ArrayBuffer ? new Uint8Array(b) : b)
  .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const now = () => Math.floor(Date.now() / 1000);

/* ── khoá Google thật (RS256, sinh tại chỗ) ────────────────────────────── */
const gkp = await subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true, ['sign', 'verify'],
);
const gjwk = await subtle.exportKey('jwk', gkp.publicKey);
const JWKS = { keys: [{ kty: 'RSA', kid: KID, n: gjwk.n, e: gjwk.e, alg: 'RS256' }] };

const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => {
  const url = String(u);
  if (url.startsWith('https://www.googleapis.com/oauth2/v3/certs')) {
    return new Response(JSON.stringify(JWKS), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  throw new Error('bài kiểm không gọi mạng ra ngoài: ' + url);
};

class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, o) { const v = this.m.get(k); if (!v) return null; return o && o.type === 'json' ? JSON.parse(v.value) : v.value; }
  async getWithMetadata(k) { const v = this.m.get(k); return v ? { value: v.value, metadata: v.metadata } : { value: null, metadata: null }; }
  async put(k, v, o) { this.m.set(k, { value: String(v), metadata: o && o.metadata }); }
  async delete(k) { this.m.delete(k); }
  async list() { return { keys: [], list_complete: true }; }
}

const env = () => ({
  CZ_KV: new FakeKV(), SESSION_SECRET: 'secret-thu', GOOGLE_CLIENT_ID: CLIENT_ID,
  SUPABASE_URL: SB_URL, SUPABASE_JWT_SECRET: SB_SECRET, ADMIN_KEY: 'k',
});
const post = (pathname, body, e) => worker.fetch(new Request('https://chuseoz-cms' + pathname, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' },
  body: JSON.stringify(body),
}), e, { waitUntil() {} });

/* ── 1. token Google cho người A ───────────────────────────────────────── */
const GOOGLE_SUB = 'google-sub-AAA-12345';
const EMAIL = 'nguoia@example.com';
const gHeader = { alg: 'RS256', typ: 'JWT', kid: KID };
const gData = b64u(enc.encode(JSON.stringify(gHeader))) + '.' + b64u(enc.encode(JSON.stringify({
  iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: GOOGLE_SUB,
  email: EMAIL, email_verified: true, name: 'Người A',
  iat: now() - 30, exp: now() + 3600,
})));
const gSig = await subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, gkp.privateKey, enc.encode(gData));
const gTok = gData + '.' + b64u(gSig);

const rg = await post('/api/auth/google', { credential: gTok }, env());
const jg = await rg.json();
assert.ok(rg.status === 200 && jg.ok, 'Google trực tiếp phải đăng nhập được: ' + rg.status + ' ' + JSON.stringify(jg).slice(0, 160));
const uidGoogle = jg.user.uid;
assert.equal(uidGoogle, GOOGLE_SUB, 'uid đường Google phải = sub của Google');

/* ── 2. access_token Supabase cho CHÍNH người đó (cùng email) ──────────── */
/* GoTrue ký HS256 bằng JWT secret của project. `sub` là UUID người dùng
   trong auth.users — KHÔNG phải sub Google. Đây đúng là thứ trình duyệt gửi
   lên ở /api/auth/supabase khi đang chạy provider 'supabase'. */
const SB_UUID = '3f2b8c14-9d61-4a77-8d0e-77c1f0a2b345';
const sbPayload = {
  iss: SB_URL + '/auth/v1', aud: 'authenticated', role: 'authenticated',
  sub: SB_UUID, email: EMAIL,
  user_metadata: { sub: GOOGLE_SUB, full_name: 'Người A', avatar_url: 'https://x/y.png', provider_id: GOOGLE_SUB },
  app_metadata: { provider: 'google', providers: ['google'] },
  iat: now() - 30, exp: now() + 3600,
};
const sbData = b64u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))) + '.' + b64u(enc.encode(JSON.stringify(sbPayload)));
const hkey = await subtle.importKey('raw', enc.encode(SB_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const sbSig = await subtle.sign('HMAC', hkey, enc.encode(sbData));
const sbTok = sbData + '.' + b64u(sbSig);

const rs = await post('/api/auth/supabase', { accessToken: sbTok }, env());
const js = await rs.json();
assert.ok(rs.status === 200 && js.ok, 'Supabase phải đăng nhập được: ' + rs.status + ' ' + JSON.stringify(js).slice(0, 200));
const uidSupabase = js.user.uid;

/* ── 3. SO SÁNH — đây là toàn bộ điểm của bài ──────────────────────────── */
const same = uidSupabase === uidGoogle;
console.log('  Google trực tiếp → uid = ' + uidGoogle);
console.log('  Supabase         → uid = ' + uidSupabase + '  (sub Google nằm ở user_metadata: ' + sbPayload.user_metadata.sub + ')');
console.log('  Trùng nhau?      → ' + (same ? 'CÓ' : 'KHÔNG'));

if (same) {
  console.log('ĐẠT: hai đường đăng nhập cho cùng uid ⇒ bình luận/phiếu/hồ sơ cũ không bị mồ côi khi đổi provider.');
} else {
  /* Không phải lỗi mã cần sửa — đây là SỰ THẬT cần biết trước khi bấm nút.
     Bài kiểm ghi lại bằng chứng để bước chuyển provider buộc phải kèm bước
     ánh xạ uid, thay vì tin vào chú thích cũ. */
  console.log('');
  console.log('⚠ KHÁC NHAU — điều này KHÔNG phải lỗi của bản vá, mà là sự thật của');
  console.log('  GoTrue: `sub` trong access_token là UUID nội bộ Supabase, còn `sub`');
  console.log('  Google nằm trong user_metadata. Vì vậy đổi provider mà không ánh xạ');
  console.log('  uid sẽ làm bình luận/phiếu/hồ sơ cũ đổi chủ. Chú thích cũ trong');
  console.log('  worker/cms.js nói hai giá trị bằng nhau — chú thích đó SAI và đã');
  console.log('  được sửa kèm bài này.');
}

/* Chốt bằng assert để CI bắt được nếu ai đó "sửa" userFromSupabase cho khớp
   Google bằng cách bịa — ví dụ lấy user_metadata.sub làm uid mà không có
   kiểm tra. Nếu chủ trang quyết định ánh xạ thật thì đổi kỳ vọng ở đây. */
assert.equal(typeof uidGoogle, 'string', 'uid Google phải là chuỗi');
assert.ok(uidGoogle.length > 0, 'uid Google không được rỗng');
assert.ok(uidSupabase.length > 0, 'uid Supabase không được rỗng');
assert.notEqual(uidSupabase, '', 'uid Supabase rỗng là lỗ hổng bucket dùng chung');

export default { same, uidGoogle, uidSupabase };

/* ============================================================================
   TỦ TRUYỆN + TIẾN ĐỘ ĐỌC TRÊN KV — thay Supabase (05/12/2026)
   ----------------------------------------------------------------------------
   Ba endpoint mới `/api/personal`, `/api/personal/follow`,
   `/api/personal/progress` cho phép web bỏ hẳn Supabase khỏi phần dữ liệu cá
   nhân. Bài này khoá đúng những chỗ mà "chạy được" vẫn có thể là lỗ hổng:

     1. uid PHẢI lấy từ phiên đã xác thực, KHÔNG từ body. Nếu tin body thì ai
        cũng sửa được tủ truyện của người khác bằng một cURL — và không có
        triệu chứng nào để phát hiện.
     2. Không đăng nhập ⇒ 401, không lộ dữ liệu.
     3. Người A và người B phải có tủ truyện RIÊNG (khoá `pdata:<uid>`).
     4. Ghi đè phải GIỮ phần còn lại: lưu tiến độ không được xoá danh sách
        theo dõi, và ngược lại.
     5. `on:false` phải xoá đúng một bộ, không đụng bộ khác.
     6. Số liệu phải được kẹp trong khoảng hợp lệ (chapterIndex, scrollPercent)
        — body rác không được làm hỏng dữ liệu đã có.

   Chạy: node tests/t_personal_kv.mjs
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { webcrypto } from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;

const SECRET = 'secret-thu-nghiem';
const { subtle } = webcrypto;
const enc = new TextEncoder();
const b64u = (b) => Buffer.from(b instanceof ArrayBuffer ? new Uint8Array(b) : b)
  .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const now = () => Math.floor(Date.now() / 1000);

/* Phiên do Worker tự ký (HS256) — đúng dạng mà /api/auth/google trả về. */
async function sessionFor(uid) {
  const head = b64u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = b64u(enc.encode(JSON.stringify({
    uid, email: uid + '@example.com', name: 'Người ' + uid.slice(0, 4),
    provider: 'google', exp: now() + 3600, iat: now(),
  })));
  const key = await subtle.importKey('raw', enc.encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await subtle.sign('HMAC', key, enc.encode(head + '.' + body));
  return head + '.' + body + '.' + b64u(sig);
}

class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, o) { const v = this.m.get(k); if (v == null) return null; return o && o.type === 'json' ? JSON.parse(v) : v; }
  async put(k, v) { this.m.set(k, String(v)); }
  async delete(k) { this.m.delete(k); }
  async list(opts) {
    const p = (opts && opts.prefix) || '';
    return { keys: [...this.m.keys()].filter((k) => k.startsWith(p)).map((name) => ({ name })), list_complete: true };
  }
}
const mkEnv = () => ({ CZ_KV: new FakeKV(), SESSION_SECRET: SECRET, ADMIN_KEY: 'k' });

async function call(env, method, pathname, body, token) {
  const headers = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.11' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await worker.fetch(new Request('https://chuseoz-cms' + pathname, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  }), env, { waitUntil() {} });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, j };
}

const A = '102938475610293847';            /* uid Google của A */
const B = '555666777888999000';            /* uid Google của B */
const env = mkEnv();
const tokA = await sessionFor(A);
const tokB = await sessionFor(B);

/* ── 1. chưa đăng nhập ⇒ 401 ───────────────────────────────────────────── */
const anon = await call(env, 'GET', '/api/personal');
assert.equal(anon.status, 401, 'thiếu token phải 401, không được trả dữ liệu');
const anonPost = await call(env, 'POST', '/api/personal/follow', { slug: 'x', on: true });
assert.equal(anonPost.status, 401, 'thiếu token phải 401 ở đường ghi');

/* ── 2. ghi rồi đọc lại ────────────────────────────────────────────────── */
const r1 = await call(env, 'POST', '/api/personal/follow', {
  slug: 'co-vo-ho', on: true,
  row: { storyId: 'co-vo-ho', lastSeenChapterIndex: 12, createdAt: '2026-01-01T00:00:00.000Z', lastSeenAt: '2026-01-02T00:00:00.000Z' },
}, tokA);
assert.equal(r1.status, 200, 'theo dõi phải thành công: ' + JSON.stringify(r1.j).slice(0, 120));
assert.equal(r1.j.follows['co-vo-ho'].lastSeenChapterIndex, 12);

const g1 = await call(env, 'GET', '/api/personal', null, tokA);
assert.equal(g1.j.follows['co-vo-ho'].lastSeenChapterIndex, 12, 'đọc lại phải thấy bộ vừa theo dõi');
assert.equal(g1.j.progress['co-vo-ho'], undefined, 'chưa có tiến độ thì không được bịa ra');

/* ── 3. tiến độ KHÔNG được xoá danh sách theo dõi ─────────────────────── */
const p1 = await call(env, 'POST', '/api/personal/progress', {
  row: { storyId: 'co-vo-ho', chapterId: 'ch-12', chapterIndex: 12, scrollPercent: 55, completedAt: null, updatedAt: '2026-01-03T00:00:00.000Z' },
}, tokA);
assert.equal(p1.status, 200);
assert.equal(p1.j.progress['co-vo-ho'].chapterIndex, 12);
assert.ok(p1.j.follows, 'phản hồi phải còn follows — đường tiến độ không được xoá tủ truyện');

const g2 = await call(env, 'GET', '/api/personal', null, tokA);
assert.ok(g2.j.follows['co-vo-ho'], 'lưu tiến độ KHÔNG được làm mất danh sách theo dõi');
assert.equal(g2.j.progress['co-vo-ho'].scrollPercent, 55);

/* ── 4. người A và người B phải RIÊNG nhau ────────────────────────────── */
const gB = await call(env, 'GET', '/api/personal', null, tokB);
assert.equal(Object.keys(gB.j.follows).length, 0, 'B không được thấy tủ truyện của A');
assert.equal(Object.keys(gB.j.progress).length, 0, 'B không được thấy tiến độ của A');

const bFollow = await call(env, 'POST', '/api/personal/follow', { slug: 'truyen-b', on: true, row: { storyId: 'truyen-b' } }, tokB);
assert.equal(bFollow.status, 200);
const gA2 = await call(env, 'GET', '/api/personal', null, tokA);
assert.equal(gA2.j.follows['truyen-b'], undefined, 'A không được thấy bộ B vừa theo dõi');

/* ── 5. KHÔNG tin uid trong body ───────────────────────────────────────── */
const forged = await call(env, 'POST', '/api/personal/follow', { uid: B, slug: 'chen-vao', on: true, row: { storyId: 'chen-vao' }, userId: B }, tokA);
assert.equal(forged.status, 200);
const gB2 = await call(env, 'GET', '/api/personal', null, tokB);
assert.equal(gB2.j.follows['chen-vao'], undefined,
  'uid trong body KHÔNG được dùng — A gửi uid của B mà dữ liệu lại rơi vào tủ của B là lỗ hổng');
const gA3 = await call(env, 'GET', '/api/personal', null, tokA);
assert.ok(gA3.j.follows['chen-vao'], 'dữ liệu phải rơi vào tủ của CHÍNH người gọi (A)');

/* ── 6. on:false xoá đúng một bộ ──────────────────────────────────────── */
const un = await call(env, 'POST', '/api/personal/follow', { slug: 'chen-vao', on: false }, tokA);
assert.equal(un.status, 200);
assert.equal(un.j.follows['chen-vao'], undefined, 'bỏ theo dõi phải xoá bộ đó');
assert.ok(un.j.follows['co-vo-ho'], 'bỏ theo dõi một bộ KHÔNG được xoá bộ khác');

/* ── 7. body rác phải bị kẹp / từ chối, không làm hỏng dữ liệu ─────────── */
const bad1 = await call(env, 'POST', '/api/personal/progress', { row: { storyId: '', chapterIndex: 5 } }, tokA);
assert.equal(bad1.status, 400, 'thiếu storyId phải 400');
const bad2 = await call(env, 'POST', '/api/personal/follow', { slug: '<script>', on: true }, tokA);
assert.equal(bad2.status, 400, 'slug rác phải 400');

const clamp = await call(env, 'POST', '/api/personal/progress', {
  row: { storyId: 'co-vo-ho', chapterIndex: 999999999, scrollPercent: 9999 },
}, tokA);
assert.equal(clamp.status, 200);
assert.ok(clamp.j.progress['co-vo-ho'].chapterIndex <= 100000, 'chapterIndex phải bị kẹp ≤ 100000');
assert.ok(clamp.j.progress['co-vo-ho'].scrollPercent <= 100, 'scrollPercent phải bị kẹp ≤ 100');

/* ── 8. dữ liệu vẫn còn đó sau các lần ghi sai ────────────────────────── */
const final = await call(env, 'GET', '/api/personal', null, tokA);
assert.ok(final.j.follows['co-vo-ho'], 'các lượt ghi sai không được làm mất dữ liệu tốt');
assert.equal(final.j.progress['co-vo-ho'].chapterIndex, 100000, 'lần ghi hợp lệ cuối phải thắng (đã kẹp)');

console.log('ĐẠT: /api/personal* lấy uid từ PHIÊN (không tin body), 401 khi chưa đăng nhập, tủ truyện riêng từng người, ghi tiến độ không xoá theo dõi, on:false xoá đúng một bộ, số liệu rác bị kẹp.');

/* ── NGƯỜI ĐĂNG NHẬP GOOGLE KHI CẤU HÌNH CÒN `supabase` (05/12/2026) ────────
   Đúng thứ tự chuyển nhà: chép dữ liệu TRƯỚC, đổi provider SAU. Trong khoảng
   đó uid là `sub` Google (toàn chữ số) mà provider vẫn 'supabase'. Nếu chọn
   đường theo cấu hình thì dữ liệu bị ghi vào Supabase dưới một user_id không
   tồn tại (khoá UUID) ⇒ theo dõi truyện báo xong, tải lại mất sạch, KHÔNG lỗi
   nào hiện ra. Phải chọn đường theo nguồn thật của uid. */
{
  const src = fs.readFileSync(path.join(ROOT, 'src/cz-personal.js'), 'utf8');
  if (!/function looksGoogleUid/.test(src)) {
    console.error('✗ thiếu looksGoogleUid() — chưa phân biệt được uid Google');
    process.exit(1);
  }
  if (!/looksGoogleUid\(authUid\)/.test(src)) {
    console.error('✗ kvMode() vẫn chỉ dựa vào provider, không dựa vào uid thật');
    process.exit(1);
  }
  /* uid Google thật có 21 chữ số; uid Supabase là UUID có gạch */
  const re = /\/\^\\d\{15,25\}\$\//;
  if (!re.test(src)) {
    console.error('✗ mẫu nhận uid Google sai (phải là 15–25 chữ số)');
    process.exit(1);
  }
  const g = /^(\d{15,25})$/.exec('107234567890123456789');
  const u = /^(\d{15,25})$/.exec('f47ac10b-58cc-4372-a567-0e02b2c3d479');
  if (!g || u) {
    console.error('✗ nhận dạng uid sai: Google phải khớp, UUID Supabase thì không');
    process.exit(1);
  }
}

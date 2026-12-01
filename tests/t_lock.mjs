/* ============================================================================
   t_lock.mjs · KIỂM THỬ KHÓA TRUYỆN BẰNG MẬT MÃ + ẢNH + KIỂM KHO KV
   ----------------------------------------------------------------------------
   Nạp thẳng worker/cms.js vào Node với KV giả (Map) — y hệt t_worker.mjs:
     · POST /api/lock/set          khóa / đổi / bỏ khóa (chỉ admin)
     · GET  /api/book/<slug>       bộ khóa: KHÔNG lộ chương/synFull/salt-hash
     · POST /api/lock              mật mã sai → 403, đúng → token 6 giờ
     · token sai slug / hết hạn    → vẫn bị chặn
     · PUT  /api/book + POST /api/seed giữ nguyên khóa khi lưu chương/nạp lại
     · feed RSS                     không bao giờ chứa chương của bộ khóa
     · POST /api/img + GET /api/img/<id>   upload ảnh (admin) + đọc (mở)
     · GET  /api/admin/kv           kiểm kho theo tiền tố khoá
   Chạy:  node tests/t_lock.mjs
   Điều kiện đạt: mọi khoá "errors*" là [] và thoát mã 0.
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;

/* KV giả (Map) — như Cloudflare KV (trừ expirationTtl) */
class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, opt) {
    const v = this.m.get(k);
    if (v === undefined) return null;
    if (opt && opt.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async getWithMetadata(k, opt) {
    const v = this.m.get(k);
    if (v === undefined) return { value: null, metadata: null };
    return { value: opt && opt.type === 'json' ? JSON.parse(v.value) : v.value, metadata: v.metadata || null };
  }
  async put(k, value, opt) { this.m.set(k, { value: String(value), metadata: (opt && opt.metadata) || null }); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = '', limit = 1000, cursor } = {}) {
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    const start = cursor ? all.indexOf(cursor) + 1 : 0;
    const keys = all.slice(start, start + limit).map((name) => ({ name, metadata: this.m.get(name).metadata }));
    const done = start + limit >= all.length;
    return { keys, list_complete: done, cursor: done ? undefined : all[start + limit - 1] };
  }
}
const kv = new FakeKV();
const _env = {
  ADMIN_KEY: 'a'.repeat(32), CZ_KV: kv, ALLOW_ORIGIN: 'https://web.test',
  SESSION_SECRET: 'session-secret-dai-hon-32-ky-tu-cho-chac',
};
const _w = { env: _env, kv };
globalThis.caches = undefined;   /* tắt cache biên — kiểm tra thẳng KV */

let pass = 0; const fails = [];
async function t(name, fn) {
  try { await fn(); pass++; }
  catch (e) { fails.push(name + ': ' + (e && e.message || e)); }
}
async function call(method, p, { body, headers = {}, admin = false } = {}) {
  const h = Object.assign({ origin: 'https://web.test' }, headers);
  if (admin) h['x-admin-key'] = _w.env.ADMIN_KEY;
  if (body !== undefined && typeof body !== 'string') h['content-type'] = 'application/json';
  const req = new Request('https://cms.test' + p, {
    method, headers: h,
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  const res = await worker.fetch(req, _w.env, { waitUntil: () => {} });
  const txt = await res.text();
  let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
  return { status: res.status, ok: res.ok, body: j, text: txt, headers: res.headers };
}
const putSeed = (name) => call('POST', '/api/seed', {
  admin: true,
  body: {
    registry: { rev: 'test', lib: [{ title: name, slug: 'ma-duong-bi-khoa', author: 'A', status: 'Đang cập nhật', chapters: 2, thumb: '', syn: 'Giới thiệu công khai của bộ khóa.' }] },
    books: { 'ma-duong-bi-khoa': { title: name, slug: 'ma-duong-bi-khoa', chapters: [
      { t: 'Chương 1', html: '<p>CHUONG MOT - NOI DUNG BI MAT</p>' },
      { t: 'Chương 2', html: '<p>CHUONG HAI - NOI DUNG BI MAT</p>' },
    ] } },
  },
});

/* ============================ 1. KHÓA TRUYỆN =============================== */
await t('seed dữ liệu nền (2 chương + registry)', async () => {
  const r = await putSeed('Ma Đường Bị Khóa');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.ok);
});

await t('seed không có registry vẫn trả recount là mảng', async () => {
  const r = await call('POST', '/api/seed', { admin: true, body: { books: {} } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.recount, []);
});

await t('khóa / đổi / bỏ khóa xóa đúng cache slug, không dùng Response.slug', async () => {
  const previous = globalThis.caches;
  const deleted = [];
  // Cloudflare Cache has no keys(); successful writes must still purge known URLs.
  globalThis.caches = { default: { async delete(url) { deleted.push(url); return true; } } };
  try {
    for (const password of ['matma-cache-123', 'matma-cache-456', '']) {
      deleted.length = 0;
      const r = await call('POST', '/api/lock/set', {
        admin: true, body: { slug: 'ma-duong-bi-khoa', password },
      });
      assert.equal(r.status, 200);
      assert.equal(r.body.locked, !!password);
      /* Khoá/bỏ khoá phải xoá CẢ mục lục nhẹ + từng chương đã lưu ở cache biên
         (bản lưu 24 giờ, khoá rồi mà không xoá là còn đọc được chương cũ theo
         đúng URL không token). Thứ tự: book → registry (+ schedule, bản chiếu
         của registry từ 24/11/2026 — xem edgePurge) → toc/chương → feed. */
      assert.deepEqual(deleted, [
        'https://cms.test/api/book/ma-duong-bi-khoa',
        'https://cms.test/api/registry',
        'https://cms.test/api/schedule',
        'https://cms.test/api/book/ma-duong-bi-khoa/toc',
      ]);
    }
    deleted.length = 0;
    const invalid = await call('POST', '/api/lock/set', {
      admin: true, body: { slug: 'ma-duong-bi-khoa', password: 'short' },
    });
    assert.equal(invalid.status, 400);
    assert.deepEqual(deleted, []);
  } finally {
    globalThis.caches = previous;
  }
});


await t('khóa cần quyền quản trị (401 khi không có khoá)', async () => {
  const r = await call('POST', '/api/lock/set', { body: { slug: 'ma-duong-bi-khoa', password: 'matma-choi-123' } });
  assert.equal(r.status, 401);
});

await t('mật mã ngắn hơn 8 ký tự bị từ chối', async () => {
  const r = await call('POST', '/api/lock/set', { admin: true, body: { slug: 'ma-duong-bi-khoa', password: 'ngan-qu' } });
  assert.equal(r.status, 400, JSON.stringify(r.body));
});

await t('khóa thành công: book có salt+hash, registry có cờ lock:1', async () => {
  const r = await call('POST', '/api/lock/set', { admin: true, body: { slug: 'ma-duong-bi-khoa', password: 'matma-choi-123' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body, { ok: true, slug: 'ma-duong-bi-khoa', locked: true });
  const book = kv.m.get('book:ma-duong-bi-khoa');
  const bj = JSON.parse(book.value);
  assert.ok(Array.isArray(bj.lock.salt) && bj.lock.salt.length === 16, 'thiếu salt 128-bit');
  assert.ok(Array.isArray(bj.lock.hash) && bj.lock.hash.length === 32, 'thiếu hash PBKDF2 256-bit');
  assert.ok(!JSON.stringify(book.value).includes('matma-choi-123'), 'lộ mật mã thuần!');
  const reg = JSON.parse(kv.m.get('registry').value);
  const n = reg.lib.find((x) => x.slug === 'ma-duong-bi-khoa');
  assert.equal(n.lock, 1, 'registry thiếu cờ lock:1');
});

await t('bộ khóa KHÔNG lộ chương khi chưa có token', async () => {
  const r = await call('GET', '/api/book/ma-duong-bi-khoa');
  assert.equal(r.status, 200);
  assert.equal(r.body.locked, true);
  assert.deepEqual(r.body.chapters, []);
  const txt = r.text;
  assert.ok(!txt.includes('NOI DUNG BI MAT'), 'lộ nội dung chương!');
  assert.ok(!txt.includes('"salt"') && !txt.includes('"hash"'), 'lộ salt/hash!');
  assert.ok(!txt.includes('Giới thiệu công khai'), 'lộ synFull (registry có syn riêng)');
});

await t('mật mã sai → 403, đúng → token + exp', async () => {
  const bad = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: 'sai-toan-12345' } });
  assert.equal(bad.status, 403);
  const ok = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: 'matma-choi-123' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.ok(ok.body.token && ok.body.exp > Math.floor(Date.now() / 1000) + 3 * 3600, 'token/hạn dùng lạ');
  global.__token = ok.body.token;
});

await t('token đúng mở được trọn bộ (kèm locked:true, không kèm lock hash)', async () => {
  const r = await call('GET', '/api/book/ma-duong-bi-khoa?token=' + encodeURIComponent(global.__token));
  assert.equal(r.status, 200);
  assert.equal(r.body.locked, true);
  assert.equal(r.body.chapters.length, 2);
  assert.ok(r.body.chapters[0].html.includes('NOI DUNG BI MAT'));
  assert.ok(!r.body.lock, 'token trả về cả salt/hash!');
});

await t('token của bộ khác KHÔNG mở được bộ này', async () => {
  /* registry gộp cả 2 bộ — seed thay TOÀN bộ registry nên không được bỏ bộ khóa */
  await call('POST', '/api/seed', { admin: true, body: {
    registry: { rev: 't', lib: [
      { title: 'Ma Đường Bị Khóa', slug: 'ma-duong-bi-khoa', chapters: 2, status: 'Đang cập nhật', lock: 1 },
      { title: 'Bộ Khác', slug: 'bo-khac', chapters: 1, status: 'Hoàn thành' },
    ] },
    books: { 'bo-khac': { title: 'Bộ Khác', slug: 'bo-khac', chapters: [{ t: 'C1', html: 'x' }] } },
  } });
  const r2 = await call('POST', '/api/lock/set', { admin: true, body: { slug: 'bo-khac', password: 'bo-khac-matma' } });
  assert.equal(r2.status, 200);
  const tok2 = (await call('POST', '/api/lock', { body: { slug: 'bo-khac', password: 'bo-khac-matma' } })).body.token;
  const r = await call('GET', '/api/book/ma-duong-bi-khoa?token=' + encodeURIComponent(tok2));
  assert.equal(r.body.locked, true);
  assert.deepEqual(r.body.chapters, []);
});

await t('quản trị (X-Admin-Key) đọc TRỌN bộ khóa — kể cả salt/hash, không qua cache biên', async () => {
  const r = await call('GET', '/api/book/ma-duong-bi-khoa', { admin: true });
  assert.equal(r.status, 200);
  assert.ok(r.body.chapters && r.body.chapters.length >= 1, JSON.stringify(r.body).slice(0, 200));
  assert.ok(r.body.lock && Array.isArray(r.body.lock.hash), 'bản admin thiếu lock (khôi phục sau PUT)');
  assert.match(r.headers.get('cache-control'), /no-store/);
  /* và đáp ứng công khai (không key) vẫn là vỏ */
  const pub = await call('GET', '/api/book/ma-duong-bi-khoa');
  assert.deepEqual(pub.body.chapters, []);
});

await t('token giả/tự chế bị chặn (HMAC không khớp)', async () => {
  const fake = 'a'.repeat(43) + '.' + (Math.floor(Date.now() / 1000) + 3600);
  const r = await call('GET', '/api/book/ma-duong-bi-khoa?token=' + encodeURIComponent(fake));
  assert.deepEqual(r.body.chapters, []);
});

await t('đổi mật mã: mật mã cũ mất hiệu lực', async () => {
  const r = await call('POST', '/api/lock/set', { admin: true, body: { slug: 'ma-duong-bi-khoa', password: 'matma-moi-456' } });
  assert.equal(r.status, 200);
  const old = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: 'matma-choi-123' } });
  assert.equal(old.status, 403, 'mật mã cũ vẫn mở được!');
  const nw = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: 'matma-moi-456' } });
  assert.equal(nw.status, 200);
});

await t('lưu chương (PUT book) KHÔNG làm mất khóa', async () => {
  const book = { title: 'Ma Đường Bị Khóa', slug: 'ma-duong-bi-khoa', chapters: [
    { t: 'Chương 1', html: '<p>cập nhật mới</p>' }, { t: 'Chương 2', html: '<p>CHUONG HAI</p>' },
  ] };
  const r = await call('PUT', '/api/book/ma-duong-bi-khoa', { admin: true, body: book });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const bj = JSON.parse(kv.m.get('book:ma-duong-bi-khoa').value);
  assert.ok(bj.lock && bj.lock.salt, 'khóa bị mất sau khi lưu chương!');
  const reg = JSON.parse(kv.m.get('registry').value);
  assert.equal(reg.lib.find((x) => x.slug === 'ma-duong-bi-khoa').lock, 1);
});

await t('seed lại dữ liệu KHÔNG làm mất khóa', async () => {
  const r = await call('POST', '/api/seed', { admin: true, body: { books: { 'ma-duong-bi-khoa': { title: 'Ma Đường Bị Khóa', slug: 'ma-duong-bi-khoa', chapters: [{ t: 'C1', html: 'nạp lại' }] } } } });
  assert.equal(r.status, 200);
  const bj = JSON.parse(kv.m.get('book:ma-duong-bi-khoa').value);
  assert.ok(bj.lock, 'khóa bị mất sau khi seed!');
});

await t('feed RSS đã gỡ (trả 404)', async () => {
  const all = await call('GET', '/feed.xml');
  assert.equal(all.status, 404);
  const one = await call('GET', '/feed.xml?slug=ma-duong-bi-khoa');
  assert.equal(one.status, 404);
});

await t('bỏ khóa (password rỗng): chương công khai, cờ registry biến mất', async () => {
  const r = await call('POST', '/api/lock/set', { admin: true, body: { slug: 'ma-duong-bi-khoa', password: '' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body, { ok: true, slug: 'ma-duong-bi-khoa', locked: false });
  const bj = JSON.parse(kv.m.get('book:ma-duong-bi-khoa').value);
  assert.ok(!bj.lock, 'vẫn còn khóa sau khi bỏ khóa!');
  const reg = JSON.parse(kv.m.get('registry').value);
  const n = reg.lib.find((x) => x.slug === 'ma-duong-bi-khoa');
  assert.ok(!('lock' in n), 'registry vẫn giữ cờ lock!');
  const r2 = await call('GET', '/api/book/ma-duong-bi-khoa');
  assert.equal(r2.body.chapters.length, 1);
  assert.ok(!r2.body.locked);
});

await t('nhập mật mã cho bộ KHÔNG có khóa → 400 rõ ràng', async () => {
  const r = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: 'matma-moi-456' } });
  assert.equal(r.status, 400);
});

/* ====================== 1b. ĐỢT 1.23.0 ==================================== */
const LOCK_PW = 'goi-y-mat-ma-1';
await t('1.23 khóa kèm gợi ý: hint được cắt/sạch, KHÔNG vào registry công khai', async () => {
  const r = await call('POST', '/api/lock/set', { admin: true, body: { slug: 'ma-duong-bi-khoa', password: LOCK_PW, hint: '  tên nhân vật <chính>  viết thường \n' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body, { ok: true, slug: 'ma-duong-bi-khoa', locked: true });
  const bj = JSON.parse(kv.m.get('book:ma-duong-bi-khoa').value);
  assert.equal(bj.lock.hint, 'tên nhân vật chính viết thường', JSON.stringify(bj.lock.hint));
  assert.ok(!JSON.stringify(kv.m.get('registry').value).includes('nhân vật'), 'gợi ý lộ vào registry!');
  global.__hint = bj.lock.hint;
});

await t('1.23 vỏ khóa (cả bộ + mục lục + chương) kèm hint, không kèm salt/hash', async () => {
  const full = await call('GET', '/api/book/ma-duong-bi-khoa');
  assert.equal(full.body.locked, true);
  assert.equal(full.body.hint, global.__hint);
  assert.ok(!full.text.includes('"salt"') && !full.text.includes('"hash"'), 'lộ salt/hash!');
  const toc = await call('GET', '/api/book/ma-duong-bi-khoa/toc');
  assert.equal(toc.status, 403);
  assert.equal(toc.body.locked, true);
  assert.equal(toc.body.hint, global.__hint);
  const ch = await call('GET', '/api/book/ma-duong-bi-khoa/chapter/1');
  assert.equal(ch.status, 403);
  assert.equal(ch.body.hint, global.__hint);
  assert.match(ch.headers.get('cache-control'), /no-store/);
});

await t('1.23 mật mã dán kèm khoảng trắng/xuống dòng vẫn mở (trim) — trống → 400', async () => {
  const padded = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: '  ' + LOCK_PW + ' \n' } });
  assert.equal(padded.status, 200, JSON.stringify(padded.body));
  assert.ok(padded.body.token, 'thiếu token');
  assert.equal(padded.body.remember, false);
  assert.ok(padded.body.exp - Math.floor(Date.now() / 1000) <= 6 * 3600 + 5, 'không remember mà hạn dài hơn 6 giờ');
  const blank = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: '   \n' } });
  assert.equal(blank.status, 400);
  assert.match(blank.body.error, /Nhập mật mã/);
});

await t('1.23 sai mật mã → 403 kèm hint + số lượt còn lại của bộ', async () => {
  const r = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: 'sai-ma-roi-1' }, headers: { 'cf-connecting-ip': '10.9.0.1' } });
  assert.equal(r.status, 403);
  assert.equal(r.body.hint, global.__hint);
  assert.ok(Number.isInteger(r.body.triesLeft) && r.body.triesLeft >= 1 && r.body.triesLeft < 40, 'triesLeft lạ: ' + r.body.triesLeft);
});

await t('1.23 remember:true → token 30 ngày, mở được bộ; không remember → 6 giờ', async () => {
  const r = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: LOCK_PW, remember: true }, headers: { 'cf-connecting-ip': '10.9.0.2' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.remember, true);
  const left = r.body.exp - Math.floor(Date.now() / 1000);
  assert.ok(left > 29 * 86400 && left <= 30 * 86400 + 5, 'hạn remember phải ~30 ngày, thấy ' + left + 's');
  const open = await call('GET', '/api/book/ma-duong-bi-khoa?token=' + encodeURIComponent(r.body.token));
  assert.equal(open.status, 200);
  assert.equal(open.body.chapters.length, 1, 'token 30 ngày không mở được bộ');
  const plain = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: LOCK_PW }, headers: { 'cf-connecting-ip': '10.9.0.3' } });
  assert.ok(plain.body.exp - Math.floor(Date.now() / 1000) <= 6 * 3600 + 5, 'không remember mà quá 6 giờ');
  /* Chữ ký ĐÚNG (tự ký bằng secret của bộ thử) nhưng exp quá xa: 20 ngày thì
     nhận (trần 31 ngày), 40 ngày thì từ chối — client không tự kéo dài được. */
  const ver = String(JSON.parse(kv.m.get('book:ma-duong-bi-khoa').value).lock.set || '');
  const nowSec = Math.floor(Date.now() / 1000);
  const forge = (exp) => crypto.createHmac('sha256', _env.SESSION_SECRET)
    .update('ma-duong-bi-khoa|' + exp + '|' + ver).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.' + exp;
  const t20 = await call('GET', '/api/book/ma-duong-bi-khoa?token=' + encodeURIComponent(forge(nowSec + 20 * 86400)));
  assert.equal(t20.status, 200, 'token đúng chữ ký, hạn 20 ngày mà bị từ chối');
  const t40 = await call('GET', '/api/book/ma-duong-bi-khoa?token=' + encodeURIComponent(forge(nowSec + 40 * 86400)));
  assert.equal(t40.body.locked, true, 'token exp 40 ngày (quá trần 31 ngày) vẫn mở được!');
});

await t('1.23 chỉ sửa gợi ý (không gửi password): mật mã giữ nguyên, hint đổi', async () => {
  const before = JSON.parse(kv.m.get('book:ma-duong-bi-khoa').value).lock;
  const r = await call('POST', '/api/lock/set', { admin: true, body: { slug: 'ma-duong-bi-khoa', hint: 'gợi ý mới <> thứ hai' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body, { ok: true, slug: 'ma-duong-bi-khoa', locked: true, hint: 'gợi ý mới thứ hai' });
  const after = JSON.parse(kv.m.get('book:ma-duong-bi-khoa').value).lock;
  assert.equal(after.hash.join(','), before.hash.join(','), 'sửa gợi ý mà đổi cả băm mật mã!');
  assert.equal(after.set, before.set, 'sửa gợi ý mà đổi mốc `set` — token cũ sẽ vô hiệu oan');
  const toc = await call('GET', '/api/book/ma-duong-bi-khoa/toc');
  assert.equal(toc.body.hint, 'gợi ý mới thứ hai');
  const old = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: LOCK_PW }, headers: { 'cf-connecting-ip': '10.9.0.4' } });
  assert.equal(old.status, 200, 'mật mã cũ không mở được sau khi chỉ sửa gợi ý');
  /* đổi mật mã KHÔNG gửi hint → giữ gợi ý cũ */
  const rot = await call('POST', '/api/lock/set', { admin: true, body: { slug: 'ma-duong-bi-khoa', password: 'matma-moi-789' } });
  assert.equal(rot.status, 200);
  assert.equal(JSON.parse(kv.m.get('book:ma-duong-bi-khoa').value).lock.hint, 'gợi ý mới thứ hai');
  /* hint rỗng = xoá gợi ý */
  const clr = await call('POST', '/api/lock/set', { admin: true, body: { slug: 'ma-duong-bi-khoa', hint: '' } });
  assert.equal(clr.body.hint, '');
  assert.ok(!('hint' in JSON.parse(kv.m.get('book:ma-duong-bi-khoa').value).lock), 'hint rỗng phải bị xoá khỏi bản ghi');
  await call('POST', '/api/lock/set', { admin: true, body: { slug: 'ma-duong-bi-khoa', password: LOCK_PW, hint: global.__hint } });
});

await t('1.23 trần theo BỘ: đủ 40 lần sai (mọi IP cộng dồn) → 429, chặn cả mật mã ĐÚNG', async () => {
  /* mỗi lần thử một IP mới để giới hạn theo IP (20/15 phút) không chặn trước */
  let hits = 0, blocked = null, firstLeft = -1;
  for (let i = 0; i < 60 && !blocked; i++) {
    const r = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: 'sai-' + i }, headers: { 'cf-connecting-ip': '10.11.' + Math.floor(i / 250) + '.' + (i % 250 + 1) } });
    if (r.status === 429) blocked = r; else { assert.equal(r.status, 403, JSON.stringify(r.body)); if (firstLeft < 0) firstLeft = r.body.triesLeft; hits++; }
  }
  assert.ok(blocked, '60 lần sai mà vẫn chưa chặn theo bộ');
  assert.match(blocked.body.error, /quá nhiều lần nhập sai/);
  assert.ok(blocked.body.retryAfter >= 1 && blocked.body.retryAfter <= 900, 'retryAfter lạ: ' + blocked.body.retryAfter);
  /* lần sai ĐẦU trong vòng lặp nói còn bao nhiêu lượt (SAU lần đó) → nhận đúng
     bấy nhiêu lần nữa rồi chặn */
  assert.ok(firstLeft >= 1 && firstLeft <= 40, 'triesLeft của lần sai đầu lạ: ' + firstLeft);
  assert.equal(hits, firstLeft + 1, 'phải chặn đúng khi hết lượt của bộ (còn ' + firstLeft + ' sau lần đầu, thấy ' + hits + ' lần 403)');
  /* KV chỉ ghi ở mốc 2/10/20/30/40 — giá trị cuối là 40 */
  assert.equal(kv.m.get('rl:lockfail:ma-duong-bi-khoa').value, '40');
  /* đang chặn thì mật mã ĐÚNG cũng không qua (chặn dò là chặn cả cửa) */
  const right = await call('POST', '/api/lock', { body: { slug: 'ma-duong-bi-khoa', password: LOCK_PW }, headers: { 'cf-connecting-ip': '10.12.0.1' } });
  assert.equal(right.status, 429);
  /* nhật ký có đúng MỘT dòng cảnh báo dò mật mã cho bộ này */
  const log = JSON.parse(kv.m.get('log').value).filter((x) => /nghi đang dò mật mã: ma-duong-bi-khoa/.test(x.text));
  assert.equal(log.length, 1, 'thiếu/thừa dòng nhật ký cảnh báo: ' + log.length);
  assert.equal(log[0].kind, 'bao-mat');
  /* bộ KHÁC không bị ảnh hưởng */
  await call('POST', '/api/lock/set', { admin: true, body: { slug: 'bo-khac', password: 'bo-khac-matma' } });
  const other = await call('POST', '/api/lock', { body: { slug: 'bo-khac', password: 'bo-khac-matma' }, headers: { 'cf-connecting-ip': '10.12.0.2' } });
  assert.equal(other.status, 200, 'bộ khác bị kéo theo chặn');
});

await t('1.23 GET /api/admin/lockfail: cần admin, liệt kê bộ đang bị nhập sai', async () => {
  const no = await call('GET', '/api/admin/lockfail');
  assert.equal(no.status, 401);
  const r = await call('GET', '/api/admin/lockfail', { admin: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.limit, 40);
  assert.equal(r.body.windowSec, 900);
  const row = r.body.items.find((x) => x.slug === 'ma-duong-bi-khoa');
  assert.ok(row && row.n === 40, JSON.stringify(r.body.items));
  assert.ok(!r.body.items.some((x) => x.slug === 'bo-khac'), 'bộ không có lần sai nào vẫn bị liệt kê');
  assert.match(r.headers.get('cache-control'), /no-store/);
});

await t('1.23 mở bằng token: cache-control private, no-store ở cả 3 đường đọc', async () => {
  const got = await call('POST', '/api/lock', { body: { slug: 'bo-khac', password: 'bo-khac-matma' }, headers: { 'cf-connecting-ip': '10.13.0.1' } });
  const tok = got.body.token;
  for (const p of ['/api/book/bo-khac?token=', '/api/book/bo-khac/toc?token=', '/api/book/bo-khac/chapter/1?token=']) {
    const r = await call('GET', p + encodeURIComponent(tok));
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('cache-control'), /^private, no-store$/, p + ': ' + r.headers.get('cache-control'));
  }
  /* chưa mở (không token) vẫn là vỏ 403/locked, không phải nội dung */
  const shell = await call('GET', '/api/book/bo-khac/toc');
  assert.equal(shell.status, 403);
});

await t('1.23 gửi password rỗng kèm hint vẫn là BỎ KHÓA (trường rỗng ≠ thiếu trường)', async () => {
  const r = await call('POST', '/api/lock/set', { admin: true, body: { slug: 'ma-duong-bi-khoa', password: '', hint: 'khong-ghi-nua' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body, { ok: true, slug: 'ma-duong-bi-khoa', locked: false });
  assert.ok(!JSON.parse(kv.m.get('book:ma-duong-bi-khoa').value).lock, 'vẫn còn khóa!');
  /* bỏ khóa xong: mục lục công khai trở lại */
  const toc = await call('GET', '/api/book/ma-duong-bi-khoa/toc');
  assert.equal(toc.status, 200);
  assert.ok(Array.isArray(toc.body.chapters));
  assert.ok(!('hint' in toc.body), 'bỏ khóa rồi mà vẫn còn hint');
});

/* ============================ 2. ẢNH TRONG CHƯƠNG =========================== */
await t('upload ảnh cần quyền quản trị', async () => {
  const r = await call('POST', '/api/img', { body: { data: 'aGVsbG8gd29ybGQgdGhpcyBpcyBhIHRlc3Q=', type: 'image/png' } });
  assert.equal(r.status, 401);
});

await t('loại file lạ bị từ chối', async () => {
  const r = await call('POST', '/api/img', { admin: true, body: { data: 'aGVsbG8gd29ybGQgdGhpcyBpcyBhIHRlc3Q=', type: 'text/html' } });
  assert.equal(r.status, 400);
});

await t('upload WebP (base64) → có URL; đọc lại đúng bytes + content-type', async () => {
  /* WebP thật tối thiểu: RIFF....WEBP — đủ để worker nhận (không rã ảnh, chỉ lưu base64) */
  const bin = Buffer.from('52 49 46 46 24 00 00 00 57 45 42 50 56 50 38 20 1c 00 00 00 08 00 00 00 30 01 00 00 24 00 00 00 ff 00 00 00 00'.replace(/ /g, ''), 'hex');
  const b64 = bin.toString('base64');
  const r = await call('POST', '/api/img', { admin: true, body: { data: b64, type: 'image/webp' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.url, /^\/api\/img\/[A-Za-z0-9-]{12,64}$/);
  assert.equal(r.body.bytes, bin.length);
  const g = await call('GET', r.body.url);
  assert.equal(g.status, 200);
  assert.equal(g.headers.get('content-type'), 'image/webp');
  assert.match(g.headers.get('cache-control'), /immutable/);
  assert.equal(kv.m.get('img:' + r.body.id).value, b64);
  global.__imgUrl = r.body.url;
});

await t('ảnh không tồn tại → 404, id rác → 404 (không lỗi 500)', async () => {
  const r = await call('GET', '/api/img/' + 'x'.repeat(32));
  assert.equal(r.status, 404);
  const r2 = await call('GET', '/api/img/short');
  assert.equal(r2.status, 404);
});

await t('base64 dính data: prefix vẫn nhận (trình duyệt hay gửi dạng này)', async () => {
  const bin = Buffer.from('52 49 46 46 24 00 00 00 57 45 42 50 56 50 38 20 1c 00 00 00 08 00 00 00 30 01 00 00 24 00 00 00 ff 00 00 00 00'.replace(/ /g, ''), 'hex');
  const r = await call('POST', '/api/img', { admin: true, body: { data: 'data:image/webp;base64,' + bin.toString('base64'), type: 'image/webp' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
});

await t('kind=cover chưa gắn Storage → vẫn KV /api/img (không giả URL Storage)', async () => {
  const bin = Buffer.from('52 49 46 46 24 00 00 00 57 45 42 50 56 50 38 20 1c 00 00 00 08 00 00 00 30 01 00 00 24 00 00 00 ff 00 00 00 00'.replace(/ /g, ''), 'hex');
  const r = await call('POST', '/api/img', { admin: true, body: { data: bin.toString('base64'), type: 'image/webp', kind: 'cover' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.url, /^\/api\/img\/[A-Za-z0-9-]{12,64}$/);
  assert.equal(kv.m.get('img:' + r.body.id).value, bin.toString('base64'));
});

/* ============================ 3. KIỂM KHO KV ================================ */
await t('GET /api/admin/kv nhóm đúng tiền tố + cần admin', async () => {
  const noAuth = await call('GET', '/api/admin/kv');
  assert.equal(noAuth.status, 401);
  const r = await call('GET', '/api/admin/kv', { admin: true });
  assert.equal(r.status, 200, JSON.stringify(r.body && r.body.error));
  assert.ok(r.body.keys > 0);
  assert.ok(r.body.groups.length >= 3);
  /* book + registry + img phải có mặt */
  const names = r.body.groups.map((g) => g.prefix).join(',');
  assert.ok(names.includes('book'), names);
  assert.ok(names.includes('registry'), names);
  assert.ok(names.includes('img'), names);
  const bookG = r.body.groups.find((g) => g.prefix === 'book');
  assert.ok(bookG && bookG.keys >= 2 && bookG.bytes > 0, JSON.stringify(bookG));
});

/* ============================ 4. CHUẨN HOÁ REGISTRY ========================= */
await t('PUT /api/registry tự bóc trường cũ postId/count/canRead', async () => {
  const reg = { rev: 't2', lib: [{ title: 'X', slug: 'x-cua-toi', author: '', status: 'Đang cập nhật', chapters: 1, count: '1/1', canRead: true, postId: '998877' }] };
  const r = await call('PUT', '/api/registry', { admin: true, body: reg });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const stored = JSON.parse(kv.m.get('registry').value);
  const n = stored.lib.find((x) => x.slug === 'x-cua-toi');
  assert.ok(!('postId' in n) && !('count' in n) && !('canRead' in n), JSON.stringify(n));
});

const out = { tongSo: pass + fails.length, dat: pass, loi: fails, errors0: fails };
console.log(JSON.stringify(out, null, ' '));
process.exit(fails.length ? 1 : 0);

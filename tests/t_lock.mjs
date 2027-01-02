/* ============================================================================
   t_lock.mjs · KIỂM THỬ ẢNH TRONG CHƯƠNG + KIỂM KHO KV + CHUẨN HOÁ REGISTRY
   ----------------------------------------------------------------------------
   Nạp thẳng worker/cms.js vào Node với KV giả (Map) — y hệt t_worker.mjs:
     · POST /api/img + GET /api/img/<id>   upload ảnh (admin) + đọc (mở)
     · GET  /api/admin/kv                  kiểm kho theo tiền tố khoá
     · PUT  /api/registry                  tự bóc trường cũ postId/count/canRead
   (Khối kiểm KHÓA TRUYỆN BẰNG MẬT MÃ đã gỡ cùng tính năng; bản cũ còn trong
   git history nếu cần tra cứu.)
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
const putSeed = (slug, name) => call('POST', '/api/seed', {
  admin: true,
  body: {
    registry: { rev: 'test', lib: [{ title: name, slug, author: 'A', status: 'Đang cập nhật', chapters: 2, thumb: '', syn: 'Giới thiệu công khai của bộ kiểm kho.' }] },
    books: { [slug]: { title: name, slug, chapters: [
      { t: 'Chương 1', html: '<p>CHUONG MOT</p>' },
      { t: 'Chương 2', html: '<p>CHUONG HAI</p>' },
    ] } },
  },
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
  assert.equal(g.headers.get('x-content-type-options'), 'nosniff');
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

await t('ảnh báo lỗi: bytes phải khớp MIME khai báo (chặn đội lốt HTML + sai loại)', async () => {
  const fake = Buffer.from('<html><script>alert(1)</'+'script></html>').toString('base64');
  const r1 = await call('POST', '/api/report-image', { body: { data: fake, type: 'image/png' } });
  assert.equal(r1.status, 400, JSON.stringify(r1.body));
  const bin = Buffer.from('52 49 46 46 24 00 00 00 57 45 42 50 56 50 38 20 1c 00 00 00 08 00 00 00 30 01 00 00 24 00 00 00 ff 00 00 00 00'.replace(/ /g, ''), 'hex');
  const mismatch = await call('POST', '/api/report-image', { body: { data: bin.toString('base64'), type: 'image/png' } });
  assert.equal(mismatch.status, 400, JSON.stringify(mismatch.body));
  const ok = await call('POST', '/api/report-image', { body: { data: bin.toString('base64'), type: 'image/webp' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const g = await call('GET', ok.body.url);
  assert.equal(g.headers.get('x-content-type-options'), 'nosniff');
});

/* ============================ 3. KIỂM KHO KV ================================ */
await t('GET /api/admin/kv nhóm đúng tiền tố + cần admin', async () => {
  /* kho cần ít nhất hai khóa book:<slug> cho phép kiểm nhóm bên dưới */
  await putSeed('bo-kiem-kho', 'Bộ kiểm kho');
  await putSeed('bo-kiem-kho-2', 'Bộ kiểm kho hai');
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
  /* byte chỉ đếm khi khoá có metadata.bytes (KV thật tự gắn khi ghi qua Worker;
     KV giả ở đây không gắn cho bản seed) — nên chỉ kiểm số khoá. */
  assert.ok(bookG && bookG.keys >= 2, JSON.stringify(bookG));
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

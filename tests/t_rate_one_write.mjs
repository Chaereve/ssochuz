/* ============================================================================
   MỘT CÚ BẤM SAO = MỘT LƯỢT GHI KV (02/12/2026) — chạy THẬT worker/cms.js
   ----------------------------------------------------------------------------
   Bệnh cũ: chấm sao ghi HAI khoá (`rateagg` tổng + `rate:<slug>:<uid>` riêng)
   ⇒ 1.000 lượt ghi/ngày chỉ đủ cho 500 lượt đánh giá, cộng với nhịp ghi số
   liệu là hết hạn mức. Nay điểm của từng người nằm trong `u` của CÙNG blob
   `rateagg` ⇒ một cú bấm = một lượt ghi.
   Bài này khoá:
     1. số lượt ghi khoá đúng bằng số lần chấm (không ×2);
     2. trung bình sao vẫn đúng khi sửa điểm / gỡ điểm;
     3. GET /api/rate/me đọc được điểm đã lưu (kể cả khoá `rate:` cũ);
     4. `u` (điểm từng người) KHÔNG được xuất hiện trong phản hồi công khai.
   Chạy: node tests/t_rate_one_write.mjs
   ========================================================================== */
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;

class FakeKV {
  constructor() { this.m = new Map(); this.puts = []; }
  async get(k, opt) {
    const v = this.m.get(k); if (v === undefined) return null;
    if (opt && opt.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async getWithMetadata(k, opt) {
    const v = this.m.get(k); if (v === undefined) return { value: null, metadata: null };
    return { value: opt && opt.type === 'json' ? JSON.parse(v.value) : v.value, metadata: v.metadata || null };
  }
  async put(k, value, opt) { this.puts.push(k); this.m.set(k, { value: String(value), metadata: (opt && opt.metadata) || null }); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = '', limit = 1000 } = {}) {
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    return { keys: all.slice(0, limit).map((name) => ({ name })), list_complete: true };
  }
}
const env = { CZ_KV: new FakeKV(), ADMIN_KEY: 'k', ADMIN_EMAILS: 'a@b.c' };
const ctx = { waitUntil(p) { return p && p.catch ? p.catch(() => {}) : p; } };
const rate = (slug, rating, vid) => worker.fetch(new Request('https://chuseoz-cms/api/rate', {
  method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.' + (vid.length % 250) },
  body: JSON.stringify({ slug, rating, vid }),
}), env, ctx);

/* ── 1. một cú bấm = MỘT lượt ghi ────────────────────────────────────────── */
/* Blob đã ở định dạng mới và ĐÃ ĐÁNH DẤU gộp xong (`m:1`) — đúng trạng thái
   của một khoá đang chạy thật. Lần GỘP khoá cũ là chuyện một lần trong đời
   blob: nó ghi thêm đúng một lượt để dán dấu `m:1` (không có dấu thì mỗi lần
   đọc số liệu lại phải LIST, tốn hơn nhiều). */
env.CZ_KV.m.set('rateagg', { value: JSON.stringify({ v: 2, m: 1, a: {}, u: {} }), metadata: null });
env.CZ_KV.puts.length = 0;
let r = await rate('truyen-sao', 5, 'nguoi-a');
assert.equal(r.status, 200, 'chấm sao phải thành công');
/* bỏ `rl:` (bộ đếm chống spam, khoá riêng — nhịp của nó do rateLimit quản) */
const aggPuts = env.CZ_KV.puts.filter((k) => !k.startsWith('rl:'));
assert.equal(aggPuts.length, 1, 'một cú chấm sao phải là ĐÚNG MỘT lượt ghi dữ liệu (thực tế: ' + aggPuts.length + ' — ' + env.CZ_KV.puts.join(',') + ')');

/* ── 2. trung bình đúng khi thêm / sửa / gỡ điểm ─────────────────────────── */
let j = await (await rate('truyen-sao', 3, 'nguoi-b')).json();
assert.equal(j.ratingCount, 2, 'hai người chấm ⇒ ratingCount 2 (thực tế: ' + j.ratingCount + ')');
assert.equal(j.ratingAvg, 4, 'trung bình (5+3)/2 = 4 (thực tế: ' + j.ratingAvg + ')');
j = await (await rate('truyen-sao', 1, 'nguoi-b')).json();   /* sửa điểm */
assert.equal(j.ratingAvg, 3, 'sửa 3 → 1 thì trung bình (5+1)/2 = 3 (thực tế: ' + j.ratingAvg + ')');
j = await (await rate('truyen-sao', 0, 'nguoi-b')).json();   /* gỡ điểm */
assert.equal(j.ratingCount, 1, 'gỡ điểm ⇒ còn 1 người (thực tế: ' + j.ratingCount + ')');
assert.equal(j.ratingAvg, 5, 'còn lại người chấm 5 ⇒ trung bình 5');

/* ── 3. GET /api/rate/me đọc lại đúng điểm ───────────────────────────────── */
/* /api/rate/me là POST (ví của người xem nằm trong body) */
/* người đã đăng nhập: who = 'g:' + hash(uid) — Worker đọc từ JWT, bài kiểm
   không dựng JWT nên dùng đường vid máy ('a:' + vid) cho mọi ca. */
const mineAs = (slug, who) => worker.fetch(new Request('https://chuseoz-cms/api/rate/me', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ slug, vid: String(who).replace(/^a:/, '') }),
}), env, ctx);
const mine = (slug, vid) => worker.fetch(new Request('https://chuseoz-cms/api/rate/me', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ slug, vid }),
}), env, ctx);
j = await (await mine('truyen-sao', 'nguoi-a')).json();
assert.equal(j.rating, 5, 'POST /api/rate/me phải trả điểm 5 của người A (thực tế: ' + j.rating + ')');
j = await (await mine('truyen-sao', 'nguoi-b')).json();
assert.equal(j.rating, 0, 'người B đã gỡ điểm ⇒ 0 (thực tế: ' + j.rating + ')');

/* ── 3b. điểm ở khoá `rate:<slug>:<who>` CŨ vẫn đọc được ───────────────────
   Người đã chấm trước 02/12/2026 chỉ có khoá riêng, chưa có trong `u`. Dùng
   đúng hàm băm của Worker để dựng khoá cho một vid, rồi hỏi /api/rate/me. */
{
  const jj = await (await mine('truyen-sao', 'nguoi-a')).json();
  const blob2 = await env.CZ_KV.get('rateagg', { type: 'json' });
  /* sau lần chấm đầu, khoá `rate:` cũ đã bị DỌN — dựng lại đúng định dạng cũ
     với who thật của người A (lấy từ blob `u`, chính là mã Worker dùng) */
  const who = Object.keys(blob2.u).find((k) => k.startsWith('truyen-sao|')).split('|')[1];
  env.CZ_KV.m.set('rate:truyen-cu2:' + who, { value: JSON.stringify({ s: 4, t: '2026-11-01T00:00:00.000Z' }), metadata: null });
  const j2 = await (await mineAs('truyen-cu2', who)).json();
  assert.equal(j2.rating, 4, 'điểm ở khoá `rate:` cũ phải vẫn đọc được (thực tế: ' + j2.rating + ')');
}

/* ── 4. `u` KHÔNG rò ra phản hồi công khai ───────────────────────────────── */
const blob = await env.CZ_KV.get('rateagg', { type: 'json' });
assert.ok(blob && blob.u && Object.keys(blob.u).length >= 1, 'blob rateagg phải có `u` chứa điểm từng người');
assert.ok(!JSON.stringify(blob.a).includes('nguoi-a'), 'phần CÔNG KHAI `a` không được chứa mã người');
const statsRes = await worker.fetch(new Request('https://chuseoz-cms/api/stats'), env, ctx);
const statsTxt = await statsRes.text();
assert.ok(!statsTxt.includes('"u"'), 'GET /api/stats không được trả trường `u`');
assert.ok(!/nguoi-a|nguoi-b/.test(statsTxt), 'GET /api/stats không được lộ mã người chấm');
assert.ok(statsTxt.includes('"rating"'), 'GET /api/stats vẫn phải có rating công khai');

console.log('ĐẠT: 1 cú bấm sao = 1 lượt ghi KV; trung bình/sửa/gỡ đúng; `u` không rò ra API công khai.');

/* ============================================================================
   HÀNG ĐỢI PHIẾU BẦU (02/12/2026) — chạy THẬT worker/cms.js với KV giả
   ----------------------------------------------------------------------------
   Bệnh cũ: mỗi cú bấm thích = 1 ĐỌC + 1 GHI khoá `stats`. Một chương hot 200
   lượt thích/tối = 400 lượt chạm KV ⇒ cạn 1.000 lượt ghi/ngày (gói Free), kéo
   theo lượt đọc số liệu và lưu chương. Nay phiếu nằm trong hàng đợi RAM, gộp
   theo (slug, chương, người) và đi ra cùng đợt ghi của flushStats.
   Bài này khoá BA điều:
     1. 50 cú thích liên tiếp KHÔNG được ghi KV mỗi cú (đếm put của khoá stats);
     2. số hiện ngay (GET /api/stats cộng phần đang đệm) — người đọc không chờ;
     3. KHÔNG mất phiếu: ghi lỗi thì phiếu quay lại hàng đợi; ghi thành công
        thì registry voters/got/chap đúng; bấm–bỏ–bấm chỉ còn một phiếu.
   Chạy: node tests/t_vote_queue.mjs
   ========================================================================== */
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;

class FakeKV {
  constructor() { this.m = new Map(); this.puts = []; this.failPut = false; }
  async get(k, opt) {
    const v = this.m.get(k); if (v === undefined) return null;
    if (opt && opt.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async getWithMetadata(k, opt) {
    const v = this.m.get(k); if (v === undefined) return { value: null, metadata: null };
    return { value: opt && opt.type === 'json' ? JSON.parse(v.value) : v.value, metadata: v.metadata || null };
  }
  async put(k, value, opt) {
    if (this.failPut) throw new Error('KV 429 (giả lập hết hạn mức ghi)');
    this.puts.push(k); this.m.set(k, { value: String(value), metadata: (opt && opt.metadata) || null });
  }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = '', limit = 1000 } = {}) {
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    return { keys: all.slice(0, limit).map((name) => ({ name })), list_complete: true };
  }
}
/* VIEW_FLUSH_EVENTS = 25: ngưỡng gộp lượt xem của bản thật là 100 (web đông thì
   mỗi 100 lượt xem mới tốn một lượt đọc + ghi KV). Bài này cần ngưỡng thấp cho
   kịch bản 30 lượt xem, và đúng đây là biến dành cho việc đó. */
const env = { CZ_KV: new FakeKV(), ADMIN_KEY: 'k', ADMIN_EMAILS: 'a@b.c', STATS_FLUSH_MS: '30', VIEW_FLUSH_EVENTS: '25' };
const ctx = { waitUntil(p) { return p && p.catch ? p.catch(() => {}) : p; } };
const post = (p, body) => worker.fetch(new Request('https://chuseoz-cms' + p, {
  method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' },
  body: JSON.stringify(body),
}), env, ctx);
const statsPutCount = () => env.CZ_KV.puts.filter((k) => k === 'stats').length;

/* ── 1. 50 cú thích KHÔNG được ghi KV mỗi cú ─────────────────────────────── */
env.CZ_KV.puts.length = 0;
let last = null;
for (let i = 0; i < 50; i++) {
  const r = await post('/api/vote', { slug: 'truyen-thu', vote: 1, vid: 'may-' + i });
  assert.equal(r.status, 200, 'mỗi cú thích phải trả 200');
  last = await r.json();
  assert.equal(last.queued, true, 'phiếu phải vào hàng đợi (queued:true) chứ không ghi thẳng KV');
}
assert.equal(statsPutCount(), 0, '50 cú thích KHÔNG được ghi khoá stats lần nào trước khi flush (thực tế: ' + statsPutCount() + ')');
assert.equal(last.votes, 50, 'số hiện ngay phải là 50 (bản KV 0 + 50 trong hàng đợi), thực tế: ' + last.votes);

/* ── 2. GET /api/stats cộng phần đang đệm ───────────────────────────────── */
let r = await worker.fetch(new Request('https://chuseoz-cms/api/stats'), env, ctx);
let j = await r.json();
assert.equal(j.items['truyen-thu'].votes, 50, 'GET /api/stats phải thấy 50 phiếu đang đệm (thực tế: ' + (j.items['truyen-thu'] || {}).votes + ')');
assert.equal(j.pendingVotes, 50, 'phản hồi phải báo pendingVotes = 50');

/* ── 3. bấm–bỏ–bấm chỉ còn MỘT phiếu ─────────────────────────────────────── */
await post('/api/vote', { slug: 'truyen-thu', vote: 0, vid: 'may-7' });
await post('/api/vote', { slug: 'truyen-thu', vote: 1, vid: 'may-7' });
r = await post('/api/vote', { slug: 'truyen-thu', vote: 1, vid: 'may-8' });
j = await r.json();
assert.equal(j.votes, 50, 'bấm–bỏ–bấm cùng một máy không được làm số phiếu phồng lên (thực tế: ' + j.votes + ')');

/* ── 4. flush thành công: voters/got/chap đúng, ghi ĐÚNG MỘT lượt ───────── */
const { dayStr } = { dayStr: () => new Date().toISOString().slice(0, 10) };
const day = dayStr();
await post('/api/vote', { slug: 'truyen-chuong', vote: 1, vid: 'doc-gia-a', ch: 3 });
env.CZ_KV.puts.length = 0;
/* ép flush bằng lượt xem đủ ngưỡng 25 thay đổi (24 lượt vừa rồi + phiếu chờ + 1) */
for (let i = 0; i < 30; i++) await post('/api/view', { slug: 'truyen-xem-' + i, vid: 'v' + i });
assert.ok(statsPutCount() >= 1, 'đệm đủ ngưỡng phải flush (đã ghi ' + statsPutCount() + ' lượt)');
const st = await env.CZ_KV.get('stats', { type: 'json' });
assert.ok(st.items['truyen-thu'], 'bộ có phiếu phải có mặt trong khoá stats sau flush');
assert.equal(st.items['truyen-thu'].got.votes, 50, 'sau flush phải đủ 50 phiếu (thực tế: ' + st.items['truyen-thu'].got.votes + ')');
assert.equal(st.items['truyen-thu'].days[day].o, 50, 'phiếu phải ghi vào NGÀY đã bấm');
assert.equal(st.items['truyen-chuong'].chap['3'], 1, 'phiếu theo chương phải vào chap["3"]');
assert.equal(st.items['truyen-chuong'].got.votes, 1, 'phiếu chương cũng phải cộng vào tổng phiếu của bộ');

/* ── 5. ghi LỖI thì phiếu không mất ─────────────────────────────────────── */
env.CZ_KV.failPut = true;
await post('/api/vote', { slug: 'truyen-loi', vote: 1, vid: 'may-loi' });
for (let i = 0; i < 30; i++) await post('/api/view', { slug: 'xem-loi-' + i, vid: 'q' + i });
env.CZ_KV.failPut = false;
r = await worker.fetch(new Request('https://chuseoz-cms/api/stats'), env, ctx);
j = await r.json();
assert.ok(j.pendingVotes >= 1, 'flush lỗi thì phiếu phải QUAY LẠI hàng đợi (pendingVotes: ' + j.pendingVotes + ')');
assert.equal(j.items['truyen-loi'].votes, 1, 'phiếu của người bấm vẫn phải hiện sau khi flush lỗi');
/* và lần flush sau phải ghi được nó xuống KV */
for (let i = 0; i < 30; i++) await post('/api/view', { slug: 'xem-lai-' + i, vid: 'z' + i });
const st2 = await env.CZ_KV.get('stats', { type: 'json' });
assert.ok(st2.items['truyen-loi'], 'sau khi KV hết lỗi, phiếu trong hàng đợi phải được ghi xuống');

console.log('ĐẠT: hàng đợi phiếu gộp ghi (50 thích = 0 lượt ghi), số hiện ngay, không mất phiếu khi flush lỗi.');

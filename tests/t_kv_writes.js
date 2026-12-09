/* ============================================================================
   t_kv_writes.js · GIẢM LƯỢT GHI KV Ở ĐƯỜNG CỦA NGƯỜI DÙNG (09/12/2026)
   ----------------------------------------------------------------------------
   Cloudflare báo tài khoản đã dùng 50% hạn mức NGÀY của Workers KV operations
   (gói Free: 1.000 lượt GHI + 1.000 XOÁ + 1.000 LIST, reset 00:00 UTC).
   Đo bằng KV giả trên chính worker/cms.js (xem /tmp/m2.mjs khi làm) thì phần
   lớn hạn mức bị đốt bởi HÀNG RÀO, không phải bởi dữ liệu:
     A. mỗi người xem lần đầu trong ngày: 1 khoá `rl:view…` riêng + 1 lượt GHI;
     B. mỗi cú bấm thích: 1 khoá `rl:vote:<người>` + 1 lượt GHI (dù phiếu bầu
        KHÔNG ghi KV — đã nằm trong hàng đợi RAM từ 02/12);
     C. mỗi lần lưu chương: LIST toàn bộ khoá `push:` chỉ để biết “có ai nhận
        thông báo chưa”; cron còn LIST 144 lượt/ngày để dọn một hàng đợi rỗng.
   Bài này khoá bốn thay đổi, đo bằng số thao tác KV THẬT, không đọc mã nguồn:
     1. 5 người xem một bộ trong cùng khung ⇒ KHÔNG lượt ghi nào, tối đa 1 đọc;
     2. 5 người bấm thích ⇒ 0 lượt ghi, 0 lượt LIST;
     3. cron khi không có việc ⇒ 0 lượt GHI, 0 lượt LIST;
     4. lưu chương khi chưa có người nhận thông báo ⇒ 0 lượt LIST.
   Chạy: node tests/t_kv_writes.js
   ========================================================================== */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;

class FakeKV {
  constructor(seed = {}) {
    this.m = new Map(Object.entries(seed));
    this.reads = 0; this.writes = 0; this.lists = 0; this.deletes = 0; this.byKey = {};
  }
  async get(k, o) {
    this.reads++; this.byKey[k] = (this.byKey[k] || 0) + 1;
    const v = this.m.get(k); if (v === undefined) return null;
    if (o && o.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async getWithMetadata(k, o) { return { value: await this.get(k, o), metadata: null }; }
  async put(k, v) { this.writes++; this.byKey[k] = (this.byKey[k] || 0) + 1; this.m.set(k, { value: String(v) }); }
  async delete(k) { this.deletes++; this.m.delete(k); }
  async list({ prefix = '', limit = 1000 } = {}) {
    this.lists++;
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    return { keys: all.slice(0, limit).map((n) => ({ name: n })), list_complete: true };
  }
}

const reg = { rev: 'r1', lib: [{ slug: 'truyen-a', title: 'A', author: 'X', chapters: 2, status: 'published' }] };
const book = { slug: 'truyen-a', title: 'A', chapters: [{ t: 'C1', html: '<p>x</p>' }, { t: 'C2', html: '<p>y</p>' }] };
const kv = new FakeKV({ registry: { value: JSON.stringify(reg) }, 'book:truyen-a': { value: JSON.stringify(book) } });
const env = { ADMIN_KEY: 'k'.repeat(30), CZ_KV: kv, BLOG: 'https://b.blogspot.com', ALLOW_ORIGIN: 'https://web.test' };
/* ctx KHÔNG chờ: đúng như Cloudflare — hẹn giờ ghi chạy nền, không tính vào lượt
   đồng bộ. (Bản đo đầu tiên của tôi chờ waitUntil nên thấy “5 người = 5 ghi” và
   tưởng bản sửa không có tác dụng; thực ra đó là các lượt ghi HẸN GIỜ.) */
const ctx = { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); } };
async function call(method, p, body, extra) {
  const h = Object.assign({ origin: 'https://web.test' }, extra || {});
  if (body !== undefined) h['content-type'] = 'application/json';
  const req = new Request('https://cms.test' + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await worker.fetch(req, env, ctx);
  const txt = await res.text();
  let j = null; try { j = JSON.parse(txt); } catch (e) {}
  return { status: res.status, body: j };
}
const snap = () => ({ r: kv.reads, w: kv.writes, l: kv.lists, d: kv.deletes });
const delta = (a, b) => ({ reads: b.r - a.r, writes: b.w - a.w, lists: b.l - a.l, deletes: b.d - a.d });

const bad = [];
const ok = (c, m) => { if (!c) bad.push(m); };

/* ---------- 1. năm người xem cùng một bộ ---------- */
{
  const a = snap();
  for (let i = 0; i < 5; i++) await call('POST', '/api/view', { slug: 'truyen-a', vid: 'may-x' + i, ch: 1 });
  const d = delta(a, snap());
  ok(d.writes === 0, '5 người xem cùng một bộ trong cùng khung KHÔNG được ghi KV (thấy ' + d.writes + ' lượt ghi; bản cũ: 5)');
  ok(d.reads <= 1, '5 người xem chỉ được ĐỌC KV tối đa 1 lần — bộ đếm gộp lô nằm trong RAM (thấy ' + d.reads + ')');
  ok(!Object.keys(kv.byKey).some((k) => /^rl:view-ip:/.test(k)), 'không còn khoá chặn theo TỪNG IP cho lượt xem (khoá cũ đốt 1 ghi/người)');
}

/* ---------- 2. năm người bấm thích ---------- */
{
  const a = snap();
  for (let i = 0; i < 5; i++) await call('POST', '/api/vote', { slug: 'truyen-a', vid: 'may-y' + i, ch: 1, vote: 1 });
  const d = delta(a, snap());
  ok(d.writes === 0, '5 người bấm thích KHÔNG được ghi KV (thấy ' + d.writes + '; bản cũ: 5 khoá rl:vote:<người>)');
  ok(d.lists === 0, 'bấm thích không được LIST');
  ok(!Object.keys(kv.byKey).some((k) => /^rl:vote:a:/.test(k)), 'không còn khoá chặn theo TỪNG NGƯỜI khi bỏ phiếu');
}

/* ---------- 3. cron khi không có việc ---------- */
{
  const a = snap();
  for (let i = 0; i < 6; i++) await worker.scheduled({ cron: '*/10 * * * *' }, env, ctx);
  await new Promise((r) => setTimeout(r, 200));
  const d = delta(a, snap());
  ok(d.writes === 0, 'cron lúc rảnh KHÔNG được ghi KV (thấy ' + d.writes + ')');
  ok(d.lists === 0, 'cron lúc rảnh KHÔNG được LIST — bản cũ LIST toàn bộ `push:` (144 lượt/ngày = đúng trần LIST) (thấy ' + d.lists + ')');
}

/* ---------- 4. lưu chương khi chưa có người nhận thông báo ---------- */
{
  /* không có sub nào trong KV ⇒ enqueuePush phải không LIST */
  const a = snap();
  const r = await call('PUT', '/api/book/truyen-a/chapter', { index: 1, chapter: { t: 'C1', html: '<p>sửa</p>' } }, { 'x-admin-key': env.ADMIN_KEY });
  const d = delta(a, snap());
  ok(r.status === 200, 'lưu chương phải thành công (thấy ' + r.status + ')');
  ok(d.lists === 0, 'lưu chương không được LIST toàn KV để dò người nhận thông báo (thấy ' + d.lists + ' lượt LIST)');
}

if (bad.length) { console.error('✗ t_kv_writes.js — ' + bad.length + ' lỗi:'); bad.forEach((m, i) => console.error('  ' + (i + 1) + '. ' + m)); process.exit(1); }
console.log(JSON.stringify({
  bai: 't_kv_writes.js', dat: 1, loi: 0,
  ghiChu: 'gộp lô bộ đếm lượt xem (0 ghi/5 người), bỏ khoá chặn theo từng người khi bỏ phiếu, cron rảnh không LIST, lưu chương không LIST',
}, null, 1));

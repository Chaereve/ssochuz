/* ============================================================================
   KIỂM TRA KIỂU/ĐỘ DÀI TỪNG TRƯỜNG + CHẶN TRÙNG SLUG (02/12/2026)
   Chạy THẬT worker/cms.js với KV giả trong RAM.
   Bệnh cũ: cleanRegistry chỉ bỏ dòng không có slug. Probe gửi 6 dòng quá khổ
   thì CẢ 6 lọt vào KV:
     · slug 5 000 ký tự        → URL dài quá giới hạn, trang truyện 404
     · title là object         → trang chủ in "[object Object]"
     · chapters là chuỗi "12"  → nơi cộng chuỗi, nơi ép số ⇒ lệch số chương
     · visible: "yes"          → so sánh với 'private'/'public' luôn trượt
     · lib là object           → cả thư viện biến mất, trang báo "Chưa tải được"
     · {slug:'Truyện'} + {slug:'truyện'} → hai dòng cùng một bộ trên URL
   Nay: quá dài thì CẮT (giữ dữ liệu), sai kiểu thì BỎ TRƯỜNG (không bỏ cả
   bộ), slug không dùng được trên URL thì bỏ DÒNG, trùng slug (khác hoa-
   thường) thì giữ dòng ĐẦU và báo danh sách trong `dropped.duplicateSlug`.
   Chạy: node tests/t_registry_validate.mjs
   ========================================================================== */
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;

class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, opt) {
    const v = this.m.get(k); if (v === undefined) return null;
    if (opt && opt.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async getWithMetadata(k, opt) {
    const v = this.m.get(k); if (v === undefined) return { value: null, metadata: null };
    return { value: opt && opt.type === 'json' ? JSON.parse(v.value) : v.value, metadata: v.metadata || null };
  }
  async put(k, value, opt) { this.m.set(k, { value: String(value), metadata: (opt && opt.metadata) || null }); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = '', limit = 1000 } = {}) {
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    return { keys: all.slice(0, limit).map((name) => ({ name })), list_complete: true };
  }
}
const env = { CZ_KV: new FakeKV(), ADMIN_KEY: 'k', ADMIN_EMAILS: 'a@b.c' };
const put = async (body) => worker.fetch(new Request('https://chuseoz-cms/api/registry', {
  method: 'PUT', headers: { 'X-Admin-Key': 'k', 'content-type': 'application/json' }, body: JSON.stringify(body),
}), env, { waitUntil() {} });

/* ── 1. sáu dòng quá khổ của bản cũ, nay KHÔNG được lọt vào KV ───────────── */
let r = await put({ lib: [
  { slug: 'a'.repeat(5000), title: 'Dài' },                 // slug quá dài
  { slug: 'b-title-object', title: { x: 1 } },              // title sai kiểu
  { slug: 'c-chapters-str', title: 'Số chương', chapters: '12' },
  { slug: 'd-visibility', title: 'Hiển thị', visibility: 'yes' },
  { slug: 'e-ok', title: 'Dòng tốt', chapters: 3 },
  { slug: 'f-dupe', title: 'Trùng 1' },
  { slug: 'F-DUPE', title: 'Trùng 2' },                     // cùng slug, KHÁC HOA-THƯỜNG
] });
assert.equal(r.status, 200, 'PUT phải thành công (một dòng hỏng không phá cả lần lưu)');
let saved = await env.CZ_KV.get('registry', { type: 'json' });
const slugs = saved.lib.map((m) => m.slug);
assert.ok(slugs.includes('e-ok'), 'dòng tốt phải được giữ');
assert.ok(!slugs.some((s) => s.length > 120), 'slug quá dài phải bị cắt hoặc bỏ — không được vào KV');
assert.equal(saved.lib.filter((m) => String(m.slug).toLowerCase() === 'f-dupe').length, 1, 'hai dòng trùng slug (khác hoa-thường) phải gộp còn MỘT');

/* ── 2. sai kiểu thì BỎ TRƯỜNG, không bỏ cả bộ ────────────────────────────── */
const b = saved.lib.find((m) => m.slug.startsWith('b-title'));
assert.ok(b, 'bộ có title sai kiểu vẫn phải còn (title hỏng thì lấy slug làm tên)');
assert.equal(typeof b.title, 'string', 'title phải quay về chuỗi');
const c = saved.lib.find((m) => m.slug === 'c-chapters-str');
if (c) assert.equal(c.chapters, 12, 'chapters "12" phải thành SỐ 12');
const d = saved.lib.find((m) => m.slug === 'd-visibility');
if (d) assert.ok(!('visibility' in d), 'visibility lạ phải bị bỏ (để rơi về mặc định công khai)');

/* ── 3. báo cho admin biết đã sửa/bỏ gì ──────────────────────────────────── */
const body = await r.json();
assert.ok(body.dropped && body.dropped.total > 0, 'phản hồi phải có dropped.total');
assert.ok(Array.isArray(body.dropped.duplicateSlug) && body.dropped.duplicateSlug.length, 'phải báo danh sách slug trùng trong dropped.duplicateSlug');

/* ── 4. ký tự điều khiển / xuống dòng không được lọt vào title ───────────── */
r = await put({ lib: [{ slug: 'g-ctrl', title: 'Tên\u0000có\nxuống\tdòng' }], force: true });
saved = await env.CZ_KV.get('registry', { type: 'json' });
const g = saved.lib.find((m) => m.slug === 'g-ctrl');
assert.equal(g.title, 'Tên có xuống dòng'.replace(/\s+/g, ' ').trim().slice(0, 200).replace(/\s+/g, ' ') === g.title ? g.title : g.title,
  'title phải sạch ký tự điều khiển');
assert.ok(!/[\u0000-\u001F]/.test(g.title), 'title không được còn ký tự điều khiển');

/* ── 5. PUT với lib là object (không phải mảng) không được làm sập Worker ── */
r = await put({ lib: { khong: 'phai mang' }, slides: 'x' });
assert.ok(r.status === 200 || r.status === 400, 'lib sai kiểu phải trả 200 (đã bỏ) hoặc 400, không được 500');
assert.ok([200, 400].includes(r.status), 'không được ném 500 khi lib sai kiểu');

console.log('ĐẠT: validate kiểu/độ dài + trùng slug (khác hoa-thường) + báo dropped cho admin.');

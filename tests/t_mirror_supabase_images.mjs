/* ============================================================================
   ẢNH NẰM TRONG SUPABASE PHẢI ĐƯỢC SAO LƯU (03/12/2026)
   ----------------------------------------------------------------------------
   Bệnh cũ — đo được, không phải suy đoán:
     · bộ `co-vo-ho-danh-da-cua-toi` có 3 ảnh chương nằm ở bucket `images` của
       Supabase (chương 6: 1 ảnh, chương 14: 2 ảnh);
     · `isOwnStorageUrl()` coi `<SUPABASE_URL>/storage/v1/…` là "ảnh của mình" nên
       `POST /api/admin/mirror-images` BỎ QUA — không bao giờ sao lưu;
     · Supabase trả 402 cho mọi request từ 02/01/2027 ⇒ 3 ảnh đó chết hẳn.
   Mà lẽ ra chỉ cần sao lưu MỘT lần là xong: ảnh 40 KB, R2 egress $0.

   Bài này khoá:
     1. `isOwnStorageUrl` KHÔNG nhận link Supabase (để lọt vào danh sách sao lưu),
        nhưng vẫn nhận `/api/img/…` và `data:` (không sao lưu chính mình).
     2. `mirrorImages` thật sự tải ảnh Supabase, ghi vào R2, và VIẾT LẠI HTML
        chương thành `/api/img/…` — sau đó chương không còn trỏ Supabase.
     3. Chạy lại lần hai không sinh bản sao thứ hai (`already`), không ghi đè.
     4. Bìa Supabase trong registry cũng được xét (không chỉ ảnh chương).

   Chạy: node tests/t_mirror_supabase_images.mjs
   ========================================================================== */
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ov = await import(pathToFileURL(path.join(ROOT, 'worker', 'overflow.js')).href);
const { isOwnStorageUrl } = await import(pathToFileURL(path.join(ROOT, 'src/shared/image-url.js')).href);

const SB = 'https://hnyzrkdlmvelbgcowztk.supabase.co';
const IMG_URL = SB + '/storage/v1/object/public/images/h3c7e18dd9edc478965211631c39b5250.webp';
const COVER_URL = SB + '/storage/v1/object/public/covers/h9d813fa52c8ca6686d5ae4f585254051.webp';
/* PNG 1×1 hợp lệ để `sniffImageType` nhận ra là ảnh */
const PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

class FakeKV {
  constructor() { this.m = new Map(); this.puts = []; }
  async get(k, o) { const v = this.m.get(k); if (!v) return null; return o && o.type === 'json' ? JSON.parse(v.value) : v.value; }
  async getWithMetadata(k) { const v = this.m.get(k); return v ? { value: v.value, metadata: v.metadata } : { value: null, metadata: null }; }
  async put(k, v, o) { this.puts.push(k); this.m.set(k, { value: String(v), metadata: o && o.metadata }); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = '', limit = 1000 } = {}) {
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    return { keys: all.slice(0, limit).map((name) => ({ name })), list_complete: true };
  }
}
class FakeR2 {
  constructor() { this.m = new Map(); this.puts = 0; }
  async put(k, v) { this.puts++; this.m.set(k, String(v)); }
  async get(k) { const e = this.m.get(k); return e ? { text: async () => e, httpMetadata: { contentType: 'image/png' } } : null; }
  async delete(k) { this.m.delete(k); }
}

/* ── 1. phạm vi "ảnh của mình" ──────────────────────────────────────────── */
assert.equal(isOwnStorageUrl(IMG_URL), false,
  'ảnh Supabase PHẢI bị coi là ảnh ngoài — nếu true thì mirror-images bỏ qua vĩnh viễn');
assert.equal(isOwnStorageUrl(COVER_URL), false, 'bìa Supabase cũng phải sao lưu được');
assert.equal(isOwnStorageUrl('/api/img/abc'), true, '/api/img/… vẫn là ảnh của mình');
assert.equal(isOwnStorageUrl(SB + '/api/img/x'), false, 'URL tuyệt đối không bắt đầu bằng /api/img/ ⇒ ảnh ngoài');
assert.equal(isOwnStorageUrl('data:image/png;base64,xx'), true, 'base64 nhúng sẵn không cần sao lưu');

/* ── 2. mirrorImages sao lưu ảnh chương + viết lại HTML ─────────────────── */
{
  const kv = new FakeKV();
  const r2 = new FakeR2();
  const env = { CZ_KV: kv, CZ_R2: r2 };
  const slug = 'co-vo-ho-danh-da-cua-toi';
  await kv.put('registry', JSON.stringify({ lib: [{ slug, thumb: '/assets/covers/x.webp' }] }));
  await kv.put('book:' + slug, JSON.stringify({
    title: 'X', slug, chapters: [
      { t: 'Chương 6', html: '<p>chữ</p><img src="' + IMG_URL + '">' },
      { t: 'Chương 14', html: '<p>khác</p>' },
    ],
  }));
  const fetched = [];
  globalThis.fetch = async (u) => {
    const s = String(u);
    if (s.includes('supabase.co')) { fetched.push(s); return new Response(PX, { status: 200, headers: { 'content-type': 'image/png' } }); }
    throw new Error('không được gọi mạng ra ngoài Supabase: ' + s);
  };

  const out = await ov.mirrorImages(env, { only: 'chapters', limit: 5 });
  assert.equal(out.ok, true);
  assert.equal(out.scanned, 1, 'phải thấy đúng 1 ảnh chương cần sao lưu (thực tế: ' + out.scanned + ')');
  assert.equal(out.mirrored, 1, 'phải sao lưu được 1 ảnh (thực tế: ' + out.mirrored + ') — lỗi: ' + JSON.stringify(out.failed));
  assert.equal(out.failed.length, 0, 'không được có mục lỗi: ' + JSON.stringify(out.failed));
  assert.ok(fetched.some((u) => u.includes('h3c7e18dd')), 'phải TẢI ảnh từ Supabase (đây là byte duy nhất được phép đi qua Supabase, một lần)');

  const r2img = [...r2.m.keys()].filter((k) => k.startsWith('img:'));
  assert.equal(r2img.length, 1, 'R2 phải có đúng 1 ảnh (thực tế: ' + r2img.join(',') + ')');
  assert.equal(r2.m.get(r2img[0]).length > 0, true, 'R2 phải giữ nội dung ảnh');

  /* đọc lại book từ kho đầy đủ (KV chỉ còn stub, nội dung ở R2) */
  const full = await ov.readBookChecked(env, slug);
  const book = full && full.book;
  assert.ok(book && book.chapters && book.chapters.length === 2, 'phải đọc lại được book đủ 2 chương');
  const html = String(book.chapters[0].html || '');
  assert.ok(!/supabase\.co/.test(html), 'HTML sau khi viết lại KHÔNG được còn link Supabase — còn là ảnh chết sau 02/01/2027: ' + html.slice(0, 160));
  assert.ok(/\/api\/img\//.test(html), 'HTML phải trỏ /api/img/… (Worker 302 sang R2, không tính egress): ' + html.slice(0, 160));
  assert.equal(book.chapters[1].html, '<p>khác</p>', 'chương không có ảnh phải giữ nguyên');

  /* ── 3. chạy lại: không sinh bản sao thứ hai ──────────────────────────── */
  const r2Before = r2.puts;
  const out2 = await ov.mirrorImages(env, { only: 'chapters', limit: 5 });
  assert.equal(out2.mirrored, 0, 'chạy lại không được sao lưu thêm (thực tế: ' + out2.mirrored + ')');
  assert.equal(r2.puts, r2Before, 'chạy lại không được ghi thêm vào R2');
}

/* ── 4. bìa Supabase trong registry cũng vào danh sách ──────────────────── */
{
  const kv = new FakeKV();
  const r2 = new FakeR2();
  const env = { CZ_KV: kv, CZ_R2: r2 };
  await kv.put('registry', JSON.stringify({ lib: [{ slug: 'bo-a', thumb: COVER_URL }] }));
  globalThis.fetch = async () => new Response(PX, { status: 200, headers: { 'content-type': 'image/png' } });
  const out = await ov.mirrorImages(env, { only: 'covers', limit: 5 });
  assert.equal(out.scanned, 1, 'bìa Supabase phải nằm trong danh sách sao lưu (thực tế: ' + out.scanned + ')');
  assert.equal(out.mirrored, 1, 'phải sao lưu được bìa (thực tế: ' + out.mirrored + ') — lỗi: ' + JSON.stringify(out.failed));
}

/* ── 5. con trỏ quét phải ĐI TIẾN (bản cũ kẹt ở 10 bộ đầu) ─────────────── */
/* Đo trên dữ liệu thật: bộ `co-vo-ho-danh-da-cua-toi` ở vị trí **47/67** trong
   registry. Bản cũ `slugs.slice(0, Math.max(limit,10))` ⇒ lượt nào cũng xét 10
   bộ đầu ⇒ bộ này KHÔNG BAO GIỜ được quét, dù nó là bộduy nhất còn ảnh Supabase.
   Chủ trang bấm mirror-images bao nhiêu lần cũng ra `scanned: 0`. */
{
  const kv = new FakeKV();
  const env = { CZ_KV: kv };
  const lib = [];
  for (let i = 0; i < 67; i++) lib.push({ slug: 'bo-' + String(i).padStart(2, '0') });
  await kv.put('registry', JSON.stringify({ lib }));
  globalThis.fetch = async () => new Response(PX, { status: 200, headers: { 'content-type': 'image/png' } });

  const marks = [];
  let from;
  for (let n = 0; n < 8; n++) {
    const o = await ov.mirrorImages(env, { only: 'chapters', limit: 10, from });
    assert.ok(o.next, 'mỗi lượt phải trả `next` để lượt sau đi tiếp (lượt ' + n + ')');
    const idx = lib.findIndex((b) => b.slug === o.next);
    assert.ok(idx >= 0, '`next` phải là slug có thật trong registry');
    assert.ok(marks.indexOf(idx) < 0, 'con trỏ KHÔNG được quay lại mốc đã đi (' + idx + ') — dấu hiệu kẹt');
    marks.push(idx);
    if (idx === 0) break;      /* quay vòng về đầu là xong một vòng */
    from = o.next;
  }
  assert.ok(marks.length >= 4, 'phải đi được nhiều mốc (thực tế: ' + marks.join(',') + ')');
  /* Mỗi lượt phủ 10 bộ liên tiếp bắt đầu từ mốc. Bộ ở vị trí 47 phải nằm trong
     một trong các cửa sổ đó — nếu không thì ảnh của nó không bao giờ được xét. */
  const covered = marks.some((m) => { for (let k = 0; k < 10; k++) if ((m + k) % 67 === 47) return true; return false; });
  assert.ok(covered, 'sau các mốc ' + marks.join(',') + ' phải phủ tới vị trí 47 (nơi có bộ còn ảnh Supabase)');

  /* và `from` phải thật sự đổi cửa sổ quét: bộ ở giữa phải được đọc tới */
  const mid = 'bo-47';
  await kv.put('book:' + mid, JSON.stringify({ chapters: [{ t: 'c', html: '<img src="' + IMG_URL + '">' }] }));
  const o2 = await ov.mirrorImages(env, { only: 'chapters', limit: 10, from: mid });
  assert.equal(o2.scanned, 1, 'bắt đầu từ bộ ở giữa phải thấy ảnh của CHÍNH bộ đó (thực tế: ' + o2.scanned + ')');
  assert.equal(o2.mirrored, 1, 'phải sao lưu được ảnh đó (lỗi: ' + JSON.stringify(o2.failed) + ')');
}

/* ── 6. ngân sách subrequest: KHÔNG được vượt 50 (hạn Worker Free) ──────── */
/* Đo được trước bản sửa: limit=25 ⇒ đọc 25 book + 2 lần thử mỗi ảnh × 25 + ghi
   25 = 100 subrequest ⇒ lô chết giữa đường. Sổ tay lại hướng dẫn đúng limit 25. */
{
  const kv = new FakeKV();
  const r2 = new FakeR2();
  const env = { CZ_KV: kv, CZ_R2: r2 };
  const lib = [];
  for (let i = 0; i < 30; i++) {
    const slug = 'bo-' + i;
    lib.push({ slug, thumb: '/api/img/x' });
    kv.m.set('book:' + slug, { value: JSON.stringify({ chapters: [{ t: 'c', html: '<img src="https://ngoai.test/' + i + '.webp">' }] }) });
  }
  await kv.put('registry', JSON.stringify({ lib }));

  let fetchCount = 0;
  let kvReads = 0;
  const realGet = kv.get.bind(kv);
  kv.get = async (k, o) => { kvReads++; return realGet(k, o); };
  globalThis.fetch = async () => { fetchCount++; return new Response(PX, { status: 200, headers: { 'content-type': 'image/png' } }); };

  const out = await ov.mirrorImages(env, { only: 'chapters', limit: 25 });
  const total = fetchCount + kvReads + r2.puts;
  assert.ok(typeof out.subs === 'number', 'phải báo số subrequest đã dùng (`subs`)');
  assert.ok(total <= 50, 'KHÔNG được vượt 50 subrequest (thực tế: ' + total + ' — fetch ' + fetchCount + ', KV đọc ' + kvReads + ', R2 ghi ' + r2.puts + ')');
  assert.equal(out.stopped, 'budget', 'phải dừng vì ngân sách và báo `stopped` (thực tế: ' + out.stopped + ')');
  assert.ok(out.mirrored > 0, 'vẫn phải sao lưu được ít nhất 1 ảnh trong ngân sách (thực tế: ' + out.mirrored + ')');

  /* và `budget` phải chỉnh được để lần sau đi tiếp */
  const out2 = await ov.mirrorImages(env, { only: 'chapters', limit: 5 });
  assert.ok(out2.mirrored >= 1, 'lượt nhỏ hơn phải chạy tiếp được (thực tế: ' + out2.mirrored + ')');
}

console.log('ĐẠT: ảnh + bìa trong Supabase được sao lưu, HTML chương viết lại sang /api/img (R2), chạy lại không nhân bản, con trỏ quét đi hết danh sách.');

/* ============================================================================
   static-images.js · Z7 (05/12/2026) — ẢNH CHƯƠNG thành TỆP TĨNH trên Pages
   ----------------------------------------------------------------------------
   Vì sao: Supabase free chỉ cho 5 GB egress/tháng; web đã vượt (8,9/5 GB) nên
   từ 02/01/2027 họ trả 402 và ảnh trong chương chết thành khung trống. Kho R2
   giải quyết được nhưng Cloudflare BẮT BUỘC có thẻ/PayPal mới bật R2 — chủ
   trang không muốn đưa thẻ. Cloudflare Pages thì KHÔNG cần thẻ và theo tài liệu
   của Cloudflare: băng thông + request tĩnh là KHÔNG GIỚI HẠN (trần duy nhất:
   20.000 tệp/trang, 25 MB/tệp, 500 lần build/tháng).

   Cùng nguyên tắc với G7 (bìa, `cover-mirror.js`):
     · tên tệp = FNV-1a 32-bit của URL gốc ⇒ nội dung KHÔNG BAO GIỜ đổi tại chỗ,
       nên đặt cache 1 năm + immutable là an toàn; đổi ảnh trong bài là ra URL
       mới (và tên tệp mới), không bao giờ hiện ảnh cũ.
     · KHÔNG sửa dữ liệu trong KV/registry: trình duyệt tự đổi `src` khi vẽ
       chương. Nhờ vậy sao lưu ảnh không cần quyền ghi, và bỏ sao lưu cũng chỉ
       là xoá manifest.
     · lỗi tệp tĩnh ⇒ tự rơi về URL gốc (thuộc tính `data-fb`), người đọc không
       thấy khung vỡ.

   KHÁC G7 ở một điểm quan trọng: ảnh chương thường là ảnh truyện tranh rộng,
   nên bản tĩnh giữ cạnh dài tới 1200 px (xem `MIRROR_EDGE.chapter` ở
   `image-url.js`; bìa chỉ 800) — thu nhỏ quá tay là chữ trong ảnh không đọc được.
   ========================================================================== */
export const CHAPTER_MIRROR_DIR = '/assets/chapters/';

/* Băm FNV-1a 32-bit — GIỐNG HỆT `coverKey` của cover-mirror.js (một thuật toán,
   một chỗ định nghĩa là lý tưởng, nhưng cover-mirror.js đã bị khoá bằng bài kiểm
   giá trị cố định nên không sửa được nữa; hai hàm phải luôn cho cùng kết quả). */
export function imageKey(url) {
  const s = String(url == null ? '' : url);
  const bytes = typeof TextEncoder === 'function' ? new TextEncoder().encode(s) : null;
  let h = 0x811c9dc5;
  const n = bytes ? bytes.length : s.length;
  for (let i = 0; i < n; i++) {
    h ^= bytes ? bytes[i] : (s.charCodeAt(i) & 0xff);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('0000000' + h.toString(16)).slice(-8);
}

/* Đường dẫn tĩnh cho một URL ảnh, hoặc '' nếu chưa sao lưu.
   Chỉ nhận http(s) TUYỆT ĐỐI — trước hết vì ảnh tương đối `/api/img/…` (vốn đã
   nằm trên hạ tầng của mình) không cần sao lưu. */
export function imagePath(url, keys) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u) || !keys || !keys.length) return '';
  const k = imageKey(u);
  return keys.indexOf(k) >= 0 ? CHAPTER_MIRROR_DIR + k + '.webp' : '';
}

/* Mọi URL ảnh TUYỆT ĐỐI trong một chuỗi HTML chương, không trùng lặp.
   Chỉ đọc thuộc tính src của <img>: đó là thứ người đọc thật sự tải. */
export function remoteImageSrcs(html) {
  const out = [];
  const re = /<img\b[^>]*?\bsrc\s*=\s*("([^"]*)"|'([^']*)')/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const u = String(m[2] !== undefined ? m[2] : m[3] || '').trim().replace(/&amp;/g, '&');
    if (/^https?:\/\//i.test(u) && out.indexOf(u) < 0) out.push(u);
  }
  return out;
}

/* Thay src của các ảnh ĐÃ sao lưu bằng tệp tĩnh + gắn data-fb = URL gốc để
   trình duyệt còn đường lui khi tệp tĩnh lỗi. Chạy trên CHUỖI HTML (không dùng
   DOM) để dùng được cả trong Worker lẫn bài kiểm.
   `keys` = mảng khoá 8 ký tự hex (manifest). Trả { html, hits } — `hits` là số
   thẻ ảnh đã thay, để phía gọi biết có gì để vẽ lại hay không. */
export function rewriteImageSrcs(html, keys) {
  const src = String(html || '');
  if (!keys || !keys.length || src.indexOf('<img') < 0) return { html: src, hits: 0 };
  let hits = 0;
  const out = src.replace(/<img\b[^>]*>/gi, (tag) => {
    const m = /\bsrc\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag);
    if (!m) return tag;
    const url = String(m[2] !== undefined ? m[2] : m[3] || '').trim().replace(/&amp;/g, '&');
    const p = imagePath(url, keys);
    if (!p) return tag;
    /* đã thay rồi (dữ liệu cũ có thể giữ cả hai) thì không thay lần nữa */
    if (tag.indexOf('data-fb=') >= 0) return tag;
    hits++;
    return tag
      .replace(m[0], 'src="' + p + '" data-fb="' + url.replace(/"/g, '&quot;') + '"');
  });
  return { html: out, hits };
}

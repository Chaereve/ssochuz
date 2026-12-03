#!/usr/bin/env node
/* Đo nguồn egress Supabase — chạy KHÔNG cần secret, KHÔNG ghi gì.
 *
 *   node tools/do_supabase.mjs
 *   node tools/do_supabase.mjs --origin https://ssochuz.pages.dev
 *
 * Ba phép đo, mỗi phép trả lời một câu hỏi khác nhau:
 *   A. Registry tĩnh: còn bao nhiêu URL trỏ Supabase? (mỗi lượt tải = egress)
 *   B. Endpoint công khai: /api/health + /api/auth/config trả gì? (project có
 *      bị ghim, có dùng Storage/overflow không)
 *   C. Ước lượng egress theo từng nguồn, dựa trên số đo THẬT ở A + số bộ/chương.
 *
 * KHÔNG đo được egress thật của trình duyệt (auth/v1) từ đây — cái đó chỉ
 * Supabase Dashboard → Usage → Egress (theo dịch vụ) trả lời được. Nhưng A và B
 * đủ để loại trừ/khẳng định nguồn Storage và overflow.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argOrigin = (() => {
  const i = process.argv.indexOf('--origin');
  return i > 0 ? String(process.argv[i + 1] || '').replace(/\/+$/, '') : '';
})();

const KB = 1024, MB = 1024 * 1024;
const fmt = (n) => (n >= MB ? (n / MB).toFixed(2) + ' MB' : (n / KB).toFixed(1) + ' KB');
const pct = (a, b) => (b ? ((a / b) * 100).toFixed(1) + '%' : '—');

/* FNV-1a 8 ký tự — PHẢI khớp src/shared/cover-mirror.js `coverKey()` */
function coverKey(url) {
  const b = Buffer.from(String(url == null ? '' : url), 'utf8');
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return ('0000000' + h.toString(16)).slice(-8);
}

const reg = JSON.parse(readFileSync(path.join(ROOT, 'data/registry.json'), 'utf8'));
const lib = Array.isArray(reg.lib) ? reg.lib : [];
const manifest = JSON.parse(readFileSync(path.join(ROOT, 'src/shared/covers-manifest.json'), 'utf8'));
const keys = new Set(manifest.keys || []);

/* ---------- A. URL Supabase trong registry ---------- */
const sbUrls = new Map();       /* url → { slides: [], books: 0, mirrored: bool } */
const sbBooks = [];
for (const b of lib) {
  const urls = new Set();
  for (const k of ['thumb', 'slide', 'cover', 'cover_image_url']) {
    const v = b[k];
    if (typeof v === 'string' && /supabase\.co/.test(v)) urls.add(v);
  }
  if (!urls.size) continue;
  sbBooks.push(b.slug);
  for (const u of urls) {
    const e = sbUrls.get(u) || { books: 0, mirrored: keys.has(coverKey(u)) };
    e.books++;
    sbUrls.set(u, e);
  }
}

const mirrored = [...sbUrls.values()].filter((e) => e.mirrored).length;
const coversDir = path.join(ROOT, 'assets/covers');
const staticCovers = (() => {
  try { return readdirSync(coversDir).filter((f) => /\.webp$/.test(f)); } catch { return []; }
})();
const coversBytes = staticCovers.reduce((s, f) => {
  try { return s + statSync(path.join(coversDir, f)).size; } catch { return s; }
}, 0);

/* ảnh API /api/img (qua Worker → có thể là Supabase qua overflow) */
let apiImgRefs = 0;
for (const b of lib) {
  for (const k of ['thumb', 'slide', 'cover']) {
    if (typeof b[k] === 'string' && /\/api\/img\//.test(b[k])) apiImgRefs++;
  }
}

console.log('══ A. Storage — bìa Supabase ═════════════════════════════════════');
console.log(`  Số bộ trong registry            : ${lib.length}`);
console.log(`  Bộ còn trỏ Supabase             : ${sbBooks.length}  (${pct(sbBooks.length, lib.length)})`);
console.log(`  URL Supabase riêng biệt         : ${sbUrls.size}`);
console.log(`  URL đã có bản tĩnh trong repo   : ${mirrored}/${sbUrls.size}` + (mirrored === sbUrls.size ? '  ✅ phủ 100%' : '  ⚠ CÒN THIẾU'));
console.log(`  Ảnh bìa tĩnh sẵn có             : ${staticCovers.length} tệp · ${fmt(coversBytes)}`);
console.log(`  Tham chiếu /api/img/ (qua Worker): ${apiImgRefs}`);
if (mirrored < sbUrls.size) {
  for (const [u, e] of sbUrls) if (!e.mirrored) console.log(`    ⚠ chưa phủ: ${u}`);
}

/* ---------- C. Ước lượng egress ---------- */
console.log('');
console.log('══ B. Ước lượng egress theo nguồn (tính bằng MB/tháng) ══════════════');

/* Kích thước ảnh bìa thật: đo từ tệp tĩnh cùng khoá; thiếu thì dùng trung bình */
const avgCover = staticCovers.length ? coversBytes / staticCovers.length : 30 * KB;
const slideAvg = avgCover * 1.5;   /* ảnh "slide" là bản lớn hơn */

const viewsPerDay = Number(process.env.GUESS_VIEWS_PER_DAY || 0);
if (!viewsPerDay) {
  console.log('  (đặt GUESS_VIEWS_PER_DAY=… để có con số cụ thể, ví dụ 300)');
}

const rows = [];
/* Storage: mỗi lượt mở trang chủ tải mọi thẻ đang hiện. Chỉ tính 6 bộ còn Supabase. */
const homeCoversMB = (sbUrls.size * avgCover) / MB;
rows.push(['Bìa Supabase', `${sbUrls.size} ảnh × ${fmt(avgCover)}`, homeCoversMB,
  sbUrls.size ? 'mỗi lượt mở trang chủ có bộ đó trong khối đầu' : 'không còn — đã phủ tĩnh']);

/* Auth: mỗi lần tải trang có phiên ⇒ SDK gọi auth/v1 để refresh/kiểm phiên.
   Supabase Auth trả về cỡ ~1–3 KB JSON cho /token, ~0,5–1 KB cho /user. Giả định 2 KB. */
const authKB = 2;
rows.push(['Auth (auth/v1)', '≈2 KB mỗi lượt refresh/tải trang', authKB / 1024,
  'autoRefreshToken:true ⇒ mỗi lần mở trang có phiên là 1 lượt']);

/* Overflow: mỗi lượt đọc sách không cache = cả JSON bộ. */
let avgBookMB = 0, bookCount = 0;
const bookDir = path.join(ROOT, 'data/book');
try {
  for (const f of readdirSync(bookDir)) {
    if (!/\.json$/.test(f)) continue;
    avgBookMB += statSync(path.join(bookDir, f)).size / MB;
    bookCount++;
  }
  if (bookCount) avgBookMB /= bookCount;
} catch { /* bỏ qua */ }
rows.push(['Overflow (ssochuz_blobs)', `≈${avgBookMB.toFixed(2)} MB mỗi bộ đọc nguội`, avgBookMB,
  'chỉ khi Worker KHÔNG cache được; cache biên đã có']);

console.log('  ' + 'nguồn'.padEnd(30) + 'đơn giá'.padEnd(30) + 'MB/lượt');
for (const [name, unit, mb, note] of rows) {
  console.log('  ' + name.padEnd(30) + unit.padEnd(30) + mb.toFixed(3));
  console.log('  ' + ''.padEnd(30) + '↳ ' + note);
}

if (viewsPerDay) {
  console.log('');
  console.log(`  Với ${viewsPerDay} lượt xem/ngày (×30 ngày):`);
  let total = 0;
  for (const [name, , mb] of rows) {
    const m = mb * viewsPerDay * 30;
    total += m;
    console.log(`    ${name.padEnd(30)} ${m.toFixed(0)} MB`);
  }
  console.log(`    ${'TỔNG (thô)'.padEnd(30)} ${total.toFixed(0)} MB  (hạn mức 5 000 MB)`);
  console.log('    ↳ con số thô này là TRẦN: cache biên + bìa tĩnh cắt phần lớn.');
}

/* ---------- B. Endpoint công khai (nếu có origin) ---------- */
async function probe() {
  console.log('');
  console.log('══ C. Kiểm tra endpoint thật ═══════════════════════════════════════');
  if (!argOrigin) {
    console.log('  (bỏ qua — thêm --origin https://<domain> để kiểm tra)');
    return;
  }
  for (const p of ['/api/health', '/api/auth/config']) {
    try {
      const r = await fetch(argOrigin + p, { headers: { accept: 'application/json' } });
      const t = await r.text();
      let j = null; try { j = JSON.parse(t); } catch { /* không phải JSON */ }
      const size = Buffer.byteLength(t);
      console.log(`  ${p} → ${r.status} · ${fmt(size)}`);
      if (j) {
        if (p === '/api/health') {
          const ov = j.overflow || {};
          console.log(`      overflow: supabase=${!!ov.supabase} r2=${!!ov.r2} missing=${JSON.stringify(ov.missing || [])}`);
          const a = j.auth || {};
          console.log(`      auth: supabase=${!!a.supabase} google=${!!a.google} session=${!!a.session}`);
          const st = j.stats || {};
          if (st.readsToday != null) console.log(`      KV đọc hôm nay: ${st.readsToday} · ghi: ${st.writesToday}/${st.writeBudget || '?'}`);
        }
        if (p === '/api/auth/config') {
          console.log(`      pin=${j.supabaseUrl || '(chưa ghim)'} · google=${!!j.google} · session=${!!j.session}`);
        }
      }
    } catch (e) {
      console.log(`  ${p} → LỖI: ${e.message}`);
    }
  }
}

await probe();

console.log('');
console.log('══ Kết luận tự động ════════════════════════════════════════════════');
if (sbUrls.size === 0) {
  console.log('  ✅ Registry KHÔNG còn URL Supabase ⇒ Storage không đốt egress nữa.');
} else if (mirrored === sbUrls.size) {
  console.log(`  ⚠ Registry còn ${sbUrls.size} URL Supabase, NHƯNG 100% đã có bản tĩnh.`);
  console.log('     Mọi trình duyệt nhận URL đã đổi (coverSrc→mirrorPath) ⇒ KHÔNG tải từ Supabase.');
  console.log('     Chỉ còn khách dùng bản cache cũ / crawler giữ URL gốc là còn chạm.');
} else {
  console.log(`  ❌ ${sbUrls.size - mirrored} URL Supabase CHƯA có bản tĩnh ⇒ đang đốt egress thật.`);
}
console.log(`  Bìa tĩnh phục vụ bởi Pages (không tính băng thông) · ${staticCovers.length} tệp.`);
console.log('  Nguồn egress còn lại khả dĩ: auth/v1 (đăng nhập) và overflow.');

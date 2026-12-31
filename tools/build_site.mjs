/* ============================================================================
   build_site.mjs · rút gọn mã phát hành (chạy trên máy, không cần cho Pages)
   ----------------------------------------------------------------------------
   VÌ SAO: người đọc có thể mở Developer Tools và đọc thẳng mã nguồn web. Bản
   phát hành vì thế chỉ để lại mã ĐÃ RÚT GỌN (bỏ chú thích, đổi tên biến nội bộ,
   xoá khoảng trắng) — đọc được nhưng rất khó hiểu, và không còn lộ ghi chú nội
   bộ (tên khoá KV, luồng quản trị, đường dẫn API…).

   Quan trọng: mã nguồn ĐỌC ĐƯỢC nằm trong src/ (bị _redirects chặn không cho
   phát hành). Sửa ở src/ rồi chạy `npm run build` — KHÔNG sửa file ở thư mục gốc
   vì lần build sau sẽ ghi đè.

   Chạy:  npm run build        (cần: npm install — chỉ esbuild)
   ========================================================================== */
import { readdirSync, readFileSync, writeFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { evaluateBundleFile } from './bundle_budget.mjs';
import { needBundle as bundleFile } from './bundle_list.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Reserved private content must never become a public static fallback.
for (const dir of ['data/book', 'truyen']) {
  if (existsSync(path.join(ROOT, dir)) && readdirSync(path.join(ROOT, dir)).some(n => n.startsWith('private-'))) {
    throw new Error('Không được phát hành nội dung private- trong ' + dir);
  }
}

/* src → thư mục gốc (đúng đường dẫn mà các trang HTML đang gọi) */
/* admin.js KHÔNG nằm ở đây: bundle Preact/TipTap do tools/build_admin.mjs sinh riêng. */
/* cz-dice.js (trang /boc-bai/): 15/12/2026 XOÁ khỏi build + khỏi kho — chủ
   bắn bỏ tính năng bốc bài; không trang nào nạp, sw không precache. Lịch sử git
   bình thường nên vẫn lấy lại được (giống cz-react.js bên dưới).
   cz-react.js (khối cảm xúc cuối chương, gỡ từ r89e/r90): 01/12/2026 XOÁ khỏi danh
   sách build + khỏi kho — không trang nào nạp, sw.js không precache, check_css không
   soi; lịch sử git bình thường nên cần vẫn lấy lại được. tests/t_react.js vẫn giữ
   để khoá "không trang nào tải cz-react.js". cz-stickers.js: chỉ khối bình luận
   (trang truyện + trình đọc) dùng, trang chủ không nạp nữa. */
const JS = ['cz-app.js', 'cz-auth.js', 'cz-stickers.js', 'cz-personal.js', 'cz-home.js',
  /* 06/12/2026: khối Lịch ra chương tách khỏi cz-home.js (tệp đó đã ở 99%
     trần 35 kB). Chỉ trang chủ nạp — xem src/cz-sched.js. */
  'cz-sched.js', 'cz-story.js', 'cz-people.js', 'cz-space.js',
  'cz-hero.js', 'cz-series.js', /* §42: chỉ /the-loai/ nạp */
  'cz-genres.js',
  /* 31/12/2026 (1.30.0): trang Bình chọn truyện lên kệ (/khao-sat) + bàn quản
     trị tối thiểu (/khao-sat-admin) — xem src/cz-poll.js, worker/poll-hub.js. */
  'cz-poll.js', 'cz-poll-admin.js'];
/* cz-reader.css (2026-11-26): phần CSS chỉ phục vụ /truyen và /truyen/<slug>/,
   tách khỏi cz.css để tệp dùng chung khỏi chạm trần 215 kB. Chỉ trang truyện
   nạp nó — xem ghi chú đầu src/cz-reader.css. */
/* cz-poll.css nạp ở hai trang bình chọn (không nạp cz.css — xem đầu src/cz-poll.css). */
const CSS = ['cz.css', 'cz-reader.css', 'cz-space.css', 'cz-poll.css'];

const kb = (n) => (n / 1024).toFixed(1) + ' kB';
const rows = [];

async function minify(file) {
  const from = path.join(ROOT, 'src', file);
  const to = path.join(ROOT, file);
  const before = statSync(from).size;
  /* Tệp nào phải bundle nằm ở MỘT nguồn: tools/bundle_list.mjs (cz-app.js,
     cz-stickers.js, và từ 05/12/2026 là cz-story.js — nó import manifest ảnh
     chương + hàm đổi src). Trước đây danh sách này khai ở cả build_site.mjs lẫn
     check_src.js; sửa một nơi là bài kiểm báo lệch giả. */
  const needBundle = bundleFile(file);
  const out = await build({
    entryPoints: [from],
    write: false,
    minify: true,
    bundle: needBundle,
    format: needBundle ? 'iife' : undefined,
    legalComments: 'none',
    target: ['es2019'],
    charset: 'utf8',
    banner: { js: '/* ssochuz · bản rút gọn — sửa ở src/ rồi chạy npm run build */' },
  });
  const code = out.outputFiles[0].text;
  writeFileSync(to, code.trimEnd() + '\n');
  rows.push([file, before, Buffer.byteLength(code)]);
  /* chỉ cảnh báo khi ai đó sửa nhầm bản ở thư mục gốc rồi build lại */
  return code;
}

async function minifyCss(file) {
  const from = path.join(ROOT, 'src', file);
  const to = path.join(ROOT, file);
  const before = statSync(from).size;
  const out = await build({ entryPoints: [from], write: false, minify: true, loader: { '.css': 'css' } });
  const code = out.outputFiles[0].text;
  writeFileSync(to, code.trimEnd() + '\n');
  rows.push([file, before, Buffer.byteLength(code)]);
}

for (const f of JS) {
  if (!existsSync(path.join(ROOT, 'src', f))) throw new Error('thiếu src/' + f);
  await minify(f);
}
for (const f of CSS) await minifyCss(f);

/* Firebase Auth + Firestore are loaded only when selected. Bundle the modular
   SDK locally (no CDN) as an ESM chunk so Safari/Pages can import it on demand. */
{
  const out = await build({
    entryPoints: [path.join(ROOT, 'src', 'firebase-client.js')],
    outfile: path.join(ROOT, 'firebase-client.js'),
    bundle: true, minify: true, format: 'esm', target: ['es2020'], write: false,
    legalComments: 'none', charset: 'utf8',
  });
  writeFileSync(path.join(ROOT, 'firebase-client.js'), out.outputFiles[0].text.trimEnd() + '\n');
  const bytes = Buffer.byteLength(out.outputFiles[0].text);
  rows.push(['firebase-client.js', statSync(path.join(ROOT, 'src', 'firebase-client.js')).size, bytes]);
}

/* §1.41 — /admin KHÔNG nạp cz.css (hai hệ token riêng: admin định nghĩa --font/
   --head/--mono của nó, nạp chồng cz.css là hai bộ token đánh nhau — xem
   tests/t_fonts.js nhóm 6) nhưng vẫn phải dùng ĐÚNG bộ chữ của trang công khai.
   Trước đợt này admin.html còn <link> ra fonts.googleapis.com (Fraunces/Inter/IBM
   Plex Mono): request NGOÀI cuối cùng của cả web, và ba họ đó chỉ hiện nếu máy
   khách tình cờ cài sẵn — tức admin trên Windows/Android vẫn rơi về serif hệ thống
   thiếu dấu tiếng Việt đúng như lỗi §1.40 đã sửa bên trang đọc.
   Cách làm: BÓC các @font-face của src/cz.css ra admin-fonts.css ở thư mục gốc.
   Một nguồn duy nhất — thêm/bớt mặt chữ hay đổi unicode-range bên src/cz.css là
   tệp này tự theo, không có bản sao thứ hai để trôi (tests/t_fonts.js nhóm 11 so
   hai tệp từng khối một). url() trong @font-face vốn tuyệt đối /assets/fonts/…
   nên bóc ra không phải viết lại đường dẫn.
   Tệp ~4 kB, chỉ /admin và mockup admin nạp; KHÔNG đưa vào PRECACHE — đúng chính
   sách font sẵn có của sw.js (font lấy từ kho đệm HTTP immutable, không nhân bản
   248 kB mỗi lần cài). */
async function buildAdminFonts() {
  const srcCss = readFileSync(path.join(ROOT, 'src', 'cz.css'), 'utf8');
  const faces = srcCss.match(/@font-face\s*\{[^}]*\}/g) || [];
  if (faces.length < 10) throw new Error('chỉ bóc được ' + faces.length + ' @font-face từ src/cz.css — kiểm tra lại định dạng khối');
  const raw = faces.join('\n');
  const out = await build({ stdin: { contents: raw, loader: 'css', resolveDir: ROOT }, write: false, minify: true });
  const code = '/* ssochuz · @font-face bóc từ src/cz.css cho /admin — sửa ở src/ rồi chạy npm run build */\n' +
    out.outputFiles[0].text;
  writeFileSync(path.join(ROOT, 'admin-fonts.css'), code + '\n');
  rows.push(['admin-fonts.css', Buffer.byteLength(raw), Buffer.byteLength(code)]);
}
await buildAdminFonts();

const srcTotal = rows.reduce((a, r) => a + r[1], 0);
const outTotal = rows.reduce((a, r) => a + r[2], 0);
const warnings = [];
rows.forEach(([f, a, b]) => {
  const ev = evaluateBundleFile(f, b);
  const bTag = ev.maxKb ? (' · ' + ev.pct + '% trần ' + ev.maxKb + ' kB') : '';
  console.log('  ' + f.padEnd(14) + kb(a).padStart(9) + '  →  ' + kb(b).padStart(9) +
    '  (' + Math.round(100 - (b / a) * 100) + '% nhỏ hơn' + bTag + ')');
  if (ev.status === 'warn' || ev.status === 'exceeded') warnings.push(ev.message);
});
console.log('Tổng: ' + kb(srcTotal) + '  →  ' + kb(outTotal) + ' · đã ghi ra thư mục gốc.');
warnings.forEach((w) => console.warn('  ⚠ CẢNH BÁO DUNG LƯỢNG: ' + w));
console.log('Nhớ chạy: node tests/run.js  (bài kiểm thử nạp đúng bản đã rút gọn)');

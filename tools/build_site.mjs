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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Reserved private content must never become a public static fallback.
for (const dir of ['data/book', 'truyen']) {
  if (existsSync(path.join(ROOT, dir)) && readdirSync(path.join(ROOT, dir)).some(n => n.startsWith('private-'))) {
    throw new Error('Không được phát hành nội dung private- trong ' + dir);
  }
}

/* src → thư mục gốc (đúng đường dẫn mà các trang HTML đang gọi) */
/* admin.js KHÔNG nằm ở đây: bundle Preact/TipTap do tools/build_admin.mjs sinh riêng. */
/* cz-react / cz-dice: bộ tính năng tương tác, vẫn để file riêng, KHÔNG gộp vào
   cz-app.js — trang nào dùng mới tải.
   2026-11-26 sửa ghi chú cũ (từng nói cả hai được nạp ở truyen.html + OG và
   index.html): sai từ r89e/r90.
     · cz-dice.js  — /boc-bai/ nạp thật (kèm cz-stickers.js).
     · cz-react.js — KHÔNG trang nào nạp nữa: khối cảm xúc cuối chương đã gỡ,
       tests/t_react.js khoá "trang đọc không tải cz-react.js", sw.js cũng đã bỏ
       nó khỏi PRECACHE. Vẫn build để mã còn đó khi cần bật lại; vì không trang
       nào nạp nên tools/check_css.py không soi nó (14 lớp họ .rx- và .pop- là
       mã chết, đưa vào chỉ làm nhiễu bảng "lớp thiếu định nghĩa"). */
const JS = ['cz-app.js', 'cz-auth.js', 'cz-stickers.js', 'cz-personal.js', 'cz-home.js', 'cz-story.js', 'cz-people.js', 'cz-space.js',
  'cz-react.js', 'cz-dice.js', /* 2026-10-29: hero banner dùng chung (chỉ trang chủ nạp) */
  'cz-hero.js', 'cz-series.js'];
/* cz-reader.css (2026-11-26): phần CSS chỉ phục vụ /truyen và /truyen/<slug>/,
   tách khỏi cz.css để tệp dùng chung khỏi chạm trần 215 kB. Chỉ trang truyện
   nạp nó — xem ghi chú đầu src/cz-reader.css. */
const CSS = ['cz.css', 'cz-reader.css'];

const kb = (n) => (n / 1024).toFixed(1) + ' kB';
const rows = [];

async function minify(file) {
  const from = path.join(ROOT, 'src', file);
  const to = path.join(ROOT, file);
  const before = statSync(from).size;
  /* cz-app.js import src/shared/chapters.js (bóc tên chương dùng chung) nên
     phải bundle để xuất script thuần không-import; các tệp còn lại gọi nhau
     qua biến toàn cục (window.CZ…) — giữ bundle:false như cũ. */
  const needBundle = file === 'cz-app.js' || file === 'cz-stickers.js';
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
  writeFileSync(to, code + '\n');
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
  writeFileSync(to, code + '\n');
  rows.push([file, before, Buffer.byteLength(code)]);
}

for (const f of JS) {
  if (!existsSync(path.join(ROOT, 'src', f))) throw new Error('thiếu src/' + f);
  await minify(f);
}
for (const f of CSS) await minifyCss(f);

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

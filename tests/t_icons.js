#!/usr/bin/env node
/* ĐỢT 1.29 · ĐỒNG BỘ ICON — khoá ba bệnh:
   1. Gọi icon không có trong bảng P: icon() rơi âm thầm về P.info nên không bao
      giờ nổ lỗi — 'database' từng bị gọi ở netbar dự phòng (cz-app) và nhãn bản
      lưu (cz-story) mà không tồn tại ⇒ người dùng thấy vòng-i chấm-than sai nghĩa.
      Nay MỌI tên trong icon('X')/ic('X')/data-ic="X" phải có trong P.
   2. Nút chỉ-có-icon vẽ bằng ký tự chữ: ✕ của nút xoá bình luận (cz-app) và nút
      đóng hộp tủ (my-space.html) là hai ngoại lệ duy nhất — mọi nút đóng khác đổ
      svg qua CZ.icon. Hai chỗ đó phải dùng svg; my-space phải có vòng đổ [data-ic].
   3. Emoji 📖 làm bìa dự phòng: mỗi hệ điều hành vẽ một kiểu (Apple/Google/
      Windows ba mặt khác nhau) — phải là svg 'book' cùng bộ, màu mực token.
   Chạy: node tests/t_icons.js  (không cần jsdom) */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };

/* ---------- 1. bảng icon P và độ phủ tên gọi ---------- */
const APP = read('src/cz-app.js');
const pi = APP.indexOf('var P = {');
ok(pi >= 0, 'cz-app.js phải có bảng icon var P = {');
const pj = APP.indexOf('function icon', pi);
const PSEG = APP.slice(pi, pj);
const P = new Set();
for (const m of PSEG.matchAll(/^\s{4}'?([a-zA-Z0-9-]+)'?\s*:/gm)) P.add(m[1]);
ok(P.size >= 70, 'bảng icon phải còn nguyên vẹn (thấy ' + P.size + ' tên, chờ ≥70)');
ok(P.has('database'), "bảng icon phải có 'database' — từng bị gọi mà không có, icon() rơi âm thầm về P.info");

/* 09/12/2026 — MỌI <g> PHẢI ĐÓNG, VÀ KHÔNG THẺ NÀO ĐƯỢC LỌT RA NGOÀI BẢNG.
   Bản sửa cỡ icon hôm nay dùng regex để thay <g> của 30 icon; regex đó ăn nhầm
   `</g>` của chuỗi 'czConfirm' ngay sau bảng ⇒ hộp Xác nhận mất tên truy cập
   (t_dialog_apg đỏ). Lỗi câm: cú pháp vẫn hợp lệ, chỉ một chuỗi thành 'czConfirm'
   + '</g>'. Phép kiểm này bắt đúng loại đó. */
{
  const opens = (PSEG.match(/<g\b/g) || []).length;
  const closes = (PSEG.match(/<\/g>/g) || []).length;
  ok(opens === closes, 'bảng icon: số <g> phải bằng số </g> (' + opens + ' mở / ' + closes + ' đóng)');
  const rest = APP.slice(0, pi) + APP.slice(pj);
  ok(!/<\/g>/.test(rest), 'không được còn </g> lạc NGOÀI bảng icon (regex sửa icon từng ăn mất thẻ đóng của chuỗi bên cạnh)');
}

/* mọi lời gọi icon('X') / ic('X') / CZ.icon('X' trong src/*.js */
const goi = new Map(); /* tên → tệp đầu tiên gọi */
for (const f of fs.readdirSync(path.join(ROOT, 'src')).filter((x) => x.endsWith('.js'))) {
  const s = read('src/' + f);
  for (const m of s.matchAll(/(?:\bic|icon|CZ\.icon)\(\s*'([a-zA-Z0-9-]+)'/g)) {
    if (!goi.has(m[1])) goi.set(m[1], f);
  }
}
/* mọi data-ic="X" trong HTML gốc (admin.html dùng hệ data-icon riêng — bỏ qua) */
for (const f of ['index.html', 'truyen.html', 'my-space.html', 'profile.html', 'boc-bai.html', 'series.html']) {
  if (!fs.existsSync(path.join(ROOT, f))) continue;
  for (const m of read(f).matchAll(/data-ic="([a-zA-Z0-9-]+)"/g)) {
    if (!goi.has(m[1])) goi.set(m[1], f);
  }
}
const mo = [...goi.keys()].filter((n) => !P.has(n));
ok(mo.length === 0, 'gọi icon không có trong bảng P (sẽ âm thầm hiện icon info sai nghĩa): ' + JSON.stringify(mo));

/* ---------- 2. nút chỉ-icon không được vẽ bằng ký tự chữ ---------- */
ok(!/aria-label="Xoá bình luận">✕</.test(APP),
  'nút xoá bình luận phải đổ svg icon("x") — ✕ chữ là ngoại lệ lệch bộ duy nhất từng có');
ok(!/id="closeShelf"[^>]*>✕</.test(read('my-space.html')),
  'nút đóng hộp tủ (my-space.html) phải dùng <span data-ic="x">, không phải ✕ chữ');
const SPACE = read('src/cz-space.js');
ok(/querySelectorAll\('\[data-ic\]'\)/.test(SPACE) && /CZ\.icon\(el\.dataset\.ic\)/.test(SPACE),
  'cz-space.js phải có vòng đổ [data-ic] qua CZ.icon như cz-home/cz-story — nếu không nút đóng thành ô rỗng');

/* ---------- 3. bìa dự phòng không được là emoji ---------- */
const HOME = read('src/cz-home.js');
ok(!/personal-cover-fallback[^<]*>📖/.test(HOME),
  'bìa dự phòng phải là svg CZ.icon("book") — emoji 📖 mỗi hệ điều hành vẽ một kiểu');
ok(/personal-cover-fallback[^>]*>\s*' \+ CZ\.icon\('book'\)/.test(HOME),
  'cz-home.js phải đổ CZ.icon("book") vào .personal-cover-fallback');
const CSS = read('src/cz.css');
ok(/\.personal-cover-fallback \.i \{ width: 26px/.test(CSS),
  'cz.css phải căn cỡ svg 26px cho .personal-cover-fallback (luật cũ căn font-size cho emoji)');

console.log(JSON.stringify({
  errors: loi,
  icons: P.size,
  called: goi.size,
  checked: 'mọi icon(...) / ic(...) / data-ic phải có trong bảng P; nút chỉ-icon dùng svg chứ không dùng ✕ chữ; bìa dự phòng là svg book chứ không phải emoji 📖'
}, null, 1));
process.exit(loi ? 1 : 0);

#!/usr/bin/env node
/* ĐỢT 1.35 · SOI BÀN BIÊN TẬP — khoá bốn bệnh đã chữa:
   1. Ô "gõ cụm xác nhận" của hộp xác nhận mạnh từng có <label> KHÔNG for ⇒ label
      không gắn vào input, trình đọc màn hình rao ô nhập không tên. Nay label có
      for="confirmPhrase" trong bản sinh ra.
   2. Chữ Anh lọt nhãn nút / đầu cột: "Flush stats cache" → "Flush bộ đếm đọc";
      đầu cột Views/Votes/Voters → Lượt đọc/Phiếu/Người bầu; Prefix/Keys/
      "Không metadata" → Tiền tố/Khoá/"Thiếu metadata" (nguồn JSX + mockup).
   3. Màu literal trong CSS admin: #1a1113 (mực đè nền accent, 8 chỗ), #fff trong
      color-mix, #8ab4d8 / #b3a3e0 (hai tông huy hiệu) → token --a-on-acc /
      --a-inv / --a-tone-blue / --a-tone-violet; mỗi hex chỉ còn ở chỗ khai báo.
   4. Luật focus toàn cục của bàn biên tập phải còn: mọi khảo sát "hover thiếu
      focus" ở admin đều dựa vào outline này — ai gỡ là phím Tab mù mờ.
   Chạy: node tests/t_admin_ui.js  (không cần jsdom) */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const unesc = (s) => s
  .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };

const ADM = read('admin.html');
const JS = unesc(read('admin.js'));
const CSS = read('src/admin/styles/admin.css');
const JSX = read('src/admin/components/OperationalPanels.jsx');
const MOCK = read('mockup/ssochuz-admin-mockup.html');

/* ---------- 1. label gắn vào ô gõ xác nhận ---------- */
ok(/<label for="confirmPhrase">Gõ chính xác để xác nhận<\/label>/.test(ADM),
  'admin.html sinh ra phải có <label for="confirmPhrase"> — label không for từng để ô nhập mồ côi');

/* ---------- 2. hết chữ Anh lọt nhãn ---------- */
ok(ADM.indexOf('Flush bộ đếm đọc') >= 0 && ADM.indexOf('Flush stats cache') < 0,
  'nút flush phải tên Việt "Flush bộ đếm đọc" trong bản sinh ra');
['Lượt đọc', 'Người bầu', 'Tiền tố', 'Thiếu metadata'].forEach((t) =>
  ok(JS.indexOf(t) >= 0, 'đầu cột bảng phải Việt: ' + t));
ok(JS.indexOf('<th>Views</th>') < 0 && JSX.indexOf('<th>Views</th>') < 0 && JSX.indexOf('<th>Voters</th>') < 0,
  'không được còn đầu cột tiếng Anh Views/Votes/Voters');
ok(MOCK.indexOf('Flush stats cache') < 0, 'mockup không được còn nhãn cũ "Flush stats cache"');
ok(JS.indexOf('Flush stats cache') < 0 && JSX.indexOf('Flush stats cache') < 0,
  'bundle + JSX không được còn nhãn cũ "Flush stats cache" (nút SettingsPanel từng lọt lưới vì chỉ soát admin.html)');

/* ---------- 3. màu admin là token ---------- */
[['#1a1113', '--a-on-acc'], ['#fff', '--a-inv'], ['#8ab4d8', '--a-tone-blue'], ['#b3a3e0', '--a-tone-violet']]
  .forEach(([hex, tok]) => {
    const n = (CSS.match(new RegExp(hex.replace('#', '\\#'), 'g')) || []).length;
    ok(n === 1, hex + ' chỉ được xuất hiện 1 lần (khai báo ' + tok + ') — thấy ' + n);
    ok(new RegExp(tok + '\\s*:\\s*' + hex.replace('#', '\\#')).test(CSS), 'token ' + tok + ' phải khai báo ' + hex);
  });
ok(/color:var\(--a-on-acc\)/.test(CSS) && /var\(--a-tone-blue\)/.test(CSS) && /var\(--a-tone-violet\)/.test(CSS),
  'các chỗ dùng phải đổ màu từ token mới');

/* ---------- 4. focus toàn cục của bàn biên tập ---------- */
ok(/body\.admin :focus-visible\{outline:2px solid var\(--a-acc\)/.test(CSS.replace(/\s/g, '')) ||
   /body\.admin :focus-visible\s*\{\s*outline:\s*2px solid var\(--a-acc\)/.test(CSS),
  'luật focus-visible toàn cục của admin phải còn — mọi khảo sát hover-thiếu-focus dựa vào outline này');

console.log(JSON.stringify({
  errors: loi,
  checked: 'label for của ô xác nhận; hết Flush stats cache / Views / Voters / Prefix; màu admin về token --a-on-acc/--a-inv/--a-tone-*; focus toàn cục admin còn'
}, null, 1));
process.exit(loi ? 1 : 0);

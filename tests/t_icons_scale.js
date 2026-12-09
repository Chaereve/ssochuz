#!/usr/bin/env node
/* ============================================================================
   CỠ ICON — ĐỒNG CỠ TRONG CÙNG NHÓM, KHÔNG MÉO TỈ LỆ (09/12/2026)
   ----------------------------------------------------------------------------
   Yêu cầu: “Coi rồi tinh chỉnh icon web nha.”
   Soi bằng cách đo trong Chromium thì ra hai bệnh, cả hai đều KHÔNG thấy nếu chỉ
   đọc mã nguồn:
     1. LỆCH CỠ TRONG CÙNG MỘT HÀNG. Thanh đầu trang có bốn nút cùng chức năng
        “mở một thứ”: tìm kiếm 17px, còn chuông · tài khoản · burger 14px — chỉ
        vì #czJump được `label.srch` kéo lên 17, ba nút kia không có luật nào nên
        rơi về .i-s. Hai nút CTA đứng cạnh nhau trong hero cũng lệch: 16px / 18px.
     2. SVG MÉO TỈ LỆ. .i-s khai `min-width`, nên luật hẹp hơn chỉ khai
        `width:13px` vẫn bị ép ngang: đo được 14×13 ở .sortbtn, .cvol, .arrow —
        svg bị kéo giãn trông mờ và lệch một bên.
   Bài này khoá ở mức CSS (không cần trình duyệt):
     · mọi cặp width/height khai cho `svg.i` phải bằng nhau và có min-width đi kèm;
     · .hbtn và .authic phải khai cỡ icon (để cả hàng header cùng cỡ);
     · nút tròn phụ trong hero không được khai cỡ riêng khác .btn .i.
   Chạy: node tests/t_icons_scale.js
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };

const CSS = read('src/cz.css');
const RD = read('src/cz-reader.css');
const ALL = CSS + '\n' + RD;

/* ---------- 1. SÀN min-width của .i-s phải bị hạ cho riêng phần tử icon ----------
   .i-s khai min-width:14px; ~30 luật khai icon nhỏ hơn (13/11/10/9px) nên bị ép
   ngang ⇒ svg méo (đo thật: 3 chỗ). Thay vì bắt 30 luật phải tự nhớ min-width,
   khoá đúng LUẬT GỐC đã sửa: svg.i.i-s{min-width:0} + svg.i{flex:none}. */
ok(/svg\.i\.i-s\s*\{\s*min-width:\s*0\s*;?\s*\}/.test(ALL.replace(/\s+/g, ' ')),
  'phải hạ sàn min-width cho svg.i.i-s (nếu không, ~30 luật icon nhỏ bị .i-s kéo ngang ⇒ méo)');
ok(/svg\.i\s*\{\s*flex:\s*none\s*;?\s*\}/.test(ALL.replace(/\s+/g, ' ')),
  'icon là khối vuông cố định: svg.i phải flex:none (min-width không còn giữ việc đó)');

/* vẫn chặn trường hợp khai width ≠ height cho cùng một icon */
const bad = [];
for (const m of ALL.matchAll(/([^{}]*\.i(?:-s)?)\s*\{([^}]*)\}/g)) {
  const sel = m[1].trim().split('\n').pop().trim(), body = m[2];
  const w = /(?:^|;)\s*width:\s*(\d+)px/.exec(body);
  const h = /(?:^|;)\s*height:\s*(\d+)px/.exec(body);
  if (w && h && w[1] !== h[1]) bad.push(sel + ' → ' + w[1] + '×' + h[1]);
}
ok(bad.length === 0, 'không luật icon nào được khai width ≠ height: ' + JSON.stringify(bad));

/* ---------- 2. cả hàng header cùng một cỡ ---------- */
ok(/\.hbtn\s*>\s*\.i,\s*\.hbtn\s*>\s*\.i-s\s*\{[^}]*width:\s*17px/.test(CSS),
  'thanh đầu trang: .hbtn phải khai cỡ 17px cho icon (nếu không, chuông/burger rơi về .i-s 14px như bản cũ)');
ok(/\.authbtn\s+\.authic\s*>\s*\.i[^{]*\{[^}]*width:\s*17px/.test(CSS),
  'icon tài khoản phải điền đúng ô 17px, bằng hai nút cạnh nó');

/* ---------- 3. hai nút CTA trong hero cùng cỡ icon ---------- */
const pub = /\.hero\s+\.btn\.hb-cta:not\(\.pri\)\s+\.i\s*\{[^}]*width:\s*(\d+)px/.exec(CSS);
const main = /\.btn\s+\.i,\s*\.btn\s+\.i-s\s*\{[^}]*width:\s*(\d+)px/.exec(CSS);
ok(!!pub && !!main && pub[1] === main[1],
  'nút tròn phụ trong hero phải cùng cỡ icon với nút chính (thấy ' + (pub && pub[1]) + 'px vs ' + (main && main[1]) + 'px)');

if (loi) { console.error('\n' + loi + ' lỗi.'); process.exit(1); }
console.log(JSON.stringify({ bai: 't_icons_scale.js', dat: 1, loi: 0,
  ghiChu: 'cỡ icon vuông + có min-width (không bị .i-s kéo lệch), cả thanh header 17px, hai CTA hero cùng cỡ' }, null, 1));

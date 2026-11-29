#!/usr/bin/env node
/* ĐỢT 1.36 · MÀI THẨM MỸ BÀN BIÊN TẬP — khoá ba bệnh "xấu mà không ai bắt":
   1. Cỡ chữ lửng: 13.5/12.5/11.5/10.5/14.5px từng rải ~44 chỗ (cả shorthand
      font:) — chữ nửa pixel render mờ và thang chữ vô kỷ luật. Nay font-size
      chỉ còn số nguyên trong src lẫn bản build. (border 1.5px dashed là hợp lệ,
      luật chỉ soi font.)
      §1.39 soi thêm admin.html + mockup: hai tệp này từng có 49 cỡ lửng mà bản
      1.36 không quét tới. Ngoại lệ DUY NHẤT còn lại là 6/7/8px của ba bìa thu
      nhỏ trong bản xem trước trang chủ (.hp-series-cv 28×38, .hp-pv-thumb 34×46,
      .hp-pv-mini 26×36): đó là MÔ HÌNH TỈ LỆ của bìa thật, chữ trong đó là ba ký
      tự đầu của tên truyện và đã có aria-label riêng — nâng lên 10px thì chữ tràn
      khỏi ô 26px. Cùng họ ngoại lệ với bo 3px của thumbnail.
   2. .btn không transition: hover giật cục đổi màu tức thì trong khi nav/table/
      chip quanh nó đều mượt — nút là điều khiển bị chạm nhiều nhất lại kém nhất.
   3. Bo góc điều khiển literal 4/5/6px lệch token --a-r-sm:6px — cùng hàng nút
      mà cái 4 cái 6, mắt thấy "sai sai" mà không gọi tên được.
   Chạy: node tests/t_admin_polish.js  (không cần jsdom) */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };

const SRC = read('src/admin/styles/admin.css');
const BUILT = read('admin.css');

/* ---------- 1. không còn cỡ chữ lửng ---------- */
/* ĐỢT 1.39 MỞ RỘNG PHẠM VI: bản 1.36 chỉ soi admin.css nên để lọt nguyên họ
   admin.html — trang này có khối <style> RIÊNG sinh ra từ mockup (48 cỡ lửng:
   12.5px ×17, 11.5px ×12, 10.5px ×11, 13.5px ×2, và 9.5px ×2 — hai chỗ sau còn
   dưới cả sàn 10px mà chính cz.css đặt ra), cộng 1 chỗ nữa trong style="…" nội
   tuyến của hộp cảnh báo đổi slug. Nay quét cả bốn tệp: nguồn CSS, bản build,
   admin.html và mockup sinh ra nó (sửa mockup mà quên build thì admin.html vẫn
   bẩn, nên phải khoá cả hai đầu). */
const ADMIN_HTML = read('admin.html');
const MOCKUP = read('mockup/ssochuz-admin-mockup.html');
const reFont = /font(?:-size)?:[^;}]*?(\d+\.5)px/g;
for (const [ten, s] of [['nguồn', SRC], ['bản build', BUILT],
  ['admin.html (kể cả style="…" trong JS)', ADMIN_HTML], ['mockup nguồn của admin.html', MOCKUP]]) {
  const bad = [...s.matchAll(reFont)].map((m) => m[1] + 'px');
  ok(bad.length === 0, ten + ' không được còn cỡ chữ lửng .5px — thấy: ' + bad.join(', '));
}

/* ---------- 2. nút có transition ---------- */
const i = SRC.indexOf('body.admin .btn{');
ok(i >= 0, 'phải còn khối body.admin .btn{');
const j = SRC.indexOf('}', SRC.indexOf('box-shadow:none', i));
const btn = SRC.slice(i, j);
ok(/transition:[^;}]*background-color/.test(btn),
  '.btn phải có transition background-color — hover từng giật cục vì nút là thứ duy nhất đổi màu tức thì');
ok(/var\(--t-fast\)/.test(btn) && /var\(--a-ease\)/.test(btn),
  'transition của .btn phải dùng token --t-fast/--a-ease như phần còn lại của admin');
ok(/prefers-reduced-motion/.test(SRC), 'khối tắt chuyển động toàn cục của admin phải còn');

/* ---------- 3. bo góc điều khiển theo token ---------- */
const badR = [...SRC.matchAll(/border-radius:(\d+)px/g)].map((m) => m[1] + 'px')
  .filter((v) => ['4px', '5px', '6px'].includes(v));
ok(badR.length === 0,
  'bo góc điều khiển không được literal 4/5/6px (phải là var(--a-r-sm)) — thấy: ' + badR.join(', '));
ok(SRC.indexOf('--a-r-sm:6px') >= 0, 'token --a-r-sm phải còn khai báo 6px');

console.log(JSON.stringify({
  errors: loi,
  checked: '0 cỡ chữ lửng .5px (src + build + admin.html + mockup); .btn transition bằng token; bo góc điều khiển hết literal 4/5/6px'
}, null, 1));
process.exit(loi ? 1 : 0);

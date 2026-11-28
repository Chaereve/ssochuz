#!/usr/bin/env node
/* ĐỢT 1.32 · CỔNG 18+ — khoá bốn điều của luồng xác nhận tuổi:
   1. Tiêu điểm mở hộp PHẢI rơi vào hành động an toàn. Hộp 18+ có hai nút:
      "Quay lại" (data-close) và "Tôi đã đủ 18 tuổi"; luật cũ của CZ.modal chọn
      "nút đầu tiên không phải nút đóng" ⇒ tiêu điểm rơi thẳng vào nút XÁC NHẬN —
      một phím Enter vô tình mở khoá nội dung người lớn. Nay CZ.modal tôn trọng
      [data-autofocus] và hộp 18+ gắn cờ đó vào nút "Quay lại".
   2. Ba cửa vào nội dung đều phải chặn khi chưa xác nhận: nút đọc (adultGate),
      đẩy URL chương (openChapterURL — không được ghi chương vào lịch sử), và
      bản thân chế độ đọc (enterReader — kể cả URL /reader/… dán thẳng).
   3. Lựa chọn phải được nhớ có hạn: khoá localStorage `ssochuz-confirmed18`,
      hạn 365 ngày — hết hạn hỏi lại, không hỏi dồn mỗi lần mở.
   4. Huy hiệu 18+ dùng mực token --tx-inv như mọi huy hiệu chữ trắng khác
      (hai chỗ #fff literal sót lại từ đợt 1.30).
   Chạy: node tests/t_adult_gate.js  (không cần jsdom) */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };

const APP = read('src/cz-app.js');
const STORY = read('src/cz-story.js');
const CSS = read('src/cz.css');

/* ---------- 1. tiêu điểm mở hộp rơi vào hành động an toàn ---------- */
ok(/var first = m\.querySelector\('\[data-autofocus\]'\) \|\|/.test(APP),
  'CZ.modal phải hỏi [data-autofocus] TRƯỚC khi chọn nút đầu tiên — không có cơ chế này thì hộp 18+ mở ra là tiêu điểm nằm trên nút xác nhận');
ok(/<button class="btn ghost" data-close data-autofocus>Quay lại<\/button>/.test(STORY),
  'hộp 18+ phải gắn data-autofocus vào nút "Quay lại" — Enter vô tình không được mở khoá nội dung người lớn');
ok(/id="cz18ok"/.test(STORY) && /function confirm18\(\)/.test(STORY),
  'hộp 18+ phải còn nút xác nhận #cz18ok và hàm ghi confirm18()');
const iOk = STORY.indexOf('cz18ok');
ok(STORY.indexOf('confirm18();', iOk) > 0 && STORY.indexOf('confirm18();', iOk) < STORY.indexOf('_close()', iOk),
  'bấm xác nhận phải ghi confirm18() TRƯỚC khi đóng hộp');

/* ---------- 2. ba cửa vào nội dung đều chặn ---------- */
const GUARDS = [
  ['openChapterURL', /function openChapterURL\(ch\) \{\n[^}]*if \(isAdult\(\) && !confirmed18\(\)\) \{ modal18\(\); return; \}/],
  ['enterReader',    /function enterReader\(ch\) \{\n[^}]*if \(isAdult\(\) && !confirmed18\(\)\) \{ modal18\(\); return; \}/],
  ['nút đọc adultGate', /if \(isAdult\(\) && !confirmed18\(\)\) \{\n      return '<button class="btn pri lg" id="adultGate"/],
];
GUARDS.forEach(([ten, re]) =>
  ok(re.test(STORY), ten + ' phải chặn bằng modal18 khi truyện 18+ chưa xác nhận — hở một cửa là dán thẳng URL chương sẽ đọc được'));

/* ---------- 3. nhớ lựa chọn có hạn ---------- */
ok(/var LS18 = 'ssochuz-confirmed18';/.test(STORY), 'khoá nhớ phải là ssochuz-confirmed18');
ok(/365 \* 86400000/.test(STORY), 'xác nhận phải có hạn ~12 tháng rồi hỏi lại, không nhớ vĩnh viễn');

/* ---------- 4. diện mạo hộp 18+ (đợt 1.33) ---------- */
ok(/<div class="mh"><span class="b18" aria-hidden="true">18\+<\/span><h4>/.test(STORY),
  'đầu hộp 18+ phải mang huy hiệu 18+ cùng ngôn ngữ với huy hiệu trên bìa — hộp trơn chữ từng bị người dùng chê');
ok(!/Tôi xác nhận mình đã đủ 18 tuổi và đồng ý/.test(STORY),
  'thân hộp không được lặp lại đúng câu chữ của nút xác nhận — đoạn văn đó từng thừa');
ok(/class="m18-note">Xác nhận một lần, nhớ trên máy này 12 tháng/.test(STORY),
  'thân hộp phải có dòng chú thích thật (nhớ 12 tháng) thay cho đoạn văn lặp');
ok(/#cz18plus \.mh \.b18 \{ display: inline-flex/.test(CSS) && /#cz18plus \.m18-note \{/.test(CSS),
  'cz.css phải có luật riêng cho huy hiệu đầu hộp và dòng chú thích (khoanh theo id hộp)');

/* ---------- 5. huy hiệu 18+ dùng mực token ---------- */
ok(/\.b18 \{ background: var\(--bad-deep\); color: var\(--tx-inv\); \}/.test(CSS),
  'huy hiệu .b18 ở trang truyện phải dùng var(--tx-inv)');
ok(/\.card \.th \.foot \.b18 \{[\s\S]{0,220}?color: var\(--tx-inv\);/.test(CSS),
  'huy hiệu .b18 trên bìa thẻ phải dùng var(--tx-inv)');
ok(!/\.b18[^}]*color: #fff/.test(CSS), 'không được còn #fff literal trong luật .b18 nào');

console.log(JSON.stringify({
  errors: loi,
  checked: 'cổng 18+: tiêu điểm mở hộp rơi vào nút an toàn (data-autofocus), ba cửa vào đều chặn, nhớ có hạn 12 tháng, huy hiệu 18+ dùng --tx-inv'
}, null, 1));
process.exit(loi ? 1 : 0);

#!/usr/bin/env node
/* ==========================================================================
   t_rd_scroll_only.js — TRANG CHỈ CÒN MỘT KIỂU ĐỌC: CUỘN LIÊN TỤC.
   --------------------------------------------------------------------------
   Người dùng yêu cầu bỏ "chế độ đọc phân trang trong trang đọc" — cái chế độ
   cắt chương thành từng trang theo chiều cao màn hình rồi lật bằng nút, phím
   PageDown/Space hay vuốt. Bài này khoá sự vắng mặt của nó ở BỐN tầng, vì kinh
   nghiệm đợt trước cho thấy một chế độ bỏ nửa vời sẽ sống lại qua đúng một
   tầng còn sót:

     1. NGUỒN `cz-story.js`: không còn bộ máy trang (PAGES/PI/measure/paintPage/
        repaginate/rdAvail), không còn bản sao `rdPaged`, không còn nhánh
        `mode === 'paged'` ở bất cứ đâu, phím PageDown/PageUp không còn bị bắt.
     2. NGĂN CÀI ĐẶT: hàng "Kiểu xem" và nút "Phân trang" biến mất — nhưng các
        hàng còn lại (độ rộng cột, kiểu chữ, giãn dòng…) phải CÒN, để chắc là
        ta bỏ đúng một hàng chứ không đập cả ngăn.
     3. CẤU HÌNH CŨ TRONG MÁY NGƯỜI ĐỌC: `cz-app.js` phải xoá khoá `mode` khỏi
        cấu hình lưu sẵn (như đã làm với react/bionic/term…), nếu không máy từng
        bật phân trang vẫn âm thầm giữ giá trị đó và một ngày ai đó đọc lại khoá
        này sẽ thấy chế độ sống dậy.
     4. CSS + BẢN BUILD: không `.rd-paged`/`.rd-scroll`, selector `.cut-in` (kiểu
        trượt ngang dành riêng cho phân trang) đã tỉa khỏi luật kép, và chuỗi
        "Phân trang" không còn trong bản build phục vụ khách.
   Chạy: node tests/t_rd_scroll_only.js
   ========================================================================== */
const { read } = require('./mk');

const errors0 = [];
const ok = (c, m) => { if (!c) errors0.push(m); };
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ');

const STORY = strip(read('src/cz-story.js'));
const APP = strip(read('src/cz-app.js'));
const RCSS = strip(read('src/cz-reader.css'));
const BUILT = read('cz-story.js');

/* ---------- 1. bộ máy trang phải gone hẳn khỏi nguồn ---------- */
['PAGES', 'paintPage', 'repaginate', 'rdAvail', 'rdPaged', "mode === 'paged'", "mode !== 'paged'"]
  .forEach((k) => ok(STORY.indexOf(k) < 0,
    'src/cz-story.js còn dấu vết chế độ phân trang: ' + k + ' — bỏ nửa vời là chế độ sẽ sống lại qua đúng chỗ còn sót'));
ok(/e\.key === 'PageDown'|e\.key === 'PageUp'/.test(STORY) === false,
  'phím PageDown/PageUp vẫn bị bắt trong trang đọc — đó là phím lật trang của chế độ đã bỏ');
ok(/function turn\(dir\) \{\s*return go\(cur \+ dir\);\s*\}/.test(STORY),
  'turn() phải còn đúng một việc là chuyển chương; nếu thân nó phình lại thì rất có thể khúc lật trang vừa quay về');
ok(/function renderNav\(\)/.test(STORY) && /function renderNav\(isPage\)/.test(STORY) === false,
  'renderNav() không còn nhận tham số isPage — tham số đó chỉ phục vụ nhãn "Trang x/y"');

/* ---------- 2. ngăn cài đặt: bỏ đúng một hàng ---------- */
ok(STORY.indexOf("'Kiểu xem'") < 0 && STORY.indexOf('Phân trang') < 0,
  'ngăn cài đặt đọc vẫn còn hàng "Kiểu xem"/nút "Phân trang"');
['Độ rộng cột chữ', 'Kiểu chữ', 'Giãn dòng', 'Căn đều hai bên'].forEach((lbl) =>
  ok(STORY.indexOf(lbl) >= 0, 'mất luôn hàng cài đặt còn dùng được: ' + lbl + ' — bỏ chế độ phân trang không có nghĩa đập cả ngăn'));

/* ---------- 3. cấu hình cũ phải rơi xuống cuộn liên tục ---------- */
const def = (APP.match(/var RD_DEF = \{([\s\S]*?)\};/) || [])[1] || '';
ok(def.trim().length > 0, 'không đọc được RD_DEF trong src/cz-app.js');
ok(!/\bmode\b/.test(def), 'RD_DEF vẫn khai khoá mode — chế độ đã bỏ thì mặc định cũng không nên nhắc tới nó');
const dep = (APP.match(/\[([^\]]*'mode'[^\]]*)\]\.forEach\(function \(key\) \{ delete cur\[key\]; \}\)/) || [])[1] || '';
ok(dep.indexOf("'mode'") >= 0,
  'rdGet() phải xoá khoá mode khỏi cấu hình lưu sẵn (như đã làm với react/bionic/term): máy từng bật phân trang không được giữ giá trị chết');

/* ---------- 4. CSS và bản build ---------- */
ok(RCSS.indexOf('.rd-paged') < 0 && RCSS.indexOf('.rd-scroll') < 0,
  'cz-reader.css còn lớp .rd-paged/.rd-scroll của chế độ đã bỏ');
ok(/#rd\.cut-in[ ,.]/.test(RCSS) === false,
  'selector #rd.cut-in (kiểu trượt ngang dành riêng cho phân trang) vẫn còn trong luật chuyển chương');
ok(/\.rnav \{[^}]*padding-bottom: 4px/.test(RCSS),
  '.rnav mất padding-bottom khi gộp luật body.rd-scroll vào luật gốc');
ok(BUILT.indexOf('Phân trang') < 0 && BUILT.indexOf('rd-paged') < 0,
  'bản build cz-story.js phục vụ khách vẫn còn chữ "Phân trang" hoặc lớp rd-paged');

const out = {
  errors0,
  checked: 'trang đọc chỉ còn cuộn liên tục: bộ máy trang (PAGES/paintPage/repaginate/rdAvail/rdPaged)'
    + ' và mọi nhánh mode==="paged" gone khỏi nguồn, phím PageDown/PageUp không bị bắt,'
    + ' ngăn cài đặt mất đúng hàng "Kiểu xem" (bốn hàng còn lại còn đủ),'
    + ' RD_DEF không còn khoá mode và rdGet() xoá mode khỏi cấu hình lưu sẵn,'
    + ' CSS hết .rd-paged/.rd-scroll/#rd.cut-in, bản build hết chữ "Phân trang"',
};
console.log(JSON.stringify(out, null, 1));
if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }
process.exit(0);

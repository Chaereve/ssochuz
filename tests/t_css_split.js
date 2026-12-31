/* ============================================================================
   t_css_split.js · KHOÁ VIỆC TÁCH cz.css ↔ cz-reader.css (2026-11-26, v1.22.0)
   ----------------------------------------------------------------------------
   Vì sao tách: bản build cz.css lên 208,8 kB trên trần cứng 215 kB (97%) nên
   mọi sửa chữa sau đó đều kẹt trần. 473 luật CHỈ phục vụ /truyen và
   /truyen/<slug>/ được dời sang src/cz-reader.css ⇒ cz.css còn 168,8 kB và
   các trang khác (trang chủ, My Space, tác giả, couple, bốc bài, chuyển thể)
   nhẹ thêm ~7 kB gzip.

   Cái giá phải trả: trang truyện nạp HAI tệp, và cz-reader.css nạp SAU nên
   luật của nó thắng luật cùng specificity trong cz.css. Bài này khoá 5 điều:
     1. đúng trang nạp: chỉ truyen.html + truyen/<slug>/index.html có link
        cz-reader.css, và link đó phải đứng SAU link cz.css;
     2. không trang nào khác nạp cz-reader.css (nạp là mất sạch phần nhẹ đi);
     3. luật chỉ-trang-truyện không quay lại cz.css, luật dùng chung không
        bị hút sang cz-reader.css;
     4. khối “GƯƠNG THỨ TỰ TẦNG” cuối cz-reader.css còn nguyên — đó là 3 nhóm
        khai báo nằm trong @media dùng chung của cz.css, trước khi tách đứng
        SAU luật trang đọc nên thắng (.ibo cao 40px ≤560px, .sgrp h5 11px
        ≤560px, lề ngang .rdhead/.rtext/.ract/.rend/.rnav 18px ≤900px).
        Mất khối đó là trang đọc đổi cỡ ngay, không bài nào khác bắt được;
     5. bộ token --rd-* vẫn chỉ khai báo MỘT chỗ (body[data-rd] trong cz.css)
        và chú thích ở CẢ HAI tệp phải cân bằng tuyệt đối, không được chứa cặp ký
        tự đóng chú thích (dấu sao đứng ngay trước dấu gạch chéo) ở giữa dòng
        (đường dẫn glob “truyen/〈slug〉/index.html” viết bằng dấu sao từng làm
        hở chú thích ngay trong tệp này lẫn trong cz-reader.css, đẩy chữ thành
        selector rác ở đầu bản build; cz.css thì từng hở 3 chỗ do lỗi cũ — mỗi
        chỗ nuốt một luật sống thành lời bình, đã dọn ngày 2026-11-26).
   Chạy: node tests/t_css_split.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const errors0 = [];
const ok = (cond, msg) => { if (!cond) errors0.push(msg); };

/* ---------- 1. tệp thật ở cả src/ lẫn gốc (đã build) ---------- */
for (const f of ['cz.css', 'cz-reader.css', 'cz-space.css']) {
  ok(fs.existsSync(path.join(ROOT, 'src', f)), 'thiếu nguồn src/' + f);
  ok(fs.existsSync(path.join(ROOT, f)), 'thiếu bản build ' + f + ' ở thư mục gốc — chạy npm run build');
}
const srcReader = read('src/cz-reader.css');
const builtCss = read('cz.css');
const builtReader = read('cz-reader.css');
const srcSpace=read('src/cz-space.css'), builtSpace=read('cz-space.css');

/* ---------- 2. chỉ trang truyện nạp, và nạp SAU cz.css ---------- */
const LINK = /<link rel="stylesheet" href="\/cz-reader\.css\?v=([0-9a-z]+)">/;
const CSS_LINK = /<link rel="stylesheet" href="\/cz\.css\?v=([0-9a-z]+)">/;
const SPACE_LINK = /<link rel="stylesheet" href="\/cz-space\.css\?v=([0-9a-z-]+)">/;
const ogDirs = fs.readdirSync(path.join(ROOT, 'truyen'))
  .filter((n) => fs.statSync(path.join(ROOT, 'truyen', n)).isDirectory())
  .map((n) => 'truyen/' + n + '/index.html');
ok(ogDirs.length > 50, 'quét được quá ít trang /truyen/<slug>/ (' + ogDirs.length + ') — npm run og chưa chạy?');
const storyPages = ['truyen.html'].concat(ogDirs);
const noStory = ['index.html', 'chuyen-the.html', '404.html',
  'couple/index.html', 'tac-gia/index.html', 'admin.html'];

let verShell = '';
for (const p of storyPages) {
  const html = read(p);
  const m = html.match(LINK), c = html.match(CSS_LINK);
  if (!m) { errors0.push(p + ': thiếu <link> cz-reader.css — chạy npm run og (trang sinh từ truyen.html)'); continue; }
  if (!c) { errors0.push(p + ': thiếu <link> cz.css'); continue; }
  ok(SPACE_LINK.test(html),p+': thiếu cz-space.css (hộp chọn tủ dùng trên reader)');
  ok(html.indexOf(m[0]) > html.indexOf(c[0]),
    p + ': cz-reader.css phải đứng SAU cz.css (thứ tự tầng: luật trang đọc thắng luật cùng specificity)');
  ok(m[1] === c[1], p + ': ?v= của cz-reader.css (' + m[1] + ') phải trùng cz.css (' + c[1] + ')');
  if (!verShell) verShell = m[1];
}
for (const p of noStory) {
  ok(!LINK.test(read(p)), p + ' KHÔNG được nạp cz-reader.css — trang đó không có phần tử trang đọc nào');
}
for(const p of ['my-space.html','profile.html'])ok(SPACE_LINK.test(read(p)),p+': thiếu CSS riêng trang hồ sơ');

/* ---------- 3. sw.js / _headers / dây build nhớ tới tệp mới ---------- */
const sw = read('sw.js');
ok(sw.includes("'/cz-reader.css?v=" + verShell + "'"),
  'PRECACHE của sw.js thiếu /cz-reader.css?v=' + verShell + ' (trang /truyen/ nằm trong shell nên đọc offline sẽ mất kiểu)');
ok(/\/cz-reader\.css\n\s+Cache-Control: no-cache/.test(read('_headers')),
  '_headers thiếu khối Cache-Control cho /cz-reader.css');
/* 31/12/2026: cho phép phần tử sau 'cz-space.css' (cz-poll.css của /khao-sat) — ý đồ khoá là "build CÓ cz-reader.css", không phải "mảng khép ngay đó". */
ok(/const CSS = \['cz\.css', 'cz-reader\.css', 'cz-space\.css'(?:\]|,)/.test(read('tools/build_site.mjs')),
  'tools/build_site.mjs chưa build cz-reader.css — npm run build sẽ không sinh tệp này');
ok(/const CSS = \['cz\.css', 'cz-reader\.css', 'cz-space\.css'(?:\]|,)/.test(read('tools/check_src.js')),
  'tools/check_src.js chưa đối chiếu src/cz-reader.css với bản build');
ok(read('tools/audit_a11y.mjs').includes("'cz-reader.css'"),
  'audit_a11y.mjs chưa tính cz-reader.css vào payload readerInitial');

/* ---------- 4. ranh giới luật: không ai quay về chỗ cũ ---------- */
/* lớp do truyen.html/cz-story.js dựng riêng — cz.css không được chứa nữa */
const READER_ONLY = ['.rdcmts', '.rdbar', '.jumpin', '.lockgate', '.shelf-choice-item', '.storytabs',
  '.skhero', '.chapgrid', '.cvol', '.cgroup', '.srow2', '.synwrap', '.toastline', '.lightbox',
  '.editable-rating'];
for (const c of READER_ONLY) {
  const re = new RegExp('\\' + c + '(?![\\w-])');
  ok(!re.test(builtCss), 'cz.css còn luật ' + c + ' — luật chỉ-trang-truyện phải nằm trong cz-reader.css');
  ok(re.test(builtReader), 'cz-reader.css thiếu ' + c + ' (mất kiểu trang đọc)');
}
/* lớp dùng chung — phải ở lại cz.css, không được hút sang tệp trang đọc */
/* 01/12/2026: bỏ '.tile' khỏi danh sách — không trang/script công khai nào còn
   dựng lớp `tile` (thẻ số liệu cũ của trang chủ, thay bằng .space-stat-grid /
   .rankbox), luật của nó đã xoá khỏi cz.css cùng đợt dọn CSS admin di sản. */
const SHARED = ['.mnav', '.hero', '.crumb', '.rank', '.space-hero', '.fchip', '.nchap'];
for (const c of SHARED) {
  const re = new RegExp('\\' + c + '(?![\\w-])');
  ok(re.test(builtCss), 'cz.css thiếu luật dùng chung ' + c);
  ok(!re.test(builtReader), 'cz-reader.css chứa ' + c + ' — lớp dùng chung phải ở cz.css (trang khác không nạp tệp này)');
}

/* ---------- 5. gương thứ tự tầng + một nguồn token ---------- */
ok(srcReader.includes('GƯƠNG THỨ TỰ TẦNG'), 'cz-reader.css mất khối “GƯƠNG THỨ TỰ TẦNG” cuối tệp');
ok(/@media \(max-width: 900px\) \{ \.rdhead, \.rtext, \.ract, \.rend, \.rnav \{ padding-left: 18px; padding-right: 18px; \} \}/.test(srcReader),
  'gương ≤900px mất: lề ngang .rdhead/.rtext/.ract/.rend/.rnav phải còn 18px (cz.css vẫn đặt nó, nhưng nay đứng TRƯỚC)');
ok(/\.sgrp h5 \{ font-size: 11px; \}/.test(srcReader),
  'gương ≤560px mất: .sgrp h5 phải còn 11px — 10,5px là thủng sàn chữ điện thoại');
ok(/\.ibo \{ height: 40px; \}/.test(srcReader),
  'gương ≤560px mất: .ibo phải còn cao 40px trên điện thoại');
/* token --rd-* chỉ khai báo ở cz.css để mọi luật trang đọc dùng chung một nguồn */
ok(/body\[data-rd\]\s*\{[^}]*--rd-bg:/.test(builtCss), 'cz.css mất bộ token body[data-rd] { --rd-* }');
ok(!/--rd-bg:/.test(builtReader), 'cz-reader.css không được khai báo lại --rd-bg (hai nguồn token sẽ lệch nhau)');

/* ---------- 6. chú thích không được hở (lỗi từng đẩy chữ thành selector) ---------- */
const bal = (s) => s.split('/*').length - s.split('*/').length;
ok(bal(srcReader) === 0, 'src/cz-reader.css có chú thích chưa đóng (số /* lệch số */: ' + bal(srcReader) + ')');
/* cz.css từng có 3 chú thích hở (lỗi cũ, không phải do tách tệp): mỗi chú thích
   nuốt trọn luật đứng sau nó thành lời bình nên cú pháp vẫn hợp lệ và esbuild
   không báo gì. Đã dọn ngày 2026-11-26 nên trần cho phép giờ là 0 — hở lại một
   chỗ là mất âm thầm cả một luật sống. */
ok(bal(read('src/cz.css')) === 0,
  'src/cz.css có chú thích chưa đóng (số /* lệch số */: ' + bal(read('src/cz.css')) + ') — luật ngay sau đó sẽ bị nuốt');
ok(/^[a-zA-Z@#.:[\]]/.test(builtReader),
  'bản build cz-reader.css mở đầu bằng ký tự lạ — nghi chú thích hở biến chữ thành selector');
ok(!builtReader.includes('\\1'), 'bản build cz-reader.css còn chữ Việt thoát mã (\\1…) ở selector — chú thích hở');

/* toast reader cộng vùng an toàn iPhone (15/12/2026): đáy 24px rơi vào dải
   thanh home — toast bị “nuốt” dưới indicator. */
ok(/\.toastline\s*\{[^}]*safe-area-inset-bottom/.test(builtReader),
  'bản build cz-reader.css: .toastline phải cộng env(safe-area-inset-bottom)');

const out = {
  errors0,
  checked: 'tách cz.css ↔ cz-reader.css: ' + storyPages.length + ' trang truyện nạp đúng thứ tự + ?v= ' + verShell
    + ', ' + noStory.length + ' trang khác không nạp, ' + READER_ONLY.length + ' lớp chỉ-trang-truyện ở đúng tệp,'
    + ' ' + SHARED.length + ' lớp dùng chung còn ở cz.css, 3 nhóm gương thứ tự tầng còn nguyên,'
    + ' token --rd-* một nguồn, chú thích hai tệp không hở',
  kichThuoc: {
    'cz.css': (Buffer.byteLength(builtCss) / 1024).toFixed(1) + ' kB',
    'cz-reader.css': (Buffer.byteLength(builtReader) / 1024).toFixed(1) + ' kB',
  },
};
console.log(JSON.stringify(out, null, 1));
if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }

#!/usr/bin/env node
/* ĐỢT 1.37 · TRANG CHỦ + BẢNG TÌM ⌘K — khoá bốn việc:

   1. HERO CÓ KHUNG CHỜ. Trước đây hero là khối TO NHẤT và đập vào mắt đầu tiên
      nhưng là khối DUY NHẤT không skeleton: cz-hero.js chỉ dựng sau khi registry
      về ⇒ mạng chậm là một dải trống cao clamp(380px,42vh,480px) trên đầu trang,
      trong khi bốn khối dưới (Mới cập nhật / Đáng xem / Ranking / Lịch) đã có
      khung chờ từ §1.28. Nay homeSkel() vẽ `.hsk-hero` đúng HÌNH DẠNG banner thật
      (cột chữ | quạt 3 bìa), và số đo phải KHỚP `.hero .hb-grid` — lệch là có cú
      nhảy bố cục lúc nội dung thật thế chỗ, tức chữa một bệnh bằng một bệnh khác.

   2. BẢNG TÌM MỞ RA LÀ CÓ VIỆC LÀM NGAY (pattern cmdk — pacocoursey, MIT).
      Bản cũ chưa gõ gì thì hiện một danh sách phẳng 24 bộ xếp theo SỐ CHƯƠNG —
      với người vừa quay lại thì thứ tự đó gần như ngẫu nhiên. Nay thêm hai nhóm
      của riêng người đó ("Tìm gần đây" lưu 5 cụm, "Đọc tiếp" lấy từ
      CZPersonal.progressRows() — cùng nguồn với dải Đọc tiếp trên trang chủ,
      không nhân bản logic sắp xếp), nhóm "Tất cả truyện" vẫn giữ nguyên nên
      không mất lối vào nào. Khi ĐÃ gõ thì y như cũ: một danh sách phẳng.

   3. NĂM NÚT THANH ĐỌC hết "chỉ có title": title là tooltip, không phải tên đáng
      tin (không hiện trên máy chạm, trình đọc màn hình đọc kèm cả "(Esc)" trong
      khi phím tắt đã khai ở aria-keyshortcuts). Nay có aria-label sạch, và
      rdMark đổi aria-label theo trạng thái đánh dấu.

   4. tools/scan_uiux.js phải xét TEXTAREA/SELECT khi tìm tên truy cập: bản cũ chỉ
      xét INPUT nên báo "KHÔNG TÊN" cho <textarea#shelfDescription> DÙ my-space.html
      có <label for="shelfDescription"> ngay dòng trên — báo động giả làm người rà
      đi sửa thứ không hỏng.

   Chạy: node tests/t_home_palette.js  (cần jsdom — npm ci --prefix tests) */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { page, dataFetch } = require('./mk');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const unesc = (s) => s
  .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };

const HOME = read('src/cz-home.js');
const APP = read('src/cz-app.js');
const CSS = read('src/cz.css');
const STORY = read('src/cz-story.js');
const TRUYEN = read('truyen.html');
const SCAN = read('tools/scan_uiux.js');
const BUILT_CSS = read('cz.css');
const BUILT_HOME = unesc(read('cz-home.js'));
const BUILT_APP = unesc(read('cz-app.js'));

/* ================= 1. HERO SKELETON ================= */
ok(/hsk-hero/.test(HOME) && /hsk-hero/.test(BUILT_HOME),
  'homeSkel() phải vẽ .hsk-hero — hero từng là khối duy nhất không có khung chờ');
ok(/if \(hero && !hero\.childElementCount\)/.test(HOME),
  'chỉ vẽ khung chờ khi #hero THẬT SỰ rỗng — không thì ghi đè banner đã dựng (ví dụ quay lại tab)');
ok(/aria-hidden="true"/.test(HOME.slice(HOME.indexOf('hsk-hero') - 400, HOME.indexOf('hsk-hero') + 900)),
  'khung chờ hero phải aria-hidden — trình đọc màn hình không rao 10 thanh xám vô nghĩa');
ok(/hsk-hcover/.test(HOME), 'quạt khung chờ phải có bìa (.hsk-hcover)');

/* số đo khung chờ phải KHỚP banner thật, nếu không thì chữa trống-thành-đầy
   nhưng đổi lại một cú nhảy bố cục */
/* `must` là dấu hiệu nhận ra bản GỐC: cả `.hero .hb-grid` lẫn `.hsk-hero` đều có
   hai khối (gốc + trong @media khổ nhỏ), mà bản mobile lại NẰM TRƯỚC bản gốc
   trong tệp ⇒ indexOf trơn sẽ bốc nhầm bản một cột rồi kết luận sai rằng khung
   chờ lệch banner. */
function block(css, sel, must) {
  let i = -1;
  for (;;) {
    i = css.indexOf(sel + ' {', i + 1);
    assert.ok(i >= 0, 'thiếu khối ' + sel + ' trong src/cz.css');
    const b = css.slice(i, css.indexOf('}', i));
    if (!must || b.indexOf(must) >= 0) return b;
  }
}
const real = block(CSS, '.hero .hb-grid', '.84fr');
const skel = block(CSS, '.hsk-hero', 'max-width');
['padding', 'grid-template-columns', 'gap', 'min-height', 'max-width'].forEach((prop) => {
  const a = (real.match(new RegExp(prop + ':\\s*([^;]+)')) || [, ''])[1].trim();
  const b = (skel.match(new RegExp(prop + ':\\s*([^;]+)')) || [, ''])[1].trim();
  ok(a && a === b, '.hsk-hero phải khớp .hero .hb-grid ở ' + prop + ' — thật: "' + a + '" · khung chờ: "' + b + '"');
});
/* khổ mobile: banner về một cột thì khung chờ cũng phải một cột */
ok(/\.hsk-hero \{ grid-template-columns: minmax\(0, 1fr\)/.test(CSS),
  'khung chờ hero phải về MỘT cột ở khổ nhỏ như .hb-grid — lệch thì nhảy bố cục đúng trên điện thoại');
/* shimmer dùng lại lớp .skel sẵn có, không chế animation mới */
ok(/class="skel hsk-hcover"/.test(HOME) || /skel hsk-h/.test(HOME),
  'khung chờ hero phải mượn lớp .skel (đã có shimmer + đã được prefers-reduced-motion triệt)');
ok(/\.skel/.test(BUILT_CSS) && /hsk-hero/.test(BUILT_CSS), 'bản build phải có cả .hsk-hero lẫn .skel');

/* ================= 1b. POSTER DESKTOP KHÔNG KÉO MỜ ẢNH BÌA ================= */
const posterDesktop = CSS.slice(CSS.indexOf('@media (min-width: 901px)'), CSS.indexOf('@media (min-width: 901px)') + 900);
ok(/\.poster5 \.pbg\s*\{[^}]*width:\s*48%/.test(posterDesktop),
  'desktop poster phải giới hạn ảnh vào nửa phải, không phóng bìa thumbnail 480px qua cả banner');
ok(/\.poster5\.is-active \.pbg\s*\{\s*transform:\s*none/.test(posterDesktop),
  'desktop poster phải bỏ zoom Ken Burns trên nguồn ảnh nhỏ để tránh mềm/nhòe');
ok(/CZ\.coverSrc\(f,\s*f\.slide\s*\|\|\s*f\.thumb\)/.test(HOME),
  'poster phải ưu tiên ảnh slide nếu khác thumbnail bìa');
ok(/poster5 \.pbg[^}]*width:48%/.test(BUILT_CSS) && /poster5\.is-active \.pbg\{transform:none/.test(BUILT_CSS),
  'bundle CSS phải giữ giới hạn kích thước và không zoom ảnh poster desktop');

/* ================= 2. BẢNG TÌM NHÓM (cmdk) ================= */
ok(/function recentGet|recentGet\(\)/.test(APP) && /cz\.jump\.recent/.test(APP),
  'phải có kho lưu "Tìm gần đây" (cz.jump.recent)');
ok(/try \{/.test(APP.slice(APP.indexOf('function recentGet'), APP.indexOf('function recentPut'))),
  'recentGet phải bọc try/catch — localStorage bị chặn (chế độ riêng tư) thì palette vẫn chạy');
ok(/progressRows\(\)/.test(APP),
  'nhóm "Đọc tiếp" phải lấy từ CZPersonal.progressRows() — cùng nguồn với dải Đọc tiếp trang chủ');
ok(/jumpOpts\.length - 1/.test(APP),
  'phím ↑/↓ phải kẹp theo jumpOpts (mọi mục chọn được) chứ không theo jumpList — kẹp sai là phím ↓ đứng lại ở nhóm đầu');
ok(/querySelectorAll\('#czJumpRes \[role="option"\]'\)/.test(APP),
  'paintLast phải chọn theo role="option" — nhóm "Tìm gần đây" là <button>, chọn theo thẻ a là hụt');
ok(/role="group"/.test(APP) && /aria-label="' \+ esc\(label\)/.test(APP),
  'mỗi nhóm trong listbox phải là role="group" có aria-label');

/* ================= 3. NÚT THANH ĐỌC ================= */
['rdBack', 'rdToc', 'rdMark', 'rdSet'].forEach((id) => {
  const m = TRUYEN.match(new RegExp('<button[^>]*id="' + id + '"[^>]*>'));
  ok(!!m, 'truyen.html phải còn nút #' + id);
  ok(m && /aria-label="[^"]+"/.test(m[0]), '#' + id + ' phải có aria-label — title chỉ là tooltip, không phải tên truy cập đáng tin');
  ok(m && !/aria-label="[^"]*\((Esc|L|B|F)\)/.test(m[0]),
    'aria-label của #' + id + ' không được kèm phím tắt "(B)" — phím tắt đã khai ở aria-keyshortcuts, đọc trùng là nhiễu');
});
ok(!/id="rdFocus"|\b#rdFocus\b/.test(TRUYEN + STORY), 'đã bỏ nút và chế độ focus theo yêu cầu người dùng');
ok(/rdMark'\)\.setAttribute\('aria-label'/.test(STORY),
  'rdMark phải đổi aria-label theo trạng thái (Đánh dấu ↔ Bỏ đánh dấu) — title đổi mà tên đọc lên thì không');

/* ================= 4. SCANNER HẾT BÁO ĐỘNG GIẢ ================= */
ok(/tagName === 'TEXTAREA'/.test(SCAN) && /tagName === 'SELECT'/.test(SCAN),
  'scan_uiux.js phải xét TEXTAREA và SELECT khi tìm tên truy cập — bản cũ chỉ xét INPUT nên báo động giả cho shelfDescription');
/* 23/12/2026: hộp tủ truyện làm lại theo bản mẫu — ô Mô tả đã gỡ, ô có label
   giờ là tên tủ trong ngăn kéo; cảnh báo giả của scanner vẫn bị khoá ở trên. */
ok(/<label id="shelfEditorLabel" for="shelfEditorName">/.test(read('my-space.html')),
  'ngăn kéo tạo/đổi tên tủ phải có label for của ô tên tủ');

/* ================= jsdom: hành vi thật =================
   KHÔNG gọi win.close() giữa chừng: bản A cố tình dùng fetch chậm 1,2s để bắt
   đúng lúc hero chưa có dữ liệu. Đóng window trong khi promise còn treo khiến
   callback lỗi của cz-home.js chạy trên document đã huỷ và bài kiểm chết vì lỗi
   của CHÍNH NÓ chứ không phải của sản phẩm. Để process.exit() dọn ở cuối. */
(async function () {
  /* --- A. mạng chậm: hero phải có khung chờ, bốn khối kia vẫn skeleton --- */
  const slow = (...a) => new Promise((r) => setTimeout(() => r(dataFetch()(...a)), 1200));
  const p1 = page('index.html', { fetch: slow, url: 'https://ssochuz.pages.dev/' });
  await wait(250);
  const hero = p1.doc.getElementById('hero');
  ok(hero.childElementCount > 0, 'mạng chậm: #hero không được là mảng trống — phải có khung chờ ngay từ đầu');
  ok(!!hero.querySelector('.hsk-hero'), 'mạng chậm: #hero phải chứa .hsk-hero');
  ok(hero.querySelectorAll('.hsk-hcover').length === 3, 'khung chờ hero phải có 3 bìa như hero thật — thấy ' + hero.querySelectorAll('.hsk-hcover').length);
  ok(p1.doc.getElementById('newRail').innerHTML.length > 0, 'bốn khối kia vẫn phải có skeleton (không được phá §1.28)');

  /* --- B. dữ liệu về: khung chờ bị banner thật thế chỗ, không kẹt --- */
  const p2 = page('index.html', { fetch: dataFetch(), url: 'https://ssochuz.pages.dev/' });
  await wait(1600);
  const hero2 = p2.doc.getElementById('hero');
  ok(!hero2.querySelector('.hsk-hero'), 'sau khi dữ liệu về: khung chờ hero phải biến mất');
  ok(!!hero2.querySelector('.hb-grid'), 'sau khi dữ liệu về: banner thật .hb-grid phải có mặt');
  ok(hero2.querySelectorAll('.slide').length > 0, 'banner thật phải có slide');

  /* --- C. palette: ba nhóm, chip điền cụm, Xoá, Enter lưu cụm --- */
  const p3 = page('index.html', { fetch: dataFetch(), url: 'https://ssochuz.pages.dev/' });
  const { doc, win } = p3;
  try { win.localStorage.setItem('cz.jump.recent', JSON.stringify(['love', 'third person'])); } catch (e) { /* bỏ qua */ }
  await wait(1400);
  const click = (el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  click(doc.getElementById('czJump')); await wait(250);
  const box = doc.getElementById('czJumpBox'), inp = doc.getElementById('czJumpInput');
  ok(!!box && box.classList.contains('on'), 'bảng tìm phải mở');
  const labels = () => [...box.querySelectorAll('.jg')].map((g) => g.getAttribute('aria-label'));
  ok(labels().indexOf('Tìm gần đây') >= 0, 'chưa gõ gì phải có nhóm "Tìm gần đây" — thấy: ' + labels());
  ok(labels().indexOf('Tất cả truyện') >= 0, 'vẫn phải giữ nhóm "Tất cả truyện" để không mất lối vào cũ — thấy: ' + labels());
  ok(box.querySelectorAll('.jrec').length === 2, 'phải vẽ đúng 2 chip tìm gần đây');
  ok(box.querySelector('#czJumpCtx').textContent === 'Tất cả truyện', 'tiêu đề ngữ cảnh phải đổi thành "Tất cả truyện" khi có nhóm riêng');
  ok(!!box.querySelector('[data-clear-recents]'), 'phải có nút Xoá lịch sử tìm');
  ok(!!box.querySelector('[role="option"].on'), 'mục đầu phải được chọn sẵn để phím ↵ có đích ngay');

  /* bấm chip: điền cụm vào ô + tìm lại, KHÔNG nhảy trang */
  click([...box.querySelectorAll('.jrec')].find((b) => b.dataset.q === 'third person')); await wait(200);
  ok(inp.value === 'third person', 'bấm chip phải điền cụm vào ô nhập — thấy "' + inp.value + '"');
  ok(box.querySelectorAll('.jg').length === 0, 'đã gõ thì kết quả phải phẳng một nhóm như bản cũ');
  ok(box.querySelectorAll('#czJumpRes a').length >= 1, 'bấm chip phải ra kết quả thật');

  /* Xoá lịch sử */
  inp.value = ''; inp.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(150);
  click(box.querySelector('[data-clear-recents]')); await wait(150);
  ok(labels().indexOf('Tìm gần đây') < 0, 'bấm Xoá rồi thì nhóm "Tìm gần đây" phải biến mất');
  ok(!win.localStorage.getItem('cz.jump.recent'), 'bấm Xoá phải xoá thật trong localStorage');

  /* Enter một kết quả: nhớ cụm vừa gõ */
  inp.value = 'santy'; inp.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(150);
  inp.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(150);
  const saved = JSON.parse(win.localStorage.getItem('cz.jump.recent') || '[]');
  ok(saved.indexOf('santy') >= 0, 'Enter một kết quả phải lưu cụm vừa gõ vào "Tìm gần đây" — thấy ' + JSON.stringify(saved));

  /* phím ↓ phải đi QUA nhóm chip (jumpOpts) chứ không đứng lại */
  inp.value = ''; inp.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(200);
  try { win.localStorage.setItem('cz.jump.recent', JSON.stringify(['love'])); } catch (e) { /* bỏ qua */ }
  inp.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(200);
  inp.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); await wait(80);
  const cur = box.querySelector('[role="option"].on');
  ok(!!cur, 'sau phím ↓ phải có mục được chọn');
  ok(cur && cur.classList.contains('jrec') === false,
    'sau phím ↓ từ chip đầu tiên, mục chọn phải TIẾN sang mục kế (không kẹt ở chip) — thấy ' + (cur && cur.className));

  console.log(JSON.stringify({
    errors: loi,
    checked: 'hero skeleton khớp số đo .hb-grid (3 bìa + mobile 1 cột); palette ba nhóm kiểu cmdk + chip điền cụm + Xoá + Enter lưu cụm + phím ↓ theo jumpOpts; 5 nút thanh đọc có aria-label sạch; scanner xét TEXTAREA/SELECT'
  }, null, 1));
  process.exit(loi ? 1 : 0);
})().catch((e) => { console.error('✗ lỗi chạy jsdom: ' + (e && e.message)); process.exit(1); });

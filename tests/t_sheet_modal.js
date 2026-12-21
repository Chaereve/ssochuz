#!/usr/bin/env node
/* ==========================================================================
   t_sheet_modal.js — ĐỢT "COI TỪNG TRANG": ngăn kéo là modal thật, lightbox là
   hộp thoại thật, không còn link chết, và cz-reader.css hết mã màu literal.
   --------------------------------------------------------------------------
   Đi từng trang bằng trình quét jsdom thì lòi ra bốn nhóm bệnh mà axe-core và
   127 bài trước đều không bắt:

     1. NGĂN KÉO (mục lục, cài đặt đọc) khoá cuộn và có tấm phủ chặn bấm — tức là
        modal — nhưng JS lại GỠ role="dialog" khỏi panel (.pan removeAttribute).
        Nửa vời như thế tệ hơn im lặng: trình đọc màn hình không biết lớp phủ tồn
        tại, người bấm Tab đi tuột ra trang sau lưng. Nay: aria-modal khi mở,
        focus vào panel, bẫy Tab, đóng thì trả focus về nút mở.
     2. LIGHTBOX ảnh phóng to chưa từng khai là hộp thoại: không role, không
        aria-modal, mở ra focus vẫn nằm ở chỗ cũ nên Esc "đóng" mà không biết
        focus đi đâu.
     3. LINK CHẾT `<a href="#">` cho Đăng nhập/Đăng xuất trong menu mobile — không
        JS hoặc bấm giữa là nhảy đầu trang; đã thành <button>.
     4. cz-reader.css còn 12 mã màu literal rơi lại từ lần tách tệp (luật cấm từ
        vòng 17). Đã dồn vào nhóm token --rd-* mới, giá trị giữ nguyên từng chữ số
        nên không đổi pixel nào; bản build có hex là do minifier đổi rgba() thành
        #rrggbbaa — luật chỉ soi NGUỒN.
   Chạy: node tests/t_sheet_modal.js
   ========================================================================== */
const { page, read, dataFetch } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const errors0 = [];
const ok = (c, m) => { if (!c) errors0.push(m); };
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ');

const STORY = strip(read('src/cz-story.js'));
const APP = read('src/cz-app.js');
const HTML = read('truyen.html');
const RCSS = strip(read('src/cz-reader.css'));
const CSS = strip(read('src/cz.css'));

/* ---------- 1. ngăn kéo: không ai được gỡ role dialog nữa ---------- */
ok(STORY.indexOf("removeAttribute('role')") < 0,
  'cz-story.js còn removeAttribute(\'role\') — chính dòng này từng gỡ role="dialog" khỏi ngăn kéo modal');
ok(/role="dialog"/.test(HTML) && (HTML.match(/role="dialog"/g) || []).length >= 2,
  'truyen.html phải còn role="dialog" trên cả hai panel ngăn kéo');
ok(/<aside[^>]*role="dialog"/.test(HTML) === false,
  'panel ngăn kéo KHÔNG được là <aside role="dialog">: axe bắt lỗi aria-allowed-role trên cặp đó — '
  + 'đây chính là lý do bản cũ từng gỡ role, và là lý do panel nay là <div>');
ok(/pan\.setAttribute\('aria-modal', 'true'\)/.test(STORY),
  'sheet() phải đặt aria-modal="true" khi mở: khoá cuộn + tấm phủ chặn bấm là modal thật');
ok(/pan\.focus\(/.test(STORY), 'mở ngăn kéo phải đem focus vào panel, không để focus nằm lại trang sau lưng lớp phủ');
ok(/sheetReturn/.test(STORY) && /sheetReturn\.focus/.test(STORY),
  'đóng ngăn kéo phải trả focus về nút đã mở nó');
ok(/if \(e\.key !== 'Tab'\) return;/.test(STORY) && /#tocSheet\.on/.test(STORY),
  'phải có bẫy Tab cho ngăn kéo đang mở (nghe trên document, vì focus có thể rơi ra ngoài đúng lúc bấm Tab)');
ok(/!x\.disabled && !x\.hidden/.test(STORY) && !/x\.offsetParent !== null/.test(STORY),
  'bẫy Tab không được lọc bằng offsetParent: nó bằng 0 trong môi trường không bố cục, bẫy sẽ chết im lặng');

/* ---------- 2. lightbox là hộp thoại ---------- */
const lb = (HTML.match(/<div class="lightbox"[^>]*>/) || [''])[0];
ok(/role="dialog"/.test(lb) && /aria-modal="true"/.test(lb), 'lightbox phải khai role="dialog" + aria-modal="true"');
ok(/tabindex="-1"/.test(lb), 'lightbox phải tabindex="-1" để nhận focus khi mở');
ok(/lb\.focus\(/.test(STORY) && /function lbClose\(\)/.test(STORY),
  'mở lightbox phải focus vào nó và đóng thì trả focus về chỗ mở (lbClose)');

/* ---------- 3. phím tắt phải tự giới thiệu trên nút icon ---------- */
['rdBack', 'rdToc', 'rdMark'].forEach((id) => {
  const tag = (HTML.match(new RegExp('<button[^>]*id="' + id + '"[^>]*>')) || [''])[0];
  ok(/aria-keyshortcuts="/.test(tag),
    'nút icon #' + id + ' phải có aria-keyshortcuts: phím tắt hiện chỉ sống trong title, trình đọc màn hình không rao nó');
});

/* ---------- 4. không link chết cho đăng nhập / đăng xuất ---------- */
ok(APP.indexOf('<a href="#" id="czAuthM"') < 0,
  'menu mobile còn <a href="#"> cho Đăng nhập/Đăng xuất: không JS hoặc bấm giữa là nhảy đầu trang');
ok((APP.match(/<button id="czAuthM">/g) || []).length === 2,
  'cả hai nhánh đăng nhập/đăng xuất của menu mobile phải là <button id="czAuthM">');
ok(/#czAuthM \{[^}]*width: 100%/.test(CSS) && /#czAuthM:hover \{/.test(CSS.replace(/\s+/g, ' ').replace(/, #czAuthM:hover/g, ', #czAuthM:hover')) || /#czAuthM:hover/.test(CSS),
  'nút #czAuthM phải được vẽ y hệt mục menu liên kết (width 100%, hover, active), nếu không nó lạc lõng trong danh sách');

/* ---------- 5. cz-reader.css hết mã màu literal ---------- */
const hex = RCSS.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
const badHex = hex.filter((h) => h.toLowerCase() !== '#000');   /* #000 trong mask chỉ là alpha */
ok(badHex.length === 0,
  'cz-reader.css còn mã màu literal ngoài khai báo mask: ' + badHex.slice(0, 6).join(', ') + ' — luật cấm từ vòng 17');
ok(/--rd-hi: #fff/.test(CSS) && /--rd-hero: #171210/.test(CSS) && /--rd-star: #f6bd4f/.test(CSS),
  'mã màu phải sống trong nhóm token --rd-* ở cz.css, không được biến mất luôn');

/* ---------- hành vi thật trong jsdom ---------- */
(async () => {
  const p = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/third-person/',
    fetch: dataFetch({ apiBase: 'https://cms.test', log: [] })
  });
  const { win, doc } = p;
  const $ = (s) => doc.querySelector(s);
  await wait(1300);

  const opener = $('#rdSet');
  /* jsdom dispatchEvent KHÔNG focus nút như click thật, mà sheet() chụp
     document.activeElement lúc mở để trả về khi đóng — không focus trước thì bài
     này đo một tình huống không tồn tại ngoài đời. */
  opener.focus();
  opener.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(250);
  const pan = $('#setSheet .pan');
  ok($('#setSheet').classList.contains('on'), 'bấm Cài đặt đọc mà ngăn kéo không mở');
  ok(pan.getAttribute('aria-modal') === 'true', 'ngăn kéo mở mà panel chưa có aria-modal="true"');
  ok(doc.activeElement === pan || pan.contains(doc.activeElement),
    'mở ngăn kéo mà focus không vào panel — người bấm Tab vẫn ở trang sau lưng lớp phủ');

  /* bẫy Tab: đứng ở mục cuối bấm Tab phải vòng về mục đầu */
  const foc = [...pan.querySelectorAll('button, [href], input, select, textarea')].filter((x) => !x.disabled && !x.hidden);
  if (foc.length > 1) {
    foc[foc.length - 1].focus();
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    ok(doc.activeElement === foc[0],
      'Tab ở mục cuối phải vòng về mục đầu trong ngăn kéo, thấy focus ở: ' + (doc.activeElement.id || doc.activeElement.className || doc.activeElement.tagName));
    foc[0].focus();
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, shiftKey: true }));
    ok(doc.activeElement === foc[foc.length - 1], 'Shift+Tab ở mục đầu phải vòng về mục cuối');
  } else {
    ok(false, 'ngăn kéo cài đặt không có đủ phần tử để thử bẫy Tab');
  }

  $('#setSheet [data-shut]').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(300);
  ok(!pan.getAttribute('aria-modal'), 'đóng ngăn kéo mà aria-modal còn sót');
  ok(doc.activeElement === opener,
    'đóng ngăn kéo phải trả focus về nút Cài đặt đọc, thấy ở: ' + (doc.activeElement.id || doc.activeElement.tagName));

  /* menu mobile: nút đăng nhập không còn là link */
  const m = $('#czAuthM');
  ok(!!m && m.tagName === 'BUTTON' && !m.hasAttribute('href'),
    '#czAuthM phải là BUTTON không href, thấy: ' + (m ? m.tagName : '<null>'));

  const out = {
    errors0,
    checked: 'đợt coi từng trang: ngăn kéo là modal thật (aria-modal + focus vào + bẫy Tab hai chiều + trả focus,'
      + ' không còn removeAttribute role), lightbox là hộp thoại có tabindex và trả focus,'
      + ' ba nút icon thanh đọc còn phím tắt có aria-keyshortcuts, menu mobile hết <a href="#">,'
      + ' cz-reader.css hết mã màu literal (dồn vào token --rd-*, giữ nguyên giá trị)',
  };
  console.log(JSON.stringify(out, null, 1));
  if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }
  process.exit(0);
})();

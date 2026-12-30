/* ============================================================================
   t_sanitize.mjs · LÀM SẠCH HTML CHƯƠNG — thử tấn công + giữ định dạng
   ----------------------------------------------------------------------------
   Vì sao có bài này: bộ làm sạch là ranh giới an toàn giữa trang quản trị và
   trình duyệt người đọc. Bài kiểm tra này cố tình "tấn công" bằng các mẫu đã
   biết, rồi kiểm lại rằng HTML THẬT của chương (mỗi đoạn là một <div>, ảnh,
   class/style của Blogger) không bị mất.
   Chạy:  cd tests && node t_sanitize.mjs
   Điều kiện đạt: mọi khoá "errors*" là [] và thoát mã 0.
   ========================================================================== */
import { sanitizeChapterHtml, safeUrlValue, safeStyleValue } from '../src/shared/sanitize.js';

const checks = [];
const ck = (name, ok, got, want) => checks.push({ name, ok: !!ok, got, want });

/* ---- 1. mẫu tấn công: phải bị bóc SẠCH ---- */
const attacks = [
  ['script thường', '<p>a</p><script>alert(1)</script>'],
  ['script viết hoa', '<SCRIPT SRC=//evil/x.js></SCRIPT>'],
  ["script lồng trong thuộc tính", '<img src="x" alt="</script><script>alert(1)</script>">'],
  ['img onerror', '<img src="x" onerror="alert(1)">'],
  ['svg onload', '<svg onload="alert(1)"><circle /></svg>'],
  ['body onload', '<body onload="alert(1)">a</body>'],
  ['a javascript:', '<a href="javascript:alert(1)">bấm</a>'],
  ['a javascript lộn chữ', '<a href="JaVaScRiPt:alert(1)">bấm</a>'],
  ['a javascript chèn ký tự điều khiển', '<a href="java\tscript:alert(1)">bấm</a>'],
  ['a data:', '<a href="data:text/html;base64,PHNjcmlwdD4=">bấm</a>'],
  ['a vbscript', '<a href="vbscript:msgbox(1)">bấm</a>'],
  ['img data:', '<img src="data:image/svg+xml;base64,PHN2Zz4=">'],
  ['iframe', '<iframe src="//evil"></iframe>'],
  ['iframe srcdoc', '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
  ['object/embed', '<object data="x"><embed src="y"></object>'],
  ['style tag', '<style>body{display:none}</style><p>a</p>'],
  ['style url javascript', '<div style="background:url(javascript:alert(1))">a</div>'],
  ['style expression', '<div style="width:expression(alert(1))">a</div>'],
  ['style position fixed', '<div style="position:fixed;top:0">a</div>'],
  ['link stylesheet', '<link rel="stylesheet" href="//evil/x.css">'],
  ['meta refresh', '<meta http-equiv="refresh" content="0;url=//evil">'],
  ['base href', '<base href="//evil/">'],
  ['form + input', '<form action="//evil"><input name="p" type="password"><button>Gửi</button></form>'],
  ['template', '<template><script>alert(1)</script></template>'],
  ['comment nhúng script', '<!-- <script>alert(1)</script> --><p>a</p>'],
  ['html entity script', '&lt;script&gt;alert(1)&lt;/script&gt;'],
  ['nút Blogger chết', '<div class="pagination-container"><button onclick="showPage(1)">1</button><button onclick="showPage(2)">2</button></div>'],
];
for (const [name, html] of attacks) {
  const out = sanitizeChapterHtml(html);
  const lower = out.toLowerCase();
  const bad = /<script|<iframe|<object|<embed|<style|<link|<meta|<base|<form|<input|<button|<template|<svg/.test(lower) ||
    /\son[a-z]+\s*=/.test(lower) ||
    /(href|src)\s*=\s*["']?\s*(javascript|data|vbscript):/.test(lower) ||
    /expression\s*\(/.test(lower) || /position\s*:\s*fixed/.test(lower);
  ck('tấn công bị chặn: ' + name, !bad, out, 'không còn mẫu nguy hiểm');
}
/* Thẻ KHÔNG có '>' đóng ở cuối chuỗi: trình duyệt vẫn dựng phần tử kèm thuộc
   tính on* (vd mở bằng innerHTML), nên bộ lọc phải THOÁT '<' thành chữ thay vì
   chép nguyên phần còn lại. Kiểm cả chuỗi lẫn DOM thật (mục 5). */
const unterminated = [
  ['img onerror', '<img src=x onerror=alert(1)', '&lt;img src=x onerror=alert(1)'],
  ['script', '<script alert(1)', '&lt;script alert(1)'],
  ['giữa câu chữ', 'Chữ thường <img src=x onerror=alert(1)', 'Chữ thường &lt;img src=x onerror=alert(1)'],
  ['svg onload', '<svg onload=alert(1)', '&lt;svg onload=alert(1)'],
];
for (const [name, input, want] of unterminated) {
  const out = sanitizeChapterHtml(input);
  ck('thẻ thiếu > bị thoát thành chữ: ' + name, out === want, out, want);
  ck('thẻ thiếu > không còn dấu < thô: ' + name, out.indexOf('<') < 0, out, 'không còn <');
}

/* chữ trong cụm bị bỏ KHÔNG được sót lại (nút chết “1 2 3…” là rác) */
ck('nút phân trang Blogger bị bỏ cả chữ', sanitizeChapterHtml('<div class="pagination-container"><button>1</button><button>2</button></div>') === '', sanitizeChapterHtml('<div class="pagination-container"><button>1</button><button>2</button></div>'), '');
/* chữ của đoạn văn THẬT vẫn còn */
ck('chữ trong <div> đoạn văn vẫn còn', sanitizeChapterHtml('<div>Đoạn văn thật.</div>').includes('Đoạn văn thật.'), sanitizeChapterHtml('<div>Đoạn văn thật.</div>'), 'còn chữ');

/* ---- 2. HTML THẬT của chương: định dạng + ảnh + link phải giữ ---- */
const keep = [
  ['đoạn văn bằng <div>', '<div>Một</div><div>Hai</div>', '<div>Một</div><div>Hai</div>'],
  ['<p> + <b> + <i>', '<p><b>đậm</b> và <i>nghiêng</i></p>', '<p><b>đậm</b> và <i>nghiêng</i></p>'],
  ['class Blogger giữ nguyên', '<div class="separator">a</div>', '<div class="separator">a</div>'],
  ['style an toàn giữ nguyên', '<div style="height: 12px;">a</div>', '<div style="height: 12px;">a</div>'],
  ['ảnh https giữ nguyên', '<img src="https://blogger.googleusercontent.com/a.jpg" alt="x" loading="lazy">', '<img src="https://blogger.googleusercontent.com/a.jpg" alt="x" loading="lazy">'],
  ['ảnh nội bộ Worker giữ nguyên', '<img src="/api/img/abc123def456">', '<img src="/api/img/abc123def456">'],
  ['link https + target', '<a href="https://a.test/x" target="_blank">nguồn</a>', '<a href="https://a.test/x" target="_blank" rel="noopener noreferrer nofollow">nguồn</a>'],
  ['danh sách', '<ul><li>một</li></ul>', '<ul><li>một</li></ul>'],
  ['hr', '<hr>', '<hr>'],
  ['id vô hại giữ nguyên', '<div id="btn-3">a</div>', '<div id="btn-3">a</div>'],
];
for (const [name, input, want] of keep) {
  const out = sanitizeChapterHtml(input);
  ck('giữ nguyên: ' + name, out === want, out, want);
}
/* id trùng với id của trang đọc → bỏ (chống $() bắt nhầm phần tử của web) */
const dupId = sanitizeChapterHtml('<div id="rdText">a</div><div id="czHeader">b</div>');
ck('bỏ id trùng với trang đọc', !dupId.includes('id='), dupId, 'không còn id');

/* ---- 3. hàm phụ ---- */
ck('safeUrlValue: https ok', safeUrlValue('https://a.test/x') === 'https://a.test/x', safeUrlValue('https://a.test/x'), 'giữ');
ck('safeUrlValue: javascript: bị bỏ', safeUrlValue('javascript:alert(1)') === '', safeUrlValue('javascript:alert(1)'), '');
ck('safeUrlValue: ký tự điều khiển bị bỏ', safeUrlValue('java\u0000script:alert(1)') === '', safeUrlValue('java\u0000script:alert(1)'), '');
ck('safeUrlValue: #neo giữ', safeUrlValue('#phan-2') === '#phan-2', safeUrlValue('#phan-2'), 'giữ');
ck('safeStyleValue: màu ok', safeStyleValue('color: red; text-align: center') === 'color: red; text-align: center', safeStyleValue('color: red; text-align: center'), 'giữ');
ck('safeStyleValue: expression bị bỏ cả chuỗi', safeStyleValue('width: expression(alert(1))') === '', safeStyleValue('width: expression(alert(1))'), '');
ck('safeStyleValue: position fixed → static', safeStyleValue('position: fixed; top: 0') === 'position:static; top: 0', safeStyleValue('position: fixed; top: 0'), 'static');

/* ---- 4. dữ liệu hỏng không làm nổ hàm ---- */
ck('rỗng → rỗng', sanitizeChapterHtml('') === '' && sanitizeChapterHtml(null) === '', [sanitizeChapterHtml(''), sanitizeChapterHtml(null)], ['', '']);
ck('thẻ mở lơ lửng', typeof sanitizeChapterHtml('<div>a') === 'string', sanitizeChapterHtml('<div>a'), 'chuỗi');
ck('dấu < lơ lửng được thoát thành chữ', sanitizeChapterHtml('a < b') === 'a &lt; b', sanitizeChapterHtml('a < b'), 'a &lt; b');
ck('chữ "<3" vẫn đọc ra "<3"', sanitizeChapterHtml('Chữ <3') === 'Chữ &lt;3', sanitizeChapterHtml('Chữ <3'), 'Chữ &lt;3');
ck('"<<" trước thẻ bị bỏ không dựng thành <script>', sanitizeChapterHtml('<<</style>script>x') === '&lt;&lt;script>x', sanitizeChapterHtml('<<</style>script>x'), '&lt;&lt;script>x');
ck('chữ có <3 và >5 không bị nuốt', sanitizeChapterHtml('Chữ <3 và >5').indexOf('3') >= 0 && sanitizeChapterHtml('Chữ <3 và >5').indexOf('5') >= 0, sanitizeChapterHtml('Chữ <3 và >5'), 'còn chữ');
ck('chuỗi rất lớn bị chặn', sanitizeChapterHtml('a'.repeat(5 * 1024 * 1024)) === '', 'chặn', '');

/* ---- 4b. Vector nguy hiểm kinh điển — phải BIẾN MẤT khỏi đầu ra (không chỉ
   “không khớp regex”): xlink:href, -moz-binding, @import, url(data:), entity
   mã hoá… Đây là những mẫu đã từng được báo trong rà soát bảo mật; nếu ai đó
   chỉnh SAFE_ATTRS/safeStyleValue làm hở chúng thì bài này đỏ ngay. ---- */
const vectorCases = [
  ['svg > a xlink:href javascript', '<svg><a xlink:href="javascript:alert(1)">bấm</a></svg>', ['xlink:href', 'javascript:']],
  ['svg > image xlink:href data html', '<svg><image xlink:href="data:image/svg+xml;base64,PHN2Zz4="></image></svg>', ['xlink:href', 'data:image/svg']],
  ['svg > use xlink:href', '<svg><use xlink:href="//evil/sprite.svg#x"></use></svg>', ['xlink:href']],
  ['math href javascript', '<math><mtext><a href="javascript:alert(1)">x</a></mtext></math>', ['javascript:']],
  ['style -moz-binding', '<div style="-moz-binding:url(//evil/x.xml#xss)">a</div>', ['-moz-binding', 'evil']],
  ['style behavior url', '<div style="behavior:url(#default#VML)">a</div>', ['behavior']],
  ['style @import', '<div style="background:red;@import url(//evil/x.css)">a</div>', ['@import', 'evil']],
  ['style url(data:)', '<div style="background:url(data:text/html;base64,PHNjcmlwdD4=)">a</div>', ['data:text/html']],
  ['style url(javascript:)', '<div style="background:url(javascript:alert(1))">a</div>', ['javascript:']],
  ['href encode entity javascript', '<a href="javascript&#58;alert(1)">bấm</a>', ['javascript']],
  ['href encode backslash', '<a href="java\\script:alert(1)">bấm</a>', ['javascript']],
  ['href null byte', '<a href="java\u0000script:alert(1)">bấm</a>', ['javascript:']],
  ['srcset javascript lẫn lộn', '<img srcset="x 1x, javascript:alert(1) 2x">', ['javascript:']],
  ['form action javascript', '<form action="javascript:alert(1)"><button>Gửi</button></form>', ['javascript:', '<form']],
  ['input formaction', '<input type="image" formaction="javascript:alert(1)">', ['javascript:', '<input']],
  ['a ping tới host ngoài', '<a href="https://a.test/" ping="https://evil/collect">x</a>', ['ping=']],
];
for (const [name, input, mustNotHave] of vectorCases) {
  const out = sanitizeChapterHtml(input);
  const low = out.toLowerCase();
  const leaked = mustNotHave.filter((bad) => low.includes(String(bad).toLowerCase()));
  ck('vector biến mất: ' + name, leaked.length === 0, leaked.length ? out : 'sạch', 'không còn: ' + mustNotHave.join(', '));
}
/* srcset hợp lệ nhưng CÓ mục độc: giữ mục tốt, bỏ mục độc */
ck('srcset lọc mục độc, giữ mục tốt',
   sanitizeChapterHtml('<img srcset="https://a.test/x.jpg 1x, javascript:alert(1) 2x">') === '<img srcset="https://a.test/x.jpg 1x">',
   sanitizeChapterHtml('<img srcset="https://a.test/x.jpg 1x, javascript:alert(1) 2x">'),
   '<img srcset="https://a.test/x.jpg 1x">');

/* ---- 5b. sc-chat bản 3 (30/12/2026): menu “⋯” details/summary được giữ,
   nhưng details[open] KHÔNG bao giờ thoát ra cho người đọc; loại tin sticker /
   đã thu hồi + dòng “Đã xem” giữ nguyên; contenteditable bị gỡ ---- */
const chatV3 = '<div class="sc-chat" contenteditable="false" spellcheck="false">\n' +
  '  <div class="sc-chat__head">\n' +
  '    <span class="sc-chat__back" aria-hidden="true">‹</span>\n' +
  '    <span class="sc-chat__title">Wunter</span>\n' +
  '    <details class="sc-menu" open>\n' +
  '      <summary class="sc-menu__btn" title="Tuỳ chọn hội thoại">⋯<span class="sc-sr">Tuỳ chọn hội thoại</span></summary>\n' +
  '      <ul class="sc-menu__list">\n' +
  '        <li class="sc-menu__item"><span class="sc-menu__ico" aria-hidden="true">☎</span><span>Bắt đầu cuộc gọi</span></li>\n' +
  '        <li class="sc-menu__item sc-menu__item--danger"><span class="sc-menu__ico" aria-hidden="true">🚫</span><span>Chặn người này</span></li>\n' +
  '      </ul>\n' +
  '    </details>\n  </div>\n' +
  '  <div class="sc-chat__body">\n' +
  '    <div class="sc-group sc-group--out"><div class="sc-bubbles"><div class="sc-bubble sc-bubble--sticker">😂</div>\n' +
  '        <div class="sc-mact" aria-hidden="true"><span class="sc-mact__item">↩ Thu hồi</span></div></div></div>\n' +
  '    <div class="sc-group sc-group--out"><div class="sc-bubbles"><div class="sc-bubble sc-bubble--revoked">Bạn đã thu hồi một tin nhắn</div></div></div>\n' +
  '    <div class="sc-seen">Đã xem</div>\n  </div>\n</div>';
const chatOut = sanitizeChapterHtml(chatV3);
ck('menu “⋯” giữ details/summary + class', chatOut.includes('<details class="sc-menu">') && chatOut.includes('sc-menu__btn') && chatOut.includes('<summary'), chatOut, 'details+summary còn');
ck('details[open] bị gỡ (menu không mở sẵn cho người đọc)', !/<details[^>]*\sopen/i.test(chatOut), chatOut, 'không còn open');
ck('sc-seen / sc-bubble--sticker / sc-bubble--revoked được giữ', chatOut.includes('sc-seen') && chatOut.includes('sc-bubble--sticker') && chatOut.includes('sc-bubble--revoked'), chatOut, 'còn đủ loại tin');
ck('sc-mact (aria-hidden) được giữ', chatOut.includes('sc-mact') && chatOut.includes('aria-hidden="true"'), chatOut, 'còn nút Thu hồi trang trí');
ck('contenteditable bị gỡ khỏi khối chat', !chatOut.includes('contenteditable'), chatOut, 'không contenteditable');
ck('spellcheck trên khối chat được giữ', chatOut.includes('spellcheck="false"'), chatOut, 'còn spellcheck');
ck('title trên summary được giữ', chatOut.includes('title="Tuỳ chọn hội thoại"'), chatOut, 'còn title');

/* ---- 5. kiểm bằng DOM THẬT: đầu ra không được dựng phần tử hay thuộc tính
   nguy hiểm nào (đây là lớp kiểm đúng thứ trình duyệt nhìn thấy) ---- */
import { createRequire } from 'module';
const requireCjs = createRequire(import.meta.url);
let JSDOM = null;
try { ({ JSDOM } = requireCjs('jsdom')); } catch (e) { JSDOM = null; }
if (JSDOM) {
  const doc = new JSDOM('<div id="x"></div>').window.document;
  const host = doc.getElementById('x');
  const evil = [
    '<img src=x onerror=alert(1)',
    '<img src=x onerror=alert(1)>',
    '<a href="javascript:alert(1)">bấm</a>',
    '<div style="background:url(javascript:alert(1))">a</div>',
    '<svg onload=alert(1)>',
    '<img src="x" onerror="alert(1)"',
  ];
  for (const html of evil) {
    host.innerHTML = sanitizeChapterHtml(html);
    let unsafe = '';
    host.querySelectorAll('*').forEach((el) => {
      const tag = el.tagName.toLowerCase();
      if (['script', 'iframe', 'object', 'embed', 'svg', 'form', 'input', 'style', 'link', 'meta', 'base'].includes(tag)) unsafe += ' tag:' + tag;
      Array.prototype.forEach.call(el.attributes, (a) => {
        const n = a.name.toLowerCase(), v = String(a.value);
        if (n.indexOf('on') === 0) unsafe += ' attr:' + n;
        if ((n === 'href' || n === 'src' || n === 'poster' || n === 'cite') && /^\s*(javascript|vbscript|data:text\/html)/i.test(v)) unsafe += ' url:' + n;
        if (n === 'style' && /javascript:|expression\s*\(|behavior\s*:|@import/i.test(v)) unsafe += ' style';
      });
    });
    ck('DOM thật không dựng mã nguy hiểm: ' + html, !unsafe, unsafe || 'sạch', 'sạch');
  }
  host.innerHTML = '';
} else {
  ck('có jsdom để kiểm bằng DOM thật', false, 'thiếu jsdom', 'có jsdom');
}

const bad = checks.filter((c) => !c.ok);
console.log(JSON.stringify({
  tongSo: checks.length,
  dat: checks.length - bad.length,
  loi: bad.map((c) => c.name + ' (nhận: ' + JSON.stringify(c.got) + ', cần: ' + JSON.stringify(c.want) + ')'),
}, null, 1));
process.exit(bad.length ? 1 : 0);

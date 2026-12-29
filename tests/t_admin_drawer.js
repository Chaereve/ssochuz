#!/usr/bin/env node
/* Admin · ngăn kéo mobile (drawer) & lớp tối màn hình
   ---------------------------------------------------------------------------
   Chủ trang báo: "side bar lúc bật ra xong bật vô thì nó vẫn bị làm mờ đen
   màn hình". Nguyên nhân gốc: luật `.app.drawer .scrim{display:block}` được
   khai báo TOÀN CỤC (không gói trong @media), nên hễ state.drawer treo — ví
   dụ đang mở ngăn kéo ở khổ ≤820px rồi xoay máy/kéo cửa sổ vượt 820px — thì
   lớp tối rgba(5,4,4,.72) vẫn phủ MỌI THỨ ở mọi khổ màn: mọi nút trên thanh
   đầu (z 30) và vùng nội dung nằm dưới scrim, còn sidebar quay lại bố cục
   lưới thường cũng bị phủ tối, nút ☰ không còn để bấm đóng.

   Bài kiểm khoá ba điều:
     1. CSS TĨNH: luật hiện scrim khi drawer mở PHẢI nằm trong khổ mobile
        (@media ≤820px hoặc body.sim360); tuyệt đối không được ở vùng CSS
        toàn cục. (jsdom không áp @media nên phải khoá bằng đọc mã.)
     2. JS: admin.html tự đóng ngăn kéo khi khổ màn vượt 820px
        (matchMedia('(max-width:820px)') ⇒ change ⇒ drawer=false).
     3. HÀNH VI (jsdom): bấm ☰ mở ⇒ #app.drawer có mặt; bấm lại ☰ ⇒ mất;
        mở lại rồi Esc ⇒ mất; mở lại rồi bấm #scrim ⇒ mất.
   Chạy: node tests/t_admin_drawer.js */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };
const html = read('admin.html');

/* ---------- 1. CSS: luật scrim-drawer KHÔNG được ở vùng CSS toàn cục ---------- */
const css = html.match(/<style>[\s\S]*?<\/style>/)[0];
const noAtMedia = (src) => {
  /* xoá mọi khối @media…{…} (cân bằng ngoặc) — phần còn lại là CSS toàn cục */
  let out = '', i = 0;
  while (i < src.length) {
    const j = src.indexOf('@media', i);
    if (j < 0) { out += src.slice(i); break; }
    out += src.slice(i, j);
    let depth = 0, k = src.indexOf('{', j);
    for (let m = k; m < src.length; m++) {
      if (src[m] === '{') depth++;
      else if (src[m] === '}') { depth--; if (depth === 0) { i = m + 1; break; } }
    }
  }
  return out;
};
const globalCss = noAtMedia(css).split('\n').filter(l => !l.includes('body.sim360 ')).join('\n');
ok(!/\.app\.drawer \.scrim\s*\{[^}]*(display\s*:\s*block|opacity\s*:\s*1)/.test(globalCss),
  'luật hiện scrim khi drawer mở phải nằm trong @media ≤820px/sim360 — để global thì xoay máy/resize màn hình vẫn bị lớp tối phủ');
const m820 = css.match(/@media \(max-width:820px\)\{[\s\S]*?\n\}/);
ok(!!m820 && /\.app\.drawer \.scrim\{opacity:1;visibility:visible;pointer-events:auto\}/.test(m820[0]),
  '@media (max-width:820px) phải chứa luật hiện scrim (opacity:1;visibility:visible;pointer-events:auto)');
ok(/body\.sim360 \.app\.drawer \.scrim\{opacity:1;visibility:visible;pointer-events:auto\}/.test(css),
  'body.sim360 (bản thử khung 360px) cũng phải hiện scrim khi drawer mở');
ok(/\.scrim\{[^}]*transition:opacity \.24s/.test(css),
  'scrim phải có transition mờ dần (không bật/tắt cứng)');
ok(/\.side-scroll::-webkit-scrollbar\{width:8px/.test(css),
  'thanh cuộn .side-scroll phải mảnh & hợp token cả trên Chrome/Windows');
ok(/class="tool icon drawer-close" data-act="close-drawer"/.test(html),
  'ngăn kéo phải có nút đóng X (close-drawer) trong dải brand khi ở khổ mobile');
ok(/body\.drawer-open\{overflow:hidden\}/.test(css),
  'body.drawer-open phải khoá cuộn nền khi ngăn kéo mở');
/* 29/12/2026 — LỖI GỐC “bấm X không đóng ngăn kéo” (chủ trang: “nhấn đóng sidebar
   trong admin panel ko đc”): guard cũ nuốt mọi close-drawer INSIDE .sidebar —
   mà nút X duy nhất nằm đúng trong đó. Guard đó không bảo vệ gì (scrim nằm
   NGOÀI .sidebar nên không bao giờ khớp), chỉ giết nút X. Guard close-modal
   y hệt giết mọi nút Huỷ/Đóng/X bên trong modal. Cả hai đã bị gỡ. */
ok(!/close-drawer'&&e\.target\.closest\('\.sidebar'\)\)return/.test(html),
  'cấm guard close-drawer theo closest(.sidebar) — nó nuốt chính nút X');
ok(!/close-modal'&&e\.target\.closest\('\.modal'\)\)return/.test(html),
  'cấm guard close-modal theo closest(.modal) — nó nuốt mọi nút đóng của modal');
const m820all = css.match(/@media \(max-width:820px\)\{[\s\S]*?\n\}/g) || [];
const m820col = m820all.find(b => b.includes('.app.collapsed')) || '';
ok(/\.app\.collapsed\{grid-template-columns:var\(--side-col\) minmax\(0,1fr\)\}/.test(m820col),
  '≤820px: thu gọn phải trả layout về cột rail --side-col (nút Thu gọn có tác dụng thật)');
ok(/\.app\.collapsed \.sidebar\{position:sticky/.test(m820col),
  '≤820px: rail phải position:sticky (gỡ kiểu off-canvas của ngăn kéo)');
ok(/\.app\.collapsed \.frame\{grid-column:2/.test(m820col),
  '≤820px: frame phải về cột 2 khi rail');
ok(!/(^|\n)\s*\.app\.collapsed\{--side:270px\}/.test(css),
  'luật “collapsed = ép 270px mở lại” (thu gọn không tác dụng) phải bị gỡ ở khổ ≤820px');
ok(/drawer-open',state\.drawer/.test(html),
  'render() phải bật/tắt lớp drawer-open theo trạng thái ngăn kéo');

/* ---------- 2. JS: tự đóng ngăn kéo khi vượt 820px ---------- */
ok(/matchMedia\('\(max-width:820px\)'\)/.test(html),
  'admin.html phải nghe matchMedia(’(max-width:820px)’)');
ok(/!mq\.matches&&state\.drawer/.test(html) && /state\.drawer=false;\s*render\(\)/.test(html),
  'khi khổ màn vượt 820px, ngăn kéo phải tự đóng (drawer=false + render)');
ok(/aria-expanded="'\+\(state\.drawer\?'true':'false'\)/.test(html),
  'nút ☰ phải mang aria-expanded theo trạng thái ngăn kéo');

/* ---------- 3. Hành vi trong jsdom ---------- */
const { JSDOM, VirtualConsole } = require('jsdom');
const bare = html.replace(/<script src="\/admin-real\.js[^"]*"><\/script>/, '');
const vc = new VirtualConsole();
const jsErrors = [];
vc.on('jsdomError', (e) => jsErrors.push(String(e && e.message)));
const dom = new JSDOM(bare, { url: 'https://ssochuz.pages.dev/admin', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc });
const w = dom.window;
w.fetch = () => Promise.reject(new Error('không cần mạng cho bài kiểm drawer'));
w.scrollTo = () => {};
w.HTMLElement.prototype.scrollIntoView = function () {};
setTimeout(() => {
  const S = () => w.CZ_MOCKUP.state;
  const app = w.document.getElementById('app');
  const scrim = w.document.getElementById('scrim');
  const burger = () => w.document.querySelector('[data-act="toggle-drawer"]');
  const esc = () => w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  try {
    S().route = 'dashboard'; w.render();
    ok(!app.classList.contains('drawer'), 'ban đầu ngăn kéo phải đóng');
    burger().click();
    ok(app.classList.contains('drawer'), 'bấm ☰ lần 1: ngăn kéo mở');
    burger().click();   /* render dựng lại topbar ⇒ query lại */
    ok(!app.classList.contains('drawer'), 'bấm ☰ lần 2: ngăn kéo đóng');
    burger().click();
    ok(app.classList.contains('drawer'), 'bấm ☰ lần 3: ngăn kéo mở lại');
    esc();
    ok(!app.classList.contains('drawer'), 'Esc đóng ngăn kéo');
    burger().click();
    ok(app.classList.contains('drawer'), 'bấm ☰ mở lại lần nữa');
    var xBtn = w.document.querySelector('.drawer-close');
    ok(!!xBtn, 'nút X (.drawer-close) có mặt trong dải brand ngăn kéo');
    xBtn.click();
    ok(!app.classList.contains('drawer'), 'bấm nút X trong ngăn kéo đóng ngăn kéo');
    burger().click();
    scrim.click();
    ok(!app.classList.contains('drawer'), 'bấm lớp tối (scrim) đóng ngăn kéo');
    ok(jsErrors.length === 0, 'không lỗi JS: ' + jsErrors.join(' | '));
  } catch (e) {
    loi++; console.error('✗ ngoại lệ: ' + (e && e.message));
  }
  console.log(loi === 0 ? 'ĐẠT: ngăn kéo mobile tự đóng đúng lúc, lớp tối không treo.' : 'HỎNG ' + loi + ' mục.');
  process.exit(loi === 0 ? 0 : 1);
}, 120);

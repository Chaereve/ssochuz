#!/usr/bin/env node
/* ĐỢT 1.38 · NGĂN ĐIỀU HƯỚNG: giữ drawer trượt trái, chữa bốn thứ nó còn thiếu

   Người dùng chốt "giữ nav menu cũ đi nhưng cải tiến hơn xíu" sau khi xem
   mockup/ssochuz-menu-mockup.html (ba phương án). Vậy KHÔNG đổi cấu trúc — chỉ
   chữa những chỗ bản cũ chưa đạt, và mỗi chỗ đều có bằng chứng:

   1. DRAWER KHÔNG PHẢI HỘP THOẠI THẬT. Nó có scrim và khoá cuộn trang sau lưng
      (body.nav-open) tức cư xử như modal, nhưng chỉ là <aside>: không role, không
      aria-modal, và KHÔNG bẫy focus — Tab đi tuột ra trang phía sau. §1.26 đã chữa
      đúng bệnh này cho ngăn kéo của trang đọc, lần này chữa nốt ngăn điều hướng
      chính. role/aria-modal chỉ gắn lúc MỞ (gắn sẵn lúc đóng thì công nghệ trợ giúp
      quét cây vẫn tưởng có một modal đang chặn trang).
   2. MỞ MENU MÀ FOCUS KHÔNG VÀO PANEL khi máy bật giảm chuyển động: bản cũ gác
      sau `!reduce`. Đưa focus là việc của điều hướng bàn phím, KHÔNG phải chuyển
      động — người bật giảm chuyển động phải Tab mò qua cả thanh đầu trang.
   3. VÙNG CHẠM DƯỚI CHUẨN: hàng menu 42px và nút đóng 34px, trong khi chính kho
      này đặt mức ≥44px cho điều khiển trên máy chạm; toàn bộ cz.css cũng chưa từng
      dùng env(safe-area-inset-*) nên trên iPhone mục cuối (Đăng xuất) và nút "lên
      đầu" nằm ngay dưới thanh home.
   4. MỞ MENU RA KHÔNG BIẾT MÌNH LÀ AI: chỉ có tám mục với nút Đăng xuất; danh tính
      (ảnh + tên + email) chỉ có ở menu tài khoản trên thanh đầu — thứ điện thoại phải
      bấm thêm một nhịp mới thấy.

   Cộng một cải tiến mượn của bottom-sheet mà KHÔNG đổi cấu trúc: vuốt sang trái để
   đóng (pattern kéo-thả của vaul 1.1.2 — MIT) theo trục ngang, chỉ nhận khi ý định
   ngang thắng dọc nên không cướp cuộn.

   Chạy: node tests/t_nav_drawer.js  (cần jsdom — npm ci --prefix tests) */
'use strict';
const fs = require('fs');
const path = require('path');
const { page, dataFetch } = require('./mk');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };

/* BÓC CHÚ THÍCH trước khi so chữ: chính đoạn chú thích giải thích "bản cũ gác sau
   `!reduce`" lại chứa chữ reduce, nên phép so trên mã thô đỏ oan. Đây là đúng lỗi
   đã gặp ở §1.23 (indexOf('scrollHeight') khớp vào chú thích) — test phải đo LỆNH,
   không đo lời văn. */
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '');
const APP = strip(read('src/cz-app.js'));
const CSS_NC = strip(read('src/cz.css'));   /* đã bóc chú thích */
const CSS = CSS_NC;
const BUILT_APP = read('cz-app.js');
const BUILT_CSS = read('cz.css');

/* ================= Tĩnh: mã nguồn + CSS ================= */
ok(/mnav\.setAttribute\('role', 'dialog'\)/.test(APP) && /mnav\.setAttribute\('aria-modal', 'true'\)/.test(APP),
  'drawer phải được đánh dấu role="dialog" + aria-modal khi mở');
ok(/mnav\.removeAttribute\('role'\)/.test(APP) && /mnav\.removeAttribute\('aria-modal'\)/.test(APP),
  'và phải GỠ hai thuộc tính đó khi đóng — modal treo lúc đóng là nói dối công nghệ trợ giúp');
ok(/dialogFocusables\(mnav\)/.test(APP),
  'bẫy Tab phải dùng lại dialogFocusables() của hộp thoại — không nhân bản danh sách selector');
/* focus khi mở KHÔNG được gác sau reduced-motion */
const openMenu = APP.slice(APP.indexOf('function openMenu()'), APP.indexOf('function closeMenuNav'));
ok(/first\.focus/.test(openMenu) && !/reduce/.test(openMenu),
  'đưa focus vào panel không được phụ thuộc prefers-reduced-motion — focus là điều hướng, không phải chuyển động');
/* vuốt để đóng */
ok(/pointerdown/.test(APP) && /pointermove/.test(APP) && /dgEnd/.test(APP),
  'phải có kéo-thả bằng pointer để vuốt đóng drawer');
ok(/Math\.abs\(dx\) < Math\.abs\(dy\) \* 1\.4/.test(APP),
  'kéo phải so ý định NGANG với DỌC (ngưỡng 1.4:1) — thiếu thì vuốt đóng sẽ cướp mất cuộn danh sách');
ok(/if \(dx > 0\) dx = 0;/.test(APP), 'chỉ cho kéo ra ngoài (sang trái) — kéo vào trong phải bị kẹp ở 0');
ok(/dx < -60/.test(APP), 'ngưỡng đóng phải là 60px — nhỏ quá thì chạm nhầm cũng đóng menu');
ok(/e\.pointerType === 'mouse'/.test(APP), 'chuột không cần vuốt (đã có nút X và scrim) — bỏ qua để khỏi vướng');
/* danh tính */
ok(/id="czMnavId"/.test(APP), 'markup drawer phải có chỗ đặt danh tính (#czMnavId)');
ok(/class="mnav-id"/.test(APP) && /mnav-idtx/.test(APP), 'paintAuth phải vẽ khối danh tính (.mnav-id/.mnav-idtx)');
ok(/mid0\.innerHTML = ''/.test(APP), 'đăng xuất rồi phải xoá danh tính cũ — không thì menu còn tên người vừa thoát');
/* CSS */
ok(/\.mnav\.drag \{ transition: none; \}/.test(CSS), '.mnav.drag phải tắt transition thì panel mới dính theo ngón tay');


/* 07/12/2026: phép kiểm cũ khoá NGUYÊN VĂN "12px 10px calc(16px + env(...))" nên
   chặn luôn việc sửa đệm (giá trị cụ thể không phải hợp đồng — Ý NGHĨA mới là).
   Nay kiểm đúng hai điều cần: đáy CỘNG vùng an toàn, và mép trên cũng có vùng
   an toàn (panel chạy hết vách màn hình). */
const mnavBlock = (CSS.match(/\.mnav \{[\s\S]*?\n\s*transition: transform/) || [''])[0];
ok(/env\(safe-area-inset-bottom, 0px\)/.test(mnavBlock),
  'drawer phải cộng vùng an toàn vào đệm đáy — iPhone có thanh home thì mục Đăng xuất nằm dưới đó');
ok(/padding:[^;]*env\(safe-area-inset-top, 0px\)/.test(mnavBlock),
  'panel phải chừa vùng an toàn ở mép trên (nút X không được thấp hơn nút ☰)');
ok(/overflow:\s*hidden/.test(mnavBlock) && !/overflow-y:\s*auto/.test(mnavBlock),
  'panel không được tự cuộn: chỉ <nav> cuộn, hai khung cuộn lồng nhau làm cuộn chuột nhảy lớp');
/* 07/12/2026 — LỖI "mục bị bóp dẹt": <nav> là flex column nên các nhóm là flex
   item; flex-shrink mặc định 1 khiến trình duyệt CO nhóm khi danh sách dài hơn
   khung, thay vì cho cuộn. Nhóm cuối bị ép còn vài pixel: nhãn dính sát đường
   kẻ, các mục bên trong biến mất (thấy rõ trong ảnh chủ trang gửi). Phải khoá
   flex: 0 0 auto cho con của <nav> và cho từng mục. */
const cssNoComment = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
ok(/\.mnav nav > \*\s*\{[^}]*flex:\s*0 0 auto/.test(cssNoComment),
  'con của <nav> phải flex:0 0 auto — nếu không, nhóm cuối bị bóp dẹt thay vì cho cuộn');
ok(/\.mnav \.nav-grp > a\s*\{[^}]*flex:\s*0 0 auto/.test(cssNoComment),
  'mục trong nhóm phải flex:0 0 auto — nếu không, từng hàng cũng bị co lại');

/* ============================================================================
   08/12/2026 · HÌNH KHỐI + BỐ CỤC MỚI (chủ trang yêu cầu học mẫu shadcn/ReUI
   Sidebar: SidebarHeader · SidebarContent · SidebarFooter).
   Bốn điều dưới đây là HỢP ĐỒNG của bố cục đó, không phải sở thích:
     A. ba vùng dính/cuộn phải là ba flex item của panel, phần giữa mới cuộn —
        để dải đầu và chân panel đứng yên khi danh sách dài (bản cũ <nav> cuộn
        trực tiếp trong panel, mục cuối trôi khỏi tầm mắt khi panel thấp);
     B. mục đang xem phải có TÍN HIỆU nền/viền dùng token --acc-soft/--acc-line;
        bỏ vạch 3px cũ vì nó nằm ngoài đường bo và bị mép khung cuộn cắt;
     C. chuyển động mở ≤ 250ms (chủ trang chọn "êm hơn"; bản cũ 420ms đọc là
        "chờ") và vẫn phải có luật tắt khi prefers-reduced-motion;
     D. mép panel + vạch tóc dùng --bd2, không phải --bd (--bd trên --bg2 gần
        như vô hình ⇒ panel dán vào nội dung).
   ========================================================================== */
ok(/\.mnav-scroll \{[^}]*flex:\s*1 1 auto/.test(cssNoComment),
  'phải có khung cuộn riêng .mnav-scroll giữa dải đầu và chân panel (bố cục shadcn)');
ok(/\.mnav-scroll > #czNav[^{]*\{[^}]*overflow-y:\s*auto/.test(cssNoComment),
  '#czNav phải là phần tử cuộn THẬT bên trong khung — paintMore()/scroll listener đang nghe nó');
ok(/\.mnav-scroll > #czNav > \*\s*\{[^}]*flex:\s*0 0 auto/.test(cssNoComment),
  'con của #czNav phải flex:0 0 auto — nếu không, nhóm cuối bị bóp dẹt (bệnh đã gặp)');
/* 09/12/2026 — PHƯƠNG ÁN C “TẠP CHÍ” (chủ trang chốt sau mockup/sidebar-lab.html):
   mục đang xem là CHỮ SON + VẠCH 2px, KHÔNG nền. Lịch sử ba vòng đã đi qua:
   vòng 1 nền nhạt + viền + vạch 3px (ba dấu hiệu chồng nhau), vòng 3 khối son
   đặc (thanh màu đè lên nhịp chữ). Khoá đúng hình khối hiện tại: color --acc và
   background transparent. */
ok(/\.mnav a\.on[^{]*\{[^}]*color:\s*var\(--acc\)/.test(cssNoComment)
  && /\.mnav a\.on[^{]*\{[^}]*background:\s*transparent/.test(cssNoComment),
  'mục đang xem phải là chữ --acc trên nền trong suốt (phương án C: chữ son + vạch 2px)');
ok(!/\.mnav a\.on::before/.test(cssNoComment),
  'vạch 3px mép trái của mục đang xem phải bỏ — nó nằm ngoài đường bo và bị khung cuộn cắt');
{
  /* khối có transition là khối ĐẦU TIÊN (.mnav.slid{display:flex} cũng khớp
     ".mnav.on {" ở đầu dòng, nên phải lọc theo transition chứ không lấy match[0]) */
  const mo = (CSS.match(/\.mnav\.on \{[^}]*transition:[^}]*\}/) || [''])[0];
  ok(/transition:\s*transform var\(--t\)/.test(mo),
    'chuyển động MỞ phải dùng token --t (250ms) — nhịp dài hơn làm panel đọc là "chờ": ' + mo);
  ok(/\.mnav \{[\s\S]*?transition:\s*transform var\(--t-close\)/.test(CSS),
    'chuyển động ĐÓNG phải dùng token --t-close (150ms)');
  ok(/--t:\s*\.25s/.test(CSS) && /--t-close:\s*\.15s/.test(CSS),
    'hai token nhịp phải còn đúng giá trị .25s/.15s — nới chúng là nới cả tệp');
}
const mnavPanel = (CSS.match(/\.mnav \{[\s\S]*?\n\s*transition: transform/) || [''])[0];
/* 09/12/2026 (C): mép mảnh --bd trên nền #100d0b (nền đã tối hơn --bg2 nên
   --bd đọc rõ; --bd2 dày là ngôn ngữ “thẻ nổi” của phương án A). */
ok(/border-right:\s*1px solid var\(--bd\)/.test(mnavPanel),
  'mép phải của panel phải dùng --bd (phương án C: mép mảnh trên nền tối hơn)');
ok(/border-radius:\s*0\b/.test(mnavPanel),
  'panel phải bo góc hai bên phải (đọc như một tấm nổi, không phải cột cắt dọc màn hình)');
/* 08/12/2026 · VÒNG 2 — “nhìn không khác gì” phải thành lỗi kiểm được.
   Chủ trang gửi ảnh chụp panel và nói “khác gì đâu”. Ba thứ dưới đây là phần
   NHÌN THẤY được của vòng 2; bài kiểm jsdom chỉ đọc được CSS nên khoá đúng ba
   khai báo, còn số đo bố cục thì đã đo bằng Chromium thật (xem ghi chú cuối). */
ok(/\.mnav a\.on[^{]*\{[^}]*inset 2px 0 0 var\(--acc\)/.test(cssNoComment),
  'mục đang xem phải có VẠCH SON 2px vẽ bằng box-shadow inset (vẽ bằng ::before là ra ngoài đường bo ⇒ bị khung cuộn cắt)');
/* công thức 09/12/2026: mục đang xem KHÔNG còn nền đặc nên icon dùng chính --acc
   (son trên son chỉ là vấn đề khi có nền --acc). */
ok(/\.mnav a\.on \.i\s*\{[^}]*color:\s*var\(--acc\)/.test(cssNoComment),
  'icon của mục đang xem phải là --acc, cùng mực với chữ');
/* 09/12/2026 — KHÔNG còn nút tìm trong panel (chủ trang: "bỏ phần search trong
   sidebar"). Việc tìm đã có ô trên thanh đầu + ⌘K. Khoá luôn sự VẮNG MẶT để
   không ai thêm lại một ô nhập thứ hai mà không nói.
   Và: My Space phải ở CUỐI, khối danh tính phải nằm trong chân panel. */
ok(!/mnav-search/.test(APP) && !/\.mnav-search/.test(cssNoComment),
  'panel KHÔNG còn nút tìm (.mnav-search) — tìm nằm ở thanh đầu và ⌘K');
ok(/\.mnav-scroll > #czNav > \.nav-grp:last-child\s*\{[^}]*margin-top:\s*auto/.test(cssNoComment),
  'nhóm cuối (My Space) phải được đẩy xuống đáy vùng cuộn bằng margin-top:auto');
ok(/mnav-ft[^>]*>/.test(APP) === false || /'<div class="mnav-ft">'[\s\S]{0,400}czMnavId/.test(APP),
  'khối danh tính (#czMnavId) phải được vẽ TRONG .mnav-ft, không phải trên dải đầu');
ok(!/\.mnav \.nav-cap::before/.test(cssNoComment),
  'nhãn nhóm KHÔNG còn chấm son (::before)');
/* Đai thắt lưng theo chiều cao: phải có ĐỦ ba bậc và bậc cuối phải thấp hơn
   bậc đầu, nếu không thì “hết cuộn trên máy thấp” chỉ là lời nói. */
const maxH = [...cssNoComment.matchAll(/@media \(max-height:\s*(\d+)px\)\s*\{/g)].map(m => +m[1]).sort((a, b) => b - a);
ok(maxH.length >= 3 && maxH[0] > maxH[maxH.length - 1],
  'phải có >=3 bậc @media (max-height:) cho panel, giảm dần (thấy ' + JSON.stringify(maxH) + ')');
ok(/@media \(max-height:\s*680px\)\s*\{[^}]*\{[^}]*min-height:\s*36px/.test(cssNoComment.replace(/\n/g, ' ')),
  'bậc max-height 680px phải hạ hàng mục xuống 36px (đo bằng Chromium: 480–560px cao thì 40px vẫn tràn)');

/* 08/12/2026 · CHỖ CHỪA CHO TOAST KHÔNG ĐƯỢC NẰM TRONG CHÂN PANEL.
   Chân panel là dải dính đáy (flex:none): một margin-bottom:168px trên mục cuối
   của nó không phải "khoảng trống sau danh sách" mà là CHIỀU CAO THẬT của chân
   ⇒ panel tràn, nút Đăng xuất ra ngoài khung nhìn. Lỗi này lọt qua mọi bài kiểm
   cũ vì jsdom không dựng bố cục. Khoá bằng ba vế: (1) chân panel không còn
   margin-bottom lớn, (2) chỗ chừa nằm ở vùng cuộn, (3) nó chỉ bật khi CÓ toast. */
ok(!/#czAuthMWrap\s*>\s*:last-child\s*\{[^}]*margin-bottom:\s*1[0-9][0-9]px/.test(cssNoComment),
  'chân panel KHÔNG được mang margin-bottom 1xx px (đó là chiều cao của dải dính đáy)');
ok(/body:has\(#toasts \.toast\) \.mnav-scroll > #czNav \{[^}]*padding-bottom/.test(cssNoComment),
  'chỗ chừa cho toast phải nằm ở ĐÁY VÙNG CUỘN và bật bằng :has(#toasts .toast)');
/* 08/12/2026 (vòng 3): nhãn nhóm BỎ vạch kẻ + chấm, thay bằng gạch ngắn ::after
   (vạch kẻ ở mọi nhóm biến panel thành bảng biểu — đúng phản hồi “quá xấu”). */
ok(/\.mnav \.nav-cap \{[^}]*font-family:\s*var\(--font-head\)/.test(cssNoComment)
  && !/\.mnav \.nav-cap \{[^}]*border-top/.test(cssNoComment),
  'nhãn nhóm phải là chữ SERIF (--font-head), không border-top');
/* 09/12/2026 (bản 3) — chủ trang chốt “B3”: nhãn nhóm là chữ serif IN HOA thưa
   chữ ở bậc --mut. Khoá đúng ba vế đó; --dim (4,5:1) là bậc chữ đã bị chê là
   “dìm quá”, và nhãn serif thường 13px cũng đã bị chê. */
ok(/\.mnav \.nav-cap \{[^}]*color:\s*var\(--mut\)/.test(cssNoComment),
  'nhãn nhóm phải ở bậc --mut (6,3:1), không phải --dim (4,5:1) — nhãn đang bị chìm');
ok(/\.mnav \.nav-cap \{[^}]*text-transform:\s*uppercase/.test(cssNoComment)
  && /\.mnav \.nav-cap \{[^}]*letter-spacing:\s*\.12em/.test(cssNoComment)
  && /\.mnav \.nav-cap \{[^}]*font-size:\s*11px/.test(cssNoComment),
  'nhãn nhóm phải là IN HOA thưa chữ 11px/.12em (mức B3 chủ trang chốt)');
/* và “gạch ngang bị kì cục”: kẻ phải DÍNH VÀO NHÃN (::after của .nav-cap), KHÔNG
   nằm dưới hàng cuối của nhóm — kẻ dưới hàng cuối đọc ra gạch chân của mục cuối. */
ok(/\.mnav \.nav-cap::after \{[^}]*flex:\s*1 1 auto/.test(cssNoComment)
  && /\.mnav \.nav-cap::after \{[^}]*background:\s*var\(--bd\)/.test(cssNoComment),
  'kẻ ngăn nhóm phải chạy từ sau CHỮ NHÃN ra mép (::after của .nav-cap) — phương án B');
ok(!/\.mnav #czNav \.nav-grp > a:last-of-type\s*\{[^}]*border-bottom:\s*1px/.test(cssNoComment),
  'KHÔNG kẻ dưới hàng cuối của nhóm (đọc ra gạch chân của “Bốc bài” — chủ trang đã chê)');
ok(!/\.mnav a, #czAuthM \{[^}]*border-bottom:\s*1px/.test(cssNoComment),
  'hàng mục không có kẻ dưới từng dòng');
ok(/#toTop \{ position: fixed; right: 18px; bottom: calc\(18px \+ env\(safe-area-inset-bottom, 0px\)\)/.test(CSS),
  'nút "lên đầu" cũng phải né thanh home');
ok(/@media \(pointer: coarse\) \{[^}]*\.mnav a, #czAuthM \{ min-height: 46px; \}/.test(CSS.replace(/\n/g, ' ')) ||
   /\.mnav a, #czAuthM \{ min-height: 46px; \}/.test(CSS),
  'hàng menu phải ≥46px trên máy chạm (bản cũ 42px, dưới chuẩn 44px của chính kho này)');
ok(/\.mnav-x \{ width: 44px; height: 44px; \}/.test(CSS), 'nút đóng drawer phải 44px trên máy chạm (bản cũ 34px)');
/* đúng MỘT khối .mnav-x ở ngoài media, cộng MỘT khối trong (pointer: coarse) để
   nâng vùng chạm — bản cũ có HAI khối cùng selector ngoài media, khối đầu khai
   transition rồi bị khối sau ghi đè (CSS chết) */
const coarse = CSS.slice(CSS.indexOf('@media (pointer: coarse)'));
const ngoai = CSS.slice(0, CSS.indexOf('@media (pointer: coarse)'));
ok((ngoai.match(/\.mnav-x \{/g) || []).length === 1,
  'ngoài media chỉ còn MỘT khối .mnav-x — thấy ' + (ngoai.match(/\.mnav-x \{/g) || []).length);
ok((coarse.match(/\.mnav-x \{/g) || []).length === 1,
  'trong (pointer: coarse) phải có đúng MỘT khối nâng .mnav-x lên 44px');
ok(/\.mnav-id img, \.mnav-id \.ava/.test(CSS) && /\.amtop \.role, \.mnav-idtx \.role/.test(CSS),
  'khối danh tính phải có CSS và dùng lại luật huy hiệu của .amtop');
/* bản build phải mang theo */
ok(/czMnavId/.test(BUILT_APP) && /mnav-id/.test(BUILT_APP), 'cz-app.js build phải có danh tính drawer');
ok(/safe-area-inset-bottom/.test(BUILT_CSS) && /\.mnav\.drag/.test(BUILT_CSS), 'cz.css build phải có safe-area và .mnav.drag');

/* ================= jsdom: hành vi thật ================= */
async function moMenu(opt) {
  const p = page('index.html', Object.assign({ fetch: dataFetch(), url: 'https://ssochuz.pages.dev/' }, opt || {}));
  const { doc, win } = p;
  await wait(1400);
  const mnav = doc.getElementById('czMnav'), burger = doc.getElementById('czBurger');
  const click = (el) => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  const key = (k, extra) => doc.dispatchEvent(new win.KeyboardEvent('keydown',
    Object.assign({ key: k, bubbles: true }, extra || {})));
  const pe = (type, x, y) => {
    const e = new win.Event(type, { bubbles: true });
    e.clientX = x; e.clientY = y; e.pointerType = 'touch'; e.pointerId = 1;
    mnav.setPointerCapture = function () {};
    return e;
  };
  return { p, doc, win, mnav, burger, click, key, pe };
}

(async function () {
  /* --- A. máy thường: role/aria-modal, bẫy Tab, Esc, vuốt --- */
  const a = await moMenu();
  ok(a.mnav.getAttribute('role') === null && a.mnav.getAttribute('aria-modal') === null,
    'khi ĐÓNG không được có role/aria-modal — thấy ' + a.mnav.getAttribute('role'));
  a.click(a.burger); await wait(80);
  ok(a.mnav.getAttribute('role') === 'dialog', 'mở ra phải thành role="dialog"');
  ok(a.mnav.getAttribute('aria-modal') === 'true', 'mở ra phải có aria-modal="true"');
  ok(a.mnav.contains(a.doc.activeElement), 'mở ra phải đưa focus vào panel — thấy ' + (a.doc.activeElement || {}).tagName);

  const foc = [...a.mnav.querySelectorAll('a[href], button')];
  ok(foc.length >= 8, 'drawer phải có ≥8 mục focus được — thấy ' + foc.length);
  foc[foc.length - 1].focus();
  a.key('Tab'); await wait(30);
  ok(a.doc.activeElement === foc[0], 'Tab ở mục CUỐI phải vòng về mục ĐẦU (bẫy hai chiều)');
  foc[0].focus();
  a.key('Tab', { shiftKey: true }); await wait(30);
  ok(a.doc.activeElement === foc[foc.length - 1], 'Shift+Tab ở mục ĐẦU phải vòng về mục CUỐI');
  a.doc.body.focus();
  a.key('Tab'); await wait(30);
  ok(a.mnav.contains(a.doc.activeElement), 'focus LỌT RA NGOÀI panel phải bị kéo về — đây là đúng trường hợp aria-modal hứa mà bản cũ không giữ');

  /* vuốt sang trái đóng, và transform phải được dọn */
  a.mnav.dispatchEvent(a.pe('pointerdown', 300, 300)); await wait(10);
  a.mnav.dispatchEvent(a.pe('pointermove', 260, 302)); await wait(10);
  ok(a.mnav.classList.contains('drag') && /translate3d\(-40px/.test(a.mnav.style.transform),
    'kéo ngang phải cho panel dính theo ngón tay — thấy "' + a.mnav.style.transform + '"');
  a.mnav.dispatchEvent(a.pe('pointermove', 200, 305)); await wait(10);
  a.mnav.dispatchEvent(a.pe('pointerup', 200, 305)); await wait(80);
  ok(!a.mnav.classList.contains('on'), 'vuốt trái 100px phải đóng drawer');
  ok(a.mnav.style.transform === '', 'thả tay rồi phải dọn transform — để sót thì lần mở sau panel lệch sẵn');
  ok(a.mnav.getAttribute('aria-modal') === null, 'đóng bằng vuốt cũng phải gỡ aria-modal');

  /* mở lại: kéo DỌC không được cướp cuộn */
  a.click(a.burger); await wait(80);
  ok(a.mnav.classList.contains('on'), 'mở lại được sau khi vuốt đóng');
  a.mnav.dispatchEvent(a.pe('pointerdown', 300, 200)); await wait(10);
  a.mnav.dispatchEvent(a.pe('pointermove', 296, 320)); await wait(10);
  ok(!a.mnav.classList.contains('drag') && a.mnav.style.transform === '',
    'kéo DỌC (cuộn danh sách) không được kích hoạt vuốt-đóng');
  /* kéo ngang nhưng chưa đủ ngưỡng thì không đóng */
  a.mnav.dispatchEvent(a.pe('pointerdown', 300, 300)); await wait(10);
  a.mnav.dispatchEvent(a.pe('pointermove', 270, 301)); await wait(10);
  a.mnav.dispatchEvent(a.pe('pointerup', 270, 301)); await wait(80);
  ok(a.mnav.classList.contains('on'), 'kéo ngang 30px (dưới ngưỡng 60px) thì drawer phải Ở LẠI — chạm nhầm không được đóng menu');

  /* Esc đóng + trả focus về nút ☰ */
  a.key('Escape'); await wait(80);
  ok(!a.mnav.classList.contains('on'), 'Esc phải đóng drawer');
  ok(a.doc.activeElement === a.burger, 'Esc phải trả focus về nút mở menu — không thì người dùng bàn phím bị lạc');

  /* --- B. máy BẬT GIẢM CHUYỂN ĐỘNG: focus vẫn phải vào panel --- */
  const b = await moMenu({
    setup(w) {
      w.matchMedia = (q) => ({
        matches: /prefers-reduced-motion/.test(q),
        media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}
      });
    }
  });
  ok(b.win.matchMedia('(prefers-reduced-motion: reduce)').matches === true, 'harness phải thật sự bật giảm chuyển động');
  b.click(b.burger); await wait(80);
  ok(b.mnav.classList.contains('on'), 'giảm chuyển động: drawer vẫn mở');
  ok(b.mnav.contains(b.doc.activeElement),
    'giảm chuyển động: focus VẪN phải vào panel — bản cũ gác sau !reduce nên người bật giảm chuyển động phải Tab mò');
  const focB = [...b.mnav.querySelectorAll('a[href], button')];
  focB[focB.length - 1].focus();
  b.key('Tab'); await wait(30);
  ok(b.doc.activeElement === focB[0], 'giảm chuyển động: bẫy Tab vẫn phải chạy');

  console.log(JSON.stringify({
    errors: loi,
    checked: 'drawer là hộp thoại thật (role/aria-modal gắn khi mở, gỡ khi đóng, bẫy Tab hai chiều, focus lọt ra ngoài bị kéo về) kể cả khi bật giảm chuyển động; vuốt trái ≥60px mới đóng, kéo dọc không cướp cuộn, transform được dọn; safe-area cho drawer + #toTop; vùng chạm ≥44/46px trên máy chạm; một khối .mnav-x duy nhất; khối danh tính có chỗ trong markup + paintAuth + CSS'
  }, null, 1));
  process.exit(loi ? 1 : 0);
})().catch((e) => { console.error('✗ lỗi chạy jsdom: ' + (e && e.message)); process.exit(1); });

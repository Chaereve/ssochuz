/* ============================================================================
   t_menu_keys.js — ARIA APG "Menu Button" cho hai menu thả xuống ở đầu trang
   ----------------------------------------------------------------------------
   Bối cảnh: #czAuthMenu (tài khoản) và #czNotifMenu (chuông chương mới) đều
   khai role="menu" với các con role="menuitem", nhưng trước nay chỉ có Esc +
   bấm ngoài để đóng. Nghĩa là:

     · mở menu xong focus VẪN ở nút — người dùng phím bấm Enter rồi không vào
       được menu, phải Tab mò;
     · phím mũi tên không làm gì, dù trình đọc màn hình đã rao "menu, 4 mục"
       và người dùng mong ↑/↓ đi từng mục (đúng hợp đồng mà role="menu" hứa);
     · Esc đóng mà không trả focus về nút mở ⇒ mất phương hướng.

   Khai báo semantics của menu mà không hiện thực thì tệ hơn không khai báo.
   Bài này khoá bộ phím theo APG (mở → mục đầu, ↑/↓ vòng quanh, Home/End hai
   đầu, Esc đóng + trả focus, Tab đóng rồi đi tiếp) và khoá cả tám nhãn
   aria-label vừa thêm cho các ô nhập chỉ có placeholder.

   Vì sao audit:a11y (axe-core) KHÔNG bắt được nhóm lỗi này: axe kiểm
   "element có tên truy cập không", mà placeholder thì trình duyệt vẫn dùng làm
   tên dự phòng, và <label> bọc ngoài dù RỖNG CHỮ vẫn được tính là có label.
   Nên phải khoá bằng bài riêng đọc DOM thật.

   Chạy:  cd tests && node t_menu_keys.js
   ========================================================================== */
const fs = require('fs'), path = require('path');
const { page, dataFetch, read, ROOT } = require('./mk');

const BASE = 'https://cms.test';
const wait = ms => new Promise(r => setTimeout(r, ms));
const loi = [];
const ok = (c, m) => { if (!c) loi.push(m); };

(async () => {
  /* =====================================================================
     1. MENU TÀI KHOẢN: mở là focus vào mục đầu, ↑/↓/Home/End, Esc trả focus
     ===================================================================== */
  const p = page('index.html', {
    config: { CZ_API: BASE },
    fetch: dataFetch({ apiBase: BASE }),
    setup(win) {
      win.localStorage.setItem('ssochuz-user', JSON.stringify({
        uid: 'sb-thuong', email: 'docgia@example.com', name: 'Đọc Giả', picture: '',
        exp: Math.floor(Date.now() / 1000) + 3600, provider: 'supabase'
      }));
      win.localStorage.setItem('ssochuz-auth-token', 'reader-token');
    }
  });
  const { win, doc } = p;
  await wait(1500);

  const btn = doc.querySelector('#czAuthBtn');
  const menu = doc.querySelector('#czAuthMenu');
  ok(!!btn && !!menu, 'không thấy #czAuthBtn/#czAuthMenu — shell đầu trang đổi cấu trúc');

  /* người đọc thường có đúng 4 mục: sửa hồ sơ, tủ truyện, đang đọc dở, đăng
     xuất. 25/12/2026: mục "Hội viên" rời menu theo yêu cầu chủ trang (đường
     vào còn: tab trong My Space + tường chắn ở chương khoá). */
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(120);

  const items = () => [...menu.querySelectorAll('[role="menuitem"]')];
  const act = () => doc.activeElement;
  const nameOf = el => (el && (el.id || (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24))) || '<null>';
  const key = (k, target) => (target || doc).dispatchEvent(
    new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

  ok(menu.classList.contains('on'), 'bấm nút mà menu không mở');
  ok(btn.getAttribute('aria-expanded') === 'true', 'mở menu mà aria-expanded vẫn false');
  ok(menu.getAttribute('role') === 'menu', '#czAuthMenu mất role="menu"');
  ok(items().length === 4, 'menu phải có đúng 4 mục (thấy ' + items().length + ')');
  ok(!items().some(el => (el.textContent || '').includes('Hội viên')), 'mục "Hội viên" đã bỏ khỏi menu (25/12) — không được quay lại');

  /* --- mở là focus phải vào MỤC ĐẦU, không ở lại nút --- */
  ok(act() === items()[0],
    'mở menu mà focus không vào mục đầu (đang ở ' + nameOf(act()) + ') — người dùng phím kẹt ở nút');

  /* --- ArrowDown đi xuống từng mục, hết danh sách thì VÒNG lên đầu --- */
  const mong = [1, 2, 3, 0];
  mong.forEach((mu, lan) => {
    key('ArrowDown');
    ok(act() === items()[mu],
      'ArrowDown lần ' + (lan + 1) + ' phải sang mục ' + mu + ', đang ở ' + nameOf(act()) +
      (mu === 0 && lan === 3 ? ' (chỗ này phải vòng về đầu)' : ''));
  });

  /* --- ArrowUp từ mục đầu phải vòng xuống CUỐI, không đứng yên --- */
  key('ArrowUp');
  ok(act() === items()[3], 'ArrowUp từ mục đầu không vòng xuống mục cuối (đang ở ' + nameOf(act()) + ')');

  /* --- Home / End --- */
  key('Home');
  ok(act() === items()[0], 'Home không về mục đầu');
  key('End');
  ok(act() === items()[3], 'End không tới mục cuối');

  /* --- ArrowDown phải preventDefault để trang không cuộn theo --- */
  const eDown = new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
  doc.dispatchEvent(eDown);
  ok(eDown.defaultPrevented, 'ArrowDown không preventDefault — trang sẽ cuộn trong khi người dùng đi menu');

  /* --- Esc: đóng VÀ trả focus về nút mở --- */
  key('Escape');
  await wait(60);
  ok(!menu.classList.contains('on'), 'Esc không đóng menu');
  ok(btn.getAttribute('aria-expanded') === 'false', 'Esc đóng menu mà không hạ aria-expanded');
  ok(act() === btn, 'Esc không trả focus về nút mở (đang ở ' + nameOf(act()) + ') — mất phương hướng');

  /* --- Tab: đóng menu nhưng KHÔNG preventDefault (để Tab đi tiếp sang phần
         khác của trang, đúng APG) --- */
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(100);
  const eTab = new win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  doc.dispatchEvent(eTab);
  ok(!menu.classList.contains('on'), 'Tab không đóng menu');
  ok(!eTab.defaultPrevented, 'Tab bị preventDefault — người dùng phím kẹt luôn trong menu');

  /* --- KHÔNG được còn hai handler Esc cũ: chúng đóng menu mà không trả focus,
         và vì đăng ký TRƯỚC nên sẽ chạy trước, làm handler mới không thấy menu
         nào đang mở ⇒ mất luôn việc trả focus. --- */
  /* Soi NGUỒN: bản build ở gốc đã minify nên tên hàm/biến bị đổi, các chốt
     chặn cấu trúc chỉ đọc được trong src/. Bản build được khoá ở mục 3 bằng
     chuỗi literal (sống sót qua minify). */
  const appSrc = read('src/cz-app.js');
  const appBuilt = read('cz-app.js');
  ok(!/Escape'\)\s*closeMenu\(\)/.test(appSrc),
    'cz-app.js còn handler Esc cũ cho menu tài khoản — sẽ chạy trước và nuốt mất việc trả focus');
  ok(!/Escape'\)\s*closeNotif\(\)/.test(appSrc),
    'cz-app.js còn handler Esc cũ cho menu chuông — trùng với handler chung');

  /* --- chuồng role: #czNotifMenu tự đổi sang role="status" khi đang tải hoặc
         rỗng. Lúc đó nó là live region, KHÔNG phải menu — dời focus vào một live
         region là sai. Khoá cái chốt chặn này. --- */
  ok(/getAttribute\('role'\)\s*!==\s*'menu'/.test(appSrc),
    'mất chốt chặn role !== "menu" — phím sẽ dời focus vào #czNotifMenu cả khi nó là live region');
  ok(/if \(menu\.classList\.contains\('on'\) && d\.activeElement === btn\) openHdrMenu\('czNotifMenu'\)/.test(appSrc),
    'mất đoạn dời focus bù cho menu chuông khi danh sách vừa vẽ xong');
  ok(/openHdrMenu\('czAuthMenu'\)/.test(appSrc) && /openHdrMenu\('czNotifMenu'\)/.test(appSrc),
    'một trong hai menu không gọi openHdrMenu khi mở');

  /* =====================================================================
     2. TÁM Ô NHẬP CHỈ CÓ PLACEHOLDER → nay phải có tên truy cập thật
        (WCAG 4.1.2 Name, Role, Value · 3.3.2 Labels or Instructions)
     ===================================================================== */
  const t = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/third-person/',
    config: { CZ_API: BASE },
    fetch: dataFetch({ apiBase: BASE })
  });
  await wait(1800);
  const td = t.doc;

  /* hai ô tìm chương: <label class="search"> bọc ngoài nhưng CHỈ có icon, không
     chữ ⇒ axe vẫn tính là "có label" trong khi tên thật chỉ là placeholder. */
  const cq = td.querySelector('#chapQ'), tq = td.querySelector('#tocQ');
  ok(!!cq && /Tìm số chương hoặc tên chương/.test(cq.getAttribute('aria-label') || ''),
    '#chapQ thiếu aria-label — tên truy cập chỉ dựa vào placeholder');
  ok(!!tq && /Tìm chương/.test(tq.getAttribute('aria-label') || ''),
    '#tocQ thiếu aria-label — tên truy cập chỉ dựa vào placeholder');

  /* khung bình luận của khách: bấm "Viết bình luận…" mới xổ ra form */
  const openBtn = td.querySelector('.cmt-open');
  if (openBtn) { openBtn.dispatchEvent(new t.win.MouseEvent('click', { bubbles: true })); await wait(200); }
  const cmtName = td.querySelector('.cmt-name[data-name]');
  const cmtText = td.querySelector('textarea[data-text]');
  ok(!!cmtName && /Tên của bạn/.test(cmtName.getAttribute('aria-label') || ''),
    'ô tên khách thiếu aria-label — trình đọc màn hình chỉ đọc được placeholder');
  ok(!!cmtText && /Nội dung bình luận/.test(cmtText.getAttribute('aria-label') || ''),
    'ô viết bình luận thiếu aria-label');
  /* placeholder PHẢI còn: nó là chỗ nêu ví dụ/câu hỏi, và có bài kiểm thử khác
     đang khoá đúng chuỗi "Tên của bạn (không bắt buộc)" */
  ok(!!cmtName && cmtName.getAttribute('placeholder') === 'Tên của bạn (không bắt buộc)',
    'placeholder ô tên khách bị đổi — mất phần "(không bắt buộc)" là mất luôn chỉ dẫn 3.3.2');

  /* ô nội dung báo lỗi (không render sẵn — khoá ở bản build) */
  ok(/id="rpText"[^>]*aria-label="Nội dung báo lỗi"/.test(read('cz-story.js')),
    '#rpText (báo lỗi chữ) thiếu aria-label trong cz-story.js');
  /* ô trả lời: nhãn phải nói rõ trả lời AI */
  ok(/data-reply-text[^>]*aria-label="Viết câu trả lời cho /.test(read('cz-app.js')),
    'ô trả lời thiếu aria-label có tên người được trả lời');
  ok((read('cz-app.js').match(/aria-label="Nội dung bình luận"/g) || []).length === 2,
    'phải có đúng 2 ô "Nội dung bình luận" (bản khách + bản đã đăng nhập)');

  /* =====================================================================
     3. Bản build ở thư mục gốc phải theo kịp src/ (quên build là lỗi hay gặp)
     ===================================================================== */
  for (const [src, built, mốc] of [
    ['src/cz-app.js', 'cz-app.js', 'aria-label="Nội dung bình luận"'],
    ['src/cz-story.js', 'cz-story.js', 'aria-label="Nội dung báo lỗi"']
  ]) {
    ok(read(src).includes(mốc), src + ' mất mốc "' + mốc + '" — có ai vừa gỡ sửa đổi này');
    ok(read(built).includes(mốc), built + ' cũ hơn ' + src + ' — chạy npm run build');
  }
  ok(fs.existsSync(path.join(ROOT, 'cz-app.js')), 'thiếu cz-app.js ở thư mục gốc');

  /* ===================================================================== */
  if (loi.length) {
    console.log('✗ t_menu_keys.js — ' + loi.length + ' lỗi:');
    loi.forEach((m, i) => console.log('  ' + (i + 1) + '. ' + m));
    process.exit(1);
  }
  console.log('✓ t_menu_keys.js — APG Menu Button: mở vào mục đầu, ↑/↓ vòng quanh, Home/End,' +
    ' Esc trả focus về nút, Tab đóng không giữ focus; chuồng role="status" còn;' +
    ' 8 ô nhập hết cảnh chỉ-có-placeholder; bản build theo kịp src/');
  process.exit(0);   /* jsdom giữ handle (timer của shell) — không thoát là treo cả suite */
})().catch(e => { console.log('✗ t_menu_keys.js ném lỗi: ' + (e && e.stack || e)); process.exit(1); });

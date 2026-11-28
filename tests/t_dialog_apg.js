/* ============================================================================
   t_dialog_apg.js — ARIA APG Dialog (Modal) + 1.3.5 + 3.3.1 + phân trang
   ----------------------------------------------------------------------------
   Bốn nhóm lỗi tìm thấy khi đọc mã (KHÔNG phải axe-core báo — audit:a11y vẫn
   xanh 0 violation ở cả bốn nhóm):

   1. APG Dialog (Modal). Cả 8 hộp thoại của kho đi qua CZ.modal() và đều khai
      role="dialog" + aria-modal="true", nhưng:
        · KHÔNG có aria-labelledby ⇒ trình đọc màn hình rao “hộp thoại” trống
          không, dù tiêu đề nằm sẵn trong .mh h4 (WCAG 4.1.2).
        · KHÔNG giam focus ⇒ Tab đi tuột ra trang phía sau. APG nói thẳng: thêm
          aria-modal KHÔNG tự tạo ra việc giam focus, và “đánh dấu modal mà không
          cư xử như modal thì người dùng công nghệ trợ giúp chịu hậu quả nặng”
          (WCAG 2.4.3 Focus Order).
      Hộp thoại ĐÃ làm đúng sẵn: Esc đóng, trả focus về nút mở (m._back), đưa
      focus vào ô đầu tiên. Bài này khoá luôn để khỏi thụt lùi.

   2. WCAG 1.3.5 Identify Input Purpose (AA). Ô thu thập thông tin VỀ NGƯỜI DÙNG
      phải có autocomplete token đúng. Ô tên khách trong khung bình luận thu thập
      tên của chính người đó mà không có token nào. (Ô tìm kiếm và ô nội dung bình
      luận được MIỄN — không phải thông tin về người dùng.)

   3. WCAG 3.3.1 Error Identification. #profileMessage vốn là live region nên câu
      lỗi được đọc lên, nhưng lỗi KHÔNG gắn với ô sinh ra nó: người dùng trình đọc
      màn hình quay lại ô nhập thì không nghe thấy gì. Cần aria-invalid trên ô +
      aria-describedby trỏ tới thông báo.

   4. Phân trang. Trang đang xem và nút đã tới biên chỉ có LỚP CSS (.on/.off) —
      mắt thấy, trình đọc màn hình không: nó rao một dãy nút số giống hệt nhau.

   Chạy:  cd tests && node t_dialog_apg.js
   ========================================================================== */
const { page, dataFetch, read } = require('./mk');

const B = 'https://cms.test';
const wait = ms => new Promise(r => setTimeout(r, ms));
const loi = [];
const ok = (c, m) => { if (!c) loi.push(m); };
const session = win => {
  win.localStorage.setItem('ssochuz-user', JSON.stringify({
    uid: 'u1', email: 'docgia@example.com', name: 'Đọc Giả', picture: '',
    exp: Math.floor(Date.now() / 1000) + 3600, provider: 'supabase'
  }));
  win.localStorage.setItem('ssochuz-auth-token', 'reader-token');
};

(async () => {
  /* =====================================================================
     1 + 4. TRANG CHỦ: hộp thoại và phân trang
     ===================================================================== */
  const p = page('index.html', { config: { CZ_API: B }, fetch: dataFetch({ apiBase: B }) });
  const { win, doc } = p;
  await wait(2500);

  /* ---- 4. PHÂN TRANG ---- */
  const pager = doc.querySelector('#pager');
  ok(!!pager, 'không thấy #pager — trang chủ đổi cấu trúc');
  const gos = pager ? [...pager.querySelectorAll('[data-go]')] : [];
  ok(gos.length > 1, 'dữ liệu tĩnh phải sinh ra hơn 1 nút phân trang, đang có ' + gos.length);
  ok(pager.getAttribute('role') === 'navigation',
    '#pager mất role="navigation" — người điều hướng bằng landmark không nhảy được tới phân trang');
  ok(!!pager.getAttribute('aria-label'), '#pager có role="navigation" mà không có nhãn');

  const cur = gos.filter(b => b.classList.contains('on'));
  ok(cur.length === 1, 'phải có đúng 1 trang hiện hành, đang có ' + cur.length);
  ok(cur[0] && cur[0].getAttribute('aria-current') === 'page',
    'trang hiện hành thiếu aria-current="page" — trình đọc màn hình không biết đang ở trang nào');
  ok(gos.filter(b => b.getAttribute('aria-current')).length === 1,
    'aria-current="page" phải chỉ có trên ĐÚNG MỘT nút');

  /* nút "Trước" ở trang 1 đã tới biên → phải báo không dùng được */
  const first = gos[0];
  ok(first.classList.contains('off') && first.getAttribute('aria-disabled') === 'true',
    'nút "Trước" ở trang 1 trông như tắt (.off) mà không có aria-disabled — mắt thấy, trình đọc màn hình không');
  ok(gos.filter(b => b.classList.contains('off')).every(b => b.getAttribute('aria-disabled') === 'true'),
    'mọi nút .off phải có aria-disabled="true"');
  ok(!gos.some(b => b.hasAttribute('disabled')),
    'đừng dùng disabled thật cho nút biên: aria-disabled giữ nó trong vòng Tab để người dùng còn biết nó tồn tại');

  /* ---- 1. HỘP THOẠI: tên truy cập ---- */
  const opener = doc.querySelector('#fSort') || doc.querySelector('#czBurger');
  ok(!!opener, 'không tìm được nút nào để mở hộp thoại thử');
  opener.focus();
  win.CZ.modal('czTestDlg',
    '<div class="mh"><h4>Tiêu đề thử</h4></div>' +
    '<div class="mb"><button type="button" id="tA">A</button><button type="button" id="tB">B</button></div>');
  await wait(150);

  const dlg = doc.querySelector('#czTestDlg');
  const box = dlg && dlg.querySelector('.box');
  ok(!!dlg && dlg.classList.contains('on'), 'CZ.modal không mở hộp thoại');
  ok(box.getAttribute('role') === 'dialog' && box.getAttribute('aria-modal') === 'true',
    '.box mất role="dialog" hoặc aria-modal="true"');

  const lid = box.getAttribute('aria-labelledby');
  ok(!!lid, 'APG Dialog: hộp thoại PHẢI có tên — thiếu aria-labelledby thì trình đọc màn hình rao “hộp thoại” trống không');
  const lbl = lid && doc.getElementById(lid);
  ok(!!lbl, 'aria-labelledby="' + lid + '" trỏ tới id không tồn tại');
  ok(lbl && lbl.textContent.trim() === 'Tiêu đề thử',
    'aria-labelledby phải trỏ đúng tiêu đề đang hiện, đang trỏ tới "' + (lbl ? lbl.textContent.trim() : '<null>') + '"');
  ok(lbl && box.contains(lbl), 'tiêu đề được trỏ phải nằm TRONG hộp thoại');

  /* ---- focus vào hộp thoại khi mở (hành vi cũ, khoá để khỏi thụt lùi) ---- */
  const tA = doc.getElementById('tA'), tB = doc.getElementById('tB');
  ok(box.contains(doc.activeElement),
    'mở hộp thoại mà focus không vào trong (đang ở ' + (doc.activeElement.id || doc.activeElement.tagName) + ')');

  /* ---- 1b. BẪY TAB ---- */
  const tab = (shift) => {
    const e = new win.KeyboardEvent('keydown', { key: 'Tab', shiftKey: !!shift, bubbles: true, cancelable: true });
    (doc.activeElement || doc.body).dispatchEvent(e);
    return e;
  };
  tB.focus();
  let e1 = tab(false);
  ok(e1.defaultPrevented && doc.activeElement === tA,
    'Tab ở mục CUỐI phải vòng về mục ĐẦU (aria-modal hứa nội dung phía sau bất hoạt) — đang ở ' + doc.activeElement.id);
  tA.focus();
  let e2 = tab(true);
  ok(e2.defaultPrevented && doc.activeElement === tB,
    'Shift+Tab ở mục ĐẦU phải vòng về mục CUỐI — đang ở ' + doc.activeElement.id);

  /* Tab ở GIỮA danh sách thì KHÔNG được chặn — để trình duyệt tự đi sang mục kế */
  tA.focus();
  let e3 = tab(false);
  ok(!e3.defaultPrevented,
    'Tab giữa danh sách bị preventDefault — người dùng phím không đi tới được mục kế tiếp');

  /* focus đang ở NGOÀI hộp thoại (rơi ra trang phía sau) thì Tab phải kéo về */
  opener.focus();
  let e4 = tab(false);
  ok(e4.defaultPrevented && box.contains(doc.activeElement),
    'focus lọt ra trang phía sau mà Tab không kéo về hộp thoại — aria-modal="true" thành lời hứa sai');

  /* ---- Esc đóng và TRẢ focus về nút mở ---- */
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await wait(350);
  ok(!dlg.classList.contains('on'), 'Esc không đóng hộp thoại');
  ok(doc.activeElement === opener,
    'Esc đóng hộp thoại mà không trả focus về nút mở (đang ở ' + (doc.activeElement.id || doc.activeElement.tagName) + ')');

  /* ---- hộp thoại THẬT (CZ.confirm) cũng phải có tên ---- */
  win.CZ.confirm('Nội dung xác nhận thử', 'Đồng ý');
  await wait(150);
  const cbox = doc.querySelector('#czConfirm .box');
  ok(!!cbox, 'CZ.confirm không mở #czConfirm');
  const cid = cbox && cbox.getAttribute('aria-labelledby');
  const clbl = cid && doc.getElementById(cid);
  ok(!!cid && clbl && /Xác nhận/.test(clbl.textContent),
    'hộp Xác nhận (CZ.confirm) không có tên truy cập — đây là hộp hiện trước mọi thao tác XOÁ');
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await wait(300);

  /* =====================================================================
     2. WCAG 1.3.5 — ô thu thập thông tin người dùng phải có autocomplete
     ===================================================================== */
  const t = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/third-person/',
    config: { CZ_API: B }, fetch: dataFetch({ apiBase: B })
  });
  await wait(2000);
  const openBtn = t.doc.querySelector('.cmt-open');
  if (openBtn) { openBtn.dispatchEvent(new t.win.MouseEvent('click', { bubbles: true })); await wait(250); }
  const cmtName = t.doc.querySelector('.cmt-name[data-name]');
  ok(!!cmtName, 'không thấy ô tên khách trong khung bình luận');
  ok(cmtName && cmtName.getAttribute('autocomplete') === 'nickname',
    '1.3.5: ô tên khách thu thập tên CỦA NGƯỜI DÙNG mà thiếu autocomplete token — đang là "' +
    (cmtName ? cmtName.getAttribute('autocomplete') : '<null>') + '"');
  /* ô NỘI DUNG bình luận được miễn 1.3.5 (không phải thông tin về người dùng) —
     khoá để không ai “sửa” bằng cách nhét token sai vào đó */
  const cmtText = t.doc.querySelector('textarea[data-text]');
  ok(cmtText && !cmtText.getAttribute('autocomplete'),
    'ô nội dung bình luận KHÔNG cần autocomplete (1.3.5 miễn) — thêm token vào là sai ngữ nghĩa');

  /* =====================================================================
     3. WCAG 3.3.1 — lỗi phải gắn với ô sinh ra lỗi
     ===================================================================== */
  const m = page('my-space.html', { config: { CZ_API: B }, fetch: dataFetch({ apiBase: B }), setup: session });
  await wait(2500);
  const md = m.doc;
  const pn = md.querySelector('#profileName');
  ok(!!pn, 'không thấy #profileName');
  ok(pn.getAttribute('autocomplete') === 'nickname', '1.3.5: #profileName mất autocomplete="nickname"');
  ok(pn.getAttribute('aria-describedby') === 'profileMessage',
    '3.3.1: #profileName thiếu aria-describedby trỏ tới #profileMessage — quay lại ô thì không nghe thấy lỗi');
  ok(!!md.getElementById('profileMessage'), 'aria-describedby trỏ tới #profileMessage không tồn tại');
  ok(md.querySelector('#profileFields') && !md.querySelector('#profileFields').disabled,
    'phiên đăng nhập giả không mở khoá được form hồ sơ — không kiểm được 3.3.1');

  pn.value = '';
  md.querySelector('#profileForm').dispatchEvent(new m.win.Event('submit', { bubbles: true, cancelable: true }));
  await wait(120);
  ok(pn.getAttribute('aria-invalid') === 'true',
    '3.3.1: gửi hồ sơ với tên trống mà ô không bị đánh dấu aria-invalid');
  ok(md.activeElement === pn, 'báo lỗi tên trống mà không đưa focus về ô lỗi');
  ok(/không được để trống/i.test(md.querySelector('#profileMessage').textContent),
    'thông báo lỗi không hiện ra #profileMessage');

  /* gõ lại là phải bỏ đánh dấu ngay — đừng để cờ sai dính mãi */
  pn.value = 'M';
  pn.dispatchEvent(new m.win.Event('input', { bubbles: true }));
  ok(!pn.hasAttribute('aria-invalid'),
    'gõ lại rồi mà aria-invalid vẫn còn — ô bị đánh dấu sai vĩnh viễn');

  /* =====================================================================
     5. Bản build ở thư mục gốc phải theo kịp src/
     ===================================================================== */
  for (const [src, built, mốc] of [
    ['src/cz-app.js', 'cz-app.js', 'aria-labelledby'],
    ['src/cz-home.js', 'cz-home.js', 'aria-current="page"'],
    ['src/cz-space.js', 'cz-space.js', 'aria-invalid']
  ]) {
    ok(read(src).includes(mốc), src + ' mất mốc "' + mốc + '"');
    ok(read(built).includes(mốc), built + ' cũ hơn ' + src + ' — chạy npm run build');
  }

  if (loi.length) {
    console.log('✗ t_dialog_apg.js — ' + loi.length + ' lỗi:');
    loi.forEach((x, i) => console.log('  ' + (i + 1) + '. ' + x));
    process.exit(1);
  }
  console.log('✓ t_dialog_apg.js — APG Dialog: 8 hộp thoại có tên qua aria-labelledby, Tab/Shift+Tab' +
    ' bị giam trong .box, Tab giữa danh sách không bị chặn, focus lọt ra ngoài được kéo về,' +
    ' Esc đóng + trả focus; phân trang có aria-current/aria-disabled/landmark;' +
    ' 1.3.5 ô tên khách có autocomplete còn ô nội dung thì không; 3.3.1 lỗi gắn với ô');
  process.exit(0);   /* jsdom giữ handle — không thoát là treo cả suite */
})().catch(e => { console.log('✗ t_dialog_apg.js ném lỗi: ' + (e && e.stack || e)); process.exit(1); });

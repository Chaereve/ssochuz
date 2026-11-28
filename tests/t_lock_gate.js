#!/usr/bin/env node
/* ==========================================================================
   t_lock_gate.js — CỔNG NHẬP MẬT MÃ CHƯƠNG (làm lại ở mục 1.23).
   --------------------------------------------------------------------------
   Cổng này sinh ra bằng JavaScript nên rà bằng grep không thấy, và axe-core
   chấm 0 violation vì mọi thuộc tính nó soi đều có mặt. Bốn lỗi dưới đây chỉ
   lộ khi thật sự bấm:

     1. NUỐT ICON. Nút "Mở truyện" vốn là svg-ổ-khoá + chữ. Bản cũ báo trạng thái
        bằng `btn.textContent = 'Đang mở…'` — gán textContent là XOÁ SẠCH con svg,
        và khi báo lỗi thì gán lại 'Mở truyện' thuần chữ. Nghĩa là sau lần bấm hụt
        ĐẦU TIÊN, icon biến mất vĩnh viễn cho tới khi tải lại trang. Nay icon và
        nhãn nằm trong hai span riêng và JS chỉ đổi span nhãn.
     2. BẤM HỤT TRONG IM LẶNG. Mật mã để trống thì bản cũ chỉ `inp.focus()` rồi
        return — không một chữ nào. Người nhìn còn đoán được, người dùng đọc màn
        hình nhận về một cú bấm rơi vào thinh không.
     3. LỖI KHÔNG GẮN VÀO Ô (WCAG 3.3.1). Bản cũ chỉ ghi chữ vào #unlockMsg, đó
        là live region: đọc một lần lúc lỗi xảy ra, còn người dùng Tab quay lại ô
        nhập thì không nghe thấy gì nữa. Cùng lớp lỗi với ô tên ở My Space đã sửa
        ở mục 1.21, chỉ khác là chỗ này nằm trong mã sinh động.
     4. KẸT VĨNH VIỄN. Bản cũ đặt `btn.disabled = true` rồi chờ fetch, KHÔNG có
        mốc thời gian. Một yêu cầu treo (mất mạng giữa chừng, máy chủ im lặng) để
        nút ở "Đang mở…" và disabled thật mãi mãi — người đọc chỉ còn cách tải lại
        trang. Nay có AbortController 15 giây, và dùng aria-disabled + cờ `busy`
        thay cho disabled thật để nút không bị đẩy ra khỏi thứ tự Tab.

   Kèm hai việc nhỏ: nút hiện/ẩn chuyển vào TRONG ô nhập (bản cũ xếp ba khối
   ngang hàng nên trên điện thoại chồng thành ba hàng, và nút phụ nhìn ngang
   hàng với hành động chính), cùng lời nhắc Caps Lock — mật mã phân biệt hoa
   thường mà chữ thì bị che kín, đó là lý do gõ sai phổ biến nhất.
   Chạy: node tests/t_lock_gate.js
   ========================================================================== */
const { page, read } = require('./mk');

const errors0 = [];
const ok = (c, m) => { if (!c) errors0.push(m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (d, s) => d.querySelector(s);
const $$ = (d, s) => [...d.querySelectorAll(s)];
const txt = (d, s) => { const e = $(d, s); return e ? e.textContent.trim().replace(/\s+/g, ' ') : '<null>'; };

const REG = {
  rev: '2026-11-26 10:00',
  lib: [{
    title: 'Truyện Có Mật Mã', slug: 'locked-story', author: 'Người Viết', couple: '', year: '2026',
    status: 'Đang cập nhật', chapters: 2, is18: false, thumb: '', countLabel: '2/2',
    updated: '2026-11-20', syn: 'Giới thiệu công khai.', lock: 1,
  }],
};
const FULL = {
  title: 'Truyện Có Mật Mã', slug: 'locked-story',
  chapters: [
    { t: 'Chương 1', html: '<p>Nội dung bí mật một.</p>' },
    { t: 'Chương 2', html: '<p>Nội dung bí mật hai.</p>' },
  ],
};
function gateFetch(log) {
  return (url, opt = {}) => {
    url = String(url); opt = opt || {};
    const method = (opt.method || 'GET').toUpperCase();
    log.push(method + ' ' + url);
    const ret = (b, o, st) => Promise.resolve({
      ok: o !== false, status: st || 200,
      json: () => Promise.resolve(b), text: () => Promise.resolve(typeof b === 'string' ? b : JSON.stringify(b)),
    });
    const u = new URL(url, 'https://x');
    if (u.host === 'cms.test') {
      if (u.pathname === '/api/registry') return ret(REG);
      if (u.pathname === '/api/book/locked-story') {
        const tok = u.searchParams.get('token') || '';
        if (tok === 'good-token') return ret(Object.assign({}, FULL, { locked: true, lockUntil: Math.floor(Date.now() / 1000) + 3600 }));
        return ret({ title: 'Truyện Có Mật Mã', slug: 'locked-story', locked: true, chapters: [] });
      }
      if (u.pathname === '/api/lock' && method === 'POST') {
        const body = JSON.parse(opt.body || '{}');
        if (body.password === 'mat-ma-dung') return ret({ ok: true, token: 'good-token', exp: Math.floor(Date.now() / 1000) + 21600 });
        return ret({ ok: false, error: 'Mật mã không đúng.' }, false, 403);
      }
      if (u.pathname === '/api/stats') return ret({ ok: true, items: {} });
      if (u.pathname === '/api/schedule') return ret({ ok: true, items: [] });
      return ret({ ok: false }, false, 404);
    }
    return ret({}, false, 404);
  };
}

(async () => {
  const log = [];
  const p = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/locked-story/',
    fetch: gateFetch(log),
    config: { CZ_API: 'https://cms.test' },
  });
  const { win, doc, errors } = p;
  await wait(1600);

  const gate = $(doc, '#lockGate');
  ok(!!gate, 'không thấy cổng mật mã #lockGate — không test tiếp được');
  if (!gate) { finish(); return; }

  const inp = $(doc, '#unlockPw'), msg = $(doc, '#unlockMsg'), hint = $(doc, '#unlockHint');
  const rv = $(doc, '#unlockReveal'), go = $(doc, '#unlockGo');
  const submit = () => $(doc, '#unlockForm').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  /* bản CSS đã bóc chú thích, dùng chung cho nhóm B2 và H */
  const rc = read('src/cz-reader.css').replace(/\/\*[\s\S]*?\*\//g, ' ');

  /* ---------- A. lỗi phải gắn vào ô (3.3.1) ---------- */
  ok(!!inp && !!msg && !!hint && !!rv && !!go, 'thiếu phần tử trong cổng: ' +
    ['unlockPw', 'unlockMsg', 'unlockHint', 'unlockReveal', 'unlockGo'].filter((id) => !$(doc, '#' + id)).join(','));
  const desc = (inp && inp.getAttribute('aria-describedby')) || '';
  ok(desc.split(/\s+/).indexOf('unlockMsg') >= 0,
    'ô mật mã phải aria-describedby="unlockMsg": live region chỉ đọc MỘT LẦN lúc lỗi xảy ra, người dùng Tab quay lại ô thì không nghe gì nữa');
  ok(desc.split(/\s+/).indexOf('unlockHint') >= 0, 'ô mật mã phải nối cả #unlockHint để lời nhắc Caps Lock được đọc cùng ô');

  /* ---------- B. nút hiện/ẩn nằm trong ô nhập ---------- */
  ok(!!rv && rv.parentElement && rv.parentElement.classList.contains('lg-field'),
    'nút hiện/ẩn phải nằm TRONG .lg-field (trong ô nhập) — để ngoài thì trên điện thoại nó thành một hàng riêng, và nút phụ nhìn ngang hàng với hành động chính');
  ok(!!inp && inp.parentElement === rv.parentElement, 'ô nhập và nút hiện/ẩn phải cùng một hộp .lg-field');
  ok(rv.getAttribute('aria-pressed') === 'false', 'nút hiện/ẩn phải có aria-pressed="false" lúc đầu');
  ok(inp.type === 'password', 'ô mật mã phải khởi đầu là type=password');

  rv.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  ok(inp.type === 'text', 'bấm Hiện mà ô nhập không đổi sang type=text');
  ok(rv.getAttribute('aria-pressed') === 'true', 'bấm Hiện mà aria-pressed không thành true');
  ok(/Ẩn/.test(txt(doc, '#unlockReveal')), 'nhãn phải đổi thành "Ẩn" khi đang hiện, thấy: ' + txt(doc, '#unlockReveal'));
  ok(doc.activeElement === inp, 'bấm Hiện xong focus phải trả về ô nhập để gõ tiếp, không bắt người dùng Tab tìm lại');
  rv.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  ok(inp.type === 'password' && rv.getAttribute('aria-pressed') === 'false', 'bấm lần hai phải trả về che kín');

  /* ---------- B2. ô nhập và nút Mở là MỘT thanh (input-group) ----------
     Bản bị chê "AI slop" có hai hộp rời: ô nhập một nơi, nút hồng một nơi kèm
     bóng đổ lệch — mắt phải tự nối chúng thành một hành động. Tham khảo mẫu
     input-group (Bootstrap) và ô mật khẩu của Notion: một viền duy nhất ôm cả
     ô nhập lẫn nút gửi. Nhóm này khoá cấu trúc đó và khoá cả việc huy hiệu
     tròn 58px không quay lại. */
  const bar = $(doc, '.lg-bar');
  ok(!!bar, 'thiếu .lg-bar: ô nhập và nút Mở phải nằm chung MỘT thanh có viền, không được rời thành hai hộp');
  if (bar) {
    ok(bar.contains(inp) && bar.contains(go), '.lg-bar phải ôm cả #unlockPw lẫn #unlockGo');
    ok(bar.contains(rv), '.lg-bar phải ôm cả nút hiện/ẩn');
  }
  ok(!!go && go.classList.contains('lg-go') && !go.classList.contains('btn'),
    'nút Mở phải là khúc cuối của thanh (.lg-go), không phải nút .btn pri đứng rời kèm bóng đổ');
  const gateHtml = ($(doc, '#lockGate') || { outerHTML: '' }).outerHTML;
  ok(gateHtml.indexOf('class="lg-ic"') < 0, 'huy hiệu tròn .lg-ic quay lại — đúng thứ làm cổng trông như khuôn mẫu dựng sẵn');
  ok(/<h3>/.test(gateHtml) && gateHtml.indexOf('<h3>') === gateHtml.lastIndexOf('<h3>'), 'cổng phải có đúng một tiêu đề');
  const h3 = $(doc, '#lockGate h3');
  ok(!!h3 && !!h3.querySelector('.i'), 'ổ khoá phải nằm CỦNG dòng tiêu đề (icon inline), không chiếm riêng một hàng dọc');

  /* CSS của thanh: một viền, vòng focus ôm cả thanh, ô bên trong không viền riêng */
  const barCss = (rc.match(/\.lockgate \.lg-bar\s*\{([^}]*)\}/) || [])[1] || '';
  ok(/border:\s*1px solid var\(--bd-ui\)/.test(barCss), '.lg-bar phải có viền riêng bằng token --bd-ui');
  ok(/border-radius:\s*var\(--r\)/.test(barCss), '.lg-bar phải bo bằng token --r của kho, không tự chế số lẻ');
  ok(/\.lockgate \.lg-bar:focus-within\s*\{[^}]*var\(--ring\)/.test(rc),
    'vòng focus phải ôm CẢ thanh qua :focus-within — ô bên trong đã bỏ viền, để .inp:focus tự vẽ sẽ thành hai chữ nhật lồng nhau');
  ok(/\.lockgate \.lg-bar \.inp[^{]*\{[^}]*border:\s*0/.test(rc),
    'ô nhập trong thanh phải bỏ viền riêng (border: 0), nếu không mỗi ô một viền thành hai lớp khung');
  const gateCss = (rc.match(/\.lockgate\s*\{([^}]*)\}/) || [])[1] || '';
  ok(/text-align:\s*left/.test(gateCss), 'cổng phải căn trái như phần còn lại của kho — căn giữa là một trong mấy dấu "khuôn mẫu dựng sẵn"');
  ok(gateCss.indexOf('radial-gradient') < 0, 'quầng radial-gradient vàng trên nền cổng phải gone: nó là lớp trang trí khiến cổng lệch tông với mọi khối khác');
  const goCss = (rc.match(/\.lockgate \.lg-go\s*\{([^}]*)\}/) || [])[1] || '';
  ok(/background:\s*var\(--acc\)/.test(goCss) && /color:\s*var\(--on-acc\)/.test(goCss),
    'nút Mở phải dùng cặp token nền/mực của kho (--acc/--on-acc), không mã màu thẳng');
  ok(/margin:\s*4px/.test(goCss), 'nút Mở phải lùi vào trong thanh 4px để nhìn như phím đặt trong ổ');
  ok(/@media[^{}]*\{[\s\S]*?\.lockgate \.lg-go \.lg-ico\s*\{\s*display:\s*none/.test(rc),
    'màn hẹp phải giấu icon của nút Mở để thanh không chật; nhãn chữ vẫn phải còn');

  /* ---------- B3. hai vết "kì kì" người dùng thấy trong ảnh chụp ---------- */
  /* (1) HAI CON MẮT: Chromium/Edge trên Windows vẽ sẵn nút hiện mật mã ở cuối ô
     type=password; đứng cạnh .lg-eye thành hai con mắt lệch cỡ. Phải ẩn nút bẩm sinh. */
  const rev = (rc.match(/\.lg-bar \.inp::-ms-reveal[^{]*\{([^}]*)\}/) || [])[1] || '';
  ok(/display:\s*none/.test(rev),
    'phải ẩn nút hiện mật mã BẨM SINH của Chromium/Edge (.lg-bar .inp::-ms-reveal { display:none }) — người dùng đã thấy hai con mắt lệch cỡ cạnh nhau');
  ok(read('cz-reader.css').indexOf('-ms-reveal') >= 0, 'bản build rơi mất luật ::-ms-reveal (minifier nuốt) — hai con mắt sẽ quay lại ngoài đời');
  /* (2) KHOẢNG TRỐNG VÔ CHỦ dưới thanh: dòng thông báo giữ min-height cả khi trống. */
  ok(/\.lockgate \.lg-msg:empty\s*\{[^}]*min-height:\s*0/.test(rc),
    '.lg-msg:empty phải min-height:0 — để min-height thường trực là dưới thanh hụt một khoảng trống vô chủ');
  ok(/\.lockgate \.lg-msg:empty\s*\{[^}]*display:\s*none/.test(rc) === false,
    'không được display:none dòng thông báo trống: đó là live region, ẩn đi thì trình đọc màn hình câm lúc lỗi xảy ra');
  /* (3) thanh phải khác nền thẻ một bậc để đọc là ô nhập, không phải khoảng trống cùng màu */
  ok(/\.lockgate \.lg-bar\s*\{[^}]*background:\s*var\(--surf2\)/.test(rc),
    'nền thanh phải khác nền thẻ một bậc (var(--surf2)) — cùng màu thì mắt không thấy ranh giới ô nhập');

  /* ---------- C. mật mã trống: KHÔNG được im lặng ---------- */
  inp.value = '';
  submit();
  await wait(120);
  ok(txt(doc, '#unlockMsg').length > 0,
    'bấm Mở truyện với ô trống mà KHÔNG có thông báo nào — bản cũ chỉ focus rồi return, người dùng đọc màn hình nhận về một cú bấm rơi vào thinh không');
  ok(inp.getAttribute('aria-invalid') === 'true', 'ô trống phải đánh dấu aria-invalid="true"');
  ok(gate.classList.contains('shake'), 'lỗi do người nhập phải rung hộp để mắt đang nhìn chỗ khác cũng biết vừa trượt');

  /* ---------- D. gõ lại là bỏ đánh dấu ---------- */
  inp.value = 'x';
  inp.dispatchEvent(new win.Event('input', { bubbles: true }));
  ok(!inp.hasAttribute('aria-invalid'), 'gõ lại phải gỡ aria-invalid ngay, không được giữ đến lần bấm sau');
  ok(txt(doc, '#unlockMsg') === '', 'gõ lại phải xoá thông báo lỗi cũ');

  /* ---------- E. mật mã sai: icon phải SỐN, nút phải bấm lại được ---------- */
  inp.value = 'sai-toan';
  submit();
  await wait(700);
  const lbl = go.querySelector('.lg-lbl');
  ok(/không đúng|Không/i.test(txt(doc, '#unlockMsg')), 'mật mã sai phải báo lỗi, thấy: ' + txt(doc, '#unlockMsg'));
  ok(inp.getAttribute('aria-invalid') === 'true', 'mật mã sai phải đánh dấu aria-invalid vào ô');
  ok(!!go.querySelector('svg'),
    'NÚT MẤT ICON: sau khi báo lỗi, nút Mở truyện phải còn con svg. Bản cũ gán btn.textContent nên nuốt svg và không bao giờ lấy lại được — đây là lỗi nhìn thấy bằng mắt sau lần bấm hụt đầu tiên');
  ok(!!lbl && /Mở truyện/.test(lbl.textContent), 'nhãn phải trở về "Mở truyện" sau khi thất bại, thấy: ' + (lbl ? lbl.textContent : '<không có .lg-lbl>'));
  ok(!go.disabled, 'không được dùng disabled thật: nó đẩy nút ra khỏi thứ tự Tab, người dùng bàn phím mất luôn chỗ bấm');
  ok(!go.hasAttribute('aria-disabled'), 'sau khi xong phải gỡ aria-disabled, để lại là nút trông như chết');
  ok(!!$(doc, '#lockGate'), 'mật mã sai mà cổng biến mất là lộ nội dung');

  /* bấm lần nữa phải chạy tiếp được (cờ busy không được kẹt) */
  const before = log.length;
  inp.value = 'sai-toan-2';
  submit();
  await wait(500);
  ok(log.length > before, 'bấm lần hai không gửi yêu cầu — cờ chống bấm đúp bị kẹt');

  /* ---------- F. Caps Lock ---------- */
  ok(hint.hasAttribute('hidden'), 'lời nhắc Caps Lock phải ẩn khi chưa bật');
  const evOn = new win.KeyboardEvent('keydown', { key: 'A', bubbles: true });
  Object.defineProperty(evOn, 'getModifierState', { value: () => true });
  inp.dispatchEvent(evOn);
  ok(!hint.hasAttribute('hidden'), 'Caps Lock bật mà lời nhắc vẫn ẩn');
  ok(/Caps Lock/i.test(hint.textContent), 'lời nhắc phải nói rõ là Caps Lock, thấy: ' + hint.textContent);
  const evOff = new win.KeyboardEvent('keydown', { key: 'a', bubbles: true });
  Object.defineProperty(evOff, 'getModifierState', { value: () => false });
  inp.dispatchEvent(evOff);
  ok(hint.hasAttribute('hidden'), 'Caps Lock tắt thì lời nhắc phải ẩn lại');

  /* ---------- G. mật mã đúng: mở khoá ---------- */
  inp.value = 'mat-ma-dung';
  submit();
  await wait(1600);
  ok(!$(doc, '#lockGate'), 'mật mã đúng mà cổng vẫn còn');
  ok($$(doc, '#chapGrid .cha').length === 2, 'mở khoá rồi phải thấy 2 chương, thấy ' + $$(doc, '#chapGrid .cha').length);

  ok(errors.length === 0, 'jsdom báo lỗi: ' + errors.slice(0, 3).join(' · '));

  /* ---------- H. CSS: cỡ bấm tối thiểu 2.5.8 + không mã màu thẳng ---------- */
  const eye = (rc.match(/\.lockgate \.lg-eye\s*\{([^}]*)\}/) || [])[1] || '';
  const hgt = +(eye.match(/height:\s*(\d+)px/) || [0, 0])[1];
  ok(hgt >= 24, 'nút hiện/ẩn phải cao ≥ 24px (WCAG 2.5.8 Target Size), thấy ' + hgt + 'px');
  ok(/aria-pressed="true"/.test(rc), 'nút hiện/ẩn phải có kiểu riêng khi aria-pressed="true": trạng thái bật không thể chỉ trông vào mỗi nhãn chữ');
  eye.split(';').map((x) => x.trim()).filter(Boolean).forEach((dc) => {
    ok(!/#[0-9a-fA-F]{3,8}\b/.test(dc) && !/rgba?\(/.test(dc),
      'mã màu thẳng trong .lg-eye — phải dùng token: ' + dc);
  });
  ok(read('cz-reader.css').replace(/\s+/g, '').indexOf('.lg-eye') >= 0, 'bản build rơi mất .lg-eye');

  /* Hai nhãn phải có luật thật, không phải class treo: ô nhập chừa
     padding-right đúng bằng cỡ "icon + Hiện" nên nhãn xuống dòng là tràn lên chữ. */
  ['.lg-eye-t', '.lg-lbl'].forEach((c) => {
    const d = (rc.match(new RegExp('\\.lockgate ' + c + '\\s*\\{([^}]*)\\}')) || [])[1] || '';
    ok(/white-space:\s*nowrap/.test(d), c + ' phải white-space:nowrap — nhãn xuống dòng thì nút tràn lên phần chữ người đọc vừa gõ');
  });
  /* Đang chờ phải TRÔNG khác lúc sẵn sàng. Kho này đã có quy ước .off +
     aria-disabled đi cặp và .btn.off được làm mờ; nút cổng mật mã chỉ đặt
     aria-disabled nên từng mất luôn dấu hiệu đó. */
  const css = read('src/cz.css').replace(/\/\*[\s\S]*?\*\//g, ' ');
  ok(/\.btn\[aria-disabled="true"\]\s*\{[^}]*opacity:\s*\.45/.test(css),
    'cz.css phải làm mờ .btn[aria-disabled="true"] như .btn.off — aria-disabled một mình thì chỉ đọc màn hình thấy');
  /* đừng đặt tên biến là `wait` — trùng hàm chờ của chính bài này (TDZ) */
  const busyCss = (rc.match(/\.lockgate #unlockGo\[aria-disabled="true"\]\s*\{([^}]*)\}/) || [])[1] || '';
  ok(/cursor:\s*progress/.test(busyCss), 'nút Mở truyện đang chờ phải đổi con trỏ sang progress');
  ok(/opacity:\s*\.7/.test(busyCss),
    'nút đang chờ phải mờ ÍT HƠN nút chết (.7 chứ không phải .45): "Đang mở…" là dòng chữ người đọc đang đọc để biết máy còn làm');
  ok(parseFloat((busyCss.match(/opacity:\s*([.\d]+)/) || [0, 9])[1])
    > parseFloat((css.match(/\.btn\[aria-disabled="true"\]\s*\{[^}]*opacity:\s*([.\d]+)/) || [0, 0])[1]),
    'mức mờ của trạng thái chờ phải lớn hơn mức mờ chung của aria-disabled, nếu không luật riêng vô nghĩa');

  finish();

  function finish() {
    const out = {
      errors0,
      checked: 'cổng mật mã làm lại: aria-describedby nối ô với thông báo + lời nhắc,'
        + ' nút hiện/ẩn nằm trong ô nhập (aria-pressed, đổi nhãn, trả focus),'
        + ' ô trống CÓ thông báo + aria-invalid + rung hộp, gõ lại là gỡ,'
        + ' mật mã sai thì ICON CÒN và nhãn về "Mở truyện", không disabled thật, bấm lại được,'
        + ' lời nhắc Caps Lock hiện/ẩn, mật mã đúng thì mở khoá,'
        + ' .lg-eye ≥ 24px và 0 mã màu thẳng, hai nhãn white-space:nowrap,'
        + ' .btn[aria-disabled] được làm mờ như .off và trạng thái chờ mờ ít hơn nút chết,'
        + ' ô nhập + nút Mở là MỘT thanh .lg-bar (input-group), vòng focus ôm cả thanh,'
        + ' cổng căn trái không quầng vàng không huy hiệu tròn,'
        + ' ẩn mắt bẩm sinh ::-ms-reveal (hai con mắt), .lg-msg:empty chiếm 0 chiều cao, nền thanh --surf2',
    };
    console.log(JSON.stringify(out, null, 1));
    if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }
    process.exit(0);
  }
})();

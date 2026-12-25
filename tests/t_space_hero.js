/* My Space: hero "Hồ sơ của bạn" và hộp thoại tủ truyện phải CĂN ĐÚNG.
   ---------------------------------------------------------------------------
   Chủ trang báo hero bị lệch. Nguyên nhân không phải một con số sai mà là CÁCH căn:
   vòng trang trí neo vào hero bằng left/top cứng trong khi ảnh đại diện do flex/grid
   xếp, nên hai tâm không bao giờ khớp; cộng thêm ba bộ luật .space-hero ở ba chỗ
   trong cz.css ghi đè nhau theo thứ tự tệp (dải 601–700px đặt cột lưới 72px cho
   ảnh 92px ⇒ ảnh đè lên chữ).

   Bài này khoá hai chuyện, vì jsdom KHÔNG dàn trang nên không đo được toạ độ:
     1. CẤU TRÚC: vòng tròn phải là con của hộp ảnh (đồng tâm theo cấu trúc, không
        theo hai con số tự khớp nhau); mọi cỡ ảnh đi qua biến --sp-ava.
     2. CSS TĨNH: không còn luật nào neo .space-hero-* bằng left/top/width cứng,
        không còn .space-hero trong @media đặt grid-template-columns, hộp thoại
        không được đặt display ngoài [open] (nếu không <dialog> đóng vẫn hiện),
        và --space-* phải có ở :root vì hộp chọn tủ nằm trên trang truyện.
   Chạy: node tests/t_space_hero.js */
const assert = require('node:assert/strict');
const { page, dataFetch, read } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const css = read('cz.css') + '\n' + read('cz-space.css');
const reg = JSON.parse(read('data/registry.json')), slug = reg.lib[0].slug;
const user = { uid: 'alice', name: 'Alice', email: 'secret@test', exp: Math.floor(Date.now() / 1000) + 3600 };
const store = { id: 'a'.repeat(64), version: 3, profile: { name: 'Alice', bio: '', avatar: '' }, shelves: [{ id: 'shelf-1', name: 'Muốn đọc', description: '', visibility: 'private', books: [slug], updatedAt: Date.now() }] };
const J = (d, s = 200) => Promise.resolve({ ok: s < 400, status: s, json: async () => structuredClone(d), text: async () => JSON.stringify(d) });
const api = (p, o = {}) => {
  if (p === '/api/auth/me') return J({ ok: true, user });
  if (p === '/api/me/space') {
    if (o.method === 'PUT') { const b = JSON.parse(o.body); if (b.profile) store.profile = b.profile; if (b.shelf) { const s = { ...b.shelf, id: b.shelf.id || 'shelf-1' }; store.shelves = store.shelves.filter((x) => x.id !== s.id).concat(s); } store.version++; }
    return J(store);
  }
  if (p.startsWith('/api/profiles/')) return J({ id: store.id, profile: store.profile, shelves: store.shelves.filter((s) => s.visibility === 'public') });
};

/* ---------- 1. CSS tĩnh: không còn cách căn nào dễ lệch ---------- */
function ruleOf(sel) {
  /* lấy thân luật đầu tiên khớp selector (đủ dùng cho các luật một dòng/khối của ta) */
  const i = css.indexOf(sel + ' {');
  const j = css.indexOf(sel + '{');
  const at = i >= 0 ? i : j;
  assert.ok(at >= 0, 'cz.css thiếu luật ' + sel);
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}
function assertNoHardAnchor(sel) {
  const body = ruleOf(sel);
  for (const prop of ['left:', 'top:', 'right:', 'bottom:', 'width:', 'height:', 'margin-top:']) {
    assert.ok(!body.includes(prop), sel + ' không được neo bằng ' + prop + ' (phải đồng tâm theo cấu trúc) — đang có: ' + body.trim().slice(0, 120));
  }
}

/* vòng tròn nằm inset:0 trong hộp ảnh ⇒ đồng tâm với ảnh ở MỌI cỡ màn hình */
const ring = ruleOf('.space-hero-ring');
assert.match(ring, /position:\s*absolute/, 'vòng tròn phải absolute trong hộp ảnh');
assert.match(ring, /inset:\s*0/, 'vòng tròn phải inset:0 để đồng tâm với ảnh');
assert.match(ring, /border-radius:\s*50%/, 'vòng tròn phải tròn');
assertNoHardAnchor('.space-hero-ring');

/* hộp ảnh = ảnh + 2×khe, tính bằng biến, không phải số cứng */
const portrait = ruleOf('.space-hero-portrait');
assert.match(portrait, /width:\s*calc\(var\(--sp-ava\) \+ var\(--sp-ring\) \* 2\)/, 'hộp ảnh phải tính từ --sp-ava/--sp-ring');
assert.match(portrait, /height:\s*calc\(var\(--sp-ava\) \+ var\(--sp-ring\) \* 2\)/, 'hộp ảnh phải vuông');
const ava = ruleOf('.space-hero-avatar');
assert.match(ava, /width:\s*var\(--sp-ava\)/, 'cỡ ảnh phải đi qua --sp-ava');
assert.match(ava, /height:\s*var\(--sp-ava\)/, 'cỡ ảnh phải đi qua --sp-ava');

/* không còn luật nào đặt cỡ ảnh/hero bằng px — chính mấy con số này từng lệch nhau */
assert.ok(!/\.space-hero-avatar\s*\{[^}]*\b(?:width|height|font-size):\s*\d/.test(css), 'không được đặt cỡ .space-hero-avatar bằng px');
assert.ok(!/\.space-hero\s*\{[^}]*\b(?:width|height|min-height):\s*\d/.test(css), 'không được đặt cỡ .space-hero bằng px');
/* dải 601–700px từng vỡ vì @media đặt cột lưới 72px cho ảnh 92px */
assert.ok(!/\.space-hero\s*\{[^}]*grid-template-columns/.test(css), '.space-hero không được đặt grid-template-columns (đã vỡ ở dải 601–700px)');
/* trang trí trôi nổi cũ đã bỏ: còn sót là còn lệch */
for (const dead of ['.space-hero-orbit', '.space-hero-rule', '.space-hero-action']) {
  assert.ok(!css.includes(dead + ' '), 'cz.css còn luật ' + dead + ' (trang trí trôi nổi đã bỏ)');
  assert.ok(!css.includes(dead + '{'), 'cz.css còn luật ' + dead);
}

/* hộp thoại: display chỉ được đặt trong [open], nếu không <dialog> đóng vẫn hiện
   (luật tác giả thắng luật UA `dialog:not([open]){display:none}`) */
assert.ok(!/(^|\})\s*\.space-dialog\s*\{[^}]*display:/.test(css), '.space-dialog không được đặt display ngoài [open]');
assert.match(ruleOf('.space-dialog[open]'), /display:\s*flex/, 'hộp thoại mở phải là flex cột');
assert.match(ruleOf('.space-dialog-head'), /justify-content:\s*space-between/, 'tiêu đề trái – nút đóng phải, không dính vào nhau');
assert.match(ruleOf('.space-dialog-body'), /overflow-y:\s*auto/, 'thân hộp tự cuộn để đầu/chân cố định');
assert.match(ruleOf('.space-dialog-foot'), /flex:\s*none/, 'chân hộp không bị co');
/* hộp chọn tủ được tạo trên trang truyện (body không có .space-page) nên biến
   --space-* phải có ở :root, nếu không viền thành currentColor và bo góc về 0 */
const root = ruleOf(':root');
assert.match(css, /:root\s*\{[^}]*--space-radius:/, '--space-radius phải khai báo ở :root');
assert.match(css, /:root\s*\{[^}]*--space-line:/, '--space-line phải khai báo ở :root');
void root;

/* ---------- 2. cấu trúc thật trong trang (jsdom) ---------- */
(async () => {
  const p = page('my-space.html', {
    config: { CZ_API: 'https://cms.test' }, url: 'https://ssochuz.pages.dev/my-space', css: true,
    fetch: dataFetch({ api }),
    setup(w) {
      w.localStorage.setItem('ssochuz-user', JSON.stringify(user));
      w.localStorage.setItem('ssochuz-auth-token', 'mock-token');
      w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      w.HTMLDialogElement.prototype.close = function () { this.open = false; };
    }
  });
  await wait(500);
  const $ = (s) => p.doc.querySelector(s);

  /* hero: [hộp ảnh (vòng + ảnh)] [chữ] [thao tác] */
  const hero = $('#spaceHero');
  assert.ok(hero && !hero.hidden, 'hero phải hiện khi đã đăng nhập');
  const portraitEl = $('.space-hero-portrait');
  assert.ok(portraitEl, 'hero phải có hộp ảnh .space-hero-portrait');
  assert.equal(portraitEl.parentElement, hero, 'hộp ảnh phải là con trực tiếp của hero');
  const ringEl = $('.space-hero-portrait > .space-hero-ring');
  assert.ok(ringEl, 'vòng tròn phải nằm TRONG hộp ảnh (đồng tâm theo cấu trúc)');
  assert.ok($('.space-hero-portrait > .space-avatar.space-hero-avatar'), 'ảnh phải nằm TRONG hộp ảnh');
  assert.ok(hero.querySelector('.space-hero-orbit') === null, 'không còn .space-hero-orbit');
  assert.ok(hero.querySelector('.space-hero-rule') === null, 'không còn .space-hero-rule');
  const kicker = $('.space-intro > .space-hero-label > .space-kicker');
  assert.ok(kicker, 'nhãn phải nằm trong khối chữ');
  assert.equal(kicker.textContent, 'Hồ sơ của bạn', 'nhãn hero của chủ trang là "Hồ sơ của bạn"');
  /* không còn câu lấp chỗ trong hero: chưa đăng nhập / hồ sơ công khai chưa viết
     lời dẫn thì dòng .space-bio phải rỗng để CSS ẩn hẳn đi */
  assert.ok(!/Một người yêu những câu chuyện/.test(read('cz-space.js')), 'không còn câu lấp chỗ "Một người yêu những câu chuyện."');
  assert.equal($('#spaceHero h1').textContent, 'Alice', 'hero hiện tên tài khoản');
  assert.equal($('.space-hero .space-bio').textContent, 'Gom những câu chuyện yêu thích về một nơi.',
    'tài khoản chưa viết lời dẫn thì giữ câu mặc định có nghĩa');
  assert.ok($('.space-hero-side > .btn'), 'nút "Chỉnh sửa hồ sơ" nằm trong cột thao tác');
  /* jsdom có tính getComputedStyle cho luật không nằm trong @media */
  const cs = p.win.getComputedStyle(portraitEl);
  assert.equal(cs.display, 'grid', 'hộp ảnh phải là grid để căn ảnh vào giữa');
  assert.equal(p.win.getComputedStyle(ringEl).borderRadius, '50%', 'vòng tròn phải tròn');

  /* hộp "Thêm truyện vào tủ" kiểu danh mục (bản mẫu 23/12/2026):
     đầu – thân (tìm + chip lọc + lưới danh mục) – chân (đếm + nút xác nhận) */
  const dlg = $('#shelfDialog');
  assert.ok(dlg, 'phải còn #shelfDialog');
  const head = dlg.querySelector('.space-dialog-head'), body = dlg.querySelector('.space-dialog-body'), foot = dlg.querySelector('.space-dialog-foot');
  assert.ok(head && body && foot, 'hộp thoại phải có đủ head/body/foot');
  assert.equal(head.querySelector('#closeShelf') && head.lastElementChild.id, 'closeShelf', 'nút đóng phải ở cuối hàng tiêu đề');
  assert.ok(head.querySelector('#shelfFormTitle'), 'tiêu đề phải ở đầu hàng');
  for (const id of ['#shelfSearch', '#shelfPickerChips', '#shelfPickerInfo', '#shelfPicker', '#shelfSelStrip']) {
    assert.ok(body.querySelector(id), id + ' phải nằm trong thân hộp');
  }
  for (const id of ['#shelfMessage', '#selectedCount', '#cancelShelf', '#saveShelf']) {
    assert.ok(foot.querySelector(id), id + ' phải nằm ở chân hộp (luôn thấy được)');
  }

  /* ngăn kéo tạo tủ: chỉ hỏi tên, mặc định riêng tư */
  const editor = $('#shelfEditor');
  assert.ok(editor && $('#shelfEditorForm') && $('#shelfEditorName') && $('#shelfEditorSubmit') && $('#shelfEditorCancel'), 'ngăn kéo tạo/đổi tên phải đủ form + nút');
  $('#openNewShelf').click();
  assert.ok(editor.classList.contains('is-open'), 'bấm + phải mở ngăn kéo');
  assert.equal($('#shelfEditorSubmit').textContent, 'Tạo tủ');
  $('#shelfEditorName').value = 'Tủ thử nghiệm';
  await $('#shelfEditorForm').onsubmit({ preventDefault() {} });
  assert.ok(!editor.classList.contains('is-open'), 'tạo xong ngăn kéo phải đóng');
  const made = store.shelves[store.shelves.length - 1];
  assert.equal(made.name, 'Tủ thử nghiệm');
  assert.equal(made.visibility, 'private', 'tủ mới mặc định riêng tư');

  /* hộp danh mục: mở bằng nút Thêm truyện, tick chọn đổi bộ đếm, lưu rồi đóng */
  $('#shelfContent [data-add-books]').click();
  assert.equal(dlg.open, true, 'nút Thêm truyện phải mở hộp danh mục');
  assert.match(($('#shelfDialogSub') || {}).textContent || '', /Đang thêm vào tủ/, 'phụ đề phải nêu tên tủ đang mở');
  assert.equal($('#selectedCount').textContent, 'Chưa chọn truyện nào');
  assert.equal($('#saveShelf').disabled, true, 'chưa chọn gì thì nút xác nhận phải khoá');
  const opt = $('#shelfPicker [data-book="' + slug + '"]');
  assert.ok(opt, 'danh mục phải có truyện trong thư viện');
  opt.click();
  assert.equal(opt.getAttribute('aria-checked'), 'true', 'tick chọn phải lật aria-checked');
  assert.equal($('#selectedCount').textContent, 'Đã chọn 1 truyện');
  assert.match($('#saveShelf').textContent, /Thêm 1 truyện vào tủ/, 'nút xác nhận phải đếm số truyện');
  assert.equal($('#shelfSelStrip').hidden, false, 'strip chip truyện vừa chọn phải hiện');
  await $('#shelfForm').onsubmit({ preventDefault() {} });
  assert.equal(dlg.open, false, 'lưu xong hộp phải đóng');
  assert.deepEqual(store.shelves[store.shelves.length - 1].books, [slug], 'truyện chọn phải vào tủ');

  /* nút Hủy và dấu ✕ cùng một hành động; ngăn kéo cũng có nút Hủy riêng */
  $('#shelfContent [data-add-books]').click();
  assert.equal(dlg.open, true);
  $('#cancelShelf').click();
  assert.equal(dlg.open, false, 'nút Hủy phải đóng hộp');
  $('#shelfContent [data-add-books]').click();
  $('#closeShelf').click();
  assert.equal(dlg.open, false, 'dấu ✕ phải đóng hộp');
  $('#openNewShelf').click();
  assert.ok(editor.classList.contains('is-open'), 'nút Tạo tủ mới phải mở ngăn kéo');
  $('#shelfEditorCancel').click();
  assert.ok(!editor.classList.contains('is-open'), 'nút Hủy phải đóng ngăn kéo');

  /* ---------- 3. hồ sơ công khai: cùng một hero, không có cột thao tác ---------- */
  const pub = page('profile.html', {
    config: { CZ_API: 'https://cms.test' }, url: 'https://ssochuz.pages.dev/profile?id=' + store.id, css: true,
    fetch: dataFetch({ api })
  });
  await wait(400);
  const ph = pub.doc.querySelector('#spaceHero');
  assert.ok(pub.doc.querySelector('.space-hero-portrait > .space-hero-ring'), 'hồ sơ công khai cũng phải có vòng đồng tâm trong hộp ảnh');
  assert.equal(ph.querySelector('.space-hero-side'), null, 'hồ sơ công khai không có nút "Chỉnh sửa hồ sơ"');
  assert.equal(ph.querySelector('.space-bio').textContent.trim(), '', 'hồ sơ công khai chưa có lời dẫn thì để trống, không lấp bằng câu vô nghĩa');
  assert.equal(ph.querySelector('.space-kicker').textContent, 'SSOCHUZ / HỒ SƠ BẠN ĐỌC', 'nhãn hồ sơ công khai giữ nguyên');
  assert.ok(!ph.textContent.includes('secret@test'), 'không lộ email');
  /* HTML tĩnh (chưa chạy JS) phải cùng khung với bản JS dựng, nếu không chữ
     nhãn và tiêu đề hiện ngang hàng nhau trong tích tắc đầu tiên */
  const staticHero = read('profile.html').match(/<div id="spaceHero"[\s\S]*?<\/h1>/);
  assert.ok(staticHero && staticHero[0].includes('space-hero-portrait') && staticHero[0].includes('space-intro'),
    'HTML tĩnh của profile.html phải dựng sẵn khung hero (portrait + intro)');
  const staticSpace = read('my-space.html').match(/<div id="spaceHero"[\s\S]*?<\/h1>/);
  assert.ok(staticSpace && staticSpace[0].includes('space-hero-portrait') && staticSpace[0].includes('space-intro'),
    'HTML tĩnh của my-space.html phải dựng sẵn khung hero (portrait + intro)');

  /* ---------- 4. hộp "Chọn tủ lưu truyện" trên trang truyện cùng một khung ---------- */
  const story = read('cz-story.js');
  for (const cls of ['space-dialog-head', 'space-dialog-body', 'space-dialog-foot', 'space-dialog-close']) {
    assert.ok(story.includes(cls), 'cz-story.js phải dựng hộp chọn tủ với .' + cls);
  }
  assert.ok(story.includes('class="space-dialog-close"'), 'nút đóng hộp chọn tủ phải dùng .space-dialog-close');
  assert.ok(!story.includes('class="ibo" type="button" data-close-shelf-modal'),
    'nút đóng hộp chọn tủ không được dùng .ibo (biến --rd-* chỉ có ở trang đọc)');

  /* ---------- 5. chữ nghĩa trên trang: ngắn và không lặp ý ba lần ----------
     Trang này từng có BA khối cùng nói "đăng nhập để đồng bộ giữa các thiết bị"
     (khách chưa đăng nhập thấy hai khối cùng lúc), và nhãn "KHÔNG GIAN CỦA RIÊNG
     BẠN" lặp chữ "riêng" với tiêu đề ngay dưới. Khoá bằng NGÂN SÁCH CHỮ và phép
     dò chuỗi 3 chữ trùng nhau, để lần sau có viết lại câu khác vẫn phải giữ nhịp. */
  const words = (t) => t.toLowerCase().replace(/[.,;:!?…«»"']/g, ' ').split(/\s+/).filter(Boolean);
  const guestTop = $('#spaceGuest p'), shelfNote = $('#shelfGuestNotice p'), profileNote = $('#profileGuestNote p');
  assert.ok(guestTop && shelfNote && profileNote, 'phải còn ba khối nhắc đăng nhập');
  assert.ok(words(guestTop.textContent).length <= 28, 'câu dẫn khối trên phải ≤ 28 chữ, đang là ' + words(guestTop.textContent).length);
  assert.ok(words(shelfNote.textContent).length <= 16, 'nhắc trong tab Tủ truyện phải ≤ 16 chữ, đang là ' + words(shelfNote.textContent).length);
  assert.ok(words(profileNote.textContent).length <= 16, 'nhắc trong tab Hồ sơ phải ≤ 16 chữ, đang là ' + words(profileNote.textContent).length);
  const grams = (el) => { const w = words(el.textContent); return new Set(w.slice(0, -2).map((_, i) => w.slice(i, i + 3).join(' '))); };
  const pairs = [[guestTop, shelfNote], [guestTop, profileNote], [shelfNote, profileNote]];
  for (const [a, b] of pairs) {
    const g = grams(a), dup = [...grams(b)].filter((x) => g.has(x));
    assert.deepEqual(dup, [], 'hai khối nhắc đăng nhập lặp nhau: ' + dup.join(' / '));
  }
  const guestKicker = $('#spaceGuest .space-kicker').textContent, guestH2 = $('#spaceGuest h2').textContent;
  const rieng = (words(guestKicker).concat(words(guestH2)).filter((w) => w === 'riêng')).length;
  assert.ok(rieng <= 1, 'nhãn và tiêu đề của khối khách không được lặp chữ "riêng"');
  /* mấy câu kỹ thuật chủ trang đã yêu cầu bỏ — không được quay lại */
  const htmlSpace = read('my-space.html');
  for (const gone of ['Tiến độ nằm trên thiết bị này', 'Thống kê riêng trên thiết bị này', 'Một người yêu những câu chuyện', 'MY SPACE / GÓC ĐỌC CỦA BẠN']) {
    assert.ok(!htmlSpace.includes(gone) && !read('cz-space.js').includes(gone), 'không được đưa trở lại: "' + gone + '"');
  }

  assert.deepEqual(p.errors, []);
  assert.deepEqual(pub.errors, []);
  p.dom.window.close(); pub.dom.window.close();
  console.log('My Space hero + hộp thoại: vòng đồng tâm theo cấu trúc, cỡ ảnh qua --sp-ava, head/body/foot đúng chỗ, ngăn kéo tạo tủ + hộp danh mục đếm "Đã chọn 1 truyện", hồ sơ công khai cùng khung, ba khối nhắc đăng nhập không lặp ý — đạt');
})().catch((e) => { console.error(e); process.exit(1); });

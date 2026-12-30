/* ============================================================================
   t_admin_chat_composer.js · NÚT “HỘP THOẠI” TRONG TRÌNH SOẠN CHƯƠNG (.sc-chat)
   ----------------------------------------------------------------------------
   Kiểm tra composer hộp thoại nhắn tin do admin dựng (module chat trong
   src/admin/real.js):

     1. Nút “Hộp thoại” trên thanh công cụ mở modal composer — không phá
        #editor hiện có; nhãn nút < 20 ký tự (quy ước nhãn admin).
     2. Mặc định: chế độ “Từng dòng”, công tắc “Tên bên phải” BẬT sẵn,
        ô “Tên ở đầu khung” trống, xem trước hiện empty-state.
     3. Thêm dòng Trái/Phải → gõ tên + nội dung → xem trước sống dựng
        .sc-chat đúng cấu trúc (head + nhóm in/out + kích cỡ bong bóng).
     4. Công tắc “Tên bên phải” TẮT ⇒ ẩn sc-sender của nhóm BÊN PHẢI
        (nhóm trái giữ nguyên) — đúng ngữ nghĩa demo.
     5. “Lưu thay đổi”/“Chèn hộp thoại”: khối chèn vào CUỐI chương kèm
        <p><br></p>; khối có contenteditable=false + tabindex + role=button;
        tự lưu nháp cục bộ; nút chèn khi CHƯA có tin nào thì báo và KHÔNG
        chèn (modal còn mở).
     6. Chữ gõ vào composer được ESCAPE hết — nội dung chứa <img onerror>/
        "><script> không sinh thẻ, không chạy (payload XSS thành chữ).
     7. Click thẳng vào khối .sc-chat trong #editor mở lại composer để sửa
        tại chỗ; “Lưu thay đổi” thay khối CŨ bằng markup mới, không nhân đôi.
     8. Khối .chat-container/.msg CŨ đọc ngược được: click mở composer với
        đúng tin/tên đã tách; lưu xong khối cũ bị THAY bằng .sc-chat.
     9. Chế độ “Quick-Paste”: dán @ Tên / < Tên: chữ / > Tên: chữ rồi quay
        về “Từng dòng” — composer hydrate lại đúng dòng/bên/tên.
    10. Lưu chương (PUT /api/book/:slug/chapter) gửi HTML .sc-chat SẠCH:
        giữ class, loại contenteditable/tabindex/role/aria-label (không phải
        attr của sanitizer), không có onerror/<script> do composer sinh.
    12. Bản 3 (30/12/2026): menu “⋯” (details/summary) đủ 3 mục trong head;
        công tắc “Đã xem” bật/tắt đúng; loại tin Chữ→Sticker→Đã thu hồi
        (placeholder, ô nội dung khoá); vòng đời lưu → đọc ngược đúng loại;
        Quick-Paste “~”/“!”; payload KV giữ menu nhưng gỡ details[open].
    13. Bản 4 (30/12/2026): mọi thành phần “app” (menu ⋯ · “Đã xem” · nút
        “Thu hồi”) có công tắc riêng, đọc ngược đúng trạng thái, bật/tắt
        không phá cấu trúc khối; sticker có hàng emoji gỡ nhanh.
        Bản 4b: 3 chip chọn từng mục của menu “⋯” (Cuộc gọi / Thêm phòng /
        Chặn) — tắt hết thì bỏ hẳn menu và đầu khung rỗng; đọc ngược đúng chip.

   Chạy: node tests/t_admin_chat_composer.js   (npm test gọi tự động)
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const bad = [];
let assertions = 0;
const ok = (cond, msg) => { assertions++; if (!cond) bad.push(msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const BASE = 'https://cms.test';
const SLUG = 'bake-love-feelings';
const CHAT_HTML = '<div class="chat-container"><div class="msg left"><b>Minh</b>Cậu tới chưa?</div><div class="msg right"><b>An</b>Mình đang đứng trước tiệm bánh!</div></div>';
const RICH_CH0_HTML = [
  '<div>Đoạn mở đầu của chương.</div>',
  CHAT_HTML,
  '<p><img src="/api/img/ab12cd34ef56" alt="Tiệm bánh chiều mưa"></p>'
].join('');

const registry = JSON.parse(R('data/registry.json'));
const bookSeed = JSON.parse(R('data/book/bake-love-feelings.json'));
bookSeed.chapters = [{ t: 'Chương 1 · Tiệm bánh đầu ngõ', html: RICH_CH0_HTML, status: 'published', at: '' }];

const KV = {
  registry: JSON.parse(JSON.stringify(registry)),
  books: { [SLUG]: JSON.parse(JSON.stringify(bookSeed)) },
  comments: [],
  reports: [],
  log: [],
  stats: { items: {}, days: [] }
};

const calls = [];
const allowLine = R('worker/cms.js').match(/'access-control-allow-headers':\s*'([^']+)'/);
const ALLOWED_HEADERS = new Set(String((allowLine && allowLine[1]) || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean));

function resp(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: n => (n.toLowerCase() === 'content-type' ? 'application/json' : '') },
    json: async () => data,
    text: async () => JSON.stringify(data)
  };
}

function fakeFetch(url, opts = {}) {
  const u = new URL(url, 'https://ssochuz.pages.dev');
  const p = u.pathname;
  const method = opts.method || 'GET';
  const hdr = opts.headers || {};
  const illegal = Object.keys(hdr).filter(h => !ALLOWED_HEADERS.has(h.toLowerCase()));
  if (illegal.length) return Promise.reject(new TypeError('CORS header forbidden: ' + illegal.join(',')));
  const body = opts.body ? JSON.parse(opts.body) : null;
  calls.push({ p, method, body });
  const send = (d, st) => Promise.resolve(resp(d, st));

  if (p === '/api/health') return send({ ok: true });
  if (p === '/api/whoami') return hdr['x-admin-key'] ? send({ ok: true, role: 'super_admin' }) : send({ ok: false }, 401);
  if (p === '/api/registry') {
    if (method === 'PUT') { KV.registry = JSON.parse(JSON.stringify(body)); return send({ ok: true }); }
    return send(KV.registry);
  }
  if (p === '/api/admin/kv') return send({ ok: true, writesToday: calls.filter(c => c.method !== 'GET').length, softCap: 900, hardCap: 1000 });
  if (p === '/api/admin/comments') return send({ ok: true, comments: KV.comments });
  if (p === '/api/admin/reports') return send({ ok: true, items: KV.reports });
  if (p === '/api/admin/stats') return send({ ok: true, items: KV.stats.items, days: KV.stats.days });
  if (p === '/api/admin/log') return send({ ok: true, items: KV.log });
  let m = p.match(/^\/api\/book\/([^/]+)\/chapter$/);
  if (m) {
    const slug = decodeURIComponent(m[1]);
    const b = KV.books[slug] || (KV.books[slug] = { title: slug, slug, chapters: [] });
    if (!Array.isArray(b.chapters)) b.chapters = [];
    if (body.remove) b.chapters.splice(body.index, 1);
    else if (body.from !== undefined) { const [x] = b.chapters.splice(body.from, 1); b.chapters.splice(body.to, 0, x); }
    else b.chapters[body.index] = body.chapter;
    return send({ ok: true, index: body.index });
  }
  m = p.match(/^\/api\/book\/([^/]+)$/);
  if (m) {
    const slug = decodeURIComponent(m[1]);
    if (method === 'PUT') { KV.books[slug] = JSON.parse(JSON.stringify(body)); return send({ ok: true }); }
    return KV.books[slug] ? send(KV.books[slug]) : send({ ok: false }, 404);
  }
  return send({ ok: true });
}

const rawHtml = R('admin.html');
const html = rawHtml.replace(/<script src="\/admin-real\.js[^"]*"><\/script>/, '');
const realJs = R('admin-real.js');

const jsErrors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => jsErrors.push('jsdomError: ' + ((e && e.message) || e)));
vc.on('error', (...a) => jsErrors.push('console.error: ' + a.join(' ')));
const dom = new JSDOM(html, {
  url: 'https://ssochuz.pages.dev/admin',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  virtualConsole: vc
});
const w = dom.window;
w.addEventListener('error', e => jsErrors.push('window.error: ' + ((e && e.message) || e)));
w.fetch = (u, o) => fakeFetch(u, o);
w.scrollTo = () => {};
w.HTMLElement.prototype.scrollIntoView = function () {};
w.eval(realJs);

const D = w.document;
const $ = s => D.querySelector(s);
const $$ = s => Array.from(D.querySelectorAll(s));
const S = () => w.CZ_MOCKUP.state;
const click = sel => { const e = $(sel); if (!e) throw new Error('không thấy ' + sel); e.click(); };
const clickEl = el => { if (!el) throw new Error('không thấy phần tử để bấm'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const setVal = (sel, v) => {
  const e = (typeof sel === 'string' && !sel.startsWith('#') && !sel.startsWith('.') && !sel.startsWith('[')) ? D.getElementById(sel) : $(sel);
  if (!e) throw new Error('không thấy ' + sel);
  e.value = v;
  e.dispatchEvent(new w.Event('input', { bubbles: true }));
  e.dispatchEvent(new w.Event('change', { bubbles: true }));
};
async function tick(n = 6) { for (let i = 0; i < n; i++) await sleep(20); }
const modalOpen = () => !!$('#chatComposerMount');

(async () => {
  await sleep(180);

  /* ---- 1 · Đăng nhập & mở tab Chương ---- */
  setVal('gate-api', BASE);
  setVal('gate-key', 'TEST_CHAT_COMPOSER_KEY');
  click('[data-act="connect"]');
  await tick(12);
  ok(S().conn === 'online', 'Kết nối Worker thành công (online)');

  S().selectedBook = SLUG;
  S().chapterBook = SLUG;
  S().route = 'chuong';
  w.render();
  click('[data-act="manage-chapters"]');
  await tick(10);

  const ed0 = $('#editor');
  ok(!!ed0, 'Render khung soạn thảo #editor ở tab Chương');
  ok(!!ed0.querySelector('.chat-container .msg.left'), 'Khối .chat-container cũ còn nguyên trong #editor trước khi sửa');

  const chatBtn = $('[data-act="insert-chat"]');
  ok(!!chatBtn, 'Có nút “Hộp thoại” trên thanh công cụ');
  ok(chatBtn && chatBtn.textContent.trim().length <= 20, 'Nhãn “Hộp thoại” dài <= 20 ký tự (quy ước nhãn admin)');

  /* ---- 2 · Mơ modal composer — trạng thái mặc định ---- */
  click('[data-act="insert-chat"]');
  await tick(4);
  ok(modalOpen(), 'Bấm “Hộp thoại” mở modal composer');
  ok($('#chatHeadInput') && $('#chatHeadInput').value === '', 'Ô “Tên ở đầu khung” trống sẵn (để trống = ẩn đầu khung)');
  const rightName = $('#chatRightName');
  ok(rightName && rightName.checked === true, 'Công tắc “Tên bên phải” BẬT sẵn theo yêu cầu');
  ok(!!$('.tabs [data-cmode="rows"].on'), 'Chế độ mặc định là “Từng dòng”');
  ok(!!$('#chatPreviewMount .sc-chat'), 'Xem trước hiện khung chat ngay cả khi chưa có tin');
  ok($('#chatPreviewMount').textContent.includes('Chưa có tin nhắn nào'), 'Empty-state nói rõ chưa có tin nhắn');

  /* ---- 3 · Chèn tay 2 dòng, xem trước sống ---- */
  click('[data-add-side="in"]');
  await tick(2);
  setVal('#chatComposerMount .cc-sender', 'Wunter');
  setVal('#chatComposerMount .cc-text', 'chào bà nha');
  click('[data-add-side="out"]');
  await tick(2);
  const senders = $$('#chatComposerMount .cc-sender');
  const texts = $$('#chatComposerMount .cc-text');
  senders[1].value = 'Ngovanh';
  senders[1].dispatchEvent(new w.Event('input', { bubbles: true }));
  texts[1].value = 'ừ mày';
  texts[1].dispatchEvent(new w.Event('input', { bubbles: true }));
  setVal('#chatHeadInput', 'Wunter');
  await tick(2);
  const pv = $('#chatPreviewMount');
  ok(!!pv.querySelector('.sc-chat'), 'Xem trước dựng .sc-chat');
  ok(pv.querySelector('.sc-chat__title') && pv.querySelector('.sc-chat__title').textContent === 'Wunter', 'Tên đầu khung hiện đúng trên preview');
  ok(pv.querySelectorAll('.sc-group').length === 2, 'Preview có 2 nhóm (in + out)');
  ok(!!pv.querySelector('.sc-group--out .sc-sender') && pv.querySelector('.sc-group--out .sc-sender').textContent === 'Ngovanh', 'Tên bên phải hiện trên preview khi switch BẬT');
  ok(pv.querySelectorAll('.sc-bubble').length === 2, 'Preview có đủ 2 bong bóng');

  /* ---- 4 · Tắt “Tên bên phải” ⇒ ẩn tên nhóm out ---- */
  rightName.checked = false;
  rightName.dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(2);
  ok(!$('#chatPreviewMount .sc-group--out .sc-sender'), 'Tắt “Tên bên phải” ⇒ ẩn tên nhóm bên phải');
  ok(!!$('#chatPreviewMount .sc-group--in .sc-sender'), 'Tên bên trái vẫn hiện khi tắt switch');
  rightName.checked = true;
  rightName.dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(2);
  ok(!!$('#chatPreviewMount .sc-group--out .sc-sender'), 'Bật lại switch ⇒ tên bên phải quay lại');

  /* ---- 5 · Chèn vào CUỐI chương + <p><br></p> ---- */
  click('[data-act="chat-save"]');
  await tick(6);
  ok(!modalOpen(), 'Bấm “Chèn hộp thoại” đóng modal');
  const ed1 = $('#editor');
  const chatBlocks = ed1.querySelectorAll('.sc-chat');
  ok(chatBlocks.length === 1, 'Khối .sc-chat được chèn vào #editor');
  const blk = chatBlocks[0];
  ok(blk.getAttribute('contenteditable') === 'false', 'Khối chat contenteditable=false trong editor');
  ok(blk.getAttribute('tabindex') === '0' && blk.getAttribute('role') === 'button', 'Khối chat focus được + role=button (a11y click-to-edit)');
  const lastEl = ed1.lastElementChild;
  ok(!!lastEl && lastEl.tagName === 'P' && lastEl.innerHTML.indexOf('<br') !== -1, 'Sau khối chat luôn có <p><br></p> để gõ tiếp');
  ok(!!ed1.querySelector('.chat-container'), 'Khối .chat-container cũ giữ nguyên (chỉ thay khi bấm sửa)');
  await sleep(620); /* autosave nháp 550ms */
  const draft = w.localStorage.getItem('cz_chapter_draft:' + SLUG + ':0');
  ok(!!draft && draft.indexOf('sc-chat') !== -1, 'Nháp cục bộ tự lưu kèm khối .sc-chat');

  /* ---- 6 · Composer chặn XSS — chữ độc hại thành chữ thuần ---- */
  click('[data-act="insert-chat"]');
  await tick(3);
  click('[data-add-side="in"]');
  await tick(2);
  const evil = '<img src=x onerror="window.__XSS_CHAT=1">"><script>window.__XSS2=1</scr' + 'ipt>';
  const tIn = $('#chatComposerMount .cc-text');
  tIn.value = evil;
  tIn.dispatchEvent(new w.Event('input', { bubbles: true }));
  const pv2 = $('#chatPreviewMount');
  ok(!pv2.querySelector('img'), 'Preview KHÔNG dựng <img> từ chữ người dùng');
  ok(!pv2.querySelector('script'), 'Preview KHÔNG dựng <script> từ chữ người dùng');
  ok(pv2.textContent.indexOf('<img') !== -1, 'Nội dung độc hại hiện ra dưới dạng CHỮ');
  click('[data-act="chat-save"]');
  await tick(4);
  ok(w.__XSS_CHAT === undefined && w.__XSS2 === undefined, 'Không thực thi onerror/script khi chèn');
  const ed2 = $('#editor');
  ok(ed2.querySelectorAll('.sc-chat').length === 2, 'Khối thứ hai được chèn');
  const evilBlk = ed2.querySelectorAll('.sc-chat')[1];
  ok(!evilBlk.querySelector('img,script,[onerror]'), 'Khối đã chèn không có thẻ/attribute độc hại (onerror chỉ là chữ)');
  ok(evilBlk.textContent.indexOf('<img') !== -1, 'Nội dung độc hại nằm trong khối dưới dạng CHỮ');

  /* ---- 7 · Chưa có tin nào ⇒ bấm Chèn bị chặn, modal còn mở ---- */
  click('[data-act="insert-chat"]');
  await tick(3);
  click('[data-act="chat-save"]');
  await tick(3);
  ok(modalOpen(), 'Chưa có tin nào ⇒ modal KHÔNG đóng, không chèn khối rỗng');
  ok($('#editor').querySelectorAll('.sc-chat').length === 2, 'Số khối .sc-chat không đổi khi chặn chèn rỗng');
  click('[data-act="close-modal"]');
  await tick(2);
  ok(!modalOpen(), 'Huỷ đóng modal composer');

  /* ---- 8 · Click vào khối .sc-chat ⇒ mở composer sửa tại chỗ ---- */
  const firstChat = $('#editor .sc-chat');
  clickEl(firstChat);
  await tick(4);
  ok(modalOpen(), 'Click vào khối .sc-chat mở lại composer');
  ok($('#chatHeadInput').value === 'Wunter', 'Composer đọc lại đúng tên đầu khung đã lưu');
  ok($$('#chatComposerMount .cc-text').length === 2, 'Composer đọc lại đủ dòng tin đã lưu');
  ok($('#chatComposerMount .cc-text').value === 'chào bà nha', 'Composer đọc lại đúng nội dung dòng đầu');
  const editText = $('#chatComposerMount .cc-text');
  editText.value = 'chào bà nha (đã sửa)';
  editText.dispatchEvent(new w.Event('input', { bubbles: true }));
  click('[data-act="chat-save"]');
  await tick(4);
  ok(!modalOpen(), 'Lưu thay đổi đóng modal');
  const ed3 = $('#editor');
  ok(ed3.querySelectorAll('.sc-chat').length === 2, 'Sửa tại chỗ KHÔNG nhân đôi khối');
  ok(ed3.innerHTML.indexOf('chào bà nha (đã sửa)') !== -1, 'Nội dung đã được thay đúng khối');

  /* ---- 9 · Quick-Paste: dán cả cụm rồi quay lại Từng dòng ---- */
  click('[data-act="insert-chat"]');
  await tick(3);
  click('[data-cmode="quick"]');
  await tick(2);
  const ta = $('#chatComposerMount .cc-quick');
  ok(!!ta, 'Chế độ Quick-Paste hiện ô dán nhanh');
  ta.value = '@ Wunter\n< Wunter: chào bà nha\n< Wunter: tối nay còn thức không đấy\n> Ngovanh: ừ mày';
  ta.dispatchEvent(new w.Event('input', { bubbles: true }));
  await tick(2);
  ok($('#chatHeadInput').value === 'Wunter', 'Dòng @ cập nhật ô tên đầu khung');
  ok($$('#chatPreviewMount .sc-bubble').length === 3, 'Quick-Paste dựng đủ 3 bong bóng trên preview');
  click('[data-cmode="rows"]');
  await tick(2);
  ok($$('#chatComposerMount .cc-text').length === 3, 'Quay về Từng dòng thấy đủ 3 dòng đã dán');
  const quickSender = $$('#chatComposerMount .cc-sender')[0];
  ok(quickSender.value === 'Wunter', 'Từng dòng đọc đúng tên từ Quick-Paste');
  click('[data-act="chat-save"]');
  await tick(4);
  ok($('#editor').querySelectorAll('.sc-chat').length === 3, 'Khối Quick-Paste chèn vào editor');

  /* ---- 10 · Khối .chat-container CŨ đọc ngược + thay tại chỗ ---- */
  const oldBlock = $('#editor .chat-container');
  ok(!!oldBlock, 'Khối .chat-container cũ vẫn còn trước khi bấm sửa');
  clickEl(oldBlock);
  await tick(4);
  ok(modalOpen(), 'Click vào .chat-container cũ mở composer (đọc ngược)');
  const oldSenders = $$('#chatComposerMount .cc-sender');
  const oldTexts = $$('#chatComposerMount .cc-text');
  ok(oldSenders.length === 2 && oldSenders[0].value === 'Minh' && oldSenders[1].value === 'An', 'Đọc ngược đúng tên Minh/An từ .msg cũ');
  ok(oldTexts[0].value === 'Cậu tới chưa?' && oldTexts[1].value.indexOf('tiệm bánh') !== -1, 'Đọc ngược đúng nội dung .msg cũ');
  ok($$('#chatComposerMount [data-side]')[1].textContent.trim() === 'Phải', 'Dòng thứ hai nhận đúng bên Phải (.msg.right)');
  oldTexts[0].value = 'Tối nay đi đâu?';
  oldTexts[0].dispatchEvent(new w.Event('input', { bubbles: true }));
  click('[data-act="chat-save"]');
  await tick(4);
  const ed4 = $('#editor');
  ok(!ed4.querySelector('.chat-container'), 'Khối .chat-container cũ đã được THAY bằng .sc-chat');
  ok(ed4.querySelectorAll('.sc-chat').length === 4, 'Tổng 4 khối .sc-chat sau khi đọc ngược');
  ok(ed4.innerHTML.indexOf('Tối nay đi đâu?') !== -1, 'Nội dung sửa trong composer được lưu vào khối mới');

  /* ---- 11 · Lưu chương: payload KV giữ class, gỡ attr trình soạn ---- */
  click('[data-act="save-chapter"]');
  await tick(8);
  const put = calls.filter(c => c.p === '/api/book/' + SLUG + '/chapter' && c.method === 'PUT').pop();
  ok(!!put, 'Có lệnh PUT chương lên KV');
  const stored = put && put.body && put.body.chapter && put.body.chapter.html ? put.body.chapter.html : '';
  ok(stored.indexOf('sc-chat') !== -1, 'Payload giữ khối .sc-chat');
  ok(stored.indexOf('sc-bubble') !== -1 && stored.indexOf('sc-group--out') !== -1, 'Payload giữ cấu trúc bong bóng/nhóm');
  ok(stored.indexOf('contenteditable') === -1, 'Payload KHÔNG có contenteditable (attr trình soạn)');
  ok(stored.indexOf('tabindex') === -1, 'Payload KHÔNG có tabindex (attr trình soạn)');
  ok(stored.indexOf('role="button"') === -1 && stored.indexOf('aria-label="Sửa hộp thoại') === -1, 'Payload KHÔNG có role/aria-label của click-to-edit');
  const st = D.createElement('template');
  st.innerHTML = stored;   /* dựng lại để soi attribute thật, không so chuỗi */
  ok(!st.content.querySelector('script,[onerror]'), 'Payload dựng lại KHÔNG có <script> hay attribute onerror');
  ok(stored.indexOf('&lt;img') !== -1, 'Chữ độc hại được lưu ở dạng escape');

  /* ---- 12 · Bản 3: menu “⋯”, “Đã xem”, loại tin sticker / đã thu hồi ---- */
  click('[data-act="insert-chat"]');
  await tick(3);
  const seenSw = D.getElementById('chatSeen');
  ok(seenSw && seenSw.checked === true, 'Công tắc “Hiện Đã xem” BẬT sẵn theo yêu cầu');
  click('[data-add-side="out"]');
  await tick(2);
  click('[data-add-side="out"]');
  await tick(2);
  const kindRow0 = $$('#chatComposerMount .cc-kind')[0];
  ok(!!kindRow0, 'Mỗi dòng tin có nút đổi loại tin');
  clickEl(kindRow0);   /* Chữ → Sticker */
  await tick(2);
  const skIn = $$('#chatComposerMount .cc-text')[0];
  ok(skIn && skIn.placeholder.indexOf('Emoji') !== -1, 'Đổi loại tin sang Sticker ⇒ placeholder là sticker emoji');
  const emoBtns = $$('#chatComposerMount .cc-emoji__btn');
  ok(emoBtns.length >= 10, 'Dòng sticker có hàng emoji gỡ nhanh');
  clickEl(emoBtns[0]);   /* 😂 */
  await tick(1);
  ok($$('#chatComposerMount .cc-text')[0].value.indexOf('😂') !== -1, 'Bấm emoji chèn thẳng vào tin sticker');
  skIn.value = '😂';
  skIn.dispatchEvent(new w.Event('input', { bubbles: true }));
  const kindRow1a = $$('#chatComposerMount .cc-kind')[1];
  clickEl(kindRow1a);  /* Chữ → Sticker */
  await tick(1);
  const kindRow1b = $$('#chatComposerMount .cc-kind')[1];
  clickEl(kindRow1b);  /* Sticker → Đã thu hồi */
  await tick(2);
  const revIn = $$('#chatComposerMount .cc-text')[1];
  ok(revIn && revIn.disabled === true, 'Loại tin “Đã thu hồi” ⇒ ô nội dung bị khoá');
  const pv3 = $('#chatPreviewMount');
  ok(!!pv3.querySelector('.sc-bubble--sticker'), 'Preview dựng bong bóng sticker (trong suốt, emoji to)');
  const revBub = pv3.querySelector('.sc-bubble--revoked');
  ok(!!revBub && revBub.textContent.indexOf('Bạn đã thu hồi') !== -1, 'Preview dựng “Bạn đã thu hồi một tin nhắn”');
  ok(!!pv3.querySelector('.sc-seen'), 'Preview hiện dòng “Đã xem” dưới tin cuối phía phải');
  ok(pv3.querySelectorAll('.sc-mact').length >= 1, 'Tin phía phải phủ nút “Thu hồi” trang trí (hover)');
  const menuEls = pv3.querySelectorAll('details.sc-menu');
  ok(menuEls.length === 1 && !!menuEls[0].querySelector('summary.sc-menu__btn'), 'Head có menu “⋯” (details/summary thuần HTML)');
  ok(pv3.querySelectorAll('.sc-menu__item').length === 3, 'Menu đủ 3 mục: Bắt đầu cuộc gọi · Thêm vào phòng chat · Chặn');
  ok(!!pv3.querySelector('.sc-menu__item--danger'), 'Mục “Chặn người này” đánh dấu nguy hiểm');
  const seenSw2 = D.getElementById('chatSeen');
  seenSw2.checked = false;
  seenSw2.dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(2);
  ok(!$('#chatPreviewMount .sc-seen'), 'Tắt công tắc ⇒ “Đã xem” biến khỏi preview');
  seenSw2.checked = true;
  seenSw2.dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(2);
  click('[data-act="chat-save"]');
  await tick(6);
  const chatBlocks2 = $$('#editor .sc-chat');
  const blk3 = chatBlocks2[chatBlocks2.length - 1];
  ok(!!blk3 && !!blk3.querySelector('.sc-bubble--sticker'), 'Khối đã chèn giữ bong bóng sticker');
  ok(!!blk3.querySelector('.sc-bubble--revoked'), 'Khối đã chèn giữ tin đã thu hồi');
  ok(!!blk3.querySelector('.sc-seen'), 'Khối đã chèn giữ dòng “Đã xem”');
  ok(!!blk3.querySelector('details.sc-menu'), 'Khối đã chèn giữ menu “⋯”');
  click('[data-act="save-chapter"]');
  await tick(8);
  const put2 = calls.filter(c => c.p === '/api/book/' + SLUG + '/chapter' && c.method === 'PUT').pop();
  const stored2 = put2 && put2.body && put2.body.chapter && put2.body.chapter.html ? put2.body.chapter.html : '';
  ok(stored2.indexOf('sc-menu') !== -1 && stored2.indexOf('<details') !== -1, 'Payload KV giữ menu “⋯” (details/summary)');
  ok(!/<details[^>]*\sopen/i.test(stored2), 'Payload KV KHÔNG có details mở sẵn (open bị gỡ khi lưu)');
  ok(stored2.indexOf('contenteditable') === -1, 'Payload KV vẫn không có contenteditable');
  ok(stored2.indexOf('sc-bubble--revoked') !== -1 && stored2.indexOf('sc-bubble--sticker') !== -1, 'Payload KV giữ loại tin sticker / đã thu hồi');
  /* composer đọc ngược khối vừa lưu */
  const fresh = $$('#editor .sc-chat');
  clickEl(fresh[fresh.length - 1]);
  await tick(4);
  const reKinds = $$('#chatComposerMount .cc-kind');
  ok(reKinds.length === 2 && reKinds[0].classList.contains('cc-kind--sticker') && reKinds[1].classList.contains('cc-kind--revoked'), 'Composer đọc ngược đúng loại tin sticker / thu hồi');
  ok(D.getElementById('chatSeen') && D.getElementById('chatSeen').checked === true, 'Composer đọc ngược trạng thái “Đã xem” từ khối đã lưu');
  ok($$('#chatComposerMount .cc-text')[1].disabled === true, 'Composer khoá ô nội dung của tin đã thu hồi');
  click('[data-act="close-modal"]');
  await tick(2);
  /* Quick-Paste: ~ = sticker, ! = đã thu hồi */
  click('[data-act="insert-chat"]');
  await tick(3);
  click('[data-cmode="quick"]');
  await tick(2);
  const ta2 = $('#chatComposerMount .cc-quick');
  ta2.value = '@ Wunter\n> ~ Ngovanh: 🤣\n> !';
  ta2.dispatchEvent(new w.Event('input', { bubbles: true }));
  await tick(2);
  const pv4 = $('#chatPreviewMount');
  ok(!!pv4.querySelector('.sc-bubble--sticker'), 'Quick-Paste “~” dựng sticker từ bàn phím');
  ok(!!pv4.querySelector('.sc-bubble--revoked'), 'Quick-Paste “!” dựng tin đã thu hồi');
  click('[data-cmode="rows"]');
  await tick(2);
  const qk = $$('#chatComposerMount .cc-kind');
  ok(qk.length === 2 && qk[0].classList.contains('cc-kind--sticker') && qk[1].classList.contains('cc-kind--revoked'), 'Quick-Paste vòng về Từng dòng giữ đúng loại tin');
  click('[data-act="close-modal"]');
  await tick(2);

  /* ---- 13 · Bản 4: từng công tắc hiển thị — tắt, lưu, đọc ngược, bật lại ---- */
  const t13 = $$('#editor .sc-chat');
  clickEl(t13[t13.length - 1]);
  await tick(4);
  const seenT = D.getElementById('chatSeen'), menuT = D.getElementById('chatMenu'), revT = D.getElementById('chatRevoke');
  ok(seenT && menuT && revT, 'Composer có đủ ba công tắc hiển thị (Đã xem · Menu ⋯ · Thu hồi)');
  ok(seenT.checked && menuT.checked && revT.checked, 'Cả ba công tắc đều BẬT sẵn theo yêu cầu');
  seenT.checked = false; seenT.dispatchEvent(new w.Event('change', { bubbles: true }));
  menuT.checked = false; menuT.dispatchEvent(new w.Event('change', { bubbles: true }));
  revT.checked = false; revT.dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(2);
  ok(!$('#chatPreviewMount details.sc-menu'), 'Tắt menu ⇒ preview không còn menu “⋯”');
  ok(!$('#chatPreviewMount .sc-seen'), 'Tắt Đã xem ⇒ preview không còn “Đã xem”');
  ok(!$('#chatPreviewMount .sc-mact'), 'Tắt Thu hồi ⇒ preview không còn nút “Thu hồi”');
  ok(!$('#chatPreviewMount .sc-chat__head'), 'Không tên đầu khung + tắt menu ⇒ bỏ hẳn đầu khung');
  click('[data-act="chat-save"]');
  await tick(5);
  const savedBlocks = $$('#editor .sc-chat');
  const sb = savedBlocks[savedBlocks.length - 1];
  ok(!sb.querySelector('details.sc-menu'), 'Khối đã lưu: menu “⋯” mất hẳn');
  ok(!sb.querySelector('.sc-seen') && !sb.querySelector('.sc-mact'), 'Khối đã lưu: hết “Đã xem”, hết nút “Thu hồi”');
  ok(!sb.querySelector('.sc-chat__head'), 'Khối đã lưu: bỏ hẳn đầu khung rỗng');
  clickEl(sb);
  await tick(4);
  const seenT2 = D.getElementById('chatSeen'), menuT2 = D.getElementById('chatMenu'), revT2 = D.getElementById('chatRevoke');
  ok(!seenT2.checked && !menuT2.checked && !revT2.checked, 'Composer đọc ngược đúng: cả ba công tắc đang TẮT');
  seenT2.checked = true; seenT2.dispatchEvent(new w.Event('change', { bubbles: true }));
  menuT2.checked = true; menuT2.dispatchEvent(new w.Event('change', { bubbles: true }));
  revT2.checked = true; revT2.dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(2);
  ok(!!$('#chatPreviewMount details.sc-menu') && !!$('#chatPreviewMount .sc-seen') && !!$('#chatPreviewMount .sc-mact') && !!$('#chatPreviewMount .sc-chat__head'), 'Bật lại ⇒ preview dựng lại đủ đầu khung + menu + Đã xem + Thu hồi');
  click('[data-act="chat-save"]');
  await tick(5);
  const finBlocks = $$('#editor .sc-chat');
  const fb = finBlocks[finBlocks.length - 1];
  ok(!!fb.querySelector('details.sc-menu') && !!fb.querySelector('.sc-seen') && !!fb.querySelector('.sc-mact') && !!fb.querySelector('.sc-chat__head'), 'Khối đã lưu lần cuối: đủ đầu khung + menu + Đã xem + Thu hồi');

  /* ---- 14 · Bản 4b: chọn TỪNG MỤC trong menu “⋯” ---- */
  const t14 = $$('#editor .sc-chat');
  clickEl(t14[t14.length - 1]);
  await tick(4);
  const pick = k => $('#chatMenuPick [data-mkey="' + k + '"]');
  ok(!!pick('call') && !!pick('room') && !!pick('block'), 'Có đủ 3 chip chọn mục menu');
  ok(pick('call').classList.contains('on') && pick('room').classList.contains('on') && pick('block').classList.contains('on'), 'Mặc định hiện đủ 3 mục');
  clickEl(pick('block'));
  await tick(2);
  ok(!$('#chatPreviewMount .sc-menu__item--block') && !!$('#chatPreviewMount .sc-menu__item--call') && !!$('#chatPreviewMount .sc-menu__item--room'), 'Tắt Chặn ⇒ preview bỏ mục Chặn, giữ Cuộc gọi + Thêm phòng');
  clickEl(pick('call'));
  await tick(1);
  clickEl(pick('room'));
  await tick(2);
  ok(!$('#chatPreviewMount details.sc-menu'), 'Tắt hết 3 mục ⇒ preview bỏ hẳn menu “⋯”');
  ok(!$('#chatPreviewMount .sc-chat__head'), 'Hết mục + không tên ⇒ bỏ hẳn đầu khung');
  clickEl(pick('call'));
  await tick(2);
  ok(!!$('#chatPreviewMount details.sc-menu') && $$('#chatPreviewMount .sc-menu__item').length === 1, 'Bật lại Cuộc gọi ⇒ menu hiện lại đúng 1 mục');
  click('[data-act="chat-save"]');
  await tick(5);
  const saved14 = $$('#editor .sc-chat');
  const s14 = saved14[saved14.length - 1];
  ok(!!s14 && !!s14.querySelector('.sc-menu__item--call') && !s14.querySelector('.sc-menu__item--room') && !s14.querySelector('.sc-menu__item--block'), 'Khối đã lưu: menu chỉ còn mục Cuộc gọi');
  clickEl(s14);
  await tick(4);
  const c2 = $('#chatMenuPick [data-mkey="call"]'), r2 = $('#chatMenuPick [data-mkey="room"]'), b2 = $('#chatMenuPick [data-mkey="block"]');
  ok(c2.classList.contains('on') && !r2.classList.contains('on') && !b2.classList.contains('on'), 'Composer đọc ngược đúng 3 chip đã chọn');
  clickEl($('#chatMenuPick [data-mkey="room"]'));
  clickEl($('#chatMenuPick [data-mkey="block"]'));
  await tick(1);
  click('[data-act="chat-save"]');
  await tick(5);
  const fin14 = $$('#editor .sc-chat');
  const fb14 = fin14[fin14.length - 1];
  ok(!!fb14 && !!fb14.querySelector('.sc-menu__item--call') && !!fb14.querySelector('.sc-menu__item--room') && !!fb14.querySelector('.sc-menu__item--block'), 'Trả về mặc định: khối đã lưu hiện đủ 3 mục');

  ok(jsErrors.length === 0, 'Không có lỗi JS trong console (' + jsErrors.slice(0, 2).join(' | ') + ')');

  console.log(JSON.stringify({ errors: bad, assertions }, null, 1));
  process.exit(bad.length ? 1 : 0);
})().catch(e => {
  console.error('THẤT BẠI BẤT NGỜ:', e && (e.stack || e.message) || e);
  process.exit(1);
});

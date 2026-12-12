/* ============================================================================
   t_admin_chapter_safety.js · AN TOÀN LƯU & SỬA CHƯƠNG (admin mới admin-real)
   ---------------------------------------------------------------------------- Chốt an toàn quanh trình soạn chương /admin → tab Chương:
     1. Ẩn/đóng tab giữa lúc gõ dở ⇒ ghi nháp NGAY (pagehide), không chờ
        autosave 550ms nên không mất phím khi đóng tab.
     2. Bấm Lưu hai lần khi PUT đang bay ⇒ chỉ 1 PUT lên KV; PUT xong thì
        bấm lại được (cờ CH_PUT_BUSY tự nhả, không kẹt).
     3. Hẹn giờ mà ô "Chương lên sóng lúc" bị xoá trống ⇒ CẤM PUT + báo lỗi
        rõ; có mốc giờ hợp lệ ⇒ PUT đi với at dạng ISO 8601.
     4. Xoá chương ⇒ nháp cục bộ theo index lùi theo đúng vị trí mới
        (Khôi phục nháp không nạp nhầm nội dung chương khác).
     5. Di chuyển chương ⇒ hai khoá nháp đổi chỗ theo chương.
     6. Alt+↑/↓ khi đang đứng trong danh sách chương đổi thứ tự trên KV
        (đồng phím với admin cũ), chặn được mặc định của trình duyệt.
     7. Bấm lọc chương chỉ dựng lại danh sách: #editor giữ nguyên NODE và
        giữ nguyên FOCUS (đang gõ dở không bị đá ra body).
     8. Lưu xong (redraw dựng lại #view) trả focus + con trỏ về ô soạn.
   Chạy: node tests/t_admin_chapter_safety.js   (npm test gọi tự động)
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

const registry = JSON.parse(R('data/registry.json'));
const bookSeed = JSON.parse(R('data/book/bake-love-feelings.json'));
bookSeed.chapters = [
  { t: 'Chương 1 · Mở đầu', html: '<p>Nội dung chương một.</p>', status: 'published', at: '' },
  { t: 'Chương 2 · Gặp gỡ', html: '<p>Nội dung chương hai.</p>', status: 'published', at: '' },
  { t: 'Chương 3 · Kết thúc', html: '<p>Nội dung chương ba.</p>', status: 'published', at: '' }
];

const KV = {
  registry: JSON.parse(JSON.stringify(registry)),
  books: { [SLUG]: JSON.parse(JSON.stringify(bookSeed)) },
  comments: [], reports: [], log: [], stats: { items: {}, days: [] }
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
    /* Trả BẢN SAO như Worker thật (JSON qua mạng): nếu trả tham chiếu sống,
       BOOK/S sẽ cùng mảng với fixture ⇒ handler xoá chương splice 2 lần vào
       đúng một mảng, mất chương oan. */
    return KV.books[slug] ? send(JSON.parse(JSON.stringify(KV.books[slug]))) : send({ ok: false }, 404);
  }
  if (p === '/api/img' && method === 'POST') return send({ ok: true, id: 'drop-1', url: '/api/img/drop-1' });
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
function setVal(sel, v) {
  const e = typeof sel === 'string' && sel.startsWith('#') ? $(sel) : (D.getElementById(sel) || $(sel));
  if (!e) throw new Error('không thấy ' + sel);
  e.value = v;
  e.dispatchEvent(new w.Event('input', { bubbles: true }));
  e.dispatchEvent(new w.Event('change', { bubbles: true }));
}
function placeCaretAtEnd(el) {
  el.focus();
  const r = D.createRange();
  r.selectNodeContents(el);
  r.collapse(false);
  const sel = w.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  el.dispatchEvent(new w.Event('mouseup', { bubbles: true }));
  return r;
}
function caretOffset() {
  const sel = w.getSelection();
  if (!sel || !sel.rangeCount) return -1;
  const ed = $('#editor');
  const r = sel.getRangeAt(0);
  if (!ed || !ed.contains(r.startContainer)) return -1;
  const pre = r.cloneRange();
  pre.selectNodeContents(ed);
  pre.setEnd(r.startContainer, r.startOffset);
  return pre.toString().length;
}
function confirmStrong(phrase) {
  const input = $('#confirmPhrase');
  if (input) { input.value = phrase; input.dispatchEvent(new w.Event('input', { bubbles: true })); }
  const btn = $('[data-act="confirm-ok"]'); if (btn) btn.click();
}
async function tick(n = 6) { for (let i = 0; i < n; i++) await sleep(20); }
const chPuts = () => calls.filter(c => c.method === 'PUT' && /\/chapter$/.test(c.p));
const dKey = i => 'cz_chapter_draft:' + SLUG + ':' + i;
const putDraft = (i, tag) => w.localStorage.setItem(dKey(i), JSON.stringify({ t: tag, html: '<p>' + tag + '</p>', s: 'draft', d: '', savedAt: '08:0' + i }));

(async () => {
  await sleep(180);

  /* ---- 1 · Kết nối Worker giả & mở tab Chương ---- */
  setVal('gate-api', BASE);
  setVal('gate-key', 'SAFETY_KEY_V1');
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
  ok(!!ed0 && ed0.getAttribute('data-book') === SLUG && ed0.getAttribute('data-ch-idx') === '0', 'Mở tab Chương có #editor gắn đúng sách/chương 0');
  ok(KV.books[SLUG].chapters.length === 3, 'KV giả có 3 chương làm nền cho các ca xoá/di chuyển');

  /* ---- 2 · pagehide ghi nháp NGAY + Lưu trả focus/con trỏ về ô soạn ---- */
  $('#editor').insertAdjacentHTML('beforeend', '<p id="phTest">Đoạn gõ vội trước khi đóng tab.</p>');
  $('#editor').dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(/Chưa lưu KV/.test($('#saveNote').textContent), 'Gõ vào ô soạn ⇒ #saveNote báo Chưa lưu KV ngay');
  w.dispatchEvent(new w.Event('pagehide'));
  const draft0 = w.localStorage.getItem(dKey(0));
  ok(!!draft0 && draft0.includes('Đoạn gõ vội trước khi đóng tab.'), 'pagehide ghi nháp cục bộ NGAY, không chờ autosave 550ms');

  placeCaretAtEnd($('#editor'));
  const offBefore = caretOffset();
  click('[data-act="save-chapter"]');
  await tick(8);
  ok(chPuts().length === 1, 'Lưu chương gọi đúng 1 PUT /chapter');
  ok(!w.localStorage.getItem(dKey(0)), 'Lưu KV thành công xoá nháp cục bộ');
  ok(D.activeElement === $('#editor'), 'Sau khi Lưu (redraw) focus trở lại ô soạn, không rơi ra body');
  ok(caretOffset() === offBefore && offBefore >= 0, 'Con trỏ giữ nguyên vị trí chữ sau khi Lưu (' + offBefore + ')');

  /* ---- 3 · Chặn bấm Lưu hai lần khi PUT đang bay ---- */
  let pendingPuts = 0;
  let releasePut = null;
  const slowFetch = (u, o) => {
    const pth = new URL(u, 'https://ssochuz.pages.dev').pathname;
    if ((o && o.method || 'GET') === 'PUT' && /\/chapter$/.test(pth)) {
      pendingPuts += 1;
      return new Promise(res => { releasePut = () => res(resp({ ok: true, index: 0 })); });
    }
    return fakeFetch(u, o);
  };
  w.fetch = slowFetch;
  $('#editor').insertAdjacentHTML('beforeend', '<p>Đấm Lưu hai lần liên tiếp.</p>');
  $('#editor').dispatchEvent(new w.Event('input', { bubbles: true }));
  click('[data-act="save-chapter"]');
  ok($('[data-act="save-chapter"]').disabled === true, 'PUT đang bay ⇒ nút Lưu tự mờ đi ngay');
  click('[data-act="save-chapter"]');
  await sleep(60);
  ok(pendingPuts === 1, 'Bấm Lưu 2 lần khi PUT đang treo ⇒ chỉ 1 PUT thật (đang là ' + pendingPuts + ')');
  ok(!!releasePut, 'PUT thứ nhất thật sự đang treo chờ phản hồi');
  if (releasePut) releasePut();
  releasePut = null;
  await tick(8);
  ok(S().savedAt !== '', 'PUT trả về ⇒ lưu hoàn tất, cờ bận tự nhả');
  w.fetch = (u, o) => fakeFetch(u, o);
  const fakeBefore = chPuts().length;
  click('[data-act="save-chapter"]');
  await tick(6);
  ok(chPuts().length === fakeBefore + 1, 'Sau khi PUT xong, bấm Lưu hoạt động lại bình thường');

  /* ---- 4 · Hẹn giờ thiếu mốc giờ ⇒ cấm PUT, có mốc ⇒ PUT ISO 8601 ---- */
  setVal('chapterStatus', 'scheduled');
  await tick(3);
  const atInp = $('#chapterAt');
  ok(!!atInp, 'Đổi sang Hẹn giờ ⇒ hiện ô "Chương lên sóng lúc"');
  ok(!!(atInp && atInp.value), 'Tự đặt mốc giờ mặc định khi chuyển sang Hẹn giờ');
  if (atInp) { atInp.value = ''; atInp.dispatchEvent(new w.Event('input', { bubbles: true })); }
  await tick(2);
  const putBeforeBlocked = chPuts().length;
  click('[data-act="save-chapter"]');
  await tick(6);
  ok(chPuts().length === putBeforeBlocked, 'Hẹn giờ mà ô giờ bị xoá trống ⇒ KHÔNG có PUT nào');
  ok(/Chương lên sóng lúc/.test($('#toasts').textContent), 'Báo lỗi rõ về mốc "Chương lên sóng lúc"');
  ok(KV.books[SLUG].chapters[0].status === 'published', 'KV không bị ghi trạng thái scheduled treo');
  setVal('chapterAt', '2027-12-24T20:30');
  click('[data-act="save-chapter"]');
  await tick(6);
  ok(chPuts().length === putBeforeBlocked + 1, 'Có mốc giờ hợp lệ ⇒ PUT đi');
  const lastPut = chPuts().pop();
  ok(lastPut && lastPut.body.chapter.at === new Date('2027-12-24T20:30').toISOString(), 'at lưu dạng ISO 8601 chuẩn');
  ok(KV.books[SLUG].chapters[0].status === 'scheduled', 'KV nhận đúng status=scheduled khi có mốc giờ');

  /* ---- 5 · Xoá chương ⇒ nháp lùi theo index ---- */
  putDraft(0, 'Nháp A');
  putDraft(1, 'Nháp B');
  putDraft(2, 'Nháp C');
  click('[data-act="chapter-delete"][data-idx="0"]');
  await tick(3);
  confirmStrong('XOÁ');
  await tick(8);
  ok(KV.books[SLUG].chapters.length === 2, 'Xoá chương 0 ⇒ KV còn 2 chương');
  ok(!w.localStorage.getItem(dKey(2)), 'Nháp index 2 biến mất (danh sách không còn chương 3)');
  ok((w.localStorage.getItem(dKey(0)) || '').includes('Nháp B'), 'Nháp của chương 1 lùi xuống index 0 theo chương');
  ok((w.localStorage.getItem(dKey(1)) || '').includes('Nháp C'), 'Nháp của chương 2 lùi xuống index 1 theo chương');

  /* ---- 6 · Di chuyển chương ⇒ hai khoá nháp đổi chỗ ---- */
  putDraft(0, 'Nháp A');
  putDraft(1, 'Nháp B');
  click('[data-act="chapter-move"][data-dir="1"][data-idx="0"]');
  await tick(8);
  ok(KV.books[SLUG].chapters[0].t === 'Chương 3 · Kết thúc', 'Di chuyển 0→1 đổi thứ tự thật trên KV');
  ok((w.localStorage.getItem(dKey(0)) || '').includes('Nháp B'), 'Nháp đổi chỗ theo chương (nháp B về index 0)');
  ok((w.localStorage.getItem(dKey(1)) || '').includes('Nháp A'), 'Nháp đổi chỗ theo chương (nháp A lên index 1)');

  /* ---- 7 · Alt+↑/↓ đổi thứ tự bằng bàn phím khi đứng trong danh sách ---- */
  const row0 = D.querySelector('#chapterListBody [data-act="chapter-select"][data-idx="0"]');
  ok(!!row0, 'Danh sách có nút chương ở index 0');
  if (row0) {
    row0.focus();
    /* Giữ phím (repeat) không được nhân bản lệnh — mỗi lần bấm là 1 PUT KV */
    const evRep = new w.KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, repeat: true, bubbles: true, cancelable: true });
    row0.dispatchEvent(evRep);
    await tick(3);
    ok(KV.books[SLUG].chapters[0].t === 'Chương 3 · Kết thúc', 'Giữ phím Alt+↓ (repeat) KHÔNG nhân bản lệnh di chuyển');
    const ev = new w.KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true });
    row0.dispatchEvent(ev);
    await tick(8);
    ok(ev.defaultPrevented, 'Alt+↓ bị chặn mặc định (không cuộn trang/navigate lầm)');
    ok(KV.books[SLUG].chapters[0].t === 'Chương 2 · Gặp gỡ', 'Alt+↓ thật sự đổi thứ tự chương trên KV');
    ok((w.localStorage.getItem(dKey(0)) || '').includes('Nháp A'), 'Nháp vẫn đi theo chương sau khi đổi thứ tự bằng phím');
  }

  /* ---- 8 · Lọc chương: chỉ dựng danh sách, giữ nguyên #editor + focus ---- */
  const edNode = $('#editor');
  ok(!!edNode, 'Còn #editor trước khi bấm lọc');
  if (edNode) edNode.focus();
  const chipDraft = D.querySelector('[data-act="chapter-filter"][data-f="draft"]');
  ok(!!chipDraft, 'Có chip lọc "Nháp"');
  if (chipDraft) chipDraft.click();
  await tick(3);
  ok($('#editor') === edNode, 'Bấm lọc KHÔNG dựng lại cả trang — #editor giữ nguyên node đang gõ dở');
  ok(D.activeElement === $('#editor'), 'Focus vẫn nằm trong ô soạn sau khi lọc');
  ok(D.querySelectorAll('#chapterListBody .list-item.ch').length === 0, 'Lọc "Nháp": 0 chương khớp (cả 2 đều đã xuất bản)');
  const chipAll = D.querySelector('[data-act="chapter-filter"][data-f="all"]');
  if (chipAll) chipAll.click();
  await tick(3);
  ok(D.querySelectorAll('#chapterListBody .list-item.ch').length === 2, 'Bấm "Tất cả" trả lại đúng 2 chương');
  ok(/2 chương/.test(($('#chapterListCount') || {}).textContent || ''), 'Bộ đếm chương cập nhật theo lọc');

  /* ---- 9 · Enter ở ô Tên chương ⇒ vào soạn; chuyển tab lúc gõ dở không mất chữ ---- */
  const tInp = $('#chapterTitle');
  ok(!!tInp, 'Có ô Tên chương');
  if (tInp) {
    tInp.focus();
    const evEnter = new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    tInp.dispatchEvent(evEnter);
    ok(evEnter.defaultPrevented, 'Enter ở ô Tên chương bị chặn mặc định');
    ok(D.activeElement === $('#editor'), 'Enter ở ô Tên chương đưa focus thẳng vào vùng soạn');
  }
  $('#editor').insertAdjacentHTML('beforeend', '<p id="tabSwitchTest">Gõ dở rồi chuyển tab.</p>');
  $('#editor').dispatchEvent(new w.Event('input', { bubbles: true }));
  const idxSw = S().activeChapter;
  S().route = 'thu-vien';
  w.render();
  ok(!$('#editor'), 'Đã chuyển sang tab Thư viện (không còn #editor)');
  const swDraft = w.localStorage.getItem(dKey(idxSw));
  ok(!!swDraft && swDraft.includes('Gõ dở rồi chuyển tab.'), 'Chuyển tab trong lúc gõ dở ⇒ nháp được ghi NGAY, không chờ autosave 550ms');
  S().route = 'chuong';
  w.render();
  ok(!!$('#editor') && $('#editor').textContent.includes('Gõ dở rồi chuyển tab.'), 'Quay lại tab Chương vẫn thấy nguyên đoạn vừa gõ');

  /* ---- 10 · Thêm chương khi đang lọc ⇒ tự bỏ lọc để thấy chương mới ---- */
  click('[data-act="chapter-filter"][data-f="published"]');
  await tick(3);
  ok(S().chapterFilter === 'published', 'Đang lọc "Đã xuất bản"');
  const rowsPub = D.querySelectorAll('#chapterListBody .list-item.ch').length;
  ok(rowsPub >= 1, 'Lọc "Đã xuất bản" còn ít nhất 1 chương');
  click('[data-act="chapter-add"]');
  await tick(10);
  ok(S().chapterFilter === 'all', 'Thêm chương tự bỏ lọc để thấy ngay chương mới');
  ok(D.querySelectorAll('#chapterListBody .list-item.ch').length === rowsPub + 1, 'Danh sách hiển thị đủ chương vừa thêm');

  /* ---- 11 · "Nạp lại từ KV" thật sự đọc lại KV (không chỉ chép từ RAM) ---- */
  click('[data-act="save-chapter"]');
  await tick(10);
  const activeB = S().activeChapter;
  ok(!w.localStorage.getItem(dKey(activeB)), 'Lưu xong ⇒ nháp của chương đang mở được xoá');
  const getsBefore = calls.filter(c => c.method === 'GET' && c.p === '/api/book/' + SLUG).length;
  click('[data-act="restore-draft"]');
  await tick(12);
  const getsAfter = calls.filter(c => c.method === 'GET' && c.p === '/api/book/' + SLUG).length;
  ok(getsAfter === getsBefore + 1, 'Bấm "Nạp lại từ KV" ⇒ đọc lại đúng 1 GET /api/book (' + getsBefore + '→' + getsAfter + ')');
  ok(/Đã nạp lại bản trên KV/.test($('#toasts').textContent), 'Thông báo đã nạp lại bản trên KV');
  ok(!!$('#editor'), 'Vẫn dựng lại khung soạn sau khi nạp');
  ok(S().activeChapter === activeB, 'Vẫn ở đúng chương đang mở, không nhảy về chương 1');

  /* ---- 12 · Chèn liên kết vào chữ đang chọn ---- */
  const ed12 = $('#editor');
  ed12.innerHTML = '<p id="lnkTarget">Đoạn có liên kết</p>';
  ed12.dispatchEvent(new w.Event('input', { bubbles: true }));
  const rngL = D.createRange();
  rngL.selectNodeContents($('#lnkTarget'));
  const selL = w.getSelection();
  selL.removeAllRanges(); selL.addRange(rngL);
  $('#lnkTarget').dispatchEvent(new w.Event('mouseup', { bubbles: true }));
  const origP = w.prompt;
  w.prompt = function () { return 'https://truyen.example/chuong-1'; };
  click('[data-act="link-editor"]');
  await tick(3);
  w.prompt = origP;
  ok(!!ed12.querySelector('a[href="https://truyen.example/chuong-1"]'), 'Bấm Chèn liên kết ⇒ chữ đang chọn thành <a> đúng URL');
  ok(!!ed12.querySelector('a') && ed12.querySelector('a').textContent.indexOf('Đoạn có liên kết') === 0, 'Liên kết bọc đúng chữ đang chọn, không mất chữ');
  ok(/Chưa lưu KV/.test($('#saveNote').textContent), 'Chèn liên kết ⇒ báo Chưa lưu KV');
  w.prompt = function () { return 'javascript:alert(1)'; };
  click('[data-act="link-editor"]');
  await tick(3);
  w.prompt = origP;
  ok(!ed12.querySelector('a[href^="javascript"]'), 'Chặn javascript: — không chèn link rác');
  ok(/http/.test($('#toasts').textContent), 'Báo lỗi rõ khi dán link không phải http(s)');

  /* ---- 12b · Gỡ liên kết ---- */
  const lnk12 = ed12.querySelector('a[href="https://truyen.example/chuong-1"]');
  ok(!!lnk12, 'Vẫn còn liên kết vừa chèn để thử gỡ');
  if (lnk12) {
    const rngU = D.createRange();
    rngU.selectNodeContents(lnk12);
    const selU = w.getSelection();
    selU.removeAllRanges(); selU.addRange(rngU);
    lnk12.dispatchEvent(new w.Event('mouseup', { bubbles: true }));
    await tick(2);
    ok($('[data-act="unlink-editor"]').disabled === false, 'Chọn trong liên kết ⇒ nút Gỡ liên kết bật');
    click('[data-act="unlink-editor"]');
    await tick(2);
    ok(!ed12.querySelector('a[href="https://truyen.example/chuong-1"]'), 'Bấm Gỡ ⇒ liên kết biến mất');
    ok(ed12.textContent.indexOf('Đoạn có liên kết') >= 0, 'Chữ vẫn còn nguyên sau khi gỡ link');
  }

  /* ---- 13 · Chèn ảnh từ link ngoài (xem trước trước khi chèn) ---- */
  w.prompt = function () { return 'https://cdn.example/anh-chuong.png'; };
  click('[data-act="insert-image-url"]');
  await tick(3);
  w.prompt = origP;
  ok(!!$('#imgPrevTitle'), 'Dán link ảnh ⇒ mở thẻ XEM TRƯỚC trước khi chèn');
  ok(!!$('.modal img[src="https://cdn.example/anh-chuong.png"]'), 'Thẻ xem trước hiện đúng ảnh');
  ok(!ed12.querySelector('img[src="https://cdn.example/anh-chuong.png"]'), 'Ảnh CHƯA vào trình soạn khi còn ở khung xem trước');
  click('[data-act="img-preview-ok"]');
  await tick(3);
  /* closeModal() của mockup gọi render() toàn trang ⇒ #editor là node MỚI,
     phải query lại thay vì giữ tham chiếu cũ */
  const ed13 = $('#editor');
  ok(!!ed13 && !!ed13.querySelector('img[src="https://cdn.example/anh-chuong.png"]'), 'Bấm "Chèn ảnh" ⇒ ảnh thật vào trình soạn');
  ok(!$('#imgPrevTitle'), 'Khung xem trước đóng sau khi chèn');
  w.prompt = function () { return 'ftp://sai-protocol'; };
  click('[data-act="insert-image-url"]');
  await tick(3);
  w.prompt = origP;
  ok(!!ed13 && ed13.querySelectorAll('img').length === 1, 'Link không phải http(s) ⇒ không chèn img rác');
  ok(!$('#imgPrevTitle'), 'Link rác ⇒ không mở khung xem trước');

  /* ---- 14 · Tìm trong bài: Enter = match kế, Shift+Enter = match trước ---- */
  const ed14 = $('#editor');   /* node tươi — đừng dùng tham chiếu từ section trước */
  ed14.innerHTML = '<p>Tìm chữ abc trong bài. Có abc lần hai.</p>';
  ed14.dispatchEvent(new w.Event('input', { bubbles: true }));
  const fi = $('#chapterFind');
  ok(!!fi, 'Có ô "Tìm trong bài" trên thanh công cụ');
  click('[data-act="find-toggle"]');
  ok(!$('#findBar').hidden, 'Bấm kính lúp 🔍 ⇒ mở thanh tìm/thay thế');
  fi.value = 'abc';
  fi.dispatchEvent(new w.Event('input', { bubbles: true }));
  await tick(2);
  ok(String(w.getSelection()) === 'abc', 'Gõ vào ô tìm ⇒ tự tô sáng match đầu ([' + String(w.getSelection()) + '])');
  fi.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await tick(2);
  ok($('#chapterFindCount').textContent === '2/2', 'Enter ⇒ nhảy match thứ hai, nhãn "2/2"');
  fi.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }));
  await tick(2);
  ok($('#chapterFindCount').textContent === '1/2', 'Shift+Enter ⇒ lùi về match thứ nhất');
  ok(String(w.getSelection()) === 'abc', 'Vẫn chọn đúng chữ tìm sau khi lùi');
  $('#chapterReplace').value = 'xyz';
  click('[data-act="find-replace"]');
  await tick(2);
  ok($('#editor').textContent.indexOf('Tìm chữ xyz') >= 0, 'Bấm Thay ⇒ chỗ đang chọn được đổi thành chữ thay');
  ok($('#chapterFindCount').textContent === '1/1', 'Còn 1/1 chỗ khớp sau khi thay');

  /* ---- 15 · Lỗi 403 khi tải bộ ⇒ thẻ lỗi TRÊN TRANG + nút Thử lại ---- */
  w.fetch = function (u, o) {
    const pth = new URL(u, 'https://ssochuz.pages.dev').pathname;
    if ((o && o.method || 'GET') === 'GET' && pth === '/api/book/' + SLUG) return Promise.resolve(resp(null, 403));
    return fakeFetch(u, o);
  };
  w.selectBook(SLUG);
  await tick(8);
  const errCard = $('#chapterLoadError');
  ok(!!errCard, '403 khi tải bộ ⇒ hiện thẻ lỗi ngay trên trang (không chỉ hộp thoại)');
  ok(!!errCard && /từ chối quyền đọc/.test(errCard.textContent), 'Thẻ lỗi nói rõ bị từ chối quyền đọc (403)');
  ok(!!errCard && !!errCard.querySelector('[data-act="retry-chapter"]'), 'Thẻ lỗi có nút Thử lại');
  w.fetch = function (u, o) { return fakeFetch(u, o); };
  click('#chapterLoadError [data-act="retry-chapter"]');
  await tick(12);
  ok(!$('#chapterLoadError'), 'Mạng ổn lại ⇒ bấm Thử lại, thẻ lỗi biến mất');
  ok(!!$('#editor'), 'Trình soạn quay lại sau khi tải lại thành công');

  /* ---- 16 · Menu "Chèn" (2 món ảnh) + nút Ngăn cách đứng riêng ---- */
  ok(!!$('#insertMenu') && $('#insertMenu').hidden, 'Menu "Chèn" ẩn ban đầu');
  click('[data-act="toggle-insert-menu"]');
  ok(!$('#insertMenu').hidden, 'Bấm "Chèn" ⇒ menu mở');
  ok(!!$('#insertMenu [data-act="insert-image"]') && !!$('#insertMenu [data-act="insert-image-url"]') && !$('#insertMenu [data-act="insert-separator"]'), 'Menu còn đúng 2 món ảnh; Ngăn cách đã ra ngoài');
  ok(!!$('.ed-toolbar [data-act="insert-separator"]'), 'Nút "Ngăn cách" đứng riêng trên thanh công cụ để bấm dễ');
  /* Bấm "Ảnh từ máy" ⇒ input file phải nhận đúng 1 click. Hồi nào lỗi
     ReferenceError ($ chưa định nghĩa) bị fail() nuốt thành toast nên test
     thường không bắt — check cả hai đầu ra. */
  const imgInp16 = $('[data-role="chapter-image"]');
  ok(!!imgInp16, 'Có input file ẩn [data-role="chapter-image"]');
  let imgClicks16 = 0;
  if (imgInp16) imgInp16.addEventListener('click', function () { imgClicks16++; });
  click('#insertMenu [data-act="insert-image"]');
  await tick(2);
  ok(imgClicks16 === 1, 'Món "Ảnh từ máy" bấm ⇒ input file nhận đúng 1 click');
  ok($('#insertMenu').hidden, 'Chọn món ⇒ menu tự đóng');
  ok(!/ReferenceError|is not defined/.test($('#toasts').textContent), 'Không toast lỗi reference khi bấm "Ảnh từ máy"');
  click('.ed-toolbar [data-act="insert-separator"]');
  await tick(2);
  ok(!!$('#editor .ch-sep'), 'Nút "Ngăn cách" chèn được như thường');

  /* ---- 17 · Số từ mỗi chương + dòng chú thích thu gọn ---- */
  ok(/\d[\d.]*\s*từ/.test($('#chapterListBody').textContent), 'Danh sách chương hiện số từ của từng chương');
  ok(!!$('#noteExtra') && $('#noteExtra').hidden, 'Dòng chú thích thu gọn — không còn "tường chữ"');
  click('[data-act="toggle-note"]');
  ok(!!$('#noteExtra') && !$('#noteExtra').hidden, 'Bấm "Thêm" ⇒ hiện đủ mẹo gõ');
  ok($('#noteToggle').getAttribute('aria-expanded') === 'true', 'Nút mở rộng đánh dấu aria-expanded');

  /* ---- 18 · Kéo-thả hàng để đổi thứ tự ---- */
  const rows18 = $$('#chapterListBody .list-item.ch[data-drag-idx]');
  ok(rows18.length >= 3, 'Hàng chương gắn cờ kéo-thả (draggable)');
  const before18 = KV.books[SLUG].chapters.map(c => c.t);
  const evDs = new w.Event('dragstart', { bubbles: true });
  evDs.dataTransfer = { effectAllowed: '', dropEffect: '', setData: function () {}, getData: function () { return '0'; } };
  rows18[0].dispatchEvent(evDs);
  const evDo = new w.Event('dragover', { bubbles: true, cancelable: true });
  evDo.dataTransfer = { dropEffect: '' };
  rows18[2].dispatchEvent(evDo);
  const evDp = new w.Event('drop', { bubbles: true, cancelable: true });
  evDp.dataTransfer = {};
  const puts18 = chPuts().length;
  rows18[2].dispatchEvent(evDp);
  await tick(8);
  const after18 = KV.books[SLUG].chapters.map(c => c.t);
  ok(after18.length === before18.length, 'Kéo-thả không làm mất chương nào');
  ok(after18[0] === before18[1] && after18[1] === before18[2] && after18[2] === before18[0], 'Chương đầu kéo xuống cuối danh sách trên KV (2→3→1)');

  /* ---- 19 · Nhân bản chương ---- */
  const cnt19 = S().chapters.length;
  const kvCnt19 = KV.books[SLUG].chapters.length;
  click('[data-act="chapter-dup"]');
  await tick(15);
  ok(S().chapters.length === cnt19 + 1, 'Nhân bản ⇒ danh sách thêm 1 chương');
  ok(KV.books[SLUG].chapters.length === kvCnt19 + 1, 'KV cũng thêm 1 chương');
  const dupT = S().chapters[S().activeChapter].t;
  ok(/\(bản sao\)$/.test(dupT), 'Chương đang mở là bản sao "' + dupT + '"');
  ok(S().chapters[S().activeChapter].s === 'draft', 'Bản sao ở trạng thái Nháp');
  ok(/\(bản sao\)$/.test(KV.books[SLUG].chapters[S().activeChapter].t), 'Bản sao nằm đúng vị trí trên KV');

  /* ---- 20 · Bỏ nháp (chặn khi dở, xác nhận mạnh khi sạch) ---- */
  const act20 = S().activeChapter;
  putDraft(act20, 'Nháp bỏ được');
  w.render();   /* dựng lại để nút "Bỏ nháp" sinh ra (nút chỉ hiện khi có nháp) */
  $('#editor').insertAdjacentHTML('beforeend', '<p>Chỉnh sửa chưa lưu.</p>');
  $('#editor').dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(/Chưa lưu KV/.test($('#saveNote').textContent), 'Đang có chỉnh sửa chưa lưu');
  click('[data-act="drop-draft"]');
  await tick(2);
  ok(!$('#confirmPhrase'), 'Dở chưa lưu ⇒ Bỏ nháp bị chặn, không mở hộp xác nhận');
  ok(/Lưu chương trước/.test($('#toasts').textContent), 'Báo rõ phải Lưu trước khi bỏ nháp');
  click('[data-act="save-chapter"]');
  await tick(10);
  putDraft(act20, 'Nháp bỏ được');
  w.render();
  ok(!!$('[data-act="drop-draft"]'), 'Có nháp ⇒ nút "Bỏ nháp" xuất hiện');
  click('[data-act="drop-draft"]');
  await tick(2);
  ok(!!$('#confirmPhrase'), 'Bỏ nháp có hỏi xác nhận mạnh');
  confirmStrong('BỎ NHÁP');
  await tick(4);
  ok(!w.localStorage.getItem(dKey(act20)), 'Nháp cục bộ bị xoá');
  ok(/Đã bỏ nháp/.test($('#toasts').textContent), 'Báo đã bỏ nháp');

  /* ---- 21 · Ctrl/Cmd+Enter = Xuất bản ngay ---- */
  const puts21 = chPuts().length;
  const ev21 = new w.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true });
  $('#editor').dispatchEvent(ev21);
  await tick(10);
  ok(ev21.defaultPrevented, 'Ctrl+Enter bị chặn mặc định (không xuống dòng oan)');
  ok(chPuts().length === puts21 + 1, 'Ctrl+Enter ⇒ PUT lưu chương');
  const last21 = chPuts()[chPuts().length - 1];
  ok(last21 && last21.body.chapter.status === 'published', 'PUT mang status=published (xuất bản ngay)');

  /* ---- 22 · Thả tệp ảnh vào ô soạn (lối phụ của nút tải ảnh) ---- */
  const file22 = new w.File(['nội dung ảnh nhỏ'], 'anh-tha.png', { type: 'image/png' });
  const ev22go = new w.Event('dragover', { bubbles: true, cancelable: true });
  ev22go.dataTransfer = { types: ['Files'], files: [file22], dropEffect: '' };
  $('#editor').dispatchEvent(ev22go);
  ok(ev22go.defaultPrevented, 'Ảnh thả lên ô soạn ⇒ chặn mặc định để nhận tệp');
  const ev22d = new w.Event('drop', { bubbles: true, cancelable: true });
  ev22d.dataTransfer = { types: ['Files'], files: [file22] };
  $('#editor').dispatchEvent(ev22d);
  await tick(10);
  ok(/Đang tối ưu và tải ảnh lên Worker/.test($('#toasts').textContent), 'Tệp ảnh được nhận và đưa vào luồng tải ảnh');
  const src22 = $('#editor img') ? $('#editor img').getAttribute('src') : '';
  ok(/\/api\/img\/drop-1$/.test(src22), 'Ảnh thả vào được chèn vào ô soạn (src=' + src22 + ')');

  ok(jsErrors.length === 0, '0 lỗi runtime JS trong suốt bài kiểm thử: ' + jsErrors.join(' | '));

  const out = { assertions, errors0: bad };
  console.log(JSON.stringify(out, null, 1));
  process.exit(bad.length ? 1 : 0);
})();

/* ============================================================================
   t_admin_lock_hint.js · ADMIN THẬT: GỢI Ý MẬT MÃ + LƯỢT NHẬP SAI CỦA BỘ KHÓA
   ---------------------------------------------------------------------------
   Lỗ hổng từng có: 1.23.0 thêm gợi ý khi quên mật mã (#5) + đếm lần sai theo
   bộ, nhưng phần quản trị chỉ được viết vào src/admin (bundle Preact admin.js
   DI SẢN) trong khi trang /admin thật là admin.html + admin-real.js. Hệ quả:
   tác giả KHÔNG có ô nào để đặt gợi ý — độc giả bấm "Quên mật mã?" mãi không
   thấy gì; và không xem được lượt sai. Bài này chứng minh trên admin.html + 
   admin-real.js thật (Worker giả):
     · thẻ "Khóa mật mã" có ô #eb-hint (maxlength 120), khởi đúng gợi ý đang
       lưu trên KV (GET /api/book bản trọn) — không phải từ registry;
     · Đặt / đổi mật mã gửi {slug, password, hint} — gợi ý lưu kèm;
     · "Lưu gợi ý" (chỉ hiện khi đang khóa) gửi {slug, hint} KHÔNG có trường
       password — gửi password rỗng sẽ là BỎ KHÓA;
     · bộ chưa khóa: không có 2 nút trên, và gọi trực tiếp cũng không POST;
     · "Lượt nhập sai 15 phút qua" hỏi /api/admin/lockfail rồi báo n/limit;
     · Bỏ khóa vẫn gửi {slug, password:''} và sau đó ô gợi ý rỗng + hết nút.
   Chạy: node tests/t_admin_lock_hint.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const bad = [];
const ok = (cond, msg) => { if (!cond) bad.push(msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const registry = JSON.parse(R('data/registry.json'));
const TARGET = 'bake-love-feelings';
const OTHER = (registry.lib.find(m => m.slug !== TARGET) || {}).slug || 'chain';
const OLD_HINT = 'gợi ý cũ từ KV';
const NEW_HINT = 'tên nhân vật chính';
const NEW_HINT_2 = 'tên nhân vật chính, viết thường';

const KV = {
  registry: JSON.parse(JSON.stringify(registry)),
  books: {
    [TARGET]: Object.assign(JSON.parse(R('data/book/' + TARGET + '.json')), {
      lock: { salt: [1, 2, 3, 4], hash: [5, 6, 7, 8], set: '2026-12-01T00:00:00.000Z', hint: OLD_HINT }
    }),
    [OTHER]: Object.assign(JSON.parse(R('data/book/' + OTHER + '.json')), {})
  },
  lockfail: [{ slug: TARGET, n: 3 }],
  log: []
};
/* cờ lock của registry: chỉ TARGET đang khóa */
KV.registry.lib.forEach(m => { m.lock = m.slug === TARGET; });

const calls = [];
function resp(data, status = 200) {
  return {
    ok: status >= 200 && status < 300, status,
    headers: { get: n => (n.toLowerCase() === 'content-type' ? 'application/json' : '') },
    json: async () => data, text: async () => JSON.stringify(data)
  };
}
function fakeFetch(url, opts) {
  opts = opts || {};
  const u = new URL(url, 'https://ssochuz.pages.dev');
  const p = u.pathname, method = opts.method || 'GET';
  const body = opts.body ? JSON.parse(opts.body) : null;
  calls.push({ p, method, body });
  const send = (d, st) => Promise.resolve(resp(d, st));
  if (p === '/api/health') return send({ ok: true });
  if (p === '/api/whoami') return (opts.headers || {})['x-admin-key'] ? send({ ok: true, role: 'super_admin' }) : send({ ok: false, error: 'thiếu key' }, 401);
  if (p === '/api/registry') {
    if (method === 'PUT') { KV.registry = JSON.parse(JSON.stringify(body)); return send({ ok: true }); }
    return send(KV.registry);
  }
  let m = p.match(/^\/api\/book\/([^/]+)\/chapter$/);
  if (m) { const slug = decodeURIComponent(m[1]); const b = KV.books[slug] || { title: slug, slug, chapters: [] }; KV.books[slug] = b; if (!Array.isArray(b.chapters)) b.chapters = []; return send({ ok: true }); }
  m = p.match(/^\/api\/book\/([^/]+)$/);
  if (m) {
    const slug = decodeURIComponent(m[1]);
    if (method === 'PUT') { KV.books[slug] = body; return send({ ok: true }); }
    if (method === 'DELETE') { delete KV.books[slug]; return send({ ok: true, deleted: slug }); }
    return KV.books[slug] ? send(KV.books[slug]) : send({ ok: false, error: 'chưa có book' }, 404);
  }
  if (p === '/api/lock/set' && method === 'POST') {
    /* đúng hợp đồng Worker 1.23.0 (tests/t_lock.mjs): thiếu password + có hint
       + đang khóa = chỉ sửa gợi ý; password rỗng = bỏ khóa. */
    const b = KV.books[body.slug] || (KV.books[body.slug] = { title: body.slug, slug: body.slug, chapters: [] });
    if (!Object.prototype.hasOwnProperty.call(body, 'password') && Object.prototype.hasOwnProperty.call(body, 'hint')) {
      if (!b.lock) return send({ ok: false, error: 'bộ chưa khóa' }, 400);
      if (body.hint) b.lock.hint = body.hint; else delete b.lock.hint;
      return send({ ok: true, slug: body.slug, locked: true, hint: b.lock.hint || '' });
    }
    if (!body.password) { delete b.lock; return send({ ok: true, slug: body.slug, locked: false }); }
    b.lock = { salt: [9], hash: [9], set: '2026-12-01T01:00:00.000Z' };
    if (body.hint) b.lock.hint = body.hint;
    return send({ ok: true, slug: body.slug, locked: true });
  }
  if (p === '/api/admin/lockfail') return send({ ok: true, items: KV.lockfail, limit: 40, windowSec: 900 });
  if (p === '/api/admin/kv') return send({ ok: true, writesToday: 3, readsToday: 10, keys: 10, bytes: 1000, groups: [] });
  if (p === '/api/admin/log') return send({ ok: true, items: KV.log });
  if (p === '/api/admin/stats') return send({ ok: true, items: {}, days: [] });
  if (p === '/api/admin/voters') return send({ ok: true, book: { count: 0, voters: [] } });
  if (/^\/api\/(recount|sync|import|stats\/refresh|admin\/migrate-overflow)/.test(p)) return send({ ok: true });
  return send({ ok: false, error: 'endpoint giả chưa có: ' + p }, 404);
}

const rawHtml = R('admin.html');
const html = rawHtml.replace(/<script src="\/admin-real\.js[^"]*"><\/script>/, '');
const realJs = R('admin-real.js');
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push('jsdomError: ' + ((e && e.message) || e)));
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
const dom = new JSDOM(html, { url: 'https://ssochuz.pages.dev/admin', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc });
const w = dom.window;
w.addEventListener('error', e => errors.push('window.error: ' + ((e && e.message) || e)));
w.fetch = (u, o) => fakeFetch(u, o);
w.URL.createObjectURL = () => 'blob:fake';
w.URL.revokeObjectURL = () => {};
w.scrollTo = () => {};
w.HTMLElement.prototype.scrollIntoView = function () {};
w.eval(realJs);

const $ = s => w.document.querySelector(s);
const S = () => w.CZ_MOCKUP.state;
const click = sel => { const e = $(sel); if (!e) throw new Error('không thấy ' + sel); e.click(); };
function setVal(id, v) {
  const e = w.document.getElementById(id);
  if (!e) throw new Error('không thấy #' + id);
  e.value = v;
  e.dispatchEvent(new w.Event('input', { bubbles: true }));
  e.dispatchEvent(new w.Event('change', { bubbles: true }));
}
async function tick(n = 4) { for (let i = 0; i < n; i++) await sleep(25); }
function nav(id) { S().route = id; w.render(); }
const lockSets = () => calls.filter(c => c.p === '/api/lock/set');
const toastsText = () => Array.from(w.document.querySelectorAll('#toasts .toast')).map(t => t.textContent).join(' | ');
async function confirmStrong() {
  const inp = w.document.querySelector('[data-role="confirm-input"]');
  if (!inp) throw new Error('không mở được hộp xác nhận mạnh');
  inp.value = S().modal.phrase;
  inp.dispatchEvent(new w.Event('input', { bubbles: true }));
  await tick(2);
  const okBtn = w.document.querySelector('[data-act="confirm-ok"]');
  if (okBtn) { okBtn.disabled = false; okBtn.click(); }
  await tick(8);
}

(async () => {
  await sleep(200);
  setVal('gate-api', 'https://ten-worker.workers.dev');
  setVal('gate-key', 'ADMIN_KEY_QA');
  click('[data-act="connect"]');
  await tick(12);
  ok(S().conn === 'online', 'kết nối Worker ⇒ online');

  /* ---- 1 · Bộ đang khóa: ô gợi ý khởi từ KV, 2 nút phụ có mặt ---- */
  nav('sua-bo');
  w.selectBook(TARGET); w.render();
  await tick(6);
  const hintIn = w.document.getElementById('eb-hint');
  ok(!!hintIn, 'thẻ Khóa mật mã có ô #eb-hint');
  ok(hintIn && hintIn.getAttribute('maxlength') === '120', '#eb-hint giới hạn maxlength=120 (thấy ' + (hintIn && hintIn.getAttribute('maxlength')) + ')');
  ok(hintIn && hintIn.value === OLD_HINT, '#eb-hint khởi đúng gợi ý trên KV: “' + OLD_HINT + '” (thấy “' + (hintIn && hintIn.value) + '”)');
  ok(!!$('[data-act="save-lock-hint"]'), 'bộ đang khóa có nút Lưu gợi ý');
  ok(!!$('[data-act="lock-fail"]'), 'bộ đang khóa có nút Lượt nhập sai 15 phút qua');

  /* ---- 2 · Đặt / đổi mật mã gửi kèm gợi ý ---- */
  setVal('eb-pass', 'matma-test-123');
  setVal('eb-pass2', 'matma-test-123');
  setVal('eb-hint', NEW_HINT);
  const mark1 = lockSets().length;
  click('[data-act="set-lock"][data-value="1"]');
  await tick(2);
  const desc = w.document.querySelector('.modal-scrim .modal-desc, .modal-scrim [data-role="modal-desc"]');
  ok(!desc || desc.textContent.indexOf(NEW_HINT) >= 0 || w.document.querySelector('.modal-scrim').textContent.indexOf(NEW_HINT) >= 0,
    'hộp xác nhận nhắc lại gợi ý sẽ lưu');
  await confirmStrong();
  const ls1 = lockSets().slice(mark1);
  ok(ls1.length === 1, 'Đặt / đổi mật mã ⇒ đúng 1 POST /api/lock/set (thấy ' + ls1.length + ')');
  const b1 = ls1[0] ? ls1[0].body : {};
  ok(b1.slug === TARGET && b1.password === 'matma-test-123' && b1.hint === NEW_HINT,
    'body Đặt / đổi = {slug, password, hint} (thấy ' + JSON.stringify(b1) + ')');
  await tick(2);
  const hintAfter = w.document.getElementById('eb-hint');
  ok(hintAfter && hintAfter.value === NEW_HINT, 'sau khi đặt, ô gợi ý vẫn giữ giá trị vừa lưu');

  /* ---- 3 · Lưu gợi ý riêng: KHÔNG có trường password ---- */
  setVal('eb-hint', NEW_HINT_2);
  const mark2 = lockSets().length;
  click('[data-act="save-lock-hint"]');
  await tick(6);
  const ls2 = lockSets().slice(mark2);
  ok(ls2.length === 1, 'Lưu gợi ý ⇒ đúng 1 POST /api/lock/set (thấy ' + ls2.length + ')');
  const b2 = ls2[0] ? ls2[0].body : {};
  ok(b2.slug === TARGET && b2.hint === NEW_HINT_2 && !Object.prototype.hasOwnProperty.call(b2, 'password'),
    'body Lưu gợi ý = {slug, hint}, KHÔNG có password (thấy ' + JSON.stringify(b2) + ')');
  ok(KV.books[TARGET].lock && KV.books[TARGET].lock.hint === NEW_HINT_2 && KV.books[TARGET].lock.salt,
    'giả Worker: gợi ý đổi nhưng mật mã (salt) giữ nguyên');
  ok(toastsText().indexOf('Đã lưu gợi ý mật mã') >= 0, 'toast “Đã lưu gợi ý mật mã” (thấy: ' + toastsText() + ')');

  /* ---- 4 · Lượt nhập sai ---- */
  const markF = calls.filter(c => c.p === '/api/admin/lockfail').length;
  click('[data-act="lock-fail"]');
  await tick(6);
  ok(calls.filter(c => c.p === '/api/admin/lockfail').length === markF + 1, 'nút Lượt nhập sai ⇒ GET /api/admin/lockfail');
  ok(toastsText().indexOf('3/40') >= 0 && toastsText().indexOf('15 phút') >= 0, 'toast báo “3/40 lần nhập sai trong 15 phút qua” (thấy: ' + toastsText() + ')');

  /* ---- 5 · Bộ chưa khóa: không nút phụ, gọi thẳng cũng không POST ---- */
  w.selectBook(OTHER); w.render();
  await tick(6);
  ok(!$('[data-act="save-lock-hint"]') && !$('[data-act="lock-fail"]'), 'bộ chưa khóa không có nút Lưu gợi ý / Lượt nhập sai');
  const otherHint = w.document.getElementById('eb-hint');
  ok(!!otherHint && otherHint.value === '', 'ô gợi ý của bộ chưa khóa rỗng, không dây sang gợi ý bộ khác (thấy “' + (otherHint && otherHint.value) + '”)');
  const mark3 = lockSets().length;
  w.saveLockHint();
  await tick(4);
  ok(lockSets().length === mark3, 'bộ chưa khóa: saveLockHint() không POST /api/lock/set (tránh Worker hiểu là bỏ khóa)');
  ok(toastsText().indexOf('chưa khóa') >= 0, 'toast giải thích “chưa khóa” (thấy: ' + toastsText() + ')');
  /* công tắc “Đang khóa bộ này” bật khi chưa gõ mật mã ⇒ không POST, và sau toast
     công tắc trả về TẮT (vẽ lại theo KV) thay vì bật nhấp nháy sai sự thật */
  const sw0 = w.document.querySelector('[data-role="lock-switch"]');
  ok(!!sw0 && !sw0.checked, 'bộ chưa khóa: công tắc đang tắt');
  if (sw0) { sw0.checked = true; sw0.dispatchEvent(new w.Event('change', { bubbles: true })); await tick(3); }
  ok(lockSets().length === mark3, 'bật công tắc mà chưa gõ mật mã ⇒ không POST /api/lock/set');
  ok(toastsText().indexOf('tối thiểu 8 ký tự') >= 0, 'toast bắt gõ mật mã (thấy: ' + toastsText() + ')');
  const sw1 = w.document.querySelector('[data-role="lock-switch"]');
  ok(!!sw1 && !sw1.checked, 'sau toast công tắc trả về TẮT theo trạng thái KV');

  /* ---- 6 · Bỏ khóa: vẫn {slug, password:''}; sau đó ô gợi ý rỗng ---- */
  w.selectBook(TARGET); w.render();
  await tick(6);
  const mark4 = lockSets().length;
  click('[data-act="set-lock"][data-value="0"]');
  await tick(2);
  await confirmStrong();
  const ls4 = lockSets().slice(mark4);
  ok(ls4.length === 1 && ls4[0].body.slug === TARGET && ls4[0].body.password === '' && !Object.prototype.hasOwnProperty.call(ls4[0].body, 'hint'),
    'Bỏ khóa ⇒ {slug, password:\'\'} không kèm hint (thấy ' + JSON.stringify(ls4.map(x => x.body)) + ')');
  ok(!KV.books[TARGET].lock, 'giả Worker: bộ đã bỏ khóa');
  await tick(2);
  ok(!$('[data-act="save-lock-hint"]'), 'sau bỏ khóa hết nút Lưu gợi ý');
  const hintEnd = w.document.getElementById('eb-hint');
  ok(hintEnd && hintEnd.value === '', 'sau bỏ khóa ô gợi ý rỗng (thấy “' + (hintEnd && hintEnd.value) + '”)');

  /* ---- 7 · Đặt khóa lần đầu cho bộ chưa khóa: gợi ý gửi kèm ---- */
  w.selectBook(OTHER); w.render();
  await tick(6);
  setVal('eb-pass', 'matma-khac-456');
  setVal('eb-pass2', 'matma-khac-456');
  setVal('eb-hint', 'màu xe của nam chính');
  const mark5 = lockSets().length;
  click('[data-act="set-lock"][data-value="1"]');
  await tick(2);
  await confirmStrong();
  const ls5 = lockSets().slice(mark5);
  ok(ls5.length === 1 && ls5[0].body.slug === OTHER && ls5[0].body.hint === 'màu xe của nam chính',
    'khóa bộ mới: gợi ý gửi kèm mật mã (thấy ' + JSON.stringify(ls5.map(x => x.body)) + ')');
  ok(!!$('[data-act="save-lock-hint"]'), 'khóa xong có nút Lưu gợi ý');

  ok(errors.length === 0, '0 lỗi JS: ' + errors.join(' | '));

  if (bad.length) {
    console.log(JSON.stringify({ bai: 't_admin_lock_hint.js', loi: bad.length, errors: bad }, null, 2));
    process.exit(1);
  }
  console.log('Đạt: admin thật đặt/sửa gợi ý mật mã đúng hợp đồng Worker, xem được lượt sai, không đụng mật mã khi chỉ sửa gợi ý.');
})().catch(e => {
  console.log(JSON.stringify({ bai: 't_admin_lock_hint.js', loi: [String(e && e.stack || e)], errors: bad }, null, 2));
  process.exit(1);
});

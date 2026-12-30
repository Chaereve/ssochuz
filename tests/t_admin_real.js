/* ============================================================================
   t_admin_real.js · VÒNG 10: /admin = admin.html MỚI, ĐỌC/GHI DỮ LIỆU THẬT
   ----------------------------------------------------------------------------
   Mở ĐÚNG admin.html (bản sinh từ mockup) + admin-real.js trong jsdom, dựng một
   Worker giả có KV trong RAM, rồi bấm thật các nút ghi. Bài này chứng minh:

     · không có ADMIN_KEY ⇒ về màn đăng nhập / chế độ chỉ đọc, không ghi gì;
     · có key ⇒ gọi /api/whoami với x-admin-key, đổ registry + 6 nguồn admin
       vào 14 tab (KHÔNG còn DỮ LIỆU MẪU), khoá chỉ nằm ở sessionStorage;
     · Thêm bộ / đổi slug / Lưu chương / xử lý báo lỗi / xoá bình luận /
       Lưu trang chủ đều phát sinh request ghi thật lên KV;
     · bản mockup tĩnh vẫn là prototype, không nạp admin-real.js, không fetch;
     · không còn tệp/route/link của bản admin sao chép.

   Chạy: node tests/t_admin_real.js   (npm test gọi tự động)
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const bad = [];
const ok = (cond, msg) => { if (!cond) bad.push(msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- Worker giả: KV trong RAM ---------------- */
const registry = JSON.parse(R('data/registry.json'));
/* thể loại (01/12, mục 2.1): registry thật chưa nhập — trồng ở HAI BỘ CUỐI để thử
   gợi ý + chuẩn hoá chữ khi lưu mà không đụng bộ nào bài này ghi/sửa */
(function () {
  /* 10/12/2026 — XOÁ thể loại THẬT trước khi trồng mẫu. KV nay đã phân loại 56/80
     bộ (22 thể loại), nên nếu chỉ trồng thêm thì hàng “Đã dùng trong thư viện”
     có 10 nút thật, “Đã chọn:2” sai (7), và nút “Ngôn tình” không còn ở đúng chỗ
     ⇒ cả cụm §43 đỏ vì dữ liệu sống chứ không vì tính năng hỏng. Bài kiểm phải
     tự dựng thế giới của nó. */
  (registry.lib || []).forEach((b) => { delete b.genre; });
  const n = registry.lib.length;
  registry.lib[n - 1].genre = ['Ngôn tình', 'Học đường'];
  registry.lib[n - 2].genre = 'ngôn tình';
  /* vòng 21: trồng thêm nhóm lệch “học đường” (thường hết, canonical vẫn là
     “Học đường”) và một nhóm “Trinh Thám” (canonical “Trinh Thám”) — mỗi nhóm
     để gộp hàng loạt và gộp lẻ trong 3d+ chạy thật. */
  registry.lib[n - 3].genre = ['học đường'];
  registry.lib[n - 4].genre = ['Trinh Thám'];
  registry.lib[n - 5].genre = ['trinh thám'];
})();
const bookSeed = JSON.parse(R('data/book/bake-love-feelings.json'));
const KV = {
  registry: JSON.parse(JSON.stringify(registry)),
  books: { 'bake-love-feelings': JSON.parse(JSON.stringify(bookSeed)) },
  comments: [
    { id: 'c1', uid: 'u1', name: 'Độc giả A', text: 'Hay quá!', slug: 'bake-love-feelings', ch: 1, createdAt: '2026-11-03T10:00:00Z' },
    { id: 'c2', uid: 'u2', name: 'Spam', text: 'kiếm tiền inbox https://x.test', slug: 'bake-love-feelings', ch: 2, createdAt: '2026-11-03T11:00:00Z' }
  ],
  reports: [
    { id: 'r1', done: false, text: 'Lỗi chương 3', title: 'Chương 3', slug: 'bake-love-feelings', ch: 3, name: 'Bạn đọc B' },
    { id: 'r2', done: true, text: 'Đã xong', title: 'Chương 4', slug: 'bake-love-feelings', ch: 4 },
    { id: 'r3', done: false, text: 'Thiếu chương', title: 'Chương 1', slug: 'lunar-secret', ch: 1, name: 'Bạn đọc C' }
  ],
  log: [{ at: '2026-11-03T12:00:00Z', text: 'sửa bộ bake-love-feelings', who: 'admin-key' }],
  stats: {
    items: {
      'bake-love-feelings': { views: 8420, votes: 1161, voters: 1, viewsDay: 120, votesDay: 8 },
      'lunar-secret': { views: 4210, votes: 640, voters: 1, viewsDay: 80, votesDay: 5 }
    },
    days: Array.from({ length: 14 }, (_, i) => ({ day: '2026-10-' + (20 + i), views: 40 + i * 3, votes: 2 + i }))
  },
  voters: {
    'bake-love-feelings': [{ key: 'g:abc', at: '2026-11-01T10:00:00Z' }],
    'lunar-secret': [{ key: 'g:lunar', at: '2026-11-02T10:00:00Z' }]
  }
};
/* Hội viên (23/12/2026): sổ cái membership giả trong RAM — danh bạ, hạn VIP,
   lịch sử đơn — cho bàn quản gói VIP ngay trong admin. */
const MEMBERS = [
  { uid: 'fb-uid-an', name: 'Trần Văn An', email: 'an@vidu.vn' },
  { uid: 'fb-uid-binh', name: 'Lê Bình', email: 'binh@vidu.vn' },
  { uid: 'fb-uid-chi', name: 'Phạm Chi', email: 'chi@vidu.vn' }
];
const VIPS = { 'fb-uid-an': Date.now() + 10 * 86400000 };
const MEM_ORDERS = {
  'fb-uid-an': [{ orderId: 'ord-qa-1', referenceCode: 'SSOQAZX2', amount: 10000, status: 'paid', createdAt: Date.now() - 86400000, durationDays: 30, settledAt: Date.now() - 86400000 + 60000 }]
};
const calls = [];
/* HỒI QUY CORS: worker/cms.js chỉ cho phép đúng các header này trong preflight.
   Bất kỳ header lạ (vd 'cache-control') làm OPTIONS bị từ chối ⇒ trình duyệt
   báo "Failed to fetch" ngay ở /api/health, màn đăng nhập kẹt "Lỗi kết nối
   Worker". Đọc thẳng từ mã Worker để bài kiểm không bị lỗi thời. */
const allowLine = R('worker/cms.js').match(/'access-control-allow-headers':\s*'([^']+)'/);
const ALLOWED_HEADERS = new Set(String((allowLine && allowLine[1]) || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
const headerViolations = [];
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
  const hdr = opts.headers || {};
  const illegal = Object.keys(hdr).filter(h => !ALLOWED_HEADERS.has(h.toLowerCase()));
  illegal.forEach(h => headerViolations.push(p + ': ' + h));
  /* Giả lập ĐÚNG hành vi trình duyệt: preflight OPTIONS bị Worker từ chối ⇒
     fetch() reject bằng TypeError "Failed to fetch", KHÔNG có response. Với lỗi
     cache-control ở vòng 10, dòng này làm màn đăng nhập kẹt như ảnh owner gửi. */
  if (illegal.length) return Promise.reject(new TypeError('Failed to fetch'));
  calls.push({ p, method, key: hdr['x-admin-key'] || '', headers: Object.keys(hdr), body });
  const send = (d, st) => Promise.resolve(resp(d, st));
  if (p === '/admin-docs') return Promise.resolve({
    ok: true, status: 200,
    headers: { get: () => 'text/html; charset=utf-8' },
    text: async () => '<div class="docs"><h4>QA DOCS SENTINEL</h4></div>'
  });
  if (p === '/api/health') return send({ ok: true });
  if (p === '/api/whoami') return (opts.headers || {})['x-admin-key'] ? send({ ok: true, role: 'super_admin' }) : send({ ok: false, error: 'thiếu key' }, 401);
  if (p === '/api/registry') {
    if (method === 'PUT') { KV.registry = JSON.parse(JSON.stringify(body)); return send({ ok: true }); }
    return send(KV.registry);   /* worker thật trả thẳng object registry */
  }
  let m = p.match(/^\/api\/book\/([^/]+)\/chapter$/);
  if (m) {
    const slug = decodeURIComponent(m[1]);
    const b = KV.books[slug] || { title: slug, slug, chapters: [] };
    KV.books[slug] = b;
    if (!Array.isArray(b.chapters)) b.chapters = [];
    if (body.remove) b.chapters.splice(body.index, 1);
    else if (body.from !== undefined) { const [x] = b.chapters.splice(body.from, 1); b.chapters.splice(body.to, 0, x); }
    else b.chapters[body.index] = body.chapter;
    return send({ ok: true, index: body.index });
  }
  m = p.match(/^\/api\/book\/([^/]+)$/);
  if (m) {
    const slug = decodeURIComponent(m[1]);
    if (method === 'PUT') { KV.books[slug] = body; return send({ ok: true }); }
    if (method === 'DELETE') { delete KV.books[slug]; return send({ ok: true, deleted: slug }); }
    return KV.books[slug] ? send(KV.books[slug]) : send({ ok: false, error: 'chưa có book' }, 404);
  }
  if (p === '/api/admin/comments') return send({ ok: true, comments: KV.comments });
  if (p === '/api/admin/reports') {
    if (method === 'PATCH') { const r = KV.reports.find(x => x.id === body.id); if (r) r.done = body.done; return send({ ok: true }); }
    return send({ ok: true, items: KV.reports });
  }
  if (p === '/api/admin/stats') return send({ ok: true, items: KV.stats.items, days: KV.stats.days });
  if (p === '/api/admin/log') return send({ ok: true, items: KV.log });
  if (p === '/api/admin/kv') return send({ ok: true, writesToday: 137, readsToday: 4021, keys: 82, bytes: 123456, groups: [{ prefix: 'book', keys: 67 }] });
  if (p === '/api/admin/voters') {
    const list = KV.voters[u.searchParams.get('slug')] || [];
    return send({ ok: true, book: { count: list.length, voters: list } });
  }
  /* ----- membership admin (Hội viên): worker thật nhận x-admin-key từ 23/12/2026 ----- */
  if (p.startsWith('/api/membership/admin/')) {
    if (!hdr['x-admin-key']) return send({ error: 'Chỉ quản trị viên.' }, 403);
    if (p === '/api/membership/admin/users') {
      const q = (u.searchParams.get('q') || '').toLowerCase();
      const users = MEMBERS
        .filter(x => !q || (x.name + ' ' + x.email).toLowerCase().includes(q) || x.uid === q)
        .map(x => ({ uid: x.uid, name: x.name, email: x.email, vip: (VIPS[x.uid] || 0) > Date.now(), until: VIPS[x.uid] || 0 }));
      return send({ ok: true, users, total: users.length });
    }
    if (p === '/api/membership/admin/detail') {
      let id = u.searchParams.get('u') || '';
      if (id.includes('@')) {
        const hit = MEMBERS.find(x => x.email === id);
        if (!hit) return send({ error: 'Không tìm thấy bạn đọc này.' }, 404);
        id = hit.uid;
      }
      const until = VIPS[id] || 0;
      return send({ ok: true, uid: id, memberUid: id, until, active: until > Date.now(), orders: MEM_ORDERS[id] || [] });
    }
    if (p === '/api/membership/admin/grant' && method === 'POST') {
      const id = String(body.uid || ''); const days = Number(body.durationDays) || 30;
      VIPS[id] = Math.max(Date.now(), VIPS[id] || 0) + days * 86400000;
      (MEM_ORDERS[id] = MEM_ORDERS[id] || []).unshift({ orderId: 'ord-qa-' + (calls.length), referenceCode: 'SSOQAAB3', amount: 10000, status: 'paid', createdAt: Date.now(), durationDays: days, settledAt: Date.now() });
      return send({ ok: true, until: VIPS[id] });
    }
    if (p === '/api/membership/admin/adjust' && method === 'POST') {
      const id = String(body.uid || ''); const until = body.revoke === true ? Date.now() : Number(body.until);
      VIPS[id] = until;
      return send({ ok: true, until, active: until > Date.now() });
    }
  }
  if (p.startsWith('/api/comments/')) return send({ ok: true });
  /* Ảnh bìa Tạo bộ: PHẢI trả id/url TRƯỚC catch-all (catch-all không có id ⇒
     realCoverUpload tính ra src='/api/img/undefined'). Pattern t_admin_chapter_editor. */
  if (p === '/api/img' && method === 'POST') return send({ ok: true, id: 'imgqa01', url: '/api/img/imgqa01' });
  if (/^\/api\/(admin\/vote-remove|admin\/votes\/reset|recount|sync|import|stats\/refresh|lock\/set|img|admin\/migrate-overflow)/.test(p)) return send({ ok: true, books: 3, covers: 4, images: 2 });
  return send({ ok: false, error: 'endpoint giả chưa có: ' + p }, 404);
}

/* ---------------- nạp đúng admin.html ---------------- */
const rawHtml = R('admin.html');
ok(/<script src="\/admin-real\.js\?v=[a-f0-9]+"><\/script>/.test(rawHtml), 'admin.html nạp admin-real.js kèm ?v= sha1');
ok(!rawHtml.includes('PHASE 1 · NGHIÊN CỨU') && R('admin-docs.html').includes('PHASE 1 · NGHIÊN CỨU'),
  'tài liệu bàn giao ở fragment tải riêng, không nằm trong payload ban đầu');
ok(!/admin-cu|adminRoot|Admin thật · ghi KV/.test(rawHtml), 'admin.html sạch link/nhãn bản admin sao chép');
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
function confirmStrong(phrase) {
  const input = $('#confirmPhrase');
  if (input) { input.value = phrase; input.dispatchEvent(new w.Event('input', { bubbles: true })); }
  const btn = $('[data-act="confirm-ok"]'); if (btn) btn.click();
}

(async () => {
  await sleep(200);   /* boot() + hashchange của navigate('dang-nhap') */
  ok(!!w.CZ_MOCKUP && !!S(), 'admin.html có cầu nối CZ_MOCKUP');
  ok(S().route === 'dang-nhap', 'không có ADMIN_KEY ⇒ màn đăng nhập');
  const GATE = w.document.getElementById('login').textContent;
  ok(!/MẪU|mẫu|mô phỏng|không gọi Worker thật/.test(GATE), 'màn đăng nhập không còn nhãn prototype');
  ok(/Cloudflare KV/.test(GATE), 'màn đăng nhập nói rõ ghi Cloudflare KV');
  ok(errors.length === 0, '0 lỗi JS khi nạp: ' + errors.join(' | '));

  /* ---- 1 · kết nối & khoá ---- */
  setVal('gate-api', 'https://ten-worker.workers.dev');
  setVal('gate-key', 'ADMIN_KEY_QA');
  click('[data-act="connect"]');
  await tick(12);
  ok(S().conn === 'online', 'kết nối Worker ⇒ online (đang ' + S().conn + ')');
  ok(calls.some(c => c.p === '/api/whoami' && c.key === 'ADMIN_KEY_QA'), 'gọi /api/whoami kèm x-admin-key');
  ok(ALLOWED_HEADERS.has('x-admin-key') && ALLOWED_HEADERS.has('content-type'), 'đọc được danh sách allow-headers từ worker/cms.js');
  ok(headerViolations.length === 0, 'mọi request chỉ dùng header nằm trong access-control-allow-headers (' + headerViolations.slice(0, 4).join(', ') + ')');
  ok(!calls.some(c => c.headers.indexOf('cache-control') >= 0), 'KHÔNG gửi header cache-control (gây preflight CORS bị từ chối)');
  ok(calls[0] && calls[0].p === '/api/health' && calls[0].headers.length === 0, '/api/health là simple request, không có header tự đặt ⇒ không cần preflight');
  ok(w.sessionStorage.getItem('cz_kv_key') === 'ADMIN_KEY_QA', 'ADMIN_KEY chỉ ở sessionStorage');
  ok(!w.localStorage.getItem('cz_kv_key'), 'ADMIN_KEY không nằm ở localStorage');
  ok(w.localStorage.getItem('cz_kv_api') === 'https://ten-worker.workers.dev', 'URL Worker lưu ở localStorage');
  ok(!Object.prototype.hasOwnProperty.call(S().models, 'gate-key'), 'ADMIN_KEY bị xoá khỏi state.models');

  /* ---- 2 · đổ dữ liệu thật ---- */
  const libCount = registry.lib.length;
  ok(w.CZ_MOCKUP.SAMPLE_METRICS[0].n === String(libCount), 'Dashboard hiện đúng ' + libCount + ' bộ từ KV');
  ok(S().books.length === libCount && S().books.some(b => b.t === registry.lib[0].title), 'state.books = registry.lib thật');
  /* ---- 2b · thể loại: datalist gợi ý + lưu lấy chữ theo bản đã có (§40) ---- */
  {
    const dl = $('#dl-genre');
    const opts = dl ? [...dl.querySelectorAll('option')].map(o => o.value) : [];
    ok(opts.indexOf('Ngôn tình') >= 0 && opts.indexOf('Học đường') >= 0 && opts.indexOf('ngôn tình') < 0,
      '#dl-genre gợi ý thể loại có trong thư viện, một khoá một tên (thấy ' + JSON.stringify(opts) + ')');
    ok(/opts\.list\?' list="'/.test(R('mockup/ssochuz-admin-mockup.html')) && (R('mockup/ssochuz-admin-mockup.html').match(/list:'dl-genre'/g) || []).length === 2,
      'ô Thể loại (thêm bộ + sửa bộ) gắn list="dl-genre"');
    let mg = null;
    try { mg = w.__czMetaFromForm({}, { title: 'Bộ Mới', slug: 'bo-moi', genre: 'ngôn tình, Ngôn Tình, học đường, Cổ trang' }, []); } catch (e) { mg = { err: String(e) }; }
    ok(!!mg && Array.isArray(mg.genre) && mg.genre.join('|') === 'Ngôn tình|Học đường|Cổ trang',
      'lưu thể loại: chữ theo bản đã có (cùng khoá không dấu), bỏ trùng, thể loại mới giữ nguyên chữ (thấy ' + JSON.stringify(mg && (mg.genre || mg.err)) + ')');
  }
  ok(!/DỮ LIỆU MẪU|MẪU|mẫu|mô phỏng/.test(w.document.getElementById('view').textContent), '#view không còn nhãn prototype');
  ok(S().comments.length === 2 && S().comments[0].r === 'Độc giả A', 'bình luận từ /api/admin/comments');
  ok(S().reports.length === 3 && S().reports[0].by === 'Bạn đọc B', 'báo lỗi từ /api/admin/reports');
  ok(w.CZ_MOCKUP.SAMPLE_LOGS.length === 1 && /sửa bộ/.test(w.CZ_MOCKUP.SAMPLE_LOGS[0].x), 'nhật ký từ /api/admin/log');
  ok(w.CZ_MOCKUP.SAMPLE_READS.length === 14, 'chuỗi 14 ngày từ /api/admin/stats');
  ok(w.CZ_MOCKUP.SAMPLE_METRICS[4].n === '137', 'quota ghi thật từ /api/admin/kv');
  ok(S().votes.length === 2 && S().votes.some(v => v.k === 'g:abc'), 'phiếu bầu nhiều bộ đọc được dạng book.voters của Worker');
  ok(!calls.some(c => c.p === '/admin-docs'), 'không tải tài liệu lịch sử khi vào admin ban đầu');
  /* Hồi quy: đổi bộ phải phát change, cập nhật state và lọc bảng trước khi
     Gỡ/Reset đọc bộ đang chọn — click không phải event của <select>. */
  nav('phieu-bau');
  const voteSel = $('[data-role="vote-book"]');
  const voteBefore = voteSel.value;
  const voteOther = [...voteSel.options].find(o => o.value !== voteBefore);
  voteSel.value = voteOther.value;
  voteSel.dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(S().voteBook === voteOther.value, 'đổi bộ phiếu cập nhật state.voteBook bằng change');
  const voteText = $('#view').textContent;
  const expectedVoteKey = KV.voters[voteOther.value][0].key;
  const previousVoteKey = KV.voters[voteBefore][0].key;
  ok(voteText.includes(expectedVoteKey) && !voteText.includes(previousVoteKey),
    'đổi bộ phiếu lọc bảng theo bộ mới trước thao tác gỡ/reset');
  const TABS = ['dashboard', 'thu-vien', 'them-bo', 'sua-bo', 'chuong', 'the-loai', 'binh-luan', 'bao-loi', 'phieu-bau', 'homepage-cms', 'thong-ke', 'kiem-tra-du-lieu', 'nhat-ky', 'cai-dat'];
  const STALE = /MẪU|mẫu|mô phỏng|DỮ LIỆU MẪU/;
  TABS.forEach(t => {
    try {
      nav(t);
      ok(!!$('#view'), 'render tab ' + t);
      ['view', 'sidebar', 'topbar', 'modalRoot'].forEach(id => {
        const el = w.document.getElementById(id);
        if (el) ok(!STALE.test(el.textContent || ''), 'tab ' + t + '/' + id + ' không còn nhãn prototype');
      });
    } catch (e) { ok(false, 'render tab ' + t + ': ' + e.message); }
  });
  ok(errors.length === 0, '0 lỗi JS khi đổ dữ liệu + mở 14 tab: ' + errors.join(' | '));



  /* ---- 3 · Thêm bộ ---- */
  nav('them-bo');
  setVal('nb-t', 'Bộ QA Vòng 10'); setVal('nb-slug', 'bo-qa-vong-10');
  setVal('nb-a', 'Tác giả QA'); setVal('nb-sum', 'Mô tả thật.');
  setVal('nb-chapter', 'Nội dung chương đầu.');
  /* Ảnh bìa form Tạo bộ: POST /api/img THẬT → giữ URL trong model, KHÔNG PUT registry. */
  const covIn = w.document.querySelector('[data-role="cover-upload"][data-target="nb-cover-preview"]');
  ok(!!covIn, 'form Tạo bộ có ô tải ảnh bìa nb-cover');
  const covFile = new w.File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'bia-qa.png', { type: 'image/png' });
  Object.defineProperty(covIn, 'files', { value: [covFile], configurable: true });
  covIn.dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(12);
  ok(S().models['nb-cover'] === 'https://ten-worker.workers.dev/api/img/imgqa01',
    'tải bìa Tạo bộ ⇒ model nb-cover = URL Worker thật (thấy ' + S().models['nb-cover'] + ')');
  ok(calls.filter(c => c.p === '/api/registry' && c.method === 'PUT').length === 0,
    'CHƯA có PUT registry trước khi bấm Tạo bộ');

  /* ---- 2c · tab THỂ LOẠI (08/12/2026) ----
     Yêu cầu của chủ trang: “hệ thống thể loại hợp lý và có thể tuỳ chỉnh thêm
     genre ngoài đề xuất”. Tab này là danh mục dùng chung:
       · đếm đúng thể loại ĐANG DÙNG trong thư viện (gộp chữ hoa/thường);
       · ô nhập là chữ TỰ DO (thêm tên mới ngoài 32 gợi ý);
       · Lưu ⇒ ghi registry.settings.genres lên KV, và tên đó xuất hiện ngay ở
         hàng “Gợi ý” của ô Thể loại trong form bộ;
       · Đổi tên ⇒ đổi ở MỌI bộ đang dùng, không chỉ trong danh mục. */
  {
    nav('the-loai');
    const v = $('#view');
    /* 30/12/2026 — Lưới tab “Danh mục”: phần catalog (card-hd + card-bd) phải
       là MỘT ô lưới (.genre-cat) và aside là ô thứ hai. Trước đây hai phần
       catalog là hai ô riêng nên auto-placement đẩy card-bd vào cột phải và
       aside xuống hàng sau — màn hình “khoảng trống khổng lồ bên trái, chip
       tràn ra mép phải” (owner chụp 30/12). */
    const gridChildren = [...v.querySelectorAll('.genre-grid > *')].map(n => (n.className || '').split(/\s+/)[0]);
    ok(gridChildren.length === 2 && gridChildren[0] === 'genre-cat' && gridChildren[1] === 'genre-side',
      'lưới tab Danh mục có đúng 2 ô .genre-cat → .genre-side (thấy ' + JSON.stringify(gridChildren) + ')');
    ok(/Danh mục thể loại/.test(v.textContent), 'tab Thể loại phải có card “Danh mục thể loại”');
    const usedRows = [...v.querySelectorAll('table tbody tr')].map(tr => tr.textContent.replace(/\s+/g, ' ').trim());
    ok(usedRows.some(x => /Ngôn tình/.test(x)) && usedRows.some(x => /Học đường/.test(x)),
      'bảng “Đang dùng trong thư viện” phải có thể loại thật của KV (thấy ' + JSON.stringify(usedRows.slice(0, 3)) + ')');
    /* thêm một thể loại mới ngoài mọi danh sách gợi ý */
    const gi = $('#gf-new');
    ok(!!gi && gi.tagName === 'INPUT', 'tab Thể loại có ô nhập tự do #gf-new');
    setVal('gf-new', 'Trinh thám QA, Đam mỹ QA');
    $('#view [data-act="genre-save"]').click();
    await tick(12);
    const put = calls.filter(c => c.p === '/api/registry' && c.method === 'PUT').pop();
    const sent = put && put.body && Array.isArray(put.body.settings && put.body.settings.genres) ? put.body.settings.genres : [];
    ok(sent.indexOf('Trinh thám QA') >= 0 && sent.indexOf('Đam mỹ QA') >= 0,
      'Lưu danh mục ⇒ PUT registry có settings.genres chứa tên TỰ THÊM (thấy ' + JSON.stringify(sent.slice(0, 6)) + ')');
    ok(S().genreList.indexOf('Trinh thám QA') >= 0, 'state.genreList có tên vừa thêm ngoài 32 gợi ý');
    /* tên tự thêm phải xuất hiện trong hàng “Gợi ý” của form bộ (nguồn: danh mục) */
    ok([...w.document.querySelectorAll('#dl-genre option')].some(o => o.value === 'Trinh thám QA'),
      '#dl-genre có tên tự thêm trong danh mục');
    nav('them-bo');   /* trả lại route cho khối kế tiếp (ô nb-genre) */
  }
  /* ---- 3b · đề xuất thể loại (§43): nút “Đề xuất” mở bảng popup, bấm nút = thêm/bỏ, ô vẫn là nguồn ---- */
  {
    const gi = $('#nb-genre');
    gi.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true }));
    await tick(2);
    const field = gi.closest('.field'), sg = field.querySelector('.sg'), sgt = field.querySelector('.sgt');
    ok(!!sg && !!sgt && sgt.type === 'button' && sgt.getAttribute('aria-controls') === sg.id, 'focus ô Thể loại ⇒ .field có nút .sgt (aria-controls) + bảng .sg');
    ok(!sg.hidden && sgt.getAttribute('aria-expanded') === 'true', 'vào ô (focusin) ⇒ bảng mở, aria-expanded=true');
    sgt.click(); await tick(2);
    ok(sg.hidden && sgt.getAttribute('aria-expanded') === 'false', 'bấm “Đề xuất” khi đang mở ⇒ đóng, aria-expanded=false');
    sgt.click(); await tick(2);
    ok(!sg.hidden && sgt.getAttribute('aria-expanded') === 'true', 'bấm “Đề xuất” lần nữa ⇒ mở lại');
    const usedRow = sg.querySelector('.sgr[data-row="Đã dùng trong thư viện"]');
    const usedNames = [...usedRow.querySelectorAll('.sgc')].map(b => b.dataset.g);
    ok(usedNames.indexOf('Ngôn tình') >= 0 && usedNames.indexOf('Học đường') >= 0, 'hàng “Đã dùng trong thư viện” lấy từ thư viện (thấy ' + JSON.stringify(usedNames) + ')');
    ok(usedNames.indexOf('Tổng tài') < 0, 'tên CHƯA có trong thư viện không nằm vào hàng “Đã dùng”');
    const usedChip = usedRow.querySelector('.sgc[data-g="Ngôn tình"]');
    ok(!!usedChip && !!usedChip.querySelector('.c'), 'nút thể loại đã dùng kèm số bộ (.c)');
    const rowsOf = () => [...sg.querySelectorAll('.sgr')].map(r => r.dataset.row + ':' + r.querySelectorAll('.sgc').length);
    ok(rowsOf().length === 2, 'chưa chọn gì ⇒ chỉ 2 hàng (không có hàng “Đã chọn”): ' + rowsOf().join(' | '));
    const gyp = sg.querySelector('.sgr[data-row="Gợi ý"]');
    const gypNames = () => [...gyp.querySelectorAll('.sgc')].map(b => b.dataset.g);
    ok(!!gyp && gyp.querySelectorAll('.sgc').length === 10 && /khác$/.test(gyp.querySelector('.sgx').textContent), 'hàng “Gợi ý” dài hơn 10 ⇒ thu gọn còn 10 + nút “＋N khác” (' + (gyp ? gyp.querySelector('.sgx').textContent : 'không có') + ')');
    ok(gypNames().every(n => usedNames.indexOf(n) < 0), 'hàng “Gợi ý” chỉ gồm tên chưa có trong thư viện: ' + JSON.stringify(gypNames()));
    const gypQ = () => sg.querySelector('.sgr[data-row="Gợi ý"]');
    gyp.querySelector('.sgx').click(); await tick(2);
    ok(gypQ() && gypQ().querySelectorAll('.sgc').length > 10 && gypQ().querySelector('.sgx').textContent === 'Thu gọn', 'bấm “＋N khác” ⇒ hiện đủ, nút đổi thành “Thu gọn” (' + (gypQ() ? gypQ().querySelectorAll('.sgc').length : 0) + ' nút)');
    ok([...gypQ().querySelectorAll('.sgc')].map(b => b.dataset.g).indexOf('Tổng tài') >= 0, 'danh sách sẵn có Tổng tài: ' + JSON.stringify([...gypQ().querySelectorAll('.sgc')].map(b => b.dataset.g)));
    gypQ().querySelector('.sgx').click(); await tick(2);
    ok(gypQ().querySelectorAll('.sgc').length === 10, 'bấm “Thu gọn” ⇒ về 10 nút');
    const clickChip = (name) => { const b = sg.querySelector('.sgc[data-g="' + name + '"]'); if (b) b.click(); return !!b; };
    clickChip('Ngôn tình'); await tick(2);
    ok(gi.value === 'Ngôn tình' && S().models['nb-genre'] === 'Ngôn tình', 'bấm “Ngôn tình” ⇒ ô = “Ngôn tình”, model cập nhật theo (thấy ' + JSON.stringify([gi.value, S().models['nb-genre']]) + ')');
    ok(!sg.hidden, 'bấm nút trong bảng ⇒ bảng vẫn mở (mousedown preventDefault giữ tiêu điểm)');
    clickChip('Học đường'); await tick(2);
    ok(gi.value === 'Ngôn tình, Học đường', 'bấm tiếp “Học đường” ⇒ thêm vào cuối: “Ngôn tình, Học đường” (thấy “' + gi.value + '”)');
    ok(rowsOf()[0] === 'Đã chọn:2' && [...sg.querySelectorAll('.sgr[data-row="Đã chọn"] .sgc')].every(b => b.classList.contains('on') && b.getAttribute('aria-pressed') === 'true'),
      'hàng “Đã chọn” có 2 nút .on + aria-pressed=true (thấy ' + rowsOf().join(' | ') + ')');
    const ur2 = sg.querySelector('.sgr[data-row="Đã dùng trong thư viện"]');
    ok(usedNames.length === 2 ? !ur2 : ur2.querySelectorAll('.sgc').length === usedNames.length - 2, '“Ngôn tình”, “Học đường” rời hàng “Đã dùng” (đang có trong ô) ⇒ hàng còn ' + (ur2 ? ur2.querySelectorAll('.sgc').length : 0) + ' nút, thiếu đúng 2');
    clickChip('Ngôn tình'); await tick(2);
    ok(gi.value === 'Học đường', 'bấm lại nút đang chọn ⇒ BỎ khỏi ô (thấy “' + gi.value + '”)');
    gi.value = 'học đường, Cổ trang'; gi.dispatchEvent(new w.Event('input', { bubbles: true })); await tick(2);
    ok(sg.hidden, 'gõ chữ ⇒ bảng đóng (datalist lo phần gõ)');
    ok(sg.querySelector('.sgc[data-g="học đường"]') && sg.querySelector('.sgc[data-g="học đường"]').classList.contains('on') && sg.querySelector('.sgc[data-g="Cổ trang"]').classList.contains('on'),
      'nội dung bảng vẫn đồng bộ: phần đang gõ dở “học đường” (thường) + “Cổ trang” thành nút .on (so khoá không dấu, KHÔNG sửa chữ trong ô)');
    sgt.click(); await tick(2);
    ok(!sg.hidden, 'bấm “Đề xuất” lần nữa ⇒ mở lại');
    gi.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick(1);
    ok(sg.hidden, 'Esc ⇒ đóng bảng');
    sgt.click(); await tick(2);
    gi.dispatchEvent(new w.FocusEvent('focusout', { bubbles: true, relatedTarget: null })); await tick(3);
    ok(sg.hidden, 'rời ô (focusout ra ngoài) ⇒ đóng bảng');
    sgt.click(); await tick(2);
    gi.value = ''; gi.dispatchEvent(new w.Event('change', { bubbles: true })); gi.dispatchEvent(new w.Event('input', { bubbles: true })); await tick(2);
    ok(S().models['nb-genre'] === '' && !sg.querySelector('.sgc.on') && !sg.hidden, 'xoá hết ⇒ không còn nút .on, bảng vẫn mở, model rỗng (bộ QA tạo ra không mang thể loại)');
    /* ---- 3c · NÂNG CẤP 02/12/2026: “Cùng xuất hiện” + gợi ý sửa chính tả ----
       §43 chỉ có hàng “Gợi ý” cố định 30 tên. Nay bảng còn đọc DỮ LIỆU THẬT:
       thể loại thường đi cùng thể loại đang chọn (hàng “Cùng xuất hiện”) và
       gợi ý chuẩn/sửa chữ cho phần người đang gõ (hàng “Có thể là…”). */
    gi.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true })); await tick(2);
    /* Dữ liệu thật của bài này: chỉ 2 bộ có thể loại, cả hai đều là
       ["Ngôn tình", "Học đường"]. Đang có “Ngôn tình” trong ô ⇒ “Học đường” bị
       loại (đã chọn), và KHÔNG còn thể loại nào khác đi cùng ⇒ hàng “Cùng xuất
       hiện” phải RỖNG chứ không được bịa. Đây chính là điều cần khoá: hàng này
       chỉ hiện khi dữ liệu thật có gì để nói. */
    /* bắn CẢ 'input' (người gõ) — 'change' một mình không vẽ lại bảng gợi ý */
    const typeGenre = async (v) => {
      gi.value = v;
      gi.dispatchEvent(new w.Event('input', { bubbles: true }));
      gi.dispatchEvent(new w.Event('change', { bubbles: true }));
      await tick(2);
      if (sg.hidden) { sgt.click(); await tick(2); }
    };
    await typeGenre('Ngôn tình');
    if (sg.hidden) { sgt.click(); await tick(2); }
    const coRow1 = sg.querySelector('.sgr[data-row="Cùng xuất hiện"]');
    const coNames1 = coRow1 ? [...coRow1.querySelectorAll('.sgc')].map(b => b.dataset.g) : [];
    ok(coNames1.indexOf('Ngôn tình') < 0, 'không gợi ý lại thể loại ĐANG có trong ô');
    /* “Học đường” KHÔNG nằm trong ô ở lượt này; dòng dưới kiểm đúng điều cần:
       thể loại đã có trong ô (dù khác chữ) không được gợi ý lại. */
    ok(coNames1.indexOf('ngôn tình') < 0, 'không gợi ý lại thể loại đã có trong ô ở dạng khác chữ');
    /* Đổi sang “Học đường”: hai bộ trong dữ liệu là
         · love-in-the-fast-lane = [Ngôn tình, Học đường]
         · nakira-la-mot-ke-nhan-tam = ngôn tình
       Đang CÓ “Học đường” trong ô ⇒ chỉ bộ love… khớp, mà bộ này cũng có
       “Ngôn tình” ⇒ hàng phải gợi ý “Ngôn tình”. */
    await typeGenre('Học đường');
    const coRow = sg.querySelector('.sgr[data-row="Cùng xuất hiện"]');
    if (!coRow) {
      console.log('DEBUG S.books =', JSON.stringify((S().books || []).map(b => ({ id: b.id, genre: b.genre }))));
    }
    ok(!!coRow, 'chọn “Học đường” ⇒ có hàng “Cùng xuất hiện” (bộ love… có cả “Ngôn tình”)');
    if (coRow) {
      const coNames = [...coRow.querySelectorAll('.sgc')].map(b => b.dataset.g);
      ok(coNames.indexOf('Ngôn tình') >= 0, '“Ngôn tình” đi cùng “Học đường” trong thư viện ⇒ phải được gợi ý (thấy ' + JSON.stringify(coNames) + ')');
      ok(coNames.indexOf('Học đường') < 0, 'không gợi ý lại thể loại đang có trong ô');
      const dupWith = [...sg.querySelectorAll('.sgr[data-row="Đã dùng trong thư viện"] .sgc')].map(b => b.dataset.g)
        .filter(n => coNames.indexOf(n) >= 0);
      ok(dupWith.length === 0, 'một tên không nằm ở CẢ “Cùng xuất hiện” lẫn “Đã dùng trong thư viện”: ' + JSON.stringify(dupWith));
    }
    /* ô TRỐNG ⇒ hàng “Cùng xuất hiện” phải biến mất, nhường chỗ cho “Đã dùng
       trong thư viện” giữ đủ tên (hồi quy 02/12: hàng này nuốt sạch tên khác). */
    await typeGenre('');
    ok(!sg.querySelector('.sgr[data-row="Cùng xuất hiện"]'), 'ô trống ⇒ không có hàng “Cùng xuất hiện”');
    ok(!!sg.querySelector('.sgr[data-row="Đã dùng trong thư viện"]'), 'ô trống ⇒ “Đã dùng trong thư viện” vẫn đủ tên');
    /* gõ sai dấu ⇒ hàng “Có thể là…” gợi ý chuẩn chữ, bấm MỘT lần là đổi xong */
    gi.value = 'học đừong'; gi.dispatchEvent(new w.Event('input', { bubbles: true }));
    sgt.click(); await tick(2); if (sg.hidden) { sgt.click(); await tick(2); }
    const typoRow = sg.querySelector('.sgr[data-row="Có thể là…"]');
    const typoBtn = typoRow && typoRow.querySelector('.sgf[data-from]');
    ok(!!typoBtn, 'gõ lệch dấu ⇒ có nút sửa chính tả .sgf (' + (typoRow ? typoRow.textContent.trim().slice(0, 40) : 'không có hàng') + ')');
    if (typoBtn) {
      ok(typoBtn.dataset.g === 'Học đường', 'gợi ý đúng chữ thư viện “Học đường” (thấy “' + typoBtn.dataset.g + '”)');
      typoBtn.click(); await tick(2);
      ok(gi.value === 'Học đường', 'bấm gợi ý sửa ⇒ ô đổi sang “Học đường” (thấy “' + gi.value + '”)');
      ok(S().models['nb-genre'] === 'Học đường', 'model theo ô sau khi sửa (thấy “' + S().models['nb-genre'] + '”)');
      ok(!sg.querySelector('.sgr[data-row="Có thể là…"]'), 'sửa xong ⇒ hàng “Có thể là…” biến mất');
    }
    /* ---- 3d · NÂNG CẤP 09/12/2026: bảng có ô TÌM riêng, lọc bỏ dấu ----
       Người dùng: “phần gợi ý nhãn thể loại còn quá sơ sài và khó xài”.
       Bảng cũ chỉ một hàng 30 chip, không tìm được; nay:
         · ô tìm .sgq lọc mọi hàng theo khoá bỏ dấu (“hoc” ⇒ “Học đường”);
         · ĐẦU BẢNG dựng một lần, chỉ thân (.sgbody) vẽ lại ⇒ gõ trong ô tìm
           KHÔNG mất tiêu điểm, bảng không tự đóng sau ký tự đầu (lỗi thật
           gặp lúc thử: focusout đóng bảng);
         · không khớp gì ⇒ vẫn có nút “＋ Thêm “…”” để thêm đúng chữ đang tìm;
         · nút × (.sgd) đóng bảng. */
    gi.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true })); await tick(2);
    const q = sg.querySelector('.sgq');
    ok(!!q && q.tagName === 'INPUT', 'bảng có ô tìm riêng .sgq (thấy ' + (q ? q.tagName : 'không có') + ')');
    ok(!!sg.querySelector('.sgbody'), 'thân bảng nằm trong .sgbody (đầu bảng không bị vẽ lại khi gõ)');
    q.value = 'hoc'; q.dispatchEvent(new w.Event('input', { bubbles: true })); await tick(3);
    ok(!sg.hidden, 'gõ trong ô tìm ⇒ bảng KHÔNG đóng (lỗi focusout đã sửa)');
    ok(sg.querySelector('.sgbody') === sg.querySelector('.sgbody') && sg.contains(q), 'ô tìm vẫn nằm trong bảng sau khi lọc (không bị thay bằng ô mới)');
    /* trừ hàng “Đã chọn”: chip đang chọn luôn hiện, không phải kết quả tìm */
    const namesIn = () => [...sg.querySelectorAll('.sgbody .sgr:not([data-row="Đã chọn"]) .sgc')].map(b => b.dataset.g);
    ok(namesIn().length > 0 && namesIn().every(n => w.CZ_genreKey ? true : true), 'lọc “hoc” còn ' + namesIn().length + ' nút: ' + JSON.stringify(namesIn().slice(0, 6)));
    ok(namesIn().every(n => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u0323]/g, '').replace(/đ/g, 'd').indexOf('hoc') >= 0),
      'mọi nút còn lại đều khớp “hoc” bỏ dấu: ' + JSON.stringify(namesIn()));
    q.value = 'zzzznope'; q.dispatchEvent(new w.Event('input', { bubbles: true })); await tick(3);
    const addBtn = [...sg.querySelectorAll('.sgbody .sgr:not([data-row="Đã chọn"]) .sgc')].find(b => b.dataset.g === 'zzzznope');
    ok(!!addBtn && /Thêm/.test(addBtn.textContent), 'không khớp gì ⇒ có nút “＋ Thêm “zzzznope”” (thấy ' + JSON.stringify([...sg.querySelectorAll('.sgbody .sgr:not([data-row="Đã chọn"]) .sgc')].map(b => b.textContent.trim())) + ')');
    q.value = ''; q.dispatchEvent(new w.Event('input', { bubbles: true })); await tick(2);
    const sd = sg.querySelector('.sgd');
    ok(!!sd, 'bảng có nút đóng .sgd');
    if (sd) { sd.click(); await tick(2); ok(sg.hidden, 'bấm .sgd ⇒ đóng bảng'); }
  }
  click('[data-act="submit-new"]');
  await tick(12);
  ok(!!KV.books['bo-qa-vong-10'], 'PUT /api/book/<slug> tạo book thật');
  const metaNew = KV.registry.lib.find(m => m.slug === 'bo-qa-vong-10');
  ok(!!metaNew, 'PUT /api/registry thêm meta thật');
  ok(metaNew && metaNew.thumb === 'https://ten-worker.workers.dev/api/img/imgqa01',
    'meta.thumb nhận URL bìa cùng lúc tạo bộ (thấy ' + (metaNew && metaNew.thumb) + ')');
  ok(((KV.books['bo-qa-vong-10'] || {}).chapters || []).length === 1, 'chương đầu được ghi');
  /* Không chọn lại bộ: tab Chương phải tự trỏ bộ VỪA TẠO. */
  ok(S().chapterBook === 'bo-qa-vong-10',
    'sau Tạo bộ chapterBook = bộ mới (thấy ' + S().chapterBook + ')');
  nav('chuong');
  const dd3 = $('[data-role="chapter-book"]');
  ok(dd3 && dd3.value === 'bo-qa-vong-10', 'dropdown Chương = bộ vừa tạo (thấy ' + (dd3 && dd3.value) + ')');
  const ed3 = $('#editor');
  ok(ed3 && ed3.getAttribute('data-book') === 'bo-qa-vong-10',
    'editor data-book = bộ vừa tạo (thấy ' + (ed3 && ed3.getAttribute('data-book')) + ')');
  const mark3 = calls.length;
  click('[data-act="save-chapter"]');
  await tick(10);
  const puts3 = calls.slice(mark3).filter(c => c.method === 'PUT' && /\/chapter$/.test(c.p));
  ok(puts3.some(c => c.p === '/api/book/bo-qa-vong-10/chapter'), 'Lưu chương KHÔNG chọn lại ghi vào bộ MỚI');
  ok(!puts3.some(c => c.p === '/api/book/hometown-romance-special/chapter'), 'KHÔNG ghi nhầm bộ hometown (lib[0])');

  /* ---- 3d · NÂNG CẤP 29/12/2026 · tab Thể loại v2 (chip, lọc, gộp chữ lệch) ----
     Khoá: chip render từ danh mục; thêm/xoá chip cập nhật #gf-new; ô tìm bảng
     lọc theo khoá không dấu; nhóm “Dọn chữ viết lệch” gộp thật (PUT registry,
     ghi lại mọi bộ + danh mục); “Đổi tên” mở modal trong web (không prompt()). */
  nav('the-loai');
  {
    const doc = w.document;
    const chipTexts = [...doc.querySelectorAll('#gfChips .gchip')].map(c => c.textContent.trim());
    ok(chipTexts.some(x => /Trinh thám QA/.test(x)) && chipTexts.some(x => /Đam mỹ QA/.test(x)),
      'chip của tab Thể loại render từ danh mục đã lưu (thấy ' + JSON.stringify(chipTexts) + ')');
    const rmBtn = doc.querySelector('[data-act="genre-chip-remove"][data-id="Đam mỹ QA"]');
    ok(!!rmBtn, 'chip “Đam mỹ QA” có nút bỏ riêng');
    if (rmBtn) rmBtn.click();
    await tick(4);
    ok(!/Đam mỹ QA/.test(S().models['gf-new'] || ''), 'xoá chip ⇒ ô thô #gf-new bỏ đúng “Đam mỹ QA” (thấy “' + (S().models['gf-new'] || '') + '”)');
    ok(!!doc.getElementById('gf-add'), 'ô “Thêm thể loại…” có mặt');
    const filter = doc.getElementById('gf-filter');
    if (filter) {
      filter.value = 'hoc';
      filter.dispatchEvent(new w.Event('input', { bubbles: true }));
      await tick(3);
      const rows = [...doc.querySelectorAll('#gfRows tr')].map(tr => tr.textContent.replace(/\s+/g, ' ').trim());
      ok(rows.length === 1 && /Học đường/.test(rows[0]), 'lọc “hoc” (không dấu) ⇒ chỉ còn hàng Học đường (thấy ' + JSON.stringify(rows) + ')');
      const resetBtn = doc.getElementById('gfReset');
      ok(!!resetBtn && !resetBtn.hidden, 'nút “Xoá lọc” hiện khi có lọc');
      if (resetBtn) resetBtn.click();
      await tick(3);
      ok(doc.querySelectorAll('#gfRows tr').length >= 2, 'xoá lọc ⇒ bảng đủ hàng lại');
    }
    /* ---- 3d+ · vòng 21 · TAB THỂ LOẠI v3: tab bar, gộp HÀNG LOẠT 1 lượt PUT ----
       Tick sẵn 2/3 nhóm (ngôn tình · học đường) rồi bấm “Gộp 2 nhóm” — kỳ vọng:
       MỘT lượt PUT registry duy nhất, cách viết lệch biến mất khỏi KV giả, nhóm
       “Trinh Thám” còn nguyên cho khối gộp lẻ bên dưới. */
    const tabs = [...doc.querySelectorAll('.hp-tabs [role="tab"]')];
    ok(tabs.length === 3 && tabs.some(t => /Danh mục/.test(t.textContent)) && tabs.some(t => /Dọn chữ lệch/.test(t.textContent)) && tabs.some(t => /Đang dùng/.test(t.textContent)),
      'tab Thể loại v3 có đúng 3 tab (thấy ' + tabs.map(t => t.textContent.trim()).join(' | ') + ')');
    const tabVar = tabs.find(t => /Dọn chữ lệch/.test(t.textContent));
    if (tabVar) { tabVar.click(); await tick(3); }
    ok(doc.getElementById('genrePanel-var').hidden === false && doc.getElementById('genrePanel-cat').hidden === true && doc.getElementById('genrePanel-used').hidden === true,
      'bấm tab “Dọn chữ lệch” ⇒ chỉ panel lệch hiện');
    const allBox = doc.getElementById('gvarAll');
    ok(!!allBox && doc.querySelectorAll('.gvar-sel-box').length === 3,
      'tab Dọn chữ lệch có 3 nhóm lệch + ô “Chọn tất cả”');
    if (allBox) { allBox.click(); await tick(2); }
    ok([...doc.querySelectorAll('.gvar-sel-box')].every(b => b.checked),
      'bấm Chọn tất cả ⇒ tick hết các nhóm');
    if (allBox) { allBox.click(); await tick(2); }
    ok([...doc.querySelectorAll('.gvar-sel-box')].every(b => !b.checked),
      'bấm Chọn tất cả lần nữa ⇒ bỏ tick hết');
    const tickBox = key => { const b = doc.querySelector('.gvar-sel-box[data-key="' + key + '"]'); if (b && !b.checked) b.click(); return !!b; };
    ok(tickBox('ngon tinh') && tickBox('hoc duong'), 'tick hai nhóm ngôn tình + học đường');
    await tick(2);
    const bulkBtn = doc.getElementById('gvarBulkBtn');
    ok(!!bulkBtn && !bulkBtn.disabled && /2/.test(bulkBtn.textContent),
      'nút gộp mở khoá với số 2 (thấy “' + (bulkBtn && bulkBtn.textContent.trim()) + '”)');
    const putsBeforeBulk = calls.filter(c => c.p === '/api/registry' && c.method === 'PUT').length;
    if (bulkBtn) bulkBtn.click(); await tick(3);
    const bulkModal = doc.querySelector('.modal');
    ok(!!bulkModal && /hàng loạt/.test(bulkModal.textContent),
      'bấm Gộp hàng loạt ⇒ modal xác nhận hiện ra (chưa đụng KV)');
    const bulkConfirm = bulkModal && bulkModal.querySelector('[data-act="confirm-ok"]');
    if (bulkConfirm) bulkConfirm.click(); await tick(14);
    const putsAfterBulk = calls.filter(c => c.p === '/api/registry' && c.method === 'PUT').length;
    ok(putsAfterBulk - putsBeforeBulk === 1,
      'gộp hàng loạt = ĐÚNG 1 lượt PUT registry (thấy ' + (putsAfterBulk - putsBeforeBulk) + ')');
    const bulkPut = calls.filter(c => c.p === '/api/registry' && c.method === 'PUT').pop();
    const bulkFlat = bulkPut ? JSON.stringify(bulkPut.body) : '';
    ok(!!bulkPut && !/"ngôn tình"/.test(bulkFlat) && !/"học đường"/.test(bulkFlat),
      'sau gộp hàng loạt: PUT registry không còn cách viết lệch nào');
    ok(!!bulkPut && /"Ngôn tình"/.test(bulkFlat) && /"Học đường"/.test(bulkFlat),
      'sau gộp hàng loạt: settings.genres giữ đủ cả hai tên đại diện (bug vòng 21: lãng quên lượt chuẩn hoá đầu)');
    const spellWrong = (KV.registry.lib || []).filter(b => Array.isArray(b.genre)
      && b.genre.some(g => ['ngôn tình', 'học đường'].indexOf(g) >= 0));
    ok(spellWrong.length === 0, 'sau gộp hàng loạt: không bộ nào còn cách viết lệch trong KV giả');
    ok(doc.querySelectorAll('.gvar-group').length === 1,
      'sau gộp hàng loạt còn đúng 1 nhóm (trinh thám) — thấy ' + doc.querySelectorAll('.gvar-group').length);
    const tabCat = doc.querySelector('.hp-tab[data-tab="cat"]');
    if (tabCat) { tabCat.click(); await tick(3); }
    ok(doc.getElementById('genrePanel-cat').hidden === false && doc.getElementById('genrePanel-var').hidden === true,
      'bấm tab “Danh mục” ⇒ panel danh mục hiện lại');

    /* ---- gộp LẺ từng nhóm vẫn chạy (giữ lưới an toàn cho trường hợp 1 nhóm) ---- */
    const grp = [...doc.querySelectorAll('.gvar-group')].find(g => /trinh/i.test(g.textContent));
    ok(!!grp, 'card “Dọn chữ viết lệch” vẫn dựng nhóm thật (thấy ' + doc.querySelectorAll('.gvar-group').length + ' nhóm)');
    const mergeBtn = grp && grp.querySelector('[data-act="genre-merge"]');
    if (mergeBtn) {
      mergeBtn.click(); await tick(3);
      const modal = doc.querySelector('.modal');
      ok(!!modal && /Gộp/.test(modal.textContent), 'bấm Gộp ⇒ modal xác nhận hiện ra (chưa đụng KV)');
      const confirmBtn = modal && modal.querySelector('[data-act="confirm-ok"]');
      if (confirmBtn) confirmBtn.click(); await tick(12);
      const put = calls.filter(c => c.p === '/api/registry' && c.method === 'PUT').pop();
      const flat = put ? JSON.stringify(put.body) : '';
      ok(!!put && !/"trinh thám"/.test(flat), 'sau gộp lẻ: PUT registry không còn cách viết lệch “trinh thám”');
      const wrongCase = (KV.registry.lib || []).filter(b => Array.isArray(b.genre) && b.genre.indexOf('trinh thám') >= 0);
      ok(wrongCase.length === 0, 'sau gộp lẻ: không bộ nào còn cách viết lệch “trinh thám” trong KV giả');
    }
    nav('the-loai'); await tick(2);
    const renBtn = doc.querySelector('[data-act="genre-rename"][data-id="Học đường"]');
    ok(!!renBtn, 'hàng Học đường có nút Đổi tên');
    if (renBtn) {
      renBtn.click(); await tick(3);
      const input = doc.getElementById('genreRenameInput');
      ok(!!input, 'bấm Đổi tên ⇒ modal trong web với ô nhập (không còn prompt trình duyệt)');
      if (input) {
        input.value = 'Hà Gian QA';
        input.dispatchEvent(new w.Event('input', { bubbles: true }));
        const okBtn = doc.querySelector('.modal [data-act="confirm-ok"]');
        if (okBtn) okBtn.click(); await tick(12);
        const put = calls.filter(c => c.p === '/api/registry' && c.method === 'PUT').pop();
        const flat = put ? JSON.stringify(put.body) : '';
        ok(!!put && flat.indexOf('Hà Gian QA') >= 0, 'đổi tên ⇒ PUT registry mang “Hà Gian QA”');
      }
    }
  }

  /* ---- 4 · Sửa bộ / đổi slug ---- */
  nav('sua-bo');
  w.selectBook('bo-qa-vong-10'); w.render();
  setVal('eb-t', 'Bộ QA Đã Đổi'); setVal('eb-slug', 'bo-qa-da-doi');
  click('[data-act="save-edit"]');
  await tick(6); confirmStrong('ĐỔI SLUG'); await tick(14);
  ok(!!KV.books['bo-qa-da-doi'], 'book được ghi ở slug mới');
  ok(!!KV.registry.lib.find(m => m.slug === 'bo-qa-da-doi') && !KV.registry.lib.find(m => m.slug === 'bo-qa-vong-10'), 'registry đổi slug, slug cũ bị gỡ');
  /* Không chọn lại bộ sau đổi slug: tab Chương phải trỏ slug MỚI. */
  ok(S().chapterBook === 'bo-qa-da-doi',
    'sau Đổi slug chapterBook = slug mới (thấy ' + S().chapterBook + ')');
  nav('chuong');
  const dd4 = $('[data-role="chapter-book"]');
  ok(dd4 && dd4.value === 'bo-qa-da-doi', 'dropdown Chương = slug mới (thấy ' + (dd4 && dd4.value) + ')');
  const ed4 = $('#editor');
  ok(ed4 && ed4.getAttribute('data-book') === 'bo-qa-da-doi',
    'editor data-book = slug mới (thấy ' + (ed4 && ed4.getAttribute('data-book')) + ')');
  const mark4 = calls.length;
  click('[data-act="save-chapter"]');
  await tick(10);
  const puts4 = calls.slice(mark4).filter(c => c.method === 'PUT' && /\/chapter$/.test(c.p));
  ok(puts4.some(c => c.p === '/api/book/bo-qa-da-doi/chapter'), 'Lưu chương sau đổi slug ghi vào slug MỚI');
  ok(!puts4.some(c => c.p === '/api/book/bo-qa-vong-10/chapter'), 'KHÔNG PUT chương vào slug CŨ sau khi đổi');

  /* ---- 5 · Lưu chương ---- */
  nav('chuong');
  w.selectBook('bake-love-feelings'); await tick(4); w.render();
  ok(S().chapters.length === bookSeed.chapters.length, 'danh sách chương nạp từ GET /api/book/<slug> thật');
  const ed = $('#editor'); if (ed) ed.innerHTML = '<p>QA ghi chương thật</p>';
  setVal('chapterTitle', 'Chương QA 1');
  click('[data-act="save-chapter"]'); await tick(10);
  const ch = (KV.books['bake-love-feelings'].chapters || [])[S().activeChapter];
  ok(ch && /QA ghi chương thật/.test(ch.html || ''), 'PUT /api/book/<slug>/chapter ghi nội dung thật');

  /* ---- 6 · báo lỗi / bình luận / homepage / kiểm tra ---- */
  nav('bao-loi');
  const rpt = $('[data-act="toggle-report"]'); if (rpt) { rpt.click(); await tick(8); }
  ok(calls.some(c => c.p === '/api/admin/reports' && c.method === 'PATCH') && KV.reports[0].done === true, 'PATCH báo lỗi đổi trạng thái trên KV');
  const repSel = $('[data-role="rep-book"]');
  const lunarTitle = S().books.find(b => b.id === 'lunar-secret').t;
  repSel.value = lunarTitle;
  repSel.dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(S().repBook === lunarTitle, 'lọc báo lỗi cập nhật state.repBook bằng change');
  ok(w.document.querySelectorAll('#view .list-item.rep').length === 1 && /Thiếu chương/.test($('#view').textContent),
    'lọc báo lỗi theo bộ mới chỉ còn dòng đúng bộ');
  click('[data-act="clear-rep-book"]');
  ok(S().repBook === '' && w.document.querySelectorAll('#view .list-item.rep').length === 3,
    'Bỏ lọc báo lỗi trả lại toàn bộ các dòng');
  click('[data-act="open-report-book"][data-id="bake-love-feelings"]');
  await tick(2);
  ok(S().route === 'sua-bo' && S().selectedBook === 'bake-love-feelings',
    'Mở bộ từ báo lỗi điều hướng tới đúng bộ trong Sửa bộ');
  nav('bao-loi');
  const savedReports = S().reports.slice();
  S().reports.push({ id: 'r-gone', b: 'Bộ đã mất', ch: 'Chương 1', txt: 'báo lỗi', by: 'QA', date: '', slug: 'missing-book', done: false });
  w.render();
  click('[data-act="open-report-book"][data-id="missing-book"]');
  await tick(2);
  ok(S().route === 'thu-vien' && /không còn trong registry/.test($('#toasts').textContent),
    'Mở báo lỗi của bộ đã mất cảnh báo và dẫn tới Thư viện');
  S().reports = savedReports;
  nav('bao-loi');

  nav('binh-luan');
  const del = $('[data-act="delete-comment"]');
  if (del) {
    del.click(); await tick(3);
    const b1 = $('[data-act="confirm-ok"]'); if (b1) b1.click(); await tick(3);
    confirmStrong('XOÁ'); await tick(8);
    ok(calls.some(c => c.method === 'DELETE' && c.p.startsWith('/api/comments/')), 'xoá bình luận gọi DELETE thật');
  } else ok(false, 'thiếu nút xoá bình luận');

  nav('homepage-cms');
  /* ĐĂNG CHƯƠNG XONG PHẢI GIỮ NGÀY MỚI: Worker tự bump `updated` trong KV, còn
     REG trong RAM của /admin là bản chụp lúc mở trang (ngày cũ). Lưu trang chủ
     mà ghi thẳng bản RAM là kéo lùi ngày — đúng lỗi chủ trang báo 20/11. */
  const mBake = KV.registry.lib.find(m => m.slug === 'bake-love-feelings');
  const ramBake = S().books.find(b => b.id === 'bake-love-feelings');
  if (mBake && ramBake) {
    mBake.updated = '2026-11-20';                       /* KV: Worker vừa bump */
    ramBake.updated = '2026-01-15';                     /* RAM: bản chụp cũ */
    ramBake.countLabel = '37/40';                       /* chủ trang vừa sửa tay */
  }
  const hp = $('[data-act="save-homepage"]'); if (hp) { hp.click(); await tick(10); }
  ok(calls.filter(c => c.p === '/api/registry' && c.method === 'PUT').length >= 2, 'Lưu trang chủ PUT registry thật');
  const sentBake = (KV.registry.lib || []).find(m => m.slug === 'bake-love-feelings') || {};
  ok(String(sentBake.updated || '') === '2026-11-20',
    'ghi registry kéo LÙI ngày cập nhật (KV nhận ' + sentBake.updated + ', phải là 2026-11-20)');
  /* ===================== 08/12/2026 · SIDEBAR ADMIN (shadcn/ReUI) =========
     Chủ trang yêu cầu làm lại sidebar admin theo mẫu shadcn/ReUI Sidebar. Ba
     điều dưới đây là HỢP ĐỒNG của bố cục đó, đo trên CHÍNH admin.html đã sinh
     (không phải trên lời văn trong mockup):
       A. ba vùng: dải đầu (brand) · vùng cuộn (side-scroll) · chân panel
          (side-foot). Markup vẫn .nav-group/.nav-item nên không bài nào khác
          phải sửa — đó là chủ ý, sửa ít mà đổi được nhìn.
       B. trạng thái "đang ở đây" là khối nền + viền (--acc-soft/--acc-line),
          KHÔNG còn vạch 2px ở mép trái (vạch nằm ngoài đường bo của hàng).
       C. vùng cuộn là phần tử mang overflow; dải đầu và chân panel KHÔNG cuộn
          theo ⇒ danh sách dài không đẩy mất hai lối thoát ở chân. */
  {
    const html = R('admin.html');
    const css = (html.match(/<style[^>]*>([\s\S]*?)<\/style>/) || ['', ''])[1];
    ok(/\.side-scroll\{[^}]*overflow-y:auto/.test(css),
      'admin.html: .side-scroll phải là vùng CUỘN (bố cục SidebarContent của shadcn)');
    ok(/\.sidebar\{[^}]*flex-direction:column/.test(css),
      'admin.html: .sidebar phải là flex column ba vùng (brand · scroll · foot)');
    ok(/\.side-foot\{[^}]*border-top:1px solid var\(--bd\)/.test(css),
      'admin.html: chân panel phải có vạch tóc ngăn với danh sách (SidebarFooter)');
    /* 09/12/2026 — PHƯƠNG ÁN C “TẠP CHÍ”: hàng đang chọn là CHỮ SON + VẠCH 2px,
       KHÔNG nền, cùng ngôn ngữ với drawer đọc. */
    ok(/\.nav-item\.on\{[^}]*background:transparent/.test(css)
      && /\.nav-item\.on\{[^}]*color:var\(--acc\)/.test(css),
      'admin.html: hàng đang chọn phải là chữ --acc trên nền trong suốt (phương án C)');
    /* 29/12/2026 (vòng 19) — owner chốt: sidebar admin = bản sao ngôn ngữ
       “mnav” trang chủ. Vạch 2px inset (đúng chuần mnav) quay lại, và lý do
       “dấu ngoặc” 09/12 hoá ra KHÔNG phải do inset mà do border-radius:8px
       cắt đầu vạch ⇒ .nav-item nay border-radius:0 và rule .on::before bị xoá
       hẳn. Hợp đồng khoá: chữ son + vạch inset 2px + radius 0 + hover không
       nền, đúng src/cz.css .mnav a(.on). */
    ok(/\.nav-item\.on\{[^}]*box-shadow:inset 2px 0 0 var\(--acc\)/.test(css),
      'admin.html: hàng đang chọn phải có vạch son 2px inset — y hệt mnav trang chủ');
    ok(/\.nav-item\{[^}]*border-radius:0;/.test(css),
      'admin.html: hàng nav border-radius:0 (vạch inset thẳng tuyệt đối, không thể cong như “dấu ngoặc”)');
    ok(!/\.nav-item\.on::before\{/.test(css),
      'admin.html: luật .nav-item.on::before (pill) đã xoá — vạch chỉ vẽ bằng box-shadow inset như mnav');
    ok(/\.nav-item\.on \.i\{[^}]*color:var\(--acc\)/.test(css),
      'admin.html: icon của hàng đang chọn phải là --acc');
    ok(/--acc-line:#/.test(css), 'admin.html: phải khai token --acc-line (viền hàng đang chọn)');
    /* vòng 3: nhãn nhóm dùng gạch ngắn ::after, KHÔNG vạch kẻ (vạch ở mọi nhóm
       biến panel thành bảng biểu — đúng phản hồi “quá xấu” của chủ trang). */
    /* Chỉ soi LUẬT GỐC `.nav-group+.nav-group{…}`: các bản trong
       `.app.collapsed …` / `body.force-drawer …` là của chế độ rail (nhãn bị ẩn
       nên vạch ngăn vẫn có nghĩa ở đó) — không tính. */
    /* `\.` không khớp `\n` nên không dùng lookbehind `(?:^|\})`; lấy khối đầu
       tiên rồi cắt theo dấu `}` — CSS ở đây là một dòng đã minify. */
    const ngBase = (css.match(/\.nav-group\+\.nav-group\{([^}]*)\}/) || [])[1] || '';
    /* 09/12/2026 — CHỦ TRANG ĐỔI CHỦ TRƯƠNG: “Nav bar admin phải giống trang
       chủ nha.” Ba luật dưới đây từng khoá bản admin RIÊNG (serif thường,
       --mut, kẻ ở cuối nhóm); nay chúng đổi thành khoá ĐÚNG hệ của nav đọc, và
       bài t_nav_parity.js so số đo hai tệp với nhau. */
    ok(/\.nav-group>\.lb\{[^}]*font-family:var\(--head\)/.test(css)
      && /\.nav-group>\.lb\{[^}]*text-transform:uppercase/.test(css)
      && /\.nav-group>\.lb\{[^}]*letter-spacing:\.12em/.test(css),
      'admin.html: nhãn nhóm = serif IN HOA 11px thưa .12em như .mnav .nav-cap (nav đọc)');
    ok(/\.nav-group>\.lb\{[^}]*color:var\(--dim\)/.test(css),
      'admin.html: nhãn nhóm ở bậc --dim — mờ hơn chữ mục, không lẫn với mục (bản --mut trông như một mục)');
    ok(/\.nav-group>\.lb::after\{[^}]*background:var\(--bd\)/.test(css),
      'admin.html: kẻ ngăn nhóm phải ở .lb::after (dính vào NHÃN, như .mnav .nav-cap::after)');
    ok(!/\.nav-group>\.nav-item:last-of-type\{border-bottom/.test(css),
      'admin.html: KHÔNG kẻ dưới hàng cuối của nhóm (lỗi “title phân loại bị dìm” đã sửa ở nav đọc)');
    ok(ngBase !== '' && !/border-top/.test(ngBase),
      'admin.html: LUẬT GỐC .nav-group+.nav-group không được có border-top (thấy “' + ngBase.slice(0, 70) + '”)');
    const side = dom.window.document.querySelector('#sidebar');
    ok(side && side.querySelector('.side-scroll[role="navigation"]'),
      'admin.html: vùng cuộn phải có role="navigation" + aria-label (máy đọc biết đây là điều hướng)');
    const foot = side && side.querySelector('.side-foot .note .dot');
    ok(!!foot, 'admin.html: chân panel phải có chấm trạng thái phiên cạnh câu ghi KV');
    /* 08/12/2026 — BỐN NHÓM, KHÔNG PHẢI NĂM/SÁU. Nhóm một-mục ăn thêm ~36px
       (đệm + vạch + nhãn) mà chỉ đựng một dòng ⇒ panel cao quá màn 768px và
       phải cuộn. Homepage CMS đã về nhóm Tổng quan. Khoá cả số nhóm lẫn việc
       nhóm Tổng quan có ĐÚNG HAI mục, để không ai lặng lẽ tách lại. */
    const groups = side ? [...side.querySelectorAll('.nav-group')] : [];
    ok(groups.length === 4, 'admin.html: sidebar phải còn đúng 4 nhóm (thấy ' + groups.length + ')');
    const topGroup = groups[0];
    ok(topGroup && topGroup.querySelectorAll('.nav-item').length === 2 &&
      /Tổng quan/i.test((topGroup.querySelector('.lb') || {}).textContent || ''),
      'admin.html: nhóm “Tổng quan” phải gồm Dashboard + Homepage CMS');
    /* Không mục nào được mất: 15 mục (13 của bản mẫu + Thể loại + Hội viên). */
    /* 08/12/2026 (vòng 2) — BA BẬC HẠ NHỊP THEO CHIỀU CAO phải có mặt trong
       admin.html. Đo bằng Chromium thật: trước khi có chúng, 1366x768 tràn 45px
       và 1280x720 tràn 93px ⇒ sidebar admin vẫn phải cuộn dù đã gộp nhóm.
       Khớp cả THỨ TỰ: bậc hạ nhịp phải nằm SAU luật `min-height:44px` của máy
       chạm, không thì bị đè (đã mắc đúng lỗi này một lần). */
    ok(/@media \(max-height:800px\)/.test(css) && /@media \(max-height:740px\)/.test(css)
      && /@media \(max-height:600px\)/.test(css),
      'admin.html: thiếu bậc @media (max-height:) cho sidebar — panel sẽ phải cuộn ở màn 768px');
    /* 08/12/2026 — SO THỨ TỰ TRÊN CSS ĐÃ BỎ CHÚ THÍCH, không bám vào câu chữ
       trong chú thích nữa. Lý do: bản build có thể rút chú thích CSS để giữ
       ngân sách tải trang (xem tools/build_admin_html.mjs, cờ
       CZ_ADMIN_STRIP_CSS_COMMENTS) — khi đó mốc “HẠ NHỊP CHO CỬA SỔ THẤP” biến
       mất và bài kiểm đỏ oan dù thứ tự luật vẫn ĐÚNG. So bằng chính hai luật. */
    const cssNoCmt = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const iRow44 = cssNoCmt.indexOf('.nav-item{min-height:44px}');
    const iLowBreak = cssNoCmt.indexOf('@media (pointer:coarse) and (max-height:860px)');
    ok(iRow44 > 0 && iLowBreak > iRow44,
      'admin.html: bậc hạ nhịp cho cửa sổ thấp phải đứng SAU luật min-height:44px của máy chạm (cùng độ ưu tiên ⇒ luật sau mới thắng)');
    /* 23/12/2026: 15 mục — thêm tab “Hội viên” (bàn quản gói VIP) */
    ok(side && side.querySelectorAll('.nav-item').length === 15,
      'admin.html: sidebar phải còn đủ 15 mục (thấy ' + (side ? side.querySelectorAll('.nav-item').length : 0) + ')');
  }

  /* nhãn chương thì mockup tự chuẩn hoá lại theo số chương (hành vi sẵn có,
     không liên quan ngày) — ca kiểm nhãn nằm ở t_admin_updated_guard.js */
  /* ---- mergeNewerUpdated phải cứu SỐ CHƯƠNG, không chỉ NGÀY (sự cố 19–21/11) ----
     Bản RAM của admin là ảnh chụp lúc mở trang. Bản cũ của hàm này chỉ chép lại
     `updated` từ KV, nên số chương cũ trong RAM vẫn thắng ⇒ web hiện lại số cũ,
     và ngày cũng lùi theo. Ca này kiểm trực tiếp hàm đó. */
  if (typeof w.mergeNewerUpdated === 'function') {
    const next = { lib: [{ slug: 'x', chapters: 6, countLabel: '6/6', updated: '2026-11-15' }] };
    const cur = { lib: [{ slug: 'x', chapters: 7, countLabel: '7/7', updated: '2026-11-21', pending: 0 }] };
    w.mergeNewerUpdated(next, cur);
    ok(Number(next.lib[0].chapters) === 7,
      'mergeNewerUpdated không cứu số chương (giữ ' + next.lib[0].chapters + ', phải 7)');
    ok(String(next.lib[0].updated) === '2026-11-21',
      'mergeNewerUpdated không cứu ngày (giữ ' + next.lib[0].updated + ', phải 2026-11-21)');
    /* ngày chỉ tiến: RAM mới hơn thì giữ của RAM */
    const next2 = { lib: [{ slug: 'y', chapters: 7, updated: '2026-12-01' }] };
    const cur2 = { lib: [{ slug: 'y', chapters: 7, updated: '2026-11-21' }] };
    w.mergeNewerUpdated(next2, cur2);
    ok(String(next2.lib[0].updated) === '2026-12-01',
      'mergeNewerUpdated kéo lùi ngày mới hơn (' + next2.lib[0].updated + ')');
  } else {
    ok(false, 'không thấy window.mergeNewerUpdated — admin-real.js phải xuất hàm này để kiểm');
  }

  /* ---- LƯU BỘ không được ghi đè số chương cũ (ca thật 20/11) ----
     ĐÚNG THỨ TỰ THẬT: mở admin + mở bộ (RAM 38 chương) → đăng thêm chương ở
     NƠI KHÁC (tab khác / nhập từ Blogger ⇒ bản lưu thành 39, RAM vẫn 38) →
     bấm Lưu bộ. Đường cũ ghi `chapters: 38` trở lại KV: web lại hiện số cũ. */
  {
    nav('thu-vien'); await tick(4);
    w.selectBook('bake-love-feelings'); await tick(8);
    nav('sua-bo'); await tick(4);
    const ramBook = S().books.find((b) => b.id === 'bake-love-feelings') || {};
    const ramCh = Number(ramBook.ch) || 0;
    /* đăng thêm 1 chương "ở nơi khác": bản lưu VÀ registry KV cùng tiến (đúng
       như Worker làm: mỗi lần lưu chương đều syncCountToRegistry), chỉ RAM của
       admin là còn cũ. Trước đây ca này chỉ sửa bản lưu nên Worker "chữa hộ"
       bằng số chương registry — không giống thực tế. */
    const bk2 = KV.books['bake-love-feelings'];
    bk2.chapters.push({ t: 'Chương đăng ngoài admin', html: '<p>mới</p>' });
    const realCh = bk2.chapters.length;
    const mKv = (KV.registry.lib || []).find((m) => m.slug === 'bake-love-feelings');
    if (mKv) { mKv.chapters = realCh; mKv.countLabel = realCh + '/' + realCh; mKv.updated = '2026-11-20'; }
    if (typeof w.saveEdit === 'function') {
      w.saveEdit(); await tick(14);
      const mAfter = (KV.registry.lib || []).find((m) => m.slug === 'bake-love-feelings') || {};
      ok(Number(mAfter.chapters) === realCh,
        'Lưu bộ ghi đè số chương cũ (' + mAfter.chapters + ' thay vì ' + realCh + ', RAM có ' + ramCh + ')');
    } else ok(false, 'không gọi được Lưu bộ (window.saveEdit)');
  }


  nav('kiem-tra-du-lieu');
  ok(w.CZ_MOCKUP.SAMPLE_ISSUES.length > 0, 'Kiểm tra dữ liệu quét registry thật');
  const issueSel = $('[data-role="issue-filter"]');
  issueSel.value = 'bad';
  issueSel.dispatchEvent(new w.Event('change', { bubbles: true }));
  const badCount = w.CZ_MOCKUP.SAMPLE_ISSUES.filter(x => (x.lv || 'warn') === 'bad').length;
  ok(S().issueLv === 'bad' && $('#view').textContent.includes(badCount + ' / '),
    'lọc mức độ Kiểm tra dữ liệu xử lý change và hiện đúng số dòng');
  const issueSelAgain = $('[data-role="issue-filter"]');
  issueSelAgain.value = 'all';
  issueSelAgain.dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(S().issueLv === 'all', 'bỏ lọc mức độ bằng change');
  ok(errors.length === 0, '0 lỗi JS ở các luồng ghi: ' + errors.join(' | '));

  /* ---- 6b · Tab Chương và Nhật ký: những chỗ trước đây KHÔNG dùng được ---- */
  /* (a) Thư viện có nút mở thẳng tab Chương của đúng bộ — trước phải sang tab
     Chương rồi lần trong select 67 dòng. */
  /* Mồi mỗi bộ trong registry một book 2 chương (1 xuất bản + 1 nháp) để luồng
     chương có dữ liệu thật; bộ nào đã có book thì giữ nguyên. */
  (registry.lib || []).forEach((b) => {
    if (!b || !b.slug || KV.books[b.slug]) return;
    KV.books[b.slug] = {
      title: b.title || b.slug, slug: b.slug,
      chapters: [
        { t: 'Chương 1', html: '<p>đã đăng</p>', status: 'published' },
        { t: 'Chương 2 nháp', html: '<p>chưa xuất bản</p>', status: 'draft' }
      ]
    };
  });
  nav('thu-vien');
  await tick(4);
  const changeRole = (role, value) => {
    const el = $('[data-role="' + role + '"]');
    if (!el) throw new Error('không thấy select ' + role);
    el.value = value;
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  changeRole('lib-adult', '1');
  const adultCount = S().books.filter(b => b.adult).length;
  ok(S().lib.adult === '1' && w.document.querySelectorAll('#view tbody tr').length === Math.min(20, adultCount),
    'lọc Thư viện 18+ hoạt động với dữ liệu khớp');
  changeRole('lib-lock', '1');
  const lockedCount = S().books.filter(b => b.lock).length;
  ok(S().lib.lock === '1' && w.document.querySelectorAll('#view tbody tr').length === Math.min(20, lockedCount),
    'lọc Thư viện bộ khóa hoạt động với dữ liệu khớp');
  changeRole('lib-vis', 'public');
  const publicCount = S().books.filter(b => (b.vis || 'public') === 'public' && b.adult && b.lock).length;
  ok(S().lib.vis === 'public' && w.document.querySelectorAll('#view tbody tr').length === Math.min(20, publicCount),
    'lọc Thư viện hiển thị hoạt động kết hợp các lọc đang chọn');
  changeRole('lib-sort', 'az');
  const sortedTitle = S().books.filter(b => (b.vis || 'public') === 'public' && b.adult && b.lock)
    .sort((a, b) => a.t.localeCompare(b.t, 'vi'))[0].t;
  ok(S().lib.sort === 'az' && $('#view tbody tr .strong').textContent === sortedTitle,
    'sắp xếp Thư viện A–Z thay đổi thứ tự đúng');
  click('[data-act="reset-lib"]');
  await tick(2);
  const chBtn = $('[data-act="open-chapters"]');
  ok(!!chBtn, 'Thư viện có nút “Chương” trên từng dòng');
  const chSlug = chBtn.dataset.id;
  chBtn.click();
  await tick(10);
  ok(S().route === 'chuong' && S().chapterBook === chSlug, 'nút “Chương” mở tab Chương với đúng bộ (' + S().route + '/' + S().chapterBook + ')');
  ok(!$('[data-role="chapter-book"]') || $('[data-role="chapter-book"]').value === chSlug, 'ô chọn bộ trong tab Chương khớp bộ vừa mở (' + (($('[data-role="chapter-book"]') || {}).value) + ' vs ' + chSlug + ')');
  const chCount = S().chapters.length;
  ok(chCount > 0, 'tab Chương nạp được chương của bộ (nhận ' + chCount + ')');

  /* (b) Tìm chương: gõ tới đâu lọc tới đó, KHÔNG dựng lại cả trang (giữ focus). */
  const q = $('#chapterQuery');
  ok(!!q, 'tab Chương có ô tìm chương');
  const rowsShown = () => w.document.querySelectorAll('#chapterListBody .list-item.ch').length;
  ok(rowsShown() === chCount, 'chưa lọc ⇒ hiện đủ ' + chCount + ' chương (nhận ' + rowsShown() + ')');
  q.focus();
  q.value = 'zzz-khong-co-chuong-nao';
  q.dispatchEvent(new w.Event('input', { bubbles: true }));
  await tick(2);
  ok(w.document.activeElement === q, 'ô tìm chương giữ focus khi đang gõ (không redraw toàn trang)');
  ok(/Không có chương nào khớp/.test($('#chapterListBody').textContent), 'tìm không ra ⇒ nói rõ “Không có chương nào khớp”');
  ok(rowsShown() === 0, 'tìm không ra ⇒ 0 dòng (nhận ' + rowsShown() + ')');
  const title0 = String((S().chapters[0] && S().chapters[0].t) || '');
  q.value = title0.slice(0, Math.min(6, title0.length));
  q.dispatchEvent(new w.Event('input', { bubbles: true }));
  await tick(2);
  ok(rowsShown() >= 1 && rowsShown() <= chCount, 'tìm theo tên chương ra ' + rowsShown() + '/' + chCount + ' dòng');
  const cntTxt = $('#chapterListCount').textContent.trim();
  const wantCnt = rowsShown() === chCount ? String(chCount) + ' chương' : rowsShown() + '/' + chCount + ' chương';
  ok(cntTxt.indexOf(wantCnt) === 0, 'đếm chương hiện đúng “' + wantCnt + '” khi đang lọc (nhận: ' + cntTxt + ')');
  q.value = '';
  q.dispatchEvent(new w.Event('input', { bubbles: true }));
  q.dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(3);

  /* (c) Lọc theo trạng thái chương. */
  /* đổi bộ lọc ⇒ cả trang dựng lại, nên mỗi lần phải LẤY LẠI nút (node cũ đã rời DOM) */
  const chip = (f) => [...w.document.querySelectorAll('[data-act="chapter-filter"]')].find((b) => b.dataset.f === f);
  ok(w.document.querySelectorAll('[data-act="chapter-filter"]').length >= 4, 'có nút lọc chương theo trạng thái');
  chip('published').click();
  await tick(3);
  const nPub = (S().chapters || []).filter((c) => String(c.s || 'published').toLowerCase() === 'published').length;
  ok(S().chapterFilter === 'published' && rowsShown() === nPub, 'lọc “Xuất bản” hiện đúng ' + nPub + ' chương (nhận ' + rowsShown() + ')');
  ok(chip('published').getAttribute('aria-pressed') === 'true', 'nút lọc đang chọn có aria-pressed="true"');
  chip('draft').click();
  await tick(3);
  const nDraft = (S().chapters || []).filter((c) => String(c.s || '').toLowerCase() === 'draft').length;
  ok(rowsShown() === nDraft, 'lọc “Nháp” hiện đúng ' + nDraft + ' chương (nhận ' + rowsShown() + ')');
  chip('all').click();
  await tick(3);
  ok(rowsShown() === chCount, 'bỏ lọc ⇒ trở lại đủ ' + chCount + ' chương');

  /* (d) Bộ chưa có dữ liệu (404) ≠ lỗi tải; lỗi tải phải có role=alert + Thử lại. */
  const bkSlug = 'bake-love-feelings';
  const bkBackup = KV.books[bkSlug];
  const pickBook = async (slug) => {
    const sel = $('[data-role="chapter-book"]');
    sel.value = slug;
    sel.dispatchEvent(new w.Event('change', { bubbles: true }));
    await tick(10);
  };
  delete KV.books[bkSlug];
  await pickBook(bkSlug);
  const err404 = $('#chapterLoadError');
  ok(!!err404 && /Bộ này chưa có dữ liệu chương/.test(err404.textContent), 'book 404 ⇒ “Bộ này chưa có dữ liệu chương” (nhận: ' + ((err404 && err404.textContent) || '<không có>').slice(0, 120) + ')');
  ok(err404 && !err404.querySelector('[role="alert"]'), '404 KHÔNG dùng role="alert" (không phải lỗi)');
  ok(!/Không tải được dữ liệu chương/.test(w.document.getElementById('view').textContent), '404 không bị báo thành lỗi tải');
  KV.books[bkSlug] = bkBackup;
  click('[data-act="retry-chapter"]');
  await tick(12);
  ok(!$('#chapterLoadError') && S().chapters.length > 0, 'Thử lại sau 404 tải được chương (' + S().chapters.length + ')');

  const goodFetch = w.fetch;
  w.fetch = (u, o) => (new RegExp('/api/book/' + bkSlug + '$').test(String(u))
    ? Promise.resolve(resp({ ok: false, error: 'KV tạm lỗi (QA)' }, 500))
    : goodFetch(u, o));
  await pickBook(bkSlug);
  const errBox = $('#chapterLoadError');
  ok(!!errBox && /Không tải được dữ liệu chương/.test(errBox.textContent), 'book 500 ⇒ “Không tải được dữ liệu chương” (nhận: ' + ((errBox && errBox.textContent) || '<không có>').slice(0, 120) + ')');
  ok(errBox && errBox.getAttribute('role') === 'alert', 'lỗi tải có role="alert" để trình đọc màn hình đọc ngay');
  ok(errBox && /KV tạm lỗi \(QA\)/.test(errBox.textContent), 'thông báo lỗi kèm lý do Worker trả về');
  ok(!!$('[data-act="retry-chapter"]'), 'lỗi tải có nút Thử lại');
  w.fetch = goodFetch;
  click('[data-act="retry-chapter"]');
  await tick(12);
  ok(!$('#chapterLoadError'), 'Thử lại thành công ⇒ khung lỗi biến mất');

  /* (e) Nhật ký: bỏ 2 cột vô nghĩa, có lọc loại + tìm chữ. */
  KV.log = [
    { at: '2026-11-03T12:00:00Z', text: 'lưu chương bake-love-feelings #1 (update)', who: 'admin-key', kind: 'chuong', target: 'bake-love-feelings' },
    { at: '2026-11-03T11:00:00Z', text: 'sửa bộ bake-love-feelings', who: 'bien-tap@ssochuz.test' }
  ];
  nav('nhat-ky');
  await tick(3);
  /* nút duy nhất trên đầu tab (không thêm nút “Đọc lại” thứ hai trong card) */
  ok(!!$('#view [data-act="refresh"]'), 'tab Nhật ký có đúng một nút đọc lại ở đầu trang');
  click('#view [data-act="refresh"]');
  await tick(14);
  const th = [...w.document.querySelectorAll('#view table thead th')].map((x) => x.textContent.trim());
  ok(th.length === 4, 'bảng nhật ký còn 4 cột có nghĩa (' + th.join(' · ') + ')');
  ok(!th.some((x) => /Kết quả/.test(x)), 'bỏ cột “Kết quả” (luôn “Thành công”)');
  const logs = w.CZ_MOCKUP.SAMPLE_LOGS;
  ok(logs.length === 2 && logs[0].k === 'chuong' && logs[0].o === 'bake-love-feelings', 'nhật ký giữ kind/target do Worker ghi');
  ok(logs[1].k === 'bo' && logs[1].o === '', 'bản ghi CŨ (chỉ text) vẫn phân loại được và KHÔNG lặp text sang cột Đối tượng');
  ok(logs[0].t === '03/11/2026 19:00' || /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(logs[0].t), 'thời gian nhật ký dạng dd/mm/yyyy hh:mm (' + logs[0].t + ')');
  const bodyTxt = () => $('#logBody').textContent;
  ok(!/Thao tác\s*Thao tác/.test(bodyTxt()), 'không còn hai cột in trùng một chuỗi');
  setVal('logQuery', 'sửa bộ');
  await tick(6);
  ok(!/lưu chương/.test(bodyTxt()) && /sửa bộ/.test(bodyTxt()), 'tìm trong nhật ký lọc đúng dòng (nhận: ' + bodyTxt().slice(0, 120) + ')');
  setVal('logQuery', 'khong-co-gi-khop');
  await tick(6);
  ok(/Không có thao tác nào khớp/.test(bodyTxt()), 'tìm không ra ⇒ trạng thái rỗng có lối thoát');
  setVal('logQuery', '');
  await tick(4);
  click('[data-act="log-kind"][data-k="chuong"]');
  await tick(4);
  ok(S().logKind === 'chuong' && /lưu chương/.test(bodyTxt()) && !/sửa bộ bake/.test(bodyTxt()), 'lọc theo loại “Chương” chỉ còn dòng chương');
  click('[data-act="log-kind"][data-k="all"]');
  await tick(4);
  ok(w.document.querySelectorAll('#logBody tbody tr').length === 2, 'bỏ lọc loại ⇒ lại đủ 2 dòng');

  /* ---- 6c · HỘI VIÊN (23/12/2026): bàn quản gói VIP ngay trong admin ---- */
  const viewTxt = () => $('#view').textContent;
  const setRole = (role, v) => {
    const e = w.document.querySelector('[data-role="' + role + '"]');
    if (!e) throw new Error('không thấy [data-role=' + role + ']');
    e.value = v;
    e.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  nav('hoi-vien'); await tick(6);
  ok(w.document.querySelectorAll('.list-item.mem').length === 3,
    'tab Hội viên: boot đã nạp danh bạ thật (3 bạn đọc, không còn dữ liệu mẫu)');
  ok(/Trần Văn An/.test(viewTxt()) && !/uid-mau/.test(viewTxt()), 'danh bạ hiện tên thật từ Worker, không phải SAMPLE_MEMBERS');
  /* tìm theo email → Worker lọc (không phải lọc mảng mẫu rỗng) */
  setRole('mem-q', 'an@vidu.vn'); await tick(6);
  ok(w.document.querySelectorAll('.list-item.mem').length === 1 && /Trần Văn An/.test(viewTxt()),
    'tìm “an@vidu.vn” hỏi Worker và chỉ còn 1 dòng');
  /* mở hồ sơ gói: hạn + lịch sử đơn ĐẦY ĐỦ */
  click('[data-act="mem-pick"]'); await tick(8);
  ok(S().memSel === 'fb-uid-an' && S().memDetail && S().memDetail.orders.length === 1,
    'mở hồ sơ: memDetail có hạn + 1 đơn lịch sử');
  ok(/VIP đến/.test(viewTxt()) && /SSOQAZX2/.test(viewTxt()) && /Đã thanh toán/.test(viewTxt()),
    'card hồ sơ hiện “VIP đến …”, mã CK và trạng thái đơn — đủ thông tin gói để biết mà cộng');
  /* cộng ngày: chip 90 → POST grant durationDays:90 */
  click('[data-act="mem-days"][data-id="90"]'); await tick(2);
  const vipBefore = VIPS['fb-uid-an'];
  click('[data-act="mem-grant"]'); await tick(8);
  const grantCalls = calls.filter(c => c.p === '/api/membership/admin/grant');
  ok(grantCalls.length === 1 && grantCalls[0].body.durationDays === 90 && grantCalls[0].body.uid === 'fb-uid-an' && grantCalls[0].key,
    'Cộng ngày gửi đúng POST /grant {uid, durationDays:90} kèm x-admin-key');
  ok(VIPS['fb-uid-an'] > vipBefore && S().memDetail.until === VIPS['fb-uid-an'] && /Đã cộng 90 ngày VIP/.test(viewTxt()),
    'sau khi cộng: hạn trong hồ sơ cập nhật theo sổ cái + có dòng báo kết quả');
  ok(S().memDetail.orders.length === 2, 'lịch sử đơn nạp lại sau khi cộng (2 đơn)');
  /* chỉnh hạn chính xác: đặt 15/03/2027 → until = 23:59:59 ngày đó */
  click('[data-act="mem-mode"][data-id="fix"]'); await tick(2);
  setRole('mem-date', '2027-03-15');
  click('[data-act="mem-setdate"]'); await tick(8);
  const adjCalls = () => calls.filter(c => c.p === '/api/membership/admin/adjust');
  const wantUntil = new w.Date(2027, 2, 15, 23, 59, 59, 999).getTime();
  ok(adjCalls().length === 1 && adjCalls()[0].body.until === wantUntil && !adjCalls()[0].body.revoke,
    'Chỉnh hạn gửi POST /adjust until = cuối ngày 15/03/2027 (nhận: ' + JSON.stringify(adjCalls()[0] && adjCalls()[0].body) + ')');
  ok(/Đã đặt hạn đến 23:59 15\/03\/2027/.test(viewTxt()), 'dòng báo nêu rõ mốc hạn mới');
  /* thu hồi 2 bước: cú đầu CHỈ lên đạn, cú hai mới gọi API */
  click('[data-act="mem-mode"][data-id="revoke"]'); await tick(2);
  const nAdj = adjCalls().length;
  click('[data-act="mem-revoke"]'); await tick(2);
  ok(adjCalls().length === nAdj && /Bấm lần nữa để THU HỒI/.test(viewTxt()),
    'cú bấm thu hồi ĐẦU chỉ lên đạn, chưa gọi API');
  click('[data-act="mem-revoke"]'); await tick(8);
  ok(adjCalls().length === nAdj + 1 && adjCalls()[nAdj].body.revoke === true && /Đã thu hồi gói Hội viên/.test(viewTxt()),
    'cú bấm thứ hai gửi {revoke:true} và báo đã thu hồi');
  ok(VIPS['fb-uid-an'] <= Date.now() + 1000 && /Chưa có gói/.test(viewTxt()), 'sau thu hồi: sổ cái hết hạn ngay, card hiện “Chưa có gói”');
  /* mở hồ sơ theo ô tìm (email chưa có trong danh bạ đang lọc) */
  setRole('mem-q', 'chi@vidu.vn'); await tick(6);
  click('[data-act="mem-pick-q"]'); await tick(8);
  ok(S().memSel === 'fb-uid-chi' && S().memDetail && S().memDetail.orders.length === 0 && /Chưa có đơn nào/.test(viewTxt()),
    '“Mở theo ô tìm” phân giải email → uid thật và hiện hồ sơ trống đúng cách');

  /* ---- 7 · không có key ⇒ chặn ghi ---- */
  const n0 = calls.length;
  S().conn = 'static';
  nav('them-bo');
  setVal('nb-t', 'Không được ghi'); setVal('nb-slug', 'khong-duoc-ghi'); setVal('nb-a', 'QA');
  click('[data-act="submit-new"]'); await tick(4);
  ok(!KV.books['khong-duoc-ghi'] && !calls.slice(n0).some(c => c.method === 'PUT'), 'chế độ chỉ đọc không phát sinh PUT');

  /* ---- 8 · dọn dẹp bản sao ---- */
  ok(!fs.existsSync(path.join(ROOT, 'admin-cu.html')), 'admin-cu.html đã bị xoá');
  ok(!/\/admin-cu/.test(R('_headers')), '_headers không còn luật bản sao');
  ok(!/^\/admin\s+\/mockup/m.test(R('_redirects')), '_redirects không còn rewrite /admin → mockup');
  ok(/admin-real\.js/.test(R('_headers')), '_headers có rule cho admin-real.js');
  ok(!/ADMIN_KEY_QA|ten-worker/.test(realJs), 'admin-real.js không hardcode key/URL Worker');
  ok(headerViolations.length === 0, 'toàn bộ ' + calls.length + ' request (kể cả PUT/DELETE/PATCH) đều an toàn preflight CORS');

  /* ---- 9 · prototype vẫn là bản MẪU ---- */
  const mockHtml = R('mockup/ssochuz-admin-mockup.html');
  const e2 = [];
  const vc2 = new VirtualConsole();
  vc2.on('jsdomError', x => e2.push(String((x && x.message) || x)));
  const dom2 = new JSDOM(mockHtml, { url: 'https://ssochuz.pages.dev/admin-mockup', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc2 });
  dom2.window.fetch = () => { e2.push('PROTOTYPE_CALLED_FETCH'); return Promise.reject(new Error('no')); };
  await sleep(120);
  ok(typeof dom2.window.CZ_MOCKUP === 'undefined', 'prototype không có CZ_MOCKUP');
  ok(!/<script[^>]+src="\/admin-real\.js/.test(mockHtml), 'prototype không nạp admin-real.js');
  ok(!e2.some(x => x.indexOf('PROTOTYPE_CALLED_FETCH') >= 0), 'prototype không gọi fetch');
  ok(e2.length === 0, 'prototype 0 lỗi JS: ' + e2.join(' | '));

  /* Tài liệu lịch sử được tải riêng chỉ khi chủ động mở modal, vẫn render đầy đủ. */
  click('[data-act="docs"]');
  await tick(3);
  ok(calls.filter(c => c.p === '/admin-docs').length === 1, 'mở tài liệu mới phát sinh đúng một GET fragment');
  ok($('#modalRoot').textContent.includes('QA DOCS SENTINEL'), 'modal tài liệu hiển thị nội dung vừa tải');

  console.log(JSON.stringify({
    bai: 't_admin_real.js / vòng 10',
    dat: 0, loi: bad.length,
    soRequestToiWorkerGia: calls.length,
    errors0: bad.concat(errors)
  }, null, 1));
  if (bad.length) console.log('CÒN LỖI:\n - ' + bad.join('\n - '));
  w.close(); dom2.window.close();
  process.exit(bad.length ? 1 : 0);
})().catch(e => {
  console.log(JSON.stringify({ errors0: ['harness: ' + (e && e.stack || e)].concat(bad) }, null, 1));
  process.exit(2);
});

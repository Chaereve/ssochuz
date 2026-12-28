/* ============================================================================
   t_admin_vip_desk.js · BÀN KIỂM DUYỆT ĐƠN VIP TRONG ADMIN (26/12/2026)
   ----------------------------------------------------------------------------
   Vì sao có: tab Hội viên trước chỉ xem được lịch sử đơn của TỪNG người đã mở
   hồ sơ — đơn chờ của người lạ thì vô hình; webhook trượt một phát là tiền
   treo không ai biết, chủ trang phải mò UID cấp tay. Nay tab có:
     · dải số liệu (VIP hiệu lực / đơn chờ / đơn trả 30 ngày / tiền thật 30 ngày)
     · bảng "Đơn VIP khắp hệ thống" + lọc Tất cả/Chờ/Đã thanh toán
     · nút "Duyệt tay" 2 bước (như Thu hồi) trên đơn chờ → POST
       /api/membership/admin/settle {id: mã CK} rồi đọc lại đơn + số liệu.
   Bài này khoá 3 tầng:
     1. NGUỒN PHÁT HÀNH: admin.html không mang đơn mẫu (SAMPLE_MEM_ORDERS=[]),
        admin-real.js có đủ loadMemOrders/loadMemStats/mem-settle.
     2. PROTOTYPE (mockup, jsdom): dữ liệu mẫu hiện đủ — 4 ô số liệu, 3 đơn,
        lọc "Chờ chuyển khoản" còn 1, Duyệt tay bước 1 chỉ lên đạn, bước 2 mới
        đổi paid + cộng hạn cho người + trừ số đơn chờ.
     3. ONLINE (admin.html + admin-real.js, jsdom): đơn nạp từ Worker, Duyệt
        tay bước 1 KHÔNG gọi API, bước 2 POST đúng {id}, xong đọc lại đơn +
        số liệu và bảng đổi sang "Đã thanh toán".
   Chạy:  node tests/t_admin_vip_desk.js  (cần jsdom: cd tests && npm ci)
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };

const PROD = read('admin.html');
const MOCK = read('mockup/ssochuz-admin-mockup.html');
const REAL = read('admin-real.js');

/* ------------------------------------------------ 1 · NGUỒN PHÁT HÀNH */
ok(/const SAMPLE_MEM_ORDERS = \[\]/.test(PROD) && /const SAMPLE_MEM_STATS = null/.test(PROD),
  'admin.html phát hành phải xoá đơn/số liệu mẫu (SAMPLE_MEM_ORDERS=[], SAMPLE_MEM_STATS=null)');
ok(PROD.indexOf('SSOMAU2') < 0, 'admin.html không được mang mã đơn mẫu SSOMAU2x');
ok(MOCK.indexOf('SSOMAU22') > 0, 'mockup phải còn đơn mẫu cho prototype');
['/api/membership/admin/orders', '/api/membership/admin/stats', '/api/membership/admin/settle']
  .forEach((p) => ok(REAL.indexOf(p) >= 0, 'admin-real.js phải gọi ' + p));
ok(/'mem-settle'/.test(REAL) && /'mem-ordreload'/.test(REAL),
  'admin-real.js phải đè handler mem-settle + mem-ordreload (bản mockup chỉ mô phỏng)');

function makeDom(html, onlineFetch) {
  const errs = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errs.push('jsdom: ' + ((e && e.message) || e)));
  vc.on('error', (...a) => errs.push('console.error: ' + a.join(' ')));
  const dom = new JSDOM(html, { url: 'https://ssochuz.pages.dev/admin',
    runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    /* render() của mockup cuộn về đầu khi đổi route — jsdom không cài đặt
       window.scrollTo thật sự; stub TRƯỚC khi script trang chạy (beforeParse),
       không thì lượt render đầu tiên đã ghi jsdomError vào errs. */
    beforeParse(w) {
      w.Element.prototype.scrollIntoView = function () {};
      w.scrollTo = () => {};
    } });
  const w = dom.window, D = w.document;
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.scrollTo = () => {};
  if (onlineFetch) w.fetch = onlineFetch;
  return { w, D, errs };
}

async function main() {
  /* ------------------------------------------------ 2 · PROTOTYPE (mockup) */
  /* mockup không có cầu nối window.CZ_MOCKUP (build mới chèn) — soi thuần DOM,
     điều hướng bằng hàm toàn cục navigate() mà chính nav dùng. */
  {
    const { w, D, errs } = makeDom(MOCK, null);
    await sleep(300);
    ok(typeof w.navigate === 'function', 'PROTO: có navigate()');
    w.navigate('hoi-vien'); await sleep(200);
    const statOf = (label) => [...D.querySelectorAll('#view .mem-stat')]
      .map((el) => el.textContent).find((t) => t.indexOf(label) >= 0) || '';
    ok(D.querySelectorAll('#view .mem-stat').length === 4, 'PROTO: dải số liệu 4 ô');
    ok(/1/.test(statOf('Đơn chờ chuyển khoản')), 'PROTO: ô "Đơn chờ chuyển khoản" = 1 (đơn mẫu)');
    const cards = [...D.querySelectorAll('#view .card-hd h3')].map((h) => h.textContent.trim());
    ok(cards.indexOf('Đơn VIP khắp hệ thống') >= 0, 'PROTO: có thẻ "Đơn VIP khắp hệ thống"');
    const ordRows = () => [...D.querySelectorAll('#view .card:last-of-type tbody tr')];
    ok(ordRows().length === 3, 'PROTO: bảng đơn 3 dòng mẫu (thấy ' + ordRows().length + ')');
    ok((D.getElementById('view').textContent || '').indexOf('duyệt tay') >= 0,
      'PROTO: đơn cấp tay mẫu phải mang nhãn "duyệt tay"');
    /* lọc đơn chờ */
    const tabPend = [...D.querySelectorAll('#view [data-act="mem-ordfilter"]')].find((b) => b.dataset.id === 'pending');
    ok(!!tabPend, 'PROTO: có nút lọc Chờ chuyển khoản');
    tabPend.click(); await sleep(80);
    ok(ordRows().length === 1, 'PROTO: lọc pending còn 1 dòng (thấy ' + ordRows().length + ')');
    const settleBtn = D.querySelector('#view [data-act="mem-settle"]');
    ok(!!settleBtn && settleBtn.dataset.id === 'SSOMAU22', 'PROTO: đơn chờ SSOMAU22 có nút Duyệt tay');
    /* bước 1: chỉ lên đạn — đơn vẫn pending */
    settleBtn.click(); await sleep(80);
    const armBtn = D.querySelector('#view [data-act="mem-settle"]');
    ok(!!armBtn && /duyệt THẬT/.test(armBtn.textContent), 'PROTO: cú bấm đầu chỉ lên đạn, nút đổi lời');
    ok(ordRows().length === 1 && (ordRows()[0].textContent || '').indexOf('Chờ chuyển khoản') >= 0,
      'PROTO: sau cú bấm đầu đơn VẪN pending');
    /* bước 2: duyệt thật (mô phỏng) */
    armBtn.click(); await sleep(80);
    ok(ordRows().length === 0 || (D.getElementById('view').textContent || '').indexOf('sạch bàn') >= 0,
      'PROTO: sau cú bấm hai, khay pending rỗng ("sạch bàn")');
    ok(/0/.test(statOf('Đơn chờ chuyển khoản')), 'PROTO: ô đơn chờ về 0');
    const tabPaid = [...D.querySelectorAll('#view [data-act="mem-ordfilter"]')].find((b) => b.dataset.id === 'paid');
    tabPaid.click(); await sleep(80);
    const paidTxt = [...D.querySelectorAll('#view .card:last-of-type tbody tr')].map((r) => r.textContent).join(' | ');
    ok(paidTxt.indexOf('SSOMAU22') >= 0 && paidTxt.indexOf('Đã thanh toán') >= 0,
      'PROTO: SSOMAU22 chuyển sang khay Đã thanh toán');
    /* người B được cộng gói: mở hồ sơ từ nút Hồ sơ của chính dòng đơn */
    const hosoBtn = [...D.querySelectorAll('#view .card:last-of-type [data-act="mem-pick"]')].find((b) => b.dataset.id === 'uid-mau-002');
    ok(!!hosoBtn, 'PROTO: dòng đơn có nút Hồ sơ trỏ đúng chủ đơn');
    hosoBtn.click(); await sleep(80);
    const bigTxt = (D.querySelector('#view .mem-status .big') || {}).textContent || '';
    ok(bigTxt.indexOf('VIP đến') >= 0, 'PROTO: hồ sơ B sau duyệt phải "VIP đến …" (thấy "' + bigTxt + '")');
    ok(errs.length === 0, 'PROTO: 0 lỗi JS — ' + errs.slice(0, 3).join(' | '));
  }

  /* ------------------------------------------------ 3 · ONLINE (real.js) */
  {
    const resp = (x, st = 200) => ({ ok: st < 400, status: st,
      headers: { get: (n) => (n === 'content-type' ? 'application/json' : '') },
      json: async () => x, text: async () => JSON.stringify(x) });
    const vnFold = (x) => String(x || '').toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd');
    /* danh bạ 60 người — đủ để phân trang 25/trang ×3 và lọc 3 VIP */
    const DIR60 = Array.from({ length: 60 }, (_, i) => {
      const vip = i % 20 === 0;
      return { uid: 'u-' + i, name: 'Người ' + String(i).padStart(2, '0'), email: 'n' + i + '@x.vn',
        vip, until: vip ? Date.now() + 30 * 86400000 : 0, at: Date.now() - i };
    });
    const userRequests = [];
    let ORDERS = [
      { referenceCode: 'SSOTEST99', orderId: 'id-99', uid: 'sb-tho-cu', ownerUid: 'fb-tho', name: 'Thỏ Trắng', email: 'tho@x.vn', amount: 28000, durationDays: 90, status: 'pending', createdAt: Date.now() - 60000, settledAt: 0, manual: false },
      { referenceCode: 'SSOTEST88', orderId: 'id-88', uid: 'fb-meo', ownerUid: 'fb-meo', name: 'Mèo Bự', email: 'meo@x.vn', amount: 10000, durationDays: 30, status: 'paid', createdAt: Date.now() - 86400000, settledAt: Date.now() - 86000000, manual: true },
    ];
    let STATS = { ok: true, vipActive: 1, pending: 1, paid30: 1, revenue30: 0 };
    const settleBodies = [];
    const fetchMock = (u, o = {}) => {
      const url = new URL(String(u), 'https://ssochuz.pages.dev'), p = url.pathname;
      if (p === '/api/health') return Promise.resolve(resp({ ok: true }));
      if (p === '/api/whoami') return Promise.resolve(resp({ ok: true, role: 'super_admin' }));
      if (p === '/api/registry') return Promise.resolve(resp({ books: [], settings: {} }));
      if (p === '/api/admin/comments') return Promise.resolve(resp({ ok: true, comments: [] }));
      if (p === '/api/admin/reports') return Promise.resolve(resp({ ok: true, items: [] }));
      if (p === '/api/admin/stats') return Promise.resolve(resp({ ok: true, items: {}, days: [] }));
      if (p === '/api/admin/log') return Promise.resolve(resp({ ok: true, items: [] }));
      if (p === '/api/admin/kv') return Promise.resolve(resp({ ok: true, writesToday: 1, readsToday: 1, keys: 1, bytes: 1, groups: [] }));
      if (p === '/api/membership/admin/users') {
        const qRaw = url.searchParams.get('q') || '', q = vnFold(qRaw);
        const filter = url.searchParams.get('filter') || 'all';
        const sort = url.searchParams.get('sort') || 'recent';
        const offset = Number(url.searchParams.get('offset') || 0);
        const limit = Math.min(50, Number(url.searchParams.get('limit') || 12));
        let users = DIR60.filter((u) => !q || vnFold(u.name + ' ' + u.email + ' ' + u.uid).indexOf(q) >= 0);
        if (filter === 'vip') users = users.filter((u) => u.vip);
        else if (filter === 'expiring') users = users.filter((u) => u.vip);
        if (sort === 'name') users = users.slice().sort((a, b) => vnFold(a.name).localeCompare(vnFold(b.name), 'vi'));
        else users = users.slice().sort((a, b) => b.at - a.at);
        const total = users.length, page = users.slice(offset, offset + limit);
        userRequests.push({ q: qRaw, filter, sort, offset, limit });
        return Promise.resolve(resp({ ok: true, users: page, total, offset, limit, hasMore: offset + page.length < total }));
      }
      if (p === '/api/membership/admin/orders') return Promise.resolve(resp({ ok: true, orders: ORDERS }));
      if (p === '/api/membership/admin/stats') return Promise.resolve(resp(STATS));
      if (p === '/api/membership/admin/settle') {
        settleBodies.push(JSON.parse(o.body || '{}'));
        ORDERS = ORDERS.map((x) => (x.referenceCode === 'SSOTEST99'
          ? { ...x, status: 'paid', settledAt: Date.now(), manual: true } : x));
        STATS = { ...STATS, pending: 0, paid30: 2 };
        return Promise.resolve(resp({ ok: true, until: Date.now() + 90 * 86400000 }));
      }
      return Promise.resolve(resp({ ok: true }));
    };
    const pre = '<script>try{localStorage.setItem("cz_kv_api","https://qa-worker.workers.dev");' +
      'sessionStorage.setItem("cz_kv_key","ADMIN_KEY_QA");}catch(e){}<\/script>';
    const html = PROD.replace(/<script src="\/admin-real\.js[^"]*"><\/script>/, pre + '<script>' + REAL + '</script>');
    const { w, D, errs } = makeDom(html, null);
    w.fetch = fetchMock;
    await sleep(2300);
    const S = w.CZ_MOCKUP && w.CZ_MOCKUP.state;
    ok(!!S && S.conn === 'online', 'ONLINE: đã nối Worker (conn=' + (S && S.conn) + ')');
    ok((S.memOrders || []).length === 2 && S.memOrders[0].referenceCode === 'SSOTEST99',
      'ONLINE: đơn nạp từ /api/membership/admin/orders');
    ok(S.memStats && S.memStats.pending === 1, 'ONLINE: số liệu nạp từ /api/membership/admin/stats');
    S.route = 'hoi-vien'; w.render();
    ok(D.querySelectorAll('#view .mem-stat').length === 4, 'ONLINE: dải số liệu 4 ô');
    const btn1 = D.querySelector('#view [data-act="mem-settle"]');
    ok(!!btn1 && btn1.dataset.id === 'SSOTEST99', 'ONLINE: đơn chờ có nút Duyệt tay');
    btn1.click(); await sleep(100);
    ok(settleBodies.length === 0, 'ONLINE: cú bấm đầu KHÔNG được gọi API (chỉ lên đạn)');
    const btn2 = D.querySelector('#view [data-act="mem-settle"]');
    ok(!!btn2 && /duyệt THẬT/.test(btn2.textContent), 'ONLINE: nút đổi lời sau cú bấm đầu');
    btn2.click(); await sleep(400);
    ok(settleBodies.length === 1 && settleBodies[0].id === 'SSOTEST99',
      'ONLINE: cú bấm hai POST settle đúng {id:SSOTEST99} — thấy ' + JSON.stringify(settleBodies));
    ok((S.memOrders.find((x) => x.referenceCode === 'SSOTEST99') || {}).status === 'paid',
      'ONLINE: sau duyệt phải đọc lại đơn (đơn chuyển paid)');
    ok(S.memStats && S.memStats.pending === 0, 'ONLINE: sau duyệt phải đọc lại số liệu (pending=0)');
    w.render();
    const rowTxt = (D.getElementById('view').textContent || '');
    ok(rowTxt.indexOf('Đã thanh toán') >= 0, 'ONLINE: bảng hiện "Đã thanh toán" sau duyệt');

    /* ===== 28/12/2026 · DUYỆT HẾT DANH BẠ (phân trang + lọc + xếp + tìm + copy) ===== */
    ok(S.memTotal === 60, 'ONLINE: total=60 từ Worker, đang là ' + S.memTotal);
    ok((S.members || []).length === 25, 'ONLINE: trang 1 vẽ 25 người, đang là ' + (S.members || []).length);
    ok(userRequests.some((r) => r.offset === 0 && r.limit === 25), 'ONLINE: lần nạp đầu hỏi limit=25&offset=0');
    const page2 = D.querySelector('#view [data-act="mem-page"][data-page="2"]');
    ok(!!page2, 'ONLINE: tổng 60 > 25 thì phải có phân trang (nút Trang 2)');
    page2.click(); await sleep(600);
    ok(S.memOffset === 25 && (S.members || []).length === 25, 'ONLINE: trang 2 nạp offset=25, đang offset=' + S.memOffset);
    ok(userRequests.some((r) => r.offset === 25 && r.limit === 25), 'ONLINE: Worker nhận offset=25 limit=25');
    const page1btn = D.querySelector('#view [data-act="mem-page"][data-page="1"]');
    ok(!!page1btn, 'ONLINE: trang 2 thì có nút về Trang 1');
    /* lọc Đang VIP — 3 VIP trong danh bạ giả (u-0, u-20, u-40) */
    const chipVip = [...D.querySelectorAll('#view [data-act="mem-filter"]')].find((b) => b.dataset.id === 'vip');
    ok(!!chipVip, 'ONLINE: có chip lọc Đang VIP');
    chipVip.click(); await sleep(600);
    ok((S.members || []).length === 3 && (S.members || []).every((m) => m.vip),
      'ONLINE: lọc Đang VIP còn đúng 3 VIP, đang ' + (S.members || []).length);
    ok(userRequests.some((r) => r.filter === 'vip' && r.offset === 0), 'ONLINE: Worker nhận filter=vip&offset=0');
    const chipAll = [...D.querySelectorAll('#view [data-act="mem-filter"]')].find((b) => b.dataset.id === 'all');
    chipAll.click(); await sleep(600);
    /* gõ vào ô tìm: debounce 220ms → tự lọc, đúng q gửi Worker */
    const box = D.querySelector('#view [data-role="mem-q"]');
    ok(!!box, 'ONLINE: có ô tìm danh bạ');
    box.value = 'Người 4';
    box.focus();
    box.dispatchEvent(new w.Event('input', { bubbles: true }));
    await sleep(800);
    ok(userRequests.some((r) => r.q === 'Người 4' && r.offset === 0),
      'ONLINE: gõ ô tìm phải tự lọc (q="Người 4"), đang: ' + JSON.stringify(userRequests.map((r) => r.q)));
    /* xoá ô tìm cho danh bạ đầy lại (ô cũ đã bị render thay → truy vấn lại) */
    const box2 = D.querySelector('#view [data-role="mem-q"]');
    box2.value = '';
    box2.dispatchEvent(new w.Event('input', { bubbles: true }));
    await sleep(800);
    const hoso = [...D.querySelectorAll('#view .list-item.mem[data-act="mem-pick"]')].find((b) => b.dataset.id === 'u-0');
    ok(!!hoso, 'ONLINE: danh bạ trang 1 có nút Hồ sơ cho u-0');
    hoso.click(); await sleep(500);
    let copied = '';
    Object.defineProperty(w.navigator, 'clipboard', {
      value: { writeText: (t) => { copied = t; return Promise.resolve(); } }, configurable: true });
    const copyBtn = D.querySelector('#view [data-act="mem-copy"]');
    ok(!!copyBtn && copyBtn.dataset.id === 'u-0', 'ONLINE: hồ sơ gói có nút Copy UID đúng uid');
    copyBtn.click(); await sleep(80);
    ok(copied === 'u-0', 'ONLINE: Copy UID ghi đúng "u-0" vào clipboard, thấy "' + copied + '"');
    /* sắp xếp tên A→Z */
    const sel = D.querySelector('#view [data-role="mem-sort"]');
    ok(!!sel, 'ONLINE: có ô sắp xếp danh bạ');
    sel.value = 'name';
    sel.dispatchEvent(new w.Event('change', { bubbles: true }));
    await sleep(600);
    ok(userRequests.some((r) => r.sort === 'name'), 'ONLINE: chọn "Tên A → Z" gửi sort=name Worker');
    ok(errs.length === 0, 'ONLINE: 0 lỗi JS — ' + errs.slice(0, 3).join(' | '));
  }

  if (loi) { console.error('t_admin_vip_desk: ' + loi + ' lỗi'); process.exit(1); }
  console.log('Bàn kiểm duyệt đơn VIP: nguồn phát hành sạch + prototype đủ mẫu + online duyệt tay 2 bước gọi đúng API.');
}
main().catch((e) => { console.error(e); process.exit(1); });

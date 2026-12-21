/* ============================================================================
   Kiểm thử TRUNG TÂM THÔNG BÁO (chuông ở đầu trang) + modal push mới
   - chuông hiện tổng số chương mới của truyện đã follow, bấm mở panel liệt kê
     (đầu mục: tổng; mỗi dòng: bìa + tên + ngày cập nhật + chip “+N”)
   - bấm ngoài / Esc đóng panel; mở truyện (markFollowSeen) thì tắt số
   - chưa follow gì → không badge, panel báo "Chưa có chương mới"
   - modal hỏi bật push có giao diện mới (.pushbox + icon + 3 lợi ích)
   ========================================================================== */
const { page, dataFetch } = require('./mk');
const bad = [];
const ok = (cond, msg) => { if (!cond) bad.push(msg); };
const wait = ms => new Promise(r => setTimeout(r, ms));
function supabaseStub(w) {
  w.supabase = { createClient() { return { auth: {
    getSession: () => Promise.resolve({ data: { session: null }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  } }; } };
}

(async () => {
  const out = {};
  /* ---------- chuông + badge + panel ---------- */
  const baseFetch = dataFetch();
  const p = page('index.html', { fetch: (url, opts) => String(url).endsWith('/api/registry') && opts && opts.cache === 'no-store' ? Promise.resolve({ ok: true, json: async () => JSON.parse(JSON.stringify({lib: p.win.CZ.lib()})) }) : baseFetch(url, opts), setup: supabaseStub });
  const { win, doc, errors } = p;
  const CZ = win.CZ;
  await wait(900);
  out.errors0 = errors.slice(0, 5);
  const btn = doc.querySelector('#czNotifBtn');
  const dot = doc.querySelector('#czNotifCount');
  const menu = doc.querySelector('#czNotifMenu');
  ok(btn && dot && menu, 'header thieu chuong thong bao (#czNotifBtn/#czNotifCount/#czNotifMenu)');
  ok(dot && dot.hasAttribute('hidden'), 'chua follow gi thi badge phai an');
  /* giả đã follow 1 truyện từ trước, mốc cũ, registry tăng 2 chương */
  const slug = doc.querySelector('#grid .cardwrap [data-t]').getAttribute('href').split('/').filter(Boolean).pop();
  const n = CZ.findLib(slug);
  await win.CZPersonal.toggleFollow(slug); // creates a versioned guest follow row at the current chapter baseline
  n.chapters += 2;
  CZ.refreshFollowUI(slug);
  await wait(60);
  ok(dot && !dot.hasAttribute('hidden') && dot.textContent === '2', 'co 2 chuong moi thi badge phai hien "2" (thay: ' + (dot && dot.textContent) + ')');
  ok(btn.classList.contains('hasnew'), 'nut chuong phai co class hasnew khi co tin');
  /* r121: nhãn nút đã là “Thông báo chương mới” rồi, nên số đi trong ngoặc —
     nói lại “2 chương mới” nữa là trình đọc màn hình đọc dư đúng một lần. */
  ok(btn.getAttribute('aria-label') === 'Thông báo chương mới (2)', 'aria-label phai doc so tin (thay: ' + btn.getAttribute('aria-label') + ')');
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(60);
  ok(menu.classList.contains('on') && btn.getAttribute('aria-expanded') === 'true', 'bam chuong phai mo panel');
  const item = menu.querySelector('a[role="menuitem"]');
  ok(item && item.textContent.includes(n.title), 'panel phai liet ke ten truyen');
  /* số chương mới giờ nằm ở chip “+2” cuối dòng, đầu mục chỉ ghi tổng */
  ok(item && item.querySelector('.nnum') && item.querySelector('.nnum').textContent === '+2', 'panel phai ghi so chuong moi (chip +2)');
  ok(menu.querySelector('.nhead span') && /2 mới/.test(menu.querySelector('.nhead span').textContent), 'dau muc panel phai hien tong so tin moi');
  ok(item && item.getAttribute('href') === CZ.storyURL(slug), 'bam item phai sang trang truyen (thay: ' + (item && item.getAttribute('href')) + ')');
  /* bấm ra ngoài → đóng; mở lại + Esc → đóng */
  doc.body.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(60);
  ok(!menu.classList.contains('on'), 'bam ra ngoai phai dong panel');
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(60);
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(60);
  ok(!menu.classList.contains('on'), 'bam Esc phai dong panel');
  /* bulk action uses the existing per-story seen markers and updates the bell badge */
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(50);
  const markAll = menu.querySelector('.nmarkall');
  ok(markAll, 'panel phai co nut danh dau da doc khi co tin');
  if (markAll) markAll.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(80);
  ok(dot.hasAttribute('hidden'), 'danh dau da doc phai tat badge chuong');
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(60);
  ok(/Chưa có chương mới/.test(menu.textContent), 'het tin thi panel phai bao "Chua co chuong moi"');

  /* Dedicated port 8001 preview uses isolated demo data, never real follows. */
  const demo = page('index.html', { url: 'https://8001-preview.e2b.app/', fetch: () => Promise.reject(Error('demo must not fetch')) });
  await wait(400);
  const db = demo.doc.querySelector('#czNotifBtn'), dm = demo.doc.querySelector('#czNotifMenu');
  ok(demo.doc.documentElement.getAttribute('data-notif-demo') === 'true', 'preview port 8001 phai bat nhan demo');
  ok(demo.win.CZ_NOTIF_DEMO && demo.win.CZ_NOTIF_DEMO.length === 3, 'demo phai co 3 item gia lap');
  db.dispatchEvent(new demo.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(50);
  ok(dm.querySelectorAll('[data-notif-slug]').length === 3 && /5 mới/.test(dm.textContent), 'chuong demo phai hien 3 truyen va 5 tin moi');
  const demoMark = dm.querySelector('.nmarkall'); if (demoMark) demoMark.dispatchEvent(new demo.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(40);
  ok(/Chưa có chương mới/.test(dm.textContent), 'demo danh dau da doc phai chuyen sang empty state');

  /* ---------- non-blocking push permission card ---------- */
  const r = page('index.html', {
    fetch: dataFetch(),
    setup: (w) => {
      supabaseStub(w);
      w.Notification = { permission: 'default', requestPermission: () => Promise.resolve('granted') };
      w.PushManager = function () {};
      const pm = { getSubscription: () => Promise.resolve(null), subscribe: () => Promise.reject(new Error('x')) };
      try {
        Object.defineProperty(w.navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager: pm }) }, configurable: true });
      } catch (e) { w.navigator.serviceWorker = { ready: Promise.resolve({ pushManager: pm }) }; }
    },
  });
  await wait(900);
  out.errors1 = r.errors.slice(0, 5);
  r.win.CZ.followPushHook(true);
  await wait(200);
  const m = r.doc.querySelector('#czPushPrompt');
  ok(m, 'followPushHook phai hien the push khong chan trang');
  ok(m && m.querySelector('.push-prompt-icon svg'), 'the push phai co icon chuong');
  ok(m && m.querySelector('.push-enable'), 'the push phai co nut bat');
  ok(m && m.querySelector('.push-later'), 'the push phai co nut de sau');
  out.errors2 = bad;
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();

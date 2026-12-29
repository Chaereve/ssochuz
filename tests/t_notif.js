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
  /* số chương mới giờ nằm ở chip “+2” cuối dòng, đầu mục ghi “N truyện · M chương” */
  ok(item && item.querySelector('.nnum') && item.querySelector('.nnum').textContent === '+2', 'panel phai ghi so chuong moi (chip +2)');
  ok(menu.querySelector('.nhead .nsum') && /1 truyện · 2 chương/.test(menu.querySelector('.nhead .nsum').textContent), 'dau muc panel phai hien tong so truyen va chuong (thay: ' + (menu.querySelector('.nhead .nsum') || {}).textContent + ')');
  ok(item && item.querySelector('.nsub') && /Chương \d+–\d+/.test(item.querySelector('.nsub').textContent), 'dong phai hien khoang chuong da xem (vd Chuong 3-4) — thay: ' + (item && item.querySelector('.nsub') || {}).textContent);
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
  ok(markAll, 'panel phai co nut danh dau da xem khi co tin');
  ok(markAll && markAll.textContent.trim() === 'Đánh dấu đã xem', 'nut tong phai la “Đánh dấu đã xem” (không phải “đã đọc”) — thay: ' + (markAll && markAll.textContent));
  if (markAll) markAll.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(120);
  ok(dot.hasAttribute('hidden'), 'danh dau da xem phai tat badge chuong');
  /* toast xác nhận kèm Hoàn tác; bấm Hoàn tác thì tin quay về */
  var undoToast = doc.querySelector('#toasts .toast .toast-action');
  ok(undoToast && /Hoàn tác/.test(undoToast.textContent), 'danh dau da xem phai co toast voi nut Hoàn tác');
  if (undoToast) undoToast.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(150);
  ok(!dot.hasAttribute('hidden') && dot.textContent === '2', 'Hoàn tác phai bat lai badge "2" — thay: ' + (dot && dot.textContent) + ' hidden=' + dot.hasAttribute('hidden'));
  /* đánh dấu lại lần nữa (nút Hoàn tác còn trên màn hình sẽ bị thay bằng toast mới) */
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(50);
  const markAll2 = menu.querySelector('.nmarkall');
  if (markAll2) markAll2.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(80);
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(60);
  ok(/Chưa có chương mới/.test(menu.textContent), 'het tin thi panel phai bao "Chua co chuong moi"');

  /* nút × trên từng dòng = bỏ qua riêng truyện đó, kèm Hoàn tác */
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(60);
  ok(/Chưa có chương mới/.test(menu.textContent), 'sau khi danh dau lai thi panel trong');
  /* chỉ còn 1 truyện đang theo dõi nên không có dòng để bấm bỏ qua —
     trạng thái trong đã kiểm ở trên; nút × được kiểm ở trang demo bên dưới */


  /* Dedicated port 8001 preview uses isolated demo data, never real follows. */
  const demo = page('index.html', { url: 'https://8001-preview.e2b.app/', fetch: () => Promise.reject(Error('demo must not fetch')) });
  await wait(400);
  const db = demo.doc.querySelector('#czNotifBtn'), dm = demo.doc.querySelector('#czNotifMenu');
  ok(demo.doc.documentElement.getAttribute('data-notif-demo') === 'true', 'preview port 8001 phai bat nhan demo');
  ok(demo.win.CZ_NOTIF_DEMO && demo.win.CZ_NOTIF_DEMO.length === 3, 'demo phai co 3 item gia lap');
  db.dispatchEvent(new demo.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(50);
  ok(dm.querySelectorAll('[data-notif-slug]').length === 3 && /3 truyện · 5 chương/.test(dm.textContent), 'chuong demo phai hien 3 truyen va 5 tin moi');
  /* nút × bỏ qua riêng 1 truyện: còn 2 dòng, badge tụt từ 5 xuống 3, toast Hoàn tác hiện */
  const skip0 = dm.querySelector('[data-skip]');
  ok(skip0 && skip0.getAttribute('aria-label').indexOf('Đánh dấu đã xem riêng') === 0, 'moi dong phai co nut bo qua rieng (aria-label “Đánh dấu đã xem riêng…”)');
  if (skip0) skip0.dispatchEvent(new demo.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(60);
  ok(dm.querySelectorAll('[data-notif-slug]').length === 2, 'bo qua 1 truyện thi con 2 dòng — thay: ' + dm.querySelectorAll('[data-notif-slug]').length);
  const dBadge = demo.doc.querySelector('#czNotifCount');
  ok(dBadge && dBadge.textContent === '3', 'bo qua Lunar Secret (+2) thi badge con 3 — thay: ' + (dBadge && dBadge.textContent));
  const demoMark = dm.querySelector('.nmarkall'); if (demoMark) demoMark.dispatchEvent(new demo.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(60);
  ok(/Chưa có chương mới/.test(dm.textContent), 'demo danh dau da xem phai chuyen sang empty state');
  ok(/Khám phá truyện/.test(dm.textContent), 'trang thai trong phai co loi dan “Khám phá truyện”');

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
  ok(m && m.querySelectorAll('.push-benefits li').length === 3, 'the push phai co 3 loi ich');
  ok(m && m.querySelector('.push-never'), 'the push phai co nut “Không hỏi lại nữa”');
  ok(m && m.querySelector('#czPushTitle') && /Bật thông báo chương mới/.test(m.querySelector('#czPushTitle').textContent), 'tieu de the push phai dung');

  /* “Không hỏi lại nữa” — cờ vĩnh viễn theo thiết bị; “Để sau” chỉ hoãn 7 ngày */
  const rn = page('index.html', {
    fetch: dataFetch(),
    setup: (w) => {
      supabaseStub(w);
      w.Notification = { permission: 'default', requestPermission: () => Promise.resolve('default') };
      w.PushManager = function () {};
      const pm = { getSubscription: () => Promise.resolve(null), subscribe: () => Promise.reject(new Error('x')) };
      try {
        Object.defineProperty(w.navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager: pm }) }, configurable: true });
      } catch (e) { w.navigator.serviceWorker = { ready: Promise.resolve({ pushManager: pm }) }; }
    },
  });
  await wait(900);
  rn.win.CZ.followPushHook(true);
  await wait(200);
  const never = rn.doc.querySelector('#czPushPrompt .push-never');
  ok(never, 'followPushHook phai hien the push lan dau');
  if (never) never.dispatchEvent(new rn.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(80);
  ok(!rn.doc.querySelector('#czPushPrompt'), '“Không hỏi lại nữa” phai dong the push');
  var neverFlag = '';
  try { neverFlag = rn.win.localStorage.getItem('ssochuz-push-never') || ''; } catch (e) {}
  ok(!!neverFlag, '“Không hỏi lại nữa” phai ghi co vinh vien (ssochuz-push-never)');
  rn.win.CZ.followPushHook(true);
  await wait(200);
  ok(!rn.doc.querySelector('#czPushPrompt'), 'da chon “Không hỏi lại nữa” thi khong hoi lai nua');
  out.errors3 = rn.errors.slice(0, 5);
  out.errors2 = bad;
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();

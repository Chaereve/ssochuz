/* ============================================================================
   t_firebase_popup_block.js · LỖI THẬT 23/12/2026 (phản ánh người dùng):
   "nhấn login, chọn tài khoản xong load ra trang chủ thì hiện chưa login"
   ----------------------------------------------------------------------------
   Nguồn bệnh: popup bị chặn → bản cũ TỰ rơi vào signInWithRedirect qua
   authDomain *.firebaseapp.com (khác nguồn). Chrome 115+/Safari 16.1+/Firefox
   chặn bộ nhớ bên thứ ba ⇒ getRedirectResult trả RỖNG khi quay về — không
   user, không lỗi, không một lời báo. Bốn khoá mới:
     1. popup bị chặn KHÔNG tự redirect nữa — mở hộp thoại #czPopupBlocked;
        nút "Mở cửa sổ đăng nhập" chạy lại popup trong cú bấm tươi → vào được.
     2. redirect chỉ còn khi người dùng TỰ chọn — có cắm cờ sessionStorage.
     3. quay về từ redirect tay trắng ⇒ PHẢI báo rõ (toast nhắc cửa sổ nổi),
        cờ được xoá để không báo lại ở lần tải sau.
     4. CZ_FIREBASE_AUTH_SELF=true ⇒ authDomain đổi thành chính domain web
        (đường proxy /__/auth/* cùng nguồn — Firebase redirect best practices).
   Chạy:  node tests/t_firebase_popup_block.js  (cần jsdom: cd tests && npm ci)
   ========================================================================== */
const assert = require('node:assert/strict');
const { page } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const EXP = Math.floor(Date.now() / 1000) + 20 * 86400;

/* SDK Firebase giả — signInGoogle đọc "kịch bản" từng cú gọi: {reject:{code}}
   hoặc {user}; ghi lại redirect=true/false của từng lần. */
function fakeFirebaseModule(state) {
  const auth = { currentUser: null };
  return {
    client(cfg) { state.cfg = cfg; return { app: {}, auth, db: {} }; },
    googleProvider() { return {}; },
    signInGoogle(a, redirect) {
      state.signInCalls.push({ redirect: !!redirect });
      const step = state.script.length ? state.script.shift() : { user: null };
      if (step.reject) { const e = new Error(step.reject.code); e.code = step.reject.code; return Promise.reject(e); }
      return Promise.resolve({ user: step.user });
    },
    getRedirectResult() { return Promise.resolve(state.redirectResult || null); },
    onAuthStateChanged(a, cb) { state.authCb = cb; setTimeout(() => cb(state.restoredUser), 0); },
    signOut() { auth.currentUser = null; return Promise.resolve(); },
  };
}
function mkPage(state, { setup } = {}) {
  return page('my-space.html', {
    url: 'https://ssochuz.pages.dev/my-space',
    config: { CZ_API: 'https://cms.test', CZ_AUTH_PROVIDER: 'firebase' },
    fetch: async (url) => {
      url = String(url);
      const J = (b, status = 200) => new Response(JSON.stringify(b), { status });
      if (url.includes('/api/registry')) return J({ ok: true, reg: { lib: [], settings: {} } });
      if (url.includes('/api/auth/firebase')) {
        return J({ ok: true, token: 'worker-token-pb', user: { uid: 'fb-uid-pb', email: 'pb@example.com', name: 'Người Popup', picture: '', exp: EXP, provider: 'firebase' }, admin: false });
      }
      return J({ ok: true, items: {} });
    },
    setup(win) {
      win.CZ_FIREBASE_SDK_IMPORT = () => Promise.resolve(fakeFirebaseModule(state));
      if (setup) setup(win);
    },
  });
}

(async () => {
  /* ------------------------------------------------------------------ CA 1 —
     popup bị chặn ⇒ KHÔNG tự redirect; hộp thoại hiện; bấm "Mở cửa sổ đăng
     nhập" (cú bấm tươi) ⇒ popup lần hai chạy ⇒ đăng nhập xong. */
  const popupUser = { uid: 'fb-uid-pb', email: 'pb@example.com', displayName: 'Người Popup', photoURL: '', getIdToken: () => Promise.resolve('fake-token-pb') };
  const s1 = { signInCalls: [], script: [{ reject: { code: 'auth/popup-blocked' } }, { user: popupUser }], restoredUser: null, authCb: null, redirectResult: null };
  const p1 = mkPage(s1);
  await wait(600);
  p1.win.CZ_AUTH.login();
  await wait(300);
  assert.equal(s1.signInCalls.length, 1, 'popup bị chặn: mới gọi signInGoogle đúng 1 lần');
  assert.equal(s1.signInCalls[0].redirect, false, 'cú gọi đầu phải là popup');
  const dlg = p1.doc.getElementById('czPopupBlocked');
  assert.ok(dlg, 'popup bị chặn PHẢI mở hộp thoại #czPopupBlocked — không được tự rơi vào redirect hỏng');
  const retry = dlg.querySelector('#czPbRetry');
  assert.ok(retry, 'hộp thoại phải có nút Mở cửa sổ đăng nhập');
  retry.click();
  await wait(400);
  assert.equal(s1.signInCalls.length, 2, 'bấm thử lại phải gọi popup lần hai');
  assert.equal(s1.signInCalls[1].redirect, false, 'lần hai vẫn là popup (user activation tươi), không phải redirect');
  const u1 = p1.win.CZ_AUTH.current();
  assert.ok(u1 && u1.uid === 'fb-uid-pb', 'thử lại popup xong phải đăng nhập được');
  assert.equal(p1.win.CZ_AUTH.token(), 'worker-token-pb', 'token Worker phải được lưu sau khi thử lại');

  /* ------------------------------------------------------------------ CA 2 —
     người dùng TỰ chọn "Đăng nhập kiểu chuyển trang" ⇒ mới gọi redirect=true,
     và cờ sessionStorage phải được cắm để lúc quay về còn biết đường báo. */
  const s2 = { signInCalls: [], script: [{ reject: { code: 'auth/popup-blocked' } }, { user: null }], restoredUser: null, authCb: null, redirectResult: null };
  const p2 = mkPage(s2);
  await wait(600);
  p2.win.CZ_AUTH.login();
  await wait(300);
  const dlg2 = p2.doc.getElementById('czPopupBlocked');
  assert.ok(dlg2, 'CA2: hộp thoại phải mở');
  const rd = dlg2.querySelector('#czPbRedirect');
  assert.ok(rd, 'hộp thoại phải có nút Đăng nhập kiểu chuyển trang');
  rd.click();
  await wait(200);
  assert.equal(s2.signInCalls.length, 2, 'bấm chuyển trang phải gọi signInGoogle lần hai');
  assert.equal(s2.signInCalls[1].redirect, true, 'lần hai phải là redirect=true (người dùng tự chọn)');
  assert.equal(p2.win.sessionStorage.getItem('ssochuz-fb-redirect'), '1', 'cờ redirect phải được cắm trước khi rời trang');

  /* ------------------------------------------------------------------ CA 3 —
     quay về từ redirect TAY TRẮNG (cờ còn đó, SDK không có user) ⇒ phải toast
     giải thích (nhắc cửa sổ nổi) + xoá cờ + chốt trạng thái 'out'. */
  const s3 = { signInCalls: [], script: [], restoredUser: null, authCb: null, redirectResult: null };
  const toasts = [];
  const p3 = mkPage(s3, { setup(win) { win.sessionStorage.setItem('ssochuz-fb-redirect', '1'); } });
  p3.win.CZ.toast = (msg, kind) => { toasts.push({ msg: String(msg), kind }); };
  await wait(900);
  assert.equal(p3.win.CZ_AUTH.state(), 'out', 'quay về tay trắng vẫn phải chốt trạng thái out');
  const warn = toasts.find((t) => /cửa sổ nổi/i.test(t.msg));
  assert.ok(warn, 'PHẢI có toast giải thích vì sao chọn tài khoản xong vẫn chưa đăng nhập (bản cũ im lặng): ' + JSON.stringify(toasts));
  assert.equal(p3.win.sessionStorage.getItem('ssochuz-fb-redirect'), null, 'cờ redirect phải được xoá sau khi đã báo (không báo lại mỗi lần tải)');

  /* ------------------------------------------------------------------ CA 4 —
     CZ_FIREBASE_AUTH_SELF=true (chủ trang đã khai console) ⇒ authDomain đổi
     thành chính domain web — popup/redirect cùng nguồn. Mặc định (CA1–3)
     thì GIỮ NGUYÊN authDomain gốc. */
  assert.ok(s1.cfg && s1.cfg.authDomain !== 'ssochuz.pages.dev', 'mặc định authDomain phải giữ nguyên cấu hình gốc');
  const s4 = { signInCalls: [], script: [], restoredUser: null, authCb: null, redirectResult: null };
  /* cz-config.js (inline SAU setup) có dòng `window.CZ_FIREBASE_AUTH_SELF=false`
     — bẫy defineProperty để mô phỏng chủ trang đã bật true */
  const p4 = mkPage(s4, { setup(win) { Object.defineProperty(win, 'CZ_FIREBASE_AUTH_SELF', { get: () => true, set: () => {} }); } });
  await wait(700);
  assert.ok(s4.cfg, 'SDK phải được nạp sẵn lúc boot (giữ user-activation cho cú bấm đầu)');
  assert.equal(s4.cfg.authDomain, 'ssochuz.pages.dev', 'CZ_FIREBASE_AUTH_SELF=true thì authDomain phải là chính domain web');

  console.log('ĐẠT: popup bị chặn mở hộp thoại thử lại (không tự rơi vào redirect hỏng); redirect là lựa chọn có cắm cờ; quay về tay trắng có lời giải thích; authDomain cùng nguồn khi bật cờ.');
})().catch((e) => { console.error(e.stack || e); process.exit(1); });

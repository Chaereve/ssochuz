/* ============================================================================
   t_firebase_login_fix.js · LỖI THẬT 23/12/2026: "ĐĂNG NHẬP BÁO THÀNH CÔNG MÀ
   KHÔNG VÔ" — khoá hai sửa chữa trong src/cz-auth.js
   ----------------------------------------------------------------------------
   1. loginFirebase PHẢI dùng POPUP (redirect=false) cho mọi máy. Bản cũ ép
      iPhone/iPad đi signInWithRedirect; từ Safari 16.1 (chặn bộ nhớ bên thứ
      ba) redirect qua authDomain *.firebaseapp.com — KHÁC nguồn với web —
      không mang phiên quay về: khách chọn tài khoản Google xong xuôi, trang
      mở lại mà getRedirectResult trả rỗng. Không user, không lỗi.
   2. onAuthStateChanged(null) LÚC KHỞI ĐỘNG không được xoá phiên Worker 30
      ngày còn hạn trong localStorage (null chỉ nghĩa là SDK không còn phiên
      trong máy — Safari dọn IndexedDB, duyệt ẩn…). Nhưng đăng xuất THẬT
      (trước thấy user, sau null) thì vẫn phải xoá.
   Chạy:  node tests/t_firebase_login_fix.js  (cần jsdom: cd tests && npm ci)
   ========================================================================== */
const assert = require('node:assert/strict');
const { page } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const EXP = Math.floor(Date.now() / 1000) + 20 * 86400;   /* còn hạn 20 ngày */
const WORKER_USER = { uid: 'fb-uid-1', email: 'reader@example.com', name: 'Bạn Đọc', picture: '', exp: EXP, provider: 'firebase' };

/* SDK Firebase giả — ghi lại cách loginFirebase gọi signInGoogle, và cho bài
   kiểm tự bắn onAuthStateChanged như SDK thật. */
function fakeFirebaseModule(state) {
  const auth = { currentUser: null };
  return {
    client() { return { app: {}, auth, db: {} }; },
    googleProvider() { return {}; },
    signInGoogle(a, redirect) {
      state.signInCalls.push({ redirect: !!redirect });
      return Promise.resolve({ user: state.popupUser });
    },
    getRedirectResult() { return Promise.resolve(null); },
    onAuthStateChanged(a, cb) { state.authCb = cb; setTimeout(() => cb(state.restoredUser), 0); },
    signOut() { auth.currentUser = null; return Promise.resolve(); },
  };
}

(async () => {
  /* ------------------------------------------------------------------ CA 1 —
     phiên Worker trong máy + SDK không khôi phục được user (restoredUser=null)
     ⇒ PHẢI còn đăng nhập (bản cũ: firebaseExchange(null) xoá sạch). */
  const s1 = { signInCalls: [], popupUser: null, restoredUser: null, authCb: null };
  const p1 = page('my-space.html', {
    url: 'https://ssochuz.pages.dev/my-space',
    config: { CZ_API: 'https://cms.test', CZ_AUTH_PROVIDER: 'firebase' },
    fetch: async (url) => {
      url = String(url);
      const J = (b, status = 200) => new Response(JSON.stringify(b), { status });
      if (url.includes('/api/registry')) return J({ ok: true, reg: { lib: [], settings: {} } });
      if (url.includes('/api/auth/me')) return J({ ok: true, user: WORKER_USER, admin: false });
      return J({ ok: true, items: {} });
    },
    setup(win) {
      win.CZ_FIREBASE_SDK_IMPORT = () => Promise.resolve(fakeFirebaseModule(s1));
      win.localStorage.setItem('ssochuz-user', JSON.stringify(WORKER_USER));
      win.localStorage.setItem('ssochuz-auth-token', 'worker-session-token');
      win.localStorage.setItem('ssochuz-auth-via', 'firebase');
    },
  });
  await wait(900);
  assert.equal(p1.win.CZ_AUTH.state(), 'in', 'phiên Worker còn hạn phải sống sót khi SDK Firebase trả null lúc khởi động');
  const u1 = p1.win.CZ_AUTH.current();
  assert.ok(u1 && u1.uid === 'fb-uid-1', 'current() phải giữ nguyên người dùng của phiên Worker');
  assert.equal(p1.win.CZ_AUTH.token(), 'worker-session-token', 'token Worker không được bị xoá');

  /* ------------------------------------------------------------------ CA 2 —
     bấm Đăng nhập: signInGoogle PHẢI được gọi với redirect=false (popup),
     kể cả khi KHÔNG đoán được máy — tuyệt đối không ép redirect theo UA. */
  const popupUser = { uid: 'fb-uid-2', email: 'new@example.com', displayName: 'Người Mới', photoURL: '', getIdToken: () => Promise.resolve('fake-firebase-id-token') };
  const s2 = { signInCalls: [], popupUser, restoredUser: null, authCb: null };
  const p2 = page('my-space.html', {
    url: 'https://ssochuz.pages.dev/my-space',
    config: { CZ_API: 'https://cms.test', CZ_AUTH_PROVIDER: 'firebase' },
    fetch: async (url, opts) => {
      url = String(url);
      const J = (b, status = 200) => new Response(JSON.stringify(b), { status });
      if (url.includes('/api/registry')) return J({ ok: true, reg: { lib: [], settings: {} } });
      if (url.includes('/api/auth/firebase')) {
        const body = JSON.parse((opts && opts.body) || '{}');
        assert.equal(body.idToken, 'fake-firebase-id-token', 'Worker phải nhận đúng Firebase ID token');
        return J({ ok: true, token: 'worker-token-2', user: { uid: 'fb-uid-2', email: 'new@example.com', name: 'Người Mới', picture: '', exp: EXP, provider: 'firebase' }, admin: false });
      }
      return J({ ok: true, items: {} });
    },
    setup(win) { win.CZ_FIREBASE_SDK_IMPORT = () => Promise.resolve(fakeFirebaseModule(s2)); },
  });
  await wait(600);
  assert.equal(p2.win.CZ_AUTH.state(), 'out', 'khách chưa đăng nhập phải chốt "out"');
  await p2.win.CZ_AUTH.login();
  await wait(200);
  assert.equal(s2.signInCalls.length, 1, 'bấm đăng nhập phải gọi signInGoogle đúng 1 lần');
  assert.equal(s2.signInCalls[0].redirect, false, 'loginFirebase PHẢI dùng popup (redirect=false) — ép redirect là lỗi "thành công mà không vô" trên iPhone');
  const u2 = p2.win.CZ_AUTH.current();
  assert.ok(u2 && u2.uid === 'fb-uid-2', 'đăng nhập popup xong current() phải có người dùng');
  assert.equal(p2.win.CZ_AUTH.token(), 'worker-token-2', 'token Worker mới phải được lưu');

  /* ------------------------------------------------------------------ CA 3 —
     đăng xuất THẬT vẫn phải xoá phiên: SDK đã từng thấy user (authCb(user)),
     sau đó authCb(null) ⇒ phiên bị xoá (đồng bộ đăng xuất giữa các tab). */
  assert.ok(s2.authCb, 'onAuthStateChanged phải được đăng ký');
  s2.authCb(popupUser);          /* SDK thật cũng bắn user sau khi popup xong */
  await wait(200);
  s2.authCb(null);               /* ...rồi người dùng đăng xuất ở tab khác */
  await wait(200);
  assert.equal(p2.win.CZ_AUTH.current(), null, 'đăng xuất thật (từng thấy user → null) phải xoá phiên');

  /* ------------------------------------------------------------------ CA 4 —
     SDK Firebase ném auth/internal-error (lỗi thật ngoài sản xuất, thấy dạng
     toast “Firebase: Error (auth/internal-error).” trên trang truyện) ⇒ người
     đọc PHẢI thấy hướng dẫn tiếng Việt, KHÔNG thấy chuỗi tiếng Anh thô. */
  const s4 = { signInCalls: [], popupUser: null, restoredUser: null, authCb: null,
    failWith: { code: 'auth/internal-error', message: 'Firebase: Error (auth/internal-error).' } };
  const p4 = page('my-space.html', {
    url: 'https://ssochuz.pages.dev/my-space',
    config: { CZ_API: 'https://cms.test', CZ_AUTH_PROVIDER: 'firebase' },
    fetch: async (url) => {
      url = String(url);
      const J = (b, status = 200) => new Response(JSON.stringify(b), { status });
      if (url.includes('/api/registry')) return J({ ok: true, reg: { lib: [], settings: {} } });
      if (url.includes('/api/auth/me')) return J({ ok: false, error: 'no session' }, 401);
      return J({ ok: true, items: {} });
    },
    setup(win) {
      const mod = fakeFirebaseModule(s4);
      mod.signInGoogle = function () {
        s4.signInCalls.push({ redirect: false });
        return Promise.reject(Object.assign(new Error(s4.failWith.message), { code: s4.failWith.code }));
      };
      win.CZ_FIREBASE_SDK_IMPORT = () => Promise.resolve(mod);
    },
  });
  await wait(600);
  await p4.win.CZ_AUTH.login();
  await wait(300);
  const toasts = Array.from(p4.doc.querySelectorAll('#toasts .toast')).map((t) => t.textContent || '').join(' | ');
  assert.ok(toasts.length > 10, 'lỗi đăng nhập phải hiện toast — thay: ' + JSON.stringify(toasts));
  assert.ok(!/Firebase: Error/.test(toasts), 'toast KHÔNG được in chuỗi tiếng Anh thô của SDK — thay: ' + JSON.stringify(toasts));
  assert.ok(!/auth\/internal-error/.test(toasts.replace(/\(/g, '').replace(/\)/g, '')) || /Google báo lỗi nội bộ/.test(toasts),
    'lỗi internal-error phải ra hướng dẫn tiếng Việt — thay: ' + JSON.stringify(toasts));
  assert.ok(/Google báo lỗi nội bộ|Đăng nhập thất bại/.test(toasts), 'toast phải hướng dẫn cách xử lý — thay: ' + JSON.stringify(toasts));

  console.log('ĐẠT: popup cho mọi máy; phiên Worker sống sót khi SDK trả null lúc khởi động; đăng xuất thật vẫn xoá phiên; lỗi auth/internal-error hiện hướng dẫn tiếng Việt, không in chuỗi thô.');
})().catch((e) => { console.error(e.stack || e); process.exit(1); });

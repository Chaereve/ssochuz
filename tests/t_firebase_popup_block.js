/* ============================================================================
   t_firebase_popup_block.js · LỖI THẬT 23/12/2026 (phản ánh người dùng):
   "nhấn login, chọn tài khoản xong load ra trang chủ thì hiện chưa login"
   ----------------------------------------------------------------------------
   Nguồn bệnh: popup bị chặn → bản cũ TỰ rơi vào signInWithRedirect qua
   authDomain *.firebaseapp.com (khác nguồn). Chrome 115+/Safari 16.1+/Firefox
   chặn bộ nhớ bên thứ ba ⇒ getRedirectResult trả RỖNG khi quay về — không
   user, không lỗi, không một lời báo. Các khoá:
     1. popup bị chặn KHÔNG tự redirect — mở hộp thoại #czPopupBlocked;
        nút "Mở cửa sổ đăng nhập" chạy lại popup trong cú bấm tươi → vào được.
     2. redirect chỉ khi người dùng TỰ chọn, có cắm cờ sessionStorage, và
        (24/12) đi qua app PHỤ 'czSelf' authDomain = chính domain web — proxy
        /__/auth/* cùng nguồn (functions/__/[[path]].js, Firebase redirect
        best practices phương án 3). App CHÍNH giữ authDomain gốc: popup
        không phụ thuộc bước khai Google Cloud Console.
     3. quay về từ redirect tay trắng ⇒ PHẢI báo rõ (toast nhắc cửa sổ nổi),
        cờ được xoá để không báo lại ở lần tải sau.
     4. quay về từ redirect CÓ user trong app phụ ⇒ đổi token Worker, đăng
        nhập hẳn hoi, không toast than vãn.
     5. CZ_FIREBASE_AUTH_SELF=false ⇒ redirect quay lại app chính (opt-out).
   Chạy:  node tests/t_firebase_popup_block.js  (cần jsdom: cd tests && npm ci)
   ========================================================================== */
const assert = require('node:assert/strict');
const { page } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const EXP = Math.floor(Date.now() / 1000) + 20 * 86400;
const SELF = 'ssochuz.pages.dev';
const ORIG = 'ssochuz-userdata.firebaseapp.com';

/* SDK Firebase giả — client(cfg, name) tạo app riêng theo tên (như bản thật);
   signInGoogle ghi lại {redirect, domain, app}; getRedirectResult trả kết quả
   riêng của từng app từ state.redirectResults[tên app]. */
function fakeFirebaseModule(state) {
  return {
    client(cfg, name) {
      const key = name || 'main';
      if (!state.clients[key]) {
        state.cfgs[key] = cfg;
        state.clients[key] = { app: {}, auth: { currentUser: null, _cfg: cfg, _name: key }, db: name ? null : {} };
      }
      return state.clients[key];
    },
    googleProvider() { return {}; },
    signInGoogle(a, redirect) {
      state.signInCalls.push({ redirect: !!redirect, domain: a._cfg.authDomain, app: a._name });
      const step = state.script.length ? state.script.shift() : { user: null };
      if (step.reject) { const e = new Error(step.reject.code); e.code = step.reject.code; return Promise.reject(e); }
      return Promise.resolve({ user: step.user });
    },
    getRedirectResult(a) { return Promise.resolve((state.redirectResults && state.redirectResults[a._name]) || null); },
    onAuthStateChanged(a, cb) { if (a._name === 'main') { state.authCb = cb; setTimeout(() => cb(state.restoredUser), 0); } },
    signOut(a) { state.signOuts.push(a._name); a.currentUser = null; return Promise.resolve(); },
  };
}
function mkState() { return { signInCalls: [], script: [], clients: {}, cfgs: {}, redirectResults: {}, restoredUser: null, authCb: null, signOuts: [] }; }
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
const mkUser = () => ({ uid: 'fb-uid-pb', email: 'pb@example.com', displayName: 'Người Popup', photoURL: '', getIdToken: () => Promise.resolve('fake-token-pb') });

(async () => {
  /* ------------------------------------------------------------------ CA 1 —
     popup bị chặn ⇒ KHÔNG tự redirect; hộp thoại hiện; bấm "Mở cửa sổ đăng
     nhập" (cú bấm tươi) ⇒ popup lần hai chạy trên app CHÍNH ⇒ đăng nhập xong. */
  const s1 = mkState();
  s1.script = [{ reject: { code: 'auth/popup-blocked' } }, { user: mkUser() }];
  const p1 = mkPage(s1);
  await wait(600);
  p1.win.CZ_AUTH.login();
  await wait(300);
  assert.equal(s1.signInCalls.length, 1, 'popup bị chặn: mới gọi signInGoogle đúng 1 lần');
  assert.equal(s1.signInCalls[0].redirect, false, 'cú gọi đầu phải là popup');
  assert.equal(s1.signInCalls[0].domain, ORIG, 'popup phải chạy trên app chính (authDomain gốc — không phụ thuộc console)');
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
     người dùng TỰ chọn "Đăng nhập kiểu chuyển trang" ⇒ redirect=true đi qua
     app PHỤ 'czSelf' authDomain cùng nguồn, cờ sessionStorage được cắm. */
  const s2 = mkState();
  s2.script = [{ reject: { code: 'auth/popup-blocked' } }, { user: null }];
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
  assert.equal(s2.signInCalls[1].domain, SELF, 'redirect PHẢI đi qua authDomain cùng nguồn (app phụ czSelf) — đường *.firebaseapp.com đã hỏng trên trình duyệt hiện đại');
  assert.equal(s2.signInCalls[1].app, 'czSelf', 'redirect phải chạy trên app phụ, không đụng app chính');
  assert.equal(p2.win.sessionStorage.getItem('ssochuz-fb-redirect'), '1', 'cờ redirect phải được cắm trước khi rời trang');
  assert.equal(s2.cfgs.main && s2.cfgs.main.authDomain, ORIG, 'app chính phải giữ nguyên authDomain gốc');

  /* ------------------------------------------------------------------ CA 3 —
     quay về từ redirect TAY TRẮNG (cờ còn đó, cả hai app không có user) ⇒
     toast giải thích (nhắc cửa sổ nổi) + xoá cờ + chốt trạng thái 'out'. */
  const s3 = mkState();
  const toasts = [];
  const p3 = mkPage(s3, { setup(win) { win.sessionStorage.setItem('ssochuz-fb-redirect', '1'); } });
  p3.win.CZ.toast = (msg, kind) => { toasts.push({ msg: String(msg), kind }); };
  await wait(900);
  assert.equal(p3.win.CZ_AUTH.state(), 'out', 'quay về tay trắng vẫn phải chốt trạng thái out');
  const warn = toasts.find((t) => /cửa sổ nổi/i.test(t.msg));
  assert.ok(warn, 'PHẢI có toast giải thích vì sao chọn tài khoản xong vẫn chưa đăng nhập (bản cũ im lặng): ' + JSON.stringify(toasts));
  assert.equal(p3.win.sessionStorage.getItem('ssochuz-fb-redirect'), null, 'cờ redirect phải được xoá sau khi đã báo (không báo lại mỗi lần tải)');

  /* ------------------------------------------------------------------ CA 4 —
     quay về từ redirect CÓ user trong app phụ 'czSelf' ⇒ đổi token Worker,
     đăng nhập hẳn, xoá cờ, KHÔNG toast than vãn. Đây chính là "sửa tận gốc":
     vòng đi-về đều first-party nên kết quả không bị trình duyệt nuốt. */
  const s4 = mkState();
  s4.redirectResults.czSelf = { user: mkUser() };
  const toasts4 = [];
  const p4 = mkPage(s4, { setup(win) { win.sessionStorage.setItem('ssochuz-fb-redirect', '1'); } });
  p4.win.CZ.toast = (msg, kind) => { toasts4.push({ msg: String(msg), kind }); };
  await wait(900);
  const u4 = p4.win.CZ_AUTH.current();
  assert.ok(u4 && u4.uid === 'fb-uid-pb', 'user từ app phụ phải được đổi token Worker và đăng nhập: ' + JSON.stringify(u4));
  assert.equal(p4.win.CZ_AUTH.token(), 'worker-token-pb', 'token Worker phải được lưu');
  assert.equal(p4.win.sessionStorage.getItem('ssochuz-fb-redirect'), null, 'cờ redirect phải được xoá sau khi thành công');
  assert.ok(!toasts4.some((t) => /cửa sổ nổi/i.test(t.msg)), 'thành công thì KHÔNG được toast than vãn: ' + JSON.stringify(toasts4));
  assert.equal(s4.cfgs.czSelf && s4.cfgs.czSelf.authDomain, SELF, 'app phụ phải mang authDomain cùng nguồn');
  assert.equal(s4.cfgs.main && s4.cfgs.main.authDomain, ORIG, 'app chính vẫn giữ authDomain gốc');

  /* ------------------------------------------------------------------ CA 5 —
     chủ trang tắt cờ (CZ_FIREBASE_AUTH_SELF=false) ⇒ redirect quay về app
     chính như cũ — van an toàn khi chưa khai console. (cz-config.js inline
     SAU setup nên bẫy defineProperty để ghim false.) */
  const s5 = mkState();
  s5.script = [{ reject: { code: 'auth/popup-blocked' } }, { user: null }];
  const p5 = mkPage(s5, { setup(win) { Object.defineProperty(win, 'CZ_FIREBASE_AUTH_SELF', { get: () => false, set: () => {} }); } });
  await wait(600);
  p5.win.CZ_AUTH.login();
  await wait(300);
  const rd5 = p5.doc.getElementById('czPopupBlocked').querySelector('#czPbRedirect');
  rd5.click();
  await wait(200);
  assert.equal(s5.signInCalls[1] && s5.signInCalls[1].redirect, true, 'CA5: vẫn phải phát redirect');
  assert.equal(s5.signInCalls[1].domain, ORIG, 'cờ tắt ⇒ redirect đi app chính (authDomain gốc)');
  assert.ok(!s5.clients.czSelf, 'cờ tắt ⇒ không được tạo app phụ');

  console.log('ĐẠT: popup bị chặn mở hộp thoại thử lại; redirect tự chọn đi app phụ authDomain cùng nguồn (có cờ); quay về tay trắng có lời giải thích; quay về có user thì đăng nhập hẳn; tắt cờ thì về đường cũ.');
})().catch((e) => { console.error(e.stack || e); process.exit(1); });

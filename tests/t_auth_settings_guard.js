/* ============================================================================
   t_auth_settings_guard.js · CẤU HÌNH RÁC TRONG KV KHÔNG ĐƯỢC TẮT ĐĂNG NHẬP
   ----------------------------------------------------------------------------
   applySettings() cho phép KV (registry.settings.auth) đè provider của
   cz-config.js — đúng cho việc "đổi provider không cần deploy". Nhưng thời
   chuyển nhà để lại giá trị cũ trong KV, và một giá trị rác có thể TẮT đăng
   nhập của cả trang một cách im lặng:
     · provider 'supabase' cũ  → đã chặn từ trước (giữ Firebase).
     · provider 'google' mà KHÔNG có Client ID (cả KV lẫn cz-config)
       → configured() = false, nút đăng nhập chỉ còn mở hộp "Chưa bật đăng
         nhập" (23/12/2026). Phải giữ Firebase đang chạy.
     · provider 'google' CÓ Client ID → lựa chọn hợp lệ của admin, tôn trọng.
   Chạy:  node tests/t_auth_settings_guard.js  (cần jsdom: cd tests && npm ci)
   ========================================================================== */
const assert = require('node:assert/strict');
const { page } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function makePage(auth, { noGoogleId = false } = {}) {
  return page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen',
    config: { CZ_API: 'https://cms.test', CZ_AUTH_PROVIDER: 'firebase' },
    fetch: async (url) => {
      url = String(url);
      const J = (b, status = 200) => new Response(JSON.stringify(b), { status });
      if (url.includes('/api/registry')) return J({ lib: [{ slug: 'test-book', title: 'Test', chapters: 3 }], settings: { auth: auth } });
      return J({ ok: true, items: {} });
    },
    setup(win) {
      if (noGoogleId) {
        /* cz-config.js hiện còn giữ CZ_GOOGLE_CLIENT_ID legacy — bẫy setter để
           mô phỏng ngày gỡ nó đi (ca mà guard này bảo vệ). */
        Object.defineProperty(win, 'CZ_GOOGLE_CLIENT_ID', { configurable: true, get() { return ''; }, set() {} });
      }
      /* SDK Firebase giả — bài này chỉ xem provider, không đăng nhập thật */
      win.CZ_FIREBASE_SDK_IMPORT = () => Promise.resolve({
        client() { return { app: {}, auth: { currentUser: null }, db: {} }; },
        googleProvider() { return {}; },
        signInGoogle() { return Promise.reject(new Error('n/a')); },
        getRedirectResult() { return Promise.resolve(null); },
        onAuthStateChanged(a, cb) { setTimeout(() => cb(null), 0); },
        signOut() { return Promise.resolve(); },
      });
    },
  });
}

(async () => {
  /* ── 'google' KHÔNG Client ID (rác cũ) ⇒ giữ firebase ─────────────────── */
  const p1 = makePage({ provider: 'google' }, { noGoogleId: true });
  await wait(900);
  assert.equal(p1.win.CZ_AUTH.provider(), 'firebase',
    "KV ghi provider 'google' mà không có Client ID: phải giữ Firebase (đè là tắt đăng nhập cả trang)");
  assert.equal(p1.win.CZ_AUTH.configured(), true, 'configured() phải còn true');

  /* ── 'supabase' cũ ⇒ giữ firebase (hành vi đã có, khoá lại) ────────────── */
  const p2 = makePage({ provider: 'supabase' });
  await wait(900);
  assert.equal(p2.win.CZ_AUTH.provider(), 'firebase', "provider 'supabase' cũ trong KV phải bị bỏ qua khi web đã có Firebase");

  /* ── 'google' CÓ Client ID ⇒ admin chọn thật, phải tôn trọng ───────────── */
  const p3 = makePage({ provider: 'google', googleClientId: '164350528370-test.apps.googleusercontent.com' });
  await wait(900);
  assert.equal(p3.win.CZ_AUTH.provider(), 'google', "admin chọn 'google' kèm Client ID hợp lệ thì KV phải thắng cz-config");

  console.log('ĐẠT: KV rác (google không Client ID / supabase cũ) không tắt được đăng nhập; lựa chọn Google hợp lệ vẫn được tôn trọng.');
})().catch((e) => { console.error(e.stack || e); process.exit(1); });

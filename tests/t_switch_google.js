/* ============================================================================
   ĐỔI PROVIDER SANG GOOGLE — CÁC CA IM LẶNG (05/12/2026)
   ----------------------------------------------------------------------------
   Đổi `CZ_AUTH_PROVIDER` sang 'google' là thay đổi có sức ảnh hưởng lớn nhất
   trong cả đợt rời Supabase, vì nó đổi CẢ đường xác thực. Bốn bệnh dưới đây
   đều im lặng — không lỗi console, không thông báo cho người dùng, chỉ có
   "đăng nhập rồi mà vẫn như chưa" hoặc "tự nhiên lộn xộn":

     1. `refresh()` đặt việc xác minh phiên Worker BÊN TRONG `if (sbReady())`.
        Provider = 'google' ⇒ không có nhánh nào gọi /api/auth/me ⇒ token
        Google nằm trong máy mà web chưa bao giờ hỏi Worker xem còn hạn không.
     2. Khách còn phiên Supabase cũ trong localStorage (`ssochuz-sb`) ⇒
        `hasSupabaseHint()` trả true ⇒ rơi vào nhánh Supabase, gọi client()
        ⇒ ném lỗi vì `sbReady()` sai ⇒ không đăng nhập được, không báo gì.
     3. `configured()` phải là true khi provider = 'google' + có client id,
        nếu không thì giao diện hiện "Chưa bật đăng nhập" dù đã bật.
     4. Đổi provider phải ĐỌC ĐƯỢC từ KV (registry.settings.auth) — đây là
        cách chủ trang đổi mà không deploy lại. Bản cũ bỏ qua khi
        `configured()` đúng ⇒ bấm Lưu trong /admin mà không có tác dụng.

   Bài này chạy cz-auth.js THẬT trong jsdom, với `fetch` giả và localStorage
   có/không có dấu vết Supabase, rồi soi đúng thứ người dùng cảm nhận được:
   có gọi /api/auth/me không, có gọi Supabase không, trạng thái cuối là gì.

   Chạy: node tests/t_switch_google.js
   ========================================================================== */
const path = require('path');
process.chdir(path.join(__dirname, '..'));
const mk = require('./mk.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const GOOGLE_ID = '164350528370-test.apps.googleusercontent.com';
const SB_SEEN = [];      /* mọi lần chạm Supabase */
const ME_CALLS = [];     /* mọi lần gọi /api/auth/me */

/* ── môi trường: provider Google từ KV, không có Supabase ──────────────── */
function makePage({ cònPhienSupabase = false, provider = 'google', health = {} } = {}) {
  const registry = { lib: [], settings: { auth: { provider, googleClientId: GOOGLE_ID } } };
  const fetch = async (url, init = {}) => {
    const u = String(url);
    if (/supabase\.co/.test(u)) { SB_SEEN.push(u); return { ok: false, status: 500, json: async () => ({}) }; }
    if (u.includes('/api/auth/me')) {
      const tok = ((init.headers && (init.headers.authorization || init.headers.Authorization)) || '').replace(/^Bearer\s+/i, '');
      ME_CALLS.push(tok);
      if (!tok) return { ok: false, status: 401, json: async () => ({ ok: false }) };
      return { ok: true, status: 200, json: async () => ({ ok: true, user: { uid: 'g-123', name: 'Người thử', email: 'a@b.c' }, admin: false }) };
    }
    if (u.includes('/api/registry')) return { ok: true, status: 200, json: async () => registry };
    if (u.includes('/api/health')) return { ok: true, status: 200, json: async () => Object.assign({ ok: true, auth: { supabase: false, google: true, session: true } }, health) };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  return mk.page('truyen.html', {
    fetch,
    files: ['cz-config.js', 'cz-app.js', 'cz-auth.js'],
    config: { CZ_API: 'https://worker.test' },
    setup(win) {
      /* localStorage: phiên Worker (đã đăng nhập Google) + có thể một phiên
         Supabase cũ còn sót từ trước khi đổi provider */
      /* Mã lưu token dạng CHUỖI THÔ ở 'ssochuz-auth-token', người dùng ở
         'ssochuz-user', nguồn ở 'ssochuz-auth-via' (bản đầu của bài này lưu
         nguyên object ⇒ token không được nạp ⇒ test báo sai bệnh). */
      win.localStorage.setItem('ssochuz-auth-token', 'worker-token-abc');
      win.localStorage.setItem('ssochuz-user', JSON.stringify({
        uid: 'g-123', name: 'Người thử', email: 'a@b.c', exp: Math.floor(Date.now() / 1000) + 3600,
      }));
      win.localStorage.setItem('ssochuz-auth-via', 'google');
      if (cònPhienSupabase) {
        win.localStorage.setItem('ssochuz-sb', JSON.stringify({ currentSession: { access_token: 'sb-old' } }));
      }
      /* có window.CZ.registry() như trang thật. PHẢI gắn TRƯỚC khi cz-auth.js
         chạy — boot() gọi registry() ngay lúc tải tệp, gắn sau là boot() đã
         chạy xong và applySettings() không bao giờ được gọi (đúng cái làm
         test báo sai bệnh lần đầu). */
      /* cz-app.js ghi đè window.CZ bằng bundle của nó (o.CZ={...}) nên gắn
         CZ.registry ở đây sẽ bị xoá. Thay vào đó: để cz-app chạy thật rồi mới
         thay registry bằng bản trả dữ liệu giả — dùng hook ở dưới (setupAfterApp). */
      win.__CZ_REGISTRY_FAKE = () => Promise.resolve({ reg: registry, src: 'kv' });
      /* cz-auth.js chạy Ở CUỐI <body>, sau cz-app.js — nên chèn một script
         canh gác: mỗi khi cz-app ghi đè CZ, ta thay registry ngay sau đó. Dùng
         Object.defineProperty để bắt cả lần gán lẫn lần đọc. */
      var realCZ;
      try {
        Object.defineProperty(win, 'CZ', {
          configurable: true,
          get() { return realCZ; },
          set(v) {
            realCZ = v;
            if (realCZ && realCZ.registry) realCZ.registry = win.__CZ_REGISTRY_FAKE;
          },
        });
      } catch (e) {}
      /* GIS giả: "đã tải được" — không tải mạng thật */
      win.google = { accounts: { id: { initialize() {}, renderButton() {}, disableAutoSelect() {} } } };
    },
  });
}

(async () => {
  /* ── ca 1: PHẢI gọi /api/auth/me khi provider = google ──────────────── */
  const p1 = await makePage();
  const win1 = p1.win;
  await wait(600);
  const meGot = ME_CALLS.length > 0;
  if (!meGot) {
    console.error('✗ LỖI: provider = google mà KHÔNG gọi /api/auth/me — token Google trong máy không được xác minh.');
    console.error('  (đây đúng là bệnh refresh() bị bọc trong if (sbReady()))');
    process.exit(1);
  }
  const diag1 = win1.CZ_AUTH && win1.CZ_AUTH.diagnose ? win1.CZ_AUTH.diagnose() : null;
  if (diag1 && diag1.provider !== 'google') {
    console.error('✗ LỖI: provider đọc được là "' + diag1.provider + '" chứ không phải google — cấu hình KV bị bỏ qua.');
    process.exit(1);
  }
  if (diag1 && diag1.state !== 'in') {
    console.error('✗ LỖI: sau khi gọi /api/auth/me trả ok, trạng thái phải là "in", đang là "' + diag1.state + '".');
    process.exit(1);
  }

  /* ── ca 2: còn phiên Supabase cũ ⇒ KHÔNG được chạm Supabase ─────────── */
  SB_SEEN.length = 0; ME_CALLS.length = 0;
  const p2 = await makePage({ cònPhienSupabase: true });
  const win2 = p2.win;
  await wait(700);
  if (SB_SEEN.length) {
    console.error('✗ LỖI: provider = google mà vẫn gọi Supabase: ' + SB_SEEN.slice(0, 3).join(', '));
    console.error('  (khách còn phiên cũ sẽ bị kẹt: không đăng nhập được, không báo lỗi)');
    process.exit(1);
  }
  if (!ME_CALLS.length) {
    console.error('✗ LỖI: còn phiên Supabase cũ thì web rơi vào nhánh Supabase và KHÔNG xác minh phiên Worker — đúng ca khách bị kẹt.');
    process.exit(1);
  }
  const diag2 = win2.CZ_AUTH.diagnose();
  if (diag2.state !== 'in') {
    console.error('✗ LỖI: khách còn phiên Supabase cũ, provider đã đổi sang google ⇒ vẫn phải đăng nhập được (state = in), đang là "' + diag2.state + '".');
    process.exit(1);
  }

  /* ── ca 3: configured() phải đúng ───────────────────────────────────── */
  if (win1.CZ_AUTH.configured() !== true) {
    console.error('✗ LỖI: provider=google + có client id mà configured() = false ⇒ giao diện hiện "Chưa bật đăng nhập".');
    process.exit(1);
  }

  /* ── ca 4: đổi provider trong KV phải THẮNG cz-config.js ────────────── */
  /* cz-config.js đang ghi 'supabase'; KV ghi 'google' ⇒ phải chạy google. */
  const p4 = await makePage({ provider: 'google' });
  await wait(600);
  const d4 = p4.win.CZ_AUTH.diagnose();
  if (d4.provider !== 'google') {
    console.error('✗ LỖI: KV ghi provider=google (chủ trang bấm Lưu trong /admin) nhưng web vẫn chạy "' + d4.provider + '" — đổi provider vô hiệu im lặng.');
    process.exit(1);
  }

  /* ── ca 5: đổi NGƯỢC lại về supabase phải có tác dụng (đường lùi) ───── */
  const p5 = await makePage({ provider: 'supabase' });
  await wait(400);
  const d5 = p5.win.CZ_AUTH.diagnose();
  if (d5.provider !== 'supabase') {
    console.error('✗ LỖI: đổi ngược về supabase không có tác dụng ⇒ không lùi được khi sự cố.');
    process.exit(1);
  }

  console.log(JSON.stringify({
    errors0: [],
    dat: 5,
    checked: 'google: có gọi /api/auth/me · còn phiên SB cũ: không chạm Supabase, vẫn đăng nhập được · configured() · KV thắng cz-config (cả hai chiều)',
  }));
})();

/* ============================================================================
   t_space_guest_checking.js · KHÁCH MỞ MY SPACE KHÔNG ĐƯỢC TREO "ĐANG KIỂM TRA"
   ----------------------------------------------------------------------------
   Lỗi thật 26/12/2026 (ảnh chụp của chủ trang): khách (chưa đăng nhập) mở
   /my-space với provider Firebase thì dải trạng thái đứng mãi ở "Đang kiểm tra
   phiên đăng nhập…" dù nút Đăng nhập đã hiện. Hai thủ phạm:
     1. cz-space.js: loadAccount() lần đầu chạy lúc state còn 'checking' → vẽ
        statusBlock + ghi identity=''. Khi phiên chốt, onReady gọi lại
        loadAccount(false) nhưng rơi vào early-return (key === identity) nên
        KHÔNG BAO GIỜ xoá dòng trạng thái.
     2. cz-auth.js boot(): chuỗi khởi động Firebase lỗi (SDK không tải được —
        đúng ca jsdom này, ngoài đời là CDN chập chờn) thì `first.then(settle)`
        không có nhánh bắt lỗi → phải chờ lưới an toàn 8 giây.
   Bài này mở my-space THẬT (jsdom) với provider 'firebase' (jsdom không chạy
   được import() nên chuỗi Firebase lỗi ngay — ép đúng đường số 2), rồi khoá:
     · phiên chốt nhanh (state 'out' trước mốc 2s, không cần đợi 8s),
     · #spaceStatus không còn "Đang kiểm tra phiên đăng nhập…",
     · khối mời đăng nhập của khách hiện ra bình thường.
   Chạy:  node tests/t_space_guest_checking.js  (cần jsdom: cd tests && npm ci)
   ========================================================================== */
const assert = require('node:assert/strict');
const { page } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const p = page('my-space.html', {
    url: 'https://ssochuz.pages.dev/my-space',
    config: { CZ_API: 'https://cms.test', CZ_AUTH_PROVIDER: 'firebase' },
    fetch: async (url) => {
      url = String(url);
      const J = (b, status = 200) => new Response(JSON.stringify(b), { status });
      if (url.includes('/api/registry')) return J({ ok: true, reg: { lib: [], settings: {} } });
      return J({ ok: true, items: {} });
    },
    setup(win) {
      /* import() thật làm sập VM jsdom — tiêm móc CZ_FIREBASE_SDK_IMPORT để mô
         phỏng đúng ca "SDK Firebase không tải được" (CDN chập chờn). */
      /* trễ 500ms rồi mới lỗi: để lần vẽ đầu của my-space CHẮC CHẮN rơi vào lúc
         state còn 'checking' (đúng thứ tự ngoài đời), rồi phiên mới chốt —
         không có độ trễ này thì settle thắng cuộc đua và early-return không
         bao giờ bị thử. */
      win.CZ_FIREBASE_SDK_IMPORT = function () {
        return new Promise(function (_, rej) { setTimeout(function () { rej(new Error('giả lập: CDN Firebase không tải được')); }, 500); });
      };
    },
  });
  /* không đặt gì vào localStorage — đúng vai KHÁCH chưa từng đăng nhập */
  await wait(1600);

  const st = p.win.CZ_AUTH && p.win.CZ_AUTH.state();
  assert.equal(st, 'out', 'phiên phải chốt "out" nhanh (không chờ lưới 8s) — đang là: ' + st);

  const status = p.doc.querySelector('#spaceStatus');
  const text = status ? status.textContent : '';
  assert(!/Đang kiểm tra phiên đăng nhập/.test(text),
    'dải trạng thái vẫn treo "Đang kiểm tra phiên đăng nhập…" sau khi phiên đã chốt');

  const notice = p.doc.querySelector('#spaceLogin');
  assert(notice, 'nút Đăng nhập của khách phải tồn tại');
  const guestNote = notice.closest('[hidden]');
  assert(!guestNote, 'khối mời đăng nhập của khách không được bị ẩn');

  console.log('Khách mở My Space: phiên chốt nhanh, không còn treo "Đang kiểm tra phiên đăng nhập…".');
})().catch((e) => { console.error(e.stack || e); process.exit(1); });

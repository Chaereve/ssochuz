/* ==========================================================================
   ssochuz — cấu hình chung cho MỌI trang (index / reader / admin)
   Sửa DUY NHẤT file này là đổi kênh dữ liệu + nhà cung cấp đăng nhập cho cả web.
   --------------------------------------------------------------------------
   CZ_API : URL Worker Cloudflare (xem worker/README.md).
            · Dán URL vào đây -> web đọc dữ liệu từ KV: sửa truyện trong
              trang quản trị là người đọc thấy ngay, KHÔNG cần build/deploy.
            · Để trống '' -> web dùng file tĩnh /data/*.json trong repo
              (vẫn chạy bình thường, chỉ là phải deploy lại khi sửa dữ liệu).
   CZ_STATS_DIRECT : true = đọc số liệu xếp hạng thẳng từ Firestore cũ
            (chuseoz-library) để đối chiếu. Mặc định false: thống kê mới nằm
            trong Cloudflare Durable Object SQLite, không ghi KV theo mỗi view.

   --------------------------------------------------------------------------
   ĐĂNG NHẬP + DỮ LIỆU CÁ NHÂN — Firebase Auth + Firestore
   --------------------------------------------------------------------------
   Firebase Auth xử lý đăng nhập Google; Firestore lưu tủ truyện và tiến độ đọc.
   Cấu hình web Firebase bên dưới là công khai. Quyền riêng tư được bảo vệ bằng
   firestore.rules; KHÔNG bao giờ đưa Service Account key vào frontend.
   Cloudflare Worker xác minh Firebase ID token rồi cấp phiên Worker cho các
   API khác (bình luận, Hội viên, quản trị). Dữ liệu Supabase cũ chỉ được bỏ sau
   khi đã di trú/ánh xạ UID và thử lại với tài khoản thật.
   ========================================================================== */
window.CZ_API = 'chuseoz-cms.kimtong1906.workers.dev';   // CMS hiện có: dữ liệu truyện/comments/quản trị
window.CZ_COMMUNITY_API = 'ssochuz-community.kimtong1906.workers.dev'; // Worker mới, riêng reaction/góp gạch D1
window.CZ_STATS_DIRECT = false;                           // số xếp hạng lấy từ KV; true = đọc thẳng Firebase cũ

/* --- COMMUNITY (1.20.0) -----------------------------------------------
   · /api/community/tocs      → CMS hiện có (đọc mục lục công khai theo lô)
   · /api/community/reactions → Worker mới ssochuz-community (Cloudflare D1)
   · /api/community/brick     → Worker mới ssochuz-community (tối đa 1 viên/ngày)
   Community Worker gọi CMS nội bộ qua service binding CMS; không sửa
   worker/wrangler.toml của chuseoz-cms. Không có coin/thanh toán. */
                           // số xếp hạng lấy từ KV; true = đọc thẳng Firebase cũ
window.CZ_VAPID_PUBLIC_KEY = 'BDzU2yh_uWzhaTZ6HZe3s-aLk6w5BnKCv5gTzUZYNjTyObcAlJa5GnZGrbfwHeOdUpDistwMgMaKvnmqLiXzobs';   // khoá CÔNG KHAI VAPID cho Web Push (DevTools thấy là bình thường; khoá RIÊNG nằm trong secret Worker)

/* --- NHÀ CUNG CẤP ĐĂNG NHẬP ---------------------------------------------
   'firebase' = Firebase Auth + Firestore (chỉ bật sau khi di trú hoàn tất)
   'supabase' = Supabase Auth cũ (giữ trong lúc di trú)
   'google'   = Google Identity Services + phiên Worker (đường cũ)
   ''         = tắt đăng nhập (bình luận sẽ báo cần đăng nhập)                 */
window.CZ_AUTH_PROVIDER = 'firebase'; // 25/12/2026: di trú hoàn tất (user 22/12, dữ liệu cá nhân → D1 23/12, chữ truyện → KV 25/12) — Supabase nghỉ hưu.

/* --- FIREBASE (cấu hình web công khai; quyền dữ liệu nằm ở Firestore Rules) --- */
window.CZ_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyByhW49z0p_e94sBfUKOLR_eiibU6BdT_A',
  authDomain: 'ssochuz-userdata.firebaseapp.com',
  projectId: 'ssochuz-userdata',
  storageBucket: 'ssochuz-userdata.firebasestorage.app',
  messagingSenderId: '431204063655',
  appId: '1:431204063655:web:053db0ac32383bddcb3e82'
};

/* --- ĐĂNG NHẬP CÙNG NGUỒN (Firebase "redirect best practices" phương án 3) ---
   true = đường đăng nhập KIỂU CHUYỂN TRANG (dự phòng khi popup bị chặn) đi
   qua app Firebase phụ với authDomain = chính domain web, nhờ proxy
   functions/__/[[path]].js phục vụ /__/auth/* cùng nguồn — trình duyệt hiện
   đại hết chặn (bộ nhớ first-party đầu-cuối). Popup — đường đăng nhập chính —
   KHÔNG đổi gì: vẫn authDomain *.firebaseapp.com, không phụ thuộc cờ này.
   ⚠️ ĐỂ ĐƯỜNG CHUYỂN TRANG THÔNG, chủ trang phải khai 1 lần trong
     Google Cloud Console → project ssochuz-userdata → APIs & Services →
     Credentials → OAuth 2.0 Client (Web client auto created by Google Service)
       · Authorized JavaScript origins  += https://ssochuz.pages.dev
       · Authorized redirect URIs       += https://ssochuz.pages.dev/__/auth/handler
   Chưa khai thì riêng nút "Đăng nhập kiểu chuyển trang" hiện lỗi Google 400
   redirect_uri_mismatch (đăng nhập popup vẫn chạy bình thường). */
window.CZ_FIREBASE_AUTH_SELF = true;

/* --- SUPABASE: ĐÃ NGHỈ HƯU (25/12/2026) ----------------------------------
   Đăng nhập đã sang Firebase, dữ liệu cá nhân ở Cloudflare D1, chữ truyện đã
   hồi hương về KV (84/84, Actions "Hồi hương sách về KV"), secret
   SUPABASE_SERVICE_ROLE đã gỡ khỏi Worker. KHÔNG thêm lại URL/khoá ở đây —
   cần bật lại thì dán URL trong /admin → Cài đặt & đồng bộ → Đăng nhập. */

/* --- GOOGLE (dùng khi CZ_AUTH_PROVIDER = 'google', hoặc làm nút dự phòng) -- */
window.CZ_GOOGLE_CLIENT_ID = '164350528370-3jmoj701gt07kl4v832vpb25qsfd3qh2.apps.googleusercontent.com';

/* --- QUYỀN QUẢN TRỊ -------------------------------------------------------
   KHÔNG đặt email quản trị hay khoá bí mật trong file này. Worker xác nhận quyền
   bằng biến Secret ADMIN_EMAILS rồi chỉ trả về cờ admin:true sau khi đăng nhập.
   Nhờ vậy danh sách tài khoản quản trị không xuất hiện trong DevTools/API công khai. */

/* Firebase: KHÔNG còn dùng để đăng nhập hay xếp hạng.
   CZ_FIREBASE_PROJECT chỉ để /api/stats/import-firebase kéo số CŨ về KV 1 lần. */
window.CZ_FIREBASE_PROJECT = window.CZ_FIREBASE_PROJECT || "chuseoz-library";

/* --- chuẩn hoá URL: dán thiếu https:// hay thừa / ở cuối đều vẫn chạy đúng ---
   (thiếu https:// thì trình duyệt hiểu thành đường dẫn trong web và mọi lệnh gọi
    Worker sẽ thất bại âm thầm — web lặng lẽ quay về dữ liệu tĩnh) */
(function () {
  function fix(u) {
    u = String(u || '').trim().replace(/\/+$/, '');
    return (u && !/^https?:\/\//i.test(u)) ? 'https://' + u : u;
  }
  window.CZ_API = fix(window.CZ_API);
  window.CZ_COMMUNITY_API = fix(window.CZ_COMMUNITY_API);
})();

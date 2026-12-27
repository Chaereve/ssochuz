/* ============================================================================
   PROXY /__/* → ssochuz-userdata.firebaseapp.com (Cloudflare Pages Function)
   ----------------------------------------------------------------------------
   Vì sao có (23/12/2026): Firebase Auth kiểu CHUYỂN TRANG (signInWithRedirect)
   đi qua authDomain *.firebaseapp.com — KHÁC nguồn với web. Trình duyệt hiện
   đại (Chrome 115+ phân vùng bộ nhớ, Safari 16.1+, Firefox ETP) không cho iframe
   khác nguồn đọc lại bộ nhớ đã ghi lúc chuyển trang ⇒ getRedirectResult trả
   RỖNG: khách chọn tài khoản Google xong, quay về vẫn là khách, không lỗi.
   Đây là "phương án 3" trong tài liệu chính thức của Firebase (redirect best
   practices): phục vụ chính các trang /__/auth/* từ CÙNG NGUỒN với web bằng
   cách proxy sang firebaseapp.com. Khi cz-config.js bật CZ_FIREBASE_AUTH_SELF,
   authDomain = chính domain web ⇒ popup lẫn redirect đều cùng nguồn, hết bệnh.

   Phạm vi: /__/auth/* (handler, iframe, experiments.js…) và /__/firebase/init.json
   (trang handler tự gọi tương đối về cùng nguồn). Không đụng route nào khác.
   Bí mật: KHÔNG có — mọi thứ đi qua đây đều là tài nguyên công khai của
   Firebase Auth; cấu hình web Firebase vốn công khai trong cz-config.js.

   LƯU Ý CHỦ TRANG — bật tính năng cần đúng 1 bước console (xem cz-config.js,
   khối CZ_FIREBASE_AUTH_SELF): thêm JavaScript origin + redirect URI
   https://<domain>/__/auth/handler vào OAuth client của project. Chưa khai mà
   bật cờ thì Google trả redirect_uri_mismatch cho mọi lượt đăng nhập.
   ========================================================================== */
const UPSTREAM = 'https://ssochuz-userdata.firebaseapp.com';

export async function onRequest({ request, params }) {
  const url = new URL(request.url);
  const path = Array.isArray(params.path) ? params.path.join('/') : String(params.path || '');
  /* chỉ proxy đúng hai nhánh Firebase Auth cần; đường /__/* lạ thì trả 404
     thay vì biến trang này thành proxy mở */
  if (!/^(auth|firebase)\//.test(path)) {
    return new Response('Not found', { status: 404 });
  }
  const target = UPSTREAM + '/__/' + path + url.search;
  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('cookie');          /* không chuyển cookie của web sang Firebase */
  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;
  const res = await fetch(target, init);
  const out = new Headers(res.headers);
  /* handler có thể 302 nội bộ về chính firebaseapp.com — viết lại về cùng
     nguồn để trình duyệt không rời khỏi domain web (mất first-party là mất
     luôn tác dụng của proxy) */
  const loc = out.get('location');
  if (loc && loc.indexOf(UPSTREAM) === 0) out.set('location', loc.slice(UPSTREAM.length));
  /* fetch() của Workers đã GIẢI NÉN body; giữ content-encoding/length cũ là
     trình duyệt nhận header gzip với body trần — hỏng trang handler */
  out.delete('content-encoding');
  out.delete('content-length');
  out.set('cache-control', 'no-store');
  return new Response(res.body, { status: res.status, headers: out });
}

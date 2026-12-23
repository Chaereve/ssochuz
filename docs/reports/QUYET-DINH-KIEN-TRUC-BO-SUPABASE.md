# Quyết định kiến trúc: rời Supabase, dùng Cloudflare + Firebase Auth

## Quyết định

Đích đến được chủ dự án chấp thuận:

- **Cloudflare Pages**: host giao diện tĩnh.
- **Cloudflare Workers**: API/CMS và xác minh phiên.
- **Firebase Authentication**: đăng nhập Google, giữ danh tính người dùng ổn định; Google là provider đăng nhập của Firebase, không phải nơi host dữ liệu.
- **Cloudflare D1**: nguồn dữ liệu chính cho follows và reading progress.
- **Cloudflare Durable Objects**: tiếp tục giữ membership và các luồng hiện hữu cần tính tuần tự; không reset/xóa.
- **Cloudflare R2**: ảnh/tệp khi cần.
- **Cloudflare KV**: cache/metadata và nội dung đang dùng; không thêm dữ liệu ghi dày mới.
- **Supabase/Firebase Firestore hiện có**: chỉ bản đối chiếu/rollback trong giai đoạn chuyển. Không phải đích cuối của dữ liệu follows/progress. Không xóa dữ liệu nguồn trong phạm vi kế hoạch này.

Mục tiêu vận hành là chỉ còn Cloudflare cho host/backend và Firebase Auth cho xác thực. Sau khi chuyển đổi, không để ứng dụng phụ thuộc Supabase ở runtime; chỉ ngừng dịch vụ/dữ liệu cũ sau khi có backup, đối chiếu đạt và chủ dự án duyệt riêng.

## Hiện trạng đã biết

- `cz-config.js` hiện đặt `CZ_AUTH_PROVIDER = 'supabase'`; không được đổi trực tiếp trước khi xác minh migration danh tính.
- `src/cz-personal.js` và Community Worker hiện có các luồng Supabase. Community Worker xác minh Supabase token qua service binding CMS; đây là mã đang chạy, không phải kiến trúc đích.
- Repo có công cụ Supabase → Firebase Auth/Firestore (`tools/migrate_supabase_to_firebase.mjs`). Công cụ này **không** chuyển dữ liệu cá nhân sang D1, nên không dùng nguyên trạng như quy trình cutover cuối.
- Chủ dự án đã cung cấp D1 database ID `6543f3ef-4ec1-4373-9115-1246cb192540`; schema workflow và data apply đã chạy thành công. Dry-run sau backfill: 13 follows, 528 progress; 0 mục cần sao chép, 0 hàng lỗi. Runtime cutover chưa deploy.
- Kết nối Supabase của Arena đang hiển thị project `Chaereve Request Board`, không khớp project Ssochuz trong cấu hình repo; không dùng project này để đọc/ghi dữ liệu Ssochuz.
- KV writes đã vượt mốc Free trong một báo cáo cũ. Chưa có baseline sau deploy mới; không dùng số cũ để suy ra mức dùng hiện tại hoặc tự thay đổi gói.

## Các giai đoạn bắt buộc

### 1. Kiểm kê và dry-run chỉ đọc

- Xác minh project Supabase/Firebase đúng qua bảng điều khiển của chủ dự án, không lấy dữ liệu từ project Supabase không liên quan.
- Chạy dry-run đọc-only để đếm tài khoản, UID, follows, progress và các trường liên quan; báo cáo phải che email/UID.
- Phân loại tài khoản không có Google identity hoặc UID xung đột. Không tự ghép tài khoản mơ hồ.
- Sao lưu/khả năng khôi phục các nguồn hiện hữu, bao gồm dữ liệu Cloudflare DO/KV liên quan; tuyệt đối không reset DO.
- Chưa đổi provider, chưa chạy apply hay ghi production trong giai đoạn này.

### 2. Chuẩn bị đích Cloudflare

- Tạo/xác minh D1 đúng account/environment; thay placeholder bằng ID thật trong cấu hình deploy được bảo vệ phù hợp (không commit secret; dùng vars/binding theo chuẩn repo).
- Viết migration D1 append-only cho follows/progress, khóa theo Firebase UID + story slug; UPSERT chỉ nhận phiên bản mới hơn.
- Xây API D1 chỉ nhận UID từ phiên đã được CMS xác minh; không tin UID do client gửi. Thêm giới hạn payload, batch, idempotency và xử lý lỗi rõ ràng.
- Bổ sung xác minh Firebase ID token/session cho Community Worker. Trong thời gian chuyển, duy trì tương thích luồng hiện tại đến khi canary xác nhận; mục tiêu sau cutover là không cần Supabase JWT/service key.
- Kiểm thử local đầy đủ; chưa deploy hoặc chạy migration remote.

### 3. Chuyển dữ liệu và đối chiếu

- Giữ ánh xạ UID ổn định giữa Supabase Auth cũ và Firebase Auth. Nếu Firebase UID khác Supabase UID, migration phải có bảng ánh xạ được kiểm chứng; không đổi chủ sở hữu membership, comments hoặc dữ liệu hiện hữu.
- Backfill follows/progress idempotent từ Supabase đã cấu hình sang D1; workflow xác nhận hoàn tất, không xóa nguồn.
- Dry-run sau apply xác nhận 13/13 follows và 528/528 progress hiện có hoặc mới hơn trong D1; 0 hàng lỗi.
- Runtime canary và xác minh theo tài khoản, nhiều thiết bị, đăng xuất/đăng nhập, rollback vẫn cần thực hiện trước khi tắt đường dữ liệu cũ.
- Firestore/Supabase giữ nguyên làm bản đối chiếu/rollback; không thu hồi hay xóa dữ liệu trong nhánh cutover.

### 4. Cutover và gỡ Supabase

- Chỉ sau khi dry-run, backfill, đối chiếu và canary đạt mới chuyển mặc định sang Firebase Auth + D1.
- Xác minh membership, quyền truy cập, comments và UID trước/sau cutover; không di chuyển membership khỏi Durable Objects trong đợt này.
- Gỡ Supabase khỏi runtime, CSP, cấu hình và secrets chỉ sau khi không còn request phụ thuộc; kiểm tra bằng grep/test/build và telemetry sau deploy.
- Supabase project/dữ liệu giữ nguyên trong thời hạn rollback đã thống nhất. Xóa project, thu hồi dữ liệu hoặc tắt dịch vụ có tính phá hủy là quyết định riêng, không tự thực hiện.

## Trạng thái cutover hiện tại

- D1 schema, data apply và dry-run hậu kiểm đã thành công theo xác nhận chủ dự án.
- Nhánh chuẩn bị này đổi đường dữ liệu cá nhân khi dùng Firebase Auth sang Community Worker `/api/personal` (D1), giữ UID xác minh phía server; Supabase/Firestore/KV legacy không bị xóa.
- Chưa deploy hoặc bật thay đổi runtime production. Cần review PR, deploy Worker có CORS PUT, deploy frontend, rồi canary đọc/ghi theo tài khoản và kiểm tra rollback trước khi đổi mặc định rộng rãi.
- Không tắt Supabase, không thu hồi secrets, không xóa dữ liệu cho tới khi có xác nhận riêng sau chu kỳ đối chiếu/rollback.

Không yêu cầu chủ dự án gửi token, mật khẩu, service-account key hay secret qua chat. Cấu hình bí mật chỉ được thực hiện trực tiếp trong GitHub/Cloudflare/Firebase Console theo hướng dẫn an toàn.

## Tiêu chí hoàn tất

- Đăng nhập Google qua Firebase hoạt động trên web production và Worker xác minh đúng Firebase UID.
- D1 production có migration đúng, backup/rollback khả dụng; follows/progress được đối chiếu theo tài khoản và không mất cập nhật mới hơn.
- Membership/DO, comments và dữ liệu quyền sở hữu vẫn ánh xạ đúng UID.
- Các luồng frontend/backend không còn gọi Supabase; không còn Supabase secret/URL cần cho runtime.
- CI, browser tests và smoke tests qua; theo dõi lỗi/quota sau deploy đủ một chu kỳ vận hành đã thống nhất.
- Không xóa dữ liệu Supabase/Firestore hoặc ngừng khả năng rollback nếu chưa có phê duyệt riêng.

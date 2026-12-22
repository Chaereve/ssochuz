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
- Chủ dự án đã cung cấp D1 database ID `6543f3ef-4ec1-4373-9115-1246cb192540`; đã điền vào `community-worker/wrangler.toml`. Chưa xác minh ID này thuộc đúng account/database, chưa đọc schema/health production và chưa áp migration remote.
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
- Backfill follows/progress idempotent từ nguồn đã xác minh sang D1; không xóa nguồn.
- So sánh số hàng, UID, slug và timestamp; kiểm tra tài khoản thiếu/trùng. Không ghi thông tin nhận dạng vào log.
- Chạy dual-write/đối chiếu có cờ nếu phù hợp, rồi canary với tài khoản được chọn; thử theo dõi/bỏ theo dõi, cập nhật tiến độ, nhiều thiết bị, đăng xuất/đăng nhập và rollback.
- Firestore/Supabase giữ làm bản đối chiếu/rollback tới khi chủ dự án xác nhận điều kiện cutover đạt.

### 4. Cutover và gỡ Supabase

- Chỉ sau khi dry-run, backfill, đối chiếu và canary đạt mới chuyển mặc định sang Firebase Auth + D1.
- Xác minh membership, quyền truy cập, comments và UID trước/sau cutover; không di chuyển membership khỏi Durable Objects trong đợt này.
- Gỡ Supabase khỏi runtime, CSP, cấu hình và secrets chỉ sau khi không còn request phụ thuộc; kiểm tra bằng grep/test/build và telemetry sau deploy.
- Supabase project/dữ liệu giữ nguyên trong thời hạn rollback đã thống nhất. Xóa project, thu hồi dữ liệu hoặc tắt dịch vụ có tính phá hủy là quyết định riêng, không tự thực hiện.

## Điều kiện chặn hiện tại

Chưa đủ cơ sở để chạy migration live hoặc bật Firebase làm provider mặc định:

1. Repo chưa xác nhận D1 production ID/binding.
2. Chưa có dry-run đã xác minh từ đúng project Ssochuz.
3. Migration hiện có đích Firestore, không phải D1; cần thiết kế/backfill D1 tương ứng trước cutover.
4. Chưa đối chiếu UID Firebase với UID đang gắn vào membership/comments và tài khoản cũ.
5. GitHub Actions Secrets API từ môi trường hiện tại trả 403; không thể xác nhận secrets hoặc chạy preflight thông qua Actions bằng phiên này. Đã thêm workflow D1 dry-run đọc-only và apply riêng có chuỗi xác nhận; chưa chạy workflow nào.

Không yêu cầu chủ dự án gửi token, mật khẩu, service-account key hay secret qua chat. Cấu hình bí mật chỉ được thực hiện trực tiếp trong GitHub/Cloudflare/Firebase Console theo hướng dẫn an toàn.

## Tiêu chí hoàn tất

- Đăng nhập Google qua Firebase hoạt động trên web production và Worker xác minh đúng Firebase UID.
- D1 production có migration đúng, backup/rollback khả dụng; follows/progress được đối chiếu theo tài khoản và không mất cập nhật mới hơn.
- Membership/DO, comments và dữ liệu quyền sở hữu vẫn ánh xạ đúng UID.
- Các luồng frontend/backend không còn gọi Supabase; không còn Supabase secret/URL cần cho runtime.
- CI, browser tests và smoke tests qua; theo dõi lỗi/quota sau deploy đủ một chu kỳ vận hành đã thống nhất.
- Không xóa dữ liệu Supabase/Firestore hoặc ngừng khả năng rollback nếu chưa có phê duyệt riêng.

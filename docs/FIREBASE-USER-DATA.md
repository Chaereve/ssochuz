# Di trú Supabase → Firebase do chủ trang chạy

## Mục tiêu và giới hạn an toàn

Có thể chạy di trú một lần mà không yêu cầu người dùng bấm nút liên kết. Tool `tools/migrate_supabase_to_firebase.mjs`:

- Nhập Firebase Auth user với **UID cũ của Supabase**, cùng Google provider identity lấy từ Supabase Auth. Nếu Firebase chấp nhận các identity này, người dùng đăng nhập Google bình thường sẽ nhận lại chính UID đó.
- Chép `story_follows` và `reading_progress` sang Firestore `users/{uid}/follows/{storySlug}` và `users/{uid}/progress/{storySlug}`. UID Firebase giữ nguyên bằng Supabase UID.
- Bình luận/đánh giá, hồ sơ và không gian thành viên, cùng quyền VIP/đơn hàng trong Cloudflare Durable Object **không được chép sang Firestore**: chúng tiếp tục ở Cloudflare và vẫn gắn đúng người nhờ UID không đổi. Đây là dữ liệu cần đối chiếu sau migration; đừng xoá hoặc reset Durable Objects.
- Không xóa hoặc ghi vào Supabase. Firestore ghi theo kiểu thêm/cập nhật bản cũ hơn; chạy lại được.
- Mặc định là **dry-run**, không ghi gì. `--apply` chỉ chạy nếu không có tài khoản thiếu Google identity, email trùng hoặc tài khoản Firebase xung đột. Tool dừng thay vì tự gộp danh tính không chắc chắn.
- Người dùng không cần thao tác di trú riêng; sau khi chủ trang hoàn tất và bật Firebase, họ chỉ đăng nhập Google như bình thường.

Nếu dry-run báo `cannotAutoLink > 0`, các tài khoản đó không có Google identity trong Supabase. Không thể tự gắn Google identity cho họ một cách an toàn nếu chưa có phương thức đăng nhập tương ứng; **không chạy `--apply`** khi còn tài khoản này. Cần xử lý thêm phương thức email-link hoặc đối soát riêng trước khi chuyển.

## Chuẩn bị trên máy chủ trang (không gửi bí mật qua chat)

Cần quyền đọc Supabase Auth/PostgREST và quyền quản trị Firebase Authentication + Firestore. Nên dùng Google Cloud ADC (`gcloud auth application-default login`) thay vì tạo service-account key. Nếu dùng service-account JSON, để tệp ngoài repo; repo đã ignore các tên credential thường dùng. Không commit hoặc gửi tệp đó cho ai.

### Không dùng terminal: GitHub Actions (dry-run, chỉ đọc)

Workflow `.github/workflows/firebase-migration-dry-run.yml` chạy báo cáo từ trang GitHub Actions; nó không có đường `--apply`, không ghi Firestore/Auth, không gọi Worker completion marker và ẩn email/UID khỏi log. Báo cáo cũng kiểm tra quyền đọc Firestore; Apply sẽ dừng trước khi nhập thêm Auth nếu thiếu quyền đó. Workflow chỉ xuất hiện sau khi workflow này được merge vào `main`.

Sau khi có trên `main`, vào GitHub → Settings → Secrets and variables → Actions, tạo đúng hai **Repository secrets**:

- `MIGRATION_SUPABASE_SERVICE_ROLE`: Supabase service-role key (lấy trong Supabase Dashboard → Project Settings → API Keys).
- `MIGRATION_FIREBASE_ADMIN_JSON`: toàn bộ nội dung tệp JSON của service account `ssochuz-migration` vừa tạo, có quyền Firebase Authentication Admin và Cloud Datastore User.

Chỉ dán bí mật vào ô GitHub Secret; không dán vào chat, issue, commit hay workflow log. Sau đó Actions → **Firebase migration dry-run** → Run workflow. Đây chỉ là báo cáo khô. Không bật Firebase provider trong bước này.

Chỉ sau khi đã xem báo cáo và chủ trang xác nhận rõ, mới vào Actions → **Firebase migration apply**, nhập chính xác `APPLY FIREBASE USER DATA` rồi chạy. Workflow này nhập Auth và chép follow/progress; nó **không** đặt cờ Worker hoàn tất hay đổi provider. Cần kiểm tra tóm tắt `Apply result`, xác nhận dữ liệu đúng, rồi làm bước xác nhận Worker riêng trước khi bật Firebase. Supabase được giữ nguyên.

Xoá/revoke Firebase service-account key sau khi hoàn tất mọi bước cần dùng nó.

### Chạy cục bộ (nếu có terminal)

Cài dependencies trong repo, rồi đặt biến môi trường cục bộ. Ví dụ PowerShell:

```powershell
$env:SUPABASE_URL = 'https://<project>.supabase.co'
$env:SUPABASE_SERVICE_ROLE = '<đọc trực tiếp từ kho secret của bạn; không dán vào chat>'
$env:FIREBASE_PROJECT_ID = 'ssochuz-userdata'
$env:WORKER_API_URL = 'https://<worker-cms-host>'
$env:WORKER_ADMIN_KEY = '<đọc từ kho secret; không dán vào chat>'
# Tuỳ chọn nếu không dùng gcloud ADC:
$env:GOOGLE_APPLICATION_CREDENTIALS = 'C:\duong-dan-ngoai-repo\firebase-admin.json'
```

Worker mới phải được deploy trước để nhận endpoint `/api/admin/uid-bulk-complete`. Nếu lần chạy có chép dữ liệu nhưng Worker chưa được cập nhật, tool sẽ báo `workerMarkedComplete: false` hoặc lỗi xác nhận; dữ liệu đã chép vẫn còn, chạy lại sau khi Worker cập nhật để ghi nhận cờ. **Chưa đổi provider cho tới khi xác nhận cờ này.**

Chạy báo cáo trước:

```powershell
npm run migrate:supabase-firebase
```

Đọc kỹ số lượng và lỗi. Chỉ khi tất cả người dùng được nhận diện, email không trùng và không có conflict mới chạy:

```powershell
npm run migrate:supabase-firebase -- --apply
```

Tool có thể nhập một phần Firebase Auth rồi dừng nếu API trả lỗi; chạy lại sau khi xử lý lỗi sẽ bỏ qua tài khoản đã nhập đúng. Không xóa Supabase. Sau khi hoàn tất, cần xác minh số user/tiến độ/tủ truyện, kiểm tra đăng nhập Firebase bằng tài khoản thử nghiệm, rồi mới bật Firebase làm provider mặc định.

## Cấu hình Firebase hiện tại

- Project ID: `ssochuz-userdata`.
- Google login đi qua Firebase Authentication.
- Worker xác minh Firebase ID token rồi cấp session cho API Cloudflare.
- `cz-config.js` chứa web config công khai, không phải service-account key.
- Dán nội dung `firestore.rules` vào Firebase Console → Firestore Database → Rules rồi Publish. Rules chỉ cho user đọc/ghi collection con thuộc đúng UID; mọi collection khác bị từ chối.

## Kiểm tra

- `node tests/t_firebase_migration.mjs`: UID/import record, dữ liệu progress/follow và giữ bản mới hơn.
- `node tests/t_firebase_auth.mjs`: kiểm token Firebase và Worker session.
- `node tests/t_personal_firebase.js`: Firestore hydration/persist/delete theo UID.

# Kế hoạch tối ưu Cloudflare và chuyển dữ liệu cá nhân sang Cloudflare

Ngày rà soát: 2026-12-22 · Phạm vi được chọn: giữ Firebase Google Authentication; đưa follows/reading progress sang Cloudflare D1; giữ Firebase/Supabase làm bản nguồn dự phòng đến khi đối chiếu hoàn tất.

## Tình trạng đã kiểm tra trong repo

- **Cloudflare Pages**: trang web và tệp ảnh đã mirror được phục vụ dạng tĩnh. `npm run check:quota` hiện đếm 84 bộ, 1.756 chương, 83 tệp book; 37,30 MB bản tĩnh trên trần KV 1.024 MB (3,64% theo phép tính repo). 84 bìa và 10 ảnh chương đã mirror; không còn URL ảnh cần tải trực tiếp từ Supabase.
- **Cloudflare KV + CMS Worker**: registry, nội dung, comments và một số dữ liệu legacy vẫn có đường đi qua KV; nội dung lớn có cơ chế overflow. KV là nơi đọc nhanh, không nên dùng làm kho ghi dày.
- **Cloudflare Durable Objects**: cấu hình CMS có `STATS_DO`, `MEMBERSHIP_DO`, `PRIVATE_BOOKS`, `MEMBER_SPACES`. Mã stats đã có đường DO, có đường lùi KV. Phải giữ nguyên state DO; không xóa/reset namespace.
- **Cloudflare D1**: `community-worker` đã có schema/action cho reactions và brick. Nhưng `community-worker/wrangler.toml` trong repo vẫn ghi `REPLACE_WITH_CLOUDFLARE_D1_DATABASE_ID`; vì vậy chưa thể kết luận D1 production đã được tạo/bind/deploy chỉ dựa trên repo.
- **Dữ liệu cá nhân**: sau luồng di trú hiện tại, Firebase Auth là danh tính; follow/progress của người dùng đang được đọc/ghi qua Firestore trong mode Firebase. Có dữ liệu legacy/đối chiếu ở Worker KV và Supabase. Không xóa Firestore, Supabase, KV hay DO.
- **Đo hạn mức tài khoản**: chạy `npm run check:quota` tại workspace chỉ đo được phần repository; phần account analytics cần `CLOUDFLARE_API_TOKEN` chỉ-đọc. Chưa có con số xác thực về mức dùng thực tế của gói Paid trong môi trường này. Không suy từ số liệu Free cũ ra số dùng Paid.

## Kiến trúc đích

```text
Cloudflare Pages  → giao diện + ảnh/tệp tĩnh
CMS Worker        → registry/book/comments và API hiện hữu
KV                → metadata/read-heavy; không nhận ghi tần suất cao mới
Durable Objects   → dữ liệu có tính tuần tự/đồng bộ hiện có (stats, membership, spaces)
Community Worker  → xác thực Firebase session qua CMS + API cá nhân
Cloudflare D1     → follows + reading_progress + reaction aggregates/actions
Firebase Auth     → chỉ xác thực Google và giữ UID ổn định
Firebase/Supabase → giữ nguyên ở chế độ đối chiếu/rollback cho đến khi xác minh đủ
```

Không chuyển `auth.users` hay đổi cách đăng nhập trong đợt này. Không biến KV thành nơi lưu mọi dữ liệu. D1 dành cho các hàng dữ liệu cá nhân dạng quan hệ; DO chỉ dành cho các luồng cần serialization/atomic coordination đã có.

## Kế hoạch triển khai an toàn

1. **Đo trước**: chạy workflow GitHub Actions “Đo hạn mức Cloudflare” sau khi nâng gói; chỉ cần token `Account Analytics: Read` được lưu trong GitHub Secret, không gửi token qua chat. Lưu baseline requests, KV reads/writes/LIST, D1/DO nếu analytics hiện có trả các chỉ số đó. Xác nhận đúng account và Worker đang phục vụ production.
2. **D1 schema/API (chỉ mã + test local)**: thêm bảng follow/progress có khóa `(uid, story_id)`, index theo UID và thời gian cập nhật; API nhận Firebase Worker session, Worker CMS xác minh session trước khi dùng UID. Request body không được tự chọn UID. Giới hạn body/batch; dùng UPSERT có điều kiện theo `updated_at` để thiết bị cũ không ghi đè dữ liệu mới.
3. **Provision riêng, không đụng CMS KV**: tạo/kiểm tra D1 namespace cho community worker, áp migration append-only và xác minh health/binding. Không chỉnh binding hay reset các DO/KV hiện hành. Nếu D1 hiện chưa có, dừng trước khi bật route production.
4. **Backfill không mất nguồn**: mỗi UID được đọc từ Firestore/Supabase legacy và D1 được ghi idempotent; không xóa nguồn. So sánh số hàng, UID, slug và mốc mới nhất theo từng tài khoản; tạo báo cáo chỉ đếm, không in email/UID.
5. **Dual-read/dual-write có cờ**: trước tiên đọc D1 và fallback Firestore khi chưa có row; trong giai đoạn kiểm chứng ghi D1 và giữ Firestore cập nhật. Mọi lỗi D1 phải hiện rõ và không xóa bản cũ. Không chuyển mặc định cho tất cả người dùng chỉ dựa vào `xong` ở một màn Admin.
6. **Canary và xác minh**: thử với tài khoản chủ trang/tài khoản kiểm thử; xác nhận theo dõi/bỏ theo dõi, tiến độ đọc, đổi thiết bị, đăng xuất/đổi UID, guest merge và dữ liệu ngày cũ. Theo dõi Worker errors, D1 errors/rows, quota trong ít nhất một chu kỳ ngày.
7. **Cutover từng bước**: chỉ sau đối chiếu đầy đủ mới chuyển đọc/ghi sang D1 theo cờ cấu hình; giữ Firestore/Supabase read-only làm rollback. Không xóa hoặc ngừng trả phí dịch vụ nguồn nếu chưa có phê duyệt riêng và backup có thể khôi phục.

## Những điều tuyệt đối chưa làm

- Không chạy lại Firebase Apply hay bất kỳ migration live nào trong bước rà soát này.
- Không xóa/ghi đè dữ liệu Firebase, Supabase, KV, D1 hoặc Durable Objects production.
- Không deploy Worker mới chỉ vì người dùng đã nâng gói Paid; phải xác nhận binding/database ID và CI trước.
- Không tuyên bố “không thể chạm limit”: gói Paid vẫn có trần/giới hạn kỹ thuật và chi phí theo từng sản phẩm. Cần đọc Analytics/dashboard thật rồi mới đặt ngưỡng cảnh báo phù hợp.

## Điều kiện để bắt đầu code cutover

- D1 production ID/binding của `ssochuz-community` đã được xác nhận (không còn placeholder trong cấu hình deploy).
- Xác nhận luồng Firebase hiện trả Worker session mà CMS `/api/auth/me` chấp nhận; Community Worker phải xác minh session bằng service binding, không chỉ decode `sub` trong JWT.
- Có baseline quota sau nâng cấp và kế hoạch rollback đã kiểm thử.
- Dry-run đếm được Firestore hiện hành và D1 đích mà không sửa/xóa nguồn.

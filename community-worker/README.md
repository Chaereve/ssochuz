# Ssochuz Community Worker

Worker độc lập cho chapter reactions, hộp góp gạch ảo và API follows/reading progress trên D1. Không sửa/không dùng `worker/wrangler.toml`; tệp đó tiếp tục là cấu hình của CMS production hiện có `chuseoz-cms`. Schema và backfill D1 đã được chủ dự án chạy thành công; frontend đang được chuẩn bị chuyển sang Personal API qua một thay đổi riêng, chưa deploy/cutover runtime.

- Wrangler config: `community-worker/wrangler.toml`
- Entry point: `community-worker/index.js`
- Worker name: `ssochuz-community`
- D1 migrations: `community-worker/migrations/0001_community.sql` (community actions), `0002_personal_library.sql` (follows/progress).
- D1 binding: `CZ_DB`; database ID do chủ dự án cung cấp. Chủ dự án xác nhận workflow schema apply và data apply chạy thành công; dry-run sau backfill báo 0 hàng cần sao chép, 13/13 follows và 528/528 progress đã current/newer, 0 hàng lỗi.
- Service binding `CMS` trỏ tới `chuseoz-cms` để xác minh access token/Worker session qua `/api/auth/me` và kiểm tra registry/TOC public. CMS trả UID đã xác minh; Community Worker không lấy UID từ request body.
- Web hiện vẫn gọi luồng legacy cho dữ liệu cá nhân; endpoint D1 chưa được bật làm nguồn đọc/ghi production.

## Tạo D1 và deploy

D1 database ID do chủ dự án cung cấp đã được ghi vào `community-worker/wrangler.toml`; chưa được xác nhận từ Cloudflare. **Không chạy lệnh remote hoặc deploy cho tới khi review/approve riêng.** Sau khi được phép triển khai, kiểm tra đúng database trước rồi chạy từ thư mục `community-worker/`:

```bash
npx wrangler d1 info ssochuz-community --remote
npx wrangler d1 migrations apply ssochuz-community --remote
npx wrangler deploy
```

Để lấy URL mặc định, tên Worker là `ssochuz-community`; nếu workers.dev bật thì cấu hình client trong `cz-config.js` phải trỏ tới `https://ssochuz-community.<account-subdomain>.workers.dev`. Nếu account subdomain khác, chỉ đổi `CZ_COMMUNITY_API`, không đổi URL CMS cũ.

Kiểm tra sau deploy:

```bash
curl -s https://ssochuz-community.<account-subdomain>.workers.dev/api/health
```

Health cần có `worker: "ssochuz-community"`, `d1: true`, `cmsBinding: true`. Endpoint actions là `POST /api/community/reactions` và `POST /api/community/brick`.

### Personal API (đã có code, chưa cutover)

- `GET /api/personal` trả follows và progress của UID do CMS xác minh.
- `PUT /api/personal` nhận `{ follows: [...], progress: [...], deleteFollows: [slug...], deleteProgress: [slug...] }`, tối đa 100 thao tác tổng mỗi request; không nhận UID làm định danh và bỏ qua thuộc tính `userId` nếu client gửi. CORS cho phép `GET`, `PUT`, `OPTIONS` (cùng các phương thức community hiện hữu).
- Follows/progress dùng khóa `(verified user_id, story_id)`. Xóa dùng tombstone để backfill cũ không tự làm sống lại; chỉ bản ghi mới hơn tombstone mới kích hoạt lại. Progress chỉ upsert khi `updated_at` mới hơn hàng hiện tại; timestamp bất thường ở tương lai bị thay bằng fallback an toàn.
- Mọi API cần token hợp lệ mà CMS `/api/auth/me` xác nhận. CMS response có `authSource`/`authenticated`; Worker không tự xác thực JWT bằng cách chỉ decode payload.
- Migration SQL 0002 và backfill đã được chủ dự án áp dụng thành công. Runtime frontend chưa được chuyển; các thay đổi đang chuẩn bị sẽ chỉ đọc/ghi D1 khi xác thực Firebase, giữ nguyên luồng xác thực và dữ liệu Supabase/Firestore cũ.
- Backfill Supabase → D1 có công cụ chỉ đọc mặc định `tools/migrate_supabase_personal_to_d1.mjs`; workflow `D1 personal data dry-run` đọc cả Supabase lẫn D1 và chỉ in số lượng (chạy được sau khi có schema 0002). Các workflow D1 dùng secret riêng `CLOUDFLARE_D1_API_TOKEN` (quyền Account D1 Read + Edit); giữ nguyên `CLOUDFLARE_API_TOKEN` đang dùng để deploy Worker. Workflow `D1 personal schema apply` chỉ tạo bảng/index rỗng và yêu cầu nhập chính xác `APPLY D1 PERSONAL SCHEMA`. Workflow dữ liệu riêng yêu cầu `APPLY D1 PERSONAL DATA`, áp migration append-only rồi UPSERT hàng mới hơn và xác minh lại; Supabase không bị xóa/sửa.
- Apply workflow là cổng kỹ thuật có xác nhận thủ công, không tự chạy từ PR/CI. Chỉ chủ dự án chạy sau khi xem dry-run; không cần đưa secrets vào chat.

## Cloudflare Pages preview và ranh giới deploy

Pages của site này phục vụ các asset tĩnh đã build/commit ở repo root; không có thư mục `/functions` hoặc Wrangler config ở root. Vì vậy log Pages báo “No build command specified” / “No functions dir” là đúng với cách deploy hiện tại. Pages preview không deploy `chuseoz-cms` hoặc `ssochuz-community`; mỗi Worker được deploy riêng từ thư mục và config của chính nó.

Trong log PR #73, Pages đã validate `_redirects`/`_headers` và upload assets thành công, rồi lỗi ở bước cuối “Failed to publish your Function. Got error: Unknown internal error occurred.” Đây là lỗi của bước publish/finalize Pages sau khi static assets đã lên; không phải lỗi D1 migration hay bundle của hai Worker. Không sửa Wrangler config của CMS hoặc community để xử lý lỗi Pages này; nếu lặp lại, xem/download toàn bộ Pages deployment log để có error ID/chi tiết cho Cloudflare.

## Hạn mức chống spam (đọc kỹ trước khi tin)

`community.js` có hạn mức mềm: 60 reaction/phút/người và 30 lượt góp gạch/giờ/người.
Bộ đếm nằm trong **bộ nhớ của isolate** (`rateWindows`), nên:

- mỗi isolate đếm riêng, isolate bị thu hồi là bộ đếm về 0;
- người cố tình spam có thể vượt hạn mức bằng cách rơi vào isolate khác hoặc chờ isolate mới.

Đây là **best effort** để chặn spam ngẫu nhiên, **không phải hàng rào an ninh**. Muốn chặn
cứng thì chọn một trong hai, đều là việc hạ tầng:

1. **Đếm trong D1**: thêm bảng `community_rate (user_id, action, window_start, count)` + index,
   hoặc đếm trực tiếp `community_reactions` theo `user_id` + `updated_at` (cần index
   `(user_id, updated_at)`); đổi lại mỗi thao tác tốn thêm 1 lượt đọc/ghi D1.
2. **Rate limiting của Cloudflare** cho route `/api/community/*` (WAF/rate limiting rule).

Chưa làm vì cả hai đều đụng hạ tầng production (migration D1 / cấu hình Cloudflare) — cần chủ trang quyết.

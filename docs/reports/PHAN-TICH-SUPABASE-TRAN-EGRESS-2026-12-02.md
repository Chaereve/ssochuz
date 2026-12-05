# Supabase tràn egress — mất gì, thay bằng gì, và có mất data người dùng không

Ngày: 2026-12-02 · Người soạn: Arena agent · Trạng thái: **phân tích, chưa thực hiện thay đổi nào**

> Ảnh chụp dashboard: org `chuseoz` (Free), kỳ 14/11–14/12/2026.
> **Egress 8,936 / 5 GB (179 %)** · Cached Egress 2,197 / 5 GB (44 %) · Database 0,046 / 0,5 GB ·
> Storage 0,003 / 1 GB · MAU 33 / 50 000.
> Cảnh báo: hết thời gian ân hạn **02/01/2027** ⇒ sau đó request trả **402**.

---

## 1 · Câu trả lời ngắn

**Không mất dữ liệu người dùng nào — vì dữ liệu người dùng không nằm trên Supabase.**

Supabase trong dự án này chỉ giữ **ba** thứ, và cả ba đều có đường thay thế đã có sẵn trong mã:

| Vai trò | Thực trạng trong repo | Dữ liệu người dùng? |
|---|---|---|
| **Auth** (đăng nhập Google/OTP) | `cz-auth.js`, `window.CZ_AUTH_PROVIDER = 'supabase'` | Không — chỉ danh tính; bình luận/phiếu nằm ở KV |
| **Storage** bucket `covers` | 6/67 bộ còn URL Supabase (12 URL, 6 ảnh) | Không — **6/6 đã có bản tĩnh** trong `assets/covers/` |
| **Overflow** bảng `ssochuz_blobs` | Tuỳ chọn, chỉ dùng khi KV đầy | Không — KV là bản gốc |

Bình luận, phiếu bầu, sao, hồ sơ My Space, tủ truyện, tiến trình đọc → **Cloudflare KV + Durable Objects** (`MEMBER_SPACES`, `PRIVATE_BOOKS`); reaction/gạch → **D1** (`ssochuz-community`).

---

## 2 · Vì sao tràn egress mà storage chỉ 3 MB

Ảnh chụp cho thấy **egress 8,9 GB trong khi storage 0,003 GB** ⇒ đây **không** phải chuyện "chứa nhiều file", mà là **băng thông tải ra** bị đốt. Ba nguồn khả dĩ, xếp theo mức nghi:

1. **Supabase Auth (chắc chắn có, chắc chắn tính egress).** Mỗi lượt đăng nhập/refresh token = egress. `cz-auth.js` bật `autoRefreshToken: true` + `detectSessionInUrl` ⇒ mỗi lần mở trang có phiên là một lượt gọi `auth/v1/*`. 33 MAU nhưng **mỗi khách tải trang nhiều lần/ngày** thì số request auth lớn hơn MAU rất nhiều.
2. **6 ảnh bìa trong bucket `covers`.** Mỗi lượt tải = egress. Trang chủ hiện 60 thẻ; nếu 6 bộ này nằm trong khối đầu, mỗi lần mở trang là 6 lượt tải ảnh.
3. **Overflow `ssochuz_blobs`** — chỉ chạy nếu đã đặt secret `SUPABASE_SERVICE_ROLE`. Cần xác nhận trên dashboard.

**Cần làm trước mọi thứ khác:** Supabase Dashboard → Usage → bấm vào số **Egress** để xem biểu đồ **theo dịch vụ** (Database / Auth / Storage / Realtime). Đúng một phép đo này quyết định nên sửa chỗ nào. (Doc của Supabase: egress tính cho **mọi** dịch vụ.)

---

## 3 · Phương án thay thế (đều $0, không mất data)

### Phương án A — Bỏ Storage + Overflow, giữ Auth (nhanh nhất, **khuyến nghị thử trước**)

Thực tế trong repo đã sẵn sàng đến 95 %:

- **Bìa:** 6/6 ảnh Supabase **đã có** bản tĩnh `<8 ký tự hash>.webp` trong `assets/covers/`, và `coverSrc()` → `mirrorPath(raw, COVER_KEYS)` đã tự đổi URL sang `/assets/covers/…` (Pages phục vụ tệp tĩnh **không tính băng thông, không giới hạn request**). Việc còn lại: sửa 6 `thumb`/`slide` trong `data/registry.json` sang tệp tĩnh ⇒ chấm dứt mọi lượt tải bìa từ Supabase.
- **Overflow:** `worker/wrangler.toml` đã có sẵn khối `[[r2_buckets]]` (đang bị comment) với ghi chú *"Cloudflare R2 — 10 GB free"*. Bật `CZ_R2` là có đường overflow mới; `worker/overflow.js` đã có nhánh R2.
- **Auth:** giữ nguyên. Chỉ cần **tắt refresh tự động** (`autoRefreshToken: false`) để giảm lượt gọi — hoặc để nguyên nếu biểu đồ cho thấy Auth không phải nguồn chính.

Ước tính: nếu egress chủ yếu từ bìa/overflow ⇒ về gần 0. Nếu chủ yếu từ Auth ⇒ chưa đủ, xem B.

### Phương án B — Auth: Google trực tiếp qua Worker (đã có code, $0 vĩnh viễn)

- `cz-config.js` khai `CZ_AUTH_PROVIDER`: `'supabase' | 'google' | ''` — **cơ chế chuyển đã có**.
- Worker đã có endpoint `POST /api/auth/google` và secret `GOOGLE_CLIENT_ID` (xác minh ID token bằng khoá công khai của Google — **không cần gọi Supabase**).
- Nhược điểm đã ghi trong chính `cz-config.js`: Google Identity Services bắt khai "JavaScript origins" ⇒ thiếu một origin là `Lỗi 400: origin_mismatch`. Cách cũ từng gặp lỗi này, đó là lý do chuyển sang Supabase.
- ~~**Không mất gì:** `uid` Google (`sub`) là **cùng một giá trị** Supabase dùng~~
  **SAI — đã sửa 05/12/2026:** người dùng Supabase có `uid` = **UUID nội bộ**
  `auth.users`; `sub` Google chỉ nằm trong `user_metadata`. Chuyển provider mà
  không chuyển dữ liệu ⇒ bình luận/phiếu mồ côi. Phải chạy 4 bước chuyển ở
  `SO-TAY-ROI-SUPABASE-R2-2026-12-03.md` §5a trước (đọc-only với Supabase), và
  `tests/t_uid_switch.mjs` chứng minh cả hai cửa.

**Phụ thuộc cần quyết:** nếu đang dùng **OTP qua email** (`signInWithOtp` — có trong `cz-auth.js`) thì đổi sang Google trực tiếp sẽ **mất đường đăng nhập bằng email**. Đây là quyết định của chủ trang, không phải việc kỹ thuật.

### Phương án C — Đổi nhà cung cấp auth khác

| Dịch vụ | Free | Hợp ở đây? |
|---|---|---|
| **Cloudflare Access / Zero Trust** | 50 người dùng | Nặng cho web công khai, cần cấu hình phức tạp |
| **Clerk** | 10 000 MAU | Tốt, nhưng thêm SDK + thêm nhà cung cấp phải tin |
| **Auth0** | 25 000 MAU | Được, nhưng free tier đổi chính sách nhiều lần |
| **Firebase Auth** | Rất rộng | **Repo này từng dùng Firebase** (`CZ_FIREBASE_PROJECT`, `chuseoz-library`) rồi bỏ — quay lại là đi ngược, và Firebase cũng tính egress (10 GiB/tháng) |

---

## 4 · Những điều KHÔNG nên làm

- ❌ **Tạo org Supabase thứ hai để lấy thêm 5 GB.** Doc Supabase ghi rõ hạn mức tính **theo tổ chức**, và số project free (2) tính trên **mọi org** mà bạn là Owner/Admin ⇒ không nhân đôi được, chỉ làm rối việc quản lý.
- ❌ **Nâng Pro ($25/tháng).** Vi phạm ADR 0001 (*"Ngân sách hạ tầng: $0/tháng"*).
- ❌ **Xoá project Supabase ngay.** Nếu chưa xác định nguồn egress, xoá đi là mất luôn khả năng đo. Và nếu đang có overflow thật thì mất dữ liệu.
- ❌ **Đổi `CZ_AUTH_PROVIDER` trước khi sao lưu `uid`.** Bình luận/phiếu khoá theo `uid`; đổi provider sai cách ⇒ người dùng thành người mới (mất quyền sửa bình luận cũ của họ).

---

## 5 · Thứ tự thực hiện đề xuất

1. **Đo** (5 phút, không sửa mã): Supabase → Usage → Egress → xem theo dịch vụ. Ghi lại tỉ lệ Auth / Storage / Database.
2. **Cắt Storage** (rủi ro ~0): sửa 6 URL bìa trong `registry.json` sang `/assets/covers/…`; chạy `npm run og` + build; kiểm bằng `check_og` (68 tệp). Kèm `node tools/check_src.js`.
3. **Xác nhận overflow**: xem có secret `SUPABASE_SERVICE_ROLE` trên Worker không; nếu có ⇒ bật `[[r2_buckets]]` + `CZ_R2` rồi di chuyển.
4. **Đo lại sau 1–2 ngày.** Nếu egress tụt về dưới 5 GB ⇒ dừng ở đây, giữ Auth.
5. Nếu vẫn tràn ⇒ chuyển Auth sang Google trực tiếp (Phương án B), **sau khi** kiểm `uid` khớp bằng một tài khoản thật.

Mỗi bước đều phải kèm: test xanh (`node tests/run.js`), `check_headers`, `check_src`, và một dòng trong ADR 0001 ghi chi phí hạn mức (đúng luật *"đo trước – sửa sau"* của repo).

---

## 6 · Điều cần chủ trang quyết

1. Đăng nhập bằng **email OTP** có cần giữ không? (quyết định B có khả thi trọn vẹn hay không)
2. Có đồng ý **bật R2** (vẫn $0, vẫn Cloudflare) làm nơi chứa ảnh/overflow không?
3. Có đồng ý **bỏ hẳn Supabase** sau khi di chuyển xong, hay muốn giữ làm dự phòng (để trống biến ⇒ code tự rơi về KV)?

---

## 7 · Ghi chú kỹ thuật đã kiểm trong repo

- `cz-config.js:52` — `CZ_AUTH_PROVIDER = 'supabase'`; dòng 58–59 có `CZ_GOOGLE_CLIENT_ID` làm dự phòng.
- `cz-auth.js` — chỉ gọi `auth/v1` (`signInWithOAuth`, `signInWithOtp`, `verifyOtp`, `getSession`, `updateUser`, `signOut`); **không** có `from()`, không `storage/v1`, không `realtime/v1`.
- `src/shared/cover-mirror.js` — `MIRROR_DIR = '/assets/covers/'`, `coverKey()` = FNV-1a 8 ký tự hex của URL, `mirrorPath()` chỉ đổi khi khoá có trong manifest.
- `src/shared/covers-manifest.json` — 70 khoá; đã đối chiếu: **6/6** khoá của 6 URL Supabase đều **có** trong manifest.
- `worker/overflow.js:394` — `persistCover`: có `SUPABASE_URL`+`SUPABASE_SERVICE_ROLE` thì lên Storage bucket `covers`, **không thì rơi về** `persistImage` (KV). Tức là thiếu Supabase **không làm hỏng** thao tác tải bìa.
- `worker/wrangler.toml:70–73` — khối `[[r2_buckets]] binding = "CZ_R2"` đã viết sẵn, chỉ bị comment.
- `worker/cms.js:4730` — `authSupabase` **xác minh JWT cục bộ** (`verifySupabaseToken`, HS256/`SUPABASE_JWT_SECRET`) ⇒ phần xác thực **không** tốn egress Supabase; egress chỉ phát sinh ở trình duyệt gọi `auth/v1`.
- Bìa tĩnh phục vụ bởi **Cloudflare Pages** (`assets/covers/`, 70 tệp, 2,2 MB) — Pages không tính băng thông/request.
- Hạn mức R2 (xác minh 02/12/2026): **10 GB lưu trữ · egress $0 không giới hạn** · 1 M Class A + 10 M Class B ops/tháng.

# Ảnh nằm trên Cloudflare Pages — đường KHÔNG cần thẻ (05/12/2026)

Nối tiếp [`BAY-BUOC-CHU-TRANG-2026-12-04.md`](./BAY-BUOC-CHU-TRANG-2026-12-04.md)
và [`SO-TAY-ROI-SUPABASE-R2-2026-12-03.md`](./SO-TAY-ROI-SUPABASE-R2-2026-12-03.md).

## Vì sao đổi đường

| Việc | Thực tế |
|---|---|
| Supabase free | 5 GB egress/tháng — web đã dùng **8,9 GB**, từ **02/01/2027** Supabase trả **402** ⇒ ảnh trong chương thành khung trống |
| Cloudflare R2 | 10 GB free, egress $0… **nhưng Cloudflare bắt buộc thêm thẻ/PayPal mới bật được R2**, kể cả gói free (checkout *Activate R2*, *Due today $0/month* mà vẫn phải có phương thức thanh toán) |
| Cloudflare Pages | **Không cần thẻ.** Băng thông + request tĩnh **không giới hạn** (tài liệu Cloudflare). Trần thật: 20.000 tệp/trang, 25 MB/tệp, 500 lần build/tháng |
| Chủ trang | **Không muốn đưa thẻ** ⇒ chọn Pages |

Quy mô hiện tại: **70 bìa = 1,97 MB**, **7 ảnh chương** (`.webp`, vài chục KB mỗi
ảnh). Trần 20.000 tệp còn xa gấp ~270 lần.

## Đã làm gì trong repo

### 1. Ảnh chương thành tệp tĩnh (Z7)

| Tệp | Việc |
|---|---|
| `src/shared/static-images.js` | **mới** — khoá FNV-1a 32-bit của URL (giống bìa), `imagePath`, `remoteImageSrcs`, `rewriteImageSrcs` |
| `src/shared/chapters-manifest.json` | **mới** — danh sách khoá ảnh ĐÃ có tệp; bắt đầu bằng `{"keys": []}` |
| `src/cz-story.js` | `import` manifest; `staticImgs()` bọc quanh chỗ vẽ chương ⇒ `src` đổi sang `/assets/chapters/<khoá>.webp` + `data-fb` = URL gốc (ảnh tĩnh lỗi thì trình duyệt vẫn tải được link cũ) |
| `assets/chapters/` | **mới** — nơi chứa tệp `.webp` (giờ mới có `.gitkeep`) |
| `tools/mirror_chapters.mjs` | **mới** — tải ảnh (ưu tiên bản nhỏ từ chính CDN nguồn), đổi WebP cạnh dài ≤ 1200 px, ghi manifest, dọn tệp không còn dùng |
| `tools/bundle_list.mjs` | **mới** — danh sách tệp phải bundle, MỘT nguồn cho `build_site.mjs` + `check_src.js` |
| `tests/t_chapter_mirror.mjs` | **mới** — 26 phép kiểm (khoá, đổi src, manifest ↔ tệp, cz-story.js phải bundle, công cụ chạy thật) |

**Điểm quan trọng: dữ liệu KHÔNG bị sửa.** Registry và KV giữ nguyên URL
Supabase; trình duyệt tự đổi đường tải khi vẽ chương. Nhờ vậy:
- không cần `ADMIN_KEY`, không cần quyền ghi lên Worker;
- bỏ sao lưu = xoá manifest, mọi thứ trở lại như cũ;
- ảnh chưa kịp sao lưu vẫn hiện bình thường (link gốc).

### 2. Gỡ binding R2 khỏi Worker — deploy hết đỏ

`worker/wrangler.toml` khai `[[r2_buckets]] → ssochuz-blobs` nhưng bucket không
tồn tại ⇒ **5 lần deploy liên tiếp đỏ** với `[code: 10085]`. Binding đã gỡ;
phần chú thích trong tệp ghi rõ lý do và cách bật lại (tạo bucket TRƯỚC).

Đi kèm: bước "Kiểm quyền, mã tài khoản và bucket R2" của workflow deploy đổi
thành "Kiểm quyền và mã tài khoản" — phép kiểm bucket chỉ còn chạy **nếu** ai đó
bật lại `[[r2_buckets]]`, và khi đó nó là **lỗi có thông báo riêng** thay vì để
wrangler chết mơ hồ.

`worker/overflow.js` **không sửa một dòng nào**: nó vốn đã chịu được việc không
có `CZ_R2` (`hasR2()` kiểm binding trước khi dùng). Dữ liệu lớn vẫn đi Supabase
Postgres như cũ, ảnh mới đi KV.

### 3. Workflow chạy hằng ngày

`.github/workflows/mirror-covers.yml` — đổi tên thành **"Sao lưu ảnh về repo"**,
chạy **01:37 giờ VN hằng ngày** (trước là mỗi tuần). Một lượt làm cả hai việc:

1. `tools/mirror_covers.mjs` → bìa ≤ 800 px;
2. `tools/mirror_chapters.mjs` → ảnh chương ≤ 1200 px;
3. `npm run build`, chạy `t_cover_mirror.mjs` + `t_chapter_mirror.mjs`;
4. commit nếu có thay đổi.

30 lần chạy/tháng trên trần **500 lần build** của Pages.

## Chủ trang cần làm gì

**Không bắt buộc gì cả.** Workflow tự chạy 01:37 hằng ngày. Nhưng nếu muốn
xong ngay hôm nay:

1. Repo → tab **Actions** → cột trái **"Sao lưu ảnh về repo"** → **Run workflow**
   → **Run workflow**.
2. Đợi ~2–4 phút. Mở run vừa chạy, kéo xuống khối **Summary**:
   - `"mirrored": N` — số ảnh đã có tệp;
   - `"supabaseLeft": 0` là **xong**;
   - còn số khác 0 thì xem `failed[]`: ảnh nào lỗi (404, host chặn) thì lần sau
     thử lại; lỗi mãi thì thay ảnh đó trong `/admin`.
3. Muốn kiểm ở máy: `npm run check:quota` — dòng
   **"Ảnh chương đã sao lưu: N ảnh"** phải tăng, và
   `✓ Không còn ảnh nào trỏ Supabase` khi cả bìa lẫn ảnh chương đã có tệp.

**Deploy Worker:** vẫn nên bấm **Deploy Worker → Run workflow** một lần để mã mới
(chứa bản sửa `static-images`) lên production — nhưng lần này **không còn bucket
R2** nên nó sẽ xanh. Xem mục ③b của tài liệu 04/12.

## Còn lại gì, và vì sao không cần vội

| Chỗ | Tình trạng |
|---|---|
| 6 bìa còn link Supabase trong `registry` | Workflow sao lưu bìa đã chép chúng thành tệp tĩnh (`assets/covers/`) — người đọc **đã** tải từ Pages. Dòng "6 URL Supabase" trong `check:quota` chỉ là link gốc còn lưu trong registry, **không phải chỗ ai đang tải** |
| 3 ảnh chương Supabase | Cùng cơ chế: sau lần chạy workflow đầu tiên là xong |
| Supabase Postgres (28 MB truyện) | Vẫn dùng. Đây là **database**, không tính vào 5 GB egress — 402 không ảnh hưởng tới đường này |
| R2 | Không dùng. Nếu sau này có thẻ và muốn dùng lại: tạo bucket trước, rồi mới bật binding (chú thích trong `wrangler.toml` ghi rõ) |

## Bài học ghi lại để không lặp

1. **Danh sách "tệp phải bundle" từng bị khai ở hai nơi** (`build_site.mjs` và
   `check_src.js`). Thêm `cz-story.js` vào một nơi ⇒ bài kiểm báo lệch giả; làm
   ngược lại thì bài kiểm **bỏ qua** lỗi chết người (tệp phát hành còn câu
   `import` ⇒ trình duyệt `SyntaxError` ⇒ **cả trang đọc chết**, không chỉ phần
   ảnh). Nay một nguồn: `tools/bundle_list.mjs`, và `t_chapter_mirror.mjs` khoá
   lại (cấm `needBundle = file === …` ở bất kỳ đâu).
2. **R2 không phải dịch vụ "free là dùng được"** — free tier vẫn cần phương thức
   thanh toán. Câu "10 GB free, không cần thẻ" trong tài liệu cũ là **sai**.
3. **Deploy đỏ vì cấu hình khai báo, không phải mã.** Binding trỏ tới tài nguyên
   không tồn tại làm sập cả lần deploy; gỡ binding là deploy xanh mà không đổi
   một dòng logic nào.

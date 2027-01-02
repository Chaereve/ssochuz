# Bình chọn truyện lên kệ — `/khao-sat` (bản 1.30.0, 31/12/2026)

Trang công khai **`/khao-sat`** (`khao-sat.html` + `src/cz-poll.js` + `src/cz-poll.css`):
độc giả có 3 phiếu mỗi ngày (dồn được, làm mới lúc 0h giờ VN), đề xuất truyện mới (2 ô: tên + tác giả/link), xem văn án
kèm chuyển bộ trước/sau, và bảng kết quả mở sau khi gửi phiếu (tuỳ cấu hình đợt).
Bàn quản trị tối thiểu ở **`/khao-sat-admin`** (`khao-sat-admin.html` + `src/cz-poll-admin.js`)
— trang quản trị chính (Preact/TipTap) không nhúng tính năng này.

Toàn bộ dữ liệu nằm trong Durable Object `PollHub` (SQLite, `worker/poll-hub.js`),
giống mẫu stats-hub/membership-ledger. Worker `cms.js` là lớp mặt tiền:
hash định danh người bầu (`SHA-256(IP|User-Agent|voterToken)`), nối bìa/văn án thật
từ registry KV theo `storyId`, và chặn trùng với thư viện ở cả hai đầu.

## API

| Đường | Quyền | Mô tả |
|---|---|---|
| `GET /api/poll/current?token=…` | công khai | Đợt hiện tại + ứng viên (đã nối bìa thật), `voterCount`, `myBallot` của máy này, `existingLibraryTitles` để báo trùng tức thì. Phiếu bị ẩn (`votes: null`) đến khi kết quả được mở. |
| `POST /api/poll/vote` | **cần đăng nhập** | `{campaignId, allocations:{nomineeId:sốPhiếu}, note?}` + `Authorization: Bearer …` — chỉ tài khoản đã xác thực mới gửi được phiếu (thiếu/hết hạn ⇒ 401 `login-required`); định danh người bầu là uid tài khoản, bỏ qua `voterToken`. Phiếu theo ngày: mỗi ngày (VN) gửi một lần, tổng 1..`maxVotesPerUser`/ngày (409 `already-voted` khi hôm nay đã gửi); `voterCount` đếm người duy nhất từng bầu trong đợt, xem kết quả (`after_vote`) mở sau lần bầu đầu tiên. Đề xuất/gợi ý vẫn ẩn danh theo `voterToken`. |
| `POST /api/poll/nominate` | công khai | `{campaignId, title, authorOrLink?, voterToken}` — giới hạn 3 đề xuất/giờ (theo voter lẫn IP); trùng tên (không dấu) với ứng viên hoặc thư viện → 409 kèm bộ đã có; lên thẳng danh sách với `needsEnrich` nếu đợt bật `autoPublishNomination`. |
| `POST /api/poll/wishlist` | công khai | Gợi ý truyện cho đợt tới khi trang chưa có đợt — `{title, authorOrLink?, voterToken}`; trùng tên (không dấu) ⇒ tăng `requestCount`, giới hạn 3/giờ. |
| `GET /api/poll/admin/wishlist` | `X-Admin-Key` | Hàng chờ gợi ý đợt tới, xếp theo `requestCount` giảm dần. |
| `GET /api/poll/admin/campaigns` | `X-Admin-Key` | Danh sách đợt. |
| `POST /api/poll/admin/campaign` | `X-Admin-Key` | Tạo/sửa đợt (tên, hạn chót, số phiếu/người/ngày, chế độ hiện kết quả `always`/`after_vote`/`after_end`, tự đăng đề xuất, mở/đóng/lưu trữ `archived`). Thiếu `id` → tự sinh `poll-YYYYMM-xxxx`. |
| `GET /api/poll/admin/results?campaignId=` | `X-Admin-Key` | Toàn bộ ứng viên (kể cả ẩn/đã gộp) + phiếu + lời nhắn. |
| `POST /api/poll/admin/nominee-add` | `X-Admin-Key` | Thêm ứng viên (thường gắn `storyId` để tự khớp bìa/văn án). |
| `POST /api/poll/admin/nominee-update` | `X-Admin-Key` | Sửa/tiện ứng viên; bổ sung `coverUrl` hoặc `synopsis` sẽ tự tắt cờ `needsEnrich`. |
| `POST /api/poll/admin/merge` | `X-Admin-Key` | `{fromId, toId}` — dồn phiếu (kể cả trong phiếu đã gửi) sang bộ đích, bộ nguồn thành `merged`. |

Thiếu binding `POLL_DO`: vote/nominate/wishlist/admin trả 503 `poll-not-configured`,
`current` trả đợt trống (trang hiện trạng thái "chưa mở đợt") — trang không vỡ.

Ba trạng thái trang (`mode` trong `current`): `active` (đang mở), `closed`
(đợt đã chốt/hết hạn — màn công bố Chọn 3 + Top 5), `idle` (chưa có đợt).
Khi `idle` mà đã có đợt lưu trữ, trang hiện **giống hệt màn `closed`** với
kết quả của đợt lưu trữ gần nhất (`lastClosedArchive` trong `current`, gồm
Top 5 đã chốt) kèm khối gợi ý truyện đợt tới ở dưới kết quả; chỉ khi chưa
từng có đợt nào được chốt mới hiện sân khấu chờ đợt mới. Đặt đợt đã chốt
thành `archived` trong admin (trang quản trị bình chọn) để trang chuyển
sang `idle` như trên.

## Triển khai

1. Deploy Worker (bắt buộc — migration `poll-hub-v1` phải áp dụng **sau** hai migration cũ, không sửa ngược):

   ```bash
   cd worker && npx wrangler deploy
   ```

   `wrangler.toml` đã có binding `POLL_DO` + migration `poll-hub-v1`
   (`new_sqlite_classes = ["PollHub"]`). Nhớ giữ nguyên hai migration stats/membership trước nó.

2. Deploy Pages như thường lệ (`npm run build`, push lên `main`) — trang `/khao-sat` là
   HTML tĩnh dùng chung `cz-poll.js/css` (đã có trong service worker precache).

3. Mở **`/khao-sat-admin`**, dán `X-Admin-Key`, tạo đợt đầu tiên (đặt hạn chót + chế độ hiện kết quả),
   thêm ứng viên từ thư viện. Khi chưa có đợt nào, `/khao-sat` hiện khối "Đợt bình chọn tiếp theo sắp mở" — không có dữ liệu mẫu.

## Việc của admin khi có đề xuất mới

Ứng viên từ độc giả có cờ **Cần bổ sung** trên bàn quản trị: mở `/khao-sat-admin` →
mục ứng viên → điền ảnh bìa URL / văn án (hoặc gắn thẳng `Story slug` nếu truyện đã lên kệ) → **Lưu bộ này**.
Lưu bìa/văn án sẽ tự tắt cờ. Hai đề xuất cùng một bộ mà khác tên: dùng mục **Gộp trùng**.

## Kiểm thử

```bash
cd tests && node t_poll_do.mjs    # logic Durable Object (SQLite giả lập)
node t_poll_api.mjs              # toàn bộ API qua cms.js thật (registry giả + PollHub thật)
node t_poll_page.mjs             # trang /khao-sat trong jsdom (bầu → kết quả, chặn trùng, đề xuất)
```

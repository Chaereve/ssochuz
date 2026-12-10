# 0002 — Đưa số liệu (lượt đọc / phiếu / bình luận) sang Durable Object SQLite

Ngày: **2026-12-10**. Trạng thái: **đề xuất** (chưa làm, chờ chủ trang quyết).

## 1. Câu hỏi

Chủ trang thấy lượt đọc + bình chọn + bình luận ngốn nhiều "KV operation".
Có chỗ nào **miễn phí** mà rộng hơn để chuyển sang không?

## 2. Số đo hiện tại (không phải cảm tính)

`BENCH_VIEWS=60 node tools/bench_kv.mjs .` — chạy **worker/cms.js thật** trên một KV
giả có đếm thao tác, một "ngày" mô phỏng:

| Nhóm việc | Ghi | Đọc | Ghi chú |
| --- | --- | --- | --- |
| 300 lượt xem (60 người × 5 bộ) | **17** | 17 | đã gộp lô: 1 lượt ghi mỗi 50 lượt xem / mỗi khung 30 phút |
| 60 lần đọc `/api/stats` | 1 | 61 | 1 đọc khoá `stats` + 1 `rateagg` cho mỗi lần cache biên trượt (TTL 300 s) |
| 40 phiếu + 15 đánh giá | **31** | 86 | phiếu đi hàng đợi RAM, ghi theo đợt; đánh giá sao vẫn 1 ghi/xoá mỗi người |
| 20 bình luận + 100 lần đọc | **20** | 129 | **1 PUT mỗi bình luận** (đọc–sửa–ghi cả mảng `cmt:<slug>`) |
| Cron 1 giờ | 0 | 42 | lịch chương hẹn giờ |
| 100 lượt mở chương (đường nhẹ) | 0 | 101 | cache biên `/chapter/<n>` |

**Kết luận:** phần *đọc* đã rất tiết kiệm (cache biên + gộp lô). Nút cổ chai là **GHI**:

- hạn mức KV Free = **1.000 lượt ghi/ngày** (và 1.000 LIST, 100.000 đọc);
- một ngày bình thường (300 lượt xem + 20 bình luận + 40 phiếu) đã ~**69 ghi**;
  một ngày có bài mới, 100–200 bình luận ⇒ 150–250 ghi; cộng cron + quản trị + đồng bộ
  KV⇒repo là **dễ chạm 1.000**;
- chạm trần thì **mọi** thao tác ghi lỗi (bình luận, phiếu, lưu chương) tới 00:00 UTC.

## 3. Phương án miễn phí rộng hơn: Durable Object SQLite

Đã dùng sẵn hai DO SQLite trong dự án (`PRIVATE_BOOKS`, `MEMBERS`), nên **không thêm
dịch vụ mới, không thẻ tín dụng** — chỉ thêm một lớp nữa.

| Hạn mức / ngày (Workers Free) | Workers KV | Durable Object SQLite |
| --- | --- | --- |
| Ghi | **1.000** | **100.000 dòng ghi** |
| Đọc | 100.000 | 5.000.000 dòng đọc |
| Lưu | 1 GB | 5 GB |
| Request | — (tính vào Worker) | 100.000 (chung hạn mức Worker) |

Nguồn: developers.cloudflare.com/durable-objects/platform/pricing (bản 13/11/2026).

Tức là **gấp 100 lần** chỗ ghi — đúng chỗ đang thiếu, và vẫn $0.

## 4. Thiết kế đề xuất (ba bước, mỗi bước tự đứng được)

**Bước 1 — `StatsHub` (một DO, một instance `stats`):**
- Nhận `+1 lượt xem`, `±1 phiếu`, `điểm sao` từ Worker, gộp trong RAM của DO rồi
  `INSERT ... ON CONFLICT` một lần mỗi 30 giây (một dòng ghi/bộ/đợt thay vì cả khối JSON).
- `/api/stats` đọc thẳng từ DO (SQL `SELECT`), bỏ hẳn `readStats()` đọc cả khoá `stats`.
- Ở lại KV: `registry`, `book:*`, `chapter:*` (nội dung, đọc rất nhiều nhưng đã có cache
  biên 10–30 phút) — **không đụng**, đó là phần đang chạy tốt.

**Bước 2 — bình luận sang DO SQLite:** mỗi bình luận là **một dòng** (`INSERT`) thay vì
đọc cả mảng 500 phần tử rồi ghi lại (2 thao tác + 1 tải lớn). Đọc bình luận `SELECT`
theo `slug` — không còn nguy cơ hai người gửi cùng lúc làm mất câu của nhau (đang có).

**Bước 3 — rate limit sang DO:** `rl:vote-ip`, `rl:cmt`, `rl:view` hiện mỗi cửa sổ tốn
1 đọc + 1 ghi KV; trong DO là bộ đếm RAM + một dòng ghi mỗi cửa sổ.

**Đường lùi (bắt buộc):** mọi hàm đọc/ghi số liệu đi qua một lớp mỏng
(`src/shared/so-lieu.js`) có hai cài đặt — DO và KV. Thiếu binding DO (máy dev, test,
deploy chưa bật) thì tự dùng KV như hiện nay. Nhờ vậy 171 bài kiểm vẫn chạy với KV giả,
và bật DO là một thay đổi cấu hình, không phải một lần "big bang".

## 5. Việc KHÔNG nên làm

| Ý tưởng | Vì sao không |
| --- | --- |
| Chuyển cả `registry` + `book` sang DO | Nội dung đọc nhiều, đã có cache biên 10–30 phút; chuyển chỉ thêm rủi ro |
| Dùng D1 | Cùng hạn mức dòng ghi với DO nhưng thêm một dịch vụ + 10 giới hạn database; DO đã bật sẵn trong repo |
| Supabase Postgres cho số liệu | Free 500 MB nhưng **tự pause sau 1 tuần vắng**; số liệu realtime mà chết theo tuần thì hỏng |
| Trả tiền Workers Paid ($5) | Không cần: DO free đã gấp 100 lần chỗ đang thiếu |

## 6. Đánh đổi phải chấp nhận

- Một DO = **một điểm tuần tự**: mọi lượt ghi số liệu đi qua một object. Với 1.000–5.000
  người/ngày thì không đáng lo (DO xử lý hàng nghìn req/giây), nhưng phải đo lại nếu web
  lớn hơn 100.000 request/ngày.
- Duration: DO ngủ thì không tính; nhưng nếu giữ một DO luôn thức cả ngày là ~11.000 GB-s
  ⇒ sát trần 13.000 GB-s/ngày. Phải cho DO **ngủ** (alarm thay vì websocket/setInterval).
- Số liệu nằm ở hai nơi trong lúc chuyển (KV cũ + DO mới) ⇒ cần một lần nhập dữ liệu cũ
  (`/api/admin/migrate-stats`) chạy một lần, có đếm số bản ghi.

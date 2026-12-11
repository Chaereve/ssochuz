# 0002 — Đưa số liệu (lượt đọc / phiếu / bình luận) sang Durable Object SQLite

Ngày: **2026-12-10**. Cập nhật: **2026-12-16** — **ĐÃ LÀM (bản 1.29.0)**.
Trạng thái: **đã bật**, có đường lùi bằng cấu hình (xem §8). Bài kiểm:
`tests/t_stats_do.mjs` (61 mục, chạy lớp thật trên `node:sqlite`).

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

## 7. Hướng dẫn bật (đã trích sẵn mã — 16/12/2026)

> ⚠ **Mục này là bản KẾ HOẠCH lúc chưa bật.** Bản 1.29.0 đã làm xong và đã bật
> sẵn — đọc **§8** để biết cái gì khác với kế hoạch dưới đây. Giữ nguyên mục này
> vì nó ghi lại lý do và thứ tự, để lần sau chuyển nhóm khác (book, ảnh, log)
> thì có mẫu mà theo.

Lúc viết mục này: `worker/stats-hub.js` **đã có** lớp `StatsHub` (schema SQLite +
giao thức JSON), nhưng **chưa nối vào Worker và chưa có binding**: `worker/cms.js` không import
tệp đó, `wrangler.toml` không khai báo DO. Bật là 4 bước, làm được từng bước và
lùi được bất cứ lúc nào (bỏ binding ⇒ về KV ngay, không mất dữ liệu KV).

### Bước 0 — chép mã về máy
`worker/stats-hub.js` đã nằm trong repo này. Không cần cài gì thêm.

### Bước 1 — khai báo DO trong `worker/wrangler.toml`
Thêm **hai khối** (đúng thứ tự, `name` phải khớp `binding` mà mã sẽ đọc):

```toml
[[durable_objects.bindings]]
name = "STATS_DO"
class_name = "StatsHub"

[[migrations]]
tag = "stats-hub-v1"
new_sqlite_classes = ["StatsHub"]
```

Rồi xuất lớp đó ra khỏi Worker — thêm một dòng cạnh hai dòng đã có ở đầu
`worker/cms.js`:

```js
export { StatsHub } from './stats-hub.js';
```

### Bước 2 — deploy
```bash
npm run build:worker      # tuỳ chọn: tạo bản 1 tệp để dán tay
cd worker && npx wrangler deploy
curl https://<worker>/api/health      # thấy "version" mới là đã lên
```
Kiểm cái DO đã sống chưa (thay tên worker của bạn):
```bash
curl https://<worker>/api/admin/do-health   # (endpoint nhỏ cần thêm — xem bước 3)
```

### Bước 3 — chuyển đường đọc/ghi (phần phải viết, ~1 buổi)
Đây là chỗ **cần quyết định**, không phải chép dán. Ít rủi ro nhất là làm từng
nhóm, mỗi nhóm một PR, mỗi lần đều đo lại bằng `tools/bench_kv.mjs`:

| Thứ tự | Đổi gì | Được gì |
| --- | --- | --- |
| 1 | `/api/view` → `STATS_DO.fetch('/view')` | hết hẳn ghi KV cho lượt xem |
| 2 | `/api/vote`, `/api/rate` → `/vote`, `/rate` | phiếu/điểm không còn 1 đọc + 1 ghi KV mỗi cụm |
| 3 | `/api/comments` → `/cmt`, `/comments` | bình luận thành 1 dòng INSERT, không còn đọc–sửa–ghi cả mảng (và hết cảnh hai người gửi cùng lúc làm mất câu) |
| 4 | `rateLimit()` → `/rl` | hết 1 đọc + 1 ghi mỗi cửa sổ |
| 5 | `/api/stats` → `/stats` | đọc bằng SQL, bỏ khoá JSON vài trăm KB |

Mấu chốt của đường lùi (bắt buộc, đừng bỏ): mỗi hàm đi qua **một cửa duy nhất**
kiểu `async function soLieu(env) { return env.STATS_DO ? ... : kvFallback; }`.
Thiếu binding là tự dùng KV, nên 172 bài kiểm hiện tại không phải sửa gì.

### Bước 4 — nhập dữ liệu cũ (một lần)
```bash
# lấy khoá `stats` + mọi `cmt:<slug>` từ KV rồi đẩy sang DO
# (dùng tools/pull_from_kv.py hoặc /api/admin/... của bạn để lấy JSON)
curl -X POST https://<worker>/api/admin/import-to-do     # endpoint cần thêm ở bước 3
```
Gọi `POST /import` của DO với `{ stats, comments }`; nó trả
`{ ok, statRows, cmtRows }` để bạn đối chiếu số bộ/số bình luận.

### Ba điều sẽ làm hỏng nếu quên
1. **Đừng giữ DO thức.** Một object luôn thức ≈ 11.059 GB-s/ngày, sát trần
   13.000 GB-s. Mã đã dùng **Alarm 2 phút + tự tắt**; đừng thay bằng
   `setInterval` hay websocket.
2. **Đừng để alarm lặp vô hạn.** `StatsHub.alarm()` chỉ chốt phần đang gộp rồi
   kết thúc. Nếu bạn thêm `setAlarm` ở cuối `alarm()` thì object không bao giờ
   ngủ — đúng lỗi làm hết hạn mức thời gian chạy.
3. **Đừng đổi hình dạng dữ liệu.** `GET /stats` cố tình trả **y hệt** khoá
   `stats` của KV (`{ items: { slug: { base, got, days, voters, chap } } }`) để
   web, bài kiểm và trang quản trị không phải biết số liệu nằm ở đâu. Đổi hình
   dạng là phải sửa cả ba nơi — đúng thứ hướng dẫn này muốn tránh.

### Ước lượng sau khi bật
| | KV hiện tại | DO |
| --- | --- | --- |
| Ghi/ngày | 1.000 (chạm trần là hỏng mọi thứ) | 100.000 dòng |
| Đọc/ngày | 100.000 | 5.000.000 dòng |
| Dung lượng | 1 GB | 5 GB |
| Chi phí | $0 | $0 |

Số liệu thật hiện nay (bench, một “ngày” mô phỏng): **53 ghi / 307 đọc**. Sau
khi đã gộp lô ở 1.28.3–1.28.4, chỗ còn đau là **bình luận** (1 ghi/câu) và
**đánh giá sao** (1 ghi/người/lần) — hai thứ đó nằm ở bước 3 bảng trên.

## 8. Đã làm gì (1.29.0) — và ba chỗ khác với bản đề xuất

Bản đề xuất ở §7 nói “làm từng nhóm, mỗi nhóm một PR”. Thực tế chủ trang chọn
**gộp một đợt** vì nó chỉ là *một* lần deploy và mọi nhóm dùng chung một cửa
`soLieuHub()`. Đã chuyển **cả bốn nhóm cùng lúc**: lượt xem · phiếu · sao ·
bình luận, cộng dọn dẹp định kỳ trong cron.

Ba chỗ bản nháp ban đầu SAI, đã sửa — đừng làm lại:

1. **Không đệm trong RAM của DO.** Bản nháp đệm lượt xem rồi chốt bằng alarm
   2 phút. Object **ngủ được giữa hai request** (đó là cách tiết kiệm GB-s), ngủ
   là RAM mất ⇒ bốc hơi lượt xem. Nay mỗi request ghi thẳng vài dòng SQL.
2. **Không có alarm.** Không còn gì để chốt thì hẹn giờ chỉ làm object thức vô
   ích (mỗi lần thức là GB-s; một object luôn thức ≈ 11.059 GB-s/ngày so với
   trần 13.000). Việc dọn dữ liệu cũ (>90 ngày) chạy trong **cron 10 phút** của
   Worker — nhịp đã có sẵn, không cần đánh thức thêm.
3. **Điểm sao cũ không dựng lại được từng người.** KV chỉ giữ `{sum, n}` gộp cả
   bộ, nên nhập dữ liệu cũ mà chỉ ghi bảng `rating` thì trung bình **tụt** (ví
   dụ 14/4 = 3.5 biến thành 5/1 = 5.0). Nay có bảng `rating_base` giữ phần chẹt
   lại; bài kiểm `t_stats_do.mjs` khoá đúng ca này.

Thêm hai endpoint quản trị (bản đề xuất chỉ ghi tên):

- `GET  /api/admin/do-health` — binding có sống, schema, số dòng, hoặc nói rõ
  “chưa bật” / “có binding nhưng DO không trả lời”.
- `POST /api/admin/import-to-do` — chép `stats` + `rateagg` (cả `u`: điểm từng
  người) + mọi `cmt:<slug>` từ KV sang DO. **Không xoá gì trong KV**, chạy lại
  không nhân đôi (bài kiểm khoá).

`/api/health` nay có `stats.store` = `do` | `kv` và `stats.doLastOk` — nhìn một
dòng là biết số liệu đang ở đâu, khỏi phải đoán sau khi deploy.

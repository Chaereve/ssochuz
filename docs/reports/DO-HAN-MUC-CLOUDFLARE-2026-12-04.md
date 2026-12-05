# Trần Cloudflare: ĐO TRƯỚC KHI NGHI (sau khi có `tools/check_quota.mjs`)

Ngày: 2026-12-04 · Người soạn: Arena agent · Nối tiếp
[`PHAN-TICH-DANG-NHAP-SUPABASE-VA-TRAN-CLOUDFLARE-2026-12-02.md`](./PHAN-TICH-DANG-NHAP-SUPABASE-VA-CLOUDFLARE-2026-12-02.md)
và [`SO-TAY-ROI-SUPABASE-R2-2026-12-03.md`](./SO-TAY-ROI-SUPABASE-R2-2026-12-03.md) §8.

> **Vì sao có báo cáo này:** trong hai báo cáo trước, việc "đo hạn mức toàn tài
> khoản" bị ghi là *chưa làm được vì thiếu token*. Đúng, nhưng nó bị ghi như
> một câu trả lời — trong khi nó là **chặn đường của mọi việc khác**: không biết
> mình đang ở 12% hay 94% trần thì mọi phép tối ưu đều là đoán. Và trong lúc
> chờ token, người vận hành vẫn có thể ước lượng đúng hướng từ dữ liệu repo.
>
> Đợt này làm hai nửa:
> **① một công cụ** đo được cả hai nửa (nửa không cần token chạy ngay trong CI);
> **② một phép đối chiếu** con số ước lượng của Worker với trần thật — để biết
> trần nào có nguy cơ thật và bằng bao nhiêu lần.

---

## 1. Công cụ: `node tools/check_quota.mjs` (= `npm run check:quota`)

| Phần | Cần gì | Đo được gì |
| --- | --- | --- |
| **A** | **không cần gì** | số bộ / chương / dung lượng bản tĩnh so với trần KV 1 GB; số bìa đã sao lưu về `assets/covers/`; **còn bao nhiêu URL ảnh trỏ Supabase, kèm slug từng bộ** |
| **B** | `CLOUDFLARE_API_TOKEN` (quyền *Account Analytics: Read*) — mã tài khoản đã có sẵn trong `worker/wrangler.toml` | request Worker **của mọi script** trong tài khoản, 4 loại thao tác KV (đọc/ghi/xoá/LIST), R2 Class A/B; in bảng % trần với cảnh báo ≥ 70% |

Hai nửa đó giải quyết đúng chỗ mù cũ:

- **Phần A** bắt được thứ mà `/api/health` không bao giờ thấy: `registry.json`
  còn 6 URL ảnh trỏ **Supabase**. Mỗi lượt xem một thẻ có ảnh đó là một request
  đi qua Supabase ⇒ egress tiếp tục tăng dù Worker đã chuyển sang R2. Đây là
  **việc còn lại của sổ tay §3a**, và nay nó tự hiện ra mỗi lần chạy kiểm thử.
- **Phần B** trả lời đúng câu "cả tài khoản hôm nay dùng bao nhiêu" — thứ mà
  báo cáo 02/12 gọi là *việc quan trọng nhất*.

### Cách đọc kết quả

```bash
$ npm run check:quota
=== A · DỮ LIỆU CỦA REPO (không cần token) ===
  67 bộ · 1283 chương · 66 tệp book
  Bản tĩnh: 27.52 MB / trần KV 1024.00 MB → 2.69%
  Bìa đã sao lưu: 70 URL · 71 tệp trên đĩa (1.97 MB) — Pages, băng thông $0
  URL ảnh: 0 nội bộ · 61 host ngoài · 6 còn trỏ Supabase
  ↳ BÌA còn trỏ Supabase (6 bộ: buy-my-boss, pls-love, …) ⇒ mỗi lượt xem đi qua Supabase (egress).
  ↳ ẢNH CHƯƠNG còn trỏ Supabase: 3 URL trong 1 bộ (co-vo-ho-danh-da-cua-toi)
     · bản tĩnh trong repo (data/book/*.json): chạy `npm run og` sau khi sửa
     · bản trên KV (người đọc thật): bấm “Sao lưu ảnh chương về R2” ở /admin → Kiểm tra dữ liệu
     · bài gốc Blogger: thay ảnh ngay trong bài viết — Worker KHÔNG ghi được lên Blogger
```

```bash
$ CLOUDFLARE_API_TOKEN=… node tools/check_quota.mjs      # mã tài khoản: tự đọc từ worker/wrangler.toml
=== B · CẢ TÀI KHOẢN · ngày 2026-12-04 (UTC) ===
  Worker chuseoz-cms          12.345 request · 0 lỗi · 21.000 subrequest
  Worker ssochuz-community     1.234 request · 0 lỗi · 0 subrequest
    ok   Request Worker (cả tài khoản)  ███·…   13.6%  13.579/100.000 · ngày
    ok   KV đọc                        █████…   24.1%  24.100/100.000 · ngày
    ok   KV ghi                         █····…    4.2%      42/1.000 · ngày
```

- **Ngày là ngày UTC**, không phải ngày máy: hạn mức Cloudflare reset 00:00 UTC
  (= 07:00 giờ VN). 23:30 UTC vẫn thuộc ngày hôm trước theo UTC dù ở VN đã sang
  ngày mới — công cụ tính đúng, và bài kiểm khoá điều đó bằng cách chạy lại dưới
  `TZ=Pacific/Honolulu`.
- Chạy **không có token** ⇒ in phần A, nói rõ thiếu biến nào, **thoát mã 0**.
  Thiếu quyền đọc Analytics không phải lỗi của repo; một bài đỏ vĩnh viễn là bài
  sẽ bị người ta tắt.
- Chạy **có token** ⇒ thoát **mã 1** nếu có mục ≥ 70%. Đó là tín hiệu cho
  workflow/cron, không phải lỗi.

### Bật phần B (một lần, ~1 phút)

1. Cloudflare → **My Profile → API Tokens → Create Token → Create Custom Token**
2. Permissions: **Account · Account Analytics · Read** · Account Resources: tài khoản của bạn
3. GitHub → Settings → Secrets and variables → Actions:
   - Secret **`CLOUDFLARE_API_TOKEN`** — dùng **chung tên** với workflow deploy
     (`deploy-worker.yml` đã cần đúng tên này; token có thêm quyền Analytics thì
     workflow cũ vẫn chạy y như trước)
   - Không cần Variable `CLOUDFLARE_ACCOUNT_ID`: mã tài khoản (không phải bí
     mật) nay nằm trong `worker/wrangler.toml` để `wrangler deploy` không xoá —
     đặt ở đó thay vì dashboard là cố ý (xem chú thích trong tệp)
4. Tab Actions → **Đo hạn mức Cloudflare** → *Run workflow*

> Token là **chỉ-đọc**: công cụ này không ghi, không xoá, không đổi cấu hình.
> Đừng dán token vào tệp trong repo — `tools/check_secrets.js` sẽ báo đỏ, đúng
> như mong muốn.

---

## 2. Đối chiếu: ước lượng của Worker với trần thật

Trong lúc chưa có token, vẫn phải trả lời được "trần nào có nguy cơ thật". Ước
lượng dưới đây lấy từ **chính mã Worker** (`src/shared/kv-budget.js` +
`worker/cms.js`) và cache biên, không phải từ cảm giác.

| Trần gói Free | Ước lượng mỗi ngày của repo | Đệm còn lại | Cơ chế chặn/không chặn đã có |
| --- | --- | --- | --- |
| Request Worker **100.000** | 1 lượt tải trang ≈ 1–2 request (`/api/registry` + `/api/stats`); mở chương ≈ 1 (`/chapter/<n>` có cache biên) | an toàn tới ~40–60 nghìn lượt xem/ngày | Không có chặn mềm; đây là trần **duy nhất không tự bảo vệ** |
| KV đọc **100.000** | trang chủ 1, mở chương 1–2, cache biên `s-maxage` hấp thụ phần lớn | ~30–50 nghìn lượt xem/ngày | `noteKvRead` + `byKey` trong `/api/health` để thấy trước |
| KV ghi **1.000** | `STATS_WRITE_BUDGET` 240 (đã chia theo giờ UTC) + đệm 25 thay đổi / 30 giây | **4×** | Có ngân sách cứng trong mã |
| KV LIST **1.000** | `/api/stats` dùng lại bản đánh giá trong RAM (không LIST mỗi lần gọi) | rất lớn | `t_kv_quota.mjs` khoá |
| KV dung lượng **1 GB** | 28,85 MB bản tĩnh = **2,69%** | 35× | Bản tĩnh chỉ là bản sao; KV là gốc |
| R2 Class B **10 tr/tháng** | mỗi lượt đọc ảnh đã chuyển sang R2 = 1 Class B | ~10 triệu lượt ảnh/tháng | Egress R2 $0 |

**Kết luận ①:** ba trần "mỏng" (ghi/xoá/LIST KV) đều **đã có ngân sách cứng
trong mã** và bài kiểm khoá lại — chúng không phải chỗ nguy hiểm.
**Trần nguy hiểm là request Worker** — và nó là trần **duy nhất chưa có gì tự
bảo vệ**: một bài đăng được chia sẻ mạnh, hoặc một crawler quét sâu, có thể đốt
ngày của **mọi** Worker trong tài khoản. Vì thế phần B mới là phần cần token.

**Kết luận ②:** thứ **đang** gây hại thật, hôm nay, không phải trần Cloudflare
mà là **6 URL ảnh còn trỏ Supabase** — egress Supabase đã vượt 179% và project
trả 402 từ 02/01/2027. Phần A của công cụ hiện đúng 6 slug đó.

---

## 3. Việc tiếp theo, theo thứ tự

| # | Việc | Ai làm | Vì sao thứ tự này |
| --- | --- | --- | --- |
| 1 | Chạy lô `mirror-images` cho **6 bộ còn ảnh Supabase** (sổ tay §3a) | chủ trang (cần `ADMIN_KEY`) | việc duy nhất đang làm egress tăng thật; `npm run check:quota` sẽ báo `0 còn trỏ Supabase` khi xong |
| 2 | Đặt `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`, chạy workflow **Đo hạn mức Cloudflare** | chủ trang | biến "không biết đang ở đâu" thành con số; chạy tay được, chưa cần cron |
| 3 | Nếu request Worker vượt ~70%: xét giảm request (gộp `/api/stats` vào registry, hoặc tăng `s-maxage`) | arena agent, sau khi có số | mọi tối ưu trước khi có số đều là đoán |
| 4 | ~~Bật `schedule` cho workflow **Sao lưu bìa về repo**~~ **đã bật 04/12/2026** trong repo (18:37 UTC CN); `tests/t_deploy_config.mjs` giữ nó không bị tắt lại | — | bìa mới thêm tự được sao lưu, không phải nhớ bấm |

Hướng dẫn bấm từng bước cho chủ trang: [`BAY-BUOC-CHU-TRANG-2026-12-04.md`](./BAY-BUOC-CHU-TRANG-2026-12-04.md).

Không có việc nào trong bảng trên tốn tiền, thêm dịch vụ, hay đổi trải nghiệm
người đọc.

---

## 4. Bài kiểm khoá lại điều gì

`tests/t_check_quota.mjs` (nằm trong `npm test`):

- mọi con số trần + ngưỡng 70% trong công cụ phải **xuất hiện trong
  `docs/free-tier-verification.md`** — hai bên lệch là đỏ (công cụ ghi "60%"
  trong khi trần thật khác là loại sai nguy hiểm nhất);
- ngưỡng: 69.999 không cảnh báo, 70.000 cảnh báo, 100.000 "vượt";
- cộng số: gộp nhiều dòng cùng `scriptName`, đúng 4 loại thao tác KV, R2 Class
  A/B, **tên loại lạ không được cộng vào Class A** (Class A là trần thấp hơn ⇒
  cộng nhầm = báo động giả); tài khoản chưa bật R2 không sinh dòng R2;
- **ngày UTC**: chạy lại dưới `TZ=Pacific/Honolulu` để một cách tính theo giờ
  máy không thể lọt;
- phần A: số bộ/chương khớp `data/`, và **số bộ còn URL Supabase khớp một phép
  đếm độc lập trên `registry.json`** (so hai đầu cùng một hàm thì đột biến
  "quên nhận diện Supabase" vẫn xanh — đã lọt đúng một lần khi viết bài này);
- CLI khi thiếu token: thoát **mã 0**.

Đã chạy **đột biến 8/8 đỏ đúng chỗ** (đổi ngưỡng, đổi trần, tính ngày theo giờ
máy, cộng nhầm Class A, bỏ nhận diện Supabase, chỉ lấy script đầu, ghi đè thay
vì cộng KV, đổi khoảng thời gian gửi lên).

> Ghi lại đúng phần đã sai một lần khi viết bài này: hai đột biến đầu **lọt**
> — (a) `utcDay` đổi sang `toLocaleDateString('sv')` vẫn ra đúng vì máy chạy
> UTC; (b) đếm Supabase hỏng thì cả hai đầu cùng về 0 nên phép so "khớp nhau"
> vẫn xanh. Cả hai đã sửa bằng cách so với một **phép đo độc lập** thay vì so
> hai kết quả của cùng một hàm.

# Báo cáo · Ổn định đường ghi KV + nâng cấp gợi ý thể loại (02/12/2026)

Hạng mục §46 của PR #127. Bốn việc còn treo của đợt rà soát 01–02/12, cộng một
việc nằm trong danh sách đề nghị: làm cho ô **Thể loại** của trang quản trị gợi
ý đúng thứ người ta cần bấm tiếp.

Ràng buộc chung của đợt này, giữ nguyên: **không chạm trần hạn mức KV trong
ngày**, và **hành vi người đọc không đổi**. Mọi thay đổi dưới đây hoặc là giảm
số lượt chạm KV, hoặc là chỉ đụng giao diện quản trị.

---

## 1 · Ba bài kiểm browser chạy lại theo markup thật

Ba bài cũ đỏ vì chúng còn mô tả giao diện **trước** khi admin đổi sang giao diện
mới và trước khi My Space có khối tủ truyện. Đã viết lại theo đúng thứ đang chạy.

| Bài | Trước | Sau |
| --- | --- | --- |
| `t_docx_browser.js` | soi khung Preact/TipTap của admin cũ — fixture `admin-legacy.html` chỉ còn 2 kB, không có `.v2book-table`, nên **không thể chạy** | viết lại theo admin hiện tại: tab Chương → “Quản lý chương” → ô nhập nhiều chương. DOCX **12,58 MB → 316 B** ghi lên server, worker `/admin-docx.js` ×2, đậm/nghiêng qua sanitizer, “Thay thế” còn đúng 1 chương |
| `t_layout_browser.js` | synopsis mẫu quá ngắn nên phần “mở rộng” không có gì để đo; lại trỏ cổng 8000 (không `--api` ⇒ `#rank` rỗng) | fixture synopsis DÀI qua route `/data/book/` + cổng 8001; đạt cả 4 cỡ (1440/768/390/320) |
| `t_space_browser.js` | mock cứng `localhost:8000`; chờ một khối không bao giờ hiện | dev_server cổng 8001 có `--api` + mock theo `/api/`; đạt 11 cỡ màn hình + 2 luồng thật |

**Bài học từ `t_docx_browser`:** bài kiểm tự dựng ZIP để làm tệp Word, và ZIP đó dùng
DEFLATE cho “ảnh” nên tệp 12 MB co còn vài chục KB — sai hẳn mục đích “tệp lớn”, và
bộ đọc Word từ chối vì cấu trúc entry. Repo **đã có** `tests/docx_fixture.js` (JSZip
thật, ảnh lưu STORE) do các bài khác dùng; bài này nay dùng chính nó. Đây là lần
thứ hai trong lượt này một bài kiểm “tự viết đồ chơi” sai chứ không phải web sai —
bài học: dùng fixture chung trước khi tự dựng.

### Hai chỗ bài kiểm tự sai, không phải web sai

1. **“Hộp thoại lệch 7,5px”** — `t_space_browser` so tâm hộp với `innerWidth/2`.
   Nhưng `html{scrollbar-gutter:stable}` giữ chỗ thanh cuộn nên **vùng nội dung**
   hẹp hơn viewport đúng bề rộng thanh cuộn (1440 → 1425). `<dialog>` là
   `position:fixed` với `margin:auto` nên nó **đã** căn giữa vùng nội dung
   (tâm 712,5 = 1425/2). Phép đo đúng là so với vùng nội dung, không phải
   `innerWidth`. Đã có hai lần thử sửa CSS (`calc(100% - 32px - (100vw - 100%))`
   tự tham chiếu; `--sbw` tính bằng `innerWidth − clientWidth` ra 0 dưới
   `scrollbar-gutter`) — **cả hai đều sai hướng và đã hoàn nguyên**.
2. **Chọn ảnh đại diện bị treo** — từ khi có hộp cắt ảnh, chọn ảnh là **mở hộp
   cắt và chờ người bấm**. Bài kiểm không bấm nên đợi mãi. Nay bấm “Dùng ảnh
   này” như người dùng thật, và chấp nhận cả hai lời nhắn (“Đã cắt ảnh…” khi cắt
   trong hộp, “Ảnh đã sẵn sàng…” khi tự cắt 256 px).

`.github/workflows/ci.yml` nay dựng **hai** dev_server (8000 tĩnh, 8001 có
`--api`) và chạy ba bài **tuần tự, dừng ngay** khi một bài đỏ — trước đây log
cuối chỉ còn lỗi của bài cuối nên rất khó biết bài nào hỏng.

---

## 2 · `PUT /api/registry`: kiểm kiểu, độ dài, và chặn trùng slug

`cleanRegistry()` mới chỉ bỏ **dòng rác** (`null`, số, object không có slug).
Probe gửi 6 dòng quá khổ thì **cả 6 đều lọt** vào KV: slug 5 000 ký tự, title là
object, `chapters: "12"`, `visibility: "yes"`, `lib` là object, và hai dòng cùng
một bộ nhưng khác hoa-thường.

Hậu quả không nổ ngay mà ẩn: slug lạ làm trang truyện 404 hàng loạt; `chapters`
là chuỗi thì nơi cộng chuỗi, nơi ép số; hai dòng cùng slug làm danh sách in hai
lần cùng một bộ và sửa bộ này ghi đè bộ kia.

Cách xử (mỗi dòng hỏng **không** được làm hỏng cả lần lưu của hàng trăm bộ):

| Tình huống | Xử lý |
| --- | --- |
| trường quá dài | **cắt** về giới hạn (giữ dữ liệu, admin thấy ngay) |
| sai kiểu (object, mảng, boolean) | **bỏ trường**; `title` thiếu thì lấy slug làm tên |
| ký tự điều khiển / xuống dòng | đổi thành dấu cách, cắt khoảng trắng |
| slug có ký tự không dùng được trên URL | **bỏ dòng** |
| slug viết hoa | chuẩn hoá về **chữ thường** ngay lúc ghi |
| hai dòng cùng slug (kể cả khác hoa-thường) | giữ dòng **đầu**, báo danh sách trong `dropped.duplicateSlug` |

Phản hồi PUT có `dropped` để trang quản trị nói được “đã bỏ/sửa bao nhiêu”.
Giới hạn hiện tại: slug 120, title 200, author 120, cover 600, countLabel 40,
genre 60, status 40.

Bài kiểm: `tests/t_registry_validate.mjs` (chạy **thật** `worker/cms.js` với KV
giả trong RAM).

---

## 3 · Phiếu bầu và điểm sao: không còn đốt lượt ghi KV

Bản trước: **mỗi cú bấm thích là một vòng đọc–sửa–ghi khoá `stats`**, và **mỗi
cú chấm sao là hai lượt ghi** (`rateagg` tổng + `rate:<slug>:<uid>` riêng). Gói
miễn phí cho 1 000 lượt ghi/ngày; một chương hot 200 lượt thích trong buổi tối
là 400 lượt, cộng nhịp ghi số liệu là cạn hạn mức — lúc đó lượt đọc số liệu và
lưu chương cũng đứng theo.

### Phiếu bầu → hàng đợi trong RAM

- bấm thích **trả lời ngay** từ hàng đợi, không chờ KV;
- hàng đợi gộp theo `(slug, chương, người)` nên bấm–bỏ–bấm chỉ còn **một dòng ý
  định**;
- đi ra cùng đợt ghi của `flushStats` (web đông / hẹn giờ / giữ quá 10 phút);
- `/api/stats` cộng phần đang đệm ⇒ người vừa bấm **thấy số của mình ngay**;
- ghi lỗi thì phiếu **quay lại hàng đợi**, không mất;
- hàng đợi phình quá 4 000 dòng thì ghi thẳng (không để RAM phình vô hạn).

Đo được: **50 cú thích liên tiếp = 0 lượt ghi khoá `stats`** trước khi flush.

### Điểm sao → một khoá duy nhất

Điểm của từng người nay nằm trong `u` của **cùng blob `rateagg`** ⇒ một cú bấm =
**một** lượt ghi thay vì hai. Khoá `rate:<slug>:<who>` chỉ còn là **đường đọc
tương thích** cho điểm cũ; lần chấm đầu tiên của mỗi người sẽ dọn khoá cũ đó.

**Riêng tư:** `rateagg` có thể bị đọc công khai, nên `u` (điểm từng người) phải
**không bao giờ** ra khỏi Worker. Bài kiểm khẳng định `/api/stats` không chứa
`"u"` và không chứa mã người chấm. Việc gộp các khoá `rateagg:<slug>` cũ vẫn
đánh dấu `m:1` bằng **một** lượt ghi duy nhất trong đời blob — thiếu dấu đó thì
mỗi lần đọc số liệu lại phải LIST, tốn hơn nhiều so với một lượt ghi.

Hai hành vi được giữ nguyên có chủ ý: **gỡ phiếu** phải gỡ được phiếu đặt lúc
**ẩn danh** sau khi đã đăng nhập (thử **mọi** danh tính của người đó, không chỉ
danh tính đầu); và `changed` phải tính **cả** phiếu đang đệm, nếu không bấm lại
lần hai vẫn báo “đã đổi” dù số không nhúc nhích.

Bài kiểm: `tests/t_vote_queue.mjs`, `tests/t_rate_one_write.mjs`.
Cập nhật theo hợp đồng mới: `t_worker.mjs` (483 kiểm tra), `t_kv_quota.mjs`.

---

## 4 · Ba việc tiết kiệm nhỏ khác

| Việc | Trước | Sau |
| --- | --- | --- |
| Cron đọc `registry` | 2 lượt/lượt cron ⇒ 288 lượt/ngày | **1 lượt**, chia sẻ cho cả hai bước |
| `/api/health` | 3 lượt đọc KV **mỗi** lượt gọi | cache RAM **20 giây**, `?fresh=1` bỏ qua |
| Mục lục `/the-loai`, `/tac-gia`, `/couple`, `/boc-bai` | Pages tự 308 → 200 (hai nhảy) | **301 một nhảy** khai báo tường minh trong `_redirects` |

Hai ghi chú kỹ thuật đáng giữ lại:

- **Cache `health()` phải khoá theo *khoá KV gốc*, không theo object `env`.**
  Mỗi request đi qua `meteredEnv()` nên `env` **và** `env.CZ_KV` đều là object
  mới mỗi lượt — so sánh tham chiếu thì không bao giờ trúng (đo được: 3 lượt
  gọi = 9 lượt đọc KV). Thẻ nhận dạng được gắn lên chính đối tượng KV (proxy
  chuyển tiếp phép gán xuống target) nên mọi request cùng một khoá KV đọc ra
  cùng thẻ, còn env giả của bài kiểm vẫn tách đúng.
- **`resetReadMeter()`** (dùng cho bài kiểm) đặt `_readDay = ''` khiến
  `kvReadSnapshot()` coi như “hôm nay chưa đếm” và trả 0 cho tới lần đọc đầu —
  phép đo “trước/sau” lệch (đo được delta −97). Nay đặt đúng ngày UTC hôm nay.

---

## 5 · Gợi ý thể loại cho quản trị (§43 → §43+)

§43 cho một hàng “Gợi ý” **cố định 30 tên, xếp ABC**: mở ô Thể loại của một bộ
ngôn tình học đường vẫn thấy “Mạt thế”, “Hệ thống”, “Truyện tranh” ngang hàng
“Học đường”. Nay bảng đọc **dữ liệu thật của thư viện** (không tốn lượt đọc KV
nào — chỉ đọc `S.books` đã có trong RAM):

- **“Cùng xuất hiện”** — thể loại thường **đi cùng** những gì đang có trong ô,
  kèm số bộ, nhiều trước. Bộ đang có [“Ngôn tình”] ⇒ hàng này hiện “Học đường ·
  12”, “Sủng · 9”… đúng thứ cần bấm tiếp. Bỏ chính bộ đang sửa khi đếm.
- **“Có thể là…”** — phần người gõ **chưa khớp** thư viện được so với kho thể
  loại (cùng cách bỏ dấu của `genreKey`): ≤ 2 phép sửa thì gợi ý, bấm một lần là
  đổi đúng chữ (“Hoc duong” → **Học đường**). Cùng khoá mà khác chữ
  (“học đừong” / “Học đường”) vẫn gợi ý — không phải lỗi cần đoán, nhưng người
  dùng cần thấy chữ đúng **trước khi** lưu, thay vì chỉ được sửa ngầm.
- Một tên **không** nằm ở hai hàng; hàng “Gợi ý” cũ vẫn giữ cho tên chưa ai dùng.

Ba điều tự bắt được trong lúc làm, đã sửa:

1. Ô **trống** mà vẫn bật “Cùng xuất hiện” thì hàng này nuốt sạch hàng “Đã dùng
   trong thư viện” (nó lọc bỏ tên đã hiện ở hàng kia) — ô trống nay trả rỗng.
2. `coOccur` so `b.id` với `input.dataset.slug` **không tồn tại ở đâu cả** ⇒ nhánh
   “bỏ chính bộ đang sửa” chưa bao giờ chạy. Nay lấy slug từ `S.models['eb-slug']`.
3. Lọc “đã chọn” phải theo **khoá bỏ dấu**, không theo chữ: ô đang ghi
   “ngôn tình” thì “Ngôn tình” không được gợi ý lại.

Ngân sách payload admin: 125 → **127 kB gzip**. Trước khi nới đã tối ưu (rút chú
thích trong mã mới, gộp luật CSS, bỏ attribute trùng); tổng thêm thực tế ~1,6 kB.
Trang **đọc** không đổi.

Bài kiểm: `tests/t_genre_suggest.js` (logic thuần, chạy trong `vm`) và khối 3c
của `tests/t_admin_real.js` (DOM thật: mở bảng, bấm sửa, ô và model cùng đổi).

---

## 6 · Kết quả

```
node tests/run.js                 → 150/150 bài đạt
node tools/audit_a11y.mjs         → 29 màn, 0 lỗi axe, đạt Lighthouse tĩnh
node tests/t_docx_browser.js      → đạt
node tests/t_layout_browser.js    → đạt (1440/768/390/320)
node tests/t_space_browser.js     → đạt (11 cỡ + 2 luồng thật)
```

Bài kiểm **mới**: `t_registry_validate.mjs`, `t_vote_queue.mjs`,
`t_rate_one_write.mjs`, `t_cron_health.mjs`, `t_genre_suggest.js` (5 bài).

Hành vi người đọc **không đổi**: cùng số phiếu, cùng thời điểm phiếu có hiệu
lực (chỉ khác là nó tới KV theo nhịp gộp thay vì từng cú bấm), cùng trung bình
sao, cùng giao diện.

---

## 7 · Sau khi push: bốn lỗi CI tự bắt được (02/12 chiều)

Push nhánh lần đầu thì CI đỏ. Nguyên nhân **không** nằm trong mã người đọc —
cả bốn đều ở đường kiểm thử / build:

1. **CSS `.sgf` chỉ nằm trong tệp sinh.** `admin.html` sinh ra từ
   `mockup/ssochuz-admin-mockup.html`; khối CSS gợi ý sửa chính tả viết tay
   thẳng vào bản sinh nên `npm run build` xoá mất, và bước “Kiểm bản build tái
   lập” (`git diff --exit-code`) sẽ đỏ. Đưa khối về nguồn, build lại — kèm
   `?v=` mới (`7c7adbbdaa`, trước là hash cũ từ `ad4d1cf`).
2. **Hai lỗi kiểu Worker** (`npm run check:worker`): `rec` gán trong callback
   `forEach` bị `tsc` coi là vẫn `null`; `parseInt(prev.s)` khi `prev.s` đã là
   `number`. Sửa bằng vòng `for` và `Math.trunc` — không đổi hành vi.
3. **`tests/docx_fixture.js` mượn `jszip` qua `mammoth` của gói GỐC.** Job
   `browser` chỉ `npm ci` trong `tests/` ⇒ runner không có `mammoth`, bài DOCX
   đỏ ngay dòng nạp fixture. Đây là lý do **job `browser` chưa từng xanh trong
   CI** dù ở máy vẫn đạt. Nay `jszip` là devDependency của `tests/`.
4. **`localhost` vs `127.0.0.1`.** `dev_server.py` nghe IPv4; nếu `localhost`
   phân giải ra `::1` trước (chuyện thường trên runner) thì cổng 8001 không trả
   lời. Đổi `--api` và `BASE` của hai bài sang `127.0.0.1`.

Thêm: bước chạy 3 bài browser nay **chạy hết cả 3** rồi mới báo lỗi (bản trước
`set -e` dừng ngay bài đầu), và phát `::error` cho từng bài hỏng — annotation
đọc được qua `api.github.com` trong khi log thô nằm ở host khác.

Lưu ý về thời điểm: chiều 02/12 GitHub Actions có sự cố toàn hệ thống
(`major_outage`, 16:26–…), nên các commit sau `f3ca335` phải chờ mới có run.

### 7.1 · Kết quả CI sau khi sửa (03/12)

```
run 47054643285 · test: success (13m23s) · browser: success
annotation “browser tổng kết”:
    docx:   ĐẠT 66s
    layout: ĐẠT 6s
    space:  ĐẠT 22s
```

Đây là **lần đầu job `browser` xanh trong CI** — trước đó nó đỏ ở mọi lần chạy
và chỉ được `continue-on-error` che. Hai lỗi ẩn phải sửa mới xanh được:

- bài DOCX không nạp nổi fixture (`jszip` mượn qua `mammoth` của gói gốc),
- bước “Thay thế” chờ nhầm modal cũ, rồi trên runner chậm thì chờ mãi.

Bài DOCX chậm hơn hẳn ở CI (66 s so với 3,5 s ở máy) vì runner dựng Chromium
bằng **SwiftShader** (không GPU). Bài kiểm nay tự gửi lại một lần rồi mới báo
hỏng, nên hết kiểu đỏ oan vì một lần worker im lặng.

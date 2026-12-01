# Khóa mật mã — đợt cải thiện 1.23.0: trim, gợi ý, ghi nhớ thiết bị, chặn dò theo bộ, không cache bản đã mở

Ngày: 01/12/2026 · Trạng thái: đã làm (code + test)

## Bối cảnh

Hệ thống khóa mật mã (v1.10.0, xem `docs/reports/BAO-CAO-KHOA-TRUYEN-VA-TRANG-QUAN-TRI.md`
mục 1) chạy ổn: một mật mã/bộ (PBKDF2-SHA256 100.000 vòng, salt 128-bit), token
HMAC 6 giờ, đổi mật mã là vô hiệu token cũ. Rà lại mã nguồn (`worker/cms.js`
§"KHÓA TRUYỆN BẰNG MẬT MÃ", `src/cz-story.js` `renderLockGate/bindGate`,
`src/cz-app.js` `lockToken`, `sw.js`) thấy bốn điểm đáng sửa và hai thứ đáng thêm.

## Những gì đổi

### 1. Dán mật mã kèm khoảng trắng/xuống dòng vẫn mở (trim)

`setLock` vốn `.trim()` mật mã khi **đặt**, nhưng `postLock` **không** trim khi
**kiểm tra**. Độc giả dán mật mã từ Zalo/Telegram (hay kèm một xuống dòng) là gõ
đúng vẫn nhận “Mật mã không đúng.” — lỗi không tài nào tự phát hiện được.

- Worker: `postLock` trim trước khi so; sau trim mà rỗng → 400 “Nhập mật mã để
  mở truyện.”
- Web: cổng nhập trim trước khi gửi (và báo “Nhập mật mã” nếu chỉ có khoảng trắng).

### 2. Bản đã mở bằng token không được lưu lại trên máy

Hai lớp cùng mắc:

- **Worker** trả `cache-control: public, max-age=0, s-maxage=…` cho cả phản hồi
  ĐÃ MỞ bằng `?token=` (cả bộ, `/toc`, `/chapter/<n>`). Cache biên vốn bỏ qua URL
  có `token=` (`src/shared/cache-key.js`) nên không lộ ở biên, nhưng header vẫn
  nói “public”.
- **Service worker** gộp theo ĐƯỜNG DẪN (`isApiRead`) nên `/api/book/<slug>?token=…`
  đi vào `freshFirst(req, C_API)` và bị `cache.put` vào Cache Storage. Hệ quả: sau
  khi chủ web đổi mật mã, bản đầy đủ của bộ khóa vẫn nằm trong kho của máy đọc;
  offline đọc được không cần token.

Sửa: Worker trả `private, no-store` cho mọi phản hồi của bộ khóa khi token hợp
lệ; `sw.js` đưa mọi URL có `?token=` đi thẳng mạng (`fetch(req, {cache:'no-store'})`),
không chép vào kho. Bộ thường không đổi.

### 3. Chặn dò theo TỪNG BỘ (mọi IP cộng dồn) + quản trị thấy được

`rateLimit` cũ theo IP (20 lần/15 phút) chỉ chặn một máy; dàn 10 IP vẫn 20 lần
mỗi máy, mà mỗi lần thử là một lần PBKDF2 100.000 vòng (CPU Worker). Nay:

| Hạng mục | Cách làm |
|---|---|
| Đếm | `LOCK_FAIL_LIMIT = 40` lần **sai** / `LOCK_FAIL_TTL = 900` giây / bộ, mọi IP cộng dồn (đúng thì không tính) |
| Kiểm tra | Trước PBKDF2: đủ trần → 429 `retryAfter` (giây còn lại của cửa sổ), không chạy PBKDF2 nữa. Đang chặn thì mật mã ĐÚNG cũng không qua (hết cửa sổ là mở lại) |
| Bộ đếm | RAM của isolate (`_lockFail`) + KV `rl:lockfail:<slug>` (TTL 15 phút, tự biến mất) để isolate khác cộng vào |
| Ngân sách KV | Chỉ ghi KV ở lần sai thứ **2** và các mốc 10/20/30/40 — một lần gõ nhầm của độc giả bình thường **không** tốn thêm lượt ghi nào (xem `src/shared/kv-budget.js`) |
| Nhật ký | Chạm trần → **một** dòng `/api/admin/log`: “nghi đang dò mật mã: <slug> — 40 lần nhập sai trong 15 phút” (`kind: bao-mat`) |
| Xem | `GET /api/admin/lockfail` (cần `X-Admin-Key`) → `{items:[{slug,n}], limit, windowSec}`; tab *Sửa bộ → Khóa mật mã* (bộ đang khóa) có nút **Lượt nhập sai 15 phút qua** → toast “n/40 lần nhập sai trong 15 phút qua”, chạm trần thì “ĐANG TẠM CHẶN” (Worker chỉ ghi KV từ lần sai thứ 2 nên 0 = chưa ghi nhận) |

### 4. Gợi ý khi quên mật mã (hint)

Chủ web đặt một câu công khai (≤ 120 ký tự, tự bỏ `<`, `>` và ký tự điều khiển)
lưu ở `book.lock.hint` — **không** vào registry công khai.

- Worker trả `hint` ở mọi vỏ khóa (`/api/book/<slug>`, `/toc`, `/chapter/<n>`
  khi chưa mở) và ở 403 của `POST /api/lock` (kèm `triesLeft`).
- Web: hiện “Gợi ý từ chủ web: …” sau lần sai đầu; có nút “Quên mật mã?” (chỉ vẽ
  khi đã biết hint) để hiện gợi ý trước. Vẽ bằng `textContent`.
- Quản trị: ô “Gợi ý khi quên mật mã (tuỳ chọn)” gửi kèm khi đặt/đổi mật mã
  (không gửi thì giữ gợi ý cũ); nút **Lưu gợi ý** chỉ sửa gợi ý (`POST /api/lock/set`
  không có trường `password` + có `hint`) — mật mã, băm, mốc `set` giữ nguyên nên
  token đang phát không bị vô hiệu. Gợi ý rỗng = xoá. **Gửi `password: ''` kèm
  `hint` vẫn là BỎ KHÓA** như trước (trường rỗng ≠ thiếu trường).
- Ở đâu trong admin: trang `/admin` phát hành là **`admin.html` (sinh từ
  `mockup/ssochuz-admin-mockup.html`) + `admin-real.js`** — ô gợi ý, nút *Lưu gợi
  ý* (chỉ vẽ khi bộ đang khóa) và nút *Lượt nhập sai* nằm trong thẻ *Khóa mật mã*
  của *Sửa bộ* ở đây. Ô khởi từ `lock.hint` của bản trọn `GET /api/book/<slug>`
  (registry chỉ có cờ `lock`, không có gợi ý). Bộ chưa khóa: không có 2 nút, và
  `saveLockHint()` từ chối tại máy (không POST — Worker sẽ hiểu là bỏ khóa).
  Bản Preact `src/admin/` → `admin.js` cũng có khung này nhưng là bundle DI SẢN,
  `admin.html` không nạp (`tools/build_admin.mjs`).

### 5. Ghi nhớ trên thiết bị này (30 ngày)

Tick “Ghi nhớ trên thiết bị này · 30 ngày” (mặc định **tắt** — máy dùng chung):
`POST /api/lock {remember:true}` → token có hạn `LOCK_TTL_REMEMBER = 30` ngày
(trần kiểm `LOCK_MAX_SPAN = 31` ngày), web lưu thêm vào `localStorage` (cùng khoá
`ssochuz-lock-<slug>` với bản `sessionStorage`). Lần sau mở tab mới không phải
nhập lại. Token phiên vẫn được ưu tiên; mở lại mà không tick thì bản ghi nhớ cũ
bị xoá (lựa chọn sau cùng thắng). Đổi mật mã vô hiệu cả hai loại như cũ.

### 6. Token chết bị dọn

Cổng chỉ vẽ khi Worker đã từ chối token (hết hạn / đổi mật mã). Trước đây token
chết vẫn nằm trong `sessionStorage` và được gửi đi gửi lại. Nay `renderLockGate`
xoá token của bộ khỏi cả `sessionStorage` lẫn `localStorage`.

## Vì sao không làm ngay các ý lớn hơn

Mã mời theo người/nhóm, hẹn giờ khóa/mở khóa, link `#pw=`… nằm ở tầng sau — cần
thiết kế dữ liệu riêng (`lock.codes[]`) và thêm lượt ghi KV; đợt này giữ đúng
ngân sách ghi và không đổi hình dạng bản ghi `book:<slug>` (chỉ thêm `hint`).

## Test

| Bài | Khóa gì |
|---|---|
| `tests/t_lock.mjs` §1b (10 bài mới) | hint lưu/cắt/sạch, không vào registry; vỏ 403 kèm hint không kèm salt/hash; trim; `remember` 30 ngày vs 6 giờ, token tự ký 20 ngày nhận / 40 ngày từ chối; chỉ sửa hint giữ nguyên hash + `set`; trần theo bộ: 60 lần sai từ 60 IP → chặn đúng lúc hết lượt, `retryAfter`, KV = 40, một dòng nhật ký, bộ khác không bị kéo theo; `/api/admin/lockfail` (401 / liệt kê); `private, no-store` ở 3 đường đọc; `password:''` + `hint` vẫn bỏ khóa |
| `tests/t_lock_gate.js` (F2/G/G3) | gợi ý hiện sau lần sai, ô ghi nhớ mặc định tắt, 5 lớp CSS mới có luật thật + 0 mã màu thẳng; trim trước khi gửi + `remember:true` + token ở cả hai kho + toast đúng; token chết → cổng vẽ lại có “Quên mật mã?”, bấm thì hiện gợi ý, token bị xoá |
| `tests/t_sw_fresh.mjs` (mục 10) | URL `?token=` đi thẳng mạng, không vào `ssochuz-api` (kể cả `cache:'no-store'`), lần hai vẫn đi mạng; URL thường vẫn vào kho |
| `tests/t_admin_lock_hint.js` (01/12 bổ sung) | ADMIN THẬT (`admin.html` + `admin-real.js`, Worker giả): thẻ *Khóa mật mã* có `#eb-hint` (maxlength 120) khởi đúng `lock.hint` từ `GET /api/book`; *Đặt / đổi mật mã* gửi `{slug,password,hint}`; *Lưu gợi ý* gửi `{slug,hint}` KHÔNG có `password` và hash giữ nguyên; *Lượt nhập sai* → `GET /api/admin/lockfail` → toast “3/40 … 15 phút”; bộ chưa khóa không có nút và `saveLockHint()` không POST; *Bỏ khóa* vẫn `{slug,password:''}` rồi ô gợi ý rỗng |

Kết quả: `node tests/t_lock.mjs` 36/36, `t_lock_gate.js` 0 lỗi, `t_sw_fresh.mjs`
0 lỗi, `t_admin_lock_hint.js` 0 lỗi (bài này ĐỎ trên bản trước khi bổ sung: không
có `#eb-hint`). Kèm theo đợt này hai bài đang đỏ trên `main` vì lệch `?v=` được sửa
(`t_pwa.js`, `t_css_split.js`: `chuyen-the.html`/`404.html` còn `cz.css?v=20261121r131`,
`cz-reader.css?v=` lệch `cz.css?v=`); `CZ_SW_VER` → `20261201v54`.

## Cách dùng

- **Độc giả:** nhập mật mã (dán kèm xuống dòng cũng được); quên thì bấm “Quên mật
  mã?”; muốn khỏi nhập lại thì tick “Ghi nhớ trên thiết bị này”.
- **Chủ web:** *Trang quản trị → Sửa bộ → Khóa mật mã*: đặt mật mã + gợi ý; đổi
  gợi ý riêng bằng *Lưu gợi ý*; xem số lần nhập sai gần nhất ngay dưới đó; cảnh
  báo dò mật mã hiện ở tab *Nhật ký*.

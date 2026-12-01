# “Mới cập nhật” không được hiện chương nháp

Ngày: 23/11/2026 · Trạng thái: đã làm

## Người dùng báo gì

> “sao t chỉ mới tạo chương nháp thôi mà nó đã hiện lên trong mục mới cập nhật
> chương đó r. ko có hiện trong trang truyện để bấm vào coi”
>
> “Ví dụ: truyện beside the dragon, t chỉ mới up 2 chương (mở đầu và chương 1)
> mới tạo chương 2 nháp xong thì nó đã hiện trong mục mới cập nhật r”

## Hai lỗi, cùng một triệu chứng

### 1. Lưu một chương NHÁP bị coi là “vừa có chương mới”

`syncCountToRegistry` (worker/cms.js) quyết định ngày cập nhật bằng cách so số
chương đọc được với `chapters` trong registry:

```js
const grew = real > was || (before != null && real > before) || wentLive;
```

`registry` là bản chép tay nên `chapters` rất dễ LỆCH — bộ đã có 2 chương mà
dòng registry vẫn ghi 0. Khi đó `real > was` đúng với MỌI lần lưu, kể cả lưu
một chương nháp: ngày `updated` + mốc giờ `updatedAt` bị ghi mới, bộ leo lên
đầu mục “Mới cập nhật” dù độc giả không có gì mới để đọc.

`liveBefore` (số chương đọc được TRƯỚC lần lưu, caller vừa đọc bản cũ trên KV)
đã có sẵn từ trước nhưng chỉ được OR vào — nên không cứu được. Nay:

```js
const grew = before != null ? (real > before || wentLive) : (real > was || wentLive);
```

Biết số cũ thì chỉ số cũ là bằng chứng; `was` chỉ dùng khi không biết số cũ
(ghi bộ lần đầu). Kết quả đo được trên KV giả: registry ghi 0, bộ có
“Mở đầu” + “Chương 1”, lưu chương 2 dạng nháp ⇒ `updated`/`updatedAt` đứng yên,
`chapters` vẫn tự sửa về 2.

Cùng bệnh ở cron `publishDueChapters`: bộ có chương nháp có `pending > 0` nên
được cron soi mỗi 10 phút; nếu registry lệch 0 chương thì chính lần đối chiếu
đó bị coi là “chương tới mốc”. Nay cần thêm bằng chứng thứ hai: trước đó bộ có
mốc hẹn giờ đã qua (`schedNext <= now`).

### 2. Mục “Mới cập nhật” in TỔNG SỐ CHƯƠNG thay vì chương mới nhất

Nhãn của mỗi mục là `'Chương ' + n.chapters`. Bộ “Mở đầu” + “Chương 1” có 2
chương đang hiện ⇒ mục in **“Chương 2”** — đúng số của chương 2 vừa tạo ở dạng
nháp. Người viết đọc thành “nháp đã lọt ra ngoài web”, trong khi trang truyện
(chỉ lọc chương đang hiện) vẫn chỉ có 2 chương để bấm vào.

Nay Worker ghi `lastChapter` (tên + số của chương **đang hiện** mới nhất) vào
registry mỗi lần lưu chương / đếm lại / cron, và web dùng nó để in nhãn:

| Dữ liệu | Nhãn in ra |
|---|---|
| `lastChapter` mang số (“Chương 1”) | **Chương 1** |
| `lastChapter` không mang số (“Mở đầu”) | **Mở đầu** |
| dữ liệu cũ chưa có `lastChapter` | **N chương** (một LƯỢNG — không bao giờ đoán một số chương) |

Nhãn cũ “Chương N” với N = tổng số chương đã bỏ hẳn ở dạng dự phòng, vì chính
nó là chỗ gây hiểu nhầm.

## Sau khi deploy

- **Worker phải được deploy lại** (sửa `worker/cms.js`). `/api/health` vẫn báo
  `1.21.1` — bản này không nâng số phiên bản; kiểm tra bằng hành vi.
- Bấm **Đếm lại số chương** (tab Kiểm tra dữ liệu) MỘT lần sau deploy để
  `lastChapter` được lấp cho các bộ cũ; chưa lấp thì mục “Mới cập nhật” in
  “N chương” (vẫn đúng, chỉ kém chi tiết).
- Chương nào đang là nháp thì không bao giờ hiện trong mục này nữa; muốn lên
  sóng phải bấm **Xuất bản**.

## Kiểm thử

- `tests/t_worker.mjs` khối **11e** (19 kiểm tra): registry lệch 0 + lưu nháp
  ⇒ ngày đứng yên; `lastChapter` = chương đang hiện mới nhất (bỏ chương nháp
  phía sau); cron với registry lệch không nhảy ngày; xuất bản chương nháp mới
  nhảy ngày; `/api/recount` lấp `lastChapter`.
- `tests/t_new_rail.js` (11 kiểm tra, mới): trang chủ in “Chương 1” cho bộ
  “Mở đầu + Chương 1”, in “Mở đầu” khi tên không có số, in “2 chương” cho dữ
  liệu cũ, và không mục nào in “Chương 2”.
- `tests/t_home.js`: nhãn chương chấp nhận “Chương N” hoặc “N chương”; mẫu
  chưa có `lastChapter` thì phải là “N chương”.

## 01/12/2026 — ngoại truyện bị gọi thành “Chương N”

> “sửa lại phần hiển thị chương vừa up, t up ngoại truyện mà nó để chương bình
> thường”

Nguyên nhân: nhãn ở mục “Mới cập nhật” (và thẻ “Đọc tiếp” của người theo dõi)
chỉ hỏi `parseChapterTitle(...).has` — *tiêu đề có mang số không* — rồi in
`“Chương ” + no`. “Ngoại truyện 2” **có** số (số của ngoại truyện, `kind =
'extra'`) nên bị in thành “Chương 2”: vừa sai loại chương, vừa trùng tên một
chương chính khác của cùng bộ.

Sửa (chỉ phía web — `lastChapter.t` trong registry vốn đã giữ nguyên tiêu đề,
không cần deploy Worker hay ghi KV):

- `src/shared/chapters.js`: thêm `chapterShortLabel(title)` — chương chính có
  số → “Chương 12” / “Chương 12.5”; còn lại (ngoại truyện, lời mở đầu, lời kết,
  lời tác giả, chương không số) → **đầu tiêu đề có từ khoá**, cắt phần tên riêng
  sau dấu ngăn cho ngắn: “Ngoại truyện 2”, “Side story”, “Lời mở đầu”.
  “Chương 15: Ngoại truyện Tết” vẫn là “Chương 15” (mang số chương chính).
- `src/cz-app.js`: expose `CZ.chapLabel`.
- `src/cz-home.js`: `railChapLabel()` (Mới cập nhật) và nhãn thẻ “Đọc tiếp”
  dùng `CZ.chapLabel`.

| Dữ liệu `lastChapter.t` | Trước | Sau |
|---|---|---|
| `Ngoại truyện 2` | Chương 2 ❌ | **Ngoại truyện 2** |
| `Ngoại truyện 3: Tết ở quê` | Chương 3 ❌ | **Ngoại truyện 3** |
| `Chương 12: Gặp lại` | Chương 12 | Chương 12 |
| `Chương 15: Ngoại truyện Tết` | Chương 15 | Chương 15 |
| `Lời mở đầu` / `Side story: Tết` | Lời mở đầu / Side story: Tết | Lời mở đầu / **Side story** |

Test: `tests/t_new_rail.js` thêm hai bộ mẫu (ngoại truyện có số / kèm tên) và
hợp đồng của `CZ.chapLabel` — 19 kiểm tra. `?v=` của `cz-app.js`/`cz-home.js`
đổi, `CZ_SW_VER` → `20261201v55`.

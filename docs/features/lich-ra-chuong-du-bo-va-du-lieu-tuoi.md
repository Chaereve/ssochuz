# Ô lớn “Lịch ra chương” đủ số bộ + dữ liệu hết trễ

Ngày: 24/11/2026 · Trạng thái: đã làm

## Người dùng báo gì

> “xem rồi tinh chỉnh lại, ngày đó có bao nhiêu bộ cập nhật thì chỗ ô bự phải hiện đủ”

> “t thấy hệ thống bị cập nhật trễ, kiểu t up lên chương mới mà nó chưa load liền
> và load lâu, phải thoát ra hoặc refresh mới hiện, cải thiện đii”

## 1. Ô lớn của lịch chỉ đựng 2 bộ

Ảnh chụp 24/11: đầu mục ghi **“Hôm nay · 3 bộ ra chương · Thứ 3 24/11”** nhưng ô
bên trái chỉ có 2 bộ; bộ thứ ba bị đẩy xuống cột phải dưới nhãn
“1 bộ nữa · tổng 3”.

`renderSched` (src/cz-home.js) cắt `todays.slice(0, 2)` rồi mới dựng khối tiêu
điểm — một di sản của vòng 19 khi chỉ có ca “2 bộ cùng ngày”. Nay khối tiêu điểm
nhận **toàn bộ** bộ của hôm nay (`todays.slice()`), cột phải chỉ còn các thứ sau
trong tuần. Nhãn “N bộ nữa · tổng M” biến mất luôn vì không còn bộ nào phải
“nữa”.

Ba bộ hay năm bộ thì ô lớn đựng bấy nhiêu (mỗi bộ một hàng: bìa trái, tên bộ,
tình trạng, ghi chú lịch, mũi tên ›). Đúng 1 bộ thì giữ nguyên tấm lớn cũ.

## 2. Đăng chương xong mà trang vẫn hiện danh sách cũ

### Nguyên nhân

`sw.js` phục vụ `/api/book/<slug>/toc` (và `/api/schedule`, `/api/stats`,
`/data/book/*`) theo kiểu **stale-while-revalidate**: có bản lưu thì trả bản đó
NGAY, rồi mới đi lấy bản mới cho *lần sau*. Hệ quả: lưu chương 3 xong, mở trang
truyện ⇒ vẫn 2 chương; F5 lần nữa mới thấy 3. Đó là đúng câu “phải thoát ra
hoặc refresh mới hiện”.

Đáng lẽ `invalidateApi()` (xoá kho sau mỗi lần ghi) phải cứu được — nhưng
`isApiWrite` coi cả `POST /api/view` là “ghi”, mà **mỗi lượt đọc một chương là
một POST /api/view**. Nghĩa là kho API bị xoá sạch liên tục khi đọc, và mục lục
vừa lưu mất ngay ⇒ lần mở trang sau luôn đi mạng từ đầu. Đó là một phần cảm giác
“load lâu”.

### Sửa

**`sw.js`**

| Hàm | Việc |
|---|---|
| `freshFirst(req, cache)` | Chiến lược mới cho mục lục/chương/lịch/số liệu: bản lưu còn **tươi** (`x-cz-cached-at` < 60 giây) ⇒ trả ngay cho nhanh; quá hạn ⇒ đợi mạng tối đa 3,5 giây, quá giờ thì trả bản cũ trước và để mạng tự cập nhật kho; mất mạng ⇒ dùng bản cũ (offline vẫn đọc được). |
| `netAndStore(req, cache)` | Chép bản mạng vào kho kèm mốc giờ `x-cz-cached-at` — `freshFirst` dựa vào mốc đó. |
| `isContentWrite(path)` | Tách “ghi đổi nội dung” (`/api/registry`, `/api/book/*`, `/api/schedule`, `/api/seed`, `/api/sync`, `/api/import`, `/api/recount`, `/api/admin/*`) khỏi “ghi tương tác” (`/api/view`, `/api/vote`, `/api/rate`, `/api/comments/*`). |
| `invalidateApi(path)` | Nội dung đổi ⇒ xoá sạch kho. Tương tác ⇒ chỉ xoá `/api/stats` + `/api/comments` (đúng thứ vừa đổi), không đụng mục lục. |
| `notifyDataChanged(path)` | Sau khi Worker xác nhận ghi nội dung thành công, gửi `{type:'CZ_DATA_CHANGED', path}` tới **mọi tab** của web (`clients.matchAll({includeUncontrolled:true})`). |
| nhánh `req.cache === 'no-store'` | Trước đây chỉ `fetch(req)` rồi bỏ — nay `netAndStore` để kho vẫn được lấp, lần sau và offline có bản dùng. **Không** lưu khi request mang `x-admin-key`/`authorization`: GET `/api/registry` của `/admin` trả registry đầy đủ (kể cả trường riêng), cất vào kho chung là người đọc sau đó trên cùng máy nhận nhầm bản đó. |

**`src/cz-app.js`**

- `toc()` xin mục lục bằng `cache:'no-store'` ⇒ service worker **nhường request
  đi thẳng mạng** (nhánh `no-store` đã có sẵn trong sw.js). Lớp này có hiệu lực
  cả với sw.js cũ trên máy người đọc, không phải chờ SW cập nhật. Lấy không được
  (mất mạng) mới dùng đường thường để trúng bản lưu offline.
- `emitDataChanged()` / `onDataChanged()` / `watchDataChanged()`: nhận thông điệp
  từ service worker, dọn `memo.reg`, `memo.sched`, `memo.tocs`, `memo.books`,
  rồi bắn `cz:data-changed` cho từng trang tự vẽ lại.
- `forgetToc(slug)` để ép đọc lại mục lục.

**`src/cz-story.js`**

- `refreshToc()`: đọc lại mục lục, **chỉ** vẽ lại khi danh sách chương thật sự
  đổi. Đang đọc thì giữ nguyên chương hiện tại; chương nào giữ vị trí + giữ tên
  thì giữ luôn chữ đã tải (không giật trang).
- Gọi khi: nhận `CZ_DATA_CHANGED`, hoặc người đọc **quay lại tab** sau quá 45
  giây (cho ca service worker trên máy vẫn là bản cũ, không báo được).
- Mục lục được xin **ngay từ đầu**, chạy song song với registry thay vì đợi
  registry xong mới bắt đầu — bớt một lượt đi-về khi mở trang truyện.

**`src/cz-home.js`**

- Nhận `CZ_DATA_CHANGED` ⇒ `purgeRegistry()` → `registry(true)` → vẽ lại
  “Mới cập nhật”, xếp hạng, thư viện, lịch. Chủ trang đăng xong chương thì tab
  trang chủ đang mở tự nhảy, không cần refresh.

## Sau khi deploy

- **Không cần deploy Worker** — thay đổi nằm ở `sw.js`, `cz-app.js`,
  `cz-home.js`, `cz-story.js` (tài liệu tĩnh của Pages). Đẩy lên Pages là xong.
- **Service worker mới cần một lần chuyển таб**: trình duyệt tải `sw.js` mới
  (đã tăng `CZ_SW_VER` = `20261124v20`), bản mới chờ tới khi các tab cũ đóng
  hết rồi mới tiếp quản — đúng chủ ý sẵn có của web (không bao giờ reload một
  phiên đang đọc/đang soạn). Trước khi SW mới tiếp quản, lớp `cache:'no-store'`
  của `toc()` vẫn bảo đảm mục lục là bản mới nhất.
- Muốn chắc chắn trên máy mình: đóng hết tab của web rồi mở lại một lần.

## Kiểm thử

- `tests/t_sched_all_today.js` (mới, 14 kiểm tra): hôm nay 3 bộ ⇒ ô lớn có 3
  thẻ, `data-n="3"`, không còn “bộ nữa”, cột phải không lặp lại bộ hôm nay, bộ
  ngày mai vẫn ở cột phải.
- `tests/t_sw_fresh.mjs` (mới, 19 kiểm tra): chạy **thật** `sw.js` trong hộp cát
  (`vm`) với kho cache giả + mạng giả — bản lưu tươi thì không đi mạng; bản cũ
  thì đi mạng; mạng treo thì trả bản cũ rồi tự cập nhật kho; mất mạng thì dùng
  bản cũ; `/api/registry` vẫn luôn đi mạng; ghi nội dung xong báo các tab;
  `POST /api/view` không xoá mất mục lục và không báo.
- `tests/t_fresh_toc.js` (mới, 8 kiểm tra): trang truyện xin mục lục bằng
  `no-store`, và `emitDataChanged()` làm danh sách chương nhảy 2 → 3 mà không
  refresh.
- `tests/t_pwa.js`: thêm kiểm tra `freshFirst` / `netAndStore` / `notifyDataChanged`.

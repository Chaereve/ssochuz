# Ba việc dọn dẹp sau ngày 05/12 — và một lỗi thật đã lộ ra

Bản **1.25.0** · 06/12/2026

---

## 1. Trang chủ: tách khối Lịch ra chương (khỏi mức 99% trần)

`cz-home.js` nặng **34,5 kB / trần 35 kB = 99%**. Chỉ cần thêm vài dòng là vượt
trần và `npm test` đỏ. Khối nặng nhất là **Lịch ra chương** (`renderSched`).

**Đã làm:** chuyển `parseDays`, `schedFind`, `pad2`, `WD`/`WDL`, `scheduleData`,
`refreshScheduleCounts` và `renderSched` sang tệp mới **`src/cz-sched.js`**.

| | trước | sau |
|---|---|---|
| `cz-home.js` | 34,5 kB (**99%** trần) | **28,3 kB** (81%) |
| `cz-sched.js` | — | 6,5 kB (47% trần 14 kB) |
| Tổng trang chủ | ~34,5 kB | ~34,8 kB (không đổi đáng kể) |

Vì sao là IIFE riêng chứ không `import`: các tệp `cz-*.js` đều là script cổ điển,
và `cz-home.js` bọc trong IIFE nên không lấy hàm ra bằng tên được. Tệp mới gắn
đúng ba tên mà `cz-home.js` đang gọi vào `CZ`: `CZ.renderSched`,
`CZ.refreshScheduleCounts`, `CZ.hasSchedData`.

Đã cập nhật: `tools/build_site.mjs`, `tools/bundle_budget.mjs`, `index.html`
(nạp ngay sau `cz-home.js`), `sw.js` (precache + `CZ_SW_VER`), và 2 bài kiểm
đọc thẳng `src/cz-home.js` để tìm mã lịch (`t_updated`, `t_v16`).

---

## 2. LỖI THẬT: sao lưu bìa xoá mất ảnh đang dùng

Sau khi workflow "Sao lưu ảnh về repo" chạy thành công (`66b80e8`), ba bộ
**mất bìa**: `buy-my-boss`, `love-in-the-fast-lane`, `love-me-to-hurt-me`.
Website hiện link gốc, thẻ chia sẻ (OG) cũng trỏ link gốc — và chạy lại workflow
cũng **không tự lành**.

Nguyên nhân nằm ở `tools/mirror_covers.mjs`: sau khi tải, nó dọn **mọi** tệp
`assets/covers/*.webp` không nằm trong danh sách vừa tải được. Ba bìa đó tải
hỏng (nguồn Supabase/Meb trả lỗi) ⇒ tệp đã sao lưu từ trước **bị xoá luôn**.
Lần chạy sau lại thấy "chưa có tệp", lại tải hỏng, lại xoá — hỏng vĩnh viễn.

**Đã sửa nguyên tắc:** tệp đã sao lưu **không bao giờ bị xoá vì tải hỏng**.
Chỉ tệp của bộ **đã bị gỡ khỏi registry** mới bị dọn (repo vẫn không phình).

Kèm theo: khôi phục 3 tệp từ lịch sử git, khai lại vào
`src/shared/covers-manifest.json` (81 → 84 bìa), chạy `npm run og` ⇒ 3 thẻ chia
sẻ giờ trỏ `https://ssochuz.pages.dev/assets/covers/…` thay vì Supabase.

Bài kiểm `tests/t_cover_mirror.mjs` được viết lại để **khoá đúng ca này**: bìa
của bộ tải hỏng mà đã có bản sao lưu thì phải còn nguyên, bìa của bộ đã gỡ thì
phải dọn.

---

## 3. Hạ tầng CI: hết cảnh báo Node 20 + ghim hệ điều hành

Log run `05/12` báo hai chuyện:

- `actions/checkout@v4`, `actions/setup-node@v4` **target Node 20 đã bị khai tử**,
  đang bị ép chạy trên Node 24.
- Runner thật là **`ubuntu-26.04`** dù khai `ubuntu-latest`. Ubuntu 26.04 đổi
  ImageMagick/apt và có thể bỏ `python3` sẵn có — đúng ba thứ workflow đang dựa vào.

Đã làm:

| | trước | sau |
|---|---|---|
| `actions/checkout` | v4.4.0 | **v7.0.1** |
| `actions/setup-node` | v4.4.0 | **v7.2.0** |
| `actions/cache` | v4.3.0 | **v6.1.0** |
| `runs-on` | `ubuntu-latest` | **`ubuntu-24.04`** (ghim) |

Ghim để bản chạy không tự đổi dưới chân; nâng lên 26.04 là việc có chủ đích,
sau khi thử `npm ci` + ImageMagick trên image đó.

Thêm: `tests/` có **1 lỗ hổng mức high** (`ws` 8.22.0 — DoS khi nhận pong) ⇒
`npm audit fix` trong `tests/`, nay **0 lỗ hổng**. Chỉ ảnh hưởng máy chạy kiểm
thử, không lên trang thật.

---

## Cổng kiểm trước khi phát hành

- `npm run build` → xanh, không tệp nào chạm trần
- `node tests/run.js` → **Tất cả bài kiểm thử đều đạt**
- `node tools/check_og.mjs` → 0 lỗi (68 thẻ)
- `node tools/check_version.mjs` → 1.25.0 đồng bộ

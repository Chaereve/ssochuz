# ĐẶC TẢ THIẾT KẾ & TRIỂN KHAI LẠI ADMIN PANEL — SSOCHUZ LIBRARY

> **Tệp đính kèm tham chiếu giao diện:** `ssochuz-admin-mockup.html` (Bản Chuẩn Tinh Gọn — Editorial Obsidian)  
> **Mục tiêu:** Cập nhật thiết kế `mockup/ssochuz-admin-mockup.html`, đồng bộ `tools/admin_prod_replacements.json`, `tools/build_admin_html.mjs`, `admin-real.js` và bộ test để xuất bản `admin.html` mới sạch hơn, mượt hơn, không phá vỡ luồng dữ liệu thật Cloudflare KV / DO / R2 / Firebase.

---

## 0. PROMPT MỞ ĐẦU (Copy-paste cho Arena Agent)

```text
Hãy triển khai bản nâng cấp giao diện và trải nghiệm cho trang Admin của Ssochuz Library dựa trên file mockup tham chiếu `ssochuz-admin-mockup.html` và bản đặc tả `admin-redesign-spec.md` này.

Yêu cầu bắt buộc:
1. Cập nhật file nguồn thiết kế `mockup/ssochuz-admin-mockup.html` theo đúng ngôn ngữ thiết kế Editorial Obsidian trong spec, giữ 100% chức năng nghiệp vụ hiện có của cả 15 tab + màn Đăng nhập.
2. Đảm bảo tương thích tuyệt đối với pipeline build (`tools/build_admin_html.mjs`, `tools/admin_prod_replacements.json`) và lớp dữ liệu thật (`admin-real.js`, `window.CZ_MOCKUP`, các hook `__czStats`, `__czKv`, `__czDo`, `__CZ_CHAPTER_VIEW__`, `__CZ_SANITIZE__`, `__CZ_REAL_EDITOR__`).
3. Toàn bộ màu sắc trong CSS PHẢI khai báo thành token trong `:root` (0 mã màu literal ngoài `:root`), dùng font tự host (`../admin-fonts.css` ở mockup và `/admin-fonts.css` ở bản build, không gọi Google Fonts ngoài).
4. Tối ưu cập nhật DOM cục bộ (partial render) ở các ô tìm kiếm, bộ lọc, trình soạn thảo, biểu đồ và xem trước để thao tác không bị khựng, không mất focus/caret và không giật trang.
5. Sau khi sửa xong, chạy `npm run build` và toàn bộ `npm test` (đặc biệt các test admin, font, CSS, và ảnh chụp 1366px / 768px / 390px) đảm bảo 0 lỗi.
```

---

## 1. MỤC TIÊU NÂNG CẤP & NGUYÊN TẮC CỐT LÕI

### 1.1. Các vấn đề cần giải quyết triệt để
1. **Giảm nhiễu thị giác:** Bỏ tầng tiêu đề kép (ví dụ Dashboard vừa có `pagehead` vừa có `dash-hero`), thay hệ badge viền dày lặp lại trong bảng bằng **Status Dot** (`● Xuất bản`, `● Nháp`, `● Hẹn giờ`), bỏ nền tối kèm viền nâu/khaki dày cộm trên mọi ô nhập và nút.
2. **Loại bỏ hiện tượng khựng / giật:**
   - Gỡ `background-attachment: fixed` trên `body` và hạn chế `backdrop-filter: blur()` nặng khi cuộn.
   - Không gọi `render()` toàn trang mỗi khi gõ ô tìm kiếm, đổi bộ lọc, tick checkbox, đổi kiểu biểu đồ, chọn chip thể loại hay gõ trong trình soạn chương — chỉ cập nhật đúng vùng DOM bị ảnh hưởng.
   - Chặn mất vùng chọn (`mousedown` -> `e.preventDefault()`) trên toolbar định dạng để bôi đen chữ rồi bấm Bold/Italic/Quote ăn ngay.
   - Dùng 1 node tooltip nổi cấp `body` (`#czTip`) có cache target thay vì pseudo-element `[data-tip]::after` dễ bị cắt trong vùng `overflow: auto/hidden`.
3. **Gọn hóa khung điều hướng (Desktop & Mobile):**
   - Topbar **1 hàng duy nhất** trên mọi khổ màn hình: `[☰ (mobile)] · [Breadcrumb Nhóm / Tab] · [Nút tìm nhanh Ctrl+K] · [#czKvChip] · [Chuông] · [Xem web] · [Tài khoản]`.
   - Sidebar thu gọn về rail `60px` thẳng trục icon, ẩn scrollbar nhưng vẫn cuộn được bằng wheel/touch.

---

## 2. HỆ THỐNG THIẾT KẾ (DESIGN SYSTEM — EDITORIAL OBSIDIAN)

### 2.1. Quy tắc bất biến về CSS & Trợ năng (CI Enforcement)
- **0 mã màu literal ngoài `:root`:** Mọi `rgba(...)`, `#hex` (kể cả nền topbar, hover, viền nút danger, nền thẻ được chọn, nền chip số ngày) PHẢI được chuyển thành biến trong `:root` để vượt qua `tools/check_homepage_css.mjs`.
- **Font tự host (§1.41):**
  - Mockup dùng `<link rel="stylesheet" href="../admin-fonts.css">`, bản build đổi thành `/admin-fonts.css` (không nạp Google Fonts ngoài ở bản production).
  - Stack font khớp `src/cz.css`:
    - `--font`: `'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`
    - `--head`: `'Literata', 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, 'Times New Roman', serif`
    - `--mono`: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
- **WCAG 2.1 / 2.2:**
  - Tương phản chữ/nền ≥ 4.5:1; mép điều khiển (input/button) phải đạt tương phản ≥ 3:1 (giữ token `--bd-ui` và nâng bậc trong `@media (prefers-contrast: more)`).
  - Giữ `scroll-padding-top: calc(var(--top) + 16px)` (WCAG 2.4.11 Focus Not Obscured).
  - Giữ `@media (forced-colors: active)` với `forced-color-adjust: none` cho các phần tử truyền đạt trạng thái bằng màu (checkbox checked, switch, tab active, status dot, cột biểu đồ, chip ngày active).
  - Giữ `@media (prefers-reduced-motion: reduce)`.
- **Icon:** 100% SVG inline `24×24`, nét `1.7px`, `currentColor`, không dùng emoji.

### 2.2. Bảng Token màu sắc & thước đo (`:root`)

| Nhóm | Token | Giá trị đề xuất | Vai trò |
|---|---|---|---|
| **Bề mặt** | `--bg` / `--bg-side` | `#0B0A09` / `#0F0E0D` | Nền trang chính / nền sidebar |
| | `--surf` / `--surf2` / `--surf3` | `#141311` / `#1B1917` / `#24211E` | Mặt card / nâng / hover-active |
| | `--hover` / `--top-bg` | `rgba(255,250,245,.045)` / `rgba(11,10,9,.92)` | Hover hàng / nền topbar dính |
| **Chữ** | `--txt` / `--mut` / `--dim` / `--ink` | `#F3EFEA` / `#A8A096` / `#8E867E`* / `#190B10` | Chữ chính / phụ / nhãn / chữ trên nút hồng |
| **Nhấn** | `--acc` / `--acc-hi` | `#F08EB0` / `#F7AAC5` | Nút chính, mục active, biểu đồ |
| | `--acc-soft` / `--acc-line` / `--acc-tint` | `rgba(240,142,176,.11)` / `rgba(240,142,176,.32)` / `rgba(240,142,176,.05)` | Nền nhấn nhẹ / viền nhấn / thẻ chọn |
| **Biên** | `--bd` / `--bd2` / `--bd-ui` / `--bd-hover` | `rgba(255,248,240,.08)` / `rgba(255,248,240,.14)` / `#6C635B` / `rgba(255,248,240,.26)` | Kẻ tóc / viền hộp nổi / mép control ≥3:1 / hover |
| **Ngữ nghĩa** | `--ok` / `--ok-bg` | `#65D9A5` / `rgba(101,217,165,.10)` | Xuất bản, Online, Hoàn tất |
| | `--warn` / `--warn-bg` / `--warn-bd` | `#F2C478` / `rgba(242,196,120,.10)` / `rgba(242,196,120,.35)` | Chờ duyệt, cảnh báo, đơn chờ CK |
| | `--bad` / `--bad-bg` / `--bad-bd` | `#F28B94` / `rgba(242,139,148,.11)` / `rgba(242,139,148,.28)` | Báo lỗi, 18+, thao tác nguy hiểm |
| | `--info` / `--info-bg` | `#85B8F5` / `rgba(133,184,245,.10)` | Đang cập nhật, Đã duyệt, DO |
| | `--violet` / `--violet-bg` | `#BFA8FA` / `rgba(191,168,250,.10)` | Hẹn giờ, Sắp ra mắt |
| **Kích thước** | `--side` / `--side-col` / `--top` / `--h` | `232px` / `60px` / `52px` / `34px` (`44px` trên `≤600px`) | Nhịp layout desktop & vùng chạm mobile |
| **Bo góc** | `--r6` / `--r8` / `--r10` / `--r12` | `6px` / `8px` / `10px` / `12px` | Nút nhỏ / nút-input / hộp vừa / card-modal |

> **Lưu ý tương phản:** `--dim` trong mockup đang là `#7E776F`; khi đưa lên production hãy kiểm tra bằng script tương phản, nâng nhẹ lên `#8E867E` hoặc `#9B9288` nếu cần đạt ≥ 4.5:1 trên cả `--surf2` và `--surf3`.

### 2.3. Bộ Component chuẩn hóa
- **Status Dot (`.status`):** Chấm `6px` + nhãn không viền. Dùng trong mọi bảng và danh sách để giảm rối mắt.
- **Pill (`.pill`):** Bo `5px`, nền bán trong suốt không viền dày. Chỉ dùng cho nhãn nổi bật (`18+`, `Nghi spam`, `Nổi bật`, `Chưa lưu`, số lượng trong card).
- **Segmented Tabs (`.seg`):** Thanh chuyển tab nằm trong rãnh tối `--bg`, tab active nổi bằng `--surf2` + bóng nhẹ.
- **Button (`.btn`):** 4 biến thể rõ ràng — `pri` (nền `--acc`, chỉ tối đa 1 nút chính ở header), mặc định (nền `--surf2`), `ghost`, và `danger` (viền hồng đỏ mảnh, hover mới tô nền; `danger.arm` tô đặc khi đang chờ cú bấm thứ 2 trong 4 giây).
- **Cover (`.cover`):** Ảnh thật (`<img>` với `object-fit: cover`, chặn URL non-https, fallback lỗi qua listener capture) hoặc bìa SVG nghệ thuật theo 6 bảng màu (`--cv1..6`), hoặc ô nét đứt `THIẾU BÌA`.
- **File Input (`.file`):** Nhãn 100% tiếng Việt (`Chọn tệp` / `Chưa chọn tệp nào`, cập nhật `data-name` khi chọn tệp).

---

## 3. KIẾN TRÚC KHUNG & ĐIỀU HƯỚNG (SHELL)

### 3.1. Sidebar (4 nhóm · 15 tab — giữ nguyên mã route `data-id`)
1. **Tổng quan:** `dashboard` (Dashboard), `homepage-cms` (Homepage CMS)
2. **Nội dung:** `thu-vien` (Thư viện), `them-bo` (Thêm bộ), `sua-bo` (Sửa bộ — làm mờ `.gated` khi chưa chọn bộ), `chuong` (Chương), `the-loai` (Thể loại)
3. **Cộng đồng:** `binh-luan` (Bình luận · badge số nghi spam), `bao-loi` (Báo lỗi · badge nóng số mở), `phieu-bau` (Phiếu bầu), `hoi-vien` (Hội viên · badge cảnh báo số đơn VIP chờ)
4. **Hệ thống:** `thong-ke` (Thống kê), `kiem-tra-du-lieu` (Kiểm tra dữ liệu), `nhat-ky` (Nhật ký), `cai-dat` (Cài đặt)
- **Header sidebar:** Logo thương hiệu (dùng ảnh `/assets/brand/ssochuz-logo.png` có fallback chữ `S / ssochuz`) + nút thu gọn. Khi thu gọn (`60px`), chỉ còn 1 nút toggle căn giữa trục dọc với toàn bộ icon nav bên dưới.
- **Footer sidebar:** 2 lối nhanh gọn — `Nối Worker` (`dang-nhap`) và `Tài liệu` (`docs`).
- **Mobile (`≤ 820px`):** Biến thành drawer trượt từ trái (`min(280px, 84vw)`), đóng bằng scrim hoặc `Esc`.

### 3.2. Topbar (1 hàng duy nhất ở mọi breakpoint)
- **Trái:** Nút `☰` (hiện ở `≤ 820px`) + Breadcrumb `Nhóm / Tên trang` (mobile ẩn tên nhóm, chỉ giữ tên trang hiện tại).
- **Phải:**
  - Nút kích hoạt Command Palette (`Ctrl K` — trên mobile co thành icon kính lúp `32×32`).
  - **1 chip KV duy nhất (`#czKvChip`):** Hợp nhất trạng thái kết nối + số ghi thật từ Worker (`writesToday/1000` khi Online, hoặc `Đang nối` / `Chỉ đọc` / `Sai khoá` / `Mất kết nối`). Giữ `title` & `aria-label` đầy đủ: `"Cloudflare KV · {status} · {writes}/1000 lượt ghi hôm nay"`.
  - Chuông thông báo (chấm đỏ khi có việc cần xử lý; popover liệt kê từng nhóm cảnh báo và bấm điều hướng thẳng tới tab tương ứng).
  - Nút `Xem web` (icon external) + Avatar mở popover Tài khoản (`Đăng nhập / nối Worker`, `Cài đặt hệ thống`, `Tài liệu`).
- **Quota Banner (`#quotaBanner`):** Tự động hiện khi `kvWrites >= 800` (cảnh báo) và `>= 1000` (nguy hiểm, khoá ghi).

### 3.3. Command Palette (`Ctrl/Cmd + K`)
- Tìm đồng thời cả **15 tab** và **toàn bộ bộ truyện** (theo tên, tác giả, couple, slug).
- Điều hướng bằng `↑` / `↓` / `Enter` / `Esc`, giữ focus trap (`Tab` không thoát ra ngoài modal).

---

## 4. ĐẶC TẢ CHI TIẾT 15 MÀN HÌNH + MÀN ĐĂNG NHẬP

| # | Route | Bố cục & Yêu cầu chức năng | Cập nhật cục bộ (Không re-render cả trang) |
|---|---|---|---|
| 1 | `dashboard` | **Bỏ tầng tiêu đề kép:** Header gồm lời chào theo giờ + tóm tắt số việc cần xử lý + 2 nút (`Viết chương`, `Thêm bộ mới`). Bên dưới: **4 thẻ KPI** bấm chuyển tab nhanh (`Bộ truyện`, `Tổng chương`, `Lượt đọc 14 ngày`, `Quota ghi KV`). Lưới 2 cột `1.65fr / 1fr`: Trái = Biểu đồ SVG 14 ngày (có chuyển **Đường ↔ Cột** + tooltip rê chuột) + danh sách **Mới cập nhật** (có nút `Chương` & `Sửa`); Phải = danh sách **Cần xử lý** 1 dòng/mục + **Trạng thái hạ tầng** (2 thanh meter KV Ghi/Đọc, R2, DO SQLite). | Chuyển kiểu biểu đồ Đường/Cột chỉ cập nhật `#dashChartWrap` & `#dashChartSeg`. |
| 2 | `thu-vien` | Thanh lọc gồm: ô tìm (tên, tác giả, couple, thể loại, slug), **6 dropdown** (`Tình trạng`, `Xuất bản`, `Hiển thị`, `Độ tuổi 18+`, `Khóa`, `Sắp xếp`), nút `Xoá lọc (N)` tự ẩn khi `N=0`, và nút chuyển chế độ **Bảng ↔ Lưới thẻ**. Khi tick chọn ≥ 1 bộ, hiện `.bulkbar` (6 thao tác lô: Hoàn thành / Đang cập nhật / Xuất bản / Lưu trữ / Bật 18+ / Tắt 18+ + xuất CSV/JSON + Bỏ chọn). Bảng kẹp tên bộ tối đa 2 dòng (`-webkit-line-clamp: 2`) để chịu stress tên ~90 ký tự. Phân trang 20 bộ/trang (production) hoặc 8–9 bộ/trang (mockup). | Gõ tìm, đổi bất kỳ select nào, tick checkbox, đổi trang chỉ cập nhật `#libResults` & `#libResetBtn`. |
| 3 | `them-bo` | Lưới `.split` (trái: metadata; phải: ảnh bìa + chương đầu). Đủ trường: Tên bộ\*, Slug\* (tự sinh từ tên), Tác giả\*, Năm, Tình trạng, Xuất bản (7 trạng thái), Hiển thị (3 mức), Thể loại (kèm chip bấm nhanh + gợi ý sửa chính tả của `admin-real.js`), Couple nhiều dòng (`datalist` gợi ý + `Enter` thêm dòng + nút `Không có`), switch `18+`, Giới thiệu. Cột phải: upload ảnh bìa (`FileReader` xem trước thật) + dán URL xem trước trực tiếp + checkbox/textarea chương 1. | Bấm chip thể loại, nhập tên tự sinh slug, dán URL ảnh bìa cập nhật trực tiếp DOM phần tử đó. |
| 4 | `sua-bo` | Bị chặn nếu chưa chọn bộ (chuyển về Thư viện kèm toast). Header hiển thị bìa + tên + slug + dropdown chuyển nhanh sang bất kỳ bộ nào trong toàn registry (`bookOptions`) + nút `Chương` + nút `Lưu`. Đủ metadata như Thêm bộ; **cảnh báo đổi slug** hiện tức thì khi slug khác bản gốc và yêu cầu gõ `ĐỔI SLUG` khi lưu. Cột phải: **Khóa mật mã** (2 ô mật mã ≥ 8 ký tự có kiểm khớp, gợi ý tối đa 120 ký tự, `Đặt/đổi khóa` gõ `ĐẶT KHÓA`, `Bỏ khóa` gõ đúng `slug`, `Lưu gợi ý`, `Lượt sai 15p`) + **Nhân bản bộ** + **Xoá bộ** (gõ đúng `slug`). | Cảnh báo đổi slug, chip thể loại, xem trước URL bìa cập nhật trực tiếp không render lại form. |
| 5 | `chuong` | **Dải hàng đợi 4 trạng thái** ở trên cùng (`Nháp`, `Chờ duyệt`, `Hẹn giờ`, `Chưa lên sóng`) — bấm pill để mở danh sách bộ tương ứng và chọn nhanh. Bên dưới là **Studio 2 cột** (`270px / 1fr`): Trái = chọn bộ (đủ toàn bộ registry) + ô lọc chương + danh sách chương hỗ trợ **kéo-thả sắp xếp** và nút lên/xuống (chỉ đổi vị trí trong cùng 1 bộ). Phải = tiêu đề chương cỡ lớn + đổi chữ (`CHỮ HOA` / `chữ thường` / `Hoa Mỗi Từ` / `Kiểu câu`, chỉ áp dụng cho tên chương) + trạng thái chương (`Xuất bản`, `Hẹn giờ` kèm `datetime-local`, `Ẩn`, `Nháp`) + đếm từ & phút đọc + chỉ báo `Tự lưu HH:MM` + toolbar (`Bold`, `Italic`, `H2`, `Quote`, `Link`, `Ngăn cách •••`, `Ảnh`, `Xem trước trang đọc`) + Import `.txt/.html` đơn & nhiều chương `.txt/.docx` + `Khôi phục nháp` + `Xoá chương` (gõ `XOÁ`). | Gõ trong `#editor` tuyệt đối KHÔNG ghi đè `innerHTML` (tránh nhảy caret tiếng Việt); chỉ cập nhật `#chStats` và `#saveNote` sau debounce 750ms. Dán nội dung chỉ chèn plain text. Lọc chương chỉ cập nhật `#chListWrap`. |
| 6 | `the-loai` | Thêm thể loại chữ tự do, badge đếm số thể loại đang dùng và số bộ chưa phân loại, nút `Dùng lại danh mục thư viện` & `Lưu danh mục lên KV`. Bảng phân bổ (có thanh bar tỉ lệ), hỗ trợ **Đổi tên** (modal nhập tên mới, tự đồng bộ toàn bộ sách) và **Bỏ** (modal xác nhận). | Modal prompt/confirm độc lập trong `#modalRoot`. |
| 7 | `binh-luan` | Segmented tabs `Tất cả` / `Nghi spam` + tìm nội dung/người gửi + lọc theo toàn bộ sách (`bookOptions`). Mỗi dòng hiển thị avatar chữ cái, tên, ngày, bộ · tên chương, nội dung đầy đủ. Nút `Xoá` bắt buộc **xác nhận 2 bước** (Modal 1 xác nhận thường -> Modal 2 gõ `XOÁ`). | Gõ tìm chỉ cập nhật `#cmtResults`. |
| 8 | `bao-loi` | Segmented tabs `Tất cả` / `Chưa xong` / `Đã xong` + lọc theo bộ có báo lỗi + nút `Bỏ lọc`. Hiển thị đầy đủ nội dung lỗi (không cắt `ellipsis`), nút `Mở bộ` đi thẳng tới `sua-bo` và nút `Hoàn tất` / `Mở lại`. | — |
| 9 | `phieu-bau` | **4 thẻ KPI** (`Tổng phiếu`, `Bộ có phiếu`, `Phiếu theo chương`, `Phiếu cả bộ`). Dropdown chọn bộ đang thao tác + bộ đếm `N đã chọn` cập nhật tức thì. Bảng có cột `Phạm vi` (`Cả bộ` / `Chương N`), phân trang, nút `Gỡ phiếu đã chọn` (gõ `GỠ PHIẾU`), ô nhập số chương + `Reset` (gõ `RESET`). | Tick checkbox chỉ cập nhật text `#voteSelTxt`. |
| 10 | `hoi-vien` | **4 thẻ KPI** (`VIP hiệu lực`, `Đơn chờ CK`, `Đơn đã trả · 30n`, `Doanh thu · 30n`). Khối Master-Detail (`320px / 1fr`): Trái = danh bạ tìm theo tên/email/UID/mã đơn `SSO…` + nút `Mở` nhanh; Phải = hồ sơ VIP (hạn, thanh tiến độ ngày còn lại, 3 tab: `Cộng ngày` gồm `+30/90/180/365` + ô nhập tự do `1–3650`, `Chỉnh hạn` bằng `date`, `Thu hồi` 2 cú bấm tự nguội sau 4s) + card **Lịch sử đơn riêng của bạn đọc đó**. Bên dưới: bảng **Đơn VIP toàn hệ thống** có tab `Tất cả / Chờ CK / Đã trả`, nút `Duyệt tay` 2 cú bấm (4s tự nguội) và nút `Hồ sơ`. | Gõ tìm trong danh bạ chỉ cập nhật `#memListWrap`. Timeout 4s tự nguội nút `Thu hồi` / `Duyệt tay` dùng `setTimeout` thật. |
| 11 | `homepage-cms` | Header dính nút `Lưu trang chủ`, nút `Hoàn tác` và pill `Chưa lưu`. Lưới 2 cột (`1fr / 360px` xem trước dính): Trái gồm 4 card: (1) **Hero slides** (tối đa 8, lý do giới thiệu, lên/xuống, sửa bộ, xoá, tìm + thêm bộ; lưu được kể cả khi 0 slide), (2) **Chuyển thể Series** (hiển thị bộ đã chọn + nút mở **Overlay toàn màn hình** chọn không giới hạn có tìm kiếm, Chọn tất cả, Bỏ tất cả), (3) **Lịch ra chương** (bảng đếm số bộ theo ngày `T2–CN`, cảnh báo ngày nhiều bộ & bộ trùng dòng, nút `+` thêm 1 bộ nữa vào cùng ngày, chip chọn thứ có chấm số bộ, ghi chú chương & ghi chú chung), (4) **Banner đầu trang** (công tắc, nội dung, link, hộp trạng thái trực tiếp). Phải: **Xem trước** chuyển Desktop ↔ Mobile, bấm trực tiếp vào thumbnail trong fan để đổi slide xem trước. | Gõ lý do slide, ghi chú lịch, banner, lọc thêm slide chỉ gọi `hpSync()` cập nhật `#hpPvBody`, `#hpAnnBox`, `#hpDirty`, `#hpReset`. |
| 12 | `thong-ke` | **4 thẻ KPI** (`Tổng lượt đọc`, `14 ngày qua`, `Tổng phiếu bầu`, `Bộ có số liệu`). Biểu đồ xu hướng 14 ngày SVG. Bảng **Số liệu KV** toàn chiều rộng (`Bộ truyện`, `Views`, `Votes`, `Voters`, `Hôm nay`). Hàng dưới 2 cột: **Phiếu theo chương** + **Cơ cấu xuất bản** (thanh tỉ lệ theo trạng thái). | Tooltip rê chuột trên biểu đồ SVG. |
| 13 | `kiem-tra-du-lieu` | **4 thẻ KPI** (`Bộ trong registry`, `Vấn đề quét được`, `Thiếu bìa`, `Lệch số chương`). Card đối chiếu có tìm kiếm + lọc mức độ (`Mọi mức độ / Lỗi nặng / Cảnh báo`), nút xử lý nhanh cả nhóm cùng loại, nút `Mở sửa`, `Quét book`, `Audit KV`, `Đếm lại chương` (gõ `ĐẾM LẠI`). Hàng dưới 2 cột: **Kho ảnh & Lưu trữ tràn** (`Sao lưu bìa → R2`, `Sao lưu ảnh chương → R2`, 3 nút chuyển JSON tràn; tự khoá khi chưa Online hoặc hết quota) + **Chuyển UID người dùng** (4 bước + log từng dòng + `Lùi đổi chủ` + bảng phụ thuộc Supabase còn lại). | Gõ tìm & đổi mức độ lọc chỉ cập nhật `#docTbody`. |
| 14 | `nhat-ky` | Tìm kiếm + lọc theo loại (`Tất cả`, `Bộ`, `Chương`, `Registry`, `Bình luận`, `Báo lỗi`, `Phiếu`, `Bảo mật`) + nút `Xuất CSV`. Bảng 4 cột (`Thời gian`, `Người`, `Hành động`, `Đối tượng`) có phân trang 20 dòng (production). | Gõ tìm chỉ cập nhật `#logTbody`. |
| 15 | `cai-dat` | 4 nhóm rõ ràng trong lưới 2 cột: (1) **Sao lưu & Khôi phục JSON** (gõ `KHÔI PHỤC`), (2) **Nhập & Đồng bộ Blogger** (validate `http(s)://`, đồng bộ gõ `ĐỒNG BỘ`), (3) **Sức khoẻ Cloudflare KV** (bảng nhóm khoá, số lượng, dung lượng + Ghi/Đọc hôm nay + `Đọc lại KV`), (4) **Durable Object SQLite** (`Kiểm tra DO`, `Chép KV → DO`) & **Bảo trì số liệu** (`Flush bộ đếm đọc`, lối sang Kiểm tra dữ liệu). Dưới cùng: **Đăng nhập người đọc** (3 ô chọn Supabase / Google OAuth / Firebase + Google, Google Client ID, nút `Lưu cấu hình` giữ chốt cứng kiểm tra Worker + UID migration như hiện tại, nút `Kiểm tra đăng nhập Google` in log chẩn đoán). | — |
| 16 | `dang-nhap` | Layout 2 cột chia đôi (mobile giữ logo trên cùng, ẩn cột chữ giới thiệu). Gồm nút Supabase, chế độ chỉ đọc, form URL Worker (`https://` validate) + `ADMIN_KEY` (`type="password"`, `autocomplete="new-password"`, xoá khỏi `state.models` ngay sau khi kết nối). | — |

---

## 5. HỢP ĐỒNG TÍCH HỢP PRODUCTION & BUILD PIPELINE

Khi chuyển giao diện này vào `mockup/ssochuz-admin-mockup.html` và build thành `admin.html`, **Arena Agent cần kiểm tra và đảm bảo toàn bộ hợp đồng sau:**

### 5.1. Pipeline build (`tools/build_admin_html.mjs` & `tools/admin_prod_replacements.json`)
- **Dọn sạch dấu vết Demo ở bản production (`tests/t_admin_no_demo.js`):**
  - Xoá nút `#demoToggle`, `<aside id="demo">`, hàm `renderDemo()` và CSS `.demo*` / `body.sim360` (hoặc giữ tách biệt) trong bản build `admin.html`.
  - Thay toàn bộ dữ liệu mẫu `SAMPLE_*` bằng mảng/object rỗng và đổi `state.conn` mặc định thành `'checking'` (không tự nhận `online` trước khi Worker trả lời `/api/whoami`).
  - Đổi đường dẫn `../admin-fonts.css` -> `/admin-fonts.css`.
  - Đảm bảo không còn chữ `MẪU`, `mô phỏng`, `Mockup:` ngoài modal tài liệu lịch sử.
  - Chèn cầu nối `window.CZ_MOCKUP = { state, render, toast, esc, cover, navigate, getBook, initEditModels, clearErrors, setErr, focusFirst, openStrong, openSimple, sanitizeEditorHtml, download, SAMPLE_METRICS, SAMPLE_READS, SAMPLE_STATS, SAMPLE_ISSUES, SAMPLE_NOTIFS, SAMPLE_LOGS }` trước khi nạp `/cz-config.js` và `/admin-real.js`.

### 5.2. Tương thích với `admin-real.js`
Kiểm tra `admin-real.js` để đồng bộ hóa các selector, tên hàm và hook đang được override/gọi:
- **Các hook toàn cục phải giữ nguyên:**
  - `window.__czStats()` (trả `{ items, days, chapters, top }`)
  - `window.__czKv()` (trả `{ keys, groups, writesToday, readsToday }`)
  - `window.__czDo()` (trả `{ store, bound, ok, statRows, commentRows, schema, hint }`)
  - `window.__CZ_CHAPTER_VIEW__`, `window.__CZ_SANITIZE__`, `window.__CZ_REAL_EDITOR__`
- **ID & thuộc tính quan trọng:**
  - `#czKvChip` (chip KV hợp nhất trên topbar, đọc `state.kvWrites` & `state.conn`)
  - `#czClock` (đồng hồ cập nhật thời gian thực nếu `admin-real.js` ghi vào)
  - `#editor`, `#hpPvBody`, `#hpDirty`, `#hpReset`, `#hpPickedCount`, `#seriesPage`, `#modalRoot`, `#toasts`, `#dl-genre`
  - Giữ các lớp CSS `.sg`, `.sghead`, `.sgq`, `.sgc`, `.sgf`, `.sgt` cho popup đề xuất & sửa chính tả thể loại của `admin-real.js` (nâng cấp màu sắc đồng bộ token Editorial Obsidian mới).
  - Giữ các lớp CSS `.reader-preview`, `.rd-stage`, `.rdhead`, `.rtext`, `.chat-container`, `.msg` nếu `admin-real.js` dùng để dựng trình soạn chương thật (`__CZ_CHAPTER_VIEW__`).
- **Tài liệu bàn giao:** Trong mockup nhúng gọn; trong `admin.html` production giữ cơ chế lazy-fetch `/admin-docs` như bản build hiện tại để không phình dung lượng file.

### 5.3. Checklist các `change` / `input` handler bắt buộc hoàn thiện
Lưu ý rà soát lại bộ listener trong `ssochuz-admin-mockup.html` để **không bỏ sót bất kỳ `data-role` nào** khi người dùng tương tác:
- **Thư viện:** `lib-q`, `lib-status`, `lib-pub`, `lib-vis`, `lib-adult`, `lib-lock`, `lib-sort`, `sel-all`, `sel-row`, `bulk-action`.
- **Thêm/Sửa bộ:** `switch-book`, `cover-upload`, `couple-row`, các field `data-model` (`nb-*`, `eb-*`).
- **Chương:** `ch-book`, `ch-q`, `ch-title`, `ch-status`, `ch-at`, `case-mode`, `ch-import`, `ch-img`, `editor`.
- **Cộng đồng:** `cmt-q`, `cmt-book`, `rep-book`, `vote-book`, `vote-sel`.
- **Hội viên:** `mem-q`, `mem-days-free`, `mem-date`.
- **Homepage CMS:** `hp-slide-q`, `slide-reason`, `sched-book`, `sched-ch`, `hp-note`, `hp-banner`, `hp-text`, `hp-href`.
- **Hệ thống:** `issue-q`, `issue-lv`, `log-q`, `restore-file`, `st-slug`, `st-url`, `st-mode`, `auth-gid`.

### 5.4. Bảo mật & Chống hồi quy
- Giữ sanitizer 2 lớp (`sanitizeEditorHtml`) chặn `<script>`, `<iframe>`, `on*`, `javascript:/data:/blob:` trên `href/src`, `url()/expression()` trên `style`.
- Không gửi header lạ làm vỡ CORS preflight (chỉ dùng `content-type`, `x-admin-key`, `x-import-mode`, `authorization`, không gửi header `cache-control`).
- `ADMIN_KEY` chỉ lưu ở `sessionStorage`, xoá ngay khỏi `state.models` sau khi kết nối.
- Ảnh bìa từ URL ngoài chỉ chấp nhận `https://` (và `data:image/` cục bộ trong mockup khi test `FileReader`), có fallback khi ảnh lỗi qua listener capture (không dùng `onerror="..."` inline để tuân thủ CSP).

---

## 6. TIÊU CHÍ NGHIỆM THU (ACCEPTANCE CHECKLIST)

Sau khi hoàn thành code, Agent cần chạy và báo cáo kết quả cho toàn bộ danh sách sau:

- [ ] `npm run build` thành công, không báo thiếu chuỗi nguồn trong `tools/admin_prod_replacements.json`.
- [ ] `npm test` xanh toàn bộ (gồm `t_fonts.js`, `t_admin_rail.js`, `t_admin_no_demo.js`, `t_admin_kv_chip.js`, `t_admin_full_data.js`, `t_admin_series_page.js`, `t_admin_real.js`, `check_homepage_css.mjs`).
- [ ] **0 mã màu literal** ngoài khối `:root` trong CSS; **0 request font ngoài** trong bản build `admin.html`.
- [ ] **Kiểm tra 3 khổ màn hình** (`1366×768`, `768×1024`, `390×844`) trên toàn bộ 15 tab + modal + command palette + drawer mobile + overlay Series: **0 tràn ngang (`scrollWidth <= innerWidth`)**, **0 lỗi console/JS**.
- [ ] **Stress Test tên truyện dài (~90 ký tự)** ở Thư viện, Dashboard, Sửa bộ, Báo lỗi, Homepage CMS: không vỡ hàng, không đẩy lệch nút thao tác.
- [ ] **Kiểm tra độ mượt tương tác:** Gõ tìm kiếm (Thư viện, Chương, Bình luận, Hội viên, Nhật ký) không mất focus/caret; bôi đen text trong `#editor` rồi bấm Bold/Italic/Quote giữ nguyên vùng chọn; đổi thứ tự chương chỉ đổi trong cùng 1 bộ; nút `Thu hồi` / `Duyệt tay` tự nguội sau 4 giây.
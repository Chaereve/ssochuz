# Báo cáo rà soát & cải tiến toàn bộ giao diện theo WCAG 2.2 + nghiên cứu dark mode

Ngày thực hiện: `2026-11-26` · Phiên bản đồng bộ: **`1.22.0`** · `CZ_SW_VER`: `20261126v23`

Yêu cầu của chủ trang: *"Check xem toàn bộ giao diện có cần cải tiến gì không? Nếu có thì hãy cải tiến
và phải dựa trên những components và elements, tài liệu code từ các trang chuyên code web – design UI/UX."*

Phạm vi đã rà: trang chủ (`index.html`), trang truyện + trang đọc (`truyen.html`), `my-space.html`,
`profile.html`, `chuyen-the.html`, `404.html`, **và bàn biên tập `/admin`** (nguồn thật là
`mockup/ssochuz-admin-mockup.html` → sinh ra `admin.html`). Toàn bộ sửa đổi nằm ở `src/`,
mockup admin và các tệp tĩnh; tệp gốc (`cz.css`, `cz-app.js`, `admin.html`, `admin.css`) do
`npm run build` / `npm run build:admin` sinh lại.

---

## 0. Nguồn tài liệu đã dùng làm căn cứ (không sửa theo cảm tính)

| Nguồn | Điều lấy ra và áp dụng |
|---|---|
| **WCAG 2.2** (W3C, qua accessibility.build / dequeuniversity.com / uiuxatlas.com) | Bốn tiêu chí mới đụng trực tiếp tới giao diện này: **2.5.8 Target Size (Minimum)** ≥ 24×24 px; **2.4.11 Focus Not Obscured (Minimum)** — phần tử nhận focus không bị lớp *sticky/fixed* của tác giả che khuất; **1.4.11 Non-text Contrast** — đường biên dùng để *nhận diện* một điều khiển phải ≥ 3:1; **2.4.7 Focus Visible**. Làm tiếp cùng ngày: **2.5.7 Dragging Movements** — thao tác kéo phải có lối không-kéo (mục 1.16). Còn để lại: **3.3.7 Redundant Entry** và **3.3.8 Accessible Authentication** cho luồng đăng nhập (mục 4.4). |
| **NN/g — "Dark Mode: Users and Issues"** | Ba bệnh chữ trên nền tối: chữ quá mảnh, chữ quá đậm (bleed), tương phản kém; **tránh trắng tinh trên đen tinh**; tạo chiều sâu bằng *nhiều lớp mặt nền* thay vì chỉ kẻ viền; **dùng MỘT màu chữ ở các độ đậm khác nhau**; màu bão hoà cao trên nền tối thường trượt WCAG. |
| **Nghiên cứu dark vs light** (wildcore.studio, watsspace.com) | "Positive polarity" dễ đọc hơn với văn dài; ~1/3 người lớn bị loạn thị ⇒ *halation* với chữ sáng trên nền tối; khuyến nghị nền ~`#121212` + chữ `#E0E0E0`; mốc 4,5:1 (chữ) và 3:1 (chữ lớn + thành phần UI). |
| **MDN / W3C — kỹ thuật mở vùng bấm** | Với nút icon không thể to thêm về mặt thị giác: giữ nguyên cỡ glyph, mở hộp bấm bằng pseudo-element trong suốt (`position:absolute; inset:-Npx`). Áp dụng cho nút xoá của `.fchip`. |
| **MDN — `scroll-padding`, `forced-colors`, `theme-color`** | `scroll-padding` phải đặt trên **phần tử cuộn** và là cách chuẩn để chữa 2.4.11; Windows High Contrast vứt màu tác giả/box-shadow/gradient nên chỉ giữ `forced-color-adjust:none` cho phần tử *màu là thông tin*, vẽ focus bằng `Highlight`; `theme-color` nên là **màu mặt nền** của app chứ không phải màu nhấn. |
| **Deque / ARIA APG — live region** | `aria-live` gắn vào **một câu trạng thái ngắn**, không gắn vào cả danh sách/bảng; `aria-atomic="true"` trên danh sách 5 dòng buộc đọc lại toàn bộ. |
| **Material Design 3 / GitHub / Linear / VS Code** | Mẫu "on-primary": chữ trên nền đặc phải là **mực tối** hoặc nền phải đậm lại; phím tắt hiển thị theo HĐH (`⌘` chỉ trên macOS, `Ctrl` ở nơi khác). |
| **W3C ARIA APG — Dialog (Modal) Pattern** (qua wcagc.com/blog/accessible-modals-dialogs và bảng đối chiếu APG tại github.com/microsoft/hve-core) | Hộp thoại tự vẽ phải có đủ: `role="dialog"` + `aria-modal="true"` + **`aria-labelledby` trỏ tiêu đề đang hiện**; **Tab/Shift+Tab bị giam trong hộp**; focus vào hộp khi mở; Esc đóng; **trả focus về nút mở**; nội dung phía sau phải inert. APG cảnh báo nguyên văn: “đánh dấu modal mà không cư xử như modal thì người dùng những công nghệ đó chịu hậu quả nặng”, và “thêm `aria-modal` **không** tự tạo ra việc giam focus”. Tiêu chí bị đo: 4.1.2, 2.4.3, 2.1.2 |
| **MDN — thuộc tính `autocomplete`** (developer.mozilla.org) + **WCAG 1.3.5 Identify Input Purpose (AA)**, kỹ thuật đủ H98 | Ô thu thập thông tin **về chính người dùng** phải mang đúng token trong danh sách Input Purposes; token sai ngữ nghĩa cũng là fail. **Miễn**: ô tìm kiếm, ô nội dung phản hồi, ô nói về người khác. `autocomplete="off"` chỉ dùng khi autofill thật sự không hợp lệ (mã một lần, CAPTCHA) |
| **WCAG 3.3.1 Error Identification (A)** | Lỗi nhập liệu phải được nêu bằng chữ **và gắn với ô sinh ra lỗi**; live region một mình là chưa đủ vì người dùng quay lại ô thì không nghe thấy gì |
| **Open Props 1.7.23** (MIT, registry.npmjs.org/open-props) | Đọc trọn `easings.min.css` + `animations.min.css`. Hai điều lấy ra: (1) spring/bounce thật **không vẽ được bằng `cubic-bezier` 4 điểm** — Open Props dùng `linear()` đa điểm (`--ease-spring-1..5`, `--ease-bounce-*`); (2) từ vựng chuẩn cho tín hiệu chú ý là `ping` / `pulse` / `float`. **Chỉ áp dụng (2)**; (1) bị từ chối có lý do ở mục 1.22. |
| **animate.css 4.1.1** (MIT, registry.npmjs.org/animate.css) | ~110 keyframes. Mượn **`wobble`/`tada`** làm cơ sở cho `bellNudge` — chuông gật một cái khi vừa có tin mới, nén biên độ còn 11° cho hợp nền tối. Kiểu **`ping`** (vòng toả ra rồi tắt) cũng đã dựng thử nhưng **bị loại vì `overflow:hidden` của `.hbtn` cắt cụt vòng** — xem mục 1.22, Lỗi 3. Phần còn lại (`jello`, `hinge`, `flip*`, `jackInTheBox`…) **loại**: quá trang trí cho một web đọc truyện nền tối, và xung đột trực tiếp với khối "Quiet motion" đã chốt của repo. |
| **hover.css 2.3.2** — **LOẠI, không dùng làm căn cứ** | Metadata npm trả về `license: None`. Không có giấy phép thì không được chép mẫu, dù mã công khai. Ghi lại thành một bước bắt buộc: **tra `license` trên registry trước khi nhận một thư viện CSS làm nguồn tham khảo** — hai nguồn MIT ở trên đều qua bước này. |
| **Nielsen heuristics** | #6 recognition over recall (nhãn phím tắt phải đúng máy người dùng), #9 giúp người dùng nhận ra & sửa lỗi (thông báo lỗi phải đọc được). |

---

## 1. Bảng kết quả đo trước → sau

Toàn bộ số dưới đây là **tỉ lệ tương phản tính thật** (công thức WCAG relative luminance) trên
đúng nền mà phần tử đó nằm, không ước lượng.

### 1.1. Vòng focus — 2.4.7 / 2.4.11 (lỗi nặng nhất tìm thấy)

| Hạng mục | Trước | Sau |
|---|---|---|
| `--ring` | `rgba(224,133,155,.4)` = **2,12:1** | `#e0859b` đặc = **7,16:1** (6,14:1 trên `--surf2`) + quầng `--ring-halo` `.22` |
| Số luật focus rời rạc | ~14 luật `:focus`/`:focus-within` mỗi nơi một kiểu, **18 chỗ `outline:0`** | 2 luật gốc (điều khiển / ô nhập) + các luật vỏ đều trỏ về `--ring` |
| `.dd:hover` và `.dd:focus-visible` | gộp chung, trong đó focus bị `outline:0` | tách riêng; hover không còn nuốt focus |
| Ô nhập `⌘K` (`.jump .q input`) và ô tìm trong tấm trượt (`.sheet .dsearch input`) | `outline:0` + vỏ **không có** `:focus-within` ⇒ Tab vào **không thấy gì** | `.jump .q:focus-within` đổi vạch đáy sang `--ring` và dày gấp đôi (mẫu underline field của Material); `.sheet .dsearch:focus-within` vẽ vòng nét + quầng |
| Admin thật (`admin.html`): `.inp{outline:none}` + `.inp:focus{box-shadow:0 0 0 2px var(--acc-soft)}` | `--acc-soft` = **1,22:1** trên `--surf` ⇒ vòng focus **vô hình**, và `outline:none` viết sau đè luật `:focus-visible` toàn cục | bỏ `outline:none`; `.inp:focus-visible` = vòng 2px `--ring` (**11,63:1**) + quầng 4px `color-mix(--ring 22%)`; `.inp.invalid` cũng đổi sang quầng nhìn thấy được |
| Ô tìm bảng lệnh admin (`.palette-top input`) | `outline:none`, không viền | `.palette-top:focus-within` vẽ vòng `--ring` ôm cả hàng |

### 1.2. Mép điều khiển — 1.4.11 Non-text Contrast (3:1)

| Token | Trước | Sau |
|---|---|---|
| `--bd` (kẻ tóc trang trí) | 1,40:1 | giữ nguyên — **cố ý**: nó không dùng để nhận diện điều khiển |
| `--bd2` | 2,51:1 | giữ cho hộp nổi (modal/popover/toast/ô bảng) |
| **`--bd-ui` (mới)** | — | `rgba(255,240,220,.42)` = **3,80:1** trên `--bg`, 3,75 `--surf`, 3,67 `--surf2`, 3,74 `--surf3` |
| **`--bd-ui-hi` (mới, bậc hover)** | hover đổi `--bd` 1,40:1 → `--bd2` 2,51:1: cả hai dưới 3:1 nên phản hồi gần như vô hình | `rgba(255,240,220,.62)` = **5,83:1 trên nền hover `--surf3`** (6,91:1 trên `--bg`; 6,35:1 trên `--surf2`) — đo lại bằng `tests/t_wcag_tokens.js` |
| Admin thật: `--bd2 #4A4036` làm viền **mọi** điều khiển | **1,75:1** trên `--surf`, 1,86:1 trên `--bg` | thêm `--bd-ui:#7A6A57` = **3,38 / 3,61 / 3,13:1**; đổi cho `.inp`, `.btn`, `.burger`, `.chk .box`, `.sw .track`, `.pg button`, `.file`, `::file-selector-button` |
| Admin di sản (`src/admin/styles/admin.css`) | mượn `--a-bd` (= `--bd`) cho ô nhập | thêm bí danh `--a-bd-ui`, `--a-bd-ui-hi`, `--a-ring-halo`; `.inp` dùng `--a-bd-ui`, hover `--a-bd-ui-hi`, focus vòng `--a-ring` + quầng |

Đã chuyển sang `--bd-ui`: `.search`, `.sel/.inp/textarea/select/input.inp`, `.lbtool .srch`,
`.jumpin`, `.cmt-field`, `.cmt-reply-row`, ô nhập bo 9px, viền sao *chưa chọn* (`.stars .st::after`),
khung thả ảnh (nét đứt). Kẻ tóc thuần trang trí vẫn ở `--bd`/`--bd-soft` để giao diện không bị "kẻ ô".

### 1.3. Chữ trên nền đặc — 1.4.3 (4,5:1)

| Cặp | Trước | Sau |
|---|---|---|
| trắng trên `--acc` | **2,63:1** | `--on-acc #2a1016` trên `--acc` = **6,75:1** |
| trắng trên `--bad` | 2,50:1 | `--on-acc` = **7,09:1** |
| trắng trên `--ok` / `--warn` | 2,04:1 / 2,04:1 | `--on-acc` = **8,69:1 / 8,70:1** |
| băng "N chương mới", nhãn 18+, chấm thông báo, `.nw-bookmark`, `.btn.armed` — thiết kế cần giữ chữ TRẮNG | nền `--acc`/`--bad`/`#d7263d` rời rạc, khai báo trùng selector nên bản đầu là **mã chết** | ba token đậm: `--acc-deep #b23a52` = **5,80:1**, `--bad-deep #c2475a` = **4,84:1**, `--new-deep #d7263d` = **4,96:1** |
| `::selection` | nền `--acc` + chữ trắng = 2,63:1 | nền `--acc-deep` + chữ trắng = **5,80:1** |
| `.lockgate .lg-msg.err` (thông báo lỗi đăng nhập) | `var(--err, #c0392b)` — token **chưa từng được khai báo**, màu thật nằm ngoài bảng màu, đo được **3,46:1** | `--err #e58b8b` khai báo thật trong `:root` |
| `--gold` | fallback `#b8860b` = 5,16:1 | `#c9a227` = **5,98:1** ở cặp THẬT của `.pill.lock` (chữ `color-mix(--gold 75%, --txt)` trên nền `color-mix(--gold 16%, --surf2)`; `tests/t_wcag_tokens.js` tính lại ra 6,01:1). Token trần trên `--bg` thì được **7,78:1**. Viền `color-mix(--gold 35%, transparent)` chỉ 1,84:1 — được phép vì là kẻ tóc trang trí, không phải thông tin nhận diện điều khiển (đúng nguyên tắc mục 1.2) |
| `--mono` | token ma (chỉ tồn tại trong `var(--mono, …)`) | **xoá hẳn**, mọi chỗ gọi chuyển sang `--font-mono` |
| `--fg` | biến **không tồn tại** ⇒ luật rơi về màu kế thừa | đổi sang `--txt` |
| `--rd-dim` (trang đọc) | biến **không tồn tại** ⇒ `.toc-grp` mất màu, nhãn bình luận dùng fallback sai bậc | gộp về `--rd-mut` (**5,51:1** trên `--rd-bg`) — đúng khuyến nghị NN/g: trang đọc chỉ giữ **hai** bậc chữ |
| Chữ trắng-alpha trên thẻ truyện (nền `#171210`) | `.32` alpha = **2,89:1** | `.42`–`.45` = 3,84–4,54:1; viền sao chưa chọn `.32` → `.42` (2,78:1 → **4,28:1**, vượt mốc 3:1 của 1.4.11) |

Kiểm tra lại toàn kho: **0 biến CSS chưa khai báo** (183 token khai báo / 177 token được dùng).

### 1.4. Cỡ chữ — sàn 10px

Trước: còn **chữ 8px / 9px / 9,5px** ở nhãn lịch, nhãn "kick", `.wk`, `.b18` trên bìa, `.nflag`,
`.nw-bookmark > span`, `.chart .ax` (9px), `.shero .stat i`, `.space-tab-index`, `.nf-tag`, `.wm`.
Đây là loại chữ *in hoa, giãn chữ, màu phụ* — đúng tổ hợp khó đọc nhất trên nền tối (NN/g).

Sau: thêm hai token `--fs-min: 10px` và `--fs-kick: 10,5px`; ~14 luật chuyển sang `--fs-kick`,
~5 luật sang `--fs-min`, `.chart .ax` 9 → 11px. **Không còn cỡ chữ nào dưới 10px trong `src/cz.css`**
(đã kiểm bằng grep có hệ thống). Chữ to lên nên **hộp cũng phải to theo**, nếu không sẽ cắt chữ:
`.card .th .spill`/`.foot .ch` 18 → 20px (padding 0 6 → 7px), `.foot .b18` 18 → 20, `.nflag` 14 → 16,
`.nw-bookmark` 20×52 → 22×56 (mobile 18×46 → 20×52), `.shero .cover .b18` mobile 20 → 24,
overlay `.wm` `.72` → `.78` alpha.

Admin thật: `9,5px` → `10,5px` ở `.hp-pv-railt i` và `.hp-pv-cell b`; `9,5px` → `10px` ở `.hp-day-n`
(số bộ trên chip thứ); `9px` → `10px` ở `.cv-miss` ("THIẾU BÌA MẪU").
**Giữ nguyên có chủ đích** các cỡ 6–8px của `.hp-pv-mini` / `.hp-pv-thumb` / `.hp-series-cv`:
đó là **mô hình thu nhỏ** của trang chủ trong ô xem trước (bìa giả rộng 26–34px), không phải chữ cần đọc.

### 1.5. Kích thước vùng bấm — 2.5.8 Target Size (Minimum, AA, mới ở WCAG 2.2)

| Phần tử | Trước | Sau |
|---|---|---|
| `.stars .st` (sao đánh giá, bản gốc) | 22×22 | **24×24** (ngôi sao *vẽ* vẫn 20px nhờ inset của `::before/::after` — to vùng bấm, không đổi thị giác) |
| `.shero .editable-rating .stars .st` | 20×22 (mobile 18×20) | **26×28** (mobile 24×28) |
| Sao trong trang đọc | 36×44 | đã đạt, giữ nguyên |
| `.fchip [data-rm]` (nút xoá khỏi tủ) | ~16px | giữ kích thước thị giác, **mở vùng bấm bằng `::before{inset:-5px}`** = 26×26 trên máy cảm ứng (kỹ thuật MDN/W3C) |
| Máy cảm ứng (`@media (pointer: coarse)`) | chưa có luật nào | `.stars .st` 28×28; `.qclr`/`.mv` 36×36; `.fchip` min-height 36; `.fpick .lnk` padding 9px 4px; `.cmt-del` 8px 10px; `.docrow .dt .chips button` 6px 12px; `.opts button` 10px 15px; `.racts-row button` **min-height 44px** (mốc AAA 2.5.5) |

### 1.6. Focus không bị che — 2.4.11 (mới ở WCAG 2.2)

Trình duyệt cuộn phần tử vừa nhận focus vào view theo **cạnh khung cuộn**, hoàn toàn không biết tới
thanh dính của mình. `scroll-padding` trên đúng phần tử cuộn là cách chữa chuẩn (MDN):

| Khung cuộn | Trước | Sau |
|---|---|---|
| `html` (trang thường) | `scroll-padding-top:16px` | giữ 16px + thêm `scroll-padding-bottom:64px` (né nút `#toTop` cố định góc dưới-phải 40px + 18px lề) |
| `html:has(body.reading)` — `.rdbar` dính top 0, cao 64px | 16px ⇒ liên kết trong chương chui **gọn** dưới thanh đọc | **72px** |
| `#tocSheet .pb.toc` — `.toc-grp` dính top 0 *bên trong* khung cuộn | không có | **36px** |
| Admin thật — `.topbar` dính top 0 (`--top:60px`) | `html{scroll-behavior:smooth}` không kèm `scroll-padding` | `calc(var(--top) + 12px)` = **72px** |
| Admin thật — `.table-wrap` (`thead th` dính, cao ~39px) | không có | **42px** |
| Admin di sản (`src/admin/styles/admin.css`) | không có | `html:has(body.admin){scroll-padding-top:72px}` + `.v2tablewrap`/`.v2table-wrap` 40px + `.v2search-suggest` 6px |

### 1.7. Chế độ tương phản cao & Windows High Contrast — trước đây **chưa có một luật nào**

Thêm vào cả `src/cz.css` và admin thật:

- `@media (prefers-contrast: more)` — nâng bậc viền (`--bd` `.28`, `--bd-soft` `.18`,
  `--bd-ui` `.62`) và nâng hai bậc chữ phụ (`--dim → #a89d8d`, `--mut → #c3b8a6` = **9,61:1** trên `--bg`).
  Admin: `--bd/--bd2/--bd-ui` chuyển sang ba token `*-hc` khai báo trong `:root`
  (1,75 / 2,78 / **4,33:1**) — phải đi qua biến vì `tools/check_homepage_css.mjs` cấm màu literal ngoài `:root`.
- `@media (forced-colors: active)` — focus vẽ bằng `outline:3px solid Highlight`;
  `forced-color-adjust:none` **chỉ** cho phần tử mà màu là thông tin (chấm trạng thái, vạch tiến trình,
  sao, bookmark, huy hiệu, cột biểu đồ, ô tick/công tắc đang bật, tab/trang đang mở, chấm "chưa lưu");
  ẩn các lớp phủ trang trí (`.skel::before`, `.card .th::after/::before`) vì trong chế độ này chúng
  trở thành khối màu đặc đè lên chữ thật.

### 1.8. `404.html` — trang chết link nhưng cũng chết luôn về CSS

| Vấn đề | Trước | Sau |
|---|---|---|
| Nhận diện | `<a class="brand"><span class="mark">S</span></a>` — **cả `.brand` lẫn `.mark` trần đều không có luật CSS nào** ⇒ hiện ra chữ "S" lạc lõng | dùng đúng `.logo` + `.logo .mark` của hệ thống, kèm ảnh brand thật (`width`/`height` chống CLS) |
| `theme-color` | `#a63a52` (màu nhấn) ⇒ thanh trình duyệt đổi hue riêng ở trang này | `#14110e` = màu mặt nền, khớp header (khuyến nghị Chrome/MDN) |
| Link "Mở thư viện" | `/#ban-doc` — mỏ neo này **nay đã chuyển hướng sang `/my-space`** | `/#thu-vien` |
| Đường thoát | chỉ một nút về trang chủ | thêm nút `/boc-bai/` và **6 lối phục hồi**: `#moi-cap-nhat`, `#bxh`, `#lich`, `/tac-gia/`, `/couple/`, `/my-space` |
| Ràng buộc | — | `_headers` chỉ cho phép `script-src 'self'` + đúng 6 hash ⇒ trang tĩnh **không được** thêm inline script; toàn bộ viết bằng HTML + style inline, giữ `noindex` |

`tools/check_css.py` không soi `404.html` (chỉ quét `index/truyen/admin` + `cz-*.js`) nên lỗi
`.brand`/`.mark` sống sót qua mọi vòng kiểm — đã xác nhận lại bằng tay rằng `.muted`, `.row`,
`.kick`, `.btn.pri`, `.wrap`, `.logo`, `.logo .mark` **đều có thật** trong `cz.css`.

### 1.9. Nhãn phím tắt `⌘K` — Nielsen #6 & tinh thần 3.3.2

`⌘K` bị hard-code ở `src/cz-app.js` (title + `<span class="k">`) và trong `index.html`
(`<kbd>⌘K</kbd>` tĩnh) ⇒ trên Windows/Android đó là **chữ trang trí**, phím tắt thật là `Ctrl K`.
GitHub, Linear, VS Code đều sniff HĐH. Đã thêm `IS_MAC` / `MODKEY` (`⌘`|`Ctrl`) / `MODK` (`⌘K`|`Ctrl K`)
trong `src/cz-app.js`, xuất ra `CZ.isMac/modKey/modK`; `mountShell()` tự viết lại mọi `<kbd>`
có text `⌘K`/`Ctrl K`/`Ctrl+K` sang đúng máy — nên trang tĩnh không cần inline script (CSP).

### 1.10. Live region quá khổ ở trang chủ

`#rank` (bảng xếp hạng 5 dòng, mỗi dòng có ảnh bìa) mang `aria-live="polite" aria-atomic="true"`:
mỗi lần đổi hạng mục, trình đọc màn hình đọc lại **toàn bộ 5 dòng kèm tên truyện**.
Theo Deque/ARIA APG, `aria-live` phải đặt vào một câu trạng thái ngắn. Đã chuyển sang
`#rankSummary` (`.sr-only`, vốn đã được `src/cz-home.js:393` ghi "Lượt đọc · Tháng" /
"Chưa có số liệu để xếp hạng"). `tests/t_ranking.js` chỉ khẳng định trên hàng `#rank` và
`#rankTabs [aria-pressed]` nên không vỡ kiểm thử.

### 1.11. Dọn mã CSS chết (để còn chỗ trong ngân sách dung lượng)

`npm run build` bắt đầu cảnh báo `cz.css` chạm **98% trần 215 kB**. Đã quét toàn kho
(đối chiếu khai báo trong `src/cz.css` với mọi tệp HTML/JS, loại `docs/`, `tests/`, `node_modules/`)
và xoá đúng những lớp **không nơi nào phát ra**:

- Họ `.cont` (thanh "Đọc tiếp" đời cũ, đã bị `.personal-card` thay): `.cont`, `.ct-th`, `.st`, `.pb`,
  `.go`, `.rm`, `.foll`, `.foll.on`, `.cont .badge-newchap`, và tham chiếu `.cont .pb i` trong luật forced-colors.
- `.authcard` (khối "đã đăng nhập" cũ trong modal) + tham chiếu của nó trong danh sách transition.
- `.phead.slim` (biến thể không trang nào dùng; `.phead` trần vẫn còn).
- `.badge-new` + `@keyframes newPulse` + luật reduced-motion của nó (nay là `.badge-newchap` có số chương và `.spill` trên bìa).
- **Hai khai báo bị luật sau ghi đè hoàn toàn** (mã chết nhưng vẫn tốn byte): `.pill.soon{color:var(--dim)}`
  (bản thật ở dưới dùng nền son pha `--acc`) và luật `.b18` đầu tiên (bản `.b18, .badge-newchap` + `.b18{background}` ở dưới thắng mọi thuộc tính).

**Giữ lại có kiểm chứng** vì còn nơi khác dùng: `.badge-newchap`, `.b18`, `.hb-b18` (test yêu cầu),
`docrow`, `kvbar`, `armed`, `tbl`, `coverbox` (trong `src/admin`), `eyebrow`, `sticky`, `chips`, `chk`.

Kết quả: `src/cz.css` nhẹ **2.986 byte** (0,9%), `cz.css` phát hành 211,0 → **208,8 kB** (97% trần).

### 1.12. Gỡ trần dung lượng — tách `cz-reader.css` (làm tiếp cùng ngày, mục 4.1)

Dọn mã chết chỉ lấy lại được 0,9%; trần 215 kB vẫn chặn mọi sửa chữa tiếp theo. Đã tách
phần CSS **chỉ phục vụ `/truyen` và `/truyen/<slug>/`** sang tệp riêng `cz-reader.css`,
nạp ngay sau `cz.css` trên đúng hai loại trang đó:

| Chỉ số | Trước | Sau |
|---|---|---|
| `cz.css` phát hành | 213.817 B (208,8 kB) · **97% trần 215 kB** | **172.876 B (168,8 kB)** · 79% trần mới 195 kB |
| `cz.css` gzip (mọi trang công khai đều tải) | 41.230 B (40,3 kB) | **33.516 B (32,7 kB)** — nhẹ 18,7% |
| `cz-reader.css` (mới, chỉ trang truyện tải) | — | 41.332 B · gzip **8.801 B (8,6 kB)** · 73% trần 55 kB |
| Tải ban đầu trang chủ (gzip) | 98,8 kB / trần 140 | **91,9 kB** — nhẹ 7% |
| Tải ban đầu trang đọc (gzip) | 111,0 kB / trần 160 | 112,1 kB (+1,1 kB: vỏ `@media` phải lặp ở hai tệp + khối gương) |
| Luật đã dời | — | **473 luật / 528 selector / 61.159 ký tự nguồn = 18,6%** `src/cz.css` |

**Tiêu chí dời (bảo thủ — thà để sót còn hơn dời nhầm).** Một luật chỉ được dời khi
*mọi* selector của nó (cắt theo dấu phẩy, sau khi bóc chú thích) chạm ít nhất một tên
lớp/id **không xuất hiện trong bất kỳ trang HTML hay script công khai nào khác** ngoài
`truyen.html` · `src/cz-story.js` · `truyen/<slug>/index.html`, hoặc bị scope bởi
`body.reading` / `body[data-rd*]` / `body.rd-*` / `body:fullscreen` (chỉ `cz-story.js` gọi
`requestFullscreen`). Tên lớp chỉ được *nhắc tới trong chú thích* của tệp khác (như `.shero`
trong một lời bình của `cz-app.js`) không được tính là "có dùng" — nhờ vậy dời thêm được
43 luật `.shero`/`.cha`/`.pin` mà vẫn an toàn.

**Ba chốt an toàn đã kiểm bằng máy trước khi ghi tệp:**

1. *Không mất luật nào*: đếm lại từng luật (ngữ cảnh `@media` + selector + thân luật) trước và sau:
   **2.369 luật gốc = 1.896 ở lại `cz.css` + 473 dời sang `cz-reader.css`, mất 0**;
   bản sau có 2.372 luật — đúng **3 luật thêm** là khối gương thứ tự tầng nói ở chốt 3.
2. *Không rò biến CSS*: không có biến `--*` nào được định nghĩa riêng trong `cz-reader.css`
   mà `cz.css` còn tham chiếu. Bộ token đọc `body[data-rd] { --rd-*: … }` **cố ý ở lại `cz.css`**
   để mọi luật trang đọc dùng chung một nguồn (chốt này được khoá trong `tests/t_css_split.js`).
3. *Không đổi thứ tự tầng*: `cz-reader.css` nạp sau nên luật của nó thắng luật cùng specificity
   trong `cz.css`. Đã dựng lại DOM thật của trang truyện trong jsdom (cả `/truyen/<slug>/` lẫn
   `/truyen/<slug>/chuong-1/`, 507 và 633 phần tử) rồi đối chiếu từng cặp luật "giữ ↔ dời"
   xem có khớp **chung một phần tử** không. Kết quả: chỉ **3 nhóm** đổi kết quả, và cả 3 được
   nhắc lại nguyên văn trong khối **“GƯƠNG THỨ TỰ TẦNG”** cuối `cz-reader.css`:
   `.ibo` cao 40px ở ≤560px, `.sgrp h5` 11px ở ≤560px (nếu mất thì chữ tụt còn 10,5px —
   thủng đúng sàn chữ điện thoại đã đặt ra ở mục 1.4), và lề ngang 18px của
   `.rdhead/.rtext/.ract/.rend/.rnav` ở ≤900px.

**Ngân sách mới** (`tools/bundle_budget.mjs`): `cz.css` hạ `warnKb 195 / maxKb 215` →
**`178 / 195`** để phần dùng chung không phình lại; `cz-reader.css` thêm **`45 / 55`**.
Tổng ngân sách trang đọc 250 kB, nhưng trang đọc vẫn bị ràng buộc chặt hơn bởi
`readerInitial` (gzip 160 kB) trong `tools/audit_a11y.mjs` — ngân sách đó đã được cập nhật
để tính thêm tệp mới.

**Khoá lại bằng kiểm thử mới `tests/t_css_split.js`** (đã thêm vào dãy cố định của `tests/run.js`):
68 trang truyện phải có link `cz-reader.css` **đứng sau** link `cz.css` và cùng `?v=`;
9 trang khác (kể cả `admin.html`) **không** được nạp; 15 lớp chỉ-trang-truyện
(`.rdcmts`, `.rdbar`, `.jumpin`, `.lockgate`, `.shelf-choice-item`, `.storytabs`, `.skhero`,
`.chapgrid`, `.cvol`, `.cgroup`, `.srow2`, `.synwrap`, `.toastline`, `.lightbox`,
`.editable-rating`) không được quay lại `cz.css`; 8 lớp dùng chung (`.mnav`, `.hero`, `.tile`,
`.crumb`, `.rank`, `.space-hero`, `.fchip`, `.nchap`) không được bị hút sang `cz-reader.css`;
khối gương còn nguyên; `PRECACHE`/`_headers`/`build_site`/`check_src`/`audit_a11y` đều nhớ tệp mới.

Chuỗi `?v=` **vẫn giữ nguyên** `20261121r131` (tệp mới dùng đúng chuỗi đang dùng, không phải
nâng phiên bản); `CZ_SW_VER` nâng `20261126v21` → **`20261126v22`** vì `PRECACHE` đổi.

### 1.13. Dọn ba chú thích HỞ trong `src/cz.css` (lỗi cũ, phát hiện nhờ tách tệp)

CSS không có chú thích lồng nhau: một chú thích thiếu dấu đóng sẽ nuốt trọn đoạn mã phía sau
thành lời bình, mà cú pháp thì vẫn hợp lệ nên esbuild không báo lỗi nào. `src/cz.css` có đúng
ba chỗ như vậy. Chúng **có từ trước đợt này** (soi lại bản gốc lưu ở `/tmp/split/cz.css.bak`
thấy lệch 478 mở / 475 đóng), không phải do tách tệp — cả ba đều nằm bên phần KEEP nên
`cz-reader.css` không bị ảnh hưởng.

| Dòng (trước khi sửa) | Chú thích hở | Thứ bị nuốt | Xử lý |
| --- | --- | --- | --- |
| **1698** | `/* chọn truyện cho khối hero: … thêm bằng ô tìm` | `.mv`, `.mv .i`, `.mv:hover`, `.savebar`, `.kv code, .hint code` + một luật chỉ còn thân `{ margin-top: 4px }` (selector bị chính dòng chữ của chú thích ăn mất) | xoá |
| **2339** | `/* A quiet { display: grid; … }` | một luật thẻ (lưới cột `40px minmax(0,1fr) auto`, gap 18px, padding 22px 24px, viền `--bd`, bo 12px, nền `--surf`) và cả dòng chú thích “My Space / public profiles” | xoá |
| **3037** | banner `1.19.0 · TĂNG TƯƠNG TÁC & TRẢI NGHIỆM ĐỌC` | **selector** của `{ display: block; font-size: 11.5px; font-weight: 500; color: var(--rd-mut, var(--mut)); margin-top: 3px; line-height: 1.5 }` | xoá, đóng banner lại |

Selector đã mất thì **không khôi phục được từ lịch sử**: kho chỉ có 1 commit (`0aa5f6c`, đã
squash) và cả hai cha của nó đều không có `src/cz.css`, nên `git log --all -S` không trả về gì.

Riêng chỗ **3037** thì sau đó tìm ra được danh tính với độ tin cậy cao: selector bị nuốt gần như
chắc chắn là **`.rx-cap`** — `src/cz-react.js:374` dựng đúng một phần tử
`<p class="rx-cap" data-rx-cap>` làm *dòng chú thích chung* dưới hàng sticker (chú thích ngay trên
`stickerHTML()` viết “Tên + số lượt hiện ở một dòng chú thích chung khi rê / chạm vào một hình”),
khi rê vào thì `cap.innerHTML = '<b>Tên</b><span class="dot">·</span>N lượt'`; còn
`docs/mockups/cam-xuc-r79/index.html` cũng đặt nhãn sticker ở đúng **11.5px**. Khớp cả tên, cả vai
trò lẫn cỡ chữ. **Nhưng vẫn không khôi phục**, vì toàn bộ khối cảm xúc đã bị gỡ khỏi trang đọc từ
r89e/r90: không trang nào nạp `cz-react.js` nữa (`tests/t_react.js` khoá điều đó, `sw.js` đã bỏ nó
khỏi `PRECACHE`) — bật lại luật ấy là thêm CSS cho một tính năng không còn chạy (xem mục 1.14).

**Quyết định: xoá phần chết, không đóng chú thích.** Đóng chú thích là *bật lại* bộ CSS đã chết
suốt thời gian qua — tức tự đổi giao diện thật (legacy admin) chỉ vì sửa dấu câu, mà không màn
hình nào kiểm chứng. Còn đoán selector để khôi phục thì rủi ro hơn: thân luật ở dòng 2339 rất
giống `.space-guest` (`src/cz.css:2671`, cùng padding 22px 24px, cùng kiểu lưới ba cột) và giống
`.ta-row` trong `docs/mockups/tac-gia-r103/pp.css:161`, nhưng không có bằng chứng nào khẳng định
là một; đoán sai là tự đẻ ra luật đè lên thẻ thật.

Bằng chứng đã soát trước khi xoá:

- `.mv` — không trang HTML, script hay bundle nào phát ra lớp `mv`. Ngoài ra còn **hai luật sống**
  liệt kê `.mv` cạnh `.qclr` (một trong `@media (max-width: 560px)`, một trong
  `@media (pointer: coarse)`), nên bỏ luôn phần `.mv` ở đó (`.qclr` giữ nguyên vì `index.html`
  có dùng).
- `.savebar` — chỉ bundle admin CŨ `admin.js` phát ra; `tests/fixtures/admin-legacy.html` nạp cả
  `/cz.css` lẫn `/admin.css`, nhưng `src/admin/styles/admin.css` đã có `body.admin .savebar`
  (sticky đáy · flex · gap) và `cz.css` vẫn giữ `.admin .savebar { gap: 8px }` cùng hai luật
  `margin/padding` trong khối `≤760px`. Luật nền bị nuốt vì thế lâu nay không quyết định gì.
- `.kv code, .hint code { font-size: 12.5px }` — `.hint` kèm thẻ `code` có thật trong admin cũ,
  nhưng vì luật đã chết nên `code` trong `.hint` vẫn kế thừa 13.5px của `.hint`; `.note code` có
  luật riêng, còn `.hint code, .kv code` vẫn nằm trong luật `overflow-wrap: anywhere` dùng chung.
  Riêng `.kv` chỉ xuất hiện ở mockup `docs/mockups/info-r78/index.html` — trang không nạp `cz.css`.

Kết quả: `src/cz.css` cân bằng tuyệt đối **394 mở / 394 đóng**; bản build `cz.css`
**172876 → 172862 byte** (chỉ −14 byte, vì phần bị nuốt vốn nằm trong chú thích và đã bị esbuild
bóc sẵn — thứ thật sự đổi là hai selector `.mv` còn sống). Cả ba chỗ đều để lại chú thích ghi rõ
ngày, nguyên nhân và bằng chứng để người sau không tưởng nhầm là mất luật.

Chống tái diễn: `tests/t_css_split.js` mục 6 siết trần cho phép của `src/cz.css` từ `≤ 3` xuống
**`=== 0`** (`cz-reader.css` vốn đã 0), giữ kèm hai kiểm tra bản build không mở đầu bằng ký tự lạ
và không còn chữ Việt thoát mã trong selector.

### 1.14. Sửa `tools/check_css.py` cho đúng tầm soi, rồi rà lại 12 lớp nó báo

Việc dọn ba chú thích hở đặt ra câu hỏi: *còn bao nhiêu luật chết kiểu đó mà không ai thấy?* Công
cụ duy nhất của kho trả lời việc này là `tools/check_css.py`, và nó đang soi quá hẹp — đúng như
mục 4.5 đã nghi. Ba lỗi tầm soi:

1. chỉ đọc **3 trang** (`index.html`, `truyen.html`, `admin.html`) + 4 script, bỏ sót
   `my-space.html`, `profile.html`, `chuyen-the.html`, `404.html`, `/boc-bai/`, `/couple/`,
   `/tac-gia/` và 9 script `cz-*.js`;
2. gộp chung CSS công khai với CSS bàn biên tập, nên lớp của `admin.css` bị đếm vào “chưa định
   nghĩa” của `cz.css` và ngược lại;
3. không bóc chú thích HTML, không đọc khối `<style>` nội tuyến của từng trang, và không lọc tên
   lớp hợp lệ — nên `class="brand"` nằm trong **lời bình** của `404.html` hay mảnh regex
   `class=Mso[^"]*` trong `admin-docx.js` cũng bị đếm là lớp đang dùng.

Đã viết lại thành **hai bảng**, mỗi bảng một cặp “tệp CSS ↔ những nơi nạp nó”, và một lớp chỉ bị
báo *thiếu định nghĩa* khi **không tệp CSS nào** của bảng đó có luật (kể cả `<style>` nội tuyến):

| Bảng | Trước | Sau |
| --- | --- | --- |
| CSS công khai (`cz.css` + `cz-reader.css`, 26 nơi nạp) | 185 lớp “thiếu định nghĩa” · 288 lớp “không ai dùng” | **12** · **110** |
| CSS bàn biên tập (`admin.css` + `<style>` của `admin.html`, 5 nơi nạp) | gộp chung vào bảng trên | **2** · **96** |

Rà tay cả 12 lớp công khai còn bị báo (chạy lại `python3 tools/check_css.py` ngày 2026-11-26 để
chốt danh sách): **không lớp nào là lỗi thật**, tất cả đều là móc JavaScript hoặc đã được luật
cha/con phủ:

| Lớp | Vì sao không phải lỗi |
| --- | --- |
| `pv` | nút chương trước trong `.rnav`; `.rnav button` căn trái sẵn, chỉ `.nx` cần lật phải (`cz-reader.css:373`, `:383`) |
| `si` | `<span class="si" data-ic="up">` bị `cz-story.js:19` thay bằng `<svg class="i">` lúc khởi động; `.sortbtn .i` đã định nghĩa |
| `cmt-sticker-img` | móc cho `cz-app.js:1815` bắt sự kiện; ảnh đã có `.cmt-sticker-card img` 64×64 (`cz.css:3233`) |
| `story-inline-image` | `admin-real.js` chèn vào HTML chương; ảnh trong chương đã có `.rtext img` (`cz.css:1462`, `:1464`) |
| `v2tiptap-prose` | khung soạn TipTap; kiểu chữ nằm ở `.v2tiphost .ProseMirror` / `.ProseMirror …` (`admin.css:694–702`) |
| `v3b`, `sched` | lớp biến thể gắn thêm trên `.w3feat` (hero trang chủ, `cz-home.js:630`, `:664`); `.w3feat` gánh toàn bộ kiểu |
| `space-view`, `space-public-summary`, `home-personal`, `dice-page-body` | móc bố cục/JS: `.space-view-enter` mới là lớp có luật, `space-public-summary` đi kèm `.space-note`, `home-personal` là hai `<section hidden>` bật/tắt theo đăng nhập, `dice-page-body` là lớp trên `<body>` của `/boc-bai/` |
| `mtip` | một đoạn `<p>` trong khung `.mb` (hướng dẫn cài app iOS), kế thừa kiểu chữ của khung |

Một phát hiện đáng kể hơn: **`cz-react.js` là tệp mồ côi**. `tools/build_site.mjs` vẫn ghi chú rằng
nó “chỉ nạp ở trang nào thật sự dùng (truyen.html + OG, index.html)” — ghi chú đó sai từ r89e/r90:
không trang nào nạp nó, `tests/t_react.js` khoá “trang đọc không tải `cz-react.js`”, và `sw.js` đã
bỏ nó khỏi `PRECACHE`. Đã sửa ghi chú trong `build_site.mjs` cho đúng thực tế (kèm lý do vẫn build:
giữ mã để bật lại khi cần), và loại `cz-react.js` khỏi tầm soi của `check_css.py` — nếu không, bảng
công khai sẽ vĩnh viễn báo thêm hàng chục lớp `.rx-`/`.pop-` “thiếu định nghĩa” cho một tính năng đã tháo,
đúng loại nhiễu khiến người ta bỏ qua cả bảng. **Chưa xoá** `src/cz-react.js` (30,1 kB nguồn ·
16,6 kB build): đó là quyết định của chủ trang, không phải lỗi.

`check_css.py` vẫn thoát **0** (chỉ nhắc việc, không chặn build) và không nằm trong `npm test`.

### 1.15. Khoá số đo trợ năng thành kiểm thử `tests/t_wcag_tokens.js` (mục 4.6)

Mọi con số ở mục 1 trước giờ chỉ nằm trong báo cáo: sửa một mã màu trong `:root` là chúng sai
ngầm mà không bài nào đỏ. Đã thêm **`tests/t_wcag_tokens.js`** (đăng ký vào dãy cố định của
`tests/run.js`, ngay sau `t_css_split.js`). Bài này **không hard-code tỉ số**: nó đọc token thẳng
từ `src/cz.css`, tự tính độ chói tương đối và tỉ số tương phản theo công thức WCAG, rồi so với
ngưỡng AA — nên đổi màu là số được đo lại ngay.

Cách đo bám sát trình duyệt, không đo “mã màu trên mã màu”:

- token có alpha (`--bd-ui` = `rgba(255,240,220,.42)`) được **phủ lên nền thật** trước khi đo, và
  đo trên cả ba nền đang dùng (`--bg`, `--surf`, `--surf2`) — đó là lý do ra dải 3,69–3,79:1;
- mép bậc hover `--bd-ui-hi` còn được đo **trên nền hover `--surf3`** (5,83:1), vì khi trỏ vào thì
  nền điều khiển đổi sang `--surf3` chứ không còn là `--bg`;
- hiểu cả **`color-mix(in srgb, …)`** theo CSS Color 5, nên cặp thật của `.pill.lock` (chữ 75%
  `--gold` + 25% `--txt` trên nền 16% `--gold` + 84% `--surf2`) đo được **6,01:1** — khớp con số
  5,98:1 đã ghi ở mục 1.3, trong khi đo token trần sẽ ra 7,78:1 và bỏ lọt cặp thật;
- giải chuỗi `var(--x)` nhiều cấp, bóc chú thích trước khi đếm ngoặc, và bỏ qua giá trị không phải
  màu đơn (gradient, `currentColor`) thay vì đoán.

Bảng kiểm (tất cả đang ĐẠT, số đo in ra trong kết quả để lần sau đối chiếu):

| Nhóm | Ngưỡng | Kết quả đo |
| --- | --- | --- |
| 9 cặp chữ trên `--bg` (`--txt`, `--mut`, `--dim`, `--acc`, `--err`, `--gold`, `--ok`, `--warn`, `--bad`) | ≥ 4.5:1 | 4,90 → 15,89:1 |
| 4 cặp mực tối `--on-acc` trên nền đặc (`--acc`, `--bad`, `--ok`, `--warn`) | ≥ 4.5:1 | 6,75 → 8,70:1 |
| 3 cặp chữ TRẮNG trên nền đậm (`--acc-deep`, `--bad-deep`, `--new-deep`) | ≥ 4.5:1 | 4,84 → 5,80:1 |
| 8 cặp không-chữ: `--bd-ui` trên 4 nền, `--bd-ui-hi` trên `--bg`/`--surf3`, `--ring`, `--acc` | ≥ 3:1 | 3,51 → 7,16:1 |
| 3 cặp token trang đọc `body[data-rd]` (`--rd-tx`, `--rd-mut`, `--rd-acc` trên `--rd-bg`) | ≥ 4.5:1 | 5,51 → 12,91:1 |
| `.pill.lock` dựng bằng `color-mix` (chữ / nền) | ≥ 4.5:1 | 6,01:1 |
| `@media (prefers-contrast: more)`: `--bd-ui` trên 3 nền, `--dim`/`--mut` trên `--bg`, và **phải cao hơn bản thường** | ≥ 3:1 / ≥ 6:1 | 6,35–6,91:1 · 7,05:1 / 9,61:1 |

Kèm ba chốt cấu trúc: 21 token bắt buộc phải có mặt trong `:root`; ba token ma `--fg`, `--mono`,
`--rd-dim` **không được quay lại** (kiểm cả khai báo lẫn mọi chỗ `var()`); `--fs-min` ≥ 10px và
`--fs-kick` ≥ `--fs-min`; bản build `cz.css` ở thư mục gốc phải còn đủ token (build không làm rơi);
`--rd-bg` không được khai báo lần hai trong `cz-reader.css`; và khối
`@media (forced-colors: active)` phải tồn tại.

### 1.16. 2.5.7 Dragging Movements — rà hết kho kéo-thả, sửa một chỗ thiếu lối không-kéo

SC 2.5.7 (AA, mới ở WCAG 2.2) đòi: *mọi chức năng dùng thao tác kéo phải làm được bằng một con
trỏ mà không cần kéo*, trừ khi kéo là thiết yếu hoặc do user agent quyết định. Rà toàn kho
(`dragstart` / `dragover` / `dragleave` / `draggable` / `dropzone`) thì chỉ có **hai** chỗ dính, và
hai nghi ngờ ghi ở mục 4.3 cũ đều không có thật:

| Chỗ kéo | Lối không-kéo trước khi sửa | Kết luận |
| --- | --- | --- |
| Hộp cắt ảnh đại diện `src/cz-auth.js` (`CZ_AUTH.cropAvatar`, My Space và luồng đăng nhập dùng chung) | thu phóng: thanh trượt `range` + nút −/+ ✓ · **dời ảnh: chỉ có kéo** ✗ (nút “Căn giữa” chỉ trả về tâm, không căn tuỳ ý được) | **TRƯỢT 2.5.7 → đã sửa** |
| Ô thả ảnh đại diện `src/cz-space.js` (`#avatarEditor`) | `input type=file #avatarFile` thật + bấm vào ảnh là mở trình chọn tệp; chú thích viết “Bấm vào ảnh hoặc kéo tệp vào đây” | ĐẠT — kéo-thả tệp chỉ là lối phụ |
| Sắp xếp kệ / đổi thứ tự banner trong bàn biên tập | — | **không tồn tại**: `admin-real.js` và `mockup/ssochuz-admin-mockup.html` có **0** chỗ kéo-thả; thứ tự slide/lịch sử trong Homepage CMS sửa bằng ô nhập và nút, không kéo |

Cách sửa hộp cắt — thêm **lối phím**, không đổi bố cục (sandbox không có trình duyệt nên ưu tiên
phương án không đụng pixel nào):

- khung cắt nhận focus: `tabindex="0"` + `role="group"` + `aria-label` kể ra lối phím +
  `aria-describedby="czCropHint"`; vì `src/cz.css:205` đã có
  `:focus-visible { outline: 2px solid var(--ring) }` toàn cục nên vòng focus có sẵn, đạt luôn
  2.4.7 mà không cần CSS mới;
- `keydown` trên khung: **mũi tên** dời 8px, **giữ Shift** dời 32px (căn mép nhanh), **`+`/`−`** thu
  phóng quanh tâm khung, **`0`/`Home`** căn giữa; mọi nhánh đều qua `clampPos()` + `apply()` nên
  ảnh không trôi ra ngoài vòng tròn, và `preventDefault()` để trang không cuộn theo mũi tên;
- `pointerdown` vốn gọi `e.preventDefault()` (chặn focus khi bấm) nên nay tự
  `stage.focus({ preventScroll: true })` — vừa kéo xong là gõ phím ăn ngay, hai lối nối nhau;
- đoạn gợi ý trong hộp thoại viết thêm lối phím (Shift, `+`/`−` bọc trong `kbd` đã có kiểu ở
  `src/cz.css:203`): lối không-kéo mà người dùng không biết thì coi như chưa có;
- thanh trượt vẫn đồng bộ hai chiều (`zoomIn.value = String(st.z)` trong `apply()`) nên zoom bằng
  phím/kéo đều hiện đúng trên thanh.

`cz-auth.js` sau khi thêm lối phím: **47,5 kB nguồn → 22,0 kB build** (63% trần 35 kB), không đổi
hành vi kéo/chụm/lăn chuột sẵn có và không thêm CSS.

**Khoá lại bằng `tests/t_drag_free.js`** (đã đăng ký vào `tests/run.js`, ngay sau
`t_wcag_tokens.js`): 9 nhóm kiểm — khung cắt focus được và có nhãn, handler phím đủ 4 hướng + Shift
+ `clampPos`/`apply` + `preventDefault`, thanh trượt và cặp nút −/+ còn nguyên, gợi ý có nhắc
“phím mũi tên”, `pointerdown` tự focus, My Space còn `input type=file` và lối bấm-để-chọn, hộp cắt
chỉ một bản dùng chung, **bàn biên tập 0 chỗ kéo-thả** (ai thêm kéo-thả vào admin là bài này đỏ,
buộc phải nghĩ tới 2.5.7 trước), và bản build ở thư mục gốc theo kịp `src/`.

---

### 1.17. Gọn chữ: tiêu đề tab và 20 dòng giao diện dài dòng (làm cùng ngày)

Chủ site phản hồi rằng nhiều dòng trên trang **dài, khó hiểu và nghe như máy viết**. Đây không phải
vấn đề thẩm mỹ: chữ dài chiếm chỗ của chính nội dung, và Nielsen #1 (khớp giữa hệ thống và thế giới
thực) đòi nhãn ngắn đúng việc thay vì mô tả cả quy trình. WCAG cũng có lợi gián tiếp — dòng ngắn
thì dễ quét khi phóng to (1.4.4 Reflow không phá vỡ trật tự đọc).

**Cách làm: đo trước khi sửa, và tôn trọng khoá kiểm thử.** Quét toàn bộ `src/cz-*.js` + 9 trang
công khai lấy mọi chuỗi tiếng Việt ≥55 kí tự (bỏ chú thích), đối chiếu từng chuỗi với `tests/` để
biết chuỗi nào đang bị **khoá nguyên văn**. Kết quả: **112 chuỗi dài, trong đó 99 chuỗi bị kiểm thử
khóa** — tức chỉ ~13 chuỗi được viết lại thoải mái. Đợt này sửa **20 chuỗi** (gồm cả nhóm tiêu đề
tab, vốn nằm ở tệp công cụ sinh chứ không phải ở `src/`), tổng **1.906 → 1.226 kí tự (gọn 36%)**.
Nhóm 99 chuỗi khoá nguyên văn **chưa đụng tới** — sửa chúng phải đổi cả bài kiểm thử trong cùng một
lần, nên tách thành việc riêng cho khỏi lẫn với đợt trợ năng.

**Tiêu đề tab** — ba tiêu đề sai bản chất hoặc thừa:

| Trang | Trước | Sau | Vì sao |
|---|---|---|---|
| `truyen.html` | `Đang tải… · ssochuz library` | `Truyện · ssochuz library` | Tiêu đề là **trạng thái tải**, không phải tên trang. Tab mở sẵn hiện “Đang tải…” vĩnh viễn nếu JS lỗi. `build_og.mjs` sinh tiêu đề OG bằng cách thế đúng chuỗi này (`TITLE_OLD`) nên đã sửa cả hai bên cùng lúc. |
| `boc-bai/index.html` | `Bốc bài · Hôm nay đọc gì? · ssochuz library` | `Hôm nay đọc gì? · ssochuz library` | Hai nhãn cho một trang. Giữ đúng câu hỏi trên `<h1>`. |
| `admin.html` (sinh bởi `tools/build_admin_html.mjs:90`) | `ssochuz library · Quản trị · Cloudflare KV` | `Quản trị · ssochuz library` | “Cloudflare KV” là chi tiết hạ tầng, không phải tên trang; và đảo lại cho đúng thứ tự các trang khác (tên trang trước, thương hiệu sau). |

Sửa `admin.html` trực tiếp là vô ích vì tệp đó **được sinh**; đã sửa ở máy sinh. Ba chuỗi “Quản trị”
trong `tools/admin_prod_replacements.json` vẫn khớp (máy sinh sẽ ném lỗi nếu mất literal nào) — đã
chạy `npm run build` để xác nhận.

**Chữ trong trang** — chọn lọc những dòng dài nhất mà kiểm thử không khoá:

| Chỗ | Trước → Sau | Gọn |
|---|---|---|
| `my-space.html` tiêu đề khối | “Tủ sách của bạn — truyện đang theo, bình luận, hồ sơ đọc và mọi thứ bạn lưu ở ssochuz” → **“Tủ sách của bạn”** | 85→15 (−82%) |
| `my-space.html` dòng đăng nhập | “…dữ liệu nằm trong trình duyệt này, có thể mất khi xoá bộ nhớ đệm” → **“…dữ liệu chỉ nằm trong trình duyệt này”** | −33% |
| `cz-auth.js` phiên Google | “Ảnh đại diện tải từ Google về; sau khi cắt sẽ lưu thành tệp riêng của hồ sơ — không gửi gì lên máy chủ.” → **“Ảnh sẽ được cắt rồi lưu vào hồ sơ.”** | 131→62 (−53%) |
| `cz-auth.js` khối cảnh báo trong hộp đăng nhập | Câu dẫn 162 kí tự **có chèn cả đường dẫn tệp `docs/reports/HUONG-DAN-DANG-NHAP-BINH-LUAN.md`** ra giao diện → bỏ đường dẫn, mở bằng điều người đọc cần biết: **“Bạn vẫn bình luận được bằng tên của mình”** | 162→91 (−44%) |
| `cz-auth.js` gợi ý hộp cắt ảnh | “Kéo thả hoặc dùng phím mũi tên (Shift để dời nhanh) · + − thu phóng · 0 căn giữa · Enter để lưu” → bỏ chữ thừa, giữ nguyên đủ 4 phím (đã thêm ở §1.16) | −14% |
| `cz-story.js` chặn chấm sao | “Bạn chưa đăng nhập, nên số sao chỉ hiện trên máy này. Đăng nhập để sao được lưu vào hồ sơ và giữ khi đổi thiết bị.” → **“Chưa đăng nhập — số sao chỉ hiện trên máy này. Đăng nhập để lưu vào hồ sơ.”** | 114→74 (−35%) |
| `cz-story.js` toast thích chương | “1 người thích chương này” → **“1 phiếu”** — khớp đúng chữ đang dùng ở dòng 654 cùng tệp (trước đó hai chỗ gọi cùng một thứ bằng hai tên) | −49% |
| `cz-space.js` gợi ý tên hồ sơ | Hai câu gộp một ý → một câu | 104→84 (−19%) |
| `404.html` đoạn dẫn | “Có thể đường dẫn đã đổi, hoặc bộ truyện đã được đặt lại tên. Nội dung bạn tìm có thể vẫn còn trong thư viện — thử một trong ba lối dưới đây nhé.” → bỏ “nhé”, bỏ lặp “có thể”, đổi “được đặt lại tên” → “đổi tên” | 144→126 (−12%) |
| mockup admin: mô tả sạp báo | 171→104 (−39%) — bỏ câu cuối lặp lại điều nhãn đã tự nói |
| mockup admin: mô tả Flush | 167→100 (−40%) — bỏ phần giải thích “Đếm lại” làm gì (đã có ở tab Kiểm tra dữ liệu) |
| mockup admin: khôi phục từ tệp | 193→151 (−22%) — đưa hành động bắt buộc (gõ `KHÔI PHỤC`) lên đầu câu |
| mockup admin: nhãn NAV | “Đăng nhập / nối Worker” → **“Đăng nhập”** (−59%) — “/ nối Worker” là hai lối cho một việc |

**Nguyên tắc đã theo** (ghi lại để các đợt sau nhất quán, khỏi mỗi người một kiểu):
1. Một điều khiển = một nhãn. Không viết “A / B” khi cả hai dẫn tới cùng một việc.
2. Không đưa **đường dẫn tệp**, tên hạ tầng (KV, Cloudflare, Supabase) hay tên hàm ra chữ người dùng đọc.
3. Câu xác nhận/hướng dẫn: **hành động bắt buộc đi trước**, giải thích đi sau.
4. Cùng một đại lượng thì cùng một từ (“phiếu”, không chỗ gọi “người thích”).
5. Bỏ từ đệm (“nhé”, “vốn dĩ”, “mọi thứ bạn…”), bỏ mệnh đề lặp lại điều nhãn đã nói.

**Không đổi:** các chuỗi bị `tests/` khoá nguyên văn (gợi ý bình luận/báo lỗi, toast phím tắt
`← → chuyển chương · Space xuống trang · B đánh dấu…`, xác nhận `Xoá lịch sử và tiến độ đọc trên
thiết bị này?…`, nhãn `Thông tin truyện` mà `t_hero.js:211/225/227` cố định, placeholder ô tìm
chương…) — ghi vào mục 4 để làm riêng.

---

### 1.18. Menu khai báo `role="menu"` mà không có phím, và 8 ô nhập chỉ có placeholder

Hai lỗi này **`npm run audit:a11y` không bắt được** (24 màn, 0 violation cả trước lẫn sau), nên phải
tìm bằng cách đọc mã. Lý do axe-core im lặng đáng ghi lại vì nó giải thích vì sao báo cáo “0 lỗi”
không có nghĩa là đạt:

- axe kiểm “điều khiển có tên truy cập không”. Mà **placeholder vẫn được trình duyệt dùng làm tên
  dự phòng**, và `<label>` bọc ngoài — **dù bên trong không có chữ nào** — vẫn được tính là có label.
  Hai ô tìm chương ở `truyen.html` đúng vào trường hợp sau: `<label class="search"><span data-ic="search">…</span><input id="chapQ"></label>`
  ⇒ axe xanh, còn trình đọc màn hình thì chỉ đọc được chuỗi placeholder.
- axe **không kiểm hợp đồng hành vi** của `role="menu"`. Khai `role="menu"` là hứa với trình đọc màn
  hình “đây là menu, dùng ↑/↓ để đi”; hứa mà không hiện thực thì **tệ hơn không khai báo**.

**A. Tám điều khiển không có tên truy cập thật (4.1.2 Name, Role, Value · 3.3.2 Labels or Instructions).**
Quét bằng script (bóc chú thích, loại dương tính giả: `<select>` nằm **trong chú thích** ở
`cz-home.js:807` và `index.html:167`; và `cz-space.js:446` có `<label>` bọc kèm chữ thật trong `<span>`):

| Chỗ | Điều khiển | Đã thêm |
|---|---|---|
| `cz-app.js:2757` | ô tên khách trong form **trả lời** | `aria-label="Tên của bạn (không bắt buộc)"` |
| `cz-app.js:2758` | ô viết trả lời | `aria-label="Viết câu trả lời cho <tên>"` — nói rõ trả lời **ai** |
| `cz-app.js:2847` | ô tên khách trong form **bình luận** | `aria-label="Tên của bạn (không bắt buộc)"` |
| `cz-app.js:2848` + `:2860` | ô viết bình luận (bản khách + bản đã đăng nhập) | `aria-label="Nội dung bình luận"` |
| `cz-story.js:1665` | `#rpText` trong hộp **Báo lỗi chữ** | `aria-label="Nội dung báo lỗi"` (label kế bên là `for="rpImage"` — nó gắn cho ô **tệp ảnh**, không phải ô chữ) |
| `truyen.html:38` | `#chapQ` tìm chương | `aria-label="Tìm số chương hoặc tên chương"` |
| `truyen.html:106` | `#tocQ` tìm trong Mục lục | `aria-label="Tìm chương"` |

**Giữ nguyên placeholder** ở mọi ô: nó là chỗ nêu ví dụ và chỉ dẫn (“không bắt buộc”, “tối đa 2000 ký
tự”), tức vẫn là 3.3.2; `aria-label` chỉ thay phần **tên**. Chuỗi `Tên của bạn (không bắt buộc)` có
bài kiểm thử khác đang khoá nên càng không được đụng.

**B. Bộ phím theo ARIA APG Menu Button cho `#czAuthMenu` và `#czNotifMenu`.**
Cả hai đều `role="menu"` + con `role="menuitem"`, nhưng trước nay chỉ có Esc và bấm-ngoài-để-đóng:
mở xong **focus vẫn nằm ở nút** (người dùng phím bấm Enter rồi không vào được menu, phải Tab mò),
↑/↓ không làm gì, Esc đóng mà **không trả focus về nút mở**. Đã thêm một handler `keydown` chung ở
`cz-app.js` (ngay trước `paintNotif`) hiện thực đủ bộ APG:

| Phím | Hành vi |
|---|---|
| mở menu | focus vào **mục đầu tiên** |
| `↓` / `↑` | đi từng mục, **vòng quanh** hai đầu; `↓` có `preventDefault` để trang không cuộn theo |
| `Home` / `End` | về mục đầu / mục cuối |
| `Esc` | đóng **và trả focus về nút mở** |
| `Tab` | đóng menu rồi **để Tab đi tiếp** (không `preventDefault` — nếu giữ thì người dùng phím kẹt trong menu) |

Hai chi tiết dễ sai, đã xử lý:

1. **Chuồng `role`**: `paintNotif()` tự đổi `#czNotifMenu` sang `role="status"` khi đang tải hoặc khi
   rỗng. Lúc đó nó là **live region chứ không phải menu** — dời focus vào live region là sai. Nên
   `menuItemsOf()` trả về rỗng nếu `role !== 'menu'`, và phím không làm gì.
2. **Dời focus bù**: vì lúc bấm mở thì danh sách chuông chưa sẵn (role còn là `status`), focus buộc
   phải ở lại nút; khi `paintNotif()` vẽ xong và role thành `menu` thật, nếu **focus vẫn đang ở nút
   mở** thì mới dời vào. Điều kiện `d.activeElement === btn` là để không cướp focus khi
   `refreshNotifications()` chạy nền theo chu kỳ.

Cùng lúc **gỡ hai handler Esc cũ** (`if (e.key === 'Escape') closeMenu()` và `… closeNotif()`). Chúng
không chỉ thừa: vì **đăng ký trước** nên chạy trước, đóng menu xong thì handler mới không còn thấy
menu nào đang mở ⇒ mất luôn việc trả focus. Bài khoá có kiểm riêng điều này.

**Chi phí dung lượng:** `cz-app.js` 107,7 → **109,0 kB** (87% trần 125 kB). Không thêm CSS —
`.amenu`/`.nmenu` đã có sẵn kiểu, chỉ thêm hành vi.

**Khoá lại bằng `tests/t_menu_keys.js`** (đã đăng ký vào `tests/run.js`, sau `t_drag_free.js`): mở
trang chủ với phiên đăng nhập giả trong `localStorage`, bấm nút thật rồi phát `KeyboardEvent` trên
`document`, đối chiếu `document.activeElement` sau mỗi phím với **đúng phần tử** (không so chuỗi —
so phần tử nên đổi nhãn menu cũng không đỏ oan). Khoá: 4 mục của người đọc thường, vòng ↑/↓ cả hai
chiều, `Home`/`End`, `defaultPrevented` của `↓` và của `Tab`, Esc đóng + hạ `aria-expanded` + trả
focus, hai handler Esc cũ không được quay lại, chuồng `role !== 'menu'`, đoạn dời focus bù, và 8
`aria-label` (riêng ô bình luận kiểm trên **DOM thật** của `truyen.html` sau khi bấm mở form, không
chỉ grep chuỗi).

**Đã kiểm đột biến** hai lần để chắc bài này cắn được: bỏ `openHdrMenu('czAuthMenu')` → đỏ **7 lỗi**;
bỏ `btn.focus()` trong nhánh Esc → đỏ **đúng 1 lỗi** “Esc không trả focus về nút mở”. Sau đó hoàn
nguyên `src/cz-app.js` và build lại.

⚠ Sửa `truyen.html` thì **phải chạy lại `npm run og`**: 67 trang `truyen/<slug>/index.html` nhúng thân
trang đó, và `tools/check_og.mjs` so từng trang với `truyen.html`. Đợt này đã quên một lần — suite đỏ
đúng 67 lỗi “thẻ chia sẻ lệch registry”, đã chạy lại `npm run og` và `check_og` về `errors: []`.

---

### 1.19. 3.3.7 Redundant Entry + 3.3.8 Accessible Authentication — rà luồng đăng nhập (mục 4.4)

Hai tiêu chí mới của WCAG 2.2, trước nay chưa rà. Kết luận: **3.3.8 đạt ngay từ đầu** (và đạt một
cách đáng kể — không có mật khẩu để mà quên), **3.3.7 hở một chỗ cho khách chưa đăng nhập**.

**3.3.8 Accessible Authentication — ĐẠT, không phải sửa luồng đăng nhập.**
Tiêu chí này cấm quy trình xác thực dựa vào *bài kiểm tra nhận thức* (nhớ mật khẩu, chép lại chuỗi,
giải đố) trừ khi có lối khác không đòi hỏi vậy. Rã luồng trong `src/cz-auth.js`:

| Bằng chứng | Kết quả |
|---|---|
| `grep 'type="password"' src/cz-auth.js` | **0 kết quả** — cả kho đăng nhập không có ô mật khẩu nào |
| Hai lối vào (`loginSupabase`, dòng 654) | `signInWithOtp` (**magic link** — bấm link trong email, không phải chép mã) và `signInWithOAuth` (Google) |
| `grep 'Nhập mã\|mã xác\|verifyOtp.*input'` | **không có UI nhập mã OTP** — `verifyOtp` chỉ chạy khi link email quay về dạng `?token_hash=…&type=magiclink` (dòng 565), tức là bấm link chứ không gõ |
| `grep "onpaste\|'paste'" src/*.js` | **0 kết quả** — không chỗ nào chặn dán |
| `#czMail` (dòng 778) | `type="email"` + `autocomplete="email"` — trình quản lý mật khẩu và autofill làm việc được |

Nghĩa là người hay quên, người khó đọc, người run tay đều không phải vượt qua bài kiểm tra trí nhớ
nào để vào được tài khoản. Đây là thiết kế đúng sẵn, không phải do đợt này sửa.

**Cổng mật mã của truyện khoá — thêm nút hiện/ẩn (vượt yêu cầu, nhưng có căn cứ).**
`#unlockPw` (`cz-story.js:2143`) là `type="password"` + `autocomplete="off"`. Đây là cổng **nội dung**
(mật mã do chủ web phát cho từng bộ), không phải xác thực tài khoản, nên 3.3.8 không áp thẳng; và
dán thì không bị chặn nên vẫn có cơ chế hỗ trợ. Nhưng đúng cái khó của “bài kiểm tra nhận thức” thì
còn nguyên: **chữ đang gõ bị che kín**, sai một ký tự cũng không biết sai ở đâu, còn thông báo lỗi
chỉ nói “kiểm tra lại mật mã”. Đã thêm nút **Hiện / Ẩn** trong `.lg-row`:

- đổi `type` giữa `password` và `text`;
- trạng thái nằm ở **`aria-pressed`** chứ không chỉ ở nhãn chữ, nên trình đọc màn hình rao đúng
  “nút bật/tắt, đang bật”;
- sau khi bấm thì **trả focus về ô nhập** để gõ tiếp khỏi phải Tab tìm lại;
- dùng `.btn ghost` sẵn có nên kế thừa luôn sàn vùng bấm ≥44px khi chạm (2.5.8), không thêm CSS.

Giữ nguyên `autocomplete="off"`: mật mã này là **bí mật dùng chung** của một bộ truyện, không phải
thông tin đăng nhập của riêng ai — mời trình quản lý mật khẩu lưu nó (`current-password`) là sai ngữ
nghĩa và có thể làm trình duyệt đề xuất lưu nhầm.

**3.3.7 Redundant Entry — hở một chỗ, đã sửa.**
Tiêu chí: thông tin người dùng **đã nhập rồi** mà bắt nhập lại thì phải tự điền sẵn hoặc cho chọn.
Rã `displayProfile()` (`cz-space.js:68`):

```
name = (đã lưu && tên máy chủ) || tên từ phiên đăng nhập || tên máy chủ || 'My Space'
```

- Người **đã đăng nhập**: tên Google/Supabase điền sẵn ô “Tên hiển thị” ⇒ đạt.
- Hộp **Báo lỗi chữ** (`cz-story.js:1661`) tự điền sẵn tên bộ, chương và liên kết ⇒ đạt, và là ví dụ
  tốt của 3.3.7.
- **Khách chưa đăng nhập: HỞ.** Người này vừa gõ tên mình trong khung bình luận (ghi vào khoá
  `ssochuz-cmtname`, `cz-app.js:3082`), sang My Space vẫn thấy ô “Tên hiển thị” **trống** và phải gõ
  lại đúng cái tên đó. Đã thêm `guest` làm mốc dự phòng **cuối cùng** trước `'My Space'`:

```
name = (đã lưu && tên máy chủ) || tên phiên || tên máy chủ || guest || 'My Space'
```

Thứ tự ưu tiên cũ **giữ nguyên từng bậc** — hồ sơ đã lưu vẫn thắng, tên phiên vẫn đứng trên tên
khách, và `'My Space'` vẫn là mốc cuối để `profileForm()` biết mà để trống ô (dòng 254 so đúng chuỗi
này). Chỉ chèn thêm một bậc ở cuối nên không đổi hành vi của ai đã có hồ sơ. Đọc thẳng
`localStorage` thay vì export `guestName()` qua `CZ`: hàm đó nằm trong scope lồng của module bình
luận nên không với tới `w.CZ = {…}` ở dòng 3342, mà `cz-space.js` vốn đã đọc/ghi khoá `ssochuz-*`
trực tiếp (dòng 661, 670) nên cách này nhất quán với tệp.

**Chi phí:** `cz-story.js` 70,6 → **71,0 kB** (79% trần 90 kB) · `cz-space.js` 26,4 → **26,5 kB**
(63% trần 42 kB). Không thêm CSS.

---

### 1.20. `prefers-reduced-motion` triệt duration nhưng quên DELAY — nội dung vô hình tới 250ms

Phát hiện này ra từ chính việc đối chiếu uiverse (mục 4.A): tôi loại các nút/loader của họ với lý do
“vướng 2.3.3 Animation from Interactions”, nên phải kiểm xem **kho này** đã làm đúng điều đó chưa.
Kết quả: luật giảm chuyển động toàn cục ở `src/cz.css:229` **đã có và đúng về ý tưởng** (`*` +
`!important`, đặt ở đầu tệp “để không nơi nào quên”), nhưng chỉ triệt ba thuộc tính:

```
animation-duration: .001ms · animation-iteration-count: 1 · transition-duration: .001ms
```

**Thiếu `animation-delay`.** Mà các hiệu ứng vào-so-le của kho này đặt delay khá dài:

| Chỗ | Delay |
|---|---|
| `.hero .slide.on .hb-info > *` (`cz.css:776–780`) | 40 / 110 / 180 / **250ms** |
| `.amenu.on > *` — menu tài khoản (`cz.css:1959–1962`) | 40 / 70 / **100ms** |

Vì các hiệu ứng này dùng fill-mode `both`, **trong khoảng hoãn phần tử ở nguyên trạng thái `from`** —
mà `from` của `hbRise`/`hdrMenuRow` là `opacity: 0`. Nên khi bật giảm chuyển động, nội dung không
“hiện ngay” như luật hứa: nó **vô hình 40–250ms rồi mới hiện**. Rút `duration` về `.001ms` chỉ làm
cái khoảng vô hình đó thành đoạn nhấp nháy trắng thay vì mất hẳn.

Riêng menu tài khoản thì chỗ này còn chạm vào việc vừa làm ở mục 1.18: mở menu là focus được dời
thẳng vào mục đầu, mà mục đầu lại đang vô hình 40ms — focus rơi vào phần tử chưa thấy được.

**Đã sửa:** thêm `animation-delay: 0ms !important` và `transition-delay: 0ms !important` vào đúng luật
toàn cục đó. Không thêm selector mới, và phần giải thích được viết **vào bên trong chú thích đã có**
ngay trên luật ấy chứ không mở chú thích mới — nên số cân bằng mà `t_css_split.js` §6 khoá vẫn là
**394 mở / 394 đóng** (đã đếm lại sau khi sửa).
Không tăng dung lượng đáng kể: `cz.css` 168,8 → **168,9 kB** (87% trần 195 kB).

Đã kiểm lại 9 bài soi `cz.css` bằng chữ: `t_css_split`, `t_wcag_tokens`, `t_mobile`, `t_hero`,
`t_space_hero`, `t_new_rail`, `t_v16`, `t_quiet_home`, `t_home` — tất cả đạt.

---

### 1.21. Bốn nhóm lỗi nữa tìm thấy khi đọc mã — cả bốn đều lọt qua axe-core

Đợt này đổi cách làm so với mục 4.A: **đọc kho trước để tìm lỗi thật, rồi mới lấy tài liệu làm căn
cứ** — thay vì mô tả thứ người khác làm rồi suy ra kho đang thiếu. Cả bốn nhóm dưới đây
`npm run audit:a11y` đều **xanh** (0 violation), vì axe kiểm sự có mặt của thuộc tính chứ không kiểm
lời hứa mà thuộc tính đó tạo ra.

**A. APG Dialog (Modal) — 8 hộp thoại khai `aria-modal="true"` mà không giữ lời hứa.**
Mọi hộp thoại của kho đi qua `CZ.modal()` (`cz-app.js`): Xác nhận, Đăng nhập, Cắt ảnh đại diện, Báo
lỗi chữ, Bật thông báo, Cài app, Tất cả reaction, Nội dung 18+. `.box` khai
`role="dialog" aria-modal="true"` — nhưng:

| Thiếu | Hậu quả | Tiêu chí |
|---|---|---|
| `aria-labelledby` | Trình đọc màn hình rao **“hộp thoại” trống không**, dù tiêu đề nằm sẵn trong `.mh h4` của cả 8 hộp | 4.1.2 |
| Bẫy focus | Tab đi **tuột ra trang phía sau** — trong khi `aria-modal="true"` vừa hứa với công nghệ trợ giúp rằng phía sau bất hoạt. APG cảnh báo đúng trường hợp này: “đánh dấu modal mà không cư xử như modal thì người dùng những công nghệ đó chịu hậu quả nặng” | 2.4.3 |

Hộp thoại **đã làm đúng sẵn** (khoá lại để khỏi thụt lùi): Esc đóng, `m._back` trả focus về nút mở,
đưa focus vào ô đầu tiên khi mở, có `opt.shake` tôn trọng `reduce`.

Cách sửa: nối **tự động** trong `modal()` — tìm tiêu đề đầu tiên trong `.box`, đặt `id = m.id + '-title'`
rồi trỏ `aria-labelledby` vào đó. Làm ở hàm dựng nên **một chỗ sửa phủ cả 8 hộp**, và hộp thoại thêm
về sau tự có tên. Bẫy Tab nghe `keydown` ở **`document` chứ không phải ở `m`** — chi tiết này chính
bài kiểm thử mới bắt được (xem dưới).

**B. 1.3.5 Identify Input Purpose (AA) — ô tên khách thiếu `autocomplete`.**
Ô `.cmt-name` trong khung bình luận thu thập **tên của chính người dùng** mà không mang token nào,
trong khi `#profileName` đã có `nickname` và `#czMail` đã có `email`. Đã thêm
`autocomplete="nickname"` cho cả hai chỗ (form bình luận + form trả lời) — chọn `nickname` chứ không
phải `name` cho khớp với `#profileName` và đúng bản chất: đây là bút danh để bình luận.
**Cố ý KHÔNG thêm** vào ô nội dung bình luận: theo 1.3.5 thì ô tìm kiếm và ô nội dung phản hồi được
**miễn**, và nhét token vào đó là sai ngữ nghĩa. Bài kiểm thử khoá cả hai vế để không ai “sửa” nhầm.

**C. 3.3.1 Error Identification (A) — lỗi không gắn với ô sinh ra lỗi.**
`#profileMessage` vốn đã là live region (`role="status"`) nên câu lỗi **được đọc lên** — nhưng khi
người dùng trình đọc màn hình quay lại ô nhập thì không nghe thấy gì về lỗi đó. Đã nối hai đầu:
`aria-describedby="profileMessage"` khai tĩnh trong `my-space.html` cho `#profileName` và `#profileBio`,
còn `aria-invalid="true"` thì đặt lúc báo lỗi tên trống và **gỡ ngay khi gõ lại** (đừng để cờ sai dính
mãi trên một ô đã sửa).

**D. Phân trang chỉ nói bằng màu/lớp CSS.**
`#pager` vẽ `.pg.on` cho trang hiện hành và `.pg.off` cho nút đã tới biên — mắt thấy, trình đọc màn
hình thì không: nó rao một dãy nút số giống hệt nhau, không biết đang ở trang nào. Đáng chú ý vì
**sidebar của chính trang này đã dùng `aria-current="page"` đúng chuẩn** (`cz-app.js:2129`, `:2520`)
nên đây là chỗ không nhất quán chứ không phải thiếu hiểu biết chung. Đã thêm:

- `aria-current="page"` trên đúng một nút trang hiện hành;
- `aria-disabled="true"` trên các nút `.off`. **Dùng `aria-disabled` chứ không phải `disabled` thật**:
  hàm xử lý vốn đã chặn sẵn (`p < 1 || p > total`) nên hành vi không đổi, còn người dùng phím vẫn
  đọc được nút đó tồn tại và vì sao không bấm được — `disabled` thật thì ném nó khỏi vòng Tab luôn;
- `role="navigation"` + `aria-label="Trang thư viện"` cho `#pager`, nhưng **chỉ khi thật sự có phân
  trang** (`total > 1`): để landmark trên một khối rỗng là thêm nhiễu cho người điều hướng bằng
  landmark (2.4.1 Bypass Blocks).

**Một lỗi thật mà chính bài kiểm thử mới bắt được khi viết:** phiên bản đầu của bẫy Tab gắn
`keydown` lên **`m`** (phần tử hộp thoại). Nghe hợp lý, và nó chạy đúng khi focus đang ở trong hộp —
nhưng **nếu focus đã lọt ra ngoài** thì sự kiện keydown không đi *qua* `m` (bubbling đi lên từ target,
mà `m` không phải tổ tiên của target), nên đúng trường hợp cần cứu nhất lại không bắt được. Đã chuyển
sang nghe ở `document` và gác bằng `m.classList.contains('on')` — nhất quán với handler Esc sẵn có.

**Chi phí:** `cz-app.js` 109,0 → **109,9 kB** (88% trần 125 kB) · `cz-home.js` 30,8 → **31,1 kB**
(**89% trần 35 kB** — mục 4.2 vốn đã ghi là nên tách khi cần thêm tính năng, nay càng gần ngưỡng) ·
`cz-space.js` 26,5 → **26,7 kB** (64% trần 42 kB). Không thêm CSS.

**Khoá lại bằng `tests/t_dialog_apg.js`** (đã đăng ký vào `tests/run.js`, sau `t_menu_keys.js`): mở hộp
thoại thử qua `CZ.modal` rồi phát `KeyboardEvent` thật, đối chiếu `document.activeElement` với **đúng
phần tử**; kiểm `aria-labelledby` trỏ tới id **có tồn tại**, nằm **trong** hộp, và **đúng chữ** tiêu đề;
kiểm cả hộp `CZ.confirm` thật (hộp hiện trước mọi thao tác XOÁ); kiểm Tab ở cuối vòng về đầu,
Shift+Tab ở đầu vòng về cuối, **Tab giữa danh sách thì KHÔNG được chặn**, focus ngoài hộp thì kéo về;
kiểm phân trang trên DOM thật của trang chủ (đúng 1 `aria-current`, mọi `.off` có `aria-disabled`,
không nút nào `disabled` thật); kiểm 1.3.5 trên DOM thật của `truyen.html` (phải bấm mở form bình luận
trước); kiểm 3.3.1 bằng **phiên đăng nhập giả** vì với khách `#profileFields` bị `disabled` nên không
submit được.

**Đã kiểm đột biến:** bỏ `openHdrMenu` (mục 1.18) → đỏ 7 lỗi; bỏ `btn.focus()` nhánh Esc → đỏ 1 lỗi;
tạo `id` cho tiêu đề mà **không** nối `aria-labelledby` → đỏ **5 lỗi**. Một lần đột biến sai
(thay cả câu `if` bằng chú thích) để lại `else` mồ côi khiến build fail — ghi lại để lần sau đột biến
phải giữ cú pháp hợp lệ, không thì tưởng bài test đỏ mà hoá ra build chưa chạy.

---

### 1.22. Tham khảo thư viện UI/UX mã nguồn mở — hoá ra thứ thiếu không phải hiệu ứng mà là **parity bàn phím** và **phản hồi tiến trình**

**Đặt vấn đề.** Yêu cầu là tham khảo các thư viện phần tử UI/UX mã nguồn mở rồi cải thiện giao diện **kèm chuyển động**. Chọn Open Props (MIT) và animate.css (MIT); hover.css bị loại vì `license: None`. Trước khi viết bất cứ luật nào, quét lại toàn bộ những gì repo **đã có**, vì phần lớn từ vựng của hai thư viện kia trùng với những thứ đã làm từ các vòng trước:

| Hai thư viện gợi ý | Repo đã có sẵn | Kết luận |
|---|---|---|
| `--ease-*`, `--ease-spring-*`, `--ease-bounce-*` | `cz.css:166–172` đã có `--ease-out/-close/-soft/-spring` + `--t-fast/--t/--t-mid/--t-slow` | đủ, không thêm |
| `fadeIn*`, `zoomIn*`, `slideIn*`, `pulse`, `bounce`, `spin`, `shake` | 36 `@keyframes` sẵn (`paneIn`, `chapIn`, `popIn`, `cardIn`, `shake`, `spin`, `shimmer`, `armedpulse`…) | đủ, không thêm |
| `press`/`grow`/`shrink` cho nút | `.btn:active` (nén bóng cứng 2px), `.btn.pri:active`, `.ibo:active scale(.96)` | đủ |
| ảnh bìa phóng nhẹ khi rê | `.card:hover .th img { scale(1.03) }` | đủ |
| `scroll-progress` | thanh `.rdprog` ở trang đọc, điền bằng JS (`cz-story.js`) | đủ ở trang đọc |
| hiệu ứng khi cuộn tới | reveal bằng IntersectionObserver (`cz-app.js`) | đủ |

Bốn chỗ trống **thật** (xác minh bằng grep, không đoán): không có `animation-timeline`/`scroll-timeline`/`view-timeline`; không có View Transitions; `.hdr` là `position: relative` chứ không sticky; và — quan trọng nhất — **`.card:hover` có 4 hiệu ứng nhưng `.card:focus-visible` chỉ có 2**.

**① Thẻ sách: bàn phím bị đối xử tệ hơn chuột.** `.card` là `<a>` nên Tab tới được. Khi rê chuột thẻ nâng bìa + viền son inset + đổi màu tiêu đề + zoom ảnh; khi Tab tới thì **chỉ** có lớp phủ `::after`/`::before` (đã nối focus từ trước). Người dùng bàn phím lướt qua thư viện thấy thẻ "chết" hơn hẳn mà không hiểu vì sao. Nối `:focus-visible` vào **cùng danh sách selector** với `:hover` ở 5 luật (nâng bìa + viền son, tiêu đề đổi màu, zoom ảnh, và 2 luật triệt tiêu trong khối Quiet motion). Rồi — vì test parity viết ở mức **tổng quát** chứ không liệt kê tay — bộ quét lôi thêm **3 luật nữa** chưa ai để ý: `.space-page .space-book-cell > .card:hover` nâng 4px ở trang My Space (2 luật) và luật triệt tiêu trong `@media (prefers-reduced-motion)`. Cộng 2 luật đã có parity từ trước (lớp phủ `::after`/`::before`), tổng **11 selector** giờ đều có cặp. Riêng `@media (hover: none)` **cố tình không** nối focus: máy chạm không có hover thì tắt hover, nhưng bàn phím rời cắm vào điện thoại vẫn phải thấy vòng focus.

**② Nút "lên đầu" chỉ nói "có chỗ để quay lại", không nói "đã đọc tới đâu".** Trang đọc có thanh `.rdprog`, còn trang chủ/thư viện thì không — trong khi `#toTop` chỉ hiện sau 700px, tức đúng lúc người dùng đang cần biết mình còn bao nhiêu. Vẽ thêm vòng tiến trình quanh nút bằng `conic-gradient(var(--acc) calc(var(--pg,0)*1%), transparent 0)`. JS ghi `--pg` trong đúng `requestAnimationFrame` sẵn có, **làm tròn số nguyên và chỉ ghi khi con số đổi** — giữ nguyên ý cũ của hàm là "không ghi style mỗi khung hình" (cả lượt cuộn chạm style tối đa ~100 lần).

**③ Chấm thông báo: con số là bằng chứng cũ.** `.ndot` hiện `3` không phân biệt được "3 chương cũ" với "vừa có chương mới". Bản nháp vẽ một vòng son toả ra từ chấm (đúng kiểu `ping` của animate.css) và móc vào `[hidden]` để khỏi cần JS — **vòng đó bị cắt cụt**, xem Lỗi 3. Bản cuối: cho **chuông gật một cái** (`@keyframes bellNudge`: 11° → −9° → 4° → 0, `transform-origin: 50% 0` để đung đưa như chuông treo trên móc chứ không quay quanh tâm). Vẫn **0 byte JS, 0 timer**, vì bám vào lớp `.hasnew` mà `paintNotif()` vốn đã bật bằng `classList.toggle('hasnew', total > 0)`: mỗi đợt tin mới về thì lớp được *thêm* đúng một lần và animation chạy một lần, còn 12 chỗ gọi `paintNotif()` khác (`pageshow`, mở menu, đổi phiên…) toggle trùng giá trị nên **không** làm chuông gật lặp. Biên độ lấy từ `wobble`/`tada` nhưng nén mạnh — lắc cỡ đó trên đầu trang một web đọc truyện là đủ nhận ra, to hơn thành rối.

**④ `#toTop:hover` nhấc lên rồi hạ về.** Trước đây chỉ `translateY(-2px)` tức thời. Thêm `@keyframes toTopLift` phóng qua đích (`scale(1.06)` ở 60%) rồi hạ về đúng `translateY(-2px) scale(1)`.

**Hai điều cố tình KHÔNG làm, và một bài học đắt.**

- **Từ chối `--ease-spring-2` của Open Props.** Đã viết xong token `linear()` đa điểm, rồi phát hiện khối **"Quiet motion" ở cuối `cz.css` không nằm trong `@media` nào cả** — nó là baseline toàn cục, khai báo lại `--ease-spring: cubic-bezier(.2,.65,.3,1)` (không nảy) và null hoá bounce/zoom cho **mọi** người dùng. Thêm token spring nảy vào thì hoặc bị khối đó ghi đè thành token chết, hoặc phá đúng thẩm mỹ đã chốt. Nên độ nảy của đợt này nằm **trong keyframe** (`scale(1.06)` ở 60%) chứ không nằm trong easing, và dùng `--ease-spring` sẵn có. Token đã bị gỡ, và test khoá việc nó không quay lại.
- **Lỗi 1 (tự bắt được):** bản nháp đầu chèn dòng kill-switch `#toTop:hover, .ndot.ping::before { animation: none !important }` vào **ngay trong khối Quiet motion** — vì tưởng đó là khối `prefers-reduced-motion`. Nếu để nguyên thì **cả hai hiệu ứng mới chết với mọi người dùng**, mà vẫn build sạch, test cũ vẫn xanh. Phát hiện bằng cách đếm ngoặc ngược từ dòng chèn để tìm `@media` bao ngoài — kết quả rỗng, tức top-level. Bài học: *trước khi thêm luật triệt tiêu, phải biết chắc nó nằm trong khối nào.*
- **Lỗi 2 (tự bắt được):** bản nháp đầu vẽ vòng tiến trình bằng `border-radius: 50%` + mask `radial-gradient`. Nhưng `--r: 6px` và `#toTop` là 40×40 ⇒ nút **vuông bo góc**, vòng sẽ thành **hình tròn** quanh nút vuông. Đổi sang kỹ thuật 2 lớp mask `linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)` với `mask-composite: exclude` (kèm `-webkit-mask-composite: xor`): chỉ chừa đúng dải `padding: 2px` và **bám theo `border-radius`**, nên sau này đổi `--r` vẫn đồng tâm. Test khoá cả hai chi tiết (cấm `50%`, cấm mask `radial-gradient`).
- **Lỗi 3 (tự bắt được, đáng tiền nhất đợt này):** vòng `ping` bản nháp nở ra 3px từ chấm `.ndot`. Nhưng `.hbtn, .pg, .seg button { position: relative; overflow: hidden; }` — `overflow:hidden` ở đó là để **cắt gợn sóng `.rip`** (JS gắn khi bấm, `@keyframes rip` nở tới `scale(2.4)`), mà chấm chỉ cách mép nút **2px**. Vòng vì thế bị cắt đúng góc trên-phải trong khi góc dưới-trái còn chỗ ⇒ hiện ra **nửa vòng**. Build vẫn sạch, `check_css` vẫn 12/110, axe vẫn 0 violation — chỉ mắt thật mới thấy. Chữa **không phải** bỏ `overflow:hidden` (gợn sóng sẽ tràn ra ngoài nút) mà là **đổi chỗ bám**: tín hiệu phải nằm *trong* nút, nên chuyển từ pseudo-element nở ra ngoài sang `transform` trên chính icon `.i` sẵn có. Test khoá thành **bất biến có điều kiện** — *chừng nào `.hbtn` còn `overflow:hidden` thì cấm vẽ pseudo-element trên `.ndot`* — và khoá luôn **lý do** (`@keyframes rip` phải còn `scale > 2`), để sau này ai bỏ `overflow:hidden` thì test báo điều kiện đã đổi, thay vì âm thầm cho phép vòng toả quay lại.

**Ngân sách.** Chi phí JS của ②③ đẩy `cz-app.js` từ 109,9 → **110,2 kB**, vượt ngưỡng cảnh báo 110 kB (trần vẫn 125 kB). Đã đòi lại bằng cách chuyển ③ sang CSS thuần (−140 byte), gộp hai nhánh `if (top)` (−24 byte) và bỏ phép kẹp `p > 100 ? 100 : p` vì `conic-gradient` tự kẹp stop vượt 100% (−10 byte): còn **112.634 byte, dưới ngưỡng 6 byte — cảnh báo biến mất**. `cz.css` 168,9 → **170,0 kB** (87% trần 195 kB). Tổng 538,2 kB. `cz-home.js` vẫn 89% — cảnh báo có từ trước, không phải do đợt này. Số dư chú thích **397 mở / 397 đóng**. `check_css.py` **không đổi**: công khai 12 lớp thiếu / 110 lớp không ai dùng, bàn biên tập 2/96 — đợt này không sinh lớp mồ côi nào (cả `::after`/`::before` đều là pseudo, và ping không dùng lớp nữa). `check_csp.mjs` vẫn `dat: true · hashThua []` vì không đụng script inline.

**Vệ sinh phát hành.** Đợt này đổi *nội dung* `cz.css` và `cz-app.js` nhưng chuỗi `?v=20261121r131` trên các trang HTML **giữ nguyên** (đổi `?v=` là việc thủ công và đã chốt không làm trong đợt này). Service worker precache theo **URL**, nên khách quay lại sẽ được phục vụ CSS/JS **cũ** từ kho `ssochuz-shell-20261126v23` mà không hề biết có bản mới — đúng loại lỗi im lặng mà `t_sw_precache.js` sinh ra để chặn. Đã tăng `CZ_SW_VER` → **`20261126v24`**: `C_SHELL` ghép từ nó nên **tên kho đổi**, SW mới cài và nạp lại shell từ mạng. Hai chuỗi này độc lập — mục 3 của test chỉ đòi PRECACHE và HTML trùng `?v=` nhau — nên không phải đụng trang HTML nào. Cả 9 tệp kiểm thử đọc `sw.js` (`t_pwa`, `t_sw_precache`, `t_sw_fresh`, `t_sw_img`, `t_css_split`, `t_devserver`, `t_fresh_toc`, `t_push`, `t_v16`) đạt lại sau khi tăng.

**Kiểm thử mới: `tests/t_motion_ui.js`** — 8 nhóm. Đáng giá nhất là nhóm **trạng thái nghỉ**: luật `prefers-reduced-motion` của repo không dùng `animation: none` mà ép `animation-duration: .001ms` và **giữ `fill-mode`**, nên khung `to` của keyframe trở thành thứ người dùng bật reduce thấy **vĩnh viễn**. Test vì thế đòi khung cuối `bellNudge` phải `rotate(0)` (nếu không chuông đứng **vĩnh viễn** ở tư thế lệch 11° với người bật reduce) và khung cuối `toTopLift` phải trùng vị trí `#toTop:hover` vốn đứng. Nhóm parity quét **tổng quát** mọi selector `.card:hover` nên sau này thêm hiệu ứng hover mới mà quên bàn phím là đỏ, không phải sửa test. Lưu ý khi đọc test: esbuild **viết lại `::after` thành `:after`** trong bản build ở thư mục gốc (hợp lệ và tương đương), nên nhóm ⑦ chỉ tìm chuỗi `conic-gradient` / `mask-composite:exclude` trong bản build chứ **không** tìm selector `#toTop::after` — đừng "sửa oan" test vì thấy thiếu selector đó; các khai báo mask (kể cả `-webkit-mask-composite: xor`) đã được đối chiếu là sống sót qua minifier nguyên vẹn.

Nhóm ⑧ chạy jsdom thật: ghi đè `scrollHeight`/`innerHeight`/`scrollY` rồi bắn sự kiện `scroll`, đòi `--pg` ra đúng `50` ở 2000/(5000−1000), `100` ở sát đáy, và `0` khi trang không cuộn được (h ≤ 0) chứ không `NaN`.

**Đã kiểm đột biến (9/9 đỏ):** gỡ `.card:focus-visible h3` → đỏ 1; đổi vòng `#toTop` sang `border-radius: 50%` → đỏ **2**; khung cuối `bellNudge` thành `rotate(11deg)` → đỏ 1; chuông gật thành `infinite` → đỏ 1; thêm lại `--ease-spring-2` → đỏ 1; JS ghi `--pg` mỗi khung hình (bỏ cache `p !== pg`) → đỏ 1; **tái diễn vòng toả trên `.ndot`** → đỏ 1; bỏ `transform-origin` đỉnh chuông → đỏ 1; bỏ `overflow:hidden` của `.hbtn` → đỏ 1. Phục hồi cả chín → `exit 0`.

---

### 1.23. Bốn việc người dùng yêu cầu: vòng tiến trình “quá xấu”, bỏ phân trang trang đọc, làm lại cổng mật mã, và độ mượt

Người dùng nhìn bản §1.22 và chê thẳng vòng tiến trình quanh nút “lên đầu” là **“quá xấu”**, kèm ba việc nữa: **bỏ phân trang trong trang đọc**, **làm lại phần nhập mã khóa chương**, **cải tiến thêm độ mượt và độ ổn định**. Cả bốn đã làm xong. Phần đáng ghi lại không phải bốn bản vá mà là **ba lỗ hổng trong chính các bài kiểm thử mới viết** — cả ba đều thuộc loại *test xanh mà không có răng*.

**① Nút “lên đầu”: cái xấu là do tôi tự làm ra, không phải do thiết kế cũ.** Đối chiếu `git show HEAD:src/cz.css` mới thấy nguyên nhân: bản §1.22 của tôi đã **âm thầm xoá mất luật `#toTop::before { content: "\2191" }`** — tức mũi tên ↑. Kết quả trên màn hình là một **ô vuông rỗng** có vòng sáng lơ lửng quanh mép (`::after` với `inset:-3px` và `mask-composite: exclude`): không có gì ở giữa, vòng lại nằm *ngoài* nút nên trông như hào quang lệch. 123 bài kiểm vẫn xanh vì **không bài nào khoá chữ "nút này phải có mũi tên"**. Vòng `::after` bị bỏ hẳn và nay bị **cấm bằng test** (`selOf('#toTop::after').length === 0`).

Thiết kế mới không thêm phần tử nào: **viền của chính nút làm đồng hồ**. `border: 2px solid transparent` cộng nền hai lớp — lớp `padding-box` là màu nền cũ, lớp `border-box` là `conic-gradient(var(--acc) calc(var(--pg,0)*1%), var(--pg-track) 0)`. Phần chưa quét lấy `--pg-track: var(--bd)`, đúng màu viền cũ, nên **nút chưa cuộn trông y như trước khi có tính năng này**; rê vào thì `--pg-track` đổi sang `--txt`. Vòng bám **chính xác** bo góc vuông `--r: 6px` vì nó *là* viền, không phải một lớp phủ phải tự giả bo góc — hết cảnh §1.22 vẽ `border-radius: 50%` quanh nút vuông. Số lần dùng `mask-composite` trong cả hai tệp CSS nguồn nay là **0** (bớt một rủi ro tương thích trình duyệt). Mũi tên ↑ được phục hồi, và lần này **có test khoá**.

**② Bỏ phân trang: mô tả bệnh ban đầu của tôi sai, và test đã sửa lại cho đúng.** Thoạt đầu tôi viết chú thích rằng muốn tới chương 300 thì phải bấm “Sau” mười hai lần. Khi viết test để chứng minh, đột biến “cắt danh sách còn 24 dòng” **vẫn xanh** và `soDong` vẫn báo 300 — hoá ra phân trang **chỉ áp lên kết quả tìm/lọc**: không gõ gì thì danh sách đã được gộp theo cụm liền nhau và in đủ. Bệnh thật hẹp hơn và cũng khó chịu hơn: **vừa gõ tìm là kết quả bị cắt còn 24 mục** kèm cụm `Trước · “Trang 2/9” · Sau` — trong khi toàn bộ danh sách đã nằm sẵn trong bộ nhớ và ô “Tới chương” ngay phía trên đã biết chính xác số cần tới. *Lọc là để thu hẹp, không phải để chia nhỏ cái vừa thu được.* Đã gỡ `#chapPager` khỏi `truyen.html`, gỡ cắt lát khỏi `renderChapters()`, giữ `#chapJump`.

Chi phí của việc in hết là số nút DOM, nên mỗi dòng `.cha` mang `content-visibility: auto` — hàng chưa lăn tới thì trình duyệt bỏ qua dàn trang và vẽ. **Test mới bắt được một lỗi thật do chính tôi vừa gây ra**: `.cha` cao 38px ở bản thường nhưng **42px trong `@media (max-width:620px)`**, mà `contain-intrinsic-size` tôi chỉ khai một lần (38px). Trên điện thoại, mỗi hàng chưa render sẽ bị hụt 4px ⇒ **300 chương là thanh cuộn nhảy ~1,2 mét**. Đã khai thêm `contain-intrinsic-size: auto 42px` ngay trong media query đó, và bất biến trong test nay **so hai tập số với nhau** (`uniqI.join(',') === uniqH.join(',')`) chứ không so “mỗi giá trị nội suy có phải một chiều cao hợp lệ không” — cách so lỏng kia chính là thứ đã để lọt lỗi.

**③ Cổng nhập mật mã làm lại.** Bản cũ có năm khuyết điểm đọc mã mới thấy: (a) gán `textContent` cho nút nên **nuốt vĩnh viễn svg ổ khoá** sau lần báo lỗi đầu tiên — nút còn mỗi chữ; (b) **bấm “Mở truyện” với ô trống thì không có chuyện gì xảy ra**, không thông báo, không focus; (c) `disabled = true` lúc chờ ⇒ nút **rời khỏi thứ tự Tab**, và fetch **không có mốc thời gian** nên một yêu cầu treo là nút chết tới khi tải lại trang; (d) ba khối xếp ngang hàng nên điện thoại chồng thành ba hàng; (e) nút “Hiện” trông y như một hành động ngang hàng với “Mở truyện” trong khi nó chỉ là phụ. Bản mới: icon và nhãn tách hai span (`.lg-ico` / `.lg-lbl`) để JS đổi chữ mà không ăn svg; `fail(text, blameField)` chỉ đổ lỗi lên ô nhập (`aria-invalid`) khi **đúng là lỗi người dùng**, còn “Chưa kết nối máy chủ” thì không bắt ô nhập chịu; gõ lại là gỡ cả thông báo lẫn `aria-invalid`; `setBusy` dùng `aria-disabled` + cờ `busy` chặn bấm đúp; **`AbortController` mốc 15 giây**; nút hiện/ẩn nằm *trong* ô nhập, `aria-pressed` đổi màu vàng chốt khoá và trả focus về ô; ô nhập `aria-describedby="unlockMsg unlockHint"` để live region thật sự được rao; lời nhắc Caps Lock hiện/ẩn qua `getModifierState`; rung hộp `.shake` chỉ khi là lỗi người dùng và không bật `CZ.reduce`.

Viết CSS cho nó mới lộ ra một chỗ trống của cả kho: **`aria-disabled` không có luật tạo kiểu nào trong `cz.css`**. Kho đã có quy ước `.off` đi cặp `aria-disabled="true"` và `.btn.off { opacity: .45 }`, nhưng tôi chuyển nút sang `aria-disabled` *không kèm* `.off` — thành ra nút đang chờ **trông y như lúc sẵn sàng**, chỉ khác mỗi chữ. Đã thêm `.btn[aria-disabled="true"] { opacity: .45 }` cho ngang bằng `.off` (cố tình **không** kèm `pointer-events: none`, để cú bấm còn được mã chặn và nói lại lý do thay vì bị nuốt im lặng), cộng một luật riêng cho cổng: `#unlockGo[aria-disabled="true"] { opacity: .7; cursor: progress }` — mờ **ít hơn** nút chết vì “Đang mở…” là dòng chữ người đọc *đang đọc* để biết máy còn làm, làm mờ như nút hỏng là bắt họ nheo mắt. Test khoá cả **quan hệ** giữa hai mức mờ, không chỉ khoá con số.

**④ Độ mượt: bệnh thật là đọc-sau-ghi, không phải thiếu `passive`.** Tôi định vá `{ passive: true }` cho listener cuộn của trang đọc vì grep chỉ thấy dòng `addEventListener(...` mà không thấy tuỳ chọn — đọc trọn câu lệnh mới thấy **nó đã có sẵn** ở dòng đóng (`}, { passive: true });`). Ghi lại để khỏi “sửa oan”: grep một câu lệnh nhiều dòng thì phải đọc hết câu. Hai khuyết điểm thật đều là **forced synchronous layout**: `scrollUI()` toggle class xong **mới đọc** `scrollHeight`, và handler trang đọc thêm class `rd-hide` xong **mới đọc** — đọc ngay sau ghi buộc trình duyệt dàn trang lại tại chỗ, mỗi khung hình đang cuộn một lần. Cả hai nay đọc trọn (`y`, `on`, `h`, `p`) rồi mới ghi; `cz-app.js` chỉ đọc `scrollHeight` khi nút thật sự hiện (`(top && on) ? … : 0`). Thêm nữa, `resize` gọi thẳng `paintInk` — mà `paintInk` **đọc** `offsetLeft`/`offsetWidth` rồi **viết** `transform` — nên kéo cửa sổ một lượt là dàn trang lại hàng chục lần; nay gộp qua `requestAnimationFrame` + cờ `inkTick` (các chỗ gọi `paintInk()` khác giữ nguyên đồng bộ vì chúng cần vị trí ngay sau khi đổi tab).

**Ba lỗ hổng của test mới — phần đáng ghi nhất.** Viết xong bốn bài, tôi cho chạy **11 đột biến**. Chín cái đỏ đúng như mong đợi; **hai cái xanh**, và cả hai đều là lỗi của bài kiểm chứ không phải của sản phẩm:

| Đột biến | Kết quả | Nguyên nhân | Cách chữa |
|---|---|---|---|
| Xoá hẳn dòng đọc `scrollHeight` trong handler trang đọc | **VẪN XANH** | `indexOf('scrollHeight')` khớp vào **chữ trong chú thích của chính tôi** (“mã cũ lại thêm class rd-hide (VIẾT) rồi mới đọc scrollHeight”) — chú thích luôn đứng trước lệnh ghi, nên phép so “đọc trước viết sau” **đúng mãi mãi** kể cả khi không còn lệnh đọc nào | **Bóc chú thích** (`/\/[\*][\s\S]*?[\*]\//g`) trước khi so vị trí lệnh. Cùng một lỗi cũng có trong `t_motion_ui.js` (chú thích `scrollUI` cũng chứa chữ đó) — đã bóc cả hai |
| Thêm lại `per: 24` vào khai báo `chState` | **VẪN XANH** | Bài kiểm chỉ phủ định dấu vết trong hành vi; một khoá **mã chết** không ai dùng thì hành vi vẫn đúng | Khoá luôn **khai báo**: `!/\bpage\b\|\bper\b/.test(decl)` |
| Cắt danh sách còn 24 dòng | **VẪN XANH** | Test đo **nhánh không-tìm-kiếm** — nhánh chưa từng bị phân trang. Nhánh phẳng (nơi cụm phân trang từng sống) không được đo | Đo đúng nhánh: gõ “Chương” khớp cả 300 ⇒ phải in đủ **300 dòng**, thấy 24 là đỏ. Sau khi vá, đột biến này đỏ đúng thông điệp |

Còn một chiều ngược lại: các phép kiểm **phủ định** (“không còn dấu vết `#chapPager`”) mà chạy trên văn bản còn chú thích thì một câu văn vô hại *nhắc tới* `#chapPager` cũng đủ làm đỏ oan — nên `t_chap_nopager.js` cũng bóc chú thích, kể cả `<!-- -->` của HTML.

**Ba bài kiểm mới + một bài viết lại.** `t_chap_nopager.js` (in đủ 300 chương trong jsdom, cả ở nhánh tìm kiếm; bất biến `content-visibility` ↔ `contain-intrinsic-size` ↔ `height` so theo **tập** kể cả trong media query), `t_lock_gate.js` (8 nhóm A–H trên DOM thật: ô trống có thông báo, mật mã sai thì **svg còn**, không `disabled` thật, bấm lại được, Caps Lock, mở khoá thành công), `t_frame_budget.js` (so **vị trí** lệnh đọc/ghi trên nguồn đã bóc chú thích, `passive`, gộp rAF, `AbortController` + `signal` + mốc thời gian), và `t_motion_ui.js` viết lại nhóm 2/3/6/7 để khoá mũi tên ↑, cấm `#toTop::after`, và khoá thứ tự đọc-trước-ghi của `scrollUI()`. Một lỗi ngớ ngẩn đáng ghi khi viết test: đặt tên biến là `wait` trong bài đã có sẵn hàm `wait()` ⇒ `ReferenceError: Cannot access 'wait' before initialization` (TDZ) — hàm nằm **sau** chỗ dùng trong cùng phạm vi.

**Vệ sinh phát hành.** Đổi `truyen.html` ở thư mục gốc ⇒ đã chạy lại `npm run og` (**67 trang** + 134 luật `_redirects`, `errors: []`). `cz.css`, `cz-reader.css` và chunk `cz-story.js` trong bản build đều đổi ⇒ `CZ_SW_VER` **`20261126v24` → `20261126v25`** (tên kho `C_SHELL` đổi theo, SW mới cài và nạp lại shell từ mạng); 4 bài đọc `sw.js` (`t_sw_fresh`, `t_sw_img`, `t_sw_precache`, `t_sweep`) đạt lại. `tools/check_css.py` **có lúc nhảy 12 → 14 lớp thiếu** vì markup cổng mật mã mới sinh ra hai class treo `lg-eye-t` / `lg-lbl` — không phải bỏ qua, mà là viết luật thật cho chúng (xem ③) — rồi về đúng mốc **12 / 110** và **2 / 96**. `tools/check_csp.mjs` vẫn `dat: true`, 0 hash thừa. `cz-app.js` **112.631 byte**, còn **9 byte** trước ngưỡng cảnh báo 112.640 — đợt này không thêm gì vào đó, việc mới dồn sang `cz-story.js` (80% trần).

**Giới hạn phải nói thẳng — và đã được đóng.** Sandbox **không có trình duyệt** (không playwright/chromium), nên không tự chụp màn hình để xác nhận vòng tiến trình *trông* đã hết xấu. Phần hình học thì kiểm được bằng test (không `::after`, không mask, viền 2px, `--pg-track` đúng token, mũi tên có mặt, nút vẫn 40×40), còn mắt thật thì phải nhờ người dùng. Người dùng **đã xem bản xem trước và xác nhận đạt** — “Ổn rồi, giữ nguyên” — nên thiết kế ① chốt ở đây, không tinh chỉnh tiếp. Cùng lần hỏi đó, người dùng chọn **chưa commit** (“để vậy, tôi còn xem tiếp”), nên toàn bộ §1.23 nằm trong workspace chứ chưa vào lịch sử Git.

Bài học để lại cho đợt sau: **khi một patch có `old` trải qua một luật đã đổi một phần, `new` phải chép lại cả phần không đụng tới** — mũi tên ↑ mất chính là vì luật `#toTop::before` nằm cạnh luật tôi viết lại mà không được đưa vào `new`. Và muốn loại lỗi ấy thì phải **khoá nó bằng test** (nay có: `#toTop::before` đúng 1 luật, `content` khác rỗng, `#toTop::after` = 0 luật); “build sạch + 123 bài xanh + axe 0 violation” đã chứng minh là **không đủ** để đảm bảo nút còn nội dung bên trong.

---

### 1.24. Hai chỗ người dùng xem bản demo và bắt lỗi: tôi đã bỏ SAI thứ phân trang, và cổng mật mã vẫn "AI slop"

Sau §1.23 người dùng xem bản xem trước và nói hai câu quyết định cả đợt này: **"cái bỏ phân trang t kêu bn là cái chế độ đọc phân trang trong trang đọc á, t muốn bỏ nó đi"** và **"phần hộp thoại nhập mật mã quá xấu và AI SLOP, bạn tham khảo trên các trang UI UX r làm lại"**. Câu thứ nhất là một lần *tôi hiểu sai yêu cầu*: đợt trước tôi gỡ phân trang của **danh sách chương**, còn thứ người dùng thấy vướng mỗi ngày là **chế độ đọc phân trang** — chế độ cắt chương thành từng "trang sách" theo chiều cao màn hình rồi lật bằng nút, phím hay vuốt. Câu thứ hai buộc tôi nhìn lại cổng mật mã bằng mắt người dùng thay bằng mắt người viết mã.

**② Bỏ chế độ đọc phân trang — cắt cả bộ máy, không cắt nửa vời.** Thứ phải đi không phải một công tắc mà là một hệ sinh thái: bộ đo trang (`rdAvail`/`measure`), bộ vẽ trang (`paintPage`/`repaginate`, `PAGES`/`PI`), nhánh lật trang trong `turn()`, nhãn "Trang x/y" trong `renderNav(isPage)`, phím `PageDown`/`Space`/`PageUp` bị bắt, bản sao `rdPaged` cùng listener `cz:setting` của nó, nhánh khôi phục vị trí theo trang, kiểu chuyển chương trượt ngang `#rd.cut-in`, và hai lớp `body.rd-paged`/`body.rd-scroll` trong CSS. Ngăn cài đặt mất **đúng một hàng** ("Kiểu xem"); bốn hàng còn lại (độ rộng cột, kiểu chữ, giãn dòng, căn đều) phải còn — test khoá cả chiều này, vì "bỏ một chế độ" rất dễ thành "đập cả ngăn". Một chi tiết dễ lọt: **cấu hình cũ trong máy người đọc** vẫn còn `mode:'paged'` trong localStorage, nên `rdGet()` nay xoá khoá `mode` y như đã làm với `react`/`bionic`/`term` ở 1.19 — máy từng bật phân trang phải rơi xuống cuộn liên tục như máy chưa từng bật. Kết quả đo được: `cz-story.js` 71,6 → **69,2 kB** bản build, trang đọc nhẹ thêm ~0,7 kB gzip (113,9 → 113,2).

**③ Cổng mật mã làm lại lần hai — lần này theo mẫu thật, không theo cảm tính.** Chẩn đoán "AI slop" bằng tên cụ thể: huy hiệu tròn 58px chứa ổ khoá, khối chữ **căn giữa** kiểu thiệp cưới, mảng cảnh báo hồng tô nền chiếm cả chiều ngang, và tệ nhất là **hai hộp rời nhau** — ô nhập một nơi, nút hồng kèm bóng đổ lệch một nơi — buộc mắt tự nối chúng thành một hành động; cộng quầng `radial-gradient` vàng + bo 16px + bóng đổ sâu làm khối này lệch tông với mọi khối khác của kho. Tham khảo rồi mượn hai mẫu có thật: **input-group của Bootstrap** (nút gửi gắn chung một viền với ô nhập, "tight visual grouping", nhãn vẫn phải giữ, mục tiêu chạm ≥44px) và **ô mật khẩu của Notion** (một thanh duy nhất, chữ lỗi nằm dưới thanh, không huy hiệu không căn giữa). Bản mới: thẻ phẳng căn trái; ổ khoá 16px nằm **cùng dòng tiêu đề**; ô nhập + nút hiện/ẩn + nút Mở chung **một thanh `.lg-bar`** viền `--bd-ui`, nút Mở là khúc cuối lùi vào 4px và bo `calc(var(--r) - 2px)` nên nhìn như phím đặt trong ổ; vòng focus `:focus-within` ôm **cả thanh** (ô bên trong bỏ viền riêng, không thì thành hai chữ nhật lồng nhau); cảnh báo mất mạng hạ xuống một gạch trái 2px màu `--warn` vì đó không phải lỗi của người đọc; màn hẹp giấu icon của nút Mở để thanh không chật. Chữ cũng gọn tiếp: câu giới thiệu 90 → 52 kí tự, cảnh báo 74 → 43, nhãn "Mật mã của truyện" → "Mật mã". Mọi hợp đồng trợ năng của §1.23 giữ nguyên (aria-describedby, aria-invalid, aria-pressed, aria-disabled + AbortController 15 giây) — thứ đổi là hình, không phải hành vi.

**Khoá bằng đột biến và bằng test.** `t_rd_scroll_only.js` (mới) soi bốn tầng: nguồn, ngăn cài đặt, cấu hình lưu sẵn, CSS + bản build. `t_lock_gate.js` thêm nhóm B2 khoá thanh `.lg-bar` (ôm cả ô nhập, nút hiện/ẩn, nút Mở), cấm huy hiệu `.lg-ic` quay lại, cấm căn giữa và quầng vàng, đòi vòng focus ôm cả thanh. `t_flows.js` **đảo chiều một bước cũ**: trước đây nó BẤM nút "Phân trang" để thử lật trang, nay chính sự vắng mặt của hàng "Kiểu xem" là thứ bị khoá. **6/6 đột biến đỏ**: thêm lại hàng "Kiểu xem" → đỏ 2; `RD_DEF` nhận lại `mode` → đỏ 1; CSS nhận lại `.rd-paged` → đỏ 1; cổng căn giữa → đỏ 1; bỏ `.lg-bar` → đỏ 1; huy hiệu tròn quay lại → đỏ 1. Một bẫy nhỏ khi viết assert cho `t_flows`: định tuyến trang đọc đi bằng `pushState` nên **hash không đổi** khi chuyển chương — lấy hash làm bằng chứng là đỏ oan; phải so **tiêu đề chương đang mở**.

**Vệ sinh phát hành.** Bản build của `cz-story.js`/`cz-reader.css`/`cz-app.js` đều đổi ⇒ `CZ_SW_VER` **v25 → v26**; 4 bài đọc `sw.js` đạt lại. `tools/check_css.py`: bảng công khai **12 lớp thiếu / 107 lớp không dùng** (bớt 3 vì đã xoá hẳn định nghĩa `.lg-row`, `.lg-ic`, `#rd.cut-in` chứ không để thành CSS chết), bàn biên tập 2/96. `check_csp.mjs` vẫn `dat:true`. `cz-app.js` **112.624 byte** — nhả được 7 byte so với đợt trước, còn 16 byte trước ngưỡng cảnh báo. `npm run audit:a11y`: 24 màn · **597 passes** · 0 lỗi axe · 0 vấn đề Lighthouse tĩnh. Suite chốt **127/127, thoát 0**.

**Giới hạn giữ nguyên:** sandbox không có trình duyệt, nên cổng mới chỉ được kiểm bằng hình học và token (một thanh, căn trái, không quầng, không huy hiệu, focus ôm cả thanh); **mắt thật vẫn phải nhờ người dùng xem bản xem trước** — chính lần xem trước của người dùng đã đẻ ra đợt này.

---

### 1.25. Ảnh chụp thứ hai của người dùng: "còn kì kì" — thủ phạm là con mắt thứ hai của trình duyệt

Người dùng gửi ảnh cổng mới và chỉ nói **"còn kì kì á"**. Trong ảnh có ba chỗ kì, và cả ba đều soi ra được bằng mắt thường nếu chịu nhìn ảnh như một người dùng:

1. **HAI CON MẮT lệch cỡ đứng cạnh nhau.** Con mắt lẻ bên trái không phải của ta: Chromium/Edge trên Windows **vẽ sẵn một nút hiện mật mã** ở cuối mọi ô `type=password` (pseudo-element `::-ms-reveal`). Ta thêm nút "Hiện" riêng cho đạt 3.3.8, thành ra một hành động có hai mặt, hai cỡ, hai kiểu vẽ. Chữa bằng một luật: `.lg-bar .inp::-ms-reveal, .lg-bar .inp::-ms-clear { display: none; }` — và phải kiểm cả **bản build**, vì nếu minifier nuốt pseudo lạ thì luật chết im lặng và hai con mắt quay lại ngoài đời.
2. **Khoảng trống vô chủ dưới thanh.** `.lg-msg` giữ `min-height: 1.2em` cả khi chưa có thông báo nào, nên dưới thanh luôn hụt một khoảng bằng đúng một dòng chữ không tồn tại. Chữa bằng `.lg-msg:empty { min-height: 0; margin-top: 0; }` — **không** dùng `display: none`, vì đây là live region: ẩn đi thì lúc lỗi xảy ra trình đọc màn hình câm.
3. **Thanh nhập cùng màu nền thẻ** nên mắt không thấy ranh giới ô nhập cho tới khi focus. Nền thanh nhích một bậc sang `var(--surf2)`.

Bài học giữ lại: **điều khiển tự vẽ phải đi kèm việc tắt điều khiển bẩm sinh của trình duyệt** (mũi tên của `select`, nút clear của ô tìm kiếm, mắt của ô mật mã) — hai bộ điều khiển chồng lên nhau là loại "kì" mà không build nào báo, không axe nào bắt, chỉ ảnh chụp của người dùng mới lộ. Và **phần tử dành cho trạng thái tương lai không được chiếm chỗ khi đang rỗng**, nhưng cũng không được `display: none` nếu nó là live region.

Khoá vào nhóm **B3** của `t_lock_gate.js` (ẩn `::-ms-reveal` ở cả nguồn lẫn bản build; `.lg-msg:empty` min-height 0 nhưng cấm `display: none`; nền thanh `--surf2`). **3/3 đột biến đỏ**: bỏ luật `::-ms-reveal` → đỏ 2; bỏ `:empty` → đỏ 1; nền thanh về `--surf` → đỏ 1. Bản build `cz-reader.css` đổi ⇒ `CZ_SW_VER` **v26 → v27**. Suite chốt **127/127, thoát 0** (`/tmp/s10.txt`).

---

### 1.26. Đợt "coi thật kĩ từng trang": trình quét điểm mù, và ngăn kéo từng bị chữa NGƯỢC

Người dùng yêu cầu coi thật kĩ từng trang một. Không có trình duyệt, nên tôi viết hẳn một trình quét jsdom (`tools/scan_uiux.js`, mở từng trang công khai ở trạng thái đã render và liệt kê những thứ axe không bắt: điều khiển không tên truy cập, tên mượn `title`/`placeholder`, link chết, id trùng, ảnh thiếu alt, heading nhảy bậc) rồi đọc tay từng khối CSS/JS mà nó chỉ ra. Bốn nhóm bệnh thật:

1. **Link chết `<a href="#">` cho Đăng nhập/Đăng xuất** trong menu mobile, trên cả năm trang: không JS hoặc bấm nút giữa là nhảy đầu trang. Đã thành `<button id="czAuthM">` vẽ y hệt mục menu liên kết (CSS bám id để không tốn byte class — xem mục 4).
2. **Ngăn kéo (mục lục, cài đặt đọc) từng bị chữa NGƯỢC.** Nó khoá cuộn và có tấm phủ chặn bấm — tức modal thật — nhưng JS lại gỡ `role="dialog"` khỏi panel. Điều tra gốc rễ bằng chính axe: `aria-allowed-role` bắt lỗi `<aside role="dialog">`, và bản cũ "sửa" bằng cách gỡ role — tệ hơn im lặng, vì trình đọc màn hình không hề biết lớp phủ tồn tại còn người bấm Tab thì đi tuột ra trang sau lưng. Sửa đúng: panel thành `<div>` (nhận mọi role), giữ `role="dialog"`, thêm `aria-modal="true"` khi mở, focus vào panel, **bẫy Tab hai chiều** nghe trên `document`, đóng thì trả focus về nút mở. Test khoá cả chi tiết "panel không được là `aside`" để không ai quay lại vết xe đó.
3. **Lightbox ảnh phóng to chưa từng là hộp thoại**: không role, không `aria-modal`, mở ra focus nằm lại chỗ cũ nên Esc đóng mà không biết focus đi đâu. Nay khai đủ và trả focus về chỗ mở (`lbClose`). Bốn nút icon trên thanh đọc được thêm `aria-keyshortcuts` — phím tắt trước đó chỉ sống trong `title`, thứ trình đọc màn hình không rao.
4. **`cz-reader.css` còn 12 mã màu literal** rơi lại từ lần tách tệp (luật cấm từ vòng 17): `#fff`, `#171210`, `#f7f1e7`, `#1a1113`, cặp màu sao sáng/tối… Đã dồn vào nhóm token `--rd-*` mới trong `cz.css` với **giá trị giữ nguyên từng chữ số** — không đổi một pixel. Lưu ý khi soi bản build: minifier đổi `rgba()` thành `#rrggbbaa`, nên luật chỉ soi **nguồn**; `#000` trong khai báo mask vẫn được phép vì ở đó nó chỉ là alpha.

**Một lần nữa suýt vỡ ngân sách:** chuỗi `<button type="button" class="mauth">` đẩy `cz-app.js` lên **112.682 byte, vượt ngưỡng cảnh báo 112.640**. Đòi lại bằng cách bỏ `type`/`class` thừa (id đã độc nhất, CSS bám `#czAuthM`): còn **112.626 byte**, thở 14 byte. Bài học lặp lại: mọi byte thêm vào `cz-app.js` đều phải trả giá bằng một byte bớt đi elsewhere.

**Kiểm chứng.** Bài mới `tests/t_sheet_modal.js` (tổng **128 bài**): jsdom thật mở ngăn kéo, đòi `aria-modal`, focus vào panel, Tab ở mục cuối vòng về mục đầu và Shift+Tab ngược lại, đóng thì focus về đúng nút mở; kèm phần tĩnh khoá lightbox, `aria-keyshortcuts`, nút mobile, và "0 hex ngoài mask trong nguồn `cz-reader.css`". **6/6 đột biến đỏ**: gỡ role trở lại, bỏ `aria-modal`, bỏ bẫy Tab, link chết quay lại, `#fff` quay lại, lightbox mất role. Một chi tiết đáng ghi khi viết test: jsdom `dispatchEvent` **không focus** nút như click thật, mà `sheet()` chụp `document.activeElement` lúc mở — không focus trước trong test là đo một tình huống không tồn tại ngoài đời (và `body.focus()` là no-op theo spec, nên focus "mất hút" thay vì về body). `truyen.html` đổi ⇒ chạy lại `npm run og`; bản build đổi ⇒ `CZ_SW_VER` **v27 → v28**; `audit:a11y` lại **24 màn · 597 passes · 0 axe** sau khi panel thành `<div>`; suite chốt **128/128, thoát 0** (`/tmp/s12.txt`).

---

### 1.27. Người dùng nói "nhiều chỗ còn chưa đạt": soi theo nhóm linh kiện, không theo trang

Câu "t thấy nhiều chỗ nó còn chưa được đạt" không chỉ trang nào, nên đợt này tôi đổi góc soi: **quét theo nhóm linh kiện** trên toàn bộ CSS (mọi selector có `:hover` mà thiếu `:focus-visible`, mọi bo góc literal, mọi transition thiếu) và đọc mọi đường dẫn render empty-state / lỗi. Hai nhóm bệnh hệ thống lộ ra:

1. **Điều khiển thứ cấp có hover mà không có vòng focus.** Hàng chương `.cha`, nút gom nhóm `.cvol`, tab `.stab`/`.tab`, pager `.pg button`, nút sắp xếp `.sortbtn`, hành động bình luận `.cmt-reply/.cmt-del/.cmt-open`, hàng kệ `.space-shelf`/`.space-history-row`/`.shelf-choice-item`, chip `.ovchip`, ô `.tile`, link `.lnk`/`a.u`, `summary`, `#toTop`, `#czJump`… Người rê chuột thấy hàng sáng lên; người đi phím Tab thì **không biết mình đứng đâu** — cùng lớp bệnh với parity `.card:hover` ở 1.22, chỉ khác là lần này cho vòng focus. Đã nối 12 selector công khai vào luật outline toàn cục của `cz.css` và 7 selector trang đọc vào `cz-reader.css`; riêng **hàng chương focus còn phải sáng nền y như hover** (chỉ outline thì dễ chìm giữa vài trăm hàng giống nhau), với `outline-offset: -2px` để vòng không tràn sang hàng kề.
2. **Empty-state và lỗi tự vẽ bằng `style=""` inline trong JS** — sáu chỗ: lưới chương, mục lục dọc, lưới home (lọc rỗng + lỗi tải), lưới tác giả/nhân vật, lưới chuyển thể, và tệ nhất là trạng thái lỗi chương nhét cả màu literal `color:var(--err,#e55)` (vi phạm kép: inline style + mã màu). Nay là ba class `.empty.wide` / `.empty.bare` / `.empty.err` trong `cz.css`; JS chỉ chọn class, màu đến từ token.

Bài mới `tests/t_focus_parity.js` khoá cả hai chiều (danh sách selector phải có `:focus-visible`; chuỗi `class="empty" style` phải biến mất khỏi sáu tệp JS; `.empty.err` dùng `--err` và không kèm hex). **4/4 đột biến đỏ**: bỏ nền sáng của `.cha:focus-visible`, trả empty-state về style inline, nhét `#e55` lại, bỏ `.pg button:focus-visible`. Tổng **129/129, thoát 0** (`/tmp/s13.txt`); `CZ_SW_VER` **v28 → v29**; audit vẫn 24 màn · 0 axe.

**Nói thẳng giới hạn của đợt này:** parity focus và empty-state là thứ đo được bằng chữ và bằng đột biến, nhưng "chưa đạt" theo mắt người dùng có thể còn nằm ở chỗ tôi không tự thấy được (cân đối khoảng trống, nhịp cỡ chữ, cảm giác màu). Bảng kiểm chứng và ảnh chụp của người dùng vẫn là hai cặp mắt còn thiếu.

---

### 1.28. Trang chủ: bốn khối đầu trang từng "trắng trống như trang hỏng", và thẻ home thiếu vòng focus

Hỏi khu nào thấy chưa đạt, người dùng chỉ **trang chủ**. Soi markup + CSS + logic render của riêng trang này thì ra hai bệnh:

1. **Không có khung chờ cho bốn khối đầu trang.** Skeleton từng chỉ tồn tại cho lưới thư viện (`#grid`); còn "Mới cập nhật" (magazine `.nmag`), "Đáng xem" (`#worthRail`), "Ranking" (`#rank`) và "Lịch ra chương" (`#sched`) đều render sau khi fetch về — nghĩa là trên mạng chậm, nửa trên trang chủ là **mấy cái đầu mục đứng trên khoảng trống**, trông như trang lỗi chứ không như đang tải. Đã thêm `homeSkel()` gọi ngay sau `mountShell`: mỗi khối nhận khung xám `aria-hidden` xếp **đúng hình dạng hàng thật của nó** (magazine hai cột với ảnh lớn 180px + bốn hàng 40×54, lưới thẻ `auto-fill 150px`, hàng mảnh 46px) để dữ liệu thay vào không nhảy bố cục; painter nào về trước thì thay khối đó trước.
2. **Thẻ liên kết đặc thù của home có hover mà thiếu focus-visible**: `.nf`/`.nr` (magazine), `.wrank`/`.rank` (ranking), `.w3r`/`.w3p`/`.wcard` (đáng xem + chuyển thể), `.followbtn`, `.personal-card-title`. Nối cả chín vào luật outline toàn cục như đợt 1.27.

Giữ nguyên một chi tiết từng nghi là bệnh nhưng hoá ra đúng kỹ thuật: các hàng ranking/đáng xem truyền `style="--d:…ms;--w:…" ` — đó là **custom property dữ liệu** (nhịp stagger và bề rộng thanh sao) chứ không phải tự vẽ bằng inline style; khác bản chất với `style="grid-column:…"` đã dọn ở 1.27.

Mở rộng `tests/t_focus_parity.js` khoá cả hai (danh sách focus thêm 9 selector home; `homeSkel()` phải tồn tại và được gọi lúc khởi động; CSS phải có `.hsk-feat`/`.hsk-line`). **2/2 đột biến đỏ** (bỏ lời gọi `homeSkel()`, bỏ `.nf/.nr:focus-visible`). `check_homepage_css.mjs` vẫn đạt (81 lớp, 0 màu literal); `cz-home.js` 32,0 kB (91% trần 35 — cảnh báo có từ trước, thêm 0,9 kB khung chờ); `CZ_SW_VER` **v29 → v30**; suite **129/129, thoát 0** (`/tmp/s14.txt`).

---

### 1.29. Đồng bộ icon: một icon "ma", hai nút ✕ chữ lạc bộ, và emoji 📖 ba hệ điều hành vẽ ba kiểu

Hỏi "còn chỗ nào cần thay mới icon không" — có, và kiểm kê ra ba bệnh:

1. **Icon ma `database`.** Web có sẵn bộ 77 icon svg nét 1.7 cùng ngôn ngữ (bảng `P` trong `cz-app.js`, hàm `icon()` xuất qua `CZ.icon`). Nhưng `icon('database')` bị gọi ở **hai nơi** — netbar "Đang dùng dữ liệu dự phòng" và nhãn bản lưu ở trang đọc — mà `database` **không có trong bảng**; `icon()` rơi âm thầm về `P.info` nên không bao giờ nổ lỗi: người dùng thấy **vòng-i chấm-than sai nghĩa** ở đúng chỗ cần nói "đây là kho dữ liệu". Đã thêm path `database` (trụ sở dữ liệu, cùng bộ Tabler). Bệnh này nguy hiểm ở chỗ *im lặng*, nên khoá bằng nguyên tắc chứ không chỉ vá một tên: bài kiểm mới duyệt **mọi** `icon('X')`/`ic('X')` trong `src/*.js` và **mọi** `data-ic="X"` trong HTML gốc — tên nào không có trong `P` là đỏ (thấy 35 tên được gọi, 78 tên trong bảng).
2. **Hai nút chỉ-icon vẽ bằng ký tự chữ ✕** trong khi mọi nút đóng/xoá khác đổ svg: nút xoá bình luận (`cz-app.js`) và nút đóng hộp "Tạo tủ truyện" (`my-space.html`). Đã đổi cả hai sang svg `x`; `cz-space.js` thêm vòng đổ `[data-ic]` qua `CZ.icon` như `cz-home`/`cz-story` vẫn có — thiếu vòng này thì nút thành ô rỗng.
3. **Bìa dự phòng 📖 là emoji** (thẻ "đọc tiếp" khi truyện không có ảnh bìa): Apple/Google/Windows vẽ ba mặt ba kiểu, lệch hẳn ngôn ngữ icon nét đơn sắc của web. Đã thay bằng svg `book` cùng bộ, màu `var(--mut)`, luật `.personal-cover-fallback` đổi từ căn `font-size` emoji sang căn svg 26px.

Những ký tự chữ **cố ý giữ lại** vì là dấu ấn typography chứ không phải icon lạc bộ: ★ điểm số, ✓ trong nhãn "Đã lưu" / tick phản ứng, ↗ aria-hidden ở cuối nhãn nút, ⌘K trong `<kbd>`, ↑ đồng hồ tiến độ của `#toTop` (thiết kế đã duyệt ở 1.25). Nút ⏸/▶ của hero kiểm lại thì **đã** đổ svg `pause`/`play` từ trước — không phải bệnh.

Bài mới `tests/t_icons.js` (tổng **130** bài). **4/4 đột biến đỏ**: xoá `database` khỏi `P`, trả nút xoá bình luận về ✕ chữ, bỏ vòng đổ `[data-ic]` của cz-space, trả bìa dự phòng về 📖. `my-space.html` đổi ⇒ đã chạy `npm run og`; `CZ_SW_VER` **v30 → v31**; `cz-app.js` built 110,2 kB chạm **ngưỡng cảnh báo 110 kB** (trần cứng 125 kB còn xa — cảnh báo dung lượng không làm hỏng build, như cz-home 32 kB đã cảnh báo từ trước); audit vẫn 24 màn · 0 axe; suite **130/130, thoát 0** (`/tmp/s15.txt`).

---

### 1.30. Tag trạng thái và cờ "Mới": một chữ tiếng Anh lọt lưới, hai sắc tím lệch nhau, bốn mã màu nằm rải

Người dùng hỏi riêng hệ **tag/huy hiệu** (trạng thái, cờ mới) đã ổn chưa. Kiểm kê toàn bộ hệ từ vựng huy hiệu — `.spill.t-*` trên bìa thẻ, `.pill` (khoá mật mã, thiếu slug), `.nflag` "Mới" của rail, băng dọc góc thẻ `.nw-bookmark`, huy hiệu đếm `.badge-newchap`, tag hero `.hb-st`, nhãn "Tình trạng" ở trang truyện và trang tác giả — ra ba bệnh và hai điểm lành:

**Bệnh 1 — băng góc thẻ viết chữ tiếng Anh "NEW".** Web đã Việt hoá toàn bộ copy nhưng băng dọc đỏ trên thẻ truyện mới thêm vẫn là `NEW` (hai nơi render: thẻ lưới `cz-app` và khối truyện cùng tác giả `cz-story`). Đổi thành **MỚI** — vẫn vừa băng 22×56 (ba chữ cái viết dọc upright).

**Bệnh 2 — màu trạng thái là mã literal nằm rải, và "sắp" có HAI sắc tím.** `.spill.t-done/.t-run/.t-soon` đè trên ảnh bìa từng khai ba mã hex thẳng trong luật (`#a9dcc0`/`#e7cd9a`/`#c3bce8`), còn `.pill.soon` trên bìa khai một màu tím **gần trùng nhưng lệch** (`#d8d4ea`) — cùng một trạng thái "Sắp ra mắt" mà pill và spill hai sắc khác nhau. Nay về bốn token: `--st-done/--st-run/--st-soon` (pill.soon gộp về `--st-soon`) và `--tx-inv` cho mực trắng của băng/huy hiệu (thay hai `#fff` literal). Mỗi mã hex chỉ còn xuất hiện đúng một lần trong `cz.css` — chỗ khai báo token.

**Bệnh 3 (tiềm năng, khoá trước khi xảy ra) — từ vựng trạng thái hai đầu có thể lệch nhau.** Mặt web có `STATUS_LABEL` ba nhãn; bàn biên tập có `stOpts` ba lựa chọn. Nay *khớp*, nhưng không có gì giữ chúng khớp — admin thêm trạng thái thứ tư hoặc đổi chữ là thẻ web hiện một đằng, bộ lọc admin một nẻo. Bài kiểm mới parse **cả hai phía** và đòi trùng khít.

**Hai điểm lành, giữ nguyên có chủ đích:** (a) cờ `.nflag` "Mới" trên **mọi** mục của rail "Mới cập nhật" — thoạt nhìn thừa (mục nào trong rail "mới" chẳng mới), nhưng đây là thiết kế đã chốt ngày 21/11 ("mỗi mục có nhãn chương + cờ MỚI", `t_home.js` khoá) nên không tự ý bỏ; (b) `statusCls()` ánh xạ chữ cũ "tạm dừng" vào nhãn "Sắp ra mắt" — sản phẩm chỉ có đúng ba trạng thái, không nhãn nào diễn đạt đúng "tạm dừng"; ánh xạ hiện tại là lựa chọn ít sai nhất, ghi nhận ở đây như một khoảng trống từ vựng nếu sau này admin cần trạng thái thứ tư.

Bài mới `tests/t_status_tags.js` (tổng **131** bài) khoá cả năm mục trên. **5/5 đột biến đỏ**: trả `.spill.t-run` về hex, trả sắc tím lệch cho `.pill.soon`, trả băng về "NEW", đổi nhãn web thành "Sắp ra" cho lệch admin, trả `.badge-newchap` về `#fff`. `t_wcag_tokens` vẫn đạt (giá trị màu không đổi, chỉ đổi chỗ khai báo); `CZ_SW_VER` **v31 → v32**; audit 24 màn · 0 axe; suite **131/131, thoát 0** (`/tmp/s16.txt`).

---

### 1.31. Băng "MỚI": chữ Việt có dấu mà xếp dọc đứng từng ký tự thì nát — đổi sang xoay như gáy sách

Ảnh chụp người dùng gửi (thẻ truyện trên lưới) chỉ đúng chỗ xấu: băng đỏ góc thẻ sau khi Việt hoá "NEW" → "MỚI" ở §1.30 trông tệ hơn bản tiếng Anh. Nguyên nhân không nằm ở chữ mà ở **kiểu xếp**: băng vốn dùng `text-orientation: upright` — mỗi ký tự đứng thẳng, xếp chồng từ trên xuống. "NEW" ba chữ không dấu thì ổn; "MỚI" có chữ **Ớ mang hai dấu** (móc + sắc) thì ở 10px các dấu chồng lên nhau thành một đám mờ, khoảng cách chữ cũng rời rạc như ba ký tự lẻ loi.

Đợt này đổi sang `text-orientation: mixed`: cả từ **xoay 90° đọc từ trên xuống như chữ trên gáy sách** — dấu xoay theo chữ nên nét vẫn sắc ở cỡ nhỏ, và hợp nghĩa hơn hẳn: bookmark kẹp vào mép bìa thì chữ trên nó đọc như gáy sách. Kèm ba chỉnh nhỏ: cỡ chữ nhích từ `--fs-min` (10px) lên `--fs-kick` (10,5px) vì chữ xoay chịu đọc tốt hơn một chút, giãn chữ `.14em → .09em` (tracking chữ đứng khác chữ xoay), bỏ `translate: 0 -1px` (món bù đó chỉ cần cho dòng dọc đứng).

Khoá vào `t_status_tags.js`: băng phải `text-orientation: mixed` và **toàn cz.css không được còn `upright`** — đột biến trả về upright đỏ ngay. `CZ_SW_VER` v32 → v33; suite **131/131, thoát 0** (`/tmp/s17.txt`). Bài học ghi lại cho các vòng sau: **kiểu chữ dọc phải chọn theo bảng chữ cái** — upright chỉ an toàn với chữ không dấu; tiếng Việt có dấu thì xoay cả từ.

---

### 1.32. Cổng 18+: khung chặn kín nhưng tiêu điểm mở hộp rơi thẳng vào nút XÁC NHẬN

Soi lại toàn luồng xác nhận 18+ theo yêu cầu người dùng. Phần **chặn** làm tốt từ trước và giữ nguyên: ba cửa vào nội dung đều hỏi (`openChapterURL` — không đẩy chương vào lịch sử khi chưa xác nhận; nút đọc hoá "chốt" `#adultGate`; `enterReader` — dán thẳng URL `/reader/…` cũng không nạp nội dung); lựa chọn nhớ vào `ssochuz-confirmed18` **có hạn 12 tháng** rồi hỏi lại; Esc/nút "Quay lại"/bấm màn che đều là lối thoát an toàn; hộp dùng `CZ.modal` nên sẵn có bẫy Tab, `aria-modal`, tên hộp thoại tự nối từ `.mh h4`.

Nhưng có một lỗ **hành vi** chứ không phải lỗ chặn: luật rơi tiêu điểm của `CZ.modal` là "ô nhập liệu hoặc nút đầu tiên **không phải nút đóng**". Hộp 18+ xếp "Quay lại" (`data-close`) trước, "Tôi đã đủ 18 tuổi" sau ⇒ hộp vừa mở, **tiêu điểm đã nằm trên nút xác nhận** — một phím Enter theo thói quen (hoặc đọc màn hình lướt nhanh) là mở khoá nội dung người lớn không chủ ý. Với cổng tuổi, hành động mặc định phải là hành động an toàn. Sửa hai chỗ: `CZ.modal` nay tôn trọng cờ `[data-autofocus]` (cơ chế chung, hộp nào cần thì gắn), và hộp 18+ gắn cờ đó vào nút "Quay lại" — Enter vô tình giờ chỉ đóng hộp.

Kèm một vết sót của đợt 1.30: huy hiệu `18+` (trên bìa thẻ và ở trang truyện) vẫn còn **hai `#fff` literal** — nay về `var(--tx-inv)` như mọi huy hiệu chữ trắng khác.

Bài mới `tests/t_adult_gate.js` khoá bốn điều (tiêu điểm an toàn, ba cửa chặn, hạn 12 tháng, mực token). **4/4 đột biến đỏ**: bỏ cơ chế `data-autofocus`, gỡ cờ khỏi "Quay lại", hở cửa `enterReader`, trả `#fff` cho `.b18`. `CZ_SW_VER` v33 → v34; audit 24 màn · 0 axe; suite **132/132, thoát 0** (`/tmp/s18.txt`).

---

### 1.33. Hộp 18+ đẹp lên: huy hiệu nhận diện ở đầu hộp, bỏ đoạn văn thừa, thêm chú thích thật

Ảnh người dùng chụp hộp xác nhận 18+ kèm câu "sửa cái này đẹp đẹp lên xíu". Soi lại thấy ba chỗ làm hộp trông nhạt và thừa:

1. **Đầu hộp trơn chữ.** Tiêu đề "Nội dung dành cho người trưởng thành" đứng một mình — hộp thoại về nội dung 18+ mà không mang một dấu 18+ nào, trong khi chính web đã có ngôn ngữ huy hiệu `18+` riêng (trên bìa thẻ, ở trang truyện). Nay đầu hộp mang huy hiệu đó, **to hơn một nấc** cho xứng vai tiêu đề (24px, bo 6px), căn giữa dọc cạnh tiêu đề — nhận diện tức thì, không phải đọc mới hiểu.
2. **Đoạn văn thứ hai lặp lại đúng câu chữ của nút bấm** ("Tôi xác nhận mình đã đủ 18 tuổi…" rồi nút "Tôi đã đủ 18 tuổi") — đọc hai lần cùng một câu, hộp dài ra vô ích. Bỏ đoạn lặp; câu khẳng định sống ở nút, nơi nó thuộc về.
3. **Chỗ trống đó thay bằng thông tin thật**: dòng chú thích nhỏ mờ "Xác nhận một lần, nhớ trên máy này 12 tháng." — người dùng biết trước điều sẽ xảy ra, khỏi thắc mắc vì sao lần sau không bị hỏi.

Luật CSS khoanh theo `#cz18plus` nên tám hộp thoại khác không đổi một pixel. Khoá vào `t_adult_gate.js`: đầu hộp phải có huy hiệu, đoạn lặp không được quay lại, dòng chú thích và hai luật CSS phải tồn tại. **3/3 đột biến đỏ**. `CZ_SW_VER` v34 → v35; suite **132/132, thoát 0** (`/tmp/s20.txt`).

---

### 1.34. Chữ trong bàn biên tập: ~50 câu dài dòng rút gọn, giữ nguyên ba câu sentinel

Người dùng yêu cầu "tinh gọn lại các câu từ trong admin panel". Kiểm kê 772 chuỗi tiếng Việt ≥12 ký tự trong nguồn admin (mockup + bảng thay thế + JSX) rồi viết lại **~50 câu** theo ba bệnh lặp lại:

1. **Nói vòng.** "Chọn tệp rồi gõ KHÔI PHỤC trong hộp thoại xác nhận thì mới ghi KV" → "Chọn tệp rồi gõ KHÔI PHỤC để xác nhận ghi KV"; "Nhật ký giữ 200 thao tác gần nhất trên KV · mỗi dòng do Worker ghi khi thao tác thành công" → "…· Worker ghi khi thành công"; hintUploader, cảnh báo quota, lỗi DOCX, cảnh báo chương không cuối bộ… đều bớt 20–40% chữ mà không mất nghĩa vận hành.
2. **Lặp ý giữa câu và nút.** Hộp lỗi nối Worker từng viết "Sai ADMIN_KEY hoặc Worker lỗi. Thử lại, hoặc chọn chế độ chỉ đọc." trong khi hai nút bên dưới đã tên đúng như thế — còn "Sai ADMIN_KEY hoặc Worker lỗi."; đoạn "Tôi xác nhận…" kiểu lặp nút cũng bị cắt ở các hint.
3. **Tên hạ tầng lọt câu chữ.** "Chưa đọc được /api/admin/kv. Bấm Đọc lại KV…" → bỏ path API; "đang lưu trong Cloudflare KV" → "đang nằm ở KV" (admin hiểu KV là gì, không cần họ đầy đủ giữa câu).

**Ba câu cố tình KHÔNG đụng** vì là sentinel đã bị test cũ khoá để nhận diện trạng thái: "Chưa có bộ nào trong KV", "Chưa có phiếu nào trong KV", "Chưa có lượt đọc nào…" (t_admin_no_demo / t_admin_rail / t_admin_stats_fix) và cụm "cân nhắc dời thao tác" của banner quota (t_admin_kv_chip) — rút gọn chúng là phá mốc đo của bài khác. Hai cụm khác phải giữ nguyên chữ vì test khoá: "chưa có nội dung" và "BẬT nhưng chưa có nội dung" — câu mới viết quanh chúng.

**Một phát hiện quan trọng về quy trình:** `admin.html` là **artefact build** (sinh từ `mockup/ssochuz-admin-mockup.html` + `tools/admin_prod_replacements.json`) — bản sửa tay vào admin.html bị build đè mất trắng; mọi câu phía mockup phải sửa ở nguồn sinh. Bài mới `tests/t_admin_copy.js` khoá bốn điều: câu mới có mặt trong admin.html/admin.js **sinh ra** (bundle escape `\\u`/`\\x` phải giải trước khi soi), câu cũ biến mất, sentinel còn nguyên, ngân sách chữ ≤38.100 ký tự. **3/3 đột biến đỏ** (trả câu dài ở mockup, ở json, ở JSX). Kèm: hai hash CSP của inline script trong `_headers` phải thay theo nội dung mới (check_csp bắt). Tổng chữ: **38.895 → 38.01x** (giảm ~880 ký tự, riêng ~50 câu viết lại ngắn hơn trung bình ~30%); `CZ_SW_VER` v35 → v36; suite **133/133, thoát 0** (`/tmp/s23.txt`).

---

### 1.35. Soi lại bàn biên tập: một label mồ côi, chữ Anh lọt nhãn, và 11 màu literal

Người dùng yêu cầu "coi admin panel có chỗ nào còn chưa đạt, xấu UI UX và sai hoặc lỗi ko". Quét bốn hướng trên bản sinh ra (`admin.html`, `admin.js`, `admin.css`): điều khiển không tên truy cập, hover thiếu focus, màu literal, chữ tiếng Anh lọt giao diện Việt.

**Kết quả quét — ba hướng sạch hoặc báo động giả:**

1. **Nút không tên truy cập: 0.** Mọi nút icon trong bàn biên tập đều có `aria-label` hoặc chữ trong nút — các đợt §1.17–§1.33 đã phủ.
2. **"34 selector hover thiếu :focus-visible": BÁO ĐỘNG GIẢ.** `admin.css` có luật toàn cục `body.admin :focus-visible { outline: 2px solid var(--a-acc); … }` — mọi điều khiển trong bàn biên tập đều nhận vòng focus bất kể có luật riêng hay không. Quét theo cặp selector từng trang (như `t_focus_parity.js` làm với trang công khai) không áp dụng được ở đây.
3. **"id trùng lặp": BÁO ĐỘNG GIẢ.** Các cặp `id="…" ` trùng là chuỗi trong template JS (mỗi lần render một pane khác nhau), không phải hai phần tử cùng sống trong DOM.

**Bốn bệnh thật đã chữa:**

1. **Label mồ côi của ô gõ xác nhận.** Hộp xác nhận mạnh (`confirmBox` mức nguy hiểm) có `<label>Gõ chính xác để xác nhận</label>` KHÔNG kèm `for`, trong khi ô nhập mang `id="confirmPhrase"` — label không gắn vào input nên trình đọc màn hình rao ô nhập không tên, và bấm vào chữ không nhảy tiêu điểm vào ô. Sửa tại mockup: `<label for="confirmPhrase">`.
2. **Chữ Anh lọt nhãn nút / đầu cột.** Nút "Flush stats cache" (×2 nguồn: inline script mockup VÀ `SettingsPanel` trong `OperationalPanels.jsx` — bản JSX từng lọt lưới vì §1.34 chỉ soát mockup + bảng thay thế) → "Flush bộ đếm đọc"; hộp xác nhận + toast lỗi trong `main.jsx` đổi theo cho khớp. Đầu cột bảng kiểm phiếu `Views/Votes/Voters` → `Lượt đọc/Phiếu/Người bầu`; bảng prefix KV `Prefix/Keys/Không metadata` → `Tiền tố/Khoá/Thiếu metadata`. Test `t_admin_writes.js` khoá regex nhãn cũ được cập nhật trong cùng commit.
3. **11 màu literal trong `admin.css`** vi phạm luật "token only" của `src/`: `#1a1113` (mực tối đè nền accent — 8 chỗ dùng), `#fff` trong `color-mix`, `#8ab4d8` và `#b3a3e0` (hai tông huy hiệu xanh/tím). Gộp về bốn token mới `--a-on-acc`, `--a-inv`, `--a-tone-blue`, `--a-tone-violet`; mỗi hex nay chỉ còn đúng một lần ở chỗ khai báo.
4. **Test mới `t_admin_ui.js`** khoá cả bốn nhóm: label `for` trong bản sinh, vắng nhãn Anh (soát cả `admin.js` đã unescape — chính lỗ hổng "chỉ soát admin.html" từng để lọt nút JSX), số lần xuất hiện mỗi hex ≤ 1 + token khai báo đúng giá trị, và luật focus toàn cục `body.admin :focus-visible` phải còn (vì mọi kết luận "hover-thiếu-focus là báo động giả" đều dựa vào nó — ai gỡ luật này là các khảo sát sau sai hết).

**Nợ ghi sổ, chưa chữa (có lý do):**

- **`window.confirm/prompt/alert` gốc của trình duyệt** trong `ChapterEditor.jsx` (4 chỗ) và `BookEditor.jsx` (1 chỗ): hộp thoại gốc không theo theme, không canh kích thước, nhưng **4 file test đang stub thẳng `w.confirm`/`w.prompt` trên jsdom** (`t_admin_book_integrity`, `t_admin_chapter`, `t_admin_docx`) — thay bằng modal tuỳ biến phải viết lại cách test điều khiển luồng, rủi ro cao hơn lợi ích; để thành một đợt riêng.
- **"Vào Dashboard"** ở khu cổng đăng nhập: "Dashboard" là danh từ riêng chỉ khu điều hành trong đầu người dùng quản trị — chờ người dùng quyết.

**Sự cố quy trình trong đợt:** sandbox bị dựng lại giữa chừng nên commit §1.34 (`19a8060`) mất khỏi local dù đã nằm trên remote/PR #120 — phải `fetch` + dựng lại branch từ `origin/arena/ac65e0fd-ssochuz` rồi ráp việc §1.35 lên; file sinh (`admin.js`, `_headers`) xung đột được giải bằng cách checkout bản §1.34 rồi rebuild từ nguồn đã hợp nhất. Bài học: sau khi sandbox dựng lại, luôn so `git log` local với `git ls-remote` trước khi làm tiếp.

---

### 1.36. Mài thẩm mỹ bàn biên tập: thang chữ lửng, nút hover giật cục, bo góc lệch token

Người dùng yêu cầu "xem chỗ nào trong admin panel cần thay đổi giao diện để đẹp hơn". Đợt này không sửa cái gì "sai" — sửa ba thứ **xấu mà không công cụ nào bắt**: axe không đo thang chữ, test ngân sách không đo transition, mắt thường chỉ thấy "sai sai" mà không gọi tên được.

1. **Thang chữ lửng — 44 chỗ.** `admin.css` từng dùng NĂM cỡ chữ nửa pixel: `13.5px` (×20), `12.5px` (×14), `11.5px` (×7), `10.5px` (×2), `14.5px` (×1) — rải cả trong `font-size:` lẫn shorthand `font:` (quét lần đầu chỉ bắt được dạng `font-size:`, bản build vẫn còn 6 chỗ lửng trong `font:500 13.5px/1` — bài học: quét shorthand nữa). Chữ nửa pixel render mờ hơn trên màn hình không retina và phá kỷ luật thang chữ. Dẹp hết về số nguyên: 13.5→13, 12.5→12, 11.5→11, 10.5→10, 14.5→14. Riêng `border:1.5px dashed` của khung thả tệp GIỮ NGUYÊN — nét đứt mảnh là chủ ý, luật chỉ soi font.
2. **Nút hover giật cục.** `.btn` là điều khiển bị chạm nhiều nhất bàn biên tập nhưng là khối đổi màu DUY NHẤT không có `transition` — nav, bảng, chip, todo quanh nó đều mượt 120ms, riêng nút đổi nền tức thì. Thêm `transition:background-color/border-color/color var(--t-fast) var(--a-ease)` vào khối cơ sở (không phải khối `:hover` — transition phải nằm ở trạng thái gốc thì cả lúc rê vào lẫn rê ra đều mượt). Khối `prefers-reduced-motion` toàn cục có sẵn nên transition mới tự bị triệt với người bật giảm chuyển động, không cần luật riêng.
3. **Bo góc điều khiển lệch token.** Năm nút/toggle nhỏ từng khai literal `4px`/`5px`/`6px` trong khi token `--a-r-sm:6px` tồn tại — cùng một hàng điều khiển mà bo góc không khớp nhau 1–2px, chính là loại "xấu" khó gọi tên. Đưa hết về `var(--a-r-sm)`. (Các giá trị `3px` của thumbnail truyện và đầu cột biểu đồ là chủ ý tỷ lệ theo vật nhỏ — giữ.)

**Sự cố tự bắt được khi đột biến:** lần chèn transition đầu tiên bằng script đã đặt nó SAU dấu `}` đóng khối (`box-shadow:none};transition:…`) — CSS chết âm thầm, minifier nuốt, không test sẵn nào đỏ; chỉ test mới của chính đợt này bắt được. Sửa tay lại dòng 196.

Test mới **`t_admin_polish.js`**: soi cả src lẫn bản build (0 cỡ lửng), đòi transition `.btn` dùng đúng token, cấm literal 4/5/6px quay lại. Đột biến **3/3 đỏ** (đo sạch — lần chạy đầu quên phục hồi giữa các đột biến nên kết quả nhiễu, đã chạy lại từng con một). `CZ_SW_VER` v38.

---

### 1.37. Trang chủ + bảng tìm: hero hết mảng trống, ⌘K mở ra là có việc làm ngay

Người dùng yêu cầu "check xem trang chủ và Menu còn chỗ nào cần cải thiện UI UX ko? Nếu có thì hỏi ý + tìm hiểu open source UI UX elements". Đã hỏi ý trước khi làm (người dùng chọn: làm cả ba nhóm việc, còn hướng menu thì **xem mockup trước khi quyết**), và tra giấy phép ba thư viện trên registry npm TRƯỚC khi nhận làm căn cứ — bài học §1.22 (hover.css bị loại vì `license: None`):

| Thư viện | Phiên bản | Giấy phép | Dùng làm gì |
|---|---|---|---|
| `cmdk` (pacocoursey) | 1.1.1 | **MIT** | Pattern bảng lệnh: mở ra là có nhóm "gần đây" + gợi ý, không phải tờ giấy trắng |
| `vaul` (emilkowalski) | 1.1.2 | **MIT** | Pattern bottom-sheet: trượt lên từ đáy + núm kéo-thả để đóng |
| `react-loading-skeleton` | 3.5.0 | **MIT** | Đối chiếu cách skeleton thích ứng — repo đã tự làm từ §1.28 nên không cần |

Cả ba là component React; web này là vanilla JS nên **chỉ mượn pattern, không cài thư viện** (thêm React vào trang chủ để đổi một bảng tìm là trả giá quá đắt về ngân sách).

**1 · Hero là khối duy nhất không có khung chờ.** §1.28 đã gắn skeleton cho bốn khối (Mới cập nhật · Đáng xem · Ranking · Lịch) nhưng hero — khối TO NHẤT, đập vào mắt đầu tiên — vẫn chỉ được dựng sau khi registry về. Đo bằng jsdom với fetch trễ 1,2 giây: ở mốc 250ms, `#hero` có `childElementCount = 0` trong khi bốn khối kia đã có 227–600 ký tự khung chờ ⇒ một dải trống cao `clamp(380px, 42vh, 480px)` nằm trên đầu trang, đọc thành "trang hỏng". Nay `homeSkel()` vẽ `.hsk-hero` đúng hình dạng banner thật (cột chữ | quạt 5 bìa) và **chép đúng số đo của `.hero .hb-grid`** (max-width, padding 22/24/16, tỉ lệ cột `.84fr/1.16fr`, gap 32px, min-height) — vì khung chờ sai hình dạng thì chỉ đổi "mảng trống" lấy "cú nhảy bố cục", tức chữa một bệnh bằng một bệnh khác. Khổ ≤640px banner về một cột nên khung chờ cũng phải về một cột. Chỉ vẽ khi `#hero` thật sự rỗng (không ghi đè banner đã dựng khi quay lại tab), mượn lớp `.skel` sẵn có nên shimmer và luật `prefers-reduced-motion` không phải viết lại.

**2 · Bảng tìm ⌘K: chưa gõ gì thì hiện một danh sách phẳng 24 bộ xếp theo SỐ CHƯƠNG.** Đính chính một nhận định sai của chính tôi lúc mới rà: tôi tưởng bảng tìm mở ra "trống trơn" — jsdom cho thấy nó có 24 kết quả, nhưng thứ tự đó (nhiều chương nhất trước) với người vừa quay lại thì gần như ngẫu nhiên, và không có gì là CỦA RIÊNG họ. Theo pattern cmdk, nay thêm hai nhóm trên cùng: **"Tìm gần đây"** (5 cụm trong `localStorage`, bấm một cụm là ĐIỀN vào ô rồi tìm lại chứ không rời bảng, kèm nút Xoá) và **"Đọc tiếp"** (3 bộ lấy từ `CZPersonal.progressRows()` — cùng nguồn và cùng thứ tự `updatedAt` với dải Đọc tiếp trên trang chủ, không nhân bản logic sắp xếp ra chỗ thứ hai). Nhóm **"Tất cả truyện"** vẫn giữ nguyên 24 bộ nên không mất lối vào cũ; khi ĐÃ gõ thì y như trước (một danh sách phẳng) để không chèn gì làm chậm mắt. Hai chỗ phải sửa theo mà nếu bỏ sót sẽ thành lỗi im lặng: phím ↑/↓ phải kẹp theo `jumpOpts` (mọi mục chọn được) chứ không theo `jumpList` (chỉ truyện) — kẹp sai là phím ↓ đứng lại ở nhóm đầu; và `paintLast()` phải chọn theo `[role="option"]` chứ không theo thẻ `a` — vì chip "Tìm gần đây" là `<button>`. Nhóm bọc `role="group"` + `aria-label` theo đúng ARIA listbox.

**3 · Năm nút thanh đọc chỉ có `title`.** `title` là tooltip, không phải tên truy cập đáng tin (không hiện trên máy chạm; và `title="Đánh dấu chương (B)"` khiến trình đọc màn hình đọc luôn cả phím tắt trong khi `aria-keyshortcuts` đã khai — đọc trùng là nhiễu). Nay năm nút `#rdBack/#rdToc/#rdMark/#rdSet/#rdFocus` có `aria-label` sạch, và `rdMark` đổi `aria-label` theo trạng thái (trước đây chỉ đổi `title`). Nút thích/theo dõi đã làm đúng sẵn (`title` + `aria-label` song song) nên chỉ việc theo mẫu đó.

**4 · Một báo động giả của chính công cụ rà.** `tools/scan_uiux.js` báo `<textarea#shelfDescription>` "KHÔNG TÊN", nhưng `my-space.html` có `<label class="fl" for="shelfDescription">Mô tả</label>` ngay dòng trên — hàm `nameOf()` chỉ xét `el.tagName === 'INPUT'` nên TEXTAREA/SELECT rơi thẳng xuống nhánh "không tên". Đã sửa công cụ (xét cả ba thẻ); sau khi sửa, `scan_uiux.js` báo **0 lỗi trên cả 6 trang**. Bài học: khi công cụ báo lỗi, việc đầu tiên là đọc mã của công cụ — báo động giả làm người ta đi sửa thứ không hỏng, và tệ hơn là làm mất tin những cảnh báo thật.

**Menu di động: CHƯA đổi, chờ quyết định.** Drawer trượt trái hiện tại đã đúng APG (bẫy focus, Esc, scrim, `aria-expanded`, `aria-controls`, `aria-current="page"`, trả focus về nút mở) nên không có lỗi để sửa; câu hỏi là có đổi hướng tương tác không. Đã dựng **`mockup/ssochuz-menu-mockup.html`** — ba khung điện thoại 375×700 chạy được thật (mở/đóng, kéo núm xuống để đóng, Esc), dùng đúng bảng màu và cỡ điều khiển của `cz.css` để quyết định dựa trên thứ sẽ lên web chứ không phải bản vẽ đẹp riêng; kèm bảng so sánh 8 tiêu chí. Khuyến nghị là **B · bottom-sheet**: được lợi ích một-tay của phương án C mà không lấy vĩnh viễn 62px màn hình, không phải sắp lại `NAV`, và `cz.css` đang ở 89% trần nên thêm một thanh cố định là phải tách tệp. Phương án C (thanh nav dưới theo Material 3) vẫn dựng sẵn trong mockup nếu người dùng thích cảm giác "app đọc truyện".

**Giá phải trả, nói thẳng:** `cz-app.js` 110,2 → **112,4 kB** (90% trần 125 kB, vượt ngưỡng CẢNH BÁO 110 kB — không vượt trần nên build vẫn xanh). Đã đòi lại một phần bằng cách gom ba lần lặp chuỗi nhóm vào một helper `grp()` (chỉ tiết kiệm 0,1 kB — chuỗi HTML vốn đã ngắn). `cz.css` 173,0 → 174,3 kB (89% trần 195 kB). `cz-home.js` không đổi cỡ (32,5 kB, 93% trần 35 kB) vì khung chờ hero chỉ thêm ~0,3 kB nguồn.

Bài khoá mới `tests/t_home_palette.js`: so số đo `.hsk-hero` với `.hero .hb-grid` trên 5 thuộc tính (để không ai "sửa" khung chờ thành một hình dạng khác), bắt mobile một cột, rồi chạy jsdom ba màn — fetch chậm (hero phải có 5 bìa khung chờ, bốn khối kia vẫn skeleton), fetch thường (khung chờ phải biến mất, banner thật có slide), và palette (đủ nhóm, chip điền cụm, Xoá thật trong localStorage, Enter lưu cụm, phím ↓ tiến qua nhóm). **Đột biến 6/6 đỏ.** Hai lỗi của CHÍNH bài kiểm đã tự bắt: `indexOf('.hsk-hero {')` bốc nhầm bản mobile (nằm TRƯỚC bản gốc trong tệp) nên kết luận sai rằng khung chờ lệch banner — phải tìm theo dấu hiệu `max-width`; và `win.close()` giữa chừng làm callback lỗi của cz-home.js chạy trên document đã huỷ, khiến bài kiểm chết vì lỗi của nó chứ không phải của sản phẩm. `CZ_SW_VER` v39 · `npm run og` sinh lại 67 trang (truyen.html đổi) · hash CSP thêm cho mockup menu mới.

---

### 1.38. Giữ drawer trượt trái, chữa bốn thứ nó còn thiếu

Người dùng xem `mockup/ssochuz-menu-mockup.html` rồi chốt: **"giữ nav menu cũ đi nhưng cải tiến hơn xíu"**. Vậy không đổi cấu trúc điều hướng (không bottom-sheet, không thanh nav dưới) — chỉ chữa những chỗ bản cũ chưa đạt. Decision được ghi ngay vào đầu mockup để tệp tư liệu không nói ngược với mã.

Rà lại thì drawer hoá ra có **một lỗi a11y thật, không chỉ là thẩm mỹ**:

**1 · Drawer cư xử như modal nhưng không phải hộp thoại.** Nó có scrim phủ trang và khoá cuộn (`body.nav-open { overflow: hidden }`), nhưng phần tử chỉ là `<aside aria-label="Menu điều hướng">`: không `role="dialog"`, không `aria-modal`, và **không bẫy focus** — Tab đi tuột ra trang phía sau, đúng chỗ APG cảnh báo "đánh dấu modal mà không cư xử như modal thì người dùng công nghệ trợ giúp chịu hậu quả nặng". §1.26 đã chữa đúng bệnh này cho ngăn kéo của trang đọc (`t_sheet_modal.js`), §1.22–§1.33 chữa tám hộp thoại — **ngăn điều hướng chính bị sót**. Nay `paintMenu()` gắn `role="dialog"` + `aria-modal="true"` khi MỞ và gỡ khi ĐÓNG (gắn sẵn lúc đóng thì công nghệ trợ giúp quét cây vẫn tưởng có một modal đang chặn trang), bẫy Tab/Shift+Tab hai chiều bằng `dialogFocusables()` sẵn có nên không nhân bản danh sách selector, và kéo focus lọt ra ngoài trở về panel. Listener Esc và Tab **gộp làm một** (cùng điều kiện "panel đang mở") thay vì gắn hai lần.

**2 · Mở menu mà focus không vào panel khi máy bật giảm chuyển động.** `openMenu()` gác việc đưa focus sau `!reduce`. Đưa focus là việc của **điều hướng bàn phím**, không phải chuyển động — người bật giảm chuyển động (hoặc tiết kiệm pin) mở menu mà tiêu điểm vẫn nằm ở nút ☰, phải Tab mò qua cả thanh đầu trang mới vào được; `preventScroll: true` đã đủ để không gây cú nhảy nào. Bỏ điều kiện đó. Đây là loại lỗi mà cả axe lẫn test cũ đều không thấy: `t_mobile.js` chạy đúng kịch bản giảm chuyển động và kiểm menu mở/đóng, nhưng không kiểm tiêu điểm.

**3 · Vùng chạm dưới chuẩn của chính kho này, và cả tệp chưa từng biết safe-area là gì.** Hàng menu 42px, nút đóng 34px — trong khi luật nội bộ là "vùng bấm ≥24px (≥44px khi chạm)" và khối `@media (pointer: coarse)` đã nâng bảy điều khiển khác (chip lọc, sao đánh giá, nút ×…). Nay hàng 46px, nút đóng 44px trên máy chạm. Cùng lúc phát hiện **`grep -c "env(safe-area" src/cz.css` = 0**: trên iPhone có thanh home thì mục cuối của drawer (Đăng xuất) và nút "lên đầu" (`#toTop`, `bottom: 18px` cứng) nằm ngay dưới thanh đó. Cả hai nay cộng `env(safe-area-inset-bottom, 0px)`.

**4 · Mở menu ra không biết mình là ai.** Drawer chỉ có tám mục với nút Đăng xuất; ảnh + tên + email chỉ có ở menu tài khoản trên thanh đầu — thứ mà điện thoại phải bấm thêm một nhịp mới thấy. Nay `paintAuth()` vẽ khối `.mnav-id` vào `#czMnavId` (đặt sau `.mnav-hd`, trước `<nav>`), tái dùng ngôn ngữ thị giác của `.amtop` (ảnh tròn 34px, tên đậm, email mờ, huy hiệu quản trị dùng lại luật `.amtop .role`). Khối này là **span tĩnh, không link/nút** — cố ý, để không tạo một lối vào trùng với menu tài khoản và không đổi số mục điều hướng mà `t_home.js`/`t_mobile.js` đang đếm (`mobileAllLabels.slice(0, desktopLabels.length)` so tên với header web; chèn một `<a>` lên đầu là hỏng phép so đó). Đăng xuất thì xoá ruột `#czMnavId`, không để danh tính người vừa thoát.

**5 · Vuốt sang trái để đóng — lấy phần đáng giá nhất của bottom-sheet mà không đổi cấu trúc.** Pattern kéo-thả của `vaul` (MIT) nhưng theo trục ngang cho khớp hướng trượt: panel dính theo ngón tay bằng `translate3d`, thả quá **60px** thì đóng, `.mnav.drag` tắt transition để không trễ một nhịp. Ba chỗ chắn lỗi: chỉ nhận khi ý định **ngang thắng dọc** theo tỉ lệ 1.4:1 nên cuộn danh sách vẫn bình thường; kéo vào trong bị kẹp ở 0; bỏ qua `pointerType === 'mouse'` (chuột đã có nút X và scrim) và không cướp bấm trên `a, button`. Esc/scrim/nút X vẫn còn nguyên nên bản phím không mất gì.

**Dọn kèm:** `src/cz.css` từng có **hai khối `.mnav-x` cùng selector** — khối đầu khai `transition` rồi bị khối sau ghi đè, tức một phần CSS chết. Gộp lại còn một.

**Giá phải trả:** `cz-app.js` 112,4 → **113,9 kB** (91% trần 125 kB, vẫn trên ngưỡng cảnh báo 110 kB); `cz.css` 174,3 → 175,0 kB (90% trần 195 kB). Đã đòi lại một phần bằng cách gộp hai listener keydown. Nếu cần về dưới 110 kB thì việc đó nên làm thành một đợt riêng (dọn code chết trong `cz-app.js`), không nên trộn vào đợt sửa hành vi.

Bài khoá mới `tests/t_nav_drawer.js`: 26 assertion tĩnh (mã + CSS + bản build) rồi chạy jsdom **hai màn** — máy thường và máy bật giảm chuyển động — kiểm role/aria-modal gắn–gỡ, bẫy Tab hai chiều, focus lọt ra ngoài bị kéo về, Esc trả focus về nút ☰, vuốt 100px thì đóng và transform được dọn, vuốt 30px (dưới ngưỡng) thì **ở lại**, kéo dọc thì không kích hoạt vuốt-đóng. **Đột biến 7/7 đỏ.** Test này tự dính lại đúng lỗi cũ của §1.23: assertion `!/reduce/.test(openMenu)` đỏ oan vì **khớp vào chữ trong chính đoạn chú thích** giải thích ("bản cũ gác sau `!reduce`") — phải bóc chú thích trước khi so; và phép đếm `.mnav-x` phải loại khối trong `@media (pointer: coarse)` vì đó là khối nâng vùng chạm hợp lệ. `CZ_SW_VER` v40.

### 1.39. Quét toàn bộ chỗ chưa đẹp: ba trang trắng suốt lúc chờ, 234 cỡ chữ lửng, và một lỗi do chính đợt này gây ra

Yêu cầu là **"check lại toàn bộ chỗ nào chưa đẹp, chưa slay thì cải tiến đi"**. Không đoán bằng mắt và cũng không dọn theo cảm tính: dựng jsdom với `fetch` trễ 1,2 giây rồi **đếm chữ trong `<main>` của cả chín trang công khai** — trang nào đang chờ mà gần như không có chữ là trang đó trắng. Kết quả đo được (số ký tự chữ / số khung chờ):

| trang | trước §1.39 | sau §1.39 |
|---|---|---|
| `index.html` | 278 · 48 khung | 278 · 48 khung (nhưng **từng chết trắng** — xem mục 6) |
| `truyen.html` | 55 · 14 | 55 · 14 |
| `my-space.html` | 1207 · 0 khung, có spinner | spinner hiện **ngay 250ms đầu** |
| `profile.html` | 179 · 0 khung | spinner + "Đang mở hồ sơ…" ngay 250ms |
| **`tac-gia/`** | **37 · 0 khung** | 12 khung chờ ngang + "Đang tải…" |
| **`couple/`** | **35 · 0 khung** | 12 khung chờ ngang + "Đang tải…" |
| **`chuyen-the.html`** | **99 · 0 khung** | 12 khung chờ dựng đứng + "đang tải…" |
| `boc-bai/` | 143 · 0 khung | **giữ nguyên — không phải lỗi**: HTML tĩnh đã có sẵn "Đang chuẩn bị bộ bài…" trong `#dcBody` |
| `404.html` | 262 · 0 khung | giữ nguyên (trang tĩnh, không fetch) |

**1 · Ba trang lưới trắng đúng bằng thời gian chờ registry.** `CZPeople.init()` và trang chuyển thể đều `await CZ.registry()` với cái lưới RỖNG: KV chậm một nhịp là người đọc nhìn vào một mảng nền, không biết trang còn sống hay đã hỏng. My Space và Hồ sơ thì khá hơn — `statusBlock('load', …)` có spinner sẵn — nhưng lời gọi đứng **SAU** `await CZ.registry()`, nên đúng khoảng chờ đầu tiên (khoảng cần báo nhất) vẫn im lặng; nay đưa lên trước một dòng. Cả bốn trang đều đo lại bằng jsdom ở mốc 250ms với fetch trễ, không suy ra từ mã.

**2 · Cùng một thẻ xám bị dán tay ba nơi.** `.skcard` từng được chép nguyên chuỗi HTML vào từng tệp — sửa một chỗ là lệch hai chỗ kia, và `cz-app.js` đã ở 91% trần nên mọi đoạn lặp đều phải trả bằng byte. Nay có **`CZ.skel(n, cls)`** trong `cz-app.js` (xuất ra `CZ.skel`), cả ba trang gọi nó; `cz-home.js` nhờ vậy bỏ được hai chuỗi dán và **nhỏ đi** (32,5 → 32,2 kB) dù thêm việc.

**3 · Khung chờ sai số đo thì chữ nhảy khi thẻ thật thế chỗ.** `.pcard` của lưới người là thẻ **NGANG**: bìa xếp lớp 44×66px (tác giả 1 bìa = 44px; couple 2 bìa chồng lấn `margin-left: −22px` = 66px), gap 13px, padding `9px 12px 9px 0`, bo 12px. Khung chờ bản đầu vẽ ô vuông 66px cho cả hai trang — đúng với couple nhưng thừa 22px với tác giả, tức cột chữ dịch ngang một cái rất lộ lúc dữ liệu về. Nay `CZPeople.init()` gắn `data-kind` lên lưới **trước khi vẽ**, CSS đổi `--skw` theo đó (44px / 66px) và `.skth` tắt `aspect-ratio: 2/3` kế thừa từ `.skcard .skth` để cao đúng 66px bằng bìa thật.

**4 · 234 cỡ chữ lửng — chữ nửa pixel render mờ và thang chữ vô kỷ luật.** §1.36 đã dọn `admin.css`, nhưng phần còn lại của kho vẫn còn: **185 chỗ** trong CSS công khai (`cz.css` 139 + `cz-reader.css` 46; rải ra 12.5px ×62, 13.5 ×40, 11.5 ×33, 10.5 ×24, 14.5 ×17, 15.5 ×7, 16.5 ×2, 17.5 ×1) và **49 chỗ** nữa trong họ admin. Quy tắc: làm tròn **xuống**, chỉ GIỮ `10.5px` vì đó là `--fs-kick` — sàn có chủ ý cho nhãn in hoa/mono giãn chữ, đã viết thành chú thích trong `cz.css` và dẫn Refactoring UI. Ba chỗ đáng chú ý:

- **Họ admin lọt lưới vì test chỉ soi `admin.css`.** `admin.html` có khối `<style>` RIÊNG sinh từ `mockup/ssochuz-admin-mockup.html` với 48 cỡ lửng, cộng 1 chỗ nữa trong `style="…"` nội tuyến của hộp cảnh báo đổi slug — và **hai chỗ 9.5px** (`.hp-pv-k`, `.hp-pv-n`) còn **dưới cả sàn 10px** mà chính `cz.css` đặt ra. Sửa ở mockup + `tools/admin_prod_replacements.json` (mục 138, blob CSS nhái trang đọc) rồi build lại; `t_admin_polish.js` nay quét cả bốn tệp (nguồn CSS · bản build · `admin.html` · mockup) để không lọt lần nữa. Nhãn in hoa của họ admin vốn đã chuẩn **10px** (`.lb`, `.eyebrow`, `thead th`, `.metric .k`, `.hp-row-lb`…) nên `.ch-recent>.lb` 10,5px về 10px là **khớp thang sẵn có**, không phải thoả hiệp.
- **Chuỗi `font-size:12.5px` đó nằm TRONG một inline script** ⇒ hash CSP của cả `admin.html` lẫn mockup đổi theo: `_headers` xoay hai hash (`+kEu0e9p…` → `m3KLiHPk…` · `pL0w0qq6…` → `9GDEFXfN…`), đã xác nhận hai hash cũ không tệp nào khác cần trước khi bỏ.
- **Hai trang người ghi đè cỡ chữ vô cớ.** `tac-gia/index.html` và `couple/index.html` khai `.people .crumb { font-size: 12.5px }` trong khi `.crumb` toàn site là **13px** — cùng một mẩu bánh mì mà hai trang lệch nửa pixel. Cách chữa không phải làm tròn mà là **xoá hẳn phần ghi đè** để hai trang này dùng đúng luật site; `.people .sub` thì phải giữ cỡ (cz.css chỉ đặt `line-height` cho nó) nên về 13px, đúng bậc `.sechead .sub`. `404.html` giữ 10.5px vì đó là nhãn in hoa giãn chữ `.16em`.

**5 · Nền khung chờ chìm tới mức mất tác dụng.** `--surf2` (#262019) trên `--bg` (#14110e) chỉ chênh **1,17:1** — khối chờ gần như không thấy, trang vẫn trông TRẮNG đúng lúc đang tải. Càng tệ với `prefers-reduced-motion`: dải shimmer bị `animation: none` nên khối chờ chỉ còn đúng màu nền đó. Nay dùng `--surf3` (#322a20) = **1,33:1**, vẫn là một bậc trong thang surface sẵn có nên không khai báo màu mới. Trang đọc có thang token riêng và nền **trung tính** (`body[data-rd]` → `--rd-bg` #121110) nên khối nâu ấm lệch tông; còn `--rd-surf2` nguyên chất thì chỉ 1,18:1. Chữa bằng `color-mix(in srgb, var(--rd-tx) 6%, var(--rd-surf2))` = #2e2c2a, **1,36:1** — ngang bậc ngoài trang mà đúng tông nền đọc (kỹ thuật `color-mix` này repo đã dùng cho `.pill`).

**6 · Lỗi do chính đợt này gây ra — và vì sao nó đáng ghi lại.** Khi thay chuỗi dán bằng helper, `cz-home.js` bị viết thành `var card = one;` trong khi `one` là biến cục bộ của **hàm khác** (`skeleton()`). `ReferenceError: one is not defined` ném giữa `homeSkel()` làm **hỏng cả phần khởi động còn lại của trang chủ** — không phải một chi tiết xấu mà là trang chủ chết. Không phát hiện được bằng cách đọc mã; chỉ lộ ra khi đo lại chín trang sau khi sửa và thấy `index.html` có 1 lỗi. Vì vậy bài khoá mới có hẳn một mục bắt **mọi trang công khai phải chạy 0 lỗi JS khi fetch chậm**.

**Việc cân nhắc rồi KHÔNG làm, kèm lý do:**

- **`aria-busy` cho các lưới đang chờ.** Cả ba trang lưới và hai trang không gian **đã có cues chữ** (`#ppSub` "Đang tải…", `#seriesCount` "đang tải…", `#spaceStatus` + spinner, `#dcBody` "Đang chuẩn bị bộ bài…") và khung chờ đã `aria-hidden`. Thêm `aria-busy` thì phải gỡ ở **mọi nhánh vẽ**; quên một nhánh là công nghệ trợ giúp báo "busy" vĩnh viễn — rủi ro lớn hơn phần được.
- **Đòi lại byte cho `cz-app.js` (91% trần, trên ngưỡng cảnh báo 110 kB).** Đã thử hai hướng có đo đạc: 29 khoá `CZ.*` không nơi nào gọi hoá ra **đều dùng nội bộ** (≥3 lần trong chính tệp đó) nên chỉ gỡ được khoá xuất ≈ 0,6 kB; chuỗi lặp ≥40 byte trong toàn tệp chỉ đáng **614 byte**. Không đủ về dưới 110 kB, mà muốn đủ thì phải tách bundle — việc kiến trúc đó nên thành một đợt riêng, không trộn vào đợt sửa thẩm mỹ.
- **Ba cỡ 6/7/8px trong bản xem trước trang chủ của admin** (`.hp-series-cv` 28×38, `.hp-pv-thumb` 34×46, `.hp-pv-mini` 26×36). Đây là **mô hình tỉ lệ** của bìa thật; chữ bên trong là ba ký tự đầu của tên truyện và đã có `aria-label` riêng ("Ô màu bìa" / "Bìa bị thiếu"). Nâng lên 10px thì chữ tràn khỏi ô 26px. Cùng họ ngoại lệ với bo 3px của thumbnail, đã ghi chú ngay trong `t_admin_polish.js` để không ai "sửa oan".
- **`v2tiptap-prose` và `story-inline-image`** bị `check_css.py` báo "dùng mà chưa định nghĩa": `.rte` đã có luật đầy đủ ở `cz.css:3192` (đây chỉ là class marker TipTap gắn thêm), và ảnh nội tuyến trong chương do `.rtext img` lo — nội dung thật trong `data/` dùng class đó. Không phải bug.

**Dọn kèm:** `tools/check_css.py` không nhận diện tên lớp truyền qua tham số helper nên `.psk` bị đếm oan thành "lớp không ai dùng" (107 → 108); nay bắt cả `CZ.skel(12, 'psk')` lẫn dạng minify `skel(12,"psk")` và về lại đúng mốc 107.

**Giá phải trả:** `cz-app.js` 113,9 → **114,2 kB** (91% trần 125 kB — vẫn trên ngưỡng cảnh báo 110 kB, thêm đúng một hàm `skel` 5 dòng); `cz.css` 175,0 → 175,3 kB (90% trần 195); `cz-reader.css` 42,0 → 42,3 kB (77% trần 55); `cz-home.js` **32,5 → 32,2 kB** (92% trần 35 — helper trả lại byte); tổng 549,7 → 550,2 kB. `admin.html` 229.430 byte (nhỏ hơn trước vì bỏ cỡ lửng). Payload gzip đo lại: trang chủ 93,8/140 kB, trang đọc 114,1/160, admin 115,6/125.

Bài khoá mới `tests/t_skeleton.js` (bài thứ **138**), sáu nhóm: (1) `CZ.skel()` tồn tại, được xuất, có trong bản build, và ba trang **gọi nó chứ không dán chuỗi**; (2) 0 cỡ chữ lửng trong `cz.css` + `cz-reader.css` (nguồn lẫn build) và trong chín trang công khai — chỉ `--fs-kick` 10.5px được ở lại, và phải **còn** chứ không bị dọn oan; (3) số đo khung chờ lưới người: `--skw` 44/66px, cột lưới và `.skth` theo `var(--skw)`, cao 66px bằng `.pth` thật, `aspect-ratio: auto`, `data-kind` gắn trước khi vẽ; (4) `statusBlock('load', …)` đứng **trước** `await CZ.registry()` trong `init()` — so trên nguồn **đã bóc chú thích**, vì chính chú thích của đợt này kể lại thứ tự cũ ("`await CZ.registry()` đứng TRƯỚC mọi lời gọi statusBlock()") nên so thô là đỏ oan, đúng lỗi đã gặp ở §1.23 và §1.38; (5) nền khung chờ `--surf3` + luật pha màu trang đọc; (6) jsdom **chín trang** với fetch trễ 700ms: đếm khung chờ, `data-kind`, `.psk` chỉ ở trang người, `aria-hidden` trên từng khung, cues chữ, spinner của My Space/Hồ sơ, gọi thật `CZ.skel(3,'psk')` và `CZ.skel(0)`, chờ dữ liệu về thì **0 khung còn lại + có thẻ thật**, và **0 lỗi JS**. Chờ phải rộng (3.000ms) vì `dataFetch()` phục vụ nhiều lượt nối nhau, mỗi lượt trễ 700ms — chờ 1.600ms thì đỏ oan bảy assertion. **Đột biến 8/8 đỏ** (bỏ xuất `skel` · `--skw` 44→48 · bỏ `data-kind` · dời `statusBlock` xuống sau registry · `--surf3`→`--surf2` · xoá luật pha nền trang đọc · cấy lại 14.5px · tái diễn `var card = one`). `CZ_SW_VER` v41.

---

### 1.40. Chữ trên trang: hai họ tự host thay cho "máy nào có font nấy"

Yêu cầu là **"t muốn đổi font trên trang, có font nào đẹp hơn ko?"** — tức hỏi **lựa chọn**, không phải ra lệnh một font. Nên không tự ý đổi: đo, dựng bản xem trước trên nội dung thật, đưa bảy ứng viên ra để chọn, rồi mới triển khai. Kết quả được chốt: **`--font-head` = Literata**, **`--font` = Be Vietnam Pro**, áp dụng **cả trang công khai lẫn trang đọc** (đổi token trong `src/cz.css` nên mọi trang hưởng cùng một lúc).

**1 · Chỗ chưa đẹp không phải gu, mà là đo được.** `--font-head` trước giờ là stack serif của **hệ điều hành**: `"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, "Times New Roman", serif`. Nghĩa là macOS ra Iowan, Windows ra Palatino/Georgia, Android ra Noto — ba máy ba kiểu chữ, không kiểm soát được. Tệ hơn: mấy font hệ đó **không đủ bộ dấu tiếng Việt**, nên ký tự thiếu bị vay từ font khác **ngay giữa từ** (chữ nhảy nét, lệch chân chữ). Trong khi nội dung trang là văn tiếng Việt: **1.283 chương** trong `data/book`, một đoạn 430 ký tự đã có hàng trăm chữ cái mang dấu; `--rd-font` của trang đọc lại trỏ thẳng vào `--font-head`, tức đúng chỗ nhìn lâu nhất là chỗ chữ tệ nhất. Còn `--font` là `system-ui` — tử tế, nhưng **Be Vietnam Pro đã nằm sẵn trên đĩa từ r94** (99 kB, 400/500/600 × vietnamese/latin) mà chỉ tuỳ chọn "Sans" của trang đọc dùng tới.

**2 · Bảy ứng viên, đo bằng fontTools trên chính tệp woff2, không tin tên subset.** @fontsource nhà nào cũng có subset tên `vietnamese`, nhưng tên đó không bảo đảm đủ dấu: **Lora thiếu `₫` (U+20AB) ở cả bốn độ đậm**. Chuẩn đem ra đo là **đúng 103 mã** mà `unicode-range` của kho này khai. Cũng kiểm luôn `₫` có đáng để loại Lora không: **0 lần xuất hiện** trong `src/`, `*.html`, `*/index.html`, `data/` ⇒ không đáng.

| ứng viên | giấy phép | phủ dấu Việt | kB (4 độ đậm tĩnh, cả hai bộ) | ghi lại |
|---|---|---|---|---|
| **Literata** | OFL-1.1 | **103/103** | 104 | TypeTogether vẽ cho Google Play Books — tối ưu đọc dài, x-height cao |
| Source Serif 4 | OFL-1.1 | 103/103 | 106 | Adobe, trung tính, an toàn |
| Lora | OFL-1.1 | 102/103 (thiếu `₫`) | 106 | ấm, hơi thư pháp |
| Fraunces | OFL-1.1 | 103/103 | 100 | soft-serif có trục optical-size, cá tính nhất |
| Newsreader | OFL-1.1 | 103/103 | 114 | báo chí, tương phản rõ |
| Inter (sans) | OFL-1.1 | 103/103 | 115 | chuẩn UI, nét đều |
| Lexend (sans) | OFL-1.1 | 103/103 | 59 | vẽ cho khả năng đọc hiểu, không có nghiêng |

**3 · Bản xem trước dựng trên NỘI DUNG THẬT.** `mockup/ssochuz-font-mockup.html` (sinh bằng `tools/gen_font_mockup.py`) chạy **mười khối**, mỗi khối một font, tất cả dùng chung một nội dung: tên truyện thật trong `data/registry.json`, đoạn văn thật chương 1 của *Bake Love Feelings*, và nhãn/nút/huy hiệu/ô nhập/menu thật của giao diện — nên so sánh là ngang giá, không phải lorem. Cột phải mô phỏng đúng số đo trang đọc (`18px/1,8`, cột `720px`). Đường dẫn font trong trang đều **tương đối** vì iframe xem trước không có mạng và mockup phải mở được từ `file://`; font ứng viên nằm ở `mockup/fonts/` (`.gitignore`, tải lại bằng `tools/fetch_preview_fonts.py`), còn hai họ đã chốt nạp thẳng từ `../assets/fonts` — tức bản mockup cho thấy đúng chữ người đọc sẽ thấy.

**4 · Byte: bản variable thắng bản tĩnh, và ba thứ cố ý KHÔNG tải.**

| quyết định | số đo | vì sao |
|---|---|---|
| Literata bản **VARIABLE** trục `wght 200–900` | **62 kB** thay vì 79 kB của ba độ đậm tĩnh | rẻ hơn mà còn vẽ **đúng** cỡ 650/750 (dùng **48 lần** trong CSS); bản tĩnh thì 650 bị làm tròn lên 700 |
| Nghiêng chỉ lấy nét tĩnh **400 + 700** | 54 kB thay vì 64 kB (nghiêng variable) | trang chỉ dùng hai cỡ nghiêng đó: `<em>` trong văn **250 lần**, `<strong><em>` **26 lần** — đếm trên 1.283 chương |
| Thêm nét **700** cho Be Vietnam Pro | **+34 kB** | **59 chỗ** `font-weight:700` của chữ giao diện; không có nét thật thì chữ bị hạ nét hoặc bị vẽ đậm giả |
| **KHÔNG** tải nét 800 | **−34 kB** | luật ghép font của CSS với đích >500 dò lên rồi dò xuống ⇒ 800 (30 chỗ) và 750 (8 chỗ) đều rơi vào nét **700 thật**; khác biệt 700/800 ở nhãn 10px không đáng tiền |
| **KHÔNG** tải bộ `latin-ext` | **−42 kB** | chỉ để phủ **`ā` (U+0101)** — xuất hiện **đúng 1 lần** trong 1.283 chương, ở tên bính âm "Luó Hàng Guān" (*Vượt Khỏi Chân Trời* ch.29). 42 kB cho một ký tự là không mua; ký tự đó rơi về Georgia/Palatino trong stack dự phòng, vẫn là chữ serif tử tế |

Tổng font nay **248 kB** (Literata 116 + Be Vietnam Pro 132), trước đó 99 kB — tức **+150 kB**, đổi lại chữ tiêu đề và chữ trang đọc hết phụ thuộc hệ điều hành và hết nhảy font giữa từ. Font **không** bị tính vào ngân sách payload của `tools/audit_a11y.mjs` (chỉ đếm HTML/CSS/JS), nhưng vẫn là byte người đọc phải tải nên ghi rõ ở đây.

**5 · Phát hành: không nhét vào PRECACHE.** Hai họ chữ nặng 248 kB; nhét vào `PRECACHE` là **mỗi lần cài và mỗi lần tăng `CZ_SW_VER`** (kho shell bị thay mới) người đọc phải tải lại chừng đó — đúng thứ byte mà vòng trước đã cắt `cz-react.js` ra để tiết kiệm 17 kB. Offline vẫn có chữ đẹp nhờ hai lớp sẵn có: mọi GET cùng origin đi qua `swr()` nên font được cất vào `C_SHELL` ngay lần vẽ đầu, và `_headers` nay cho `/assets/fonts/*` **`max-age=31536000, immutable`** (tên tệp mang cả họ chữ, bộ ký tự, độ đậm, kiểu — nội dung không bao giờ đổi tại chỗ) nên lúc kho shell bị thay thì `fetch()` vẫn lấy font từ kho đệm HTTP. Trước đó `/assets/*` chỉ cache **1 ngày**, tức khách quay lại mỗi ngày một lần tải font. Lần đầu chưa kịp tải thì `font-display: swap` cho chữ hiện ngay bằng stack dự phòng — đó là lý do hai token **vẫn giữ** `system-ui` và `Georgia` phía sau họ tự host.

**6 · Hai phát hiện ngoài dự kiến khi quét nội dung thật.** (a) Đúng **một** ký tự trong 1.283 chương rơi ra ngoài `unicode-range` đã khai — `ā` ở mục 4; nay nó là **ngoại lệ duy nhất có ghi giá byte** trong `tests/t_fonts.js`, thêm ngoại lệ mới là phải kèm lý do. (b) 50 ký tự "ngoài dải văn bản" hoá ra là **chữ Thái** (U+0E01 ก …) trong dữ liệu — không font latin nào phủ, và cũng không nên: chúng rơi về font Thái của hệ thống, đúng như emoji.

**7 · Một nghĩa vụ giấy phép bị bỏ quên từ r94.** OFL-1.1 **điều 2** đòi mỗi bản sao font được phân phối phải kèm thông báo bản quyền và **nguyên văn** giấy phép. Be Vietnam Pro tự host từ r94 mà `assets/fonts/` chưa hề có tệp giấy phép nào; nay thêm hai họ nữa nên phải trả dứt điểm: **`assets/fonts/OFL-LICENSES.txt`** (6 kB) chứa thông báo bản quyền và số phiên bản trích **thẳng từ bảng tên (name table) của chính tệp woff2 đang phát hành** — không chép tay, nên không thể sai — kèm nguyên văn OFL 1.1 và danh sách 14 tệp theo từng họ. Tệp không được trang nào nạp nên **0 byte tải**. (Trích ra mới thấy bản Literata phát hành là **Version 3.103;gftools[0.9.29]**, Be Vietnam Pro là **1.002; ttfautohint v1.8.3**.)

**8 · Trang quản trị KHÔNG đổi trong đợt này, và đó là một khoản nợ có tên.** `/admin` **không nạp `cz.css`**: nó tự định nghĩa `--font:'Inter'`, `--head:'Fraunces'`, `--mono:'IBM Plex Mono'` và vẫn `<link>` ra **`fonts.googleapis.com`** — tức còn đúng một request font ra host ngoài, ngược với lý do r94 bỏ `@import` ở trang công khai (và ba họ đó chỉ hiện đúng nếu máy khách tình cờ có sẵn). Phạm vi anh chốt là trang công khai + trang đọc, nên không âm thầm mở rộng; ghi lại đây để làm tiếp: cho admin dùng chung hai họ tự host thì vừa khớp nhận diện vừa bỏ được request ngoài. → **§1.41 đã trả khoản nợ này** (admin-fonts.css bóc từ `src/cz.css`, và nhờ đó siết luôn CSP).

**9 · Số đo chữ — để khỏi đổi mặc định đọc theo cảm tính.** Đọc `head`/`OS/2`/`hmtx` của chính tệp phát hành: Literata có **x-height 0,507 em**, so với Georgia **0,483** · Palatino Linotype **0,469** · Times New Roman **0,447** — tức ở cùng `18px` chữ **cao hơn 5–13%** tuỳ máy trước đó rơi vào font hệ nào. Đọc "đã mắt" hơn là số đo, không phải cảm giác. Be Vietnam Pro **0,530** so với Segoe UI/SF Pro **0,518** và Roboto **0,528** ⇒ chữ giao diện gần như không đổi cỡ, không lo lệch nhịp nút 36px hay nhãn 10px. Gộp hai bộ `vietnamese` + `latin` rồi đối chiếu văn thật: **0 ký tự thiếu** trên 2.500 ký tự chương 1 — xác nhận việc tách bộ không để lọt chữ nào.

Một hệ quả phải nói thẳng: vì chữ nhỉnh hơn nên **số ký tự mỗi dòng** của cột đọc mặc định (`--rd-w: 720px` trừ padding 24px hai bên ⇒ cột chữ 672px, `--rd-size: 18px`, advance trung bình đo trên văn thật **0,479 em**) nay là **~78 ký tự/dòng**, hơi vượt khoảng đọc lý tưởng **60–75**. Tuỳ chọn **"Hẹp" 640px** sẵn có cho **~69** — đúng khoảng. **Chưa đổi mặc định trong đợt này**: đó là quyết định về trải nghiệm đọc chứ không phải về font, và người đọc tự chọn được trong bảng cài đặt (640/720/900). Nếu muốn siết thì hạ `--rd-w` 720 → **680** (~73 ký tự/dòng) là đủ, không cần đụng cỡ chữ. → **§1.41 đã hạ đúng như vậy**, và đo lại cả ba mức: 640/680/820 cho ~69/~73/~90 ký tự/dòng.

Bài khoá mới `tests/t_fonts.js` (bài thứ **139**), mười nhóm: (1) 14 `@font-face` trỏ đúng tệp **có thật trên đĩa** và không tệp nào trong `assets/fonts/` bị bỏ quên (byte chết vẫn bị deploy); (2) tổng dung lượng ≤ 300 kB — ngân sách có chủ ý; (3) **`unicode-range` phải phủ mọi ký tự văn bản thật trong `data/book`** — đọc thẳng 1.283 chương, chuẩn hoá **NFC** (không thì văn bản lưu dạng tách dấu làm mọi font "thiếu" một cách oan uổng), và xét **theo từng nhóm (họ · kiểu · độ đậm)** chứ không gộp cả họ, vì trình duyệt lọc `font-style`/`font-weight` trước khi chọn face; (4) hai token bắt đầu bằng họ tự host và **còn giữ** stack dự phòng; (5) đủ nét thật 400/500/600/700 cho sans, **mọi** face normal của Literata phải là variable 200–900, nghiêng có 400 và 700, và mọi độ đậm CSS đang dùng đều có nét phục vụ (750/800 là ngoại lệ có ghi lý do); (6) không trang công khai hay `src/` nào gọi `fonts.googleapis.com` — quét trên mã **đã bóc chú thích**, vì chính chú thích r94 nhắc tới host đó; (7) `_headers` có khối `/assets/fonts/*` immutable và đứng **sau** `/assets/*`; (8) font không nằm trong `PRECACHE` nhưng nhánh `swr()` cùng origin phải còn; (9) giấy phép OFL đi kèm đủ cả hai họ, có **nguyên văn** giấy phép chứ không phải một đường dẫn, và liệt kê đủ từng tệp; (10) bản build ở gốc không làm rơi face hay token nào. **Đột biến 15/15 đỏ** (url trỏ tệp không tồn tại · thu hẹp `unicode-range` của face normal / face nghiêng 400 / của Be Vietnam Pro 500 · bỏ `"Literata"` khỏi `--font-head` · đổi nét 700 thành 701 · một face và cả hai face normal hết variable · bỏ bộ latin · hạ cache `_headers` về 1 ngày · nhét woff2 vào `PRECACHE` · cấy `<link>` Google Fonts vào `index.html` · xoá tệp giấy phép · xoá dòng bản quyền của Literata · thay nguyên văn OFL bằng một đường dẫn). Một mutant thứ 16 **cố ý xanh**: đổi tiêu đề `--- Literata ---` thành `--- Lora ---` vẫn đạt, vì thứ OFL đòi là THÔNG BÁO BẢN QUYỀN đi kèm chứ không phải cái tiêu đề, và dòng bản quyền vẫn còn đó — ghi lại để không ai tưởng assertion lỏng. Hai mutant đầu tiên **xanh oan** ở bản test thứ nhất và chính chúng buộc phải siết assertion: gộp phủ dấu theo họ thì face nghiêng 700 che mất lỗi của face nghiêng 400, và chỉ đòi "có một face variable" thì một face tĩnh lọt qua. `CZ_SW_VER` v42.

### 1.41. Hai khoản nợ §1.40 để lại: cột đọc ~78 ký tự/dòng, và `/admin` còn gọi chữ ra host ngoài

§1.40 kết thúc bằng hai mục ghi là "nên làm tiếp". Anh trả lời **"2 cai nay bn thay lam sao hop ly thi lam nha"** — tức uỷ quyền quyết định, nên mục này ghi rõ **đã chọn gì, vì sao, và giá của lựa chọn đó** để về sau còn kiểm lại được chứ không phải đoán ý.

**1 · Cột đọc 720 → 680px; KHÔNG đụng cỡ chữ.** §1.40 mục 9 đo ra: Literata có advance trung bình **0,479 em** trên văn thật trong `data/book`, nên cột mặc định 720px − 2×24px lề = **672px** ở `--rd-size: 18px` ra **~78 ký tự/dòng** — ngoài khoảng **60–75** mà cả Material 3 (45–75, khuyến nghị ~65) lẫn Butterick's Practical Typography (45–90, "sweet spot" 60–70) nêu. Có hai cách kéo về: hạ cỡ chữ, hoặc thu cột. **Chọn thu cột**, vì cỡ chữ là thứ người đọc **đã tự chọn** trong bốn mức còn cột thì mặc định ít ai đụng tới; hạ `--rd-size` 18 → 17px để cứu độ dài dòng là sửa trải nghiệm của cả người đang đọc ở 20–22px. `--rd-w: 680px` ⇒ cột chữ **632px** ⇒ **~73 ký tự/dòng**, nằm giữa khoảng.

**2 · Cả ba mức phải đo lại, không chỉ mức mặc định.** Đổi mỗi `--rd-w` thì hai nút còn lại vẫn ở số cũ:

| mức trong bảng cài đặt | trước §1.41 | ký tự/dòng | sau §1.41 | ký tự/dòng |
|---|---|---|---|---|
| Hẹp | 640px | ~69 | **640px** (giữ) | ~69 |
| Vừa — mặc định | 720px | ~78 | **680px** | **~73** |
| Rộng | 900px | ~99 | **820px** | **~90** |

Mức "Rộng" 900px **~99 ký tự/dòng** là quá chỗ mắt còn tìm được đầu dòng — chính nó cũng là một khoản chưa đo của §1.40, chỉ lộ ra khi có con số advance. Rút còn **820px** (~90): vẫn rộng hơn hẳn "Vừa" mà chưa tới mức đó. Trần **95 ký tự/dòng** cho mức rộng nhất được khoá trong bài kiểm thử, và chọn 95 chứ không phải 100 là **có chủ ý**: để trần 100 thì ai khôi phục 900px (~99) bài vẫn xanh, tức là khoá cái nhãn chứ không khoá quyết định.

**3 · Mức "Vừa" phải BẰNG mặc định, và cấu hình đã lưu phải dời theo Ý chứ không theo con số.** Hai chi tiết dễ lọt, cả hai đều hiện ra thành "không nút nào đang sáng":

- Nếu `WIDTHS` vẫn để 720 cho nhãn "Vừa" trong lúc `--rd-w` là 680 thì mở trang đọc ra **không nút nào khớp giá trị đang áp** — người đọc tưởng mình chưa chọn gì.
- Máy còn lưu `width:720` là máy **chưa từng chỉnh cột** (720 là mặc định cũ) ⇒ cho rơi về mặc định mới bằng cách **xoá khoá** chứ không ghi 680, để lần đổi mặc định sau không phải thêm một nhánh di dời nữa. Máy còn `width:900` thì **đã chủ động chọn "Rộng"** ⇒ dời sang 820; để nguyên 900 cũng ra đúng lỗi trên (cột vẫn rộng mà không nút nào sáng, vì 900 không còn là mức nào cả). Mức **640 không đổi nên không nhánh nào được đụng vào** — dời nó là cướp lựa chọn có ý.

Cả hai nhánh nằm trong `rdGet()` của `src/cz-app.js`, **trước** lần gộp `Object.assign({}, RD_DEF, cur)` (đặt sau thì mặc định mới đã bị giá trị cũ đè lên), cùng chỗ với bảy khoá chết `react/bionic/term/zen/brick/sfx/mode` mà các đợt trước đã dọn.

**4 · `/admin`: bỏ request chữ ra ngoài mà KHÔNG tạo ra bản sao thứ hai.** `/admin` **không nạp `cz.css`** (hai hệ token riêng — admin tự định nghĩa `--font/--head/--mono`; nạp chồng là hai bộ token đánh nhau) nên §1.40 không với tới nó, và nó vẫn `<link>` ra Google Fonts cho Fraunces/Inter/IBM Plex Mono: **request ngoài cuối cùng của cả web**, mà ba họ đó chỉ hiện nếu máy khách tình cờ cài sẵn — tức admin trên Windows/Android vẫn rơi về serif hệ thống thiếu dấu tiếng Việt, **đúng lỗi §1.40 vừa sửa bên trang đọc**, chỉ khác là không ai thấy vì admin mỗi owner mở. Ba đường, chọn đường thứ ba:

| đường | giá | vì sao không chọn |
|---|---|---|
| cho admin nạp `cz.css` | 177,8 kB | phần lớn là token admin không dùng, và hai hệ token chồng nhau |
| chép tay 14 `@font-face` sang tệp của admin | 0 kB | có ngay **bản sao thứ hai để trôi**: đổi font bên `src/` là admin lặng lẽ ở lại bộ cũ |
| **bóc** `@font-face` từ `src/cz.css` lúc build thành `admin-fonts.css` | **4.673 byte thô / 556 byte gzip** | chọn: **một nguồn duy nhất**, và `tests/t_fonts.js` so hai tệp **từng khối một** |

`url()` trong `@font-face` vốn tuyệt đối (`/assets/fonts/…`) nên bóc ra không phải viết lại đường dẫn; esbuild bỏ dấu nháy của tên họ (`font-family:Be Vietnam Pro`) — hợp lệ theo CSS Fonts và **đúng dạng mà `cz.css` đã phát hành từ §1.40**, không phải hành vi mới. `--mono` bỏ họ mono từng tải từ Google về `ui-monospace` của hệ: nhãn nhỏ in hoa là vai trò phụ, không đáng ~40 kB cho một họ chữ thứ ba.

**Đây không phải byte mới.** Trước đợt này admin cũng tải chữ — chỉ là từ host ngoài, chặn render, không `immutable`, và không chắc phủ đủ bộ dấu Việt. Nay admin dùng Be Vietnam Pro **400/500/600/700** (đúng bốn độ đậm nó đang dùng — đo trên `admin.html`: 400×2, 500×16, 600×51, 700×10) và Literata trục **variable 200–900** (`--head` chỉ dùng 600 và 700, cả hai được trục variable vẽ thật, không bị làm tròn như bản tĩnh). **Không tải thêm một woff2 nào**: cả 14 mặt chữ đã nằm trên đĩa từ §1.40.

**5 · Bẫy tìm được khi làm: khung "Xem trước" trong bàn biên tập nói dối tác giả.** `tools/admin_prod_replacements.json` entry "Vòng 16" (một blob **5.875 ký tự** CSS dựng sẵn cho bản prod) khai **thẳng** stack serif hệ thống cũ `"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,"Times New Roman",serif` ở **hai** chỗ — `#editor.inp` (mặt gõ chương) và `.rtext` (khung xem trước độc giả) — cùng `max-width:720px` ở hai chỗ (`.rtext`, `.rdhead`). Nghĩa là sau §1.40, **tác giả gõ và xem trước bằng Georgia/Palatino** trong khi người đọc thật thấy Literata: bản xem trước sai họ chữ, và từ đợt này sẽ sai luôn bề rộng nếu để nguyên. Không phép quét nào bắt được, vì chuỗi đó nằm trong **đầu vào build** chứ không trong `src/` — mọi luật "không stack hard-code" của §1.40 chỉ quét `src/*.{js,css}`. Nay hai chỗ thành `var(--head)`, hai chỗ thành `680px`, khung xem trước bên admin di sản (`src/admin/styles/admin.css`, `.v2reader-preview .reading`) cũng theo 680px, và `t_fonts.js` nhóm 11 quét **cả tệp JSON đó**.

**6 · CSP siết lại được, vì ngoại lệ duy nhất đã hết lý do tồn tại.** Hai host của Google nằm trong luật **`/*`** — luật áp cho **mọi** đường dẫn — chỉ vì **một** trang cần chúng: nới cho một trang là nới cho cả web, và mọi trang công khai đều phải chịu một `style-src` rộng hơn mức nó cần. Nay không trang nào **được phục vụ** còn gọi chữ ra ngoài nên `style-src` bỏ `https://fonts.googleapis.com` và `font-src` bỏ `https://fonts.gstatic.com`. Còn dùng Google Fonts chỉ là `docs/mockups/*` (bản thiết kế lịch sử) và `tests/fixtures/*` (trang Blogger bắt về để đối chiếu) — cả hai bị `_redirects` **301 về `/`** nên không bao giờ nhận luật này. `t_fonts.js` nhóm 6 vì thế được viết lại: quét **cả cây `.html`** thay cho danh sách 9 trang công khai (trang mới thêm về sau tự động nằm trong tầm kiểm soát), loại đúng hai nhóm trên, và **đòi hai luật 301 đó còn nguyên** — gỡ luật mà quên gỡ phép loại trừ là đỏ ngay. `mockup/` **không** được loại trừ vì `_redirects` có `/admin-mockup → /mockup/ssochuz-admin-mockup`, tức là nó phục vụ thật; chính phép quét cả cây đã bắt được `mockup/ssochuz-font-mockup.html` còn nhắc tên miền Google trong lời văn, và `tools/gen_font_mockup.py` đã viết lại câu đó (kèm đoạn ghi rằng §1.41 đã trả xong khoản nợ admin). Cùng lượt dọn đó còn bắt được **một chỗ trôi cùng loại với khung xem trước ở mục 5**: khối "4 · Đoạn văn đọc thử" của chính bản so chữ này tự nhận là *"đúng số đo trang đọc thật"* nhưng vẫn dựng ở **720px/1,8** — sau §1.41 nó đo dòng **dài hơn trang thật ~6%** và sai cả giãn dòng, vì trang đọc **áp** `--rd-line = RD_DEF.line = 1.85` còn token `1.8` trong `src/cz.css` chỉ sống trong khoảng trước khi JS chạy. Đã đổi sang **680px/1,85** và ghi luôn con số **~73 ký tự/dòng** kèm mốc cũ (~78) vào nhãn, để bản so chữ tự giải thích được vì sao cột đổi thay vì bắt người xem mở báo cáo.

**7 · Hai bài kiểm thử, đo bằng đột biến.** `tests/t_rd_measure.js` (**bài thứ 140**), bốn nhóm: (1) mặc định cột đọc phải ra **một** con số ở **12 chỗ** — token `--rd-w`, fallback `var(--rd-w,…)` của `cz.css` và `cz-reader.css`, chặn trên `min()` của `.rnav`, `RD_DEF.width`, ba nhánh mặc định trong `cz-story.js`, khung xem trước của admin — và mỗi nguồn **phải góp đủ số chỗ** mong đợi, vì lần đầu viết bài này có hai biểu thức chính quy lệch khoảng trắng với mã nguồn và bắt rỗng mà tổng vẫn đẹp; (2) **tính lại ký tự/dòng** từ `--rd-size` + lề `.rtext` + advance 0,479 em **đã đo**, đòi mức mặc định nằm trong 60–75, mức Rộng ≤ 95, ba mức tăng dần, mức "Vừa" **bằng** mặc định, và 720px cũ **phải** rơi ngoài dải (nếu một ngày nó rơi vào trong thì lý do của cả đợt không còn và phải xem lại cả mặc định lẫn nhánh di dời); (3) hai nhánh di dời 720/900, vị trí trước `Object.assign`, và không nhánh nào đụng mức còn đang mời chọn; (4) tất cả phải đúng lại trên **năm bản build** ở thư mục gốc. Đột biến **21/21 đỏ** (token về 720 · một fallback lệch · cỡ chữ 24px · chặn trên `.rnav` · `RD_DEF` 700 · bỏ nhánh di dời · di dời nhầm 640 · "Vừa" về 720 · "Rộng" về 900 · hai nhánh mặc định của `cz-story` · khung xem trước admin · hai bản build trôi · ba đột biến nhắm riêng nhánh 900) và **một đột biến đối chứng xanh** (đổi `--rd-para` 1.05 → 1.06em, không liên quan cột).

`tests/t_fonts.js` mở rộng từ mười lên **mười một nhóm**: nhóm 6 viết lại như mục 6 ở trên, nhóm 11 mới khoá `/admin` — `admin-fonts.css` phải **có thật**, khai **đúng** các khối `@font-face` của `src/cz.css` (so sau khi bỏ khoảng trắng/dấu nháy/dấu `;` cuối mà esbuild lược), **chỉ** chứa `@font-face` (mọc thêm luật là thành một bản `cz.css` thứ hai), mọi `url()` trỏ tệp có trên đĩa, `admin.html` link **tuyệt đối** còn mockup link **tương đối** và JSON phải có entry nối hai đường dẫn đó, hai token `--font/--head` của admin phải **trùng** `--font/--font-head` của `cz.css` sau chuẩn hoá, **mọi** `font-family` trong `admin.html` phải đi qua `var(--token)`, không còn dấu vết `Fraunces`/`IBM Plex`/`'Inter'`/`preconnect` trong trang phát hành, và `_headers` phải có luật cache riêng cho `admin-fonts.css`. Đột biến **13/13 đỏ**.

**8 · Sổ tay thay đổi kèm theo.** `CZ_SW_VER` v42 → **v43** (tệp build đổi). `_headers` 42 → **43 luật** (thêm `no-cache` cho `/admin-fonts.css` — tệp **sinh từ nguồn** nên phải như `cz.css`, cache dài thì đổi font bên `src/` khách vẫn đọc bộ chữ cũ). CSP: **hash của mockup admin đổi** (`sha256-9GDEFXf…` → `sha256-58MOX2j…`) vì lời văn "Hệ thống thiết kế" nằm **trong** `<script>` nội tuyến của mockup; **hash của `admin.html` không đổi** vì bản prod tách nguyên khối tài liệu đó thành `admin-docs.html` tải theo yêu cầu. Ngân sách `adminInitial` của `audit_a11y.mjs` nay **tính thêm** `admin-fonts.css` (byte trình duyệt tải thật): gzip **115,6 → 116,6 kB** trên trần 125 kB (**93%**) — phần tăng chủ yếu là chú thích, và `bundle_budget.mjs` đặt trần 8 kB cho tệp mới (14 mặt chữ khai ra ~4,6 kB; muốn vượt trần thì phải nhét **luật** vào đó chứ không còn là tờ khai font nữa).


### 1.42. Trang lọc theo tác giả: trang công khai duy nhất còn nền sáng, và 40 thẻ giống hệt nhau

Anh giao một câu: **“cải thiện giao diện UI UX trang lọc truyện theo tác giả”**. Ba ngã rẽ hỏi lại, anh chọn: mức **“Gọn + sắp xếp & thẻ dày hơn”**, áp cho **cả hai trang** (`/tac-gia/` và `/couple/` dùng chung `src/cz-people.js`), và **không lưu localStorage — phản ánh lựa chọn lên `?sort=`**.

Đo bằng jsdom trên dữ liệu thật TRƯỚC khi sửa, để không thiết kế theo cảm tính: **67 bộ · 40 tác giả · 26 couple**; số bộ mỗi tác giả `1→26 · 2→6 · 3→6 · 5→1 · 6→1` (SalmonLover 6, Sawitchaya 5); mỗi couple `1→24 · 2→2`. Tên tác giả dài nhất **23** ký tự, tên couple dài nhất **21**, tên truyện dài nhất **57**. Tức **65% số thẻ là người chỉ có một bộ** — đó là con số quyết định cả thiết kế bên dưới.

**1 · `/tac-gia/` là trang công khai DUY NHẤT còn nền sáng.** Tám trang công khai thì bảy trang khai `data-theme="dark"` + `theme-color #14110e` — kể cả `/couple/` dùng chung file JS; riêng trang này `data-theme="light"` + `#faf8f4`. Mà `src/cz.css` **không có một bảng màu sáng nào** (`grep -c 'data-theme="light"' src/cz.css` = **0**, mọi token nằm thẳng ở `:root`), nên thuộc tính đó không lật được gì: chỉ `theme-color` là thật, và nó làm thanh địa chỉ Android **sáng** trong khi trang **tối**. Cùng trang còn hai di sản chết: script đọc theme từ `localStorage` (vô hại nhưng vô dụng vì không có bảng sáng) và `#sprog` — vòng hero-banner ghi rõ *“73 tệp HTML bỏ `#sprog`”* với dòng kiểm chứng `grep #sprog` phải rỗng; **tệp này sót**. Cả ba đã bỏ, trang về đúng `dark` + `#14110e`.

**2 · Hai shell dán cùng một khối `<style>`, và khối đó ĐÈ `cz.css`.** `<style>` đứng SAU `<link>` nên cùng specificity thì thắng: trang thật chạy `max-width: 1120px`, còn `.people { max-width: 1180px }` trong stylesheet cùng ba luật `#ppTitle`/`.crumb`/`.sub` là **bốn luật chết** — sửa trong `cz.css` không ăn thua, đó là loại bẫy khiến người sau tưởng đã đổi mà trang vẫn y nguyên. Đã dồn hết về `cz.css` (mục “VỎ TRANG DANH SÁCH NGƯỜI”), xoá phần chết; hai shell vì thế không còn `<style>` nào.

Dời kiểu kiểu này **rất dễ lấy nhầm giá trị của luật chết**: `.sub` chẳng hạn — shell khai `line-height: 1.5` còn `cz.css` khai `1.7` và bị đè, nên nếu “dồn về cz.css” bằng cách giữ luật có sẵn thì trang sẽ đổi giãn dòng mà không ai ra lệnh. Vì vậy đã đối chiếu **từng khai báo một** bằng script so sánh (43 khai báo / 16 selector của shell cũ so với bản mới, tính cả media query và cả luật toàn cục trùng): kết quả trên 43 khai báo là **32 giữ nguyên giá trị**, **5 nhường cho `.crumb` toàn cục** (mục 4), **5 bỏ vì chết hoặc trùng luật toàn cục** (`.sub b { color; font-weight }` không bao giờ được render vì `#ppSub` chỉ nhận `textContent`; `.search input { font-size: 14px }` trùng luật `.search input`; `.crumb b { font-weight: 600 }` và `.crumb a { text-decoration: none }` trùng luật toàn cục/reset), và **1 đổi giá trị có chủ ý**: ở thế xếp dọc ô lọc từ `flex: 1 1 auto` sang `flex: 1 1 200px` vì `.ptools` nay được phép xuống dòng, để bề rộng ô không phụ thuộc cỡ nội dung của `<input>`. Cùng lần đó điểm gãy xếp dọc dời **720 → 900px**: hàng tiêu đề phải chở thêm nhóm ba nút sắp xếp nên hết chỗ sớm hơn.

**3 · Trong lúc dọn còn thấy nguyên một khối CSS của THẺ DỌC thời trước.** `.people .pcard …` + media 560px (10 khai báo) nhắm vào `.pcard` **không** qua `#ppGrid.pgrid`, nhưng `.pcard` ngày nay chỉ tồn tại trong lưới đó (trang một người vẽ `.cardwrap` của `CZ.card()`), nên luật có ID thắng tuyệt đối: `display:block` ⊂ `-webkit-box`, `line-height 1.45` ⊂ `1.5`, `align-items flex-start` ⊂ `center`, `min-width 74px/68px` ⊂ `0`, `padding 12px` ⊂ `9px 12px 9px 0`, `1fr`/`gap 10px` ⊂ `minmax(0,1fr)`/`gap 10px` của media 680px; `white-space: normal` là giá trị khởi đầu nên vô hại. **9/10 khai báo chết**, khai báo sống duy nhất (`overflow-wrap: anywhere` cho tên dài) đã gộp vào luật `.pbody b`.

**4 · Breadcrumb trang này tối hơn ba trang kia một bậc, vô cớ.** `.crumb` là lớp **toàn cục** — chú thích trong `cz.css` liệt kê đúng `/my-space`, `/profile`, `/chuyen-the`, `/tac-gia` — với chữ `--mut`, hover `--acc`, `a` đã `text-decoration: none` sẵn ở luật reset, `padding: 24px 0 0`. Khối nội tuyến của shell đè **cả bốn** bằng `--dim` (token mờ nhất, đúng **sàn 4,5:1** trên nền tối) và `padding 26px`. Bỏ phần đè, chỉ giữ hai khai báo mà `.crumb` toàn cục chưa lo: `white-space: normal; overflow-wrap: anywhere`.

**5 · Dòng đếm câm với đọc màn hình.** `#ppSub` là nơi duy nhất nói *“Tìm thấy 3 / 40 tác giả”* nhưng không có `aria-live`, nên gõ lọc hay đổi sắp xếp xong thì AT **im lặng** — người dùng không biết danh sách đã thu hẹp hay trang đã đứng. Thêm `aria-live="polite" aria-atomic="true"` (đọc cả câu, không nửa câu) cho cả hai trang.

**6 · Ba thứ tự sắp xếp, URL là nguồn sự thật.** Danh sách từng chỉ có một thứ tự A–Z cố định trong khi 26/40 người chỉ có một bộ, nên hai câu hỏi thật — *ai viết nhiều?* và *ai đang hoạt động?* — đều không trả lời được. Thêm `.seg` ba nút **A–Z · Nhiều truyện · Mới hoạt động** (`?sort=az|most|new`). `.seg` vốn có sẵn trong `cz.css` mà **chưa trang sống nào dùng**. Nút mang `aria-pressed` + `.on`; bấm thì `history.replaceState` ghi `?sort=` (giữ nguyên `?q=` và `#hash`), chọn A–Z thì **xoá** tham số vì đó là mặc định; `?sort=` rác rơi về A–Z chứ không vỡ trang. Đúng lựa chọn của anh: **không** thêm khoá `localStorage` nào phải di cư sau này, và link chia sẻ mở ra đúng thứ tự người gửi đang xem.

**7 · Nhóm theo NGƯỠNG DỮ LIỆU, không rẽ nhánh theo KIND.** Ở `sort=most`, danh sách tách hai nhóm *“Từ 3 truyện trở lên”* (**8** tác giả) và *“Dưới 3 truyện”* (**32**), tiêu đề nhóm chiếm trọn một hàng lưới và **tự ẩn khi cả nhóm bị lọc hết** (kẻo trơ cái nhãn phía trên khoảng trống). Ngưỡng so với dữ liệu chứ không hardcode theo loại trang: couple nhiều nhất **2** bộ nên điều kiện **tự tắt** và `/couple/` vẫn là danh sách phẳng — được cùng hành vi đúng cho cả hai trang mà không cần một dòng `if (KIND === …)`.

**8 · Thẻ: bìa xếp lớp, và tên bộ truyện thay cho “1 truyện”.** `cz.css` đã sẵn luật xếp lớp cho **ba** bìa (chồng `-22px` + `z-index` 4/3/2) nhưng JS cắt `rows.slice(0, 1)` cho **cả hai** trang — đo ra 40/40 thẻ tác giả và 26/26 thẻ couple đều một bìa, tức người viết 6 bộ trông **y hệt** người viết 1 bộ. Nay `slice(0, 3)` (ba bộ mới nhất), số lượng tự hiện ra bằng hình. Với thẻ MỘT bộ, dòng meta cũ *“1 truyện · 1 hoàn thành”* là hai cách nói cùng một điều và không cho biết người đó **viết gì**, nên đổi thành **tên bộ đó** + chấm trạng thái, một dòng cắt bằng `ellipsis`, nguyên văn nằm ở `title`. Thẻ nhiều bộ giữ nguyên dòng đếm “N truyện · …”.

**9 · Hai bẫy thật của ô lọc, đều đo lại được.** (a) `?q=` lạ: trang báo *“Không tìm thấy “xyz” — hiện tất cả tác giả”* nhưng ô lọc **để trống**, thành ra không biết `xyz` là gì để sửa một ký tự — nay ô hiện đúng chuỗi đó và nút xoá sáng sẵn. (b) Tệ hơn: vừa có `?q=` lạ vừa gõ tiếp một chuỗi không khớp thì lưới chứa **HAI thông báo ngược nhau cùng lúc** — khối `#ppMiss` nói “hiện tất cả”, khối `#ppEmpty` nói “không có ai khớp”, `#ppSub` nói “Tìm thấy 0 / 40” (jsdom xác nhận cả ba). Nay đang lọc thì ẩn `#ppMiss`; xoá ô lọc thì nó hiện lại. Kèm nút xoá `.qclr` (lớp toàn cục sẵn có, trước đây chỉ trang chủ và admin dùng).

**10 · Phím tắt từng mở ô tìm kiếm TOÀN SITE ngay trên trang đã có ô lọc riêng.** `cz-app.js` gắn cả `⌘K`/`Ctrl K` **và** `/` (bubble trên `document`) cho `openJump()`. Trên trang lọc thì ô đó trùng chức năng với `#ppQ`, nên `cz-people.js` bắt ở pha **capture trên `window`** — chạy trước — rồi `stopPropagation()`; nút tìm kiếm trên đầu trang vẫn bấm được, `Escape` vẫn đóng ô site. Gõ `/` **ngay trong** ô nhập thì không cướp phím (phải ra dấu `/`). Gợi ý `<kbd>` ghi theo hệ điều hành (`Ctrl K` ngoài macOS) vì shell cứng `⌘K` là hứa sai — đầu trang vốn đã dùng `MODK` động.

**11 · Khung chờ `/couple/` nhảy ngang 22px — sửa luôn vì cùng một file.** `--skw` khai riêng `[data-kind="couple"] { 66px }` với lý do *“2 bìa chồng lấn −22px”*, nhưng JS chỉ vẽ **1** bìa ⇒ khung chờ dành thừa 22px trên **24/26** thẻ, và lúc thẻ thật thế chỗ thì cột chữ dịch ngang một cái rất lộ. Nay cả hai trang cùng `44px` — đúng trường hợp phổ biến đã đo (26/40 tác giả, 24/26 couple một bộ); vài người nhiều bộ thì lớp bìa tự nới ra 66/88px. `tests/t_skeleton.js` **khoá** con số 66px đó nên phải sửa cả bài khoá lẫn chú thích của nó, vì lý do mà chú thích nêu **sai so với code thật** — đúng loại drift đã gặp hai lần ở §1.41.

**12 · Bài khoá mới `tests/t_people_uiux.js` (bài thứ 141), đo bằng đột biến: 36/36 ĐỎ.** Sáu nhóm (vỏ/CSS trùng/aria-live/sắp xếp/thẻ/ô lọc) + phím tắt + đường `hashchange` + parity `/couple/`, mọi kỳ vọng **tính từ dữ liệu** chứ không hardcode. Ba đột biến **hụt** là bài học đáng ghi: (a) `hidden` có sẵn trong shell nên khẳng định *“trang một người phải ẩn `#ppSort`”* **xanh oan** — code ẩn lại chỉ thật sự cần trên đường `hashchange` (danh sách → một người, không tải lại trang); thêm khối đó vào bài khoá thì đột biến đỏ ngay. (b) `textContent` **vẫn trả chữ của phần tử đã `display:none`**, nên khẳng định “hết hai thông báo ngược nhau” phải lọc theo `style.display` chứ không đọc DOM thô — bộ lọc của trang ẩn thẻ bằng `display:none` chứ không gỡ khỏi DOM. (c) **`tests/mk.js:9-11` nội tuyến tệp ĐÃ BUILD ở gốc**, không phải `src/`: sửa `src/cz-people.js` để tạo đột biến mà quên `npm run build` thì bài khoá chạy trên code cũ và báo **XANH oan** — tôi đã đọc nhầm hai đột biến “hở” trước khi phát hiện ra, và cả hai đỏ ngay khi build lại. Đột biến trên shell HTML thì ăn liền vì shell không qua build. Ba đột biến mới (bỏ `removeAttribute` trong `renderOne`, bỏ `setAttribute` trong `renderAll`, dời `<h2>` xuống sau lưới) khoá mục 14.

**13 · Sổ tay thay đổi kèm theo.** `CZ_SW_VER` v43 → **v45** (v44 ở giữa vòng, rồi v45 khi bốn việc soát lại ở mục 16–19 làm nội dung `cz.css`/`cz-people.js` build đổi lần nữa; `?v=` tĩnh không đổi nên `PRECACHE` giữ nguyên). `_headers` **7 → 6 hash**: script theme bị xoá nên `sha256-gVBnz+Cb…` thành thừa — `check_csp.mjs` báo `hashThua` rồi mới rút, không đoán. Byte: `cz.css` build 182.103 → **183.445** (+1.342 b, gzip 34.790 → **35.014**), tức **179,1 kB = 92% trần 195** và **vượt ngưỡng CẢNH BÁO 178 kB** (xem mục 4 khoản 12); bù lại hai shell bỏ được khối `<style>` nội tuyến nên `tac-gia/index.html` **3.447 → 3.657 b** và `couple/index.html` **3.207 → 3.505 b** dù **thêm** ba nút sắp xếp + nút xoá + `<kbd>` + `<h2>` nhãn vùng lưới (mục 14) và dù **bỏ** được cả khối `<style>`; `cz-people.js` build 6.380 → **9.384 b** (61% trần 15). `?v=` của `cz.css`/`cz-people.js` **giữ nguyên** theo đúng lệ hai vòng trước (§1.40 đổi cả họ chữ, §1.41 thêm `@font-face` mà vẫn `r131`) — việc vô hiệu cache do `CZ_SW_VER` lo. Suite **141 bài**.

**14 · Hai trang người CHƯA TỪNG được axe quét, và lần quét đầu tiên bắt ngay một lỗi thật.** `tools/audit_a11y.mjs` liệt kê `publicScenarios` **cố định**: `index`, `truyen.html` ×2 trạng thái, `my-space`, `boc-bai`, `profile`, `404` — không có `/tac-gia/` lẫn `/couple/`, dù hai trang đó dựng bằng JS một lưới 40 thẻ liên kết, ba nút `role="group"`/`aria-pressed`, một ô lọc có `<label>` + `<kbd>` và một liên kết bỏ qua điều hướng. Nghĩa là `scan_uiux.js` ✓, `check_html.js` ✓ và **141 bài khoá ✓ vẫn không có nghĩa hai trang đó sạch axe** — cả ba lưới an toàn đều không nhìn chúng, và chính tôi đã tin như vậy suốt vòng này. Thêm **ba màn** (hai chế độ của trang tác giả + trang couple) ⇒ **24 → 27 màn**, và màn “một tác giả” **đỏ ngay**: `heading-order` (moderate) — `<h1>` tên người nhảy thẳng xuống `<h3>` của thẻ truyện do `CZ.card()` phát hành, còn vùng lưới thì **không có nhãn nào**. Sửa bằng `<h2 class="plist-h" id="ppListTitle" hidden>Truyện</h2>` trong cả hai shell: `renderOne()` bỏ `hidden`, `renderAll()` đặt lại, vì ở chế độ danh sách thì `h1` “Tất cả tác giả” đã là nhãn của lưới và tên người trong lưới là `<b>` chứ không phải heading nên không có bậc nào nhảy. Chữ chọn là **“Truyện”** chứ không nhắc lại tên người (h1 ngay bên trên), cỡ 20px đặt giữa `h1` `#ppTitle` (`clamp(28px, 3.4vw, 38px)`) và `h3` của thẻ truyện (`.card h3` = 14px) để bậc tiêu đề đọc được **bằng mắt** chứ không chỉ đúng với máy; nét 600 cho khớp `#ppTitle` cũng đang 600 chứ không lấy 700 của luật reset `h1..h4`. Tên tác giả đưa vào URL màn thứ hai được **lấy từ `registry.json`** — chọn **người nhiều bộ nhất** chứ không lấy phần tử đầu, vì màn này chỉ đáng quét khi lưới có nhiều thẻ, và lấy theo thứ tự dữ liệu thì một lần sắp xếp lại registry có thể âm thầm đổi màn audit sang người chỉ có một bộ (đếm trên chuỗi thô nên ra `Sawitchaya` 5 bộ; `CZ.lib()` gộp biến thể hoa/thường nên trên trang người nhiều nhất là `SalmonLover` 6 — không sao, màn này cần “nhiều bộ” chứ không cần “nhiều nhất”) — và truyền dạng **tên thô** (`readQ()` khớp không phân biệt hoa/thường trước khi tới slug) để khỏi nhân bản thuật toán `slugify` của `CZ` vào tool. Kết quả: **27 màn · 713 passes · 0 lỗi axe-core · 0 vấn đề Lighthouse tĩnh**.

**15 · Nhãn `<kbd>` tự đoán lại hệ điều hành là nguồn sự thật thứ hai — đã gỡ chính đoạn tôi vừa viết.** Trong lúc làm mục 14 tôi có thêm vào `init()` một đoạn `if (/mac|iphone|ipad|ipod/i.test(navigator.userAgent)) '⌘K' : 'Ctrl K'`. Nó **chạy đúng và vẫn sai**, vì `cz-app.js` đã có sẵn luật đó trong `mountShell()`: quét mọi `<kbd>` có text `⌘K`/`Ctrl K`/`Ctrl+K` rồi ghi lại theo `MODK` — cùng một luật đang nuôi nhãn `⌘K` trên nút tìm kiếm ở đầu trang, do chính §1.9 dựng nên, kèm chú thích tại `cz-app.js:48` ghi rõ *“export qua CZ để trang tĩnh và các tệp cz-*.js khác dùng chung MỘT nguồn, **không nơi nào tự đoán lại**”*. Đoạn của tôi lệch luật đó hai chỗ: (a) regex khác — chỉ đọc `userAgent` trong khi `cz-app` đọc `navigator.platform` trước, nên iPadOS 13+ (báo `MacIntel`) có thể khiến **hai nơi kết luận khác nhau trên cùng một máy**; (b) nó chạy **sau** `mountShell` nên đè lên kết quả của luật chung. Đã xoá, thay bằng chú thích nói rõ vì sao shell để tĩnh chữ `⌘K` và nơi nào thật sự đổi nó; `CZ` cũng đã export `isMac/modKey/modK` (`cz-app.js:3650`) cho trang nào cần tự vẽ nhãn. Bài khoá nay kiểm **bất biến nhất quán** — `<kbd>` của ô lọc phải đúng bằng `.k` trên đầu trang, và chỉ được là một trong hai chữ `⌘K`/`Ctrl K` — thay vì tự suy ra nền tảng, vì tự suy ra là chép lại đúng cái bẫy vừa gỡ. Sau khi bỏ đoạn trùng, hai nhãn vẫn khớp trên nền Linux của sandbox (`Ctrl K` = `Ctrl K`).

**16 · Hai trang người thiếu hẳn thẻ chia sẻ — phát hiện khi soát lại lần cuối theo yêu cầu “kiểm kĩ lại xem còn lỗi chỗ nào”.** `index.html` và `boc-bai/index.html` đều có bốn thẻ `og:title` / `og:description` / `og:type` / `og:image` (đặt sau `manifest`, trước `stylesheet`), còn `/tac-gia/` và `/couple/` có **0** — trong khi hai trang này cũng nằm trong nav (`mountShell({active:'authors'|'couples'})`), cũng được `PRECACHE` trong `sw.js`, và chính chú thích của `tools/check_og.mjs` nói rõ bot **Zalo**/Facebook đọc thẻ cũ hay thiếu thì người dùng Việt Nam dán link ra **một liên kết trần không tiêu đề không ảnh**. Đã thêm bốn thẻ cho mỗi shell, theo đúng lệ: `og:type website`, `og:image https://ssochuz.pages.dev/ssochuz.png` (tệp có thật, 84.536 byte — bài khoá kiểm cả điều đó). **Cố ý không nhét số đếm** (`40 tác giả · 67 truyện`) vào `og:description`: thẻ og là tĩnh, còn số đó lấy từ registry nên sẽ cũ ngay lần thêm bộ kế tiếp và không bài khoá nào bắt được — đúng lớp lỗi drift đã ghi ở mục 4. `check_og.mjs` **không** soi hai trang này (nó chỉ so `truyen/<slug>/` với `build_og.mjs`), nên bài khoá `t_people_uiux.js` khoá thay.

**17 · Nhãn nhóm là `<div>` thì quan hệ nhóm chỉ tồn tại bằng mắt.** Hai tiêu đề “Từ 3 truyện trở lên” / “Dưới 3 truyện” (sort=most, 8 và 32 người) là **hai vùng nội dung có tên**, nhưng dựng bằng `<div class="plead"><b>` nên người dùng đọc màn hình không có cách nào nhảy giữa hai nhóm bằng phím tắt đề mục — phải đọc tuyến tính 40 thẻ để biết ranh giới ở đâu (WCAG **1.3.1 Info and Relationships**: cấu trúc phải lộ ra bằng markup, không chỉ bằng hình). Đổi thành `<h2 class="plead">`, và vì luật reset `h1, h2, h3, h4` (`cz.css:263`) áp lên `h2` sáu khai báo (`margin 0` / `--font-head` / `700` / `-.012em` / `1.2` / `balance`) nên luật `.people .plead` phải **triệt đủ cả sáu** — `margin: 16px 0 4px` sẵn có, thêm năm khai báo `inherit` (`font-family` / `font-weight` / `letter-spacing` / `line-height` / `text-wrap`) để `<h2>` mới trông **y hệt** `<div>` cũ: luật lớp (0,2,0) thắng luật phần tử (0,0,1) nên không cần `!important`, `.plead b` vẫn tự đặt `--font-head`/600 của nó, còn `.plead .c` kế thừa đúng `--font`/400/1.62 như trước. Đã soát **mọi** luật `h2` trong `cz.css` để chắc không luật nào khác lọt vào `.people` (tất cả đều scoped `.sechead` / `.rtext` / `.gate` / `.admin .card2` / `.space-*` / `.rte` / `#bxh .tilehead` / `.rankpair`). Bậc tiêu đề nay: `h1` → `h2` nhóm → (thẻ người dùng `<b>`, không phải heading). Thêm **màn audit `?sort=most`** vì đó là trạng thái DUY NHẤT có nhãn nhóm — không quét nó thì nhánh `h1 → h2 → h3` chưa từng qua axe: **27 → 28 màn · 753 passes · 0 lỗi**. Bài khoá khoá cả sáu khai báo triệt reset (bỏ một cái là đỏ ngay, đã thử).

**18 · `#ppEmpty` là chỗ DUY NHẤT trong `src/*.js` còn dán kiểu bằng `style` nội tuyến.** Thông báo “Không có tác giả nào khớp …” được tạo bằng `em.className='empty'; em.style.gridColumn='1/-1'`, trong khi `cz.css` có sẵn `.empty.wide { grid-column: 1 / -1 }` với chú thích ghi rõ lý do nó tồn tại: *“hai biến thể từng viết bằng `style=""` inline trong JS”*. grep cả `src/*.js` thì `cz-home.js` (2 chỗ), `cz-people.js` `#ppMiss` + `paintFail`, `cz-series.js` (2 chỗ) đều dùng `class="empty wide"` — chỉ mỗi dòng này sót. Style nội tuyến thì token không với tới được và `prefers-contrast`/`forced-colors` cũng bỏ qua, nên đổi thành `em.className='empty wide'` (kết quả tính toán giống hệt, đo bằng jsdom: `class="empty wide"`, `style` không chứa `grid-column`).

**19 · Hai thứ mục nát sinh ra từ chính vòng này, chỉ thấy được khi đọc lại toàn bộ.** (a) **Chú thích CSS nói ngược với code**: luật `.people .search kbd` còn ghi *“chữ do cz-people.js ghi theo hệ điều hành nên không hứa ⌘K trên Windows”* — đúng ở bước trước, **sai** ngay sau mục 15 vì đoạn đó đã bị gỡ; chú thích sai thì người sửa sau sẽ tin rằng trang này tự lo nhãn phím tắt và lại đoán lại lần nữa. Đã viết lại, trỏ về `mountShell()` và về chú thích trong `init()`. (b) **Trạng thái “lọc ra 0 kết quả” chưa từng được bài khoá nào chạm tới**: `hien()` trong `t_people_uiux.js` đã phòng hộ `el.id !== 'ppEmpty'` mà **không có khẳng định nào sinh ra phần tử đó** — tức thông báo rỗng có thể sai lớp, sai chữ, hoặc trơ hai nhãn nhóm phía trên khoảng trống mà suite vẫn xanh. Đã thêm khối F1b khoá: `#ppEmpty` mang `.empty wide`, không `grid-column` nội tuyến, nêu **đúng chuỗi** đang lọc, 0 thẻ hiện, **cả hai** nhãn nhóm ẩn, `#ppSub` báo `Tìm thấy 0 / 40 tác giả`, và xoá lọc thì trả lại đủ 40 thẻ + dòng đếm ban đầu. Đột biến nay **36/36 ĐỎ** (năm đột biến mới: bỏ `og:title`, bỏ `font-weight: inherit`, `<h2 class="plead">` → `<div>`, `.empty wide` → `.empty` + `style.gridColumn`, bỏ chuỗi đang lọc khỏi thông báo rỗng).

## 2. Kiểm chứng

| Lệnh | Kết quả |
|---|---|
| `npm run build` | OK · **tổng 1.055,5 → 561,7 kB** · `cz.css` **179,2 kB (92% trần 195 — vượt ngưỡng cảnh báo 178, xem mục 4 khoản 12)** · `cz-people.js` **9,1 kB (61% trần 15)** · `cz-reader.css` 42,3 kB (77% trần 55) · `cz-app.js` **114,2 kB (91% trần 125)** · `cz-story.js` 70,2 kB (78%) · **tệp mới `admin-fonts.css` 4,6 kB (57% trần 8 kB — trần mới đặt trong `bundle_budget.mjs`)** · hai cảnh báo dung lượng vẫn là `cz-app.js` (ngưỡng 110) và `cz-home.js` 32,2 kB (92% trần 35), cả hai có từ trước §1.40 · build **tất định**: chạy hai lần ra md5 giống nhau |
| `npm run build:admin` | OK · `admin.css` 68,1 kB (81% trần 84) · `admin.js` 206,6 kB (79%) · `admin-editor.js` 395,2 kB (94%) · `admin-docx.js` 399,6 kB (87%) · `admin.html` **230.555 byte** (229.430 ở §1.40 → 230.555: bỏ 3 dòng Google Fonts, thêm 1 `<link>` + chú thích §1.41, đổi 3 token chữ, sửa blob prod "Vòng 16") · `admin-docs.html` **61.791 byte**, đổi đúng 1 dòng (đoạn **Font:** của bảng tài liệu thiết kế) |
| `npm run audit:a11y` | **28 màn · 753 passes · 0 lỗi axe-core · 0 vấn đề Lighthouse tĩnh** · **§1.42 thêm BỐN màn `/tac-gia/` (danh sách + một tác giả + danh sách nhóm `?sort=most`) và `/couple/`** — hai trang này trước đó **chưa từng được axe quét**; màn “một tác giả” đỏ ngay lỗi `heading-order` (h1 → h3, lưới truyện không nhãn) và đã vá bằng `<h2 id="ppListTitle">` (mục 14). Chạy lại sau §1.26: chính axe (`aria-allowed-role` trên `aside[role="dialog"]`) là manh mối cho thấy ngăn kéo từng bị gỡ role thay vì sửa thẻ · **§1.41**: ba payload gzip đo lại — trang chủ **95,8/140 kB**, trang đọc **116/160 kB**, `/admin` **116,6/125 kB (93%)**; danh sách `adminInitial` nay **tính thêm `admin-fonts.css`** (556 byte gzip) vì đó là byte trình duyệt tải thật, còn woff2 vẫn không tính đúng chính sách §1.40 |
| ⚠ Giới hạn của “0 lỗi axe-core” | Con số này **không** có nghĩa là đạt WCAG. Hai nhóm lỗi ở mục 1.18 đều lọt qua axe: (a) axe tính `<label>` bọc ngoài là “có label” **dù label rỗng chữ**, và chấp nhận placeholder làm tên dự phòng; (b) axe **không kiểm hợp đồng hành vi** của `role="menu"` — khai role mà không có phím ↑/↓ thì axe vẫn xanh. Muốn bắt hai loại này phải đọc DOM thật và phát phím giả lập (`tests/t_menu_keys.js`) |
| `node tests/t_wcag_tokens.js` | Đạt · 0 lỗi — 33 cặp màu/nền đo lại từ `src/cz.css` đều qua ngưỡng AA (chữ 4,90–15,89:1 · mực tối trên nền đặc 6,75–8,70:1 · chữ trắng trên nền đậm 4,84–5,80:1 · mép điều khiển/vòng focus 3,51–7,16:1 · token trang đọc 5,51–12,91:1 · `.pill.lock` qua `color-mix` 6,01:1 · `prefers-contrast: more` 6,35–9,61:1), 21 token bắt buộc có mặt, 3 token ma không quay lại, `--fs-min` 10px |
| 9 bài soi `cz.css` bằng chữ sau khi triệt `animation-delay` | Đạt cả 9: `t_css_split`, `t_wcag_tokens`, `t_mobile`, `t_hero`, `t_space_hero`, `t_new_rail`, `t_v16`, `t_quiet_home`, `t_home` · `cz.css` 168,8 → **168,9 kB** (87% trần 195) · chú thích vẫn **394 mở / 394 đóng** (đếm lại, vì phần giải thích viết vào chú thích có sẵn) |
| `node tests/t_lock_ui.js` | Đạt · 0 lỗi sau khi thêm nút Hiện/Ẩn vào form mở truyện — bài này gõ mật mã sai rồi đúng và kiểm thông báo, không khoá số nút trong `.lg-row` |
| `node tests/t_space.js` / `t_member_spaces.mjs` / `t_private_ui.js` | Đạt · 0 lỗi sau khi `displayProfile()` thêm bậc dự phòng tên khách — thứ tự ưu tiên cũ giữ nguyên từng bậc nên hồ sơ đã lưu và tên phiên vẫn thắng |
| `node tests/t_dialog_apg.js` | Đạt · 0 lỗi — APG Dialog: `aria-labelledby` trỏ đúng id tồn tại, nằm trong hộp, đúng chữ tiêu đề (kể cả hộp `CZ.confirm` thật); Tab cuối→đầu, Shift+Tab đầu→cuối, Tab giữa **không** bị chặn, focus ngoài hộp được kéo về; Esc đóng + trả focus; phân trang đúng 1 `aria-current`, mọi `.off` có `aria-disabled`, **không** nút nào `disabled` thật; 1.3.5 ô tên khách có `autocomplete` còn ô nội dung thì không; 3.3.1 `aria-invalid` đặt khi lỗi và gỡ khi gõ lại. **Đột biến**: bỏ nối `aria-labelledby` → đỏ 5 lỗi |
| `node tests/t_menu_keys.js` | Đạt · 0 lỗi — APG Menu Button cho `#czAuthMenu` + `#czNotifMenu`: mở vào mục đầu, ↑/↓ vòng hai chiều, `Home`/`End`, `↓` có `preventDefault`, `Tab` đóng mà **không** giữ focus, Esc đóng + hạ `aria-expanded` + **trả focus về nút mở**; chuồng `role !== 'menu'` và đoạn dời focus bù còn; 8 `aria-label` mới (ô bình luận kiểm trên DOM thật của `truyen.html`). **Đã kiểm đột biến 2 lần**: bỏ `openHdrMenu` → đỏ 7 lỗi; bỏ `btn.focus()` nhánh Esc → đỏ đúng 1 lỗi |
| `node tests/t_drag_free.js` | Đạt · 0 lỗi — SC 2.5.7: hộp cắt ảnh có lối không-kéo (4 hướng + Shift + `+/−` + `0`/`Home`), khung focus được, gợi ý có nhắc phím, My Space còn `input type=file` + bấm-để-chọn, bàn biên tập 0 chỗ kéo-thả, bản build theo kịp `src/` |
| `node tests/t_motion_ui.js` | Đạt · 0 lỗi — **viết lại nhóm 2/3/6/7 cho §1.23**: 11 selector `.card:hover` đều có bản `.card:focus-visible` (trừ `@media (hover: none)`); vòng tiến trình `#toTop` nay là **viền của chính nút** (nền 2 lớp `padding-box` + `border-box` với `conic-gradient`), phần chưa quét dùng `--pg-track: var(--bd)` nên trông đúng như viền cũ, rê vào đổi sang `var(--txt)`; **`#toTop::before` phải có đúng 1 luật với `content` khác rỗng** (mũi tên ↑ từng bị §1.22 xoá âm thầm mà 123 bài vẫn xanh) và **`#toTop::after` bị cấm hẳn** (`selOf(...).length === 0`); `mask-composite` = 0 trong cả hai tệp CSS nguồn; JS ghi `--pg` theo thứ tự **đọc trước viết sau**; chuông gật đúng 1 lần, khung cuối keyframe là trạng thái nghỉ an toàn. jsdom thật: `--pg` = `50`/`100`/`0`, nút bật tắt đúng ngưỡng 700px. **Đột biến: xoá `#toTop::before` → đỏ 2; dời `conic-gradient` về `::after` → đỏ 4** |
| `node tests/t_chap_nopager.js` | Đạt · 0 lỗi — **mới (§1.23)**: 0 dấu vết `#chapPager`/`chState.page`/`chState.per` trong HTML·JS·CSS (soi trên văn bản **đã bóc chú thích**, kể cả `<!-- -->`); khai báo `chState` không còn khoá `page`/`per`; jsdom với fixture **300 chương**: không gõ gì in đủ 300 dòng, **gõ “Chương” (khớp cả 300) cũng phải in đủ 300** — đây là nhánh phẳng từng bị cắt 24; dòng cuối đúng “Chương 300”, 0 `.pager`, 0 chữ “Trang 1/”, gõ “Chương 250” thì lọc hẹp lại; `.cha` có `content-visibility: auto` và **tập `contain-intrinsic-size` trùng khít tập `height`** kể cả trong media query (38px thường / 42px dưới 620px). **Đột biến: bỏ khai báo 42px → đỏ; bỏ `content-visibility` → đỏ; cắt danh sách còn 24 dòng → đỏ đúng thông điệp; thêm lại `per: 24` → đỏ** |
| `node tests/t_lock_gate.js` | Đạt · 0 lỗi — thêm **nhóm B2 (§1.24)** khoá hình dạng mới: ô nhập + nút hiện/ẩn + nút Mở chung MỘT thanh `.lg-bar` viền `--bd-ui`, vòng focus `:focus-within` ôm cả thanh, ô trong thanh `border: 0`, cổng `text-align: left`, KHÔNG `radial-gradient`, KHÔNG huy hiệu `.lg-ic`, ổ khoá inline trong `h3`, nút Mở là `.lg-go` (không còn `.btn pri` rời), màn hẹp giấu `.lg-ico`. Các nhóm A–H của §1.23 giữ nguyên. **Đột biến: căn giữa lại → đỏ; bỏ `.lg-bar` → đỏ; huy hiệu tròn quay lại → đỏ**  **Nhóm B3 (§1.25)**: ẩn mắt bẩm sinh `::-ms-reveal`/`::-ms-clear` ở cả nguồn lẫn bản build, `.lg-msg:empty` min-height 0 nhưng cấm `display:none` (live region), nền thanh `--surf2`. **Đột biến 3/3 đỏ** |
| `node tests/t_rd_scroll_only.js` | Đạt · 0 lỗi — **mới (§1.24)**: bốn tầng khoá việc bỏ chế độ đọc phân trang — nguồn hết `PAGES`/`paintPage`/`repaginate`/`rdAvail`/`rdPaged` và mọi nhánh `mode === 'paged'`, phím `PageDown`/`PageUp` không bị bắt, `turn()` còn đúng một việc; ngăn cài đặt mất ĐÚNG hàng "Kiểu xem" (bốn hàng kia còn); `RD_DEF` không còn `mode` và `rdGet()` xoá `mode` khỏi cấu hình lưu sẵn; CSS hết `.rd-paged`/`.rd-scroll`/`#rd.cut-in`; bản build hết chữ "Phân trang". **Đột biến: thêm hàng "Kiểu xem" → đỏ 2; `RD_DEF` nhận `mode` → đỏ; CSS nhận `.rd-paged` → đỏ** |
| `node tests/t_sheet_modal.js` | Đạt · 0 lỗi — **mới (§1.26)**: ngăn kéo là modal thật trong jsdom (`aria-modal`, focus vào panel, bẫy Tab hai chiều, đóng trả focus về nút mở), panel không được là `<aside role="dialog">`, lightbox là hộp thoại có `tabindex` và trả focus, bốn nút icon có `aria-keyshortcuts`, menu mobile hết `<a href="#">`, nguồn `cz-reader.css` 0 hex ngoài mask. **Đột biến 6/6 đỏ** |
| `node tests/t_focus_parity.js` | Đạt · 0 lỗi — **mới (§1.27)**: 12 selector công khai + 7 selector trang đọc có `:focus-visible`; `.cha:focus-visible` sáng nền như hover; không còn `class="empty" style` trong sáu tệp JS; `.empty.wide/.bare/.err` tồn tại và dùng token. **Đột biến 4/4 đỏ (§1.27) + 2/2 đỏ (§1.28: bỏ lời gọi `homeSkel()`, bỏ `.nf/.nr:focus-visible`)** |
| `node tests/t_icons.js` | Đạt · 0 lỗi — **mới (§1.29)**: mọi `icon(...)`/`ic(...)`/`data-ic` phải có trong bảng `P` (35 tên gọi / 78 tên bảng); nút chỉ-icon dùng svg chứ không ✕ chữ; bìa dự phòng svg `book` chứ không emoji 📖. **Đột biến 4/4 đỏ** |
| `node tests/t_status_tags.js` | Đạt · 0 lỗi — **mới (§1.30)**: màu tag trạng thái là token `--st-*` (mỗi hex đúng 1 lần trong cz.css, sắc tím lệch `#d8d4ea` bị gộp); băng góc thẻ viết "MỚI"; mực trắng `--tx-inv`; `STATUS_LABEL` trùng khít `stOpts` của admin; `.pill.lock` + `.hb-st.*` đủ luật màu. **Đột biến 5/5 đỏ (§1.30) + 1/1 đỏ (§1.31: trả băng về xếp đứng upright)** |
| `node tests/t_adult_gate.js` | Đạt · 0 lỗi — **mới (§1.32)**: hộp 18+ mở ra tiêu điểm nằm trên nút "Quay lại" an toàn (`[data-autofocus]` được `CZ.modal` tôn trọng); ba cửa vào nội dung đều chặn; nhớ có hạn 12 tháng; huy hiệu 18+ dùng `--tx-inv`. **Đột biến 4/4 đỏ (§1.32) + 3/3 đỏ (§1.33: huy hiệu đầu hộp, đoạn văn lặp, luật CSS khoanh id)** |
| `node tests/t_admin_copy.js` | Đạt · 0 lỗi — **mới (§1.34)**: câu rút gọn có trong admin.html/admin.js sinh ra, câu dài dòng biến mất, sentinel trạng rỗng giữ nguyên, ngân sách chữ ≤38.100. **Đột biến 3/3 đỏ** |
| `node tests/t_admin_ui.js` | Đạt · 0 lỗi — **mới (§1.35)**: label `for` của ô gõ xác nhận trong bản sinh; hết "Flush stats cache"/`<th>Views</th>`/`<th>Voters</th>` ở mockup + JSX + bundle; mỗi hex `#1a1113`/`#fff`/`#8ab4d8`/`#b3a3e0` chỉ còn 1 lần (khai báo token); luật focus toàn cục `body.admin :focus-visible` còn. **Đột biến 5/5 đỏ** |
| `node tests/t_admin_polish.js` | Đạt · 0 lỗi — **mới (§1.36), §1.39 MỞ RỘNG PHẠM VI**: 0 cỡ chữ lửng `.5px` (quét cả shorthand `font:`) nay soi **bốn tệp** — `src/admin/styles/admin.css`, `admin.css`, `admin.html` và `mockup/ssochuz-admin-mockup.html`; bản 1.36 chỉ soi hai tệp CSS nên để lọt 49 cỡ lửng của họ admin.html, trong đó hai chỗ 9.5px dưới cả sàn 10px. Chú thích trong bài ghi rõ ngoại lệ duy nhất: 6/7/8px của ba bìa thu nhỏ trong bản xem trước trang chủ (mô hình tỉ lệ, chữ là ba ký tự đầu tên truyện, đã có `aria-label`). `.btn` có transition bằng token `--t-fast`/`--a-ease`; bo góc điều khiển hết literal 4/5/6px. **Đột biến 3/3 đỏ** |
| `node tests/t_home_palette.js` | Đạt · 0 lỗi — **mới (§1.37)**: `.hsk-hero` khớp `.hero .hb-grid` trên 5 thuộc tính + mobile một cột; jsdom ba màn (fetch chậm ⇒ hero có 5 bìa khung chờ, fetch thường ⇒ khung chờ biến mất, palette ⇒ đủ nhóm/chip/Xoá/Enter/↓); 5 nút thanh đọc có `aria-label` không kèm phím tắt; scanner xét TEXTAREA/SELECT. **Đột biến 6/6 đỏ** |
| `node tests/t_nav_drawer.js` | Đạt · 0 lỗi — **mới (§1.38)**: drawer là hộp thoại thật (role/aria-modal gắn khi mở · gỡ khi đóng · bẫy Tab hai chiều · focus lọt ra ngoài bị kéo về) trên CẢ máy bật giảm chuyển động; vuốt trái 100px đóng và dọn transform, 30px thì ở lại, kéo dọc không cướp cuộn; safe-area cho drawer + `#toTop`; vùng chạm 46/44px khi `pointer: coarse`; một khối `.mnav-x` duy nhất; khối danh tính có đủ markup + paintAuth + CSS. **Đột biến 7/7 đỏ** |
| `node tests/t_skeleton.js` | Đạt · 0 lỗi — **mới (§1.39)**, bài thứ 138: `CZ.skel(n, cls)` dùng chung và ba trang **gọi chứ không dán chuỗi**; 0 cỡ chữ lửng trong `cz.css`/`cz-reader.css` (nguồn + build) và trong chín trang công khai, chỉ `--fs-kick` 10.5px ở lại (và phải CÒN); khung chờ lưới người khớp bìa thật qua `data-kind` + `--skw` 44/66px, cao 66px, `aspect-ratio: auto`; `statusBlock('load', …)` đứng trước `await CZ.registry()` — so trên nguồn **đã bóc chú thích** vì chú thích của đợt này kể lại thứ tự cũ; nền khung chờ `--surf3` (1,33:1) + `color-mix` đúng tông trang đọc (1,36:1); jsdom **chín trang** với fetch trễ 700ms: 12 khung chờ ở tác giả/couple/chuyển thể, `.psk` chỉ ở trang người, từng khung `aria-hidden`, cues chữ + spinner, dữ liệu về thì 0 khung còn lại và có thẻ thật, **0 lỗi JS trên cả chín trang** (bẫy hồi quy của `var card = one;`). **Đột biến 8/8 đỏ** |
| `node tests/t_fonts.js` | Đạt · 0 lỗi — **mới (§1.40)**, bài thứ 139, mười nhóm: 14 `@font-face` trỏ đúng tệp **có thật trên đĩa** và không tệp nào trong `assets/fonts/` bị bỏ quên; tổng font ≤ 300 kB (đang 248 kB); **`unicode-range` phủ mọi ký tự văn bản thật trong 1.283 chương** (chuẩn hoá NFC, xét theo từng nhóm họ · kiểu · độ đậm, ngoại lệ duy nhất `ā` U+0101 có ghi giá 42 kB); `--font`/`--font-head` tự host và **còn giữ** stack dự phòng; đủ nét thật 400/500/600/700 + trục variable 200–900 + nghiêng 400/700, mọi độ đậm CSS đang dùng đều có nét phục vụ (750/800 là ngoại lệ có lý do); không trang công khai hay `src/` nào gọi `fonts.googleapis.com` — quét trên mã **đã bóc chú thích** vì chú thích r94 nhắc tới host đó; `_headers` có `/assets/fonts/*` immutable đứng sau `/assets/*`; font không vào `PRECACHE` nhưng `swr()` cùng origin còn đó; giấy phép OFL 1.1 đi kèm **đủ cả hai họ**, có nguyên văn chứ không phải một đường dẫn, liệt kê đủ 14 tệp; bản build không rơi gì. **Đột biến 15/15 đỏ** (một mutant thứ 16 cố ý xanh: đổi tiêu đề họ trong tệp giấy phép vẫn đạt vì OFL đòi THÔNG BÁO BẢN QUYỀN đi kèm, không đòi cái tiêu đề) — hai mutant đầu **xanh oan** ở bản test thứ nhất và chính chúng buộc siết assertion (gộp phủ dấu theo họ thì face nghiêng 700 che lỗi của face nghiêng 400; chỉ đòi "có một face variable" thì một face tĩnh lọt qua) · **§1.41 MỞ RỘNG: mười → MƯỜI MỘT nhóm** — nhóm 6 viết lại thành quét **cả cây `.html`** (hết ngoại lệ cho `/admin`; loại đúng `docs/mockups/*` và `tests/fixtures/*` vì `_redirects` 301 chúng về `/`, và **đòi hai luật 301 đó còn nguyên**); nhóm 11 mới khoá `/admin` dùng chữ tự host: `admin-fonts.css` khai **đúng** các khối `@font-face` của `src/cz.css` (so từng khối), **chỉ** chứa `@font-face`, mọi `url()` có thật trên đĩa, `admin.html` link tuyệt đối / mockup link tương đối và JSON có entry nối hai đường dẫn, hai token `--font`/`--head` của admin **trùng** `--font`/`--font-head` của `cz.css` sau chuẩn hoá, **mọi** `font-family` trong `admin.html` đi qua `var(--token)`, không còn dấu vết `Fraunces`/`IBM Plex`/`'Inter'`/`preconnect`, `_headers` có luật cache riêng. **Đột biến 13/13 đỏ** |
| `node tests/t_rd_measure.js` | Đạt · 0 lỗi — **mới (§1.41), bài thứ 140**, bốn nhóm: (1) mặc định cột đọc ra **một** con số **680px** ở **12 chỗ** (token `--rd-w`, fallback `var()` của `cz.css`/`cz-reader.css`, chặn trên `min()` của `.rnav`, `RD_DEF.width`, ba nhánh mặc định trong `cz-story.js`, khung xem trước của admin) và **mỗi nguồn phải góp đủ số chỗ** mong đợi; (2) **tính lại ký tự/dòng** từ `--rd-size` + lề `.rtext` + advance **0,479 em đã đo** — mặc định **~73** nằm trong dải 60–75, Hẹp ~69, Rộng **~90 ≤ trần 95**, ba mức tăng dần, mức "Vừa" **bằng** mặc định, và 720px cũ **phải** rơi ngoài dải; (3) hai nhánh dời cấu hình đã lưu **720 → mặc định mới** (xoá khoá) và **900 → 820** (giữ ý "Rộng"), cả hai **trước** `Object.assign({}, RD_DEF, cur)` và **không đụng** mức nào còn đang mời chọn; (4) đúng lại trên **năm bản build**. **Đột biến 21/21 đỏ + 1 đối chứng xanh** (đổi `--rd-para` 1.05 → 1.06em) |
| `node tests/t_people_uiux.js` | Đạt · 0 lỗi — **mới (§1.42), bài thứ 141**: vỏ hai trang người nền tối + `theme-color #14110e`, hết script đọc theme/`#sprog`/`<style>` nội tuyến; `#ppSub` có `aria-live`+`aria-atomic`; ba nút sắp xếp `aria-pressed` và `?sort=az\|most\|new` lên URL (kể cả link chia sẻ, `?sort=` rác, chọn A–Z thì xoá tham số); tách hai nhóm theo **ngưỡng dữ liệu** và tiêu đề nhóm ẩn khi cả nhóm bị lọc hết; bìa xếp lớp = `min(3, số bộ)`; thẻ một bộ nêu **tên bộ đó**; `?q=` lạ hiện đúng chuỗi trong ô lọc và **không còn hai thông báo ngược nhau**; `⌘K`/`Ctrl K`/`/` trỏ vào ô lọc của trang chứ không mở ô tìm kiếm site; `hashchange` sang một người thì ẩn lại ô lọc + nhóm sắp xếp và hiện `<h2>` “Truyện” làm nhãn vùng lưới; nhãn nhóm là `<h2>` thật kèm **6 khai báo triệt luật reset `h1..h4`**; `<kbd>` của ô lọc **bằng đúng** nhãn `.k` trên đầu trang (bất biến nhất quán, không tự đoán lại hệ điều hành); bốn thẻ `og:` mỗi shell + `og:image` trỏ tệp có thật và **không** chứa số đếm từ registry; lọc ra **0 kết quả** thì `#ppEmpty` mang `.empty wide`, không `grid-column` nội tuyến, nêu đúng chuỗi, ẩn hết thẻ và hết nhãn nhóm; `/couple/` cùng cải thiện và **không** tách nhóm. Đột biến **36/36 đỏ** |
| `node tests/t_frame_budget.js` | Đạt · 0 lỗi — **mới (§1.23)**, khoá bốn thói quen quyết định độ mượt: (1) cả hai handler cuộn **ĐỌC trước VIẾT sau**, so **vị trí** lệnh trên nguồn **đã bóc chú thích** — không bóc thì chữ “scrollHeight” trong chính chú thích giải thích làm phép so đúng mãi mãi; (2) cả hai listener `{ passive: true }` và dồn về một `requestAnimationFrame` + cờ tick; (3) `resize` **không** được gọi thẳng `paintInk` (hàm này đọc `offsetLeft`/`offsetWidth` rồi viết `transform`, kéo cửa sổ một lượt là dàn trang lại hàng chục lần) mà phải gộp qua rAF + `inkTick`; (4) fetch cổng mật mã phải có `AbortController` **kèm `signal:` và mốc 5–15 giây dẫn tới `.abort()`**, dùng `aria-disabled` chứ không `disabled` thật, và có `if (busy) return` chặn bấm đúp. Bản build còn đủ `passive`/`AbortController`. **Đột biến: xoá dòng đọc → đỏ (chỉ sau khi vá lỗ hổng chú thích); `resize` gọi thẳng `paintInk` → đỏ 3; bỏ `AbortController` → đỏ 2** |
| `npm test` (chạy lần cuối: sau §1.41 — cột đọc 680px + `/admin` tự host chữ) | **Tất cả bài kiểm thử đều đạt** — **140/140, thoát 0** (`/tmp/s35.txt`). Bài mới `t_rd_measure.js`; `t_fonts.js` mở rộng nhóm 6 + thêm nhóm 11. ⚠ Bẫy của chính đợt này: lượt suite khởi chạy TRƯỚC khi nhánh dời `width:900` được thêm vào `src/cz-app.js` và build lại, nên phải chạy lại từ đầu — sửa `src/` hay `tests/run.js` giữa lúc suite đang chạy thì kết quả không còn là của MỘT cây duy nhất |
| Chú thích trong `src/cz.css` | **394 mở / 394 đóng** — cân bằng tuyệt đối sau khi dọn 3 chỗ hở (bản gốc trước khi tách: 478 / 475). `src/cz-reader.css` cũng 0 lệch; `tests/t_css_split.js` nay bắt mọi lệch khác 0 |
| `python3 tools/check_css.py` | thoát 0 · bảng công khai **12 lớp thiếu định nghĩa / 110 lớp không ai dùng** · bảng bàn biên tập **2 / 96** — **đúng mốc trước §1.23**. Có lúc nhảy **12 → 14** vì markup cổng mật mã mới sinh hai class treo `lg-eye-t` / `lg-lbl`; không cho qua mà viết luật thật cho chúng (`white-space: nowrap` vì ô nhập chừa `padding-right: 78px` đúng bằng cỡ “icon + Hiện”, nhãn xuống dòng là tràn lên chữ đang gõ) rồi mới về 12. **§1.39**: tool không nhận diện tên lớp truyền qua tham số helper nên `.psk` (sinh bởi `CZ.skel(12, 'psk')`) bị đếm oan thành "lớp không ai dùng" — 107 → 108; nay bắt cả dạng nguồn lẫn dạng minify `skel(12,"psk")` và về lại **12 / 107** · bàn biên tập **2 / 96**. Hai "lớp thiếu định nghĩa" còn lại của bảng công khai (`story-inline-image`, `v2tiptap-prose`) đã xác minh là **không phải bug**: ảnh nội tuyến trong chương do `.rtext img` lo, còn `.rte` đã có luật đầy đủ ở `cz.css:3192` · **§1.41** chạy lại vẫn thoát 0 với **12 lớp thiếu định nghĩa / 107 lớp không ai dùng** và **2 / 96** — đợt này chỉ đổi CON SỐ và chú thích trong `src/*.css`, không thêm hay bớt lớp nào (con 110 ở đầu dòng là mốc cũ trước §1.39) |
| `npm run og` + `node tools/check_og.mjs` | Đã sinh lại **67 trang** `truyen/<slug>/index.html` + 134 luật tĩnh trong `_redirects` sau khi đổi `<title>` của `truyen.html` (tiêu đề OG thế đúng chuỗi `TITLE_OLD`) · `check_og` thoát 0, `errors: []` |
| `node tools/check_homepage_css.mjs` | Đạt: 81 lớp mới đều có CSS, 81 lớp `hp-*` không chết, **không màu literal**, tương phản chip đúng |
| `tools/check_csp.mjs` | Đạt · **82 HTML quét · 7 hash inline khớp · 0 hash thừa**. §1.41 làm **đổi hash** của `mockup/ssochuz-admin-mockup.html` (`sha256-9GDEFXf…` → `sha256-58MOX2j…`) vì lời văn "Hệ thống thiết kế" nằm TRONG `<script>` nội tuyến của mockup; hash của `admin.html` **không đổi** vì bản prod tách nguyên khối tài liệu đó thành `admin-docs.html` tải theo yêu cầu. Bài này **đỏ thật** trước khi xoay hash — đúng chức năng của nó. ⚠ Bài chỉ quét tệp **tracked** nên thêm trang mới phải `git add` trước (đã gặp ở §1.40: `htmlQuet` 81 → **82**) |
| `node tools/check_headers.js` | Đạt · **43 luật** (42 → 43: thêm `Cache-Control: no-cache` cho `/admin-fonts.css` — tệp SINH từ `src/` nên phải như `cz.css`, cache dài thì đổi font bên `src/` khách vẫn đọc bộ chữ cũ) · CSP luật `/*` **không còn** `https://fonts.googleapis.com` trong `style-src` lẫn `https://fonts.gstatic.com` trong `font-src` · `/sw.js` vẫn giữ luật CSP riêng đứng SAU khối `/*` để tải hộ ảnh bìa ở host ngoài |
| `tools/check_og.mjs` / `check_html.js` / `check_secrets.js` / `check_src.js` / `check_version.mjs` | 67 OG sạch · 176 luật `_redirects` không vòng lặp · không secret · bản phát hành khớp `src/` · phiên bản thống nhất **1.22.0** |
| Biến CSS chưa khai báo | **0** (trước: `--fg`, `--rd-dim`, `--mono`, `--err`, `--gold` đều là "token ma") |
| Cỡ chữ dưới 10px trong `src/cz.css` | **0** |
| Gọn chữ (mục 1.17) | **20 chuỗi · 1.906 → 1.226 kí tự (gọn 36%)** · 3 tiêu đề tab sửa · 99 chuỗi dài còn lại bị kiểm thử khoá nguyên văn, chuyển sang mục 4.8 |
| Kích thước JS sau gọn chữ | `cz-auth.js` 47,4 → **21,9 kB** (62% trần 35 kB) · `cz-story.js` 139,2 → **70,6 kB** (78% trần 90 kB) · `cz-space.js` 42,7 → **26,4 kB** (63% trần 42 kB) · tổng 968,0 → **533,7 kB**. Cảnh báo dung lượng vẫn chỉ một: `cz-home.js` 30,8 kB (88%) |

`CZ_SW_VER` nâng `20261124v20` → `20261126v21`, rồi → `20261126v22` khi thêm
`/cz-reader.css?v=20261121r131` vào `PRECACHE`, rồi → **`20261126v23`** sau đợt gọn chữ (mục 1.17):
`cz-auth.js`/`cz-story.js`/`cz-space.js` và `admin.html` **đổi nội dung mà URL `?v=` không đổi**, kho
shell của SW lại cache-first theo `CZ_SW_VER`, nên không nâng version thì người đọc quay lại vẫn nhận
đúng bản chữ dài cũ. Service worker precache `/cz.css?v=20261121r131`
theo chiến lược cache-first, nên **không nâng version thì người đọc quay lại vẫn nhận CSS cũ**
dù `_headers` có `no-cache`. Chuỗi `?v=` của asset **giữ nguyên** có chủ đích: 78 tệp HTML
(kể cả `/truyen/<slug>/index.html` do `npm run og` sinh) và `PRECACHE` của `sw.js` đang hard-code
cùng một chuỗi; `tests/t_sw_precache.js` sẽ đỏ ngay nếu hai bên lệch.

---

## 3. Những việc **không** làm, và lý do

1. **Không đổi nhận diện thương hiệu** (màu son, phông chữ có chân, bố cục quạt hero).
   `docs/product-improvement-roadmap.md` §4 xếp việc này ngoài phạm vi; yêu cầu lần này là
   *đánh bóng chất lượng giao diện*, không phải thiết kế lại.
2. **Không thêm theme sáng.** Kho đang tối-duy nhất có chủ đích (nền đọc đã bỏ hẳn kem/trắng
   từ 11/2026), và `tests/t_mobile.js` **cấm** sự xuất hiện của `[data-theme="light"]` / `.tsw*`.
3. **Không nâng `?v=` của `cz.css`** — xem mục 2: an toàn về cache và tránh phá `t_sw_precache`.
4. **Không đụng các cỡ 6–8px của mô hình thu nhỏ trong ô xem trước Homepage** (admin): đó là
   bìa giả rộng 26–34px, nâng chữ lên 10px sẽ tràn hộp và phá đúng mục đích "xem trước tỉ lệ".
5. **Không viết thêm CSS mới ngoài các luật a11y.** Ràng buộc "97% trần 215 kB" đã được
   gỡ ở mục 1.12 (nay `cz.css` ở 79% trần 195 kB, tức còn ~26 kB chỗ trống), nhưng phạm vi
   đợt này vẫn chỉ là sửa lỗi a11y — không thêm tính năng giao diện mới.

---

## 4. Việc nên làm tiếp (chưa làm trong đợt này)

1. ~~**Ngân sách `cz.css`**~~ — **ĐÃ LÀM** ở mục 1.12: tách `cz-reader.css` (473 luật,
   18,6% nguồn), `cz.css` 208,8 → 168,8 kB, trần hạ 215 → 195 kB, trang chủ nhẹ thêm
   7,7 kB gzip. Ước tính ban đầu "~40% tệp" là quá lạc quan: đo thật bằng đối chiếu tên lớp
   với từng trang thì phần *chỉ* trang truyện dùng là 18,6%; phần còn lại là CSS dùng chung
   (`.btn`, `.card`, `.pill`, `.modal`, `.sheet`, `.crumb`…) mà trang đọc vẫn cần.
2. **`cz-home.js` 30,8 kB (88% trần 35 kB)** — **QUYẾT ĐỊNH: chưa tách, và đây là lựa chọn có cân
   nhắc chứ không phải bỏ quên.** Lý do: (a) nó mới chạm **ngưỡng cảnh báo** 28 kB, chưa phải trần;
   (b) bài học từ lần tách `cz.css` ở mục 1.12 là chi phí thật không nằm ở việc dời mã mà ở **rà tầng
   kế thừa** — lần đó phải đối chiếu 4 vòng mới hết đụng độ, phát hiện 6 chỗ lật thứ tự và phải thêm
   3 luật GƯƠNG; với JS thì rủi ro tương đương là thứ tự khởi tạo và biến dùng chung giữa các khối;
   (c) kho này **không có trình duyệt** để kiểm bằng mắt (không chromium/playwright — `t_layout_browser.js`
   không chạy được), nên một ca tách lớn chỉ kiểm được bằng jsdom. Khi nào `cz-home.js` cần thêm tính
   năng và vượt 32 kB thì tách luôn một thể, đừng tách chỉ để hạ con số.
3. ~~**2.5.7 Dragging Movements**~~ — **ĐÃ RÀ VÀ SỬA 2026-11-26** (mục 1.16): cả kho chỉ có hai
   chỗ dính kéo, một chỗ thiếu lối không-kéo thật (dời ảnh trong hộp cắt ảnh đại diện) đã thêm
   lối phím; bàn biên tập hoá ra **không có** kéo-thả sắp xếp nào để rà.
4. ~~**3.3.7 Redundant Entry / 3.3.8 Accessible Authentication**~~ — **ĐÃ RÀ VÀ SỬA 2026-11-26**
   (mục 1.19): 3.3.8 **đạt sẵn** — cả kho đăng nhập không có ô mật khẩu nào, vào bằng magic link
   (bấm link, không chép mã OTP) hoặc Google OAuth, không chỗ nào chặn dán, `#czMail` có
   `autocomplete="email"`. Cổng mật mã truyện khoá được thêm nút **Hiện/Ẩn** có `aria-pressed`
   (vượt yêu cầu: chữ bị che kín khiến gõ sai mà không biết sai ở đâu). 3.3.7 hở một chỗ cho
   **khách chưa đăng nhập** — tên vừa gõ trong khung bình luận nay điền sẵn ô “Tên hiển thị” ở
   My Space, chèn làm bậc dự phòng cuối nên không đổi thứ tự ưu tiên cũ.
5. ~~`tools/check_css.py` nên quét thêm `404.html`, `my-space.html`, `profile.html`, `chuyen-the.html`~~ —
   **ĐÃ SỬA 2026-11-26** (mục 1.14): nay soi đủ 9 trang công khai + 12 script + bề mặt admin cũ,
   tách hai bảng CSS công khai / CSS bàn biên tập, đọc cả `<style>` nội tuyến, bóc chú thích HTML,
   lọc tên lớp hợp lệ; báo “thiếu định nghĩa” từ 185 xuống 12 (đã rà tay: 0 lỗi thật) và “không ai
   dùng” từ 288 xuống 110.
6. ~~Đưa các mốc đo ở báo cáo này thành kiểm thử~~ — **ĐÃ LÀM 2026-11-26** (mục 1.15):
   `tests/t_wcag_tokens.js` đọc `:root`/`body[data-rd]`/`@media (prefers-contrast: more)` từ
   `src/cz.css`, tự tính tương phản theo WCAG (có phủ alpha, có `color-mix`) và khoá 33 cặp màu/nền
   theo ngưỡng 4.5:1 / 3:1, cộng 21 token bắt buộc, 3 token ma cấm quay lại, sàn chữ 10px và
   token còn đủ trong bản build. Đã đăng ký vào `tests/run.js`.
7. ~~Ba chú thích CHƯA ĐÓNG trong `src/cz.css`~~ — **ĐÃ SỬA 2026-11-26** (xem mục 1.13).
8. **99 chuỗi giao diện dài đang bị kiểm thử khoá nguyên văn** (phát hiện ở mục 1.17). Đợt này mới
   sửa được 20 chuỗi tự do; phần còn lại muốn gọn thì phải đổi **cả bài kiểm thử trong cùng một lần**
   (`t_hero.js` khoá nhãn `Thông tin truyện`, `t_comment_sticker.js` khoá gợi ý bình luận/báo lỗi,
   `t_worker.mjs`/`t_lock.mjs` khoá chữ “Cloudflare KV”…). Nên làm thành một đợt riêng có bảng
   trước/sau, đừng trộn vào đợt trợ năng.
9. ~~**`src/cz-react.js` + cz-dice: tệp mồ côi, quyết định giữ hay xoá**~~ — **QUYẾT ĐỊNH: GIỮ.**
   30,1 kB nguồn / 16,6 kB build, không trang nào nạp kể từ r89e/r90. Giữ vì **chi phí giữ gần bằng 0
   mà chi phí xoá thì không hoàn lại được**: tệp đã bị loại khỏi `PRECACHE` của `sw.js` nên người đọc
   không bao giờ tải nó (không tốn băng thông, không tốn thời gian tải), `tools/check_css.py` cũng đã
   được loại nó khỏi tầm soi (mục 1.14) nên nó không gây nhiễu bảng báo; thứ duy nhất nó chiếm là chỗ
   trong kho. Ngược lại, lịch sử git của repo này chỉ có **một commit vuông** (`0aa5f6c`) nên xoá là
   mất thật — chính lần rà trước đã thử tìm lại selector bị nuốt trong lịch sử và không khôi phục
   được. `tests/t_react.js` đang khoá đúng điều cần khoá: “trang đọc **không** tải `cz-react.js`”, tức
   là khoá tình trạng mồ côi chứ không khoá việc nó phải được dùng. Khi nào chắc chắn không bật lại
   tính năng đó thì xoá cả ba (`src/cz-react.js`, `cz-dice`, `t_react.js`) trong một lần.
   **ĐÃ XOÁ 2026-12-01** (đợt đánh giá UI/UX, mục 1.5 — chủ trang duyệt): `cz-react.js` + `src/cz-react.js`
   bỏ khỏi kho, khỏi `JS` list của `build_site.mjs`/`check_src.js`, khỏi `bundle_budget.mjs`.
   `t_react.js` **giữ** — nó chỉ cần tên tệp để khoá “không trang nào nạp”, chạy rc=0. `cz-dice` không
   đụng (`/boc-bai/` còn nạp thật). Chi tiết: `docs/features/hero-banner-2026-10.md` §33.
10. ~~Đối chiếu số liệu `tools/check_css.py` với văn bản báo cáo~~ — **ĐÃ SỬA 2026-11-26**: báo cáo
    từng ghi “14 lớp thiếu định nghĩa” ở bốn chỗ (§1.14 tiêu đề + bảng + đoạn rà tay + đoạn `cz-react`,
    §2, §4-mục-5) trong khi công cụ cho **12**. Đã chạy lại và sửa cả năm chỗ cho khớp; bảng kê trong
    §1.14 vốn đã đúng 12 lớp (`pv`, `si`, `cmt-sticker-img`, `story-inline-image`, `v2tiptap-prose`,
    `v3b`+`sched`, `space-view`, `space-public-summary`, `home-personal`, `dice-page-body`, `mtip`) —
    chỉ phần văn bản là lệch. Con số “185 → 14” còn lọt vào `docs/reports/README.md`, đã sửa luôn.

### 4.A. Đối chiếu uiverse.io với kho — ĐÍNH CHÍNH: phần lớn shortlist ban đầu là SUY ĐOÁN SAI

Chủ site đưa <https://uiverse.io/elements> (4.513 element CSS/Tailwind, **giấy phép MIT**) làm nguồn
để đào. Bản danh sách đầu tiên tôi đưa ra (7 pattern nên lấy) được viết **từ mô tả của uiverse, chưa
đối chiếu với kho**. Khi bắt tay làm và đọc mã thật thì hoá ra phần lớn những thứ đó **đã có sẵn**,
và có sẵn ở dạng tốt hơn bản trên uiverse. Ghi lại đây để khỏi ai đào lại:

| # | Pattern uiverse | Kiểm chứng trong kho | Kết luận |
|---|---|---|---|
| ② | Menu tài khoản “Signed in as” | `paintAuth()` (`cz-app.js:2155`) đã vẽ `.amtop` có avatar + tên + email + huy hiệu “quản trị”, rồi 4–5 `role="menuitem"` có icon; `cz.css:1954` có `.amenu` bo góc, đổ bóng, và hiệu ứng các mục nhích lên so le | **ĐÃ CÓ**, đầy đủ hơn bản uiverse |
| ④ | Toast thành công/lỗi có icon + tự hết | `toast()` (`cz-app.js:1642`) đã có icon `check`/`alert`, tối đa 3 cái (cũ nhất tự rụng), lỗi giữ 5s / thường 3s, **trỏ vào thì dừng đếm giờ**, và `role="status"` + `aria-live="polite"` | **ĐÃ CÓ** |
| ⑤ | Phân trang | `cz-home.js:900–905` đã vẽ `.pg` với Trước/Sau, số trang, và `…` khi dài | **ĐÃ CÓ** |
| ① | Menu ngữ cảnh / dropdown dạng thẻ | Ngôn ngữ thị giác đã có: `.amenu`, popover Bộ lọc (`cz.css:1282`), menu sắp xếp tự vẽ dạng listbox (`cz.css:1318` — thay `<select>` vì danh sách xổ của HĐH không theo được nền tối). **Không có nút “⋯” trên thẻ truyện** để mà gắn menu | **ĐÃ CÓ phần nhìn**; cái thiếu thật là **phím** — xem mục 1.18 |
| ③ | Giữ-để-xác nhận cho hành động phá huỷ | Mọi hành động xoá đã đi qua `CZ.confirm`: `cz-space.js:659` (xoá tiến độ một truyện), `:667` (xoá lịch sử), `:700` (xoá tủ). Bên admin còn mạnh hơn: phải **gõ chữ `KHÔI PHỤC`** | **THỪA** — thêm hold-to-confirm là đổi hành vi đang đúng, và dễ phạm lại 2.5.7 vừa sửa |
| ⑥ | Công tắc sáng/tối | Trang **chỉ có nền tối theo thiết kế**: `cz-app.js:1185` và `:1207` ép `data-theme="dark"`, `src/cz.css` chỉ có MỘT bảng màu trong `:root` | **KHÔNG ÁP DỤNG** — thêm theme sáng là viết lại cả bảng màu, ngược quyết định thiết kế |
| ⑦ | Input nhãn nổi (floating label) | Quét thật thì vấn đề **không phải thiếu hiệu ứng nhãn nổi**, mà là 8 điều khiển **không có tên truy cập** | **ĐÃ LÀM** ở mục 1.18, nhưng làm đúng bản chất: thêm `aria-label`, không thêm hiệu ứng |

**Bài học rút ra:** `fetch_page` chỉ trả ~100 kí tự đầu mỗi khối mã nên không đọc được CSS của họ;
và kể cả đọc được cũng không nhấc nguyên xi — `tools/check_homepage_css.mjs` **cấm màu literal**
(sau `VÒNG 17`), CSP là `script-src 'self'` + 6 hash, và mỗi tệp có trần dung lượng. Nhưng lý do
khiến cả danh sách trật mới là lý do đáng ghi: **tôi mô tả uiverse rồi suy ra kho đang thiếu, thay
vì đọc kho trước**. Sau khi đọc thì 7 mục chỉ còn **1 việc thật** (bộ phím cho menu) và **1 việc
đúng bản chất hơn** (tên truy cập cho ô nhập) — cả hai nằm ở mục 1.18.

Kho này vì vậy **không cần** element uiverse nào về mặt nhìn; thứ nó thiếu là **hành vi bàn phím
đúng theo ARIA APG cho những widget đã tự khai báo semantics**. Đó là loại lỗi axe-core không bắt
được (mục 1.18 giải thích vì sao).

11. **`--rd-line: 1.8` trong `src/cz.css` lệch với `RD_DEF.line = 1.85`** — phát hiện khi làm §1.41,
    đúng loại lệch mà `tests/t_rd_measure.js` nay khoá cho `--rd-w`. Không phải lỗi nhìn thấy ngay:
    `applySettings()` của `cz-story.js` gán lại cả bốn custom property (`--rd-size` / `--rd-line` /
    `--rd-para` / `--rd-w`) lúc khởi động, nên token 1.8 chỉ sống trong khoảng trước khi JS chạy —
    tức một nhịp dàn trang lại rất nhỏ ở lần vẽ đầu, chứ không phải giãn dòng sai. Chưa sửa trong đợt
    này vì (a) không nằm trong hai việc anh giao, và (b) sửa là đổi giá trị trước-JS của MỌI trang đọc
    nên phải xem bằng mắt, mà kho này không có trình duyệt. Cách sửa đúng khi làm: đổi token thành
    **1.85** cho khớp `RD_DEF`, rồi mở rộng nhóm 1 của `t_rd_measure.js` để `--rd-size` / `--rd-line` /
    `--rd-para` cũng phải ra MỘT con số ở mọi nơi như `--rd-w` đang bị đòi.

12. **`cz.css` đã chạm ngưỡng CẢNH BÁO dung lượng** — phát hiện khi làm §1.42: build **179,2 kB**
    trong khi `bundle_budget.mjs` cảnh báo từ **178 kB** (trần 195). Vòng này đã tự bù bằng cách dọn
    **14 khai báo chết** (khối `.people .pcard` di sản thẻ dọc + bốn luật `.people` bị `<style>` nội
    tuyến của shell đè + bốn luật `.crumb` đè lớp toàn cục), nhưng phần thêm mới (vỏ trang người,
    `.ptools`/`.plead`/`.pmeta .ti`/`.plist-h`, hai media query, năm khai báo `inherit` của `.plead`) vẫn làm tệp nhỉnh hơn +1.443 byte. Việc nên làm
    tiếp là một vòng **quét CSS chết toàn cục** giống cách §1.42 đã làm cho `.people`: `tools/check_css.py`
    đang báo *12 lớp thiếu / 108 lớp chưa dùng* cho bản công khai, tức còn dư địa lớn hơn nhiều con số
    1 kB này. Chưa làm trong đợt này vì anh giao một trang cụ thể, và quét cả cây thì phải xem bằng mắt
    từng luật — kho này không có trình duyệt.
    **Bẫy phải ghi trước khi quét:** danh sách “chưa dùng” của `check_css.py` có **dương tính giả** với
    tên lớp **ghép chuỗi trong JS**. Hai lớp do chính §1.42 thêm vào đang bị liệt là chết — `one`
    (`.pmeta.one`) và `run` (`.pmeta .d.run`) — trong khi jsdom đếm được **26 phần tử `.pmeta.one`,
    3 `.d.run`, 29 `.d.done`** trên `/tac-gia/`. Nguyên nhân: `cz-people.js:287` viết
    `'<span class="pmeta' + (rows.length === 1 ? ' one' : '') + '">'`, còn tool chỉ bắt
    `class="…"` nguyên khối nên chỉ thấy `pmeta`; `done` không bị liệt vì có nơi khác trong `cz-app.js`
    viết đủ chữ. Vòng quét CSS chết **phải kiểm chứng từng lớp bằng runtime/DOM** (hoặc mở rộng
    `used_classes()` bắt cả mảnh chuỗi sau `class="`) chứ không được xoá theo danh sách này.

13. **`tools/audit_a11y.mjs` quét trang công khai theo DANH SÁCH HARDCODE** — phát hiện khi làm §1.42:
    `publicScenarios` chỉ nêu `index`, `truyen.html` ×2, `my-space`, `boc-bai`, `profile`, `404`, nên
    `/tac-gia/` và `/couple/` **chưa một lần qua axe-core** dù đã sống qua nhiều vòng rà soát và dù
    `scan_uiux.js` + `check_html.js` + 141 bài khoá đều xanh. Vòng này đã thêm bốn màn cho hai trang đó
    (24 → **28 màn**, kể cả `?sort=most` là trạng thái duy nhất có nhãn nhóm) và axe bắt ngay `heading-order` thật. Nhưng cách thêm vẫn là **kể tên từng trang**,
    nghĩa là trang công khai sinh ra sau này lọt lưới y hệt. Việc nên làm tiếp: dựng danh sách màn bằng
    cách **quét cây** — mọi `*.html` ở gốc và mọi `*/index.html`, trừ `admin*.html` và `mockup/` — rồi
    khai báo trạng thái riêng (URL có tham số, `requireDesc`) cho những màn cần nhiều hơn một trạng thái.
    Chưa làm trong đợt này vì đổi cách liệt kê sẽ kéo theo việc **soi lại toàn bộ trang chưa từng bị quét**
    (có thể ra nhiều lỗi thật ngoài phạm vi hai trang người), mà anh giao một trang cụ thể.

---

## 5. Tệp đã đổi

```
src/cz.css                          token mới, focus, 1.4.11, sàn chữ, 2.5.8, 2.4.11,
                                    prefers-contrast, forced-colors, dọn mã chết
src/cz-app.js                       IS_MAC / MODKEY / MODK + mountShell viết lại <kbd>
src/admin/styles/admin.css          --a-bd-ui/-hi/--a-ring-halo, focus ô nhập, scroll-padding
mockup/ssochuz-admin-mockup.html    nguồn của admin.html THẬT: --bd-ui, focus ô nhập & bảng lệnh,
                                    scroll-padding (html + .table-wrap), sàn chữ, prefers-contrast,
                                    forced-colors
index.html                          aria-live rời #rank → #rankSummary
404.html                            viết lại: nhận diện thật, theme-color, 6 lối phục hồi
src/shared/version.js, package.json, package-lock.json, worker/README.md   1.21.1 → 1.22.0
sw.js                               CZ_SW_VER 20261124v20 → 20261126v22 → v23 (gọn chữ đổi nội dung
                                    bundle mà URL ?v= không đổi), PRECACHE thêm
                                    /cz-reader.css?v=20261121r131
_headers                            thêm khối Cache-Control: no-cache cho /cz-reader.css
truyen.html                         thêm <link> cz-reader.css SAU cz.css
truyen/<slug>/index.html × 67       sinh lại bằng npm run og (kế thừa link mới)

--- TÁCH CSS (mục 1.12, làm tiếp cùng ngày) ---
src/cz-reader.css  (MỚI)            473 luật chỉ-trang-truyện + khối “GƯƠNG THỨ TỰ TẦNG”
src/cz.css                          bớt 473 luật; banner mục 11 đổi thành ghi chú “phần dùng chung”
tools/build_site.mjs                const CSS = ['cz.css', 'cz-reader.css']
tools/check_src.js                  đối chiếu src ↔ bản build cho cả tệp mới
tools/bundle_budget.mjs             cz.css 195/215 → 178/195 · thêm cz-reader.css 45/55
tools/audit_a11y.mjs                readerInitial tính thêm cz-reader.css
tools/check_css.py                  gộp lớp của cả hai tệp khi báo “lớp chết / lớp thiếu”
tools/dev_server.py                 BUILD_FILES thêm cz-reader.css (trang tự tải lại khi đổi)
tests/mk.js                         css:true nhúng cz-reader.css SAU cz.css (đúng thứ tự tầng)
tests/t_sw_precache.js              mở rộng khoá sang /cz-reader.css
tests/t_css_split.js  (MỚI)         khoá ranh giới hai tệp, thứ tự link, khối gương, token --rd-*

--- GỌN CHỮ + TIÊU ĐỀ TAB (mục 1.17, làm tiếp cùng ngày) ---
truyen.html                         <title> “Đang tải… · ssochuz library” → “Truyện · ssochuz library”
tools/build_og.mjs                  TITLE_OLD + chú thích đổi theo (script ném lỗi nếu hai bên lệch)
tools/check_og.mjs                  chú thích tiêu đề dự phòng đổi theo
boc-bai/index.html                  <title> bỏ nhãn trùng “Bốc bài ·”
tools/build_admin_html.mjs          <title> của admin.html (tệp SINH — sửa admin.html trực tiếp là vô ích)
my-space.html                       tiêu đề khối 85 → 15 kí tự, dòng đăng nhập, ghi chú kệ công khai
404.html                            đoạn dẫn 144 → 126, bỏ “nhé” và chữ lặp
src/cz-auth.js                      8 chuỗi: phiên Google, “Nhờ quản trị kiểm tra”, khối cảnh báo
                                    trong hộp đăng nhập (bỏ đường dẫn tệp docs/reports/…), toast,
                                    aria-label + gợi ý hộp cắt ảnh
src/cz-story.js                     2 chuỗi: chặn chấm sao, toast thích chương (“người thích” → “phiếu”
                                    cho khớp dòng 654 cùng tệp)
src/cz-space.js                     1 chuỗi: gợi ý tên hồ sơ hai câu → một câu
mockup/ssochuz-admin-mockup.html    4 chuỗi: nhãn NAV “Đăng nhập / nối Worker” → “Đăng nhập”,
                                    mô tả sạp báo, mô tả Flush, khôi phục từ tệp
_headers                            XOAY 2 HASH CSP (script nội tuyến của admin/mockup đổi theo chữ):
                                    Jm5z7OJS… → DvQy9bHl… · nmfvV+z7… → Dlacx+N0…
admin.html, truyen/<slug>/ × 67     sinh lại (npm run build:admin · npm run og)
docs/reports/README.md              185 → 12 (sửa số lệch), thêm câu về đợt gọn chữ

--- MENU APG + TÊN TRUY CẬP (mục 1.18, làm tiếp cùng ngày) ---
src/cz-app.js                       handler keydown chung cho #czAuthMenu + #czNotifMenu (↑/↓ vòng,
                                    Home/End, Esc trả focus về nút mở, Tab đóng không giữ focus,
                                    chuồng role="status", dời focus bù khi danh sách chuông vẽ xong);
                                    GỠ 2 handler Esc cũ (chạy trước và nuốt mất việc trả focus);
                                    5 aria-label cho form bình luận/trả lời. 107,7 → 109,0 kB (87%)
src/cz-story.js                     aria-label cho #rpText (ô chữ trong hộp Báo lỗi — label kế bên
                                    là for="rpImage", gắn cho ô TỆP ẢNH chứ không phải ô chữ)
truyen.html                         aria-label cho #chapQ và #tocQ (hai ô này có <label class="search">
                                    bọc ngoài nhưng bên trong CHỈ có icon, không chữ)
tests/t_menu_keys.js  (MỚI)         khoá bộ phím APG + 8 aria-label; đã kiểm đột biến 2 lần
tests/run.js                        đăng ký t_menu_keys.js sau t_drag_free.js (121 mục)
truyen/<slug>/index.html × 67       sinh lại bằng npm run og (truyen.html đổi thì 67 trang này lệch)

--- 3.3.7 + 3.3.8 (mục 1.19, làm tiếp cùng ngày) ---
src/cz-story.js                     nút Hiện/Ẩn cho #unlockPw (aria-pressed, trả focus về ô nhập);
                                    70,6 → 71,0 kB (79% trần 90 kB)
src/cz-space.js                     displayProfile() thêm bậc dự phòng cuối: tên khách đã gõ trong
                                    khung bình luận (khoá ssochuz-cmtname) điền sẵn ô “Tên hiển thị”;
                                    26,4 → 26,5 kB (63% trần 42 kB)

--- prefers-reduced-motion (mục 1.20) ---
src/cz.css                          luật toàn cục ở dòng 229 thêm animation-delay: 0ms !important và
                                    transition-delay: 0ms !important — trước đó chỉ triệt duration nên
                                    hero .hb-info vô hình tới 250ms và .amenu tới 100ms khi bật giảm
                                    chuyển động; 168,8 → 168,9 kB (87% trần 195 kB)

--- CHUYỂN ĐỘNG THAM KHẢO THƯ VIỆN MỞ (mục 1.22) ---
src/cz.css                          ① parity bàn phím: nối .card:focus-visible vào CÙNG danh sách selector
                                    với .card:hover ở 8 luật (nâng bìa + viền son, tiêu đề đổi màu, zoom ảnh,
                                    2 luật khối Quiet motion, 2 luật nâng 4px trang My Space, 1 luật triệt
                                    tiêu trong prefers-reduced-motion) → 11 selector có cặp. @media
                                    (hover: none) cố tình KHÔNG nối: máy chạm tắt hover nhưng phải GIỮ focus
                                    ② #toTop::after: vòng tiến trình conic-gradient(var(--pg)) ghép 2 lớp mask
                                    linear-gradient với mask-composite:exclude + padding 2px để bám bo góc
                                    VUÔNG --r:6px (không phải border-radius:50% + mask radial)
                                    ③ .hnotif .hbtn.hasnew .i + @keyframes bellNudge (11°→−9°→4°→0, trục ở
                                    đỉnh chuông): 0 byte JS, 0 timer, bám lớp .hasnew sẵn có. Thay cho vòng
                                    ping đã bị overflow:hidden của .hbtn cắt cụt
                                    ④ #toTop:hover + @keyframes toTopLift: độ nảy nằm TRONG keyframe, easing
                                    vẫn là --ease-spring sẵn có
                                    KHÔNG thêm --ease-spring-2 của Open Props: khối "Quiet motion" CUỐI tệp là
                                    baseline top-level (không nằm trong @media nào) và đã cố tình khai báo lại
                                    --ease-spring thành đường cong không nảy
                                    168,9 → 170,0 kB (87% trần 195 kB) · chú thích 394 → 397 mở/đóng
src/cz-app.js                       scrollUI() ghi --pg ngay trong requestAnimationFrame sẵn có: mẫu số là
                                    scrollHeight − innerHeight, làm tròn số nguyên, và CHỈ ghi khi con số đổi
                                    (giữ nguyên ý cũ của hàm: "không ghi style mỗi khung hình"). Không kẹp 100
                                    vì conic-gradient tự kẹp stop. 109,9 → 110,0 kB = 112.634 byte, DƯỚI
                                    ngưỡng cảnh báo 110 kB (112.640) đúng 6 byte
tests/t_motion_ui.js  (MỚI)         khoá cả bốn nhóm, bất biến có điều kiện về overflow:hidden, trạng thái
                                    nghỉ của keyframe, và hành vi --pg thật trong jsdom; 9/9 đột biến đỏ
sw.js                               CZ_SW_VER 20261126v23 → 20261126v24: nội dung cz.css/cz-app.js đổi mà
                                    ?v= giữ nguyên, nên phải đổi TÊN KHO shell (C_SHELL ghép từ CZ_SW_VER)
                                    để khách quay lại không ăn bản cũ từ precache. 9 test đọc sw.js đạt lại
tests/run.js                        đăng ký t_motion_ui.js sau t_dialog_apg.js (123 mục)
docs/reports/…-WCAG-2-2.md          §0 thêm 3 nguồn: Open Props 1.7.23 (MIT), animate.css 4.1.1 (MIT),
                                    hover.css 2.3.2 LOẠI vì license: None; §1.22 mới, ghi đủ 3 lỗi tự bắt được

--- APG DIALOG + 1.3.5 + 3.3.1 + PHÂN TRANG (mục 1.21) ---
src/cz-app.js                       dialogFocusables() + bẫy Tab nghe ở DOCUMENT (gắn ở m thì không bắt
                                    được khi focus đã lọt ra ngoài); modal() tự nối aria-labelledby vào
                                    tiêu đề .mh h4 → phủ cả 8 hộp thoại; autocomplete="nickname" cho 2 ô
                                    tên khách. 109,0 → 109,9 kB (88% trần 125 kB)
src/cz-home.js                      #pager: aria-current="page" trên trang hiện hành, aria-disabled trên
                                    nút .off (KHÔNG dùng disabled thật), role="navigation" + nhãn chỉ khi
                                    total > 1. 30,8 → 31,1 kB (89% trần 35 kB)
src/cz-space.js                     aria-invalid="true" khi báo lỗi tên trống, gỡ ngay khi gõ lại.
                                    26,5 → 26,7 kB (64% trần 42 kB)
my-space.html                       aria-describedby="profileMessage" cho #profileName và #profileBio
tests/t_dialog_apg.js  (MỚI)        khoá cả bốn nhóm; đã kiểm đột biến
tests/run.js                        đăng ký t_dialog_apg.js sau t_menu_keys.js (122 mục)
tests/run.js                        đăng ký t_css_split.js vào dãy cố định

--- DỌN CHÚ THÍCH HỞ (mục 1.13) ---
src/cz.css                          đóng/xoá 3 chú thích hở (dòng cũ 1698 · 2339 · 3037) kèm ghi chú
                                    bằng chứng; bỏ .mv chết khỏi 2 luật sống (≤560px và
                                    @media (pointer: coarse)); 394 mở / 394 đóng
tests/t_css_split.js                mục 6 siết trần chú thích hở của src/cz.css từ ≤3 xuống ===0
cz.css                              do build sinh lại (172876 → 172862 byte)

--- MỞ TẦM SOI check_css.py (mục 1.14) ---
tools/check_css.py                  viết lại: 2 bảng (công khai / bàn biên tập), đủ 9 trang + 12
                                    script + bề mặt admin cũ, đọc <style> nội tuyến, bóc chú thích
                                    HTML, lọc tên lớp hợp lệ, bỏ cz-react.js mồ côi; vẫn thoát 0
tools/build_site.mjs                sửa ghi chú sai: cz-react.js KHÔNG trang nào nạp từ r89e/r90,
                                    cz-dice.js chỉ /boc-bai/ nạp (không đổi danh sách build)

--- KHOÁ SỐ ĐO TRỢ NĂNG (mục 1.15) ---
tests/t_wcag_tokens.js  (MỚI)       tự tính tương phản WCAG từ src/cz.css (phủ alpha, color-mix,
                                    giải var()), khoá 33 cặp màu/nền + 21 token + 3 token ma cấm quay
                                    lại + sàn chữ 10px + token còn đủ trong bản build
tests/run.js                        đăng ký t_wcag_tokens.js vào dãy cố định (sau t_css_split.js)
                                    + dòng mô tả trong phần chú thích đầu tệp

--- 2.5.7 DRAGGING MOVEMENTS (mục 1.16) ---
src/cz-auth.js                      hộp cắt ảnh đại diện: khung nhận focus (tabindex/role/aria),
                                    keydown dời ảnh 4 hướng + Shift, +/− thu phóng, 0/Home căn giữa,
                                    pointerdown tự focus, gợi ý kể ra lối phím (build 22,0 kB · 63% trần)
tests/t_drag_free.js  (MỚI)         khoá SC 2.5.7: lối không-kéo của hộp cắt, input type=file của ô
                                    thả ảnh My Space, hộp cắt một bản dùng chung, bàn biên tập 0
                                    chỗ kéo-thả, bản build theo kịp src
tests/run.js                        đăng ký t_drag_free.js (sau t_wcag_tokens.js) + dòng mô tả
cz-auth.js                          do build sinh lại

--- §1.23 (bốn việc người dùng yêu cầu) --------------------------------------
src/cz.css                          #toTop: phục hồi mũi tên ::before, vòng tiến trình chuyển sang
                                    viền của chính nút (nền 2 lớp padding-box + border-box conic),
                                    --pg-track; bỏ hẳn ::after và mask-composite (nay = 0);
                                    thêm .btn[aria-disabled="true"] cho ngang bằng .btn.off
src/cz-reader.css                   .cha: content-visibility:auto + contain-intrinsic-size ở CẢ HAI
                                    cỡ (38px thường, 42px dưới 620px); bỏ #chapPager khỏi luật
                                    #chapSec.lockon; cổng mật mã: .lg-field/.lg-eye/.lg-eye-t/
                                    .lg-ico/.lg-lbl/.lg-hint/.lg-msg, #unlockGo khi đang chờ
src/cz-story.js                     renderChapters() in hết kết quả (bỏ cắt 24 + cụm phân trang);
                                    markup cổng mật mã mới; bindGate() viết lại (fail/unfail/
                                    setBusy, Caps Lock, AbortController 15s, aria-disabled);
                                    handler cuộn đọc-trước-viết-sau; resize gộp qua rAF + inkTick
src/cz-app.js                       scrollUI() đọc trọn y/on/h/p rồi mới ghi class + --pg; chỉ đọc
                                    scrollHeight khi nút thật sự hiện (cỡ build không đổi)
truyen.html                         gỡ div #chapPager (giữ #chapJump / #chapGo)
sw.js                               CZ_SW_VER 20261126v24 → 20261126v25 (bản build đổi cả CSS lẫn
                                    chunk cz-story.js ⇒ tên kho C_SHELL phải đổi theo)
tests/t_motion_ui.js                viết lại nhóm 2/3/6/7: khoá mũi tên ↑, cấm #toTop::after,
                                    khoá --pg-track, khoá thứ tự đọc-trước-viết-sau của scrollUI()
tests/t_chap_nopager.js   (MỚI)     không phân trang: 0 dấu vết pager (soi trên văn bản đã bóc chú
                                    thích), khoá khai báo chState, jsdom 300 chương in đủ 300 ở cả
                                    nhánh tìm kiếm, bất biến intrinsic-size ↔ height so theo TẬP
tests/t_lock_gate.js      (MỚI)     8 nhóm A–H cho cổng mật mã trên DOM thật + luật CSS mới
tests/t_frame_budget.js   (MỚI)     độ mượt: đọc-trước-viết-sau (đã bóc chú thích), passive, gộp
                                    rAF, resize không gọi thẳng paintInk, AbortController + mốc giờ
tests/run.js                        đăng ký ba bài mới (126 bài) + dòng mô tả
cz.css, cz-reader.css, cz-app.js,   do build sinh lại; 67 trang truyen/<slug>/index.html và 134
cz-story.js, _redirects             luật _redirects do npm run og sinh lại (truyen.html ở gốc đổi)
--- §1.39 (quét toàn bộ chỗ chưa đẹp, chưa slay) ------------------------------
src/cz-app.js                       CZ.skel(n, cls) — khung chờ dùng chung, xuất ra CZ.skel;
                                    ba trang thôi dán tay cùng một chuỗi HTML
src/cz-home.js                      bỏ khung chờ dán tay, gọi CZ.skel() (32,5 → 32,2 kB)
src/cz-series.js                    12 khung chờ dựng đứng cho lưới chuyển thể (trang đang chờ
                                    chỉ có 99 ký tự, 0 khung)
src/cz-people.js                    12 khung chờ ngang cho tác giả (37 ký tự) và couple (35);
                                    data-kind gắn lên lưới TRƯỚC khi vẽ
src/cz-space.js                     statusBlock('load', …) dời lên TRƯỚC await CZ.registry()
src/cz.css                          139 cỡ chữ lửng → số nguyên; nền khung chờ --surf2 → --surf3
                                    (1,17:1 → 1,33:1); .psk/.skth/--skw theo data-kind
src/cz-reader.css                   46 cỡ chữ lửng → số nguyên; .rskel pha color-mix --rd-tx 6%
                                    (1,36:1 — ngang bậc ngoài trang mà đúng tông nền đọc)
mockup/ssochuz-admin-mockup.html    43 cỡ chữ lửng của họ admin (nguồn của admin.html THẬT)
tools/admin_prod_replacements.json  mục [138].to — blob CSS mô phỏng trang đọc trong trình soạn
                                    chương: 6 cỡ lửng, trong đó HAI chỗ 9.5px dưới cả sàn 10px
couple/index.html, tac-gia/index.html  cỡ chữ lửng trong <style> cục bộ của trang
tools/check_css.py                  used_classes() bắt thêm dạng CZ.skel(12,'psk') lẫn dạng minify
                                    skel(12,"psk") — lớp truyền qua tham số helper từng bị đếm oan
                                    thành "không ai dùng"
tests/t_skeleton.js  (MỚI)          bài thứ 138, sáu nhóm; đột biến 8/8 đỏ
tests/t_admin_polish.js             mở rộng từ 2 tệp CSS sang 4 (src + build + admin.html + mockup)
tests/run.js                        đăng ký t_skeleton.js (138 mục)
sw.js                               CZ_SW_VER v40 → v41
_headers                            XOAY 2 HASH CSP (chữ trong <script> nội tuyến đổi theo):
                                    +kEu0e9p… → m3KLiHPk… (admin.html) · pL0w0qq6… → 9GDEFXfN… (mockup)
admin.html, cz.css, cz-reader.css, cz-app/home/people/series/space.js   sinh lại (npm run build)
docs/reports/*                      §1.39 + hai dòng kiểm chứng; README.md sửa 3 lỗi ** hở (một **
                                    không đóng ở §1.23 làm lệch mọi cặp dấu về sau)

--- §1.40 (đổi chữ trên trang: hai họ tự host) --------------------------------
assets/fonts/OFL-LICENSES.txt (MỚI) OFL-1.1 §2: thông báo bản quyền + số phiên bản trích THẲNG từ name
                                    table của tệp woff2 phát hành, nguyên văn giấy phép, danh sách 14 tệp
                                    theo từng họ — 6 kB, không trang nào nạp nên 0 byte tải
assets/fonts/  +8 woff2             literata-{vietnamese,latin}-wght-normal (VARIABLE trục 200–900,
                                    62 kB), literata-{vietnamese,latin}-{400,700}-italic (54 kB),
                                    be-vietnam-pro-{vietnamese,latin}-700-normal (34 kB)
                                    → cả bộ font 99 → 248 kB
src/cz.css                          8 @font-face mới (tổng 14); --font = "Be Vietnam Pro", …;
                                    --font-head = "Literata", …; --font-logo = "Literata", … — cả ba
                                    đều GIỮ stack dự phòng hệ thống cho font-display: swap;
                                    chú thích r94 viết lại vì "giữ nguyên font, đúng 3 độ đậm" đã sai
_headers                            khối mới /assets/fonts/* → max-age=31536000, immutable, đứng SAU
                                    /assets/* (1 ngày) để quy tắc riêng thắng; 41 → 42 luật
sw.js                               CZ_SW_VER v41 → v42 + chú thích vì sao font KHÔNG vào PRECACHE
tests/t_fonts.js  (MỚI)             bài thứ 139, MƯỜI nhóm (nhóm giấy phép OFL thêm sau);
                                    đột biến 15/15 đỏ + 1 đột biến xanh CÓ GHI (đổi tiêu đề
                                    `--- Literata ---` thành `--- Lora ---` trong tệp giấy phép)
tests/run.js                        đăng ký t_fonts.js sau t_css_split.js (139 mục)
tools/fetch_preview_fonts.py (MỚI)  tải woff2 ỨNG VIÊN từ @fontsource về mockup/fonts/ (gitignore)
                                    + đo phủ dấu Việt/Latin bằng fontTools — chính nó đo ra Lora
                                    chỉ 102/103 (thiếu ₫)
tools/gen_font_mockup.py     (MỚI)  sinh bản so chữ trên nội dung thật (tên truyện trong registry,
                                    văn chương 1 trong data/book, nhãn/nút/huy hiệu thật)
mockup/ssochuz-font-mockup.html (MỚI)  10 khối, một font mỗi khối; hai khối đã chốt nạp thẳng tệp
                                    đang phát hành; đường dẫn TƯƠNG ĐỐI để mở được từ file:// và
                                    chạy được trong iframe xem trước (không có mạng)
cz.css                              sinh lại (npm run build; 175,3 → 177,8 kB · 91% trần 195 kB)
docs/reports/*                      §1.40 + dòng kiểm chứng t_fonts.js

--- §1.41 (cột đọc 680px + /admin tự host chữ, bỏ request Google Fonts cuối cùng) -----
src/cz.css                          --rd-w 720 → 680px + chú thích ghi phép đo (0,479 em · 632px ·
                                    ~73 ký tự/dòng) và lý do KHÔNG hạ --rd-size; fallback .rtext theo
src/cz-reader.css                   6 fallback var(--rd-w, 720px) → 680px (kể cả chặn trên min() của
                                    .rnav) + chú thích vì sao fallback phải bằng token
src/cz-app.js                       RD_DEF.width 720 → 680; rdGet() thêm HAI nhánh dời cấu hình đã
                                    lưu: 720 (mặc định cũ) thì XOÁ khoá để rơi về mặc định mới, 900
                                    ("Rộng" cũ) thì sang 820 — cả hai trước Object.assign
src/cz-story.js                     WIDTHS 640/720/900 → 640/680/820 (kèm bảng ký tự/dòng ~69/~73/~90);
                                    ba nhánh mặc định (setProperty --rd-w, ternary thiếu khoá, nút "Về
                                    mặc định") 720 → 680
src/admin/styles/admin.css          khung xem trước độc giả .v2reader-preview .reading 720 → 680px để
                                    bám đúng cột trang đọc (code sống trong ChapterEditor.jsx)
mockup/ssochuz-admin-mockup.html    NGUỒN của admin.html: bỏ 2 preconnect + <link> Google Fonts, thay
                                    bằng <link rel="stylesheet" href="../admin-fonts.css"> (TƯƠNG ĐỐI để
                                    mở file:// và /admin-mockup vẫn có chữ); --font 'Inter' → 'Be Vietnam
                                    Pro', --head 'Fraunces' → 'Literata' (cả hai TRÙNG stack của cz.css),
                                    --mono bỏ 'IBM Plex Mono' về ui-monospace của hệ; đoạn "Font:" của
                                    bảng tài liệu thiết kế viết lại
tools/admin_prod_replacements.json  146 → 147 entry. Entry mới đổi ../admin-fonts.css → /admin-fonts.css.
                                    SỬA entry "Vòng 16" (blob 5.875 ký tự CSS prod): HAI chỗ khai thẳng
                                    stack serif hệ thống cũ ("Iowan Old Style",… → var(--head)) và HAI chỗ
                                    max-width:720px → 680px (.rtext, .rdhead) — khung xem trước từng hiện
                                    Georgia/Palatino trong lúc người đọc thật thấy Literata
tools/build_site.mjs                thêm buildAdminFonts(): BÓC mọi @font-face của src/cz.css (regex, đòi
                                    ≥10 khối) rồi rút gọn qua esbuild stdin thành admin-fonts.css — một
                                    nguồn duy nhất, không bản sao thứ hai để trôi
tools/bundle_budget.mjs             thêm trần cho admin-fonts.css: warn 5 / max 8 kB (đang 4,6 kB · 57%)
tools/audit_a11y.mjs                adminInitial.files += 'admin-fonts.css' (byte trình duyệt tải thật);
                                    woff2 vẫn không tính, đúng chính sách §1.40
_headers                            CSP luật /* : style-src BỎ https://fonts.googleapis.com, font-src BỎ
                                    https://fonts.gstatic.com (kèm 14 dòng chú thích ghi lý do từng phải
                                    mở và hai nhóm còn dùng Google Fonts bị 301); thêm luật no-cache cho
                                    /admin-fonts.css; xoay hash <script> nội tuyến của mockup admin
                                    9GDEFXf… → 58MOX2j… (hash của admin.html KHÔNG đổi vì bản prod tách
                                    khối tài liệu đó thành admin-docs.html); 42 → 43 luật
sw.js                               CZ_SW_VER v42 → v43 + ghi chú vì sao admin-fonts.css cũng không vào
                                    PRECACHE (/admin vốn không nằm trong đó, _headers đặt no-store)
tools/gen_font_mockup.py            viết lại đoạn ghi "/admin KHÔNG đổi trong đợt này" thành "§1.41 đã
                                    làm nốt", và bỏ tên miền Google khỏi lời văn (để phép quét cả cây
                                    của t_fonts.js không phải chừa ngoại lệ cho trang đang phục vụ);
                                    khối "Đoạn văn đọc thử" đổi 720px/1,8 → 680px/1,85 cho đúng số đo
                                    trang đọc THẬT (nó tự nhận là đúng số đo thật) + nhãn ghi ~73 ký
                                    tự/dòng và mốc cũ ~78
tests/t_rd_measure.js  (MỚI)        bài thứ 140, bốn nhóm; đột biến 21/21 đỏ + 1 đối chứng xanh
tests/t_fonts.js                    nhóm 6 viết lại (quét cả cây .html, hết ngoại lệ /admin, đòi 2 luật
                                    301 của _redirects) + nhóm 11 mới (/admin tự host); đột biến 13/13 đỏ
tests/run.js                        đăng ký t_rd_measure.js sau t_rd_scroll_only.js (140 mục)
admin-fonts.css        (MỚI·SINH)   4.673 byte thô / 556 byte gzip — 14 @font-face bóc từ src/cz.css
admin.html, admin-docs.html, cz.css, cz-reader.css, cz-app.js, cz-story.js, admin.css   sinh lại
docs/reports/*                      §1.41 (8 mục) + nối §1.40 mục 8/9 sang + 6 dòng kiểm chứng

```

--- §1.42 (trang lọc theo tác giả: nền tối cho khớp cả site, sắp xếp ?sort=, bìa xếp lớp, thẻ một bộ nêu tên truyện) ---
tac-gia/index.html                  data-theme light → DARK + theme-color #faf8f4 → #14110e (trang công khai duy nhất
                                    còn nền sáng, trong khi cz.css KHÔNG có bảng màu sáng nào); bỏ script đọc theme từ
                                    localStorage và #sprog (vòng hero-banner đã bỏ #sprog khỏi 73 tệp, tệp này sót);
                                    bỏ nguyên khối <style> nội tuyến từng ĐÈ cz.css; #ppSub thêm aria-live/aria-atomic;
                                    thêm .ptools = ô lọc (nút xoá .qclr + <kbd> gợi ý phím tắt) và .seg ba nút sắp xếp;
                                    thêm <h2 class="plist-h" id="ppListTitle" hidden>Truyện</h2> làm nhãn vùng lưới ở chế
                                    độ một người (vá heading-order h1 → h3 mà axe bắt được khi hai trang người lần đầu
                                    được quét — xem mục 14); thêm BỐN thẻ og:title/og:description/og:type/og:image đặt
                                    sau manifest trước stylesheet đúng lệ index.html + boc-bai/ (hai trang này từng có 0
                                    thẻ nên dán link ra thẻ trắng — mục 16), og KHÔNG nhét số đếm từ registry;
                                    3.447 → 4.118 byte
couple/index.html                   cùng thay đổi về <style>/aria-live/.ptools/.seg để hai shell chỉ khác nhau ở nhãn và
                                    CZPeople.init("couple") — kể cả <h2 id="ppListTitle"> và bốn thẻ og:; 3.207 → 3.948 byte
src/cz-people.js                    thêm SORTS/readSort/writeSort (?sort=az|most|new, replaceState giữ ?q= và #hash, A–Z
                                    thì XOÁ tham số, giá trị lạ rơi về az) + bindSort() (aria-pressed/.on); renderAll xếp
                                    thứ tự theo sort, tách nhóm theo NGƯỠNG DỮ LIỆU (>=3 bộ) nên couple tự phẳng, vẽ
                                    .plead kèm số người; bìa rows.slice(0,1) → slice(0,3); metaHTML: một bộ thì nêu TÊN
                                    bộ đó + chấm trạng thái thay vì "1 truyện · 1 hoàn thành"; SUB_ALL thêm vế số bộ;
                                    bindFilter(total, missQ): hiện đúng chuỗi ?q= lạ trong ô lọc, nút xoá .qclr, ẩn #ppMiss
                                    khi đang lọc (hết hai thông báo ngược nhau), ẩn .plead khi cả nhóm bị lọc hết;
                                    renderOne ẩn thêm #ppSort (đường hashchange) và BỎ hidden của #ppListTitle, renderAll
                                    đặt hidden lại (nhãn vùng lưới chỉ đúng ở chế độ một người); leadHTML phát hành
                                    <h2 class="plead"> thay <div> (mục 17) và #ppEmpty dùng class "empty wide" thay
                                    style.gridColumn="1/-1" — chỗ DUY NHẤT còn sót trong src/*.js (mục 18); init() bắt
                                    ⌘K/Ctrl K + "/"
                                    ở pha CAPTURE trên window để trỏ vào #ppQ thay vì mở ô tìm kiếm toàn site; KHÔNG tự ghi
                                    <kbd> theo hệ điều hành — mountShell() của cz-app.js đã làm việc đó cho mọi <kbd> từ
                                    §1.9, đoán lại là nguồn sự thật thứ hai (mục 15); chú thích data-kind viết lại (--skw
                                    không còn đổi theo nó)
src/cz.css                          mục mới "VỎ TRANG DANH SÁCH NGƯỜI": dồn khối <style> của hai shell về đây, GIỮ số
                                    đang hiển thị (1120px, tiêu đề 1.06/margin 0) và XOÁ bốn luật chết (max-width 1180px,
                                    #ppTitle line-height 1.3 + margin 28px 0 12px, .crumb, .sub); bỏ bốn luật .people .crumb
                                    đè lớp toàn cục bằng --dim; bỏ 10 khai báo chết của khối .people .pcard + media 560px
                                    (di sản THẺ DỌC, bị #ppGrid.pgrid đè hết) và gộp overflow-wrap: anywhere vào .pbody b;
                                    --skw: bỏ luật [data-kind="couple"] 66px (khung chờ /couple/ nhảy 22px trên 24/26 thẻ);
                                    mới: .ptools, #ppSort, .plead (+ .c, i), .pmeta.one, .pmeta .ti (ellipsis), hai media
                                    900px/720px; .plist-h (nhãn vùng lưới truyện, 20px/600 — h1..h4 đã có luật reset nên
                                    chỉ đặt cỡ chữ và nhịp); .plead thêm NĂM khai báo inherit (font-family/font-weight/
                                    letter-spacing/line-height/text-wrap) để triệt luật reset h1..h4 khi nhãn nhóm thành
                                    <h2> — thiếu một cái là nhãn đổi hình dạng; viết lại chú thích .search kbd từng nói
                                    cz-people.js ghi chữ theo hệ điều hành (sai từ mục 15); gộp ".srch kbd" → ".srch kbd,
                                    .search kbd"; 182.103 → 183.546 byte build (gzip 35.039) = 179,2 kB, 92% trần 195,
                                    VƯỢT ngưỡng cảnh báo 178 kB — xem mục 4 khoản 12
cz.css (bản build ở gốc)            182.103 → 183.546 byte (gzip -9: 34.790 → 35.039); ?v= GIỮ 20261121r131 theo lệ
                                    §1.40–§1.41, vô hiệu cache do CZ_SW_VER lo
cz-people.js (bản build ở gốc)      6.380 → 9.361 byte (gzip -9: 3.537) — NHỎ HƠN bản giữa vòng vì <h2> ngắn hơn <div>
                                    và bỏ được style.gridColumn; ?v= giữ nguyên
_headers                            7 → 6 hash: rút sha256-gVBnz+Cb… của script đọc theme đã xoá (check_csp báo hashThua)
sw.js                               CZ_SW_VER 20261126v43 → v44 → v45 (cz.css/cz-people.js build đổi hai lần: vòng
                                    chính rồi bốn việc soát lại ở mục 16–19); PRECACHE không đổi vì
                                    ?v= tĩnh giữ nguyên theo lệ §1.40–§1.41
tests/t_people_uiux.js              MỚI, bài thứ 141: sáu nhóm + phím tắt + hashchange + parity /couple/, kỳ vọng tính từ
                                    dữ liệu; đột biến 36/36 đỏ (ba đột biến hụt đã vá: hidden có sẵn trong shell nên phải
                                    khoá đường hashchange; textContent vẫn trả chữ của phần tử display:none; mk.js nội tuyến
                                    tệp ĐÃ BUILD ở gốc nên đột biến trên src/ phải kèm npm run build; bỏ og:title; bỏ một
                                    khai báo inherit của .plead; <h2 class="plead"> → <div>; .empty wide → .empty +
                                    style.gridColumn; bỏ chuỗi đang lọc khỏi thông báo rỗng); thêm 4 khẳng định cho
                                    #ppListTitle (hiện/đứng trước h3/ẩn ở chế độ danh sách/ẩn lại khi đổi hash về), đổi
                                    khẳng định <kbd> thành bất biến "bằng nhãn trên đầu trang", thêm 4 thẻ og: + og:image
                                    có thật + og không chứa số đếm, nhãn nhóm là H2 đứng sau h1, 6 khai báo triệt reset,
                                    và KHỐI F1b mới cho trạng thái lọc ra 0 kết quả (trước nay hien() phòng hộ #ppEmpty
                                    mà không khẳng định nào sinh ra nó)
tests/t_skeleton.js                 --skw: bỏ khẳng định "[data-kind=couple] { 66px }" (lý do nó nêu SAI so với code thật:
                                    JS chỉ vẽ 1 bìa), thay bằng phủ định + khẳng định rows.slice(0, 3); chú thích nhóm 3
                                    viết lại theo số đo mới
tools/audit_a11y.mjs                publicScenarios THÊM BA MÀN: /tac-gia/ (danh sách), /tac-gia/?q=<tên lấy từ
                                    registry.json, dạng tên thô để khỏi nhân bản slugify>, /couple/ — hai trang này trước
                                    đó chưa từng được axe quét; 24 → 27 màn, 597 → 713 passes, vẫn 0 lỗi axe + 0 vấn đề
                                    Lighthouse tĩnh (màn "một tác giả" đỏ ngay heading-order và đã vá — mục 14). Danh sách
                                    vẫn hardcode, việc nên làm tiếp ghi ở mục 4 khoản 13. Thêm tiếp màn ?sort=most vì đó
                                    là trạng thái DUY NHẤT có nhãn nhóm <h2> (mục 17): 27 → 28 màn, 713 → 753 passes
tests/run.js                        đăng ký t_people_uiux.js (141 bài) + mô tả trong khối chú thích
docs/reports/README.md              thêm câu §1.42

# Kiểm thử giao diện (jsdom)

Bộ này chạy **trên máy**, không ảnh hưởng bản đang chạy thật.

Từ thư mục gốc repository, cài dependency ở cả hai package một lần (CI cũng làm
đúng hai bước này). `npm test` cần cả dependency gốc (ví dụ `esbuild`, `axe-core`)
và dependency riêng của `tests/` (đặc biệt `jsdom` phiên bản đã khóa cho bộ test):

```bash
npm run test:setup
npm test
```

Nếu chỉ muốn chạy runner trực tiếp từ thư mục `tests/`, hãy cài cả hai package
trước; chỉ chạy `npm install` trong `tests/` là chưa đủ.

| Bài | Kiểm cái gì |
|---|---|
| `t_worker.mjs` | **Chạy thật `worker/cms.js`** (KV giả trong RAM, không cần mạng): health khi chưa bind KV **+ hồi quy: health PHẢI kèm header CORS**, khoá quản trị, preflight CORS (`x-admin-key`, `x-import-mode`), registry/book/seed, **sync Blogger bằng đúng file `tests/fixtures/blogger-list-novel.html`**, import 1 bài viết thành chương (bỏ quảng cáo/bình luận), **đăng nhập Google với idToken RS256 ký thật** (JWKS dạng `x5c` và dạng `n/e`, sai aud/exp/chữ ký phải chặn), **đăng nhập Supabase với JWT ký thật** (đúng token đổi được session, sai issuer → 401 nêu cả 2 URL, token rác → 401 kèm lý do, **verify lặp lại nhiều lần với cùng kid không được vỡ cache**), bình luận (đăng/đọc/xoá/chặn spam, **Bearer rác → 401 kèm lý do thật**), **đếm lượt đọc + bình chọn trên KV** và `/api/stats`. 100 kiểm tra |
| `t_auth_docs.mjs` | **Tài liệu đăng nhập không được nói sai**: ba báo cáo 02/12 từng khẳng định *"`uid` = `sub` Google ⇒ đổi provider không mất dữ liệu"* — SAI (`uid` cũ là **UUID nội bộ** `auth.users`, `sub` Google chỉ ở `user_metadata`, `t_uid_switch.mjs` chứng minh) ⇒ nay không còn câu đó ở dạng khẳng định, phải trỏ `t_uid_switch.mjs` + 4 bước chuyển, và tệp hướng dẫn chủ trang không được viết *"đổi không mất gì / bấm một nút là xong"* |
| `t_og_cover_static.mjs` | **Thẻ chia sẻ không tải ảnh từ Supabase**: `og:image` / `twitter:image` / JSON-LD `image` của **mọi bộ** phải trỏ tệp tĩnh `/assets/covers/…` — bot Zalo/FB **không chạy JS** nên đây là đường rò egress mà nhìn web không thấy; tệp được nêu phải **có thật** (trỏ 404 còn tệ hơn trỏ link gốc); bộ **chưa** sao lưu vẫn dùng link gốc (không bịa tệp); thẻ phải trùng đúng tệp mà `coverSrc` dùng cho trình duyệt; `build_og.mjs` phải dùng **chung** `src/shared/cover-mirror.js` + `covers-manifest.json` với cz-app (chép lại hàm băm là hai bản lệch nhau) |
| `t_check_quota.mjs` | **Chạy thật `tools/check_quota.mjs`**: số trần miễn phí + ngưỡng 70% trong công cụ phải khớp `docs/free-tier-verification.md`; cộng request **mọi Worker** trong tài khoản theo `scriptName`, 4 loại thao tác KV, R2 Class A/B (tên loại lạ **không** được cộng vào Class A vì đó là trần thấp hơn); ngày đo theo **UTC** — kiểm bằng cách chạy lại dưới `TZ=Pacific/Honolulu` để cách tính theo giờ máy không lọt; phần không cần token (số bộ/chương, dung lượng KV, bìa đã sao lưu, **slug bộ còn ảnh Supabase**) khớp một phép đếm độc lập trên `registry.json`; CLI thiếu token thoát **mã 0**, có token thoát mã 1 khi ≥70% |
| `check_src.js` | Bản phát hành ở thư mục gốc (đã rút gọn) có **khớp** `src/` không — sửa thẳng tệp ở gốc hoặc quên `npm run build` là bài này báo lỗi |
| `check_secrets.js` | Quét các tệp gửi xuống trình duyệt/Blogger: chặn private key, Supabase `sb_secret_`/`service_role`, secret gán cứng, source map, email thật và danh sách `adminEmails` công khai |
| `check_headers.js` | Soi `_headers` bằng **đúng cách Cloudflare áp luật**: duyệt theo thứ tự trong tệp, `! Tên` xoá header, header trùng tên bị **nối bằng dấu phẩy** (nhiều CSP nối nhau = phải thoả cả hai). Nhờ đó bắt được bẫy: CSP nghiêm của khối `/*` dính vào response của `/sw.js` ⇒ service worker không tải hộ được ảnh bìa ở host ngoài ⇒ **mất bìa khi F5**. Đồng thời kiểm trang vẫn giữ CSP nghiêm, manifest đúng MIME |
| `t_sw_img.js` | **Chạy thật `sw.js`** trong phạm vi giả (self/caches/fetch/`navigator.onLine`), 8 tình huống: SW **tự đọc CSP của chính tệp mình** (header `content-security-policy` của phản hồi `sw.js`) — CSP mở (`connect-src *`) thì phải **tải hộ ảnh bìa + lưu kho `ssochuz-img` + lần sau đọc từ cache**; CSP chặn, chưa đọc được CSP, hay đang offline thì phải **để trình duyệt tự tải** (0 request lỗi, không chặn lại lần sau); bị chặn bất ngờ thì nhường **302** về đúng URL; CDN trả trang HTML 200 thì **không lưu** vào kho ảnh; trang HTML/`/data`/request ghi vẫn đi đúng đường cũ |
| `t_pull_from_kv_paths.py` | `tools/pull_from_kv.py`: slug phải đúng khuôn `[a-z0-9][a-z0-9._-]{0,79}` (chặn `..`, `/`, chữ HOA); `list_mirror()` chỉ nhận tệp thường đúng khuôn tên, **bỏ qua symlink** và tệp lạ trong `data/book/`; `mirror_path()` chặn vượt ra ngoài thư mục đích ở mọi cửa ghép đường dẫn |
| `t_devserver.js` | **Bật thật `tools/dev_server.py`** rồi gọi HTTP: `/truyen`, `/truyen/`, `/truyen/<slug>/`, `/truyen/<slug>/?ch=3`, link đời cũ `/reader/<slug>/`, `/reader?slug=…`, `/couple/`, `/tac-gia/`, `/admin` (một admin duy nhất), `/admin-v2`, `/admin-legacy` (alias về cùng một admin), `/data/registry.json`, `/sw.js`, đường dẫn lạ (404), `/admin.html` → **308** về `/admin`; kiểm nội dung đúng bộ truyện; và dựng một thư mục tạm có `_redirects` sai như bản cũ để chắc rằng **bộ bắt vòng lặp vẫn trả 508** kèm đường đi. (Cần `python3`; thiếu thì bài tự bỏ qua) |
| `t_config.js` | `cz-config.js`: URL Worker dán thiếu `https://` hoặc thừa `/` vẫn phải trỏ đúng Worker (thiếu `https://` thì trình duyệt hiểu thành đường dẫn nội bộ → mọi lệnh gọi KV thất bại âm thầm); để trống thì dùng dữ liệu tĩnh |
| `t_html.js` | Soi HTML tĩnh + **`_redirects`**: thuộc tính trùng, `href` nội bộ trỏ tới tệp không có, `data-ic` không có trong bộ icon, và **đích của luật 200 mà là tệp `.html` thì báo vòng lặp ERR_TOO_MANY_REDIRECTS** (Cloudflare Pages tự 308 bỏ đuôi `.html`; lỗi này từng làm chết trang truyện) |
| `t_home.js` | Trang chủ: hero (5 bộ), kệ **Đọc tiếp** (dựng từ tiến độ đọc thật trong máy), **Tủ truyện** (nút lưu trong trang truyện → mục trên trang chủ → bỏ/xoá), thanh thống kê, BXH theo dữ liệu thật, lịch ra chương, tìm kiếm, lọc tab, phân trang, mở trang truyện, **truyện 0 chương phải khoá nút đọc** |
| `t_hero.js` | **Hero dùng chung** (`src/cz-hero.js`, hướng A “bộ bài”): 5 slide chữ + quạt 5 bìa + 5 ticks; bìa đang chọn mang `aria-current` và ở tâm quạt (`data-pos="0"`), 4 bìa còn lại xếp 1..4; đổi truyện bằng bìa / ticks / nút sau ⇒ tiêu đề, `aria-labelledby`, số “0x / 0y”, nhãn “số · tác giả” và live region “Mục x / y” phải đổi theo; bìa đầu `fetchpriority=high`, còn lại `loading=lazy`, ảnh bìa `alt=""`; ← → chỉ đổi khi focus ở trong khối và không dời focus (đang gõ ở ô tìm kiếm thì không); “Lưu vào tủ” vẫn ghi `localStorage` + đổi `aria-pressed`; fallback: 1 mục ⇒ không quạt/ticks/nút, 0 mục ⇒ ẩn section, thiếu `thumbnail` ⇒ lấy `backgroundImage`; `destroy()` gỡ listener nên mount lại không cộng dồn |
| `t_mobile.js` | **Máy nhỏ + chuyển động**: giả lập `prefers-reduced-motion: reduce` rồi bấm nút menu — menu phải mở ra và có đủ mục (lỗi từng gặp: nhánh giảm chuyển động quên thêm `.slid` nên menu vẫn `display:none`); công tắc sáng/tối đổi đúng **một** nhịp mỗi cú bấm, có nhớ trong `localStorage`, nhãn đọc máy nói đúng trạng thái; soi CSS: `.mnav` mở bằng cả `.slid` lẫn `.on`, shimmer theo mẫu uiverse dùng dải trượt bằng `transform`, icon Tabler được chuẩn hoá và không còn `fill="none"` |
| `t_stats.js` | Số liệu xếp hạng từ **Worker KV**: `/api/stats` → BXH hiện lượt đọc/phiếu thật, có kiểu sắp xếp "Đọc nhiều nhất"; mở chương thì **có gọi `POST /api/view`**, bấm Thích thì **có gọi `POST /api/vote`** và số phiếu trên nút cập nhật theo; kèm đường dự phòng cũ (`CZ_STATS_DIRECT = true` → đọc thẳng Firestore) |
| `t_story.js` | Trang truyện + trang đọc: thông tin truyện, tìm/sắp xếp/nhảy chương, mở chương bằng `#chuong-N` và link cũ `#page-N`, chuyển chương (nút + phím ←/→), lưu tiến độ, tủ truyện, thích, đánh dấu, cài đặt đọc, mục lục, ảnh xem lớn, truyện "Sắp ra mắt" **khoá đọc + không lộ nội dung**, và **mọi dạng đường dẫn** (`/truyen`, `/truyen/<slug>/`, `/reader/<slug>/`, `/truyen.html?slug=…`) đều hiểu đúng tên truyện |
| `t_reader.js` | Thích **theo từng chương**, BXH nhảy số, bình luận/reply trong trang đọc (khách cũng gửi được), icon tủ/thẻ khác nhau, số chương tự sửa; mục **Quản trị chỉ hiện sau khi Worker trả `admin:true`**, không dùng danh sách email ở frontend; báo lỗi mất mạng chỉ cho copy, không nhúng email nhận |
| `t_flows.js` | Luồng thật: cài đặt đọc, đánh dấu, ảnh chương; admin (một trang duy nhất): boot tự nối phiên đã lưu, thư viện render, không có phím tắt toàn cục |
| `t_sweep.js` | Bấm hết mọi nút trong các trang xem có lỗi JS nào không |
| `mock_worker.mjs` | **Không phải bài kiểm thử** — chạy **chính `worker/cms.js`** với KV trong RAM + máy chủ tĩnh, để thử trang quản trị và web ngay trên máy: `node tests/mock_worker.mjs 8787` rồi mở `http://127.0.0.1:8787/admin` (một trang quản trị duy nhất; URL Worker `http://127.0.0.1:8787`, khoá `MOCK`; `/admin-v2`, `/admin-legacy` cũng vào cùng trang). Vì dùng code thật nên mọi endpoint (`/api/view`, `/api/vote`, `/api/comments`, `/api/recount`, `/api/admin/*`…) hành xử y hệt bản deploy. Khi khởi động **tự nạp 62 bộ từ `data/` vào KV** và thêm vài phiếu bầu mẫu (tab **Phiếu bầu** có sẵn dữ liệu để bấm thử); `/cz-config.js` được phục vụ lại theo **host đang gọi**, nên mở qua link xem trước nào thì web cũng tự trỏ về đúng máy chủ đó. Đường dẫn `/` mở **trang chủ** (xem tình trạng Worker ở `/api/health`). nên web đọc KV chứ không rơi xuống file tĩnh — đúng như production. Muốn bỏ thì `NO_SEED=1`. Đặt thêm `SUPABASE_URL`, `SUPABASE_JWT_SECRET`, `ADMIN_EMAILS` để thử đăng nhập thật. Dữ liệu chỉ nằm trong RAM. |

Điều kiện đạt: mọi khoá `errors*` trong JSON kết quả phải là `[]` và tiến trình thoát mã 0.

`t_worker.mjs` và `mock_worker.mjs` **không cần jsdom** — chỉ cần Node 18+:

```bash
node tests/t_worker.mjs          # 100 kiểm tra cho worker/cms.js
node tests/mock_worker.mjs 8787  # worker thật + KV trong RAM, mở /admin để bấm thử
```

## Xem thử y như bản deploy

```bash
python3 tools/dev_server.py            # http://localhost:8080
```

Máy chủ này mô phỏng **đúng 3 hành vi** của Cloudflare Pages: URL sạch không cần `.html`,
**tự bỏ đuôi `.html` bằng 308**, và đọc `_redirects`. Nếu `_redirects` tạo vòng lặp thì nó
trả **508 kèm đường đi** (`/truyen.html → /truyen → /truyen.html → …`) để biết sửa chỗ nào,
chứ không để trình duyệt treo "redirected you too many times" như bản thật.


### Ranking / tóm tắt (mới)

`node tests/run.js` đã bao gồm `t_ranking.js`, `t_ranking_worker.mjs`, `t_synopsis.js`.

Kiểm tra bố cục bằng Chromium thật (không nằm trong runner jsdom):

1. Chạy `python3 tools/dev_server.py --port 8000`.
2. Cài browser Playwright nếu chưa có: `npx playwright install chromium` từ thư mục tests.
   Trên GitHub CI, 3 bài này chạy trong job `browser` (ci.yml) — xanh/đỏ hiển thị trên PR,
   tạm thời `continue-on-error`, không chặn deploy.
3. Chạy `node tests/t_layout_browser.js` từ gốc repo; có thể đặt `CHROMIUM_EXECUTABLE` để dùng binary riêng.

Bài này dùng dữ liệu giả, không ghi production; kiểm tra 1440/768/390/320 px, 6 lựa chọn Ranking, sao, chiều cao mở/đóng tóm tắt và tràn ngang các trang. Biến `LAYOUT_SCREENSHOTS` tùy chọn chỉ tới thư mục ảnh ngoài repo.

### My Space / profile / rút sao

Runner đã thêm `t_member_spaces.mjs` (Worker và quyền truy cập), `t_space.js` (UI) và `t_rating_withdraw.js`.

`t_space_hero.js`: **căn chỉnh hero "Hồ sơ của bạn" + hộp thoại tủ truyện** — jsdom không dàn
trang nên bài này khoá **cấu trúc khiến việc lệch không thể xảy ra** thay vì đo toạ độ: vòng tròn phải là
con của hộp ảnh và `inset:0` (cấm `left/top/width/height` cứng), mọi cỡ ảnh đi qua `--sp-ava`/`--sp-ring`,
`.space-hero` không được có `grid-template-columns` ở bất kỳ mốc nào (đúng lỗi vỡ ở dải 601–700px), không
còn `.space-hero-orbit`/`.space-hero-rule`/`.space-hero-action`; hộp thoại phải có head/body/foot với nút
đóng ở cuối hàng tiêu đề và `#saveShelf`/`#cancelShelf`/`#shelfMessage` ở chân hộp, `.space-dialog` không
được đặt `display` ngoài `[open]` (nếu không hộp thoại hiện ra dù chưa mở), `--space-radius`/`--space-line`
phải có ở `:root` vì hộp chọn tủ nằm trên trang truyện; kèm chạy thật luồng mở hộp → chọn truyện → bộ đếm
`1/200` → lưu → hộp đóng. Chạy ngược trên bản cũ nó bắt được 6/7 lỗi đã liệt kê trong
`docs/reports/BAO-CAO-CAN-CHINH-HERO-VA-HOP-THOAI-MY-SPACE.md`.
`t_auth_flow.js`: **luồng đăng nhập Supabase sau bản vá 1.9.8** — link email (`?token_hash=`) phải gọi
`verifyOtp` rồi dọn URL; Worker từ chối đổi token thì web giữ phiên dự phòng + ghi lý do vào
`CZ_AUTH._verify`; My Space gặp 401 từ `/api/me/space` thì hiện nút "Thử lại" và
"Đăng xuất & đăng nhập lại" kèm đúng lý do máy chủ trả.

Bài Chromium riêng: `python3 tools/dev_server.py --port 8000 &` rồi `CHROMIUM_EXECUTABLE=/path/to/chromium node tests/t_space_browser.js`
(cổng 8000). Dùng mock dịch vụ, không ghi production. Có thể dùng `LAYOUT_SCREENSHOTS` trỏ thư mục ngoài repo để chụp bố cục.

**Đã chạy thật lần đầu 17/09/2026** (Chromium 153 headless): 11/11 cỡ đạt + hai vòng luồng đạt, lặp 3 lần kết quả như nhau.
Máy nào không tải được Chromium của Playwright từ CDN (playwright.azureedge.net) thì lấy bản tĩnh từ npm:

```bash
npm i @sparticuz/chromium          # gói chứa chromium.br (~70MB)
# giải nén bin/chromium.br bằng zlib.brotliDecompressSync, rồi:
LD_LIBRARY_PATH=<thư mục lib NSS đã giải nén> CHROMIUM_EXECUTABLE=<đường dẫn chromium> node tests/t_space_browser.js
```

Khi chạy thật, bài đo còn tự bắt được mấy chỗ **sai trong chính phép đo** (đã sửa): `inner()` phải trừ cả
bề rộng viền (`.space-hero` có `border:1px`), chờ hộp thoại đóng phải chờ cờ `open` (không dùng
`waitForSelector('#shelfDialog:not([open])')` vì hộp đóng là `display:none`), phép đo tràn ngang tách
`contentOverflow` (bỏ header dùng chung + vùng cuộn riêng `.space-tabs`), và phép đo "chữ đè ảnh" chỉ áp
dụng khi ảnh–chữ cùng hàng (≤340px hero xuống hàng).

Lưu ý: trước đây bài chỉ **cảnh báo** (không fail) về lỗi **có trước**: header dùng chung tràn ngang ở dải
~1021–1199px (1024px: khách 91px, đã đăng nhập 48px; cả trang chủ) vì ngưỡng thu gọn nav đặt ở ≤1020px
thay vì ~1200px. Lỗi đã sửa ở `src/cz.css` (ngưỡng nav nâng lên ≤1200px), nên vòng A giờ **đo thẳng
`docOverflow`** ở mọi cỡ (kể cả 1024px trong dải từng tràn) làm hồi quy — header tràn trở lại là bài đỏ.

`t_space_browser.js` là bài **đo toạ độ thật** — phần mà jsdom không làm được, nên nó bổ sung cho `t_space_hero.js`
(bài kia khoá cấu trúc, bài này đo kết quả):

- **vòng A** chạy 11 cỡ màn hình (1440/1280/1024/834/768/700/640/480/390/360/320), chỉ tải trang rồi đo:
  tâm `.space-hero-ring` phải trùng tâm `.space-hero-avatar` **trong 1px** ở mọi cỡ, khe vòng–ảnh đều bốn phía,
  ảnh không tràn khỏi hộp và không đè cột chữ; trang không tràn ngang; nút "Chỉnh sửa hồ sơ" sát mép trong
  của hero (>700px) hoặc xuống hàng và cao ≥40px (≤700px); hộp thoại nằm **giữa màn hình**, nút đóng sát mép
  phải đầu hộp và **cách chữ tiêu đề >8px** (đo bằng `Range` vì khối `<div>` cha giãn hết chỗ), tiêu đề – ô nhập
  thẳng hàng dọc, mép phải ô nhập = mép trong thân hộp trừ đúng bề rộng thanh cuộn; **cuộn hết thân hộp thì đầu
  và chân không nhúc nhích**; nút Lưu luôn trong màn hình; `prefers-reduced-motion` thì hộp không chạy animation.
- **vòng B** chạy luồng thật ở 1440px và 390px: hồ sơ + ảnh đại diện (lưu xong ảnh thật vẫn đồng tâm với vòng),
  lưu trượt thì giữ bản nháp, nút **Huỷ** không tạo tủ, bộ đếm `0/200 → 1/200`, tủ riêng tư ↔ công khai,
  hồ sơ công khai không lộ email/nháp và không có cột thao tác, và hộp **"Chọn tủ lưu truyện" trên trang truyện**
  phải bo góc 18px/14px + viền không rơi về `currentColor` (hai biến `--space-*` phải có ở `:root`), không dùng
  `.ibo`, không cuộn lồng, bấm tủ thì trạng thái **lật** tại chỗ.

# Đóng góp

Cám ơn bạn quan tâm! Repo này nhỏ, một người duy trì — quy trình cố tình đơn giản,
nhưng có vài quy ước **bắt buộc** vì CI sẽ đỏ nếu vi phạm.

## Quy trình

1. Fork hoặc tạo nhánh từ `main` (`git switch -c <ten-nhanh>`).
2. Cài: `npm ci && npm ci --prefix tests`
3. Sửa mã ở `src/` (đừng sửa bản build ở gốc) → `npm run build`
4. `npm test` phải **exit 0** (gồm cả `check_src.js`: lệch giữa `src/` và bản
   phát hành ở gốc là test đỏ).
5. Mở PR vào `main`. CI: `check:worker` → `build` → `git diff --exit-code` → `npm test`.

## Quy ước bắt buộc

- **Bản build ở gốc là do máy sinh ra**: `cz-*.js`, `admin.js(+map)`, `admin-editor.js`,
  `admin-docx.js`, `cz.css`. Không sửa tay; luôn đi qua `npm run build`.
- **`src/` là nguồn sự thật**; `_redirects` chặn phát hành `/src/*` trên Pages.
- **Không commit secret**. `npm test` có `check_secrets.js` chặn service-role/JWT/private key.
  Khóa public theo thiết kế (anon key, VAPID, Google Client ID) thì được phép.
- **Phiên bản**: đổi `src/shared/version.js` là đủ; `check_version.mjs` kiểm mọi chỗ khớp.
- **`_headers`/`_redirects`**: sửa tay, nhưng phải qua `check_headers.js` + `check_csp.mjs`
  (CSP `script-src` chỉ nhận hash inline hợp lệ — đổi inline script là phải đổi hash).
- **jsdom ở `tests/` (^24)**, không thêm jsdom ở gốc; 2 bài admin phụ thuộc ngữ nghĩa
  Selection/focus của jsdom 24.
- Commit message ngắn, tiếng Việt hoặc Anh đều được; mô tả **vì sao**, không kể lại diff.

## Những gì chưa sẵn sàng / đừng ngạc nhiên

- 3 bài kiểm trình duyệt thật (`tests/t_*_browser.js`, cần Chromium) chạy ở **job `browser`**
  riêng trong CI (cài Chromium + dev_server cổng 8000). Job đó đang `continue-on-error`
  cho tới khi xanh ổn định vài lần — đỏ của nó không chặn deploy, nhưng vẫn hiển thị trên PR.
- `community-worker/` không tự deploy từ CI; cần D1 thật (xem README riêng của nó).
- `mockup/` là bản thiết kế offline (DỮ LIỆU MẪU) — không phải trang production.

## Báo lỗi / góp ý

- Lỗi thông thường: mở issue kèm bước tái hiện + trình duyệt/OS.
- Lỗ hổng bảo mật: **đừng mở issue** — xem [SECURITY.md](SECURITY.md).

# Chính sách bảo mật

## Phạm vi

- Web tĩnh tại `https://ssochuz.pages.dev` (và mirror)
- CMS Worker `chuseoz-cms.*.workers.dev` (`worker/`)
- Community worker `ssochuz-community.*.workers.dev` (`community-worker/`)
- Mã nguồn trong repo này (client-side admin chỉ là client; mọi quyền ghi thật
  nằm ở Worker + khóa trên Worker)

## Báo lỗ hổng

**Đừng mở issue công khai cho lỗ hổng bảo mật.** Dùng [GitHub Private Vulnerability
Reporting](https://github.com/Chaereve/ssochuz/security/advisories/new) (tab Security →
Report a vulnerability) — chỉ chủ repo nhìn thấy.

Khi báo cáo, kèm nếu được: URL/kịch bản, ảnh hưởng (đọc/ghi gì, ở đâu), bản tin
proof-of-concept tối thiểu. Kỳ vọng: phản hồi trong ~7 ngày, vá trước khi công bố.

## Những gì ĐÃ có sẵn (đừng báo lại như lỗi mới)

- So sánh `ADMIN_KEY` constant-time + giới hạn thử sai (429)
- HMAC lock token (PBKDF2) — đổi `SESSION_SECRET`/`ADMIN_KEY` là vô hiệu toàn bộ token cũ
- Sanitizer allowlist dùng chung (`src/shared/sanitize.js`) cho mọi đường ghi HTML chương
  (putBook / putChapter / `/api/seed`)
- CSP `script-src` không có `'unsafe-inline'` (chỉ hash + `'self'` + accounts.google.com)
- Secret scanner chạy trong `npm test` (`tools/check_secrets.js`)
- Lệch CSP/header được chặn bởi `tools/check_headers.js` + `tools/check_csp.mjs` trong CI

## Đã biết, chưa vá (rủi ro đã chấp nhận, có tài liệu)

Xem `worker/README.md` mục “Phiên đăng nhập” — token HS256 stateless 30 ngày trong
localStorage, không thu hồi được; giải pháp dài hạn đang cân nhắc. Ngừng dùng ngay
bằng cách đổi `SESSION_SECRET` (vô hiệu mọi token).

## Secret

Không bao giờ commit secret. `npm test` có bài quét (`check_secrets.js`) chặn `sb_secret_`,
chữ ký JWT `service_role`, private key. `cz-config.js` chỉ chứa khóa **public theo thiết kế**
(VAPID public, anon key, Google Client ID) — đó không phải lỗ hổng.

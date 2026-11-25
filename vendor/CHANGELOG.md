# vendor/ — bản thư viện đóng gói cùng trang (ghim cứng)

Các tệp trong thư mục này là bản sao **nguyên vẹn, không sửa** của thư viện bên
thứ ba, được phục vụ cùng trang tĩnh (không CDN). Mỗi tệp có:

- nguồn tải (gói npm, đúng phiên bản),
- SHA-384 đối chiếu với `THIRD-PARTY-NOTICES.md` và `tests/t_vendor_supabase.mjs`,
- ngày vendor.

Không chỉnh sửa tệp nào ở đây bằng tay. Cần cập nhật thì làm theo mục
"Cách cập nhật" của từng tệp.

---

## supabase-js-2.119.2.min.js

| Mục | Giá trị |
| --- | --- |
| Gói npm | `@supabase/supabase-js` |
| Phiên bản | `2.119.2` |
| Tệp gốc trong tarball | `dist/umd/supabase.js` |
| Nguồn tải | `https://registry.npmjs.org/@supabase/supabase-js/-/supabase-js-2.119.2.tgz` |
| Giấy phép | MIT (Copyright (c) 2020 Supabase) — xem `THIRD-PARTY-NOTICES.md` |
| SHA-384 (base64) | `A97u3Qnt9GZHURO9YJZRe7VQgGUeFzcv6I1oIGnUTxQrCxnpQMwR0/G8F2zt9abZ` |
| Vendor ngày | 2026-11-25 |
| Dùng bởi | `src/cz-auth.js` (nạp lười `/vendor/supabase-js-2.119.2.min.js`), CSP trong `_headers` |

Tệp vendor **byte-identical** với `dist/umd/supabase.js` trong gói npm —
kiểm bằng `cmp` khi vendor; không qua bước minify nào thêm.

### Vì sao đóng gói cùng trang

Trước đây `src/cz-auth.js` tải động `@supabase/supabase-js@2` từ jsDelivr rồi
unpkg, không có SRI: CDN (hoặc tài khoản publish trên CDN) thay đổi là script
tuỳ ý chạy trong phiên quản trị. Nay tệp nằm trong repo, CSP không còn mở cho
CDN, và `tests/t_vendor_supabase.mjs` khoá lại hash + cả đường nạp.

### Cách cập nhật

```bash
ver=2.x.y
curl -fsSL "https://registry.npmjs.org/@supabase/supabase-js/-/supabase-js-${ver}.tgz" -o /tmp/sb.tgz
tar -xzf /tmp/sb.tgz -C /tmp package/dist/umd/supabase.js
cp /tmp/package/dist/umd/supabase.js vendor/supabase-js-${ver}.min.js
sha384=$(openssl dgst -sha384 -binary vendor/supabase-js-${ver}.min.js | openssl base64 -A)
echo "$sha384"   # dán vào THIRD-PARTY-NOTICES.md và tests/t_vendor_supabase.mjs
```

Rồi đổi tên tệp trong `src/cz-auth.js` (và mọi chỗ tham chiếu), cập nhật
`tests/t_vendor_supabase.mjs`, `THIRD-PARTY-NOTICES.md`, mục này — và chạy
`node tests/t_vendor_supabase.mjs && npm test`. Không nâng major (`2.x`) mà
chưa đọc changelog của supabase-js; không nới CSP để "vá tạm".

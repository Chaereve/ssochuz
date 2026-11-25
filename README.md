# ssochuz

Kho truyện đọc trực tuyến **chuseoz / ssochuz** — trang web tĩnh phục vụ bằng
Cloudflare Pages, CMS là một Cloudflare Worker (KV), và trang quản trị `/admin`
(Preact + TipTap) để đăng/sửa chương. Mã nguồn mở cho mục đích học hỏi;
xem [SECURITY.md](SECURITY.md) nếu phát hiện lỗi bảo mật.

- Bản chạy thật: <https://ssochuz.pages.dev>
- Worker CMS: `chuseoz-cms.kimtong1906.workers.dev`
- Repo này **public** nhưng mã admin/publishing chỉ là client — mọi quyền ghi
  thật đều cần `ADMIN_KEY` (chỉ nằm trên Worker + sessionStorage người quản trị).

## Cấu trúc

| Đường dẫn | Là gì |
| --- | --- |
| `index.html`, `truyen.html`, `truyen/<slug>/`, … | Các trang public (tĩnh) |
| `src/` | Mã nguồn dễ đọc của web; `src/admin/` = admin SPA (Preact + TipTap) |
| `*.js`, `admin.js`, `cz-*.js` ở gốc | **Bản rút gọn sinh ra từ `src/`** — đừng sửa tay, sửa `src/` rồi `npm run build` |
| `worker/` | CMS Worker (`worker/cms.js`) + tài liệu Worker |
| `community-worker/` | Worker phụ cho reactions/gạch (D1) — deploy tay, xem `community-worker/README.md` |
| `tools/` | Script build/kiểm tra/đồng bộ (`build_site.mjs`, `check_*.mjs`, `pull_from_kv.py`, `dev_server.py`…) |
| `tests/` | Bộ kiểm thử (jsdom ở `tests/node_modules`, XSS/sanitizer, Worker KV giả, …) |
| `data/` | Bản sao lưu tĩnh của KV (registry + từng bộ) — KV là bản gốc |
| `docs/` | Báo cáo/quyết định/hướng dẫn (tiếng Việt) |
| `_headers`, `_redirects` | Luật Cloudflare Pages (CSP, chặn tệp nội bộ, map slug) |
| `vendor/` | Thư viện đóng gói cùng trang, ghim cứng (xem `vendor/CHANGELOG.md`) |

## Chay máy local

```bash
npm ci                 # gốc
npm ci --prefix tests  # bộ kiểm thử
npm run build          # src → bản rút gọn ở gốc (CI có check tái lập)
npm test               # toàn bộ bài kiểm thử (exit 0)
python3 tools/dev_server.py --port 8000   # xem thử đúng luật Cloudflare Pages
```

## Triển khai

- **Pages (web tĩnh):** push vào `main` ⇒ Cloudflare Pages tự build & deploy.
  `_redirects` (map slug, chặn tệp nội bộ) và `_headers` (CSP…) có hiệu lực ngay sau deploy.
- **Worker CMS:** workflow `Deploy Worker` chạy tự động **sau khi CI xanh** trên `main`
  (`wrangler deploy`, ghim `wrangler@4.168.0`). Secrets (`ADMIN_KEY`, `SESSION_SECRET`, …)
  chỉ nằm trong Cloudflare, không trong repo.
- **Community worker:** chủ động chạy tay theo `community-worker/README.md` (cần tạo D1
  và thay `database_id`); **không** tự deploy từ CI.
- **Đồng bộ dữ liệu KV → repo:** workflow `Đồng bộ KV → repo` tự chạy mỗi đêm 00:17 VN
  (kéo KV về, sinh lại `sitemap.xml`/OG, commit nếu lệch).

## Đóng góp

Xem [CONTRIBUTING.md](CONTRIBUTING.md). Tóm tắt: nhánh riêng → `npm run build` →
`npm test` xanh → PR vào `main`. Không commit secret; không sửa bản build ở gốc.

## License

[MIT](LICENSE) — Copyright (c) 2026 Chaereve. Nội dung chương truyện (text/ảnh)
trong `data/` và trang public **không** thuộc giấy phép này: đó là tác phẩm của
tác giả truyện, mọi quyền kể cả bản quyền nội dung thuộc về họ.

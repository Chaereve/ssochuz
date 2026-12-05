# Vì sao "Sao lưu ảnh về repo" bị ĐỎ ở bước 7 — và đã sửa thế nào

Ngày: 06/12/2026 · Run lỗi: `47545762555` (chủ trang tự bấm Run workflow)

## 1. Triệu chứng

| Bước | Kết quả |
|---|---|
| 5. Tải + đổi bìa | ✅ (67 bìa) |
| 6. Tải + đổi ảnh chương | ✅ |
| **7. Build + tự kiểm** | ❌ **đỏ** |
| 8. Commit | ⏭️ bị bỏ qua |
| 9. Tóm tắt | ✅ |

Vì bước 8 bị bỏ qua nên **repo không đổi gì**: 3 ảnh chương trên Supabase vẫn chưa
được chép về, và bìa cũng không có commit mới.

## 2. Nguyên nhân (đã tái hiện được ngay trên máy)

Log của run không tải được (lỗi mạng phía GitHub), nên mình dựng lại đúng các bước
của workflow trên một bản sao của `origin/main`. Kết quả: bước 1–6 chạy êm, tới bài
kiểm thì chết với:

```
Error: Cannot find module 'jsdom'
Require stack: tests/t_cover_mirror.mjs
```

Lý do: `tests/t_cover_mirror.mjs` cần **jsdom** để dựng `cz-app.js` thật rồi xem thẻ
`<img>` đã đổi `src` đúng chưa. Nhưng `tests/` có **`package.json` riêng**; workflow
chỉ chạy `npm ci` ở thư mục gốc (để lấy esbuild) nên `tests/node_modules` không tồn tại.

Không liên quan tới: commit `84eecac` / PR #133, Cloudflare, hay dung lượng repo.
Bằng chứng: chỉ cần **chuyển `tests/node_modules` đi chỗ khác** là lỗi hiện ra y hệt;
để lại thì mọi bài kiểm xanh.

Vì sao trước đây không thấy: lần chạy cuối của workflow là **30/09**, lúc đó bước tự
kiểm chưa có `t_cover_mirror.mjs`.

## 3. Đã sửa

`.github/workflows/mirror-covers.yml`:

1. **Thêm bước "Cài thư viện cho bài kiểm (jsdom…)"** — `npm ci --ignore-scripts
   --prefix tests`, đứng ngay trước bước tải ảnh. `--ignore-scripts` để không tải
   trình duyệt Playwright (không dùng trong job này).
2. **Cache npm tính cả `tests/package-lock.json`** (`cache-dependency-path` hai dòng),
   nếu không cache không bao giờ trúng.
3. **Bước 7 in rõ bài nào đỏ**: chạy lần lượt `t_cover_mirror.mjs` rồi
   `t_chapter_mirror.mjs`, bài nào lỗi thì in thẳng 20 dòng cuối + một
   `::error` (hiện trên trang run). Lần sau không phải mò log nữa.

`tests/t_deploy_config.mjs`: thêm 3 phép kiểm để lỗi này **không tái diễn âm thầm** —
workflow bắt buộc có `npm ci --prefix tests`, bắt buộc đứng **trước** bài kiểm, và
bắt buộc kiểm **cả** ảnh chương. Đã thử phá (xoá dòng cài) ⇒ bài kiểm đỏ ngay.

## 4. Việc chủ trang cần làm

1. Tab **Actions** → **Sao lưu ảnh về repo** → **Run workflow** → **Run workflow**.
2. Đợi ~2–3 phút. Lần này bước 7 có thêm dòng `Cài thư viện cho bài kiểm (jsdom…)`
   và kết thúc bằng hai dòng `✓ tests/t_cover_mirror.mjs`, `✓ tests/t_chapter_mirror.mjs`.
3. Bước 8 sẽ tự commit: `sao lưu ảnh về repo (70 bìa · 3 ảnh chương)`.
4. Sau đó Deploy Worker / Pages chạy lại; ảnh chương trên Supabase sẽ được phục vụ
   từ `/assets/chapters/…` thay vì tải từ Supabase mỗi lần đọc.

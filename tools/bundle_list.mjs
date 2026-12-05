/* ============================================================================
   bundle_list.mjs · DANH SÁCH TỆP PHẢI BUNDLE KHI BUILD (một nguồn duy nhất)
   ----------------------------------------------------------------------------
   Vì sao có tệp này: danh sách này từng bị khai ở HAI nơi (`tools/build_site.mjs`
   và `tools/check_src.js`). 05/12/2026 (Z7) chỉ sửa một nơi ⇒ bước build bundle
   cz-story.js, còn bài kiểm "bản gốc == mã nguồn" lại build KHÔNG bundle ⇒ báo
   lệch giả, và nếu làm ngược lại thì bài kiểm sẽ bỏ qua đúng lỗi chết người:
   tệp phát hành còn câu `import` ⇒ trình duyệt SyntaxError.

   Tệp nào phải bundle: tệp có `import` (dùng `src/shared/*`). Hiện tại:
     · cz-app.js     → shared/chapters.js, cover-mirror.js, covers-manifest.json
     · cz-stickers.js→ shared/stickers.js
     · cz-story.js   → shared/static-images.js, chapters-manifest.json  (Z7)
   Tệp còn lại gọi nhau qua biến toàn cục `window.CZ…` nên KHÔNG được bundle
   (bundle sẽ nhốt chúng vào phạm vi riêng và làm mất `window.CZ`).
   ========================================================================== */
export const BUNDLED = ['cz-app.js', 'cz-stickers.js', 'cz-story.js'];

export function needBundle(file) {
  return BUNDLED.includes(file);
}

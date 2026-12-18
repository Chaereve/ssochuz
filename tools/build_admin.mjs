/* Build DI SẢN của admin cũ (Preact + TipTap) → admin.js / admin.css / ... .
   Các bundle này vẫn được build để giữ nguyên bài kiểm dung lượng, nhưng KHÔNG
   còn được nạp bởi admin.html: từ vòng 10 giao diện quản trị duy nhất là
   admin.html (sinh từ mockup) + admin-real.js (ghi KV thật).
   Cuối file gọi tools/build_admin_html.mjs để sinh lại admin.html. */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';
import { evaluateBundleFile } from './bundle_budget.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kb = (n) => (n / 1024).toFixed(1) + 'kb';

/* CSS được minify (esbuild, không đổi nội dung) để giữ trong ngân sách dung lượng; nguồn vẫn đọc được trong src/. */
const adminCssSrc = readFileSync(path.join(ROOT, 'src/admin/styles/admin.css'), 'utf8');
const adminCss = (await transform(adminCssSrc, { loader: 'css', minify: true, legalComments: 'none' })).code;
writeFileSync(path.join(ROOT, 'admin.css'), adminCss);

/* Trình soạn thảo chương (Tiptap/ProseMirror) build TRƯỚC thành tệp riêng, tải khi
   mở khung soạn chương (src/admin/utils/editorLoader.js). ?v= của nó = sha1 nội
   dung, chèn vào admin.js qua define ⇒ đổi mã trình soạn thảo là đổi URL, không
   phải nâng tay. */
await build({
  entryPoints: [path.join(ROOT, 'src/admin/editor-entry.js')],
  bundle: true,
  minify: true,
  outfile: path.join(ROOT, 'admin-editor.js'),
  format: 'iife',
  target: ['es2019'],
});
const editorVer = createHash('sha1').update(readFileSync(path.join(ROOT, 'admin-editor.js'))).digest('hex').slice(0, 10);

await build({
  entryPoints: [path.join(ROOT, 'src/admin/main.jsx')],
  bundle: true,
  minify: true,
  outfile: path.join(ROOT, 'admin.js'),
  format: 'iife',
  globalName: 'SsochuzAdmin',
  sourcemap: 'external',
  sourcesContent: false,
  jsxFactory: 'h',
  jsxFragment: 'Fragment',
  target: ['es2019'],
  define: { __ADMIN_EDITOR_VER__: JSON.stringify(editorVer) },
});

const fmtAdmin = (f, extra = '') => {
  const bytes = statSync(path.join(ROOT, f)).size;
  const ev = evaluateBundleFile(f, bytes);
  const tag = ev.maxKb ? ('  (' + ev.pct + '% trần ' + ev.maxKb + ' kB' + (extra ? ' · ' + extra : '') + ')') : (extra ? '  (' + extra + ')' : '');
  return '  ' + f.padEnd(16) + kb(bytes).padStart(8) + tag;
};
console.log(fmtAdmin('admin.css'));
console.log(fmtAdmin('admin.js'));
console.log(fmtAdmin('admin.js.map'));
console.log(fmtAdmin('admin-editor.js', '?v=' + editorVer));

// Bộ đọc DOCX tải riêng khi cần, giữ nguyên budget của admin.js.
await build({
  entryPoints: [path.join(ROOT, 'src/admin/docx.js')],
  bundle: true,
  minify: true,
  outfile: path.join(ROOT, 'admin-docx.js'),
  format: 'iife',
  target: ['es2019'],
  legalComments: 'inline',
});
console.log(fmtAdmin('admin-docx.js'));

for (const f of ['admin.css', 'admin.js', 'admin-editor.js', 'admin-docx.js']) {
  const ev = evaluateBundleFile(f, statSync(path.join(ROOT, f)).size);
  if (ev.status === 'warn' || ev.status === 'exceeded') {
    console.warn('  ⚠ CẢNH BÁO DUNG LƯỢNG: ' + ev.message);
  }
}

/* Lớp KV thật (admin-real.js) — nguồn ở src/admin/real.js, build BỎ CHÚ THÍCH
   ra bản phục vụ ở gốc. Ngân sách /admin (audit_a11y) từng chạm 151,3/152 kB
   gzip; đo bằng esbuild, chú thích trong admin-real chiếm ~19,5 kB gzip — cắt
   được mà mỗi byte mã giữ nguyên (esbuild in lại mã sẽ đổi nháy/khoảng trắng
   nên làm các bài kiểm bám mẫu nguồn đỏ; xem tools/strip_js_comments.mjs).
   Nguồn trong src/ vẫn đầy đủ chú thích như trước. */
const { stripJsComments } = await import('./strip_js_comments.mjs');
const realStripped = stripJsComments(readFileSync(path.join(ROOT, 'src', 'admin', 'real.js'), 'utf8'));
writeFileSync(path.join(ROOT, 'admin-real.js'), realStripped.code);
console.log('  admin-real.js ← src/admin/real.js (bỏ ' + realStripped.cut + ' byte chú thích)');

/* admin.html KHÔNG nạp bundle di sản nữa: sinh lại từ mockup + admin-real.js.
   ?v= của admin-real.js là sha1 nội dung, do build_admin_html.mjs tính. */
await import('./build_admin_html.mjs');

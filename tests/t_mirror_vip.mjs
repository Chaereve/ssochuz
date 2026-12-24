/* ============================================================================
   t_mirror_vip.mjs · MIRROR TĨNH data/book/*.json KHÔNG ĐƯỢC CHỨA CHƯƠNG KHOÁ
   ----------------------------------------------------------------------------
   data/book/*.json deploy thẳng lên Pages — ai tải file là đọc được, không qua
   Worker. Trước 25/12/2026 chúng mang TRỌN nội dung mọi chương (rò toàn bộ
   chương Hội viên). Nay Worker redact tại /api/book và repo đã được rửa bằng
   tools/redact_vip_mirror.mjs; bài này gác để lỗ không mở lại (ví dụ ai đó
   commit tay một bản pull cũ): chạy ĐÚNG luật Worker (redactVipBook import
   thẳng từ worker/cms.js) lên từng file — kết quả phải là no-op.
   Chạy:  node tests/t_mirror_vip.mjs
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { redactVipBook } = await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href);

const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'registry.json'), 'utf8'));
const regList = Array.isArray(reg) ? reg : (reg.lib || []);
const statusOf = new Map(regList.map((e) => [String(e && e.slug), String((e && e.status) || '')]));

const dir = path.join(ROOT, 'data', 'book');
const errors = [];
let files = 0, locked = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const book = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (!book || !Array.isArray(book.chapters)) continue;
  files++;
  const before = JSON.stringify(book.chapters);
  const ruleBook = Object.assign({}, book, { status: book.status || statusOf.get(String(book.slug)) || '' });
  redactVipBook(ruleBook, book);
  locked += book.chapters.filter((c) => c && c.locked).length;
  if (JSON.stringify(book.chapters) !== before) {
    errors.push(f + ': còn nội dung chương khoá chưa redact — chạy `node tools/redact_vip_mirror.mjs`');
  }
}
if (!files) errors.push('data/book: không thấy file mirror nào — đường dẫn sai?');

if (errors.length) {
  console.error('t_mirror_vip: THẤT BẠI\n- ' + errors.slice(0, 10).join('\n- ') + (errors.length > 10 ? '\n- … ' + (errors.length - 10) + ' file nữa' : ''));
  process.exit(1);
}
console.log('Mirror tĩnh sạch chương Hội viên: ' + files + ' file, ' + locked + ' chương khoá chỉ còn đoạn xem thử.');

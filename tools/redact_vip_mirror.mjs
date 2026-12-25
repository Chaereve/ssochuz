#!/usr/bin/env node
/* ============================================================================
   tools/redact_vip_mirror.mjs — RÚT NỘI DUNG CHƯƠNG HỘI VIÊN KHỎI MIRROR TĨNH
   ----------------------------------------------------------------------------
   VÌ SAO: data/book/*.json là bản sao công khai của /api/book/<slug> (sinh bởi
   tools/pull_from_kv.py, deploy thẳng lên Pages). Trước 25/12/2026 chúng chứa
   TRỌN nội dung mọi chương — ai tải thẳng file JSON là đọc hết, khỏi cần Hội
   viên. Worker nay đã redact tại /api/book (worker/cms.js · redactVipBook) nên
   các lần đồng bộ sau tự sạch; script này rửa MỘT LẦN các bản đang nằm trong
   repo, dùng ĐÚNG hàm của Worker (import thẳng, không chép luật ra chỗ thứ hai).

   Chạy:  node tools/redact_vip_mirror.mjs          (ghi đè tại chỗ)
          node tools/redact_vip_mirror.mjs --dry    (chỉ liệt kê)
   Gác cổng lâu dài: tests/t_mirror_vip.js chạy trong `npm test`.
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { redactVipBook } = await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href);

const dry = process.argv.includes('--dry');
const dir = path.join(ROOT, 'data', 'book');
/* mirror không mang `status` (pull_from_kv chỉ giữ tối thiểu) — mượn status từ
   registry để vipFreeLimitFor đi đúng nhánh "Hoàn thành"/"Đang cập nhật".
   Thiếu status thì luật tự rơi về nhánh đang-cập-nhật (ngặt hơn = an toàn hơn). */
const regRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'registry.json'), 'utf8'));
const regList = Array.isArray(regRaw) ? regRaw : (regRaw.lib || []);
const statusOf = new Map(regList.map((e) => [String(e && e.slug), String((e && e.status) || '')]));
let changed = 0, lockedTotal = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const p = path.join(dir, f);
  const raw = fs.readFileSync(p, 'utf8');
  let book;
  try { book = JSON.parse(raw); } catch (e) { console.error('✗ ' + f + ': JSON hỏng — bỏ qua'); continue; }
  if (!book || !Array.isArray(book.chapters)) continue;
  /* nguồn luật = book + status mượn; KHÔNG ghi status vào file ra */
  const ruleBook = Object.assign({}, book, { status: book.status || statusOf.get(String(book.slug)) || '' });
  const before = JSON.stringify(book.chapters);
  redactVipBook(ruleBook, book);
  const nLocked = book.chapters.filter((c) => c && c.locked).length;
  lockedTotal += nLocked;
  if (JSON.stringify(book.chapters) === before && raw.includes('"freeLimit"')) continue;
  changed++;
  console.log((dry ? 'NHÁP ' : '  ✓ ') + f + ' — khoá ' + nLocked + '/' + book.chapters.length + ' chương');
  /* đúng khuôn pull_from_kv.py · book_text(): JSON nén 1 dòng, không \n cuối */
  if (!dry) fs.writeFileSync(p, JSON.stringify(book));
}
console.log((dry ? 'NHÁP: ' : 'Xong: ') + changed + ' tệp cần rửa · tổng ' + lockedTotal + ' chương bị khoá');

#!/usr/bin/env node
/* ============================================================================
   check_sitemap.mjs · sitemap.xml không được "trôi" quá xa so với ngày hiện tại
   ----------------------------------------------------------------------------
   Nội dung thật (đăng chương) nằm trên KV; repo chỉ là bản sao lưu (workflow
   "Đồng bộ KV → repo" chạy mỗi đêm 00:17 VN kéo KV về và sinh lại sitemap).
   Bài này canh không cho bất kỳ bản sitemap.xml nào trong repo bị bỏ quên:

     · max(lastmod) ≤ 90 ngày trước hôm nay  → OK (nightly sync đang chạy hoặc
       KV yên tĩnh — không cớ gì đỏ);
     · 30–90 ngày                            → cảnh báo (in ra, VẪN ĐẠT);
     · > 90 ngày                              → ĐỎ (nightly sync chắc chắn đã
       hỏng/tắt — kiểm tra tab Actions).

   Ngoài ra kiểm tính hợp lệ tối thiểu: có homepage, ≥1000 <url>, mọi lastmod
   là ngày ISO hợp lệ ≤ hôm nay. Chạy:  node tools/check_sitemap.mjs
   ========================================================================== */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const ok = (cond, msg) => { if (!cond) errors.push(msg); };

const xml = readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const lastmods = [...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1].trim());
const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

ok(locs.length >= 1000, 'sitemap.xml chỉ có ' + locs.length + ' <url> (kỳ vọng ≥1000) — đang mất phần lớn chương?');
ok(locs.some((l) => /^https:\/\/ssochuz\.pages\.dev\/$/.test(l)), 'sitemap.xml mất trang chủ https://ssochuz.pages.dev/');
// §42: trang danh sách tĩnh (build_sitemap.py STATIC_PAGES) phải có mặt — /the-loai/ là
// trang user muốn Google index; thiếu là build_sitemap.py hoặc nightly sync bỏ sót.
for (const p of ['/the-loai/', '/tac-gia/', '/couple/', '/chuyen-the', '/boc-bai/']) {
  ok(locs.includes('https://ssochuz.pages.dev' + p), 'sitemap.xml thiếu trang tĩnh ' + p + ' (xem STATIC_PAGES trong tools/build_sitemap.py)');
}

const today = new Date();
const DAY = 86400000;
let max = null;
for (const d of lastmods) {
  const t = Date.parse(d + 'T00:00:00Z');
  if (Number.isNaN(t)) { ok(false, 'sitemap.xml có lastmod không hợp lệ: "' + d + '"'); continue; }
  if (t > today.getTime() + DAY) ok(false, 'sitemap.xml có lastmod TRONG TƯƠNG LAI: "' + d + '"');
  if (!max || t > max.t) max = { t, d };
}
ok(max !== null, 'sitemap.xml không có lastmod nào');
const ageDays = max ? Math.floor((today.getTime() - max.t) / DAY) : Infinity;
const advisory = max && ageDays > 30 && ageDays <= 90
  ? 'sitemap max(lastmod) = ' + max.d + ' (' + ageDays + ' ngày trước) — đừng để lâu hơn 90 ngày; workflow "Đồng bộ KV → repo" chạy mỗi đêm 00:17 VN, nếu số này tăng thì kiểm tra tab Actions'
  : null;
if (max && ageDays > 90) {
  errors.push('sitemap max(lastmod) = ' + max.d + ' — ' + ageDays + ' ngày trước (> 90). Workflow "Đồng bộ KV → repo" (chạy mỗi đêm 00:17 VN) chắc chắn đã hỏng/tắt — kiểm tra tab Actions hoặc chạy tay tools/pull_from_kv.py --derived');
}

if (errors.length) {
  console.error(JSON.stringify({ soLoi: errors.length, errors0: errors }, null, 1));
  process.exit(1);
}
console.log(JSON.stringify({
  dat: true,
  soUrl: locs.length,
  maxLastmod: max ? max.d : null,
  tuoiMaxNgay: ageDays,
  khuyenNghi: advisory,
  ghiChu: 'sitemap được workflow "Đồng bộ KV → repo" sinh lại mỗi đêm; bài này chỉ đỏ khi lệch quá 90 ngày',
}, null, 1));

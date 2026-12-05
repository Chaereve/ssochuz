/* ============================================================================
   t_auth_docs.mjs · TÀI LIỆU VỀ ĐĂNG NHẬP KHÔNG ĐƯỢC NÓI SAI
   ----------------------------------------------------------------------------
   Vì sao có bài này: ba báo cáo cũ (02/12/2026) khẳng định *"`uid` = `sub` của
   Google ⇒ đổi sang Google trực tiếp không mất dữ liệu người dùng"*. Câu đó
   SAI — `sub` trong `access_token` của Supabase là **UUID nội bộ `auth.users`**,
   `sub` Google chỉ nằm trong `user_metadata`. Hậu quả nếu tin câu đó: chủ trang
   bấm đổi provider, bình luận mất chủ, phiếu bị bầu lại **vĩnh viễn** (không có
   nút lùi cho phiếu).

   Mã đã đúng và `tests/t_uid_switch.mjs` chứng minh; nhưng tài liệu vẫn là chỗ
   người ta ĐỌC TRƯỚC khi bấm. Một câu trấn an sai trong tài liệu nguy hiểm hơn
   một dòng mã sai, vì nó khiến người đọc không đi kiểm.

   Khoá ba điều:
     A. ba tệp phân tích cũ KHÔNG còn câu khẳng định sai (đã bị gạch + đính chính);
     B. chúng phải nói đúng sự thật (UUID nội bộ, `user_metadata`, trỏ tới §5a/bài test);
     C. sổ tay rời Supabase phải nói rõ: `uid` chỉ trùng SAU khi chuyển dữ liệu.
   Chạy: node tests/t_auth_docs.mjs
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errs = [];
const ok = (c, m) => { if (!c) errs.push(m); };
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const D1 = 'docs/reports/PHAN-TICH-DANG-NHAP-SUPABASE-VA-TRAN-CLOUDFLARE-2026-12-02.md';
const D2 = 'docs/reports/PHAN-TICH-SUPABASE-TRAN-EGRESS-2026-12-02.md';
const D3 = 'docs/reports/SO-TAY-ROI-SUPABASE-R2-2026-12-03.md';
const D4 = 'docs/reports/BAY-BUOC-CHU-TRANG-2026-12-04.md';   /* hướng dẫn chủ trang */

const d1 = read(D1), d2 = read(D2), d3 = read(D3), d4 = read(D4);

/* ---------- A. câu sai phải BIẾN MẤT (không còn ở dạng khẳng định) ---------- *
 * Cách kiểm: mỗi câu sai cũ, nếu còn xuất hiện thì phải nằm trong ngữ cảnh
 * đính chính — tức là cùng dòng/cùng khối có chữ "SAI" hoặc đã bị gạch `~~`. */
function noBareClaim(text, claim, where) {
  const idx = [];
  let i = text.indexOf(claim);
  while (i >= 0) { idx.push(i); i = text.indexOf(claim, i + 1); }
  ok(idx.length > 0 || true, ''); /* không bắt buộc câu cũ còn hay không */
  for (const at of idx) {
    const line = text.slice(text.lastIndexOf('\n', at) + 1, text.indexOf('\n', at) === -1 ? text.length : text.indexOf('\n', at));
    const inStrike = line.includes('~~') || /SAI|đã sửa|ĐÍNH CHÍNH/i.test(line);
    ok(inStrike, `${where}: còn câu khẳng định sai "${claim.slice(0, 40)}…" mà KHÔNG có đính chính — người đọc sẽ tin và đổi provider, mất chủ bình luận`);
  }
}
noBareClaim(d1, 'cùng một `sub`', D1);
noBareClaim(d2, 'là **cùng một giá trị** Supabase dùng', D2);
/* Dạng nguy hiểm nhất: "không mất gì" đứng cạnh uid mà không bị gạch */
noBareClaim(d1, 'dữ liệu người dùng khớp lại được', D1);

/* ---------- B. phải nói ĐÚNG ---------- */
for (const [name, txt] of [[D1, d1], [D2, d2], [D3, d3]]) {
  ok(/auth\.users|UUID nội bộ/.test(txt), name + ': phải nói rõ uid cũ là UUID nội bộ `auth.users`, không phải `sub` Google');
}
ok(/user_metadata/.test(d2) || /user_metadata/.test(d3),
  'phải nói `sub` Google nằm ở `user_metadata` (đó là chỗ DUY NHẤT có thể ánh xạ)');
ok(/t_uid_switch\.mjs/.test(d1) || /t_uid_switch\.mjs/.test(d2),
  'phải trỏ tới tests/t_uid_switch.mjs — bài chứng minh hai uid khác nhau; nói "đã sửa" mà không có chỗ kiểm là lời hứa');
ok(/§5a|4 bước/.test(d2), 'tài liệu egress phải trỏ tới 4 bước chuyển dữ liệu (§5a của sổ tay)');
ok(/ĐÍNH CHÍNH|đã sửa 05\/12\/2026/i.test(d1), 'báo cáo đăng nhập phải có dòng ĐÍNH CHÍNH ở đầu (người đọc thấy ngay, không phải đọc hết)');

/* ---------- C. sổ tay: uid chỉ TRÙNG SAU khi chuyển ---------- */
ok(/KHÔNG trùng `sub` Google|không trùng `sub` Google/i.test(d3),
  'sổ tay phải nói thẳng `uid` cũ KHÔNG trùng `sub` Google (câu cũ nói ngược)');
ok(/sau khi chạy \*\*§5a|chỉ đúng \*\*sau\*\*/i.test(d3),
  'sổ tay phải nói dòng kiểm "uid trùng" chỉ đúng SAU khi chuyển dữ liệu');

/* ---------- C2. hướng dẫn chủ trang: đừng khuyên đổi bấm-là-xong ---------- */
/* Chủ trang hỏi đúng câu "sau này login dùng Supabase hay thẳng Google?" ⇒ tệp
   hướng dẫn là chỗ câu trả lời được đọc NHẤT. Nếu ở đó chỉ có "đổi sang Google"
   mà không có bước chuyển dữ liệu thì đó là lời khuyên gây mất dữ liệu. */
ok(/giữ Supabase|giữ Supabase bây giờ/i.test(d4), D4 + ': phải nói rõ khuyến nghị hiện tại (giữ Supabase)');
ok(/UUID nội bộ/.test(d4), D4 + ': phải nói uid cũ là UUID nội bộ auth.users');
ok(/Chạy tất cả 4 bước|4 bước/.test(d4), D4 + ': nếu nói tới việc đổi provider thì phải kèm 4 bước chuyển dữ liệu');
ok(/không lùi được|KHÔNG.*lùi/i.test(d4), D4 + ': phải cảnh báo phiếu bầu không lùi được (đây là thiệt hại vĩnh viễn)');
ok(/origin_mismatch/.test(d4), D4 + ': phải nêu bệnh origin_mismatch của Google trực tiếp (nếu không, lần đổi sẽ tắc mà không biết vì sao)');
/* Câu cấm: bất kỳ dạng "đổi không mất gì" trong tệp hướng dẫn */
const badClaim = /(đổi (sang )?(Google )?(mà )?(không|chẳng) mất gì)|(bấm (một )?nút (là )?(đổi|xong) (được )?provider)/i;
ok(!badClaim.test(d4), D4 + ': KHÔNG được nói đổi provider là "không mất gì"/"bấm một nút là xong" — sai và gây mất dữ liệu');

/* ---------- D. bài này phải nằm trong npm test ---------- */
const runjs = read('tests/run.js');
ok(/'t_auth_docs\.mjs'/.test(runjs), 'tests/run.js phải chạy t_auth_docs.mjs');

console.log(JSON.stringify({ checked: [D1, D2, D3], fail: errs }, null, 1));
console.log(errs.length ? 'CÒN ' + errs.length + ' LỖI' : 'ĐẠT: ba tài liệu đăng nhập không còn câu "đổi provider không mất gì"');
process.exit(errs.length ? 1 : 0);

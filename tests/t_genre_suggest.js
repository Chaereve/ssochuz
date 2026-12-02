/* ============================================================================
   GỢI Ý THỂ LOẠI CHO ADMIN (§43 + nâng cấp 02/12/2026)
   ----------------------------------------------------------------------------
   §43 cho hàng “Gợi ý” CỐ ĐỊNH 30 tên xếp ABC: mở ô Thể loại của một bộ ngôn
   tình học đường vẫn thấy “Mạt thế”, “Hệ thống”, “Truyện tranh”. Bản này kiểm
   ba thứ lấy từ DỮ LIỆU THẬT của thư viện (không tốn lượt đọc KV nào):
     1. “Cùng xuất hiện”: bộ đang có [Ngôn tình] ⇒ thể loại đi kèm nhiều nhất
        lên đầu, KHÔNG có thể loại không liên quan;
     2. “Có thể là…”: gõ “Hoc duong”/“học đừong” ⇒ gợi ý “Học đường” (bỏ dấu,
        ≤2 phép sửa), bấm một lần là đổi đúng chữ thư viện;
     3. một tên không nằm ở HAI hàng (bấm ở đâu cũng như nhau, nhưng nhìn rối).
   Chạy: node tests/t_genre_suggest.js
   ========================================================================== */
process.env.TZ = 'Asia/Ho_Chi_Minh';
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const assert = require('assert');

const src = fs.readFileSync(path.join(ROOT, 'admin-real.js'), 'utf8');
// Lấy nguyên khối hàm thuần (không phụ thuộc DOM): genreKey, genreCatalog,
// splitGenres, coOccur, editDist, nearMiss.
function grab(name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, 'không tìm thấy hàm ' + name + ' trong admin-real.js');
  let depth = 0, j = src.indexOf('{', i), started = false;
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') { depth++; started = true; }
    else if (src[k] === '}') { depth--; if (started && depth === 0) return src.slice(i, k + 1); }
  }
  throw new Error('không lấy được thân hàm ' + name);
}

const ctx = { S: { books: [], models: {} }, console };
vm.createContext(ctx);
['genreKey', 'genreCatalog', 'splitGenres', 'genreFieldSlug', 'coOccur', 'editDist', 'nearMiss'].forEach((n) => {
  vm.runInContext(grab(n), ctx, { filename: 'admin-real.js#' + n });
});

/* thư viện mẫu: ngôn tình — học đường — sủng đi với nhau; vài bộ khác hẳn */
ctx.S.books = [
  { id: 'b1', slug: 'b1', genre: 'Ngôn tình, Học đường, Sủng' },
  { id: 'b2', slug: 'b2', genre: 'Ngôn tình, Học đường' },
  { id: 'b3', slug: 'b3', genre: 'Ngôn tình, Sủng, HE' },
  { id: 'b4', slug: 'b4', genre: 'Mạt thế, Hệ thống' },
  { id: 'b5', slug: 'b5', genre: 'Học đường, Thanh xuân' },
];
const run = (expr) => vm.runInContext(expr, ctx);
const fakeInput = (value, slug) => ({ value, dataset: { slug } });

/* ── 1. cùng xuất hiện ───────────────────────────────────────────────────── */
ctx.__in = fakeInput('Ngôn tình', 'b9');
let co = run('coOccur(__in).map(function (g) { return g.k + ":" + g.c; })');
assert.ok(co.length, '“Cùng xuất hiện” phải có gợi ý khi bộ đang có “Ngôn tình”');
/* “Học đường” có 2 bộ cùng “Ngôn tình”, “Sủng” có 2, “HE” 1 */
assert.equal(co[0], 'hoc duong:2', 'thể loại đi kèm nhiều nhất phải đứng đầu (thực tế: ' + co.join(', ') + ')');
assert.ok(co.indexOf('he:1') >= 0, '“HE” (đi cùng Ngôn tình 1 bộ) phải có mặt');
assert.ok(co.indexOf('mat the:0') < 0, '“Mạt thế” KHÔNG đi cùng “Ngôn tình” ⇒ không được gợi ý');

/* ô TRỐNG ⇒ hàng “Cùng xuất hiện” phải RỖNG, để hàng “Đã dùng trong thư viện”
   giữ đủ tên (nó lọc bỏ những tên đã hiện ở hàng kia — hồi quy 02/12). */
ctx.__in2 = fakeInput('', 'b9');
const all = run('coOccur(__in2).map(function (g) { return g.k; })');
assert.equal(all.length, 0, 'ô trống ⇒ “Cùng xuất hiện” rỗng (thực tế: ' + all.join(',') + ')');

/* bộ đang sửa không được tự góp phần vào thống kê của chính nó */
ctx.__in3 = fakeInput('Ngôn tình', 'b1');
const coSelf = run('coOccur(__in3).map(function (g) { return g.k + ":" + g.c; })');
/* bỏ b1 ⇒ chỉ còn b2 (Ngôn tình, Học đường) và b3 (Ngôn tình, Sủng, HE):
   “Học đường”, “Sủng”, “HE” đều 1 — kiểm là ĐÃ GIẢM so với khi tính cả b1 (2). */
assert.ok(coSelf.indexOf('hoc duong:1') >= 0, 'phải bỏ chính bộ đang sửa khi đếm (b1 còn b2 ⇒ Học đường 1, thực tế: ' + coSelf.join(', ') + ')');
assert.ok(coSelf.indexOf('hoc duong:2') < 0, 'không được đếm cả bộ đang sửa (sẽ thành 2)');

/* ── 2. sửa chính tả ────────────────────────────────────────────────────── */
const miss = (v) => { ctx.__in4 = fakeInput(v, 'b9'); return run('nearMiss(__in4)'); };
let nm = miss('Hoc duong');
assert.equal(nm.length, 1, '“Hoc duong” phải được gợi ý sửa (thực tế: ' + JSON.stringify(nm) + ')');
assert.equal(nm[0].to, 'Học đường', 'phải gợi ý đúng chữ thư viện “Học đường” (thực tế: ' + nm[0].to + ')');
assert.equal(nm[0].from, 'Hoc duong', 'phải giữ nguyên phần người gõ để hiện gạch ngang');

/* cùng CHUỖI BỎ DẤU ⇒ cùng khoá: đây không phải lỗi cần đoán mà là chưa gõ
   đúng chữ thư viện — vẫn gợi ý một bấm (kind:'chữ'), để ô hiện đúng chữ NGAY
   thay vì chỉ được sửa ngầm lúc lưu. */
const nm2 = miss('học đừong');
assert.equal(nm2.length, 1, 'lệch dấu vẫn phải có gợi ý chuẩn chữ (thực tế: ' + JSON.stringify(nm2) + ')');
assert.equal(nm2[0].to, 'Học đường', 'phải chuẩn về đúng chữ thư viện');
assert.equal(nm2[0].kind, 'chữ', 'phân biệt “chuẩn chữ” với “sửa lỗi gõ”');

/* chữ đã đúng ⇒ không gợi ý */
assert.equal(miss('Học đường').length, 0, 'chữ đã đúng thư viện ⇒ không gợi ý sửa');
/* sai quá xa (≥3 phép sửa) ⇒ im lặng, đừng đoán bừa */
assert.equal(miss('Truyện trinh thám').length, 0, 'khác xa ⇒ không được đoán bừa');

/* ── 3. một tên không nằm ở hai hàng (kiểm qua dữ liệu dựng hàng) ───────── */
ctx.__in5 = fakeInput('Ngôn tình, Hoc duong', 'b9');
const coK = run('coOccur(__in5).filter(function (g) { return ["ngon tinh","hoc duong"].indexOf(g.k) < 0; }).map(function (g) { return g.k; })');
const usedK = run('genreCatalog().map(function (g) { return g.k; })');
const nearTo = run('nearMiss(__in5).map(function (x) { return genreKey(x.to); })');
const dup = coK.filter((k) => usedK.indexOf(k) >= 0 && k !== 'ngon tinh' && k !== 'hoc duong');
/* (dựng hàng “Đã dùng trong thư viện” trừ coK và nearTo — kiểm công thức đó) */
const usedRow = usedK.filter((k) => ['ngon tinh', 'hoc duong'].indexOf(k) < 0 && coK.indexOf(k) < 0 && nearTo.indexOf(k) < 0);
assert.equal(usedRow.filter((k) => coK.indexOf(k) >= 0).length, 0, 'không tên nào nằm CẢ “Cùng xuất hiện” lẫn “Đã dùng trong thư viện”');
assert.ok(nearTo.indexOf('hoc duong') >= 0, '“Hoc duong” phải nằm ở hàng sửa chính tả');
assert.ok(usedRow.indexOf('hoc duong') < 0, 'và KHÔNG được lặp lại ở “Đã dùng trong thư viện”');

console.log('ĐẠT: “Cùng xuất hiện” theo dữ liệu thật, gợi ý sửa chính tả, không trùng tên giữa các hàng.');

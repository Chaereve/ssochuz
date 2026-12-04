/* ============================================================================
   NHÃN THỂ LOẠI — TRANG CHỦ + TRANG TRUYỆN (05/12/2026)
   ----------------------------------------------------------------------------
   Chủ trang nhận xét: nhãn thể loại ở trang chủ "nhìn còn thô và thiếu gọn
   gàng, chưa chuyên nghiệp", và trang truyện "không hiển thị thể loại bên phần
   thông tin". Bài này khoá thiết kế ĐÃ SỬA, để lần sau không ai vô tình làm
   xấu lại — và khoá luôn chẩn đoán của chỗ thứ hai, vì "không hiển thị" có HAI
   nguyên nhân rất khác nhau:

     (a) registry chưa nhập thể loại cho bộ đó ⇒ đúng là không có gì để in,
         KHÔNG phải lỗi giao diện. Bài này chứng minh khi CÓ dữ liệu thì chip
         hiện đủ, đúng thứ tự, đúng link.
     (b) mã làm rơi dữ liệu thể loại ⇒ bộ có thể loại mà vẫn trống. Đây mới là
         lỗi, và nó từng xảy ra ở dòng gộp `Object.assign` hoặc lớp chuẩn hoá.

   Những gì khoá:
     1. cardMeta: năm nằm trong .yr (không còn dấu "·" dính sát nhãn);
        in TỐI ĐA 2 nhãn thể loại, mỗi nhãn là link /?genre=…;
        "+N" chỉ khi còn ≥1 loại sau 2 nhãn đó, N = số còn lại, đúng danh sách.
     2. Không thể loại ⇒ không có nhãn rác; năm vẫn in.
     3. Trang truyện: tab Thông tin render CHIP (.gchip) cho từng thể loại.
     4. CSS: .tag có nền nhẹ + cao đều; .gchip tồn tại và chạm được ≥24px
        trên máy cảm ứng (WCAG 2.5.8) — đã từng lọt lưới ở .tag một lần.

   Chạy: node tests/t_genre_labels.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

let bad = 0;
const fail = (m) => { console.error('✗ ' + m); bad++; };
const ok = (c, m) => { if (!c) fail(m); };

/* ── dựng cardMeta THẬT từ src/cz-app.js (không chép lại mã) ────────────── */
const app = fs.readFileSync(path.join(ROOT, 'src', 'cz-app.js'), 'utf8');
const g0 = app.indexOf('function genresOf(n)');
const g1 = app.indexOf('\n  function ', g0 + 30);
const c0 = app.indexOf('function cardMeta(n)');
const c1 = app.indexOf('\n  function mountRail', c0);
ok(g0 > 0 && c0 > 0, 'không tìm thấy genresOf/cardMeta trong src/cz-app.js');

const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fold = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const storyURL = (sl) => '/truyen/' + sl + '/';
const mk = new Function('esc', 'fold', 'storyURL',
  'var META_GENRES = 2;\n' + app.slice(g0, g1) + '\n' + app.slice(c0, c1) + '\nreturn cardMeta;');
const cardMeta = mk(esc, fold, storyURL);

/* ── 1. thẻ có 1 thể loại ─────────────────────────────────────────────── */
{
  const h = cardMeta({ slug: 'a', year: 2026, genre: ['Ngôn tình'] });
  ok(/class="yr">2026</.test(h), 'thẻ 1 thể loại: năm phải nằm trong .yr — nhận: ' + h);
  ok(!/class="sep"/.test(h), 'thẻ 1 thể loại: KHÔNG được còn dấu "·" (đã bỏ vì dính sát nhãn, nhìn chắp vá)');
  ok(/data-genre="Ngôn tình"/.test(h), 'thẻ 1 thể loại: nhãn phải là link có data-genre');
  ok(!/class="tag more"/.test(h), 'thẻ 1 thể loại: không được có "+N" khi không còn loại nào');
  const n = (h.match(/class="tag"/g) || []).length;
  ok(n === 1, 'thẻ 1 thể loại: phải có đúng 1 nhãn, thấy ' + n);
}

/* ── 2. hai thể loại: hiện CẢ HAI (trước chỉ hiện 1 rồi "+1") ──────────── */
{
  const h = cardMeta({ slug: 'b', year: 2014, genre: ['Ngôn tình', 'Cổ đại'] });
  const n = (h.match(/class="tag"/g) || []).length;
  ok(n === 2, 'thẻ 2 thể loại: phải hiện CẢ 2 nhãn (bản cũ chỉ hiện 1 + "+1"), thấy ' + n);
  ok(!/class="tag more"/.test(h), 'thẻ 2 thể loại: không được có "+N" — không còn loại nào để gộp');
  ok(/data-genre="Cổ đại"/.test(h), 'thẻ 2 thể loại: nhãn thứ hai phải là link thật (bấm lọc được)');
}

/* ── 3. bốn thể loại: 2 nhãn + "+2", danh sách còn lại đúng ────────────── */
{
  const h = cardMeta({ slug: 'c', year: 2024, genre: ['Ngôn tình', 'Đô thị', 'HE', 'Sủng'] });
  const n = (h.match(/class="tag"/g) || []).length;
  ok(n === 2, 'thẻ 4 thể loại: hiện tối đa 2 nhãn, thấy ' + n);
  const more = /class="tag more"[^>]*>\+(\d+)/.exec(h);
  ok(!!more, 'thẻ 4 thể loại: phải có "+N"');
  ok(more && more[1] === '2', 'thẻ 4 thể loại: "+N" phải là "còn 2" (4 - 2 nhãn), nhận +' + (more && more[1]));
  ok(/Còn 2 thể loại: HE, Sủng/.test(h),
    'thẻ 4 thể loại: title của "+N" phải liệt kê ĐÚNG các loại bị gộp (HE, Sủng)');
  ok(/href="\/truyen\/c\/#thong-tin"/.test(h), 'thẻ 4 thể loại: "+N" phải dẫn tới bảng Thông tin của chính bộ đó');
}

/* ── 4. không thể loại: chỉ năm, không nhãn rác ───────────────────────── */
{
  const h = cardMeta({ slug: 'd', year: 2025, genre: [] });
  ok(/class="yr">2025</.test(h), 'thẻ không thể loại: năm vẫn phải in');
  ok(!/class="tag/.test(h), 'thẻ không thể loại: không được có nhãn rác');
  const empty = cardMeta({ slug: 'e' });
  ok(empty === '', 'thẻ không có gì (không năm, không thể loại): phải trả chuỗi rỗng, nhận: ' + empty);
}

/* ── 5. thể loại rỗng/toàn khoảng trắng phải bị bỏ, không in nhãn trắng ── */
{
  const h = cardMeta({ slug: 'f', year: 2020, genre: ['', '  ', 'Ngôn tình'] });
  const n = (h.match(/class="tag"/g) || []).length;
  ok(n === 1, 'chuỗi thể loại rỗng phải bị loại bỏ (không in nhãn trống), thấy ' + n + ' nhãn');
}

/* ── 6. trang truyện: phải render chip thật ───────────────────────────── */
{
  const story = fs.readFileSync(path.join(ROOT, 'src', 'cz-story.js'), 'utf8');
  ok(/class=\\"gchip\\"/.test(story) || /class="gchip"/.test(story),
    'trang truyện: hàng Thể loại phải render chip (.gchip) — chữ trần không nói được "bấm để lọc"');
  ok(!/class=\\"glink\\"/.test(story), 'trang truyện: không còn dùng .glink (chữ gạch chân chấm — đã thay bằng chip)');
  ok(/CZ\.genresOf\(n\)/.test(story), 'trang truyện: phải đọc thể loại từ CZ.genresOf (một nguồn duy nhất)');
}

/* ── 7. CSS: nhãn có nền nhẹ, chip chạm được trên máy cảm ứng ─────────── */
{
  const css = fs.readFileSync(path.join(ROOT, 'src', 'cz.css'), 'utf8');
  const rd = fs.readFileSync(path.join(ROOT, 'src', 'cz-reader.css'), 'utf8');
  ok(/\.cardwrap \.meta \.tag \{[^}]*background/.test(css),
    'CSS: nhãn trên thẻ phải có nền nhẹ (nhãn trần chỉ có viền trông như chữ bị đóng khung)');
  ok(/\.cardwrap \.meta \.yr/.test(css), 'CSS: phải có .yr cho năm trong dòng meta');
  ok(/\.info dd \.gchip \{/.test(rd), 'CSS trang truyện: phải có .gchip');
  ok(/@media \(pointer: coarse\) \{ \.info dd \.gchip \{[^}]*min-height/.test(rd),
    'CSS: .gchip phải nới vùng chạm trên máy cảm ứng (WCAG 2.5.8 — .tag từng lọt lưới một lần)');
  /* .tag cao 18px < 24px ⇒ PHẢI có khối nới vùng chạm cho .tag trên máy cảm ứng */
  ok(/@media \(pointer: coarse\)[\s\S]{0,400}\.cardwrap \.meta \.tag \{ position: relative; height: 24px/.test(css),
    'CSS: .tag trên máy cảm ứng phải cao 24px (sàn chạm WCAG 2.5.8)');
}

if (bad) process.exit(1);
console.log('ĐẠT: nhãn thể loại trang chủ gọn (năm trong .yr, tối đa 2 nhãn đều là link, "+N" = phần còn lại đúng danh sách, không dấu "·"), thẻ trống không in nhãn rác, trang truyện render chip .gchip bấm được, CSS có nền nhẹ và đủ sàn chạm trên máy cảm ứng.');

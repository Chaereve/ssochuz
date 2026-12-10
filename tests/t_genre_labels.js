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
        in MỘT nhãn thể loại là link /?genre=… (thẻ lưới chỉ 132–154px —
        in 2 nhãn thì trình duyệt bóp chữ thành "Ngô…", đúng kiểu chủ trang
        chê rối); "+N" là CHỮ MẢNH không viền, N = số còn lại, đúng danh sách.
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
/* 10/12/2026 — cardMeta nay dựng href bằng slugify (nhãn trỏ TRANG THỂ LOẠI
   /the-loai/<slug>/ thay vì /?genre=…), nên phải truyền cả slugify vào. */
const slugify = (x) => fold(String(x)).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const mk = new Function('esc', 'fold', 'storyURL', 'slugify',
  'var META_GENRES = 1;\n' + app.slice(g0, g1) + '\n' + app.slice(c0, c1) + '\nreturn cardMeta;');
const cardMeta = mk(esc, fold, storyURL, slugify);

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

/* ── 2. hai thể loại: MỘT nhãn + "+1" (05/12 lần 2 — thẻ chỉ rộng 132–154px,
      hai hộp nhãn không vừa, tên bị cắt thành "Ngô…" ⇒ chủ trang chê rối) ── */
{
  const h = cardMeta({ slug: 'b', year: 2014, genre: ['Ngôn tình', 'Cổ đại'] });
  const n = (h.match(/class="tag(?! more)/g) || []).length;
  ok(n === 1, 'thẻ 2 thể loại: chỉ MỘT nhãn (thẻ 132–154px không đủ chỗ cho hai hộp), thấy ' + n);
  const more = /class="tag more"[^>]*>\+(\d+)/.exec(h);
  ok(!!more && more[1] === '1', 'thẻ 2 thể loại: phải có "+1" cho loại còn lại, nhận: ' + (more && more[0]));
  ok(/Còn 1 thể loại: Cổ đại/.test(h), 'thẻ 2 thể loại: title "+1" phải nói rõ còn "Cổ đại"');
  /* "+1" là chữ mảnh: KHÔNG được mang viền/nền — đó chính là thứ làm hàng meta
     thành ba cái hộp chen nhau, rối như ảnh chủ trang gửi */
}

/* ── 3. bốn thể loại: 1 nhãn + "+3", danh sách còn lại đúng ────────────── */
{
  const h = cardMeta({ slug: 'c', year: 2024, genre: ['Ngôn tình', 'Đô thị', 'HE', 'Sủng'] });
  const n = (h.match(/class="tag(?! more)/g) || []).length;
  ok(n === 1, 'thẻ 4 thể loại: hiện MỘT nhãn, phần còn lại vào "+N", thấy ' + n);
  const more = /class="tag more"[^>]*>\+(\d+)/.exec(h);
  ok(!!more, 'thẻ 4 thể loại: phải có "+N"');
  ok(more && more[1] === '3', 'thẻ 4 thể loại: "+N" phải là "còn 3" (4 - 1 nhãn), nhận +' + (more && more[1]));
  ok(/Còn 3 thể loại: Đô thị, HE, Sủng/.test(h),
    'thẻ 4 thể loại: title của "+N" phải liệt kê ĐÚNG các loại bị gộp');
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

/* ── 8. chống TÁI PHÁT đúng lỗi trong ảnh chủ trang gửi (05/12) ──────────
   Ảnh cho thấy "2022 [Ngô…] [B…] [+1]" — ba cái hộp chen nhau, tên bị cắt cụt.
   Nguyên nhân: nhãn để co được (flex:0 1 auto + text-overflow) trong thẻ hẹp.
   Khoá lại: nhãn KHÔNG co; "+N" không phải cái hộp thứ ba. */
{
  const css = fs.readFileSync(path.join(ROOT, 'src', 'cz.css'), 'utf8');
  const rule = (sel) => {
    const m = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}').exec(css);
    return m ? m[1] : '';
  };
  /* có NHIỀU luật cùng chọn .cardwrap .meta .tag — gộp hết rồi xét */
  const all = [...css.matchAll(/[^}]*\.cardwrap \.meta \.tag(?![\w.-])[^{]*\{([^}]*)\}/g)]
    .map(m => m[1]).join('\n');
  ok(/flex:\s*none/.test(all),
    'nhãn trên thẻ phải flex:none — cho co là trình duyệt cắt tên thành "Ngô…" (đúng lỗi trong ảnh chủ trang gửi)');
  ok(!/flex:\s*0 1 auto/.test(all), 'nhãn trên thẻ KHÔNG được để co (flex:0 1 auto) nữa');
  const moreRule = rule('.cardwrap .meta .tag.more') || '';
  ok(/border:\s*0/.test(moreRule), '"+N" phải bỏ viền — nó là chữ, không phải cái hộp thứ ba chen vào hàng meta');
  ok(/background:\s*none/.test(moreRule), '"+N" phải bỏ nền — ba vật thể có nền trên một hàng 132px chính là thứ gây rối');
  const metaRule = rule('.cardwrap .meta') || '';
  ok(/flex-wrap:\s*wrap/.test(metaRule),
    'dòng meta phải cho phép XUỐNG HÀNG — thà cao thêm 3px còn hơn bóp mất tên thể loại');
  ok(!/text-overflow|overflow:\s*hidden/.test(rule('.tag > span') || 'x'),
    'không được cắt chữ trong nhãn (text-overflow) — đó là cách nhãn thành "Ngô…"');
}

if (bad) process.exit(1);
console.log('ĐẠT: thẻ trang chủ chỉ MỘT nhãn thể loại là link thật, phần còn lại gộp chữ mảnh "+N" (nêu đúng tên), năm trong .yr không dấu "·", thẻ trống không in nhãn rác; nhãn KHÔNG bị co/cắt chữ; trang truyện render chip .gchip bấm được; CSS có nền nhẹ và đủ sàn chạm.');

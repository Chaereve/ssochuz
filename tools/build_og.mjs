/* ============================================================================
   build_og.mjs · sinh thẻ chia sẻ (OG meta) tĩnh cho từng truyện
   ----------------------------------------------------------------------------
   VÌ SAO LÀM TĨNH: bot Zalo/Facebook/Telegram không chạy JavaScript — chúng chỉ
   đọc HTML thô. Trang truyện là 1 shell chung (title "Truyện") nên bot không
   bao giờ thấy tên/bìa từng bộ. Cách nhẹ nhất mà vẫn chạy được với kiểu deploy
   "upload trực tiếp" (không có Pages Functions): đẻ sẵn 1 file
   /truyen/<slug>/index.html cho mỗi bộ — nội dung Y HỆT truyen.html, chỉ khác
   phần <head> (title, og:*, canonical, JSON-LD Book).

   Chạy:  npm run og        (đọc data/registry.json + truyen.html)
   Xong:  upload lại toàn bộ thư mục truyen/ + file _redirects lên Pages.

   KHI NÀO CHẠY LẠI: sửa tiêu đề/bìa/mô tả trong /admin, thêm/xoá bộ truyện.
   (Thêm/sửa CHƯƠNG thì không cần — người đọc thấy ngay qua KV như cũ, chỉ có
   thẻ OG là ảnh chụp lúc chạy script gần nhất.)

   Script cũng tự viết lại khối luật từng-truyện trong _redirects (giữa hai mốc
   OG-BEGIN / OG-END) và đặt TRƯỚC luật chung /truyen/* — vì Pages ưu tiên luật
   khớp đầu tiên, luật chung mà đứng trước sẽ che mất file tĩnh (xem docs
   "Redirects are always followed, regardless of whether or not an asset
   matches"). Luật chung vẫn giữ lại làm lưới an toàn cho bộ mới chỉ có trên KV.
   ========================================================================== */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmdirSync, unlinkSync, statSync } from 'node:fs';
import { coverKey, mirrorPath } from '../src/shared/cover-mirror.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://ssochuz.pages.dev';   // domain chính — og:url/canonical luôn trỏ về đây

/* thoát chuỗi cho thuộc tính HTML lẫn nội dung <title> */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
/* cắt mô tả cho gọn thẻ (Zalo/FB chỉ hiện ~2 dòng) — cắt ở ranh giới từ */
function short(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n).replace(/\s+\S*$/, '');
  return (cut || s.slice(0, n)) + '…';
}
/* thể loại của một bộ: registry lưu mảng; bản cũ/chuỗi "A, B" vẫn nhận — cùng
   quy tắc hiển thị với CZ.genresOf ở cz-app.js (bỏ trống, bỏ trùng, giữ thứ tự) */
function genresOf(n) {
  const raw = n && n.genre;
  const arr = Array.isArray(raw) ? raw : (raw ? String(raw).split(',') : []);
  const out = [];
  for (let g of arr) {
    g = String(g == null ? '' : g).replace(/\s+/g, ' ').trim();
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}
/* khoá thể loại không dấu — đúng CZ.fold của cz-app.js: “Học đường” và “học
   đường” là một thể loại ở trang chủ nên ở đây cũng phải gộp làm một */
function foldVi(x) {
  return String(x == null ? '' : x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}
/* ============================================================================
   BÌA TRONG og:image — BẢN SAO TĨNH TRƯỚC, link gốc sau (04/12/2026)
   ----------------------------------------------------------------------------
   Bản cũ đưa link gốc của registry vào og:image. Với 6 bộ còn bìa ở Supabase,
   nghĩa là MỖI lần thẻ được chia sẻ (Zalo/FB/Telegram tải lại, bot crawl lại),
   bot tải nguyên ảnh từ Supabase ⇒ cộng vào đúng 5 GB egress đã vượt 179%.
   Trình duyệt thì đã được cứu từ trước (coverSrc → mirrorPath), nhưng bot KHÔNG
   chạy JS — nó chỉ thấy HTML này. Nay thẻ trỏ tệp tĩnh /assets/covers/… trên
   Pages: băng thông $0, không có trần, và ảnh không chết khi Supabase trả 402.
   Chỉ đổi khi tệp tĩnh THẬT SỰ tồn tại (symlink tới bộ khác, tệp bị xoá…) —
   thà trỏ link gốc còn sống hơn trỏ tệp 404. */
function staticCover(u) {
  const p = mirrorPath(u, COVER_KEYS);
  return p && isRealFile(p) ? p : '';
}
/* Tệp phải là TỆP THẬT có byte, không phải symlink. Vì sao chặt thế: bản sao lưu
   bìa ghi tệp bằng tên băm URL, và với 2 trường cùng một ảnh (thumb = slide) thì
   tên trùng — nếu ai đó để symlink, Pages có thể không phục vụ đúng, trong khi
   og:image là thứ KHÔNG kiểm lại được sau khi bot đã cache: thà trỏ link gốc. */
function isRealFile(p) {
  try {
    const st = statSync(path.join(ROOT, p.replace(/^\//, '')));
    return st.isFile() && st.size > 0;
  } catch (e) { return false; }
}
function absImg(u) {
  u = String(u || '').trim();
  const st = staticCover(u);
  if (st) return SITE + st;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('/')) return SITE + u;
  return SITE + '/ssochuz.png';
}

/* Danh sách khoá bìa đã sao lưu — cùng tệp mà cz-app.js dùng (COVER_KEYS), nên
   thẻ chia sẻ và trang không bao giờ chỉ vào hai bản khác nhau. */
const manifestPath = path.join(ROOT, 'src', 'shared', 'covers-manifest.json');
const COVER_KEYS = existsSync(manifestPath)
  ? (JSON.parse(readFileSync(manifestPath, 'utf8')).keys || [])
  : [];
/* Không có manifest thì vẫn chạy được (rơi về link gốc) nhưng PHẢI kêu to:
   chạy trên một cây thư mục rút gọn (tools/pull_from_kv.py trong bản kiểm thử)
   là bình thường; im lặng quay lại link gốc trên repo thật mới là chỗ rò egress.
   Bài `tests/t_og_cover_static.mjs` và `tools/check_og.mjs` chặn đúng ca repo
   thật thiếu manifest. */
if (!COVER_KEYS.length) {
  console.warn('build_og: CHƯA có src/shared/covers-manifest.json ⇒ thẻ chia sẻ dùng link ảnh GỐC '
    + '(có thể tải từ Supabase). Chạy `node tools/mirror_covers.mjs` hoặc workflow “Sao lưu bìa về repo”.');
}

const reg = JSON.parse(readFileSync(path.join(ROOT, 'data', 'registry.json'), 'utf8'));
if (!reg || !Array.isArray(reg.lib)) throw new Error('data/registry.json thiếu lib hợp lệ');
const lib = reg.lib;

const shell = readFileSync(path.join(ROOT, 'truyen.html'), 'utf8');
const TITLE_OLD = '<title>Truyện · ssochuz library</title>';
const DESC_RE = /<meta name="description" content="[^"]*">/;
if (!shell.includes(TITLE_OLD)) throw new Error('truyen.html đổi dòng <title> — cập nhật TITLE_OLD trong script');
if (!DESC_RE.test(shell)) throw new Error('truyen.html đổi thẻ description — cập nhật DESC_RE trong script');

let made = 0;
const slugs = [];
for (const n of lib) {
  const slug = String((n && n.slug) || '').trim();
  if (!slug || /[./\\]/.test(slug)) { console.log('  bỏ qua slug lạ: ' + JSON.stringify(slug)); continue; }
  const title = String(n.title || slug).trim();
  const desc = short(n.syn || '', 200) || ('Đọc truyện ' + title + ' trên ssochuz library.');
  const img = absImg(n.thumb || n.slide);
  const url = SITE + '/truyen/' + slug + '/';
  const author = String(n.author || '').trim();
  const ld = { '@context': 'https://schema.org', '@type': 'Book', name: title, inLanguage: 'vi', url, image: img, description: desc };
  if (author) ld.author = { '@type': 'Person', name: author };
  const genres = genresOf(n);                       /* schema.org Book.genre */
  if (genres.length) ld.genre = genres;
  /* JSON-LD nằm trong <script>: thoát < để mô tả có "</script>" cũng không phá trang */
  const ldJson = JSON.stringify(ld).replace(/</g, '\\u003c');

  const head =
    '<title>' + esc(title) + ' · ssochuz library</title>\n' +
    '<meta name="description" content="' + esc(desc) + '">\n' +
    '<link rel="canonical" href="' + esc(url) + '">\n' +
    '<meta property="og:type" content="book">\n' +
    '<meta property="og:site_name" content="ssochuz library">\n' +
    '<meta property="og:locale" content="vi_VN">\n' +
    '<meta property="og:title" content="' + esc(title) + '">\n' +
    '<meta property="og:description" content="' + esc(desc) + '">\n' +
    '<meta property="og:image" content="' + esc(img) + '">\n' +
    '<meta property="og:url" content="' + esc(url) + '">\n' +
    (author ? '<meta property="book:author" content="' + esc(author) + '">\n' : '') +
    '<meta name="twitter:card" content="summary_large_image">\n' +
    '<meta name="twitter:title" content="' + esc(title) + '">\n' +
    '<meta name="twitter:description" content="' + esc(desc) + '">\n' +
    '<meta name="twitter:image" content="' + esc(img) + '">\n' +
    '<script type="application/ld+json">' + ldJson + '</' + 'script>';

  const out = shell.replace(TITLE_OLD, '<title>' + esc(title) + ' · ssochuz library</title>')
    .replace(DESC_RE, () => head.replace('<title>' + esc(title) + ' · ssochuz library</title>\n', ''));
  const dir = path.join(ROOT, 'truyen', slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'index.html'), out);
  made++;
  slugs.push(slug);
}

/* --- /the-loai/ (§42): in sẵn danh sách thể loại vào khối GENRES:START/END -------
   Trang này JS vẽ lại từ registry, nhưng máy tìm / trình duyệt không chạy JS chỉ
   đọc được HTML tĩnh ⇒ khối này phải khớp registry HIỆN TẠI (chạy npm run og sau
   mỗi lần sửa thể loại). Markup y hệt cz-genres.js (card(g, true) nhưng bìa là khối
   .gnoimg) để lúc JS thay thế không nhảy bố cục. Gom theo khoá foldVi, nhiều bộ
   xếp trước rồi theo tên; dòng phụ #gSub cũng được in lại cho khớp. */
{
  const gp = path.join(ROOT, 'the-loai', 'index.html');
  const GS = '<!--GENRES:START-->', GE = '<!--GENRES:END-->';
  let g = readFileSync(gp, 'utf8');
  if (!g.includes(GS) || !g.includes(GE)) throw new Error('the-loai/index.html mất mốc GENRES:START/END — không biết in danh sách vào đâu');
  const map = new Map();
  for (const n of lib) {
    const u = String((n && n.updated) || '');
    for (const name of genresOf(n)) {
      const k = foldVi(name);
      if (!map.has(k)) map.set(k, { name, c: 0, newest: { u: '', t: '' } });
      const G = map.get(k);
      G.c++;
      if (u >= G.newest.u) G.newest = { u, t: String(n.title || '') };
    }
  }
  const gs = [...map.values()].sort((a, b) => (b.c - a.c) || a.name.localeCompare(b.name, 'vi'));
  const items = gs.map(G => '    <li><a class="gcard" href="/?genre=' + encodeURIComponent(G.name) + '" title="Xem ' + G.c + ' truyện thể loại ' + esc(G.name) + '">' +
    '<span class="gth" aria-hidden="true"><span class="gnoimg"></span></span>' +
    '<span class="gbody"><b>' + esc(G.name) + '</b><span class="gmeta"><span class="n">' + G.c + '</span> bộ' +
    (G.newest.t ? '<span class="sep" aria-hidden="true">·</span>mới nhất ' + esc(G.newest.t) : '') + '</span></span></a></li>').join('\n');
  const block = items || '    <li class="gempty">Chưa bộ nào được phân loại. Thể loại được nhập trong trang quản trị — quay lại sau nhé.</li>';
  const sub = gs.length
    ? gs.length + ' thể loại · ' + lib.length + ' bộ truyện — bấm vào thể loại để xem danh sách'
    : 'Chưa có thể loại nào được phân loại';
  const next = (g.slice(0, g.indexOf(GS) + GS.length) + '\n' + block + '\n' + g.slice(g.indexOf(GE)))
    .replace(/(<p class="sub" id="gSub"[^>]*>)[^<]*(<\/p>)/, (_, a, b) => a + sub + b);
  if (next !== g) { writeFileSync(gp, next); console.log('  the-loai/index.html: ' + (gs.length ? gs.length + ' thể loại in sẵn' : 'chưa có thể loại — in dòng trống')); }
}

/* --- viết lại khối luật từng-truyện trong _redirects (giữa 2 mốc) ---
   CHỈ 2 luật TĨNH cho mỗi bộ (/truyen/<slug> và /truyen/<slug>/). KHÔNG sinh
   luật splat (/truyen/<slug>/*) nữa: Pages chỉ áp đúng một số luật động đầu
   tệp (có dấu *) — tệp cũ có 71 luật động nên từ khoảng luật 20–30 trở đi bị
   BỎ IM LẶNG, khiến link chương /truyen/<slug>/chuong-N/ của phần lớn bộ
   truyện rơi vào 404 ("một số bộ truyện bị lỗi link", 17/09/2026). Chapter
   URL nay do MỘT luật splat chung duy nhất ở CUỐI tệp hứng hết:
   /truyen/* → trang truyện. Hai luật tĩnh dưới đây có nhiệm vụ giữ trang
   từng bộ (trả index.html có thẻ OG) đứng TRƯỚC luật chung đó. */
const BEG = '# -- OG-BEGIN: luật từng truyện do tools/build_og.mjs tự sinh (đừng sửa tay) --';
const END = '# -- OG-END --';
const rules = slugs.map((s) =>
  '/truyen/' + s + '   /truyen/' + s + '/   200\n' +
  '/truyen/' + s + '/  /truyen/' + s + '/   200').join('\n');
const block = BEG + '\n' + rules + '\n' + END;
const rdPath = path.join(ROOT, '_redirects');
let rd = readFileSync(rdPath, 'utf8');
if (rd.includes(BEG) && rd.includes(END)) {
  rd = rd.replace(new RegExp(BEG.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), () => block);
} else {
  const anchor = '/truyen/*      /truyen   200';
  if (!rd.includes(anchor)) throw new Error('_redirects thiếu luật chung /truyen/* — không biết chèn khối OG vào đâu');
  rd = rd.replace(anchor, () => block + '\n' + anchor);
}
writeFileSync(rdPath, rd);

/* Registry có thể bỏ một bộ khi xoá/ẩn. Chỉ dọn index do script sinh;
   giữ nguyên file khác (kể cả trong thư mục chứa index cũ). */
const storyDir = path.join(ROOT, 'truyen');
const current = new Set(slugs);
if (existsSync(storyDir)) {
  for (const entry of readdirSync(storyDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || current.has(entry.name)) continue;
    const dir = path.join(storyDir, entry.name);
    const index = path.join(dir, 'index.html');
    if (!existsSync(index)) continue;
    const html = readFileSync(index, 'utf8');
    if (!html.includes('<meta property="og:type" content="book">') ||
        !html.includes('<link rel="canonical" href="' + esc(SITE + '/truyen/' + entry.name + '/') + '">')) continue;
    unlinkSync(index);
    if (!readdirSync(dir).length) rmdirSync(dir);
  }
}

console.log('OG tĩnh: đã sinh ' + made + ' file truyen/<slug>/index.html + ' + (slugs.length * 2) + ' luật tĩnh trong _redirects.');
console.log('Luật chương (splat) KHÔNG sinh theo từng bộ nữa — xem luật chung /truyen/* ở cuối _redirects.');
console.log('Nhớ upload lại thư mục truyen/ và file _redirects lên Pages.');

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
/* slug địa chỉ của một thể loại — CHÉP ĐÚNG CZ.slugify của cz-app.js (cùng công
   thức với /tac-gia/ và /couple/): chữ thường, bỏ dấu, đ→d, mọi cụm không phải
   chữ/số thành một dấu '-'. Đây là địa chỉ /the-loai/<slug>/ nên hai bên lệch
   nhau là link chết — sửa công thức thì sửa CẢ HAI chỗ, tests/t_genres.js canh. */
function slugify(x) {
  return String(x == null ? '' : x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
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

/* --- /the-loai/ (1.26.2, 09/12/2026) — HÀM, gọi ở trên ---------------
   Tách thành hàm vì phải chạy TRƯỚC khối sinh luật _redirects: khối đó
   chèn luật thể loại ngay trước anchor `/truyen/*`, tức TRƯỚC khi ta biết
   danh sách slug. Gọi sớm cũng giữ đúng thứ tự in log của công cụ.
   ------------------------------------------------------------------------ */
function buildGenres() {

  const shellP = path.join(ROOT, 'tools', 'the-loai-shell.html');
  if (!existsSync(shellP)) throw new Error('thiếu tools/the-loai-shell.html — không có khuôn để sinh trang thể loại');
  const shellG = readFileSync(shellP, 'utf8');
  const GS = '<!--GENRES:START-->', GE = '<!--GENRES:END-->';
  if (!shellG.includes(GS) || !shellG.includes(GE)) throw new Error('tools/the-loai-shell.html mất mốc GENRES:START/END — không biết in danh sách vào đâu');

  const map = new Map();
  for (const n of lib) {
    const u = String((n && n.updated) || '');
    for (const name of genresOf(n)) {
      const k = foldVi(name);
      if (!map.has(k)) map.set(k, { name, slug: slugify(name), c: 0, newest: { u: '', t: '' }, rows: [] });
      const G = map.get(k);
      G.c++;
      G.rows.push(n);
      if (u >= G.newest.u) G.newest = { u, t: String(n.title || '') };
    }
  }
  const gs = [...map.values()].sort((a, b) => (b.c - a.c) || a.name.localeCompare(b.name, 'vi'));

  /* ---- 1+2. vỏ mục lục + khối thể loại in sẵn ---- */
  /* Ô mục lục in sẵn trong HTML phải GIỐNG ô cz-genres.js vẽ lại (11/12/2026):
     cùng class tông .gh-<i % 12>, cùng thứ tự DOM (số bộ trước, tên sau) và cùng
     chữ — nếu lệch, trang sẽ “nhảy” một nhịp ngay khi JS vẽ đè. */
  const items = gs.map((G, i) => '      <li class="gh-' + (i % 12) + '"><a class="gtile" href="/the-loai/' + esc(G.slug) + '/" title="Xem ' + G.c + ' truyện thể loại ' + esc(G.name) + '">' +
    '<span class="n" aria-hidden="true">' + G.c + '</span>' +
    '<b>' + esc(G.name) + '</b>' +
    '<span class="c">' + G.c + ' bộ</span></a></li>').join('\n');
  const block = items || '      <li class="gempty">Chưa bộ nào được phân loại. Thể loại được nhập trong trang quản trị — quay lại sau nhé.</li>';
  /* dòng phụ đếm trên SỐ BỘ CÓ thể loại, không phải toàn thư viện: 80 bộ mà chỉ
     14 bộ được phân loại thì “80 bộ truyện” là nói sai */
  const coLoai = lib.filter((n) => genresOf(n).length).length;
  const subIx = gs.length
    ? gs.length + ' thể loại · ' + coLoai + ' bộ truyện — bấm vào thể loại để xem danh sách'
    : 'Chưa có thể loại nào được phân loại';
  const indexHTML = shellG
    .replace(/(<!--GENRES:START-->)\n[\s\S]*?\n(\s*<!--GENRES:END-->)/, (_, a, b) => a + '\n' + block + '\n' + b)
    .replace(/(<p class="sub" id="gSub"[^>]*>)[^<]*(<\/p>)/, (_, a, b) => a + subIx + b)
    .replace(/__TITLE__/g, () => esc('Thể loại · ssochuz library'))
    .replace(/__DESC__/g, () => esc('Mọi thể loại truyện trên ssochuz library kèm số bộ — mỗi thể loại một trang riêng: danh sách truyện, lọc theo tình trạng và năm ra mắt.'))
    .replace(/__CANONICAL__/g, () => esc(SITE + '/the-loai/'));
  /* Vỏ mục lục ghi ở HAI chỗ: địa chỉ thật `/the-loai/` và tệp GỐC
     `the-loai-thu-muc.html` — đích của luật splat `/the-loai/*`.
     ĐÍCH PHẢI LÀ TỆP Ở GỐC, ĐỊA CHỈ SẠCH, NGOÀI TIỀN TỐ `/the-loai/` — đúng khuôn
     `/truyen/* → /truyen`.
     10/12/2026: bản 1.26.2 trỏ vào THƯ MỤC `/the-loai/thu-muc`. Thư mục đó nằm
     DƯỚI chính tiền tố `/the-loai/` nên lại khớp đúng luật splat ⇒ Pages lặp vô
     hạn ⇒ **500 / ERR_TOO_MANY_REDIRECTS cho MỌI địa chỉ /the-loai/…, kể cả
     /the-loai/** (chủ trang gặp thật). Ba kiểu đích PHẢI tránh:
       · dưới tiền tố của chính luật (`/the-loai/...`) → lặp vô hạn;
       · `/the-loai` → 301 sang `/the-loai/` → khớp lại splat;
       · đuôi `.html` → Pages tự 308 bỏ đuôi → khớp lại splat. */
  writeFileSync(path.join(ROOT, 'the-loai', 'index.html'), indexHTML);
  const shellFile = path.join(ROOT, 'the-loai-thu-muc.html');
  const shellOut = indexHTML.replace(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + esc(SITE + '/the-loai/') + '">');
  /* 15/12/2026 — HAI TỆP PHẢI LUÔN LÀ HAI BẢN CỦA CÙNG MỘT LẦN SINH.
     Lỗi thật ngoài production: `/the-loai/` báo “23 thể loại · 56 bộ” còn
     `/the-loai/thu-muc/` báo “28 thể loại · 80 bộ”. Nguyên nhân: bản cũ chỉ ghi
     tệp thứ hai KHI NỘI DUNG KHÁC, nên một lần chạy dở (hoặc một lần chạy mà
     registry đổi giữa hai bước) để lại cặp tệp lệch, và nó lệch mãi cho tới khi
     ai đó tình cờ sửa tiếp. Nay GHI CẢ HAI mỗi lần chạy — diff chỉ hiện ở tệp
     thật sự đổi (git so nội dung, không so thời điểm), còn cặp tệp thì không
     thể lệch nhau được nữa. */
  writeFileSync(shellFile, shellOut);
  console.log('  the-loai/index.html: ' + (gs.length ? gs.length + ' thể loại in sẵn' : 'chưa có thể loại — in dòng trống'));

  /* ---- 3. một tệp cho mỗi thể loại (chỉ để máy tìm đọc; JS vẫn vẽ lưới) ---- */
  const dirG = path.join(ROOT, 'the-loai');
  const wantDir = new Set();
  let madeG = 0;
  for (const G of gs) {
    if (!G.slug) { console.log('  bỏ qua thể loại không có slug đọc được: ' + JSON.stringify(G.name)); continue; }
    wantDir.add(G.slug);
    /* danh sách truyện in sẵn: mới cập nhật trước, tối đa 60 dòng — để máy tìm
       và người tắt JS vẫn có nội dung thật, KHÔNG phải bản thay thế lưới */
    const rows = G.rows.slice()
      .sort((a, b) => String((b && b.updated) || '').localeCompare(String((a && a.updated) || '')))
      .slice(0, 60);
    const listHTML = '<ul class="gstat">' + rows.map((n) => {
      const sl = String((n && n.slug) || '');
      const t = String((n && n.title) || sl);
      return '<li><a href="/truyen/' + esc(sl) + '/">' + esc(t) + '</a>' +
        (n && n.author ? ' — ' + esc(String(n.author)) : '') + '</li>';
    }).join('') + '</ul>';
    const title = String(G.name);
    const desc = short(G.c + ' bộ truyện thể loại ' + title + ' trên ssochuz library'
      + (G.newest.t ? ' — mới nhất: ' + G.newest.t : '') + '. Danh sách đầy đủ, lọc theo tình trạng và năm ra mắt.', 200);
    const ld = {
      '@context': 'https://schema.org', '@type': 'CollectionPage',
      name: title + ' · Thể loại', inLanguage: 'vi',
      url: SITE + '/the-loai/' + G.slug + '/',
      description: desc,
      mainEntity: {
        '@type': 'ItemList', numberOfItems: G.c,
        itemListElement: rows.slice(0, 20).map((n, i) => ({
          '@type': 'ListItem', position: i + 1,
          url: SITE + '/truyen/' + String((n && n.slug) || '') + '/',
          name: String((n && n.title) || ''),
        })),
      },
    };
    /* ?v= của css/js: dùng đúng mốc mà vỏ mục lục đang mang (vỏ là nguồn sự thật
       duy nhất — tools/build_site.mjs không sửa dấu ?v=, mọi trang phải tự mang
       cùng mốc, xem tests/t_sw_precache.js) */
    const verOf = (re, def) => (re.exec(indexHTML) || [, def])[1];
    const vCss = verOf(/href="\/cz\.css\?v=([^"]+)"/, '20261211g1');
    const vApp = verOf(/src="\/cz-app\.js\?v=([^"]+)"/, '20261211g1');
    const vGen = verOf(/src="\/cz-genres\.js\?v=([^"]+)"/, '20261211g1');
    const out = shellG
      .replace(/\/cz\.css\?v=[^"]+/, () => '/cz.css?v=' + vCss)
      .replace(/\/cz-app\.js\?v=[^"]+/, () => '/cz-app.js?v=' + vApp)
      .replace(/\/cz-genres\.js\?v=[^"]+/, () => '/cz-genres.js?v=' + vGen)
      .replace(/__TITLE__/g, () => esc(title + ' · Thể loại · ssochuz library'))
      .replace(/__DESC__/g, () => esc(desc))
      .replace(/__CANONICAL__/g, () => esc(SITE + '/the-loai/' + G.slug + '/'))
      /* 10/12/2026 — trang MỘT thể loại KHÔNG còn mang khối mục lục nữa.
         Bản trước để nó lại với `hidden`: mắt người không thấy, nhưng BOT/trình
         đọc màn hình vẫn đọc nguyên câu “Chưa bộ nào được phân loại. Thể loại
         được nhập trong trang quản trị…” ngay dưới tiêu đề “55 bộ truyện”.
         Chủ trang thấy đúng câu đó khi kiểm trang và tưởng trang hỏng. Khối
         mục lục chỉ có nghĩa ở `/the-loai/`; ở đây bỏ hẳn markup, còn
         cz-genres.js vẫn chịu được cả hai kiểu (có/không có #gIndexWrap). */
      .replace(/<!-- ---------- lớp 1: MỤC LỤC ---------- -->\s*<div id="gIndexWrap"[^>]*>[\s\S]*?<\/div>\s*(?=<!-- ---------- lớp 2)/, '')
      .replace('id="gOneWrap" hidden>', 'id="gOneWrap">')
      .replace('<h1 id="gTitle">Thể loại</h1>', '<h1 id="gTitle">' + esc(title) + '</h1>')
      .replace('<b id="gCrumb">Thể loại</b>', '<b id="gCrumb">' + esc(title) + '</b>')
      .replace('id="gSub" aria-live="polite" aria-atomic="true">Đang tải thư viện…', 'id="gSub" aria-live="polite" aria-atomic="true">' + G.c + ' bộ truyện')
      .replace(/(<div class="grid gbg" id="ppGrid">(?:<!--SKEL:START-->[\s\S]*?<!--SKEL:END-->)?<\/div>)/, (m) => listHTML.replace('class="gstat"', 'class="gstat" aria-label="Danh sách truyện in sẵn"') + m)
      /* JSON-LD nằm trong <script>: thoát < để tên truyện có "</script>" không phá trang */
      .replace('</head>', '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '</' + 'script>\n</head>');
    const dir = path.join(dirG, G.slug);
    mkdirSync(dir, { recursive: true });
    const f = path.join(dir, 'index.html');
    if (!existsSync(f) || readFileSync(f, 'utf8') !== out) writeFileSync(f, out);
    madeG++;
  }
  /* dọn thư mục của thể loại đã biến mất (đổi cách viết, xoá thể loại): giữ lại
     là đẻ ra một trang 200 rỗng mà Google đã index */
  let goneG = 0;
  if (existsSync(dirG)) {
    for (const name of readdirSync(dirG)) {
      const full = path.join(dirG, name);
      if (name === 'index.html' || wantDir.has(name)) continue;
      try {
        if (!statSync(full).isDirectory()) continue;
        unlinkSync(path.join(full, 'index.html'));
        rmdirSync(full);
        goneG++;
      } catch (e) { /* thư mục còn tệp lạ: để nguyên, không xoá bừa */ }
    }
  }
  if (madeG || goneG) console.log('  the-loai/: ' + madeG + ' trang thể loại' + (goneG ? ', xoá ' + goneG + ' thư mục cũ' : ''));
  /* slug của MỌI thể loại — dùng cho khối luật ranh giới `<the-loai>/<slug>')` */
  return gs.map((G) => G.slug).filter(Boolean);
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
/* Thể loại: sinh vỏ mục lục + một tệp cho mỗi thể loại, và lấy danh sách slug
   cho khối luật `(the-loai/<slug>)` ngay dưới. Phải chạy TRƯỚC khối luật vì luật
   chèn ngay trên anchor /truyen/*. */
const GENRE_SLUGS = buildGenres();

const BEG = '# -- OG-BEGIN: luật từng truyện do tools/build_og.mjs tự sinh (đừng sửa tay) --';
const END = '# -- OG-END --';
const rules = slugs.map((s) =>
  '/truyen/' + s + '   /truyen/' + s + '/   200\n' +
  '/truyen/' + s + '/  /truyen/' + s + '/   200').join('\n');
/* 09/12/2026 (1.26.2) — LUẬT CHO TỪNG THỂ LOẠI, cùng logic với từng bộ truyện:
   `/the-loai/<slug>/` là một THƯ MỤC có index.html thật (sinh ở buildGenres) mà
   lại trùng hình dạng với luật splat `/the-loai/*` ở cuối tệp. Pages áp luật khớp
   ĐẦU TIÊN, nên nếu splat đứng trước thì mọi thể loại bị đá sang vỏ dự phòng và
   trang có SEO (title/canonical/JSON-LD riêng) không bao giờ được phục vụ. Đây
   đúng là cái bẫy đã làm chết link chương /truyen/<slug>/chuong-N/ hồi 17/09.
   Vì vậy: 2 luật tĩnh cho mỗi thể loại, đặt TRONG khối OG (trước splat), và
   KHÔNG sinh luật splat riêng cho thể loại. Số luật tĩnh tăng 2/thể loại — chấp
   nhận được (luật TĨNH không bị Pages bỏ như luật động). */
const gRules = GENRE_SLUGS.map((s) =>
  '/the-loai/' + s + '   /the-loai/' + s + '/   200\n' +
  '/the-loai/' + s + '/  /the-loai/' + s + '/   200').join('\n');
const block = BEG + '\n' + gRules + (gRules ? '\n' : '') + rules + '\n' + END;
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

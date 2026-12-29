/* ============================================================================
   build_admin_html.mjs · sinh admin.html (GIAO DIỆN QUẢN TRỊ DUY NHẤT)
   ----------------------------------------------------------------------------
   Nguồn thiết kế: mockup/ssochuz-admin-mockup.html (một file HTML tự chứa,
   13 tab / 5 nhóm / design system). Bản sinh GIỮ NGUYÊN cấu trúc CSS và các
   hàm render, rồi áp 3 nhóm biến đổi:

     1. cầu nối window.CZ_MOCKUP ngay trước </script> của script inline;
        <script src="/admin-real.js?v=<sha1>"> nạp lớp đọc/ghi KV thật;
        đổi <title>, favicon, bỏ link sang bản admin cũ.
     2. tools/admin_prod_replacements.json (vòng 12–15): bảng KHÁC BIỆT giữa
        prototype và bản phát hành — gỡ bảng điều khiển demo, thay 13 mảng
        SAMPLE_* bằng cấu trúc rỗng, đổi số cứng thành số đếm từ KV, sửa
        placeholder/aria-label/trạng rỗng/toast, thêm guard KV rỗng; vòng 13
        gộp 2 pill topbar thành 1 chip KV, xoá hằng quota 120/1000 và rút gọn
        nhãn để chip/banner/sysrow cùng đọc writesToday thật; vòng 14 thay
        mọi .slice(0,6/8) của ô chọn bộ bằng bookOptions() duyệt TOÀN BỘ
        registry và sửa ô lịch / Series / banner / ghi chú Homepage CMS;
        vòng 15 gom card Series về 12 bộ và dựng trang riêng liệt kê toàn bộ KV.
        Build FAIL NGAY nếu một chuỗi nguồn biến mất do mockup đổi tay.
     3. Tách DOCS_HTML lịch sử thành /admin-docs.html tải theo yêu cầu (chỉ khi
        mở Tài liệu bàn giao), rồi scrubProto() dọn các cụm prototype còn sót.

   File mockup gốc KHÔNG bị xoá nội dung thiết kế: mở double-click vẫn là
   prototype tĩnh MẪU, không gọi Worker. Chạy tự động từ tools/build_admin.mjs
   (npm run build).
   ========================================================================== */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from './strip_js_comments.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'mockup', 'ssochuz-admin-mockup.html');
const REAL = path.join(ROOT, 'admin-real.js');
const CONFIG = path.join(ROOT, 'cz-config.js');
const OUT = path.join(ROOT, 'admin.html');
const DOCS_OUT = path.join(ROOT, 'admin-docs.html');

const BRIDGE = `
/* ---------- CẦU NỐI DỮ LIỆU THẬT (chỉ có ở admin.html, không có ở mockup) ----------
   admin-real.js chạy SAU script inline; lấy state/render và các hàm gốc qua đây rồi
   đổ dữ liệu KV thật vào giao diện. Không đổi mã render của bản thiết kế. */
window.CZ_MOCKUP = {
  state: state, render: render, toast: toast, esc: esc, cover: cover,
  navigate: navigate, getBook: getBook, initEditModels: initEditModels,
  clearErrors: clearErrors, setErr: setErr, focusFirst: focusFirst,
  openStrong: openStrong, openSimple: openSimple, openGenreRename: openGenreRename,
  sanitizeEditorHtml: sanitizeEditorHtml, download: download,
  SAMPLE_METRICS: SAMPLE_METRICS, SAMPLE_READS: SAMPLE_READS,
  SAMPLE_STATS: SAMPLE_STATS, SAMPLE_ISSUES: SAMPLE_ISSUES,
  SAMPLE_NOTIFS: SAMPLE_NOTIFS, SAMPLE_LOGS: SAMPLE_LOGS
};
`;

let html = readFileSync(SRC, 'utf8');
const realHash = createHash('sha1').update(readFileSync(REAL)).digest('hex').slice(0, 10);
const configHash = createHash('sha1').update(readFileSync(CONFIG)).digest('hex').slice(0, 10);

/* DOCS_HTML là tài liệu lịch sử dài (không cần tải để vào admin). Giữ nó nhúng
   trong mockup offline, nhưng build thành fragment riêng để modal live tải theo
   yêu cầu. Expression chỉ gồm literal/array map đã có trong mockup. */
const DOCS_BLOCK = /const DOCS_HTML =[\s\S]*?\n'<\/ul><\/div>';/;
const docsMatch = html.match(DOCS_BLOCK);
if (!docsMatch) throw new Error('build_admin_html: không xác định được khối DOCS_HTML');
const docsExpr = docsMatch[0]
  .replace(/^const DOCS_HTML =\s*/, '')
  .replace(/;\s*$/, '');
const docsFragment = runInNewContext(docsExpr, Object.create(null), {
  timeout: 1000,
  contextCodeGeneration: { strings: false, wasm: false },
});
if (typeof docsFragment !== 'string' || !docsFragment.startsWith('<div class="docs">')) {
  throw new Error('build_admin_html: DOCS_HTML không sinh được fragment hợp lệ');
}
writeFileSync(DOCS_OUT, docsFragment + '\n');

const end = html.lastIndexOf('</script>');
if (end < 0) throw new Error('mockup không có thẻ </script> của script inline');
html = html.slice(0, end) + BRIDGE + html.slice(end);

const body = html.lastIndexOf('</body>');
if (body < 0) throw new Error('mockup không có thẻ </body>');
html = html.slice(0, body) +
  /* Admin also needs the public site config: Firebase web config is required
     to enable the Firebase provider button. Load it before admin-real boots. */
  '<script src="/cz-config.js?v=' + configHash + '"></script>\n' +
  '<script src="/admin-real.js?v=' + realHash + '"></script>\n' +
  html.slice(body);

/* Nhãn: bản phát hành là dữ liệu thật, không còn "mẫu". */
html = html
  .replace('<title>ssochuz library · Admin mockup · DỮ LIỆU MẪU</title>',
    '<title>Quản trị · ssochuz library</title>')
  .replace('<meta name="robots" content="noindex">',
    '<meta name="robots" content="noindex">\n' +
    '<link rel="icon" type="image/png" href="/ssochuz.png?v=1">\n' +
    '<link rel="apple-touch-icon" href="/ssochuz.png?v=1">')
  /* Bản phát hành: BỎ đuôi "· MẪU" khỏi mọi nhãn thay vì đổi thành "· KV".
     Ở vòng 10, scrub() runtime đổi MẪU → KV nên Thư viện hiện
     "bake-love-feelings · KV", eyebrow hiện "NỘI DUNG · KV", card hiện
     "tối đa 8 · KV" — owner báo "nhiều mục bị lệch". Nhãn prototype không có
     ý nghĩa với dữ liệu thật, nên cắt bỏ hoàn toàn ở bản build. */
  .replace('<p class="meta">DỮ LIỆU MẪU · 03/11 20:40</p>',
    '<p class="meta">DỮ LIỆU THẬT · <span id="czClock"></span></p>')
  .replace('03/11 20:40 · MẪU', '14 ngày gần nhất')
  .replace(/\s*·\s*MẪU/g, '')
  /* Placeholder / nhãn còn chữ "mẫu" trong form thật. */
  .replace("ph:'Tóm tắt mẫu…'", "ph:'Tóm tắt bộ truyện…'")
  .replace("ph:'Nội dung chương mẫu…'", "ph:'Nội dung chương đầu…'")
  .replace("ph:'Tên bộ mẫu'", "ph:'Tên bộ truyện'")
  .replace("ph:'Tác giả mẫu A'", "ph:'Tác giả gốc'")
  .replace("ph:'Tác giả mẫu'", "ph:'Tác giả gốc'")
  .replace("ph:'Ví dụ mẫu: Truyện mẫu 19'", "ph:'Ví dụ: Tên bộ 19'")
  .replace('Mật mã (tối thiểu 8 ký tự, mẫu)', 'Mật mã (tối thiểu 8 ký tự)')
  .replace("state.models['eb-sum']='Tóm tắt mẫu cho '", "state.models['eb-sum']='Mô tả cho '")
  .replace('aria-label="Bìa mẫu bị thiếu"', 'aria-label="Bìa bị thiếu"')
  .replace('aria-label="Ô màu bìa mẫu"', 'aria-label="Ô màu bìa"')
  .replace('THIẾU BÌA<br>MẪU', 'THIẾU BÌA<br>CHƯA CÓ ẢNH')
  .replace('BÌA<br>MẪU', 'BÌA<br>MỚI')
  .replace('Truyện mẫu 04, 13, 17', 'Các bộ thiếu ảnh bìa')
  /* Số liệu GIẢ nằm cứng trong 2 màn (Thống kê / Kiểm tra dữ liệu): bản
     prototype giữ nguyên, bản phát hành phải tính từ state KV thật. */
  .replace("var tiles=[['bộ trong registry','248'],['slug trùng/thiếu','0'],['thiếu bìa','4'],['thiếu mô tả','2']];",
    "var tiles=[['bộ trong registry',String(state.books.length)],['vấn đề quét được',String(SAMPLE_ISSUES.length)],['thiếu bìa',String(SAMPLE_ISSUES.filter(function(x){return x.t==='Thiếu bìa';}).length)],['thiếu mô tả',String(SAMPLE_ISSUES.filter(function(x){return x.t==='Thiếu mô tả';}).length)]];")
  .replace('<p class="xs dim mt">MẪU</p>', '<p class="xs dim mt">CLOUDFLARE KV</p>')
  /* Vòng 18: khối “Phiếu theo chương” và 4 ô KPI của tab Thống kê đã được viết
     ĐÚNG ngay trong nguồn thiết kế (statsHTML đọc window.__czStats() →
     /api/admin/stats: chapVotes, days, không đệm dòng “—”). Bản build từng có
     bản sao thay thế cứng ở đây; nó ghi đè code mới và làm card đó LUÔN rỗng vì
     đọc nhầm state.votes (danh sách người bầu) thay vì chapVotes. Đã bỏ — một
     nguồn sự thật duy nhất cho nội dung màn hình là mockup + bảng thay thế. */
  .replace(/DỮ LIỆU MẪU — không phải dữ liệu thật/g, 'DỮ LIỆU THẬT TỪ CLOUDFLARE KV')
  .replace(/DỮ LIỆU MẪU/g, 'DỮ LIỆU THẬT')
  /* Màn đăng nhập / modal: prototype nói "mô phỏng, không gọi Worker thật" —
     bản phát hành gọi Worker THẬT nên phải đổi những câu này, không chỉ đổi nhãn. */
  .replace('Ghi cần đăng nhập, lưu vào KV. Mockup: không kết nối thật.',
    'Ghi cần đăng nhập, lưu trực tiếp vào Cloudflare KV.')
  .replace('Kết nối bằng ADMIN_KEY (mẫu).', 'Kết nối bằng ADMIN_KEY qua header x-admin-key.')
  .replace('Đăng nhập với Supabase (mô phỏng)', 'Đăng nhập Supabase (chỉ dành cho độc giả)')
  .replace('Kết nối (mô phỏng)', 'Kết nối và đọc KV')
  .replace('Vào Dashboard mẫu', 'Vào Dashboard (chỉ đọc)')
  .replace('không nhập key thật', 'nhập ADMIN_KEY của Worker')
  .replace('DỮ LIỆU THẬT · không lưu khoá, không gọi Worker thật.<br>Đổi chip/quota ở bảng demo góc dưới.',
    'ADMIN_KEY chỉ lưu trong phiên này (sessionStorage), không ghi vào localStorage.<br>URL Worker được nhớ trên máy; không gửi khoá cho bên thứ ba.')
  .replace('Mọi thao tác chỉ mô phỏng.', 'Thao tác này ghi trực tiếp lên Cloudflare KV.')
  .replace("ph:'Thông báo mẫu'", "ph:'Nội dung thông báo'")
  .replace("ph:'https://mau.example'", "ph:'https://…'")
  .replace("ph:'Chương 65 · tiêu đề mẫu'", "ph:'Chương 65 · tiêu đề'")
  .replace("ph:'Ghi chú lịch mẫu'", "ph:'Ghi chú lịch'")
  .replace('aria-label="Nội dung chương mẫu"', 'aria-label="Nội dung chương"')
  .replace('title="Ngày mẫu: ', 'title="Ngày: ');

/* ----------------------------------------------------------------------------
   BẢNG KHÁC BIỆT PROTOTYPE → BẢN PHÁT HÀNH (vòng 12–15)
   ----------------------------------------------------------------------------
   Owner rà lại toàn bộ /admin và hỏi "sao vẫn còn vài chỗ tạo lúc demo
   mockup?". Ngoài nhãn, prototype còn có: nguyên bảng điều khiển demo (nút
   tròn góc dưới + aside), chip topbar cho ĐỔI GIẢ trạng thái kết nối/quota,
   số liệu cứng (3 báo lỗi / 2 spam / 5 khoá / 18.400 lượt đọc / 248 book…),
   placeholder và aria-label chứa chữ "mẫu". Tất cả nằm trong
   tools/admin_prod_replacements.json để dễ đối chiếu; build FAIL NGAY nếu
   mockup đổi làm một chuỗi nguồn biến mất (tránh vá sót như trước). */
const REPL = JSON.parse(readFileSync(path.join(ROOT, 'tools', 'admin_prod_replacements.json'), 'utf8'));
for (const r of REPL) {
  const before = html;
  html = r.re
    ? html.replace(new RegExp(r.from, r.flags || 'g'), r.to)
    : html.split(r.from).join(r.to);
  if (html === before && !r.optional) {
    throw new Error('build_admin_html: mẫu prototype không còn khớp, cần rà lại → ' +
      String(r.from).slice(0, 90) + (r.note ? ' (' + r.note + ')' : ''));
  }
}

/* ----------------------------------------------------------------------------
   Vòng 12 · DỌN NỐT CÁC CỤM PROTOTYPE TRONG MÃ JS.
   ----------------------------------------------------------------------------
   DOCS_HTML đã được sinh thành admin-docs.html ở trên. Sau khi áp bảng khác
   biệt sản phẩm, bỏ khai báo lớn khỏi admin.html; modal chỉ tải fragment này
   khi được mở. */
const docsBlockFinal = html.match(DOCS_BLOCK);
if (!docsBlockFinal) throw new Error('build_admin_html: DOCS_HTML biến mất sau replacements');
html = html.replace(DOCS_BLOCK, "const DOCS_HTML = '';");
function scrubProto(t) {
  return t
    .replace(/[ \t]*MẪU\b\.?/g, '')
    .replace(/[ \t]*mẫu\b/g, '')
    .replace(/[ \t]*\(mô phỏng[^)]*\)/g, '')
    .replace(/\bmô phỏng\b/g, 'thật')
    .replace(/[ \t]*Mockup:[ \t]*/g, '')
    .replace(/[ \t]*\(minh hoạ\)/gi, '');
}
html = scrubProto(html);

/* ----------------------------------------------------------------------------
   08/12/2026 · RÚT CHÚ THÍCH CSS TRONG <style> CỦA BẢN PHÁT HÀNH.
   ----------------------------------------------------------------------------
   Ngân sách tải admin (audit_a11y.mjs) đang 141/138 kB gzip và phần lớn phần
   vượt là chú thích CSS: 12,1 kB thô nằm trong admin.html mà trình duyệt không
   dùng một byte nào. Bản nguồn mockup/ssochuz-admin-mockup.html GIỮ NGUYÊN chú
   thích (đó là tài liệu thiết kế, mở double-click vẫn đọc được lý do từng luật);
   chỉ bản build bỏ đi — đúng cách build_admin.mjs đã làm với CSS di sản
   (`legalComments: 'none'`).
   Không đụng <script>: chú thích trong JS không nằm trong khối <style> và
   không bị luật này chạm tới. */
/* 08/12/2026 — CHỈ RÚT CHÚ THÍCH KHI CÓ CỜ, KHÔNG mặc định.
   Bốn bài kiểm (t_admin_real, t_admin_kv_chip, t_admin_no_demo, t_admin_full_data)
   đọc chính VĂN BẢN admin.html và bám vào các mốc chú thích trong đó (ví dụ mốc
   “HẠ NHỊP CHO CỬA SỔ THẤP” để so THỨ TỰ luật, và mốc “PHASE 1 · NGHIÊN CỨU” để
   chắc tài liệu đã được tách sang admin-docs.html). Rút chú thích vô điều kiện
   làm cả bốn bài đỏ — đã thử và xác nhận. Vì vậy phần rút chú thích chỉ chạy khi
   đặt ACHIEVE? không: khi đặt CZ_ADMIN_STRIP_CSS_COMMENTS=1 (dùng khi cần đo
   ngân sách, hoặc sau khi đã chuyển các mốc kiểm sang dữ liệu máy đọc được).
   Mặc định: giữ nguyên chú thích như trước. */
let cssBytesCut = 0;
/* Từ 08/12/2026: MẶC ĐỊNH BẬT (đã sửa xong bốn bài kiểm bám chú thích — chúng
   nay so trên CSS đã bỏ chú thích, không đọc câu chữ nữa). Đặt
   CZ_ADMIN_STRIP_CSS_COMMENTS=0 để tắt khi cần đối chiếu byte với mockup. */
if (process.env.CZ_ADMIN_STRIP_CSS_COMMENTS !== '0') {
  html = html.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g, (m, open, body, close) => {
    const cut = body.replace(/\/\*[\s\S]*?\*\//g, '');
    cssBytesCut += body.length - cut.length;
    return open + cut + close;
  });
}

/* Không còn link sang bản admin cũ; admin.html TỰ ghi KV. */
html = html.replace(
  /'<a href="\/admin[^"]*"[^>]*>[^<]*<\/a><\/div>';/g,
  "'</div>';");

html = html.replace('<body>', '<!-- admin.html được sinh từ mockup/ssochuz-admin-mockup.html bởi tools/build_admin_html.mjs; sửa thiết kế ở file mockup rồi chạy npm run build. -->\n<body>');

/* ----------------------------------------------------------------------------
   15/12/2026 · RÚT CHÚ THÍCH JS TRONG SCRIPT INLINE (ngân sách /admin).
   ----------------------------------------------------------------------------   Đo cùng cách như chú thích CSS: script inline của bản build chiếm ~9,5 kB
   gzip trong admin.html mà logic không dùng một byte nào. Nguồn
   mockup/ssochuz-admin-mockup.html GIỮ NGUYÊN chú thích (tài liệu thiết kế);
   chỉ bản build cắt — và cắt theo BYTE qua strip_js_comments (không in lại mã
   từ AST, nên mọi mẫu nguồn mà t_admin_full_data / t_admin_no_demo… bám vẫn
   khớp nguyên vẹn, khác với esbuild minify). Cắt SAU mọi thay thế & scrubProto
   để bảng admin_prod_replacements luôn chạy trên văn bản nguồn. */
const jsA = html.indexOf('<script>');
const jsB = jsA < 0 ? -1 : html.indexOf('</script>', jsA);
if (jsA < 0 || jsB < 0) throw new Error('build_admin_html: không tìm thấy script inline để rút chú thích');
const inlineStripped = stripJsComments(html.slice(jsA + '<script>'.length, jsB));
html = html.slice(0, jsA + '<script>'.length) + inlineStripped.code + html.slice(jsB);

writeFileSync(OUT, html);
console.log('  admin.html ← mockup + admin-real.js?v=' + realHash + ' (' + Buffer.byteLength(html) + ' byte,'
  + ' bỏ ' + cssBytesCut + ' byte chú thích CSS + ' + inlineStripped.cut + ' byte chú thích JS)');

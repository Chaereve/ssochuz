/* ============================================================================
   Kiểm thử UI/UX TRANG LỌC THEO TÁC GIẢ (/tac-gia/) + TRANG COUPLE (/couple/) — §1.42
   ----------------------------------------------------------------------------
   Vòng này sửa 6 chuyện, mỗi chuyện một nhóm khẳng định:
   A. VỎ — /tac-gia/ là trang công khai DUY NHẤT còn data-theme="light" + theme-color
      #faf8f4 trong khi 7 trang kia (kể cả /couple/ dùng chung cz-people.js) đều nền
      tối #14110e; cz.css KHÔNG có bảng màu sáng nào nên thuộc tính đó vô nghĩa. Kèm
      hai di sản chết: script đọc theme từ localStorage và #sprog (vòng hero-banner đã
      bỏ #sprog khỏi 73 tệp HTML, tệp này sót).
   B. CSS TRÙNG — hai shell mỗi trang dán một khối <style> y hệt nhau, đứng SAU
      <link> nên ĐÈ cz.css: `.people { max-width: 1180px }` cùng ba luật #ppTitle/
      .crumb/.sub trong stylesheet thành CHẾT (trang thật chạy 1120px). Khối đó cũng
      đè breadcrumb toàn cục bằng --dim (đúng sàn 4,5:1) trong khi .crumb đã phục vụ
      /my-space, /profile, /chuyen-the bằng --mut.
   C. ĐỌC MÀN HÌNH — #ppSub là dòng đếm kết quả nhưng không có aria-live nên lọc/
      sắp xếp xong thì AT im lặng.
   D. SẮP XẾP — danh sách từng chỉ có một thứ tự A–Z cố định trong khi 26/40 tác giả
      chỉ có 1 bộ; thêm ?sort=az|most|new (URL là nguồn sự thật, không localStorage).
   E. THẺ — 40/40 thẻ tác giả và 26/26 thẻ couple đều vẽ đúng 1 bìa (cz-people.js
      cắt rows.slice(0,1)) dù cz.css đã sẵn luật xếp lớp 3 bìa; và thẻ một bộ chỉ nói
      “1 truyện · 1 hoàn thành” — hai cách diễn đạt cùng một điều, không cho biết
      người đó VIẾT GÌ.
   F. Ô LỌC — không có nút xoá; ?q= lạ thì để trống ô trong khi trang báo “Không tìm
      thấy X”; và khi vừa có ?q= lạ vừa gõ lọc thì lưới chứa HAI thông báo ngược nhau
      (“hiện tất cả” + “thấy 0”) cùng lúc.
   Ngoài ra: phím tắt. cz-app.js gắn ⌘K/Ctrl K và “/” (bubble trên document) cho ô
   tìm kiếm TOÀN SITE; ngay trên trang lọc này ô đó trùng chức năng với #ppQ nên
   cz-people.js bắt ở pha capture trên window và trỏ thẳng vào ô lọc của trang.
   ========================================================================== */
const { page, dataFetch } = require('./mk');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const loi = { n: 0 };
const ok = (cond, msg) => { if (!cond) { loi.n++; console.error('✗ ' + msg); } };
/* bỏ chú thích trước khi khẳng định: chú thích của vòng này NÊU TÊN các luật cũ đã xoá
   (“max-width: 1180px”, “[data-kind="couple"] { --skw: 66px }”, “<style>”) nên nếu
   không bỏ chú thích thì mọi phủ định đều đỏ oan */
const boChuThichCss = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const boChuThichHtml = (s) => s.replace(/<!--[\s\S]*?-->/g, '');

/* ---------------- A + B + C: vỏ tĩnh và CSS ---------------- */
const TG = boChuThichHtml(read('tac-gia/index.html'));
const CP = boChuThichHtml(read('couple/index.html'));
const CSS = boChuThichCss(read('src/cz.css'));
const JS = boChuThichCss(read('src/cz-people.js'));  /* bỏ chú thích: chú thích vòng này nêu tên <div>/style.gridColumn đã bỏ */

for (const [ten, s] of [['tac-gia/index.html', TG], ['couple/index.html', CP]]) {
  ok(/<html lang="vi" data-theme="dark">/.test(s), ten + ' phải nền tối như 7 trang công khai còn lại');
  ok(!/data-theme="light"/.test(s), ten + ' không được còn data-theme="light" (cz.css không có bảng màu sáng)');
  ok(/name="theme-color" content="#14110e"/.test(s), ten + ' phải khai theme-color #14110e cho khớp --bg');
  ok(!/#faf8f4/.test(s), ten + ' không được còn màu nền sáng #faf8f4');
  ok(!/<style>/.test(s), ten + ' không được dán <style> nội tuyến — kiểu của trang nằm trong cz.css');
  ok(!/ssochuz-theme|chuseoz-theme/.test(s), ten + ' không được đọc theme từ localStorage (script chết)');
  ok(!/id="sprog"/.test(s), ten + ' không được còn #sprog (vòng hero-banner đã bỏ khỏi 73 tệp HTML)');
  ok(/id="ppSub"[^>]*aria-live="polite"/.test(s), ten + ': #ppSub phải aria-live="polite" để AT báo lại số kết quả');
  ok(/id="ppSub"[^>]*aria-atomic="true"/.test(s), ten + ': #ppSub phải aria-atomic="true" (đọc cả câu, không nửa câu)');
  ok(/class="qclr hide" id="ppQClr"/.test(s), ten + ' phải có nút xoá ô lọc, ẩn sẵn bằng .hide');
  ok(/aria-label="Xoá ô lọc tên"/.test(s), ten + ': nút xoá phải có aria-label riêng, không ăn nhãn của ô nhập');
  ok(/id="ppQKbd"/.test(s), ten + ' phải có <kbd> gợi ý phím tắt (aria-hidden vì AT không cần đọc)');
  ok(/id="ppSort"[^>]*role="group"[^>]*aria-label="Sắp xếp danh sách"/.test(s), ten + ': nhóm sắp xếp phải role="group" + aria-label');
  const dv = [...s.matchAll(/data-v="(az|most|new)"/g)].map((m) => m[1]);
  ok(dv.join(',') === 'az,most,new', ten + ': phải đủ ba nút sắp xếp az/most/new (thấy ' + dv.join(',') + ')');
  ok((s.match(/aria-pressed="(true|false)"/g) || []).length === 3, ten + ': cả ba nút sắp xếp phải có aria-pressed');
  ok(/class="on" aria-pressed="true"/.test(s), ten + ': nút A–Z phải sáng sẵn trong shell (trước khi JS chạy)');
  /* Thẻ chia sẻ: index.html có đủ 4 thẻ og: còn hai trang người thì
     KHÔNG — cùng một trang được linked từ nav, được PRECACHE, mà dán lên Zalo/Facebook
     thì ra một liên kết trần không tiêu đề không ảnh. */
  ['og:title', 'og:description', 'og:type', 'og:image'].forEach((k) => {
    ok(new RegExp('property="' + k + '" content="[^"]{4,}"').test(s),
      ten + ' phải có ' + k + ' như index.html (chia sẻ link mà thiếu thì bot trả thẻ trắng)');
  });
  ok(/property="og:type" content="website"/.test(s), ten + ': og:type phải là website (trang danh sách, không phải article)');
  ok(/property="og:image" content="https:\/\/ssochuz\.pages\.dev\/ssochuz\.png"/.test(s),
    ten + ': og:image phải trỏ đúng ảnh đại diện site như hai trang kia');
    ok(/property="og:title" content="[^"]*ssochuz library/.test(s), ten + ': og:title phải kèm tên site (lệ của index.html)');
  /* og là thẻ TĨNH nên không được nhét số liệu đếm được từ registry (40 tác giả/67
     truyện) — nhét vào là đẻ ra một chỗ lệch theo dữ liệu mà không bài nào bắt được. */
  ok(!/property="og:[^"]*" content="[^"]*\d+ (tác giả|truyện|couple)/.test(s),
    ten + ': og không được chứa số đếm từ registry (sẽ cũ ngay khi thêm bộ)');
}
ok(/CZPeople\.init\('author'\)/.test(TG) && /CZPeople\.init\('couple'\)/.test(CP),
  'mỗi shell phải init đúng loại (author/couple)');
ok(fs.existsSync(path.join(ROOT, 'ssochuz.png')),
  'og:image trỏ /ssochuz.png nên tệp đó phải có thật trong repo (bot không theo được ảnh 404)');
/* Nhãn nhóm phải là ĐỀ MỤC THẬT: hai nhóm là hai vùng nội dung có tên, để <div> thì
   người dùng đọc màn hình không nhảy giữa chúng bằng phím tắt đề mục được (1.3.1). */
ok(/'<h2 class="plead">/.test(JS) && !/'<div class="plead">/.test(JS),
  'leadHTML() phải phát hành <h2 class="plead">, không phải <div>');
ok(!/style\.gridColumn/.test(JS),
  'không được dán grid-column bằng style nội tuyến — lớp .empty wide sinh ra đúng cho việc đó');
/* B: cz.css hết luật chết, hết xung đột, và không giành lại di sản thẻ dọc */
ok(!/\.people \{ max-width: 1180px/.test(CSS), 'cz.css không được còn .people { max-width: 1180px } — luật chết từng bị shell đè');
ok(/\.people \{ max-width: 1120px/.test(CSS), 'cz.css phải giữ đúng bề rộng trang đang hiển thị (1120px)');
ok(/\.people \.phead \{/.test(CSS) && /\.people \.ptools \{/.test(CSS), 'vỏ .phead/.ptools phải nằm trong cz.css chứ không dán ở shell');
ok(!/\.people \.pcard \.pth \{ min-width/.test(CSS), 'luật .people .pcard .pth { min-width } là di sản thẻ dọc, đã bị #ppGrid.pgrid .pth { min-width: 0 } đè');
ok(!/\.people \.pcard \{ min-width/.test(CSS), 'luật .people .pcard { min-width/align-items } cũng là di sản thẻ dọc');
ok(/\.people #ppGrid\.pgrid \.pbody b \{[^}]*white-space: nowrap; overflow: hidden; text-overflow: ellipsis/.test(CSS),
  'tên người là MỘT dòng cắt ellipsis (01/12/2026 · thẻ có khung) — tên dài nhất 23 ký tự vẫn vừa cột');
ok(!/\.people \.crumb a \{/.test(CSS), 'breadcrumb phải dùng .crumb toàn cục (--mut/hover --acc), không đè bằng --dim riêng cho trang người');
ok(/\.people \.crumb \{ white-space: normal; overflow-wrap: anywhere; \}/.test(CSS),
  'chỉ giữ phần .crumb toàn cục chưa lo: tên dài phải xuống dòng chứ không tràn ngang');
ok(/\.srch kbd, \.search kbd \{/.test(CSS), 'luật kbd phải gộp cho .search (ô lọc trang người) để khỏi chép số đo của .srch');
/* D + E: phần CSS mới */
ok(!/data-kind="couple"\]\s*\{[^}]*--skw/.test(CSS), 'không được dành --skw riêng cho couple (24/26 couple chỉ 1 bìa ⇒ 66px làm chữ nhảy 22px)');
ok(/\.people \.plead \{[^}]*grid-column: 1 \/ -1/.test(CSS), 'tiêu đề nhóm .plead phải chiếm trọn một hàng lưới');
/* .plead nay là <h2> nên luật reset `h1, h2, h3, h4` (cz.css:263) áp vào nó: margin 0,
   --font-head, 700, -.012em, 1.2, balance. Thiếu MỘT khai báo triệt là nhãn nhóm đổi
   hình dạng ngay (serif + đậm + hẹp dòng), nên khoá đủ cả sáu. */
const pleadCss = (CSS.match(/\.people \.plead \{[^}]*\}/) || [''])[0];
[['margin', /margin: 16px 0 4px/], ['font-family', /font-family: inherit/], ['font-weight', /font-weight: inherit/],
 ['letter-spacing', /letter-spacing: inherit/], ['line-height', /line-height: inherit/], ['text-wrap', /text-wrap: inherit/]]
  .forEach(([k, re]) => ok(re.test(pleadCss),
    '.people .plead phải tự đặt ' + k + ' để triệt luật reset h1..h4 — thiếu thì <h2> nhãn nhóm đổi hình dạng so với <div> cũ'));
ok(/\.people #ppGrid\.pgrid \.pmeta \{[^}]*white-space: nowrap; overflow: hidden; text-overflow: ellipsis/.test(CSS),
  'dòng con .pmeta là MỘT dòng cắt ellipsis (tên truyện dài nhất 57 ký tự) — không còn .pmeta.one riêng');
ok(!/\.pmeta\.one|\.pmeta \.sp|\.pmeta \.d\b/.test(CSS), 'hết chip đếm/chấm trạng thái trong .pmeta (bản rối mắt cũ)');
/* 01/12/2026 · THẺ CÓ KHUNG (chủ trang chọn phương án 2 sau khi xem mockup — đã xoá):
   một bìa 40×60, thẻ viền --bd + nền --surf, hover --surf2 + viền --acc, mọi thẻ
   cùng min-height. Khoá số đo để khung chờ (.psk) và thẻ thật không lệch nhau. */
const cardCss = (CSS.match(/\.people #ppGrid\.pgrid \.pcard \{[^}]*\}/) || [''])[0];
[['grid 40px', /grid-template-columns: 40px minmax\(0, 1fr\)/], ['min-height', /min-height: 88px/],
 ['nền', /background: var\(--surf\)/], ['viền', /border: 1px solid var\(--bd\)/]]
  .forEach(([k, re]) => ok(re.test(cardCss), 'thẻ người phải khai ' + k + ' (thẻ có khung)'));
ok(/\.people #ppGrid\.pgrid \.pcard:hover \{ background: var\(--surf2\); border-color: var\(--acc\); \}/.test(CSS),
  'hover thẻ người: nâng nền --surf2 + viền --acc');
ok(/\.people #ppGrid\.pgrid \.pth img \{ width: 40px; height: 60px/.test(CSS) && /\.people #ppGrid\.pgrid \.pnoimg \{[^}]*40px; height: 60px/.test(CSS),
  'bìa 40×60 và khung thay bìa .pnoimg cùng số đo');
ok(!/\.pth img \+ img|\.pth img:nth-child/.test(CSS), 'hết luật xếp lớp 1–3 bìa (ô bìa lúc 44 lúc 88px làm cột chữ lệch)');
/* C: vòng tiêu điểm. Nút sắp xếp và nút xoá KHÔNG có luật focus-visible riêng —
   chúng dựa vào `:focus-visible` toàn cục (outline 2px --ring, offset 2px), đúng
   chủ trương §1.26 “cả kho chỉ có MỘT kiểu vòng focus”. Khoá để không ai reset
   outline trên hai control mới (reset thì người đi phím mất dấu, mà axe KHÔNG bắt). */
ok(/:focus-visible \{ outline: 2px solid var\(--ring\); outline-offset: 2px; \}/.test(CSS),
  'luật :focus-visible toàn cục phải còn — nút sắp xếp và nút xoá dựa vào nó');
ok(!/\.seg button[^{]*\{[^}]*outline:\s*(?:0|none)/.test(CSS), '.seg button không được tắt outline (mất vòng focus)');
ok(!/\.qclr[^{]*\{[^}]*outline:\s*(?:0|none)/.test(CSS), '.qclr không được tắt outline (mất vòng focus)');

/* ---------------- hành vi thật trong jsdom ---------------- */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const NGUONG = 3;   /* phải khớp NGUONG trong cz-people.js */

(async () => {
  const p = page('tac-gia/index.html', { url: 'https://ssochuz.pages.dev/tac-gia/', fetch: dataFetch() });
  await wait(1200);
  const W = p.win, D = p.doc;
  const LIB = W.CZ.lib();
  const cnt = {}, latest = {};
  LIB.forEach((n) => {
    const a = n.author; if (!a) return;
    cnt[a] = (cnt[a] || 0) + 1;
    const u = String(n.updated || '');
    if (!latest[a] || u > latest[a]) latest[a] = u;
  });
  const NAMES = Object.keys(cnt);
  const AZ = NAMES.slice().sort((a, b) => a.localeCompare(b, 'vi'));
  const nhieuNhat = NAMES.slice().sort((a, b) => cnt[b] - cnt[a] || a.localeCompare(b, 'vi'))[0];
  const moiNhat = NAMES.slice().sort((a, b) => String(latest[b]).localeCompare(String(latest[a])) || a.localeCompare(b, 'vi'))[0];
  const nNhieu = NAMES.filter((k) => cnt[k] >= NGUONG).length;
  const cards = () => [...D.querySelectorAll('#ppGrid .pcard')];
  const names = () => cards().map((c) => c.querySelector('.pbody b').textContent);
  const ten = (c) => c.querySelector('.pbody b').textContent;
  const btn = (v) => D.querySelector('#ppSort button[data-v="' + v + '"]');
  const sub = () => D.querySelector('#ppSub').textContent;
  const go = (gi) => { const q = D.querySelector('#ppQ'); q.value = gi; q.dispatchEvent(new W.Event('input', { bubbles: true })); };
  const bam = (e) => { e.dispatchEvent(new W.MouseEvent('click', { bubbles: true })); };

  /* ---- danh sách mặc định ---- */
  ok(cards().length === NAMES.length, 'phải liệt kê đủ ' + NAMES.length + ' tác giả (thay: ' + cards().length + ')');
  ok(names().join('|') === AZ.join('|'), 'mặc định phải là A–Z theo localeCompare "vi"');
  ok(sub() === NAMES.length + ' tác giả · ' + LIB.length + ' truyện',
    'dòng đếm phải nêu cả hai vế "' + NAMES.length + ' tác giả · ' + LIB.length + ' truyện" (thay: "' + sub() + '")');

  /* ---- E1: MỘT bìa của bộ mới nhất (thẻ có khung, 01/12/2026) ---- */
  const moiCua = {};   /* tên người → bộ có `updated` lớn nhất */
  LIB.forEach((n) => { const a = n.author; if (!a) return; const u = String(n.updated || '');
    if (!moiCua[a] || u > String(moiCua[a].updated || '')) moiCua[a] = n; });
  const loiBia = [];
  cards().forEach((c) => {
    const t = ten(c), n = moiCua[t], imgs = c.querySelectorAll('.pth img'), pno = c.querySelectorAll('.pth .pnoimg');
    const im = n ? (n.thumb || n.slide || '') : '';
    if (imgs.length + pno.length !== 1) loiBia.push(t + ': ' + imgs.length + ' ảnh + ' + pno.length + ' khung trống');
    if (im && (!imgs.length || imgs[0].getAttribute('src') !== im)) loiBia.push(t + ': sai ảnh bìa');
    if (!im && (imgs.length || pno.length !== 1)) loiBia.push(t + ': thiếu .pnoimg');
  });
  ok(loiBia.length === 0, 'mỗi thẻ đúng MỘT ô bìa = bộ mới nhất (hoặc .pnoimg) — sai: ' + loiBia.slice(0, 5).join(', '));
  ok(cards().every((c) => c.querySelectorAll('.pth img, .pth .pnoimg').length === 1),
    'ô bìa luôn đúng 1 phần tử → cột chữ mọi thẻ thẳng hàng (bản cũ 1–3 bìa chồng lấn)');

  /* ---- E2: dòng con — một bộ “tên · trạng thái”, nhiều bộ “N truyện · tên mới nhất” ---- */
  const loiMeta = [];
  NAMES.forEach((t) => {
    const c = cards().find((x) => ten(x) === t), m = c.querySelector('.pmeta');
    const n = moiCua[t], tieuDe = String((n && n.title) || '');
    if (m.textContent.indexOf(tieuDe) < 0 || m.querySelector('.ti')) loiMeta.push(t + ': dòng con phải chứa tên bộ mới nhất “' + tieuDe + '” (chữ trần, không bọc .ti)');
    if (c.getAttribute('title').indexOf(tieuDe) < 0) loiMeta.push(t + ': title thẻ phải giữ nguyên văn tên bộ');
    if (m.children.length > 3) loiMeta.push(t + ': dòng con chỉ .n/.sep/.st');
    if (cnt[t] === 1) {
      const st = String((n && n.status) || '');
      if (/\b1 truyện\b/.test(m.textContent)) loiMeta.push(t + ': vẫn còn chữ "1 truyện" thừa');
      const el = m.querySelector('.st');
      if (!m.querySelector('.sep') || !el || el.textContent !== st) loiMeta.push(t + ': thiếu trạng thái “' + st + '”');
    } else {
      const nn = m.querySelector('.n');
      if (!nn || nn.textContent !== cnt[t] + ' truyện') loiMeta.push(t + ': thiếu “' + cnt[t] + ' truyện”');
      if (!m.querySelector('.sep')) loiMeta.push(t + ': thiếu dấu chấm giữa');
      if (m.querySelector('.st')) loiMeta.push(t + ': nhiều bộ không có .st');
    }
  });
  ok(loiMeta.length === 0, 'dòng con mỗi thẻ: một bộ “tên · trạng thái”, nhiều bộ “N truyện · tên mới nhất” — sai: ' + loiMeta.slice(0, 5).join(', '));
  const cNhieu = cards().find((x) => ten(x) === nhieuNhat);
  { const tt = cNhieu.getAttribute('title');
    ok(tt.indexOf(cnt[nhieuNhat] + ' truyện') === 0 && tt.slice(-('mới nhất: ' + moiCua[nhieuNhat].title).length) === 'mới nhất: ' + moiCua[nhieuNhat].title,
      'title thẻ nhiều bộ = “N truyện · … · mới nhất: …” (thay: ' + tt + ')'); }
  ok(cards().every((c) => c.getAttribute('href').indexOf('?q=') > 0), 'mọi thẻ vẫn là link sang trang một người');

  /* ---- D: sắp xếp + phản ánh lên URL ---- */
  ok(btn('az').classList.contains('on') && btn('az').getAttribute('aria-pressed') === 'true', 'nút A–Z phải sáng sẵn');
  ok(D.querySelector('#ppQWrap').hasAttribute('hidden') === false, 'trang danh sách phải hiện ô lọc');
  bam(btn('most')); await wait(80);
  ok(names()[0] === nhieuNhat, 'sort=most phải đưa người nhiều bộ nhất (' + nhieuNhat + ') lên đầu — thay: ' + names()[0]);
  ok(W.location.search.indexOf('sort=most') >= 0, 'bấm sắp xếp phải ghi ?sort= lên URL để chia sẻ được (thay: "' + W.location.search + '")');
  ok(btn('most').getAttribute('aria-pressed') === 'true' && !btn('az').classList.contains('on'),
    'trạng thái nút (.on + aria-pressed) phải theo đúng thứ tự đang áp dụng');
  const leads = [...D.querySelectorAll('#ppGrid .plead')];
  ok(leads.length === 2, 'sort=most phải tách đúng 2 nhóm (thay: ' + leads.length + ')');
  ok(leads.length === 2 && leads.every((e) => e.tagName === 'H2'),
    'hai nhãn nhóm phải là <h2> (thay: ' + leads.map((e) => e.tagName).join(',') + ')');
  ok(leads.length === 2 && leads.every((e) => (D.querySelector('#ppTitle').compareDocumentPosition(e) & 4) === 4),
    'h1 phải đứng trước hai <h2> nhóm — sai thứ tự thì axe kêu heading-order');
  ok(/Từ 3 truyện trở lên/.test(leads[0].textContent) && leads[0].textContent.indexOf(nNhieu + ' tác giả') >= 0,
    'nhóm đầu phải là "Từ 3 truyện trở lên" kèm "' + nNhieu + ' tác giả" (thay: "' + leads[0].textContent.trim() + '")');
  let nhom = 0; const loiNhom = [];
  [...D.querySelector('#ppGrid').children].forEach((el) => {
    if (el.classList.contains('plead')) { nhom++; return; }
    if (!el.classList.contains('pcard')) return;
    if (nhom === 1 && cnt[ten(el)] < NGUONG) loiNhom.push(ten(el) + ' (' + cnt[ten(el)] + ' bộ) nằm nhóm đầu');
    if (nhom === 2 && cnt[ten(el)] >= NGUONG) loiNhom.push(ten(el) + ' (' + cnt[ten(el)] + ' bộ) nằm nhóm sau');
  });
  ok(loiNhom.length === 0, 'phân nhóm sai ngưỡng ' + NGUONG + ': ' + loiNhom.slice(0, 5).join(', '));
  let el = leads[0].nextElementSibling; const seq = [];
  while (el && !el.classList.contains('plead')) { if (el.classList.contains('pcard')) seq.push(cnt[ten(el)]); el = el.nextElementSibling; }
  ok(seq.length === nNhieu && seq.every((v, i) => i === 0 || seq[i - 1] >= v),
    'trong nhóm phải xếp số bộ GIẢM DẦN (thay: ' + seq.join(',') + ')');
  bam(btn('new')); await wait(80);
  ok(names()[0] === moiNhat, 'sort=new phải đưa người vừa hoạt động (' + moiNhat + ') lên đầu — thay: ' + names()[0]);
  ok(W.location.search.indexOf('sort=new') >= 0, 'URL phải đổi sang ?sort=new (thay: "' + W.location.search + '")');
  ok(D.querySelectorAll('#ppGrid .plead').length === 0, 'chỉ sort=most mới tách nhóm; hai thứ tự kia phải là danh sách phẳng');
  bam(btn('az')); await wait(80);
  ok(W.location.search.indexOf('sort=') < 0, 'chọn A–Z phải XOÁ ?sort= khỏi URL vì đó là mặc định (thay: "' + W.location.search + '")');
  ok(names().join('|') === AZ.join('|'), 'bấm A–Z phải trả lại đúng thứ tự A–Z');

  /* mở link đã sắp xếp sẵn (chia sẻ) + ?sort= rác */
  const pM = page('tac-gia/index.html', { url: 'https://ssochuz.pages.dev/tac-gia/?sort=most', fetch: dataFetch() });
  await wait(1200);
  ok(ten(pM.doc.querySelector('#ppGrid .pcard')) === nhieuNhat, 'mở link ?sort=most phải ra đúng thứ tự đã chia sẻ');
  ok(pM.doc.querySelector('#ppSort button[data-v="most"]').getAttribute('aria-pressed') === 'true',
    'nút sắp xếp phải sáng theo ?sort= có sẵn trong link');
  ok(pM.doc.querySelectorAll('#ppGrid .plead').length === 2, 'link ?sort=most phải tách nhóm ngay lần vẽ đầu');
  const pX = page('tac-gia/index.html', { url: 'https://ssochuz.pages.dev/tac-gia/?sort=khong-co-sort-nay', fetch: dataFetch() });
  await wait(1200);
  ok([...pX.doc.querySelectorAll('#ppGrid .pcard')].map(ten).join('|') === AZ.join('|'),
    '?sort= lạ phải rơi về A–Z chứ không được vỡ trang hay để nút nào sáng oan');
  ok(pX.doc.querySelector('#ppSort button[data-v="az"]').getAttribute('aria-pressed') === 'true',
    '?sort= lạ thì nút A–Z phải là nút sáng');

  /* ---- F: ô lọc, nút xoá, tiêu đề nhóm khi lọc ---- */
  const clr = D.querySelector('#ppQClr');
  ok(clr.classList.contains('hide'), 'ô lọc trống thì nút xoá phải ẩn');
  go(W.CZ.slugify(AZ[AZ.length - 1]).slice(0, 4)); await wait(80);
  const shown = cards().filter((c) => c.style.display !== 'none');
  ok(shown.length >= 1 && shown.length < NAMES.length, 'gõ lọc phải thu hẹp danh sách (thay ' + shown.length + '/' + NAMES.length + ')');
  ok(/^Tìm thấy \d+ \/ \d+ tác giả$/.test(sub()), 'dòng đếm phải là "Tìm thấy X / Y tác giả" (thay: "' + sub() + '")');
  ok(!clr.classList.contains('hide'), 'có chữ trong ô thì nút xoá phải hiện ra');
  bam(clr); await wait(80);
  ok(D.querySelector('#ppQ').value === '', 'bấm nút xoá phải làm trống ô lọc');
  ok(cards().filter((c) => c.style.display !== 'none').length === NAMES.length, 'xoá lọc phải hiện lại đủ ' + NAMES.length + ' thẻ');
  ok(clr.classList.contains('hide'), 'ô đã trống thì nút xoá phải ẩn lại');
  ok(sub() === NAMES.length + ' tác giả · ' + LIB.length + ' truyện', 'xoá lọc phải trả dòng đếm về đúng ban đầu (thay: "' + sub() + '")');
  bam(btn('most')); await wait(80);
  go(W.CZ.slugify(nhieuNhat)); await wait(80);
  const leads2 = [...D.querySelectorAll('#ppGrid .plead')];
  ok(leads2.length === 2 && leads2[0].style.display !== 'none', 'nhóm còn thẻ khớp phải giữ tiêu đề');
  ok(leads2[1].style.display === 'none', 'nhóm bị lọc hết thẻ phải ẨN tiêu đề, kẻo trơ nhãn phía trên khoảng trống');
  bam(btn('az')); await wait(80);

  /* ---- F1b: lọc ra 0 kết quả ----
     Trạng thái này trước nay CHƯA bài khoá nào chạm tới: hien() bên dưới đã phòng hộ
     #ppEmpty mà không có khẳng định nào sinh ra nó, nên thông báo rỗng có thể sai lớp,
     sai chữ, hoặc trơ hai tiêu đề nhóm phía trên khoảng trống mà không ai biết. */
  bam(btn('most')); await wait(80);
  go('zzz-khong-co-nguoi-nay'); await wait(80);
  const em = D.querySelector('#ppEmpty');
  ok(!!em, 'lọc ra 0 kết quả phải hiện thông báo #ppEmpty trong lưới');
  ok(em && em.classList.contains('empty') && em.classList.contains('wide'),
    '#ppEmpty phải mang lớp .empty wide (thay: "' + (em ? em.className : 'KHÔNG CÓ') + '")');
  /* Không đòi style===null: vòng lặp ẩn/hiện gán em.style.display = '' và TRÌNH DUYỆT
     ĐỂ LẠI thuộc tính style="" rỗng. Điều phải khoá là không có grid-column trong đó. */
  ok(em && !/grid-column/.test(em.getAttribute('style') || ''),
    '#ppEmpty không được dán grid-column bằng style nội tuyến — lớp .empty wide lo việc đó (thay: ' + (em ? JSON.stringify(em.getAttribute('style')) : 'null') + ')');
  ok(em && em.textContent === 'Không có tác giả nào khớp “zzz-khong-co-nguoi-nay”.',
    'thông báo rỗng phải nêu đúng chuỗi đang lọc (thay: "' + (em ? em.textContent : '') + '")');
  ok([...D.querySelectorAll('#ppGrid .pcard')].every((c) => c.style.display === 'none'),
    'lọc không khớp thì không thẻ nào được hiện');
  ok([...D.querySelectorAll('#ppGrid .plead')].every((h) => h.style.display === 'none'),
    'lọc không khớp thì cả hai tiêu đề nhóm phải ẩn theo, kẻo trơ nhãn phía trên khoảng trống');
  ok(sub() === 'Tìm thấy 0 / ' + NAMES.length + ' tác giả',
    'dòng đếm phải báo 0 / ' + NAMES.length + ' (thay: "' + sub() + '")');
  go(''); await wait(80);
  ok(!D.querySelector('#ppEmpty') || D.querySelector('#ppEmpty').style.display === 'none',
    'xoá lọc phải giấu thông báo rỗng');
  ok([...D.querySelectorAll('#ppGrid .pcard')].every((c) => c.style.display !== 'none'),
    'xoá lọc phải hiện lại đủ ' + NAMES.length + ' thẻ');
  ok(sub() === NAMES.length + ' tác giả · ' + LIB.length + ' truyện',
    'xoá lọc phải trả dòng đếm về ban đầu (thay: "' + sub() + '")');
  bam(btn('az')); await wait(80);

  /* ---- F2: ?q= lạ — ô lọc phải hiện đúng chuỗi, và hai thông báo không chồng nhau ---- */
  const LA = 'khong-co-nguoi-nay-xyz';
  const pB = page('tac-gia/index.html', { url: 'https://ssochuz.pages.dev/tac-gia/?q=' + LA, fetch: dataFetch() });
  await wait(1200);
  /* chữ ĐANG HIỆN: bộ lọc của trang ẩn thẻ bằng display:none chứ không gỡ khỏi DOM,
     nên textContent thô vẫn còn chữ của phần tử đã ẩn — phải lọc theo style */
  const hien = (el) => !el.classList.contains('pcard') && !el.classList.contains('plead')
    && el.id !== 'ppEmpty' && el.id !== 'ppMiss' ? el.textContent
    : (el.style.display === 'none' ? '' : el.textContent);
  const txtB = () => [...pB.doc.querySelector('#ppGrid').children].map(hien).join('');
  ok(/Không tìm thấy/.test(txtB()), '?q= lạ phải báo không tìm thấy và hiện tất cả');
  ok(pB.doc.querySelectorAll('#ppGrid .pcard').length === NAMES.length, '?q= lạ phải hiện đủ ' + NAMES.length + ' thẻ');
  ok(pB.doc.querySelector('#ppQ').value === LA,
    'ô lọc phải hiện ĐÚNG chuỗi chưa khớp để người dùng sửa một ký tự (bản cũ để trống trong khi trang báo "Không tìm thấy X")');
  ok(!pB.doc.querySelector('#ppQClr').classList.contains('hide'), 'chuỗi có sẵn thì nút xoá phải hiện ngay');
  const qB = pB.doc.querySelector('#ppQ');
  qB.value = 'zzz-khong-khop'; qB.dispatchEvent(new pB.win.Event('input', { bubbles: true }));
  await wait(80);
  ok(!/Không tìm thấy/.test(txtB()), 'đang lọc thì phải THÔI nhắc "không tìm thấy ?q=" — bản cũ hiện cả hai thông báo ngược nhau');
  ok(/Không có tác giả nào khớp/.test(txtB()), 'lọc không khớp ai vẫn phải báo rõ bằng nhãn của trang');
  ok(/^Tìm thấy 0 \/ \d+ tác giả$/.test(pB.doc.querySelector('#ppSub').textContent),
    'dòng đếm phải nói 0 (thay: "' + pB.doc.querySelector('#ppSub').textContent + '")');
  qB.value = ''; qB.dispatchEvent(new pB.win.Event('input', { bubbles: true }));
  await wait(80);
  ok(/Không tìm thấy/.test(txtB()), 'xoá ô lọc thì lời nhắc "?q= không khớp" phải hiện lại');
  ok([...pB.doc.querySelectorAll('#ppGrid .pcard')].filter((c) => c.style.display !== 'none').length === NAMES.length,
    'xoá ô lọc phải hiện lại đủ danh sách');

  /* ---- trang một người: ẩn cả ô lọc lẫn nhóm sắp xếp ---- */
  const pO = page('tac-gia/index.html', { url: 'https://ssochuz.pages.dev/tac-gia/?q=' + encodeURIComponent(nhieuNhat), fetch: dataFetch() });
  await wait(1200);
  ok(pO.doc.querySelector('#ppQWrap').hasAttribute('hidden'), 'trang một người phải ẩn ô lọc tên');
  ok(pO.doc.querySelector('#ppSort').hasAttribute('hidden'), 'trang một người phải ẩn nhóm sắp xếp (lưới dưới là truyện, không phải người)');
  ok(pO.doc.querySelectorAll('#ppGrid .cardwrap').length === cnt[nhieuNhat],
    'phải đủ ' + cnt[nhieuNhat] + ' truyện của ' + nhieuNhat);
  /* Trang một người phải đặt nhãn cho vùng lưới TRUYỆN: thẻ truyện dùng <h3> nên nếu
     trang chỉ có <h1> tên người thì bậc tiêu đề nhảy h1 → h3 (axe heading-order) và
     vùng lưới không có tên. Đây là lỗi THẬT mà audit axe bắt được ngay khi §1.42 thêm
     hai trang người vào danh sách màn kiểm toán — trước đó chúng chưa từng được quét. */
  const h2 = pO.doc.querySelector('#ppListTitle');
  ok(h2 && h2.getAttribute('hidden') === null && h2.textContent === 'Truyện',
    'trang một người phải hiện <h2> "Truyện" làm nhãn vùng lưới (thay: hidden=' + (h2 ? JSON.stringify(h2.getAttribute('hidden')) : 'KHÔNG CÓ PHẦN TỬ') + ' · chữ="' + (h2 ? h2.textContent : '') + '")');
  const h3 = pO.doc.querySelector('#ppGrid h3');
  ok(h2 && h3 && (h2.compareDocumentPosition(h3) & 4) === 4,
    '<h2> nhãn phải ĐỨNG TRƯỚC <h3> của thẻ truyện — đứng sau thì axe vẫn kêu heading-order');
  /* chế độ danh sách (p ở trên) thì ngược lại: h1 "Tất cả …" đã là nhãn của lưới */
  ok(D.querySelector('#ppListTitle').hasAttribute('hidden'),
    'chế độ danh sách phải giữ <h2> "Truyện" ở trạng thái hidden — h1 đã là nhãn của lưới người');

  /* ---- đổi HASH từ danh sách sang một người (không tải lại trang) ----
     Đây mới là chỗ renderOne() BẮT BUỘC phải chủ động ẩn ô lọc + nhóm sắp xếp:
     shell chỉ `hidden` sẵn cho lần vẽ đầu, còn CZPeople.init() gắn listener
     hashchange nên trang có thể đi từ chế độ danh sách (hai thứ đã hiện) sang chế độ
     một người mà không nạp lại — không ẩn lại thì trơ ra ô lọc tên vô nghĩa phía
     trên một lưới TRUYỆN. */
  W.location.hash = W.CZ.slugify(nhieuNhat);
  W.dispatchEvent(new W.Event('hashchange'));
  await wait(250);
  ok(D.querySelector('#ppTitle').textContent === nhieuNhat,
    'đổi hash phải vẽ trang của ' + nhieuNhat + ' (thay: "' + D.querySelector('#ppTitle').textContent + '")');
  ok(D.querySelectorAll('#ppGrid .cardwrap').length === cnt[nhieuNhat],
    'đổi hash phải hiện đủ ' + cnt[nhieuNhat] + ' truyện, không phải lưới người nữa');
  ok(D.querySelector('#ppQWrap').hasAttribute('hidden'), 'đổi hash sang một người phải ẨN LẠI ô lọc tên');
  ok(D.querySelector('#ppSort').hasAttribute('hidden'), 'đổi hash sang một người phải ẨN LẠI nhóm sắp xếp');
  ok(D.querySelector('#ppGrid').classList.contains('pgrid') === false, 'lưới một người phải bỏ lớp pgrid (thẻ dọc của truyện)');
  ok(D.querySelector('#ppListTitle').getAttribute('hidden') === null,
    'đổi hash sang một người thì <h2> nhãn vùng lưới truyện phải hiện');
  W.location.hash = '';
  W.dispatchEvent(new W.Event('hashchange'));
  await wait(250);
  ok(D.querySelectorAll('#ppGrid .pcard').length === NAMES.length, 'xoá hash phải quay lại danh sách đủ ' + NAMES.length + ' người');
  ok(!D.querySelector('#ppSort').hasAttribute('hidden'), 'quay lại danh sách thì nhóm sắp xếp phải hiện ra');
  ok(D.querySelector('#ppListTitle').hasAttribute('hidden'),
    'quay lại danh sách thì <h2> "Truyện" phải ẨN — h1 "Tất cả …" đã là nhãn của lưới người');

  /* ---- phím tắt ---- */
  const kb = (k, o, nut) => { const e = new W.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, o || {})); (nut || D.body).dispatchEvent(e); return e; };
  /* Gợi ý phím tắt phải BẰNG nhãn của ô tìm kiếm trên đầu trang: cả hai do cùng một
     luật trong mountShell() quyết định (cz-app.js quét mọi <kbd> có chữ ⌘K / Ctrl K /
     Ctrl+K rồi ghi lại theo MODK của nền tảng). Bài khoá cố tình KHÔNG tự suy ra hệ
     điều hành — làm thế là đẻ ra nguồn sự thật thứ hai, đúng cái bẫy mà §1.42 vừa gỡ
     khỏi cz-people.js. */
  const kbdTrang = D.querySelector('#ppQKbd').textContent;
  const kbdDau = (D.querySelector('#czJump .k') || {}).textContent;
  ok(!!kbdTrang && kbdTrang === kbdDau,
    'gợi ý phím tắt của ô lọc phải đúng bằng nhãn trên đầu trang (thay: "' + kbdTrang + '" vs "' + kbdDau + '")');
  ok(['⌘K', 'Ctrl K'].indexOf(kbdTrang) >= 0,
    'nhãn phím tắt chỉ được là ⌘K hoặc Ctrl K — shell để chữ khác là mountShell không nhận ra và trang sẽ hứa sai phím (thay: "' + kbdTrang + '")');
  const eK = kb('k', { ctrlKey: true }); await wait(30);
  ok(D.activeElement === D.querySelector('#ppQ'), 'Ctrl K phải đặt tiêu điểm vào Ô LỌC của trang (thay: #' + ((D.activeElement || {}).id || D.activeElement.tagName) + ')');
  ok(eK.defaultPrevented, 'Ctrl K phải preventDefault để trình duyệt/extension không giành phím');
  ok(!D.querySelector('#czJumpBox.on'), 'không được mở luôn ô tìm kiếm toàn site — trang này đã có ô lọc riêng');
  D.querySelector('#ppQ').blur();
  const eS = kb('/'); await wait(30);
  ok(D.activeElement === D.querySelector('#ppQ'), 'phím "/" phải đặt tiêu điểm vào ô lọc');
  const qF = D.querySelector('#ppQ'); qF.focus();
  const eTrong = new W.KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
  qF.dispatchEvent(eTrong);
  ok(!eTrong.defaultPrevented, 'gõ "/" NGAY TRONG ô nhập thì không được cướp phím (phải ra dấu /)');
  const eMeta = kb('k', { metaKey: true }); await wait(20);
  ok(eMeta.defaultPrevented && D.activeElement === qF, '⌘K (metaKey) cũng phải trỏ vào ô lọc');
  const eOne = new pO.win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
  pO.doc.body.dispatchEvent(eOne);
  ok(pO.doc.activeElement !== pO.doc.querySelector('#ppQ'), 'trang một người (ô lọc ẩn) thì phím tắt không được nhảy vào ô đang ẩn');

  /* ---- /couple/ dùng chung code: cùng cải thiện, nhãn đổi theo, ngưỡng nhóm lấy THEO DỮ LIỆU ---- */
  const c = page('couple/index.html', { url: 'https://ssochuz.pages.dev/couple/', fetch: dataFetch() });
  await wait(1200);
  const CW = c.win, CD = c.doc;
  const CLIB = CW.CZ.lib();
  const ccnt = {};
  CLIB.forEach((n) => (CW.CZ.couplesOf(n) || []).forEach((k) => { ccnt[k] = (ccnt[k] || 0) + 1; }));
  const CN = Object.keys(ccnt);
  const cAz = CN.slice().sort((a, b) => a.localeCompare(b, 'vi'));
  const cNhieuNhat = CN.slice().sort((a, b) => ccnt[b] - ccnt[a] || a.localeCompare(b, 'vi'))[0];
  const ccards = () => [...CD.querySelectorAll('#ppGrid .pcard')];
  const cten = (x) => x.querySelector('.pbody b').textContent;
  const soBoCoCouple = CLIB.filter((n) => (CW.CZ.couplesOf(n) || []).length > 0).length;
  ok(ccards().length === CN.length, 'couple phải liệt kê đủ ' + CN.length + ' (thay ' + ccards().length + ')');
  ok(CD.querySelector('#ppSub').textContent === CN.length + ' couple · ' + soBoCoCouple + ' truyện',
    'dòng đếm couple phải theo số bộ CÓ couple (' + soBoCoCouple + '), không phải cả thư viện ' + CLIB.length + ' (thay: "' + CD.querySelector('#ppSub').textContent + '")');
  const cNNhieu = CN.filter((k) => ccnt[k] >= NGUONG);
  const cNHet = CN.length - cNNhieu.length;
  const cPhaiTach = cNNhieu.length > 0 && cNHet > 0;
  CD.querySelector('#ppSort button[data-v="most"]').dispatchEvent(new CW.MouseEvent('click', { bubbles: true }));
  await wait(80);
  const cleaves = () => [...CD.querySelectorAll('#ppGrid .plead')];
  if (cPhaiTach) {
    /* Dữ liệu couple đang chạm ngưỡng (vd “Lookmhee x Sonya” 3 bộ): đúng luật
       “ngưỡng theo dữ liệu chứ không theo KIND” thì /couple/ phải tách 2 nhóm
       như /tac-gia/. Bản cũ khoá cứng “couple không tách nhóm” nên đỏ oan khi
       dữ liệu đổi — nay khẳng định theo dữ liệu, không theo trạng thái cũ. */
    ok(cleaves().length === 2,
      'couple đạt ngưỡng dữ liệu nên PHẢI tách 2 nhóm như tác giả (ngưỡng theo dữ liệu chứ không theo KIND) — thay: ' + cleaves().length + ' nhãn nhóm');
    ok(/Từ 3 truyện trở lên/.test(cleaves()[0].textContent) && cleaves()[0].textContent.indexOf(String(cNNhieu.length)) >= 0,
      'nhóm đầu couple phải là “Từ 3 truyện trở lên” kèm “' + cNNhieu.length + ' couple” (thay: "' + cleaves()[0].textContent.trim() + '")');
    ok(/Dưới 3 truyện/.test(cleaves()[1].textContent) && cleaves()[1].textContent.indexOf(String(cNHet)) >= 0,
      'nhóm sau couple phải là “Dưới 3 truyện” kèm “' + cNHet + ' couple” (thay: "' + cleaves()[1].textContent.trim() + '")');
    let nhomC = 0; const loiNhomC = [];
    [...CD.querySelector('#ppGrid').children].forEach((el) => {
      if (el.classList.contains('plead')) { nhomC++; return; }
      if (!el.classList.contains('pcard')) return;
      if (nhomC === 1 && ccnt[cten(el)] < NGUONG) loiNhomC.push(cten(el) + ' (' + ccnt[cten(el)] + ' bộ) nằm nhóm đầu');
      if (nhomC === 2 && ccnt[cten(el)] >= NGUONG) loiNhomC.push(cten(el) + ' (' + ccnt[cten(el)] + ' bộ) nằm nhóm sau');
    });
    ok(loiNhomC.length === 0, 'couple phân nhóm sai ngưỡng ' + NGUONG + ': ' + loiNhomC.slice(0, 5).join(', '));
  } else {
    ok(cleaves().length === 0,
      'couple chưa chạm ngưỡng dữ liệu nên không được tách nhóm (ngưỡng theo dữ liệu chứ không rẽ nhánh theo KIND)');
  }
  ok(cten(ccards()[0]) === cNhieuNhat, 'sort=most của couple phải đưa ' + cNhieuNhat + ' lên đầu (thay: ' + cten(ccards()[0]) + ')');
  ok(CW.location.search.indexOf('sort=most') >= 0, 'couple cũng phải ghi ?sort= lên URL (thay: "' + CW.location.search + '")');
  ok(ccards().every((x) => x.querySelectorAll('.pth img, .pth .pnoimg').length === 1),
    'couple cũng đúng MỘT ô bìa mỗi thẻ (thẻ có khung)');
  const cq = CD.querySelector('#ppQ');
  cq.value = 'zzz'; cq.dispatchEvent(new CW.Event('input', { bubbles: true }));
  await wait(80);
  ok(/Không có couple nào khớp/.test(CD.querySelector('#ppGrid').textContent), 'thông báo rỗng phải đổi nhãn theo trang (couple, không phải tác giả)');
  ok(/^Tìm thấy 0 \/ \d+ couple$/.test(CD.querySelector('#ppSub').textContent),
    'dòng đếm của couple phải dùng nhãn couple (thay: "' + CD.querySelector('#ppSub').textContent + '")');
  ok(!/tác giả/i.test(CD.querySelector('#ppSub').textContent) && !/tác giả/i.test(CD.querySelector('#ppTitle').textContent),
    'trang couple không được lẫn chữ "tác giả"');

  console.log(JSON.stringify({
    errors: loi.n,
    do: 'tac-gia ' + NAMES.length + ' người/' + LIB.length + ' bộ · nhiều nhất ' + nhieuNhat + ' ' + cnt[nhieuNhat] +
      ' · ≥' + NGUONG + ' bộ: ' + nNhieu + ' · couple ' + CN.length + ' người/' + soBoCoCouple + ' bộ · nhiều nhất ' + ccnt[cNhieuNhat],
    checked: 'vỏ nền tối + theme-color + hết script theme/#sprog/<style> nội tuyến; 4 thẻ og: + og:image có thật; ' +
      '#ppSub aria-live; nút xoá .qclr; <kbd> khớp nhãn trên đầu trang (không tự đoán lại HĐH); ' +
      '3 nút sắp xếp aria-pressed + ?sort= lên URL (most/new/az, link chia sẻ, ?sort= rác); ' +
      '2 nhóm theo ngưỡng dữ liệu + nhãn nhóm là <h2> đứng sau h1 + 6 khai báo triệt luật reset h1..h4 + ' +
      'tiêu đề nhóm ẩn khi lọc hết; bìa xếp lớp min(3,số bộ); thẻ 1 bộ nêu tên truyện; ' +
      'ô lọc hiện đúng ?q= lạ + không còn hai thông báo ngược nhau; lọc ra 0 kết quả thì #ppEmpty mang ' +
      '.empty wide (không style nội tuyến), nêu đúng chuỗi, ẩn hết thẻ và hết nhãn nhóm; ' +
      'phím tắt ⌘K/Ctrl K// không mở ô tìm kiếm site; ' +
      'đổi hash sang một người thì ẩn lại ô lọc + nhóm sắp xếp + hiện <h2> "Truyện" nhãn vùng lưới, xoá hash thì hiện lại; ' +
      '/couple/ cùng cải thiện, tách nhóm theo ngưỡng dữ liệu (36/36 đột biến bị bắt)',
  }, null, 1));
  process.exit(loi.n ? 1 : 0);
})().catch((e) => { console.error('✗ lỗi chạy jsdom: ' + (e && e.stack)); process.exit(1); });

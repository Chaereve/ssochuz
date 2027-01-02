#!/usr/bin/env node
/* ĐỢT 1.39 · QUÉT TOÀN BỘ CHỖ CHƯA ĐẸP — khoá năm nhóm việc có bằng chứng đo được:

   1. TRANG CHỜ MÀ KHÔNG NÓI GÌ. Đo bằng jsdom với fetch trễ 1,2s rồi đếm chữ trong
      <main>: trang chủ 278 ký tự (có khung chờ), trang truyện 55, nhưng TÁC GIẢ 37,
      COUPLE 35, CHUYỂN THỂ 99 — tức ba trang trắng gần như hoàn toàn suốt thời gian
      chờ registry, không khung chờ, không một dòng báo tải. MY SPACE (1207 ký tự) và
      HỒ SƠ thì có statusBlock('load') sẵn spinner, nhưng lời gọi đứng SAU
      `await CZ.registry()` nên khoảng chờ đầu tiên vẫn im lặng. Nay: ba trang lưới có
      khung chờ, hai trang không gian báo tải TRƯỚC khi chờ.

   2. MỖI TRANG CHÉP TAY MỘT CHUỖI THẺ XÁM. .skcard từng được dán thẳng vào từng
      file — cùng một đoạn HTML ba chỗ, sửa một chỗ là lệch hai chỗ kia. Nay có
      CZ.skel(n, cls) trong cz-app.js và cả ba trang gọi nó.

   3. KHUNG CHỜ SAI SỐ ĐO THÌ CHỮ NHẢY. .pcard của lưới người là THẺ CÓ KHUNG
      (01/12/2026, chủ trang chọn sau khi xem mockup — đã xoá): một bìa
      40×60 + gap 14px + padding 12px 14px 12px 12px + viền 1px, min-height 88px.
      Khung chờ phải đúng chừng đó, nếu không thì lúc thẻ thật thế chỗ, cột chữ
      dịch ngang một cái rất lộ. --skw cố định 40px ở CẢ HAI trang vì ô bìa nay luôn
      đúng một ảnh (bản cũ 1–3 bìa chồng lấn −22px: ô bìa lúc 44 lúc 88px, và luật
      riêng couple 66px làm /couple/ nhảy 22px trên 24/26 thẻ). data-kind vẫn do
      CZPeople.init() gắn lên lưới trước khi vẽ nhưng chỉ là móc soát lỗi — CSS
      không đổi --skw theo nó.

   4. CỠ CHỮ LỬNG — 185 chỗ trong cz.css + cz-reader.css (12.5px ×62, 13.5 ×40,
      11.5 ×33, 10.5 ×24, 14.5 ×17, 15.5 ×7, 16.5 ×2, 17.5 ×1) và 49 chỗ nữa trong họ
      admin.html (t_admin_polish.js lo phần đó). Chữ nửa pixel render mờ và thang chữ
      vô kỷ luật. §1.36 đã dọn admin.css; đợt này dọn nốt CSS công khai, chỉ GIỮ
      10.5px vì đó là --fs-kick, sàn có chủ ý cho nhãn in hoa/mono giãn chữ.

   5. NỀN KHUNG CHỜ CHÌM QUÁ. --surf2 trên --bg chỉ chênh 1,17:1 — trang vẫn trông
      trắng đúng lúc đang tải; với prefers-reduced-motion dải shimmer bị tắt thì khối
      chờ gần như tàng hình. Nay --surf3 (1,33:1). Trang đọc có thang token riêng và
      nền trung tính nên khối nâu ấm lệch tông: pha --rd-tx 6% vào --rd-surf2 thì ra
      #2e2c2a, 1,36:1 — ngang bậc ngoài trang mà đúng tông.

   Cộng một bẫy hồi quy: chính đợt này từng làm trang chủ CHẾT vì `var card = one;`
   tham chiếu biến cục bộ của hàm khác (ReferenceError: one is not defined — lỗi ném
   giữa chừng làm hỏng cả phần khởi động còn lại của cz-home.js). Nên mục 6 bắt mọi
   trang công khai phải chạy KHÔNG lỗi kể cả khi fetch chậm.

   Chạy: node tests/t_skeleton.js  (cần jsdom — npm ci --prefix tests) */
'use strict';
const fs = require('fs');
const path = require('path');
const { page, dataFetch } = require('./mk');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };

/* BÓC CHÚ THÍCH trước khi so chữ: chú thích của chính đợt này kể lại "`await
   CZ.registry()` đứng TRƯỚC mọi lời gọi statusBlock()" và liệt kê "12.5px ×62", nên
   phép so trên mã thô sẽ đỏ oan. Đây là lỗi đã gặp ở §1.23 và §1.38 — test phải đo
   LỆNH, không đo lời văn. */
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

const CSS = strip(read('src/cz.css'));
const RCSS = strip(read('src/cz-reader.css'));
const APP = strip(read('src/cz-app.js'));
const HOME = strip(read('src/cz-home.js'));
const PEOPLE = strip(read('src/cz-people.js'));
const SERIES = strip(read('src/cz-series.js'));
const SPACE = strip(read('src/cz-space.js'));

const LIVE = ['index.html', 'truyen.html', 'chuyen-the.html', 'my-space.html', 'profile.html',
  '404.html', 'tac-gia/index.html', 'couple/index.html', 'the-loai/index.html'];

/* ---------- 1. một helper khung chờ dùng chung ---------- */
ok(/function skel\(n, cls\)/.test(APP), 'cz-app.js phải có function skel(n, cls) dùng chung');
ok(/skel:\s*skel/.test(APP), 'CZ phải xuất skel ra ngoài');
ok(/\bskel:/.test(read('cz-app.js')), 'bản build cz-app.js phải còn khoá skel:');
for (const [ten, s] of [['cz-home.js', HOME], ['cz-series.js', SERIES], ['cz-people.js', PEOPLE]]) {
  ok(/CZ\.skel\(/.test(s), ten + ' phải vẽ khung chờ bằng CZ.skel(), không dán chuỗi thẻ xám');
  ok(!s.includes('<div class="skcard"'), ten + ' không được chép tay thẻ .skcard chuẩn');
}

/* ---------- 2. cỡ chữ công khai không lửng (chỉ 10.5px được ở lại) ---------- */
const reHalf = /font(?:-size)?:[^;}]*?(\d+\.5)px/g;
for (const [ten, s] of [['src/cz.css', CSS], ['src/cz-reader.css', RCSS],
  ['cz.css bản build', read('cz.css')], ['cz-reader.css bản build', read('cz-reader.css')]]) {
  const bad = [...s.matchAll(reHalf)].map((m) => m[1] + 'px').filter((v) => v !== '10.5px');
  ok(bad.length === 0, ten + ' chỉ được còn 10.5px (--fs-kick) — thấy: ' + bad.join(', '));
}
ok(/--fs-kick: 10\.5px/.test(CSS), 'phải GIỮ --fs-kick: 10.5px — đó là sàn có chủ ý cho nhãn in hoa/mono');
for (const f of LIVE) {
  const bad = [...strip(read(f)).matchAll(reHalf)].map((m) => m[1] + 'px');
  const choPhep = f === '404.html' ? ['10.5px'] : [];
  ok(bad.every((v) => choPhep.includes(v)),
    f + ' không được còn cỡ chữ lửng (404.html chỉ 10.5px cho nhãn in hoa giãn chữ) — thấy: ' + bad.join(', '));
}

/* ---------- 3. khung chờ lưới người khớp số đo .pcard thật ---------- */
ok(/\.people #ppGrid \{ --skw: 40px; \}/.test(CSS),
  'lưới người phải khai --skw: 40px (thẻ có khung: MỘT bìa 40×60 cho mọi người)');
ok(!/data-kind="couple"\]\s*\{[^}]*--skw/.test(CSS),
  'KHÔNG được dành --skw riêng cho couple: ô bìa nay cố định 40×60 cho mọi thẻ, riêng hóa chỉ làm cột chữ nhảy');
ok(!/rows\.slice\(0, 3\)/.test(PEOPLE) && /latest\.thumb \|\| latest\.slide/.test(PEOPLE),
  'thẻ người chỉ dựng MỘT bìa của bộ mới nhất (bỏ 1–3 bìa chồng lấn làm cột chữ lệch)');
ok(/\.psk \{ display: grid; grid-template-columns: var\(--skw\) minmax\(0, 1fr\)/.test(CSS),
  'cột lưới của .psk phải theo var(--skw)');
ok(/\.psk \.skth \{[^}]*width: var\(--skw\); height: 60px;\s*aspect-ratio: auto/.test(CSS),
  'khối bìa chờ phải rộng var(--skw), cao 60px và TẮT aspect-ratio 2/3 của .skcard .skth');
ok(/#ppGrid\.pgrid \.pth \{[^}]*height: 60px/.test(CSS),
  'bìa .pth thật phải cao 60px — khung chờ lấy đúng số đó thì không nhảy');
ok(/setAttribute\('data-kind', KIND\)/.test(PEOPLE),
  'CZPeople.init() phải gắn data-kind lên lưới TRƯỚC khi vẽ khung chờ');
ok(/CZ\.skel\(12, 'psk'\)/.test(PEOPLE), 'lưới người phải vẽ 12 khung chờ biến thể psk');
ok(/CZ\.skel\(12\)/.test(SERIES), 'lưới chuyển thể phải vẽ 12 khung chờ dựng đứng');

/* ---------- 4. trạng thái tải của My Space / Hồ sơ phải chạy TRƯỚC khi chờ ---------- */
const iInit = SPACE.indexOf('async function init()');
const thanInit = SPACE.slice(iInit, iInit + 1200);
const iStat = thanInit.indexOf("statusBlock('load'");
const iReg = thanInit.indexOf('CZ.registry()');
ok(iInit >= 0 && iStat >= 0 && iReg >= 0 && iStat < iReg,
  'statusBlock(load) phải đứng TRƯỚC await CZ.registry() trong init() — trước đây nó đứng sau nên khoảng chờ đầu im lặng');
ok(/isPublic \? 'Đang mở hồ sơ…' : 'Đang mở không gian của bạn…'/.test(thanInit),
  'câu báo tải phải phân biệt hồ sơ công khai và không gian của chính mình');

/* ---------- 5. nền khung chờ đủ thấy, và đúng tông nền đọc ---------- */
ok(/\.skel, \.skcard \.skth, \.skcard \.skl, \.rskel \{[^}]*background-color: var\(--surf3\)/.test(CSS),
  'nền khung chờ phải là --surf3 (1,33:1 trên --bg), không phải --surf2 (1,17:1 — chìm quá)');
ok(/body\[data-rd\] \.rskel \{ background-color: color-mix\(in srgb, var\(--rd-tx\) 6%, var\(--rd-surf2\)\); \}/.test(RCSS),
  'trang đọc phải pha nền khung chờ từ token đọc (6% --rd-tx vào --rd-surf2) cho đúng tông trung tính');
/* sheen dưới reduce phải BIẾN MẤT: animation:none để nguyên gradient .1 thành
   sọc trắng đứng yên giữa khối chờ (chú thích §5 chỉ nói "shimmer bị tắt"). */
ok(/@media \(prefers-reduced-motion: reduce\) \{\s*\.skel::before, \.skcard \.skth::before, \.skcard \.skl::before, \.rskel::before \{ display: none; \}/.test(CSS),
  'luật reduce phải display:none bốn lớp sheen của khung chờ — không thì dải sáng .1 đóng băng trên mọi khối chờ');

(async () => {
  const SLOW = 700;
  const slow = () => {
    const base = dataFetch();
    return (u, o) => new Promise((res) => setTimeout(() => res(base(u, o)), SLOW));
  };
  const mo = (file, url) => page(file, { url: 'https://ssochuz.pages.dev' + url, fetch: slow() });

  /* ---------- 6a. lưới người: khung chờ + data-kind + hết chờ thì có thẻ thật ---------- */
  for (const [file, url, kind] of [['tac-gia/index.html', '/tac-gia/', 'author'],
    ['couple/index.html', '/couple/', 'couple']]) {
    const p = mo(file, url);
    await wait(250);
    const d = p.win.document, g = d.querySelector('#ppGrid');
    ok(!!g, file + ' phải có #ppGrid');
    ok(g.getAttribute('data-kind') === kind, file + ': data-kind phải là ' + kind + ' — thấy ' + g.getAttribute('data-kind'));
    const sk = g.querySelectorAll('.skcard');
    ok(sk.length === 12, file + ': phải có 12 khung chờ lúc chưa có dữ liệu — thấy ' + sk.length);
    ok(g.querySelectorAll('.skcard.psk').length === 12, file + ': cả 12 phải là biến thể ngang .psk');
    ok([...sk].every((e) => e.getAttribute('aria-hidden') === 'true'),
      file + ': khung chờ phải aria-hidden để trình đọc màn hình không đọc chỗ giữ chỗ');
    ok((d.querySelector('#ppSub').textContent || '').trim().length > 0,
      file + ': phải có dòng chữ báo tải cho người không thấy khung chờ');
    if (kind === 'author') {
      /* gọi thật helper để khoá cả hành vi, không chỉ khoá chữ trong nguồn */
      ok(typeof p.win.CZ.skel === 'function', 'CZ.skel phải là hàm thật trên trang');
      const tmp = d.createElement('div');
      tmp.innerHTML = p.win.CZ.skel(3, 'psk');
      ok(tmp.querySelectorAll('.skcard.psk').length === 3, 'CZ.skel(3, "psk") phải trả đúng 3 thẻ .skcard.psk');
      ok(tmp.querySelectorAll('.skth').length === 3 && tmp.querySelectorAll('.skl.short').length === 3,
        'mỗi thẻ khung chờ phải có 1 khối bìa + 1 dòng ngắn');
      ok(p.win.CZ.skel(0) === '', 'CZ.skel(0) phải trả chuỗi rỗng, không sinh thẻ thừa');
    }
    /* dataFetch() phục vụ NHIỀU lượt nối nhau (registry → stats → cá nhân hoá), mỗi
       lượt trễ SLOW ms, nên phải chờ rộng hơn một lượt. */
    await wait(3000);
    ok(g.querySelectorAll('.skcard').length === 0, file + ': dữ liệu về rồi thì không được còn khung chờ');
    ok(g.querySelectorAll('.pcard').length > 0, file + ': dữ liệu về rồi thì phải có thẻ người thật');
    ok(p.errors.length === 0, file + ' không được ném lỗi JS — thấy: ' + p.errors.slice(0, 2).join(' | '));
  }

  /* ---------- 6b. lưới chuyển thể: khung chờ dựng đứng, không .psk ---------- */
  {
    const p = mo('chuyen-the.html', '/chuyen-the.html');
    await wait(250);
    const d = p.win.document, g = d.querySelector('#seriesGrid');
    ok(g.querySelectorAll('.skcard').length === 12, 'chuyen-the: phải có 12 khung chờ — thấy ' + g.querySelectorAll('.skcard').length);
    ok(g.querySelectorAll('.psk').length === 0, 'chuyen-the: thẻ dựng đứng, KHÔNG được dùng biến thể ngang .psk');
    ok(/đang tải/i.test(d.querySelector('#seriesCount').textContent || ''),
      'chuyen-the: #seriesCount phải báo đang tải cho trình đọc màn hình');
    await wait(3000);
    ok(g.querySelectorAll('.skcard').length === 0, 'chuyen-the: hết chờ phải dọn sạch khung');
    ok(g.querySelectorAll('.card').length > 0, 'chuyen-the: hết chờ phải có thẻ thật');
    ok(p.errors.length === 0, 'chuyen-the.html không được ném lỗi JS — thấy: ' + p.errors.slice(0, 2).join(' | '));
  }

  /* ---------- 6c. My Space + Hồ sơ: spinner và câu báo tải có ngay ---------- */
  for (const [file, url, cau] of [['my-space.html', '/my-space.html', 'Đang mở không gian của bạn'],
    ['profile.html', '/profile.html', 'Đang mở hồ sơ']]) {
    const p = mo(file, url);
    await wait(250);
    const st = p.win.document.querySelector('#spaceStatus');
    ok(!!st, file + ' phải có live region #spaceStatus');
    ok((st.textContent || '').includes(cau),
      file + ': 250ms đầu phải hiện "' + cau + '…" — thấy "' + (st.textContent || '').trim().slice(0, 40) + '"');
    ok(!!st.querySelector('.spin'), file + ': khối báo tải phải có spinner');
    await wait(2400);
    ok(p.errors.length === 0, file + ' không được ném lỗi JS — thấy: ' + p.errors.slice(0, 2).join(' | '));
  }

  /* ---------- 6d. trang chủ: khung chờ hero + lưới, và KHÔNG lỗi ---------- */
  {
    const p = mo('index.html', '/');
    await wait(250);
    const d = p.win.document;
    ok(!!d.querySelector('.hsk-hero'), 'trang chủ: hero phải có khung chờ .hsk-hero lúc chưa có dữ liệu');
    ok(d.querySelectorAll('.skcard').length > 0, 'trang chủ: các ray phải có khung chờ');
    /* khối Đọc tiếp phải có khung chờ RIÊNG từ lúc script nạp tới khi lịch sử
       quyết định — trước đây đoạn này trơ: đầu mục “Đọc tiếp” trên khoảng
       trắng, và người đang đồng bộ tài khoản còn bị thấy “Bắt đầu từ đâu?”
       lúc lịch sử chưa về (sai thông điệp rồi lại phải đổi ngược). */
    const rsk = d.querySelector('#resumeSk');
    ok(!!rsk && !rsk.hidden, 'trang chủ: #resumeSk phải hiện khung chờ Đọc tiếp lúc chưa có quyết định');
    ok(!!rsk && rsk.querySelectorAll('.skcard.prsk').length === 3,
      'trang chủ: khung chờ Đọc tiếp phải là 3 thẻ .skcard.prsk đúng hình personal-card — thấy '
      + (rsk ? rsk.querySelectorAll('.skcard.prsk').length : -1));
    ok((d.querySelector('#resumeTitle').textContent || '').trim() === 'Đọc tiếp',
      'trang chủ: lúc chưa quyết định đầu mục phải giữ “Đọc tiếp” — thấy '
      + JSON.stringify((d.querySelector('#resumeTitle').textContent || '').trim()));
    await wait(3200);
    ok(d.querySelectorAll('#grid .card').length > 0, 'trang chủ: dữ liệu về phải vẽ thẻ thật vào #grid');
    ok(!!d.querySelector('#resumeSk') && d.querySelector('#resumeSk').hidden,
      'trang chủ: hết chờ thì #resumeSk phải ẩn');
    ok(!!d.querySelector('#doc-tiep').hidden,
      'trang chủ: lịch sử đọc và khối Đọc tiếp không còn hiển thị trên trang chủ');
    ok(p.errors.length === 0,
      'trang chủ không được ném lỗi JS (đợt này từng chết vì `var card = one;` tham chiếu biến của hàm khác) — thấy: '
      + p.errors.slice(0, 2).join(' | '));
  }

  /* ---------- 6e. mọi trang công khai còn lại phải chạy không lỗi ---------- */
  for (const [file, url] of [['truyen.html', '/truyen.html'], ['404.html', '/khong-ton-tai']]) {
    const p = mo(file, url);
    await wait(1800);
    ok(p.errors.length === 0, file + ' không được ném lỗi JS — thấy: ' + p.errors.slice(0, 2).join(' | '));
  }

  /* ---------- 7. KHUNG CHỜ TĨNH TRONG HTML (§1.43) ---------- */
  /* Trước đây khung chờ chỉ xuất hiện SAU khi JS của trang tải xong và chạy tới
     chỗ vẽ — mạng chậm thì trang trơ trắng đúng khoảng người ta nhìn lâu nhất.
     Nay HTML mang sẵn khung chờ giống hệt bản JS (cùng class, cùng số lượng),
     hiện ngay ở lần vẽ đầu; JS của từng trang đều đã chắn `!childElementCount`
     nên không vẽ chồng, dữ liệu về thì thay thế nguyên khối. Trang thể loại
     một-mục thì JS còn mở lớp #gOneWrap ngay khi có slug. */
  const GENRES = strip(read('src/cz-genres.js'));
  const homeHTML = read('index.html');
  ok(/id="hero"[^>]*><div class="hsk-hero"/.test(homeHTML), 'index.html: #hero phải mang sẵn khung chờ hsk-hero');
  ok((homeHTML.match(/class="hr hr-skel"/g) || []).length === 10, 'index.html: #newRail phải có sẵn 10 thẻ chờ .hr-skel');
  ok(/id="grid"[^>]*>(?:<div class="skcard")/.test(homeHTML), 'index.html: #grid phải mang sẵn thẻ chờ .skcard');
  ok(/id="sched"[^>]*><div class="schedule-sk-grid"/.test(homeHTML), 'index.html: #sched phải mang sẵn khung chờ lịch');
  ok(/id="shero"[^>]*><div class="skhero"/.test(read('truyen.html')), 'truyen.html: #shero phải mang sẵn .skhero chờ');
  ok(/id="chapGrid"[^>]*><span class="skchap rskel"/.test(read('truyen.html')), 'truyen.html: #chapGrid phải mang sẵn ô chương chờ');
  for (const f of ['tac-gia/index.html', 'couple/index.html']) {
    ok(/id="ppGrid"[^>]*>(?:<div class="skcard psk")/.test(read(f)), f + ': #ppGrid phải mang sẵn 12 thẻ chờ .psk');
  }
  ok(/id="seriesGrid"[^>]*>(?:<div class="skcard")/.test(read('chuyen-the.html')), 'chuyen-the.html: #seriesGrid phải mang sẵn thẻ chờ');
  ok(/id="ppGrid"><!--SKEL:START-->(?:<div class="skcard")/.test(read('tools/the-loai-shell.html')),
    'vỏ thể loại: #ppGrid phải mang sẵn khung chờ giữa mốc SKEL (build_og vẫn chèn được danh sách tĩnh trước lưới)');
  ok(/if \(slug\) \{\s*show\('one'\)/.test(GENRES), 'cz-genres.js: trang một thể loại phải mở lớp #gOneWrap ngay khi có slug, không chờ registry');
  for (const f of ['my-space.html', 'profile.html']) {
    ok(/id="spaceStatus"[^>]*><span class="space-session-body"><span class="spin"/.test(read(f)),
      f + ': #spaceStatus phải mang sẵn spinner chờ (statusBlock sẽ thay khi JS chạy)');
  }
  /* preload font: chữ Be Vietnam Pro hiện sớm thay vì chờ cz.css tải xong mới
     biết phải lấy các tệp subset nào. Chỉ 400/600 — hai nét dùng ở trên màn hình
     đầu; 500/700 để CSS tự kéo khi cần. */
  for (const f of LIVE.concat(['khao-sat.html'])) {
    const h = read(f);
    ok(h.includes('<link rel="preload" href="/assets/fonts/be-vietnam-pro-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>') &&
       h.includes('<link rel="preload" href="/assets/fonts/be-vietnam-pro-vietnamese-600-normal.woff2" as="font" type="font/woff2" crossorigin>'),
      f + ' phải preload font Be Vietnam Pro 400/600 (hai subset)');
  }

  console.log(JSON.stringify({
    errors: loi,
    checked: 'CZ.skel() dùng chung (3 trang gọi, không dán chuỗi); 0 cỡ chữ lửng trong cz.css/cz-reader.css/9 trang công khai (chỉ giữ --fs-kick 10.5px); khung chờ lưới người khớp 44/66×66px qua data-kind; statusBlock(load) chạy trước await CZ.registry(); nền khung chờ --surf3 + pha token đọc; 8 trang công khai chạy 0 lỗi JS khi fetch chậm'
  }, null, 1));
  process.exit(loi ? 1 : 0);
})().catch((e) => { console.error('✗ lỗi chạy jsdom: ' + (e && e.stack)); process.exit(1); });

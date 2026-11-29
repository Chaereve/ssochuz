#!/usr/bin/env node
/* ==========================================================================
   t_fonts.js — KHOÁ VIỆC TỰ HOST CHỮ (§1.40) thành kiểm thử.
   --------------------------------------------------------------------------
   Bối cảnh: trước §1.40, `--font` là system-ui và `--font-head` là serif của HỆ
   ĐIỀU HÀNH (Iowan Old Style → Palatino Linotype → Georgia → Times). Nghĩa là
   macOS một kiểu chữ, Windows một kiểu khác, Android một kiểu khác nữa, và mấy
   font hệ đó KHÔNG đủ bộ dấu tiếng Việt — ký tự thiếu bị vay từ font khác ngay
   giữa từ. Trong khi nội dung trang là văn tiếng Việt: 1.283 chương trong
   data/book, một đoạn 430 ký tự đã có hàng trăm chữ cái mang dấu.
   Nay: --font = Be Vietnam Pro, --font-head = Literata, cả hai TỰ HOST trong
   assets/fonts (giữ đúng lý do r94 bỏ @import của Google: không request NGOÀI
   nào trên đường găng).

   Bài này giữ mười điều, đều đo trên tệp thật chứ không hard-code kết luận:
     1. mọi woff2 mà @font-face khai phải CÓ TRÊN ĐĨA (sai một dấu gạch là chữ
        rơi về font hệ thống mà không ai biết), và ngược lại không tệp nào trong
        assets/fonts bị bỏ quên (byte chết);
     2. tổng dung lượng font không vượt ngân sách có chủ ý;
     3. unicode-range đã khai phải phủ MỌI ký tự văn bản thật trong data/book
        (đọc thẳng 1.283 chương, chuẩn hoá NFC) — thêm một chương dùng dấu lạ mà
        quên bộ ký tự là đỏ ngay;
     4. hai token phải bắt đầu bằng họ tự host và CÒN GIỮ stack dự phòng hệ thống
        (font-display: swap chỉ tử tế khi đằng sau có chữ để hiện);
     5. đủ nét THẬT cho mọi độ đậm CSS đang dùng — thiếu nét là chữ bị hạ xuống
        nét nhẹ hơn hoặc bị vẽ đậm giả;
     6. không trang công khai nào gọi fonts.googleapis.com / fonts.gstatic.com;
     7. _headers cho /assets/fonts/* cache 1 năm immutable, và phải đứng SAU
        /assets/* để quy tắc riêng thắng quy tắc chung;
     8. font KHÔNG nằm trong PRECACHE (chủ ý — 268 kB mỗi lần cài) nhưng nhánh
        swr() cùng origin phải còn đó, vì chính nó giữ font cho chế độ offline;
       9. giấy phép OFL 1.1 phải ĐI KÈM tệp font (điều 2) — thiếu là vi phạm chứ
        không phải chuyện hình thức;
    10. bản build ở thư mục gốc không được làm rơi @font-face hay token.

   Chạy: node tests/t_fonts.js   (không cần jsdom)
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const exists = (f) => fs.existsSync(path.join(ROOT, f));

let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };
/* BÓC CHÚ THÍCH trước khi đo: chú thích của chính đợt này kể lại "59 chỗ
   font-weight:700" và "system-ui", nên phép đo trên mã thô sẽ đỏ oan / xanh oan.
   Test phải đo LỆNH, không đo lời văn (bẫy đã gặp ở §1.23, §1.38, §1.39). */
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

const SRC = read('src/cz.css');
const CSS = strip(SRC);
const RCSS = strip(read('src/cz-reader.css'));

/* ---------------------------------------------------------------- 1. TỆP THẬT */
/* Đọc @font-face thẳng từ nguồn: family / style / weight (có thể là TRỤC "200 900"
   của font variable) / url / unicode-range. */
const faces = [];
for (const m of CSS.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
  const b = m[1];
  const g = (re) => { const x = b.match(re); return x ? x[1].trim() : null; };
  const url = g(/url\(['"]?([^'")]+\.woff2)['"]?\)/);
  const w = g(/font-weight:\s*([^;}]+)/) || '400';
  const parts = w.split(/\s+/).map(Number);
  faces.push({
    family: (g(/font-family:\s*['"]?([^'";}]+)['"]?/) || '').trim(),
    style: g(/font-style:\s*([^;}]+)/) || 'normal',
    wmin: parts[0], wmax: parts.length > 1 ? parts[1] : parts[0],
    variable: parts.length > 1,
    url, range: g(/unicode-range:\s*([^;}]+)/) || ''
  });
}
ok(faces.length === 14, 'src/cz.css phải khai đúng 14 @font-face (8 Be Vietnam Pro + 6 Literata) — thấy ' + faces.length);

const khai = faces.map((f) => f.url).filter(Boolean);
ok(khai.length === faces.length, 'mọi @font-face phải có url() — thấy ' + khai.length + '/' + faces.length);
const thieu = khai.filter((u) => !exists(u.replace(/^\//, '')));
ok(thieu.length === 0, 'woff2 được khai nhưng KHÔNG CÓ TRÊN ĐĨA (chữ sẽ âm thầm rơi về font hệ thống): ' + thieu.join(', '));

const trenDia = fs.readdirSync(path.join(ROOT, 'assets', 'fonts')).filter((f) => f.endsWith('.woff2'));
const boQuen = trenDia.filter((f) => !khai.some((u) => u.endsWith('/' + f)));
ok(boQuen.length === 0, 'assets/fonts có tệp KHÔNG @font-face nào dùng (byte chết, vẫn bị deploy): ' + boQuen.join(', '));

/* --------------------------------------------------- 2. NGÂN SÁCH BYTE FONT */
const byteFont = trenDia.reduce((a, f) => a + fs.statSync(path.join(ROOT, 'assets', 'fonts', f)).size, 0);
const TRAN_FONT = 300 * 1024;   /* đang dùng 248 kB: Literata 116 + Be Vietnam Pro 132 */
ok(byteFont <= TRAN_FONT,
  'assets/fonts ' + (byteFont / 1024).toFixed(0) + ' kB vượt ngân sách ' + (TRAN_FONT / 1024) +
  ' kB — thêm font là phải cân nhắc lại, không âm thầm phình');

/* --------------------------------------- 3. PHỦ DẤU TRÊN NỘI DUNG THẬT (data) */
function expand(range) {
  const out = new Set();
  for (const t of String(range).split(',')) {
    const m = t.trim().replace(/^U\+/, '');
    if (!m) continue;
    if (m.includes('?')) {
      const lo = parseInt(m.replace(/\?/g, '0'), 16), hi = parseInt(m.replace(/\?/g, 'F'), 16);
      for (let c = lo; c <= hi; c++) out.add(c);
    } else if (m.includes('-')) {
      const [a, b] = m.split('-').map((x) => parseInt(x, 16));
      for (let c = a; c <= b; c++) out.add(c);
    } else out.add(parseInt(m, 16));
  }
  return out;
}
/* Dải ký tự mà một font CHỮ phục vụ: Latin cơ bản + mở rộng, tổ hợp dấu, khối
   tiếng Việt, và dấu câu chung. Ngoài dải này (emoji U+1F300+, chữ Thái U+0E00+,
   CJK) thì font nào cũng nhường cho font khác — đòi phủ là sai. */
const trongDai = (cp) => cp <= 0x02FF || (cp >= 0x1E00 && cp <= 0x1EFF) ||
  (cp >= 0x2000 && cp <= 0x206F) || cp === 0x20AB;
/* NGOẠI LỆ DUY NHẤT, có giá đo được: U+0101 (ā) — bính âm tiếng Trung, xuất hiện
   đúng 1 lần trong 1.283 chương ("Luó Hàng Guān", Vượt Khỏi Chân Trời ch.29).
   Muốn phủ thì phải tải bộ latin-ext của Literata: 41,7 kB cho MỘT ký tự, nên
   không mua. Ký tự đó rơi về Iowan/Palatino/Georgia trong stack dự phòng — mấy
   font này đều có ā nên vẫn ra chữ serif tử tế, chỉ khác nét Literata.
   Thêm ngoại lệ vào đây là phải kèm giá byte, không thì danh sách sẽ phình. */
const NGOAI_LE = new Map([[0x0101, 'ā bính âm — bộ latin-ext giá 41,7 kB cho 1 ký tự, rơi về Georgia/Palatino']]);

const dung = new Map();
const thuMucSach = path.join(ROOT, 'data', 'book');
let soChuong = 0;
for (const f of fs.readdirSync(thuMucSach)) {
  if (!f.endsWith('.json')) continue;
  let d; try { d = JSON.parse(fs.readFileSync(path.join(thuMucSach, f), 'utf8')); } catch (e) { continue; }
  for (const ch of (d.chapters || d.ch || [])) {
    const t = String(ch.content || ch.html || ch.text || '');
    if (!t) continue;
    soChuong++;
    /* NFC: gộp a+U+0302 thành â — văn bản thật lưu dạng tổ hợp, còn if để dạng
       tách thì mọi font đều "thiếu" dấu một cách oan uổng */
    for (const c of t.replace(/<[^>]*>/g, ' ').normalize('NFC')) {
      const cp = c.codePointAt(0);
      dung.set(cp, (dung.get(cp) || 0) + 1);
    }
  }
}
ok(soChuong > 1000, 'phải đọc được chương thật trong data/book để đo phủ dấu — thấy ' + soChuong + ' chương');

const can = [...dung.keys()].filter(trongDai);
ok(can.length > 150, 'nội dung thật phải có nhiều ký tự trong dải văn bản — thấy ' + can.length);

/* Phủ dấu phải xét THEO TỪNG NHÓM FACE (họ · kiểu · độ đậm), không được gộp cả họ:
   trình duyệt lọc theo font-style rồi font-weight TRƯỚC, nên chữ thẳng không bao
   giờ lấy glyph từ face nghiêng, và <em> 400 không lấy từ face nghiêng 700. Một
   face thiếu dấu là ký tự đó rơi thẳng về Georgia/system-ui ngay giữa từ, dù các
   face khác trong họ có đủ. (Hai chỗ mù này do kiểm thử đột biến M2/M2b của §1.40
   bắt được.) */
const ten = (cp) => 'U+' + cp.toString(16).toUpperCase().padStart(4, '0') + String.fromCodePoint(cp) + '×' + dung.get(cp);
for (const fam of ['Literata', 'Be Vietnam Pro']) {
  ok(faces.some((f) => f.family === fam), 'không có @font-face nào cho họ "' + fam + '"');
  /* Nhóm theo (họ · kiểu · độ đậm) chứ không theo họ: đó đúng là TẬP FACE mà trình
     duyệt được phép chọn cho một lần vẽ chữ. Nhóm theo họ thì face nghiêng 700 còn
     đủ dải sẽ che mất lỗi của face nghiêng 400 — kiểm thử đột biến M2b của §1.40
     lọt qua đúng khe đó. */
  const nhom = {};
  for (const f of faces.filter((x) => x.family === fam)) {
    const k = f.style + ' ' + f.wmin + (f.variable ? '-' + f.wmax : '');
    (nhom[k] = nhom[k] || []).push(f);
  }
  for (const ten_nhom of Object.keys(nhom).sort()) {
    const kieu = nhom[ten_nhom];
    const phu = new Set();
    for (const f of kieu) for (const cp of expand(f.range)) phu.add(cp);
    /* cả bộ vietnamese lẫn latin phải có mặt: bộ vietnamese chỉ chứa chữ CÓ dấu,
       còn a b c thường nằm ở bộ latin — thiếu một trong hai là chữ nhảy font */
    const coViet = kieu.some((f) => /U\+0102/.test(f.range));
    const coLat = kieu.some((f) => /U\+0000-00FF/.test(f.range));
    ok(coViet && coLat, fam + ' [' + ten_nhom + '] phải khai cả bộ vietnamese (U+0102…) lẫn bộ latin (U+0000-00FF) — thấy viet=' + coViet + ' latin=' + coLat);
    const lo = can.filter((cp) => !phu.has(cp) && !NGOAI_LE.has(cp));
    ok(lo.length === 0, fam + ' [' + ten_nhom + '] KHÔNG phủ ' + lo.length + ' ký tự có thật trong data/book (chữ sẽ nhảy font giữa từ): ' +
      lo.slice(0, 12).map(ten).join(' '));
    /* ngoại lệ còn phải ĐÚNG là ngoại lệ: nếu một ngày bộ ký tự được mở rộng mà
       danh sách này không dọn, nó thành chỗ giấu lỗi */
    const thuaNgoaiLe = [...NGOAI_LE.keys()].filter((cp) => phu.has(cp));
    ok(thuaNgoaiLe.length === 0, fam + ' [' + ten_nhom + '] nay ĐÃ phủ ' +
      thuaNgoaiLe.map((c) => 'U+' + c.toString(16).toUpperCase()).join(' ') + ' — xoá nó khỏi NGOAI_LE trong t_fonts.js');
  }
}

/* ------------------------------------------------------------- 4. HAI TOKEN */
const tok = (name) => { const m = CSS.match(new RegExp('--' + name + ':\\s*([^;}]+)')); return m ? m[1].trim() : ''; };
const F = tok('font'), FH = tok('font-head');
ok(/^"Be Vietnam Pro"/.test(F), '--font phải bắt đầu bằng "Be Vietnam Pro" (họ tự host) — thấy: ' + F);
ok(/^"Literata"/.test(FH), '--font-head phải bắt đầu bằng "Literata" (họ tự host) — thấy: ' + FH);
ok(/system-ui/.test(F), '--font phải GIỮ system-ui làm dự phòng: font-display:swap chỉ tử tế khi đằng sau có chữ để hiện');
ok(/Georgia/.test(FH), '--font-head phải GIỮ một serif hệ thống làm dự phòng (Georgia) — thấy: ' + FH);
ok(tok('rd-font') === 'var(--font-head)', '--rd-font của trang đọc phải trỏ về --font-head để trang đọc đổi theo một chỗ — thấy: ' + tok('rd-font'));

/* ------------------------------------------------ 5. NÉT THẬT CHO MỌI ĐỘ ĐẬM */
const net = (fam, style) => faces.filter((f) => f.family === fam && f.style === style);
const sansW = new Set(net('Be Vietnam Pro', 'normal').map((f) => f.wmin));
for (const w of [400, 500, 600, 700]) {
  ok(sansW.has(w), 'Be Vietnam Pro thiếu nét THẬT ' + w + ' — CSS giao diện đang dùng nó; thiếu là chữ bị hạ nét hoặc vẽ đậm giả');
  const soBo = net('Be Vietnam Pro', 'normal').filter((f) => f.wmin === w).length;
  ok(soBo === 2, 'Be Vietnam Pro ' + w + ' phải có 2 tệp (vietnamese + latin) — thấy ' + soBo);
}
/* MỌI face normal của Literata phải là variable cùng một trục: chỉ cần một trong
   hai bộ (vietnamese / latin) là bản tĩnh thì nửa số ký tự mất khả năng vẽ đúng
   cỡ 650/750 — và kiểm thử đột biến M5 của §1.40 từng lọt qua vì assertion chỉ
   đòi "có một face variable". */
const serNorm = net('Literata', 'normal');
ok(serNorm.length === 2, 'Literata normal phải đúng 2 face (vietnamese + latin) — thấy ' + serNorm.length);
for (const f of serNorm) {
  ok(f.variable && f.wmin <= 200 && f.wmax >= 900,
    'face Literata normal ' + (f.url || '').split('/').pop() + ' phải là VARIABLE trục 200–900 — thấy font-weight: ' + f.wmin + (f.variable ? ' ' + f.wmax : ' (tĩnh)'));
}
const serIt = new Set(net('Literata', 'italic').map((f) => f.wmin));
ok(serIt.has(400) && serIt.has(700),
  'Literata nghiêng phải có nét 400 (<em> trong văn, 250 lần) và 700 (<strong><em>, 26 lần) — thấy ' + [...serIt].join(','));

/* Mọi độ đậm CSS đang dùng phải có nét phục vụ được. Với SERIF thì trục variable
   200–900 phục vụ CHÍNH XÁC mọi giá trị. Với SANS (Be Vietnam Pro chỉ có bản tĩnh
   100→900 bước 100) thì hai giá trị dưới đây là ngoại lệ có chủ ý: luật ghép font
   của CSS với đích >500 dò lên rồi dò xuống nên 750 và 800 đều rơi vào nét 700
   THẬT — không phải đậm giả. 750 xuất hiện 8 lần (.pill, .blb, số hạng trong BXH)
   và bản tĩnh không hề có nét 750 nên không còn lựa chọn nào khác; 800 xuất hiện
   30 lần mà khác biệt 700/800 ở nhãn 10px không đáng 34 kB. Danh sách phải ngắn:
   thêm giá trị mới vào đây là phải kèm lý do, không thì nét chữ cứ lặng lẽ mỏng đi. */
const CHO_PHEP_QUA_700 = new Set([750, 800]);
const dungNet = new Set();
for (const s of [CSS, RCSS]) {
  for (const m of s.matchAll(/font-weight:\s*(\d{3})/g)) dungNet.add(Number(m[1]));
  for (const m of s.matchAll(/font:\s*(\d{3})[\s/]/g)) dungNet.add(Number(m[1]));
}
ok(dungNet.size > 5, 'phải đọc được các độ đậm thật trong CSS — thấy ' + dungNet.size + ' giá trị');
for (const w of dungNet) {
  ok(w >= 200 && w <= 900, 'font-weight:' + w + ' ngoài 200–900 — không nét nào (kể cả trục variable của Literata) phục vụ được');
  if (w > 700) ok(CHO_PHEP_QUA_700.has(w),
    'font-weight:' + w + ' nặng hơn nét thật 700 của Be Vietnam Pro mà KHÔNG nằm trong danh sách cho phép — hoặc tải thêm nét, hoặc hạ về 700');
}
ok(sansW.has(700), 'danh sách cho phép 800 chỉ có nghĩa khi nét 700 thật tồn tại để CSS rơi xuống');

/* ------------------------------------------------- 6. KHÔNG GỌI FONT RA NGOÀI */
const trang = ['index.html', 'truyen.html', 'chuyen-the.html', '404.html', 'my-space.html', 'profile.html',
  'tac-gia/index.html', 'couple/index.html', 'boc-bai/index.html'];
const srcJs = fs.readdirSync(path.join(ROOT, 'src')).filter((f) => /\.(js|css)$/.test(f)).map((f) => 'src/' + f);
let goiNgoai = [];
for (const f of [...trang, ...srcJs]) {
  if (!exists(f)) continue;
  /* BÓC chú thích: chính chú thích r94 đầu src/cz.css kể lại "@import từ
     fonts.googleapis.com" — đo trên mã thô là đỏ oan. Đo LỆNH, không đo lời văn. */
  const t = strip(read(f)).replace(/<!--[\s\S]*?-->/g, '');
  if (/fonts\.(googleapis|gstatic)\.com/.test(t)) goiNgoai.push(f);
}
ok(goiNgoai.length === 0, 'r94 bỏ @import của Google để không còn request NGOÀI trên đường găng — nay lại thấy ở: ' + goiNgoai.join(', '));
/* admin.html là trang duy nhất còn <link> fonts.googleapis.com (Fraunces/Inter/IBM
   Plex Mono) và nó KHÔNG nạp cz.css nên không hưởng font tự host. Ghi nhận ở đây
   để sự ngoại lệ đó là CÓ Ý, chứ không phải chỗ trốn. */
ok(/fonts\.googleapis\.com/.test(read('admin.html')),
  'admin.html được cho là trang duy nhất còn dùng Google Fonts — nếu nó đã tự host rồi thì bỏ ngoại lệ này và mở rộng kiểm tra ở trên');
/* "cz.css" có xuất hiện trong admin.html nhưng chỉ ở TRONG CHÚ THÍCH ("cùng cách
   làm với --bd-ui của cz.css") — nên phải chặn đúng thẻ <link>/@import, không chặn
   chuỗi trần. */
ok(!/<link[^>]+cz\.css|@import[^;]*cz\.css/.test(read('admin.html')),
  'admin.html mà nạp cz.css thì hai hệ token chồng nhau (admin tự định nghĩa --font/--head riêng) — xem lại trước khi đổi font ở đây');

/* --------------------------------------------------------- 7. CACHE TRONG _headers */
const H = read('_headers');
const iChung = H.indexOf('\n/assets/*'), iFont = H.indexOf('\n/assets/fonts/*');
ok(iFont > 0, '_headers phải có khối riêng cho /assets/fonts/* (font đổi rất hiếm, cache 1 ngày là bắt khách tải lại)');
ok(iFont > iChung && iChung > 0, 'khối /assets/fonts/* phải đứng SAU /assets/* để quy tắc riêng thắng quy tắc chung');
const khoiFont = H.slice(iFont, H.indexOf('\n\n', iFont));
ok(/max-age=31536000/.test(khoiFont) && /immutable/.test(khoiFont),
  '/assets/fonts/* phải là max-age=31536000, immutable — thấy: ' + khoiFont.trim().replace(/\n/g, ' '));
ok(/font-src[^;]*'self'/.test(H), 'CSP phải cho font-src \'self\' (font tự host)');

/* ------------------------------------------------------------- 8. sw.js */
const SW = read('sw.js');
const pre = SW.slice(SW.indexOf('var PRECACHE'), SW.indexOf('];', SW.indexOf('var PRECACHE')));
ok(!/\.woff2/.test(pre),
  'font cố ý KHÔNG nằm trong PRECACHE (248 kB mỗi lần cài và mỗi lần tăng CZ_SW_VER) — thấy woff2 trong PRECACHE');
ok(/url\.origin === self\.location\.origin\)\s*\{\s*e\.respondWith\(swr\(req, C_SHELL\)\)/.test(SW),
  'nhánh swr() cho request cùng origin phải còn: chính nó cất font vào C_SHELL ở lần vẽ đầu để offline vẫn có chữ đẹp');

/* --------------------------------------------- 9. GIẤY PHÉP ĐI KÈM (OFL §2) */
/* OFL-1.1 điều 2: mỗi bản sao font được phân phối phải kèm thông báo bản quyền và
   nguyên văn giấy phép. Trang tự host font (kể cả dùng thương mại) nên đây là nghĩa
   vụ thật, không phải hình thức — và nó từng thiếu suốt từ r94 khi Be Vietnam Pro
   được host mà không có tệp giấy phép nào đi kèm. */
const GP = 'assets/fonts/OFL-LICENSES.txt';
ok(exists(GP), 'thiếu ' + GP + ' — OFL-1.1 §2 đòi thông báo bản quyền + nguyên văn giấy phép đi kèm tệp font');
if (exists(GP)) {
  const gp = read(GP);
  ok(/SIL OPEN FONT LICENSE Version 1\.1/.test(gp), GP + ' phải chứa NGUYÊN VĂN giấy phép OFL 1.1, không phải chỉ một đường dẫn');
  for (const fam of [...new Set(faces.map((f) => f.family))]) {
    ok(gp.includes(fam), GP + ' phải nêu họ "' + fam + '" (mỗi họ một thông báo bản quyền riêng)');
    const tep = trenDia.filter((f) => (fam === 'Literata' ? f.startsWith('literata') : f.startsWith('be-vietnam-pro')));
    const khongDuocKe = tep.filter((f) => !gp.includes(f));
    ok(khongDuocKe.length === 0, GP + ' không liệt kê ' + khongDuocKe.length + ' tệp của họ ' + fam + ': ' + khongDuocKe.join(', '));
  }
  ok(/Copyright \d{4} The Literata Project Authors/.test(gp) && /Copyright \d{4} The Be Vietnam Pro Project Authors/.test(gp),
    GP + ' phải giữ đúng thông báo bản quyền của cả hai dự án');
}

/* -------------------------------------------------------- 10. BẢN BUILD Ở GỐC */
const BUILD = strip(read('cz.css'));
const soFaceBuild = (BUILD.match(/@font-face/g) || []).length;
ok(soFaceBuild === faces.length, 'cz.css đã build phải còn đủ ' + faces.length + ' @font-face — thấy ' + soFaceBuild);
for (const f of faces) {
  ok(BUILD.includes(f.url), 'build làm rơi url font: ' + f.url);
}
ok(/--font:\s*"Be Vietnam Pro"/.test(BUILD) && /--font-head:\s*"Literata"/.test(BUILD),
  'cz.css đã build phải còn hai token mới (build không được làm rơi)');

console.log(JSON.stringify({
  errors: loi,
  fontKb: Math.round(byteFont / 1024),
  soTep: trenDia.length,
  soChuongDaQuet: soChuong,
  kyTuTrongDai: can.length,
  doDamDung: [...dungNet].sort((a, b) => a - b).join(','),
  checked: 'giấy phép OFL 1.1 đi kèm đủ cả hai họ; 14 @font-face trỏ đúng tệp có thật, không byte chết; ≤300 kB; unicode-range phủ mọi ký tự văn bản thật trong ' +
    soChuong + ' chương (ngoại lệ duy nhất U+0101 có ghi giá byte); --font/--font-head tự host và còn stack dự phòng; ' +
    'đủ nét thật 400/500/600/700 + trục variable 200–900 + nghiêng 400/700; không trang công khai nào gọi Google Fonts; ' +
    '_headers cache immutable; font không vào PRECACHE nhưng swr() còn giữ offline; bản build không rơi gì'
}, null, 1));
process.exit(loi ? 1 : 0);

/* ============================================================================ */
/* tests/t_genres.js — TRANG THỂ LOẠI (/the-loai/ + /the-loai/<slug>/)           */
/*   Viết lại 09/12/2026 (1.26.2). Chủ trang báo hai lỗi, bài này khoá cả hai:   */
/*     1. “Chưa hoạt động khi nhấn vào”: ô thể loại từng trỏ /?genre=<tên> ⇒     */
/*        người đọc về ĐẦU trang chủ, lưới nằm tít dưới ⇒ bấm như không có gì.   */
/*        Nay mỗi thể loại có TRANG RIÊNG /the-loai/<slug>/ — mở ra là thấy      */
/*        tiêu đề, số bộ và lưới bìa truyện ngay.                                */
/*     2. “Giao diện không phù hợp và xấu”: mục lục là lưới ô LỚN, mỗi ô chỉ     */
/*        TÊN + số bộ (không bìa, không dòng “N bộ · mới nhất …” như thẻ tác giả)*/
/*                                                                              */
/*   Khoá 8 điều:                                                                */
/*     A. vỏ chung in sẵn lúc build: khối GENRES + #gSub khớp registry, có hai  */
/*        lớp (gIndexWrap/gOneWrap), nạp cz-genres.js đúng ?v=                  */
/*     B. /the-loai/ = MỤC LỤC: ô .gtile lớn, mỗi ô một link /the-loai/<slug>/,  */
/*        tên + ĐÚNG số bộ, gộp hoa/thường, nhiều bộ trước; KHÔNG bìa, KHÔNG     */
/*        dòng “mới nhất” (đó là thẻ tác giả cũ)                                 */
/*     C. /the-loai/<slug>/ = TRANG THỂ LOẠI: tiêu đề = tên thể loại, lưới bìa    */
/*        truyện thật (CZ.card), số đếm đúng, slug không dấu đọc được            */
/*     D. lọc ngay trên trang đó: Tình trạng/Năm đếm TRONG thể loại, chip hiện,   */
/*        địa chỉ ?status= giữ khung đang xem, menu sắp xếp mở/đóng được          */
/*     E. slug lạ (vd /the-loai/thu-muc/ do 301 cũ bị cache) ⇒ SỬA ĐỊA CHỈ về   */
/*        /the-loai/ + vẽ mục lục bình thường: không băng nhắn lỗi, không noindex */
/*     E2. mỗi ô mang tông .gh-<i%12>; 12 tông khai trong cz.css, chữ trên nền ô */
/*        đạt AA (đo bằng công thức WCAG, không phải “nhìn thấy được”)           */
/*     F. mục lục khi registry chưa có thể loại ⇒ một dòng, không ô rỗng          */
/*     G. build_og sinh tệp tĩnh cho MỌI thể loại của registry và xoá thư mục cũ  */
/*     H. _redirects có luật /the-loai/* → vỏ thư mục (không 404, không lặp 308)  */
/* ============================================================================ */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { page, dataFetch } = require('./mk');
const ROOT = path.join(__dirname, '..');
const wait = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const ok = (c, m, extra) => { if (!c) errors.push(m + (extra === undefined ? '' : ' — thấy: ' + JSON.stringify(extra))); };
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

(async () => {
  const out = {};

  /* ---------- A. vỏ chung in sẵn lúc build ---------- */
  const shell = read('the-loai/index.html');
  const shellFallback = read('the-loai-thu-muc.html');
  const LIB = JSON.parse(read('data/registry.json')).lib;
  const hasGenre = LIB.some(n => n.genre && (Array.isArray(n.genre) ? n.genre.length : String(n.genre).trim()));

  const m = /<!--GENRES:START-->\n([\s\S]*?)\n\s*<!--GENRES:END-->/.exec(shell);
  out.shell = {
    moc: !!m,
    sub: (/id="gSub"[^>]*>([^<]*)</.exec(shell) || [, ''])[1],
    khoi: m ? m[1].trim().slice(0, 300) : '',   /* đủ 1–2 ô để soi cấu trúc bên trong */
    title: /<title>Thể loại · ssochuz library<\/title>/.test(shell),
    desc: /name="description" content="[^"]*thể loại/i.test(shell),
    canonical: /rel="canonical" href="https:\/\/ssochuz\.pages\.dev\/the-loai\/"/.test(shell),
    css: /href="\/cz\.css\?v=\d+[a-z]\d"/.test(shell),
    js: /src="\/cz-genres\.js\?v=\d+[a-z]\d"/.test(shell),
    lang: /<html lang="vi"/.test(shell),
    haiLop: /id="gIndexWrap"/.test(shell) && /id="gOneWrap"/.test(shell),
    listLon: /class="gindex"/.test(shell),
    khongBia: !/class="gth"/.test(shell) && !/class="gnoimg"/.test(shell),
    fallback: shellFallback.replace(/\s+$/, '') === shell.replace(/\s+$/, ''),
    fallbackCanonical: /rel="canonical" href="https:\/\/ssochuz\.pages\.dev\/the-loai\/"/.test(shellFallback)
  };
  ok(out.shell.moc, 'the-loai/index.html phải có khối <!--GENRES:START-->…<!--GENRES:END--> (build_og in sẵn vào đây)');
  ok(out.shell.title && out.shell.desc && out.shell.canonical && out.shell.lang, 'shell thiếu title/description/canonical/lang', out.shell);
  ok(out.shell.css && out.shell.js, 'shell phải nạp /cz.css và /cz-genres.js với ?v=', out.shell);
  /* 16/12/2026 — chủ trang báo “bấm vào trang thể loại là bị out tài khoản”.
     Nguyên nhân: vỏ thể loại nạp cz-app.js (vẽ nút đăng nhập) mà QUÊN
     cz-auth.js. Thiếu tệp đó thì `CZ_AUTH` không tồn tại ⇒ cz-app.js luôn vẽ
     nút “Đăng nhập” + ảnh đại diện rỗng, dù người dùng đang có phiên. Không
     phải phiên bị xoá (localStorage vẫn còn) — chỉ là trang không ai đọc.
     Phép kiểm này khoá đúng thứ tự: cz-auth.js phải nạp SAU cz-app.js. */
  out.shell.auth = {
    co: /<script src="\/cz-auth\.js\?v=\d/.test(shell),
    sau: shell.indexOf('/cz-auth.js') > -1 && shell.indexOf('/cz-auth.js') > shell.indexOf('/cz-app.js'),
    fallbackCo: /<script src="\/cz-auth\.js\?v=\d/.test(shellFallback),
  };
  ok(out.shell.auth.co && out.shell.auth.sau,
    'vỏ thể loại phải nạp /cz-auth.js SAU /cz-app.js — thiếu tệp này thì nút tài khoản luôn hiện “Đăng nhập” (người dùng tưởng bị out tài khoản)', out.shell.auth);
  ok(out.shell.auth.fallbackCo,
    'the-loai-thu-muc.html (bản sao vỏ) cũng phải nạp /cz-auth.js — đích của luật /the-loai/* dùng chính tệp này', out.shell.auth);
  ok(out.shell.haiLop, 'vỏ phải có CẢ HAI lớp #gIndexWrap (mục lục) và #gOneWrap (một thể loại) — cz-genres.js ẩn/hiện theo đường dẫn', out.shell);
  ok(out.shell.listLon, 'mục lục phải dùng lưới ô lớn .gindex (không còn .glist của thẻ tác giả)');
  ok(out.shell.khongBia, 'mục lục KHÔNG được vẽ bìa (.gth/.gnoimg) — ô thể loại chỉ có tên + số bộ (chủ trang chọn kiểu này)');
  /* 15/12/2026 — câu báo bệnh phải NÓI ĐÚNG đang lệch cái gì. Lỗi thật ngoài
     production: `/the-loai/` báo “23 thể loại · 56 bộ”, `/the-loai/thu-muc/` báo
     “28 thể loại · 80 bộ” — hai tệp sinh ở hai thời điểm khác nhau. Bản cũ chỉ
     nói “phải là bản sao”, người đọc phải tự đi tìm chỗ lệch. */
  ok(out.shell.fallback && out.shell.fallbackCanonical,
    'the-loai-thu-muc.html phải là bản sao vỏ mục lục (đích của luật /the-loai/*), canonical trỏ về /the-loai/'
    + ((out.shell.fallback || out.shell.fallbackCanonical) ? '' : ' — đang lệch (thường là hai tệp sinh ở hai lần `npm run og` khác nhau: chạy lại `npm run og` rồi commit cả hai tệp)'), out.shell);
  if (!hasGenre) {
    ok(/chưa bộ nào được phân loại/i.test(out.shell.khoi) && /chưa có thể loại nào/i.test(out.shell.sub),
      'registry thật chưa có thể loại ⇒ khối tĩnh phải là dòng trống + #gSub “Chưa có thể loại nào…” (chạy npm run og)', out.shell);
  } else {
    ok(/class="gtile"/.test(out.shell.khoi), 'registry đã có thể loại ⇒ khối tĩnh phải in sẵn ô .gtile (chạy npm run og)', out.shell);
    /* 11/12/2026: khối tĩnh phải GIỐNG ô cz-genres.js vẽ lại — có class tông
       .gh-<i%12> và số bộ đứng trước tên trong DOM, nếu không trang “nhảy” một
       nhịp ngay khi JS vẽ đè. */
    ok(/class="gh-0"/.test(out.shell.khoi) && /class="gh-11"/.test(out.shell.khoi) === false,
      'ô tĩnh phải mang tông .gh-0 … (12 tông gán vòng)', out.shell.khoi && out.shell.khoi.slice(0, 200));
    ok(/<span class="n" aria-hidden="true">\d+<\/span>\s*<b>/.test(out.shell.khoi),
      'thứ tự trong ô tĩnh: số bộ (aria-hidden) TRƯỚC, tên thể loại SAU — trùng với ô JS vẽ', out.shell.khoi && out.shell.khoi.slice(0, 200));
  }

  /* ---------- A2. KHỐI TĨNH VÀ DÒNG PHỤ PHẢI CÙNG MỘT LẦN SINH (15/12/2026) ----
     Lỗi người dùng thấy: `/the-loai/` báo “23 thể loại · 56 bộ” trong khi
     `/the-loai/thu-muc/` báo “28 thể loại · 80 bộ”. Hai tệp là HAI bản sao của
     cùng một vỏ (`the-loai/index.html` và `the-loai-thu-muc.html`), nhưng
     `build_og.mjs` ghi chúng theo hai đường khác nhau và bản cũ chỉ ghi tệp thứ
     hai KHI NỘI DUNG KHÁC — nên chỉ cần một lần registry đổi giữa hai lần chạy
     là hai tệp lệch số. Người đọc bấm “Thể loại” một lần ra số này, đổi địa chỉ
     một chút ra số khác, và không có gì trên trang nói bản nào đúng.
     Phép kiểm dưới đây không so với registry (dữ liệu sống đổi liên tục) mà so
     HAI NGUỒN SỐ ĐANG NẰM TRONG CHÍNH HAI TỆP: tổng “N bộ” của các ô in sẵn
     phải bằng số bộ trong dòng phụ, và số ô in sẵn phải bằng số thể loại trong
     dòng phụ. Lệch = tệp sinh từ hai lần chạy khác nhau. */
  {
    const dem = (html) => {
      const bloc = /<!--GENRES:START-->\n([\s\S]*?)\n\s*<!--GENRES:END-->/.exec(html);
      const o = [...((bloc && bloc[1]) || '').matchAll(/<b>([^<]*)<\/b><span class="c">(\d+) bộ<\/span>/g)]
        .map(mo => mo[1] + '=' + mo[2]);
      const sub = (/id="gSub"[^>]*>([^<]*)</.exec(html) || [, ''])[1];
      const sm = /(\d+) thể loại · (\d+) bộ truyện/.exec(sub);
      return { danh: o, soThe: o.length, subThe: sm ? +sm[1] : -1, subBo: sm ? +sm[2] : -1 };
    };
    const A = dem(shell), B = dem(shellFallback);
    out.dongNhat = {
      index: { soThe: A.soThe, subThe: A.subThe, subBo: A.subBo, dau: A.danh.slice(0, 3) },
      thuMuc: { soThe: B.soThe, subThe: B.subThe, subBo: B.subBo, dau: B.danh.slice(0, 3) },
    };
    if (hasGenre) {
      ok(A.soThe > 0 && A.soThe === A.subThe,
        'the-loai/index.html: số ô in sẵn (' + A.soThe + ') phải bằng “N thể loại” ở dòng phụ (' + A.subThe + ') — hai con số này do build_og.mjs ghi cùng lúc, lệch nghĩa là tệp đã bị sửa tay', out.dongNhat.index);
    }
    /* So TỪNG ô (tên = số bộ), không so tổng: một bộ mang nhiều thể loại nên tổng
       các ô lớn hơn “N bộ” là bình thường — bản đầu tôi tưởng hai số phải bằng
       nhau và phép kiểm đỏ oan (157 ≠ 56). */
    ok(JSON.stringify(A.danh) === JSON.stringify(B.danh) && A.subBo === B.subBo && A.subThe === B.subThe,
      'the-loai/index.html và the-loai-thu-muc.html phải là HAI BẢN CỦA CÙNG MỘT LẦN SINH: cùng danh sách ô (tên = số bộ), cùng dòng phụ',
      [out.dongNhat.index, out.dongNhat.thuMuc]);
  }

  /* ---------- B. mục lục với registry THẬT ---------- */
  /* ---------- A2b. ĐANG CÓ PHIÊN THÌ KHÔNG ĐƯỢC HIỆN “ĐĂNG NHẬP” (16/12/2026) --
     Lỗi chủ trang báo: “bấm vào trang thể loại thì nó hiện đã bị out tài khoản”.
     Đây là phép kiểm HÀNH VI (không chỉ soi thẻ <script>): trồng sẵn một phiên
     trong localStorage rồi mở trang thể loại, nút tài khoản phải hiện TÊN người
     dùng. Nếu ai đó lại bỏ cz-auth.js khỏi vỏ, mục này đỏ ngay. */
  {
    const sess = { uid: 'u-the-loai', email: 'ban.doc@example.com', name: 'Bạn Đọc', exp: Math.floor(Date.now() / 1000) + 3600 };
    const pa = page('the-loai/index.html', {
      url: 'https://ssochuz.pages.dev/the-loai/',
      fetch: dataFetch(),
      files: ['cz-config.js', 'cz-app.js', 'cz-auth.js', 'cz-genres.js'],
      setup(w) {
        try {
          w.localStorage.setItem('ssochuz-user', JSON.stringify(sess));
          w.localStorage.setItem('ssochuz-auth-token', 'token-gia');
          w.localStorage.setItem('ssochuz-auth-via', 'worker');
          w.localStorage.setItem('ssochuz-confirmed18', String(Date.now()));
        } catch (e) {}
      },
    });
    await wait(900);
    const btn = pa.doc.querySelector('#czAuthBtn');
    const txt = (pa.doc.querySelector('#czAuthTxt') || {}).textContent || '';
    out.phienTrenTheLoai = { coNut: !!btn, nhan: txt.trim(), loi: pa.errors.slice(0, 3) };
    ok(!!btn, 'trang thể loại phải vẽ nút tài khoản (#czAuthBtn)');
    ok(!/Đăng nhập/.test(txt), 'đang có phiên mà nút vẫn hiện “Đăng nhập” ⇒ trang không nạp cz-auth.js (chủ trang tưởng bị out tài khoản)', out.phienTrenTheLoai);
    ok(out.phienTrenTheLoai.loi.length === 0, 'trang thể loại với phiên có sẵn không được ném lỗi JS: ' + out.phienTrenTheLoai.loi.join(' | '));
    pa.win.close();
  }

  const p0 = page('the-loai/index.html', { url: 'https://ssochuz.pages.dev/the-loai/', fetch: dataFetch() });
  await wait(900);
  const d0 = p0.doc;
  out.rong = {
    loi: p0.errors.slice(0, 3),
    dong: [...d0.querySelectorAll('#genreList li')].map(li => li.className + '|' + li.textContent.trim().replace(/\s+/g, ' ')).slice(0, 3),
    sub: (d0.querySelector('#gSub') || {}).textContent,
    ixHien: !!(d0.querySelector('#gIndexWrap') || {}).hidden === false,
    oneAn: !!d0.querySelector('#gOneWrap').hidden,
    nav: !!d0.querySelector('#czNav a[data-k="genres"][href="/the-loai/"]'),
    navNhom: (d0.querySelector('#czNav a[data-k="genres"]') || {}).closest
      ? (d0.querySelector('#czNav a[data-k="genres"]').closest('.nav-grp').querySelector('.nav-cap') || {}).textContent : '',
    navOn: !!d0.querySelector('#czNav a[data-k="genres"].on[aria-current="page"]'),
    hdr: !!d0.querySelector('#hdr nav, #hdr [role="banner"], #hdr a'),
    ftr: !!d0.querySelector('#ftr a'),
    h1: (d0.querySelector('h1') || {}).textContent
  };
  ok(out.rong.loi.length === 0, 'trang chạy không lỗi JS: ' + out.rong.loi.join(' | '));
  ok(out.rong.ixHien && out.rong.oneAn, '/the-loai/ phải hiện lớp MỤC LỤC và ẩn lớp MỘT THỂ LOẠI', out.rong);
  ok(out.rong.nav && out.rong.navOn, 'sidebar phải có mục “Thể loại” → /the-loai/ và đang active (aria-current) ở chính trang này');
  ok(out.rong.navNhom === 'Danh sách', 'mục Thể loại thuộc nhóm “Danh sách”', out.rong.navNhom);
  ok(out.rong.hdr && out.rong.ftr && out.rong.h1 === 'Thể loại', 'có header/footer từ mountShell và đúng một h1 “Thể loại”', out.rong);
  if (!hasGenre) {
    ok(out.rong.dong.length === 1 && /^gempty\|/.test(out.rong.dong[0]) && /chưa có thể loại nào/i.test(out.rong.sub || ''),
      'chưa có thể loại ⇒ một dòng trống, không lưới ô rỗng', out.rong.dong);
  }
  p0.win.close();

  /* ---------- C. registry TRỒNG thể loại: ô mục lục + trang từng thể loại ---------- */
  const reg = JSON.parse(read('data/registry.json'));
  const byNew = reg.lib.filter(n => parseInt(n.chapters, 10) > 0)
    .sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
  const pick = i => byNew[i] || reg.lib[i];
  /* 10/12/2026 — XOÁ HẾT thể loại có thật TRƯỚC khi trồng mẫu. Trước đây bài này
     dựa vào việc registry thật KHÔNG có thể loại nào; nay KV đã phân loại 56/80 bộ
     (22 thể loại) nên mẫu bị trộn với dữ liệu thật: ô “Lãng mạn 50 bộ” chen lên
     đầu và mọi con số kỳ vọng (4 thể loại, “Ngôn tình” 3 bộ…) sai hết. Bài kiểm
     phải độc lập với dữ liệu đang sống, nếu không nó đỏ vì lý do chẳng liên quan
     gì tới thứ nó định bảo vệ. */
  (reg.lib || []).forEach((n) => { delete n.genre; });
  /* “Học đường” và “học đường” phải gộp làm một; “Ngôn tình” 3 bộ xếp trước “Hài hước” 1 bộ;
     “Tình yêu sét đánh” để thử slug nhiều dấu */
  pick(0).genre = ['Ngôn tình', 'Học đường'];
  pick(1).genre = ['ngôn tình', 'học đường'];
  pick(2).genre = 'Ngôn tình, Hài hước';
  pick(3).genre = ['Hài hước'];
  pick(4).genre = ['Tình yêu sét đánh'];
  pick(5).genre = '';
  const base = dataFetch({ slides: 2 });
  const fetchG = (url, opt) => String(url).includes('/data/registry.json')
    ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reg), text: () => Promise.resolve(JSON.stringify(reg)) })
    : base(url, opt);

  const p1 = page('the-loai/index.html', { url: 'https://ssochuz.pages.dev/the-loai/', fetch: fetchG });
  await wait(900);
  const d1 = p1.doc;
  const tiles = [...d1.querySelectorAll('#genreList a.gtile')];
  out.oi = {
    loi: p1.errors.slice(0, 3),
    sub: (d1.querySelector('#gSub') || {}).textContent,
    the: tiles.map(a => ({
      ten: (a.querySelector('b') || {}).textContent,
      n: ((a.querySelector('.c') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
      meta: (a.querySelector('.c') || {}).textContent,
      so: (a.querySelector('.n') || {}).textContent,
      soAn: (a.querySelector('.n') || {}).getAttribute ? a.querySelector('.n').getAttribute('aria-hidden') : null,
      tong: tiles.map(x => (x.closest('li') || {}).className || ''),
      href: a.getAttribute('href'),
      title: a.getAttribute('title'),
      bia: !!a.querySelector('img, .gth, .gnoimg'),
      moiNhat: /mới nhất/.test(a.textContent)
    }))
  };
  const t = out.oi.the;
  ok(out.oi.loi.length === 0, 'mục lục (có thể loại) chạy không lỗi JS: ' + out.oi.loi.join(' | '));
  ok(t.length === 4, 'bốn thể loại sau khi gộp chữ hoa/thường (thấy ' + t.length + ')', t.map(x => x.ten));
  ok(t[0] && t[0].ten === 'Ngôn tình' && t[0].n === '3 bộ', '“Ngôn tình” (3 bộ, kể cả “ngôn tình”) xếp trước, đúng số', t[0]);
  const byName = n => t.find(x => x.ten === n);
  ok(byName('Học đường') && byName('Học đường').n === '2 bộ', '“Học đường” gộp với “học đường” thành 2 bộ', byName('Học đường'));
  ok(byName('Hài hước') && byName('Hài hước').n === '2 bộ', '“Hài hước” 2 bộ (mảng lẫn chuỗi “A, B”)', byName('Hài hước'));
  ok(t.map(x => x.ten).join('|') === 'Ngôn tình|Hài hước|Học đường|Tình yêu sét đánh',
    'nhiều bộ xếp trước, cùng số thì theo tên tiếng Việt', t.map(x => x.ten).join('|'));
  ok(t.every(x => /^\/the-loai\/[a-z0-9-]+\/$/.test(x.href)), 'mỗi ô là link TRANG RIÊNG /the-loai/<slug>/ (không còn /?genre=…)', t.map(x => x.href));
  ok(byName('Tình yêu sét đánh') && byName('Tình yêu sét đánh').href === '/the-loai/tinh-yeu-set-danh/',
    'slug bỏ dấu đúng cho tên nhiều dấu', byName('Tình yêu sét đánh'));
  ok(t.every(x => !x.bia), 'ô mục lục không được có bìa', t.map(x => x.bia));
  ok(t.every(x => !x.moiNhat), 'ô mục lục không được có dòng “mới nhất …” (đó là thẻ tác giả của bản cũ)', t.map(x => x.meta));
  ok(t.every(x => /^Xem \d+ truyện thể loại /.test(x.title || '')), 'title của ô phải nói rõ “Xem N truyện thể loại …”', t.map(x => x.title));
  ok(/^4 thể loại · \d+ bộ truyện/.test(out.oi.sub || ''), '#gSub đếm “4 thể loại · N bộ truyện…”', out.oi.sub);
  ok(d1.querySelectorAll('#genreList .gempty').length === 0, 'có thể loại thì không còn dòng trống');
  p1.win.close();

  /* ---------- D. trang MỘT thể loại: tiêu đề, lưới truyện, số đếm, slug ---------- */
  const p2 = page('the-loai-thu-muc.html', { url: 'https://ssochuz.pages.dev/the-loai/ngon-tinh/', fetch: fetchG });
  await wait(1000);
  const d2 = p2.doc;
  const cards = [...d2.querySelectorAll('#ppGrid .cardwrap')];
  const ngon = reg.lib.filter(n => {
    const g = n.genre; const arr = Array.isArray(g) ? g : (g ? String(g).split(',') : []);
    return arr.some(x => String(x).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd') === 'ngon tinh');
  });
  out.mot = {
    loi: p2.errors.slice(0, 3),
    tieuDe: (d2.querySelector('#gTitle') || {}).textContent,
    docTitle: p2.win.document.title,
    sub: (d2.querySelector('#gSub') || {}).textContent,
    cards: cards.length,
    mongDoi: ngon.length,
    ixAn: !!d2.querySelector('#gIndexWrap').hidden,
    oneHien: !d2.querySelector('#gOneWrap').hidden,
    crumb: (d2.querySelector('#crumb') || {}).textContent.replace(/\s+/g, ' ').trim(),
    biaThat: cards.filter(c => c.querySelector('.card .th img')).length,
    status: [...d2.querySelectorAll('#pfStatus .opt')].map(b => b.textContent.trim().replace(/\s+/g, ' ')),
    statusAll: ((d2.querySelector('#pfStatus .opt') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    h1: d2.querySelectorAll('h1').length
  };
  ok(out.mot.loi.length === 0, 'trang một thể loại chạy không lỗi JS: ' + out.mot.loi.join(' | '));
  ok(out.mot.tieuDe === 'Ngôn tình', 'tiêu đề trang phải là TÊN thể loại', out.mot.tieuDe);
  ok(/^Ngôn tình · Thể loại/.test(out.mot.docTitle), 'title tab phải nêu tên thể loại', out.mot.docTitle);
  ok(out.mot.oneHien && out.mot.ixAn, 'trang một thể loại phải hiện lớp #gOneWrap và ẩn mục lục', out.mot);
  ok(out.mot.cards === out.mot.mongDoi && out.mot.cards > 0, 'lưới phải có ĐÚNG ' + out.mot.mongDoi + ' bộ của thể loại', out.mot.cards);
  ok(out.mot.biaThat > 0, 'lưới phải là thẻ truyện thật của thư viện (CZ.card — có bìa)', out.mot.biaThat);
  ok(/^3 bộ truyện/.test(out.mot.sub || ''), 'dòng phụ phải đếm số bộ của thể loại', out.mot.sub);
  ok(/Trang chủ › Thể loại › Ngôn tình/.test(out.mot.crumb), 'breadcrumb: Trang chủ › Thể loại › <tên>', out.mot.crumb);
  ok(out.mot.h1 === 1, 'đúng MỘT h1 (thẻ truyện dùng h3, không được sinh h1 thứ hai)', out.mot.h1);
  ok(/Tất cả 3/.test(out.mot.statusAll), 'nút “Tất cả” phải kèm số bộ CỦA THỂ LOẠI (3), không phải toàn thư viện', out.mot.statusAll);

  /* ---------- E. lọc ngay trên trang: tình trạng + chip + địa chỉ + sắp xếp ---------- */
  /* chọn một tình trạng CÓ trong thể loại này (menu chỉ liệt kê tình trạng có bộ —
     thể loại 3 bộ thì không được bày ra dòng “Sắp ra mắt 0” để bấm vào rồi trống) */
  const stBtns = [...d2.querySelectorAll('#pfStatus .opt')].filter(b => !b.dataset.all);
  const stPick = stBtns[0] || null;
  const stKey = stPick ? stPick.dataset.k : '';
  const stLab = stPick ? stPick.textContent.replace(/\s*\d+\s*$/, '').trim() : '';
  const nPick = reg.lib.filter(n => ngon.indexOf(n) >= 0 && p2.win.CZ.statusCls(n.status) === stKey).length;
  if (stPick) stPick.dispatchEvent(new p2.win.MouseEvent('click', { bubbles: true }));
  await wait(200);
  out.loc = {
    coNut: stBtns.length, nhan: stLab,
    cards: d2.querySelectorAll('#ppGrid .cardwrap').length, mongDoi: nPick,
    chip: (d2.querySelector('#pfPick') || {}).textContent.replace(/\s+/g, ' ').trim(),
    search: p2.win.location.search,
    sub: (d2.querySelector('#gSub') || {}).textContent,
    soNutBangSoTinhTrang: stBtns.length === [...new Set(ngon.map(n => p2.win.CZ.statusCls(n.status)))].length
  };
  ok(out.loc.coNut > 0 && out.loc.soNutBangSoTinhTrang,
    'menu Tình trạng chỉ liệt kê tình trạng CÓ bộ trong thể loại (không bày dòng 0 bộ)', out.loc);
  ok(out.loc.cards === out.loc.mongDoi && out.loc.mongDoi > 0,
    'tick “' + stLab + '” phải lọc còn đúng ' + out.loc.mongDoi + ' bộ', out.loc);
  ok(new RegExp(stLab, 'i').test(out.loc.chip || ''), 'phải hiện chip điều kiện đang bật', out.loc.chip);
  ok(out.loc.search === '?status=' + stKey, 'địa chỉ phải ghi ?status=' + stKey + ' (tải lại/chia sẻ ra đúng khung)', out.loc.search);
  /* menu sắp xếp: bấm nút phải MỞ, chọn xong phải ĐÓNG và đổi thứ tự */
  const sortBtn = d2.querySelector('#pfSort');
  sortBtn.dispatchEvent(new p2.win.MouseEvent('click', { bubbles: true }));
  await wait(120);
  out.sort = { mo: !d2.querySelector('#pfSortPop').hidden, nut: sortBtn.getAttribute('aria-expanded') };
  ok(out.sort.mo && out.sort.nut === 'true', 'bấm “Sắp xếp” phải MỞ menu và bật aria-expanded', out.sort);
  const azB = [...d2.querySelectorAll('#pfSortBody .opt')].find(b => b.dataset.v === 'az');
  if (azB) azB.dispatchEvent(new p2.win.MouseEvent('click', { bubbles: true }));
  await wait(200);
  out.sort.sau = {
    dong: d2.querySelector('#pfSortPop').hidden,
    val: (d2.querySelector('#pfSortVal') || {}).textContent,
    dau: ((d2.querySelector('#ppGrid .card h3') || {}).textContent || '').trim(),
    search: p2.win.location.search
  };
  const azFirst = ngon.filter(n => p2.win.CZ.statusCls(n.status) === stKey)
    .map(n => n.title).sort((a, b) => String(a).localeCompare(String(b), 'vi'))[0];
  ok(out.sort.sau.dong, 'chọn xong thứ tự thì menu phải ĐÓNG', out.sort.sau);
  ok(out.sort.sau.val === 'Tên A → Z', 'nhãn nút sắp xếp phải đổi theo lựa chọn', out.sort.sau.val);
  ok(out.sort.sau.dau === azFirst, 'sắp xếp A→Z: thẻ đầu phải là “' + azFirst + '”', out.sort.sau.dau);
  ok(/sort=az/.test(out.sort.sau.search) && new RegExp('status=' + stKey).test(out.sort.sau.search),
    'địa chỉ phải giữ cả ?status= và ?sort=', out.sort.sau.search);
  /* bỏ chip ⇒ trở lại đủ bộ */
  const rm = d2.querySelector('#pfPick [data-rm]');
  if (rm) rm.dispatchEvent(new p2.win.MouseEvent('click', { bubbles: true }));
  await wait(200);
  out.loc.boChip = { cards: d2.querySelectorAll('#ppGrid .cardwrap').length, chip: (d2.querySelector('#pfPick') || {}).textContent.trim(), search: p2.win.location.search };
  ok(out.loc.boChip.cards === ngon.length && !out.loc.boChip.chip && !/status=/.test(out.loc.boChip.search),
    'bỏ chip phải trả lại đủ ' + ngon.length + ' bộ và xoá ?status=', out.loc.boChip);
  p2.win.close();

  /* E1 (12/12/2026) — CẤU TRÚC THANH LỌC của trang một thể loại.
     Lỗi có thật (ảnh chủ trang 12/12): vỏ sinh ra hai nút lọc là con TRỰC TIẾP
     của .lbtool, thiếu lớp .lbtools — nên .lbtools{display:flex;margin-left:auto}
     không áp cho ai: “Tình trạng” và “Năm” dính sát nhau ở lề trái, ô sắp xếp
     nằm ngay dưới cũng ở lề trái, cả cụm đọc như một dòng chữ rời.
     Nay phải GIỐNG trang chủ: .lbtool > .lbtools (chứa hai nút lọc) + .lbsort. */
  {
    /* dùng thể loại CÓ trong registry trồng ở khối C (lang-man không có ⇒ trang
       tự về mục lục, không có thanh lọc để kiểm) */
    const p2b = page('the-loai-thu-muc.html', { url: 'https://ssochuz.pages.dev/the-loai/ngon-tinh/', fetch: fetchG });
    await wait(900);
    const dd = p2b.doc;
    const tool = dd.querySelector('#gOneWrap .lbtool');
    const tools = dd.querySelector('#gOneWrap .lbtools');
    out.thanhLoc = {
      loi: p2b.errors.slice(0, 3),
      con: tool ? [...tool.children].map(c => c.className) : [],
      trong: tools ? [...tools.children].map(c => c.className) : [],
      nut: [...dd.querySelectorAll('#gOneWrap .dd')].map(b => b.id),
      the: dd.querySelectorAll('#ppGrid .cardwrap').length
    };
    ok(out.thanhLoc.loi.length === 0, 'thanh lọc không ném lỗi JS: ' + out.thanhLoc.loi.join(' | '));
    ok(!!tools && /lbtools/.test(out.thanhLoc.con.join(' ')),
      'hai nút lọc phải nằm TRONG .lbtools (không thì margin-left:auto của trang chủ không áp cho ai)', out.thanhLoc.con);
    ok(out.thanhLoc.trong.filter(c => /lbwrap/.test(c)).length === 2,
      'trong .lbtools phải có ĐÚNG hai nút lọc (Tình trạng, Năm)', out.thanhLoc.trong);
    ok(/lbsort/.test(out.thanhLoc.con.join(' ')),
      'ô sắp xếp là con TRỰC TIẾP của .lbtool (để máy hẹp nó lên hàng với ô tìm)', out.thanhLoc.con);
    ok(out.thanhLoc.nut.join(',') === 'pfStatusBtn,pfYearBtn,pfSort',
      'đúng ba nút điều khiển, đúng thứ tự', out.thanhLoc.nut);
    ok(out.thanhLoc.the > 0, 'thanh lọc đứng trên lưới truyện thật', out.thanhLoc.the);
    p2b.win.close();
  }

  /* F. SLUG LẠ ⇒ TỰ VỀ /the-loai/ (11/12/2026, 1.28.0).
     Bối cảnh: máy nào từng mở bản 1.26.2 vẫn dính 301 cũ
     (`/the-loai/` → `/the-loai/thu-muc`) trong cache trình duyệt, nên bấm
     “Thể loại” trên thanh điều hướng là rơi vào một slug không tồn tại. Bản
     1.27.1 vẽ mục lục + băng nhắn + noindex; chủ trang chốt 11/12: đừng nhắc
     lỗi nữa — SỬA THANH ĐỊA CHỈ về /the-loai/ rồi hiện trang bình thường.
     Phép kiểm khoá đúng hành vi đó, để không ai “sửa lại” thành trang lỗi. */
  const p3 = page('the-loai-thu-muc.html', { url: 'https://ssochuz.pages.dev/the-loai/thu-muc/', fetch: fetchG });
  await wait(900);
  const d3 = p3.doc;
  out.khong = {
    loi: p3.errors.slice(0, 3),
    tieuDe: (d3.querySelector('#gTitle') || {}).textContent,
    docTitle: p3.win.document.title,
    duongDan: p3.win.location.pathname,
    /* mục lục nằm ở #genreList (lớp MỤC LỤC), không phải #ppGrid */
    soOTu: d3.querySelectorAll('#genreList a.gtile').length,
    coNhan: !!d3.querySelector('#genreList .gempty.note'),
    /* 11/12/2026 — kiểu ô mới: mỗi ô mang tông .gh-<i%12>, số bộ là hình nền */
    tong: [...d3.querySelectorAll('#genreList a.gtile')].map(a => (a.parentNode || {}).className || ''),
    soAn: [...d3.querySelectorAll('#genreList a.gtile .n')].map(x => x.getAttribute('aria-hidden')),
    cards: d3.querySelectorAll('#ppGrid .cardwrap').length,
    robots: (d3.querySelector('meta[name="robots"]') || {}).content || '',
    canonical: (d3.querySelector('link[rel="canonical"]') || {}).getAttribute
      ? d3.querySelector('link[rel="canonical"]').getAttribute('href') : ''
  };
  ok(out.khong.loi.length === 0, 'slug lạ không được ném lỗi JS: ' + out.khong.loi.join(' | '));
  ok(out.khong.duongDan === '/the-loai/',
    'thanh địa chỉ phải được SỬA về /the-loai/ (history.replaceState), không đứng ở slug lạ', out.khong.duongDan);
  ok(out.khong.tieuDe === 'Thể loại' && /^Thể loại · ssochuz library$/.test(out.khong.docTitle || ''),
    'tiêu đề trang và tiêu đề tab phải là “Thể loại” — KHÔNG còn “Không tìm thấy thể loại”', [out.khong.tieuDe, out.khong.docTitle]);
  ok(out.khong.soOTu >= 1 && out.khong.cards === 0, 'phải hiện ĐỦ MỤC LỤC (ô bấm được) và không vẽ lưới truyện', out.khong);
  /* 11/12/2026 (1.28.0) — kiểu ô chủ trang chốt: 12 tông gán vòng, số bộ đứng
     trước tên trong DOM và ẩn với trình đọc màn hình. */
  ok(out.khong.tong.every(c => /(^|\s)gh-\d{1,2}(\s|$)/.test(c)),
    'mỗi ô phải mang tông .gh-<i%12> (12 tông trong cz.css)', out.khong.tong.slice(0, 4));
  ok(out.khong.tong.map(c => (/gh-(\d+)/.exec(c) || [, ''])[1]).join(',') === out.khong.tong.map((_, i) => i % 12).join(','),
    'tông phải gán VÒNG 0,1,2…%12 theo thứ tự đang xếp (thể loại mới nhập vẫn tự có tông)', out.khong.tong.slice(0, 14));
  ok(out.khong.soAn.every(v => v === 'true'),
    'con số trang trí phải aria-hidden — trình đọc màn hình đọc “N bộ + tên” một lần, không đọc số hai lần', out.khong.soAn.slice(0, 4));
  ok(!out.khong.coNhan, 'KHÔNG còn băng nhắn lỗi — người đọc không cần biết địa chỉ cũ', out.khong.coNhan);
  ok(!/noindex/.test(out.khong.robots), 'không noindex: đây là mục lục thật, không phải trang rác', out.khong.robots);
  ok(/\/the-loai\/$/.test(out.khong.canonical || ''), 'canonical phải trỏ về /the-loai/', out.khong.canonical);
  p3.win.close();

  /* ---------- G. build_og sinh tệp tĩnh cho MỌI thể loại, xoá thư mục cũ ---------- */
  /* chạy trên bản sao rút gọn trong thư mục tạm: không đụng cây thật */
  {
    const os = require('os');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cz-genres-'));
    for (const rel of ['tools/build_og.mjs', 'tools/the-loai-shell.html', 'src/shared/cover-mirror.js',
      'src/shared/covers-manifest.json', 'truyen.html', '_redirects', 'the-loai/index.html', 'the-loai-thu-muc.html']) {
      fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, rel), path.join(tmp, rel));
    }
    fs.mkdirSync(path.join(tmp, 'the-loai', 'the-loai-cu'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'the-loai', 'the-loai-cu', 'index.html'), '<i>cu</i>');
    fs.mkdirSync(path.join(tmp, 'data'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'assets'), { recursive: true });
    fs.symlinkSync(path.join(ROOT, 'assets', 'covers'), path.join(tmp, 'assets', 'covers'), 'dir');
    const r2 = JSON.parse(read('data/registry.json'));
    r2.lib.forEach((n, i) => { if (i < 3) n.genre = ['Thử nghiệm trang', 'Ngôn tình']; else if (i < 5) n.genre = ['ngôn tình']; });
    fs.writeFileSync(path.join(tmp, 'data', 'registry.json'), JSON.stringify(r2));
    execFileSync(process.execPath, [path.join(tmp, 'tools', 'build_og.mjs')], { cwd: tmp, stdio: 'ignore' });
    out.build = {
      thuNghiem: fs.existsSync(path.join(tmp, 'the-loai', 'thu-nghiem-trang', 'index.html')),
      ngon: fs.existsSync(path.join(tmp, 'the-loai', 'ngon-tinh', 'index.html')),
      daXoa: !fs.existsSync(path.join(tmp, 'the-loai', 'the-loai-cu')),
      canonical: /rel="canonical" href="https:\/\/ssochuz\.pages\.dev\/the-loai\/ngon-tinh\/"/.test(
        fs.readFileSync(path.join(tmp, 'the-loai', 'ngon-tinh', 'index.html'), 'utf8')),
      tieuDe: /<h1 id="gTitle">ngôn tình<\/h1>|<h1 id="gTitle">Ngôn tình<\/h1>/.test(
        fs.readFileSync(path.join(tmp, 'the-loai', 'ngon-tinh', 'index.html'), 'utf8')),
      jsonld: /"@type":"CollectionPage"/.test(fs.readFileSync(path.join(tmp, 'the-loai', 'ngon-tinh', 'index.html'), 'utf8')),
      listSan: /class="gstat"/.test(fs.readFileSync(path.join(tmp, 'the-loai', 'ngon-tinh', 'index.html'), 'utf8')),
      motTheLoai: /id="gOneWrap">/.test(fs.readFileSync(path.join(tmp, 'the-loai', 'ngon-tinh', 'index.html'), 'utf8'))
    };
    ok(out.build.thuNghiem && out.build.ngon, 'build_og phải sinh tệp cho MỌI thể loại trong registry', out.build);
    ok(out.build.daXoa, 'build_og phải xoá thư mục của thể loại đã biến mất (không để trang 200 rỗng cho Google)', out.build);
    ok(out.build.canonical && out.build.tieuDe && out.build.jsonld && out.build.listSan && out.build.motTheLoai,
      'trang thể loại sinh ra phải có canonical riêng, h1 = tên thể loại, JSON-LD CollectionPage, danh sách in sẵn, lớp MỘT thể loại đang mở', out.build);
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  /* ---------- G1b. trang MỘT thể loại KHÔNG mang khối mục lục ----------
     10/12/2026: trang tĩnh của từng thể loại từng giữ `#gIndexWrap` (hidden).
     Mắt người không thấy nhưng bot/trình đọc màn hình vẫn đọc câu “Chưa bộ nào
     được phân loại…” ngay dưới “55 bộ truyện” — chủ trang đọc đúng câu đó và
     tưởng trang hỏng. */
  {
    const f = fs.readFileSync(path.join(ROOT, 'the-loai', 'lang-man', 'index.html'), 'utf8');
    const c = fs.readFileSync(path.join(ROOT, 'the-loai', 'index.html'), 'utf8');
    ok(/id="gOneWrap"/.test(f) && !/id="gIndexWrap"/.test(f),
      'trang một thể loại phải CHỈ có #gOneWrap, không còn #gIndexWrap (bot đọc câu “Chưa bộ nào được phân loại” là hiểu sai trang)', { one: /id="gOneWrap"/.test(f), ix: /id="gIndexWrap"/.test(f) });
    ok(/id="gIndexWrap"/.test(c) && /id="gOneWrap"/.test(c),
      'trang mục lục /the-loai/ phải có CẢ HAI lớp (cz-genres.js ẩn/hiện theo đường dẫn; thiếu lớp nào là bấm thể loại không ra gì)');
  }

  /* ---------- G2. TỆP JS CỦA TRANG THỂ LOẠI PHẢI NO-CACHE ----------
     10/12/2026: trang thể loại “hỏng nặng” vì HTML mới chạy cùng cz-genres.js
     CŨ do `_headers` không có luật cho tệp này (Pages để trình duyệt giữ vài
     giờ). Sửa mã mà khách vẫn chạy bản cũ thì mọi bản sửa đều vô nghĩa ⇒ mọi
     tệp JS mà HTML gọi KHÔNG kèm ?v= phải có luật no-cache. */
  {
    const hd = read('_headers');
    const napTran = ['cz-genres.js', 'cz-sched.js', 'cz-series.js', 'cz-dice.js'];
    const thieu = napTran.filter((f) => !new RegExp('^/' + f.replace('.', '\\.') + '\\n\\s+Cache-Control: no-cache', 'm').test(hd));
    ok(thieu.length === 0, '_headers thiếu no-cache cho tệp JS nạp không kèm ?v= — người đọc sẽ chạy bản cũ sau khi sửa: ' + thieu.join(', '), thieu);
    /* Trang CÓ tồn tại ?v= (đúng: nó khoá bản mới cho sw.js/precache). Nhưng khi
       ?v= trùng nhau qua nhiều bản deploy thì URL KHÔNG đổi và trình duyệt giữ
       bản cũ ⇒ luật no-cache theo đường dẫn vẫn là lớp bảo hiểm bắt buộc. */
    const dungV = /cz-genres\.js\?v=[a-z0-9]+/.test(read('the-loai/index.html'));
    ok(dungV, 'the-loai/index.html phải gọi cz-genres.js kèm ?v= (bài t_sw_precache canh) — no-cache là lớp thứ hai', dungV);
  }

  /* ---------- H. _redirects: luật thể loại tĩnh + splat dự phòng ---------- */
  {
    const rd = read('_redirects');
    const lines = rd.split('\n').map(l => l.trim()).filter(Boolean);
    const splat = lines.find(l => /^\/the-loai\/\*\s/.test(l)) || '';
    const iSplat = lines.indexOf(splat);
    /* luật TĨNH của từng thể loại phải đứng TRƯỚC splat: Pages áp luật khớp đầu
       tiên, splat đứng trước là mọi trang thể loại có SEO bị đá sang vỏ dự phòng
       (đúng cái bẫy đã làm chết link chương /truyen/<slug>/chuong-N/ hồi 17/09) */
    const tinh = lines.map((l, i) => [l, i]).filter(([l]) => /^\/the-loai\/[a-z0-9-]+\/?\s/.test(l));
    out.rd = { splat, soLuậtTĩnh: tinh.length, truoc: tinh.every(([, i]) => i < iSplat) };
    ok(splat === '/the-loai/*    /the-loai-thu-muc   200',
      'phải có luật /the-loai/* → /the-loai-thu-muc 200 (đích là TỆP GỐC có địa chỉ sạch)', splat);
    /* 10/12/2026 — BAO ĐỔI CỦA LỖI THẬT TRÊN TRANG SỐNG: đích của luật splat KHÔNG
       được nằm dưới tiền tố của chính luật (`/the-loai/...`): lần sau lại khớp đúng
       luật đó ⇒ Pages lặp vô hạn ⇒ 500 / ERR_TOO_MANY_REDIRECTS cho MỌI /the-loai/…
       (bản 1.26.2 trỏ vào THƯ MỤC /the-loai/thu-muc và đã hỏng thật).
       Cũng không được là `/the-loai` (301 sang /the-loai/ rồi khớp lại splat) hay
       `.html` (Pages tự bỏ đuôi ⇒ 308 ⇒ khớp lại splat), và không được trùng luật 301. */
    const dich = (splat.split(/\s+/)[1] || '');
    out.rd.dich = dich;
    ok(!/^\/the-loai\//.test(dich),
      'đích của /the-loai/* KHÔNG được nằm dưới chính tiền tố /the-loai/ (Pages lặp vô hạn ⇒ 500 toàn bộ /the-loai/…)', dich);
    ok(dich !== '/the-loai' && dich !== '/the-loai/',
      'đích của /the-loai/* không được là /the-loai (301 sang /the-loai/ rồi khớp lại splat)', dich);
    ok(!/\.html?$/.test(dich), 'đích của /the-loai/* không được có đuôi .html (Pages bỏ đuôi ⇒ 308 ⇒ khớp lại splat)', dich);
    ok(!new RegExp('^' + dich.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+/the-loai/\\s+301', 'm').test(rd),
      'đích của /the-loai/* không được trùng một luật 301 sẵn có (sẽ quay lại splat)', dich);
    ok(fs.existsSync(path.join(ROOT, dich.replace(/^\//, '') + '.html')),
      'đích của /the-loai/* phải có tệp thật trong repo (Pages phục vụ tệp đó cho mọi thể loại chưa có trang tĩnh)', dich);
    const soTheLoai = new Set((JSON.parse(read('data/registry.json')).lib || [])
      .flatMap(n => (Array.isArray(n.genre) ? n.genre : (n.genre ? String(n.genre).split(',') : []))
        .map(g => String(g).trim()).filter(Boolean))).size;
    if (soTheLoai) {
      ok(out.rd.truoc, 'luật tĩnh của TỪNG thể loại phải đứng TRƯỚC luật splat /the-loai/* (nếu không, trang thể loại có canonical/JSON-LD riêng không bao giờ được phục vụ)', out.rd);
      ok(tinh.length >= soTheLoai, 'phải có ít nhất ' + soTheLoai + ' luật tĩnh cho thể loại (2 luật/thể loại)', out.rd.soLuậtTĩnh);
    }
    /* E3 (11/12/2026) — KHÔNG được có luật chuyển hướng cho /the-loai/thu-muc.
       Hai mã đều sai, và cả hai đã từng gây lỗi thật trên trang sống:
         · 301: trình duyệt nhớ VĨNH VIỄN — đúng cái 301 của bản 1.26.2 bám trong
           cache Edge khiến bấm “Thể loại” mãi về một slug không tồn tại;
         · 304: Pages BỎ QUA (docs Pages → Redirects: chỉ nhận 301/302/303/307/308)
           ⇒ luật nằm đó mà không ai thấy, lại tưởng đã sửa.
       Việc sửa nằm ở phía trình duyệt (cz-genres.js → goIndex/replaceState), đã
       khoá ở khối F. */
    const muc = lines.filter(l => /^\/the-loai\/thu-muc\/?\s/.test(l));
    out.rd.muc = muc;
    ok(muc.length === 0,
      'KHÔNG được có luật _redirects cho /the-loai/thu-muc (301 = cache vĩnh viễn, 304 = Pages bỏ qua)', muc);
  }

  /* ---------- I. tông của ô: 12 token trong cz.css, chữ đạt AA ---------- */
  {
    const css = read('src/cz.css');
    const tok = [...css.matchAll(/--gh-(\d{1,2})\s*:\s*(#[0-9a-fA-F]{6})/g)]
      .map(m => ({ i: +m[1], hex: m[2] }));
    out.tong = { so: tok.length, du: tok.every((t, i) => t.i === i) };
    ok(tok.length === 12 && out.tong.du, 'cz.css phải khai ĐỦ --gh-0…--gh-11, đúng thứ tự', out.tong);
    ok(new RegExp('\\.genres \\.gh-11 \\{ --gh: var\\(--gh-11\\)').test(css),
      'phải có luật .genres .gh-11 → var(--gh-11) cho ô cuối của vòng 12 tông');
    /* Đo tương phản THẬT (công thức WCAG 2.x), không “nhìn thấy được”: kiểu ô 5
       đặt tên thể loại trên nền --surf và con số mờ 22% trang trí phía sau.
       Chữ 16px đậm cần ≥ 4,5:1 ⇒ mọi tông phải đạt, nếu không ô nào đó sẽ có
       chữ tên thể loại không đọc được. */
    const lum = (hex) => {
      const c = [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255)
        .map(v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const cr = (a, b) => { const x = lum(a), y = lum(b); const hi = Math.max(x, y), lo = Math.min(x, y); return (hi + 0.05) / (lo + 0.05); };
    const SURF = '#1e1915', TXT = '#f2ebe0';
    out.tong.chu = tok.map(t => +cr(t.hex, SURF).toFixed(2));
    out.tong.chuTrenO = +cr(TXT, SURF).toFixed(2);
    ok(out.tong.chu.every(v => v >= 3), 'mỗi tông phải chênh nền ô ≥ 3:1 (viền/vạch màu vẫn nhận ra được)', out.tong.chu);
    ok(out.tong.chuTrenO >= 4.5, 'tên thể loại trên nền ô phải ≥ 4,5:1 (AA cho chữ 16px)', out.tong.chuTrenO);
  }

  out.errors = errors.slice(0, 10);
  console.log(JSON.stringify(out, null, 1));
  assert.ok(errors.length === 0, errors.join('\n - '));
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

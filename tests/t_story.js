/* ============================================================================
   Kiểm thử TRANG TRUYỆN + TRANG ĐỌC (/truyen/<slug>/)
   - thông tin truyện, danh sách chương, tìm/sắp xếp/nhảy chương
   - mở chương bằng #chuong-N và bằng link cũ #page-N
   - chuyển chương (nút + phím), lưu tiến độ thật vào máy
   - cài đặt đọc (cỡ chữ / nền / mở-đóng) và mục lục
   - tủ truyện / thích / đánh dấu
   - truyện 0 chương: khoá nút đọc, nói rõ “sắp ra mắt”, không lộ nội dung
   - Firebase bị chặn thì KHÔNG hiện số lượt đọc
   - mọi dạng đường dẫn tới được trang này: /truyen/<slug>/, /truyen, /reader/<slug>/,
     /truyen.html?slug=… — dạng nào cũng phải hiểu đúng tên truyện, không được lấy
     chữ "truyen"/"reader" trong đường dẫn làm slug
   ========================================================================== */
const path = require('path');
const fs = require('fs');
const { page, dataFetch } = require('./mk');
const log = [];
const p = page('truyen.html', {
  url: 'https://ssochuz.pages.dev/truyen/third-person/',
  fetch: dataFetch({ apiBase: 'https://cms.test', log })
});
const { win, doc, errors } = p;
const LS = win.localStorage;
const $ = s => doc.querySelector(s), $$ = s => [...doc.querySelectorAll(s)];
const txt = s => { const e = $(s); return e ? e.textContent.trim().replace(/\s+/g, ' ') : '<null>'; };
const click = s => { const e = typeof s === 'string' ? $(s) : s; if (!e) return 'MISSING ' + s; e.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); return 'ok'; };
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await wait(1200);
  const out = { errors0: errors.slice(0, 5) };

  /* ---------- thông tin truyện ---------- */
  out.story = {
    title: doc.title,
    h1: txt('#shero h1'),
    crumb: txt('#crumb'),
    meta: txt('#shero .meta'),
    actions: $$('#shero .btn-row > *').map(b => b.textContent.trim()),
    readHref: ($('#shero .btn-row a.btn.pri') || {}).getAttribute ? $('#shero .btn-row a.btn.pri').getAttribute('href') : '',
    infoRows: $$('#shero .info .r').length,
    tabChapCt: txt('#tabChapCt')
  };
  out.chapters = { n: $$('#chapGrid .cha').length, first: txt('#chapGrid .cha') };
  /* Trang truyện KHÔNG còn nút Thích (yêu cầu chủ trang: chỉ thích trong trang đọc) */
  const lb = $('#likeBtn');
  out.likeBtn = { present: !!lb, removed: !lb, shelf: !!$('#shelfBtn'), share: !!$('#shareBtn') };
  if (lb) out.errors0.push('trang truyện vẫn còn nút Thích — yêu cầu là bỏ, chỉ để lại trong trang đọc');
  /* icon SVG local từ Tabler: tim + tủ sách phải là 2 hình khác nhau */
  const heroIcons = $$('#shero .btn-row svg').map(s => s.innerHTML.replace(/\s+/g, ' ').trim());
  out.icons = { soIcon: heroIcons.length, khacNhau: new Set(heroIcons).size === heroIcons.length };
  if (heroIcons.length && new Set(heroIcons).size !== heroIcons.length) out.errors0.push('hai nút ở trang truyện dùng trùng một icon');
  /* tìm chương */
  const cq = $('#chapQ');
  cq.value = 'kẹo'; cq.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(250);
  out.chapSearch = { n: $$('#chapGrid .cha').length, text: txt('#chapGrid .cha') };
  cq.value = ''; cq.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(220);
  /* sắp xếp */
  out.chapFirstDefault = txt('#chapGrid .cha');
  click($$('#chapSort button')[0]); await wait(150);
  out.chapNewFirst = txt('#chapGrid .cha');
  click($$('#chapSort button')[1]); await wait(120);

  /* ---------- mở chương bằng hash ---------- */
  win.location.hash = '#chuong-3';
  await wait(450);
  out.reading = {
    on: doc.body.classList.contains('reading'),
    head: txt('#rdHead'),
    sub: txt('#rdSub'),
    blocks: $$('#rdText > *').length,
    crumb: txt('#rdCrumb'),
    nav: $$('#rdNav button').map(b => b.textContent.trim()),
    acts: $$('#rdActs > *').map(b => b.textContent.trim()),
    progress: LS.getItem('ssochuz-prog-third-person')
  };

  /* ---------- chuyển chương bằng nút + phím ---------- */
  click('#navNext'); await wait(400);
  out.afterNext = { head: txt('#rdHead'), progress: LS.getItem('ssochuz-prog-third-person') };
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await wait(300);
  out.afterKey = txt('#rdHead');
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); await wait(300);
  out.afterKeyBack = txt('#rdHead');

  /* ---------- thích / lưu / đánh dấu ---------- */
  click('#actLike'); click('#actSave'); click('#actMark'); await wait(120);
  out.marks = {
    like: LS.getItem('ssochuz-like-third-person'),
    shelf: LS.getItem('ssochuz-shelf'),
    mark: LS.getItem('ssochuz-mark-third-person')
  };

  /* ---------- cài đặt đọc ---------- */
  click('#rdSet'); await wait(150);
  out.settings = { open: $('#setSheet').classList.contains('on'), rows: $$('#setBody .srow2').length };
  const sizeOpts = $$('#setBody button[data-set="size"]');
  click(sizeOpts[3]); await wait(120);
  const themeOpts = $$('#setBody button[data-set="theme"]');
  click(themeOpts[2]); await wait(120);  /* Tối — chỉ còn 3 tông */
  const modeOpts = $$('#setBody button[data-set="mode"]');
  click(modeOpts[1]); await wait(200);
  out.readerPref = LS.getItem('ssochuz-reader');
  out.rdState = { theme: doc.body.dataset.rd, mode: win.CZ.rdGet().mode, size: win.CZ.rdGet().size };
  click($$('#setSheet [data-shut]')[0]); await wait(80);

  /* ---------- mục lục ---------- */
  click('#rdToc'); await wait(150);
  out.toc = { open: $('#tocSheet').classList.contains('on'), rows: $$('#tocList a').length, name: txt('#tocName') };
  click($$('#tocSheet [data-shut]')[0]); await wait(80);

  /* ---------- không có số liệu thì không hiện số ---------- */
  out.noFakeStats = !/lượt đọc/.test(txt('#rdActs')) && !!(win.CZ._memo.stats && !win.CZ._memo.stats.on);

  /* ---------- thoát về trang truyện ---------- */
  click('#rdBack'); await wait(250);
  out.back = { reading: doc.body.classList.contains('reading'), hash: win.location.hash, chapNow: txt('#chapGrid .cha.now') };

  /* ---------- link cũ #page-N ---------- */
  const r2 = page('truyen.html', { url: 'https://ssochuz.pages.dev/truyen/lunar-secret/#page-5', fetch: dataFetch() });
  await wait(1500);
  out.legacy = {
    errors: r2.errors.slice(0, 3),
    reading: r2.doc.body.classList.contains('reading'),
    head: (r2.doc.querySelector('#rdHead') || {}).textContent,
    progress: r2.win.localStorage.getItem('ssochuz-prog-lunar-secret')
  };

  /* ---------- truyện 0 chương (“Sắp ra mắt”) ----------
     15/12/2026: slug `my-boss` đã biến mất khỏi data/registry (chỉ còn
     buy-my-boss, my-boss-i-love-you) — trỏ vào truyện0 chương CÓ THẬT để
     phép kiểm “Sắp ra mắt” lại đo đúng sản phẩm, không đo trang Không tìm thấy. */
  const r3 = page('truyen.html', { url: 'https://ssochuz.pages.dev/truyen/busaba-lac-loi-giua-em-trang/', fetch: dataFetch() });
  await wait(1400);
  /* chỉ lấy chữ NGƯỜI ĐỌC THẤY: bỏ nội dung <script>/<style> (mã nguồn nhúng trong trang) */
  const body3 = (() => {
    const c = r3.doc.body.cloneNode(true);
    c.querySelectorAll('script, style, template').forEach(el => el.remove());
    return c.textContent.replace(/\s+/g, ' ').trim();
  })();
  out.locked = {
    errors: r3.errors.slice(0, 3),
    h1: (r3.doc.querySelector('#shero h1') || {}).textContent,
    readLocked: !!r3.doc.querySelector('#shero .btn-row button[disabled]'),
    saysSoon: /sắp ra mắt/i.test(body3),                 /* nhãn trạng thái trên đầu trang vẫn còn */
    khongLapCauDai: !/chưa có chương nào/i.test(body3),  /* đã bỏ 2 dòng “chưa có chương nào — Sắp ra mắt” theo yêu cầu */
    hasBlogLink: /blogspot\.com/.test(r3.doc.body.innerHTML),
    noContent: (r3.doc.querySelector('#rdText') || {}).innerHTML === ''
  };
  /* 01/12: tab “Danh sách chương” của bộ 0 chương trước đây TRỐNG TRƠN (chỉ còn ô
     tìm + nút Cũ nhất + Tới chương) — trông như hỏng. Nay .chapbar bị ẩn và chỉ
     còn một dòng .chnone mời theo dõi (ảnh chủ trang báo). */
  out.locked.zeroChap = {
    barHidden: !!(r3.doc.querySelector('#chapBar') && r3.doc.querySelector('#chapBar').hidden),
    noneLine: (r3.doc.querySelector('#chapGrid') || {}).textContent.replace(/\s+/g, ' ').trim()
  };
  if (!out.locked.zeroChap.barHidden) out.errors0.push('bộ 0 chương: #chapBar (tìm/sắp xếp/Tới chương) phải ẩn, đang hiện');
  if (!/chưa lên sóng/.test(out.locked.zeroChap.noneLine)) out.errors0.push('bộ 0 chương: #chapGrid phải có dòng .chnone mời theo dõi, KHÔNG lặp “chưa có chương nào” (thấy “' + out.locked.zeroChap.noneLine + '”)');
  if (!out.locked.khongLapCauDai) out.errors0.push('trang truyện còn câu “chưa có chương nào — đang ở trạng thái Sắp ra mắt” (chủ trang yêu cầu bỏ)');
  if (!out.locked.saysSoon) out.errors0.push('bộ “Sắp ra mắt” không còn nhãn trạng thái nào trên trang truyện');
  r3.win.location.hash = '#chuong-1'; await wait(250);
  out.lockedAfterHash = r3.doc.body.classList.contains('reading');

  /* ---------- slug không tồn tại: phải hiện “Không tìm thấy” và bấm tab
     Bình luận không được ném TypeError (N = null ở nhánh showError) ---------- */
  const rNF = page('truyen.html', { url: 'https://ssochuz.pages.dev/truyen/khong-ton-tai-nhe/', fetch: dataFetch() });
  await wait(1400);
  rNF.doc.dispatchEvent(new rNF.win.KeyboardEvent('keydown', { key: '3', bubbles: true }));
  await wait(300);
  out.notFound = {
    h1: (rNF.doc.querySelector('#shero h1') || {}).textContent || '',
    loi: rNF.errors.slice(0, 3)
  };
  if (!/Không tìm thấy/.test(out.notFound.h1))
    out.errors0.push('slug lạ phải hiện trạng thái “Không tìm thấy truyện” (thấy: ' + out.notFound.h1 + ')');
  if (out.notFound.loi.length)
    out.errors0.push('trang không tìm thấy ném lỗi JS khi bấm tab Bình luận: ' + out.notFound.loi.join(' | '));

  
  /* ---------- link cũ /reader?slug=…&ch=… vẫn mở đúng chương ---------- */
  const r4 = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/reader?slug=third-person&ch=3',
    fetch: dataFetch({ apiBase: 'https://cms.test' }),
    config: { CZ_API: '' }
  });
  await wait(700);
  out.cuReader = {
    errors: r4.errors.slice(0, 3),
    title: (r4.doc.querySelector('#rdHead') || {}).textContent,
    sub: (r4.doc.querySelector('#rdSub') || {}).textContent,
    reading: r4.doc.body.classList.contains('reading')
  };

  /* ---------- số chương hiển thị lấy từ TIÊU ĐỀ, không lấy vị trí ----------
     “Third Person” mở đầu bằng “Lời Mở Đầu” nên vị trí 2 thực ra là “Chương 1”. */
  const r5 = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/third-person/#chuong-2',
    fetch: dataFetch({ apiBase: 'https://cms.test' })
  });
  await wait(900);
  const rows5 = [...r5.doc.querySelectorAll('#chapGrid .cha')].slice(0, 3)
    .map(a => a.querySelector('.no').textContent + '|' + a.querySelector('.nm').textContent);
  click5(r5, '#rdBar button[title]');   /* mở ngăn kéo mục lục */
  await wait(200);
  const toc5 = [...r5.doc.querySelectorAll('#tocList a')].slice(0, 3)
    .map(a => a.querySelector('.no').textContent + '|' + a.querySelector('.nm').textContent);
  out.danhSoChuong = {
    tieuDe: r5.doc.querySelector('#rdHead').textContent,
    nhanChuong: r5.doc.querySelector('#rdSub').textContent,
    crumb: r5.doc.querySelector('#rdCrumb').textContent.replace(/\s+/g, ' ').trim(),
    luoi3DongDau: rows5,
    mucLuc3DongDau: toc5,
    loi: r5.errors.slice(0, 3)
  };
  function click5(pp, sel, txt) {
    const el = txt ? [...pp.doc.querySelectorAll(sel)].find(e => e.textContent.includes(txt)) : pp.doc.querySelector(sel);
    if (el) el.dispatchEvent(new pp.win.MouseEvent('click', { bubbles: true }));
    return !!el;
  }

  /* ---------- các dạng đường dẫn Cloudflare Pages có thể đưa tới ----------
     Pages proxy /truyen/<slug>/ về trang truyện mà GIỮ NGUYÊN URL, nhưng cũng có
     lúc người đọc vào thẳng /truyen, /truyen.html?slug=… hoặc link /reader/<slug>/
     đời cũ. Dạng nào cũng phải hiểu đúng, không được lấy chữ "truyen" làm tên truyện. */
  const r6 = page('truyen.html', { url: 'https://ssochuz.pages.dev/truyen', fetch: dataFetch() });
  const r7 = page('truyen.html', { url: 'https://ssochuz.pages.dev/reader/lunar-secret/', fetch: dataFetch() });
  const r8 = page('truyen.html', { url: 'https://ssochuz.pages.dev/truyen.html?slug=third-person', fetch: dataFetch() });
  await wait(1400);
  const h1 = pp => (pp.doc.querySelector('#shero h1') || {}).textContent || '';
  out.duongDan = {
    khongCoSlug: { h1: h1(r6), noiRo: /thiếu tên truyện/i.test(r6.doc.body.textContent), loi: r6.errors.slice(0, 3) },
    readerCoSlug: { h1: h1(r7), head: (r7.doc.querySelector('#rdHead') || {}).textContent, loi: r7.errors.slice(0, 3) },
    htmlVoiQuery: { h1: h1(r8), loi: r8.errors.slice(0, 3) },
    khongNhamTenTruyen: !/“truyen”|“reader”/.test(h1(r6) + h1(r7) + h1(r8))
  };

  /* ---------- Thể loại (01/12, mục 2.1): tab Thông tin có hàng “Thể loại”, mỗi tên
     là link /?genre=… ; #thong-tin (đích của nhãn “+N” trên thẻ) phải mở đúng tab ---------- */
  {
    const reg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data/registry.json'), 'utf8'));
    const tp = reg.lib.find(n => n.slug === 'third-person');
    tp.genre = ['Ngôn tình', 'Học đường', 'HEA'];
    const base = dataFetch({ apiBase: 'https://cms.test', log });
    const fetchG = (url, opt) => String(url).includes('/data/registry.json')
      ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reg), text: () => Promise.resolve(JSON.stringify(reg)) })
      : base(url, opt);
    const p9 = page('truyen.html', { url: 'https://ssochuz.pages.dev/truyen/third-person/#thong-tin', fetch: fetchG });
    await wait(1200);
    const dd = [...p9.doc.querySelectorAll('#storyInfo .ikv')].find(k => ((k.querySelector('dt') || {}).textContent || '').trim() === 'Thể loại');
    /* 05/12/2026: thể loại trong tab Thông tin đổi từ chữ gạch chân (.glink)
       sang CHIP (.gchip) — cùng ngôn ngữ hình với nhãn trên thẻ trang chủ.
       Phép kiểm giữ nguyên: đủ 3, đúng thứ tự, mỗi cái là link thật. */
    const links = dd ? [...dd.querySelectorAll('a.gchip')] : [];
    out.theLoaiStory = {
      co: !!dd, tab: !!p9.doc.querySelector('#pane-info:not([hidden])'),
      links: links.map(a => a.textContent.trim() + ' → ' + a.getAttribute('href')), loi: p9.errors.slice(0, 3)
    };
    /* 10/12/2026 — chip thể loại trỏ TRANG THỂ LOẠI /the-loai/<slug>/ (đích cũ
       /?genre=… là trang chủ: bấm xong người đọc không thấy gì xảy ra). */
    if (!dd || links.length !== 3 || links[0].getAttribute('href') !== '/the-loai/ngon-tinh/' || links[2].textContent.trim() !== 'HEA')
      errors.push('tab Thông tin phải có hàng “Thể loại” là CHIP (.gchip) dẫn /the-loai/<slug>/ cho từng thể loại (đủ 3, đúng thứ tự): ' + JSON.stringify(out.theLoaiStory.links));
    /* chip phải CÓ THẬT trong HTML, không phải chữ trần: người đọc bấm được */
    if (dd && dd.querySelectorAll('a.gchip').length && !/class="gchip"/.test(dd.innerHTML))
      errors.push('hàng Thể loại phải render chip thật (.gchip), không phải chữ trần');
    if (!out.theLoaiStory.tab) errors.push('#thong-tin phải mở tab Thông tin (đích của nhãn “+N” trên thẻ)');
    p9.win.close();
  }

out.errors1 = errors.slice(0, 6);
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();

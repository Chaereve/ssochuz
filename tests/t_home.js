/* ============================================================================
   Kiểm thử TRANG CHỦ (bố cục hero landing)
   - dựng được hero / số liệu / bàn đọc / khám phá (4 tab) / thư viện
   - thẻ truyện trỏ đúng /truyen/<slug>/ (link thật, không phải # ảo)
   - tìm kiếm, lọc, sắp xếp, phân trang chạy thật
   - “Bàn đọc” gộp đang-đọc-dở + tủ truyện, xoá được từng bộ
   - KHÔNG hiện số lượt đọc khi Firebase bị chặn (không bịa số)
   ========================================================================== */
const { page, dataFetch } = require('./mk');
const fs = require('fs'), path = require('path');
const p = page('index.html', { fetch: dataFetch() });
const { win, doc, errors } = p;
const LS = win.localStorage;
const $ = s => doc.querySelector(s), $$ = s => [...doc.querySelectorAll(s)];
const txt = s => { const e = $(s); return e ? e.textContent.trim().replace(/\s+/g, ' ') : '<null>'; };
const click = s => { const e = typeof s === 'string' ? $(s) : s; if (!e) return 'MISSING ' + s; e.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); return 'ok'; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const LIB = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data/registry.json'), 'utf8')).lib;

(async () => {
  await wait(900);
  const out = { errors0: errors.slice(0, 5) };

  /* ---------- hero ---------- */
  out.hero = {
    slides: $$('#stage .slide').length,
    showing: $$('#stage .slide.on').length,
    title: (($('#stage .slide.on h1') || {}).textContent || '').trim(),
    cta: $$('#stage .slide.on .btn-row a, #stage .slide.on .btn-row button').map(b => b.textContent.trim()),
    readHref: ($('#stage .slide.on .btn-row a') || {}).getAttribute ? $('#stage .slide.on .btn-row a').getAttribute('href') : '',
    dots: $$('#hDots button').length,
    strip: $$('#hStrip button').length,
    /* 2026-10-29: hero dùng ảnh nền full-bleed thật (<img> trong .hb-media) */
    hasMediaBg: !!$('#hero .hb-media'),
    hasDarkScrim: !!$('#hero .hb-scrim'),
    playBtn: !!$('#hPlay')
  };
  click($$('#hDots button')[1]); await wait(120);
  out.heroAfterDot = (($('#stage .slide.on h1') || {}).textContent || '').trim() === (LIB.find(n => n.slug === p.win.CZ.slides(p.win.CZ._memo.reg)[1].slug) || {}).title;

  /* ---------- thư viện (dải số liệu đã bỏ 30/10/2026 — xem docs §29) ---------- */
  out.cards = { n: $$('#grid .card').length, pager: txt('#pager'), firstHref: ($('#grid .card') || {}).getAttribute('href') };
  out.cardsAreRealLinks = /^\/truyen\/[^/]+\/$/.test(out.cards.firstHref || '');
  out.genreGone = !$('#genreGroup') && !$$('#genreTabs [data-genre]').length;
  if ($('#genreGroup')) errors.push('#genreGroup phải được gỡ');

  /* ---------- tìm kiếm + lọc ---------- */
  const q = $('#q');
  q.value = 'chain'; q.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(300);
  out.search = { n: $$('#grid .card').length, fcount: txt('#fcount'), chip: txt('#fpick') };
  q.value = ''; q.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(300);
  /* Thanh lọc kiểu Linear (vòng 54): tình trạng + năm + 18+ nằm trong popover
     “Bộ lọc”, đang lọc thì hiện hàng chip xoá được ngay dưới thanh */
  click('#fBtn'); await wait(120);
  out.popMo = { open: !$('#fPop').hidden, expanded: $('#fBtn').getAttribute('aria-expanded'), rows: $$('#fPopB .opt').length };
  const opts = $$('#fPopB .opt');
  out.chips = opts.map(c => c.textContent.trim());
  const stOpt = opts.find(b => /Hoàn thành/.test(b.textContent));
  click(stOpt); await wait(220);
  out.tabFilter = { label: stOpt.textContent.trim(), n: $$('#grid .card').length,
    checked: stOpt.getAttribute('aria-checked'), badge: txt('#fBtnN') };
  const allOpt = opts.find(b => /^Tất cả/.test(b.textContent.trim()));
  click(allOpt); await wait(200);
  /* tình trạng lọc trong popover — không còn ô “Tình trạng” trùng lặp */
  out.statusSel = { conOLoc: !!$('#fStatus'), n0: $$('#grid .card').length };
  click(stOpt); await wait(220);
  out.statusFilter = { n: $$('#grid .card').length, chip: txt('#fpick'), fcount: txt('#fcount') };
  /* 18+ ghép được với tình trạng: bật lên thì số thẻ phải ≤ số thẻ đang có */
  const nDone = $$('#grid .card').length;
  const opt18 = opts.find(b => /^18\+/.test(b.textContent.trim()));
  click(opt18); await wait(220);
  out.adultChip = {
    on: opt18.getAttribute('aria-checked') === 'true',
    n: $$('#grid .card').length, leDone: $$('#grid .card').length <= nDone,
    fcount: txt('#fcount'), badge: txt('#fBtnN')
  };
  click(opt18); await wait(160);
  click(allOpt); await wait(200);
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(120);
  out.popDong = { hidden: $('#fPop').hidden, expanded: $('#fBtn').getAttribute('aria-expanded'), chipRong: txt('#fpick') };
  /* sắp xếp: nút chữ mở listbox tự vẽ (không còn <select> của hệ điều hành) */
  const sortOpts = () => $$('#fSortBody .opt');
  out.sortOptions = sortOpts().map(o => o.textContent.trim());
  click('#fSort'); await wait(120);
  out.sortMenuMo = { open: !$('#fSortList').hidden, expanded: $('#fSort').getAttribute('aria-expanded') };
  click(sortOpts().find(o => /Tên A → Z/.test(o.textContent))); await wait(250);
  out.sortAZ = (($('#grid .card h3') || {}).textContent || '').trim();
  out.sortNhan = txt('#fSortVal');
  out.sortDong = !$('#fSortList').hidden;
  click('#fSort'); await wait(120);
  click(sortOpts().find(o => /^Mới nhất/.test(o.textContent))); await wait(200);

  /* ---------- tìm nhanh (⌘K / phím /) ---------- */
  click('#czJump'); await wait(200);
  const jb = doc.querySelector('#czJumpBox');
  const ji = doc.querySelector('#czJumpInput');
  ji.value = 'third'; ji.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(200);
  out.jump = {
    open: !!jb && jb.classList.contains('on'),
    results: jb ? jb.querySelectorAll('#czJumpRes a').length : 0,
    first: jb && jb.querySelector('#czJumpRes a') ? jb.querySelector('#czJumpRes a').textContent.trim() : ''
  };
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(120);
  out.jumpClosedByEsc = !jb.classList.contains('on');

  /* ---------- Khám phá: 4 tab, mở đúng nội dung ---------- */
  out.exp = { tabs: $$('#expTabs button').map(b => b.textContent.trim()), visible: $$('#kham-pha > .expane:not(.hide)').map(d => d.id) };
  click($$('#expTabs button')[1]); await wait(120);
  out.expRank = { visible: $$('#kham-pha > .expane:not(.hide)').map(d => d.id), rows: $$('#rank .rank').length };
  click($$('#expTabs button')[2]); await wait(120);
  out.expSched = { visible: $$('#kham-pha > .expane:not(.hide)').map(d => d.id), rows: $$('#sched .sched').length };
  click($$('#expTabs button')[3]); await wait(120);
  out.expAdapt = { visible: $$('#kham-pha > .expane:not(.hide)').map(d => d.id), tabs: $$('#ltabs .tab').map(b => b.textContent.trim()), rows: $$('#lcontent .srow').length };
  /* link cũ #bxh vẫn mở đúng tab */
  p.win.location.hash = '#bxh'; await wait(150);
  out.expHashLink = { visible: $$('#kham-pha > .expane:not(.hide)').map(d => d.id) };

  /* ---------- BXH: Firebase bị chặn thì không hiện số ---------- */
  out.rank = { rows: $$('#rank .rank').length, src: txt('#rankSrc'), tabs: $$('#rankTabs .tab').map(b => b.textContent.trim()) };
  out.rankHasNoFakeNumbers = !/lượt|phiếu/.test(txt('#rank'));
  const rc = $$('#rankTabs .tab');
  click(rc[rc.length - 1]); await wait(120);
  out.rankChap = txt('#rank .rank');
  out.sched = { rows: $$('#sched .sched').length, src: txt('#schedSrc') };
  /* 21/11/2026: “Mới cập nhật” đổi sang bố cục tạp chí (C) + cờ MỚI 2c-i →
     1 thẻ nêu bật .nf + 7 dòng gọn .nr; mỗi mục có nhãn chương + cờ “MỚI”. */
  out.newRail = {
    feat: $$('#newRail .nf').length, rows: $$('#newRail .nr').length,
    title: (($('#newRail .nf-tt') || {}).textContent || ''),
    chap: (($('#newRail .nchap') || {}).textContent || ''),
    flag: (($('#newRail .nflag') || {}).textContent || ''),
    note: ($('#newSub') ? 'còn nhãn đếm' : 'không còn nhãn đếm')
  };
  if (out.newRail.feat !== 1) errors.push('Mới cập nhật phải có đúng 1 thẻ nêu bật');
  if (out.newRail.rows !== 7) errors.push('Mới cập nhật phải có đúng 7 dòng gọn');
  /* 23/11/2026: nhãn chương là chương MỚI NHẤT ĐANG HIỆN (registry.lastChapter),
     KHÔNG còn là tổng số chương — bộ “Mở đầu + Chương 1” từng hiện “Chương 2”,
     đúng số của chương 2 đang là nháp, nên người viết tưởng nháp lọt ra ngoài
     web. Dữ liệu cũ chưa có lastChapter thì in “N chương” (một LƯỢNG). Ca có
     lastChapter nằm ở t_new_rail.js. */
  if (!/^(Chương \d+|\d+ chương)$/.test(out.newRail.chap)) errors.push('Mới cập nhật: nhãn chương phải là “Chương N” hoặc “N chương”');
  if (/^Chương \d+$/.test(out.newRail.chap) && !LIB.some((b) => b.lastChapter)) errors.push('Mới cập nhật: mẫu chưa có lastChapter thì phải in “N chương”, không được đoán “Chương N”');
  if (out.newRail.flag !== 'Mới') errors.push('Mới cập nhật: thiếu cờ “MỚI”');
  if ($('#newSub')) errors.push('Mới cập nhật: phải bỏ nhãn đếm “N bộ · 1 nêu bật”');

  /* My Space is now a separate page; its history/shelves are covered in t_space.js. */
  out.spaceSeparate = !$('#ban-doc') && !!doc.querySelector('a[href="/my-space"]');
  if (!out.spaceSeparate) errors.push('My Space must link to its own page, not render on home');

  /* ---------- menu điện thoại: mở/đóng, Esc, bấm ra ngoài, có báo trạng thái ---------- */
  {
    const burger = $('#czBurger'), mnav = $('#czMnav');
    const key = (k) => doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true }));
    const st = () => ({ expanded: burger.getAttribute('aria-expanded'), open: mnav.classList.contains('on'), label: burger.getAttribute('aria-label') });
    out.menuDau = st();
    click(burger); await wait(60);
    out.menuMo = st();
    key('Escape'); await wait(60);
    out.menuEsc = st();
    click(burger); await wait(60);
    click($('#hdr') || doc.body); await wait(60);
    out.menuBamNgoai = st();
    out.menuCo = { ariaControls: burger.getAttribute('aria-controls'), soLink: $$('#czMnav a').length, nhan: $$('#czNav a .nav-lbl').map(e => e.textContent.trim()) };
  }

  out.errors1 = errors.slice(0, 6);
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();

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
/* Hero trong bài này dùng 8 slide ĐÃ CẤU HÌNH (trồng vào registry) để phép đổi
   slide có nghĩa; nhánh fallback (chưa cấu hình ⇒ 1 slide) khoá ở mục CUỐI. */
const p = page('index.html', { fetch: dataFetch({ slides: 8 }) });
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

  /* ---------- 01/12/2026 · mục 2.2: tìm KHÔNG DẤU + tìm trong TÓM TẮT + trống có lối đi ---------- */
  {
    const F = (t) => p.win.CZ.fold(t);
    /* một từ có nghĩa (≥6 ký tự, CÓ DẤU) chỉ xuất hiện trong TÓM TẮT — không có trong
       tên/tác giả/couple nào; dùng nó cho cả phép "không dấu" (tên truyện trong dữ
       liệu mẫu gần như không có dấu) lẫn phép "tóm tắt" */
    let coDau = null, khongDau = '';
    const hay = (n) => F([n.title, n.author, n.couple].join(' '));
    let tuTomTat = null, boTomTat = null;
    for (const n of LIB) {
      for (const w of String(n.syn || '').split(/[^\p{L}\p{N}]+/u)) {
        if (w.length < 6 || !/[\u00C0-\u1EF9]/.test(w)) continue;
        if (!LIB.some(m => hay(m).includes(F(w)))) { tuTomTat = w; boTomTat = n; break; }
      }
      if (tuTomTat) { coDau = n; khongDau = F(tuTomTat); break; }
    }
    if (!tuTomTat) errors.push('dữ liệu mẫu phải có ít nhất một từ chỉ nằm trong tóm tắt để kiểm phép tìm tóm tắt');
    /* ô tìm kiếm thư viện */
    const q2 = $('#q');
    q2.value = khongDau; q2.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(300);
    out.tinhKhongDau = { tuCoDau: tuTomTat, cuum: khongDau, bo: coDau ? coDau.title : '', n: $$('#grid .card').length, co: !!(coDau && $('#grid a[href="/truyen/' + coDau.slug + '/"]')) };
    if (!out.tinhKhongDau.co) errors.push('ô tìm kiếm phải khớp KHÔNG DẤU: “' + khongDau + '” (có dấu: “' + tuTomTat + '”)');
    if (tuTomTat) {
      q2.value = tuTomTat; q2.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(300);
      out.tomTat = { tu: tuTomTat, bo: boTomTat.title, n: $$('#grid .card').length, co: !!$('#grid a[href="/truyen/' + boTomTat.slug + '/"]') };
      if (!out.tomTat.co) errors.push('ô tìm kiếm phải khớp TÓM TẮT: “' + tuTomTat + '” → ' + boTomTat.title);
    } else out.tomTat = null;
    q2.value = 'zzz-khong-co-truyen-nay'; q2.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(300);
    out.rong = { chu: txt('#grid'), link: $$('#grid .empty a').map(a => a.getAttribute('href')) };
    if (!/Không có truyện nào khớp “zzz-khong-co-truyen-nay”/.test(out.rong.chu)) errors.push('trạng thái trống phải nhắc đúng cụm đang tìm');
    if (!out.rong.link.some(h => h.indexOf('/tac-gia/?q=zzz-khong-co-truyen-nay') === 0) || !out.rong.link.some(h => h.indexOf('/couple/?q=') === 0) || !out.rong.link.some(h => h === '/boc-bai/'))
      errors.push('trạng thái trống phải có lối đi: Tác giả · Couple · Bốc bài (thấy ' + out.rong.link.join(',') + ')');
    if (!$('#clrAll')) errors.push('trạng thái trống vẫn phải có nút xoá lọc');
    q2.value = ''; q2.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(200);
    /* bảng ⌘K */
    click('#czJump'); await wait(150);
    ji.value = khongDau; ji.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(200);
    out.jumpKhongDau = { n: jb.querySelectorAll('#czJumpRes a').length, co: !!(coDau && jb.querySelector('#czJumpRes a[href="/truyen/' + coDau.slug + '/"]')) };
    if (!out.jumpKhongDau.co) errors.push('⌘K phải khớp KHÔNG DẤU: “' + khongDau + '”');
    if (tuTomTat) {
      ji.value = tuTomTat; ji.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(200);
      const row = jb.querySelector('#czJumpRes a[href="/truyen/' + boTomTat.slug + '/"]');
      out.jumpTomTat = { co: !!row, doan: row ? row.querySelector('.tx span').textContent : '' };
      if (!row) errors.push('⌘K phải khớp TÓM TẮT: “' + tuTomTat + '” → ' + boTomTat.title);
      else if (!/“/.test(out.jumpTomTat.doan)) errors.push('dòng phụ bộ chỉ khớp qua tóm tắt phải hiện đoạn tóm tắt trong ngoặc');
    }
    ji.value = 'zzz-khong-co-truyen-nay'; ji.dispatchEvent(new win.Event('input', { bubbles: true })); await wait(200);
    out.jumpRong = { link: $$('#czJumpRes .jem a').map(a => a.getAttribute('href')) };
    if (out.jumpRong.link.length < 3) errors.push('⌘K trống phải có lối đi Tác giả · Couple · Bốc bài');
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(120);
  }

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

    /* 01/12/2026 · sidebar chia NHÓM theo ý định: chín mục trộn mục trang chủ
       (anchor /#…) với trang riêng; hai nhãn nhỏ “Khám phá” / “Danh sách” cho
       người đọc biết mục nào để tìm gì. My Space đứng riêng trên cùng. Mục vẫn
       là <a> trực tiếp trong nhóm nên số link, nhãn, thứ tự không đổi. */
    const caps = $$('#czNav .nav-cap').map(e => e.textContent.trim());
    const grpOf = (k) => { const a = $(`#czNav a[data-k="${k}"]`); const g = a && a.closest('.nav-grp'); return g && g.querySelector('.nav-cap') ? g.querySelector('.nav-cap').textContent.trim() : ''; };
    out.navNhom = {
      nhan: caps,
      soLink: $$('#czNav a').length,
      thuTu: $$('#czNav a').map(a => a.getAttribute('data-k')),
      nhom: Object.fromEntries(['space', 'library', 'new', 'dice', 'rank', 'sched', 'authors', 'couples', 'series'].map(k => [k, grpOf(k)])),
      roleGroup: $$('#czNav .nav-grp[role="group"]').length,
      laybId: $$('#czNav .nav-grp[role="group"]').every(g => !!doc.getElementById(g.getAttribute('aria-labelledby'))),
      mySpaceKhongNhan: grpOf('space') === ''
    };
    if (out.navNhom.soLink !== 9) errors.push('sidebar phải có đủ 9 mục (thấy ' + out.navNhom.soLink + ')');
    if (caps.join('|') !== 'Khám phá|Danh sách') errors.push('hai nhãn nhóm sai: ' + caps.join('|'));
    ['library', 'new', 'dice', 'rank', 'sched'].forEach(k => { if (grpOf(k) !== 'Khám phá') errors.push(k + ' phải thuộc nhóm Khám phá'); });
    ['authors', 'couples', 'series'].forEach(k => { if (grpOf(k) !== 'Danh sách') errors.push(k + ' phải thuộc nhóm Danh sách'); });
    if (!out.navNhom.mySpaceKhongNhan) errors.push('My Space đứng riêng, không thuộc nhóm có nhãn');
    if (out.navNhom.roleGroup !== 2 || !out.navNhom.laybId) errors.push('nhóm có nhãn phải là role=group với aria-labelledby trỏ tới .nav-cap thật');
  }

  /* ---------- hero CHƯA cấu hình slide ⇒ chỉ nêu MỘT bộ (01/12/2026) ----------
     Bản cũ lấy 8 bộ mới nhất làm fallback = TRÙNG HẾT dải “Mới cập nhật” ngay
     bên dưới (16 ô bìa cho 8 truyện). Nay fallback = đúng 1 slide (bộ có chương
     mới nhất), component tự ẩn quạt bìa + nút tạm dừng; muốn hero xoay thì chủ
     trang cấu hình slide ở admin → CMS trang chủ. */
  {
    const pf = page('index.html', { fetch: dataFetch() });      /* registry thật: slides rỗng */
    await wait(900);
    const d = pf.doc, slidesF = pf.win.CZ.slides(pf.win.CZ._memo.reg);
    const newest = LIB.filter(n => parseInt(n.chapters, 10) > 0).sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')))[0];
    out.heroFallback = {
      soSlide: [...d.querySelectorAll('#stage .slide')].length,
      tieuDe: ((d.querySelector('#stage .slide.on h1') || {}).textContent || '').trim(),
      quatAn: !!d.querySelector('#hero .fan[hidden]'),
      tamDungAn: !!d.querySelector('#hero [data-hb-play][hidden]'),
      soSlideTuCZ: slidesF.length,
      newRail: [...d.querySelectorAll('#newRail a[href^="/truyen/"]')].length
    };
    if (out.heroFallback.soSlide !== 1) errors.push('hero chưa cấu hình slide phải đúng 1 slide (thấy ' + out.heroFallback.soSlide + ')');
    if (out.heroFallback.tieuDe !== newest.title) errors.push('slide fallback phải là bộ có chương mới nhất “' + newest.title + '” (thấy “' + out.heroFallback.tieuDe + '”)');
    if (!out.heroFallback.quatAn || !out.heroFallback.tamDungAn) errors.push('hero 1 slide phải ẩn quạt bìa + nút tạm dừng');
    if (out.heroFallback.soSlideTuCZ !== 1) errors.push('CZ.slides() rỗng cấu hình phải trả 1 mục (thấy ' + out.heroFallback.soSlideTuCZ + ')');
    if (out.heroFallback.newRail < 8) errors.push('dải Mới cập nhật vẫn phải đủ 8 mục');
    pf.win.close();
  }

  out.errors1 = errors.slice(0, 6);
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();

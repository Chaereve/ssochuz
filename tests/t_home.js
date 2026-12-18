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
const p = page('index.html', { fetch: dataFetch({ slides: 8, stripGenres: true }) });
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
  /* 01/12/2026 · mục 2.1: ba bộ lọc TÁCH NÚT (Tình trạng · Thể loại · Năm), mỗi
     nút một menu chọn-nhiều (ô vuông + số đếm). Trong một menu = HOẶC, giữa các
     menu = VÀ; nút đang có điều kiện thì chữ sáng (.on), KHÔNG gắn số; điều kiện
     hiện ở hàng chip (+ “Xoá tất cả”). Thanh đã duyệt KHÔNG có công tắc 18+. */
  /* lưới chia trang 24 thẻ ⇒ so số TỔNG trong “1–24 / 46” (#fcount), không đếm thẻ */
  const nCard = () => { const m = /\/\s*(\d+)/.exec(txt('#fcount')); return m ? +m[1] : 0; };
  const keyD = (k) => doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true }));
  out.boLoc = {
    nut: ['#fStatus', '#fGenre', '#fYear', '#fSort'].map(id => !!$(id)),
    cu: !!$('#fBtn') || !!$('#fPop') || !!$('#fBtnN') || !!$('#fAdult'),
    role: $$('#fStatus, #fGenre, #fYear').map(b => b.getAttribute('aria-haspopup')),
    sapXepNgoaiNhom: !!$('.lbtool > .lbsort #fSort')
  };
  if (out.boLoc.cu) errors.push('nút “Bộ lọc” gộp + số điều kiện + công tắc 18+ phải được gỡ (01/12/2026)');
  if (!out.boLoc.sapXepNgoaiNhom) errors.push('Sắp xếp phải là con trực tiếp của .lbtool (để máy hẹp xếp nó lên hàng với ô tìm)');
  /* tình trạng: mở menu, tick “Hoàn thành” ⇒ đúng số bộ statusCls=done */
  const cStat = (k) => LIB.filter(n => (p.win.CZ.statusCls(n.status) || n.status) === k).length;
  click('#fStatus'); await wait(120);
  out.statMo = { open: !$('#fPopStatus').hidden, expanded: $('#fStatus').getAttribute('aria-expanded'),
    expandedKhac: ['#fGenre', '#fYear', '#fSort'].map(id => $(id).getAttribute('aria-expanded')),
    dong: $$('#fPopStatusB .opt').map(o => o.textContent.trim().replace(/\s+/g, ' ')),
    role: $$('#fPopStatusB .opt').map(o => o.getAttribute('role')),
    checked0: $$('#fPopStatusB .opt').map(o => o.getAttribute('aria-checked')) };
  if (!out.statMo.open || out.statMo.expanded !== 'true') errors.push('bấm Tình trạng phải mở menu và aria-expanded=true');
  if (out.statMo.role.some(r => r !== 'menuitemcheckbox')) errors.push('dòng lọc phải là role=menuitemcheckbox (chọn-nhiều)');
  if (out.statMo.dong.length !== 3 || !/Hoàn thành/.test(out.statMo.dong.join('|'))) errors.push('menu Tình trạng phải có 3 dòng: ' + out.statMo.dong.join('|'));
  const doneOpt = $$('#fPopStatusB .opt').find(b => /Hoàn thành/.test(b.textContent));
  const runOpt = $$('#fPopStatusB .opt').find(b => /Đang/.test(b.textContent));
  click(doneOpt); await wait(220);
  out.statChon = { checked: doneOpt.getAttribute('aria-checked'), n: nCard(), mongDoi: cStat('done'), the: $$('#grid .card').length,
    chip: txt('#fpick'), fcount: txt('#fcount'), on: $('#fStatus').classList.contains('on'), menuVanMo: !$('#fPopStatus').hidden };
  if (out.statChon.n !== out.statChon.mongDoi) errors.push('tick Hoàn thành phải ra đúng ' + out.statChon.mongDoi + ' bộ (thấy ' + out.statChon.n + ')');
  if (out.statChon.checked !== 'true' || !out.statChon.on) errors.push('tick rồi: dòng phải aria-checked=true và nút .on');
  if (!/Hoàn thành/.test(out.statChon.chip) || !/Xoá tất cả/.test(out.statChon.chip)) errors.push('hàng chip phải có “Hoàn thành” + “Xoá tất cả”: ' + out.statChon.chip);
  /* tick thêm “Đang ra” ⇒ HOẶC: số thẻ tăng lên, không giảm */
  click(runOpt); await wait(220);
  out.statHoac = { n: nCard(), mongDoi: cStat('done') + cStat('run'), chips: $$('#fpick .fchip').length };
  if (out.statChon.the !== Math.min(24, out.statChon.n)) errors.push('trang 1 phải đầy 24 thẻ khi còn nhiều hơn 24 bộ (thấy ' + out.statChon.the + ')');
  if (out.statHoac.n !== out.statHoac.mongDoi || out.statHoac.chips !== 2) errors.push('hai tình trạng = HOẶC, phải ra ' + out.statHoac.mongDoi + ' bộ + 2 chip (thấy ' + out.statHoac.n + '/' + out.statHoac.chips + ')');
  /* năm: VÀ với tình trạng; menu mở thì menu tình trạng đóng */
  click('#fYear'); await wait(120);
  const yearOpts = $$('#fPopYearB .opt');
  out.namMo = { open: !$('#fPopYear').hidden, statDong: $('#fPopStatus').hidden, soNam: yearOpts.length,
    soNamLoi: new Set(LIB.map(n => n.year)).size };
  if (!out.namMo.open || !out.namMo.statDong) errors.push('mở menu Năm phải đóng menu Tình trạng');
  if (out.namMo.soNam !== out.namMo.soNamLoi) errors.push('menu Năm phải có đủ các năm trong registry (' + out.namMo.soNamLoi + ', thấy ' + out.namMo.soNam + ')');
  click(yearOpts[0]); await wait(220);
  out.namVa = { n: nCard(), le: nCard() <= out.statHoac.n, chips: $$('#fpick .fchip').length, on: $('#fYear').classList.contains('on'),
    nhan: $$('#fpick .fchip').map(c => c.textContent.trim()).join('|') };
  if (!out.namVa.le || out.namVa.chips !== 3 || !/^Năm: \d{4}$/.test(out.namVa.nhan.split('|')[2] || '')) errors.push('lọc năm phải VÀ với tình trạng, thêm chip “Năm: YYYY”');
  /* Esc đóng menu và trả focus về nút; xoá 1 chip = bỏ đúng 1 điều kiện */
  click('#fStatus'); await wait(100); keyD('Escape'); await wait(100);
  out.esc = { dong: $('#fPopStatus').hidden, focus: doc.activeElement && doc.activeElement.id };
  click($$('#fpick [data-rm]')[2]); await wait(200);      /* bỏ chip năm */
  out.botChip = { conNam: /Năm:/.test(txt('#fpick')), n: nCard(), onYear: $('#fYear').classList.contains('on') };
  if (out.botChip.conNam || out.botChip.onYear || out.botChip.n !== out.statHoac.mongDoi) errors.push('bỏ chip năm phải xoá đúng điều kiện năm, giữ nguyên hai tình trạng (thấy ' + out.botChip.n + ')');
  /* “Xoá” trong menu chỉ xoá NHÓM đó */
  click('#fStatus'); await wait(100); click($('[data-clr="status"]')); await wait(200);
  out.xoaNhom = { chips: $$('#fpick .fchip').map(c => c.textContent.trim()).join('|'), on: $('#fStatus').classList.contains('on'), menuVanMo: !$('#fPopStatus').hidden, fcount: txt('#fcount') };
  if (out.xoaNhom.on || out.xoaNhom.chips !== '' || out.xoaNhom.fcount !== '1–24 / ' + LIB.length) errors.push('“Xoá” trong menu Tình trạng phải bỏ cả nhóm, thanh sạch lại: ' + JSON.stringify(out.xoaNhom));
  click($('[data-close=""], #fPopStatus .ok') || $('#fPopStatus .ok')); await wait(100);
  out.xong = { dong: $('#fPopStatus').hidden, focus: doc.activeElement && doc.activeElement.id };
  if (!out.xong.dong || out.xong.focus !== 'fStatus') errors.push('“Xong” phải đóng menu và trả focus về nút Tình trạng');
  /* Xoá tất cả ⇒ sạch, focus về nút đầu (bật lại 2 nhóm trước để có gì mà xoá) */
  click('#fYear'); await wait(100); click($$('#fPopYearB .opt')[1]); await wait(200);
  click('#fStatus'); await wait(100); click($$('#fPopStatusB .opt')[2]); await wait(200);
  click($('#fPopStatus .ok')); await wait(100);
  const truocXoa = $$('#fpick .fchip').length;
  click('#clrAll2'); await wait(200);
  out.xoaHet = { truoc: truocXoa, chip: txt('#fpick'), fcount: txt('#fcount'), on: $$('.fdd.on').length,
    focus: doc.activeElement && doc.activeElement.id };
  if (out.xoaHet.truoc !== 2) errors.push('phải có 2 chip trước khi xoá tất cả (thấy ' + out.xoaHet.truoc + ')');
  if (out.xoaHet.chip !== '' || out.xoaHet.on !== 0) errors.push('Xoá tất cả phải bỏ mọi điều kiện: ' + JSON.stringify(out.xoaHet));
  if (out.xoaHet.fcount !== '1–24 / ' + LIB.length) errors.push('không lọc phải về đủ thư viện “1–24 / ' + LIB.length + '” (thấy ' + out.xoaHet.fcount + ')');
  /* thể loại: registry thật chưa nhập thể loại ⇒ nút Thể loại phải ẩn; thẻ vẫn
     in dòng meta chỉ có năm. Muốn xem phép lọc thể loại chạy, xem mục THỂ LOẠI
     bên dưới (registry trồng thể loại). */
  out.theLoaiRong = { an: $('#fGenre').parentNode.hidden, meta: $$('#grid .cardwrap .meta').length, the: $$('#grid .card').length, mau: (($('#grid .cardwrap .meta') || {}).textContent || '').trim() };
  /* 10/12/2026 — KHÔNG còn đọc thể loại từ registry THẬT: bài này đã nạp
     dataFetch({ stripGenres: true }) nên nhánh “chưa có thể loại” luôn dựng được,
     bất kể chủ trang đã nhập thể loại hay chưa. Trước đây câu kiểm cũ
     ('registry thật đã có thể loại — sửa phép “nút ẩn” ở đây') tự trói bài kiểm
     vào dữ liệu sống: vừa nhập thể loại là ba mục đỏ, dù trang chủ chẳng sai gì. */
  if (!out.theLoaiRong.an) errors.push('chưa có thể loại nào thì nút Thể loại phải ẩn (không để nút chết)');
  if (out.theLoaiRong.meta !== out.theLoaiRong.the || !/^\d{4}$/.test(out.theLoaiRong.mau)) errors.push('mọi thẻ phải có dòng meta “năm” khi chưa có thể loại (thấy ' + out.theLoaiRong.mau + ')');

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
    if (!out.rong.link.some(h => h.indexOf('/tac-gia/?q=zzz-khong-co-truyen-nay') === 0) || !out.rong.link.some(h => h.indexOf('/couple/?q=') === 0))
      errors.push('trạng thái trống phải có lối đi: Tác giả · Couple (thấy ' + out.rong.link.join(',') + ')');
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
    if (out.jumpRong.link.length < 2) errors.push('⌘K trống phải có lối đi Tác giả · Couple');
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(120);
  }

  /* ---------- 01/12/2026 · mục 2.1: THỂ LOẠI — registry trồng thể loại ---------- */
  {
    const reg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data/registry.json'), 'utf8'));
    reg.lib = reg.lib.map((n, i) => Object.assign({}, n, { genre: i % 3 === 0 ? ['Ngôn tình'] : (i % 3 === 1 ? ['Ngôn tình', 'Học đường'] : ['Hài hước']) }));
    const base = dataFetch({ slides: 2 });
    const fetchG = (url, opt) => String(url).includes('/data/registry.json')
      ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reg), text: () => Promise.resolve(JSON.stringify(reg)) })
      : base(url, opt);
    const pg = page('index.html', { fetch: fetchG });
    await wait(900);
    const d = pg.doc, w = pg.win, g$ = s => d.querySelector(s), g$$ = s => [...d.querySelectorAll(s)];
    const gt = s => { const e = g$(s); return e ? e.textContent.trim().replace(/\s+/g, ' ') : '<null>'; };
    const gclick = (s) => { const e = typeof s === 'string' ? g$(s) : s; if (e) e.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
    const co = (g) => reg.lib.filter(n => (n.genre || []).includes(g)).length;
    /* dòng meta = “năm · [thể loại chính] [+N]” nằm NGOÀI <a.card> (anh em của nó —
       hai nhãn là link riêng): năm là chữ, thể loại chính là link .tag → /?genre=…,
       các thể loại còn lại gộp trong link .tag.more “+N” → /truyen/<slug>/#thong-tin
       (+ .sr-only, đủ danh sách trong title). So với đúng registry của từng thẻ (data-t). */
    const byTitle = Object.fromEntries(reg.lib.map(n => [n.title, n]));
    const metas = g$$('#grid .cardwrap .meta');
    /* 05/12/2026 — thiết kế đổi (nhãn cũ bị chê "thô, thiếu gọn gàng"), rồi
       đổi LẦN 2 (in 2 nhãn bị chê RỐI: thẻ 132–154px không đủ chỗ, tên thể
       loại bị cắt thành "Ngô…"):
         · năm nằm trong <span class="yr">, KHÔNG còn là nút văn bản trần + dấu "·";
         · in MỘT nhãn thể loại là link thật (phần còn lại vào "+N" chữ mảnh);
         · "+N" chỉ xuất hiện khi còn thể loại chưa in, và N = số còn lại thật.
       Tinh thần của phép kiểm KHÔNG đổi: mọi thứ phải khớp ĐÚNG registry của
       từng thẻ, không thừa không thiếu. */
    const META_SHOW = 1;
    const metaSai = g$$('#grid .card').filter(c => {
      const m = c.parentNode.querySelector('.meta'), n = byTitle[c.dataset.t];
      if (!m || !n || c.querySelector('.meta')) return true;
      const tags = [...m.querySelectorAll('a.tag:not(.more)')], g = n.genre || [];
      const namEl = m.querySelector('.yr');
      const nam = !!namEl && namEl.textContent.trim() === String(n.year);
      /* 10/12/2026 — nhãn thể loại trỏ về TRANG THỂ LOẠI (/the-loai/<slug>/) chứ
         không còn /?genre=<tên>: đích cũ là trang chủ, người đọc bấm xong không
         thấy gì xảy ra (lưới nằm tít dưới hero). Trang chủ vẫn bắt click để lọc
         tại chỗ (data-inpage + data-genre giữ nguyên). */
      const chinh = tags.every((t, i) => t.textContent.trim() === g[i] &&
        t.getAttribute('href') === '/the-loai/' + w.CZ.slugify(g[i]) + '/' && t.dataset.genre === g[i]);
      const more = m.querySelector('a.tag.more');
      const conLai = Math.max(0, g.length - META_SHOW);
      const moreDung = conLai > 0
        ? !!more && more.textContent.trim() === '+' + conLai + ' thể loại khác — xem ở phần Thông tin' &&
          more.getAttribute('href') === '/truyen/' + n.slug + '/#thong-tin' &&
          more.title === 'Còn ' + conLai + ' thể loại: ' + g.slice(META_SHOW).join(', ')
        : !more;
      return !(nam && chinh && moreDung && tags.length === Math.min(g.length, META_SHOW));
    }).map(c => (c.dataset.t || '?') + ' → ' + ((c.parentNode.querySelector('.meta') || {}).textContent || '').trim());
    out.theLoai = {
      nutHien: !g$('#fGenre').parentNode.hidden,
      meta: gt('#grid .cardwrap .meta'),
      metaDung: metas.length === g$$('#grid .card').length && !metaSai.length,
      /* dấu "·" đã bỏ khỏi dòng meta (05/12/2026): năm và nhãn cách nhau bằng
         khoảng trống flex, không còn dấu chấm dính sát nhãn. */
      khongDauCham: g$$('#grid .cardwrap .meta .sep').length === 0,
      more: { n: g$$('#grid .cardwrap .meta a.tag.more').length, mau: (metas.map(m => m.textContent.trim().replace(/\s+/g, ' ')).find(t => /\+/.test(t)) || '') }
    };
    if (metaSai.length) errors.push('dòng meta phải đúng registry (năm + tối đa 2 nhãn + “+N” phần còn lại): ' + metaSai.slice(0, 3).join(' | '));
    { /* 01/12: trong hộp flex, dấu cách đầu/cuối của chữ bị bỏ ⇒ “2022 · [Ngôn tình]” dính
         thành “2022·[Ngôn tình]” (ảnh chủ trang). Khoảng cách phải do gap của .meta lo. */
      const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'cz.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const rule = (css.match(/\.cardwrap \.meta \{([^}]*)\}/) || [])[1] || '';
      if (!(/display:\s*flex/.test(rule) && /gap:\s*[1-9]\d*px/.test(rule))) errors.push('CSS .cardwrap .meta phải là flex có gap > 0 (năm · nhãn · +N cách nhau thật, không dựa vào dấu cách trong chữ) — thấy: ' + rule.replace(/\s+/g, ' ').trim().slice(0, 120));
    }
    gclick('#fGenre'); await wait(120);
    out.theLoai.menu = { open: !g$('#fPopGenre').hidden, dong: g$$('#fPopGenreB .opt').map(o => o.textContent.trim().replace(/\s+/g, ' ')) };
    gclick(g$$('#fPopGenreB .opt').find(o => /Ngôn tình/.test(o.textContent))); await wait(220);
    const gTong = () => { const m = /\/\s*(\d+)/.exec(gt('#fcount')); return m ? +m[1] : 0; };
    out.theLoai.chon = { n: gTong(), mongDoi: co('Ngôn tình'), chip: gt('#fpick'), on: g$('#fGenre').classList.contains('on') };
    gclick(g$$('#fPopGenreB .opt').find(o => /Hài hước/.test(o.textContent))); await wait(220);
    out.theLoai.hoac = { n: gTong(), mongDoi: reg.lib.filter(n => n.genre.some(g => g !== 'Học đường')).length };
    gclick('#fStatus'); await wait(100);
    gclick(g$$('#fPopStatusB .opt').find(o => /Hoàn thành/.test(o.textContent))); await wait(220);
    out.theLoai.va = { n: gTong(),
      mongDoi: reg.lib.filter(n => n.genre.some(g => g !== 'Học đường') && w.CZ.statusCls(n.status) === 'done').length };
    /* chip xếp theo thứ tự thanh: tình trạng · thể loại · năm · 18+ — bỏ chip “Ngôn tình” (thứ 2) */
    const chipNgon = g$$('#fpick .fchip').find(c => /Ngôn tình/.test(c.textContent));
    gclick(chipNgon && chipNgon.querySelector('[data-rm]')); await wait(200);
    out.theLoai.botChip = { chips: g$$('#fpick .fchip').map(c => c.textContent.trim()).join('|'), n: gTong() };
    if (!out.theLoai.nutHien) errors.push('registry có thể loại thì nút Thể loại phải hiện');
    if (!out.theLoai.metaDung || !out.theLoai.khongDauCham) errors.push('thẻ phải in dòng meta “năm [thể loại…] [+N]” — năm trong .yr, tối đa 2 nhãn là link thật, +N = phần còn lại, KHÔNG có dấu “·”: ' + out.theLoai.meta);
    if (!out.theLoai.menu.open) errors.push('bấm Thể loại phải mở menu');
    if (out.theLoai.menu.dong.length !== 3 || !/Ngôn tình/.test(out.theLoai.menu.dong[0])) errors.push('menu Thể loại: 3 thể loại, nhiều bộ nhất xếp trước: ' + out.theLoai.menu.dong.join('|'));
    if (!/Ngôn tình \d+$/.test(out.theLoai.menu.dong[0]) || !new RegExp('\\s' + co('Ngôn tình') + '$').test(out.theLoai.menu.dong[0])) errors.push('dòng thể loại phải kèm số đếm đúng: ' + out.theLoai.menu.dong[0]);
    if (out.theLoai.chon.n !== out.theLoai.chon.mongDoi || !out.theLoai.chon.on || !/Ngôn tình/.test(out.theLoai.chon.chip)) errors.push('tick Ngôn tình phải ra đúng ' + out.theLoai.chon.mongDoi + ' bộ + chip + nút .on (thấy ' + out.theLoai.chon.n + ')');
    if (out.theLoai.hoac.n !== out.theLoai.hoac.mongDoi) errors.push('hai thể loại = HOẶC: ' + out.theLoai.hoac.mongDoi + ' (thấy ' + out.theLoai.hoac.n + ')');
    if (out.theLoai.va.n !== out.theLoai.va.mongDoi) errors.push('thể loại VÀ tình trạng: ' + out.theLoai.va.mongDoi + ' (thấy ' + out.theLoai.va.n + ')');
    if (out.theLoai.botChip.chips !== 'Hoàn thành|Hài hước') errors.push('bỏ chip Ngôn tình phải giữ đúng Hài hước + Hoàn thành (đúng thứ tự thanh): ' + out.theLoai.botChip.chips);
    if (out.theLoai.botChip.n !== reg.lib.filter(n => n.genre.includes('Hài hước') && w.CZ.statusCls(n.status) === 'done').length) errors.push('bỏ 1 thể loại trong nhóm HOẶC phải ra đúng số bộ còn lại: ' + out.theLoai.botChip.n);
    pg.win.close();
  }

  /* ---------- nhãn thể loại trên thẻ là LINK: bấm ⇒ lọc tại chỗ; /?genre=… ⇒ mở đã lọc ---------- */
  {
    const reg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data/registry.json'), 'utf8'));
    /* bộ i%3===1 có thể loại chính “Hài hước” + phụ “Ngôn tình”: sau khi lọc
       Ngôn tình chúng vẫn hiện, bấm nhãn Hài hước của chúng = HOẶC ⇒ cả thư viện */
    reg.lib = reg.lib.map((n, i) => Object.assign({}, n, { genre: i % 3 === 0 ? ['Ngôn tình'] : (i % 3 === 1 ? ['Hài hước', 'Ngôn tình'] : ['Hài hước']) }));
    const base = dataFetch({ slides: 2 });
    const fetchG = (url, opt) => String(url).includes('/data/registry.json')
      ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reg), text: () => Promise.resolve(JSON.stringify(reg)) })
      : base(url, opt);
    const co = (g) => reg.lib.filter(n => (n.genre || []).includes(g)).length;
    /* 10/12/2026 — ô đếm của thư viện in “1–24 / 54” (phân trang). Hàm cũ đọc
       số ĐẦU TIÊN (“1”) và tưởng chỉ còn 1 bộ, nên mọi phép so số bộ đều sai
       ngay khi lưới có phân trang. Lấy TỔNG: số sau dấu “/”, không có thì số
       duy nhất. */
    const tong = (d) => {
      const t = ((d.querySelector('#fcount') || {}).textContent || '');
      const sau = /\/\s*(\d+)/.exec(t);
      if (sau) return +sau[1];
      const mot = /(\d+)/.exec(t);
      return mot ? +mot[1] : 0;
    };
    const chip = (d) => (((d.querySelector('#fpick') || {}).textContent || '').trim().replace(/\s+/g, ' '));
    const p1 = page('index.html', { fetch: fetchG });
    await wait(900);
    const d1 = p1.doc, w1 = p1.win;
    const nhan = (a) => a.dispatchEvent(new w1.MouseEvent('click', { bubbles: true, cancelable: true }));
    const tagOf = (g) => [...d1.querySelectorAll('#grid .cardwrap .meta a.tag[data-genre]')].find(a => a.dataset.genre === g);
    const t1 = tagOf('Ngôn tình'); if (t1) nhan(t1); await wait(220);
    const lan1 = { n: tong(d1), mongDoi: co('Ngôn tình'), chip: chip(d1), on: d1.querySelector('#fGenre').classList.contains('on') };
    const t2 = tagOf('Hài hước'); if (t2) nhan(t2); await wait(220);
    const lan2 = { n: tong(d1), mongDoi: reg.lib.length, coTag: !!t2 };
    out.theLoaiLink = { href: t1 ? t1.getAttribute('href') : '', lan1, lan2, loi: p1.errors.slice(0, 3) };
    if (!t1 || out.theLoaiLink.href !== '/the-loai/ngon-tinh/') errors.push('nhãn thể loại trên thẻ phải là link TRANG THỂ LOẠI /the-loai/<slug>/ (10/12/2026): ' + out.theLoaiLink.href);
    if (lan1.n !== lan1.mongDoi || !/Ngôn tình/.test(lan1.chip) || !lan1.on) errors.push('bấm nhãn thể loại phải lọc TẠI CHỖ + hiện chip “Ngôn tình”: ' + JSON.stringify(lan1));
    if (lan2.n !== lan2.mongDoi) errors.push('bấm nhãn thứ hai = HOẶC với thể loại đang chọn: ' + lan2.mongDoi + ' (thấy ' + lan2.n + ')');
    p1.win.close();
    const p2 = page('index.html', { fetch: fetchG, url: 'https://ssochuz.pages.dev/?genre=Ng%C3%B4n%20t%C3%ACnh' });
    await wait(900);
    out.theLoaiLink.url = { n: tong(p2.doc), mongDoi: co('Ngôn tình'), chip: chip(p2.doc), search: p2.win.location.search, loi: p2.errors.slice(0, 3) };
    if (out.theLoaiLink.url.n !== out.theLoaiLink.url.mongDoi || !/Ngôn tình/.test(out.theLoaiLink.url.chip)) errors.push('/?genre=… phải mở thư viện ĐÃ LỌC: ' + JSON.stringify(out.theLoaiLink.url));
    if (out.theLoaiLink.url.search !== '') errors.push('áp ?genre= xong phải xoá khỏi thanh địa chỉ (thấy “' + out.theLoaiLink.url.search + '”)');
    p2.win.close();
    /* thể loại KHÔNG có thật trong registry ⇒ bỏ qua, không lưới trống oan */
    const p3 = page('index.html', { fetch: fetchG, url: 'https://ssochuz.pages.dev/?genre=Kh%C3%B4ng%20c%C3%B3' });
    await wait(900);
    out.theLoaiLink.la = { n: tong(p3.doc), chip: chip(p3.doc) };
    if (out.theLoaiLink.la.chip || out.theLoaiLink.la.n !== reg.lib.length) errors.push('?genre= không khớp thể loại nào thì bỏ qua (hiện cả thư viện, không chip): ' + JSON.stringify(out.theLoaiLink.la));
    p3.win.close();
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
  /* 01/12/2026: ngoại truyện/mở đầu in ĐẦU TIÊU ĐỀ (“Ngoại Truyện 6”), không
     phải “Chương N” — chủ trang báo bản cũ gọi nhầm ngoại thành chương chính;
     hợp đồng đầy đủ nằm ở t_new_rail.js (qua CZ.chapLabel). Dòng dưới đây chỉ
     là lưới chặn nhanh ở trang chủ: chấp nhận “Chương N”, “N chương” hoặc đầu
     tiêu đề không còn dấu “:” (bản đầy đủ “Ngoại Truyện 6: USA” rò ra rail là
     lỗi). */
  if (!/^(Chương \d+|\d+ chương)$/.test(out.newRail.chap) && !/^[^:]{1,40}$/.test(out.newRail.chap)) errors.push('Mới cập nhật: nhãn chương phải là “Chương N”, “N chương” hoặc đầu tiêu đề ngoại truyện (không chứa “:”)');
  if (/^Chương \d+$/.test(out.newRail.chap) && !LIB.some((b) => b.lastChapter)) errors.push('Mới cập nhật: mẫu chưa có lastChapter thì phải in “N chương”, không được đoán “Chương N”');
  if (out.newRail.flag !== 'Mới') errors.push('Mới cập nhật: thiếu cờ “MỚI”');
  /* 15/12/2026 (bộ nhẹ chủ trang duyệt): cờ “Mới” chỉ còn ở thẻ nêu bật —
     7 dòng gọn đã có thời gian tương đối (“N giờ trước”) bên cạnh nên cờ ở
     đó là trùng thông tin, và tuần không có gì lên chương thì8 bộ cũ vẫn
     bị gắn cờ (lỗi nhãn kiểu chủ trang từng báo). Bộ18+ trong top8 phải có
     huy hiệu “18+” như thư viện; tooltip thêm giờ tuyệt đối để biết đúng lúc
     lên sóng. */
  if ($$('#newRail .nr .nflag').length) errors.push('Mới cập nhật: dòng gọn không còn cờ “Mới” — cờ chỉ ở thẻ nêu bật');
  const rail18 = $$('#newRail .nmeta .b18');
  if (!rail18.length || rail18.some((e) => e.textContent.trim() !== '18+')) errors.push('Mới cập nhật: bộ18+ phải có huy hiệu “18+” trong dòng meta (thấy ' + rail18.length + ')');
  const railChapEl = $('#newRail .nchap');
  const railTitle = railChapEl ? (railChapEl.getAttribute('title') || '') : '';
  if (!/ — (?:\d{2}:\d{2} )?\d{2}\/\d{2}\/\d{4}$/.test(railTitle)) errors.push('Mới cập nhật: tooltip thẻ nêu bật thêm mốc giờ tuyệt đối “— HH:MM dd/MM/yyyy” (thấy ' + JSON.stringify(railTitle) + ')');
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

    /* 01/12/2026 · sidebar chia NHÓM theo ý định: hai nhãn nhỏ “Khám phá” /
       “Danh sách” cho người đọc biết mục nào để tìm gì. My Space đứng riêng
       trên cùng. Mục vẫn là <a> trực tiếp trong nhóm.
       08/12/2026 · RÚT GỌN theo yêu cầu chủ trang: bốn mục chỉ là anchor của
       trang chủ (Thư viện, Mới cập nhật, Ranking, Lịch ra chương) gộp thành
       MỘT mục “Trang chủ” ⇒ 7 mục, không phải 10. Đây là thay đổi CÓ CHỦ Ý,
       không phải test hỏng: bốn khối ấy vẫn nằm trên trang chủ. */
    const caps = $$('#czNav .nav-cap').map(e => e.textContent.trim());
    const grpOf = (k) => { const a = $(`#czNav a[data-k="${k}"]`); const g = a && a.closest('.nav-grp'); return g && g.querySelector('.nav-cap') ? g.querySelector('.nav-cap').textContent.trim() : ''; };
    out.navNhom = {
      nhan: caps,
      soLink: $$('#czNav a').length,
      thuTu: $$('#czNav a').map(a => a.getAttribute('data-k')),
      nhom: Object.fromEntries(['space', 'home', 'authors', 'couples', 'genres', 'series'].map(k => [k, grpOf(k)])),
      /* 09/12/2026 — My Space xuống CUỐI (lối vào cá nhân, không phải mục khám
         phá) và nằm sát cụm tài khoản ở chân panel. Khoá thứ tự ở đây để nó
         không lặng lẽ nhảy lại lên đầu. */
      spaceCuoi: (($$('#czNav a').pop() || {}).getAttribute ? $$('#czNav a').pop().getAttribute('data-k') : ''),
      roleGroup: $$('#czNav .nav-grp[role="group"]').length,
      laybId: $$('#czNav .nav-grp[role="group"]').every(g => !!doc.getElementById(g.getAttribute('aria-labelledby'))),
      mySpaceKhongNhan: grpOf('space') === ''
    };
    /* 6 mục: My Space + 1 “Khám phá” + 4 “Danh sách”. Số này là hợp đồng với
       bản rút gọn 08/12 (xem chú thích NAV trong cz-app.js) — đổi NAV thì đổi
       đây, và phải nói rõ vì sao. Tab “Bốc bài” gỡ khỏi site 15/12/2026. */
    if (out.navNhom.soLink !== 6) errors.push('sidebar phải có đúng 6 mục sau khi gộp (thấy ' + out.navNhom.soLink + ')');
    if (caps.join('|') !== 'Khám phá|Danh sách') errors.push('hai nhãn nhóm sai: ' + caps.join('|'));
    /* Nhóm “Khám phá” phải có MỘT lối vào trang chủ. */
    ['home'].forEach(k => { if (grpOf(k) !== 'Khám phá') errors.push(k + ' phải thuộc nhóm Khám phá'); });
    ['authors', 'couples', 'genres', 'series'].forEach(k => { if (grpOf(k) !== 'Danh sách') errors.push(k + ' phải thuộc nhóm Danh sách'); });
    /* Bốn mục anchor cũ KHÔNG được quay lại sidebar (đó là cả mục đích của bản
       rút gọn): trang chủ đã có sẵn bốn khối ấy. */
    ['library', 'new', 'rank', 'sched'].forEach(k => { if (grpOf(k) !== '') errors.push('mục anchor cũ ' + k + ' không được nằm trong nhóm có nhãn nữa'); });
    if ($('#czNav a[data-k="library"], #czNav a[data-k="new"], #czNav a[data-k="rank"], #czNav a[data-k="sched"]')) errors.push('sidebar không còn mục Thư viện/Mới cập nhật/Ranking/Lịch (đã gộp vào Trang chủ)');
    if (!out.navNhom.mySpaceKhongNhan) errors.push('My Space đứng riêng, không thuộc nhóm có nhãn');
    if (out.navNhom.spaceCuoi !== 'space') errors.push('My Space phải là mục CUỐI sidebar (thấy ' + out.navNhom.spaceCuoi + ')');
    if (!$('.mnav-ft #czMnavId')) errors.push('khối danh tính phải nằm trong chân panel (.mnav-ft), không phải trên dải đầu');
    if (out.navNhom.roleGroup !== 2 || !out.navNhom.laybId) errors.push('nhóm có nhãn phải là role=group với aria-labelledby trỏ tới .nav-cap thật');
  }

  /* ---------- hero: chưa cấu hình slide ⇒ 8 bộ mới nhất; ĐÃ cấu hình ⇒ đúng thứ tự CMS ----------
     06/12/2026 — dữ liệu thật nay có `slides` (chủ trang chọn trong CMS, thấy trong
     data/registry.json), nên phép "fallback" phải kiểm bằng registry RỖNG slides.
     Bản cũ dùng thẳng dataFetch() và giả định slides rỗng ⇒ từ lúc chủ trang chọn
     slide, nó đòi bộ mới nhất trong khi trang (đúng) hiện slide đầu của CMS. */
  /* Bản cũ lấy 8 bộ mới nhất; đầu 01/12/2026 đổi về 1 bộ cho đỡ trùng dải “Mới cập
     nhật” nhưng hero 1 mục tự ẩn quạt bìa (sạp báo) + nút tạm dừng ⇒ chủ trang thấy
     mất sạp báo. Trả lại 8 bộ; quạt bìa và nút tạm dừng phải hiện. */
  {
    const pf = page('index.html', { fetch: dataFetch({ noSlides: true }) });   /* registry KHÔNG có slides */
    await wait(900);
    const d = pf.doc, slidesF = pf.win.CZ.slides(pf.win.CZ._memo.reg);
    /* 06/12/2026 — phép so phải GIỐNG biên tập: CZ dùng byRecent = mốc thời gian
       thật (upMs, tôn trọng updatedAt khi mới hơn updated) rồi mới tới số chương.
       Bản cũ so chuỗi `updated` nên coi hai bộ cùng ngày là bằng nhau và lấy bộ
       đứng trước trong mảng — đó là lý do bài kiểm đòi “Love Above The Clouds”
       trong khi trang (đúng) hiện “Love Me To Hurt Me” 31 chương cùng ngày. */
    /* dayMs phải là NỬA ĐÊM GIỜ VIỆT NAM (+07:00) như trong cz-app.js, không phải
       UTC: `updatedAt` của love-above-clouds là 2026-12-02T17:00:04Z = đúng 00:00
       ngày 03/12 giờ VN, nên nếu lấy mốc UTC thì nó "mới hơn" love-me-to-hurt-me
       đúng 4,2 giây và mình tưởng trang xếp sai — thực ra phép so của bài kiểm sai. */
    const dayMs = (s) => {
      const t = String(s == null ? '' : s).trim();
      if (!t) return 0;
      const x = new Date(t.length <= 10 ? t + 'T00:00:00+07:00' : t).getTime();
      return isNaN(x) ? 0 : x;
    };
    const upMs = (n) => Math.max(Date.parse(String(n.updatedAt || '')) || 0, dayMs(n.updated));
    const newest = LIB.filter(n => parseInt(n.chapters, 10) > 0)
      .sort((a, b) => (upMs(b) - upMs(a)) || ((Number(b.chapters) || 0) - (Number(a.chapters) || 0)))[0];
    out.heroFallback = {
      soSlide: [...d.querySelectorAll('#stage .slide')].length,
      tieuDe: ((d.querySelector('#stage .slide.on h1') || {}).textContent || '').trim(),
      quatAn: !!d.querySelector('#hero .fan[hidden]'),
      quatCo: !!d.querySelector('#hero .fan .coverbtn'),
      tamDungAn: !!d.querySelector('#hero [data-hb-play][hidden]'),
      soSlideTuCZ: slidesF.length,
      newRail: [...d.querySelectorAll('#newRail a[href^="/truyen/"]')].length
    };
    if (out.heroFallback.soSlide !== 8) errors.push('hero chưa cấu hình slide phải lấy 8 bộ mới nhất (thấy ' + out.heroFallback.soSlide + ')');
    if (out.heroFallback.tieuDe !== newest.title) errors.push('khi CHƯA cấu hình slide, slide đầu phải là bộ có chương mới nhất “' + newest.title + '” (thấy “' + out.heroFallback.tieuDe + '”)');
    if (out.heroFallback.quatAn || !out.heroFallback.quatCo) errors.push('hero fallback phải GIỮ sạp báo (quạt bìa có nút bìa, không ẩn)');
    if (out.heroFallback.tamDungAn) errors.push('hero fallback 8 slide phải có nút tạm dừng');
    if (out.heroFallback.soSlideTuCZ !== 8) errors.push('CZ.slides() rỗng cấu hình phải trả 8 mục (thấy ' + out.heroFallback.soSlideTuCZ + ')');
    if (out.heroFallback.newRail < 8) errors.push('dải Mới cập nhật vẫn phải đủ 8 mục');
    pf.win.close();
  }

  out.errors1 = errors.slice(0, 6);
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();

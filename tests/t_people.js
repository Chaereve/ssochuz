/* ============================================================================
   Kiểm thử TRANG TÁC GIẢ (/tac-gia/) + TRANG COUPLE (/couple/)
   - ?q=<tên> hoặc ?q=<slug> hoặc #<slug> → tên + số truyện + trạng thái + lưới truyện
   - không slug → danh sách mọi tác giả/couple kèm số truyện
   - q lạ → hiện tất cả + ghi chú không tìm thấy
   - trang truyện (tab Giới thiệu) + bộ lọc thư viện có link "Xem tất cả..."
   ========================================================================== */
const { page, dataFetch } = require('./mk');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const REG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/registry.json'), 'utf8')).lib;
const bad = [];
const ok = (cond, msg) => { if (!cond) bad.push(msg); };
const wait = ms => new Promise(r => setTimeout(r, ms));

/* kỳ vọng đếm từ CZ.lib() (đã chuẩn hoá tên) chứ không phải file thô:
   dữ liệu có cả "SalmonLover" lẫn "Salmonlover", client gộp làm một */
const byCount = (lib, f) => {
  const m = {};
  lib.forEach(n => { const v = n[f]; if (v) m[v] = (m[v] || 0) + 1; });
  return Object.keys(m).sort((a, b) => m[b] - m[a]).map(k => [k, m[k]]);
};

(async () => {
  const out = {};
  /* ---------- A. tác giả theo tên ---------- */
  const p = page('tac-gia/index.html', {
    url: 'https://ssochuz.pages.dev/tac-gia/',
    fetch: dataFetch(),
  });
  await wait(1000);
  out.errors0 = p.errors.slice(0, 5);
  const LIB = p.win.CZ.lib();
  /* 06/12/2026 — COUPLE đếm bằng CZ.couplesOf (tách "A x B, C x D" thành từng
     người), KHÔNG đếm thô theo trường: bộ wathinwanit-memory ghi 4 couple trong
     MỘT trường ⇒ đếm thô ra 33, trang thật vẽ 35, bài kiểm báo sai (dữ liệu
     đúng, phép đếm sai). Tác giả vẫn đếm thô vì một bộ chỉ có một tác giả. */
  const byCountCP = (lib) => {
    const out = {};
    lib.forEach((n) => {
      const list = p.win.CZ.couplesOf ? p.win.CZ.couplesOf(n) : String(n.couple || '').split(/\s*[,;\n]+\s*/).filter(Boolean);
      list.forEach((name) => { (out[name] = out[name] || []).push(n); });
    });
    return Object.keys(out).map((k) => [k, out[k]]).sort((a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0]), 'vi'));
  };
  const AUTHORS = byCount(LIB, 'author'), COUPLES = byCountCP(LIB);
  out.authors = AUTHORS.length;
  out.couples = COUPLES.length;
  const [AU, AU_N] = AUTHORS[0];
  /* byCountCP trả [tên, MẢNG bộ] — phải lấy .length, không thì phép so
     (số ô === mảng) luôn sai và thông báo in ra [object Object]. */
  const [CP, CP_BOOKS] = COUPLES[0];
  const CP_N = CP_BOOKS.length;
  const pA = page('tac-gia/index.html', {
    url: 'https://ssochuz.pages.dev/tac-gia/?q=' + encodeURIComponent(AU),
    fetch: dataFetch(),
  });
  await wait(1000);
  ok(pA.doc.querySelector('#ppTitle').textContent === AU, 'tac-gia ?q=ten phai hien ten tac gia (thay: ' + pA.doc.querySelector('#ppTitle').textContent + ')');
  const cards = pA.doc.querySelectorAll('#ppGrid .cardwrap');
  ok(cards.length === AU_N, 'tac-gia phai hien du ' + AU_N + ' truyen (thay: ' + cards.length + ')');
  ok(new RegExp(AU_N + ' truyện').test(pA.doc.querySelector('#ppSub').textContent), 'tac-gia thieu dong so truyen + trang thai');

  /* ---------- B. tác giả theo slug ---------- */
  const slugAU = pA.win.CZ.slugify(AU);
  const p2 = page('tac-gia/index.html', {
    url: 'https://ssochuz.pages.dev/tac-gia/?q=' + slugAU,
    fetch: dataFetch(),
  });
  await wait(1000);
  ok(p2.doc.querySelector('#ppTitle').textContent === AU, '?q=slug phai ra cung tac gia (thay: ' + p2.doc.querySelector('#ppTitle').textContent + ')');

  /* ---------- C. không slug → danh sách ---------- */
  const p3 = page('tac-gia/index.html', { url: 'https://ssochuz.pages.dev/tac-gia/', fetch: dataFetch() });
  await wait(1000);
  const plist = p3.doc.querySelectorAll('#ppGrid .pcard');
  ok(plist.length === AUTHORS.length, 'tac-gia khong slug phai liet ke ' + AUTHORS.length + ' tac gia (thay: ' + plist.length + ')');
  ok(/truyện/.test(p3.doc.querySelector('#ppGrid').textContent), 'danh sach tac gia thieu so truyen');

  /* ---------- D. couple ---------- */
  const p4 = page('couple/index.html', {
    url: 'https://ssochuz.pages.dev/couple/?q=' + encodeURIComponent(CP),
    fetch: dataFetch(),
  });
  await wait(1000);
  out.errors1 = p4.errors.slice(0, 5);
  ok(p4.doc.querySelector('#ppTitle').textContent === CP, 'couple ?q=ten sai (thay: ' + p4.doc.querySelector('#ppTitle').textContent + ')');
  ok(p4.doc.querySelectorAll('#ppGrid .cardwrap').length === CP_N, 'couple phai du ' + CP_N + ' truyen');
  const p5 = page('couple/index.html', { url: 'https://ssochuz.pages.dev/couple/', fetch: dataFetch() });
  await wait(1000);
  ok(p5.doc.querySelectorAll('#ppGrid .pcard').length === COUPLES.length, 'couple khong slug phai liet ke ' + COUPLES.length + ' couple');

  /* ---------- E. hash + q lạ ---------- */
  const p6 = page('tac-gia/index.html', {
    url: 'https://ssochuz.pages.dev/tac-gia/#' + slugAU,
    fetch: dataFetch(),
  });
  await wait(1000);
  ok(p6.doc.querySelector('#ppTitle').textContent === AU, '#hash slug phai ra dung tac gia');
  const p7 = page('tac-gia/index.html', {
    url: 'https://ssochuz.pages.dev/tac-gia/?q=khong-co-nguoi-nay-xyz',
    fetch: dataFetch(),
  });
  await wait(1000);
  ok(/Không tìm thấy/.test(p7.doc.querySelector('#ppGrid').textContent), 'q la phai bao khong tim thay + hien tat ca');
  ok(p7.doc.querySelectorAll('#ppGrid .pcard').length === AUTHORS.length, 'q la phai hien full danh sach');

  /* ---------- F. ô lọc tên + mục nav ---------- */
  const navHrefs = [...p3.doc.querySelectorAll('#czNav a')].map(a => a.getAttribute('href'));
  ok(navHrefs.includes('/tac-gia/') && navHrefs.includes('/couple/'), 'nav thieu muc Tac gia/Couple (thay: ' + JSON.stringify(navHrefs) + ')');
  ok(p3.doc.querySelector('#czNav a[href="/tac-gia/"].on'), 'o trang tac-gia thi muc Tac gia phai sang');
  const q = p3.doc.querySelector('#ppQ');
  ok(q && !p3.doc.querySelector('#ppQWrap').hasAttribute('hidden'), 'trang danh sach phai co o loc ten');
  if (q) {
    const probe = p3.win.CZ.slugify(AUTHORS[AUTHORS.length - 1][0]).slice(0, 5);
    q.value = probe;
    q.dispatchEvent(new p3.win.Event('input', { bubbles: true }));
    await wait(120);
    /* bộ lọc của bản gốc ẩn thẻ bằng display:none, không xoá khỏi DOM */
    const shown = [...p3.doc.querySelectorAll('#ppGrid .pcard')].filter(el => el.style.display !== 'none').length;
    ok(shown >= 1 && shown < AUTHORS.length, 'go loc phai thu hep danh sach (thay: ' + shown + '/' + AUTHORS.length + ')');
    ok(/Tìm thấy/.test(p3.doc.querySelector('#ppSub').textContent), 'loc phai cap nhat dong dem');
    q.value = 'zzzz-khong-co';
    q.dispatchEvent(new p3.win.Event('input', { bubbles: true }));
    await wait(120);
    ok(/Không có tác giả nào khớp/.test(p3.doc.querySelector('#ppGrid').textContent), 'loc khong khop phai bao ro');
  }

  /* ---------- G. trang truyện nêu tác giả / couple ---------- */
  /* Vòng 78b: bỏ hàng link “Tất cả truyện của …” ở cuối tab Thông tin — tên tác
     giả và couple đã nằm ngay trong lưới dữ liệu phía trên, lặp lại là thừa. */
  const RS = 'third-person';
  const meta = LIB.find(n => n.slug === RS);
  const r = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/' + RS + '/',
    fetch: dataFetch(),
  });
  await wait(1300);
  const infoText = r.doc.querySelector('#storyInfo').textContent;
  ok(infoText.includes(meta.author), 'tab Thong tin thieu ten tac gia (thay: ' + JSON.stringify(infoText.slice(0, 120)) + ')');
  if (meta.couple) ok(infoText.includes(meta.couple), 'tab Thong tin thieu ten couple');
  ok(!r.doc.querySelector('#storyInfo .ilinks'), 'hang link tac gia/couple phai duoc bo');

  /* ---------- G2. bộ NHIỀU couple: mỗi couple một link riêng ----------
     Người dùng: “1 bộ mà có nhiều hơn 1 couple… bấm vào để chuyển tiếp tới thì
     nó lại hiện phân loại TẤT CẢ couple đã điền chứ không tách ra”.
     Bản cũ ghép cả chuỗi “A x B, C x D” thành MỘT href /couple/?q=A%20x%20B,%20C…
     ⇒ trang đích không khớp couple nào nên rơi về danh sách tất cả. Nay: một
     <a> cho mỗi couple, mỗi href đúng một tên. */
  const multi = LIB.filter(n => Array.isArray(n.couples) ? n.couples.length > 1
    : String(n.couple || '').split(',').filter(x => x.trim()).length > 1);
  ok(multi.length >= 2, 'dữ liệu phải còn ít nhất 2 bộ nhiều couple (thấy ' + multi.length + ')');
  if (multi.length) {
    const m0 = multi[0];
    const couples0 = m0.couples || String(m0.couple).split(',').map(x => x.trim()).filter(Boolean);
    const rm = page('truyen.html', {
      url: 'https://ssochuz.pages.dev/truyen/' + m0.slug + '/',
      fetch: dataFetch(),
    });
    await wait(1300);
    out.errors3 = rm.errors.slice(0, 5);
    const links = [...rm.doc.querySelectorAll('#storyWho a, #storyInfo a')]
      .map(a => a.getAttribute('href')).filter(h => h && h.indexOf('/couple/?q=') === 0);
    const qs = links.map(h => decodeURIComponent(h.replace('/couple/?q=', '')));
    ok(links.length === couples0.length,
      'bộ ' + m0.slug + ' có ' + couples0.length + ' couple ⇒ phải có ' + couples0.length + ' link /couple/ riêng (thấy ' + links.length + ': ' + JSON.stringify(qs) + ')');
    /* href dùng slug (trang /couple/ nhận cả slug lẫn tên) — so theo slug */
    const want0 = couples0.map(c => rm.win.CZ.slugify(c));
    ok(qs.every((x, i) => x === want0[i]),
      'mỗi link phải đúng MỘT couple, đúng thứ tự (thấy ' + JSON.stringify(qs) + ' ≠ ' + JSON.stringify(want0) + ')');
    ok(!qs.some(x => x.indexOf(',') >= 0),
      'không link nào được gộp nhiều couple bằng dấu phẩy (thấy ' + JSON.stringify(qs) + ')');
  }

  /* ---------- G3. link CŨ ghép cả nhóm couple ⇒ MỘT couple, không gộp ----------
     Ảnh chủ trang báo: /couple/?q=waifah-x-tonkhaw-yoghurt-x-pang (slug của CẢ
     chuỗi “Waifah x Tonkhaw, Yoghurt x Pang”) từng in ra một trang tiêu đề
     “Waifah x Tonkhaw · Yoghurt x Pang” gộp hai couple làm một. Chủ trang:
     “tách 2 couple này ra, nhấp vào 1 trong 2 thì vào trang lọc couple đó”.
     Nên luật đúng: q ghép được quy về MỘT couple (nhiều bộ nhất) và địa chỉ
     đổi luôn về trang của couple đó. */
  if (multi.length) {
    const m1 = multi[multi.length - 1];
    const cs1 = m1.couples || String(m1.couple).split(',').map(x => x.trim()).filter(Boolean);
    const pg = page('couple/index.html', { url: 'https://ssochuz.pages.dev/couple/', fetch: dataFetch() });
    await wait(1000);
    const joined = pg.win.CZ.slugify(cs1.join(', '));
    const pj = page('couple/index.html', {
      url: 'https://ssochuz.pages.dev/couple/?q=' + encodeURIComponent(joined),
      fetch: dataFetch(),
    });
    await wait(1000);
    out.errors4 = pj.errors.slice(0, 5);
    const grid = pj.doc.querySelector('#ppGrid');
    ok(!/Không tìm thấy/.test(grid.textContent),
      'link ghép cả nhóm couple KHÔNG được báo "Không tìm thấy" (thấy: ' + JSON.stringify(grid.textContent.slice(0, 90)) + ')');
    const title = pj.doc.querySelector('#ppTitle').textContent;
    ok(cs1.indexOf(title) >= 0,
      'q ghép phải mở ĐÚNG MỘT couple của bộ ' + m1.slug + ', không nối nhiều tên (thấy: ' + JSON.stringify(title) + ')');
    ok(title.indexOf('·') < 0, 'tiêu đề không được gộp hai couple bằng “ · ” (thấy: ' + JSON.stringify(title) + ')');
    ok(pj.doc.querySelectorAll('#ppGrid .cardwrap').length >= 1, 'phải vẽ được truyện của couple đó');
    /* địa chỉ đổi về trang của couple đang mở ⇒ chia sẻ lại là chia sẻ đúng */
    ok(pj.win.location.search === '?q=' + pj.win.CZ.slugify(title),
      'thanh địa chỉ phải đổi về ?q=<couple đang mở> (thấy: ' + JSON.stringify(pj.win.location.search) + ')');
    /* và mỗi couple vẫn có trang riêng của nó */
    const p1 = page('couple/index.html', { url: 'https://ssochuz.pages.dev/couple/?q=' + encodeURIComponent(cs1[0]), fetch: dataFetch() });
    await wait(1000);
    ok(p1.doc.querySelector('#ppTitle').textContent === cs1[0],
      'mỗi couple phải có trang lọc riêng: ' + cs1[0] + ' (thấy: ' + p1.doc.querySelector('#ppTitle').textContent + ')');
  }

  /* ---------- H. link từ bộ lọc thư viện ---------- */
  /* Thanh lọc thư viện (bản D1) bỏ ô chọn tác giả/couple — mỗi couple chỉ có
     tối đa 2 bộ nên danh sách dài không giúp gì. Liên kết chia sẻ ?author=…
     vẫn phải lọc được và vẫn phải dẫn sang /tac-gia/. */
  const h = page('index.html', {
    url: 'https://ssochuz.pages.dev/?author=' + encodeURIComponent(AU),
    fetch: dataFetch(),
  });
  await wait(1000);
  const nAll = LIB.length;
  const hCards = h.doc.querySelectorAll('#grid .card').length;
  ok(hCards > 0 && hCards < nAll, 'loc theo tac gia phai thu hep luoi (thay: ' + hCards + '/' + nAll + ')');
  const auChip = h.doc.querySelector('#fpick .fchip');
  ok(auChip && auChip.textContent.includes(AU), 'phai hien chip loc tac gia (thay: ' + (h.doc.querySelector('#fpick') || {}).textContent + ')');
  const fl = h.doc.querySelector('#fpick a[href^="/tac-gia/?q="]');
  ok(fl && fl.textContent.includes(AU), 'loc theo tac gia phai co link Xem tat ca (thay: ' + (h.doc.querySelector('#fpick') || {}).textContent + ')');
  const bienTapH2 = h.doc.querySelector('#bien-tap h2');
  ok(bienTapH2 && bienTapH2.textContent.trim() === 'Chuyển thể Series', '#bien-tap h2 phai la Chuyển thể Series');
  const normMulti = h.win.CZ.norm({ title: 'Multi Couple', slug: 'multi-cp', couple: 'Lingling x Orm, Lookmhee x Sonya' });
  ok(Array.isArray(normMulti.couples) && normMulti.couples.length === 2 && normMulti.couples[0] === 'Lingling x Orm' && normMulti.couples[1] === 'Lookmhee x Sonya', 'CZ.norm phai tach nhieu couple');
  out.errors2 = bad;
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();

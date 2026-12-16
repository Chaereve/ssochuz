/* ============================================================================
   Kiểm thử N11 — ĐÁNH GIÁ SAO (chỉ trang truyện)
   ----------------------------------------------------------------------------
   · 5 sao cạnh tên/tình trạng/số chương trong shero; KHÔNG ở thư viện/reader
   · bấm sao → POST /api/rate (rating 1..5), nhãn trung bình/số lượt cập nhật
   · ghi trượt → thử LẠI ĐÚNG 1 LẦN sau ~1,2s rồi mới bỏ cuộc
   · reader vẫn giữ nguyên nút thích theo chương (#actLike), không có sao
   Chạy:  node tests/t_rating.js
   ========================================================================== */
const { page, dataFetch, read, ROOT } = require('./mk');
const fs = require('fs'), path = require('path');
const BASE = 'https://cms.test';
const J = (b, ok, st) => Promise.resolve({ ok: ok !== false, status: st || 200, json: () => Promise.resolve(b), text: () => Promise.resolve(JSON.stringify(b)) });
const wait = ms => new Promise(r => setTimeout(r, ms));
const $ = (d, s) => d.querySelector(s), $$ = (d, s) => [...d.querySelectorAll(s)];

const REG = JSON.parse(read('data/registry.json'));
const KV_ITEMS = { 'third-person': { views: 1234, votes: 56, rating: 4.5, ratingCount: 10 } };

function makeApi(log, opts = {}) {
  let ok = opts.ok !== false;      /* lần gọi rate đầu: false = trả lỗi để thử nhắc lại */
  let calls = { rate: 0 };
  return {
    calls,
    api: (p, opt) => {
      log.push((opt.method || 'GET') + ' ' + p);
      if (p === '/api/registry') return J(REG);
      const mb = p.match(/^\/api\/book\/(.+)$/);
      if (mb) {
        const f = path.join(ROOT, 'data/book', decodeURIComponent(mb[1]) + '.json');
        return fs.existsSync(f) ? J(JSON.parse(fs.readFileSync(f, 'utf8'))) : J({ ok: false }, false, 404);
      }
      if (p === '/api/stats') return J({ ok: true, source: 'kv', fetchedAt: new Date().toISOString(), items: opts.items || KV_ITEMS });
      if (p === '/api/view' && opt.method === 'POST') return J({ ok: true, counted: true, day: '2026-09-16' });
      if (p === '/api/rate' && opt.method === 'POST') {
        calls.rate += 1;
        if (!ok) { ok = true; return J({ ok: false, error: 'giả lỗi' }, false, 500); }   /* lần 1 hỏng, lần 2 nên ok */
        return J({ ok: true, slug: JSON.parse(opt.body).slug, rating: JSON.parse(opt.body).rating, ratingAvg: 4.6, ratingCount: 11 });
      }
      if (p === '/api/vote' && opt.method === 'POST') return J({ ok: true, slug: 'third-person', votes: 1, total: 57 });
      return undefined;
    }
  };
}

(async () => {
  const out = {}, errs = [];
  const eq = (name, got, want) => { if (String(got) !== String(want)) errs.push(name + ' (nhận: ' + JSON.stringify(got) + ', cần: ' + JSON.stringify(want) + ')'); };

  /* ---------- 1. trang truyện: hiện 5 sao + số trung bình từ stats ---------- */
  const log = [];
  const api = makeApi(log, { ok: false });   /* lần gửi đầu trả lỗi để kiểm retry */
  const st = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/third-person/',
    config: { CZ_API: BASE },
    fetch: dataFetch({ apiBase: BASE, api: api.api, log })
  });
  await wait(1600);
  out.sheroSao = $$(st.doc, '#shero .stars [data-star]').length;
  /* Giao diện đánh giá hiện tại (đã chốt): số trung bình nằm trong
     `.rating-value` ("4,5 / 5"), còn `.rl` là SỐ LƯỢT ("10 lượt"). Bài này kiểm
     cả hai — trước đây nó đọc `.rl` cho điểm nên báo sai. */
  out.sheroDiem = ($(st.doc, '#shero .rating-value') || {}).textContent;
  out.sheroLuot = ($(st.doc, '#shero .rl') || {}).textContent;
  /* bấm sao 5 → gọi /api/rate, retry đúng 1 lần */
  const stars = $$(st.doc, '#shero .stars [data-star]');
  /* 16/12/2026 — cz-app.js GỘP cú bấm lia (600 ms sau cú bấm cuối mới gửi) rồi
     mới thử lại sau 1,2 giây. Tổng thời gian xấu nhất ≈ 1,8 giây, nên phải chờ
     lâu hơn 1,6 giây cũ; đây là đổi NHỊP GỬI, không phải đổi hành vi (vẫn đúng
     một lần thử lại). */
  if (stars.length) { stars[4].dispatchEvent(new st.win.MouseEvent('click', { bubbles: true })); await wait(2600); }
  out.rateCalls = api.calls.rate;
  out.postRateLog = log.filter(u => /POST.*\/api\/rate/.test(u)).length;
  out.diemSauBam = ($(st.doc, '#shero .rating-value') || {}).textContent;
  out.luotSauBam = ($(st.doc, '#shero .rl') || {}).textContent;

  /* ---------- 2. thư viện/trang chủ: KHÔNG có sao ---------- */
  const home = page('index.html', { config: { CZ_API: BASE }, fetch: dataFetch({ apiBase: BASE, api: makeApi([]).api }) });
  await wait(1200);
  out.homeSao = $$(home.doc, '.rating, .stars').length;

  /* ---------- 3. reader: nút thích chương giữ nguyên, không sao ---------- */
  const rd = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/third-person/chuong-2/',
    config: { CZ_API: BASE },
    fetch: dataFetch({ apiBase: BASE, api: makeApi([]).api })
  });
  await wait(1600);
  out.readerSao = $$(rd.doc, '.rating, .stars').length                    /* toàn trang: sao shero vẫn còn, KHÔNG phải trong thanh đọc */
    - $$(rd.doc, '#rd .rating, #rd .stars, #rdActs .rating, #rdActs .stars').length;
  out.readerSaoTrongActs = $$(rd.doc, '#rdActs .stars').length;
  out.readerLikeKept = !!$(rd.doc, '#actLike');

  out.errors0 = st.errors.slice(0, 5).concat(home.errors.slice(0, 5), rd.errors.slice(0, 5));

  /* ---------- 4. người ĐANG ĐĂNG NHẬP chấm sao (15/12/2026) ---------- */
  /* Bệnh thật (người dùng báo trên điện thoại lẫn máy tính): CZ.rate() gọi
     hash31() mà hàm này CHƯA TỪNG được định nghĩa ⇒ ReferenceError ngay khi có
     token phiên ⇒ lời hứa bị từ chối, `ratingBusy` không bao giờ được bỏ ⇒ giao
     diện kẹt “Đang lưu đánh giá…” vĩnh viễn và POST /api/rate không bao giờ rời
     khỏi trình duyệt (điểm không lưu nên tải lại cũng không hiện “đã đánh giá”).
     Khách không đăng nhập không đụng nhánh này nên mục 1–3 vẫn xanh — mục này
     khoá nhánh ĐĂNG NHẬP bằng cách giả lập CZ_AUTH.token(), đủ mọi nhánh:
     nạp điểm cũ, chấm, bấm trùng, rút điểm, và lỗi đồng bộ không được kẹt loading. */
  {
    const log2 = [];
    const base2 = makeApi(log2, {});
    /* /api/rate/me trả điểm CŨ (4) — kiểm triệu chứng thứ hai: mở trang phải
       thấy ngay “đã đánh giá”, không phải chờ bấm lại từ đầu. */
    const api2 = (p, opt) => (p === '/api/rate/me' ? J({ ok: true, rating: 4 }) : base2.api(p, opt));
    const p2 = page('truyen.html', {
      url: 'https://ssochuz.pages.dev/truyen/third-person/',
      config: { CZ_API: BASE },
      fetch: dataFetch({ apiBase: BASE, api: api2, log: log2 })
    });
    await wait(1600);
    /* authToken() của cz-app đọc đúng CZ_AUTH.token() — ghi đè sau khi trang
       dựng xong là đủ, không cần dựng cả phiên đăng nhập Supabase thật. */
    if (p2.win.CZ_AUTH) p2.win.CZ_AUTH.token = () => 'fake.session.token';
    const star = n => $(p2.doc, '#shero [data-star="' + n + '"]');
    const soSaoOn = () => $$(p2.doc, '#shero .stars [data-star]').filter(b => b.classList.contains('on')).length;
    const nhan = () => ($(p2.doc, '#ratingOwn') || {}).textContent || '';
    const postRate = () => log2.filter(u => u === 'POST /api/rate').length;
    const bam = (el) => el && el.dispatchEvent(new p2.win.MouseEvent('click', { bubbles: true }));

    out.dangNhap = {};
    /* (a) MỞ TRANG: điểm cũ từ máy chủ phải hiện ngay (4 sao sáng, ô điểm 4/5) */
    out.dangNhap.saoTrenTrang = soSaoOn();
    out.dangNhap.diemTrenTrang = ($(p2.doc, '#ratingValue') || {}).textContent;
    /* (b) bấm 5 → gửi đúng một lần, hiện “Đã lưu 5/5 sao.”, không kẹt loading */
    bam(star(5)); await wait(2600);
    out.dangNhap.postRate1 = postRate();
    out.dangNhap.nhan1 = nhan();
    /* (c) bấm lại ĐÚNG 5 → khoá ý định theo tài khoản, KHÔNG gửi lần nữa */
    bam(star(5)); await wait(1400);
    out.dangNhap.postRate2 = postRate();
    /* (d) RÚT đánh giá khi đang đăng nhập — cũng đi qua nhánh hash31 */
    bam($(p2.doc, '#removeRating')); await wait(2600);
    out.dangNhap.postRate3 = postRate();
    out.dangNhap.nhan3 = nhan();
    out.dangNhap.saoSauRut = soSaoOn();
    /* (e) CỨNG CHẮN: CZ.rate ném lỗi đồng bộ ⇒ phải hiện “Không lưu được”,
       KHÔNG bao giờ kẹt “Đang lưu…” (lớp bảo vệ thứ hai sau khi đã định nghĩa
       hash31 — khoá điều này để lỗi tương lai không tái diễn triệu chứng cũ). */
    p2.win.CZ.rate = () => { throw new Error('mô phỏng lỗi đồng bộ trong CZ.rate'); };
    bam(star(3)); await wait(600);
    out.dangNhap.nhanLoi = nhan();
    out.dangNhap.ariaBusy = $(p2.doc, '#shero .stars').getAttribute('aria-busy');
    out.dangNhap.loi = p2.errors.slice(0, 3);

    eq('rating/đăng nhập: mở trang phải hiện điểm cũ 4 sao (đã đánh giá)', out.dangNhap.saoTrenTrang, 4);
    eq('rating/đăng nhập: ô điểm hiện 4/5 khi tải trang', /4\s*\/\s*5/.test(out.dangNhap.diemTrenTrang || ''), true);
    eq('rating/đăng nhập: bấm sao phải gửi POST /api/rate', out.dangNhap.postRate1 >= 1, true);
    eq('rating/đăng nhập: không được kẹt “Đang lưu đánh giá…”', /Đang lưu/.test(out.dangNhap.nhan1 || ''), false);
    eq('rating/đăng nhập: phải hiện đã lưu 5/5', /Đã lưu 5\/5/.test(out.dangNhap.nhan1 || ''), true);
    eq('rating/đăng nhập: bấm lại đúng 5 sao không gửi lần nữa', out.dangNhap.postRate2, out.dangNhap.postRate1);
    eq('rating/đăng nhập: rút điểm phải gửi được', out.dangNhap.postRate3, out.dangNhap.postRate1 + 1);
    eq('rating/đăng nhập: sau rút phải hiện đã rút', /Đã rút/.test(out.dangNhap.nhan3 || ''), true);
    eq('rating/đăng nhập: sau rút không còn sao nào sáng', out.dangNhap.saoSauRut, 0);
    eq('rating/đăng nhập: lỗi đồng bộ trong CZ.rate phải hiện “Không lưu được”', /Không lưu được/.test(out.dangNhap.nhanLoi || ''), true);
    eq('rating/đăng nhập: sau lỗi đồng bộ aria-busy phải là false', out.dangNhap.ariaBusy, 'false');
    eq('rating/đăng nhập: không ném lỗi JS', out.dangNhap.loi.length, 0);
    p2.win.close();
  }

  /* ---------- nghiệm thu ---------- */
  eq('rating/sheAll hero có 5 sao', out.sheroSao, 5);
  eq('rating/hiện điểm trung bình', /4,5\s*\/\s*5/.test(out.sheroDiem || ''), true);
  eq('rating/hiện số lượt', /10 lượt/.test(out.sheroLuot || ''), true);
  eq('rating/bấm sao POST /api/rate', out.postRateLog >= 1, true);
  eq('rating/ghi trượt retry đúng 1 lần', out.rateCalls, 2);
  /* Sau khi chấm, ô điểm hiện SAO CỦA BẠN (5 / 5) — đúng thứ tự đọc đã chốt:
     "sao của bạn → điểm → số lượt". Điểm trung bình mới (4,6) không còn chỗ hiện
     ở đây nên bài kiểm tra số lượt (10 → 11) mới là bằng chứng dữ liệu đã về. */
  eq('rating/sau bấm hiện số sao của bạn', /5\s*\/\s*5/.test(out.diemSauBam || ''), true);
  eq('rating/sau bấm vẽ số lượt mới', /11 lượt/.test(out.luotSauBam || ''), true);
  eq('rating/không có sao ở thư viện', out.homeSao, 0);
  eq('rating/không có sao trong thanh đọc (reader)', out.readerSaoTrongActs, 0);
  eq('rating/reader giữ nút thích chương', out.readerLikeKept, true);

  out.fail = errs;
  console.log(JSON.stringify(out, null, 1));
  console.log(errs.length ? 'CÒN ' + errs.length + ' LỖI N11' : 'N11 đạt hết');
  process.exit(errs.length ? 1 : 0);
})();

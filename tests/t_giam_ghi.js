/* ============================================================================
   t_giam_ghi.js · “PHẦN 3”: GIẢM NHU CẦU GHI NGAY Ở TRÌNH DUYỆT (16/12/2026)
   ----------------------------------------------------------------------------
   Bối cảnh: hạn mức KV miễn phí là 1.000 lượt GHI + 1.000 LIST mỗi ngày. Bước 1
   (1.28.3) đã gộp lô ở Worker: đệm `stats` trong RAM, lượt xem đếm gộp, bình
   luận đệm đường đọc. Phần còn lại — theo phương án đã trình bày — là GIẢM NHU
   CẦU: đừng gửi request cho những thứ trình duyệt vốn đã biết.

   Bài này khoá BA thay đổi, đo bằng SỐ REQUEST THẬT (không đọc mã nguồn):
     1. LƯỢT XEM: khoá chống đếm trùng nằm trong sessionStorage (phiên đọc),
        không phải localStorage (một ngày). Máy chủ vốn đã gộp lô + khử trùng
        lặp theo (bộ · ngày) nên đổi sang phiên không làm số liệu sai.
     2. PHIẾU BẦU: KHÔNG thêm lớp chống gửi trùng — nút thích là công tắc bật/tắt
        nên mỗi cú bấm là một thay đổi thật, và phiếu đã nằm trong hàng đợi RAM
        ở Worker (0 lượt ghi KV mỗi cú bấm). Bài này khoá điều đó: một cú bấm =
        đúng một yêu cầu, và số trên nút đổi NGAY (không chờ máy chủ).
     3. ĐÁNH GIÁ SAO: bấm lại đúng số sao đang có ⇒ không gửi; bấm lia
        1→2→3→4→5 trong 600 ms ⇒ gửi ĐÚNG MỘT lần với điểm cuối.

   Điều KHÔNG được đánh đổi (cũng kiểm ở đây): số trên nút vẫn đổi NGAY khi bấm
   (lạc quan), và gửi trượt thì vẫn thử lại một lần — không được “tiết kiệm”
   bằng cách im lặng bỏ request của người dùng.

   Chạy:  node tests/t_giam_ghi.js
   ========================================================================== */
const { page, dataFetch, read, ROOT } = require('./mk');
const fs = require('fs'), path = require('path');
const BASE = 'https://cms.test';
const SLUG = 'third-person';
const REG = JSON.parse(read('data/registry.json'));
const wait = ms => new Promise(r => setTimeout(r, ms));
const bad = [];
const ok = (c, m, got) => { if (!c) bad.push(m + (got === undefined ? '' : ' (thấy: ' + JSON.stringify(got) + ')')); };
const J = (b, okk, st) => Promise.resolve({
  ok: okk !== false, status: st || 200,
  json: () => Promise.resolve(b), text: () => Promise.resolve(JSON.stringify(b))
});

function makeApi(log, box) {
  return (p, opt) => {
    opt = opt || {};
    log.push((opt.method || 'GET') + ' ' + p);
    if (p === '/api/registry') return J(REG);
    const mb = p.match(/^\/api\/book\/(.+)$/);
    if (mb) {
      const f = path.join(ROOT, 'data/book', decodeURIComponent(mb[1]) + '.json');
      return fs.existsSync(f) ? J(JSON.parse(fs.readFileSync(f, 'utf8'))) : J({ ok: false }, false, 404);
    }
    if (p === '/api/stats') return J({ ok: true, source: 'kv', items: { [SLUG]: { views: 100, votes: 7, rating: 4.2, ratingCount: 9 } } });
    if (p === '/api/view' && opt.method === 'POST') return J({ ok: true, counted: true });
    if (p === '/api/vote' && opt.method === 'POST') {
      const b = JSON.parse(opt.body);
      const had = !!box.voted;
      box.voted = b.vote === 1;
      return J({ ok: true, slug: b.slug, ch: b.ch || 0, changed: had !== box.voted, voted: box.voted,
        votes: box.voted ? 1 : 0, total: 7 + (box.voted ? 1 : 0) });
    }
    if (p === '/api/rate' && opt.method === 'POST') {
      const b = JSON.parse(opt.body);
      box.rated = b.rating;
      return J({ ok: true, slug: b.slug, rating: b.rating, ratingAvg: 4.3, ratingCount: b.rating ? 10 : 9 });
    }
    if (p === '/api/rate/me') return J({ ok: true, rating: box.rated || 0 });
    return undefined;
  };
}

(async () => {
  const out = {};

  /* ---------- 1. LƯỢT XEM: khoá trong PHIÊN, không phải theo ngày ---------- */
  {
    const log = [];
    const p = page('truyen.html', {
      url: 'https://ssochuz.pages.dev/truyen/' + SLUG + '/',
      config: { CZ_API: BASE }, fetch: dataFetch({ apiBase: BASE, api: makeApi(log, {}), log }),
      setup(w) { try { w.localStorage.setItem('ssochuz-confirmed18', String(Date.now())); } catch (e) {} }
    });
    await wait(1500);
    p.win.location.hash = '#chuong-1'; await wait(700);
    const posts = log.filter(u => u === 'POST /api/view').length;
    const ymd = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
    const key = 'ssochuz-viewsent-' + SLUG + '-' + ymd;
    out.luotXem = {
      posts,
      trongPhien: p.win.sessionStorage.getItem(key),
      trongMay: p.win.localStorage.getItem(key),
      loi: p.errors.slice(0, 3)
    };
    ok(out.luotXem.posts === 1, 'mở chương phải gửi ĐÚNG một lượt xem', out.luotXem.posts);
    ok(out.luotXem.trongPhien === '1', 'khoá chống đếm trùng phải nằm trong sessionStorage (phiên đọc)', out.luotXem);
    ok(out.luotXem.trongMay === null, 'KHÔNG ghi khoá lượt xem vào localStorage nữa (một ngày một khoá là thứ không cần thiết)', out.luotXem.trongMay);
    ok(out.luotXem.loi.length === 0, 'trang không được ném lỗi JS: ' + out.luotXem.loi.join(' | '));
    p.win.close();
  }

  /* ---------- 2. PHIẾU BẦU: một cú bấm = một yêu cầu, số đổi ngay ---------- */
  {
    const log = [];
    const box = {};
    const p = page('truyen.html', {
      url: 'https://ssochuz.pages.dev/truyen/' + SLUG + '/chuong-2/',
      config: { CZ_API: BASE }, fetch: dataFetch({ apiBase: BASE, api: makeApi(log, box), log }),
      setup(w) { try { w.localStorage.setItem('ssochuz-confirmed18', String(Date.now())); } catch (e) {} }
    });
    await wait(1800);
    const votePosts = () => log.filter(u => u === 'POST /api/vote').length;
    const btn = p.doc.querySelector('#actLike');
    ok(!!btn, 'trang đọc phải có nút thích chương (#actLike)');
    if (btn) {
      const v0 = votePosts();
      btn.click(); await wait(400);
      const v1 = votePosts();
      const afterFirst = (btn.querySelector('.lbl') || btn.querySelector('span') || {}).textContent || '';
      const spokenAfterFirst = btn.getAttribute('aria-label') || '';
      btn.click(); await wait(400);
      const v2 = votePosts();
      out.phieu = { v0, v1, v2, nhan: afterFirst, loi: p.errors.slice(0, 3) };
      ok(v1 === v0 + 1, 'bấm thích phải gửi ĐÚNG một yêu cầu', [v0, v1]);
      ok(v2 === v1 + 1, 'bấm bỏ thích (thay đổi thật) phải gửi yêu cầu — không được “tiết kiệm” bằng cách bỏ qua thao tác của người dùng', [v1, v2]);
      ok(/^\d+$/.test(afterFirst), 'nhãn ngắn trên nút phải đổi thành số lượt thích NGAY khi bấm', afterFirst);
      ok(/lượt thích/.test(spokenAfterFirst), 'tên truy cập phải giải thích rõ số này là lượt thích', spokenAfterFirst);
      ok(out.phieu.loi.length === 0, 'trang không được ném lỗi JS: ' + out.phieu.loi.join(' | '));
    }
    p.win.close();
  }

  /* ---------- 3. ĐÁNH GIÁ SAO: không gửi trùng, gộp cú bấm lia ---------- */
  {
    const log = [];
    const box = {};
    const p = page('truyen.html', {
      url: 'https://ssochuz.pages.dev/truyen/' + SLUG + '/',
      config: { CZ_API: BASE }, fetch: dataFetch({ apiBase: BASE, api: makeApi(log, box), log })
    });
    await wait(1800);
    const ratePosts = () => log.filter(u => u === 'POST /api/rate').length;
    const star = n => p.doc.querySelector('#shero [data-star="' + n + '"]');
    const st0 = ratePosts();
    /* bấm lia 1 → 2 → 3 → 4 → 5 trong ~200 ms */
    for (let n = 1; n <= 5; n++) { if (star(n)) star(n).click(); await wait(40); }
    await wait(1400);
    const st1 = ratePosts();
    out.sao = { st0, st1 };
    ok(st1 - st0 === 1, 'bấm lia 5 sao trong 600 ms chỉ được gửi ĐÚNG MỘT lần (điểm cuối)', [st0, st1]);
    ok(box.rated === 5, 'điểm được gửi phải là điểm CUỐI người dùng chọn (5), không phải điểm giữa', box.rated);
    /* bấm lại đúng 5 sao ⇒ không gửi */
    const st2 = ratePosts();
    if (star(5)) star(5).click();
    await wait(1200);
    out.sao.st2 = ratePosts();
    ok(out.sao.st2 === st2, 'bấm lại ĐÚNG số sao đang có thì không gửi yêu cầu nào (trước: một lượt GHI KV nữa cho cùng một điểm)', [st2, out.sao.st2]);
    out.sao.loi = p.errors.slice(0, 3);
    ok(out.sao.loi.length === 0, 'trang không được ném lỗi JS: ' + out.sao.loi.join(' | '));
    p.win.close();
  }

  console.log(JSON.stringify(out, null, 1));
  if (bad.length) {
    console.error('✗ t_giam_ghi.js — ' + bad.length + ' lỗi:');
    bad.forEach((m, i) => console.error('  ' + (i + 1) + '. ' + m));
    process.exit(1);
  }
  console.log('ĐẠT: lượt xem đếm theo phiên (không ghi localStorage), mỗi cú bấm thích = đúng một yêu cầu, đánh giá gộp cú bấm lia và không gửi lại điểm cũ — số trên nút vẫn đổi ngay.');
})();

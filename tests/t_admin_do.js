/* ============================================================================
   t_admin_do.js · HAI NÚT “SỐ LIỆU SANG DO” TRONG TAB CÀI ĐẶT (1.29.0)
   ----------------------------------------------------------------------------
   Vì sao có bài này: hai việc chỉ làm MỘT LẦN khi chuyển kho số liệu (kiểm
   binding `STATS_DO` đã sống chưa, và chép dữ liệu CŨ từ KV sang DO) trước đây
   phải gõ `curl` trong terminal. Chủ trang không làm được — và một nút chỉ để
   trang trí còn tệ hơn không có nút.

   Bài kiểm soi bốn thứ:
     1. KHỐI CÓ MẶT trong tab Cài đặt của admin.html: tiêu đề, hai nút
        data-act="do-health" / "do-import", câu giải thích “chạy lại không nhân
        đôi, không xoá gì trong KV”.
     2. NÚT GỌI ĐÚNG ĐƯỜNG: admin-real.js gọi /api/admin/do-health (GET) và
        /api/admin/import-to-do (POST) — không phải một hàm trang trí.
     3. CÓ PHẢN HỒI: bấm “Kiểm tra DO” khi Worker trả bound:false ⇒ câu báo
        “chưa bật … vẫn nằm ở KV” (đúng đường lùi), không im lặng; bấm khi DO
        sống ⇒ câu có schema + số bộ + số bình luận.
     4. CHÉP DỮ LIỆU PHẢI QUA XÁC NHẬN: bấm nút mở hộp thoại, CHƯA gọi endpoint;
        bấm “Chép dữ liệu” trong hộp thoại mới gọi, rồi đọc lại trạng thái DO.

   Chạy: node tests/t_admin_do.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const bad = [];
let checks = 0;
const ok = (c, m, got) => {
  checks++;
  if (!c) bad.push(m + (got === undefined ? '' : ' — thấy: ' + JSON.stringify(got)));
};

(async () => {
  const prod = R('admin.html');
  const real = R('admin-real.js');
  const mock = R('mockup/ssochuz-admin-mockup.html');
  const out = {};

  /* ---------------- 1 · khối UI có thật trong bản phát hành ---------------- */
  out.ui = {
    tieuDe: /Số liệu: KV hay Durable Object/.test(prod),
    nutKiemTra: /data-act="do-health"/.test(prod),
    nutChep: /data-act="do-import"/.test(prod),
    giaiThich: /không nhân đôi/.test(prod) && /không xoá gì trong KV/.test(prod),
    /* bản mẫu offline cũng phải có khối: nó là bản thiết kế, build đọc từ đây */
    trongMockup: /function doCard\(\)/.test(mock) && /data-act="do-import"/.test(mock),
  };
  ok(out.ui.tieuDe, 'tab Cài đặt phải có khối “Số liệu: KV hay Durable Object”', out.ui);
  ok(out.ui.nutKiemTra && out.ui.nutChep, 'khối phải có hai nút do-health và do-import', out.ui);
  ok(out.ui.giaiThich, 'khối phải nói rõ “chạy lại không nhân đôi” + “không xoá gì trong KV” — người bấm cần biết mình không làm hỏng gì', out.ui);
  ok(out.ui.trongMockup, 'mockup/ssochuz-admin-mockup.html (nguồn của admin.html) cũng phải có khối — nếu chỉ sửa admin.html thì lần `npm run build` sau sẽ xoá mất', out.ui);

  /* ---------------- 2 · nút gọi đúng endpoint ---------------- */
  out.api = {
    health: /'\/api\/admin\/do-health'/.test(real),
    chep: /'\/api\/admin\/import-to-do'/.test(real),
    /** bản mẫu (không nối Worker) có phản hồi riêng, không im lặng */
    mockCoPhanHoi: /case 'do-health'/.test(mock) && /case 'do-import'/.test(mock),
  };
  ok(out.api.health, 'admin-real.js phải gọi /api/admin/do-health cho nút “Kiểm tra DO”', out.api);
  ok(out.api.chep, 'admin-real.js phải gọi /api/admin/import-to-do (POST) cho nút “Chép dữ liệu”', out.api);
  ok(out.api.mockCoPhanHoi, 'bản mẫu admin (không nối Worker) cũng phải có nhánh cho hai nút — im lặng khi bấm là lỗi', out.api);

  /* ---------------- 3 + 4 · chạy THẬT trong jsdom ---------------- */
  const html = prod.replace(/<script src="\/admin-real\.js[^"]*"><\/script>/, '');
  const calls = [];
  let doHealth = { ok: false, bound: false, store: 'kv', hint: 'Chưa có binding STATS_DO trong worker/wrangler.toml (hoặc bản deploy chưa có migration). Mọi thứ đang chạy bằng KV — đúng như thiết kế đường lùi.' };

  function send(b, st) {
    const txt = JSON.stringify(b);
    return Promise.resolve({ ok: (st || 200) < 400, status: st || 200, json: () => Promise.resolve(b), text: () => Promise.resolve(txt), headers: { get: () => 'application/json' } });
  }
  async function fakeFetch(u, o) {
    const url = typeof u === 'string' ? u : u.url;
    const method = ((o && o.method) || 'GET').toUpperCase();
    const p = url.replace(/^https?:\/\/[^/]+/, '');
    calls.push(method + ' ' + p);
    if (p === '/api/whoami') return send({ ok: true, role: 'super_admin', permissions: ['*'], version: '1.29.0' });
    if (p === '/api/registry') return send(JSON.parse(R('data/registry.json')));
    if (p === '/api/admin/kv') return send({ ok: true, keys: 0, groups: [], writesToday: 0, readsToday: 0 });
    if (p === '/api/admin/do-health') return send(doHealth);
    if (p === '/api/admin/import-to-do') {
      /* lần chép thứ nhất: DO sống, chép được 3 bộ + 7 bình luận */
      doHealth = { ok: true, bound: true, store: 'do', schema: 'statshub-v1', statRows: 3, commentRows: 7 };
      return send({ ok: true, statRows: 3, cmtRows: 7, rateagg: { books: 3, people: 9 } });
    }
    if (p === '/api/admin/stats') return send({ ok: true, items: {}, days: [] });
    if (p === '/api/admin/comments') return send({ ok: true, comments: [] });
    if (p === '/api/admin/reports' || p === '/api/admin/log' || p === '/api/admin/voters') return send({ ok: true, items: [], voters: [] });
    if (/^\/api\/book\//.test(p)) return send(JSON.parse(R('data/book/bake-love-feelings.json')));
    return send({ ok: true });
  }

  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdom: ' + ((e && e.detail && e.detail.message) || String(e))));
  const dom = new JSDOM(html, { url: 'https://ssochuz.pages.dev/admin', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  w.addEventListener('error', (e) => errors.push('win: ' + ((e && e.message) || e)));
  w.fetch = fakeFetch;
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.eval(real);

  const $ = (s) => w.document.querySelector(s);
  /* Toast của admin tự xoá sau 4,2 giây ⇒ phải bắt NGAY. Đọc cả #toasts (nơi
     toast sống) lẫn body để không phụ thuộc chi tiết đó. */
  const text = () => {
    const host = w.document.getElementById('toasts');
    return ((host && host.textContent) || '') + ' ' + w.document.body.textContent.replace(/\s+/g, ' ');
  };
  async function tick(n = 10) { for (let i = 0; i < n; i++) await sleep(25); }
  /* admin vẽ lại toàn bộ nội dung sau mỗi lần đổi state ⇒ node cũ bị TÁCH khỏi
     DOM và bấm vào nó không bắn sự kiện lên document. Luôn truy vấn lại. */
  const theCard = () => [...w.document.querySelectorAll('.card')]
    .find((c) => /Số liệu: KV hay Durable Object/.test(c.textContent));
  const nut = (act) => { const c = theCard(); return c && c.querySelector('[data-act="' + act + '"]'); };
  const modalNut = () => $('[data-act="confirm-ok"]');

  try {
    await sleep(250);
    /* nối Worker bằng khoá quản trị (giống người dùng thật) */
    const api = w.document.getElementById('gate-api');
    const key = w.document.getElementById('gate-key');
    if (api && key) {
      api.value = 'https://ten-worker.workers.dev';
      api.dispatchEvent(new w.Event('input', { bubbles: true }));
      key.value = 'ADMIN_KEY_QA';
      key.dispatchEvent(new w.Event('input', { bubbles: true }));
      const connect = $('[data-act="connect"]');
      if (connect) connect.click();
      await tick(20);
    }
    /* mở tab Cài đặt */
    w.CZ_MOCKUP.state.route = 'cai-dat';
    w.render();
    await tick(6);

    const card = [...w.document.querySelectorAll('.card')].find((c) => /Số liệu: KV hay Durable Object/.test(c.textContent));
    out.card = {
      co: !!card,
      badge: card ? ((card.querySelector('.right') || {}).textContent || '').trim() : '',
      coNut: !!(card && card.querySelector('[data-act="do-health"]')),
    };
    ok(out.card.co, 'tab Cài đặt phải vẽ được khối “Số liệu: KV hay Durable Object”');
    ok(/KV/.test(out.card.badge), 'chưa bật DO ⇒ huy hiệu phải ghi KV (đường cũ), không được nói “Durable Object”', out.card.badge);

    /* 3a. bấm “Kiểm tra DO” khi CHƯA bật binding */
    calls.length = 0;
    const bHealth = nut('do-health');
    ok(!!bHealth, 'phải có nút “Kiểm tra DO” trong khối');
    if (bHealth) {
      bHealth.click();
      await tick(14);
      out.kiemTraChuaBat = {
        goi: calls.filter((c) => c === 'GET /api/admin/do-health').length,
        cau: (text().match(/Chưa bật Durable Object[^.]*\./) || [''])[0],
      };
      ok(out.kiemTraChuaBat.goi >= 1, 'bấm “Kiểm tra DO” phải gọi GET /api/admin/do-health', out.kiemTraChuaBat);
      ok(/Chưa bật Durable Object/.test(out.kiemTraChuaBat.cau),
        'khi chưa có binding, câu báo phải nói rõ “Chưa bật Durable Object … vẫn nằm ở KV” (đường lùi), không im lặng', out.kiemTraChuaBat);
    }

    /* 4. bấm “Chép dữ liệu cũ” ⇒ PHẢI qua hộp thoại xác nhận trước */
    calls.length = 0;
    const bImp = nut('do-import');
    ok(!!bImp, 'phải có nút “Chép dữ liệu cũ KV → DO” trong khối');
    if (bImp) {
      bImp.click();
      await tick(8);
      const hoi = calls.filter((c) => c === 'POST /api/admin/import-to-do').length;
      let modal = modalNut();
      if (!modal) modal = $('[data-act="confirm"]');
      if (!modal) modal = [...w.document.querySelectorAll('button')].find((b) => /Chép dữ liệu/.test(b.textContent) && b.closest('.modal,#modal,.overlay'));
      out.xacNhan = { daGoi: hoi, coHopThoai: !!modal };
      ok(out.xacNhan.coHopThoai, 'bấm “Chép dữ liệu” phải mở hộp thoại xác nhận (ghi vào kho sống, không được một cú bấm là chạy)', out.xacNhan);
      ok(hoi === 0, 'CHƯA xác nhận thì KHÔNG được gọi /api/admin/import-to-do', out.xacNhan);
      if (modal) {
        modal.click();
        await tick(20);
        out.sauChep = {
          goi: calls.filter((c) => c === 'POST /api/admin/import-to-do').length,
          cau: (text().match(/Đã chép [^.]*\./) || [''])[0],
          kiemTraLai: calls.filter((c) => c === 'GET /api/admin/do-health').length,
        };
        ok(out.sauChep.goi === 1, 'xác nhận rồi phải gọi ĐÚNG MỘT lần /api/admin/import-to-do', out.sauChep);
        ok(/Đã chép 3 bộ \+ 7 bình luận/.test(out.sauChep.cau),
          'câu báo phải nêu CON SỐ đã chép (3 bộ + 7 bình luận) để đối chiếu, không chỉ “thành công”', out.sauChep);
        ok(/điểm sao: 3 bộ \/ 9 người/.test(out.sauChep.cau), 'câu báo phải nêu cả điểm sao đã chép', out.sauChep);

        /* hỏi lại trạng thái DO ⇒ huy hiệu đổi sang Durable Object */
        calls.length = 0;
        const b2 = nut('do-health');
        if (b2) { b2.click(); await tick(16); }
        out.sauKhiBat = {
          cau: (text().match(/DO sống[^.]*\./) || [''])[0],
        };
        ok(/DO sống/.test(out.sauKhiBat.cau) && /statshub-v1/.test(out.sauKhiBat.cau),
          'sau khi DO sống, “Kiểm tra DO” phải báo schema + số bộ + số bình luận', out.sauKhiBat);
        ok(/3 bộ có số liệu/.test(out.sauKhiBat.cau) && /7 bình luận/.test(out.sauKhiBat.cau),
          'câu báo phải có con số thật từ /api/admin/do-health', out.sauKhiBat);
      }
    }
    ok(errors.length === 0, 'không được có lỗi JS khi bấm hai nút: ' + errors.slice(0, 3).join(' | '));
  } catch (e) {
    bad.push('harness: ' + (e && e.stack || e));
  }

  console.log(JSON.stringify({ soKiemTra: checks, hong: bad.length, chiTiet: out }, null, 2));
  if (bad.length) {
    console.error('\n✗ HỎNG ' + bad.length + ' mục:');
    bad.forEach((b) => console.error('  · ' + b));
    process.exit(1);
  }
  console.log('\nHai nút “số liệu sang DO” trong admin đạt hết ' + checks + ' kiểm tra');
})();

/* ============================================================================
   t_reader_endmark.js · LỖI NGƯỜI DÙNG CHỤP MÀN HÌNH 24/12/2026
   ----------------------------------------------------------------------------
   Cuối chương MỚI NHẤT của bộ ĐANG CẬP NHẬT in chữ to "HẾT TRUYỆN" ngay cạnh
   câu "Bộ này đang cập nhật. Lưu vào tủ để quay lại khi có chương mới." — hai
   vế đá nhau, người đọc tưởng truyện hết thật. Khoá:
     · bộ ĐANG CẬP NHẬT: endmark "Còn tiếp" + câu rủ lưu tủ; KHÔNG được có
       chữ "Hết truyện" ở bất kỳ đâu trên trang đọc (kể cả nhãn chuyển chương);
     · bộ HOÀN THÀNH: endmark "Hết truyện" + câu đọc trọn bộ;
     · cả hai vẫn có nút "Thông tin truyện" trỏ về trang truyện.
   Chạy:  node tests/t_reader_endmark.js  (cần jsdom: cd tests && npm ci)
   ========================================================================== */
const assert = require('node:assert/strict');
const { page, dataFetch, read } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const BASE = 'https://cms.test';
const SLUG = 'hometown-romance-special';
const J = (b) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(b), text: () => Promise.resolve(JSON.stringify(b)) });

/* registry thật nhưng đổi tình trạng của bộ đích theo từng ca; sách thì tự chế
   3 chương KHÔNG khoá để chắc chắn đọc được tới chương cuối */
function mkApi(status) {
  const REG = JSON.parse(read('data/registry.json'));
  const it = (REG.lib || []).find((x) => x.slug === SLUG);
  if (!it) throw new Error('registry thiếu ' + SLUG);
  it.status = status;
  const BOOK = {
    title: it.title || SLUG, slug: SLUG, author: 'Test', status,
    chapters: [1, 2, 3].map((n) => ({ t: 'Chương ' + n, html: '<p>Nội dung chương ' + n + ' đủ dài để dựng trang đọc.</p>', status: 'published' })),
  };
  return (p, opt) => {
    opt = opt || {};
    if (p === '/api/registry') return J(REG);
    if (p === '/api/health') return J({ ok: true, kv: true });
    if (p.startsWith('/api/book/' + SLUG)) return J(BOOK);
    if (p === '/api/stats') return J({ ok: true, source: 'kv', items: {} });
    if (p === '/api/view' && opt.method === 'POST') return J({ ok: true, counted: true });
    return undefined;
  };
}
const mkpage = (status) => page('truyen.html', {
  url: 'https://ssochuz.pages.dev/truyen/' + SLUG + '/chuong-3/',
  config: { CZ_API: BASE },
  fetch: dataFetch({ apiBase: BASE, api: mkApi(status) }),
  setup(w) { try { w.localStorage.setItem('ssochuz-confirmed18', String(Date.now())); } catch (e) {} },
});

(async () => {
  /* ---------------------------------------------- A. bộ ĐANG CẬP NHẬT ----- */
  const a = mkpage('Đang cập nhật');
  await wait(1500);
  const endA = a.doc.querySelector('#rdEnd .endmark');
  assert.ok(endA, 'A: chương cuối phải có dấu kết #rdEnd .endmark');
  assert.equal(endA.textContent.trim(), 'Còn tiếp', 'A: bộ đang ra thì dấu kết phải là "Còn tiếp", không phải "Hết truyện"');
  const subA = a.doc.querySelector('#rdEnd .endsub');
  assert.ok(subA && /đang cập nhật/i.test(subA.textContent), 'A: giữ câu rủ lưu tủ chờ chương mới');
  /* chữ NHÌN THẤY thôi — textContent thô tính cả mã script inline của mk.js */
  const visA = (() => { const c = a.doc.body.cloneNode(true); c.querySelectorAll('script,style').forEach((s) => s.remove()); return c.textContent; })();
  assert.ok(!visA.includes('Hết truyện'), 'A: trang đọc bộ đang ra KHÔNG được xuất hiện chữ "Hết truyện" ở bất kỳ đâu (kể cả nhãn chuyển chương)');
  const infoA = a.doc.querySelector('#rdEnd #endInfo');
  assert.ok(infoA && infoA.getAttribute('href') && infoA.getAttribute('href').includes(SLUG), 'A: vẫn phải có nút Thông tin truyện trỏ về trang truyện');

  /* ---------------------------------------------- B. bộ HOÀN THÀNH -------- */
  const b = mkpage('Hoàn thành');
  await wait(1500);
  const endB = b.doc.querySelector('#rdEnd .endmark');
  assert.ok(endB, 'B: chương cuối phải có dấu kết');
  assert.equal(endB.textContent.trim(), 'Hết truyện', 'B: bộ hoàn thành thì dấu kết là "Hết truyện"');
  const subB = b.doc.querySelector('#rdEnd .endsub');
  assert.ok(subB && /trọn bộ/i.test(subB.textContent), 'B: câu kết phải chúc mừng đọc trọn bộ, không được rủ "chờ chương mới": ' + (subB && subB.textContent));
  assert.ok(!(subB && /đang cập nhật/i.test(subB.textContent)), 'B: bộ hoàn thành không được nói "đang cập nhật"');
  const infoB = b.doc.querySelector('#rdEnd #endInfo');
  assert.ok(infoB, 'B: vẫn có nút Thông tin truyện');

  console.log('ĐẠT: bộ đang ra kết bằng "Còn tiếp" (không còn "Hết truyện" đá nhau với "đang cập nhật"); bộ hoàn thành kết bằng "Hết truyện" + câu trọn bộ.');
})().catch((e) => { console.error(e.stack || e); process.exit(1); });

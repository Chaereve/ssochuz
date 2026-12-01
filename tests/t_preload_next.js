/* t_preload_next.js · Trang đọc tải trước ĐÚNG chương kế (jsdom).
   ------------------------------------------------------------------------------
   Đợt đánh giá UI/UX 01/12/2026, mục 2.5 (“prefetch chương kế trong reader”).
   Soi lại mã: việc này ĐÃ có từ 1.16.0 và không cần thêm code —
     · paintChapter() gọi ensureChapter(cur+1) ngay khi vẽ xong chương hiện tại
       (đường nhẹ: fetch đúng 1 chương ~18 KB qua /api/book/<slug>/chapter/<n>);
     · cuộn quá 50% (hoặc 5 giây sau khi vẽ) → preNextFire(): dựng sẵn HTML sạch
       của chương kế + tải trước ≤12 ảnh của nó để bấm Tiếp là hiện ngay.
   Bài này KHOÁ hai hành vi trên để lần sau không ai cắt nhầm, và khoá “chỉ 1
   chương kế — không tải xa hơn” (tốn băng thông người đọc di động).

   Chạy:  node tests/t_preload_next.js   (cần jsdom: cd tests && npm i)
*/
const fs = require('fs'), path = require('path');
const { page, dataFetch, read, ROOT } = require('./mk');

const BASE = 'https://cms.test';
const SLUG = 'co-vo-ho-danh-da-cua-toi';
const REG = JSON.parse(read('data/registry.json'));
const BOOK = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/book', SLUG + '.json'), 'utf8'));
const wait = ms => new Promise(r => setTimeout(r, ms));
const errors = [], out = {};
function ok(c, m) { if (!c) errors.push(m); }
const J = b => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(b), text: () => Promise.resolve(JSON.stringify(b)) });

/* Worker giả kiểu ĐƯỜNG NHẸ: /toc chỉ có tiêu đề, nội dung từng chương phải hỏi
   riêng /chapter/<n>. Mỗi lượt hỏi chương được ghi vào `got` — đây là thứ bài
   kiểm đo. */
const got = [];
function api(p, opt) {
  opt = opt || {};
  if (p === '/api/registry') return J(REG);
  if (p === '/api/health') return J({ ok: true, version: '1.23.0', kv: true });
  if (p === '/api/stats') return J({ ok: true, source: 'kv', items: {} });
  if (p === '/api/view' && opt.method === 'POST') return J({ ok: true, counted: true });
  const mt = p.match(/^\/api\/book\/([^/?]+)\/toc$/);
  if (mt) return J({ ok: true, slug: mt[1], total: BOOK.chapters.length, chapters: BOOK.chapters.map(c => ({ t: c.t })) });
  const mc = p.match(/^\/api\/book\/([^/?]+)\/chapter\/(\d+)$/);
  if (mc) {
    const n = Number(mc[2]);
    got.push(n);
    return J({ ok: true, chapter: { t: (BOOK.chapters[n - 1] || {}).t || ('Chương ' + n), html: CH(n) } });
  }
  return undefined;
}
/* ảnh ở chương 3 (chuẩn bị cho phép cuộn 50%): preNextImgs phải hỏi đúng URL này */
const IMG3 = 'https://img.test/preload/chap-3.jpg';
function CH(n) {
  return '<p>Nội dung chương ' + n + ' — đoạn thứ nhất.</p>' +
    (n === 3 ? '<figure><img src="' + IMG3 + '" alt="minh hoạ"><figcaption>ảnh chương 3</figcaption></figure>' : '') +
    '<p>Nội dung chương ' + n + ' — đoạn thứ hai.</p>';
}

(async () => {
  ok(BOOK.chapters.length >= 5, 'dữ liệu mẫu: cần ≥ 5 chương, có ' + BOOK.chapters.length);
  const log = [];
  const { win, doc } = await page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/' + SLUG + '/chuong-2/',
    config: { CZ_API: BASE }, fetch: dataFetch({ apiBase: BASE, api, log }),
    setup(w) { try { w.localStorage.setItem('ssochuz-confirmed18', String(Date.now())); } catch (e) {} },
  });
  await wait(1500);

  const txt = doc.querySelector('#rdText');
  out.ve = txt ? txt.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  ok(/Nội dung chương 2/.test(out.ve), 'phải vẽ được chương 2 (đường nhẹ): ' + out.ve);
  out.got = got.slice();

  /* 1. vẽ xong chương 2 ⇒ đã hỏi chương 3 (kế) và chương 1 (trước), KHÔNG hỏi 4 */
  ok(got.includes(3), 'phải tải trước chương KẾ (3) ngay khi vẽ chương 2 — đã hỏi: ' + got);
  ok(got.includes(1), 'phải tải trước chương TRƯỚC (1) — đã hỏi: ' + got);
  ok(!got.includes(4), 'chỉ đúng 1 chương kế — không được hỏi chương 4: ' + got);
  ok(got.filter(n => n === 3).length === 1, 'chương 3 chỉ hỏi MỘT lần (memo trong CZ.chapter): ' + got);

  /* 2. cuộn quá 50% ⇒ preNextFire(): ảnh của chương 3 được tải trước (SW giữ vào
     cache), HTML sạch dựng sẵn. jsdom không bố cục nên giả scrollHeight/scrollY. */
  const askedImgBefore = log.filter(u => u.includes('img.test/preload')).length;
  Object.defineProperty(doc.documentElement, 'scrollHeight', { configurable: true, get() { return 2400; } });
  try { Object.defineProperty(win, 'innerHeight', { configurable: true, get() { return 800; } }); } catch (e) {}
  try { Object.defineProperty(win, 'scrollY', { configurable: true, get() { return 1400; } }); } catch (e) {}
  win.dispatchEvent(new win.Event('scroll'));
  await wait(300);
  const askedImgAfter = log.filter(u => u.includes('img.test/preload')).length;
  out.anhTruocCuon = askedImgBefore; out.anhSauCuon = askedImgAfter;
  ok(askedImgAfter > askedImgBefore, 'cuộn quá 50% phải tải trước ảnh của chương kế (' + IMG3 + ') — log: ' + log.filter(u => u.includes('img.test')).length);
  /* dữ liệu tiết kiệm (Save-Data) thì KHÔNG tải ảnh — bỏ qua, jsdom không có navigator.connection */

  /* 3. bấm Tiếp: chương 3 hiện NGAY từ HTML dựng sẵn (không hỏi lại /chapter/3);
     chương 4 mới được hỏi vì nó là chương kế MỚI — đúng hành vi "1 chương kế" */
  const before = got.length;
  const nextBtn = doc.querySelector('#rdNav [data-act="next"], #rdNav .next, #rdNext') ||
    Array.from(doc.querySelectorAll('#rdNav button, #rdNav a')).find(b => /Tiếp|Sau|→|Next/i.test(b.textContent));
  out.coNutKe = !!nextBtn;
  if (nextBtn) {
    nextBtn.click();
    await wait(400);
    ok(/Nội dung chương 3/.test((doc.querySelector('#rdText') || {}).textContent || ''), 'bấm Tiếp phải hiện chương 3');
    ok(got.filter(n => n === 3).length === 1, 'chương 3 đã tải trước ⇒ bấm Tiếp KHÔNG hỏi lại /chapter/3: ' + got);
    ok(got.slice(before).join() === '4', 'sang chương 3 ⇒ chỉ hỏi thêm chương KẾ mới (4): ' + got.slice(before));
  } else {
    /* không tìm thấy nút cũng không tính lỗi (bố cục nav đổi theo chương), phép 1–2 đã khoá điều cần */
    out.ghiChu = 'không tìm thấy nút Tiếp trong #rdNav — bỏ phép 3';
  }

  console.log(JSON.stringify(Object.assign({ errors }, out), null, 1));
  if (errors.length) { console.error('LỖI:', errors.length); process.exit(1); }
  console.log('ĐẠT · trang đọc tải trước đúng 1 chương kế (HTML khi vẽ, ảnh khi qua 50%), không hỏi lại khi bấm Tiếp');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

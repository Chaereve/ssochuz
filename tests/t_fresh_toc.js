/* ============================================================================
   24/11/2026 · “CẬP NHẬT TRỄ” — đăng chương xong mà trang vẫn hiện danh sách cũ

   Lỗi chủ trang báo: “t up lên chương mới mà nó chưa load liền và load lâu, phải
   thoát ra hoặc refresh mới hiện”. Nguyên nhân: mục lục (/api/book/<slug>/toc)
   được service worker phục vụ theo kiểu stale-while-revalidate — bản CŨ trả về
   ngay, bản mới chỉ cập nhật cho LẦN SAU. Lưu xong chương, mở trang truyện ⇒
   vẫn thấy 2 chương; F5 lần nữa mới thấy 3.

   Hai lớp sửa, bài kiểm này đo lớp TRANG:
     1. CZ.toc() hỏi mạng với `cache:'no-store'` (service worker nhường request
        này đi thẳng mạng) ⇒ lần đầu đã là bản mới nhất, kể cả với sw.js cũ.
     2. CZ.emitDataChanged() (sw.js gửi CZ_DATA_CHANGED sau khi ghi xong) ⇒ trang
        đang mở tự đọc lại mục lục và vẽ lại danh sách chương — không cần refresh.
   Lớp service worker đo ở t_pwa.js.
   ========================================================================== */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const { page } = require('./mk');

const bad = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) bad.push(m); };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const SLUG = 'beside-dragon';
const reg = JSON.parse(R('data/registry.json'));
const meta = reg.lib.find(b => b.slug === SLUG);
const LIB = meta ? [meta] : reg.lib.slice(0, 1);

/* trạng thái KV giả: 2 chương trước, 3 chương sau khi “chủ trang đăng chương” */
let liveChapters = [{ t: 'Mở đầu' }, { t: 'Chương 1' }];
const tocCalls = [];

const fetcher = (url, opt) => {
  url = String(url); opt = opt || {};
  const u = new URL(url, 'https://ssochuz.pages.dev');
  const ret = (b, st) => Promise.resolve({ ok: (st || 200) < 400, status: st || 200, json: () => Promise.resolve(b), text: () => Promise.resolve(JSON.stringify(b)) });
  if (u.pathname === '/api/registry' || u.pathname === '/data/registry.json') {
    return ret(Object.assign({}, reg, { lib: LIB, rev: '2026-11-24 10:00' }));
  }
  if (u.pathname === '/api/book/' + SLUG + '/toc') {
    tocCalls.push({ cache: opt.cache || null, at: Date.now() });
    return ret({ ok: true, chapters: liveChapters.slice() });
  }
  if (u.pathname === '/api/stats') return ret({ ok: true, items: {}, fetchedAt: '2026-11-24 10:00' });
  if (u.pathname === '/api/schedule') return ret({ ok: false }, 404);
  if (/^\/data\/book\//.test(u.pathname)) return ret({ ok: false }, 404);
  return ret({ ok: false }, 404);
};

(async () => {
  const p = page('truyen.html', { url: 'https://ssochuz.pages.dev/truyen/' + SLUG + '/', fetch: fetcher, config: { CZ_API: 'https://cms.test' } });
  await wait(1300);
  const win = p.win, doc = p.doc, $ = s => doc.querySelector(s);
  const nCha = () => doc.querySelectorAll('#chapGrid .cha').length;

  ok(nCha() === 2, 'A1: trang dựng 2 chương từ mục lục (' + nCha() + ')');
  ok(tocCalls.length >= 1, 'A2: mục lục được xin qua API (' + tocCalls.length + ' lần)');
  ok(tocCalls.every(c => c.cache === 'no-store'),
    'A3: mục lục xin bằng cache:no-store — service worker nhường đi thẳng mạng (' +
    tocCalls.map(c => c.cache).join(',') + ')');

  /* ---- chủ trang vừa đăng chương 3 ở tab admin ---- */
  liveChapters = [{ t: 'Mở đầu' }, { t: 'Chương 1' }, { t: 'Chương 2' }];
  win.CZ.emitDataChanged('/api/book/' + SLUG + '/chapter');
  await wait(500);

  ok(tocCalls.length >= 2, 'B1: có báo dữ liệu đổi ⇒ trang tự xin lại mục lục (' + tocCalls.length + ' lần)');
  ok(nCha() === 3, 'B2: danh sách chương nhảy lên 3 KHÔNG cần refresh (' + nCha() + ')');

  /* ---- không đổi gì thì không vẽ lại bừa (không giật trang) ---- */
  const before = tocCalls.length;
  win.CZ.emitDataChanged('/api/book/' + SLUG + '/chapter');
  await wait(450);
  ok(tocCalls.length === before + 1, 'C1: lần sau vẫn hỏi lại (dữ liệu có thể đã đổi)');
  ok(nCha() === 3, 'C2: danh sách vẫn 3 chương (không mất chương khi đọc lại)');

  ok((p.errors || []).length === 0, 'D: 0 lỗi JS (' + (p.errors || []).slice(0, 2).join(' | ') + ')');

  console.log(JSON.stringify({ bai: 't_fresh_toc.js', kiemTra: checks, loi: bad.length, errors0: bad }, null, 1));
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e.stack || e); process.exit(1); });

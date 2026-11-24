/* ============================================================================
   24/11/2026 · LỊCH RA CHƯƠNG — Ô LỚN PHẢI ĐỦ SỐ BỘ CỦA NGÀY

   Ca thật (ảnh chụp màn hình 24/11): “Hôm nay · 3 bộ ra chương · Thứ 3 24/11”
   nhưng ô lớn bên trái chỉ đựng 2 bộ; bộ thứ ba bị đẩy xuống cột phải dưới nhãn
   “1 bộ nữa · tổng 3”. Chủ trang nhìn ô lớn thấy thiếu bộ.

   Luật mới: ô tiêu điểm nhận TOÀN BỘ bộ ra hôm nay; cột phải chỉ còn các thứ
   sau trong tuần. Số bộ hôm nay bao nhiêu thì ô lớn đựng bấy nhiêu.
   ========================================================================== */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const reg = JSON.parse(R('data/registry.json'));
const { page, dataFetch } = require('./mk');

const bad = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) bad.push(m); };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

/* “Hôm nay” của app là ngày VIỆT NAM (cz-app.js cộng +07:00) — test tính theo
   giờ VN để không flake theo khung giờ máy chạy test. */
const vnNow = () => new Date(Date.now() + 7 * 3600e3);
const WD = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const today = WD[(vnNow().getDay() + 6) % 7];
const nextDay = WD[((vnNow().getDay() + 6) % 7 + 1) % 7];

const S = reg.lib.slice(0, 4).map(b => b.slug);
/* 3 bộ cùng hôm nay + 1 bộ ngày mai */
const ITEMS = [
  { slug: S[0], days: today, detail: 'Ra chương 19' },
  { slug: S[1], days: today, detail: 'Ra chương 7' },
  { slug: S[2], days: today, detail: 'Ra chương 3' },
  { slug: S[3], days: nextDay, detail: '' }
];
const api = () => ({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, items: ITEMS, note: 'Lịch có thể đổi' }), text: () => Promise.resolve('') });
const baseFetch = dataFetch({ api: () => undefined });
const fetcher = (url, opt) => {
  if (String(url).indexOf('/data/registry.json') >= 0) {
    const reg2 = JSON.parse(JSON.stringify(reg));
    reg2.schedule = { items: ITEMS, note: 'Lịch có thể đổi' };
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reg2), text: () => Promise.resolve(JSON.stringify(reg2)) });
  }
  if (/^\/api\/schedule/.test(String(url))) return Promise.resolve(api());
  return baseFetch(url, opt);
};

(async () => {
  const p = page('index.html', { fetch: fetcher });
  await wait(1500);
  const doc = p.doc, $ = s => doc.querySelector(s);
  const sched = $('#sched');
  const text = () => ((sched && sched.textContent) || '').replace(/\s+/g, ' ');
  const errs = p.errors || [];

  ok(!!sched, 'A: khối lịch có trên trang chủ');
  const box = sched && sched.querySelector('.w3feat-multi');
  ok(!!box, 'A1: hôm nay có ≥2 bộ ⇒ khối tiêu điểm dạng nhiều bộ (.w3feat-multi)');
  const cards = [...(box ? box.querySelectorAll('.w3p') : [])];
  ok(cards.length === 3, 'A2: ô lớn đựng ĐỦ 3 bộ của hôm nay (thấy ' + cards.length + ')');
  ok(box && box.getAttribute('data-n') === '3', 'A2b: data-n ghi đúng số bộ hôm nay');
  const names = cards.map(a => ((a.querySelector('.w3p-n') || {}).textContent || '').trim());
  ok(names.every(n => n.length > 0), 'A3: thẻ nào cũng có tên bộ (' + names.join(' / ') + ')');
  ok(new Set(names).size === 3, 'A3b: 3 thẻ là 3 bộ khác nhau');
  const want = S.slice(0, 3).map(sl => (reg.lib.find(b => b.slug === sl) || {}).title || '');
  ok(want.every(t => !t || names.indexOf(t) >= 0),
    'A4: tên 3 bộ hôm nay đều nằm trong ô lớn (' + names.join(' / ') + ')');
  ok(cards.every(a => !!a.querySelector('.w3p-cv img')), 'A5: thẻ nào cũng có bìa');

  /* không còn nhãn “N bộ nữa · tổng M” — mọi bộ của hôm nay đã ở ô lớn */
  ok(!/bộ nữa/.test(text()), 'B1: không còn nhãn “… bộ nữa” (' + text().slice(0, 80) + ')');
  ok(!/tổng \d+/.test(text()), 'B1b: không còn “tổng N” ở cột phải');

  /* cột phải KHÔNG được lặp lại bộ của hôm nay */
  const listTitles = [...sched.querySelectorAll('.w3r .w3t b')].map(b => b.textContent.trim());
  const dup = names.filter(n => listTitles.indexOf(n) >= 0);
  ok(dup.length === 0, 'B2: bộ hôm nay không bị lặp lại ở cột phải (' + dup.join(', ') + ')');

  /* ngày mai vẫn hiện ở cột phải */
  const tomorrowTitle = (reg.lib.find(b => b.slug === S[3]) || {}).title || '';
  ok(listTitles.indexOf(tomorrowTitle) >= 0,
    'C1: bộ ra ngày mai vẫn nằm ở cột phải (' + listTitles.join(' / ') + ')');

  /* nhãn ngày trong ô lớn vẫn nói đúng số bộ */
  ok(new RegExp('hôm nay[^.]{0,16}3 bộ', 'i').test(text()),
    'D1: ô lớn nói rõ hôm nay có 3 bộ (' + text().slice(0, 120) + ')');

  ok(errs.length === 0, 'E: 0 lỗi JS (' + errs.slice(0, 2).join(' | ') + ')');

  console.log(JSON.stringify({ bai: 't_sched_all_today.js', kiemTra: checks, loi: bad.length, errors0: bad }, null, 1));
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e.stack || e); process.exit(1); });

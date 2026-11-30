/* ============================================================================
   Kiểm thử gỡ RSS & nút/popup Ủng hộ (MoMo)
   - Không còn <link rel="alternate" type="application/rss+xml"> ở trang chủ,
     trang truyện hay file OG tĩnh
   - Footer không còn link RSS, thay bằng nút Ủng hộ mở popup MoMo
   ========================================================================== */
const { page, dataFetch } = require('./mk');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const bad = [];
const ok = (cond, msg) => { if (!cond) bad.push(msg); };
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const out = {};
  /* ---------- trang chủ ---------- */
  const p = page('index.html', { fetch: dataFetch() });
  const { doc, errors } = p;
  await wait(900);
  out.errors0 = errors.slice(0, 5);
  ok(!doc.querySelector('link[rel="alternate"][type="application/rss+xml"]'),
    'index.html van con <link rel=alternate rss> trong <head>');
  ok(!doc.querySelector('#ftr a[href$="/feed.xml"]'),
    'footer van con link RSS → /feed.xml');
  const dl = doc.querySelector('#ftr #czDonateBtn');
  ok(dl && /ủng hộ/i.test(dl.textContent), 'footer thieu nut Ung ho (#czDonateBtn)');
  if (dl) {
    dl.click();
    const modal = doc.querySelector('#czDonateModal');
    ok(modal && modal.querySelector('.dn-btn'), 'bam nut Ung ho khong mo popup MoMo');
  }

  /* ---------- trang truyện ---------- */
  const RS = 'third-person';
  const r = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/' + RS + '/',
    fetch: dataFetch()
  });
  await wait(1300);
  const rdoc = r.doc;
  out.errors1 = r.errors.slice(0, 6);
  const alts = [...rdoc.querySelectorAll('link[rel="alternate"][type="application/rss+xml"]')];
  ok(alts.length === 0, 'trang truyen van con <link rel=alternate rss>');

  /* ---------- file OG tĩnh ---------- */
  try {
    const og = fs.readFileSync(path.join(ROOT, 'truyen', RS, 'index.html'), 'utf8');
    ok(!og.includes('/feed.xml'), 'file OG tinh van con /feed.xml');
    ok(!og.includes('application/rss+xml'), 'file OG tinh van con application/rss+xml');
  } catch (e) {
    ok(false, 'khong doc duoc file OG tinh: ' + e.message);
  }

  out.errors2 = bad;
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();

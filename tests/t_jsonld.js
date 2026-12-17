/* ============================================================================
   t_jsonld.js · JSON-LD cho trang chính (mục rà soát duyệt 15/12/2026)
   ----------------------------------------------------------------------------
   Trước đây CHỈ trang truyện inject JSON-LD bằng JS; trang chủ, tác giả,
   thể loại không có → Google không lấy được dữ liệu có cấu trúc ở ba cửa
   vào quan trọng nhất. Bài này khoá:
     · index.html        → @type WebSite (có url https)
     · tac-gia/index.html → @type CollectionPage
     · the-loai/index.html → @type CollectionPage
     · mọi khối phải parse được JSON thật, không chứa undefined/null.
   Chạy:  node tests/t_jsonld.js
   ========================================================================== */
const assert = require('node:assert/strict');
const { read } = require('./mk');

let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.error('✗ ' + m); } };

function check(file, type) {
  const html = read(file);
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]);
  ok(blocks.length >= 1, file + ': phải có <script type="application/ld+json">');
  const objs = [];
  for (const b of blocks) {
    try {
      const j = JSON.parse(b);
      (Array.isArray(j) ? j : [j]).forEach((o) => objs.push(o));
    } catch (e) {
      ok(false, file + ': JSON-LD không parse được — ' + e.message);
    }
  }
  const hit = objs.find((o) => o && o['@type'] === type);
  ok(!!hit, file + ': JSON-LD phải có @type ' + type + ' (thấy: '
    + objs.map((o) => o && o['@type']).join(',') + ')');
  if (hit) {
    assert.match(String(hit.url || ''), /^https:\/\/ssochuz\.pages\.dev\//,
      file + ': JSON-LD thiếu url https đúng trang');
    assert.match(String(hit.name || ''), /\S/, file + ': JSON-LD thiếu name');
  }
  ok(!/undefined|"null"/.test(JSON.stringify(objs)), file + ': JSON-LD không được chứa undefined/null');
}

check('index.html', 'WebSite');
check('tac-gia/index.html', 'CollectionPage');
check('the-loai/index.html', 'CollectionPage');

console.log(JSON.stringify({
  errors0: bad ? ['JSON-LD chưa đạt ' + bad + ' phép'] : [],
  checked: 'JSON-LD: WebSite ở trang chủ + CollectionPage ở /tac-gia/ và /the-loai/, parse được, có url https'
}, null, 1));
process.exit(bad ? 1 : 0);

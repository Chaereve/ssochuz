/* ============================================================================
   Kiểm thử PWA + đọc offline (kiểm tĩnh + jsdom nhẹ, vì jsdom không có SW thật)
   - KHÔNG còn tính năng "cài app": không nút #czInstall, không manifest
   - sw.js có CZ_SW_VER, precache khớp ?v= trong HTML, KHÔNG cache request ghi,
     ảnh giới hạn 200 mục, có SKIP_WAITING
   - bìa truyện KHÔNG BAO GIỜ mất vì service worker: bị CSP chặn tải hộ thì phải
     nhường cho trình duyệt (302), và _headers phải có luật CSP riêng cho /sw.js
   - trang chủ: thanh offline/cập nhật ẩn sẵn, offline hiện banner
   ========================================================================== */
const { page, dataFetch } = require('./mk');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const bad = [];
const ok = (cond, msg) => { if (!cond) bad.push(msg); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
/* đọc kích thước PNG (không cần thư viện ngoài) */
const pngSize = f => {
  const b = fs.readFileSync(path.join(ROOT, f));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

(async () => {
  const out = {};
  /* ---------- 04/12/2026: tính năng "cài app" đã bị gỡ khỏi sản phẩm ------------
     Chủ trang yêu cầu bỏ nút tải app về máy. Đã xoá nút #czInstall, mã
     beforeinstallprompt và manifest.webmanifest. Không được có lại một thẻ
     <link rel="manifest"> nào (trình duyệt sẽ lại hiện gợi ý cài), tệp manifest
     cũng không được precache trong sw.js. Đọc offline thì GIỮ NGUYÊN. */
  const PAGES_ALL = ['index.html', 'truyen.html', 'admin.html', 'tac-gia/index.html', '404.html'];
  PAGES_ALL.forEach(f => {
    ok(!read(f).includes('rel="manifest"'), f + ' van con the manifest — trinh duyet se lai goi y cai app');
  });
  ok(!fs.existsSync(path.join(ROOT, 'manifest.webmanifest')), 'manifest.webmanifest van con trong kho');
  ok(!/manifest\.webmanifest/.test(read('sw.js')), 'sw.js van precache manifest (da xoa tep ⇒ cai dat se loi)');
  ok(!/czInstall|beforeinstallprompt|paintInstall|installApp/.test(read('src/cz-app.js')), 'src/cz-app.js van con ma cai app');
  ok(!/czInstall/.test(read('cz-app.js')), 'ban build van con nut Cai app');

  /* ---------- sw.js ---------- */
  const sw = read('sw.js');
  ok(/var CZ_SW_VER = '[^']+'/.test(sw), 'sw.js thieu hang so CZ_SW_VER');
  ok(/req\.method !== 'GET'/.test(sw), 'sw.js phai chan request ghi truoc moi chien luoc cache');
  ok(!/cache\.put\(req, res\.clone\(\)\)/.test(sw.split("req.method !== 'GET'")[0] || ''), 'sw.js khong duoc cache truoc khi chan POST');
  ok(/SKIP_WAITING/.test(sw), 'sw.js thieu SKIP_WAITING cho nut Tai lai');
  ok(/IMG_MAX = 200/.test(sw), 'sw.js anh phai gioi han 200 muc');
  ok(/\/api\/registry/.test(sw) && /\/api\/book/.test(sw) && /\/api\/stats/.test(sw), 'sw.js phai cache API registry/book/stats');
  /* registry: bản MẠNG trước, không phải stale-while-revalidate. SWR trả bản cũ
     trước rồi mới cập nhật cho lần sau ⇒ mở trang ngay sau khi đăng chương vẫn
     thấy số liệu/NGÀY CẬP NHẬT của lần trước (lỗi “đăng hôm nay mà vẫn hiện
     ngày cũ”), và chỉ tự khỏi khi người đọc F5 lần nữa. */
  ok(/function netFirst\(/.test(sw), 'sw.js thieu netFirst() cho registry (ngày cập nhật không được trễ một lượt tải)');
  ok(/function isTinyFresh\(/.test(sw) && /isTinyFresh\(url\.pathname\) \? netFirst\(req, C_API\)\s*: freshFirst\(req, C_API\)/.test(sw),
    'sw.js phai tra registry bằng netFirst (bản mạng trước), các API khác dùng freshFirst');
  ok(/isTinyFresh[\s\S]{0,200}\/api\/registry/.test(sw), 'isTinyFresh phai bao gồm /api/registry và /data/registry.json');
  /* 24/11/2026 · mục lục/chương/lịch không còn stale-while-revalidate: SWR trả
     bản CŨ trước rồi mới cập nhật cho LẦN SAU ⇒ đăng xong chương mà mở trang
     truyện vẫn thấy danh sách cũ, phải refresh lần nữa (lỗi “cập nhật trễ”).
     freshFirst: bản trong kho còn tươi thì trả ngay, quá hạn thì đợi mạng một
     lúc rồi mới rơi về bản cũ (đỡ chậm) — và KHÔNG đợi nếu mất mạng. */
  ok(/function freshFirst\(/.test(sw), 'sw.js thieu freshFirst() cho muc luc/chuong/lich');
  ok(/function netAndStore\(/.test(sw), 'sw.js phai chép ban moi vao kho kem mốc giờ (netAndStore)');
  ok(/x-cz-cached-at/.test(sw), 'sw.js phai ghi mốc giờ vao ban luu de biet con tuoi khong');
  ok(/isTinyFresh\(url\.pathname\) \? netFirst/.test(sw), 'registry van phai la netFirst');
  /* ghi xong (admin Lưu/Xuất bản) phải báo các tab khác đọc lại — nếu không,
     tab trang chủ/truyện đang mở vẫn giữ nguyên dữ liệu cũ. */
  ok(/function notifyDataChanged\(/.test(sw) && /CZ_DATA_CHANGED/.test(sw),
    'sw.js phai bao cac tab khac khi du lieu vua doi (CZ_DATA_CHANGED)');
  ok(/req\.cache === 'no-store'[\s\S]{0,200}netAndStore\(req, C_API\)/.test(sw),
    'sw.js phai luu lai ban tra cho request no-store (de offline co ban dung)');
  /* precache phai khop ?v= trong HTML (chong lech version) */
  const PAGES = ['index.html', 'truyen.html', 'admin.html', 'tac-gia/index.html', '404.html'];
  const htmlVs = {};
  PAGES.forEach(f => {
    [...read(f).matchAll(/\/(cz(?:\.css|-app\.js|-home\.js|-story\.js|-config\.js|-auth\.js))\?v=([0-9a-z]+)/g)]
      .forEach(m => { htmlVs[m[1]] = m[2]; });
  });
  Object.keys(htmlVs).forEach(f => {
    ok(sw.includes('/' + f + '?v=' + htmlVs[f]), 'sw.js precache lech version ' + f + ' (HTML: ?v=' + htmlVs[f] + ')');
  });
  ['/', '/truyen/', '/ssochuz.png'].forEach(u => ok(sw.includes("'" + u), 'sw.js precache thieu ' + u));

  /* ---------- bìa truyện: SW không được làm mất bìa ---------- */
  const imgSec = sw.slice(sw.indexOf('function imgFirst'), sw.indexOf('function navFallback'));
  ok(imgSec.length > 0, 'sw.js thieu phan xu ly anh bia');
  ok(!/Response\.error\(\)/.test(imgSec), 'sw.js khong duoc tra anh loi cho bia (dung loi "F5 la mat bia")');
  ok(/status: 302/.test(sw), 'sw.js phai nhuong (302) cho trinh duyet tu tai bia khi bi chan');
  ok(/IMG_REMOTE_OK/.test(sw) && /IMG_HANDOFF/.test(sw), 'sw.js phai nho host/URL da nhuong de khong chan lai');
  ok(/navigator/.test(sw), 'sw.js phai phan biet CSP chan voi mat mang (navigator.onLine)');
  ok(/cspAllowsRemote/.test(sw) && /content-security-policy/i.test(sw), 'sw.js phai tu doc CSP cua chinh no truoc khi dung ra tai ho anh bia');

  /* ---------- _headers ---------- */
  const hd = read('_headers');
  ok(/\/sw\.js[\s\S]*?Cache-Control: no-cache/.test(hd), '_headers thieu no-cache cho /sw.js');
  ok(!/\/manifest\.webmanifest/.test(hd), '_headers van con luat cho manifest da xoa');
  /* sw.js chịu CSP của CHÍNH nó: thiếu luật riêng là SW bị chặn khi tải hộ ảnh bìa */
  const swRule = hd.slice(hd.indexOf('\n/sw.js') + 1);
  ok(/^\/sw\.js/.test(swRule), '_headers: khong tim thay khoi luat /sw.js');
  ok(/^\/sw\.js[\s\S]*?! Content-Security-Policy/.test(swRule), '_headers: /sw.js phai bo CSP chung (! Content-Security-Policy)');
  ok(/^\/sw\.js[\s\S]*?connect-src \*/.test(swRule), '_headers: CSP rieng cua /sw.js phai mo connect-src * (de SW tai ho anh bia host ngoai)');
  /* luật bỏ CSP phải nằm SAU luật đã đặt CSP — Cloudflare áp theo thứ tự trong tệp */
  ok(hd.indexOf('\n/sw.js') > hd.indexOf('\n/*\n'), '_headers: khoi /sw.js phai nam SAU khoi /* (bo CSP chung moi co tac dung)');
  /* trang và mọi tệp khác vẫn phải giữ CSP nghiêm như cũ */
  const allRule = hd.slice(hd.indexOf('\n/*\n') + 1);
  ok(/connect-src 'self' https:\/\/\*\.workers\.dev/.test(allRule), '_headers: luat /* phai giu CSP nghiêm cho trang');

  /* ---------- jsdom: nut cai app + thanh banner ---------- */
  const p = page('index.html', { fetch: dataFetch() });
  const { win, doc, errors } = p;
  await wait(900);
  out.errors0 = errors.slice(0, 5);
  ok(!doc.querySelector('#czInstall'), 'nut Cai app van con trong header — chu trang da yeu cau bo');
  ok(doc.querySelector('#czNet #czOffline') && doc.querySelector('#czNet #czUpdate'), 'thieu thanh banner offline/cap nhat');
  ok(doc.querySelector('#czOffline').hidden && doc.querySelector('#czUpdate').hidden, 'banner phai an san khi online');
  try {
    Object.defineProperty(win.navigator, 'onLine', { value: false, configurable: true });
    win.dispatchEvent(new win.Event('offline')); await wait(60);
    ok(!doc.querySelector('#czOffline').hidden && /Đang offline/.test(doc.querySelector('#czOffline').textContent),
      'offline phai hien banner “Đang offline — đọc bản đã lưu”');
    Object.defineProperty(win.navigator, 'onLine', { value: true, configurable: true });
    win.dispatchEvent(new win.Event('online')); await wait(60);
    ok(doc.querySelector('#czOffline').hidden, 'online lai thi banner phai an');
  } catch (e) { ok(false, 'khong gia lap duoc offline: ' + e.message); }
  /* đăng ký SW VẪN phải có (đọc offline giữ nguyên); hướng dẫn cài iOS thì đã gỡ */
  const built = read('cz-app.js');
  ok(!/Thêm vào Màn hình chính/.test(built), 'ban build van con huong dan Cai app iOS');
  ok(/serviceWorker.*register.*sw\.js|register.*\/sw\.js/.test(built), 'ban build chua dang ky /sw.js');

  out.errors1 = bad;
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();

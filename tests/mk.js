/* Nạp 1 trang HTML và nhúng các script ngoài (cz-config.js, cz-app.js, cz-home.js…)
   vào để jsdom chạy được. Trả về {dom, win, doc, errors} */
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = require('path').join(__dirname, '..');

function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
function inlineAll(html) {
  return html.replace(/<script src="\/([A-Za-z0-9_.\-]+)(?:\?[^"]*)?"><\/script>/g, (m, f) => {
    const p = path.join(ROOT, f);
    return fs.existsSync(p) ? '<script>' + fs.readFileSync(p, 'utf8') + '</script>' : m;
  });
}
function inline(html, files) {
  files.forEach(f => {
    const re = new RegExp('<script src="/' + f.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&') + '(?:\\?[^"]*)?"><\\/script>');
    const code = read(f);
    html = html.replace(re, () => '<script>' + code + '</script>');
  });
  return html;
}
/* setup(w): chạy TRƯỚC khi script của trang chạy — dùng để giả lập phiên đăng nhập
   (localStorage) hoặc cấu hình (window.CZ_*) mà không phải sửa mã nguồn. */
/* preload: tệp nạp ĐỘNG lúc chạy (thẻ <script> chèn bằng JS) — jsdom không tự tải,
   nên mặc định nhúng sẵn vào trang. admin.html: trình soạn thảo chương tách thành
   admin-editor.js (tải khi mở khung soạn) ⇒ nhúng sẵn để các bài admin cũ chạy như
   trước. Bài kiểm việc tải thật (t_admin_editor_lazy.js) truyền preload: [] kèm
   resources: một jsdom ResourceLoader phục vụ tệp từ repo. */
const PRELOAD = { 'admin.html': ['admin-editor.js'] };
/* Vòng 10: admin.html ở thư mục gốc là GIAO DIỆN MỚI (sinh từ mockup, nạp
   admin-real.js). Các bài kiểm của admin CŨ (Preact + TipTap, admin.js) vẫn cần
   cái shell cũ để nạp bundle — shell đó được giữ ở ĐÂY, dưới dạng fixture test,
   KHÔNG phải một route hay một trang quản trị thứ hai. Bài kiểm giao diện mới là
   tests/t_admin_real.js (mở đúng admin.html, không dùng fixture). */
const LEGACY_SHELL = 'tests/fixtures/admin-legacy.html';
function page(file, { url = 'https://ssochuz.pages.dev/', fetch, config = {}, files = ['cz-config.js', 'cz-app.js'], setup = null, css = false, preload = PRELOAD[file] || [], resources = undefined, legacyAdmin = true } = {}) {
  let html = read(file === 'admin.html' && legacyAdmin ? LEGACY_SHELL : file);
  if (preload.length) {
    const pre = preload.map((f) => '<script>' + read(f) + '</script>').join('');
    html = html.replace('</head>', () => pre + '</head>');
  }
  html = inline(html, files);
  html = inlineAll(html);
  /* css: true → nhúng luôn cz.css vào trang để jsdom tính được getComputedStyle.
     Cần cho các bài kiểm tra "ẩn/hiện": luật [hidden] của trình duyệt là kiểu
     user-agent nên bị `display:` của class đè — đúng cái bẫy đã làm khối "hãy
     đăng nhập" hiện sai trên My Space. */
  if (css) {
    html = html.replace(/<link rel="stylesheet" href="\/(cz\.css)(?:\?[^"]*)?">/g, () => '<style>' + read('cz.css') + '</style>');
    /* cz-reader.css (tách khỏi cz.css ngày 2026-11-26) chỉ trang truyện nạp.
       Phải nhúng SAU cz.css để giữ đúng thứ tự tầng như trang thật: luật trang
       đọc thắng luật cùng specificity nằm trong cz.css. Trang nào không có link
       này thì replace không khớp — không ảnh hưởng. */
    html = html.replace(/<link rel="stylesheet" href="\/(cz-reader\.css)(?:\?[^"]*)?">/g,
      () => (fs.existsSync(path.join(ROOT, 'cz-reader.css')) ? '<style>' + read('cz-reader.css') + '</style>' : ''));
    html = html.replace(/<link rel="stylesheet" href="\/(cz-space\.css)(?:\?[^"]*)?">/g,
      () => (fs.existsSync(path.join(ROOT, 'cz-space.css')) ? '<style>' + read('cz-space.css') + '</style>' : ''));
  }
  if (config.CZ_API !== undefined) {
    html = html.replace(/window\.CZ_API\s*=\s*(window\.CZ_API\s*\|\|\s*)?'[^']*';/,
      "window.CZ_API=" + JSON.stringify(config.CZ_API) + ";");
  }
  if (config.CZ_COMMUNITY_API !== undefined) {
    html = html.replace(/window\.CZ_COMMUNITY_API\s*=\s*'[^']*';/,
      "window.CZ_COMMUNITY_API=" + JSON.stringify(config.CZ_COMMUNITY_API) + ";");
  }
  /* Keep legacy DOM tests deterministic; Firebase-specific tests opt in explicitly. */
  const provider = config.CZ_AUTH_PROVIDER || 'supabase';
  html = html.replace(/window\.CZ_AUTH_PROVIDER\s*=\s*'[^']*';/,
    "window.CZ_AUTH_PROVIDER=" + JSON.stringify(provider) + ";");
  if (config.CZ_STATS_DIRECT !== undefined) {
    html = html.replace(/window\.CZ_STATS_DIRECT\s*=\s*(true|false);/,
      "window.CZ_STATS_DIRECT=" + (config.CZ_STATS_DIRECT ? 'true' : 'false') + ";");
  }
  const errors = [];
  /* jsdom không cài đặt việc chuyển trang thật (location.href = …) — đó là giới hạn của
     môi trường chạy thử, không phải lỗi của web, nên không tính vào errors */
  const vc = new VirtualConsole();
  /* jsdom giấu lỗi xảy ra BÊN TRONG listener (không thoát ra ngoài như trình
     duyệt thật). Khi cần soi, chạy bài kiểm với MK_DEBUG=1 để in chúng ra. */
  vc.on('jsdomError', (e) => {
    if (process.env.MK_DEBUG) {
      const d = (e && e.detail) || e || {};
      errors.push('jsdom: ' + ((d.error && d.error.stack) || d.stack || d.message || String(e)));
    }
  });
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc, resources,
    beforeParse(w) {
      w.addEventListener('error', e => errors.push('win: ' + ((e.error && e.error.stack) || e.message)));
      w.console.error = (...a) => errors.push('cerr: ' + a.join(' '));
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
      w.Element.prototype.scrollIntoView = function () {};
      w.scrollTo = () => {};
      if (w.Range && w.Range.prototype) {
        w.Range.prototype.getClientRects = w.Range.prototype.getClientRects || (() => []);
        w.Range.prototype.getBoundingClientRect = w.Range.prototype.getBoundingClientRect || (() => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }));
      }
      w.IntersectionObserver = w.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
      w.ResizeObserver = w.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
      /* 25/12/2026: cz-config.js đã gỡ URL/khoá Supabase (nghỉ hưu) nhưng các
         bài DOM cũ vẫn chạy provider 'supabase' (xem trên). Tiêm cặp giả ở đây
         để giữ nguyên môi trường xác định như trước: sbReady()=true nên
         cz-auth chờ registry mới chốt phiên (t_skeleton đo đúng khoảng
         "chưa quyết định"), và không phiên trong máy thì vẫn KHÔNG tải SDK
         (t_auth_lazy_supabase). setup(w) chạy SAU nên bài nào tự đặt vẫn thắng. */
      if (provider === 'supabase' && w.CZ_SUPABASE_URL === undefined) {
        w.CZ_SUPABASE_URL = 'https://gia-lap.supabase.co';
        w.CZ_SUPABASE_ANON_KEY = 'anon-gia-lap';
      }
      if (fetch) w.fetch = fetch;
      if (setup) setup(w);
    }
  });
  return { dom, win: dom.window, doc: dom.window.document, errors };
}

/* fetch giả: phục vụ /data/*.json thật, tuỳ chọn thêm /api/* */
/* slides: N → nếu registry chưa có slides (hero rơi nhánh fallback) thì TRỒNG N slug
   của N bộ có chương, mới nhất trước, để bài kiểm mô tả hero ĐÃ CẤU HÌNH. Từ
   01/12/2026 fallback chỉ còn 1 bộ (xem CZ.slides) nên bài cũ muốn 8 slide phải
   trồng sẵn — gọi dataFetch({ slides: 8 }). */
function plantSlides(reg, n) {
  if (!n || (Array.isArray(reg.slides) && reg.slides.length)) return reg;
  var lib = (reg.lib || []).filter(function (x) { return parseInt(x.chapters, 10) > 0; })
    .sort(function (a, b) { return String(b.updated || '').localeCompare(String(a.updated || '')); });
  reg.slides = lib.slice(0, n).map(function (x) { return x.slug; });
  return reg;
}
/* noSlides: bỏ khối `slides` + settings.slides của registry TĨNH. Cần cho phép kiểm
   "hero khi CHƯA cấu hình slide": dữ liệu thật nay đã có slides (chủ trang chọn
   trong CMS) nên đọc thẳng data/registry.json là kiểm nhầm ca đã cấu hình.
   06/12/2026 — thêm sau khi t_home đỏ vì đúng lý do này. */
/* stripGenres: 10/12/2026 — KV đã phân loại 56/80 bộ, nên nhánh “thư viện CHƯA có
   thể loại nào” (nút Thể loại phải ẩn, thẻ chỉ in năm) không còn dựng được từ
   registry thật. Bài kiểm nào muốn khoá nhánh đó thì xoá thể loại tại nguồn, thay
   vì trông chờ dữ liệu sống — trông chờ dữ liệu sống là tự làm bài mình đỏ khi
   chủ trang nhập thể loại. */
function dataFetch({ api = null, apiBase = 'https://cms.test', stats = null, log = null, slides = 0, noSlides = false, stripGenres = false } = {}) {
  return (url, opt = {}) => {
    url = String(url); opt = opt || {};
    if (log) log.push((opt.method || 'GET') + ' ' + url);
    const ret = (b, ok, st) => Promise.resolve({
      ok: ok !== false, status: st || 200,
      json: () => Promise.resolve(b), text: () => Promise.resolve(typeof b === 'string' ? b : JSON.stringify(b))
    });
    try {
      if (url.includes('firestore.googleapis.com')) {
        return stats ? ret(JSON.parse(fs.readFileSync(stats, 'utf8'))) : ret({ error: { code: 403 } }, false, 403);
      }
      if (url.includes(apiBase)) {
        const m = url.replace(apiBase, '').split('?')[0];
        if (api) { const r = api(m, opt); if (r !== undefined) return r; }
        return ret({ ok: false, error: 'chưa cấu hình api trong test' }, false, 404);
      }
      if (url.startsWith('/data/registry.json')) {
        const r0 = JSON.parse(read('data/registry.json'));
        if (stripGenres) (r0.lib || []).forEach((n) => { delete n.genre; });
        if (noSlides) { delete r0.slides; if (r0.settings) delete r0.settings.slides; }
        return ret(noSlides ? r0 : plantSlides(r0, slides));
      }
      const m2 = url.match(/\/data\/book\/([\w.\-]+)\.json/);
      if (m2) {
        const p = path.join(ROOT, 'data/book', decodeURIComponent(m2[1]) + '.json');
        if (fs.existsSync(p)) return ret(JSON.parse(fs.readFileSync(p, 'utf8')));
        return ret({ ok: false }, false, 404);
      }
      return ret({}, false, 404);
    } catch (e) { return ret({ err: String(e) }, false, 500); }
  };
}
module.exports = { page, dataFetch, read, ROOT, LEGACY_SHELL };

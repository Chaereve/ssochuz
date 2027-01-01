/* ============================================================================
   ssochuz · lõi dùng chung cho MỌI trang (chủ / truyện / đọc / quản trị)
   ----------------------------------------------------------------------------
   Gồm 4 phần, không phụ thuộc thư viện ngoài:
     1. DỮ LIỆU   : Worker KV → cache máy → /data/*.json ; số liệu xếp hạng cũng từ KV
     2. GHI NHỚ   : tiến độ đọc, tủ truyện, thích, đánh dấu, cài đặt đọc, sáng/tối
     3. GIAO DIỆN : bộ icon, thẻ truyện, đầu trang/chân trang, tìm kiếm nổi,
                    toast, hộp thoại, hiệu ứng cuộn
     4. TIỆN ÍCH  : esc, định dạng ngày/số, đường dẫn truyện/đọc
   Mọi trang chỉ cần nạp 2 file:  cz-config.js  →  cz-app.js
   ========================================================================== */
import { parseChapterTitle, nextMainChapterNo, chapterIsEmpty, chapterHasMedia, chapterShortLabel } from './shared/chapters.js';
import { mirrorPath, MIRROR_DIR } from './shared/cover-mirror.js';
import COVER_MANIFEST from './shared/covers-manifest.json';
var COVER_KEYS = (COVER_MANIFEST && COVER_MANIFEST.keys) || [];

(function (w, d) {
  'use strict';

  /* ======================= ĐỔI TÊN chuseoz → ssochuz ====================
     Khoá localStorage cũ (chuseoz-*) được CHUYỂN SANG đầu ssochuz- một lần,
     giữ nguyên tiến độ đọc, tủ truyện, lượt thích, cài đặt… của người dùng. */
  try {
    var _OLDP = 'chuseoz-', _NEWP = 'ssochuz-', _ks = [], _i = 0;
    for (_i = 0; _i < localStorage.length; _i++) {
      var _k0 = localStorage.key(_i);
      if (_k0 && _k0.indexOf(_OLDP) === 0) _ks.push(_k0);
    }
    _ks.forEach(function (k0) {
      var k1 = _NEWP + k0.slice(_OLDP.length);
      try {
        if (localStorage.getItem(k1) == null) localStorage.setItem(k1, localStorage.getItem(k0));
        localStorage.removeItem(k0);
      } catch (e) {}
    });
  } catch (e) {}

  /* ======================= 0. CẤU HÌNH ================================= */
  /* ---- NHÃN PHÍM BỔ TRỢ ĐÚNG THEO HỆ ĐIỀU HÀNH ---------------------------
     Trước đây nhãn phím tắt tìm kiếm hard-code “⌘K” trên MỌI máy. Độc giả của
     web phần lớn dùng Windows/Android, nơi phím đó là Ctrl và ký hiệu ⌘ không
     tồn tại trên bàn phím của họ — gợi ý vì thế thành chữ trang trí, đúng cái
     mà nguyên tắc #6 của Nielsen (“recognition rather than recall”) muốn tránh,
     và lệch cả SC 3.3.2 của WCAG (nhãn/hướng dẫn phải mô tả đúng điều khiển).
     GitHub, Linear và VS Code đều dò nền tảng rồi mới vẽ nhãn; làm y vậy.
     `navigator.platform` đã bị loại bỏ nhưng vẫn là cách gọn nhất để tách macOS
     thật khỏi iPadOS giả UA desktop, nên ghép thêm userAgent làm lưới dự phòng.
     IS_MAC/MODKEY export qua CZ để trang tĩnh và các tệp cz-*.js khác dùng
     chung MỘT nguồn, không nơi nào tự đoán lại. */
  var IS_MAC = /Mac|iPhone|iPad|iPod|iOS/.test(
    (w.navigator && (w.navigator.platform || w.navigator.userAgent)) || '');
  var MODKEY = IS_MAC ? '\u2318' : 'Ctrl';           /* ⌘ hoặc Ctrl */
  var MODK = MODKEY + (IS_MAC ? '' : ' ') + 'K';      /* “⌘K” hoặc “Ctrl K” */

  function normalizeApi(u) {
    u = String(u == null ? '' : u).trim().replace(/\/+$/, '');
    if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;   /* dán thiếu https:// vẫn chạy */
    return u;
  }
  var API = normalizeApi(w.CZ_API);
  var FB_PROJECT = w.CZ_FIREBASE_PROJECT || 'chuseoz-library';
  var TTL_REG = 6 * 3600 * 1000;    /* registry: 6 giờ khi không nối Worker */
  var TTL_STATS = 10 * 60 * 1000;   /* số liệu: 10 phút */

  /* ======================= 1. DỮ LIỆU ================================== */
  var memo = { reg: null, src: '', books: {}, stats: null, sched: null };
  /* Lệnh registry() đang bay — không gộp thì trang dựng khung và cz-auth (đọc
     cấu hình đăng nhập từ KV lúc boot) bắn HAI request /api/registry mỗi lần mở
     trang: t_fallback N13 + t_chapter_light (≤6 request) đỏ cùng lúc. */
  var regFlight = null;
  /* Worker lỗi/chặn một lần trong phiên ⇒ các lần sau đi thẳng vào /data (khỏi chờ 9 giây mỗi trang) */
  var apiDown = false;
  /* N13 — phao cứu sinh: nhớ việc đã rớt về dữ liệu tĩnh để 10 phút sau không đập cửa
     Worker khi nó đang chết (tiết kiệm request). Từng cặp key phải khớp với docs. */
  var LS_FALLBACK = 'ssochuz-fallback';
  function markFallback() {
    try { localStorage.setItem(LS_FALLBACK, String(Date.now() + 10 * 60 * 1000)); } catch (e) {}
    apiDown = true;
  }
  function clearFallback() {
    try { localStorage.removeItem(LS_FALLBACK); } catch (e) {}
    apiDown = false;
  }
  function apiBanned() {
    try {
      var t = parseInt(localStorage.getItem(LS_FALLBACK) || '0', 10);
      if (t && Date.now() < t) return true;
      if (t) localStorage.removeItem(LS_FALLBACK);
    } catch (e) {}
    return false;
  }
  function useApi() { return !!API && !apiDown && !apiBanned(); }

  function jget(url, ms) {
    var opt = {}, ctl = null, to = null;
    if (w.AbortController && ms !== -1) { ctl = new w.AbortController(); opt.signal = ctl.signal; to = setTimeout(function () { ctl.abort(); }, ms || 9000); }
    return fetch(url, opt).then(function (r) {
      if (to) clearTimeout(to);
      if (!r || !r.ok) return null;
      return r.json().catch(function () { return null; });
    }).catch(function () { if (to) clearTimeout(to); return null; });
  }
  /* N13: gọi API một lần, lỗi thì thử lại ĐÚNG 1 lần nữa rồi mới chịu rớt tĩnh.
     Áp dụng cho GET (registry/book/stats) — POST không lặp lại tránh ghi trùng KV. */
  function jgetApi(url, ms) {
    return jget(url, ms).then(function (r) {
      if (r != null) return r;
      return jget(url, ms);
    });
  }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function lsGet(k, ttl) {
    try {
      var raw = localStorage.getItem(k); if (!raw) return null;
      var o = JSON.parse(raw);
      if (ttl && o && o.t && Date.now() - o.t > ttl) return null;
      return o && o.v;
    } catch (e) { return null; }
  }
  function revNum(r) { return r && r.rev ? String(r.rev).replace(/[^0-9]/g, '') : '0'; }
  function newer(a, b) { if (!a) return b; if (!b) return a; return revNum(a) >= revNum(b) ? a : b; }

  /* -- thư viện: ưu tiên KV → cache → file tĩnh -------------------------
     Chỉ nhận bản KV CÓ SÁCH; bản rỗng rớt về tĩnh/cache và không bao giờ ghi đè
     cache tốt (KV trống từng làm trang tác giả/couple báo lỗi). */
  function hasLib(r) { return !!(r && Array.isArray(r.lib) && r.lib.length); }
    /* Ba “kho” khiến lỗi rỗng dính cứng: memo.reg, localStorage `ssochuz-reg` +
     cờ cấm Worker 10 phút (`ssochuz-fallback`), và cache stale-while-revalidate
     của service worker. purgeRegistry() dọn cả ba; registry(true) đọc lại từ đầu. */
  function setReg(reg, src) {
    memo.reg = reg; memo.src = src; w.CZ_SRC = src;
    libCache = null;
  }
  /* VÁ (23/09, lượt 2) — ba “kho” khiến lỗi rỗng DÍNH CỨNG trên máy người đọc,
     bản vá trước chưa dọn kho nào:
       1) `memo.reg` nhớ luôn bản rỗng ⇒ trong cùng một phiên, gọi lại bao nhiêu
          lần cũng ra bản rỗng;
       2) `ssochuz-reg` trong localStorage + cờ cấm Worker 10 phút
          (`ssochuz-fallback`) do bản cũ ghi lại;
       3) service worker phục vụ /api/registry theo kiểu stale-while-revalidate
          ⇒ bản {lib: []} cũ được trả về ngay, và CÒN NẰM TRONG CACHE.
     purgeRegistry() dọn cả ba; registry(true) đọc lại từ đầu, bỏ qua memo,
     bỏ qua cache localStorage và bỏ qua luôn cờ cấm Worker. */
  function purgeRegistry() {
    try { localStorage.removeItem('ssochuz-reg'); } catch (e) {}
    clearFallback();
    var gone = function (u) {
      u = String(u || '');
      return u.indexOf('/api/registry') !== -1 || u.indexOf('/data/registry.json') !== -1;
    };
    var p = Promise.resolve();
    try {
      if (w.caches && w.caches.keys) {
        p = w.caches.keys().then(function (names) {
          return Promise.all(names.map(function (n) {
            return w.caches.open(n).then(function (c) {
              return c.keys().then(function (ks) {
                return Promise.all(ks.filter(function (k) { return gone(k && k.url); })
                  .map(function (k) { return c.delete(k); }));
              });
            }).catch(function () {});
          }));
        }).catch(function () {});
      }
    } catch (e) {}
    return p.then(function () { memo.reg = null; libCache = null; return true; });
  }
  /* -- dữ liệu vừa đổi ở MỘT TAB KHÁC (admin bấm Lưu / Xuất bản) -----------
     Service worker sau khi ghi thành công sẽ báo mọi tab của web (xem
     notifyDataChanged trong sw.js). Trang nhận được thì dọn memo + báo cho
     phần đang vẽ tự đọc lại phần của mình. Thiếu bước này thì đăng xong
     chương vẫn phải refresh tay tab kia mới thấy (lỗi “cập nhật trễ” 24/11). */
  var dataChangedFns = [];
  function onDataChanged(fn) { if (typeof fn === 'function') dataChangedFns.push(fn); return fn; }
  function emitDataChanged(path) {
    memo.reg = null; memo.sched = null;
    memo.tocs = {}; lightChaps = {}; memo.books = {};
    dataChangedFns.forEach(function (f) { try { f(path); } catch (e) {} });
    try { w.dispatchEvent(new CustomEvent('cz:data-changed', { detail: { path: String(path || '') } })); }
    catch (e) {}
  }
  function watchDataChanged() {
    try {
      if (!navigator.serviceWorker) return;
      navigator.serviceWorker.addEventListener('message', function (e) {
        var dd = e && e.data;
        if (dd && dd.type === 'CZ_DATA_CHANGED') emitDataChanged(dd.path);
      });
    } catch (e) {}
  }
  function registry(force) {
    /* force = “đọc lại từ đầu”: bỏ qua memo, bỏ qua cả localStorage (xem chú
       thích đầu tệp). Bản cũ vẫn trả memo khi memo có sách, nên nút “Thử lại”
       chỉ đúng nhờ purgeRegistry() dọn memo trước — gọi CZ.registry(true) trực
       tiếp thì không có tác dụng gì. Giờ force là force. */
    if (!force && memo.reg) return Promise.resolve({ reg: memo.reg, src: memo.src });
    if (!force && regFlight) return regFlight;
    var cached = force ? null : lsGet('ssochuz-reg', TTL_REG);
    /* force cũng dỡ cờ cấm Worker 10 phút — người đọc đã bấm “Thử lại” nghĩa là
       muốn thử thật, không phải để web lặng lẽ quay về bản tĩnh cũ. */
    var useApiNow = force ? !!API : useApi();
    /* URL ổn định (không ?_=…) để trúng cache biên của Worker — dữ liệu vẫn mới
       nhờ hạn dùng 60 giây + Worker tự xoá cache mỗi lần ghi. */
    var p = useApiNow ? jgetApi(API + '/api/registry', 9000) : Promise.resolve(null);
    var run = p.then(function (api) {
      if (hasLib(api)) {
        clearFallback();
        setReg(api, 'kv');
        paintNotif();   /* số chương từ KV về là chuông cập nhật */
        lsSet('ssochuz-reg', { t: Date.now(), v: api });
        paintFallback();
        return { reg: api, src: 'kv' };
      }
      /* Worker trả mảng rỗng (KV trống) KHÔNG tính là “trượt” để cấm 10 phút —
         lần mở trang sau thử lại ngay, KV vừa khôi phục là thấy liền. Chỉ cấm
         khi Worker không trả lời / trả rác. */
      if (useApiNow && !force && !(api && Array.isArray(api.lib))) markFallback();    /* N13: nhớ 10 phút khỏi đập cửa Worker */
      return jget('/data/registry.json?_=' + Date.now(), 9000).then(function (stat) {
        var reg;
        if (hasLib(stat) && !hasLib(cached)) reg = stat;
        else if (hasLib(cached) && !hasLib(stat)) reg = cached;
        else reg = newer(stat, cached) || { lib: [] };
        if (hasLib(reg)) lsSet('ssochuz-reg', { t: Date.now(), v: reg });
        setReg(reg, 'static');
        paintNotif();
        paintFallback();
        return { reg: reg, src: 'static' };
      });
    });
    /* CZ.registry(true) là “đọc lại từ đầu” nên không gộp. Xong (kể cả lỗi)
       là nhả ô. */
    if (!force) {
      regFlight = run;
      run.catch(function () {}).then(function () { if (regFlight === run) regFlight = null; });
    }
    return run;
  }
  /* -- token mở truyện khóa mật mã (bản 1.10.0; 1.23.0 thêm "ghi nhớ thiết bị") --
     Worker trả token 6 giờ khi nhập đúng mật mã (POST /api/lock). Cất vào
     sessionStorage (không phải localStorage): đóng tab là mất — khóa truyện
     vẫn là khóa, không để mật mã "ở lại máy" qua nhiều phiên như đăng nhập.
     1.23.0: độc giả TỰ tick "Ghi nhớ trên thiết bị này" thì Worker cấp token
     30 ngày, lưu thêm ở localStorage (khoá cùng tên) — lần sau mở tab mới không
     phải nhập lại. Token phiên luôn được ưu tiên (mới hơn); không tick thì
     bản ghi nhớ cũ trên máy bị xoá (lựa chọn sau cùng thắng). */
  var LOCK_PFX = 'ssochuz-lock-';
  function readLockStore(store, slug) {
    try {
      var v = JSON.parse(store.getItem(LOCK_PFX + slug) || 'null');
      if (v && v.token && v.exp * 1000 > Date.now()) return v;
    } catch (e) {}
    return null;
  }
  function lockToken(slug) {
    var v = readLockStore(sessionStorage, slug) || readLockStore(localStorage, slug);
    return v ? v.token : '';
  }
  function setLockToken(slug, token, exp, remember) {
    var v = JSON.stringify({ token: String(token || ''), exp: Number(exp) || 0 });
    try { sessionStorage.setItem(LOCK_PFX + slug, v); } catch (e) {}
    try {
      if (remember) localStorage.setItem(LOCK_PFX + slug, v);
      else localStorage.removeItem(LOCK_PFX + slug);
    } catch (e) {}
  }
  function clearLockToken(slug) {
    try { sessionStorage.removeItem(LOCK_PFX + slug); } catch (e) {}
    try { localStorage.removeItem(LOCK_PFX + slug); } catch (e) {}
  }
  /* bỏ nhớ bộ đang mở — dùng sau khi mở khóa thành công để tải lại từ API */
  function forgetBook(slug) {
    try { delete memo.books[slug]; } catch (e) {}
  }
  /* -- một bộ: chương + nội dung ---------------------------------------- */
  function book(slug) {
    slug = String(slug || '');
    if (!slug) return Promise.resolve(null);
    if (slug.indexOf('private-') === 0) return Promise.resolve({ locked: true });
    if (memo.books[slug]) return memo.books[slug];
    var entry = findLib(slug);
    var tok = lockToken(slug);
    /* Bộ khóa mật mã mà chưa mở khóa: KHÔNG gọi API, KHÔNG rớt về file tĩnh
       (data/book/*.json có đủ chương — rớt là lộ nội dung). Trả về vỏ để
       trang truyện vẽ chốt nhập mật mã. */
    if (entry && entry.locked && !tok) {
      memo.books[slug] = Promise.resolve({ locked: true, chapters: [] });
      return memo.books[slug];
    }
    var url = API + '/api/book/' + encodeURIComponent(slug) + (tok ? '?token=' + encodeURIComponent(tok) : '');
    var p = (useApi() ? jgetApi(url, 15000) : Promise.resolve(null))
      .then(function (b) {
        /* Worker trả vỏ {locked:true, chapters:[]} = token hết hạn/sai —
           KHÔNG được rớt về file tĩnh, phải về chốt nhập mật mã */
        if (b && b.locked) { clearFallback(); return b; }
        /* Worker có book hợp lệ (mảng chapters, KỂ CẢ 0 chương — bộ tác giả mới
           tạo chưa đăng chương) thì dùng luôn: đừng rớt về file tĩnh, vì file
           tĩnh /data/book/<slug>.json không tồn tại cho bộ mới → trang truyện
           báo lỗi oan “chưa tải được nội dung”. Chỉ rớt tĩnh khi Worker THẬT
           SỰ không trả được (mất mạng, lỗi 5xx, chưa nối). */
        if (b && Array.isArray(b.chapters)) { clearFallback(); return b; }
        /* N13: chương lấy không được từ Worker → rớt về file tĩnh vẫn đọc được */
        return jget('/data/book/' + encodeURIComponent(slug) + '.json', 20000);
      })
      .then(function (b) {
        memo.books[slug] = b || null;
        if (b && b.chapters && b.chapters.length) reconcileCount(slug, b.chapters.length);
        return b || null;
      })
      .catch(function () { memo.books[slug] = null; return null; });
    memo.books[slug] = p;
    return p;
  }
    /* -- ĐỌC NHẸ: mục lục + đúng 1 chương -----------------------------------
     toc(slug) → đầu sách + tên chương; chapter(slug, n) → đúng 1 chương theo vị
     trí đang hiện (thay vì tải cả bộ như `book(slug)`). Worker cũ hoặc mất mạng
     thì hai hàm trả null/`ok:false` → tự rớt về đường cũ. Không thử lại ở đây,
     không nhớ kết quả vào localStorage (chương sửa xong phải thấy ngay). */
  function lightFetch(url, ms, fresh, auth) {
    var opt = {}, ctl = null, to = null;
    /* fresh: bỏ qua cache trình duyệt; service worker cũng nhường request
       `no-store` đi thẳng mạng (xem sw.js) ⇒ luôn là bản mới nhất trên KV. */
    if (fresh) opt.cache = 'no-store';
    /* auth (26/12/2026): gắn Bearer khi hỏi lại chương khoá — và khi đó LUÔN
       no-store: bản mở nhờ gói Hội viên không được nằm lại cache nào cả. */
    if (auth) { opt.headers = { authorization: 'Bearer ' + auth }; opt.cache = 'no-store'; }
    if (w.AbortController && ms !== -1) { ctl = new w.AbortController(); opt.signal = ctl.signal; to = setTimeout(function () { ctl.abort(); }, ms || 12000); }
    return fetch(url, opt).then(function (r) {
      if (to) clearTimeout(to);
      if (!r) return null;
      return r.json().catch(function () { return null; }).then(function (body) {
        return { status: r.status, ok: !!r.ok, body: body || null };
      });
    }).catch(function () { if (to) clearTimeout(to); return null; });
  }
  var lightChaps = {};        /* slug#n → promise, chỉ sống trong phiên */
  /* đổi phiên đăng nhập là đổi quyền xem chương khoá → quên hết bản nhớ,
     lần hỏi sau sẽ đi đúng đường (có/không Bearer) theo phiên mới */
  try { w.addEventListener('cz:auth', function () { lightChaps = {}; }); } catch (e) {}
  function lightURL(slug, tail) {
    var tok = lockToken(slug);
    return API + '/api/book/' + encodeURIComponent(slug) + tail + (tok ? (tail.indexOf('?') >= 0 ? '&' : '?') + 'token=' + encodeURIComponent(tok) : '');
  }
  function toc(slug) {
    slug = String(slug || '');
    if (!slug || slug.indexOf('private-') === 0 || !useApi()) return Promise.resolve(null);
    var m = memo.tocs || (memo.tocs = {});
    if (m[slug]) return m[slug];
    var url = lightURL(slug, '/toc');
    /* Lần đầu hỏi MẠNG, không dùng bản lưu: mục lục là thứ đổi ngay khi chủ
       trang vừa đăng chương, mà bản lưu (trình duyệt + service worker) trả về
       bản cũ trước rồi mới đi lấy bản mới cho LẦN SAU ⇒ đăng xong mở trang vẫn
       thấy danh sách cũ, phải refresh lần nữa (lỗi “cập nhật trễ” 24/11).
       `cache:'no-store'` còn là tín hiệu cho service worker nhường request đi
       thẳng mạng — nên bản sửa này có hiệu lực cả với sw.js cũ trên máy người
       đọc. Lấy không được (mất mạng) thì mới dùng đường thường để trúng bản
       lưu offline. */
    var p = lightFetch(url, 5000, true).then(function (r) {
        return r ? r : lightFetch(url, 10000);
      }).then(function (r) {
        if (!r || !r.body || !r.body.ok || !Array.isArray(r.body.chapters)) { delete m[slug]; return null; }
        return r.body;
      });
    m[slug] = p;
    return p;
  }
  /* bỏ nhớ mục lục của một bộ — gọi trước khi cần đọc lại cho chắc (quay lại
     tab, hoặc dữ liệu vừa đổi ở tab khác). */
  function forgetToc(slug) { try { if (memo.tocs) delete memo.tocs[String(slug || '')]; } catch (e) {} }
  function chapter(slug, n) {
    slug = String(slug || '');
    n = parseInt(n, 10) || 0;
    if (!slug || !(n >= 1) || slug.indexOf('private-') === 0 || !useApi()) return Promise.resolve(null);
    var k = slug + '#' + n;
    if (lightChaps[k]) return lightChaps[k];
    var p = lightFetch(lightURL(slug, '/chapter/' + n)).then(function (r) {
      if (!r || !r.ok || !r.body || !r.body.chapter) { delete lightChaps[k]; return null; }
      /* 26/12/2026 — lỗi "đã mua gói, huy hiệu sáng mà trang đọc vẫn đòi VIP":
         đường đọc thường cố ý KHÔNG gắn token (để chương tự do của khách trúng
         cache biên), nên Worker không biết ai đang hỏi và luôn trả bản xem
         thử. Gặp locked mà đang đăng nhập thì hỏi lại MỘT lần kèm Bearer:
         người có gói nhận bản trọn (private,no-store), người chưa có giữ
         nguyên bản xem thử — không tốn thêm request cho chương tự do. */
      if (r.body.locked && authToken()) {
        return lightFetch(lightURL(slug, '/chapter/' + n), 12000, true, authToken()).then(function (r2) {
          return (r2 && r2.ok && r2.body && r2.body.chapter) ? r2.body : r.body;
        });
      }
      return r.body;
    });
    lightChaps[k] = p;
    return p;
  }
  function forgetChapter(slug, n) { try { delete lightChaps[String(slug) + '#' + n]; } catch (e) {} }

  /* -- số liệu xếp hạng: đọc từ Worker KV (không cần Firebase) ------------
     Worker đếm lượt đọc/bình chọn rồi trả về qua /api/stats. Không đọc được
     thì KHÔNG bịa số — bảng xếp hạng tự xếp theo số chương + ngày cập nhật.
     CZ_STATS_DIRECT = true mới gọi thẳng Firestore cũ (chỉ để đối chiếu). */
  function fbVal(v) {
    if (v == null) return null;
    if (v.integerValue !== undefined) return Number(v.integerValue);
    if (v.doubleValue !== undefined) return Number(v.doubleValue);
    if (v.stringValue !== undefined) return v.stringValue;
    if (v.booleanValue !== undefined) return v.booleanValue;
    if (v.timestampValue !== undefined) return v.timestampValue;
    return null;
  }
  function fromFirestore() {
    return jget('https://firestore.googleapis.com/v1/projects/' + FB_PROJECT +
      '/databases/(default)/documents/novelData?pageSize=300', 9000).then(function (r) {
      if (!r || !r.documents || !r.documents.length) return null;
      var items = {};
      r.documents.forEach(function (doc) {
        var key = decodeURIComponent(String(doc.name || '').split('/').pop()).replace(/\.html$/, '');
        var f = {};
        Object.keys(doc.fields || {}).forEach(function (k) { f[k] = fbVal(doc.fields[k]); });
        var rec = {
          views: f.views || 0, votes: f.votes || 0, chapterCount: f.chapterCount || 0,
          lastChapterTitle: f.lastChapterTitle || '', updatedAt: f.updatedAt || 0,
          trendingScore: f.trendingScore || 0
        };
        items[key] = rec;
        items[key.toLowerCase()] = rec;
      });
      return { on: true, items: items, source: 'firebase' };
    });
  }
  function stats() {
    if (memo.stats) return Promise.resolve(memo.stats);
    var cached = lsGet('ssochuz-stats', TTL_STATS);
    /* URL ổn định để trúng cache biên (Worker giữ 60 giây, tiết kiệm lượt đọc KV).
       Bệnh cũ “vote rồi mà số không đổi vì cache” nay khỏi bằng 2 lớp: web vẽ
       số mới ngay khi bấm (lạc quan), Worker tự xoá cache sau mỗi lần ghi. */
    var p = (useApi() ? jgetApi(API + '/api/stats', 9000) : Promise.resolve(null)).then(function (r) {
      if (r && r.ok && r.items) {
        clearFallback();
        return { on: true, items: r.items, source: r.source || 'kv', saved: r.fetchedAt || r.saved || '' };
      }
      if (w.CZ_STATS_DIRECT !== true) return null;      /* mặc định: chỉ tin số trên KV */
      return fromFirestore();
    });
    return p.then(function (o) {
      if (o && o.on && o.items && Object.keys(o.items).length) {
        var had = memo.stats;
        memo.stats = o; lsSet('ssochuz-stats', { t: Date.now(), v: o });
        if (had) notifyStats();
        return o;
      }
      if (cached && cached.items && Object.keys(cached.items).length) {
        var st = { on: true, items: cached.items, source: cached.source || 'cache', stale: true };
        memo.stats = st;
        return st;
      }
      memo.stats = { on: false, items: {}, err: API ? 'chưa có lượt đọc hay bình chọn' : 'chưa có số liệu' };
      return memo.stats;
    });
  }
  /* buộc lấy số mới từ Worker rồi báo cho mọi nơi đang hiển thị số liệu vẽ lại —
     dùng sau khi đếm lượt đọc/bình chọn để không phải chờ cache hay tải lại trang */
  function refreshStats() {
    if (!API || apiDown) return Promise.resolve(memo.stats);
    memo.stats = null;
    return stats();
  }

  /* -- ĐẾM LƯỢT ĐỌC / BÌNH CHỌN (gửi lên Worker, lưu trên KV) -----------
     vid = mã máy ẩn danh để 1 người không đếm/bầu nhiều lần; không phải định
     danh, xoá localStorage là mất. Bình luận/đăng nhập thì vẫn theo Google. */
  function vid() {
    var id = safeGet('ssochuz-vid');
    if (!id) {
      id = 'v' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      safeSet('ssochuz-vid', id);
    }
    return id;
  }
  /* 15/12/2026 — jpost cũng có hạn MỖI NHƯ jget (10 giây): trước đây fetch POST
     không hẹn giờ nên máy chủ/treo mạng treo là lời hứa không bao giờ kết thúc —
     giao diện kẹt “Đang lưu…” tới tận lúc trình duyệt tự bỏ (có thể hàng phút).
     Mọi nơi gọi jpost đều là JSON nhỏ (view/vote/rate/rate-me/push-sub) — ảnh
     báo cáo gửi qua fetch riêng nên không dính hạn này. Hết hạn ⇒ trả null, các
     chỗ gọi tự hiển thị “không lưu được” như lỗi mạng bình thường. */
  function jpost(path, body, auth) {
    if (!API) return Promise.resolve(null);
    var h = { 'content-type': 'application/json' };
    if (auth) h.authorization = 'Bearer ' + auth;
    var ctl = null, to = null;
    if (w.AbortController) { ctl = new w.AbortController(); to = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 10000); }
    return fetch(API + path, {
      method: 'POST', headers: h, body: JSON.stringify(body || {}),
      keepalive: true, cache: 'no-store', signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      if (to) clearTimeout(to);
      return r.json().catch(function () { return null; }).then(function (d) { return (r.ok && d) ? d : null; });
    }).catch(function () { if (to) clearTimeout(to); return null; });
  }
  function authToken() { try { return (w.CZ_AUTH && w.CZ_AUTH.token) ? (w.CZ_AUTH.token() || '') : ''; } catch (e) { return ''; } }
  /* 1 máy · 1 bộ · 1 ngày = 1 lượt đọc (phía máy và phía Worker đều khử trùng lặp) */
  /* Đếm lượt đọc: mỗi máy + mỗi truyện + mỗi ngày gửi 1 lần, kiểm tra TRƯỚC khi
     POST nên tải lại nhiều lần cũng chỉ tốn 1 request (tiết kiệm quota ghi KV). */
  function reportView(slug, ch) {
    if (!API || !slug) return Promise.resolve(null);
    /* Khoá chống đếm trùng phải là NGÀY VIỆT NAM, cùng mốc với thống kê của
       Worker (buckets lấy ngày theo giờ VN): máy đặt UTC-… mà dùng ngày máy thì
       từ 0h tới 7h sáng VN vẫn tính là “hôm qua” ⇒ lượt đọc đầu ngày bị nuốt,
       còn máy đặt UTC+… thì lại đếm sớm một ngày. `k` (mới) và `legacy` (khoá
       cũ theo ngày máy/UTC) đều được kiểm để không đếm hai lần. */
    var d = new Date();
    function p2(n) { return ('0' + n).slice(-2); }
    /* 16/12/2026 — khoá chống đếm trùng nằm trong sessionStorage, không phải
       localStorage: nó chỉ cần sống trong phiên đọc này. Máy chủ vốn đã khử
       trùng lặp theo (bộ · ngày) nên đổi sang phiên KHÔNG làm số liệu sai,
       chỉ làm mỗi lần mở máy/tab mới có thể gửi một lượt — đúng thứ mình muốn:
       lượt xem phía máy chủ giờ chỉ còn là bộ đếm gộp, không phải từng cái ghi
       xuống KV nữa. `legacy` (localStorage, khoá cũ) vẫn được tôn trọng để
       người đã đọc hôm nay không bị đếm thêm lần nữa. */
    var k = 'ssochuz-viewsent-' + slug + '-' + vnToday().replace(/-/g, '');
    var legacy = 'ssochuz-viewed-' + slug + '-' + d.toISOString().slice(0, 10);
    if (ssGet(k) || safeGet(legacy)) return Promise.resolve(null);
    ssSet(k, '1');
    return jpost('/api/view', { slug: slug, vid: vid(), ch: ch || 0 }).then(function (r) {
      if (r && r.counted) {
        /* cộng ngay vào số đang có để chip "lượt đọc" nhảy lên — không gọi lại
           /api/stats vì đáp ứng đang nằm trong cache biên 60 giây, gọi cũng chỉ
           nhận số cũ (số chuẩn tự về ở lần mở trang sau) */
        if (memo.stats && memo.stats.items) {
          var it = memo.stats.items[slug] || (memo.stats.items[slug] = { views: 0, votes: 0 });
          if (it) { it.views = (Number(it.views) || 0) + 1; it.viewsDay = (Number(it.viewsDay) || 0) + 1; it.viewsWeek = (Number(it.viewsWeek) || 0) + 1; it.viewsMonth = (Number(it.viewsMonth) || 0) + 1; }
        }
        notifyStats();
      }
      return r;
    });
  }
  /* GỬI BÁO LỖI CHỮ: một lần bấm là nội dung đi thẳng tới Worker. Địa chỉ nhận
     thư chỉ nằm trong Secret MAIL_TO/ADMIN_EMAILS phía máy chủ, không gửi xuống
     trình duyệt. Khi mất mạng, giao diện chỉ cho copy nội dung để tránh lộ email. */
  function sendReport(o) {
    if (!API) return Promise.resolve({ ok: false, error: 'offline' });
    return fetch(API + '/api/report', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(o || {}), keepalive: true, cache: 'no-store'
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (d) {
        if (d && d.ok) return d;
        var err = (d && d.error) || ('máy chủ trả ' + r.status);
        if (r.status === 404) err = 'Worker chưa có tính năng gửi báo lỗi — cập nhật worker/cms.js lên bản mới';
        return { ok: false, error: err, status: r.status };
      });
    }).catch(function () { return { ok: false, error: 'offline' }; });
  }
  /* Ảnh chụp màn hình báo lỗi: nén ở máy người dùng trước khi gửi để không
     đẩy ảnh gốc lớn lên mạng. Ảnh chỉ được lưu trong KV với mã ngẫu nhiên. */
  function uploadReportImage(file) {
    if (!file) return Promise.resolve(null);
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) return Promise.reject(new Error('Chỉ nhận ảnh JPG, PNG hoặc WebP.'));
    if (file.size > 12 * 1024 * 1024) return Promise.reject(new Error('Ảnh gốc quá lớn (tối đa 12 MB).'));
    return new Promise(function (resolve, reject) {
      var rd = new FileReader();
      rd.onerror = function () { reject(new Error('Không đọc được ảnh.')); };
      rd.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('Ảnh không hợp lệ.')); };
        img.onload = function () {
          try {
            var scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
            var cv = document.createElement('canvas');
            cv.width = Math.max(1, Math.round(img.naturalWidth * scale));
            cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
            var cx = cv.getContext('2d');
            cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
            cx.drawImage(img, 0, 0, cv.width, cv.height);
            var raw = cv.toDataURL('image/webp', 0.82), comma = raw.indexOf(',');
            var data = raw.slice(comma + 1);
            if (data.length > 5.5 * 1024 * 1024) throw new Error('Ảnh sau khi nén vẫn quá lớn.');
            fetch(API + '/api/report-image', {
              method: 'POST', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ type: 'image/webp', data: data }), cache: 'no-store'
            }).then(function (r) { return r.json().catch(function () { return null; }).then(function (d) {
              if (!r.ok || !d || !d.ok) throw new Error((d && d.error) || ('máy chủ trả ' + r.status));
              resolve(d.url);
            }); }).catch(reject);
          } catch (e) { reject(e); }
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(file);
    });
  }

  /* bầu / bỏ bầu — ch = 0: phiếu cho cả bộ, ch > 0: phiếu riêng chương đó.
     Trả về { votes (số của nút), total (tổng phiếu của bộ), votesDay/Week/Month }.
     Số được sửa NGAY trong bộ nhớ + cache nên bảng xếp hạng tăng tức thì,
     không phải chờ 10 phút cache hay tải lại trang (bệnh cũ: vote rồi BXH đứng im). */
  /* 16/12/2026 (“phần 3”) — KHÔNG thêm lớp chống gửi trùng cho phiếu bầu, và
     đây là lý do: nút thích là công tắc BẬT/TẮT nên mỗi cú bấm đều là một thay
     đổi THẬT (bấm hai lần = bật rồi tắt). "Bấm lại đúng ý định cũ" chỉ xảy ra
     khi người dùng bấm lại sau khi đã bấm–bỏ, lúc đó máy chủ đúng là cần biết.
     Quan trọng hơn: phiếu bầu đã nằm trong hàng đợi RAM ở Worker (từ 02/12) nên
     MỘT cú bấm KHÔNG tốn lượt ghi KV nào — chỗ đáng cắt không phải ở đây. */
  function vote(slug, on, ch) {
    if (!API || !slug) return Promise.resolve(null);
    var c = Math.max(0, parseInt(ch, 10) || 0);
    return jpost('/api/vote', { slug: slug, vote: on ? 1 : 0, ch: c, vid: vid() }, authToken()).then(function (r) {
      if (r && r.ok) applyVote(slug, c, r);
      return r;
    });
  }
  function applyVote(slug, ch, r) {
    if (!memo.stats) memo.stats = { on: true, items: {}, source: 'local' };
    if (!memo.stats.items) memo.stats.items = {};
    var it = memo.stats.items[slug] || (memo.stats.items[slug] = { views: 0, votes: 0 });
    var total = r.total != null ? Number(r.total) : Number(r.votes || it.votes || 0);
    it.votes = Math.max(0, total);
    if (r.votesDay != null) it.votesDay = Number(r.votesDay) || 0;
    if (r.votesWeek != null) it.votesWeek = Number(r.votesWeek) || 0;
    if (r.votesMonth != null) it.votesMonth = Number(r.votesMonth) || 0;
    if (r.chapVotes) it.chapVotes = r.chapVotes;
    else if (ch > 0) {
      it.chapVotes = it.chapVotes || {};
      it.chapVotes[String(ch)] = Math.max(0, Number(r.votes) || 0);
      if (!it.chapVotes[String(ch)]) delete it.chapVotes[String(ch)];
    }
    it.trendingScore = Math.round((it.viewsDay || 0) + 0.4 * (it.viewsWeek || 0) + 2 * (it.votesDay || 0));
    memo.stats.on = true;
    lsSet('ssochuz-stats', { t: Date.now(), v: memo.stats });
    libCache = null;
    notifyStats();
    return it;
  }
  /* -- ĐÁNH GIÁ SAO (N11): POST /api/rate với rating 1..5 ------------------
     Tách khỏi vote cũ; chỉ trang truyện gọi qua nút sao trong shero. Ghi trượt
     thì thử LẠI ĐÚNG 1 LẦN sau 1,2 giây rồi mới bỏ cuộc — vì free-tier KV giới
     hạn 1 ghi/giây/key nên lần nhắc lại giúp tránh mất điểm do xung đột. */
  /* 16/12/2026 — ĐÁNH GIÁ CHỈ GHI KHI ĐIỂM THẬT SỰ ĐỔI, và gộp thao tác nhanh.
     Hai chỗ đốt lượt ghi trước đây:
       1. Bấm lại đúng số sao đang có (rất hay xảy ra vì nút là thang 1..5, người
          ta bấm để “xem”, hoặc bấm 5 rồi 5 lần nữa) vẫn gửi một vòng request và
          một lượt GHI KV — dù điểm không đổi. Nay ý định đã gửi được nhớ theo
          danh tính; trùng thì không gửi.
       2. Bấm lia 1 → 2 → 3 → 4 → 5 trong hai giây là NĂM lượt ghi. Nay chờ
          600 ms sau cú bấm CUỐI rồi mới gửi đúng một lần (không gửi gì thì
          người dùng vẫn thấy sao đổi ngay: repaintRating vẽ tại chỗ).
     Vẫn giữ nguyên: gửi trượt thì thử LẠI ĐÚNG MỘT LẦN sau 1,2 giây, và lần
     thử lại không bao giờ đổi sang tài khoản khác. */
  /* GỘP CÚ BẤM LIA: hẹn 600 ms sau cú bấm CUỐI rồi mới gửi ĐÚNG điểm cuối.
     Bản đầu tôi cho mỗi cú bấm một lần hẹn riêng và gửi ngay khi có người thứ
     hai chờ — kết quả là gửi điểm ĐẦU (1 sao) thay vì điểm cuối (5 sao). Bài
     kiểm tests/t_giam_ghi.js bắt được đúng lỗi đó. Nay `slot.stars` luôn là
     điểm MỚI NHẤT, hẹn giờ bị đẩy lùi mỗi lần bấm, và chỉ gửi một lần. */
  /* 15/12/2026 — hash31: băm chuỗi (token phiên) ra khoá localStorage ngắn để
     khoá “ý định chấm” theo TÀI KHOẢN thay vì theo mã máy — cùng một điểm thì
     khỏi gửi lại, kể cả khi đổi máy. BỆNH CỦA BẢN TRƯỚC: hàm này bị GỌI ở rate()
     mà không hề được định nghĩa ⇒ người ĐANG ĐĂNG NHẬP bấm sao là
     `ReferenceError: hash31 is not defined` ném ra ngay trong CZ.rate(), lời hứa
     bị từ chối nên `ratingBusy` không bao giờ được bỏ ⇒ giao diện kẹt vĩnh viễn
     ở “Đang lưu đánh giá…” trên cả điện thoại lẫn máy tính, và POST /api/rate
     không bao giờ rời khỏi trình duyệt nên điểm không bao giờ lên máy chủ.
     Khách không đăng nhập thì nhánh ba chấm không chạy nên bài kiểm cũ vẫn xanh. */
  function hash31(s) {
    var h = 0, str = String(s == null ? '' : s);
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return String(h >>> 0);
  }
  var rateTimers = {};
  function rateFlush(slug) {
    var slot = rateTimers[slug];
    if (!slot) return;
    delete rateTimers[slug];
    var stars = slot.stars, waiters = slot.waiters.slice();
    var actor = slot.actor;
    var key = slot.key;
    function done(r) { waiters.forEach(function (f) { try { f(r); } catch (e) {} }); }
    if (String(stars) === safeGet(key)) {
      /* đã gửi đúng điểm này rồi ⇒ không gọi mạng, trả trạng thái đang có */
      var cur = (memo.stats && memo.stats.items && memo.stats.items[slug]) || {};
      done({ ok: true, slug: slug, rating: Number(stars) || 0, cached: true,
        ratingAvg: Number(cur.rating || 0), ratingCount: Number(cur.ratingCount || 0) });
      return;
    }
    var tries = 0;
    function attempt() {
      jpost('/api/rate', { slug: slug, rating: stars, vid: vid() }, actor).then(function (r) {
        if (r && r.ok) {
          safeSet(key, String(stars));
          applyRating(slug, r);
          done(r);
          return;
        }
        if (tries < 1) { tries += 1; setTimeout(attempt, 1200); return; }
        /* trượt hẳn ⇒ quên ý định để lần chấm sau còn gửi được */
        safeSet(key, '');
        done(null);
      });
    }
    attempt();
  }
  function rate(slug, stars) {
    if (!API || !slug) return Promise.resolve(null);
    var actor = authToken(); // A retry must never switch to a different signed-in account.
    var key = 'ssochuz-rateintent-' + (actor ? 'u' + hash31(actor) : 'a' + vid()) + '-' + slug;
    return new Promise(function (resolve) {
      var slot = rateTimers[slug];
      if (!slot) slot = rateTimers[slug] = { waiters: [], timer: 0, stars: 0, actor: actor, key: key };
      slot.stars = Number(stars) || 0;      /* điểm MỚI NHẤT thắng */
      slot.actor = actor;
      slot.waiters.push(resolve);
      clearTimeout(slot.timer);
      slot.timer = setTimeout(function () { rateFlush(slug); }, 600);
    });
  }
  /* sửa ngay dòng đang hiển thị theo số Worker trả về (trung bình/số lượt) */
  function applyRating(slug, r) {
    if (!memo.stats) memo.stats = { on: true, items: {}, source: 'local' };
    if (!memo.stats.items) memo.stats.items = {};
    var it = memo.stats.items[slug] || (memo.stats.items[slug] = { views: 0, votes: 0 });
    if (r.ratingAvg != null) it.rating = Number(r.ratingAvg) || 0;
    if (r.ratingCount != null) it.ratingCount = Math.max(0, Number(r.ratingCount) || 0);
    memo.stats.on = true;
    lsSet('ssochuz-stats', { t: Date.now(), v: memo.stats });
    notifyStats();
    return it;
  }
  function schedule() {
    if (memo.sched) return Promise.resolve(memo.sched);
    return (API ? jget(API + '/api/schedule', 9000) : Promise.resolve(null)).then(function (r) {
      if (r && r.items) { memo.sched = r; return r; }
      return registry().then(function (o) { memo.sched = (o.reg && o.reg.schedule) || null; return memo.sched; });
    });
  }

  /* ======================= 2. GHI NHỚ TRONG MÁY ======================== */
  var LS = {
    prog: 'ssochuz-prog-', when: 'ssochuz-when-', shelf: 'ssochuz-shelf', follow: 'ssochuz-follow',
    like: 'ssochuz-like-', mark: 'ssochuz-mark-', read: 'ssochuz-reader', theme: 'ssochuz-theme', dir: 'ssochuz-dir'
  };
  function keysOf(n) { return [n && n.postId, n && n.slug].filter(Boolean); }

  function progress(n) {                       /* chương đang đọc dở, 0 = chưa đọc */
    var personal = w.CZPersonal;
    var slug = (n && n.slug) || (typeof n === 'string' ? n : '');
    if (personal) {
      var mode = personal.mode();
      if (mode === 'server' || mode === 'guest') {
        var row = personal.progressFor(slug);
        return row ? (parseInt(row.chapterIndex, 10) || 0) : 0;
      }
      /* Khi đổi tài khoản/đang đồng bộ hoặc RLS lỗi, tuyệt đối không rơi về
         kho local không gắn UID của một tài khoản trước đó. */
      return 0;
    }
    var ks = keysOf(typeof n === 'string' ? { slug: n } : n);
    for (var i = 0; i < ks.length; i++) {
      var v = parseInt(safeGet(LS.prog + ks[i]) || '0', 10);
      if (v > 0) return v;
    }
    return 0;
  }
  function setProgress(n, ch, scrollPercent, completed) {
    if (w.CZPersonal && w.CZPersonal.setProgress) {
      var slug = (n && n.slug) || (typeof n === 'string' ? n : '');
      w.CZPersonal.setProgress(slug, ch, scrollPercent, completed);
      return;
    }
    keysOf(n).forEach(function (k) { safeSet(LS.prog + k, String(ch)); });
    keysOf(n).forEach(function (k) { safeSet(LS.when + k, String(Date.now())); });
  }
  function lastReadAt(n) {
    var personal = w.CZPersonal;
    var slug = (n && n.slug) || (typeof n === 'string' ? n : '');
    if (personal) {
      if (personal.mode() !== 'server' && personal.mode() !== 'guest') return 0;
      var row = personal.progressFor(slug);
      return row ? (Date.parse(row.updatedAt || '') || 0) : 0;
    }
    var ks = keysOf(typeof n === 'string' ? { slug: n } : n), best = 0;
    ks.forEach(function (k) { var v = parseInt(safeGet(LS.when + k) || '0', 10); if (v > best) best = v; });
    return best;
  }
  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  /* ---- GIẢM NHU CẦU GHI LÊN MÁY CHỦ (16/12/2026, “phần 3”) -----------------
     Hạn mức miễn phí: 1.000 lượt GHI + 1.000 LIST/ngày. Sau khi đã gộp lô ở
     Worker (1.28.3), phần ghi còn lại gần như chỉ còn DỮ LIỆU NGƯỜI DÙNG gõ.
     Cách giảm tiếp không phải là gộp thêm, mà là ĐỪNG GỬI thứ vốn đã biết:
       · lượt xem/ngày: ghi vào sessionStorage — khoá chỉ cần sống trong phiên.
         Đổi sang sessionStorage làm số lượt xem/ngày TĂNG (mỗi phiên một lượt
         thay vì mỗi ngày một lượt), nên chỉ làm khi máy chủ đã gộp lô và chỉ
         tính theo khung 30 phút, KHÔNG còn đếm từng lượt (xem VIEW_BUCKET_MS).
         Tức là: đếm nhiều hơn ở trình duyệt nhưng máy chủ gần như không ghi.
       · phiếu bầu / đánh giá: ghi ý định đã gửi vào localStorage, đọc lại (khác
         người đăng nhập ⇒ đọc lại) mới gửi. Bấm–bỏ–bấm liên tục trong một
         phiên không sinh thêm request nào. */
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function jsonGet(k, dv) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? dv : v; } catch (e) { return dv; } }
  function jsonSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* tủ truyện — chỉ chứa bộ người dùng tự bấm lưu */
  function shelfIds() { var a = jsonGet(LS.shelf, []); return Array.isArray(a) ? a.filter(Boolean) : []; }
  function inShelf(n) { return !!n && shelfIds().indexOf(n.slug) >= 0; }
  function toggleShelf(n) {
    if (!n || !n.slug) return false;
    var ids = shelfIds(), i = ids.indexOf(n.slug);
    if (i >= 0) ids.splice(i, 1); else ids.push(n.slug);
    jsonSet(LS.shelf, ids);
    return i < 0;
  }
  function clearShelf() { jsonSet(LS.shelf, []); }

  /* ---- THEO DÕI: chuông báo “có chương mới”, tốn 0 request -----------------
     Mỗi lần web load đã tải sẵn số chương trong registry — chỉ cần nhớ “lúc bấm
     theo dõi bộ này có mấy chương” rồi trừ là ra số chương mới, không gọi thêm
     API, không ghi KV. Khoá ssochuz-follow: { <slug>: <số chương lúc theo dõi> } */
  function followMap() {
    var personal = (w.CZPersonal || w.CZFollowPersonal);
    if (personal) {
      var mode = personal.mode();
      return (mode === 'guest' || mode === 'server') ? personal.followMap() : {};
    }
    var m = jsonGet(LS.follow, {});
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  }
  function chaptersOf(n) {
    var o = (n && n.slug) ? n : findLib(n);
    var c = Math.max(0, parseInt((o && o.chapters) || 0, 10) || 0);
    /* registry đôi khi treo số cao hơn chương thật (bệnh “hiện 30 mà chỉ có 29”):
       lấy max với số thật đã đối chiếu để huy hiệu không báo số ảo */
    if (o && o.slug) {
      var real = realCount(o.slug, o);
      if (real != null && real > c) c = real;
    }
    return c;
  }
  function isFollowed(n) {
    var slug = (n && n.slug) || (typeof n === 'string' ? n : '');
    var personal = (w.CZPersonal || w.CZFollowPersonal);
    if (personal) return !!slug && personal.isFollowing(slug);
    return !!slug && Object.prototype.hasOwnProperty.call(followMap(), slug);
  }
  /* Lỗi thô của Firebase SDK (vd "Firebase: Error (auth/internal-error).") không
     được hiện nguyên văn cho người đọc — thay bằng câu chỉ đường. Mã lỗi vẫn
     nằm ở console cho chủ trang soi. */
  function friendlyAuthErr(e, fallback) {
    var m = String((e && e.message) || '');
    var code = String((e && e.code) || '');
    if (/^Firebase: Error/i.test(m) || /(^|\s)auth\//.test(m) || /^auth\//.test(code)) return fallback;
    /* lỗi mạng/HTTP thô (TypeError của fetch, status tổng hợp) — không phải tiếng người dùng được */
    if (/^(failed to fetch|load failed|networkerror|network request failed)/i.test(m) || /^HTTP \d{3}/i.test(m)) return fallback;
    return m || fallback;
  }
  function toggleFollow(n) {
    var slug = (n && n.slug) || (typeof n === 'string' ? n : '');
    if (!slug) return false;
    if ((w.CZPersonal || w.CZFollowPersonal) && (w.CZPersonal || w.CZFollowPersonal).toggleFollowAsync) {
      var on = !isFollowed(slug);
      (w.CZPersonal || w.CZFollowPersonal).toggleFollowAsync(slug).catch(function (e) { toast(friendlyAuthErr(e, 'Không lưu được theo dõi'), 'err'); });
      return on;
    }
    var m = followMap();
    var on = !Object.prototype.hasOwnProperty.call(m, slug);
    if (on) m[slug] = chaptersOf(n); else delete m[slug];
    jsonSet(LS.follow, m);
    return on;
  }
  /* số chương ra thêm kể từ lúc bấm theo dõi (0 = chưa có gì mới / chưa theo dõi) */
  function newChapters(n) {
    var slug = (n && n.slug) || (typeof n === 'string' ? n : '');
    if (!slug || !isFollowed(slug)) return 0;
    var personal = (w.CZPersonal || w.CZFollowPersonal);
    if (personal) {
      if (personal.mode() !== 'server' && personal.mode() !== 'guest') return 0;
      return personal.newChapters(slug, chaptersOf(n));
    }
    var m = followMap();
    return Math.max(0, chaptersOf(n) - (parseInt(m[slug], 10) || 0));
  }
  /* mở truyện là coi như đã xem hết các chương đang có. Việc ghi mốc chỉ diễn
     ra một lần khi số chương đổi, không phát sinh thao tác khi cuộn. */
  function markFollowSeen(n) {
    var slug = (n && n.slug) || (typeof n === 'string' ? n : '');
    if (!slug || !isFollowed(slug)) return;
    var personal = (w.CZPersonal || w.CZFollowPersonal);
    if (personal) {
      if (personal.mode() === 'server' || personal.mode() === 'guest') {
        personal.markFollowSeen(slug, chaptersOf(n));
        paintNotif();
      }
      return;
    }
    var m = followMap();
    var now = chaptersOf(n);
    if (now !== (parseInt(m[slug], 10) || 0)) { m[slug] = now; jsonSet(LS.follow, m); }
    paintNotif();
  }
  /* huy hiệu đỏ “N chương mới” — luôn dựng sẵn rồi ẩn/hiện để khỏi vá lại DOM */
  function followBadge(n) {
    var slug = (n && n.slug) || '';
    if (!slug) return '';
    var c = newChapters(n);
    return '<span class="badge-newchap" data-newbadge="' + esc(slug) + '"' + (c > 0 ? '' : ' hidden') + '>' +
      (c > 0 ? num(c) + ' chương mới' : '') + '</span>';
  }
  function followBtn(n, cls) {
    var slug = (n && n.slug) || '';
    if (!slug) return '';
    var on = isFollowed(n);
    return '<button type="button" class="' + (cls || 'followbtn') + (on ? ' on' : '') + '" data-followbtn="' + esc(slug) + '"' +
      ' aria-pressed="' + on + '" title="' + (on ? 'Bỏ theo dõi (không báo chương mới nữa)' : 'Theo dõi — báo khi có chương mới') + '"' +
      ' aria-label="' + (on ? 'Bỏ theo dõi ' : 'Theo dõi ') + esc((n && n.title) || slug) + '">' + icon('bell', 'i-s') + '</button>';
  }
  /* bấm chuông ở đâu thì mọi nút + huy hiệu của bộ đó trên trang đều đổi theo */
  function refreshFollowUI(slug) {
    var n = findLib(slug);
    var on = isFollowed(slug), c = n ? newChapters(n) : 0;
    Array.prototype.forEach.call(d.querySelectorAll('[data-followbtn="' + slug + '"]'), function (b) {
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
      b.setAttribute('title', on ? 'Bỏ theo dõi (không báo chương mới nữa)' : 'Theo dõi — báo khi có chương mới');
      var lb = b.querySelector('.lbl');
      if (!lb && on) {
        lb = d.createElement('span'); lb.className = 'lbl';
        b.appendChild(lb);
      }
      if (lb) lb.textContent = on ? 'Đã theo dõi' : 'Theo dõi';
    });
    Array.prototype.forEach.call(d.querySelectorAll('[data-newbadge="' + slug + '"]'), function (x) {
      if (c > 0) { x.removeAttribute('hidden'); x.textContent = num(c) + ' chương mới'; }
      else { x.setAttribute('hidden', ''); x.textContent = ''; }
    });
    paintNotif();   /* chuông đầu trang đổi theo */
  }

  /* ---- THÔNG BÁO ĐẨY "RA CHƯƠNG MỚI" (Web Push + VAPID) ------------------
     Bấm "Theo dõi" → hỏi bật thông báo → PushManager.subscribe với VAPID key
     → POST /api/push-sub. Bỏ theo dõi truyện cuối cùng → tự huỷ đăng ký. */
  var VAPID = String(w.CZ_VAPID_PUBLIC_KEY || '').trim();
  var PUSH_ASK_KEY = 'ssochuz-push-ask';
  /* “Không hỏi lại nữa” — cờ vĩnh viễn theo thiết bị (khác “Để sau”: 7 ngày) */
  var PUSH_NEVER_KEY = 'ssochuz-push-never';
  function pushReady() {
    return !!(API && VAPID && 'Notification' in w && 'PushManager' in w && navigator.serviceWorker);
  }
  /* Trạng thái đăng ký THẬT cho thông báo đẩy — không suy suy từ Notification.permission.
     Bug cũ: permission ở lại 'granted' sau khi bấm tắt ⇒ footer vẫn hiện “Bật”, bấm lại
     thì nhánh unsubscribe no-op ⇒ không bao giờ bật lại được từ chuông (toast thì báo
     “Đã tắt”). null = chưa kiểm kể từ khi nạp trang; paintNotif tự kiểm và vẽ lại. */
  var pushSubscribed = null;
  function checkPushSub() {
    if (!pushReady() || Notification.permission !== 'granted') { pushSubscribed = false; return Promise.resolve(false); }
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) { pushSubscribed = !!sub; }, function () { pushSubscribed = false; });
  }
  function pushEnabled() {
    return pushReady() && Notification.permission === 'granted' && pushSubscribed !== false;
  }
  function b64ToU8(s) {
    s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Serialize updates: login/logout/follow changes must not arrive out of order.
  var pushSyncChain = Promise.resolve(), pushSyncTimer = null, pushLastScope = '';
  function syncExistingPush() {
    if (!pushReady()) return;
    clearTimeout(pushSyncTimer);
    pushSyncTimer = setTimeout(function () {
      navigator.serviceWorker.ready.then(function (reg) {
          return reg.pushManager.getSubscription();
        }).then(function (sub) { pushSubscribed = !!sub; if (sub) return pushSend(sub, false); }).catch(function () {});
    }, 200);
  }
  function pushSend(sub, remove) {
    pushSyncChain = pushSyncChain.catch(function () {}).then(function () { return pushSendNow(sub, remove); });
    return pushSyncChain;
  }
  function pushSendNow(sub, remove) {
    var j = sub && sub.toJSON ? sub.toJSON() : null;
    var endpoint = (j && j.endpoint) || (sub && sub.endpoint) || '';
    if (!endpoint) return Promise.resolve(null);
    if (remove) {
      pushLastScope = '';
      return jpost('/api/push-sub', { endpoint: endpoint, remove: true });
    }
    var personal = (w.CZPersonal || w.CZFollowPersonal);
    var mode = personal ? personal.mode() : 'guest';
    // During auth hydration/error, clear the previous account's scope, never reuse it.
    var topics = (mode === 'guest' || mode === 'server') ? Object.keys(followMap()).sort() : [];
    var account = mode === 'server';
    var body = { endpoint: endpoint, keys: (j && j.keys) || {}, scopeVersion: 2, topics: topics, account: account };
    /* Lấy mã xác thực cho /api/push-sub. Trước đây LUÔN đòi client Supabase ⇒
       khi bỏ Supabase thì bật thông báo theo tài khoản hỏng mà không có lỗi rõ
       ràng. Nay dùng phiên Worker tự ký nếu có (đường chính, 30 ngày), chỉ
       rơi về Supabase khi chưa có phiên đó. */
    var sessionTok = '';
    try { sessionTok = (w.CZ_AUTH && w.CZ_AUTH.token && w.CZ_AUTH.token()) || ''; } catch (e) { sessionTok = ''; }
    var getToken = !account ? Promise.resolve('')
      : (sessionTok ? Promise.resolve(sessionTok)
      : (w.CZ_AUTH && w.CZ_AUTH.getClient
      ? Promise.resolve(w.CZ_AUTH.getClient()).then(function (client) { return client.auth.getSession(); }).then(function (r) {
          var session = r && r.data && r.data.session;
          if (!session || !session.access_token) throw Error('Phiên đăng nhập chưa sẵn sàng');
          return session.access_token;
        }) : Promise.resolve('')));
    return getToken.then(function (token) {
      if (account && !token) throw Error('Thiếu phiên tài khoản');
      var identity = account && w.CZ_AUTH.current ? w.CZ_AUTH.current() : null;
      var scope = endpoint + ':' + (identity && (identity.uid || identity.id) || mode) + ':' + topics.join(',');
      // One registration per scope per page; no write on every bell click.
      if (scope === pushLastScope) return { ok: true };
      return jpost('/api/push-sub', body, token).then(function (result) {
        if (!result || !result.ok) throw Error('Chưa đồng bộ được thông báo đẩy');
        pushLastScope = scope;
        return result;
      });
    });
  }

  function pushSubscribe() {
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (sub) {
        /* đã đăng ký rồi → gửi lại sub lên server (ghi đè, không hỏi nữa) */
        if (sub) return pushSend(sub, false).then(function () { pushSubscribed = true; return 'old'; });
        if (Notification.permission === 'denied') return 'denied';
        var p = Notification.permission === 'granted' ? Promise.resolve('granted')
          : Notification.requestPermission();
        return p.then(function (perm) {
          if (perm !== 'granted') { pushSubscribed = false; return 'no'; }
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(VAPID) })
            .then(function (s2) { return pushSend(s2, false).then(function () { pushSubscribed = true; return 'new'; }); });
        });
      });
    }).catch(function () { return 'err'; });
  }
  function pushUnsubscribe() {
    pushSubscribed = false;   /* tắt ngay cho UI; server nhận remove qua pushSend */
    if (!('PushManager' in w) || !navigator.serviceWorker) return Promise.resolve();
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (sub) {
        if (!sub) return;
        var ep = '';
        try { ep = sub.endpoint || ''; } catch (e) {}
        return sub.unsubscribe().catch(function () {}).then(function () {
          if (ep) pushSend({ endpoint: ep }, true);
        });
      });
    }).catch(function () {});
  }
  function markPushAsked() { try { jsonSet(PUSH_ASK_KEY, Date.now()); } catch (e) {} }
  function pushNeverAsked() { try { return !!jsonGet(PUSH_NEVER_KEY, 0); } catch (e) { return false; } }
  function closePushPrompt(defer) {
    var card = d.getElementById('czPushPrompt');
    var origin = card ? card._origin : null;
    if (card) {
      if (card._escHandler) d.removeEventListener('keydown', card._escHandler);
      card.remove();
    }
    if (defer) markPushAsked();
    /* APG: đóng hộp là trả focus về nút đã mở (nút Theo dõi); không rơi về <body> */
    var target = (origin && origin.isConnected !== false && d.contains(origin)) ? origin : d.getElementById('czNotifBtn');
    if (target && target.focus) target.focus();
  }
  function showPushPrompt(origin) {
    if (d.getElementById('czPushPrompt')) return;
    origin = (origin && origin.focus) ? origin : d.activeElement;
    if (!origin || origin === d.body) origin = d.getElementById('czNotifBtn');
    var card = d.createElement('aside');
    card.id = 'czPushPrompt'; card.className = 'push-prompt';
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'czPushTitle');
    card._origin = origin;
    card.innerHTML = '<div class="push-prompt-main"><span class="push-prompt-icon">' + icon('bell') + '</span>' +
      '<div class="push-prompt-copy"><h3 id="czPushTitle">Bật thông báo chương mới?</h3>' +
      '<p>Truyện bạn theo dõi ra chương mới là máy báo ngay.</p></div>' +
      '<button type="button" class="push-prompt-close" aria-label="Đóng">×</button></div>' +
      '<ul class="push-benefits">' +
        '<li><span class="pchk" aria-hidden="true">✓</span><span>Báo cả khi <b>chưa mở web</b> — trên điện thoại lẫn máy tính</span></li>' +
        '<li><span class="pchk" aria-hidden="true">✓</span><span>Chỉ gửi cho truyện <b>bạn đã theo dõi</b></span></li>' +
        '<li><span class="pchk" aria-hidden="true">✓</span><span><b>Tắt lúc nào cũng được</b> — trong chuông hoặc cài đặt trình duyệt</span></li>' +
      '</ul>' +
      '<div class="push-prompt-actions"><button type="button" class="push-later">Để sau</button>' +
      '<button type="button" class="push-enable">' + icon('bell') + '<span>Bật thông báo</span></button></div>' +
      '<button type="button" class="push-never"><u>Không hỏi lại nữa</u> trên thiết bị này</button>';
    d.body.appendChild(card);
    card.querySelector('.push-prompt-close').addEventListener('click', function () { closePushPrompt(true); });
    card.querySelector('.push-later').addEventListener('click', function () { closePushPrompt(true); });
    card.querySelector('.push-never').addEventListener('click', function () {
      try { jsonSet(PUSH_NEVER_KEY, 1); } catch (e) {}
      toast('Đã ghi nhớ — sẽ không hỏi lại trên thiết bị này.', 'ok');
      closePushPrompt(false);
    });
    card.querySelector('.push-enable').addEventListener('click', function () {
      closePushPrompt(true);
      pushSubscribe().then(function (r) {
        if (r === 'new' || r === 'old') toast('Đã bật thông báo chương mới', 'ok');
        else if (r === 'err') toast('Không bật được thông báo. Kiểm tra kết nối rồi thử lại.', 'err');
        else if (r === 'denied') toast('Bạn đã chặn thông báo trong cài đặt trình duyệt.');
        else if (r === 'no') toast('Chưa bật được thông báo. Bạn có thể thử lại trong cài đặt trình duyệt.', 'err');
      });
    });
    card._escHandler = function (e) { if (e.key === 'Escape' && d.getElementById('czPushPrompt')) closePushPrompt(true); };
    d.addEventListener('keydown', card._escHandler);
    /* mở hộp là đưa focus vào nút chính — Esc/Tab đi tiếp được ngay */
    var enableBtn = card.querySelector('.push-enable');
    if (enableBtn && enableBtn.focus) enableBtn.focus();
  }
  /* Hỏi nhẹ sau khi bấm Theo dõi; không chặn luồng đọc. Bấm “Để sau” thì 7 ngày mới hỏi lại, “Không hỏi lại nữa” là cờ vĩnh viễn. */
  function maybeAskPush() {
    if (!pushReady() || Notification.permission === 'denied') return;
    if (pushNeverAsked()) return;
    var last = 0;
    try { last = parseInt(jsonGet(PUSH_ASK_KEY, 0) || '0', 10) || 0; } catch (e) {}
    if (last && Date.now() - last < 7 * 86400000) return;
    var origin = d.activeElement;   /* nút Theo dõi vừa bấm — để trả focus khi đóng */
    navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (sub) { syncExistingPush(); markPushAsked(); return; }
      if (Notification.permission === 'granted') { pushSubscribe().then(function () { markPushAsked(); }); return; }
      markPushAsked(); showPushPrompt(origin);
    }).catch(function () {});
  }
  /* hook gọi sau mỗi lần bấm chuông theo dõi (hero + reader dùng chung) */
  function followPushHook(on) {
    syncExistingPush();
    if (on) { maybeAskPush(); return; }
    try {
      if (!Object.keys(followMap()).length) pushUnsubscribe();
    } catch (e) { /* bỏ follow mà lỗi push thì kệ — việc chính đã xong */ }
  }

  /* ---- TRUNG TÂM THÔNG BÁO (chuông ở đầu trang) ----------------------------
     Theo dõi theo tài khoản/khách + registry. Kiểm tra chủ động khi mở
     hoặc quay lại tab, giới hạn 1 request/60 giây, không polling nền. */
  var notifDemoSeen = Object.create(null);
  var notifState = w.CZ_NOTIF_DEMO ? 'ready' : 'idle', notifLastCheck = 0, notifPending = null;
  /* Bản chụp mốc “đã xem” — dùng cho nút Hoàn tác trên toast sau khi
     “Đánh dấu đã xem” (một truyện hay tất cả). Chế độ tài khoản đọc/ghi lại
     đúng row follows qua dịch vụ tài khoản; bản khách localStorage; bản demo
     (port 8001) chỉ đảo trong bộ nhớ. */
  function notifSeenSnapshot() {
    if (w.CZ_NOTIF_DEMO) return Object.assign({}, notifDemoSeen);
    var personal = (w.CZPersonal || w.CZFollowPersonal);
    if (personal && (personal.mode() === 'server' || personal.mode() === 'guest') && personal.followMap) {
      try { return personal.followMap(); } catch (e) { return null; }
    }
    var m = jsonGet(LS.follow, {});
    return (m && typeof m === 'object' && !Array.isArray(m)) ? Object.assign({}, m) : {};
  }
  function notifSeenRestore(snap) {
    if (!snap) return;
    if (w.CZ_NOTIF_DEMO) { notifDemoSeen = Object.assign({}, snap); paintNotif(); return; }
    var personal = (w.CZPersonal || w.CZFollowPersonal);
    if (personal && (personal.mode() === 'server' || personal.mode() === 'guest') && personal.followMap) {
      var jobs = [];
      try {
        var now = personal.followMap() || {};
        Object.keys(now).forEach(function (slug) {
          if (Object.prototype.hasOwnProperty.call(snap, slug) && Number(snap[slug]) < Number(now[slug])) {
            jobs.push(personal.markFollowSeen(slug, Number(snap[slug])));
          }
        });
      } catch (e) {}
      var done = function () { paintNotif(); };
      if (jobs.length) Promise.all(jobs).then(done, done); else paintNotif();
      return;
    }
    /* legacy localStorage: giữ cả follow mới thêm trong lúc toast còn hiện */
    var cur = jsonGet(LS.follow, {});
    var out = (typeof snap === 'object') ? Object.assign({}, snap) : {};
    if (cur && typeof cur === 'object') Object.keys(cur).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(out, k)) out[k] = cur[k]; });
    jsonSet(LS.follow, out);
    paintNotif();
  }
  function refreshNotifications(force) {
    if (w.CZ_NOTIF_DEMO) { notifState = 'ready'; paintNotif(); return Promise.resolve(); }
    if (notifPending) return notifPending;
    /* force: người đọc vừa chủ ý quay lại trang (Back/bfcache) — bỏ qua ngưỡng 60 giây */
    if (!force && notifLastCheck && Date.now() - notifLastCheck < 60000) return Promise.resolve();
    notifLastCheck = Date.now();
    notifState = 'loading'; paintNotif();
    var ctl = w.AbortController ? new w.AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 9000) : null;
    // No fallback: an old snapshot must not masquerade as "no new chapters".
    var request = navigator.onLine === false ? Promise.reject(Error('offline')) :
      fetch(API ? API + '/api/registry' : '/data/registry.json', {
        cache: 'no-store', signal: ctl ? ctl.signal : undefined
      });
    notifPending = request.then(function (response) {
      if (!response || !response.ok) throw Error('load');
      return response.json();
    }).then(function (reg) {
      if (!reg || !Array.isArray(reg.lib)) throw Error('data');
      setReg(reg, API ? 'kv' : 'static');
      lsSet('ssochuz-reg', { t: Date.now(), v: reg });
      notifState = 'ready';
      /* registry vừa mới ⇒ các trang đang mở vẽ lại phần ăn theo registry
         (trang chủ đăng ký nghe `cz:registry`). Trước đây setReg() chỉ đổi
         bộ nhớ: chuông hiện số mới nhưng thẻ truyện trên trang vẫn cũ tới
         khi tải lại — đúng phàn nàn “quay lại tab vẫn số cũ”. */
      try { w.dispatchEvent(new Event('cz:registry')); } catch (e) {}
      // If already looking at a story, its update has been seen (not read).
      var match = location.pathname.match(/^\/truyen\/([^/]+)\/?$/);
      if (match) markFollowSeen(match[1]);
    }).catch(function () { notifState = 'error'; }).then(function () {
      if (timer) clearTimeout(timer);
      notifPending = null; paintNotif();
    });
    return notifPending;
  }
  d.addEventListener('visibilitychange', function () {
    if (!d.hidden) { refreshNotifications(); syncExistingPush(); }
  });
  w.addEventListener('online', function () { refreshNotifications(); syncExistingPush(); });
  function notifItems() {
    if (w.CZ_NOTIF_DEMO && Array.isArray(w.CZ_NOTIF_DEMO)) return w.CZ_NOTIF_DEMO.filter(function (it) { return it && it.n && !notifDemoSeen[it.n.slug]; });
    var fm = followMap(), out = [];
    Object.keys(fm).forEach(function (slug) {
      var n = findLib(slug);
      var c = n ? newChapters(n) : 0;
      if (n && c > 0) out.push({ n: n, c: c });
    });
    out.sort(function (a, b) { return byRecent(a.n, b.n); });
    return out;
  }

  /* ---- PHÍM CHO MENU THẢ XUỐNG Ở ĐẦU TRANG (ARIA APG · Menu Button) --------
     #czAuthMenu (tài khoản) và #czNotifMenu (chuông chương mới) đều khai
     role="menu" với các role="menuitem", nhưng trước nay chỉ có Esc + bấm
     ngoài: mở xong focus vẫn nằm ở nút, phím mũi tên không ăn, Esc đóng mà
     không trả focus về nút mở. Khai báo semantics của menu mà không hiện thực
     thì TỆ HƠN không khai báo — trình đọc màn hình đã hứa với người dùng một
     menu thật. APG quy định: mở là vào mục đầu tiên, ArrowDown/ArrowUp vòng
     quanh, Home/End về hai đầu, Esc đóng và trả focus về nút mở, Tab đóng rồi
     đi tiếp sang phần khác của trang.
     Chỉ áp khi role THẬT là "menu": paintNotif tự đổi #czNotifMenu sang
     role="status" khi đang tải hoặc khi rỗng, lúc đó nó là live region chứ
     không phải menu — dời focus vào một live region là sai. */
  var HDR_MENUS = { czAuthMenu: 'czAuthBtn', czNotifMenu: 'czNotifBtn' };
  function menuItemsOf(m) {
    if (!m || m.getAttribute('role') !== 'menu') return [];
    return Array.prototype.slice.call(m.querySelectorAll('[role="menuitem"]'))
      .filter(function (el) { return !el.disabled && !el.hidden; });
  }
  function closeHdrMenus() {
    for (var id in HDR_MENUS) {
      var m = d.getElementById(id), b = d.getElementById(HDR_MENUS[id]);
      if (m) m.classList.remove('on');
      if (b) b.setAttribute('aria-expanded', 'false');
    }
    d.body.classList.remove('authmenu-on');
  }
  /* dời focus vào mục đầu — gọi ngay khi mở và khi danh sách vừa vẽ xong */
  function openHdrMenu(id) {
    var it = menuItemsOf(d.getElementById(id));
    if (it.length) it[0].focus();
    return it.length > 0;
  }
  d.addEventListener('keydown', function (e) {
    var id = null, k = e.key;
    for (var key in HDR_MENUS) {
      var m0 = d.getElementById(key);
      if (m0 && m0.classList.contains('on')) { id = key; break; }
    }
    if (!id) return;
    var btn = d.getElementById(HDR_MENUS[id]);
    if (k === 'Escape') {
      e.preventDefault(); closeHdrMenus();
      if (btn) btn.focus();          /* APG: Esc phải trả focus về nút mở */
      return;
    }
    if (k === 'Tab') { closeHdrMenus(); return; }   /* KHÔNG preventDefault: để Tab đi tiếp */
    var it = menuItemsOf(d.getElementById(id));
    if (!it.length) return;
    var i = it.indexOf(d.activeElement), n = it.length;
    if (k === 'ArrowDown') { e.preventDefault(); it[i < 0 ? 0 : (i + 1) % n].focus(); }
    else if (k === 'ArrowUp') { e.preventDefault(); it[i < 0 ? n - 1 : (i - 1 + n) % n].focus(); }
    else if (k === 'Home') { e.preventDefault(); it[0].focus(); }
    else if (k === 'End') { e.preventDefault(); it[n - 1].focus(); }
  });

  function paintNotif() {
    var btn = d.getElementById('czNotifBtn'), menu = d.getElementById('czNotifMenu');
    if (!btn || !menu) return;
    var personalMode = (w.CZPersonal || w.CZFollowPersonal) && (w.CZPersonal || w.CZFollowPersonal).mode();
    var state = w.CZ_NOTIF_DEMO ? 'ready' : personalMode === 'loading' ? 'loading' : personalMode === 'error' ? 'error' : notifState;
    var items = notifItems(), total = 0, i;
    var fm = followMap();
    /* Tài khoản vừa sẵn sàng (server) thì một lần tải registry hỏng TRƯỚC ĐÓ không
       còn là lý do để cả khung đứng ở "Không tải được": danh sách theo dõi và số
       chương mới lúc này do dịch vụ tài khoản trả về, đã có mục để hiện. Giữ
       khung lỗi là bắt người dùng bấm "Thử lại" cho một việc đã xong. */
    if (state === 'error' && personalMode === 'server' && items.length) state = 'ready';
    for (i = 0; i < items.length; i++) total += items[i].c;
    var dot = d.getElementById('czNotifCount');
    if (dot) {
      if (total > 0) { dot.removeAttribute('hidden'); dot.textContent = total > 99 ? '99+' : String(total); }
      else { dot.setAttribute('hidden', ''); dot.textContent = ''; }
    }
    btn.classList.toggle('hasnew', total > 0);
    /* Nút đã tên “Thông báo chương mới” rồi, nên nhãn đầy đủ chỉ thêm SỐ trong
       ngoặc — nói lại “chương mới” lần nữa là đọc dư. */
    btn.setAttribute('aria-label', total > 0 ? ('Thông báo chương mới (' + total + ')') : 'Thông báo chương mới');
    /* đầu mục: một tiêu đề + con số tổng, KHÔNG lặp lại chữ "chương mới" ở từng dòng */
    /* role="menu" chỉ đặt khi trong khung THẬT SỰ có menuitem: tiêu đề và các
       trạng thái tải/trống/lỗi mang role="presentation" nên không phá
       aria-required-children; khung rỗng chuyển sang role="status" (aria-live). */
    var canManage = state === 'ready' && items.length > 0;
    var menuRole = (state === 'ready' && (items.length || pushReady())) ? 'menu' : 'status';
    var ctaRole = menuRole === 'menu' ? ' role="menuitem"' : '';
    var head = '<div class="nhead" role="presentation"><div class="nhead-main"><b>Chương mới</b>' +
      (canManage ? '<span class="nsum">' + items.length + ' truyện · ' + total + ' chương</span>' : '') + '</div>' +
      (canManage ? '<button type="button" class="nmarkall" role="menuitem">Đánh dấu đã xem</button>' : '') + '</div>';
    var body;
    if (state === 'loading') body = '<span class="sr-only">Đang tải…</span>' + [1, 2, 3].map(function () {
      return '<div class="skline" role="presentation"><span class="skc" aria-hidden="true"></span><span class="skt" aria-hidden="true"><i class="w82"></i><i class="w55"></i></span></div>';
    }).join('');
    else if (state === 'error') body = '<div class="nstatebox" role="presentation"><b>Không tải được thông báo</b><span>Kiểm tra kết nối rồi thử lại.</span><button class="nretry" type="button">Thử lại</button></div>';
    else if (!items.length) body = '<div class="nstatebox" role="presentation"><span class="nempty-icon">' + icon('bell') + '</span><b>Chưa có chương mới</b><span>Khi truyện bạn theo dõi cập nhật, chương mới sẽ hiện ở đây.</span><a class="nempty-cta" href="/"' + ctaRole + '>Khám phá truyện <span aria-hidden="true">→</span></a></div>';
    else body = items.map(function (it) {
      var n = it.n, im = coverSrc(n), when = timeAgo(upAt(n)), totalN = chaptersOf(n);
      var seen = Number(fm[n.slug]);
      var from = (isFinite(seen) && totalN > 0) ? Math.floor(seen) + 1 : 0;
      var range = '';
      if (from && from <= totalN) range = from === totalN ? ('Chương ' + totalN) : ('Chương ' + from + '–' + totalN);
      var meta = range ? (range + '<span class="nsep">·</span>' + esc(when)) : (esc(when) + ' · ' + it.c + ' chương mới');
      return '<div class="nrow" role="presentation"><a class="nrow-link" href="' + esc(storyURL(n.slug)) + '" data-notif-slug="' + esc(n.slug) + '" role="menuitem" aria-label="' + esc(n.title + ' — ' + it.c + ' chương mới, cập nhật ' + when) + '">' +
        '<span class="nth' + (im ? '' : ' noimg') + '">' +
          (im ? '<img src="' + esc(im) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '') + '</span>' +
        '<span class="ntx"><span class="ntitle">' + esc(n.title) + '</span><span class="nsub">' + meta + '</span></span>' +
        '<span class="nnum">+' + it.c + '</span></a>' +
        '<button type="button" class="nskip" role="menuitem" data-skip="' + esc(n.slug) + '" data-title="' + esc(n.title) + '" aria-label="Đánh dấu đã xem riêng: ' + esc(n.title) + '" title="Đánh dấu đã xem riêng truyện này"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>';
    }).join('');
    if (pushSubscribed === null && pushReady() && Notification.permission === 'granted') checkPushSub().then(paintNotif);
    var pushState = !pushReady() ? 'off'
      : Notification.permission === 'granted' ? (pushSubscribed === false ? 'off' : 'on')
      : Notification.permission === 'denied' ? 'denied' : 'off';
    var pushTxt = pushState === 'on' ? 'Bật' : pushState === 'denied' ? 'Đã chặn' : 'Tắt';
    var footer = pushReady() ? '<div class="nfoot" role="presentation"><button type="button" class="npush' + (pushState === 'denied' ? ' npush-denied' : '') + '" role="menuitem" aria-pressed="' + (pushState === 'on') + '">' +
      '<span class="st" aria-hidden="true"></span><span class="npush-label">Thông báo đẩy: <b>' + pushTxt + '</b></span>' +
      '</button><a href="/my-space" role="menuitem" class="nshelf">Tủ truyện <span aria-hidden="true">→</span></a></div>' : '';
    menu.innerHTML = head + body + (state === 'ready' ? footer : '');
    menu.setAttribute('role', menuRole);
    if (menu.classList.contains('on') && d.activeElement === btn) openHdrMenu('czNotifMenu');
    var retry = menu.querySelector('.nretry');
    if (retry) retry.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); notifLastCheck = 0; notifState = 'idle'; refreshNotifications(); });
    var markAll = menu.querySelector('.nmarkall');
    if (markAll) markAll.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      var itemsNow = notifItems();
      if (!itemsNow.length) return;
      var snap = notifSeenSnapshot();
      var count = itemsNow.length;
      if (w.CZ_NOTIF_DEMO) { itemsNow.forEach(function (it) { notifDemoSeen[it.n.slug] = true; }); paintNotif(); }
      else itemsNow.forEach(function (it) { markFollowSeen(it.n.slug); });
      toast('Đã đánh dấu đã xem ' + count + ' truyện', 'ok', { actionLabel: 'Hoàn tác', onAction: function () { notifSeenRestore(snap); } });
    });
    Array.prototype.forEach.call(menu.querySelectorAll('[data-skip]'), function (skipBtn) {
      skipBtn.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var slug = skipBtn.getAttribute('data-skip');
        var title = skipBtn.getAttribute('data-title') || slug;
        var snap = notifSeenSnapshot();
        if (w.CZ_NOTIF_DEMO) { notifDemoSeen[slug] = true; paintNotif(); }
        else markFollowSeen(slug);
        toast('Đã xem: ' + title, 'ok', { actionLabel: 'Hoàn tác', onAction: function () { notifSeenRestore(snap); } });
      });
    });
    Array.prototype.forEach.call(menu.querySelectorAll('[data-notif-slug]'), function (row) {
      row.addEventListener('click', function (e) {
        var slug = row.getAttribute('data-notif-slug'); e.stopPropagation();
        if (w.CZ_NOTIF_DEMO) { e.preventDefault(); notifDemoSeen[slug] = true; paintNotif(); }
        else markFollowSeen(slug);
      });
    });
    var pushAction = menu.querySelector('.npush');
    if (pushAction) pushAction.addEventListener('click', function () {
      if (Notification.permission === 'denied') { toast('Thông báo đang bị chặn — bật lại trong cài đặt trang của trình duyệt.', 'err'); return; }
      if (Notification.permission === 'granted') {
        if (pushEnabled()) pushUnsubscribe().then(function () { toast('Đã tắt thông báo đẩy', 'ok'); paintNotif(); });
        else pushSubscribe().then(function (r) { if (r === 'err') toast('Không bật được thông báo. Kiểm tra kết nối rồi thử lại.', 'err'); else { toast('Đã bật thông báo chương mới', 'ok'); paintNotif(); } });
        return;
      }
      closeNotif();
      var bellButton = d.getElementById('czNotifBtn'); if (bellButton) bellButton.focus();
      showPushPrompt();
    });
  }
  function closeNotif() {
    var m = d.getElementById('czNotifMenu'), b = d.getElementById('czNotifBtn');
    if (m) m.classList.remove('on');
    if (b) b.setAttribute('aria-expanded', 'false');
  }
  /* quay lại trang (Back/bfcache) thì vẽ lại badge — truyện vừa đọc đã tắt huy hiệu */
  w.addEventListener('pageshow', function () { paintNotif(); });

  /* ---- THÍCH: mỗi chương một phiếu thích riêng --------------------------
     Bệnh cũ: thích lưu theo BỘ (ssochuz-like-<slug>) nên thích chương 1 xong thì
     sang chương 2 nút vẫn "Đã thích" và bấm vào lại thành BỎ thích. Giờ khoá lưu
     là ssochuz-like-<slug>-<chương>; thích cả bộ (nút ở trang truyện) dùng khoá cũ. */
  function likeKey(n, ch) {
    var slug = (n && n.slug) || (typeof n === 'string' ? n : '');
    var c = Math.max(0, parseInt(ch, 10) || 0);
    return LS.like + slug + (c > 0 ? '-' + c : '');
  }
  function isLiked(n, ch) { return safeGet(likeKey(n, ch)) === '1'; }
  function toggleLike(n, ch) {
    var on = !isLiked(n, ch);
    safeSet(likeKey(n, ch), on ? '1' : '0');
    return on;
  }
  /* danh sách chương đã thích + có thích cả bộ không (để hiện ở mục My Space) */
  function likedChapters(n) {
    var slug = (n && n.slug) || '';
    var out = [];
    if (!slug) return out;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i) || '';
        if (k.indexOf(LS.like + slug + '-') !== 0) continue;
        var c = parseInt(k.slice((LS.like + slug + '-').length), 10);
        if (c > 0 && localStorage.getItem(k) === '1') out.push(c);
      }
    } catch (e) {}
    return out.sort(function (a, b) { return a - b; });
  }
  function likedCount(n) { return likedChapters(n).length + (isLiked(n, 0) ? 1 : 0); }
  /* số phiếu đang có (từ KV) của một chương / của cả bộ — chưa có số thì trả 0 */
  function likeCount(n, ch) {
    var st = statsOf(n);
    if (!st) return 0;
    var c = Math.max(0, parseInt(ch, 10) || 0);
    if (c > 0) return Number((st.chapVotes || {})[String(c)]) || 0;
    return Number(st.votes) || 0;
  }
  /* ---- ĐÁNH DẤU chương (thẻ bookmark) — khác với "lưu vào tủ" (icon tủ sách) ---- */
  function marks(n) { var a = jsonGet(LS.mark + (n && n.slug), []); return Array.isArray(a) ? a : []; }
  function toggleMark(n, ch) {
    var a = marks(n), i = a.indexOf(ch);
    if (i >= 0) a.splice(i, 1); else a.push(ch);
    jsonSet(LS.mark + n.slug, a);
    return i < 0;
  }
  function chaptersRead(n) {   /* số chương đã đi qua, suy từ tiến độ thật */
    var p = progress(n); return p > 0 ? p : 0;
  }

  /* ---- THỐNG KÊ ĐỌC CÁ NHÂN (N10) -----------------------------------------
     Chỉ lưu TRONG MÁY (localStorage `ssochuz-mystats`), không gửi lên Worker,
     không phát sinh request/ghi KV nào. Đếm MỘT chương khi:
       · đọc cuộn tới ≥ 90% trang chương (chế độ cuộn), hoặc
       · bấm Chương tiếp theo (next) — xem như đã đọc xong chương hiện tại.
     Mỗi chương một bộ chỉ tính 1 lần/ngày (khoá trong `days`).
     Dọn dữ liệu cũ hơn 90 ngày để localStorage không phình. */
  var LS_STATS = 'ssochuz-mystats';
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());   /* yyyymmdd — theo múi giờ máy đọc */
  }
  function myStats() {
    var o = jsonGet(LS_STATS, null);
    if (!o || !o.days || typeof o.days !== 'object') o = { days: {} };
    if (!o.total && o.total !== 0) o.total = 0;
    return o;
  }
  function myStatsSave(o) { jsonSet(LS_STATS, o); }
  /* “đọc xong 1 chương”: chỉ tính khi chuỗi khoá chưa có ngày hôm nay */
  function myReadAdd(slug, ch) {
    slug = String(slug || '').trim();
    if (!slug) return false;
    var o = myStats(), key = dayKey();
    var row = o.days[key] || (o.days[key] = { s: {} });
    var c = String(ch > 0 ? 'c' + Math.max(1, parseInt(ch, 10)) : 'x');
    if (row.s[slug + ':' + c]) return false;   /* đã tính chương này hôm nay */
    row.s[slug + ':' + c] = 1;
    o.total = (parseInt(o.total, 10) || 0) + 1;
    /* giữ lại tối đa 90 ngày gần nhất để bộ nhớ máy không lớn dần mãi */
    var ks = Object.keys(o.days).sort();
    while (ks.length > 90) delete o.days[ks.shift()];
    myStatsSave(o);
    return true;
  }
  /* trả về {total, today, streak, week:[n,n,n,n,n,n,n], last} cho giao diện My Space */
  function myReadSummary() {
    var o = myStats();
    var total = parseInt(o.total, 10) || 0;
    var todayK = dayKey();
    var today = 0, last = '';
    var byDay = {};
    Object.keys(o.days).forEach(function (k) {
      var t = 0, row = o.days[k];
      Object.keys(row.s || {}).forEach(function (kk) { if (row.s[kk]) t += 1; });
      byDay[k] = t;
      if (t > 0) { last = k > (last || '') ? k : last; }
    });
    today = byDay[todayK] || 0;
    /* streak = số ngày liên tiếp có đọc tính lùi từ hôm qua (hôm nay chưa chốt) */
    var streak = today > 0 ? 1 : 0;
    var t0 = new Date(); t0.setHours(12, 0, 0, 0);
    var ONE = 86400000;
    t0.setTime(t0.getTime() - ONE);                       /* bắt đầu từ hôm qua */
    for (var g = 0; g < 800; g++) {
      var kk = dayKey(t0);
      if (byDay[kk] > 0) { streak += 1; t0.setTime(t0.getTime() - ONE); }
      else break;
    }
    /* 7 ngày (hôm nay → 6 ngày trước) cho biểu đồ cột */
    var week = [], cur = new Date(); cur.setHours(12, 0, 0, 0);
    for (var i = 6; i >= 0; i--) {
      var dd = new Date(cur.getTime() - i * ONE);
      var kk = dayKey(dd);
      week.push({ d: dd, k: kk, n: byDay[kk] || 0 });
    }
    return { total: total, today: today, streak: streak, week: week, last: last };
  }

  /* cài đặt đọc — 2 font (serif/sans), nền TỐI duy nhất, lưu ở `ssochuz-reader`.
     Hàng reaction cuối chương luôn bật nên không còn công tắc ở đây. */
  /* §1.41 — width mặc định 720 → 680px. Số đo: Literata trên data/book có
     advance trung bình 0,479 em nên 720px − 48px lề = 672px ra ~78 ký tự/dòng
     (ngoài dải 60–75 của Material 3 / Butterick); 680 − 48 = 632px ra ~73. */
  var RD_DEF = {
    size: 18, font: 'serif', line: 1.85, para: 1.05, theme: 'toi', width: 680, justify: 0
  };
  var RD_FONTS = { serif: 1, sans: 1 };
  var RD_THEMES = { toi: 1 };
  function rdGet() {
    var cur = jsonGet(LS.read, {}) || {};
    if (typeof cur !== 'object' || Array.isArray(cur)) cur = {};
    /* Bỏ các công tắc 1.19.0 đã ngừng dùng khỏi cấu hình cũ. Đặc biệt
       react:0 của người đọc phiên bản trước không được ẩn sticker nữa. */
    /* 'mode' (cuộn/phân trang) ngừng dùng từ đợt này: cấu hình cũ còn giữ
       mode:'paged' cũng phải rơi xuống cuộn liên tục như máy chưa từng bật. */
    ['react', 'bionic', 'term', 'zen', 'brick', 'sfx', 'mode'].forEach(function (key) { delete cur[key]; });
    if (cur.font && !RD_FONTS[cur.font]) {
      cur.font = (cur.font === 'sans' || cur.font === 'bevn' || cur.font === 'roboto' || cur.font === 'inter' || cur.font === 'arial') ? 'sans' : 'serif';
    }
    /* §1.41 — ba mức cột đổi 640/720/900 → 640/680/820 (đo lại bằng ký tự/dòng
       thật, xem tests/t_rd_measure.js). Cấu hình lưu trong máy người đọc phải đi
       theo, nhưng theo ĐÚNG Ý họ chứ không phải theo con số:
       · 720 là MẶC ĐỊNH cũ ⇒ máy còn giữ 720 là máy chưa từng chỉnh cột, cho rơi
         về mặc định mới. Xoá khoá thay vì ghi 680 để lần đổi mặc định sau không
         phải thêm một nhánh di dời nữa.
       · 900 là mức 'Rộng' cũ ⇒ họ ĐÃ chủ động chọn rộng, nên dời sang 'Rộng' mới
         820. Để nguyên 900 thì cột vẫn rộng nhưng trong bảng cài đặt KHÔNG nút nào
         đang sáng (900 không còn là mức nào cả) — người đọc tưởng mình chưa chọn gì.
       · 640 ('Hẹp') giữ nguyên: mức đó không đổi nên không được đụng vào. */
    if (cur.width === 720) delete cur.width;
    else if (cur.width === 900) cur.width = 820;
    /* cấu hình cũ (kem/sang/xam/sepia…) đều dồn về tối */
    cur.theme = 'toi';
    return Object.assign({}, RD_DEF, cur);
  }
  function rdSet(o) {
    var v = Object.assign(rdGet(), o || {});
    jsonSet(LS.read, v);
    /* Ai đang nghe cấu hình đọc thì biết ngay trong lượt này — khỏi phải tải
       lại trang mới thấy thay đổi. Sự kiện chỉ mang ĐÚNG khoá vừa đổi nên nơi
       nghe không phải so sánh cả object. */
    try {
      Object.keys(o || {}).forEach(function (k) {
        d.dispatchEvent(new CustomEvent('cz:setting', { detail: { key: k, value: v[k], settings: v } }));
      });
    } catch (e) {}
    return v;
  }

  /* NỀN TỐI LÀ DUY NHẤT: giữ tên hàm cho nơi khác gọi, nhưng nó chỉ khoá
     <html data-theme="dark"> — không đọc localStorage, nên máy từng lưu "light"
     cũng vào thẳng nền tối. */
  function themeInit() {
    d.documentElement.setAttribute('data-theme', 'dark');
    themeMeta();
    return 'dark';
  }
  /* Thanh trình duyệt điện thoại tô theo <meta name="theme-color">. Không cập nhật
     nó thì lật sang nền tối mà thanh địa chỉ vẫn trắng — đúng cái cảm giác “lệch
     pha” trong lúc cả trang đang chuyển cảnh. Đọc thẳng TOKEN (không đọc
     backgroundColor đã tính) để lấy màu ĐÍCH ngay trong frame đầu tiên, thay vì
     giá trị đang dở chuyển tiếp; trang đọc thì lấy theo nền đọc (--rd-bg). */
  function themeMeta() {
    var m = d.querySelector('meta[name="theme-color"]');
    if (!m) return;
    var rd = !!(d.body && d.body.classList.contains('reading'));
    var c = '';
    try {
      c = (w.getComputedStyle(rd ? d.body : d.documentElement).getPropertyValue(rd ? '--rd-bg' : '--bg') || '').trim();
    } catch (e) {}
    if (!/^(#|rgb|hsl)/i.test(c)) c = '#14110e';
    if (m.getAttribute('content') !== c) m.setAttribute('content', c);
  }
  /* Không còn gì để lật. Giữ hàm rỗng (trả 'dark') cho nơi còn gọi tới. */
  function themeToggle() {
    d.documentElement.setAttribute('data-theme', 'dark');
    themeMeta();
    return 'dark';
  }

  /* ======================= 3. BỘ ICON ================================== */
  /* Bộ icon SVG từ Tabler Icons (tabler.io) — bộ outline, giấy phép MIT.
     Tất cả icon được nhúng trong mã phát hành, không tải font / CSS / JS
     icon từ bên ngoài. MoMo là hình thương hiệu riêng vì Tabler chưa có icon
     tương ứng. Muốn đổi icon: sửa MAP trong tools/gen_icons_tabler.mjs rồi
     chạy lại: node tools/gen_icons_tabler.mjs */
  var P = {
    search: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0" /> <path d="M21 21l-6 -6" /></g>',
    book: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0" /> <path d="M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0" /> <path d="M3 6l0 13" /> <path d="M12 6l0 13" /> <path d="M21 6l0 13" /></g>',
    library: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M7 5.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666" /> <path d="M4.012 7.26a2.005 2.005 0 0 0 -1.012 1.737v10c0 1.1 .9 2 2 2h10c.75 0 1.158 -.385 1.5 -1" /> <path d="M11 7h5" /> <path d="M11 10h6" /> <path d="M11 13h3" /></g>',
    home: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M5 12l-2 0l9 -9l9 9l-2 0" /> <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7" /> <path d="M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6" /></g>',
    trophy: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M8 21l8 0" /> <path d="M12 17l0 4" /> <path d="M7 4l10 0" /> <path d="M17 4v8a5 5 0 0 1 -10 0v-8" /> <path d="M3 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /> <path d="M17 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /></g>',
    calendar: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12" /> <path d="M16 3v4" /> <path d="M8 3v4" /> <path d="M4 11h16" /> <path d="M11 15h1" /> <path d="M12 15v3" /></g>',
    film: '<g stroke-width="1.422" transform="translate(-2.31 -2.31) scale(1.1925)"><path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12" /> <path d="M8 4l0 16" /> <path d="M16 4l0 16" /> <path d="M4 8l4 0" /> <path d="M4 16l4 0" /> <path d="M4 12l16 0" /> <path d="M16 8l4 0" /> <path d="M16 16l4 0" /></g>',
    tv: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 9a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2l0 -9" /> <path d="M16 3l-4 4l-4 -4" /></g>',
    users: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" /> <path d="M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2" /> <path d="M16 3.13a4 4 0 0 1 0 7.75" /> <path d="M21 21v-2a4 4 0 0 0 -3 -3.85" /></g>',
    pen: '<g stroke-width="1.363" transform="translate(-2.519 -3.354) scale(1.2447)"><path d="M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4" /> <path d="M13.5 6.5l4 4" /></g>',
    play: '<g stroke-width="1.6" transform="translate(-2.31 -0.72) scale(1.06)"><path d="M7 4v16l13 -8l-13 -8" /></g>',
    bookmark: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M18 7v14l-6 -4l-6 4v-14a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4" /></g>',
    shelf: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M15 10v11l-5 -3l-5 3v-11a3 3 0 0 1 3 -3h4a3 3 0 0 1 3 3" /> <path d="M11 3h5a3 3 0 0 1 3 3v11" /></g>',
    user: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0" /> <path d="M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2" /></g>',
    logout: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M14 8v-2a2 2 0 0 0 -2 -2h-7a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2 -2v-2" /> <path d="M9 12h12l-3 -3" /> <path d="M18 15l3 -3" /></g>',
    shield: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3" /></g>',
    pulse: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 12h4.5l1.5 -6l4 12l2 -9l1.5 3h4.5" /></g>',
    inbox: '<g stroke-width="1.422" transform="translate(-2.31 -2.31) scale(1.1925)"><path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12" /> <path d="M4 13h3l3 3h4l3 -3h3" /></g>',
    history: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M12 8l0 4l2 2" /> <path d="M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5" /></g>',
    wand: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M6 21l15 -15l-3 -3l-15 15l3 3" /> <path d="M15 6l3 3" /> <path d="M9 3a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2" /> <path d="M19 13a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2" /></g>',
    heart: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572" /></g>',
    share: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M13 4v4c-6.575 1.028 -9.02 6.788 -10 12c-.037 .206 5.384 -5.962 10 -6v4l8 -7l-8 -7" /></g>',
    check: '<g stroke-width="1.533" transform="translate(-1.833 -1.28) scale(1.1067)"><path d="M5 12l5 5l10 -10" /></g>',
    moon: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008" /></g>',
    sun: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" /> <path d="M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7" /></g>',
    x: '<g stroke-width="1.226" transform="translate(-4.6 -4.6) scale(1.3833)"><path d="M18 6l-12 12" /> <path d="M6 6l12 12" /></g>',
    star: '<g stroke-width="1.773" transform="translate(0.531 1.004) scale(0.9563)"><path d="M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873l-6.158 -3.245" /></g>',
    fire: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M12 10.941c2.333 -3.308 .167 -7.823 -1 -8.941c0 3.395 -2.235 5.299 -3.667 6.706c-1.43 1.408 -2.333 3.294 -2.333 5.588c0 3.704 3.134 6.706 7 6.706c3.866 0 7 -3.002 7 -6.706c0 -1.712 -1.232 -4.403 -2.333 -5.588c-2.084 3.353 -3.257 3.353 -4.667 2.235" /></g>',
    list: '<g stroke-width="1.333" transform="translate(-3.9 -3.27) scale(1.272)"><path d="M9 6l11 0" /> <path d="M9 12l11 0" /> <path d="M9 18l11 0" /> <path d="M5 6l0 .01" /> <path d="M5 12l0 .01" /> <path d="M5 18l0 .01" /></g>',
    left: '<g stroke-width="1.2" transform="translate(-5.04 -5.04) scale(1.42)"><path d="M15 6l-6 6l6 6" /></g>',
    right: '<g stroke-width="1.2" transform="translate(-5.04 -5.04) scale(1.42)"><path d="M9 6l6 6l-6 6" /></g>',
    up: '<g stroke-width="1.2" transform="translate(-5.04 -5.04) scale(1.42)"><path d="M6 15l6 -6l6 6" /></g>',
    down: '<g stroke-width="1.2" transform="translate(-5.04 -5.04) scale(1.42)"><path d="M6 9l6 6l6 -6" /></g>',
    gear: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065" /> <path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" /></g>',
    expand: '<g stroke-width="1.422" transform="translate(-2.31 -2.31) scale(1.1925)"><path d="M4 8v-2a2 2 0 0 1 2 -2h2" /> <path d="M4 16v2a2 2 0 0 0 2 2h2" /> <path d="M16 4h2a2 2 0 0 1 2 2v2" /> <path d="M16 20h2a2 2 0 0 0 2 -2v-2" /></g>',
    thumb: '<g stroke-width="1.511" transform="translate(-0.907 -1.471) scale(1.1224)"><path d="M7 11v8a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1h3a4 4 0 0 0 4 -4v-1a2 2 0 0 1 4 0v5h3a2 2 0 0 1 2 2l-1 5a2 3 0 0 1 -2 2h-7a3 3 0 0 1 -3 -3" /></g>',
    chat: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M21 14l-3 -3h-7a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1h9a1 1 0 0 1 1 1v10" /> <path d="M14 15v2a1 1 0 0 1 -1 1h-7l-3 3v-10a1 1 0 0 1 1 -1h2" /></g>',
    alert: '<g stroke-width="1.778" transform="translate(0.551 1.189) scale(0.9541)"><path d="M12 9v4" /> <path d="M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0" /> <path d="M12 16h.01" /></g>',
    eye: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0" /> <path d="M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6" /></g>',
    clock: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /> <path d="M12 7v5l3 3" /></g>',
    menu: '<g stroke-width="1.52" transform="translate(-1.44 -1.44) scale(1.12)"><path d="M4 8l16 0" /> <path d="M4 16l16 0" /></g>',
    plus: '<g stroke-width="1.43" transform="translate(-2.229 -2.229) scale(1.1857)"><path d="M12 5l0 14" /> <path d="M5 12l14 0" /></g>',
    trash: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M4 7l16 0" /> <path d="M10 11l0 6" /> <path d="M14 11l0 6" /> <path d="M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12" /> <path d="M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3" /></g>',
    edit: '<g stroke-width="1.511" transform="translate(-2.029 -0.907) scale(1.1223)"><path d="M7 7h-1a2 2 0 0 0 -2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2 -2v-1" /> <path d="M20.385 6.585a2.1 2.1 0 0 0 -2.97 -2.97l-8.415 8.385v3h3l8.385 -8.415" /> <path d="M16 5l3 3" /></g>',
    refresh: '<g stroke-width="1.422" transform="translate(-2.31 -2.31) scale(1.1925)"><path d="M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4" /> <path d="M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4" /></g>',
    download: '<g stroke-width="1.511" transform="translate(-1.468 -2.029) scale(1.1224)"><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2" /> <path d="M7 11l5 5l5 -5" /> <path d="M12 4l0 12" /></g>',
    upload: '<g stroke-width="1.511" transform="translate(-1.468 -2.029) scale(1.1224)"><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2" /> <path d="M7 9l5 -5l5 5" /> <path d="M12 4l0 12" /></g>',
    cloud: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M6.657 18c-2.572 0 -4.657 -2.007 -4.657 -4.483c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.913 0 3.464 1.56 3.464 3.486c0 1.927 -1.551 3.487 -3.465 3.487h-11.878" /></g>',
    key: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0" /> <path d="M15 9h.01" /></g>',
    lock: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6" /> <path d="M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0" /> <path d="M8 11v-4a4 4 0 1 1 8 0v4" /></g>',
    link: '<g stroke-width="1.422" transform="translate(-2.311 -2.312) scale(1.1927)"><path d="M9 15l6 -6" /> <path d="M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464" /> <path d="M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463" /></g>',
    filter: '<g stroke-width="1.511" transform="translate(-1.468 -2.029) scale(1.1224)"><path d="M4 4h16v2.172a2 2 0 0 1 -.586 1.414l-4.414 4.414v7l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227" /></g>',
    grid: '<g stroke-width="1.422" transform="translate(-2.31 -2.31) scale(1.1925)"><path d="M4 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4" /> <path d="M14 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4" /> <path d="M4 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4" /> <path d="M14 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4" /></g>',
    rows: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M13 5h8" /> <path d="M13 9h5" /> <path d="M13 15h8" /> <path d="M13 19h5" /> <path d="M3 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4" /> <path d="M3 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4" /></g>',
    info: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /> <path d="M12 9h.01" /> <path d="M11 12h1v4h1" /></g>',
    cloud2: '<g stroke-width="1.778" transform="translate(0.552 0.552) scale(0.954)"><path d="M9.58 5.548c.24 -.11 .492 -.207 .752 -.286c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.913 0 3.464 1.56 3.464 3.486c0 .957 -.383 1.824 -1.003 2.454m-2.997 1.033h-11.343c-2.572 -.004 -4.657 -2.011 -4.657 -4.487c0 -2.475 2.085 -4.482 4.657 -4.482c.13 -.582 .37 -1.128 .7 -1.62" /> <path d="M3 3l18 18" /></g>',
    chart: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 3v18h18" /> <path d="M7 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /> <path d="M17 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /> <path d="M12 15a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /> <path d="M10.16 10.62l2.34 2.88" /> <path d="M15.088 13.328l2.837 -4.586" /></g>',
    save: '<g stroke-width="1.422" transform="translate(-2.31 -2.31) scale(1.1925)"><path d="M6 4h10l4 4v10a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2" /> <path d="M10 14a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /> <path d="M14 4l0 4l-6 0l0 -4" /></g>',
    sparkle: '<g stroke-width="1.778" transform="translate(0.553 0.552) scale(0.954)"><path d="M17.8 19.817l-2.172 1.138a.392 .392 0 0 1 -.568 -.41l.415 -2.411l-1.757 -1.707a.389 .389 0 0 1 .217 -.665l2.428 -.352l1.086 -2.193a.392 .392 0 0 1 .702 0l1.086 2.193l2.428 .352a.39 .39 0 0 1 .217 .665l-1.757 1.707l.414 2.41a.39 .39 0 0 1 -.567 .411l-2.172 -1.138" /> <path d="M6.2 19.817l-2.172 1.138a.392 .392 0 0 1 -.568 -.41l.415 -2.411l-1.757 -1.707a.389 .389 0 0 1 .217 -.665l2.428 -.352l1.086 -2.193a.392 .392 0 0 1 .702 0l1.086 2.193l2.428 .352a.39 .39 0 0 1 .217 .665l-1.757 1.707l.414 2.41a.39 .39 0 0 1 -.567 .411l-2.172 -1.138" /> <path d="M12 9.817l-2.172 1.138a.392 .392 0 0 1 -.568 -.41l.415 -2.411l-1.757 -1.707a.389 .389 0 0 1 .217 -.665l2.428 -.352l1.086 -2.193a.392 .392 0 0 1 .702 0l1.086 2.193l2.428 .352a.39 .39 0 0 1 .217 .665l-1.757 1.707l.414 2.41a.39 .39 0 0 1 -.567 .411l-2.172 -1.138" /></g>',
    clock2: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" /> <path d="M12 12l3 2" /> <path d="M12 7v5" /></g>',
    mail: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10" /> <path d="M3 7l9 6l9 -6" /></g>',
    heart_hand: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572" /> <path d="M12 6l-3.293 3.293a1 1 0 0 0 0 1.414l.543 .543c.69 .69 1.81 .69 2.5 0l1 -1a3.182 3.182 0 0 1 4.5 0l2.25 2.25" /> <path d="M12.5 15.5l2 2" /> <path d="M15 13l2 2" /></g>',
    donate: '<g stroke-width="1.601" transform="translate(-0.704 -1.764) scale(1.0592)"><path d="M13 19l-1 1l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 0 1 8.785 4.444" /> <path d="M21 15h-2.5a1.5 1.5 0 0 0 0 3h1a1.5 1.5 0 0 1 0 3h-2.5" /> <path d="M19 21v1m0 -8v1" /></g>',
    copy: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666" /> <path d="M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1" /></g>',
    pencil: '<g stroke-width="1.363" transform="translate(-2.519 -3.354) scale(1.2447)"><path d="M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4" /> <path d="M13.5 6.5l4 4" /></g>',
    book_open: '<g stroke-width="1.422" transform="translate(-2.31 -2.31) scale(1.1925)"><path d="M19 4v16h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h12" /> <path d="M19 16h-12a2 2 0 0 0 -2 2" /> <path d="M9 8h6" /></g>',
    user_circle: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" /> <path d="M9 10a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" /> <path d="M6.168 18.849a4 4 0 0 1 3.832 -2.849h4a4 4 0 0 1 3.834 2.855" /></g>',
    lock_open: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -6" /> <path d="M11 16a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" /> <path d="M8 11v-5a4 4 0 0 1 8 0" /></g>',
    hourglass: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M6.5 7h11" /> <path d="M6.5 17h11" /> <path d="M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1" /> <path d="M6 4v2a6 6 0 1 0 12 0v-2a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1" /></g>',
    shield_off: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M17.67 17.667a12 12 0 0 1 -5.67 3.333a12 12 0 0 1 -8.5 -15c.794 .036 1.583 -.006 2.357 -.124m3.128 -.926a11.997 11.997 0 0 0 3.015 -1.95a12 12 0 0 0 8.5 3a12 12 0 0 1 -1.116 9.376" /> <path d="M3 3l18 18" /></g>',
    google: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M20.945 11a9 9 0 1 1 -3.284 -5.997l-2.655 2.392a5.5 5.5 0 1 0 2.119 6.605h-4.125v-3h7.945" /></g>',
    bell: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6" /> <path d="M9 17v1a3 3 0 0 0 6 0v-1" /></g>',
    yoga: '<g stroke-width="1.511" transform="translate(-1.468 -0.907) scale(1.1224)"><path d="M4 20h4l1.5 -3" /> <path d="M17 20l-1 -5h-5l1 -7" /> <path d="M4 10l4 -1l4 -1l4 1.5l4 1.5" /> <path d="M10.007 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /></g>',
    terminal: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M8 9l3 3l-3 3" /> <path d="M13 15l3 0" /> <path d="M3 6a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2l0 -12" /></g>',
    brain: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M15.5 13a3.5 3.5 0 0 0 -3.5 3.5v1a3.5 3.5 0 0 0 7 0v-1.8" /> <path d="M8.5 13a3.5 3.5 0 0 1 3.5 3.5v1a3.5 3.5 0 0 1 -7 0v-1.8" /> <path d="M17.5 16a3.5 3.5 0 0 0 0 -7h-.5" /> <path d="M19 9.3v-2.8a3.5 3.5 0 0 0 -7 0" /> <path d="M6.5 16a3.5 3.5 0 0 1 0 -7h.5" /> <path d="M5 9.3v-2.8a3.5 3.5 0 0 1 7 0v10" /></g>',
    dice: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14" /> <path d="M8 8.5a.5 .5 0 1 0 1 0a.5 .5 0 1 0 -1 0" /> <path d="M15 8.5a.5 .5 0 1 0 1 0a.5 .5 0 1 0 -1 0" /> <path d="M15 15.5a.5 .5 0 1 0 1 0a.5 .5 0 1 0 -1 0" /> <path d="M8 15.5a.5 .5 0 1 0 1 0a.5 .5 0 1 0 -1 0" /></g>',
    wall: '<g stroke-width="1.422" transform="translate(-2.31 -2.31) scale(1.1925)"><path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12" /> <path d="M4 8h16" /> <path d="M20 12h-16" /> <path d="M4 16h16" /> <path d="M9 4v4" /> <path d="M14 8v4" /> <path d="M8 12v4" /> <path d="M16 12v4" /> <path d="M11 16v4" /></g>',
    volume: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M15 8a5 5 0 0 1 0 8" /> <path d="M17.7 5a9 9 0 0 1 0 14" /> <path d="M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5" /></g>',
    sparkles: '<g stroke-width="1.511" transform="translate(-0.907 -1.468) scale(1.1224)"><path d="M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6" /></g>',
    pause: '<g stroke-width="1.4" transform="translate(-2.537 -2.537) scale(1.2114)"><path d="M6 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12" /> <path d="M14 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12" /></g>',
    tag: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M6.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" /> <path d="M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3" /></g>',
    database: '<g stroke-width="1.6" transform="translate(-0.72 -0.72) scale(1.06)"><path d="M4 6a8 3 0 1 0 16 0a8 3 0 1 0 -16 0" /> <path d="M4 6v6a8 3 0 0 0 16 0v-6" /> <path d="M4 12v6a8 3 0 0 0 16 0v-6" /></g>',
    rss: '<g stroke-width="1.422" transform="translate(-2.31 -2.31) scale(1.1925)"><path d="M4 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" /> <path d="M4 4a16 16 0 0 1 16 16" /> <path d="M4 11a9 9 0 0 1 9 9" /></g>',
    momo: '<g stroke-width="1.422" transform="translate(-2.31 -2.31) scale(1.1925)"><rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.4 12c0-2 1.6-3.6 3.6-3.6s3.6 1.6 3.6 3.6-1.6 3.6-3.6 3.6S8.4 14 8.4 12z"/><circle cx="12" cy="12" r="1.2"/></g>'
  };

  function icon(name, cls) {
    var p = P[name] || P.info;
    return '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }

  /* ======================= 4. TIỆN ÍCH ================================= */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  /* Rút gọn đoạn chữ dài cho thẻ truyện, hero và meta description: khép ở dấu câu
     khi còn chỗ, không được thì cắt ở khoảng trắng (không cắt cứng theo ký tự).
     Cùng luật với syn_teaser() trong tools/sync_blogger.py. */
  function teaser(text, limit) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    var lim = parseInt(limit, 10) || 200;
    if (s.length <= lim) return s;
    var head = s.slice(0, lim);
    var m = Math.max(head.lastIndexOf('.'), head.lastIndexOf('!'), head.lastIndexOf('?'));
    if (m >= Math.floor(lim * 0.55)) return s.slice(0, m + 1).trim();
    return head.slice(0, head.lastIndexOf(' ')).replace(/[\s,;:·|-]+$/, '') + '…';
  }
  function authorFix(a) {
    return String(a || '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(/^salmonlover$/i, 'SalmonLover');
  }
  function num(n) { return (Number(n) || 0).toLocaleString('vi-VN'); }
  /* `updated` trong registry là NGÀY (YYYY-MM-DD) theo giờ Việt Nam — xem
     vnDay() trong worker/cms.js. Vì thế chuỗi ngày phải đọc là 00:00 +07:00 và
     in theo múi giờ Việt Nam, KHÔNG để JS hiểu thành 00:00 UTC (UTC+0) rồi in
     ra ngày hôm trước trên máy đặt múi giờ khác. Bản cũ vừa in lệch ngày vừa
     tính “x ngày trước” lệch nửa ngày: đăng lúc 1 giờ sáng hôm nay vẫn hiện
     “1 ngày trước” như hôm qua. */
  function dayMs(s) {
    var t = String(s == null ? '' : s).trim();
    if (!t) return 0;
    var x = new Date(t.length <= 10 ? t + 'T00:00:00+07:00' : t).getTime();
    return isNaN(x) ? 0 : x;
  }
  function vnToday(ms) {
    var d = new Date((Number(ms) || Date.now()) + 7 * 3600e3);
    return d.toISOString().slice(0, 10);
  }
  /* Mốc Date ĐÃ CỘNG +07:00 — đọc getUTCDate()/getUTCDay()/getUTCMonth() ra
     LỊCH VIỆT NAM trên mọi máy. Tuyệt đối không dùng getDate()/getDay() vì ở
     máy đặt múi giờ Asia/Ho_Chi_Minh sẽ cộng +07:00 lần thứ hai. */
  function vnNow(ms) {
    return new Date((Number(ms) || Date.now()) + 7 * 3600e3);
  }
  function dateVN(s) {
    if (!s) return '—';
    var t = dayMs(s);
    if (!t) return String(s);
    var d = new Date(t + 7 * 3600e3);
    /* in bằng UTC sau khi đã cộng 7 giờ: cùng một kết quả trên MỌI máy, không
       phụ thuộc múi giờ người đọc (trước đây máy đặt UTC-5 thấy ngày lùi 1) */
    return String(d.getUTCDate()).padStart(2, '0') + '/' +
      String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear();
  }
  function dateShort(s) {
    if (!s) return '—';
    var t = dayMs(s);
    if (!t) return String(s);
    var d = new Date(t + 7 * 3600e3);
    return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }
  function timeAgo(s) {
    var t = dayMs(s);
    if (!t) return '—';
    /* ngày lịch (không kèm giờ): so theo NGÀY Việt Nam, không theo mili-giây.
       Hôm nay → “hôm nay”, hôm qua → “hôm qua”, cũ hơn → “N ngày trước”. */
    if (String(s).trim().length > 10) {
      /* có GIỜ trong chuỗi (updatedAt ISO của Worker): dưới 1 giờ → “vừa xong”,
         trong ngày → “N giờ trước” — đúng cảm giác “vừa xuất bản là lên liền” */
      var diff = Date.now() - t;
      if (diff < 3600e3) return 'vừa xong';
      if (diff < 864e5) return Math.floor(diff / 3600e3) + ' giờ trước';
    }
    /* từ 1 ngày trở lên: quy về ngày LỊCH Việt Nam cho CẢ hai dạng — trước đây
       chuỗi có giờ dùng mili-giây nên “hôm qua” hiện “1 ngày trước”, hai dòng
       cạnh nhau cùng một mốc mà hai nhãn khác nhau. */
    var back = Math.round((dayMs(vnToday()) - dayMs(vnToday(t))) / 864e5);
    if (back === 0) return 'hôm nay';
    if (back === 1) return 'hôm qua';
    if (back > 1 && back < 30) return back + ' ngày trước';
    return dateShort(s);
  }
  /* Mốc “vừa cập nhật” của một bộ, tính bằng MILI-GIÂY để so TỨC THỜI:
     · `updatedAt` (ISO UTC) = GIỜ PHÚT chương mới lên sóng — Worker ghi từ bản
       này (xem bumpUpdated): hai bộ cùng ngày vẫn biết bộ nào lên sóng sau,
       mục “Mới cập nhật” hết cảnh nhảy theo số chương.
     · thiếu thì lấy `updated` (ngày VN) — dữ liệu cũ.
     Lấy MỐC LỚN NHẤT để bản ghi `updated` tương lai (nhập tay) vẫn đứng
     đúng chỗ “tương lai”, không bị updatedAt mới ghi kéo lùi. */
  function upMs(n) {
    if (!n) return 0;
    var tIso = Date.parse(String(n.updatedAt || '')) || 0;
    return Math.max(tIso, dayMs(n.updated));
  }
  /* chuỗi ngày-giờ “mới nhất đang có” của bộ — đưa vào timeAgo() */
  function upAt(n) {
    if (!n) return '';
    var tIso = Date.parse(String(n.updatedAt || '')) || 0;
    return tIso >= dayMs(n.updated) ? String(n.updatedAt || n.updated || '') : String(n.updated || n.updatedAt || '');
  }
  /* so “mới trước”: mốc thời gian thật, cùng mốc thì nhiều chương trước */
  function byRecent(a, b) {
    return (upMs(b) - upMs(a)) || ((Number(b && b.chapters) || 0) - (Number(a && a.chapters) || 0));
  }
  function statusCls(s) {
    return /hoàn thành|full/i.test(s || '') ? 'done' : /sắp|chưa|tạm dừng/i.test(s || '') ? 'soon' : 'run';
  }
  /* ba tình trạng duy nhất, dùng cùng chữ trên mọi trang */
  var STATUS_LABEL = { done: 'Hoàn thành', run: 'Đang cập nhật', soon: 'Sắp ra mắt' };
  function statusLabel(s) {
    if (s === 'done' || s === 'run' || s === 'soon') return STATUS_LABEL[s];
    return STATUS_LABEL[statusCls(s)] || 'Đang cập nhật';
  }
  /* ký hiệu icon cho từng tình trạng (dùng chung bộ Tabler trong var P):
       done → check (đã xong), run → refresh (đang ra tiếp), soon → hourglass (sắp ra).
     Thẻ lưới chỉ hiện icon (gọn, không đè lên huy hiệu 18+); chữ đầy đủ vẫn nằm
     trong title + aria-label để trỏ chuột và trình đọc màn hình đọc được. */
  var STATUS_ICON = { done: 'check', run: 'refresh', soon: 'hourglass' };
  function statusIcon(s) {
    var k = (s === 'done' || s === 'run' || s === 'soon') ? s : statusCls(s);
    return STATUS_ICON[k] || 'clock';
  }
  function words(html) {
    var t = String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    return t ? t.split(' ').length : 0;
  }
  function storyURL(slug) { slug = String(slug||'').trim(); if (!slug) return '/truyen/'; return '/truyen/' + encodeURIComponent(slug) + '/'; }
  function readURL(slug, ch) { return storyURL(slug) + (ch ? 'chuong-' + ch + '/' : ''); }
  function slugify(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  /* fold(): chữ thường, BỎ DẤU tiếng Việt, đ→d, giữ nguyên khoảng trắng/dấu câu —
     để so khớp "không dấu" (01/12/2026, mục 2.2): người đọc gõ "vo hoanh hon"
     vẫn ra “Vợ Hoanh Hôn”. Khác slugify: không đổi thành chuỗi slug nên vị trí
     khớp trong chuỗi gốc gần như nguyên vẹn (chỉ lệch số dấu đã bỏ). */
  function fold(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  }
  function qs(name) {
    try { return new URLSearchParams(location.search).get(name); } catch (e) { return null; }
  }
  /* tải một tệp JSON về máy — có đường lùi cho trình duyệt cũ / môi trường thiếu Blob */
  function download(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'application/json' });
      if (!w.URL || typeof w.URL.createObjectURL !== 'function') throw new Error('no-blob');
      var a = d.createElement('a');
      a.href = w.URL.createObjectURL(blob);
      a.download = name;
      d.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { try { w.URL.revokeObjectURL(a.href); } catch (e) {} }, 4000);
      return true;
    } catch (e) {
      try {
        var url = 'data:application/json;charset=utf-8,' + encodeURIComponent(text);
        var b = d.createElement('a');
        b.href = url; b.download = name; b.target = '_blank';
        d.body.appendChild(b); b.click(); b.remove();
        return true;
      } catch (e2) {
        toast('Trình duyệt chặn tải tệp. Sao chép nội dung trong bảng.');
        return false;
      }
    }
  }
  function copy(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { toast(okMsg || 'Đã sao chép liên kết'); return true; })
        .catch(function () { toast(text); return false; });
    }
    toast(text);
    return Promise.resolve(false);
  }
    /* ---- SỐ CHƯƠNG THẬT (đối chiếu từ kho chương) ---------------------------
     Registry là bản chép tay nên dễ lệch số: Worker tự đếm lại mỗi lần ghi một
     bộ (kèm /api/recount cho admin); web mở bộ nào thì đối chiếu bộ đó và nhớ
     trong máy (`ssochuz-realcounts`).
     ⚠ Số đã nhớ PHẢI kèm mốc thời gian đối chiếu ({n, t}) và chỉ thắng registry
     khi mốc đó MUỘN HƠN mốc lên sóng của bộ (upMs = updatedAt/updated do Worker
     ghi lúc có chương mới). Bản cũ lưu số TRƠN không mốc và norm() lấy nó đè
     registry mãi mãi ⇒ máy từng vào truyện lúc 41 chương thì trang chủ hiện
     41 kể cả khi Worker đã lên 42 cả tuần trước; phải bấm vào truyện cho nó
     đối chiếu lại rồi quay ra mới thấy đúng — đúng lỗi chủ trang báo 31/12.
     Bản trơn cũ coi như hết hạn ngay (không biết đối chiếu lúc nào) nên máy
     đang dính tự khỏi khi bản sửa này lên, không cần xoá dữ liệu trong máy. */
  var LS_REAL = 'ssochuz-realcounts';
  var realMap = null, realRaw = null;   /* realRaw: chuỗi thô lần đọc trước — tab/trang
                           khác vừa ghi (vd trang truyện đối chiếu xong) thì đọc lại
                           ngay, khỏi phải tải lại trang — kể cả quay lại bằng Back
                           bằng bfcache (giữ nguyên bộ nhớ cũ của trang chủ) */
  function realCounts() {
    var raw = safeGet(LS_REAL);
    if (realMap == null || raw !== realRaw) {
      var m = jsonGet(LS_REAL, {});
      realMap = (m && typeof m === 'object') ? m : {};
      realRaw = raw;
    }
    return realMap;
  }
  /* 1 dòng đã nhớ: {n, t} — bản cũ là số trơn ⇒ null (không mốc giờ ⇒ không tin) */
  function realEntry(slug) {
    var v = realCounts()[slug];
    if (!v || typeof v !== 'object') return null;
    var t = parseInt(v.t, 10) || 0;
    return t > 0 ? { n: parseInt(v.n, 10) || 0, t: t } : null;
  }
  /* Số thật để hiển thị cho 1 bộ, hoặc null nếu bản nhớ không còn tin được:
     đối chiếu TRƯỚC mốc bộ lên chương mới nhất (upMs) ⇒ chương mới đã làm số
     nhớ cũ, registry — Worker tự đếm lại mỗi lần ghi bộ — phải thắng. `row`
     là dòng registry đang chuẩn hoá; thiếu thì tìm trong memo.reg. */
  function realCount(slug, row) {
    var e = realEntry(slug);
    if (!e) return null;
    var r = row;
    if (!r && memo.reg && Array.isArray(memo.reg.lib)) {
      r = memo.reg.lib.find(function (x) { return x && x.slug === slug; }) || null;
    }
    if (r && e.t < upMs(r)) return null;
    return e.n;
  }
  /* gọi sau khi tải xong 1 bộ: real = số chương thật trong kho */
  function reconcileCount(n, real) {
    var slug = typeof n === 'string' ? n : (n && n.slug);
    real = parseInt(real, 10);
    if (!slug || !(real >= 0)) return false;
    var m = realCounts();
    var before = m[slug];
    var wasN = (before && typeof before === 'object') ? (parseInt(before.n, 10) || 0)
      : (before == null ? null : (parseInt(before, 10) || 0));
    var changed = wasN !== real;
    /* sửa luôn bản registry đang nằm trong bộ nhớ để mọi khối vẽ lại cho đúng */
    var reg = memo.reg;
    if (reg && reg.lib) {
      reg.lib.forEach(function (x) {
        if (!x || x.slug !== slug) return;
        var was = Number(x.chapters) || 0;
        /* Số chương thật TĂNG = vừa có chương mới. Worker đã ghi `updated` cho
           registry, nhưng máy người đọc có thể còn bản registry cũ trong
           localStorage / cache của service worker: số chương thì trang này tự
           sửa được (reconcile), còn NGÀY thì không — nên cũng phải sửa, không
           thì thẻ truyện hiện “42 chương” mà ngày vẫn của tháng trước. Chỉ
           tiến, không lùi. */
        if (real > was) {
          var today = vnToday();
          if (String(x.updated || '').slice(0, 10) < today) x.updated = today;
          /* mốc GIỜ luôn đẩy theo để sắp xếp “Mới cập nhật” nhận ra ngay cả khi
             registry trong máy còn cũ (chỉ tiến, không lùi) */
          var iso = new Date().toISOString();
          if (String(x.updatedAt || '') < iso) x.updatedAt = iso;
        }
        if (was !== real) {
          x.chapters = real;
          x.countFixed = true;
          /* cập nhật nhãn: nếu chưa có planned thì 29/29, nếu có planned lớn hơn thì 29/planned,
             nếu là 0 thì 0/— */
          var planned = parseInt(x.planned || x.declared || 0, 10) || 0;
          if (real === 0 && planned === 0) x.countLabel = '0/—';
          else x.countLabel = real + '/' + Math.max(real, planned || real);
          x.count = x.countLabel;
        }
      });
    }
    /* nhớ số thật KÈM mốc giờ — ghi SAU khi sửa dòng registry ở trên để mốc
       không đứng TRƯỚC updatedAt vừa bị đẩy lên trong cùng lượt đối chiếu
       (rơi vào cổng hết hạn ở realCount() là số vừa nhớ bị bỏ ngay). Ghi cả
       khi số không đổi: đối chiếu lại hôm nay là bằng chứng mới cho hôm nay. */
    m[slug] = { n: real, t: Date.now() };
    jsonSet(LS_REAL, m);   /* realRaw lệch chuỗi thô ngay ⇒ lần đọc sau tự nạp lại */
    libCache = null;
    if (changed) {
      try { w.dispatchEvent(new CustomEvent('cz:count', { detail: { slug: slug, chapters: real } })); } catch (e) {}
    }
    return changed;
  }
  function couplesOf(n) {
    if (!n) return [];
    var raw = Array.isArray(n)
      ? n
      : (Array.isArray(n.couples) && n.couples.length ? n.couples : String(typeof n === 'string' ? n : (n.couple || '')).split(/\s*[,;\n]+\s*/));
    var out = [], seen = {};
    /* 10/12/2026 — "Waifah x Tonkhaw x Yoghurt x Pang" KHÔNG phải một cặp:
       ai đó gõ ba dấu "x" liền thành một chuỗi (đúng ca trên site: bộ
       oxytoxin hiện một couple 4 người, bốn cặp thật biến mất). Một chuỗi
       nhiều "x" là DANH SÁCH cặp bị gõ thiếu dấu phẩy ⇒ cắt theo từng cặp.
       Cặp thật luôn đúng hai vế, nên chỉ cắt khi số vế là CHẴN. */
    raw.forEach(function (c0) {
      String(c0 == null ? '' : c0)
        .split(/\s*[,;\n]+\s*/)
        .forEach(function (c) {
          var parts = String(c || '').split(/\s+[x×]\s+|\s*[x×]\s*/i).filter(function (v) { return v.trim(); });
          var pieces = (parts.length > 2 && parts.length % 2 === 0)
            ? parts.reduce(function (acc, v, i) { if (i % 2 === 0) acc.push([v]); else acc[acc.length - 1].push(v); return acc; }, [])
            : [parts];
          pieces.forEach(function (pp) {
            var s = String(pp.join(' x ') || '').replace(/\s+/g, ' ').trim();
            if (!s) return;
            var k = s.toLowerCase();
            if (!seen[k]) { seen[k] = 1; out.push(s); }
          });
        });
    });
    return out;
  }
  /* Thể loại của một bộ (mục 2.1, 01/12/2026): admin nhập "Ngôn tình, Học đường"
     và registry lưu `genre` là MẢNG chuỗi. Bản cũ có thể còn chuỗi "A, B" nên
     nhận cả hai dạng; lọc trống và trùng nhau (so không dấu) rồi giữ đúng thứ
     tự nhập — thể loại chính luôn đứng đầu. Chưa nhập ⇒ mảng rỗng, mọi nơi
     (thẻ, bộ lọc, ô tìm) phải chịu được rỗng. */
  function genresOf(n) {
    var raw = n && n.genre;
    var arr = Array.isArray(raw) ? raw : (raw ? String(raw).split(',') : []);
    var out = [], seen = {};
    arr.forEach(function (g) {
      g = String(g == null ? '' : g).replace(/\s+/g, ' ').trim();
      if (!g) return;
      var k = fold(g);
      if (!seen[k]) { seen[k] = 1; out.push(g); }
    });
    return out;
  }
  /* chuẩn hoá 1 bộ trong registry thành dạng dùng chung cho mọi trang */
  function norm(n) {
    var o = Object.assign({}, n || {});
    o.title = String(o.title || '').trim();
    o.author = authorFix(o.author);
    o.couples = couplesOf(o);
    o.couple = o.couples.join(', ');
    /* số chương ÂM (import hỏng, sửa tay sai) từng lọt nguyên vào nhãn
       "-3/-3" và lên thẻ truyện; mọi con số hiển thị phải >= 0. */
    o.chapters = Math.max(0, parseInt(o.chapters, 10) || 0);
    /* số chương đã đối chiếu từ kho chương thật thắng nhãn cũ trong registry —
       CHỈ khi lần đối chiếu đó muộn hơn mốc bộ lên chương mới nhất (xem
       realCount): đối chiếu cũ hơn chương mới thì registry mới thắng, không
       để số của tuần trước đè số hôm nay. */
    var rc = realCount(o.slug, o);
    if (rc != null && rc !== o.chapters) { o.chapters = rc; o.countFixed = true; }
    o.is18 = !!o.is18;
    /* cờ khóa mật mã (bản 1.10.0): registry chỉ mang CỜ `lock:1` — mật mã/băm
       nằm riêng trong bản ghi book trên KV, web không bao giờ thấy. */
    o.locked = o.lock === 1 || o.lock === true;
    o.statusCls = statusCls(o.status);
    o.status = statusLabel(o.status);
    /* nhãn: nếu chưa có hoặc là dạng "0 chương" thì tạo lại cho đúng (0/— hoặc 29/29) */
    var rawLabel = String(o.countLabel || o.count || '').trim();
    if (!rawLabel || /chương/i.test(rawLabel)) {
      if (o.chapters === 0) rawLabel = '0/—';
      else {
        var p = parseInt(o.planned || o.declared || 0, 10) || 0;
        rawLabel = o.chapters + '/' + Math.max(o.chapters, p || o.chapters);
      }
    }
    o.countLabel = rawLabel;
    var parts = String(o.countLabel || '').split('/');
    /* nhãn rác "-3/-3" ⇒ declared âm; kẹp lại để "N chương" không âm */
    var second = String(parts[1] || '').trim();
    if (second === '—' || second === '' || second === '-') o.declared = o.chapters;
    else o.declared = Math.max(o.chapters, parseInt(second, 10) || 0);
    /* đã đối chiếu số thật thì đừng để nhãn "29/30" cũ làm người đọc tưởng còn thiếu */
    if (rc != null) {
      var planned = parseInt(o.planned, 10) || 0;
      o.declared = Math.max(o.chapters, planned || 0);
      /* đồng bộ lại nhãn cho khớp */
      if (o.chapters === 0) o.countLabel = '0/—';
      else o.countLabel = o.chapters + '/' + (o.declared || o.chapters);
    }
    /* Sắp ra mắt 0 chương thì nhãn 0/— là đúng, không phải thiếu */
    if (o.chapters === 0 && o.statusCls === 'soon' && !/^\d+\/\d+$/.test(o.countLabel)) {
      if (o.countLabel !== '0/—') {
        var pl = parseInt(o.planned || 0, 10) || 0;
        o.countLabel = pl > 0 ? ('0/' + pl) : '0/—';
        o.declared = pl || 0;
      }
    }
    o.url = storyURL(o.slug);
    o.canRead = o.chapters > 0;
    return o;
  }
  /* “10 chương”, hoặc “9/10 chương” khi thẻ truyện ghi tổng dự kiến nhiều hơn số đã đăng */
  function countText(n) {
    if (!n) return '0 chương';
    var c = parseInt(n.chapters, 10) || 0, d = parseInt(n.declared, 10) || 0;
    if (c === 0 && (String(n.countLabel || '').indexOf('—') >= 0 || d === 0)) {
      /* truyện chưa ra: hiện đúng nhãn gốc (0/— hoặc 0/18) cho rõ */
      var lbl = String(n.countLabel || '').trim();
      if (/^\d+\/—$/.test(lbl) || /^\d+\/\d+$/.test(lbl)) return lbl;
      return '0 chương';
    }
    return d > c ? (c + '/' + d + ' chương') : (c + ' chương');
  }

  /* ======================= 5. THÔNG BÁO & HỘP THOẠI ==================== */
  /* Thời lượng hiệu dụng: đọc từ token CSS (--t, --t-close) để đóng hộp thoại
     đúng lúc animation xong; máy bật “giảm chuyển động” thì coi như tức thì. */
  function ms(name, fallback) {
    if (reduce) return 0;
    try {
      var v = getComputedStyle(d.documentElement).getPropertyValue(name).trim();
      var n = parseFloat(v);
      if (!n) return fallback;
      return /ms$/.test(v) ? n : n * 1000;
    } catch (e) { return fallback; }
  }
  function toastBox() {
    var b = d.getElementById('toasts');
    if (!b) {
      b = d.createElement('div'); b.id = 'toasts'; b.className = 'toasts';
      /* trình đọc màn hình phải đọc được thông báo, không chỉ hiện cho mắt */
      b.setAttribute('role', 'status'); b.setAttribute('aria-live', 'polite'); b.setAttribute('aria-atomic', 'false');
      d.body.appendChild(b);
    }
    return b;
  }
  /* Toasts stay brief, accessible, and actionable; third argument is optional. */
  function toast(msg, kind, options) {
    options = options || {};
    var b = toastBox(), el = d.createElement('div');
    var k = kind === 'err' || kind === 'error' ? 'err' : kind === 'ok' || kind === 'success' ? 'ok' : '';
    el.className = 'toast' + (k ? ' ' + k : '');
    var toastIcon = k === 'err' ? 'alert' : k === 'ok' ? 'check' : 'info';
    var iconWrap = d.createElement('span'); iconWrap.innerHTML = icon(toastIcon, 'i-s'); el.appendChild(iconWrap.firstElementChild);
    var text = d.createElement('span'); text.className = 'ttx'; text.textContent = String(msg == null ? '' : msg); el.appendChild(text);
    if (options.actionLabel && typeof options.onAction === 'function') {
      var action = d.createElement('button'); action.type = 'button'; action.className = 'toast-action';
      action.textContent = options.actionLabel; action.addEventListener('click', function () { options.onAction(); dismiss(); }); el.appendChild(action);
    }
    b.appendChild(el);
    while (b.children.length > 3) { var old = b.firstElementChild; if (old === el) break; old.remove(); }
    requestAnimationFrame(function () { el.classList.add('in'); });
    var duration = Number(options.durationMs) || (k === 'err' || options.actionLabel ? 5000 : 3500), timer;
    function dismiss() {
      if (el._gone) return;
      el._gone = true; el.classList.remove('in'); el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.remove(); }, ms('--t-close', 150) + 60);
    }
    function pause() { clearTimeout(timer); }
    function resume() { if (!el._gone) { clearTimeout(timer); timer = setTimeout(dismiss, duration); } }
    timer = setTimeout(dismiss, duration);
    el.addEventListener('mouseenter', pause); el.addEventListener('mouseleave', resume);
    el.addEventListener('focusin', pause);
    el.addEventListener('focusout', function (e) { if (!el.contains(e.relatedTarget)) resume(); });
  }
  /* Các phần tử nhận focus được bên trong một hộp thoại — dùng cho vòng Tab.
     Lọc cả [hidden] và aria-hidden="true" vì focus vào phần tử ẩn là rơi vào hố. */
  function dialogFocusables(root) {
    var sel = 'a[href],button:not([disabled]),textarea:not([disabled]),' +
      'input:not([type="hidden"]):not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
    return Array.prototype.slice.call(root.querySelectorAll(sel))
      .filter(function (el) { return !el.hidden && el.getAttribute('aria-hidden') !== 'true'; });
  }
  function modal(id, html, opt) {
    opt = opt || {};
    var m = d.getElementById(id);
    if (!m) {
      m = d.createElement('div'); m.id = id; m.className = 'modal'; d.body.appendChild(m);
      m.addEventListener('click', function (e) {
        if (e.target.classList.contains('scrim') || e.target.closest('[data-close]')) close();
      });
      d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && m.classList.contains('on')) close(); });
      /* APG Dialog (Modal) · WCAG 2.4.3 Focus Order. `aria-modal="true"` là một
         LỜI HỨA với công nghệ trợ giúp rằng nội dung phía sau bất hoạt; APG cảnh
         báo thẳng — “đánh dấu modal mà không cư xử như modal thì người dùng những
         công nghệ đó chịu hậu quả nặng”, và “thêm aria-modal KHÔNG tự tạo ra việc
         giam focus”. Trước nay Tab vẫn đi tuột ra trang phía sau ⇒ lời hứa sai.
         Nay vòng Tab/Shift+Tab quanh .box (Shift+Tab ở mục đầu thì về mục cuối).
         Nghe ở DOCUMENT chứ không phải ở m: nếu focus đã lọt ra ngoài hộp thoại
         thì sự kiện keydown không đi QUA m, gắn trên m sẽ không bao giờ bắt được
         đúng trường hợp cần cứu nhất. (Handler Esc sẵn có cũng nghe ở document.) */
      d.addEventListener('keydown', function (e) {
        if (e.key !== 'Tab' || !m.classList.contains('on')) return;
        var b = m.querySelector('.box');
        if (!b) return;
        var list = dialogFocusables(b);
        if (!list.length) { e.preventDefault(); return; }
        var a = d.activeElement;
        if (e.shiftKey && (a === list[0] || !b.contains(a))) { e.preventDefault(); list[list.length - 1].focus(); }
        else if (!e.shiftKey && (a === list[list.length - 1] || !b.contains(a))) { e.preventDefault(); list[0].focus(); }
      });
    }
    function close() {
      if (m._closing || !m.classList.contains('on')) return;
      m._closing = true;
      m.classList.add('closing');                                       /* chạy nhịp đóng 150ms */
      var wait = ms('--t-close', 150);
      setTimeout(function () {
        m.classList.remove('on');
        m.classList.remove('closing');
        m._closing = false;
        /* trả tiêu điểm về nút đã mở hộp thoại, để người dùng bàn phím không bị lạc */
        if (m._back && m._back.focus && d.contains(m._back)) { try { m._back.focus({ preventScroll: true }); } catch (e) { m._back.focus(); } }
        if (opt.onClose) opt.onClose();
      }, wait);
    }
    m.innerHTML = '<div class="scrim"></div><div class="box" role="dialog" aria-modal="true">' + html + '</div>';
    /* APG Dialog (Modal) · WCAG 4.1.2: hộp thoại PHẢI có tên truy cập. Cả 8 hộp
       thoại của kho này (Xác nhận, Đăng nhập, Cắt ảnh đại diện, Báo lỗi chữ,
       Bật thông báo, Cài app, Tất cả reaction, Nội dung 18+) đều có tiêu đề sẵn
       trong .mh h4 mà .box thì không trỏ vào đâu ⇒ trình đọc màn hình chỉ rao
       “hộp thoại” trống không. Nối TỰ ĐỘNG ở đây để khỏi phải sửa tay 8 chỗ, và
       để hộp thoại nào thêm về sau cũng tự có tên. */
    var dbox = m.querySelector('.box');
    var dhead = dbox && dbox.querySelector('.mh h1, .mh h2, .mh h3, .mh h4, h1, h2, h3, h4');
    if (dbox) {
      if (dhead) { dhead.id = m.id + '-title'; dbox.setAttribute('aria-labelledby', dhead.id); }
      else dbox.removeAttribute('aria-labelledby');
    }
    m._closing = false;
    m.classList.add('on');
    if (opt.shake) shake(m.querySelector('.box'));
    /* đưa tiêu điểm vào ô đầu tiên (bàn phím dùng được ngay, không phải Tab từ đầu trang).
       Đợt 1.32: ô đầu tiên KHÔNG phải lúc nào cũng là ô nên bấm — hộp 18+ mở ra mà
       tiêu điểm rơi vào nút XÁC NHẬN thì một phím Enter vô tình mở khoá nội dung
       người lớn. Ai cần chỉ định chỗ rơi tiêu điểm thì đánh dấu [data-autofocus]. */
    m._back = d.activeElement;
    var first = m.querySelector('[data-autofocus]') ||
      m.querySelector('input:not([type=hidden]),textarea,select,button:not([data-close])');
    if (first && !reduce) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) {} }, 40);
    else if (first) { try { first.focus({ preventScroll: true }); } catch (e) {} }
    m._close = close;
    return m;
  }
  function closeModal(id) {
    var m = d.getElementById(id);
    if (m && m._close) m._close();
  }
  function confirmBox(text, okLabel) {
    return new Promise(function (res) {
      var done = false;
      function finish(v) { if (!done) { done = true; res(v); } }
      var m = modal('czConfirm',
        '<div class="mh"><h4>Xác nhận</h4></div><div class="mb" style="white-space:pre-line">' + esc(text) + '</div>' +
        '<div class="mf"><button class="btn ghost" data-close>Huỷ</button>' +
        '<button class="btn pri" id="czOk">' + esc(okLabel || 'Đồng ý') + '</button></div>',
        { onClose: function () { finish(false); } });
      m.querySelector('#czOk').addEventListener('click', function () { finish(true); m._close(); });
    });
  }

  /* URL bìa bền: không dùng blob:/data:. Ảnh Worker dạng /api/img/… được
     ghép với CZ_API để homepage/thẻ truyện vẫn hiện sau khi refresh. */
  /* G7: bìa đã sao lưu thành tệp tĩnh (/assets/covers/, Pages không tính băng
     thông) thì dùng tệp đó; data-fb vẫn là LINK GỐC nên tệp lỗi còn rơi về được.
     Danh sách khoá nằm sẵn trong bundle — không tốn thêm request nào. */
  function coverSrc(n, preferred) {
    var raw = coverRaw(n, preferred);
    return mirrorPath(raw, COVER_KEYS) || raw;
  }
  function coverRaw(n, preferred) {
    var img = '';
    if (typeof n === 'string') img = n;
    else if (n) img = preferred || n.thumb || n.slide || n.cover_image_url || n.cover || '';
    img = String(img || '').trim();
    if (!img || /^blob:/i.test(img) || /^data:/i.test(img)) {
      if (n && typeof n === 'object' && n.slide && n.slide !== preferred && n.slide !== n.thumb) {
        img = String(n.slide || '').trim();
      } else img = '';
    }
    if (!img || /^blob:/i.test(img) || /^data:/i.test(img)) return '';
    if (API && /^\/api\/img\//i.test(img)) return String(API).replace(/\/+$/, '') + img;
    return img;
  }
  function bookCover(n, opts) {
    opts = opts || {};
    var img = coverSrc(n, opts.src);
    var alt = opts.alt || (n && n.coverAlt) || ('Bìa ' + ((n && n.title) || ''));
    var w = opts.width || 300, h = opts.height || 450;
    if (!img) return '';
    return '<img src="' + esc(img) + '"' + coverFB(n, img) + ' alt="' + esc(alt) + '"' +
      (opts.eager ? ' fetchpriority="high"' : ' loading="lazy"') +
      ' decoding="async" referrerpolicy="no-referrer" width="' + w + '" height="' + h + '">';
  }
  /* thuộc tính ảnh bìa dự phòng: đang dùng thumb thì dự phòng là slide
     (chỉ khi hai ảnh khác nhau) — imgSettle đọc data-fb này khi ảnh lỗi */
  function coverFB(n, img) {
    if (!n) return '';
    var fb;
    if (img && img.indexOf(MIRROR_DIR) === 0) {
      /* dự phòng của tệp sao lưu = đúng link gốc đã sinh ra nó (thumb hoặc slide) */
      fb = [coverRaw(n), coverRaw(n, n.slide)].filter(function (u) { return mirrorPath(u, COVER_KEYS) === img; })[0] || '';
    } else fb = coverSrc(n, n.slide);
    if (!fb || fb === img) return '';
    return ' data-fb="' + esc(fb) + '"';
  }
  /* ======================= 6. THẺ TRUYỆN & DẢI ========================= */
  function card(n, opts) {
    opts = opts || {};
    if (!n || !n.slug) return '<div class="card off" title="Thiếu slug — sửa trong trang quản trị">' +
      '<div class="th noimg"><span class="pill soon"><span class="d"></span>thiếu slug</span></div>' +
      '<h3>' + esc((n&&n.title)||'—') + '</h3><div class="cb">' + esc((n&&n.author)||'') + '</div></div>';
    var pg = progress(n), pct = n.chapters ? Math.min(100, Math.round(pg / n.chapters * 100)) : 0;
    var img = coverSrc(n);
    /* thẻ lưới: tình trạng là KÝ HIỆU TRÒN ở góc trái bìa; “Mới” là BOOKMARK thả
       từ cạnh trên-phải (đuôi cắt chữ V, chữ xếp dọc); 18+ nằm ở hàng chân bìa
       cạnh số chương. Ba thứ ba góc nên không bao giờ chồng nhau.
       Chữ tình trạng đầy đủ vẫn có trong title/aria-label. */
    var stCls = n.statusCls || 'run';
    var stLab = statusLabel(n.statusCls || n.status);
    /* thẻ bọc thêm .cardwrap để giữ chỗ cho huy hiệu “N chương mới” phủ ở góc
       bìa (nút chuông theo dõi đã chuyển vào trang truyện cho gọn) */
    return '<div class="cardwrap"><a class="card" href="' + esc(storyURL(n.slug)) + '" data-t="' + esc(n.title) + '" title="' + esc(n.title) + '">' +
      '<div class="th' + (img ? ' skel' : '') + '">' +
      (img ? '<img src="' + esc(img) + '"' + coverFB(n, img) + ' alt="Bìa ' + esc(n.title) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="300" height="450">' : '') +
      '<span class="scrim"></span>' +
      /* Tình trạng = VIÊN CHỮ (chấm màu + tên) thay cho vòng tròn icon 28px phát
         sáng: không phải nhớ “vòng xanh là gì”, và cùng một hệ với số chương/18+
         ở chân bìa (cùng cao, cùng bo, cùng nền tối mờ). */
      '<span class="spill t-' + stCls + '" title="' + esc(stLab) + '" aria-label="Tình trạng: ' + esc(stLab) + '" role="img"><i class="d"></i>' + esc(stLab) + '</span>' +
      (n.fresh ? '<span class="nw-bookmark"><span>MỚI</span></span>' : '') +
      (n.locked ? '<span class="lock-bookmark" title="Truyện có mật mã — bấm vào để nhập mật mã và đọc" aria-label="Truyện có mật mã">' + icon('lock', 'i-s') + '</span>' : '') +
      followBadge(n) +
      /* chưa có chương thì KHÔNG in “0/—” nữa — tình trạng “Sắp ra mắt” đã nói đủ */
      '<span class="foot">' + (parseInt(n.chapters, 10) ? '<span class="ch">' + esc(countText(n)) + '</span>' : '') +
        (n.is18 ? '<span class="b18">18+</span>' : '') + '</span>' +
      (pct ? '<span class="bar"><i style="width:' + pct + '%"></i></span>' : '') +
      '</div>' +
      '<h3>' + esc(n.title) + '</h3>' +
      /* dòng dưới tên truyện là TÁC GIẢ; couple có chỗ riêng ở bộ lọc, hero và trang truyện. */
      '<div class="cb">' + esc(n.author || n.couple || '') + '</div>' +
      '</a>' +
      /* dòng meta nằm NGOÀI liên kết thẻ (01/12): nhãn thể loại là link riêng
         (không lồng <a> trong <a>) — bấm để lọc thư viện; “+N” mở tab Thông tin
         của trang truyện. Năm không còn là một phần liên kết — chấp nhận. */
      cardMeta(n) + '</div>';
  }
  /* dòng "2026 · [Ngôn tình] [+2]" (mục 2.1; 01/12 đổi từ chuỗi "A, B, C" sang
     nhãn — thẻ 182px không đủ chỗ cho 3 tên nên cắt "…" giữa thể loại phụ):
     năm luôn có trong registry nên dòng này luôn in — mọi thẻ cùng cao. Thể loại
     CHÍNH in làm nhãn viền `.tag`; các thể loại còn lại gộp thành nhãn "+N"
     `.tag.more` — rê chuột vào "+N" thấy đủ danh sách (title), máy đọc đọc
     "+N thể loại khác" (.sr-only). Chưa nhập thể loại ⇒ chỉ in năm. Hết chỗ thì
     một dòng "…" (coi .meta trong cz.css), không bao giờ xuống dòng. */
  /* Dòng meta trên thẻ: "2026" rồi tới MỘT nhãn thể loại (+ phần còn lại).
     SỬA 05/12/2026 lần 2 — lần 1 (in 2 nhãn) bị chủ trang chê RỐI, và đúng:
       thẻ lưới chỉ rộng 132–154px. Năm (~24px) + hai hộp nhãn (~62 + ~45px) +
       hộp "+N" (~20px) + 3 khoảng cách = ~157px — KHÔNG VỪA. Trình duyệt bóp
       từng hộp lại và tên thể loại bị cắt thành "Ngô...", "B...": mất chữ,
       chứ không phải gọn. Ba cái hộp viền cạnh nhau trong 15cm cũng chính là
       thứ tạo cảm giác rối.
     Nay: MỘT nhãn (thể loại chính, đứng đầu danh sách) + "+N" là chữ THƯỜNG
     mảnh, không viền không nền — nó là thông tin, không phải cái hộp thứ ba.
     Nhãn KHÔNG BAO GIỜ co lại (flex:none) và dòng meta được phép XUỐNG HÀNG
     thay vì bóp chữ — thà cao thêm 3px còn hơn cắt mất tên thể loại.
     Nhãn vẫn là LINK THẬT (trang chủ bắt click để lọc tại chỗ, trang khác về
     /?genre=), `data-genre` là tên nguyên bản để không phải giải mã từ href. */
  var META_GENRES = 1;          /* số nhãn hiện trên thẻ trước khi gộp "+N" */
  function cardMeta(n) {
    var y = n.year ? String(n.year) : '', g = genresOf(n);
    if (!y && !g.length) return '';
    var out = [];
    if (y) out.push('<span class="yr">' + esc(y) + '</span>');
    var shown = Math.min(g.length, META_GENRES);
    for (var i = 0; i < shown; i++) {
      /* 10/12/2026 — nhãn thể loại trỏ về TRANG THỂ LOẠI THẬT (/the-loai/<slug>/).
         Bản trước trỏ /?genre=<tên> + data-inpage: ở trang chủ nó chỉ lọc tại
         chỗ (người đọc không thấy gì xảy ra vì lưới nằm tít dưới hero), còn ở
         trang truyện/trang thể loại nó nhảy về trang chủ — sai chỗ. Nay mọi
         nhãn đi thẳng tới trang của thể loại đó. data-inpage + data-genre giữ
         nguyên để trang chủ vẫn lọc tại chỗ được nếu có nơi cần. */
      out.push('<a class="tag" href="/the-loai/' + encodeURIComponent(slugify(g[i])) + '/" data-genre="' + esc(g[i]) + '" data-inpage' +
        ' title="Xem mọi truyện thể loại ' + esc(g[i]) + '"><span>' + esc(g[i]) + '</span></a>');
    }
    if (g.length > shown) {
      /* "+N" không dẫn đi đâu xa: mở đúng bảng Thông tin của bộ này, nơi có đủ
         danh sách. Giữ là link để bàn phím vẫn tới được. */
      out.push('<a class="tag more" href="' + esc(storyURL(n.slug)) + '#thong-tin"' +
        ' title="Còn ' + (g.length - shown) + ' thể loại: ' + esc(g.slice(shown).join(', ')) + '">+' + (g.length - shown) +
        '<span class="sr-only"> thể loại khác — xem ở phần Thông tin</span></a>');
    }
    return '<div class="meta">' + out.join('') + '</div>';
  }
  /* xem dạng danh sách: mỗi bộ một hàng, đủ thông tin để quyết định mở hay không */
  function mountRail(el, list, opts) {
    if (!el) return;
    opts = opts || {};
    if (!list.length) { el.innerHTML = ''; return; }
    el.innerHTML = list.map(function (n) { return card(n, opts); }).join('');
    if (!reduce) Array.prototype.forEach.call(el.querySelectorAll('.cardwrap'), function (c, i) {
      c.style.setProperty('--d', Math.min(i, 12) * 24 + 'ms');   /* --d kế thừa xuống cả .card lẫn .meta */
    });
  }
  /* ---- ảnh hỏng (bị chặn hotlink, mạng yếu) → khung vẫn đẹp, không hiện icon vỡ ----
     Ảnh trong bài đọc thì giữ chỗ và hiện chữ thay thế; ảnh bìa thì bỏ ảnh,
     bỏ luôn khung xám chờ để không nhấp nháy mãi. Một chỗ duy nhất cho cả hai
     sự kiện: ảnh lỗi bị gỡ khỏi trang vẫn có thể bắn tiếp sự kiện lỗi. */
  function imgSettle(e) {
    var el = e.target;
    if (!el || String(el.tagName || '').toUpperCase() !== 'IMG') return;
    /* Sticker cards own their emoji fallback; do not remove their image before
       the picker/comment handler can expose the accessible fallback. */
    if (el.classList && el.classList.contains('cmt-sticker-img')) return;
    if (el.closest && el.closest('.rtext')) { if (e.type === 'error') el.classList.add('badimg'); return; }
    var box = el.closest && el.closest('.skel');
    if (box) box.classList.remove('skel');
    if (e.type !== 'error') return;
    /* ảnh chính hỏng thì thử ảnh dự phòng (data-fb) trước khi bỏ khung —
       vài bộ có cả thumb lẫn slide, phí một lần thử còn hơn mất bìa */
    if (!el._fbTried && el.getAttribute && el.getAttribute('data-fb')) {
      el._fbTried = 1;
      el.src = el.getAttribute('data-fb');
      el.removeAttribute('data-fb');
      return;
    }
    box = el.parentNode;
    if (el.remove) el.remove();
    if (box && box.classList && box.classList !== d.body.classList) box.classList.add('noimg');
  }
  d.addEventListener('error', imgSettle, true);
  d.addEventListener('load', imgSettle, true);
  d.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-followbtn]') : null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var slug = b.getAttribute('data-followbtn');
    var on = !isFollowed(slug);
    pop(b);
    if ((w.CZPersonal || w.CZFollowPersonal) && (w.CZPersonal || w.CZFollowPersonal).toggleFollowAsync) {
      if (b.disabled) return;
      b.disabled = true;
      var task = (w.CZPersonal || w.CZFollowPersonal).toggleFollowAsync(slug);
      refreshFollowUI(slug);
      task.then(function (saved) {
        b.disabled = false;
        refreshFollowUI(slug);
        toast(saved ? 'Đã theo dõi. Chương mới sẽ hiện ở chuông.' : 'Đã bỏ theo dõi');
        followPushHook(saved);   /* chỉ hỏi bật Push sau khi lưu thành công */
      }).catch(function (error) {
        b.disabled = false;
        refreshFollowUI(slug);  /* service đã hoàn tác optimistic update */
        toast(friendlyAuthErr(error, 'Không lưu được. Thử lại sau.'), 'err');
      });
      return;
    }
    on = toggleFollow(findLib(slug) || { slug: slug });
    refreshFollowUI(slug);
    toast(on ? 'Đã theo dõi. Chương mới sẽ hiện ở chuông.' : 'Đã bỏ theo dõi');
    followPushHook(on);
  }, true);
  w.addEventListener('cz:personal', function (event) {
    var info = (event && event.detail) || {};
    if (info.type === 'ready' || info.type === 'loading' || info.type === 'error' || info.type === 'follow') syncExistingPush();
    if (info.type === 'follow' || info.type === 'follow-seen') {
      if (info.storyId) refreshFollowUI(info.storyId);
      return;
    }
    if (info.type === 'ready' || info.type === 'error') {
      var seen = Object.create(null);
      Array.prototype.forEach.call(d.querySelectorAll('[data-followbtn]'), function (button) {
        var slug = button.getAttribute('data-followbtn');
        if (slug && !seen[slug]) { seen[slug] = true; refreshFollowUI(slug); }
      });
      paintNotif();
    }
  });

  /* hiệu ứng hiện dần khi cuộn tới (tôn trọng giảm chuyển động) */
  var reduce = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function reveal(scope) {
    var els = (scope || d).querySelectorAll('.fade:not(.in)');
    if (reduce || !w.IntersectionObserver) { Array.prototype.forEach.call(els, function (e) { e.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -50px 0px' });
    Array.prototype.forEach.call(els, function (e) { io.observe(e); });
  }
  /* nút "lên đầu": chỉ bật/tắt khi trạng thái đổi, không ghi style mỗi khung hình. */
  function scrollUI() {
    var top = d.querySelector('#toTop'), tick = false, shown = null, pg = -1;
    function run() {
      if (tick) return; tick = true;
      requestAnimationFrame(function () {
        /* Nút hiện ra nghĩa là "có chỗ để quay lại", nhưng đã đọc tới đâu thì vẫn
           phải đoán — nên viền nút kiêm luôn đồng hồ tiến trình (xem #toTop trong
           cz.css). Vẫn giữ ý cũ "không ghi style mỗi khung hình": làm tròn số
           nguyên và chỉ ghi khi con số ĐỔI, nên cả lượt cuộn chạm style ~100 lần.
           ĐỌC TRƯỚC, VIẾT SAU: bản đầu đọc scrollHeight NGAY SAU khi toggle class,
           mà đọc sau ghi buộc trình duyệt dàn trang lại tại chỗ để trả lời (forced
           synchronous layout) — đúng thứ rAF + passive sinh ra để tránh. Nay đọc
           hết một lượt rồi mới ghi, và chỉ đọc chiều cao trang khi nút thật sự
           hiện, khỏi tốn một lượt dàn trang cho người đang đứng ở đầu trang. */
        var y = w.scrollY || 0, on = y > 700;
        var h = (top && on) ? d.documentElement.scrollHeight - w.innerHeight : 0;
        /* không cần kẹp 100: y không vượt h, và conic-gradient tự kẹp stop */
        var p = h > 0 ? (y / h * 100 + .5 | 0) : 0;
        if (top) {
          if (on !== shown) { top.classList.toggle('on', on); shown = on; }
          if (p !== pg) { top.style.setProperty('--pg', p); pg = p; }
        }
        tick = false;
      });
    }
    w.addEventListener('scroll', run, { passive: true }); run();
    if (top) top.addEventListener('click', function () { w.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); });
  }
  /* ======================= 7. CHUYỂN ĐỘNG TƯƠNG TÁC ==================== */
  /* mở/đóng mượt một khối (menu máy nhỏ, khối gấp…) */
  function slide(el, on) {
    if (!el) return false;
    var open = typeof on === 'boolean' ? on : !el.classList.contains('on');
    /* .slid mới là thứ MỞ khối ra (xem .mnav trong cz.css) — phải thêm trước cả
       nhánh reduce. Bệnh cũ: máy bật "giảm chuyển động" (Android tiết kiệm pin
       cũng bật) đi vào nhánh dưới, chỉ bật .on mà thiếu .slid nên menu điện
       thoại vẫn display:none — bấm nút menu không thấy gì. */
    el.classList.add('slid');
    if (reduce) { el.classList.toggle('on', open); return open; }
    el.style.overflow = 'hidden';
    if (open) {
      el.classList.add('on');
      el.style.maxHeight = '0px';
      void el.offsetHeight;
      el.style.maxHeight = (el.scrollHeight + 2) + 'px';
      setTimeout(function () { if (el.classList.contains('on')) el.style.maxHeight = '1200px'; }, 440);
    } else {
      el.style.maxHeight = el.scrollHeight + 'px';
      void el.offsetHeight;
      el.style.maxHeight = '0px';
      el.classList.remove('on');
    }
    return open;
  }
  /* gợn sóng nhẹ ngay chỗ con trỏ khi bấm nút */
  function ripple(el, e) {
    if (reduce || !el || !d.createElement) return;
    var r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (!r || !r.width) return;
    var size = Math.max(r.width, r.height);
    var sp = d.createElement('span');
    sp.className = 'rip';
    sp.style.width = sp.style.height = size + 'px';
    sp.style.left = ((e.clientX || r.left + r.width / 2) - r.left - size / 2) + 'px';
    sp.style.top = ((e.clientY || r.top + r.height / 2) - r.top - size / 2) + 'px';
    el.appendChild(sp);
    setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 560);
  }
  /* nảy nhẹ khi vừa lưu / thích / đánh dấu — phản hồi rõ ràng cho một cú bấm */
  /* Thay icon NGAY TẠI CHỖ có chuyển động (thu nhỏ + nhoè) — theo “icon swap”. */
  function setIcon(el, name) {
    if (!el) return;
    var box = el.classList && el.classList.contains('i') ? el : null;
    var target = box || el;
    target.classList.remove('iswap');
    if (box) target.innerHTML = P[name] || P.info;
    else { target.innerHTML = icon(name, 'i-s'); target = target.querySelector('.i') || target; }
    if (reduce) return;
    void target.offsetWidth;
    target.classList.add('iswap');
    setTimeout(function () { target.classList.remove('iswap'); }, ms('--t', 250) + 60);
  }
  /* Lỗi thì rung một nhịp cho mắt biết, không chỉ đổi màu chữ. */
  function shake(el) {
    if (!el || !el.classList || reduce) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    setTimeout(function () { el.classList.remove('shake'); }, 420);
  }
  function pop(el) {
    if (!el || !el.classList) return;
    if (reduce) return;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    setTimeout(function () { if (el.classList) el.classList.remove('pop'); }, 480);
  }
  /* chuyển trang: chỉ còn hiệu ứng nội dung hiện dần (không còn vạch chạy trên
     cùng — người dùng đã yêu cầu bỏ hẳn thanh chạy ở đỉnh trang) */
  function pageFx() {
    d.body.classList.add('page-in');
    /* bắt cú bấm: gợn sóng cho nút, và điệu chuyển trang cho liên kết nội bộ */
    d.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var el = e.target;
      if (!el || !el.closest) return;
      var hit = el.closest('.btn, .hbtn, .pg, .seg button, .qclr');
      if (hit) ripple(hit, e);
      var link = el.closest('a[href]');
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      if (link.hasAttribute('data-inpage')) return;   /* trang tự xử lý tại chỗ (vd. nhãn thể loại ở trang chủ) */
      var href = link.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#' || /^(mailto:|tel:)/i.test(href)) return;
      var u; try { u = new URL(link.href, w.location.href); } catch (err) { return; }
      if (u.origin !== w.location.origin) return;
      if (u.pathname === w.location.pathname && u.search === w.location.search) return;
      e.preventDefault();
      w.location.href = link.href;
    }, true);
  }

  /* ======================= 7b. GẠCH CHÂN TRƯỢT CHO DÃY TAB ============= */
  /* mọi dãy .tabs (trang chủ, quản trị…) đều có một viên nền / gạch chân trượt
     sang nút đang mở thay vì bật/tắt đột ngột */
  function ink(bar) {
    var el = typeof bar === 'string' ? d.querySelector(bar) : bar;
    if (!el || !el.querySelectorAll) return;
    var iv = null;
    Array.prototype.forEach.call(el.children, function (c) { if (c.classList && c.classList.contains('ink')) iv = c; });
    if (!iv) {
      iv = d.createElement('span');
      iv.className = 'ink';
      iv.setAttribute('aria-hidden', 'true');
      el.insertBefore(iv, el.firstChild);
    }
    var on = el.querySelector('button.on');
    if (!on) { iv.style.opacity = '0'; return; }
    var bar2 = el.classList.contains('bar');
    /* vị trí bằng translate3d (compositor); cỡ vẫn đặt width/height vì khung này
       có viền 1px + bo góc, scale không đều sẽ làm viền méo. */
    iv.style.transform = 'translate3d(' + on.offsetLeft + 'px,' +
      (bar2 ? (el.offsetHeight - 2) : on.offsetTop) + 'px,0)';
    iv.style.width = on.offsetWidth + 'px';
    iv.style.height = (bar2 ? 2 : on.offsetHeight) + 'px';
    iv.style.opacity = '1';
  }
  function inkAll() {
    Array.prototype.forEach.call(d.querySelectorAll('.tabs'), function (b) { ink(b); });
  }
  function inkSoon() { setTimeout(inkAll, 0); }
  w.addEventListener('resize', function () { inkSoon(); });
  d.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('.tabs, .seg, [data-k], .stab')) inkSoon();
  });
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', inkAll); else inkAll();

  /* ======================= 8. ĐẦU TRANG / CHÂN TRANG =================== */
  /* Thương hiệu: TRỌN khoá chữ "ssochuz Library" vẽ tay (PNG trắng, nền trong
     suốt, 699×98) — ảnh đã chứa cả phần chữ nhỏ, nên không còn nhãn <i> riêng.
     width/height khai báo đúng tỉ lệ gốc để trình duyệt chừa chỗ trước khi ảnh
     tải xong (không CLS). alt trùng đúng tên thương hiệu mà nhãn cũ đọc lên
     ("ssochuz library") ⇒ tên đọc của liên kết không đổi, không cần aria-label. */
  var BRAND_IMG = '/assets/brand/ssochuz-logo.png';
  function MARK() {
    return '<img class="mark" src="' + BRAND_IMG + '" width="699" height="98" alt="ssochuz library" decoding="async">';
  }
  function mountHeader(host, active) {
    if (!host) return;
    /* Một nhãn dùng chung cho header, menu mobile và tiêu đề khối trên trang.
       `grp` (01/12/2026): nhãn NHÓM trong sidebar. Chín mục trộn mục của trang
       chủ (Thư viện, Mới cập nhật, Ranking, Lịch — anchor /#…) với trang riêng
       (Tác giả, Couple, Chuyển thể Series, Bốc bài); người đọc không có cách nào
       biết mục nào là mục lăn trong trang, mục nào là trang khác. Chia theo Ý
       ĐỊNH — “Khám phá” / “Danh sách” — còn My Space (cá nhân) đứng riêng trên
       cùng, không cần nhãn. Thứ tự mục không đổi. */
    var NAV = [
      /* 08/12/2026 — RÚT GỌN theo ý chủ trang: "mục nào có trong trang chủ thì gộp
         thành MỘT mục Trang chủ, mục nào có site riêng thì giữ". Bản trước có
         mười mục, bốn trong đó (Thư viện, Mới cập nhật, Ranking, Lịch ra chương)
         chỉ là anchor của trang chủ ⇒ panel cao ~755px, phải cuộn ở mọi máy
         thấp hơn 780px mà mắt không thấy hết danh sách.
         Không mất lối vào nào: bốn khối ấy vẫn nằm trên trang chủ, và chính mục
         "Trang chủ" dẫn tới đó.
         09/12/2026 — MY SPACE XUỐNG CUỐI: nó là lối vào CÁ NHÂN, không phải một
         mục khám phá. Đứng đầu danh sách thì nó nằm trên cả điều hướng và (vì
         không có nhãn nhóm) trông lạc lõng trước một gạch ngắn. Nay nó ở cuối,
         sát cụm tài khoản ở chân panel (.mnav-ft) ⇒ panel ba tầng: thương hiệu ·
         khám phá/danh sách · CỦA TÔI. Chỉ đổi THỨ TỰ trong NAV (DOM = NAV), nên
         bàn phím và máy đọc đi đúng thứ tự mắt thấy. */
      { k: 'home', label: 'Trang chủ', i: 'home', h: '/', grp: 'Khám phá' },
      { k: 'authors', label: 'Tác giả', i: 'pen', h: '/tac-gia/', grp: 'Danh sách' },
      { k: 'couples', label: 'Couple', i: 'users', h: '/couple/', grp: 'Danh sách' },
      /* §42 (01/12/2026): trang Thể loại — mọi thể loại + số bộ, bấm vào là về thư
         viện đã lọc. Mục này là lối vào cố định duy nhất của trang (Google index
         được nhờ nó); nút Thể loại ở thanh lọc vẫn là lọc tại chỗ, không phải link. */
      { k: 'genres', label: 'Thể loại', i: 'tag', h: '/the-loai/', tip: 'Thể loại — mọi thể loại và số truyện', grp: 'Danh sách' },
      /* Vòng 17: trang "Chuyển thể Series" trước chỉ vào được bằng nút Xem thêm
         ở trang chủ; nay có một lối riêng trong sidebar như các mục duyệt khác. */
      { k: 'series', label: 'Chuyển thể Series', i: 'film', h: '/chuyen-the', tip: 'Chuyển thể Series — tuyển tập do chủ trang chọn', grp: 'Danh sách' },
      { k: 'space', label: 'My Space', i: 'shelf', h: '/my-space' }
    ];
    /* Khoá 'home' của mục "Trang chủ" là thứ mountShell ở cz-home.js vẫn gửi
       ({ active: 'home' }) — trước đây không mục nào mang khoá đó nên trang chủ
       không có mục nào sáng. */
    /* Điều hướng bằng MỘT nút "Danh mục" thay cho dãy mục ngang: tám điểm đến
       nằm trong một bảng hai cột, mở tại chỗ. Dãy ngang cũ phải thu về icon ở
       mọi khổ dưới 1200px (mất nhãn, phải đoán hình), còn nút này giữ nguyên
       nhãn chữ ở mọi khổ và trả lại chiều ngang cho ô tìm kiếm.
       NAV vẫn là nguồn duy nhất; thứ tự DOM = thứ tự NAV nên menu mobile (vốn
       liệt kê đủ tám mục) khớp từng nhãn một. */
    function navA(n) {
      return '<a href="' + n.h + '" data-k="' + n.k + '"' + (n.k === active ? ' class="on" aria-current="page"' : '') +
        ' title="' + esc(n.tip || n.label) + '" aria-label="' + esc(n.label) + '">' +
        icon(n.i, 'i-s') + '<span class="nav-lbl">' + esc(n.label) + '</span></a>';
    }
    /* Sidebar: gom các mục cùng `grp` vào một <div role="group"> có nhãn riêng
       (aria-labelledby → .nav-cap) để máy đọc đọc được tên nhóm khi đi vào nhóm;
       mục không có grp (My Space) nằm trong một nhóm không nhãn ở trên cùng. Mỗi
       mục vẫn là <a> trực tiếp trong nhóm ⇒ mọi bộ chọn `#czNav a` giữ nguyên. */
    /* `firstGrp` thay cho việc so với null: My Space KHÔNG có nhãn (grp rỗng),
       còn "Khám phá" là nhóm CÓ nhãn. Bản cũ khởi tạo lastGrp = null nên
       '' !== null là đúng ⇒ mở nhóm My Space, rồi "Khám phá" lại bằng chuỗi
       rỗng ⇒ bị coi là CÙNG nhóm ⇒ nhãn "KHÁM PHÁ" và role="group" bị nuốt mất.
       Trên ảnh chụp chỉ thấy "DANH SÁCH" mà không thấy "KHÁM PHÁ" là vì thế. */
    var mLinks = '', grpOpen = false, lastGrp = null, firstGrp = true;
    NAV.forEach(function (n) {
      var g = n.grp || '';
      if (firstGrp || g !== lastGrp) {
        firstGrp = false;
        if (grpOpen) mLinks += '</div>';
        mLinks += '<div class="nav-grp' + (g && lastGrp ? ' is-next' : '') + '"' + (g ? ' role="group" aria-labelledby="navcap-' + n.k + '"' : '') + '>' +
          (g ? '<p class="nav-cap" id="navcap-' + n.k + '">' + esc(g) + '</p>' : '');
        grpOpen = true; lastGrp = g;
      }
      mLinks += '<a href="' + n.h + '" data-k="' + n.k + '"' + (n.k === active ? ' class="on"' : '') + ' aria-label="' + esc(n.label) + '">' +
        icon(n.i, 'i-s') + ' ' + esc(n.label) + '</a>';
    });
    mLinks += '</div>';
    host.className = 'hdr';
    var mn = d.querySelector('main');
    if (mn && !mn.id) mn.id = 'main';
    d.querySelectorAll('nav.crumb:not([aria-label])').forEach(function (el) { el.setAttribute('aria-label', 'Đường dẫn trang'); });
    /* Skip link phải trỏ tới một đích CÓ THẬT và focus được: mỗi trang đặt tên
       <main> khác nhau (#story, .space-wrap, …) nên lấy id của <main> ngay tại
       đây, thiếu thì đặt id="main" + tabindex=-1. Trước đây href="#main" cứng
       mà phần lớn trang không có id đó ⇒ Lighthouse báo skip-link hỏng. */
    var mainEl = d.querySelector('main');
    if (mainEl) {
      if (!mainEl.id) mainEl.id = 'main';
      if (!mainEl.hasAttribute('tabindex')) mainEl.setAttribute('tabindex', '-1');
    }
    /* Nhãn phím tắt có sẵn trong HTML tĩnh (index.html: <kbd>⌘K</kbd> trong ô
       tìm của Thư viện) cũng phải theo nền tảng. Viết lại lúc mount để không
       phải nhân bản logic dò máy sang từng trang. */
    d.querySelectorAll('kbd').forEach(function (kb) {
      var t = (kb.textContent || '').trim();
      if (t === '\u2318K' || t === 'Ctrl K' || t === 'Ctrl+K') kb.textContent = MODK;
    });
    host.innerHTML = '<a class="skip" href="#' + (mainEl ? mainEl.id : 'main') + '">Chuyển tới nội dung chính</a><div class="in">' +
      '<a class="logo" href="/" title="ssochuz library">' + MARK() + '</a>' +
      '<span class="grow"></span>' +
      /* ô tìm kiếm rộng: bấm (hoặc ⌘K) là mở bảng tìm nhanh — cùng một đường vào
         với phím tắt, không dựng thêm một ô nhập thứ hai để khỏi lệch kết quả */
      /* Không đặt aria-label khác chữ hiện ra (WCAG 2.5.3 “nhãn bằng chữ”):
         tên đọc lên phải CHỨA đúng chữ người dùng nhìn thấy. Chữ trong nút đã
         đủ nghĩa nên bỏ aria-label là cách gọn nhất — trước đây “Tìm kiếm…” vs
         “Tìm…” lệch một chữ là Lighthouse báo lỗi. */
      '<button class="hbtn" id="czJump" title="Tìm truyện, tác giả, couple (' + MODK + ')" aria-haspopup="dialog">' + icon('search', 'i-s') +
        '<span class="searchbtn-txt">Tìm truyện, tác giả, couple…</span><span class="k">' + MODK + '</span></button>' +
      /* chuông trung tâm thông báo: truyện đã theo dõi có chương mới thì hiện số */
      '<div class="hnotif" id="czNotif">' +
        '<button class="hbtn icon" id="czNotifBtn" aria-haspopup="menu" aria-expanded="false" aria-label="Thông báo chương mới" title="Thông báo chương mới">' +
          icon('bell', 'i-s') + '<span class="ndot" id="czNotifCount" hidden></span>' +
        '</button>' +
        '<div class="nmenu" id="czNotifMenu" role="menu" aria-label="Truyện có chương mới"></div>' +
      '</div>' +
      /* ---- ĐĂNG NHẬP: nút luôn có trên mọi trang (kể cả trang chủ) ---- */
      '<div class="hauth" id="czAuth">' +
        '<button class="hbtn authbtn" id="czAuthBtn" aria-haspopup="menu" aria-expanded="false">' +
          '<span class="authic" id="czAuthIc"></span><span class="nav-lbl" id="czAuthTxt">Đăng nhập</span>' +
        '</button>' +
        '<div class="amenu" id="czAuthMenu" role="menu" aria-label="Tài khoản"></div>' +
      '</div>' +
      '<button class="hbtn icon burger" id="czBurger" aria-label="Mở menu" aria-expanded="false" aria-controls="czMnav">' + icon('menu', 'i-s') + '</button>' +
      '</div>' +
      /* ---- SIDEBAR: một cột mục dọc dùng cho MỌI khổ ----
         Trước đây chỉ điện thoại/tablet có menu này, còn desktop phải nhồi bảy
         mục lên thanh trên (rồi dưới 1200px thu về icon trơ). Nay chỉ còn MỘT
         cách điều hướng: nút menu mở sidebar trượt từ trái, nội dung y như bản
         di động cũ, nên ba khổ không còn lệch nhau về cấu trúc. */
      '<div class="mscrim" id="czMscrim" aria-hidden="true"></div>' +
      '<aside class="mnav" id="czMnav" aria-label="Menu điều hướng">' +
        '<div class="mnav-hd">' +
          '<span class="logo mnav-brand">' + MARK() + '</span>' +
          '<button class="mnav-x" id="czMnavX" type="button" aria-label="Đóng menu">' + icon('x', 'i-s') + '</button>' +
        '</div>' +
        /* 09/12/2026 — BỎ nút tìm trong panel theo yêu cầu chủ trang ("bỏ phần
           search trong sidebar"). Việc tìm đã có hai lối sẵn: ô tìm trên thanh
           đầu và ⌘K/Ctrl+K mở bảng tìm. Panel giờ chỉ còn thương hiệu → danh
           sách → tài khoản, đúng ba tầng. */
        /* 09/12/2026 — khối danh tính DỜI xuống chân panel (xem .mnav-ft): cùng
           cụm với My Space và Đăng xuất, thành một khối “của tôi” ở đáy. Đứng
           trên dải đầu như trước thì nó tách khỏi hai thứ cùng chủ đề. */
        /* 08/12/2026 — khung cuộn riêng (.mnav-scroll) thay vì để <nav> tự cuộn:
           panel giờ có DẢI ĐẦU dính (thương hiệu + nút đóng) và CHÂN dính, nên
           phần cuộn phải là một phần tử nằm GIỮA hai dải đó. Bản cũ để <nav>
           cuộn trực tiếp trong panel và mượn .mnav-hd/.mnav-ft làm hai đầu — cùng
           kết quả, nhưng không đặt được vạch tóc + nền cho dải đầu mà không cắt
           mất mục đầu tiên (xem luật .mnav-scroll > #czNav trong cz.css).
           #czNav giữ nguyên là phần tử cuộn thật ⇒ paintMore()/scroll listener
           không phải sửa; bọc thêm một lớp không đổi số mục, thứ tự, hay bộ chọn
           `#czNav a` mà mọi bài kiểm đang dùng. */
        '<div class="mnav-scroll"><nav id="czNav" aria-label="Điều hướng chính">' + mLinks + '</nav></div>' +
        /* Chân panel: tách khỏi danh sách mục để phần điều hướng luôn được cuộn
           trọn, còn tài khoản/Quản trị/Đăng xuất dính đáy panel — không bị đẩy
           xuống dưới cùng và không phải cuộn mới thấy.
           Mục Quản trị được vẽ trong paintAuth(): người thường KHÔNG thấy. */
        '<div class="mnav-ft">' +
          /* danh tính người dùng (vẽ trong paintAuth) — nay nằm trong chân panel,
             ngay trên My Space và nút Đăng xuất: một cụm “của tôi” duy nhất. */
          '<span id="czMnavId"></span>' +
          '<span id="czAuthMWrap"></span></div>' +
      '</aside>';

    /* ---- nút đăng nhập + menu tài khoản ----
       · Chưa đăng nhập: bấm là mở đăng nhập (Supabase → Google, hoặc link email).
       · Đã đăng nhập: bấm mở menu (tủ truyện, đang đọc, quản trị [nếu là admin], đăng xuất).
       · Mục "Quản trị" chỉ hiện khi Worker trả admin:true sau khi xác thực;
         danh sách email quản trị không nằm trong mã web. */
    function authUser() { return (w.CZ_AUTH && w.CZ_AUTH.current && w.CZ_AUTH.current()) || null; }
    function isAdmin() { return !!(w.CZ_AUTH && w.CZ_AUTH.isAdmin && w.CZ_AUTH.isAdmin()); }
    function closeMenu() {
      var m = host.querySelector('#czAuthMenu'), b = host.querySelector('#czAuthBtn');
      if (m) m.classList.remove('on');
      if (b) b.setAttribute('aria-expanded', 'false');
      d.body.classList.remove('authmenu-on');
    }
    function paintAuth() {
      var btn = host.querySelector('#czAuthBtn');
      if (!btn) return;
      var ic0 = host.querySelector('#czAuthIc'), txt = host.querySelector('#czAuthTxt');
      var menu = host.querySelector('#czAuthMenu');
      var mwrap = host.querySelector('#czAuthMWrap');
      var u = authUser();
      var ad = isAdmin();
      if (u) {
        var short = String(u.name || u.email || 'Bạn').split(' ')[0];
        btn.classList.add('hasuser');
        if (ic0) {
          ic0.innerHTML = u.picture
            ? '<img src="' + esc(u.picture) + '" alt="" decoding="async" referrerpolicy="no-referrer">'
            : '<span class="ava">' + esc(String(u.name || u.email || 'B')[0].toUpperCase()) + '</span>';
        }
        if (txt) txt.textContent = short;
        btn.title = 'Đã đăng nhập: ' + (u.email || u.name) + ' — bấm để mở menu tài khoản';
        if (menu) {
          menu.innerHTML =
            '<div class="amtop">' +
              (u.picture ? '<img src="' + esc(u.picture) + '" alt="" decoding="async" referrerpolicy="no-referrer">'
                         : '<span class="ava">' + esc(String(u.name || u.email || 'B')[0].toUpperCase()) + '</span>') +
              '<span><b>' + esc(u.name || 'Bạn đọc') + '</b><span>' + esc(u.email || '') + '</span>' +
              (ad ? '<em class="role">' + icon('shield', 'i-s') + 'quản trị</em>' : '') + '</span>' +
            '</div>' +
            '<button type="button" role="menuitem" id="czAuthEdit">' + icon('edit', 'i-s') + 'Chỉnh sửa hồ sơ</button>' +
            '<a href="/my-space" role="menuitem">' + icon('shelf', 'i-s') + 'Tủ truyện</a>' +
            /* 25/12: mục "Hội viên" rời menu theo yêu cầu chủ trang */
            '<a href="/my-space#history" role="menuitem">' + icon('clock', 'i-s') + 'Đang đọc dở</a>' +
            (ad ? '<a href="/admin" role="menuitem" class="adm">' + icon('gear', 'i-s') + 'Quản trị</a>' : '') +
            '<button type="button" role="menuitem" id="czAuthOut" class="out">' + icon('logout', 'i-s') + 'Đăng xuất</button>';
        }
        if (mwrap) {
          mwrap.innerHTML = (ad ? '<a href="/admin" id="czAuthMAdmin">' + icon('shield', 'i-s') + ' Quản trị</a>' : '') +
            '<button id="czAuthM">' + icon('logout', 'i-s') + ' <span id="czAuthMTxt">Đăng xuất</span></button>';
        }
        /* DANH TÍNH trong drawer: bản cũ mở menu ra chỉ thấy tám mục với nút Đăng
           xuất, không biết mình đang vào bằng tài khoản nào (thông tin đó chỉ có ở
           menu tài khoản trên thanh đầu — thứ mà điện thoại phải bấm thêm một nhịp
           mới thấy). Khối này là span tĩnh, KHÔNG phải link/nút, nên không đổi số
           mục điều hướng và không tạo ra một lối vào trùng. */
        var mid = host.querySelector('#czMnavId');
        if (mid) {
          mid.innerHTML = '<span class="mnav-id">' +
            (u.picture
              ? '<img src="' + esc(u.picture) + '" alt="" decoding="async" referrerpolicy="no-referrer">'
              : '<span class="ava">' + esc(String(u.name || u.email || 'B')[0].toUpperCase()) + '</span>') +
            '<span class="mnav-idtx"><b>' + esc(u.name || 'Bạn đọc') + '</b>' +
            (u.email ? '<span>' + esc(u.email) + '</span>' : '') +
            (ad ? '<em class="role">' + icon('shield', 'i-s') + 'quản trị</em>' : '') + '</span></span>';
        }
      } else {
        btn.classList.remove('hasuser');
        if (ic0) ic0.innerHTML = icon('user', 'i-s');
        if (txt) txt.textContent = 'Đăng nhập';
        btn.title = 'Đăng nhập để đồng bộ tủ truyện và tiến độ đọc trên mọi thiết bị, bình luận và thích từng chương';
        if (menu) menu.innerHTML = '';
        if (mwrap) {
          mwrap.innerHTML = '<button id="czAuthM">' + icon('user', 'i-s') +
            ' <span id="czAuthMTxt">Đăng nhập</span></button>';
        }
        var mid0 = host.querySelector('#czMnavId');
        if (mid0) mid0.innerHTML = '';      /* đăng xuất rồi thì không để danh tính cũ */
      }
      /* gắn lại sự kiện vì innerHTML vừa được vẽ mới */
      var editBtn = host.querySelector('#czAuthEdit');
      if (editBtn) editBtn.addEventListener('click', function () {
        closeMenu();
        if (w.CZ_AUTH && w.CZ_AUTH.editProfileDialog) w.CZ_AUTH.editProfileDialog().catch(function () {});
      });
      var out = host.querySelector('#czAuthOut');
      if (out) out.addEventListener('click', function () {
        closeMenu();
        w.CZ_AUTH.logout().then(function () { paintAuth(); });
      });
      var mBtn = host.querySelector('#czAuthM');
      if (mBtn) mBtn.addEventListener('click', function (e) {
        e.preventDefault();
        var mn = host.querySelector('#czMnav'); if (mn) mn.classList.remove('on');
        if (authUser()) w.CZ_AUTH.logout().then(function () { paintAuth(); });
        else w.CZ_AUTH.login().then(function () { paintAuth(); });
      });
      closeMenu();
    }
    host.querySelector('#czAuthBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      var menu = host.querySelector('#czAuthMenu');
      if (!authUser()) { w.CZ_AUTH.login().catch(function () {}); return; }
      var on = menu && menu.classList.contains('on');
      if (on) { closeMenu(); return; }
      paintAuth();
      if (menu) { menu.classList.add('on'); d.body.classList.add('authmenu-on'); }
      this.setAttribute('aria-expanded', 'true');
      openHdrMenu('czAuthMenu');
    });
    d.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('#czAuth')) return;
      closeMenu();
    });
    if (w.CZ_AUTH && w.CZ_AUTH.onAuth) w.CZ_AUTH.onAuth(paintAuth); else paintAuth();

    /* ---- chuông thông báo: bấm mở panel, bấm ngoài/Esc thì đóng ---- */
    var nbtn = host.querySelector('#czNotifBtn');
    if (nbtn) nbtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var menu = host.querySelector('#czNotifMenu');
      var on = menu && menu.classList.contains('on');
      if (on) { closeNotif(); return; }
      paintNotif();
      refreshNotifications();
      if (menu) menu.classList.add('on');
      this.setAttribute('aria-expanded', 'true');
      openHdrMenu('czNotifMenu');
    });
    d.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('#czNotif')) return;
      closeNotif();
    });
    paintNotif();

    navInk(host);
    var mnav = host.querySelector('#czMnav');
    var burger = host.querySelector('#czBurger');
    var mscrim = host.querySelector('#czMscrim');
    var mclose = host.querySelector('#czMnavX');
    /* SIDEBAR (mọi khổ): mở bằng nút menu, đóng bằng nút X, phím Esc, bấm ra
       scrim hoặc chọn một mục. Trạng thái báo cho trình đọc màn hình qua
       aria-expanded/aria-label của nút menu; nền khoá cuộn khi sidebar mở để
       bánh xe không cuộn trang phía sau. */
    burger.setAttribute('aria-controls', 'czMnav');
    var lastMenuOn = null;
    function paintMenu() {
      var on = mnav.classList.contains('on');
      /* Drawer này CÓ scrim và khoá cuộn trang sau lưng, tức cư xử như hộp thoại
         modal, nhưng bản cũ chỉ là <aside> — không role, không aria-modal, KHÔNG
         bẫy focus: Tab đi tuột ra trang phía sau. Đúng cái APG cảnh báo là "gây hậu
         quả nặng". §1.26 đã chữa cho ngăn kéo của trang đọc, lần này chữa nốt ngăn
         điều hướng chính. role/aria-modal chỉ gắn khi MỞ (gắn sẵn lúc đóng thì công
         nghệ trợ giúp quét cây vẫn tưởng có một modal đang chặn trang). */
      if (on) { mnav.setAttribute('role', 'dialog'); mnav.setAttribute('aria-modal', 'true'); }
      else { mnav.removeAttribute('role'); mnav.removeAttribute('aria-modal'); }
      burger.setAttribute('aria-expanded', on ? 'true' : 'false');
      burger.setAttribute('aria-label', on ? 'Đóng menu' : 'Mở menu');
      if (mscrim) mscrim.classList.toggle('on', on);
      d.body.classList.toggle('nav-open', on);
      /* Chỉ phát khi trạng thái ĐỔI: hero nghe sự kiện này để tạm dừng tự chuyển
         (chuyển động banner chạy sau lớp phủ chỉ tốn khung hình). */
      if (lastMenuOn !== null && lastMenuOn !== on) {
        try { d.dispatchEvent(new w.CustomEvent('cz:nav', { detail: { open: on } })); } catch (err) {}
      }
      lastMenuOn = on;
    }
    /* Đánh dấu [data-more] trên <nav> khi còn nội dung bên dưới: CSS dùng nó để
       hiện dải mờ ở mép dưới (xem .mnav > nav::after). Không có nó thì panel
       cắt ngang một mục mà người dùng không biết còn cuộn được — đúng cảm giác
       "vô duyên" khi mở menu. */
    function paintMore() {
      var nv = mnav.querySelector('#czNav');
      if (!nv) return;
      var more = (nv.scrollTop + nv.clientHeight) < (nv.scrollHeight - 2);
      nv.setAttribute('data-more', more ? '1' : '0');
    }
    function openMenu() {
      mnav.classList.add('slid', 'on');
      paintMenu();
      paintMore();
      /* tô sáng mục đang đọc đúng lúc panel mở (thay cho listener scroll cũ) */
      if (host._navRefresh) host._navRefresh();
      /* ĐƯA FOCUS VÀO PANEL là việc của điều hướng bàn phím, không phải chuyển động:
         bản cũ gác sau `!reduce` nên người bật giảm chuyển động mở menu mà tiêu điểm
         vẫn nằm ở nút ☰ — họ phải Tab mò qua cả thanh đầu trang mới vào được menu.
         `preventScroll: true` đã đủ để không có cú nhảy nào xảy ra. */
      var first = mnav.querySelector('a, button');
      if (first && first.focus) { try { first.focus({ preventScroll: true }); } catch (err) {} }
    }
    function closeMenuNav(back) {
      if (!mnav.classList.contains('on')) return;
      mnav.classList.remove('on');
      paintMenu();
      if (back) { try { burger.focus(); } catch (err) {} }
    }
    paintMenu();
    (function () {
      var nv = mnav.querySelector('#czNav');
      if (!nv) return;
      nv.addEventListener('scroll', paintMore, { passive: true });
      w.addEventListener('resize', paintMore);
    })();
    burger.addEventListener('click', function (e) {
      e.stopPropagation();                       /* để không bị chính handler "bấm ra ngoài" đóng ngay */
      mnav.classList.contains('on') ? closeMenuNav() : openMenu();
      d.body.classList.remove('nav-up');
    });
    if (mclose) mclose.addEventListener('click', function () { closeMenuNav(true); });
    if (mscrim) mscrim.addEventListener('click', function () { closeMenuNav(true); });
    mnav.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) closeMenuNav(); });
    d.addEventListener('click', function (e) {
      if (!mnav.classList.contains('on')) return;
      if (e.target.closest && (e.target.closest('#czMnav') || e.target.closest('#czBurger'))) return;
      closeMenuNav();
    });
    /* Esc đóng + bẫy Tab/Shift+Tab trong panel, GỘP MỘT listener: dùng lại
       dialogFocusables() của hộp thoại nên không nhân bản danh sách selector.
       Nghe ở DOCUMENT chứ không ở mnav: nếu focus đã lọt ra ngoài panel thì
       keydown không đi QUA mnav, gắn trên đó sẽ không bao giờ bắt được đúng
       trường hợp cần cứu nhất. */
    d.addEventListener('keydown', function (e) {
      if (!mnav.classList.contains('on')) return;
      if (e.key === 'Escape') return closeMenuNav(true);
      if (e.key !== 'Tab') return;
      var list = dialogFocusables(mnav);
      if (!list.length) { e.preventDefault(); return; }
      var a = d.activeElement;
      if (e.shiftKey && (a === list[0] || !mnav.contains(a))) { e.preventDefault(); list[list.length - 1].focus(); }
      else if (!e.shiftKey && (a === list[list.length - 1] || !mnav.contains(a))) { e.preventDefault(); list[0].focus(); }
    });
    /* VUỐT SANG TRÁI ĐỂ ĐÓNG — phần đáng giá nhất của bottom-sheet (vaul, MIT) đem
       sang drawer mà không đổi cấu trúc: kéo theo tay rồi thả, quá 60px là đóng.
       Chỉ nhận khi ý định NGANG thắng dọc (tỉ lệ 1.4:1) nên cuộn danh sách vẫn
       bình thường; bỏ qua chuột (đã có nút X và scrim) và không cướp bấm trên
       link/nút. `drag` tắt transition để panel dính theo ngón tay. */
    var dgX = null, dgOn = false;
    mnav.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' || e.target.closest('a, button')) return;
      dgX = e.clientX; dgOn = false; mnav._dgY = e.clientY;
    });
    mnav.addEventListener('pointermove', function (e) {
      if (dgX === null) return;
      var dx = e.clientX - dgX, dy = e.clientY - (mnav._dgY || 0);
      if (!dgOn) {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.4) return;   /* ý định dọc ⇒ để nó cuộn */
        dgOn = true; mnav.classList.add('drag');
        try { mnav.setPointerCapture(e.pointerId); } catch (err) {}
      }
      if (dx > 0) dx = 0;                                        /* chỉ cho kéo ra ngoài */
      mnav.style.transform = 'translate3d(' + dx + 'px,0,0)';
    });
    function dgEnd(e) {
      if (dgX === null) return;
      var dx = (e && typeof e.clientX === 'number') ? e.clientX - dgX : 0;
      dgX = null;
      mnav.classList.remove('drag');
      mnav.style.transform = '';
      if (dgOn && dx < -60) closeMenuNav(true);
      dgOn = false;
    }
    mnav.addEventListener('pointerup', dgEnd);
    mnav.addEventListener('pointercancel', dgEnd);
    host.querySelector('#czJump').addEventListener('click', function () { openJump(); });
    d.addEventListener('keydown', function (e) {
      var t = e.target;
      var isForm = t && /^(INPUT|TEXTAREA|SELECT)$/.test((t.tagName || ''));
      var isCE = false;
      try {
        isCE = !!(t && (t.isContentEditable || (t.closest && t.closest('[contenteditable=\"true\"], [contenteditable=\"\"]'))));
      } catch (ex) { isCE = !!(t && t.isContentEditable); }
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') {
        if (isForm || isCE) return;
        e.preventDefault(); openJump();
      }
      if (e.key === '/' && !isForm && !isCE) { e.preventDefault(); openJump(); }
      if (e.key === 'Escape') { var jb = d.getElementById('czJumpBox'); if (jb && jb.classList.contains('on') && jb._close) jb._close(); }
    });
  }
  /* ======================= PWA: SW + CÀI APP + BÁO OFFLINE ============ */
  var swWaiting = null, swWantReload = false;
  function netBars() {
    var w = d.getElementById('czNet');
    if (!w) {
      w = d.createElement('div'); w.id = 'czNet'; w.className = 'netbars'; w.setAttribute('aria-live', 'polite');
      w.innerHTML =
        '<div class="netbar" id="czOffline" hidden>' + icon('cloud2', 'i-s') + '<span>Đang offline — đọc bản đã lưu</span></div>' +
        '<div class="netbar" id="czFallback" hidden>' + icon('database', 'i-s') + '<span>Đang dùng dữ liệu dự phòng</span>' +
          '<button class="btn pri sm" id="czFallbackBtn" type="button" title="Thử nối lại máy chủ">Thử lại</button></div>' +
        '<div class="netbar" id="czUpdate" hidden>' + icon('refresh', 'i-s') + '<span>Đã có bản cập nhật</span>' +
          '<button class="btn pri sm" id="czUpdateBtn" type="button">Tải lại</button></div>';
      d.body.appendChild(w);
      w.querySelector('#czFallbackBtn').addEventListener('click', function () {
        clearFallback(); paintFallback();
        try { location.reload(); } catch (e) {}
      });
      w.querySelector('#czUpdateBtn').addEventListener('click', applyUpdate);
    }
    return w;
  }
  function paintOffline() {
    netBars();
    var bar = d.getElementById('czOffline');
    if (bar) bar.hidden = !!navigator.onLine;
  }
  /* Fallback stays automatic and silent; API backoff and recovery are unchanged. */
  function paintFallback() {
    netBars();
    var bar = d.getElementById('czFallback');
    if (bar) bar.hidden = true; // Fallback is automatic, not a recurring reader notification.
  }
  function showUpdateBar(w) {
    swWaiting = w;
    netBars();
    var bar = d.getElementById('czUpdate');
    if (bar) bar.hidden = true;
    // Keep the new worker waiting. It activates naturally after old tabs close;
    // never reload an active reading/admin session or show an entry banner.
  }
  function applyUpdate() {
    var bar = d.getElementById('czUpdate');
    if (bar) bar.hidden = true;
    if (swWaiting) {
      swWantReload = true;
      try { swWaiting.postMessage({ type: 'SKIP_WAITING' }); }
      catch (e) { try { location.reload(); } catch (e2) {} }
    } else { try { location.reload(); } catch (e) {} }
  }
  function swRegister() {
    try {
      navigator.serviceWorker.register('/sw.js').then(function (reg) {
        /* Track waiting workers silently; activation follows the normal SW lifecycle. */
        if (reg.waiting && navigator.serviceWorker.controller) showUpdateBar(reg.waiting);
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdateBar(nw);
          });
        });
      }).catch(function () {});
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (swWantReload) { swWantReload = false; try { location.reload(); } catch (e) {} }
      });
    } catch (e) {}
  }
  function pwaInit() {
    netBars(); paintOffline(); watchDataChanged();
    w.addEventListener('online', paintOffline);
    w.addEventListener('offline', paintOffline);
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    /* đăng ký sau khi trang tải xong để không giành mạng với nội dung chính */
    if (d.readyState === 'complete') swRegister(); else w.addEventListener('load', swRegister);
  }
  /* thanh mục ở đầu trang: gạch chân trượt sang mục đang xem, không chỉ là mấy chữ chết */
  function navInk(host) {
    var nav = host.querySelector('#czNav');
    if (!nav) return;
    var links = Array.prototype.slice.call(nav.querySelectorAll('a[data-k]'));
    if (!links.length) return;
    var ids = links.map(function (a) { return (a.getAttribute('href') || '').split('#')[1] || ''; });
    var have = ids.filter(function (id) { return !!(id && d.getElementById(id)); }).length;
    /* Đánh dấu mục đang xem trong sidebar (.on + aria-current), chỉ ghi khi đổi. */
    function mark(el) {
      links.forEach(function (a) {
        var on = a === el;
        if (a.classList.contains('on') !== on) a.classList.toggle('on', on);
        var cur = a.getAttribute('aria-current') === 'page';
        if (on && !cur) a.setAttribute('aria-current', 'page');
        else if (!on && cur) a.removeAttribute('aria-current');
      });
    }
    var here = links.filter(function (a) { return a.classList.contains('on'); })[0];
    mark(here || null);
    if (have < 2) return;
    /* Tô sáng mục sidebar chỉ tính MỘT lần lúc mở panel (mountHeader gọi
       host._navRefresh), không chạy theo mỗi khung hình cuộn. */
    function refresh() {
      /* getBoundingClientRect thay cho offsetTop: offsetTop tính theo offsetParent,
         nên khi khối nằm trong một lớp có position thì nó trả về số nhỏ và mục
         “Lịch ra chương” bị tô sáng ngay khi vừa vào trang chủ. Rect là toạ độ
         thật trên màn hình nên đúng với mọi bố cục — và giờ chỉ chạy một lần mỗi
         lần mở panel nên chi phí đọc layout này không đáng kể. */
      var cur = null;
      ids.forEach(function (id, i) {
        var el = d.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 150) cur = i;
      });
      mark(cur == null ? here : links[cur]);
    }
    host._navRefresh = refresh;
    d.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('#czNav a'); if (a) mark(a); });
  }
  /* Chân trang nền tối, HAI tầng ngăn bằng đường kẻ tóc:
       trên  · khoá chữ ssochuz + một câu cảm ơn, dồn trái, không hộp lồng hộp
       dưới  · bản quyền (trái) + ba liên kết ngoài (phải)
     Nền tối CỐ ĐỊNH (web chỉ còn một tông tối) để chân trang luôn giống mẫu.
     Trang hướng dẫn đã bỏ (2026-11-01) nên chân trang chỉ còn kênh liên lạc. */
  function mountFooter(host) {
    if (!host) return;
    host.className = 'ftr';
    var fb = 'https://www.facebook.com/profile.php?id=61592803761987';
    host.innerHTML = '<div class="in">' +
      '<div class="ft-brand">' +
        '<a class="logo ft-logo" href="/" title="ssochuz library — về trang chủ">' + MARK() + '</a>' +
        '<p class="ft-note">Cảm ơn bạn đã ủng hộ và đồng hành cùng ssochuz library.</p>' +
      '</div>' +
      '<div class="ft-base">' +
        '<span class="ft-copy">© ' + new Date().getFullYear() + ' ssochuz library</span>' +
        '<nav class="ft-links" aria-label="Kênh liên lạc">' +
          '<a href="' + esc(fb) + '" target="_blank" rel="noopener">Facebook</a>' +
          '<a href="/khao-sat">Bình chọn lên kệ</a>' +
          '<a href="https://www.mebmarket.com" target="_blank" rel="noopener">MebMarket</a>' +
          '<a href="#donate" id="czDonateBtn" title="Ủng hộ ssochuz library qua MoMo">' + icon('donate', 'i-s') + 'Ủng hộ</a>' +
        '</nav>' +
      '</div>' +
    '</div>';
    var dnBtn = host.querySelector('#czDonateBtn');
    if (dnBtn) dnBtn.addEventListener('click', function (e) { e.preventDefault(); openDonateModal(); });
  }
  var DEFAULT_MOMO_URL = 'https://me.momo.vn/WEI5TAs5fJUnfasNfEugF2';
  function openDonateModal() {
    var ex = d.getElementById('czDonateModal');
    if (ex) ex.remove();
    var cfg = donationCfg() || {};
    var rawMomo = String(cfg.momo || DEFAULT_MOMO_URL || '').trim();
    var qr = String(cfg.qr || '').trim();
    var msg = String(cfg.message || 'Cảm ơn bạn đã đồng hành cùng ssochuz library.').trim();
    var accName = String(cfg.accountName || '').trim();
    var isUrl = /^https?:\/\//i.test(rawMomo);
    var href = rawMomo ? (isUrl ? rawMomo : ('https://me.momo.vn/' + encodeURIComponent(rawMomo.replace(/\s+/g, '')))) : '#';

    var wrap = d.createElement('div');
    wrap.id = 'czDonateModal';
    wrap.className = 'dn-modal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'Ủng hộ qua MoMo');
    wrap.innerHTML =
      '<div class="dn-box">' +
        '<button type="button" class="dn-x" aria-label="Đóng">×</button>' +
        '<h3>Ủng hộ</h3>' +
        '<p class="dn-sub">' + esc(msg) + '</p>' +
        (qr && /^https?:\/\/|^\//i.test(qr) ? '<div class="dn-qr"><img src="' + esc(qr) + '" alt="Mã QR MoMo" width="188" height="188" decoding="async"></div>' : '') +
        (accName ? '<p class="dn-owner">' + esc(accName) + '</p>' : '') +
        '<a class="dn-btn' + (rawMomo ? '' : ' is-off') + '" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' +
          '<img class="dn-momo" src="/assets/brand/momo-logo.webp" alt="" width="20" height="20">' +
          '<span>Ủng hộ qua MoMo</span>' +
        '</a>' +
        (rawMomo ? '<div class="dn-copy"><span class="dn-copy-v">' + esc(rawMomo) + '</span><button type="button" class="dn-copy-b">Sao chép</button></div>' : '') +
      '</div>';

    var close = function () {
      wrap.remove();
      d.removeEventListener('keydown', onKey);
    };
    var onKey = function (e) { if (e.key === 'Escape') close(); };
    d.addEventListener('keydown', onKey);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    wrap.querySelector('.dn-x').addEventListener('click', close);
    var cpBtn = wrap.querySelector('.dn-copy-b');
    if (cpBtn) {
      cpBtn.addEventListener('click', function () {
        var done = function () {
          cpBtn.textContent = 'Đã chép';
          setTimeout(function () { cpBtn.textContent = 'Sao chép'; }, 1500);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(rawMomo).then(done).catch(done);
        } else { done(); }
      });
    }
    d.body.appendChild(wrap);
  }
  function mountShell(opt) {
    opt = opt || {};
    if (d.getElementById('hdr')) mountHeader(d.getElementById('hdr'), opt.active);
    if (d.getElementById('ftr')) mountFooter(d.getElementById('ftr'));
  }

  /* Tô đậm phần khớp trong tên truyện: tách chuỗi TRƯỚC khi escape từng khúc —
     esc() đổi ký tự thành entity nên không thể tìm vị trí trên chuỗi đã escape. */
  function jumpHL(text, q) {
    var t = String(text || '');
    if (!q) return esc(t);
    var i = t.toLowerCase().indexOf(q);
    if (i < 0) return esc(t);
    return esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length));
  }
  /* -- tìm kiếm nổi (Ctrl+K) ------------------------------------------- */
  var jumpMounted = false, jumpList = [], jumpCur = 0, jumpOpts = [];
  /* TÌM GẦN ĐÂY — pattern của cmdk (pacocoursey, MIT): bảng lệnh mở ra là phải
     có việc để làm ngay, không phải một tờ giấy trắng chờ người ta nghĩ ra thứ
     cần gõ. Lưu tối đa 5 cụm, mới nhất trước, bỏ trùng không phân biệt hoa
     thường. localStorage có thể bị chặn (chế độ riêng tư) nên mọi lối vào đều
     bọc try/catch — hỏng thì palette vẫn chạy, chỉ mất nhóm này. */
  var RJUMP = 'cz.jump.recent';
  function recentGet() {
    try {
      var raw = w.localStorage.getItem(RJUMP);
      var a = raw ? JSON.parse(raw) : [];
      return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x.trim(); }).slice(0, 5) : [];
    } catch (e) { return []; }
  }
  function recentPut(q) {
    var t = String(q || '').trim();
    if (!t) return;
    try {
      var a = recentGet().filter(function (x) { return x.toLowerCase() !== t.toLowerCase(); });
      a.unshift(t);
      w.localStorage.setItem(RJUMP, JSON.stringify(a.slice(0, 5)));
    } catch (e) { /* không lưu được thì thôi */ }
  }
  function recentClear() {
    try { w.localStorage.removeItem(RJUMP); } catch (e) { /* bỏ qua */ }
  }
  function openJump() {
    var box = d.getElementById('czJumpBox');
    if (!box) {
      box = d.createElement('div');
      box.id = 'czJumpBox'; box.className = 'jump';
      box.innerHTML = '<div class="scrim"></div><div class="box">' +
        '<div class="q"><span class="qi" aria-hidden="true">' + icon('search', 'i-s') + '</span>' +
          '<input id="czJumpInput" type="search" placeholder="Tìm truyện, tác giả, couple…" autocomplete="off" spellcheck="false" ' +
            'role="combobox" aria-expanded="true" aria-controls="czJumpRes" aria-autocomplete="list" aria-label="Tìm truyện, tác giả, couple">' +
          '<button class="qx" type="button" data-close aria-label="Đóng tìm kiếm">' + icon('x', 'i-s') + '</button></div>' +
        '<div class="jhead"><span id="czJumpCtx">Truyện</span><em id="czJumpCnt"></em></div>' +
        '<div class="res" id="czJumpRes" role="listbox" aria-label="Kết quả tìm kiếm"></div>' +
        '<div class="foot"><span><kbd>↑</kbd><kbd>↓</kbd> chọn</span>' +
          '<span><kbd>↵</kbd> mở</span><span><kbd>Esc</kbd> đóng</span></div></div>';
      d.body.appendChild(box);
      box.addEventListener('click', function (e) {
        if (e.target.classList.contains('scrim') || e.target.closest('[data-close]')) return close();
        /* bấm một cụm "Tìm gần đây" ⇒ đền cụm đó vào ô và tìm lại, KHÔNG nhảy
           trang: người dùng bấm để LỌC tiếp, không phải để rời bảng tìm. */
        var rc = e.target.closest('[data-q]');
        if (rc) {
          e.preventDefault();
          var i1 = box.querySelector('#czJumpInput');
          i1.value = rc.getAttribute('data-q');
          paint(i1.value);
          i1.focus();
          return;
        }
        if (e.target.closest('[data-clear-recents]')) {
          e.preventDefault();
          recentClear();
          paint(box.querySelector('#czJumpInput').value);
          return;
        }
        /* bấm một kết quả thật ⇒ nhớ cụm vừa gõ cho lần mở sau */
        if (e.target.closest('#czJumpRes [role="option"]')) recentPut(box.querySelector('#czJumpInput').value);
      });
      var input = box.querySelector('#czJumpInput');
      input.addEventListener('input', function () { paint(input.value); });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') return close();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          /* kẹp theo jumpOpts (mọi mục chọn được, gồm cả "Tìm gần đây" là <button>) chứ
             không theo jumpList (chỉ truyện) — kẹp sai là phím ↓ đứng lại ở nhóm đầu */
          jumpCur = Math.max(0, Math.min(jumpOpts.length - 1, jumpCur + (e.key === 'ArrowDown' ? 1 : -1)));
          paintLast();
        }
        if (e.key === 'Enter') {
          /* chọn bằng phím: mục "tìm gần đây" thì ĐỀN cụm đó vào ô (không nhảy
             trang), mục truyện thì ghi nhớ cụm đang gõ rồi mới đi. */
          var o0 = jumpOpts[jumpCur];
          if (!o0) return;
          if (o0.hasAttribute('data-q')) {
            var i0 = box.querySelector('#czJumpInput');
            i0.value = o0.getAttribute('data-q');
            paint(i0.value);
            return;
          }
          recentPut(input.value);
          location.href = o0.getAttribute('href');
        }
      });
      box._close = close;
      jumpMounted = true;
    }
    function close() {
      if (!box.classList.contains('on')) return;
      box.classList.add('closing');                                     /* nhịp đóng 150ms */
      setTimeout(function () {
        box.classList.remove('on'); box.classList.remove('closing');
        d.body.classList.remove('noscroll');
      }, ms('--t-close', 150));
    }
    box.classList.add('on');
    d.body.classList.add('noscroll');
    var inp = box.querySelector('#czJumpInput');
    inp.value = ''; paint('');
    setTimeout(function () { inp.focus(); }, 40);
    if (!memo.reg) registry().then(function () { paint(inp.value); });
  }
  /* Gõ tên CHƯƠNG (mục rà soát duyệt 15/12/2026): hỏi mục lục nhẹ của các bộ
     người ĐANG ĐỌC — CZ.toc đã memo trong phiên, giới hạn 15 bộ mới đọc nhất
     để gõ phím không phải chờ cả kho. Nhóm “Chương” chèn lên ĐẦU khi có kết
     quả; token + so khớp lại câu đang gõ để kết quả của cụm cũ không trộn vào. */
  var jumpChapToken = 0;
  function jumpChapters(ql, qf) {
    if (!ql || typeof toc !== 'function') return;
    var token = ++jumpChapToken;
    var bySlug = {};
    libList().forEach(function (n) { bySlug[n.slug] = n; });
    var slugs = libList().filter(function (n) { return progress(n) > 0; })
      .sort(function (a, b) { return (lastReadAt(b) || 0) - (lastReadAt(a) || 0); })
      .slice(0, 15).map(function (n) { return n.slug; });
    if (!slugs.length) return;
    Promise.all(slugs.map(function (s) { return toc(s).catch(function () { return null; }); }))
      .then(function (tocs) {
        if (token !== jumpChapToken) return;           /* người đã gõ tiếp */
        var box = d.getElementById('czJumpBox');
        if (!box || !box.classList.contains('on')) return;
        var inp = box.querySelector('#czJumpInput');
        var nowQ = fold(String((inp && inp.value) || '').trim().toLowerCase());
        if (nowQ !== qf) return;                       /* câu đang gõ đã đổi */
        var res = box.querySelector('#czJumpRes');
        if (!res) return;
        var rows = [];
        tocs.forEach(function (tc, si) {
          if (!tc || !Array.isArray(tc.chapters) || rows.length >= 6) return;
          var slug = slugs[si];
          var n = bySlug[slug];
          tc.chapters.forEach(function (c, idx) {
            if (rows.length >= 6) return;
            var t = String((c && c.t) || '').trim();
            if (!t) return;
            var lt = t.toLowerCase();
            if (lt.indexOf(ql) < 0 && fold(lt).indexOf(qf) < 0) return;
            rows.push('<a href="' + esc(storyURL(slug) + 'chuong-' + (idx + 1) + '/') +
              '" role="option" aria-selected="false">' +
              '<span class="th">' + (n && coverSrc(n) ? '<img src="' + esc(coverSrc(n)) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') + '</span>' +
              '<span class="tx"><b>' + jumpHL(t, ql) + '</b><span>' + esc(n ? n.title : tc.title || slug) + '</span></span>' +
              '<span class="ch"></span></a>');
          });
        });
        if (!rows.length) return;
        var gh = '<div class="jg" role="group" aria-label="Chương"><span class="jgl">Chương</span>' + rows.join('') + '</div>';
        Array.prototype.forEach.call(res.querySelectorAll('[role="option"]'), function (a) {
          a.classList.remove('on');
          a.setAttribute('aria-selected', 'false');
        });
        res.innerHTML = gh + res.innerHTML;
        jumpOpts = Array.prototype.slice.call(res.querySelectorAll('[role="option"]'));
        jumpCur = 0;
        if (jumpOpts[0]) { jumpOpts[0].classList.add('on'); jumpOpts[0].setAttribute('aria-selected', 'true'); }
      });
  }
  function paint(q) {
    var box = d.getElementById('czJumpBox'); if (!box) return;
    var res = box.querySelector('#czJumpRes');
    var ql = String(q || '').trim().toLowerCase();
    /* 01/12/2026 (mục 2.2): khớp thêm KHÔNG DẤU (fold) và TÓM TẮT. Thứ tự ưu
       tiên giữ nguyên — tên truyện (đầu chuỗi > giữa chuỗi) > tác giả/couple >
       năm; tóm tắt chỉ cộng 1 nên bộ chỉ khớp qua tóm tắt xếp cuối, không đẩy
       truyện đúng tên xuống. Dòng phụ của những bộ ấy hiện đoạn tóm tắt khớp. */
    /* so cả bản fold của chuỗi nguồn: cụm gõ vào có thể đã không dấu sẵn (“thuong”)
       trong khi tên/tóm tắt có dấu (“thưởng”) ⇒ không lấy “q đổi sau fold” làm điều kiện */
    var qf = fold(ql);
    function hit(str) { var t = String(str || '').toLowerCase(); return t.indexOf(ql) >= 0 || fold(t).indexOf(qf) >= 0; }
    function hitStart(str) { var t = String(str || '').toLowerCase(); return t.indexOf(ql) === 0 || fold(t).indexOf(qf) === 0; }
    function synOnly(n) { return !hit(n.title) && !hit(n.author) && !hit(n.couple) && hit(n.syn); }
    var lib = libList();
    function score(n) {
      var s = 0;
      if (!ql) return 1;
      if (hitStart(n.title)) s += 6;
      else if (hit(n.title)) s += 4;
      if (hit(n.author)) s += 2;
      if (hit(n.couple)) s += 2;
      if (String(n.year || '').indexOf(ql) >= 0) s += 1;
      if (hit(n.syn)) s += 1;
      /* gõ tên thể loại (“ngon tinh”) cũng ra mọi bộ thuộc thể loại đó — dưới
         tên/số (4–6), ngang tác giả (2–3) để bộ đúng tên vẫn đứng đầu */
      if (genresOf(n).some(hit)) s += 3;
      return s;
    }
    function genreOnly(n) { return !hit(n.title) && !hit(n.author) && !hit(n.couple) && !hit(n.syn) && genresOf(n).some(hit); }
    /* đoạn tóm tắt quanh chỗ khớp (~70 chữ) để người đọc hiểu vì sao bộ này ra */
    function synSnippet(n) {
      var syn = String(n.syn || ''), f = fold(syn), i = f.indexOf(qf);
      if (i < 0) i = syn.toLowerCase().indexOf(ql);
      if (i < 0) return syn.slice(0, 70);
      var a = Math.max(0, i - 24), b = Math.min(syn.length, i + 50);
      return (a > 0 ? '…' : '') + syn.slice(a, b).trim() + (b < syn.length ? '…' : '');
    }
    jumpList = lib.map(function (n) { return { n: n, s: score(n) }; })
      .filter(function (x) { return x.s > 0; })
      .sort(function (a, b) { return b.s - a.s || (b.n.chapters - a.n.chapters); })
      .slice(0, 24).map(function (x) { return x.n; });
    jumpCur = 0;
    var cnt = box.querySelector('#czJumpCnt'), ctx = box.querySelector('#czJumpCtx');
    /* một dòng kết quả dùng cho CẢ ba nhóm — cùng một kiểu nên mắt không phải
       học lại; `right` là chữ cột phải (số chương, hoặc "chương N" với đọc tiếp) */
    function bookRow(n, right) {
      var im = coverSrc(n);
      /* dòng phụ chỉ có tác giả · couple; số chương dồn sang cột phải để mắt
         quét tên trước, không phải đọc hết câu */
      var meta = [n.author, n.couple].filter(Boolean).map(esc).join(' · ');
      if (ql && synOnly(n)) meta = (meta ? meta + ' — ' : '') + '“' + esc(synSnippet(n)) + '”';
      if (ql && genreOnly(n)) meta = (meta ? meta + ' — ' : '') + 'Thể loại: ' + esc(genresOf(n).join(', '));
      var ch = right != null ? right : ((parseInt(n.chapters, 10) || 0) > 0 ? countText(n) : '');
      return '<a href="' + esc(storyURL(n.slug)) + '" role="option" aria-selected="false">' +
        '<span class="th">' + (im ? '<img src="' + esc(im) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') + '</span>' +
        '<span class="tx"><b>' + jumpHL(n.title, ql) + '</b><span>' + meta + '</span></span>' +
        '<span class="ch">' + esc(ch) + '</span></a>';
    }
    if (!jumpList.length) {
      if (cnt) cnt.textContent = '';
      if (ctx) ctx.textContent = 'Truyện';
      res.innerHTML = ql
        ? '<div class="jem"><b>Không tìm thấy “' + esc(String(q).trim()) + '”</b><span>Thử tên khác, hoặc tìm theo tác giả / couple / thể loại.</span>' +
          '<span class="jlinks">Tìm cụm này ở <a href="/tac-gia/?q=' + encodeURIComponent(slugify(q)) + '">Tác giả</a> · <a href="/couple/?q=' + encodeURIComponent(slugify(q)) + '">Couple</a></span></div>'
        : '<div class="jem"><b>Đang tải thư viện…</b></div>';
      jumpOpts = [];
      jumpChapters(ql, qf);   /* không khớp bộ nào vẫn có thể khớp tên chương */
      return;
    }
    /* một khung nhóm dùng ba lần — viết tay ba lần là ba lần lặp chuỗi dài */
    function grp(label, body, extra) {
      return '<div class="jg" role="group" aria-label="' + esc(label) + '"><span class="jgl">' + esc(label) +
        (extra || '') + '</span>' + body + '</div>';
    }
    var html = '';
    if (ql) {
      /* CÓ GÕ: đúng một nhóm kết quả, y như trước — không chèn gì làm chậm mắt */
      if (ctx) ctx.textContent = 'Truyện';
      if (cnt) cnt.textContent = jumpList.length + ' bộ';
      html = jumpList.map(function (n) { return bookRow(n); }).join('');
      jumpChapters(ql, qf);
    } else {
      /* CHƯA GÕ GÌ (pattern cmdk — MIT, github.com/pacocoursey/cmdk): bảng tìm mở
         ra phải có việc làm ngay. Hai nhóm trên cùng là thứ CỦA RIÊNG người này
         (vừa tìm gì, đang đọc dở bộ nào), nhóm cuối vẫn là danh sách toàn thư viện
         như bản cũ nên không mất lối vào nào. */
      var rec = recentGet();
      var rows = [];
      try { rows = (w.CZPersonal && w.CZPersonal.progressRows) ? w.CZPersonal.progressRows().slice(0, 3) : []; }
      catch (e) { rows = []; }
      var bySlug = {};
      lib.forEach(function (n) { bySlug[n.slug] = n; });
      /* progressRows() đã sắp theo updatedAt giảm dần nên nhóm này đúng thứ tự
         "vừa đọc gì gần đây" — cùng một nguồn với dải Đọc tiếp trên trang chủ,
         không nhân bản logic sắp xếp ra chỗ thứ hai */
      var resume = rows.map(function (r) {
        var n = bySlug[r.slug];
        if (!n) return null;
        var ci = parseInt(r.chapterIndex, 10) || 0;
        return bookRow(n, ci > 0 ? 'chương ' + ci : '');
      }).filter(Boolean);
      if (rec.length) {
        html += grp('Tìm gần đây', '<span class="jrecs">' + rec.map(function (t) {
          return '<button type="button" class="jrec" role="option" aria-selected="false" data-q="' + esc(t) + '">' +
            icon('clock', 'i-s') + '<span>' + esc(t) + '</span></button>';
        }).join('') + '</span>', '<button type="button" class="jgc" data-clear-recents>Xoá</button>');
      }
      if (resume.length) html += grp('Đọc tiếp', resume.join(''));
      if (ctx) ctx.textContent = (rec.length || resume.length) ? 'Tất cả truyện' : 'Truyện';
      if (cnt) cnt.textContent = jumpList.length + ' bộ';
      html += grp('Tất cả truyện', jumpList.map(function (n) { return bookRow(n); }).join(''));
    }
    res.innerHTML = html;
    /* jumpOpts là NGUỒN SỰ THẬT cho phím ↑/↓/↵: lấy theo role chứ không theo thẻ,
       vì nhóm "Tìm gần đây" là <button> (điền cụm vào ô) chứ không phải <a>. */
    jumpOpts = Array.prototype.slice.call(res.querySelectorAll('[role="option"]'));
    if (jumpOpts[0]) { jumpOpts[0].classList.add('on'); jumpOpts[0].setAttribute('aria-selected', 'true'); }
  }
  function paintLast() {
    var box = d.getElementById('czJumpBox'); if (!box) return;
    var as = box.querySelectorAll('#czJumpRes [role="option"]');
    Array.prototype.forEach.call(as, function (a, i) {
      var on = i === jumpCur;
      a.classList.toggle('on', on);
      a.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (as[jumpCur]) as[jumpCur].scrollIntoView({ block: 'nearest' });
  }

  /* ======================= 7c. BÌNH LUẬN (dùng chung) ======================
     Một khung bình luận tái sử dụng: trang truyện (tab "Đánh giá") và NGAY TRONG
     TRANG ĐỌC đều gọi chung hàm này, nên không còn cảnh phải thoát trang đọc mới
     bình luận được. Có lọc theo chương, đếm số, xoá bình luận của mình (quản trị
     xoá được của người khác), và tự hiện nút đăng nhập khi chưa đăng nhập.      */
  var CMT = (function () {
    var seq = 0;
    function mount(host, opt) {
      opt = opt || {};
      if (!host) return null;
      var id = 'czc' + (++seq);
      var slug = String(opt.slug || '');
      var chap = Math.max(0, parseInt(opt.ch, 10) || 0);
      /* chLabel: chữ hiện cho người đọc ("Chương 1", "Ngoại truyện 2"…). Số `chap` chỉ là
         vị trí trong kho chương nên không phải lúc nào cũng trùng tên chương thật. */
      var chLabel = String(opt.chLabel || '').trim();
      /* `setChapter(c, label, title)` đổi cả số lẫn NHÃN lẫn TÊN CHƯƠNG: người
         đọc lật chương thì nhãn “Chương 3” phải đi theo, không được giữ nhãn của
         chương mở đầu tiên. */
      function setChLabel(v) { chLabel = String(v || '').trim(); }
      function chWord() { return chLabel || (chap ? 'chương ' + chap : ''); }
      /* VỊ TRÍ ≠ SỐ TRÊN TIÊU ĐỀ. Rất nhiều bộ mở màn bằng “Lời mở đầu”/“Bắt đầu
         đăng ký”: người đọc đang ở VỊ TRÍ 5 mà tiêu đề ghi “Chương 4”. Bình luận
         lưu `ch` = VỊ TRÍ (giống phiếu thích, số liệu xem theo chương…), còn
         `chLabels` do trang đọc đưa vào để hiện đúng chữ người đọc nhìn thấy.
         Nhờ vậy một câu bình luận chỉ có MỘT cách hiểu, mà nhãn vẫn đúng. */
      var chLabels = (opt.chLabels && typeof opt.chLabels === 'object') ? opt.chLabels : {};
      /* MỎ NEO TÊN CHƯƠNG (chTitle) — chống “bình luận lẫn vào chương khác”.
         `ch` là VỊ TRÍ trong danh sách chương ĐANG HIỆN, mà danh sách này đổi
         theo thời gian: chương hẹn giờ lên sóng giữa danh sách, admin xoá/đảo/
         chèn chương — mọi vị trí sau điểm đổi dịch chuyển, bình luận cũ dính sang
         chương bên cạnh. Nay mỗi bình luận mang theo TÊN CHƯƠNG lúc gửi
         (`chTitle`); khi hiển thị, ưu tiên tìm vị trí HIỆN TẠI có đúng tên đó
         (gần vị trí cũ nhất khi trùng tên), không thấy thì coi như chương đã
         xoá/đổi tên: chỉ hiện ở “Tất cả” với đúng tên đã lưu, KHÔNG dính vào
         chương nào khác. Bình luận cũ chưa có chTitle thì hành xử như trước. */
      var chTitles = (opt.chTitles && typeof opt.chTitles === 'object') ? opt.chTitles : {};
      function normTitle(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }
      var chTitle = normTitle(opt.chTitle);
      function setChTitle(v) { chTitle = normTitle(v); }
      function posOf(c) {
        var n = Number(c && c.ch) || 0;
        var t = normTitle(c && c.chTitle);
        if (!t) return n;
        var best = 0, bestD = Infinity;
        for (var k in chTitles) {
          if (normTitle(chTitles[k]) !== t) continue;
          var p = parseInt(k, 10) || 0;
          var d = Math.abs(p - n);
          if (d < bestD) { bestD = d; best = p; }
        }
        return best || -1;            /* -1 = không còn chương nào trùng tên */
      }
      function labelOf(c) {
        var n = posOf(c);
        var t = normTitle(c && c.chTitle);
        if (n > 0) {
          if (n === chap && chLabel) return chLabel;
          var v = chLabels[String(n)] || chLabels[n];
          return v ? String(v) : 'chương ' + n;
        }
        if (n < 0) return t;          /* chương đã xoá/đổi tên — giữ tên lúc gửi */
        return t || '';
      }
      var state = { all: [], byChap: {}, filter: chap > 0 && opt.chapterFilter !== false ? 'chap' : 'all', busy: false, count: 0, replyTo: '', stickerId: '', open: false, replyStickers: Object.create(null) };

      function u() { return (w.CZ_AUTH && w.CZ_AUTH.current && w.CZ_AUTH.current()) || null; }
      function tk() { return (w.CZ_AUTH && w.CZ_AUTH.token && w.CZ_AUTH.token()) || ''; }
      function base() { return API; }
      function head(txt, n) {
        return '<div class="cmt-head2"><b>' + esc(txt) + '</b>' +
          (n ? '<span class="cmt-n">' + num(n) + '</span>' : '') +
          (opt.hint ? '<span class="cmt-hint">' + esc(opt.hint) + '</span>' : '') + '</div>';
      }
      function stickerOf(stickerId) {
        var list = Array.isArray(w.CZStickers) ? w.CZStickers : [];
        for (var i = 0; i < list.length; i++) if (list[i].id === stickerId) return list[i];
        return null;
      }
      function stickerCard(sticker, compact) {
        return '<span class="cmt-sticker-card' + (compact ? ' compact' : '') + '"><img class="cmt-sticker-img" src="' + esc(sticker.thumb) + '" alt="' + esc(sticker.alt) + '" width="64" height="64" loading="lazy" decoding="async" data-emo="' + esc(sticker.fallback) + '"><span class="cmt-sticker-emoji" aria-hidden="true">' + esc(sticker.fallback) + '</span><span>' + esc(sticker.label) + '</span></span>';
      }
      function stickerWidget(scope, stickerId) {
        var selected = stickerOf(stickerId);
        var list = Array.isArray(w.CZStickers) ? w.CZStickers : [];
        return '<div class="cmt-sticker-tools" data-sticker-tools="' + esc(scope) + '">' +
          '<button type="button" class="cmt-sticker-open" data-sticker-open="' + esc(scope) + '" aria-expanded="false" aria-controls="' + esc(id + '-stickers-' + scope) + '"><span>Kèm sticker</span></button>' +
          (selected ? '<span class="cmt-sticker-selected">' + stickerCard(selected, true) + '<button type="button" data-sticker-clear="' + esc(scope) + '" aria-label="Bỏ sticker ' + esc(selected.label) + '">×</button></span>' : '') +
          '<div class="cmt-sticker-picker" id="' + esc(id + '-stickers-' + scope) + '" data-sticker-picker="' + esc(scope) + '" hidden role="group" aria-label="Chọn sticker Sso">' +
          list.map(function (sticker) {
            return '<button type="button" class="cmt-sticker-option" data-sticker-scope="' + esc(scope) + '" data-sticker-id="' + esc(sticker.id) + '" aria-label="' + esc(sticker.label + '. ' + sticker.alt) + '" title="' + esc(sticker.label) + '">' +
              '<img class="cmt-sticker-img" src="' + esc(sticker.thumb) + '" alt="" width="64" height="64" loading="lazy" decoding="async" data-emo="' + esc(sticker.fallback) + '"><span class="cmt-sticker-emoji" aria-hidden="true">' + esc(sticker.fallback) + '</span><span>' + esc(sticker.label) + '</span></button>';
          }).join('') + '</div></div>';
      }
      function bindStickerImages() {
        Array.prototype.forEach.call(host.querySelectorAll('.cmt-sticker-img'), function (image) {
          if (image.__cmtFallback) return;
          image.__cmtFallback = true;
          image.addEventListener('error', function () {
            image.hidden = true;
            var emoji = image.parentNode && image.parentNode.querySelector('.cmt-sticker-emoji');
            if (emoji) emoji.classList.add('show');
          });
        });
      }
      function filters() {
        if (opt.chapterFilter === false || !chap) return '';
        /* số trên tab = số dòng BÊN DƯỚI tab đó (chương này + bình luận chung),
           không lấy byChapter của Worker: sau khi neo lại chương bằng chTitle,
           con số theo vị trí cũ sẽ không khớp danh sách đang hiện. */
        var nAll = state.count, nCh = rowsFor('chap').length;
        /* Chỉ giữ hai lựa chọn không chồng lấn về ý nghĩa: chương hiện tại hoặc
           toàn bộ. Bình luận chung của truyện nằm trong “Tất cả” và được gắn
           nhãn “Chung” trên từng bình luận để người đọc nhận ra ngay. */
        return '<div class="cmt-filters" role="tablist">' +
          '<button class="tab' + (state.filter === 'chap' ? ' on' : '') + '" data-f="chap" role="tab">' + esc(chWord()) +
            (nCh ? ' <span class="ct">' + nCh + '</span>' : '') + '</button>' +
          '<button class="tab' + (state.filter !== 'chap' ? ' on' : '') + '" data-f="all" role="tab">Tất cả' +
            (nAll ? ' <span class="ct">' + nAll + '</span>' : '') + '</button></div>';
      }
      /* 24/12/2026 (đợt F7) — tác giả là Hội viên (c.vip từ Worker): JS chỉ gắn
         class is-vip + sao rỗng, CSS vẽ viền lụa và sao (giữ ngân sách bundle). */
      function ava(o) {
        return o && o.picture
          ? '<img class="cmt-ava" src="' + esc(o.picture) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'
          : '<span class="cmt-ava cmt-ava--ph">' + esc(String((o && (o.name || 'B')) || 'B')[0].toUpperCase()) + '</span>';
      }
      function replyForm(c) {
        var me = u();
        var target = c && (c.name || 'Bạn đọc');
        return '<div class="cmt-reply-form" data-reply-form="' + esc(c.id) + '">' +
          '<div class="cmt-reply-label">Trả lời <b>' + esc(target) + '</b></div>' +
          (!me ? '<input class="cmt-name" data-reply-name maxlength="40" autocomplete="nickname" aria-label="Tên của bạn (không bắt buộc)" placeholder="Tên của bạn (không bắt buộc)" value="' + esc(guestName()) + '">' : '') +
          '<div class="cmt-reply-row"><textarea data-reply-text="' + esc(c.id) + '" maxlength="2000" rows="2" aria-label="Viết câu trả lời cho ' + esc(target) + '" placeholder="Viết câu trả lời…"></textarea>' +
          stickerWidget(c.id, state.replyStickers[c.id] || '') +
          '<div class="cmt-reply-actions"><span class="cmt-count" data-reply-count="' + esc(c.id) + '">0/2000</span>' +
          '<button class="btn ghost sm" data-reply-cancel="' + esc(c.id) + '" type="button">Huỷ</button>' +
          '<button class="btn pri sm" data-reply-send="' + esc(c.id) + '" type="button">Gửi trả lời</button></div></div>' +
        '</div>';
      }
      function itemHTML(c) {
        var meUser = u();
        var me = meUser && (c.uid === meUser.uid || String(c.uid) === String(meUser.uid));
        var admin = !!(w.CZ_AUTH && w.CZ_AUTH.isAdmin && w.CZ_AUTH.isAdmin());
        var commentLabel = (opt.chapterFilter !== false && chap && Number(c.ch || 0) === 0 && !c.chTitle)
          ? 'Chung' : ((c.ch || c.chTitle) ? labelOf(c) : '');
        return '<div class="cmt-item' + (c.vip ? ' is-vip' : '') + '" data-id="' + esc(c.id) + '">' + ava(c) +
          '<div class="cmt-body"><div class="cmt-h">' + (c.profileId && /^[a-f0-9]{64}$/.test(c.profileId) ? '<a class="cmt-profile" href="/profile?id=' + c.profileId + '"><b>' + esc(c.name || 'Bạn đọc') + '</b></a>' : '<b>' + esc(c.name || 'Bạn đọc') + '</b>') + (c.vip ? '<i class="cmt-vip-star" title="Hội viên ssochuz" aria-label="Hội viên ssochuz"></i>' : '') +
            (c.guest ? '<span class="cmt-guest" title="Bình luận khi chưa đăng nhập">khách</span>' : '') +
            (commentLabel ? '<span class="cmt-ch">' + esc(commentLabel) + '</span>' : '') +
            '<span class="cmt-time">' + esc(timeAgo(c.createdAt)) + '</span>' +
            '<button class="cmt-reply" data-reply="' + esc(c.id) + '" type="button">Trả lời</button>' +
            ((me || admin) ? '<button class="cmt-del" data-del="' + esc(c.id) + '" title="Xoá bình luận" aria-label="Xoá bình luận">' + icon('x', 'i-s') + '</button>' : '') +
          '</div>' + (c.text ? '<div class="cmt-text">' + esc(c.text) + '</div>' : '') +
          (stickerOf(c.stickerId) ? '<div class="cmt-sticker-posted" aria-label="Sticker Sso: ' + esc(stickerOf(c.stickerId).label) + '">' + stickerCard(stickerOf(c.stickerId), false) + '</div>' : '') +
          (state.replyTo === c.id ? replyForm(c) : '') + '</div></div>';
      }
      /* LỌC THEO CHƯƠNG — và đây là chỗ từng làm bình luận “biến mất”. Nhiều
         người đọc bình luận ngay ở TRANG TRUYỆN (tab Đánh giá, gửi `ch:0`) chứ
         không vào trang đọc; bản cũ lọc CỨNG `(c.ch||0) === ch` nên những bình
         luận chung của bộ không bao giờ hiện ở tab chương đang đọc — muốn thấy
         phải bấm sang “Tất cả” (đúng hiện tượng “ở chương không thấy, qua Tất
         cả lại thấy”).
         Nay tab chương = bình luận CỦA chương này + bình luận CHUNG của bộ. Câu
         trả lời vẫn dính chương của bình luận cha (Worker giữ nguyên finalCh),
         nên luồng hội thoại không bị cắt khúc.
         Lọc theo VỊ TRÍ ĐÃ NEO LẠI (posOf): bình luận mang chTitle thì đi theo
         chương đúng tên của nó dù kho chương đã đổi thứ tự; chương đã xoá/đổi
         tên (posOf = -1) chỉ hiện ở “Tất cả” — không được dính vào chương khác. */
      function rowsFor(filter) {
        if (filter !== 'chap' && filter !== 'book') return state.all;
        if (filter === 'chap' && !chap) return [];
        return state.all.filter(function (c) {
          var n = posOf(c);
          /* “chap” = chỉ bình luận CỦA chương đang mở.
             “book” = bình luận chung của bộ (`ch:0`).
             Tách hẳn như vậy để không còn câu nào hiện ở chỗ không phải của nó;
             muốn thấy cả hai thì đã có tab “Tất cả”. */
          return filter === 'chap' ? n === chap : n === 0;
        });
      }
      function list() {
        var rows = rowsFor(state.filter);
        if (!rows.length) {
          /* nói ĐÚNG chuyện đang xảy ra: chương này chưa có ai viết, nhưng bộ
             thì có thể đã có bình luận chung — đừng để người đọc tưởng mất dữ liệu */
          var nBook = rowsFor('book').length;
          return '<div class="cmt-status">' + (state.filter === 'chap' && nBook
            ? 'Chưa có bình luận cho ' + esc(chWord()) + '. Có ' + num(nBook) +
              ' bình luận chung trong tab <b>Tất cả</b>.'
            : state.filter === 'chap'
              ? 'Chưa có bình luận cho ' + esc(chWord()) + '. Bạn mở màn nhé.'
              : 'Chưa có bình luận nào. Hãy là người đầu tiên!') + '</div>';
        }
        var children = {};
        rows.forEach(function (c) {
          var parent = c.parentId ? String(c.parentId) : '';
          (children[parent] || (children[parent] = [])).push(c);
        });
        var roots = rows.filter(function (c) {
          var p = c.parentId ? String(c.parentId) : '';
          return !p || !rows.some(function (x) { return String(x.id) === p; });
        });
        function branch(c, level, path) {
          var id = String(c.id || '');
          if (path[id]) return '';
          var next = Object.assign({}, path); next[id] = true;
          var html = '<div class="cmt-thread' + (level ? ' is-reply' : '') + '">' + itemHTML(c);
          (children[id] || []).forEach(function (child) { html += branch(child, level + 1, next); });
          return html + '</div>';
        }
        return roots.map(function (c) { return branch(c, 0, {}); }).join('');
      }
      /* tên khách được nhớ trong máy để lần sau khỏi gõ lại */
      function guestName() { return safeGet('ssochuz-cmtname') || ''; }
      function form() {
        var me = u();
        /* bản gọn (trang đọc): form thu thành MỘT hàng chữ, bấm mới mở ra —
           để cuối chương không có sẵn ba ô nhập trước khi người đọc muốn viết */
        if (opt.compact && !state.open) {
          return '<button class="cmt-open" data-openform type="button">' +
            '<span class="cmt-open-plus" aria-hidden="true">+</span>' +
            '<span>Viết bình luận…</span></button>';
        }
        if (!me) {
          /* KHÔNG bắt đăng nhập mới được bình luận: trang chưa bật Supabase thì người đọc
             vẫn viết được (bình luận gắn với mã máy ẩn danh). Có tài khoản thì tốt hơn. */
          return '<div class="cmt-form">' + ava({ name: guestName() || 'B' }) +
            '<div class="cmt-field">' +
              '<input class="cmt-name" data-name maxlength="40" autocomplete="nickname" aria-label="Tên của bạn (không bắt buộc)" placeholder="Tên của bạn (không bắt buộc)" value="' + esc(guestName()) + '">' +
              '<textarea data-text maxlength="2000" rows="' + (opt.compact ? 2 : 3) + '" aria-label="Nội dung bình luận" placeholder="' +
                (chap ? 'Nghĩ gì về ' + chWord() + '…' : 'Viết bình luận…') + ' (tối đa 2000 ký tự)"></textarea>' +
              stickerWidget('main', state.stickerId) +
              '<div class="cmt-actions">' +
                '<span class="cmt-meta">Gửi với tên khách · <button class="lk" data-login type="button">đăng nhập để có ảnh đại diện</button></span>' +
                '<span class="cmt-count" data-count>0/2000</span>' +
                '<button class="btn pri sm" data-send type="button">Gửi</button>' +
              '</div>' +
            '</div></div>';
        }
        return '<div class="cmt-form">' + ava(me) +
          '<div class="cmt-field">' +
            '<textarea data-text maxlength="2000" rows="' + (opt.compact ? 2 : 3) + '" aria-label="Nội dung bình luận" placeholder="' +
              (chap ? 'Nghĩ gì về ' + chWord() + '…' : 'Viết bình luận…') + ' (tối đa 2000 ký tự)"></textarea>' +
            stickerWidget('main', state.stickerId) +
            '<div class="cmt-actions">' +
              '<span class="cmt-meta"><b>' + esc(me.name || me.email || 'Bạn đọc') + '</b> · ' +
                '<button class="lk" data-editpf type="button">đổi tên/avatar</button> · ' +
                '<button class="lk" data-logout type="button">đăng xuất</button></span>' +
              '<span class="cmt-count" data-count>0/2000</span>' +
              '<button class="btn pri sm" data-send type="button">Gửi</button>' +
            '</div>' +
          '</div></div>';
      }
      function paint() {
        /* con số ở đầu khung phải là con số của DANH SÁCH ĐANG HIỆN. Bản cũ lấy
           `byChap[ch]` (chỉ bình luận riêng của chương) trong khi danh sách
           còn kèm bình luận chung ⇒ tiêu đề ghi 0 mà bên dưới vẫn có dòng. */
        var shown = (state.filter === 'chap' || state.filter === 'book') ? rowsFor(state.filter).length : state.count;
        host.innerHTML = '<div class="cmt-wrap' + (opt.compact ? ' cmt-compact' : '') + '" id="' + id + '">' +
          head(opt.title || 'Bình luận', shown) +
          filters() +
          '<div data-formbox>' + form() + '</div>' +
          '<div class="cmt-list" data-list>' + (state.busy ? '<div class="cmt-status">Đang tải bình luận…</div>' : list()) + '</div>' +
        '</div>';
        bind();
      }
      function bind() {
        var ta = host.querySelector('[data-text]');
        var cnt = host.querySelector('[data-count]');
        if (ta && cnt) {
          ta.addEventListener('input', function () { cnt.textContent = ta.value.length + '/2000'; });
          ta.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'enter') send();
          });
        }
        var ob = host.querySelector('[data-openform]');
        if (ob) ob.addEventListener('click', function () {
          state.open = true;
          paint();
          var t = host.querySelector('[data-text]');
          if (t) { try { t.focus(); } catch (e) {} }
        });
        host.querySelectorAll('[data-f]').forEach(function (b) {
          b.addEventListener('click', function () { state.filter = b.dataset.f; paint(); });
        });
        var lg = host.querySelector('[data-login]');
        if (lg) lg.addEventListener('click', function () {
          if (w.CZ_AUTH && w.CZ_AUTH.login) w.CZ_AUTH.login().catch(function () {});
        });
        var ep = host.querySelector('[data-editpf]');
        if (ep) ep.addEventListener('click', function () {
          if (w.CZ_AUTH && w.CZ_AUTH.editProfileDialog) w.CZ_AUTH.editProfileDialog().then(function () { paint(); }).catch(function () {});
        });
        var lo = host.querySelector('[data-logout]');
        if (lo) lo.addEventListener('click', function () { if (w.CZ_AUTH) w.CZ_AUTH.logout().then(function () { paint(); }); });
        var sd = host.querySelector('[data-send]');
        if (sd) sd.addEventListener('click', send);
        host.querySelectorAll('[data-reply]').forEach(function (b) {
          b.addEventListener('click', function () {
            state.replyTo = state.replyTo === b.dataset.reply ? '' : b.dataset.reply;
            paint();
            var rt = host.querySelector('[data-reply-text="' + b.dataset.reply + '"]');
            if (rt) rt.focus();
          });
        });
        host.querySelectorAll('[data-reply-cancel]').forEach(function (b) {
          b.addEventListener('click', function () { state.replyTo = ''; paint(); });
        });
        host.querySelectorAll('[data-reply-text]').forEach(function (ta) {
          var id = ta.getAttribute('data-reply-text');
          var cnt = host.querySelector('[data-reply-count="' + id + '"]');
          if (cnt) ta.addEventListener('input', function () { cnt.textContent = ta.value.length + '/2000'; });
          ta.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'enter') sendReply(id);
          });
        });
        host.querySelectorAll('[data-reply-send]').forEach(function (b) {
          b.addEventListener('click', function () { sendReply(b.dataset.replySend); });
        });
        host.querySelectorAll('[data-del]').forEach(function (b) {
          b.addEventListener('click', function () { del(b.dataset.del); });
        });
        /* khi đăng nhập xong ở nơi khác, tự vẽ lại form để không còn là khách */
        if (!host._czAuthBound && w.CZ_AUTH && w.CZ_AUTH.onAuth) {
          host._czAuthBound = true;
          w.CZ_AUTH.onAuth(function () { try { paint(); } catch (e) {} });
        }
        host.querySelectorAll('[data-sticker-open]').forEach(function (button) {
          button.addEventListener('click', function () {
            var scope = button.getAttribute('data-sticker-open');
            var picker = host.querySelector('[data-sticker-picker="' + scope + '"]');
            if (!picker) return;
            var opening = picker.hidden;
            picker.hidden = !opening;
            button.setAttribute('aria-expanded', opening ? 'true' : 'false');
            if (opening) { var first = picker.querySelector('.cmt-sticker-option'); if (first) first.focus(); }
          });
        });
        host.querySelectorAll('[data-sticker-id]').forEach(function (button) {
          button.addEventListener('click', function () {
            var scope = button.getAttribute('data-sticker-scope');
            var value = button.getAttribute('data-sticker-id');
            if (!stickerOf(value)) return;
            if (scope === 'main') state.stickerId = value;
            else state.replyStickers[scope] = value;
            paint();
            var opener = host.querySelector('[data-sticker-open="' + scope + '"]');
            if (opener) opener.focus();
          });
        });
        host.querySelectorAll('[data-sticker-clear]').forEach(function (button) {
          button.addEventListener('click', function () {
            var scope = button.getAttribute('data-sticker-clear');
            if (scope === 'main') state.stickerId = '';
            else state.replyStickers[scope] = '';
            paint();
            var opener = host.querySelector('[data-sticker-open="' + scope + '"]');
            if (opener) opener.focus();
          });
        });
        bindStickerImages();
      }
      function makePayload(text, nameInput, parentId, stickerId) {
        var me = u();
        /* `ch` = VỊ TRÍ chương (cùng đơn vị với phiếu thích và số liệu theo
           chương); nhãn hiện cho người đọc do `chLabels` lo. `chTitle` = tên
           chương đầy đủ lúc gửi — mỏ neo để khi kho chương đổi thứ tự (chương
           hẹn giờ lên sóng, admin xoá/đảo chương) bình luận vẫn về đúng chương
           cũ của nó. Trả lời thì Worker tự lấy chương + chTitle của bình luận cha. */
        var payload = { text: text, ch: chap, chTitle: chTitle, vid: vid() };
        if (parentId) payload.parentId = String(parentId);
        if (stickerOf(stickerId)) payload.stickerId = String(stickerId);
        if (me) {
          payload.name = String(me.name || '').trim().slice(0, 40) || guestName();
          var pic = String(me.picture || '').trim();
          if (pic.indexOf('data:') === 0) pic = '';
          if (pic.length > 2000) pic = pic.slice(0, 2000);
          payload.picture = pic;
        } else {
          payload.name = guestName() || (nameInput ? String(nameInput.value || '').trim().slice(0, 40) : '');
        }
        return payload;
      }
      function addSent(j) {
        if (j.comment) {
          state.all.unshift(j.comment);
          state.count = j.count || (state.count + 1);
          var k = String(Number(j.comment.ch) || 0);
          state.byChap[k] = (Number(state.byChap[k]) || 0) + 1;
        }
      }
      function sendReply(parentId) {
        var safeId = String(parentId || '').replace(/[^A-Za-z0-9_-]/g, '');
        var ta = host.querySelector('[data-reply-text="' + safeId + '"]');
        var sd = host.querySelector('[data-reply-send="' + safeId + '"]');
        var nm = host.querySelector('[data-reply-form="' + safeId + '"] [data-reply-name]');
        var text = ta ? String(ta.value || '').replace(/[\r\n\t]+/g, ' ').trim() : '';
        var selectedSticker = state.replyStickers[safeId] || '';
        if (!text && !stickerOf(selectedSticker)) { toast('Nhập nội dung hoặc chọn sticker trước khi gửi.', 'err'); if (ta) ta.focus(); return; }
        if (!base()) { toast('Chưa kết nối máy chủ. Chưa gửi được.', 'err'); return; }
        if (state.busy) return;
        state.busy = true;
        if (sd) { sd.disabled = true; sd.textContent = 'Đang gửi…'; }
        if (nm && String(nm.value || '').trim()) safeSet('ssochuz-cmtname', String(nm.value).trim().slice(0, 40));
        var token = tk();
        var payload = makePayload(text, nm, safeId, selectedSticker);
        fetch(base() + '/api/comments/' + encodeURIComponent(slug), {
          method: 'POST',
          headers: token ? { 'content-type': 'application/json', authorization: 'Bearer ' + token }
                        : { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            if (!r.ok || !j.ok) throw new Error(j.error || ('HTTP ' + r.status));
            return j;
          });
        }).then(function (j) {
          state.busy = false;
          addSent(j);
          state.replyTo = '';
          state.replyStickers[safeId] = '';
          paint();
          toast('Đã gửi trả lời', 'ok');
          if (opt.onChanged) opt.onChanged(state.count);
        }).catch(function (e) {
          state.busy = false;
          paint();
          toast(friendlyAuthErr(e, 'Không gửi được trả lời. Thử lại sau.'), 'err');
        });
      }
      function send() {
        var ta = host.querySelector('[data-text]');
        var sd = host.querySelector('[data-send]');
        var text = ta ? String(ta.value || '').replace(/\s+/g, ' ').trim() : '';
        if (!text && !stickerOf(state.stickerId)) { toast('Nhập nội dung hoặc chọn sticker trước khi gửi.', 'err'); if (ta) ta.focus(); return; }
        if (!base()) { toast('Chưa kết nối máy chủ. Chưa gửi được.', 'err'); return; }
        if (state.busy) return;
        state.busy = true;
        if (sd) { sd.disabled = true; sd.textContent = 'Đang gửi…'; }
        var nm = host.querySelector('[data-name]');
        if (nm && String(nm.value || '').trim()) safeSet('ssochuz-cmtname', String(nm.value).trim().slice(0, 40));
        var token = tk();
        var payload = makePayload(text, nm, '', state.stickerId);
        fetch(base() + '/api/comments/' + encodeURIComponent(slug), {
          method: 'POST',
          headers: token ? { 'content-type': 'application/json', authorization: 'Bearer ' + token }
                        : { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            if (!r.ok || !j.ok) {
              if (r.status === 401 && token) {
                /* token hết hạn hoặc Worker chưa có SUPABASE_URL -> ưu tiên hiển thị
                   LÝ DO thật từ body Worker (bản mới trả kèm nguyên nhân cụ thể),
                   không âm thầm biến thành khách */
                throw new Error(j.error || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
              }
              throw new Error(j.error || ('HTTP ' + r.status));
            }
            return j;
          });
        }).then(function (j) {
          state.busy = false;
          addSent(j);
          state.stickerId = '';
          if (opt.compact) state.open = false;
          paint();
          toast('Đã gửi bình luận', 'ok');
          if (opt.onChanged) opt.onChanged(state.count);
        }).catch(function (e) {
          state.busy = false;
          paint();
          toast(friendlyAuthErr(e, 'Không gửi được bình luận. Thử lại sau.'), 'err');
        });
      }
      function del(cid) {
        if (!cid) return;
        confirmBox('Xoá bình luận này? Không khôi phục được.', 'Xoá').then(function (ok) {
          if (!ok) return;
          fetch(base() + '/api/comments/' + encodeURIComponent(slug) + '/' + encodeURIComponent(cid), {
            method: 'DELETE', headers: { authorization: 'Bearer ' + tk() }
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) {
              if (!r.ok || !j.ok) throw new Error(j.error || ('HTTP ' + r.status));
              state.all = state.all.filter(function (c) { return c.id !== cid; });
              state.count = Math.max(0, state.count - 1);
              load(true);
              toast('Đã xoá bình luận', 'ok');
            });
          }).catch(function (e) { toast(friendlyAuthErr(e, 'Không xoá được. Thử lại sau.'), 'err'); });
        });
      }
      function load(keepUI) {
        if (!base()) {
          host.innerHTML = '<div class="cmt-wrap"><div class="cmt-status">Chưa tải được bình luận.</div></div>';
          return Promise.resolve(0);
        }
        if (!keepUI) { state.busy = true; paint(); }
        /* lấy bình luận: trang truyện (ch=0) lấy bình luận chung; trang đọc lấy HẾT rồi
           lọc ở client để tab “Tất cả” có đủ byChapter. */
        var q = '?limit=200';
        if (chap === 0 && opt.chapterFilter === false) q += '&ch=0';
        /* truyện khóa mật mã: đính kèm token để GET comments qua được chốt
           F-003 (Worker trả 403 khi thiếu token); không có token thì bỏ qua
           — UI vẽ rỗng, đúng nghĩa "chưa mở khóa". */
        var lkTok = (w.CZ && w.CZ.lockToken && w.CZ.lockToken(slug)) || '';
        if (lkTok) q += '&token=' + encodeURIComponent(lkTok);
        return fetch(base() + '/api/comments/' + encodeURIComponent(slug) + q)
          .then(function (r) { return r.json().catch(function () { return {}; }); })
          .then(function (j) {
            state.busy = false;
            state.all = (j && j.comments) || [];
            state.byChap = (j && j.byChapter) || {};
            state.count = (j && j.count) || state.all.length;
            paint();
            if (opt.onChanged) opt.onChanged(state.count);
            return state.count;
          })
          .catch(function (e) {
            state.busy = false;
            host.innerHTML = '<div class="cmt-wrap"><div class="cmt-status">Không tải được bình luận: ' + esc(e.message || 'lỗi mạng') + '</div></div>';
            return 0;
          });
      }
      paint();
      load(true);
      return {
        reload: function () { return load(); },
        setChapter: function (c, label, title) {
          var n = Math.max(0, parseInt(c, 10) || 0);
          /* nhãn phải cập nhật CẢ khi số chương không đổi: “Chương 1: Học Sinh
             Mới” và “Chương 1” của bộ khác nhau vẫn là cùng một vị trí, còn
             tiêu đề đọc được thì đã đổi (bản cũ giữ nhãn chương mở đầu). */
          setChLabel(label);
          setChTitle(title);
          if (n === chap) { paint(); return; }
          chap = n;
          /* giữ lựa chọn khi lật chương: “Tất cả” vẫn là tất cả; nếu đang lọc
             chương thì tiếp tục lọc chương mới. */
          if (chap > 0 && opt.chapterFilter !== false) {
            if (state.filter !== 'all') state.filter = 'chap';
          } else state.filter = 'all';
          paint();
        },
        chapter: function () { return chap; },
        count: function () { return state.count; },
        host: host
      };
    }
    return { mount: mount };
  })();

  /* ======================= 8. XUẤT RA NGOÀI ============================= */
  var libCache = null;
  function listedPublicly(n) {
    if (!n) return false;
    var vis = String(n.visibility || 'public').toLowerCase();
    if (vis === 'private' || vis === 'unlisted') return false;
    var pub = String(n.pubStatus || n.pub || 'published').toLowerCase();
    if (pub === 'draft' || pub === 'pending_review' || pub === 'archived' || pub === 'rejected') return false;
    if (pub === 'scheduled') {
      var at = Date.parse(n.publishedAt || n.published_at || '');
      if (!at || at > Date.now()) return false;
    }
    return true;
  }
  /* Dòng registry có thể là null/rác (import hỏng, sửa KV tay). Bản cũ đọc
     thẳng x.slug ⇒ MỘT dòng null làm `slides()`/`editorChoice()` ném TypeError,
     và cả trang chủ rơi vào khung "Chưa tải được dữ liệu truyện" dù 66 bộ khác
     vẫn tốt. Lọc rác ở đúng một chỗ, mọi nơi khác dùng lại. */
  function regRows(reg) {
    var lib = reg && Array.isArray(reg.lib) ? reg.lib : [];
    return lib.filter(function (n) { return !!n && typeof n === 'object' && !Array.isArray(n); });
  }
  function libList() {
    if (libCache) return libCache;
    var reg = memo.reg || {};
    var list = regRows(reg).filter(listedPublicly).map(norm);
    /* bộ nào lên chương trong 10 ngày gần nhất (so với bộ mới nhất) thì gắn nhãn
       “Mới”. Tính theo NGÀY Việt Nam (dayMs) để hai bộ cùng một ngày luôn cùng
       một nhóm — bản cũ trộn mili-giây UTC với ngày lịch nên bộ “hôm nay” và
       “10 ngày trước” có lúc lệch đúng một nhãn. */
    var dates = list.map(function (n) { return String(n.updated || ''); }).sort();
    var top = dayMs(dates[dates.length - 1] || '');
    if (top) list.forEach(function (n) {
      var t = dayMs(n.updated);
      n.fresh = !!t && (top - t) <= 10 * 864e5;
    });
    libCache = list;
    return list;
  }
  function slides(reg) {
    reg = reg || memo.reg || {};
    var by = {};
    var rows = regRows(reg);
    rows.forEach(function (n) { if (n.slug) by[n.slug] = n; });
    /* registry chỉ giữ danh sách slug của khối hero — khỏi nhân đôi dữ liệu bộ truyện.
       N12: slide có thể kèm `reason` (lý do giới thiệu của ban biên tập); nhãn mặc định
       vẫn theo vị trí (slide đầu = “Nổi bật hôm nay”, các slide sau = “Đề xuất cho bạn”). */
    var s = (reg.slides || []).map(function (x) {
      var n = by[typeof x === 'string' ? x : (x && x.slug)];
      if (!n) return null;
      if (x && typeof x === 'object' && !(x.reason == null)) return Object.assign({}, x, n, { _reason: String(x.reason || '').trim() });
      return n;
    }).filter(Boolean).map(norm);
    if (s.length) return s;
    /* CHƯA có slide nào trong CMS ⇒ 8 bộ đọc được mới nhất làm slide (đúng quy
       tắc cũ, chủ trang thấy quen). 01/12/2026 từng đổi về đúng 1 bộ cho đỡ
       trùng dải “Mới cập nhật”, nhưng hero 1 mục tự ẩn cả SẠP BÁO (quạt bìa) lẫn
       nút tạm dừng ⇒ trang chủ mất sạp báo — chủ trang không muốn, trả lại. Muốn
       hero xoay theo ý mình thì chọn slide ở admin → CMS trang chủ. */
    return rows.map(norm)
      .filter(function (n) { return n.canRead; })
      .sort(byRecent)
      .slice(0, 8);
  }
  function editorChoice(reg) {
    reg = reg || memo.reg || {};
    var by = {};
    regRows(reg).forEach(function (n) { if (n.slug) by[n.slug] = n; });
    var raw = reg.editorChoice || (reg.settings && reg.settings.editorChoice) || [];
    var list = raw.map(function (x) { return by[typeof x === 'string' ? x : (x && x.slug)]; }).filter(Boolean).map(norm);
    return list;
  }
  function donationCfg(reg) {
    reg = reg || memo.reg || {};
    var d = (reg.settings && reg.settings.donation) || {};
    return d;
  }
  /* Footer đã trỏ trang bình chọn nội bộ /khao-sat; reportCfg giữ lại cho tương thích. Email nhận báo lỗi nằm trong Secret
     MAIL_TO/ADMIN_EMAILS của Worker và tuyệt đối không đi vào registry/frontend. */
  function reportCfg(reg) {
    reg = reg || memo.reg || {};
    var r = (reg.settings && reg.settings.report) || {};
    return { form: r.form || 'https://forms.gle/YW3PvtrNVQ7xt8nCA' };
  }
  function findLib(id) {
    var lib = libList();
    var i;
    for (i = 0; i < lib.length; i++) if (lib[i].slug === id || lib[i].title === id) return lib[i];
    var raw = ((memo.reg && memo.reg.lib) || []);
    for (i = 0; i < raw.length; i++) {
      if (raw[i] && (raw[i].slug === id || raw[i].title === id)) {
        var vis = String(raw[i].visibility || 'public').toLowerCase();
        if (vis === 'private') return null;
        return norm(raw[i]);
      }
    }
    return null;
  }
  function statsOf(n) {
    if (!memo.stats || !memo.stats.on || !n) return null;
    var it = memo.stats.items;
    return it[n.slug] || it[String(n.slug || '').toLowerCase()] || (n.postId ? it[n.postId] : null) || null;
  }
  var statsWatchers = [];
  function onStats(fn) {
    if (memo.stats) { fn(memo.stats); return; }
    statsWatchers.push(fn);
    if (statsWatchers.length === 1) {
      stats().then(function (s) { statsWatchers.splice(0).forEach(function (f) { f(s); }); });
    }
  }
  /* ai muốn vẽ lại ngay khi số liệu đổi (bấm thích, đọc chương…) thì đăng ký ở đây */
  var statsListeners = [];
  function onStatsChange(fn) { statsListeners.push(fn); return fn; }
  function notifyStats() {
    var s = memo.stats;
    statsListeners.forEach(function (f) { try { f(s); } catch (e) {} });
    try { w.dispatchEvent(new CustomEvent('cz:stats', { detail: s })); } catch (e) {}
  }

  /* KHUNG CHỜ DÙNG CHUNG (§1.39). Trước nay chuỗi .skcard bị chép tay hai lần
     trong cz-home.js, còn trang Tác giả / Couple / Chuyển thể thì KHÔNG có khung
     chờ nào — đo bằng jsdom với fetch trễ 1,2s thấy <main> của hai trang đó chỉ
     còn 35–37 ký tự chữ, tức một mảng trắng đúng chỗ đáng lẽ là lưới thẻ. Một hàm
     ở đây để mọi trang vẽ cùng MỘT hình dạng khung chờ (và để thêm trang mới thì
     tự có, không phải nhớ). `cls` là lớp phụ cho khung chờ nằm ngang của thẻ
     người (.psk) — mượn lại shimmer của .skel nên không tốn thêm animation. */
  function skel(n, cls) {
    var one = '<div class="skcard' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' +
      '<span class="skth"><i class="skcover-mark"></i><i class="skcover-foot"></i></span>' +
      '<div class="skcopy"><span class="skl sktitle"></span><span class="skl skbyline short"></span>' +
      '<span class="skmeta"><i class="skl skyear"></i><i class="skl skgenre"></i></span>' +
      '<span class="skprog"><i></i></span><span class="skactions"><i class="skbutton"></i><i class="skicon"></i></span></div></div>';
    return new Array((parseInt(n, 10) || 0) + 1).join(one);
  }

  w.CZ = {
    API: API, COMMUNITY_API: normalizeApi(w.CZ_COMMUNITY_API) || API, normalizeApi: normalizeApi,
    registry: registry, purgeRegistry: purgeRegistry, refreshNotifications: refreshNotifications, book: book, forgetBook: forgetBook, toc: toc, forgetToc: forgetToc, chapter: chapter, forgetChapter: forgetChapter, stats: stats, refreshStats: refreshStats, schedule: schedule,
    lockToken: lockToken, setLockToken: setLockToken, clearLockToken: clearLockToken,
    vid: vid, reportView: reportView, sendReport: sendReport, uploadReportImage: uploadReportImage, vote: vote, rate: rate, myRating: function (slug) { return jpost('/api/rate/me', { slug: slug, vid: vid() }, authToken()); },
    lib: libList, slides: slides, editorChoice: editorChoice, donationCfg: donationCfg, reportCfg: reportCfg, findLib: findLib, statsOf: statsOf, onStats: onStats,
    progress: progress, setProgress: setProgress, lastReadAt: lastReadAt,
    shelfIds: shelfIds, inShelf: inShelf, toggleShelf: toggleShelf, clearShelf: clearShelf,
    followMap: followMap, isFollowed: isFollowed, toggleFollow: toggleFollow, newChapters: newChapters,
    markFollowSeen: markFollowSeen, followBadge: followBadge, followBtn: followBtn, refreshFollowUI: refreshFollowUI,
    followPushHook: followPushHook,
    isLiked: isLiked, toggleLike: toggleLike, likedChapters: likedChapters, likedCount: likedCount, likeCount: likeCount,
    marks: marks, toggleMark: toggleMark, chaptersRead: chaptersRead,
    myReadAdd: myReadAdd, myReadSummary: myReadSummary,
    realCount: realCount, reconcileCount: reconcileCount, onStatsChange: onStatsChange, notifyStats: notifyStats,
    onDataChanged: onDataChanged, emitDataChanged: emitDataChanged,
    rdGet: rdGet, rdSet: rdSet, themeInit: themeInit, themeToggle: themeToggle, themeMeta: themeMeta,
    icon: icon, esc: esc, num: num, dateVN: dateVN, dateShort: dateShort, timeAgo: timeAgo, teaser: teaser,
    upMs: upMs, upAt: upAt, byRecent: byRecent,
    vnToday: vnToday, vnNow: vnNow, dayMs: dayMs,
    statusCls: statusCls, statusLabel: statusLabel, statusIcon: statusIcon, words: words, norm: norm, couplesOf: couplesOf, countText: countText,
    /* bóc tên chương dùng chung (src/shared/chapters.js): trang truyện, mục
       lục, nhảy chương — và trang quản trị đều qua đây, khỏi lệch nhau */
    chapInfo: function (t) { return parseChapterTitle(t); },
    /* nhãn ngắn “vừa lên chương nào” cho các danh sách ngoài trang truyện (Mới
       cập nhật, Đọc tiếp): ngoại truyện in “Ngoại truyện 2”, KHÔNG in “Chương 2” */
    chapLabel: function (t) { return chapterShortLabel(t); },
    chapNextNo: nextMainChapterNo,
    chapEmpty: chapterIsEmpty,
    chapHasMedia: chapterHasMedia,
    storyURL: storyURL, readURL: readURL, slugify: slugify, fold: fold, qs: qs, copy: copy, download: download,
    card: card, cardMeta: cardMeta, genresOf: genresOf, skel: skel, coverFB: coverFB, coverSrc: coverSrc, bookCover: bookCover, mountRail: mountRail, reveal: reveal,
    scrollUI: scrollUI, slide: slide, pageFx: pageFx, pop: pop, setIcon: setIcon, shake: shake,
    msWait: function () { return ms('--t-close', 150); }, ink: ink, inkAll: inkAll,
    mountShell: mountShell, mountHeader: mountHeader, mountFooter: mountFooter,
    openJump: openJump, toast: toast, modal: modal, confirm: confirmBox,
    comments: CMT,
    reduce: reduce, hasAPI: !!API, isMac: IS_MAC, modKey: MODKEY, modK: MODK,
    _memo: memo, _setLib: function () { libCache = null; }
  };

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', function () { CZ.themeInit(); CZ.scrollUI(); CZ.pageFx(); pwaInit(); });
  else { CZ.themeInit(); CZ.scrollUI(); CZ.pageFx(); pwaInit(); }
})(window, document);

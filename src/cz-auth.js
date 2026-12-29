/* ============================================================================
   ssochuz · ĐĂNG NHẬP (Supabase Auth — mặc định) + phiên làm việc với Worker
   ----------------------------------------------------------------------------
   Vì sao bỏ Google Identity Services làm mặc định:
     GIS bắt khai đúng "JavaScript origins" trong Google Cloud Console. Thiếu một
     origin (domain mới, bản xem trước, http/https…) là Google chặn thẳng với
     `Lỗi 400: origin_mismatch` và người dùng không thể đăng nhập.
     Supabase Auth nhận redirect URL mềm hơn nhiều, tự xử lý PKCE/refresh token,
     và vẫn cho đăng nhập bằng Google (Supabase làm trung gian OAuth).

   Luồng:
     1. Người đọc bấm "Đăng nhập" → chuyển sang Supabase → Google → quay về web.
     2. Supabase JS tự đổi `?code=…` lấy phiên (session) và cất trong localStorage.
     3. Web gửi access_token cho Worker (POST /api/auth/supabase) → Worker kiểm chữ ký
        bằng JWKS của Supabase rồi cấp session token (HS256) dùng cho bình luận.
        Nếu Worker chưa cấu hình, web dùng THẲNG access_token của Supabase
        (Worker vẫn xác thực được) nên bình luận không bị chặn.
     4. `CZ_AUTH.isAdmin()` quyết định hiện/ẩn mục Quản trị.

   TRẠNG THÁI PHIÊN — vì sao phải có (bản 1.9.9):
     Trước đây trang chỉ đọc phiên ĐÚNG MỘT LẦN lúc tải. Khi quay về từ Google,
     supabase-js còn đang đổi `?code=…` → lần đọc đó trả về null, và không ai
     nghe tiếp sự kiện SIGNED_IN của supabase-js nữa. Hậu quả: đăng nhập xong
     trang My Space vẫn nằm nguyên ở trạng thái khách ("hãy đăng nhập"), tên/ảnh
     không bao giờ hiện ra cho tới khi người dùng tự F5.
     Nay `CZ_AUTH.state()` nói rõ ba trạng thái:
        'checking' — đang hỏi Supabase/Worker, UI phải chờ chứ đừng kết luận;
        'in'       — có phiên;
        'out'      — chắc chắn chưa đăng nhập.
     `CZ_AUTH.whenSettled()` trả Promise kết thúc khi lần kiểm tra đầu xong.
     `CZ_AUTH.onAuth(fn)` vẫn như cũ: fn được gọi mỗi khi phiên đổi.

   Không cấu hình Supabase? Đặt CZ_AUTH_PROVIDER='google' trong cz-config.js để
   dùng lại cách cũ (vẫn còn trong file này), hoặc để '' để tắt đăng nhập.
   ========================================================================== */
(function (w, d) {
  'use strict';
  var LS_USER = 'ssochuz-user';
  var LS_TOKEN = 'ssochuz-auth-token';
  var LS_VIA = 'ssochuz-auth-via';           /* token đến từ Worker hay Supabase thô */
  var SB_STORAGE = 'ssochuz-sb';
  var LS_PROFILE_PFX = 'ssochuz-profile-';   /* custom name/picture override per uid */
  var user = null;          /* {uid,email,name,picture,exp,provider,admin,local} */
  var token = null;         /* session token của Worker, hoặc access_token Supabase */
  var via = '';             /* 'worker' | 'supabase' | 'local' | 'google' */
  var listeners = [];
  var sb = null;            /* Supabase client */
  var sbLoading = null;
  var fb = null;            /* Firebase browser client */
  var fbLoading = null;
  var fbAuthBound = false;
  var fbAuthPromise = null;
  var fbExchangeJobs = Object.create(null);
  /* Trang này đã từng THẤY một người dùng Firebase chưa? Dùng để phân biệt
     "đăng xuất thật" (trước có, giờ null) với "SDK không còn phiên trong máy"
     (null ngay từ đầu — Safari dọn IndexedDB, duyệt ẩn…). Ca sau KHÔNG được
     xoá phiên Worker 30 ngày đang còn hạn trong localStorage. */
  var fbSawUser = false;
  var gisReady = null;
  var settingsApplied = false;
  var settled = false;      /* đã kiểm tra phiên xong lần đầu chưa */
  var settleWaiters = [];
  var authBound = false;    /* đã nghe sự kiện của supabase-js chưa */

  function profileKey(uid) { return LS_PROFILE_PFX + (uid ? String(uid) : 'guest'); }
  function getCustomProfile(uid) {
    if (!uid) return null;
    try { return JSON.parse(lsGet(profileKey(uid)) || 'null'); } catch (e) { return null; }
  }
  function setCustomProfile(uid, data) {
    if (!uid) return;
    try {
      if (!data) localStorage.removeItem(profileKey(uid));
      else localStorage.setItem(profileKey(uid), JSON.stringify(data));
    } catch (e) {}
  }
  function mergeCustom(u) {
    if (!u || !u.uid) return u;
    var cp = getCustomProfile(u.uid);
    if (!cp) return u;
    var out = Object.assign({}, u);
    if (cp.name && String(cp.name).trim()) out.name = String(cp.name).trim().slice(0, 40);
    /* picture có thể là data URL ~1MB, nên cho phép dài hơn 500.
       pictureSet = người dùng ĐÃ QUYẾT ĐỊNH về ảnh: có ảnh thì dùng ảnh đó,
       ảnh rỗng nghĩa là đã bấm "Bỏ ảnh" — phải giữ rỗng, không được rơi về ảnh
       Google, nếu không thì "bỏ ảnh" xong F5 một cái là ảnh cũ quay lại. */
    var pic = cp.picture && String(cp.picture).trim();
    if (pic) out.picture = String(cp.picture).trim().slice(0, 1200000);
    else if (cp.pictureSet) out.picture = '';
    out._custom = true;
    return out;
  }

  /* ---------------------------------------------------------------- tiện ích */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function lsJSON(k) { try { return JSON.parse(lsGet(k) || 'null'); } catch (e) { return null; } }
  function api() { return w.CZ_API || ''; }
  function toast(msg, kind) { if (w.CZ && w.CZ.toast) w.CZ.toast(msg, kind); }
  function provider() {
    var p = String(w.CZ_AUTH_PROVIDER == null ? 'supabase' : w.CZ_AUTH_PROVIDER).toLowerCase();
    if (p === 'google' || p === 'gis') return 'google';
    if (p === 'firebase') return 'firebase';
    if (p === 'none' || p === 'off' || p === '') return '';
    return 'supabase';
  }
  function fbConfig() {
    return w.CZ_FIREBASE_CONFIG && typeof w.CZ_FIREBASE_CONFIG === 'object' ? w.CZ_FIREBASE_CONFIG : null;
  }
  /* --- authDomain CÙNG NGUỒN cho đường CHUYỂN TRANG (24/12/2026) ------------
     Firebase "redirect best practices" phương án 3. Vấn đề: authDomain mặc
     định *.firebaseapp.com KHÁC nguồn với web, nên từ Chrome 115 (phân vùng
     bộ nhớ)/Safari 16.1/Firefox ETP, signInWithRedirect không mang được phiên
     quay về (getRedirectResult rỗng, không lỗi). Cách chữa: app Firebase PHỤ
     ('czSelf') với authDomain = chính domain web — trang /__/auth/* được proxy
     cùng nguồn bởi functions/__/[[path]].js nên toàn bộ vòng đi-về nằm trong
     bộ nhớ first-party. CHỦ ĐÍCH chỉ dùng app phụ cho redirect: popup giữ app
     chính (authDomain gốc) vì popup vốn chạy tốt và KHÔNG phụ thuộc bước khai
     Google Cloud Console — lỡ chủ trang chưa khai redirect URI thì đường đăng
     nhập chính vẫn nguyên vẹn, chỉ đường dự phòng chờ khai xong mới thông. */
  function fbSelfConfig() {
    var c = fbConfig();
    if (!c || w.CZ_FIREBASE_AUTH_SELF !== true) return null;
    if (!w.location || w.location.protocol !== 'https:' || !w.location.host) return null;
    return Object.assign({}, c, { authDomain: w.location.host });
  }
  var fbSelf = null;
  function fbSelfClient() {
    if (fbSelf) return Promise.resolve(fbSelf);
    return fbClient().then(function (c) {
      if (fbSelf) return fbSelf;
      fbSelf = Object.assign({}, c, c.client(fbSelfConfig(), 'czSelf'));
      return fbSelf;
    });
  }
  /* Phát lệnh đăng nhập kiểu chuyển trang: cắm cờ rồi đi qua app phụ cùng
     nguồn nếu có; thiếu thì đành app chính (hành vi cũ). */
  function fbGoRedirect(c) {
    markFbRedirect();
    var pick = fbSelfConfig() ? fbSelfClient().catch(function () { return c; }) : Promise.resolve(c);
    return pick.then(function (rc) { return rc.signInGoogle(rc.auth, true); });
  }
  function fbReadyCfg() { var c = fbConfig(); return provider() === 'firebase' && !!(c && c.apiKey && c.projectId && c.authDomain); }
  function fbClient() {
    if (fb) return Promise.resolve(fb);
    if (fbLoading) return fbLoading;
    /* w.CZ_FIREBASE_SDK_IMPORT: móc cho jsdom — import() thật làm sập VM node
       (ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING) nên bài kiểm tiêm hàm trả
       Promise thay thế (xem tests/t_space_guest_checking.js). Trình duyệt
       thật không bao giờ đặt biến này. */
    var imp;
    try { imp = w.CZ_FIREBASE_SDK_IMPORT ? w.CZ_FIREBASE_SDK_IMPORT() : import('/firebase-client.js'); }
    catch (e) { return Promise.reject(e); }
    fbLoading = Promise.resolve(imp).then(function (mod) {
      fb = Object.assign({}, mod, mod.client(fbConfig()));
      return fb;
    }).catch(function (e) { fbLoading = null; throw e; });
    return fbLoading;
  }
  function sbURL() { return String(w.CZ_SUPABASE_URL || '').trim(); }
  function sbKey() { return String(w.CZ_SUPABASE_ANON_KEY || '').trim(); }
  function googleId() { return String(w.CZ_GOOGLE_CLIENT_ID || '').trim(); }
  function sbReady() { return provider() === 'supabase' && !!sbURL() && !!sbKey(); }
  function gisReadyCfg() { return provider() === 'google' && !!googleId(); }
  /* web đã cấu hình đăng nhập chưa (để giao diện biết nên hiện nút hay hiện hướng dẫn) */
  function configured() { return sbReady() || gisReadyCfg() || fbReadyCfg(); }

  function save(u, t, src) {
    if (u && u.uid) u = mergeCustom(u);
    user = u || null; token = t || null;
    if (!user) via = '';
    else if (src !== undefined) via = src || '';
    lsSet(LS_USER, user ? JSON.stringify(user) : null);
    lsSet(LS_TOKEN, token || null);
    lsSet(LS_VIA, user ? (via || '') : null);
    listeners.forEach(function (fn) { try { fn(user); } catch (e) {} });
    try { w.dispatchEvent(new CustomEvent('cz:auth', { detail: { user: user } })); } catch (e) {}
  }
  function load() {
    var u = lsJSON(LS_USER), t = lsGet(LS_TOKEN);
    if (u && u.exp && u.exp * 1000 < Date.now() - 60000) { u = null; t = null; }
    if (u) {
      u = mergeCustom(u);
      /* localStorage do chính trình duyệt sửa được, nên cờ quyền cũ không đáng tin.
         boot() sẽ hỏi Worker và cấp lại admin:true nếu phiên còn hợp lệ. */
      u.admin = false;
      delete u.role;
    }
    user = u; token = t || null; via = u ? (lsGet(LS_VIA) || '') : '';
  }
  function onAuth(fn) { listeners.push(fn); try { fn(user); } catch (e) {} return fn; }
  function current() { return user ? mergeCustom(user) : null; }
  function getToken() { return token; }
  function state() { return user ? 'in' : (settled ? 'out' : 'checking'); }
  function settle() {
    if (settled) return;
    settled = true;
    settleWaiters.splice(0).forEach(function (fn) { try { fn(user); } catch (e) {} });
    try { w.dispatchEvent(new CustomEvent('cz:auth-ready', { detail: { user: user } })); } catch (e) {}
  }
  function whenSettled() {
    if (settled) return Promise.resolve(user);
    return new Promise(function (res) { settleWaiters.push(res); });
  }
  function onReady(fn) {
    if (settled) { try { fn(user); } catch (e) {} return fn; }
    return whenSettled().then(function (u) { try { fn(u); } catch (e) {} });
  }
  /* Ảnh chụp nhanh tình trạng đăng nhập — My Space/admin in ra khi có trục trặc,
     để "đăng nhập rồi mà vẫn 401" có ngay dữ kiện thay vì phải đoán. */
  function diagnose() {
    return {
      provider: provider(),
      configured: configured(),
      supabaseUrl: sbURL(),
      hasSupabaseClient: !!sb,
      state: state(),
      uid: (user && user.uid) || '',
      email: (user && user.email) || '',
      name: (user && user.name) || '',
      hasPicture: !!(user && user.picture),
      tokenSource: via || (token ? 'không rõ' : 'không có'),
      exp: (user && user.exp) || 0,
      verify: w.CZ_AUTH && w.CZ_AUTH._verify ? w.CZ_AUTH._verify : null
    };
  }
  /* Phiên đã được Worker xác nhận chưa? (token Supabase thô thì chưa) */
  function verified() { return via === 'worker' || via === 'google' || via === 'firebase'; }
  function tokenIsSupabase() { return via === 'supabase'; }

  /* chỉnh sửa tên + avatar cho người dùng (lưu local + đẩy lên Supabase nếu có) */
  function updateProfile(patch) {
    patch = patch || {};
    var name = String(patch.name || '').trim().slice(0, 40);
    var picture = String(patch.picture || '').trim();
    /* data URL có thể dài ~1MB, chỉ cắt khi quá lớn để không làm hỏng ảnh */
    if (picture.length > 1200000) picture = picture.slice(0, 1200000);
    else if (picture.indexOf('data:') !== 0 && picture.length > 2000) picture = picture.slice(0, 2000);
    if (!user || !user.uid) return Promise.reject(new Error('Chưa đăng nhập'));
    if (!name) return Promise.reject(new Error('Tên không được trống'));
    var cp = getCustomProfile(user.uid) || {};
    /* Chỉ đánh dấu "đã quyết định về ảnh" khi lần này ảnh thật sự đổi — sửa mỗi
       tên mà lại ghi picture:'' thì ảnh Google của người dùng bị xoá oan. */
    var pictureSet = (cp.pictureSet === true) || (picture !== String(user.picture || ''));
    var custom = { name: name, picture: picture, pictureSet: pictureSet, at: Date.now() };
    setCustomProfile(user.uid, custom);
    var merged = Object.assign({}, user, custom, { _custom: true });
    save(merged, token);
    toast('Đã cập nhật hồ sơ', 'ok');
    /* đẩy lên Supabase để lần sau đăng nhập vẫn giữ — data URL thì bỏ qua vì Supabase chỉ nhận https */
    var picForSupa = picture.indexOf('data:') === 0 ? '' : picture;
    if (sb) {
      try {
        return sb.auth.updateUser({ data: { full_name: name, name: name, avatar_url: picForSupa || undefined, picture: picForSupa || undefined } })
          .then(function (r) {
            if (r && r.error) throw new Error(r.error.message || 'Không cập nhật được Supabase');
            return merged;
          }).catch(function (e) {
            /* lỗi Supabase không chặn việc lưu local */
            return merged;
          });
      } catch (e) { return Promise.resolve(merged); }
    }
    return Promise.resolve(merged);
  }

  /* ---------- CẮT ẢNH ĐẠI DIỆN: kéo di chuyển · thu phóng · chụm 2 ngón -------
     Mở hộp cắt, trả về data URL ảnh vuông 320px (phần trong vòng tròn).
     Huỷ / lỗi thì resolve(null) để giữ ảnh cũ. */
  function cropDialog(src) {
    if (!w.CZ || !w.CZ.modal) return Promise.resolve(null);
    var deferred = {}, settled = false;
    var promise = new Promise(function (res) { deferred.res = res; });
    function finish(value) { if (!settled) { settled = true; deferred.res(value); } }
    var m = w.CZ.modal('czCrop',
      '<div class="mh"><h4>Cắt ảnh đại diện</h4></div>' +
      '<div class="mb">' +
        '<div class="czcrop" id="czCropStage" tabindex="0" role="group"' +
          ' aria-label="Khung cắt ảnh: mũi tên dời ảnh, Shift dời nhanh, +/− thu phóng, 0 căn giữa"' +
          ' aria-describedby="czCropHint"><img alt="" draggable="false"></div>' +
        '<div class="czcrop-tools">' +
          '<button class="btn ghost sm" id="czCrOut" type="button" title="Thu nhỏ" aria-label="Thu nhỏ">−</button>' +
          '<input type="range" id="czCrZoom" min="1" max="4" step="0.01" value="1" aria-label="Thu phóng ảnh">' +
          '<button class="btn ghost sm" id="czCrIn" type="button" title="Phóng to" aria-label="Phóng to">+</button>' +
          '<button class="btn ghost sm" id="czCrReset" type="button">Căn giữa</button>' +
        '</div>' +
        /* ghi chú chỉ dành cho trình đọc màn hình (sr-only) — chủ trang muốn
           hộp cắt gọn, không hiện chữ; lối phím vẫn mô tả đủ cho SC 2.5.7 */
        '<p class="sr-only" id="czCropHint">Kéo hoặc lăn chuột để chỉnh — phần trong vòng tròn là ảnh đại diện.' +
          ' Bàn phím: phím mũi tên dời ảnh (giữ Shift dời nhanh), <kbd>+</kbd>/<kbd>−</kbd> thu phóng, <kbd>0</kbd> căn giữa.</p>' +
      '</div>' +
      '<div class="mf"><button class="btn ghost" data-close>Huỷ</button><button class="btn pri" id="czCrDone">Dùng ảnh này</button></div>',
      { onClose: function () { finish(null); } });
    var origClose = m._close;
    m._close = function () { try { if (origClose) origClose(); } catch (e) {} finish(null); };

    var stage = m.querySelector('#czCropStage');
    var img = m.querySelector('img');
    var zoomIn = m.querySelector('#czCrZoom');
    var st = { z: 1, x: 0, y: 0, base: 1, iw: 0, ih: 0, sw: 0, sh: 0, ready: false };

    function clampPos() {
      var s = st.base * st.z;
      var mw = st.iw * s, mh = st.ih * s;
      st.x = Math.min(0, Math.max(st.sw - mw, st.x));
      st.y = Math.min(0, Math.max(st.sh - mh, st.y));
    }
    function apply() {
      var s = st.base * st.z;
      img.style.transform = 'translate(' + st.x + 'px,' + st.y + 'px) scale(' + s + ')';
      if (zoomIn) zoomIn.value = String(st.z);
    }
    function setZoom(z, cx, cy) {
      z = Math.max(1, Math.min(4, z));
      var s0 = st.base * st.z, s1 = st.base * z;
      /* giữ điểm (cx,cy) đứng yên khi phóng — phóng đúng chỗ chạm */
      st.x = cx - (cx - st.x) * (s1 / s0);
      st.y = cy - (cy - st.y) * (s1 / s0);
      st.z = z;
      clampPos(); apply();
    }
    function center() {
      var s = st.base * st.z;
      st.x = (st.sw - st.iw * s) / 2;
      st.y = (st.sh - st.ih * s) / 2;
      clampPos(); apply();
    }

    img.onload = function () {
      st.sw = stage.clientWidth || 260; st.sh = stage.clientHeight || 260;
      st.iw = img.naturalWidth || 1; st.ih = img.naturalHeight || 1;
      st.base = Math.max(st.sw / st.iw, st.sh / st.ih);
      st.ready = true; st.z = 1; center();
    };
    img.onerror = function () { toast('Không đọc được ảnh', 'err'); if (m._close) m._close(); };
    try { img.crossOrigin = 'anonymous'; } catch (e) {}   /* ảnh https cho phép CORS thì cắt được */
    img.src = src;

    /* SC 2.5.7 Dragging Movements (WCAG 2.2, AA): mọi thao tác kéo đều phải có
       lối KHÔNG kéo. Thu phóng đã có thanh trượt + hai nút −/+ từ trước, nhưng
       DỜI ảnh thì chỉ có kéo (nút "Căn giữa" chỉ trả về tâm, không căn tuỳ ý được)
       ⇒ người run tay, người dùng phím, người chạm mà không kéo được thì chịu.
       Nay khung cắt nhận focus và nghe phím: mũi tên dời 8px, giữ Shift 32px,
       +/− thu phóng quanh tâm khung, 0/Home căn giữa. Kéo vẫn chạy y như cũ. */
    stage.addEventListener('keydown', function (e) {
      if (!st.ready) return;
      var step = e.shiftKey ? 32 : 8, k = e.key;
      if (k === 'ArrowLeft') st.x += step;
      else if (k === 'ArrowRight') st.x -= step;
      else if (k === 'ArrowUp') st.y += step;
      else if (k === 'ArrowDown') st.y -= step;
      else if (k === '+' || k === '=') setZoom(st.z + 0.1, st.sw / 2, st.sh / 2);
      else if (k === '-' || k === '_' || k === 'Subtract') setZoom(st.z - 0.1, st.sw / 2, st.sh / 2);
      else if (k === '0' || k === 'Home') center();
      else return;
      e.preventDefault();
      clampPos(); apply();
    });

    /* kéo + chụm: theo dõi tối đa 2 đầu chạm */
    var pts = {};
    function dist2() {
      var a = Object.keys(pts);
      if (a.length < 2) return 0;
      var p = pts[a[0]], q = pts[a[1]];
      return Math.hypot(p.x - q.x, p.y - q.y);
    }
    var pinch0 = 0, zoom0 = 1;
    stage.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      /* preventDefault chặn luôn việc khung nhận focus khi bấm, nên vừa kéo xong
         mà gõ mũi tên sẽ không ăn. Tự focus (không cuộn trang) để hai lối — kéo
         và phím — nối nhau đúng như đoạn gợi ý mô tả. */
      try {
        if (stage.ownerDocument.activeElement !== stage) stage.focus({ preventScroll: true });
      } catch (err) {}
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pts).length === 2) { pinch0 = dist2(); zoom0 = st.z; }
    });
    stage.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId] || !st.ready) return;
      var n = Object.keys(pts).length;
      if (n === 1) {
        var p = pts[e.pointerId];
        st.x += e.clientX - p.x; st.y += e.clientY - p.y;
        pts[e.pointerId] = { x: e.clientX, y: e.clientY };
        clampPos(); apply();
      } else if (n === 2 && pinch0) {
        pts[e.pointerId] = { x: e.clientX, y: e.clientY };
        var d = dist2();
        var r = stage.getBoundingClientRect();
        setZoom(zoom0 * (d / pinch0), e.clientX - r.left, e.clientY - r.top);
      }
    });
    function up(e) { delete pts[e.pointerId]; pinch0 = 0; }
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', function (e) {
      if (!st.ready) return;
      e.preventDefault();
      var r = stage.getBoundingClientRect();
      setZoom(st.z * (e.deltaY < 0 ? 1.12 : 0.9), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    if (zoomIn) zoomIn.addEventListener('input', function () { setZoom(Number(zoomIn.value) || 1, st.sw / 2, st.sh / 2); });
    var bi = m.querySelector('#czCrIn'), bo = m.querySelector('#czCrOut');
    if (bi) bi.addEventListener('click', function () { setZoom(st.z * 1.25, st.sw / 2, st.sh / 2); });
    if (bo) bo.addEventListener('click', function () { setZoom(st.z / 1.25, st.sw / 2, st.sh / 2); });
    var br = m.querySelector('#czCrReset');
    if (br) br.addEventListener('click', function () { st.z = 1; center(); });

    m.querySelector('#czCrDone').addEventListener('click', function () {
      if (!st.ready) return;
      try {
        var OUT = 320;
        var cv = d.createElement('canvas');
        cv.width = OUT; cv.height = OUT;
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, OUT, OUT);
        var s = st.base * st.z;
        ctx.drawImage(img, (-st.x) / s, (-st.y) / s, st.sw / s, st.sh / s, 0, 0, OUT, OUT);
        var out = cv.toDataURL('image/jpeg', 0.92);
        finish(out);
        try { origClose(); } catch (e) {}
      } catch (e) {
        toast('Không cắt được ảnh này (trang nguồn chặn đọc ảnh)', 'err');
      }
    });
    return promise;
  }

  function editProfileDialog() {
    location.href = '/my-space#edit-profile';
    return Promise.resolve();
  }
  /* Hồ sơ công khai trên My Space là nguồn sự thật cho TÊN + ẢNH hiển thị.
     Ba luật, mỗi luật vá một bệnh có thật:
       · Tên trống hoặc còn là chỗ giữ chỗ "Bạn đọc" → giữ tên tài khoản Google,
         đừng kéo người dùng về tên vô nghĩa khi họ chưa từng lưu hồ sơ.
       · Ảnh: chỉ ghi đè khi hồ sơ máy chủ THẬT SỰ có ý kiến (có ảnh, hoặc
         avatarOff = người dùng đã bấm "Bỏ ảnh"). Hồ sơ chưa từng chọn ảnh mà
         xoá ảnh Google đi là mất ảnh của người dùng — bệnh cũ.
       · Không đổi gì thì KHÔNG save() (save nào cũng bắn sự kiện cho mọi trang,
         lặp lại sẽ thành vòng lặp tải dữ liệu vô tận). */
  function applyServerProfile(profile) {
    if (!user || !profile) return;
    var name = String(profile.name || '').trim().slice(0, 40);
    if (name === 'Bạn đọc') name = '';
    var avatar = String(profile.avatar || '').trim().slice(0, 1200000);
    var decided = !!avatar || profile.avatarOff === true;
    var cp = getCustomProfile(user.uid) || {};
    var cur = current() || user;
    var nextName = name || cur.name || '';
    var nextPicture = decided ? avatar : String(cur.picture || '');
    if (String(cur.name || '') === nextName && String(cur.picture || '') === nextPicture) {
      if (decided && (cp.pictureSet !== true || String(cp.picture || '') !== avatar)) {
        /* ảnh giống nhau nhưng cờ quyết định chưa lưu — ghi cho lần sau */
        setCustomProfile(user.uid, Object.assign({}, cp, { pictureSet: true, picture: avatar, at: Date.now() }));
      }
      return;
    }
    var custom = Object.assign({}, cp, { name: name || '', at: Date.now() });
    if (decided) { custom.picture = avatar; custom.pictureSet = true; }
    else if (cp.pictureSet === undefined) custom.pictureSet = false;
    setCustomProfile(user.uid, custom);
    save(Object.assign({}, user, { name: nextName, picture: nextPicture }), token, via);
  }
  function isAdmin() {
    return !!(user && (user.admin === true || user.role === 'admin'));
  }

  /* ============================== SUPABASE ================================ */
  function loadSDK() {
    if (w.supabase && w.supabase.createClient) return Promise.resolve(w.supabase);
    if (sbLoading) return sbLoading;
    /* supabase-js 2.119.2 được PHÂN PHỐI CÙNG TRANG (vendor/), ghim đúng phiên
       bản thay vì kéo từ CDN ngoài không SRI — CSP script-src chỉ còn 'self' +
       accounts.google.com. Cập nhật phiên bản: `npm pack @supabase/supabase-js@<x.y.z>`,
       chép dist/umd/supabase.js vào vendor/supabase-js-<x.y.z>.min.js rồi sửa
       đường dẫn này + tests/t_vendor_supabase.mjs (hash + tên tệp). */
    var urls = ['/vendor/supabase-js-2.119.2.min.js'];
    sbLoading = new Promise(function (resolve, reject) {
      var i = 0;
      (function next() {
        if (w.supabase && w.supabase.createClient) return resolve(w.supabase);
        if (i >= urls.length) return reject(new Error('Không tải được thư viện Supabase (mạng/CDN bị chặn?)'));
        var s = d.createElement('script');
        s.src = urls[i++]; s.async = true;
        s.onload = function () { (w.supabase && w.supabase.createClient) ? resolve(w.supabase) : next(); };
        s.onerror = function () { s.remove(); next(); };
        d.head.appendChild(s);
      })();
    });
    return sbLoading;
  }
  function client() {
    if (sb) return Promise.resolve(sb);
    if (!sbReady()) {
      return Promise.reject(new Error('Chưa cấu hình Supabase — dán Project URL + anon key vào cz-config.js hoặc lưu trong trang /admin'));
    }
    return loadSDK().then(function (lib) {
      if (!sb) {
        sb = lib.createClient(sbURL(), sbKey(), {
          auth: {
            persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
            flowType: 'pkce', storageKey: SB_STORAGE
          },
          global: { headers: { 'x-client-info': 'ssochuz-web' } }
        });
        bindAuthEvents(sb);
      }
      return sb;
    });
  }
  /* user Supabase → user của web (giữ đúng shape cũ để mọi trang không phải sửa) */
  function fromSupabase(su, accessToken) {
    var md = (su && (su.user_metadata || {})) || {};
    var exp = 0;
    try { exp = su && su.expires_at ? Number(su.expires_at) : 0; } catch (e) {}
    if (!exp && accessToken) {
      try {
        var p = JSON.parse(atob(String(accessToken).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        exp = Number(p.exp) || 0;
      } catch (e) {}
    }
    var email = (su && su.email) || md.email || '';
    var base = {
      uid: (su && su.id) || '',
      email: email,
      name: md.full_name || md.name || md.user_name || email || 'Bạn đọc',
      picture: md.avatar_url || md.picture || '',
      provider: (su && ((su.app_metadata && su.app_metadata.provider) || '')) || 'supabase',
      exp: exp || (Math.floor(Date.now() / 1000) + 3600)
    };
    return mergeCustom(base);
  }
  /* gửi access_token cho Worker để lấy session token; Worker chưa sẵn sàng thì
     dùng luôn access_token (Worker vẫn xác thực được bằng JWKS của Supabase) */
  function recordVerifyError(status, error) {
    /* ghi lại để My Space / trang quản trị giải thích tại sao phiên "đăng nhập
       rồi mà vẫn 401" (bệnh hay gặp: Worker chưa ghim project Supabase) */
    try { w.CZ_AUTH._verify = { at: Date.now(), status: status, error: String(error || 'không rõ lý do') }; } catch (e) {}
  }
  function justLoggedIn() {
    try { return w.sessionStorage.getItem('ssochuz-auth-pending') === '1'; } catch (e) { return false; }
  }
  function markLoginPending() {
    try { w.sessionStorage.setItem('ssochuz-auth-pending', '1'); } catch (e) {}
  }
  function clearLoginPending() {
    try { w.sessionStorage.removeItem('ssochuz-auth-pending'); } catch (e) {}
  }
  /* Cờ "vừa rời trang để đăng nhập Google kiểu CHUYỂN TRANG (redirect)".
     Vì sao (23/12/2026): với authDomain *.firebaseapp.com, các trình duyệt
     chặn bộ nhớ bên thứ ba làm getRedirectResult trả RỖNG khi quay về — không
     user, không lỗi. Bản cũ im lặng coi như khách: người dùng "chọn tài khoản
     xong, về trang chủ vẫn chưa đăng nhập" mà không một lời giải thích.
     Có cờ này thì lúc quay về tay trắng, trang BIẾT là một cú redirect vừa
     thất bại để nói rõ và chỉ cách (cho phép cửa sổ nổi rồi thử lại). */
  var FB_REDIRECT_FLAG = 'ssochuz-fb-redirect';
  function fbRedirectPending() { try { return w.sessionStorage.getItem(FB_REDIRECT_FLAG) === '1'; } catch (e) { return false; } }
  function markFbRedirect() { try { w.sessionStorage.setItem(FB_REDIRECT_FLAG, '1'); } catch (e) {} }
  function clearFbRedirect() { try { w.sessionStorage.removeItem(FB_REDIRECT_FLAG); } catch (e) {} }
  /* Trình duyệt NHÚNG TRONG ỨNG DỤNG (Zalo, Facebook, Messenger, Instagram,
     TikTok…): window.open thường bị chặn/mở cùng tab và Google cũng từ chối
     OAuth từ webview — đăng nhập kiểu nào cũng cụt đường. Nhận diện để hướng
     dẫn mở bằng Chrome/Safari thay vì để người dùng kẹt trong vòng lặp. */
  function inAppBrowser() {
    var ua = String((w.navigator && w.navigator.userAgent) || '');
    return /FBAN|FBAV|FB_IAB|Instagram|Zalo|TikTok|musical_ly|MicroMessenger|\bLine\//i.test(ua);
  }
  function exchange(u, accessToken) {
    var base = api();
    if (!base || !accessToken) { save(Object.assign({}, u, { local: !base }), accessToken || '', 'local'); return Promise.resolve(u); }
    /* Supabase redirect + visibilitychange có thể gọi exchange hai lần. Một lần
       retry có backoff giúp tránh 429 mà không tạo vòng lặp request. */
    function request(attempt) {
      return fetch(base + '/api/auth/supabase', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accessToken: accessToken, provider: 'supabase' })
      }).then(function (r) {
        if (r.status === 429 && attempt < 1) {
          return new Promise(function (resolve) { setTimeout(resolve, 1800); }).then(function () { return request(attempt + 1); });
        }
        return r;
      });
    }
    return request(0).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.ok && j && j.ok && j.token) {
          var merged = Object.assign({}, u, j.user || {}, { admin: !!j.admin });
          clearLoginPending();
          try { w.CZ_AUTH._verify = null; } catch (e) {}
          save(merged, j.token, 'worker');
          return merged;
        }
        /* Worker từ chối đổi token → ghi LÝ DO ra console để dễ bắt bệnh
           (hay gặp nhất: Worker chưa ghim đúng project Supabase — bản token mới
           của Supabase ký ES256 nên bắt buộc Worker phải có Project URL).
           Vẫn cho đăng nhập bằng token Supabase thô — nhưng bình luận sẽ chỉ chạy
           khi Worker tự verify được token đó. */
        var reason = (j && j.error) || ('máy chủ trả ' + r.status);
        try {
          console.warn('[cz-auth] Worker không đổi được session (' + r.status + '):', reason,
            (j && j.supabaseUrl) ? ('SUPABASE_URL trên Worker: ' + j.supabaseUrl) : '');
        } catch (e) {}
        recordVerifyError(r.status, reason);
        if (justLoggedIn()) {
          clearLoginPending();
          toast('Đăng nhập Google xong nhưng máy chủ chưa xác thực được phiên này (' + reason + '). Nhờ quản trị kiểm tra — chi tiết ở trang My Space.', 'err');
        }
        var unverified = Object.assign({}, u, { admin: false });
        save(unverified, accessToken, 'supabase');
        return unverified;
      });
    }).catch(function () {
      recordVerifyError(0, 'mất mạng — không gọi được Worker');
      var unverified = Object.assign({}, u, { admin: false });
      save(unverified, accessToken, 'supabase');
      return unverified;
    });
  }
  /* dọn URL sau khi Supabase trả code về (bỏ ?code=… cho sạch, tránh reload lại đổi lần nữa).
     Bổ sung token_hash/type: link qua email quay về dạng ?token_hash=…&type=magiclink —
     thiếu là F5 một cái web lại chạy verifyOtp lần nữa (và báo "link hết hiệu lực"). */
  function cleanURL() {
    try {
      var u = new URL(w.location.href);
      var changed = false;
      ['code', 'error', 'error_description', 'state', 'provider_token', 'provider_refresh_token', 'token_hash', 'type'].forEach(function (k) {
        if (u.searchParams.has(k)) { u.searchParams.delete(k); changed = true; }
      });
      if (changed && w.history && w.history.replaceState) {
        w.history.replaceState(null, '', u.pathname + (u.searchParams.toString() ? '?' + u.searchParams.toString() : '') + u.hash);
      }
    } catch (e) {}
  }
  /* Link qua email quay về dạng ?token_hash=…&type=magiclink (khác ?code= của
     Google OAuth) — supabase-js KHÔNG tự đổi dạng này, phải gọi verifyOtp.
     Trước đây bỏ sót nên "link qua email" bấm xong vẫn chưa đăng nhập được. */
  function consumeMagicLink(c) {
    var q = null;
    try { q = new URL(w.location.href).searchParams; } catch (e) { return Promise.resolve(null); }
    var hash = q.get('token_hash') || '';
    var type = String(q.get('type') || 'magiclink').toLowerCase();
    var ok = ['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email'].indexOf(type) >= 0 ? type : 'magiclink';
    if (!hash || !q.get('type')) return Promise.resolve(null);
    return c.auth.verifyOtp({ tokenHash: hash, type: ok }).then(function (r) {
      if (r && r.error) throw new Error(r.error.message || 'Link đăng nhập không còn hiệu lực');
      return r;
    });
  }
  /* Trang vừa quay về từ Supabase? (`?code=…` của Google, `?token_hash=…` của
     link email, hoặc cờ sessionStorage đặt trước khi rời trang). */
  function justCameBack() {
    try {
      var q = new URL(w.location.href).searchParams;
      if (q.get('code') || q.get('token_hash')) return true;
    } catch (e) {}
    return justLoggedIn();
  }
  /* Supabase trả lỗi về qua URL (người dùng bấm huỷ ở Google, redirect URL chưa
     khai trong Dashboard…). Không có nhánh này thì trang im lặng như chưa từng
     đăng nhập, người dùng chỉ thấy "vẫn chưa vào được". */
  function urlAuthError() {
    try {
      var q = new URL(w.location.href).searchParams;
      var e = q.get('error_description') || q.get('error') || '';
      return e ? decodeURIComponent(String(e)).slice(0, 200) : '';
    } catch (x) { return ''; }
  }
  /* supabase-js đổi `?code=…` BẤT ĐỒNG BỘ với lần gọi getSession() đầu tiên trong
     một số bản: đọc ngay thì được null. Chờ ngắn rồi hỏi lại vài nhịp — đây là
     đúng ca "đăng nhập Google xong vẫn bị coi là khách" của bản 1.9.8. */
  function awaitSession(c, tries) {
    return c.auth.getSession().then(function (r) {
      var sess = r && r.data && r.data.session;
      if (sess && sess.access_token && sess.user) return sess;
      if (tries <= 0 || !justCameBack()) return null;
      return new Promise(function (res) { setTimeout(res, 450); }).then(function () { return awaitSession(c, tries - 1); });
    });
  }
  /* Có dấu hiệu người này ĐÃ từng đăng nhập Supabase chưa?
     ---------------------------------------------------------------------
     Vì sao cần (03/12/2026): `syncFromSession` gọi `client()` ⇒ nạp SDK
     supabase-js (250 kB) và `getSession()` ⇒ một request tới `auth/v1`. Việc này
     chạy trên MỌI lần tải trang, kể cả với khách chưa bao giờ đăng nhập — đúng
     là byte đi qua Supabase và góp phần đẩy egress lên 179%.
     Chỉ đồng bộ khi thật sự có lý do:
       · vừa quay về từ Supabase (?code=… / ?token_hash=…) — bắt buộc phải đổi;
       · đang giữ token của Supabase (không phải session Worker) — cần gia hạn;
       · supabase-js đã từng lưu phiên dưới storageKey của nó;
       · đã đăng nhập bằng Supabase trước đó (via === 'supabase').
     Người dùng đã đăng nhập bằng session Worker: KHÔNG bị đụng tới, `refresh()`
     lo phần đó, hành vi y như cũ. */
  function hasSupabaseHint() {
    if (justCameBack()) return true;
    /* Session của Worker (chưa hết hạn) là chắc chắn nhất: người này đã đăng
       nhập và việc xác minh do /api/auth/me lo — KHÔNG cần Supabase. */
    if (verified()) return false;
    /* Đang giữ token thô của Supabase ⇒ cần gia hạn qua Supabase. */
    if (token && tokenIsSupabase()) return true;
    if (via === 'supabase') return true;
    /* supabase-js đã lưu phiên dưới storageKey của nó ⇒ chắc chắn có phiên. */
    try { if (w.localStorage && w.localStorage.getItem(SB_STORAGE)) return true; } catch (e) {}
    /* Không có token gì cả: khách. Không có gì để đồng bộ — đây là ca chiếm
       phần lớn lượt tải trang, chặn ở đây là tiết kiệm thật.
       CÒN nếu CÓ token mà không phải session Worker đã xác minh: không nhận ra
       nguồn (token Worker cũ đã hết hạn? phiên Supabase của SDK không ghi
       localStorage vì trình duyệt chặn lưu trữ?) ⇒ vẫn đồng bộ như trước.
       Thà tốn một request hơn đá người đang đăng nhập ra ngoài. */
    return !!token;
  }
  function syncFromSession(silent) {
    var urlErr = urlAuthError();
    return client().then(function (c) {
      bindAuthEvents(c);
      /* link email (?)token_hash=…) phải đổi TRƯỚC khi đọc session */
      return consumeMagicLink(c).catch(function (e) {
        logLoginWarn(e); if (justLoggedIn()) { clearLoginPending(); toast(e && e.message ? fbLoginErrorVN(e) : 'Link đăng nhập không còn hiệu lực', 'err'); }
        return null;
      }).then(function () {
        if (urlErr && !user) { toast('Đăng nhập chưa xong: ' + urlErr, 'err'); cleanURL(); settle(); return null; }
        return awaitSession(c, justCameBack() ? 8 : 0).then(function (sess) {
          if (sess) {
            var u = fromSupabase(sess.user, sess.access_token);
            /* Mỗi lần đồng bộ đều hỏi lại Worker; không giữ cờ admin cũ ở localStorage. */
            return exchange(u, sess.access_token).then(function (verified) { cleanURL(); return verified; });
          }
          /* Chưa có phiên: chỉ kết luận "đã đăng xuất" khi KHÔNG phải vừa quay về
             từ Supabase — nếu đang chờ đổi code thì kết luận sớm là báo oan
             "chưa đăng nhập" cho người vừa đăng nhập xong. */
          if (user && !silent && !justCameBack()) save(null, null, '');
          return null;
        });
      });
    }).catch(function () { return null; });
  }
  /* Nghe thẳng sự kiện của supabase-js: SIGNED_IN (đổi code xong), TOKEN_REFRESHED,
     USER_UPDATED, SIGNED_OUT. Thiếu phần này thì trang chỉ biết phiên lúc tải —
     đăng nhập ở tab khác, hoặc quay về từ Google, UI đứng im như chưa đăng nhập. */
  function bindAuthEvents(c) {
    if (authBound || !c || !c.auth || typeof c.auth.onAuthStateChange !== 'function') return;
    authBound = true;
    try {
      var r = c.auth.onAuthStateChange(function (evt, sess) {
        try {
          if (evt === 'SIGNED_OUT') {
            if (!sess) { save(null, null, ''); settle(); }
            return;
          }
          if (!sess || !sess.access_token || !sess.user) {
            if (evt === 'INITIAL_SESSION') settle();
            return;
          }
          var u = fromSupabase(sess.user, sess.access_token);
          /* TOKEN_REFRESHED: phiên Worker còn hạn thì giữ nguyên token cũ (30 ngày)
             đỡ một vòng gọi mạng; chưa đổi được thì đổi luôn. */
          if (evt === 'TOKEN_REFRESHED' && verified()) { save(u, token, via); settle(); return; }
          exchange(u, sess.access_token).then(function () { cleanURL(); settle(); });
        } catch (e) { settle(); }
      });
      /* supabase-js cũ trả về {data:{subscription}} — không cần unsubscribe vì
         trang sống cùng client, nhưng tránh lỗi console nếu có. */
      if (r && r.data && r.data.subscription && typeof r.data.subscription.unsubscribe !== 'function') r.data.subscription = null;
    } catch (e) {}
  }
  function loginSupabase(how) {
    if (!sbReady()) return Promise.reject(new Error('Chưa cấu hình Supabase'));
    return client().then(function (c) {
      var back = w.location.origin + w.location.pathname;
      if (how === 'email') {
        var email = String(w.__czEmail || '').trim();
        if (!email) return Promise.reject(new Error('Nhập email trước đã'));
        return c.auth.signInWithOtp({
          email: email,
          options: { emailRedirectTo: back }
        }).then(function (r) {
          if (r && r.error) throw new Error(r.error.message || 'Không gửi được link đăng nhập');
          markLoginPending();
          toast('Đã gửi link đăng nhập tới ' + email + ' — mở email và bấm link đó', 'ok');
          return null;
        });
      }
      return c.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: back,
          queryParams: { access_type: 'offline', prompt: 'select_account' },
          skipBrowserRedirect: false
        }
      }).then(function (r) {
        if (r && r.error) throw new Error(r.error.message || 'Supabase từ chối mở đăng nhập Google');
        markLoginPending();                 /* trình duyệt sẽ chuyển trang sang Supabase */
        return null;
      });
    });
  }
  function loginEmail(email) { w.__czEmail = email; return loginSupabase('email'); }

  /* ====================== GOOGLE (cách cũ — vẫn giữ) ====================== */
  function ensureGIS() {
    if (w.google && w.google.accounts && w.google.accounts.id) return Promise.resolve();
    if (gisReady) return gisReady;
    gisReady = new Promise(function (resolve, reject) {
      var s = d.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true; s.defer = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('Không tải được Google Identity Services (mạng?)')); };
      d.head.appendChild(s);
    });
    return gisReady;
  }
  function exchangeGoogle(credential) {
    var base = api();
    if (!base) return Promise.reject(new Error('Chưa cấu hình CZ_API (cz-config.js)'));
    return fetch(base + '/api/auth/google', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ credential: credential })
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok || !j.ok) throw new Error(j.error || ('Xác thực thất bại (' + r.status + ')'));
        return j;
      });
    }).then(function (j) {
      save(Object.assign({}, j.user, { provider: 'google', admin: !!j.admin }), j.token, 'google');
      toast('Đăng nhập: ' + (j.user.name || j.user.email), 'ok');
      return j.user;
    });
  }
  function loginGoogleDirect() {
    var cid = googleId();
    if (!cid) return Promise.reject(new Error('Thiếu CZ_GOOGLE_CLIENT_ID'));
    return ensureGIS().then(function () {
      return new Promise(function (resolve, reject) {
        var settled = false;
        function cb(resp) {
          if (settled) return; settled = true;
          if (resp && resp.credential) exchangeGoogle(resp.credential).then(resolve, reject);
          else reject(new Error(resp && resp.error ? ('Google: ' + resp.error) : 'Đăng nhập bị huỷ'));
        }
        try {
          w.google.accounts.id.initialize({ client_id: cid, callback: cb, auto_select: false, cancel_on_tap_outside: true });
        } catch (e) { reject(e); return; }
        w.google.accounts.id.prompt(function (notice) {
          if (settled) return;
          if ((notice.isNotDisplayed && notice.isNotDisplayed()) || (notice.isSkipped && notice.isSkipped())) {
            fallbackButton(cb).then(resolve, reject);
          } else if (notice.isDismissed && notice.isDismissed()) reject(new Error('Đăng nhập bị huỷ'));
        });
        setTimeout(function () { if (!settled) reject(new Error('Hết thời gian chờ đăng nhập')); }, 25000);
      });
    });
  }
  function fallbackButton(cb) {
    return ensureGIS().then(function () {
      return new Promise(function (resolve, reject) {
        var host = d.getElementById('czGisHost');
        if (!host) {
          host = d.createElement('div'); host.id = 'czGisHost';
          host.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none';
          d.body.appendChild(host);
        }
        host.innerHTML = '';
        w.google.accounts.id.renderButton(host, { theme: 'outline', size: 'large', type: 'standard', width: 240 });
        setTimeout(function () {
          var btn = host.querySelector('div[role="button"], button');
          if (btn) btn.click(); else reject(new Error('Không render được nút Google'));
        }, 80);
      });
    });
  }

  function firebaseUserData(u) {
    return { uid: u.uid, email: u.email || '', name: u.displayName || u.email || 'Bạn đọc',
      picture: u.photoURL || '', exp: 0, provider: 'firebase', admin: false };
  }
  function firebaseExchange(u) {
    if (!u) { save(null, null, ''); return Promise.resolve(null); }
    if (fbExchangeJobs[u.uid]) return fbExchangeJobs[u.uid];
    fbExchangeJobs[u.uid] = u.getIdToken().then(function (idToken) {
      return fetch(api() + '/api/auth/firebase', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idToken: idToken }) });
    }).then(function (r) { return r.json().then(function (j) {
      if (!r.ok || !j.ok) throw new Error(j.error || 'Chưa xác minh được tài khoản Firebase.');
      save(Object.assign({}, j.user || firebaseUserData(u), { provider: 'firebase', admin: !!j.admin }), j.token, 'firebase');
      return user;
    }); }).finally(function () { delete fbExchangeJobs[u.uid]; });
    return fbExchangeJobs[u.uid];
  }
  function bindFirebaseAuth() {
    return fbClient().then(function (c) {
      if (fbAuthBound) return fbAuthPromise || c;
      fbAuthBound = true;
      fbAuthPromise = new Promise(function (resolve) {
        /* 24/12/2026 — vừa quay về từ một cú CHUYỂN TRANG và app phụ cùng
           nguồn đang bật: hỏi app phụ TRƯỚC (kết quả redirect nằm trong bộ
           nhớ của app 'czSelf', app chính không thấy). Có user thì xoá cờ +
           đổi token Worker ngay; không có thì rơi xuống chuỗi cũ — cờ còn
           nguyên nên toast giải thích bên dưới vẫn nổ đúng chỗ. */
        var pre = Promise.resolve(null);
        if (fbSelfConfig() && fbRedirectPending()) {
          pre = fbSelfClient().then(function (sc) {
            return sc.getRedirectResult(sc.auth);
          }).then(function (r) {
            if (r && r.user) { clearFbRedirect(); return firebaseExchange(r.user); }
            return null;
          }).catch(function () { return null; });
        }
        pre.then(function () {
        c.getRedirectResult(c.auth).catch(function (e) {
          if (e && e.code && e.code !== 'auth/no-auth-event') { clearFbRedirect(); logLoginWarn(e); toast('Đăng nhập chưa hoàn tất: ' + fbLoginErrorVN(e), 'err'); }
          return null;
        }).then(function (redirectResult) {
          /* redirect THÀNH CÔNG mang user về: xoá cờ ngay (onAuthStateChanged
             bên dưới sẽ lo phần đổi token với Worker). */
          if (redirectResult && redirectResult.user) clearFbRedirect();
          c.onAuthStateChanged(c.auth, function (u) {
            /* 23/12/2026 — LỖI THẬT: u = null lúc khởi động chỉ có nghĩa là SDK
               Firebase không khôi phục được phiên TRONG MÁY NÀY (Safari dọn
               IndexedDB sau 7 ngày, duyệt ẩn, xoá dữ liệu trang…). Bản cũ vẫn
               gọi firebaseExchange(null) ⇒ save(null) ⇒ XOÁ luôn phiên Worker
               30 ngày còn hạn: khách "vừa đăng nhập xong, mở lại trang là văng".
               Phiên Worker mới là nguồn sự thật — refresh() trong boot() đã xác
               minh nó với /api/auth/me. Chỉ khi trang này TỪNG thấy người dùng
               Firebase (tức một cú đăng xuất thật) mới được xoá. */
            if (!u && !fbSawUser) {
              /* 23/12/2026 — vừa quay về từ một cú đăng nhập CHUYỂN TRANG mà
                 tay trắng (trình duyệt không mang được phiên qua authDomain
                 khác nguồn). Bản cũ im lặng ở đây — người dùng "chọn tài khoản
                 xong vẫn chưa đăng nhập" và không ai biết vì sao. Nói rõ + chỉ
                 cách: đăng nhập lại bằng CỬA SỔ NỔI (popup) là được. */
              if (fbRedirectPending()) {
                clearFbRedirect();
                toast('Bạn đã chọn tài khoản Google nhưng trình duyệt không mang được phiên quay về trang (chặn lưu trữ bên thứ ba khi đăng nhập kiểu chuyển trang). Bấm Đăng nhập lần nữa và cho phép cửa sổ nổi (popup) nhé.', 'err');
              }
              settle(); resolve(c); return;
            }
            if (u) { fbSawUser = true; clearFbRedirect(); }
            firebaseExchange(u).then(function () { settle(); resolve(c); }).catch(function (e) {
              logLoginWarn(e);
              /* nêu LÝ DO THẬT từ Worker (thiếu SESSION_SECRET, sai project…)
                 thay vì câu chung chung — đúng tinh thần t_auth_flow mục B */
              if (u) toast(fbLoginErrorVN(e), 'err');
              settle(); resolve(c);
            });
          });
        }).catch(function () { settle(); resolve(c); });
        });
      });
      return fbAuthPromise;
    });
  }
  /* 29/12/2026 — bản soi lỗi ĐẦY ĐỦ ghi ra console cho chủ trang: code +
     thông điệp gốc + customData (che đúng các khoá nhạy cảm: token, khoá,
     mật khẩu…). Toast chỉ hiện câu tiếng Việt; dòng [login] này là thứ duy
     nhất cho biết bệnh thật khi khách báo "đăng nhập trên web nào cũng lỗi"
     (vd API key bị thu hẹp referrer, OAuth client của Firebase bị xoá/disabled,
     domain chưa nằm trong Authorized domains, provider bị tắt, quota hết…).
     KHÔNG bao giờ hiện cho người đọc. */
  function logLoginWarn(e) {
    try {
      if (!w.console || !w.console.warn) return;
      var detail = '';
      try {
        detail = JSON.stringify((e && e.customData) || {}, function (k, v) {
          return /^(idToken|refreshToken|access_?token|stsTokenManager|password|secret|api_?key|client_?secret|credential|authorization)$/i.test(k) ? '<che>' : v;
        }) || '';
      } catch (e2) { detail = String((e && e.customData) || ''); }
      if (detail.length > 800) detail = detail.slice(0, 800) + '…';
      w.console.warn('[login]', (e && e.code) || '', (e && e.message) || e, detail);
    } catch (e2) {}
  }
  /* 26/12/2026: "khách đăng nhập báo thất bại" mà toast chỉ in mã lỗi tiếng
     Anh của Firebase — không ai biết bệnh ở đâu. Dịch các mã hay gặp thành
     lời chỉ đúng chỗ sửa (phần lớn là công tắc trong Firebase Console). */
  function fbLoginErrorVN(e) {
    var code = String((e && e.code) || '');
    if (code === 'auth/unauthorized-domain') {
      return 'Firebase chưa cho phép tên miền ' + (w.location && w.location.hostname || 'này') +
        ' đăng nhập. Chủ trang mở Firebase Console → Authentication → Settings → Authorized domains và thêm tên miền đó.';
    }
    if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
      return 'Firebase chưa bật đăng nhập Google. Chủ trang mở Firebase Console → Authentication → Sign-in method → bật Google (nhớ chọn support email) rồi Lưu.';
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') {
      return 'Bạn đã đóng cửa sổ đăng nhập giữa chừng — bấm đăng nhập lại khi sẵn sàng.';
    }
    if (code === 'auth/network-request-failed') return 'Mạng chập chờn, chưa gọi được Google — thử lại sau ít giây.';
    if (code === 'auth/too-many-requests') return 'Thử đăng nhập hơi nhiều — đợi vài phút rồi thử lại.';
    /* 29/12/2026 — mã hỏng nhất ngoài sản xuất: auth/internal-error. Firebase
       không nói lý do; thường là bộ nhớ trong trình duyệt bị chặn (duyệt ẩn,
       webview trong Zalo/Facebook/Messenger, chặn IndexedDB/storage bên thứ
       ba) hoặc sản phẩm Firebase từ chối request (cấu hình API key lệch project,
       billing/quota, key bị giới hạn referrer). KHÔNG bao giờ hiện nguyên chuỗi
       "Firebase: Error (auth/internal-error)." cho người đọc. */
    if (code === 'auth/internal-error') {
      return 'Google báo lỗi nội bộ khi đăng nhập (thường do trình duyệt chặn lưu trữ, hoặc đang mở web trong ứng dụng). Thử lại; nếu mở trong Zalo/Facebook thì dùng “Mở bằng Chrome/Safari”; nếu lặp lại thì báo chủ trang kiểm tra cấu hình Firebase.';
    }
    if (code === 'auth/web-storage-unsupported') {
      return 'Trình duyệt không lưu được dữ liệu đăng nhập (duyệt ẩn hoặc chặn cookie/bộ nhớ). Mở bằng cửa sổ thường, cho phép site lưu dữ liệu rồi thử lại.';
    }
    if (code === 'auth/invalid-api-key' || code === 'auth/app-not-authorized' || code === 'auth/api-key-not-valid') {
      return 'Cấu hình Firebase của web bị lệch (API key không hợp lệ với project). Chủ trang kiểm tra lại CZ_FIREBASE_* trong cz-config.js / trang quản trị → Cài đặt.';
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return 'Email này đã có tài khoản bằng cách đăng nhập khác — hãy dùng đúng cách đăng nhập lúc trước.';
    }
    /* mã lạ: giữ thông điệp có sẵn nếu nó là tiếng người (Worker/GIS thường
       trả tiếng Việt — vd “Thiếu SESSION_SECRET”); chỉ thay khi nó là chuỗi
       tiếng Anh thô kiểu “Firebase: Error (…)” mà người đọc không dùng được. */
    var msg = String((e && e.message) || '');
    /* Supabase (di trú sang Firebase nhưng đường cũ còn dùng): vài lỗi hay gặp */
    if (/Invalid login credentials/i.test(msg)) return 'Sai email hoặc mật khẩu — kiểm tra lại hoặc dùng “Quên mật khẩu”.';
    if (/Email not confirmed/i.test(msg)) return 'Email chưa được xác nhận — mở hộp thư và bấm link xác nhận trước đã.';
    if (/For security purposes/i.test(msg)) return 'Thao tác hơi nhanh — đợi một phút rồi thử lại.';
    if (/Email rate limit|rate limit/i.test(msg)) return 'Email này vừa gửi hơi nhiều — đợi vài phút rồi thử lại.';
    if (msg && !/^Firebase: Error/i.test(msg) && !/auth\//i.test(msg)) return msg;
    return 'Đăng nhập thất bại' + (code ? ' (' + code + ')' : '') + ' — thử lại; nếu mở trong ứng dụng (Zalo/Facebook…) thì mở bằng Chrome hoặc Safari.';
  }
  /* Popup bị chặn → KHÔNG tự rơi vào redirect nữa (23/12/2026).
     Vì sao: redirect qua authDomain *.firebaseapp.com đã hỏng trên mọi trình
     duyệt hiện đại (Chrome 115+ phân vùng bộ nhớ, Safari 16.1+, Firefox ETP) —
     người dùng chọn tài khoản xong quay về vẫn là khách, KHÔNG một lời báo.
     Đó chính là phản ánh "chọn tài khoản xong load ra trang chủ thì hiện chưa
     login". Nay mở hộp thoại: nút "Mở cửa sổ đăng nhập" chạy signInWithPopup
     ngay trong cú bấm MỚI (user activation tươi → trình duyệt gần như luôn cho
     mở); redirect chỉ còn khi người dùng TỰ chọn, có cắm cờ để lúc quay về
     tay trắng trang biết đường giải thích. */
  function popupBlockedDialog(c, inApp) {
    if (!w.CZ || !w.CZ.modal) {
      /* trang không có modal (hiếm): đành đi redirect, nhưng có cắm cờ */
      return fbGoRedirect(c).then(function () { return null; });
    }
    return new Promise(function (resolve, reject) {
      var done = false;
      function finish(fn, v) { if (!done) { done = true; fn(v); } }
      var m = w.CZ.modal('czPopupBlocked',
        '<div class="mh"><h4>' + (inApp ? 'Ứng dụng này chặn đăng nhập Google' : 'Cửa sổ đăng nhập bị chặn') + '</h4></div>' +
        '<div class="mb">' + (inApp
          ? '<p class="sm">Bạn đang mở web bên trong một ứng dụng (Zalo, Facebook, Messenger…). Trình duyệt trong ứng dụng không đăng nhập Google được. Hãy mở trang bằng <b>Chrome hoặc Safari</b> rồi đăng nhập lại nhé.</p>' +
            '<div class="row mt"><button class="btn pri" id="czPbCopy">Sao chép link trang</button></div>'
          : '<p class="sm">Trình duyệt vừa chặn cửa sổ đăng nhập Google. Bấm nút bên dưới để mở lại — nếu vẫn bị chặn, hãy cho phép cửa sổ nổi (popup) cho trang này rồi thử lần nữa.</p>' +
            '<div class="row mt"><button class="btn pri" id="czPbRetry">Mở cửa sổ đăng nhập</button>' +
            '<button class="btn ghost" id="czPbRedirect">Đăng nhập kiểu chuyển trang</button></div>') +
        '</div>' +
        '<div class="mf"><button class="btn ghost" data-close>Đóng</button></div>',
        { onClose: function () { finish(resolve, null); } });
      function bind(id, fn) { var b = m.querySelector(id); if (b) b.addEventListener('click', fn); }
      bind('#czPbCopy', function () {
        var href = String(w.location.href || '');
        try { w.navigator.clipboard.writeText(href).then(function () { toast('Đã sao chép — dán vào Chrome hoặc Safari để mở', 'ok'); }); }
        catch (e) { toast(href, 'ok'); }
      });
      bind('#czPbRetry', function () {
        c.signInGoogle(c.auth, false).then(function (r) {
          if (m._close) m._close();
          return firebaseExchange(r && r.user);
        }).then(function (u) { finish(resolve, u); }).catch(function (e) {
          if (e && e.code === 'auth/popup-blocked') {
            toast('Cửa sổ vẫn bị chặn — hãy cho phép cửa sổ nổi (popup) cho trang này trong cài đặt trình duyệt, hoặc dùng nút "Đăng nhập kiểu chuyển trang".', 'err');
            return;   /* giữ hộp thoại mở cho người dùng thử tiếp */
          }
          if (m._close) m._close();
          logLoginWarn(e);
          finish(reject, new Error(fbLoginErrorVN(e)));
        });
      });
      bind('#czPbRedirect', function () {
        fbGoRedirect(c).catch(function (e) { clearFbRedirect(); logLoginWarn(e); toast(fbLoginErrorVN(e), 'err'); });
      });
    });
  }
  function loginFirebase() {
    return fbClient().then(function (c) {
      /* 23/12/2026 — LỖI THẬT ngoài sản xuất ("đăng nhập báo thành công mà
         không vô"): bản cũ ép iPhone/iPad đi signInWithRedirect. Từ Safari
         16.1 (chặn bộ nhớ bên thứ ba), redirect qua authDomain
         *.firebaseapp.com — KHÁC nguồn với web — không mang được phiên quay
         về: khách chọn tài khoản Google xong xuôi (trông như thành công),
         trang mở lại mà getRedirectResult trả RỖNG, không user, không lỗi.
         Google ghi nhận chính thức trong "redirect best practices" và khuyên
         dùng popup (hoạt động trên iOS khi mở từ cú bấm của người dùng).
         Nay: popup cho MỌI máy; popup bị chặn thì popupBlockedDialog lo
         (webview trong ứng dụng thì khỏi thử — hướng dẫn luôn). */
      if (inAppBrowser()) return popupBlockedDialog(c, true);
      return c.signInGoogle(c.auth, false).then(function (r) {
        return firebaseExchange(r && r.user);
      }).catch(function (e) {
        if (e && (e.code === 'auth/popup-blocked')) return popupBlockedDialog(c, false);
        /* giữ lại .code để tầng ngoài (doLogin) dịch đúng nhánh thay vì rơi vào
           câu chung chung — vd auth/internal-error phải ra đúng hướng dẫn */
        var wrapped = new Error(fbLoginErrorVN(e));
        wrapped.code = e && e.code;
        throw wrapped;
      });
    });
  }

  /* ================================ API CHUNG ============================= */
  /* Hộp thoại chọn cách đăng nhập — dùng khi chưa cấu hình hoặc muốn đăng nhập email */
  function loginDialog() {
    if (!w.CZ || !w.CZ.modal) return Promise.reject(new Error('Chưa sẵn sàng'));
    var why = configured() ? '' :
      '<div class="mb"><div class="note warn"><b>Chưa bật đăng nhập.</b> Bạn vẫn bình luận được bằng tên của mình. Chủ trang: dán <code>Project URL</code> ' +
      '<code>anon key</code> của Supabase trong trang quản trị → ' +
      'Cài đặt &amp; đồng bộ → mục Đăng nhập.</div></div>';
    var m = w.CZ.modal('czLogin',
      '<div class="mh"><h4>Đăng nhập</h4></div>' + why +
      '<div class="mb">' +
        /* 01/12/2026: lợi ích ĐẦU TIÊN là thứ người đọc không đoán được — đăng nhập
           thì tủ truyện + tiến độ đọc theo tài khoản sang máy khác (cz-personal đồng
           bộ lên Supabase). Bản cũ chỉ nói bình luận/thích, câu “vẫn lưu trong máy”
           lại đứng cuối nên đọc như khuyên đừng cần đăng nhập. */
        '<p class="sm muted">Đăng nhập để <b>đồng bộ tủ truyện và tiến độ đọc trên mọi thiết bị</b>, bình luận, thích từng chương và giữ danh tính của bạn trên web. ' +
        'Chưa đăng nhập thì tủ truyện và tiến độ chỉ lưu trong máy này.</p>' +
        (sbReady()
          ? '<div class="row mt"><button class="btn pri" id="czLgGoogle">Tiếp tục với Google</button>' +
            '<button class="btn ghost" id="czLgEmail">Link qua email</button></div>' +
            '<div class="hide mt" id="czMailBox"><label class="fl" for="czMail">Email của bạn</label>' +
            '<input class="inp" id="czMail" type="email" placeholder="ban@example.com" autocomplete="email">' +
            '<button class="btn ghost sm mt" id="czMailSend">Gửi link đăng nhập</button></div>'
          : ((gisReadyCfg() || fbReadyCfg()) ? '<div class="row mt"><button class="btn pri" id="czLgGoogle2">Tiếp tục với Google</button></div>' : '')) +
      '</div>' +
      '<div class="mf"><button class="btn ghost" data-close>Đóng</button></div>');
    function bind(id, fn) { var b = m.querySelector(id); if (b) b.addEventListener('click', fn); }
    bind('#czLgGoogle', function () { m._close(); doLogin('oauth'); });
    bind('#czLgGoogle2', function () { m._close(); doLogin('google'); });
    bind('#czLgEmail', function () { var b = m.querySelector('#czMailBox'); if (b) b.classList.toggle('hide'); var i = m.querySelector('#czMail'); if (i) i.focus(); });
    bind('#czMailSend', function () {
      var i = m.querySelector('#czMail');
      var e = i ? String(i.value || '').trim() : '';
      if (!/^\S+@\S+\.\S+$/.test(e)) { toast('Email chưa đúng', 'err'); return; }
      loginEmail(e).then(function () { if (m._close) m._close(); })
        .catch(function (er) { logLoginWarn(er); toast(er && er.message ? fbLoginErrorVN(er) : 'Không gửi được', 'err'); });
    });
    return Promise.resolve(null);
  }

  function doLogin(how) {
    var p;
    if (provider() === 'firebase') p = loginFirebase();
    else if (how === 'google' || (how !== 'oauth' && provider() === 'google')) p = loginGoogleDirect();
    else if (sbReady()) p = loginSupabase(how === 'email' ? 'email' : 'oauth');
    else if (gisReadyCfg()) p = loginGoogleDirect();
    else {
      toast('Chưa cấu hình đăng nhập — chủ trang mở /admin → Cài đặt & đồng bộ để bật', 'err');
      return loginDialog().then(function () { return null; }).catch(function () { return null; });
    }
    return p.then(function (u) {
      if (u) toast('Đăng nhập: ' + (u.name || u.email), 'ok');
      return u;
    }).catch(function (e) {
      /* 29/12/2026 — lỗi thô của SDK (vd “Firebase: Error (auth/internal-error).”)
         hiện nguyên văn trên toast là người đọc không làm gì được. Dịch qua
         fbLoginErrorVN; console giữ bản đầy đủ cho chủ trang soi. */
      logLoginWarn(e);
      toast(fbLoginErrorVN(e), 'err');
      throw e;
    });
  }
  /* mọi chỗ gọi đều đi qua đây để không bao giờ có promise bị bỏ rơi */
  function login(how) {
    if (!configured()) return loginDialog().then(function () { return null; }).catch(function () { return null; });
    return doLogin(how).catch(function () { return null; });
  }
  function logout() {
    var p = Promise.resolve();
    if (fb && fb.auth) { try { p = fb.signOut(fb.auth).catch(function () {}); } catch (e) { p = Promise.resolve(); } }
    else if (sb) { try { p = sb.auth.signOut().catch(function () {}); } catch (e) { p = Promise.resolve(); } }
    /* app phụ 'czSelf' (đăng nhập kiểu chuyển trang cùng nguồn) cũng phải
       đăng xuất — kẻo phiên của nó nằm ì trong IndexedDB sau khi người dùng
       đã bấm Đăng xuất */
    if (fbSelf && fbSelf.auth) { try { fbSelf.signOut(fbSelf.auth).catch(function () {}); } catch (e) {} }
    return p.then(function () {
      save(null, null, '');
      try { localStorage.removeItem(SB_STORAGE); } catch (e) {}
      settle();
      toast('Đã đăng xuất');
      return null;
    });
  }
  /* làm tươi user (ảnh/tên có thể đổi) — gọi lúc khởi động, khi quay lại tab, và
     khi My Space bấm "Kiểm tra lại phiên". Trả Promise để nơi gọi biết lúc nào
     dữ liệu đã mới (nút bấm cần tắt/bật cho đúng). */
  function refresh() {
    /* `refresh` chạy mỗi lần tải trang khi có token. Bản cũ hễ cấu hình
       Supabase là gọi `syncFromSession` ⇒ tạo client + 1 request `auth/v1`,
       kể cả với người đăng nhập bằng SESSION CỦA WORKER (việc xác minh của họ
       do `/api/auth/me` lo, không cần Supabase). Nay chỉ đi đường Supabase khi
       thật sự có dấu hiệu phiên Supabase; người dùng token thô của Supabase thì
       `tokenIsSupabase()` đã bắt được. */
    /* ĐỔI PROVIDER SANG GOOGLE (05/12/2026) — lỗi im lặng đã sửa:
       Bản cũ đặt CẢ việc xác minh phiên Worker bên trong `if (sbReady() && …)`.
       Nghĩa là khi provider = 'google', không có đường nào gọi `/api/auth/me`;
       người vừa đăng nhập Google trực tiếp vẫn có token nhưng web KHÔNG xác
       minh, và nếu họ còn phiên Supabase cũ trong máy thì `hasSupabaseHint()`
       trả true ⇒ rơi vào `syncFromSession` không tồn tại ⇒ không đăng nhập
       được, không có thông báo lỗi nào.
       Nay: chỉ đi đường Supabase khi THẬT SỰ đang dùng Supabase. Còn lại thì
       xác minh phiên Worker — đó mới là đường chính (30 ngày). */
    if (sbReady() && (hasSupabaseHint() || tokenIsSupabase())) {
      return syncFromSession(true).then(function (u) { settle(); return u; });
    }
    if (!token || !api()) { settle(); return Promise.resolve(user); }
    /* Phiên Worker (Google trực tiếp hoặc Supabase đã đổi token) — xác minh ở
       đây. Không có nhánh này thì sau khi đổi provider, token Google nằm trong
       máy mà web không bao giờ hỏi Worker xem còn hạn không. */
    return fetch(api() + '/api/auth/me', { headers: { authorization: 'Bearer ' + token } })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (j && j.ok && j.user) {
            /* /api/auth/me dựng user từ payload session (không mang provider)
               — không để chuỗi rỗng của nó đè mất provider đã biết */
            var patched = Object.assign({}, user, j.user, { admin: !!j.admin });
            if (!patched.provider && user && user.provider) patched.provider = user.provider;
            save(patched, token, via);
          }
          else if (r.status === 401 && provider() !== 'supabase') save(null, null, '');
          return user;
        });
      }).catch(function () { return user; })
      .then(function (u) { settle(); return u; });
  }
  /* nhận cấu hình từ KV (registry.settings.auth) — dán trong /admin là dùng được ngay */
  function applySettings(s) {
    s = s || {};
    settingsApplied = true;
    if (s.supabaseUrl && !sbURL()) w.CZ_SUPABASE_URL = String(s.supabaseUrl).trim().replace(/\/+$/, '');
    if (s.supabaseAnonKey && !sbKey()) w.CZ_SUPABASE_ANON_KEY = String(s.supabaseAnonKey).trim();
    if (s.googleClientId && !googleId()) w.CZ_GOOGLE_CLIENT_ID = String(s.googleClientId).trim();
    /* Chủ trang đổi nhà cung cấp ngay trong /admin (04/12/2026) ⇒ cấu hình lưu
       trong KV PHẢI thắng câu gán cứng trong cz-config.js, nếu không thì "đổi
       sang Google" sẽ không có tác dụng cho tới lần deploy sau. Chỉ `provider`
       được ưu tiên như vậy: URL/khoá Supabase vẫn KHÔNG đè giá trị sẵn có để
       không phá cấu hình đang chạy. */
    /* Trong thời gian chuyển Auth, bỏ qua provider `supabase` cũ đã lưu trong
       registry nếu bản web đã có Firebase config và chọn Firebase làm mặc định.
       Lựa chọn khác (vd Google legacy) vẫn có thể được admin áp dụng. */
    if (s.provider) {
      var sp = String(s.provider).toLowerCase();
      var fc = fbConfig();
      var fbCfgOK = !!(fc && fc.apiKey && fc.projectId && fc.authDomain);
      if (fbCfgOK && sp === 'supabase') { /* giữ Firebase — giá trị cũ thời Supabase */ }
      /* 23/12/2026: 'google' mà KHÔNG có Client ID (cả KV lẫn cz-config) thì
         đè là TẮT đăng nhập của cả trang: configured() thành false, nút chỉ
         còn mở hộp "Chưa bật đăng nhập". Giá trị như vậy chỉ có thể là rác
         cũ/lưu nhầm — giữ Firebase đang chạy. (googleId() đã tính cả
         s.googleClientId vừa áp ở trên, nên lựa chọn Google HỢP LỆ của admin
         vẫn được tôn trọng.) */
      else if (fbCfgOK && sp === 'google' && !googleId()) { /* giữ Firebase */ }
      else w.CZ_AUTH_PROVIDER = s.provider;
    }
    /* adminEmails cố ý không đọc từ cấu hình công khai; quyền chỉ do Worker cấp. */
    if (sbReady() && !sb) syncFromSession(true);
  }
  function isSettingsApplied() { return settingsApplied; }

  /* ---------------------------------------------------------------- khởi động */
  load();
  w.CZ_AUTH = {
    /* mới */
    login: login, loginEmail: loginEmail, loginDialog: loginDialog,
    provider: provider, configured: configured, isAdmin: isAdmin,
    applySettings: applySettings, settingsApplied: isSettingsApplied, supabase: function () { return sb; },
    /* Client hiện hành dùng anon/publishable key. Personal-data service vẫn đi
       qua RLS; không expose hay nhúng service_role vào trình duyệt. */
    getClient: client,
    getFirebaseClient: fbClient,
    applyServerProfile: applyServerProfile, updateProfile: updateProfile, editProfileDialog: editProfileDialog, cropAvatar: cropDialog,
    getCustomProfile: getCustomProfile,
    /* trạng thái phiên (1.9.9) — xem khối chú thích đầu tệp */
    state: state, whenSettled: whenSettled, onReady: onReady, diagnose: diagnose,
    verified: verified, tokenIsSupabase: tokenIsSupabase,
    /* giữ tên cũ để các trang/kiểm thử không phải sửa */
    loginGoogle: function () { return login(provider() === 'google' ? 'google' : 'oauth'); },
    logout: logout, current: current, token: getToken, onAuth: onAuth, refresh: refresh, saveUser: save
  };

  onAuth(function (u) {
    var button = document.querySelector('#czAuthBtn');
    if (u) import('/membership-badge.js').then(function (m) { m.refresh(button); }).catch(function () {});
    else if (button) { button.querySelector('.cz-vip-label')?.remove(); button.classList.remove('cz-member-vip'); button.dataset.membership = ''; }
  });

  function boot() {
    /* Cấu hình đăng nhập có thể nằm trong KV (đặt ở /admin → Cài đặt).
       PHẢI đọc cả khi cz-config.js đã cấu hình sẵn: chủ trang đổi nhà cung cấp
       ngay trong /admin (04/12/2026) thì cấu hình KV mới là cái quyết định.
       Bản cũ bỏ qua khi `configured()` đúng ⇒ đổi sang Google trong admin
       KHÔNG có tác dụng gì, mà lỗi kiểu đó im lặng nên rất khó lần ra.
       Không tốn thêm request: CZ.registry() đã được trang gọi sẵn và có nhớ
       kết quả; applySettings chỉ đè `provider`, còn URL/khoá vẫn giữ giá trị
       sẵn có để không phá cấu hình đang chạy. */
    var first = Promise.resolve();
    /* 23/12/2026: nạp SDK Firebase NGAY từ lúc mở trang (không đợi chuỗi
       registry → refresh xong). Vì sao: bấm Đăng nhập khi SDK chưa nạp ⇒
       import() chạy vài trăm ms–vài giây ⇒ window.open rơi ra NGOÀI khung
       user-activation ⇒ trình duyệt chặn popup ⇒ rơi vào đường redirect hỏng.
       Nạp sẵn thì cú bấm đầu tiên cũng mở popup được. */
    if (fbReadyCfg()) { try { fbClient().catch(function () {}); } catch (e) {} }
    if (w.CZ && w.CZ.registry) {
      first = w.CZ.registry().then(function (o) {
        var s = o && o.reg && o.reg.settings && o.reg.settings.auth;
        if (s) applySettings(s);
        return null;
      }).catch(function () { return null; });
    }
    /* Cờ admin trong localStorage đã bị xoá ở load(); hỏi Worker trước để phiên cũ
       chỉ mở lại menu quản trị sau khi máy chủ xác nhận. */
    if (token && api()) first = first.then(function () { return refresh(); });
    /* ĐỒNG BỘ PHIÊN SUPABASE — chỉ khi thật sự có lý do.
       ---------------------------------------------------------------------
       Vị trí phép kiểm là thứ dễ sai nhất ở đây, nên ghi lại cho người sau:
         · `sbReady()` PHẢI nằm NGOÀI chuỗi như bản gốc, để giữ đúng thời điểm
           `boot()` chạy. Đưa vào trong chuỗi ⇒ lúc chạy cấu hình chưa nạp ⇒
           không bao giờ đồng bộ (đã vấp hai lần).
         · `hasSupabaseHint()` phải nằm TRONG chuỗi: đến lúc đó cấu hình đã nạp
           xong nên nó thấy được `ssochuz-sb` trong localStorage.
       Thêm điều kiện này chặn ca phổ biến nhất — khách chưa từng đăng nhập vẫn
       tốn 1 request `auth/v1` + 250 kB SDK mỗi lần mở trang — mà vẫn giữ nguyên
       hành vi cho mọi ca có dấu hiệu phiên (kể cả phiên chỉ nằm trong bộ nhớ
       SDK, xem `sb` trong hasSupabaseHint). */
    if (sbReady()) {
      first = first.then(function () {
        if (!hasSupabaseHint()) return null;
        return syncFromSession(false);
      }).then(function () { settle(); });
      d.addEventListener('visibilitychange', function () { if (!d.hidden && sb) syncFromSession(true); });
    } else if (fbReadyCfg()) {
      first = first.then(bindFirebaseAuth);
      d.addEventListener('visibilitychange', function () {
        if (!d.hidden && fb && fb.auth.currentUser) firebaseExchange(fb.auth.currentUser).catch(function () {});
      });
    }
    if (gisReadyCfg()) { try { ensureGIS(); } catch (e) {} }
    /* Không cấu hình gì để kiểm tra, hoặc mọi thứ đã xong: chốt trạng thái.
       Lưới an toàn 8 giây để giao diện không bao giờ đứng ở "đang kiểm tra". */
    if (!configured() && !token) settle();
    /* 26/12/2026: chuỗi khởi động có thể LỖI (vd firebase-client.js/SDK không
       tải được) — bản cũ không có nhánh bắt lỗi nên phải chờ lưới 8 giây mới
       hết "đang kiểm tra". Lỗi cũng là một kết luận: chốt phiên ngay. */
    else first.then(settle, settle);
    try { setTimeout(settle, 8000); } catch (e) {}
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot); else boot();
})(window, document);

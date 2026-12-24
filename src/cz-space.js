/* My Space: public profiles and account shelves are server-owned.
   Reading history, stats and the legacy saved list remain device-only.

   Bản 1.9.9 — ba bệnh của bản trước được vá ở đây:
     · Quay về từ Google mà supabase-js chưa đổi xong `?code=…`: trang cũ kết luận
       ngay "chưa đăng nhập" rồi đứng im. Nay chờ CZ_AUTH (state/whenSettled/onAuth),
       chỉ hiện lời mời đăng nhập khi phiên đã chốt là KHÔNG có.
     · Hồ sơ máy chủ mới toanh để tên "Bạn đọc" + ảnh rỗng đè lên tên/ảnh Google:
       nay tên/ảnh lấy từ tài khoản trước, hồ sơ máy chủ chỉ thắng khi người dùng
       đã thật sự lưu — và lần đầu vào thì tự ghi tên/ảnh tài khoản vào hồ sơ.
     · Lưu hồ sơ xong mà ảnh Google bị xoá khỏi thanh đầu trang: nay có cờ
       `avatarOff` đi kèm hồ sơ, ảnh chỉ bị bỏ khi chính người dùng bấm "Bỏ ảnh". */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); }, esc = CZ.esc;
  /* Nút ✕ chữ từng là ngoại lệ duy nhất của web: mọi nút đóng khác đổ svg từ
     CZ.icon qua [data-ic] (cz-home/cz-story đều có vòng này) — My Space thì không. */
  document.querySelectorAll('[data-ic]').forEach(function (el) { el.outerHTML = CZ.icon(el.dataset.ic); });
  var isPublic = document.body.dataset.public === 'true';
  var space = null, selectedShelf = '', avatar = '', avatarSource = '', avatarOff = false;
  var epoch = 0, identity, busy = false, avatarBusy = false, loadFailed = false, seededFor = '';
  /* trạng thái ngăn kéo tạo/đổi tên + hộp danh mục "Thêm truyện vào tủ" */
  var editorMode = '', catShelfId = '', catFilter = 'all', catPicks = new Set();

  function user() { return window.CZ_AUTH && CZ_AUTH.current(); }
  function authState() {
    if (window.CZ_AUTH && CZ_AUTH.state) return CZ_AUTH.state();
    return user() ? 'in' : 'out';
  }
  function setMessage(el, text, kind) {
    if (!el) return;
    el.textContent = text || '';
    if (kind) el.setAttribute('data-kind', kind); else el.removeAttribute('data-kind');
  }
  async function request(path, method, body) {
    if (!CZ.API) throw Error('Chưa kết nối kho hồ sơ.');
    var headers = { 'content-type': 'application/json' };
    if (path.indexOf('/api/me/') === 0) {
      var token = window.CZ_AUTH && CZ_AUTH.token();
      if (!token) throw Error('Vui lòng đăng nhập để tiếp tục.');
      headers.authorization = 'Bearer ' + token;
    }
    var res;
    try {
      res = await fetch(CZ.API + path, { method: method || 'GET', cache: 'no-store', headers: headers, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      var netErr = Error('Không gọi được máy chủ hồ sơ — kiểm tra mạng rồi thử lại.');
      netErr.offline = true;
      throw netErr;
    }
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      var err = Error(data.error || ('Máy chủ trả lỗi ' + res.status + '. Vui lòng thử lại.'));
      err.status = res.status;
      throw err;
    }
    return data;
  }
  function picture(p) {
    var av = String((p && p.avatar) || '').trim();
    if (!av) return '';
    if (/^data:image\//i.test(av) || /^https:\/\//i.test(av)) return av;
    return '';
  }
  function portrait(p) {
    var av = picture(p);
    return av ? '<img src="' + esc(av) + '" alt="" width="96" height="96" loading="lazy" decoding="async" referrerpolicy="no-referrer">'
      : '<span aria-hidden="true">' + esc(String((p && p.name) || 'B').charAt(0).toUpperCase()) + '</span>';
  }
  /* Hồ sơ hiển thị = hồ sơ máy chủ, nhưng PHẦN CHƯA CÓ thì lấy từ tài khoản.
     Nhờ vậy người vừa đăng nhập Google thấy ngay tên/ảnh của mình, không phải
     "Bạn đọc" — và cũng không phải chờ lưu hồ sơ mới thấy. */
  function displayProfile() {
    var u = user() || {};
    var srv = (space && space.profile) || {};
    var srvName = String(srv.name || '').trim();
    if (srvName === 'Bạn đọc') srvName = '';
    var srvPic = picture(srv);
    var saved = !!(space && space.version > 0);
    /* 3.3.7 Redundant Entry: khách đã gõ tên trong khung bình luận (khoá
       'ssochuz-cmtname' do cz-app.js ghi, chuỗi thô, đã trim và cắt 40 ký tự)
       thì sang My Space KHÔNG phải gõ lại — lấy làm giá trị điền sẵn, vẫn sửa
       được. Thứ tự ưu tiên cũ giữ nguyên: hồ sơ ĐÃ LƯU thắng, rồi tên từ phiên
       đăng nhập, rồi tên máy chủ, rồi mới tới tên khách; 'My Space' vẫn là mốc
       cuối để profileForm() biết mà để trống ô. */
    var guest = '';
    try { guest = String(localStorage.getItem('ssochuz-cmtname') || '').trim(); } catch (err) {}
    var name = (saved && srvName) || String(u.name || '').trim() || srvName || guest || 'My Space';
    var pic = '';
    if (saved) pic = srvPic || (srv.avatarOff ? '' : String(u.picture || ''));
    else pic = String(u.picture || '') || srvPic;
    return { name: name, bio: String(srv.bio || ''), avatar: pic, saved: saved, serverName: srvName, serverAvatar: srvPic, avatarOff: !!srv.avatarOff };
  }
  function isOwnPicture(src) {
    var u = user() || {};
    return !!src && !!u.picture && String(src) === String(u.picture);
  }

  function hero(p, owner) {
    var host = $('#spaceHero');
    if (!host) return;
    var name = p.name || 'My Space';
    /* Lời dẫn: chỉ hiện khi CÓ chữ để nói. Bỏ câu lấp chỗ "Một người yêu những
       câu chuyện." (chủ trang yêu cầu) — chưa đăng nhập hoặc hồ sơ công khai chưa
       viết lời dẫn thì để trống, CSS `.space-bio:empty{display:none}` cho hero tự
       co lại thay vì chừa một dòng chữ vô nghĩa. Chỉ giữ lời dẫn mặc định cho
       tài khoản đã đăng nhập mà chưa sửa hồ sơ, và dòng trạng thái khi đang kiểm
       tra phiên. */
    var bio = p.bio || (p.checking ? 'Đang kiểm tra phiên đăng nhập…' : (owner && user() ? 'Gom những câu chuyện yêu thích về một nơi.' : ''));
    /* Cấu trúc hero: [hộp ảnh + vòng đồng tâm] [khối chữ] [cột thao tác]. Vòng nằm
       TRONG hộp ảnh (inset:0) nên luôn đồng tâm với ảnh ở mọi mốc màn hình.
       Giữ đúng khung này trong HTML tĩnh để trang chưa nạp JS vẫn thẳng hàng.
       Huy hiệu Hội viên là MỘT con dấu duy nhất cạnh tên (bản 2026-12-23 theo
       mockup mới); hồ sơ công khai nhận cờ profile.memberActive từ Worker. */
    var pubMember = !owner && !!p.memberActive;
    host.innerHTML = '<div class="space-hero-portrait">' +
      '<span class="space-hero-ring" aria-hidden="true"></span>' +
      '<div class="space-avatar space-hero-avatar">' + portrait(p) + '</div>' +
      '</div>' +
      '<div class="space-intro">' +
      '<div class="space-hero-label"><span class="space-live-dot" aria-hidden="true"></span>' +
      '<p class="space-kicker">' + (owner ? 'Hồ sơ của bạn' : 'SSOCHUZ / HỒ SƠ BẠN ĐỌC') + '</p></div>' +
      '<div class="space-hero-name"><h1>' + esc(name) + '</h1><span class="space-member-badge"' + (pubMember ? '' : ' hidden') + ' title="Hội viên ssochuz" aria-label="Hội viên ssochuz">' + sealVip(12) + '<span>VIP</span></span></div>' +
      '<p class="space-bio">' + esc(bio) + '</p>' +
      (owner ? '<p class="space-hero-status" hidden></p>' : '') +
      '</div>' +
      (owner && user() ? '<div class="space-hero-side"><a class="btn ghost" href="#edit-profile">Chỉnh sửa hồ sơ</a><button type="button" class="btn pri space-hero-member" hidden>Đăng ký hội viên</button></div>' : '');
    host.classList.toggle('has-membership', pubMember);
    if (owner && user()) {
      var heroAction = host.querySelector('.space-hero-member');
      if (heroAction) heroAction.onclick = function () { openMembership(); };
      paintMemberSurfaces();
    }
    if (owner) host.hidden = false;
  }
  function heroFromAccount() {
    var u = user();
    var d = displayProfile();
    hero({ name: u ? d.name : 'My Space', bio: space ? d.bio : '', avatar: u ? d.avatar : '', checking: authState() === 'checking', guest: !u }, true);
  }

  /* ==========================================================================
     HỘI VIÊN · tab 04 (bản 2026-12-23, làm lại theo mockup My Space mới)
     --------------------------------------------------------------------------
     MỘT nguồn trạng thái (biến `member`) nuôi cả ba mặt: dòng trạng thái + nút
     Gia hạn trong hero, huy hiệu VIP trên nút tài khoản đầu trang, và nội dung
     tab Hội viên (thẻ hạn dùng / chọn gói, công tắc huy hiệu, lịch sử thanh
     toán, khu Admin). Thanh toán KHÔNG dựng lại ở đây — mọi checkout đi qua
     /membership-ui.js (một bản VietQR duy nhất của web); tùy chọn ẩn/hiện huy
     hiệu lưu thật vào hồ sơ máy chủ qua profile.badgeVisible (worker/member-
     spaces.js đã hỗ trợ) nên hồ sơ công khai và header mọi trang cùng đổi theo. */
  var member = { known: false, active: false, until: 0, left: 0, failed: false };
  var memberOrders = [], memberOrdersState = 'idle', memberMonths = 3, memberBadgeBusy = false, memberEpoch = 0;
  var MEMBER_PLANS = [
    { months: 1, price: '10.000đ', note: '30 ngày', tag: '' },
    { months: 3, price: '28.000đ', note: '90 ngày · tiết kiệm 2.000đ', tag: 'Phổ biến' },
    { months: 6, price: '55.000đ', note: '180 ngày · tiết kiệm 5.000đ', tag: 'Tiết kiệm' }
  ];
  /* Con dấu 4 cánh — cùng hình với emblem() của membership-ui.js, tô theo currentColor. */
  function emblem(size) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="8.2" stroke="currentColor" stroke-opacity=".5" stroke-width="1.1"/><path d="M10 3.6C10.9 7.1 12.9 9.1 16.4 10C12.9 10.9 10.9 12.9 10 16.4C9.1 12.9 7.1 10.9 3.6 10C7.1 9.1 9.1 7.1 10 3.6Z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round"/><circle cx="10" cy="10" r="1.4" fill="currentColor"/></svg>';
  }
  /* Bản HAI TÔNG dành riêng cho viên huy hiệu VIP (đúng màu mockup 24/12/2026):
     vòng ngoài #e0859b mờ, cánh hoa tô #e0859b 24% viền #f4c8d5, nhụy #f9dde6. */
  function sealVip(size) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="8.2" stroke="#e0859b" stroke-opacity=".48" stroke-width="1.1"/><path d="M10 3.6C10.9 7.1 12.9 9.1 16.4 10C12.9 10.9 10.9 12.9 10 16.4C9.1 12.9 7.1 10.9 3.6 10C7.1 9.1 9.1 7.1 10 3.6Z" fill="#e0859b" fill-opacity=".24" stroke="#f4c8d5" stroke-width="1.15" stroke-linejoin="round"/><circle cx="10" cy="10" r="1.4" fill="#f9dde6"/></svg>';
  }
  function memberDate(ms) { try { return new Date(Number(ms)).toLocaleDateString('vi-VN'); } catch (e) { return ''; } }
  function memberVnd(n) { return Number(n || 0).toLocaleString('vi-VN') + 'đ'; }
  function memberToken() { return (window.CZ_AUTH && CZ_AUTH.token && CZ_AUTH.token()) || ''; }
  /* Hiện/ẩn huy hiệu lấy từ hồ sơ máy chủ; chưa có hồ sơ thì mặc định BẬT. */
  function badgeOn() { return !(space && space.profile && space.profile.badgeVisible === false); }
  function openMembership(extra) {
    import('/membership-ui.js?v=20261224-vietqr-r5').then(function (m) {
      m.open(Object.assign({ months: memberMonths, onPaid: function (v) { applyMembership(v); loadOrders(true); } }, extra || {}));
    }).catch(function () { if (CZ.toast) CZ.toast('Không mở được cửa sổ thanh toán.'); });
  }
  /* membership-badge.js (mọi trang khác) đọc badgeVisible từ khoá
     ssochuz-profile-<uid>; ghi cùng chỗ để lựa chọn theo người dùng đi khắp web. */
  function storeBadgePref(visible) {
    var u = user();
    if (!u || !u.uid) return;
    try {
      var key = 'ssochuz-profile-' + u.uid;
      var cp = JSON.parse(localStorage.getItem(key) || '{}') || {};
      cp.badgeVisible = !!visible; cp.at = Date.now();
      localStorage.setItem(key, JSON.stringify(cp));
    } catch (e) {}
  }
  function syncHeaderBadge(show) {
    var auth = document.querySelector('#czAuthBtn');
    if (!auth) return;
    auth.classList.toggle('cz-member-vip', !!show);
    auth.dataset.membership = show ? 'vip' : '';
    var label = auth.querySelector('.cz-vip-label');
    if (show && !label) {
      if (!document.querySelector('#czMembershipCss')) { var link = document.createElement('link'); link.id = 'czMembershipCss'; link.rel = 'stylesheet'; link.href = '/membership-ui.css?v=20261224-vietqr-r5'; document.head.appendChild(link); }
      label = document.createElement('small'); label.className = 'cz-vip-label'; label.innerHTML = sealVip(11) + '<span>VIP</span>';
      label.setAttribute('aria-label', 'Hội viên đang hoạt động'); label.title = 'Hội viên đang hoạt động';
      auth.appendChild(label);
    } else if (!show && label) label.remove();
  }
  function applyMembership(v) {
    member.known = true; member.failed = false;
    member.active = !!(v && v.active);
    member.until = v && v.until ? Number(v.until) : 0;
    member.left = member.until ? Math.max(0, Math.ceil((member.until - Date.now()) / 86400000)) : 0;
    paintMemberSurfaces();
  }
  /* Dòng trạng thái + nút hành động trong hero và chấm nhắc trên tab 04. */
  function heroMemberBits() {
    var host = $('#spaceHero');
    if (!host || isPublic) return;
    var showPill = member.active && badgeOn();
    host.classList.toggle('has-membership', member.active);
    var pill = host.querySelector('.space-member-badge');
    if (pill) pill.hidden = !showPill;
    var status = host.querySelector('.space-hero-status');
    if (status) {
      if (!user() || !member.known) { status.hidden = true; }
      else {
        var ending = member.active && member.left <= 3;
        status.classList.toggle('is-ending', ending);
        status.textContent = member.active
          ? (ending ? 'Hội viên sắp hết hạn · Còn ' + member.left + ' ngày (đến ' + memberDate(member.until) + ')'
            : 'Hội viên đang hoạt động · Còn ' + member.left + ' ngày (đến ' + memberDate(member.until) + ')')
          : 'Tài khoản thường · Chương VIP cần gói Hội viên';
        status.hidden = false;
      }
    }
    var action = $('#spaceHero .space-hero-member');
    if (action) {
      if (!member.known) { action.hidden = true; }
      else {
        action.hidden = false;
        action.className = (member.active ? 'btn tint' : 'btn pri') + ' space-hero-member';
        action.textContent = member.active ? 'Gia hạn' : 'Đăng ký hội viên';
      }
    }
    var dot = $('#membershipTabDot');
    if (dot) dot.hidden = !(member.active && member.left <= 3);
  }
  function paintMemberSurfaces() {
    syncHeaderBadge(member.active && badgeOn());
    heroMemberBits();
    paintMembership();
    paintProfilePreview();   /* viên VIP trên thẻ xem trước hồ sơ theo cùng công tắc */
    paintProfilePrivacy();
  }
  function refreshMembership() {
    var ticket = ++memberEpoch, u = user();
    memberOrders = []; memberOrdersState = 'idle';
    if (!u || !CZ.API || !memberToken()) {
      member = { known: true, active: false, until: 0, left: 0, failed: false };
      paintMemberSurfaces();
      return;
    }
    member.known = false; member.failed = false;
    paintMemberSurfaces();
    fetch(CZ.API + '/api/membership/status', { headers: { authorization: 'Bearer ' + memberToken() }, cache: 'no-store' })
      .then(function (r) { return r.json().then(function (v) { return r.ok ? v : null; }); })
      .then(function (v) {
        if (ticket !== memberEpoch) return;
        if (v) applyMembership(v);
        else { member.known = true; member.failed = true; paintMemberSurfaces(); }
      })
      .catch(function () {
        if (ticket !== memberEpoch) return;
        member.known = true; member.failed = true; paintMemberSurfaces();
      });
  }
  function loadOrders(force) {
    if (!user() || !CZ.API || !memberToken()) { memberOrders = []; memberOrdersState = 'idle'; return; }
    if (memberOrdersState === 'loading' || (!force && memberOrdersState === 'ok')) return;
    var ticket = memberEpoch;
    memberOrdersState = 'loading';
    fetch(CZ.API + '/api/membership/orders', { headers: { authorization: 'Bearer ' + memberToken() }, cache: 'no-store' })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw Error((d && d.error) || 'orders'); return d; }); })
      .then(function (d) { if (ticket !== memberEpoch) return; memberOrders = (d && d.orders) || []; memberOrdersState = 'ok'; paintMembership(); })
      .catch(function () { if (ticket !== memberEpoch) return; memberOrdersState = 'err'; paintMembership(); });
  }
  function memberPillHtml() { return '<span class="space-member-badge" title="Hội viên ssochuz">' + sealVip(12) + '<span>VIP</span></span>'; }
  function memberPlanLabel(days) {
    var months = Math.round(Number(days || 0) / 30);
    return months >= 1 ? 'Gói ' + months + ' tháng' : 'Gói ' + Number(days || 0) + ' ngày';
  }
  function memberOrderStatus(st) {
    if (st === 'paid') return ['Thành công', 'ok'];
    if (st === 'pending') return ['Chờ thanh toán', 'wait'];
    if (st === 'expired') return ['Hết hạn', 'off'];
    return [String(st || '—'), 'off'];
  }
  function memberLeftCard() {
    if (!member.known && !member.failed) {
      return '<section class="space-panel space-member-card"><p class="space-member-loading">Đang kiểm tra trạng thái Hội viên…</p></section>';
    }
    if (member.failed) {
      return '<section class="space-panel space-member-card"><p class="space-member-loading">Không tải được trạng thái Hội viên.</p>' +
        '<div class="space-member-actions"><button type="button" class="btn ghost sm" data-member-retry>Thử lại</button></div></section>';
    }
    if (member.active) {
      var ending = member.left <= 3;
      var pct = Math.max(8, Math.min(100, Math.round(member.left / 30 * 100)));
      return '<section class="space-panel space-member-card is-active">' +
        '<div class="space-member-top"><span class="space-member-brand">' + emblem(16) + '<b>Hội viên ssochuz</b></span>' +
        '<span class="space-member-chip' + (ending ? ' is-ending' : '') + '">' + (ending ? 'Sắp hết hạn' : 'Đang hoạt động') + '</span></div>' +
        '<div class="space-member-days"><strong>Còn ' + CZ.num(member.left) + ' ngày</strong><span>Đến ' + memberDate(member.until) + '</span></div>' +
        '<div class="space-member-bar" role="progressbar" aria-label="Số ngày Hội viên còn lại" aria-valuemin="0" aria-valuemax="30" aria-valuenow="' + Math.min(30, member.left) + '"><i style="width:' + pct + '%"></i></div>' +
        (ending ? '<p class="space-member-warn">Sắp hết hạn — gia hạn sớm được cộng dồn thẳng vào số ngày còn lại.</p>' : '') +
        '<ul class="space-member-perks">' +
        '<li>Đọc trọn toàn bộ chương VIP &amp; ngoại truyện</li>' +
        '<li>Huy hiệu Hội viên hiển thị cạnh tên hồ sơ</li>' +
        '<li>Gia hạn cộng dồn ngày, không tự động trừ tiền</li>' +
        '</ul>' +
        '<div class="space-member-actions"><button type="button" class="btn pri" data-member-renew>Gia hạn gói</button><a class="btn ghost" href="#edit-profile">Hồ sơ của tôi</a></div>' +
        '</section>';
    }
    var plan = MEMBER_PLANS.find(function (x) { return x.months === memberMonths; }) || MEMBER_PLANS[1];
    return '<section class="space-panel space-member-card">' +
      '<h3>Đăng ký Hội viên</h3>' +
      '<p class="space-member-intro">Mở khóa toàn bộ chương VIP &amp; ngoại truyện trên thư viện. Thanh toán một lần qua VietQR, kích hoạt tự động.</p>' +
      '<div class="space-plan-list" role="radiogroup" aria-label="Chọn gói Hội viên">' +
      MEMBER_PLANS.map(function (x) {
        var on = x.months === memberMonths;
        return '<button type="button" class="space-plan' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-plan-months="' + x.months + '">' +
          '<span class="space-plan-copy"><span class="space-plan-name"><b>' + x.months + ' tháng</b>' + (x.tag ? '<i>' + x.tag + '</i>' : '') + '</span><small>' + x.note + '</small></span>' +
          '<span class="space-plan-price">' + x.price + '</span></button>';
      }).join('') +
      '</div>' +
      '<button type="button" class="btn pri space-member-checkout" data-member-checkout>Tạo mã VietQR · ' + plan.price + '</button>' +
      '<p class="space-member-fine">Thanh toán một lần · không tự động gia hạn.</p>' +
      '</section>';
  }
  function memberBadgeCard() {
    var on = member.active && badgeOn();
    var shown = displayProfile();
    return '<section class="space-panel space-member-side-card">' +
      '<div class="space-member-toggle">' +
      '<div class="space-member-toggle-copy"><b>Huy hiệu Hội viên</b><p>' + (member.active ? 'Hiển thị dấu Hội viên cạnh tên trên hồ sơ công khai.' : 'Tự động mở khóa khi tài khoản kích hoạt Hội viên.') + '</p></div>' +
      '<button type="button" role="switch" aria-checked="' + on + '" aria-label="Hiển thị huy hiệu Hội viên" class="space-switch' + (on ? ' on' : '') + '"' + (member.active && member.known ? '' : ' disabled') + ' data-badge-switch><span class="space-switch-thumb" aria-hidden="true"></span></button>' +
      '</div>' +
      '<div class="space-badge-preview">' +
      '<span class="space-avatar space-badge-ava">' + portrait(shown) + '</span>' +
      '<span class="space-badge-name">' + esc(shown.name === 'My Space' ? 'Bạn đọc' : shown.name) + '</span>' +
      (on ? memberPillHtml() : '<span class="space-badge-note">' + (member.active ? '(Đang ẩn)' : '(Chưa mở khóa)') + '</span>') +
      '<span class="space-badge-cap">Xem trước</span>' +
      '</div>' +
      '</section>';
  }
  function memberOrdersCard() {
    var body;
    if (memberOrdersState === 'loading' || memberOrdersState === 'idle') body = '<p class="space-member-loading">Đang tải lịch sử…</p>';
    else if (memberOrdersState === 'err') body = '<p class="space-member-loading">Không tải được lịch sử thanh toán. <button type="button" class="space-link" data-orders-retry>Thử lại</button></p>';
    else if (!memberOrders.length) body = '<p class="space-member-loading">Chưa có giao dịch nào.</p>';
    else {
      body = '<div class="space-order-list">' + memberOrders.slice(0, 6).map(function (o) {
        var st = memberOrderStatus(o.status);
        return '<div class="space-order"><div class="space-order-main"><b>' + esc(memberPlanLabel(o.durationDays)) + ' · VietQR</b>' +
          '<small>' + memberDate(o.createdAt) + ' · Mã ' + esc(String(o.referenceCode || '—')) + '</small></div>' +
          '<div class="space-order-tail"><b>' + memberVnd(o.amount) + '</b><small class="is-' + st[1] + '">' + st[0] + '</small></div></div>';
      }).join('') + '</div>';
    }
    var count = memberOrdersState === 'ok' ? CZ.num(memberOrders.length) + ' giao dịch' : '';
    return '<section class="space-panel space-member-side-card"><div class="space-member-side-head"><b>Lịch sử thanh toán</b><span>' + count + '</span></div>' + body + '</section>';
  }
  function memberAdminCard() {
    if (!user() || !user().admin) return '';
    return '<section class="space-panel space-member-side-card space-member-admin">' +
      '<div class="space-member-side-head"><b>Cấp Hội viên thủ công</b><span class="space-admin-chip">Admin</span></div>' +
      '<form data-admin-grant>' +
      '<div class="space-admin-grid">' +
      '<div><label class="fl" for="memberAdminUid">UID người dùng</label><input class="inp" id="memberAdminUid" name="uid" required autocomplete="off" placeholder="UID người dùng"></div>' +
      '<div><label class="fl" for="memberAdminDays">Số ngày</label><input class="inp" id="memberAdminDays" name="days" type="number" min="1" max="3650" value="30" required></div>' +
      '</div>' +
      '<div class="space-admin-row">' +
      '<div class="space-admin-quick">' + [30, 90, 180].map(function (d) { return '<button type="button" class="space-chip" data-admin-days="' + d + '">' + d + ' ngày</button>'; }).join('') + '</div>' +
      '<button class="btn pri sm" type="submit">Cấp Hội viên</button>' +
      '</div>' +
      '<output aria-live="polite"></output>' +
      '</form></section>';
  }
  function toggleBadge() {
    if (!member.active) { if (CZ.toast) CZ.toast('Đăng ký Hội viên để mở khóa huy hiệu.'); return; }
    if (!space || memberBadgeBusy || busy) return;
    var next = !badgeOn();
    memberBadgeBusy = true;
    var p = space.profile || {};
    mutate({ profile: { name: String(p.name || '').trim() || 'Bạn đọc', bio: String(p.bio || ''), avatar: String(p.avatar || ''), avatarOff: !!p.avatarOff, badgeVisible: next } })
      .then(function () {
        storeBadgePref(next);
        if (CZ.toast) CZ.toast(next ? 'Đã bật huy hiệu Hội viên trên hồ sơ.' : 'Đã ẩn huy hiệu trên hồ sơ.', 'ok');
      })
      .catch(function (e) { if (CZ.toast) CZ.toast((e && e.message) || 'Chưa lưu được lựa chọn.'); })
      .then(function () { memberBadgeBusy = false; paintMemberSurfaces(); });
  }
  function paintMembership() {
    var view = $('#membershipView'), notice = $('#memberGuestNotice');
    if (!view) return;
    var u = user();
    if (notice) notice.hidden = !!u || authState() === 'checking';
    if (!u) { view.hidden = true; view.innerHTML = ''; return; }
    view.hidden = false;
    /* lịch sử đơn nạp lười: chỉ gọi khi tab đã có người dùng và trạng thái đã rõ */
    if (memberOrdersState === 'idle' && member.known && !member.failed) loadOrders();
    view.innerHTML = '<div class="space-member-main">' + memberLeftCard() + '</div>' +
      '<div class="space-member-aside">' + memberBadgeCard() + memberOrdersCard() + memberAdminCard() + '</div>';
    view.querySelectorAll('[data-plan-months]').forEach(function (b) {
      b.onclick = function () { memberMonths = Number(b.dataset.planMonths) || 3; paintMembership(); };
    });
    var checkout = view.querySelector('[data-member-checkout]');
    if (checkout) checkout.onclick = function () { openMembership({ startCheckout: true }); };
    var renew = view.querySelector('[data-member-renew]');
    if (renew) renew.onclick = function () { openMembership(); };
    var retry = view.querySelector('[data-member-retry]');
    if (retry) retry.onclick = function () { refreshMembership(); };
    var ordersRetry = view.querySelector('[data-orders-retry]');
    if (ordersRetry) ordersRetry.onclick = function () { loadOrders(true); };
    var badgeSwitch = view.querySelector('[data-badge-switch]');
    if (badgeSwitch) badgeSwitch.onclick = function () { toggleBadge(); };
    var adminForm = view.querySelector('[data-admin-grant]');
    if (adminForm) {
      adminForm.querySelectorAll('[data-admin-days]').forEach(function (b) {
        b.onclick = function () { adminForm.elements.days.value = b.dataset.adminDays; };
      });
      adminForm.onsubmit = function (e) {
        e.preventDefault();
        var out = adminForm.querySelector('output');
        var uid = adminForm.elements.uid.value.trim();
        var days = Math.max(1, parseInt(adminForm.elements.days.value, 10) || 30);
        fetch(CZ.API + '/api/membership/admin/grant', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + memberToken() },
          body: JSON.stringify({ uid: uid, durationDays: days })
        }).then(async function (r) {
          var x = await r.json();
          if (!r.ok) throw Error(x.error || 'Không cấp được');
          out.textContent = 'Đã cấp tới ' + memberDate(x.until) + ' cho ' + uid;
        }).catch(function (err) { out.textContent = err.message; });
      };
    }
  }

  function bookGrid(slugs, editable) {
    var books = slugs.map(function (s) { return CZ.findLib(s); }).filter(Boolean);
    if (!books.length) return '<p class="empty">Chưa có truyện trong tủ này.</p>';
    return '<div class="grid space-book-grid">' + books.map(function (n, i) {
      return '<div class="space-book-cell" style="--space-delay:' + (i * 45) + 'ms">' + CZ.card(n) +
        (editable ? '<button class="btn ghost sm" type="button" data-remove-book="' + esc(n.slug) + '" title="Bỏ khỏi tủ này" aria-label="Bỏ ' + esc(n.title) + ' khỏi tủ này">Bỏ khỏi tủ</button>' : '') +
        '</div>';
    }).join('') + '</div>';
  }
  function timeVN(ms) {
    if (!ms) return '';
    try { return CZ.timeAgo(new Date(ms).toISOString()); } catch (e) { return ''; }
  }
  /* Tìm trong “Lịch sử đọc” (mục rà soát duyệt 15/12/2026): lọc tại chỗ theo
     tên truyện — so khớp KHÔNG DẤU (NFD) để “nang” tìm “nàng” cũng ra. Chỉ ẩn
     dòng, không vẽ lại list, nên vị trí/anim giữ nguyên. */
  function histFilter() {
    var hq = $('#histQ'), box = $('#spaceHistory'), note = $('#histEmpty');
    if (!hq || !box) return;
    var norm = function (t) {
      return String(t || '').toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    };
    var q = norm(hq.value).trim();
    var rows = box.querySelectorAll('.space-history-row'), hit = 0;
    Array.prototype.forEach.call(rows, function (row) {
      var b = row.querySelector('b');
      var show = !q || norm(b && b.textContent).indexOf(q) >= 0;
      row.hidden = !show;
      if (show) hit++;
    });
    if (note) note.hidden = !(q && rows.length && !hit);
  }
  function localData() {
    var ids = CZ.shelfIds();
    var localSection = document.querySelector('.local-shelf');
    var cloud = !!space;
    if (localSection) localSection.classList.toggle('has-cloud', cloud);
    var note = $('#localShelfNote');
    if (note) {
      note.textContent = cloud
        ? 'Chỉ lưu trên trình duyệt này, tách khỏi tủ theo tài khoản.'
        : 'Lưu trên trình duyệt này — đăng nhập để đồng bộ.';
    }
    var localCount = $('#localShelfCount');
    if (localCount) localCount.innerHTML = ids.length ? '<strong>' + CZ.num(ids.length) + '</strong> truyện' : 'Chưa có truyện';
    var localShelfEl = $('#localShelf');
    if (localShelfEl) {
      localShelfEl.innerHTML = ids.map(function (slug, i) {
        var n = CZ.findLib(slug);
        return n ? '<div class="local-book space-book-cell" style="--space-delay:' + (i * 45) + 'ms">' + CZ.card(n) + '<button class="btn ghost sm" type="button" data-remove-local="' + esc(slug) + '">Bỏ khỏi tủ</button></div>' : '';
      }).join('') || '<p class="empty">Tủ còn trống. Bấm Lưu ở trang truyện để thêm vào đây.</p>';
    }

    var history = CZ.lib().filter(function (n) { return CZ.progress(n) > 0; }).sort(function (a, b) { return CZ.lastReadAt(b) - CZ.lastReadAt(a); });
    $('#spaceHistory').innerHTML = history.map(function (n, i) {
      var ch = CZ.progress(n), total = Number(n.chapters) || 0;
      var pct = total ? Math.min(100, Math.round(ch / total * 100)) : 0;
      var done = total > 0 && ch >= total;
      var cover = n.thumb || n.slide || '';
      return '<div class="space-history-row' + (done ? ' is-done' : '') + '" style="--space-delay:' + Math.min(i * 26, 180) + 'ms">' +
        '<a class="space-history-cover' + (cover ? '' : ' noimg') + '" href="' + esc(CZ.readURL(n.slug, ch)) + '" aria-hidden="true" tabindex="-1">' +
          (cover ? '<img src="' + esc(cover) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : esc(String(n.title || '?').charAt(0).toUpperCase())) + '</a>' +
        '<div class="space-history-main"><b>' + esc(n.title) + '</b>' +
          '<small>Chương ' + CZ.num(ch) + (total ? ' / ' + CZ.num(total) : '') + (CZ.lastReadAt(n) ? ' · ' + timeVN(CZ.lastReadAt(n)) : '') + (done ? ' · đã hết' : '') + '</small>' +
          '<span class="space-history-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span></div>' +
        '<div class="space-history-tail"><a class="go" href="' + esc(CZ.readURL(n.slug, ch)) + '">Đọc tiếp →</a>' +
          '<button class="btn ghost sm" type="button" data-forget="' + esc(n.slug) + '" title="Xoá tiến độ truyện này" aria-label="Xoá tiến độ đọc truyện ' + esc(n.title) + '">Xóa</button></div>' +
      '</div>';
    }).join('') || '<p class="empty">Những truyện bạn đã đọc sẽ xuất hiện tại đây. <a href="/">Chọn một bộ để bắt đầu →</a></p>';
    histFilter();   /* ô tìm đang gõ gì thì áp lại sau khi vẽ lại danh sách */

    /* Khối "Đọc tiếp hành trình" (thẻ đọc tiếp + 3 chỉ số) phía trên Tủ truyện
       đã gỡ 23/12/2026 theo yêu cầu chủ trang — số liệu vẫn đầy đủ ở tab
       Thống kê (#myStats) và Lịch sử. */
    var s = CZ.myReadSummary(), max = Math.max(1, ...s.week.map(function (d) { return d.n; }));
    var tiles = [[s.total, 'Chương đã đọc'], [s.today, 'Chương hôm nay'], [s.streak, 'Ngày liên tiếp'], [history.length, 'Truyện đã mở']];
    /* Bản 24/12/2026 theo mockup "Nhịp đọc": 4 thẻ số liệu rời (số serif, họa
       tiết vòng tròn góc) + panel biểu đồ cột 7 ngày có đầu đề riêng. */
    $('#myStats').innerHTML = '<div id="myStatsPanel" class="space-stat-grid">' + tiles.map(function (p) {
      return '<div class="space-stat-card"><strong>' + CZ.num(p[0]) + '</strong><span>' + p[1] + '</span></div>';
    }).join('') + '</div>' +
      '<div class="space-panel space-week-panel"><div class="space-week-head"><b>7 ngày gần nhất</b><small>Số chương đọc xong mỗi ngày</small></div>' +
      '<div class="space-week" role="img" aria-label="Số chương đã đọc 7 ngày qua">' + s.week.map(function (d) {
        return '<div' + (d.n ? '' : ' class="is-zero"') + '><b>' + d.n + '</b><i style="height:' + Math.max(4, 100 * d.n / max) + 'px"></i><small>' + d.k.slice(6) + '/' + d.k.slice(4, 6) + '</small></div>';
      }).join('') + '</div></div>' +
      (s.total ? '' : '<p class="empty">Chưa có số liệu — mở một chương và đọc tới cuối để bắt đầu đếm.</p>');
  }
  function tab(focusPanel) {
    var key = location.hash.slice(1), keys = ['shelves', 'history', 'stats', 'membership', 'edit-profile'];
    if (!keys.includes(key)) key = 'shelves';
    /* thanh Chọn nhiều nằm ngoài section (xem dockBatchbar) nên không bị
       [hidden] của tab che — rời tab Tủ truyện thì thoát hẳn chế độ chọn */
    if (key !== 'shelves' && shelfUI && shelfUI.batch) { shelfUI.batch = false; shelfUI.picks.clear(); paintShelfStories(); }
    keys.forEach(function (k) {
      var panel = $('#space-' + k), active = k === key;
      panel.hidden = !active;
      panel.classList.toggle('space-view-active', active);
      if (active) {
        panel.classList.remove('space-view-enter');
        void panel.offsetWidth;
        panel.classList.add('space-view-enter');
        /* Chrome coi phần tử còn animation transform (fill both) là containing
           block của position:fixed — thanh "Chọn nhiều truyện" vì thế bị ghim
           cuối panel thay vì nổi ở đáy màn hình. Gỡ class ngay khi hiệu ứng
           vào tab chạy xong để fixed quay về bám viewport. */
        panel.addEventListener('animationend', function onEnd(ev) {
          if (ev.target !== panel) return;
          panel.classList.remove('space-view-enter');
          panel.removeEventListener('animationend', onEnd);
        });
      }
    });
    document.querySelectorAll('[data-space-tab]').forEach(function (b) {
      var active = b.dataset.spaceTab === key;
      b.classList.toggle('on', active);
      b.removeAttribute('aria-pressed');
      b.setAttribute('aria-selected', String(active));
      b.tabIndex = active ? 0 : -1;
    });
    if (focusPanel) { var on = $('#space-' + key); if (on && on.focus) on.focus(); }
  }
  function moveTab(step) {
    var tabs = [...document.querySelectorAll('[data-space-tab]')];
    var i = tabs.findIndex(function (b) { return b.classList.contains('on'); });
    var next = tabs[(i + step + tabs.length) % tabs.length];
    if (!next) return;
    location.hash = next.dataset.spaceTab;
    next.focus();
  }
  /* ==========================================================================
     TỦ TRUYỆN (làm lại 23/12/2026 theo bản mẫu mới của chủ trang)
     --------------------------------------------------------------------------
     · Tab tủ nằm NGANG với vạch son trượt + viên đếm; tủ công khai có chấm son.
     · Panel một cột: đầu tủ (tên, pill riêng tư BẤM ĐƯỢC để đổi, chép link khi
       công khai, nút Thêm truyện, menu ⋯ sửa/chọn nhiều/xoá) → thanh công cụ
       (tìm trong tủ, chip trạng thái đọc, sắp xếp, kiểu Danh sách/Lưới bìa) →
       thẻ truyện có thanh tiến độ lấy từ tiến độ đọc trên máy (CZ.progress).
     · Chọn nhiều: thanh thao tác nổi Chuyển tủ / Bỏ khỏi tủ / Xong.
     · Trạng thái xem (lọc/sắp xếp/kiểu) sống theo phiên — KHÔNG ghi máy chủ;
       riêng kiểu xem nhớ trong localStorage vì là thói quen lâu dài. */
  var shelfUI = { q: '', status: 'all', sort: 'saved', mode: 'list', batch: false, picks: new Set() };
  try { if (localStorage.getItem('ssochuz-shelf-view') === 'grid') shelfUI.mode = 'grid'; } catch (e) {}
  /* mũi tên hai chiều “chuyển tủ” — bảng icon chung không có hình này */
  var MOVE_IC = '<svg class="i-s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10h14l-4-4M17 14H3l4 4"/></svg>';
  /* ⋮ ba chấm dọc + chevron phải — bản mẫu dùng hai hình này, bảng P không có */
  var DOTS_IC = '<svg class="i-s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></svg>';
  var ARROW_IC = '<svg class="shelf-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>';
  function bookState(n) {
    var ch = CZ.progress(n) || 0, total = Number(n.chapters) || 0;
    var st = ch <= 0 ? 'unread' : (total && ch >= total ? 'done' : 'reading');
    var pct = st === 'done' ? 100 : total ? Math.min(100, Math.round(ch * 100 / total)) : (ch > 0 ? 50 : 0);
    var label = st === 'unread' ? ('Chưa đọc' + (total ? ' · ' + CZ.num(total) + ' ch.' : ''))
      : st === 'done' ? ('Đã đọc xong · ' + CZ.num(total) + '/' + CZ.num(total))
        : ('Ch. ' + CZ.num(ch) + (total ? ' / ' + CZ.num(total) : ''));
    return { ch: ch, total: total, st: st, pct: pct, label: label };
  }
  function shelfById(id) { return space && space.shelves.find(function (s) { return s.id === id; }); }
  function shelfBooks(shelf) { return shelf.books.map(function (s) { return CZ.findLib(s); }).filter(Boolean); }
  function shelfFiltered(shelf) {
    var q = CZ.slugify(shelfUI.q);
    var list = shelfBooks(shelf).filter(function (n) {
      if (shelfUI.status !== 'all' && bookState(n).st !== shelfUI.status) return false;
      return !q || CZ.slugify(n.title + ' ' + (n.author || '') + ' ' + (n.couple || '')).includes(q);
    });
    if (shelfUI.sort === 'title') list = list.slice().sort(function (a, b) { return String(a.title).localeCompare(String(b.title), 'vi'); });
    else if (shelfUI.sort === 'progress') list = list.slice().sort(function (a, b) { return bookState(b).pct - bookState(a).pct; });
    return list;
  }
  function shelfCover(n, cls) {
    var src = n.thumb || n.slide || '';
    return '<span class="' + cls + (src ? '' : ' noimg') + '" aria-hidden="true">' + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : esc(String(n.title || '?').charAt(0).toUpperCase())) + '</span>';
  }
  function shelfMovePop(slug, attr) {
    var others = space.shelves.filter(function (s) { return s.id !== selectedShelf; });
    return '<div class="shelf-pop' + (attr === 'up' ? ' shelf-pop-up' : '') + '" hidden><p class="shelf-pop-label">Chuyển sang tủ</p>' +
      (others.length ? others.map(function (s) {
        return '<button type="button" class="shelf-pop-item" data-move-to="' + esc(s.id) + '"' + (slug ? ' data-move-slug="' + esc(slug) + '"' : '') + '>' + CZ.icon('shelf', 'i-s') + '<span>' + esc(s.name) + '</span></button>';
      }).join('') : '<p class="shelf-pop-note">Chưa có tủ nào khác.</p>') + '</div>';
  }
  /* 24/12 (đợt F5b): thẻ LƯỚI nhận bare=true — menu không được nằm trong
     .shelf-gcover (overflow:hidden để bo bìa sẽ cắt menu, ảnh người dùng gửi);
     menu đặt làm con trực tiếp của .shelf-gcard, ngoài vùng cắt của bìa. */
  function shelfToolsHtml(n, title, bare) {
    var mv = '<button type="button" class="shelf-mini" data-move-book="' + esc(n.slug) + '" title="Chuyển sang tủ khác" aria-label="Chuyển ' + esc(title) + ' sang tủ khác">' + MOVE_IC + '</button>';
    return (bare ? mv : '<span class="shelf-pop-wrap">' + mv + shelfMovePop(n.slug) + '</span>') +
      '<button type="button" class="shelf-mini" data-remove-book="' + esc(n.slug) + '" title="Bỏ khỏi tủ" aria-label="Bỏ ' + esc(title) + ' khỏi tủ">' + CZ.icon('trash', 'i-s') + '</button>';
  }
  function storyCards(shelf) {
    var list = shelfFiltered(shelf);
    if (!list.length) {
      var filtered = !!shelfUI.q.trim() || shelfUI.status !== 'all';
      return '<div class="shelf-empty-state"><span class="shelf-empty-ic" aria-hidden="true">' + CZ.icon(filtered ? 'search' : 'book') + '</span>' +
        '<h4>' + (filtered ? 'Không có truyện phù hợp' : 'Tủ này chưa có truyện nào') + '</h4>' +
        '<p>' + (filtered ? 'Thử đổi từ khóa tìm kiếm hoặc chọn lại bộ lọc trạng thái đọc.' : 'Gom truyện bạn đang theo dõi hoặc muốn đọc lại vào đây để mở nhanh mọi lúc.') + '</p>' +
        (filtered ? '<button class="shelf-btn shelf-sm" type="button" data-reset-filter>Xóa bộ lọc</button>' : '<button class="shelf-btn-primary shelf-sm" type="button" data-add-books>Thêm truyện từ thư viện</button>') + '</div>';
    }
    var batch = shelfUI.batch;
    return '<div class="' + (shelfUI.mode === 'grid' ? 'shelf-grid-cards' : 'shelf-list-cards') + '">' + list.map(function (n, i) {
      var v = bookState(n), picked = batch && shelfUI.picks.has(n.slug);
      var read = esc(CZ.readURL(n.slug, v.ch || 1));
      var common = ' data-card="' + esc(n.slug) + '" style="--space-delay:' + Math.min(i * 32, 220) + 'ms"';
      var pick = batch ? '<button type="button" class="shelf-pick" data-pick="' + esc(n.slug) + '" role="checkbox" aria-checked="' + picked + '" aria-label="Chọn ' + esc(n.title) + '"><span class="shelf-check' + (picked ? ' on' : '') + '" aria-hidden="true">' + CZ.icon('check', 'i-s') + '</span></button>' : '';
      var prog = '<span class="shelf-prog"><span class="is-' + v.st + '">' + esc(v.label) + '</span><b>' + v.pct + '%</b></span>' +
        '<span class="shelf-bar" aria-hidden="true"><i style="width:' + v.pct + '%"></i></span>';
      if (shelfUI.mode === 'grid') {
        return '<article class="shelf-gcard' + (picked ? ' on' : '') + '"' + common + '>' +
          '<span class="shelf-gcover">' + shelfCover(n, 'shelf-gimg') +
          (batch ? pick : '<span class="shelf-gover"><span class="shelf-gtools">' + shelfToolsHtml(n, n.title, true) + '</span>' +
            '<a class="shelf-btn-primary shelf-sm shelf-gread" href="' + read + '">' + (v.ch ? 'Đọc Ch. ' + CZ.num(v.ch) : 'Đọc từ đầu') + '</a></span>') + '</span>' + (batch ? '' : shelfMovePop(n.slug)) +
          '<a class="shelf-gtitle" href="/truyen/' + esc(n.slug) + '/">' + esc(n.title) + '</a>' +
          '<span class="shelf-gauthor">' + esc(n.author || '') + '</span>' + prog + '</article>';
      }
      return '<article class="shelf-lcard' + (picked ? ' on' : '') + '"' + common + '>' + pick +
        shelfCover(n, 'shelf-lcover') +
        '<span class="shelf-lbody"><a class="shelf-ltitle" href="/truyen/' + esc(n.slug) + '/">' + esc(n.title) + '</a>' +
        '<span class="shelf-lauthor">' + esc(n.author || '') + '</span>' + prog + '</span>' +
        (batch ? '' : '<span class="shelf-lact"><span class="shelf-lrow">' + shelfToolsHtml(n, n.title) + '</span>' +
          '<a class="shelf-read" href="' + read + '"><span>' + (v.ch ? 'Đọc tiếp' : 'Bắt đầu') + '</span>' + ARROW_IC + '</a></span>') +
        '</article>';
    }).join('') + '</div>';
  }
  function shelfPanel(shelf) {
    var books = shelfBooks(shelf), reading = 0, done = 0;
    books.forEach(function (n) { var st = bookState(n).st; if (st === 'reading') reading++; else if (st === 'done') done++; });
    var counts = { all: books.length, reading: reading, unread: books.length - reading - done, done: done };
    var isPub = shelf.visibility === 'public';
    var chips = [['all', 'Tất cả'], ['reading', 'Đang đọc'], ['unread', 'Chưa đọc'], ['done', 'Đã xong']].map(function (c) {
      var on = shelfUI.status === c[0];
      return '<button type="button" class="shelf-chip' + (on ? ' on' : '') + '" data-status="' + c[0] + '" aria-pressed="' + on + '">' + c[1] + (c[0] !== 'all' && counts[c[0]] ? ' (' + CZ.num(counts[c[0]]) + ')' : '') + '</button>';
    }).join('');
    return '<section class="space-panel shelf-detail-panel">' +
      '<header class="shelf-head"><div class="shelf-head-main"><div class="shelf-title-row"><h3>' + esc(shelf.name) + '</h3>' +
      '<button type="button" class="shelf-privacy' + (isPub ? ' is-public' : '') + '" data-toggle-privacy title="' + (isPub ? 'Bấm để chuyển sang Riêng tư' : 'Bấm để chia sẻ Công khai') + '">' + CZ.icon(isPub ? 'users' : 'lock', 'i-s') + '<span>' + (isPub ? 'Công khai' : 'Riêng tư') + '</span></button>' +
      (isPub ? '<button type="button" class="shelf-share" data-share-shelf>' + CZ.icon('link', 'i-s') + '<span>Chép link tủ</span></button>' : '') + '</div>' +
      '<p class="shelf-meta">' + CZ.num(books.length) + ' truyện · ' + (books.length ? CZ.num(reading) + ' đang đọc · ' + CZ.num(done) + ' hoàn tất' : 'trống') + (shelf.updatedAt ? ' · cập nhật ' + esc(timeVN(new Date(shelf.updatedAt).getTime())) : '') + '</p>' +
      (shelf.description ? '<p class="shelf-desc">' + esc(shelf.description) + '</p>' : '') + '</div>' +
      '<div class="shelf-head-actions"><button class="shelf-btn tint shelf-sm" type="button" data-add-books>' + CZ.icon('plus', 'i-s') + '<span>Thêm truyện</span></button>' +
      '<span class="shelf-pop-wrap"><button type="button" class="shelf-more" data-shelf-menu aria-haspopup="true" aria-expanded="false" aria-label="Tùy chọn tủ" title="Tùy chọn tủ">' + DOTS_IC + '</button>' +
      '<div class="shelf-pop shelf-pop-menu" hidden>' +
      '<button type="button" class="shelf-pop-item" data-rename-shelf>' + CZ.icon('pen', 'i-s') + '<span>Đổi tên tủ</span></button>' +
      (books.length ? '<button type="button" class="shelf-pop-item" data-batch-on>' + CZ.icon('check', 'i-s') + '<span>Chọn nhiều truyện</span></button>' : '') +
      (space.shelves.length > 1 ? '<span class="shelf-pop-sep" aria-hidden="true"></span>' +
      '<button type="button" class="shelf-pop-item is-danger" data-delete-shelf>' + CZ.icon('trash', 'i-s') + '<span>Xóa tủ này</span></button>' : '') +
      '</div></span></div></header>' +
      '<div class="shelf-toolbar">' +
      '<label class="shelf-search">' + CZ.icon('search', 'i-s') + '<input id="shelfQ" type="search" value="' + esc(shelfUI.q) + '" placeholder="Tìm tên truyện, tác giả…" aria-label="Tìm truyện trong tủ" autocomplete="off"><button type="button" class="shelf-clear" data-clear-q aria-label="Xóa tìm kiếm"' + (shelfUI.q ? '' : ' hidden') + '>×</button><kbd aria-hidden="true"' + (shelfUI.q ? ' hidden' : '') + '>/</kbd></label>' +
      '<div class="shelf-toolbar-right"><span class="shelf-select"><select data-sort aria-label="Sắp xếp truyện">' +
      '<option value="saved"' + (shelfUI.sort === 'saved' ? ' selected' : '') + '>Thứ tự lưu</option>' +
      '<option value="progress"' + (shelfUI.sort === 'progress' ? ' selected' : '') + '>Tiến độ cao → thấp</option>' +
      '<option value="title"' + (shelfUI.sort === 'title' ? ' selected' : '') + '>Tên A–Z</option></select></span>' +
      '<span class="shelf-viewtoggle" role="group" aria-label="Kiểu hiển thị">' +
      '<button type="button" class="shelf-view' + (shelfUI.mode === 'list' ? ' on' : '') + '" data-view="list" title="Dạng danh sách" aria-label="Dạng danh sách">' + CZ.icon('list', 'i-s') + '</button>' +
      '<button type="button" class="shelf-view' + (shelfUI.mode === 'grid' ? ' on' : '') + '" data-view="grid" title="Dạng lưới bìa" aria-label="Dạng lưới bìa">' + CZ.icon('grid', 'i-s') + '</button></span></div></div>' +
      '<div class="shelf-chips shelf-chiprow" role="group" aria-label="Lọc theo trạng thái đọc">' + chips + '</div>' +
      '<div class="shelf-stories">' + storyCards(shelf) + '</div>' +
      '<div class="shelf-batchbar' + (shelfUI.batch ? ' on' : '') + '" role="region" aria-label="Thao tác nhiều truyện"><b data-batch-count>Đã chọn 0 truyện</b>' +
      '<span class="shelf-pop-wrap"><button type="button" class="shelf-btn shelf-sm" data-batch-move>Chuyển tủ ▾</button>' + shelfMovePop('', 'up') + '</span>' +
      '<button type="button" class="shelf-btn danger shelf-sm" data-batch-remove>Bỏ khỏi tủ</button>' +
      '<button type="button" class="shelf-btn ghost shelf-sm" data-batch-off>Xong</button></div>' +
      '</section>';
  }
  function positionShelfInk() {
    var bar = $('#shelfList');
    if (!bar) return;
    var ink = bar.querySelector('.shelf-tab-ink'), on = bar.querySelector('.shelf-tab.on');
    if (!ink) return;
    if (!on || !on.offsetWidth) { ink.style.opacity = '0'; return; }
    ink.style.width = on.offsetWidth + 'px';
    ink.style.transform = 'translateX(' + on.offsetLeft + 'px)';
    ink.style.opacity = '1';
  }
  function closeShelfPops() {
    document.querySelectorAll('#shelfContent .shelf-pop:not([hidden]), body > .shelf-batchbar .shelf-pop:not([hidden])').forEach(function (p) { p.hidden = true; });
    document.querySelectorAll('#shelfContent .pop-host').forEach(function (c) { c.classList.remove('pop-host'); });
    var mb = document.querySelector('#shelfContent [data-shelf-menu]');
    if (mb) mb.setAttribute('aria-expanded', 'false');
  }
  /* Menu neo right:0 nhưng nút ⇄ của thẻ truyện nằm sát MÉP TRÁI hàng — menu
     186px vì thế tràn khỏi màn hình bên trái (lỗi 24/12/2026, ảnh người dùng
     gửi). Mở xong đo lại: hụt trái thì lật neo sang trái (.is-left).
     24/12 (đợt F3): thẻ truyện sau trong DOM đè LÊN menu của thẻ trước (hover
     có transform tạo stacking context riêng) và menu bị mép thẻ lưới cắt —
     gắn .pop-host nâng thẻ đang mở menu lên trên các thẻ còn lại. */
  function placePop(pop) {
    if (!pop || pop.hidden) return;
    pop.classList.remove('is-left');
    var host = pop.closest('.shelf-lcard, .shelf-gcard');
    if (host) host.classList.add('pop-host');
    var r = pop.getBoundingClientRect();
    if (r.left < 8) pop.classList.add('is-left');
  }
  /* position:fixed của thanh "Chọn nhiều truyện" bị tổ tiên có animation/transform
     ghim lại (Chrome coi phần tử đó là containing block) nên thanh dính vào cuối
     panel thay vì lơ lửng theo màn hình khi cuộn. Chuyển hẳn thanh ra <body> —
     ngoài tầm mọi tổ tiên — sau mỗi lần vẽ lại tủ; click được chuyển tiếp qua
     listener cấp document trong bind(). */
  function dockBatchbar() {
    var old = document.querySelector('body > .shelf-batchbar');
    if (old) old.remove();
    var bar = $('#shelfContent .shelf-batchbar');
    if (bar) document.body.appendChild(bar);
  }
  function paintShelfStories() {
    var shelf = shelfById(selectedShelf), host = $('#shelfContent .shelf-stories');
    if (shelf && host) host.innerHTML = storyCards(shelf);
    paintBatchBar();
  }
  function paintBatchBar() {
    var bar = document.querySelector('body > .shelf-batchbar') || $('#shelfContent .shelf-batchbar');
    if (!bar) return;
    bar.classList.toggle('on', shelfUI.batch);
    var c = bar.querySelector('[data-batch-count]');
    if (c) c.textContent = 'Đã chọn ' + CZ.num(shelfUI.picks.size) + ' truyện';
  }
  function shelfErr(err) { statusBlock('err', err.message, [{ label: 'Tải lại dữ liệu', onClick: function () { loadAccount(true); } }]); }
  async function shelfSave(shelf, patch, okMsg) {
    try {
      await mutate({ shelf: { id: shelf.id, name: shelf.name, description: shelf.description, visibility: patch.visibility || shelf.visibility, books: patch.books || shelf.books } });
      if (okMsg && CZ.toast) CZ.toast(okMsg, 'ok');
      return true;
    } catch (err) {
      shelfErr(err);
      return false;
    }
  }
  /* Hoàn tác kiểu bản mẫu: trả lại đúng mảng books cũ của tủ */
  function undoBooks(shelfId, books, msg) {
    var sh = shelfById(shelfId);
    if (sh) shelfSave(sh, { books: books }, msg);
  }
  /* hộp xác nhận xoá NGAY TRONG popover ⋯ — không bật hộp thoại toàn trang */
  function delConfirmHtml(shelf) {
    return '<div class="shelf-confirm"><strong>Xóa tủ “' + esc(shelf.name) + '”?</strong>' +
      '<p>Chỉ xóa tủ cá nhân, truyện vẫn còn trong thư viện.</p>' +
      '<div class="shelf-confirm-row"><button type="button" class="shelf-btn ghost shelf-sm" data-cancel-del>Hủy</button>' +
      '<button type="button" class="shelf-btn danger shelf-sm" data-confirm-del>Xóa tủ</button></div></div>';
  }
  /* Chuyển truyện giữa hai tủ = HAI lượt ghi tuần tự (bỏ khỏi tủ này rồi thêm
     vào tủ kia) — mutate() nạp lại `space` sau mỗi lượt nên lượt hai phải đọc
     lại tủ đích từ `space` MỚI, đừng dùng tham chiếu cũ. */
  async function moveBooks(slugs, targetId, fromId, isUndo) {
    var from = shelfById(fromId || selectedShelf), target = shelfById(targetId);
    if (!from || !target || !slugs.length) return;
    var names = target.name, srcId = from.id, dstId = target.id;
    try {
      await mutate({ shelf: { id: from.id, name: from.name, description: from.description, visibility: from.visibility, books: from.books.filter(function (s) { return slugs.indexOf(s) < 0; }) } });
      var to = shelfById(targetId);
      if (to) {
        /* truyện mới đứng ĐẦU tủ đích như bản mẫu (unshift), bỏ trùng, trần 200 */
        var merged = slugs.filter(function (s) { return to.books.indexOf(s) < 0; }).concat(to.books).slice(0, 200);
        await mutate({ shelf: { id: to.id, name: to.name, description: to.description, visibility: to.visibility, books: merged } });
      }
      if (!CZ.toast) return;
      if (isUndo) { CZ.toast('Đã hoàn tác chuyển tủ', 'ok'); return; }
      CZ.toast(slugs.length > 1 ? 'Đã chuyển ' + CZ.num(slugs.length) + ' truyện sang “' + names + '”' : 'Đã chuyển sang “' + names + '”', 'ok',
        { actionLabel: 'Hoàn tác', onAction: function () { moveBooks(slugs, srcId, dstId, true); } });
    } catch (err) {
      shelfErr(err);
    }
  }
  function cloud() {
    $('#cloudShelves').hidden = !space;
    var localIds = CZ.shelfIds();
    var importable = localIds.filter(function (s) { return !s.startsWith('private-'); });
    var already = !space ? 0 : importable.filter(function (slug) {
      return space.shelves.some(function (sh) { return sh.books.indexOf(slug) >= 0; });
    }).length;
    $('#importShelf').hidden = !space || !importable.length || already === importable.length;
    var shelfCount = $('#spaceShelfCount');
    if (shelfCount) {
      var books = space ? space.shelves.reduce(function (a, s) { return a + s.books.length; }, 0) : 0;
      shelfCount.textContent = space
        ? CZ.num(books) + ' truyện đã lưu · ' + CZ.num(space.shelves.length) + ' tủ truyện'
        : 'Đăng nhập để tạo tủ truyện của bạn';
    }
    if (!space) return;
    var shelf = space.shelves.find(function (s) { return s.id === selectedShelf; });
    if (!shelf && space.shelves.length) { selectedShelf = space.shelves[0].id; shelf = space.shelves[0]; }
    $('#shelfList').innerHTML = (space.shelves.map(function (s) {
      var on = s.id === selectedShelf;
      return '<button class="shelf-tab' + (on ? ' on' : '') + '" data-shelf="' + esc(s.id) + '" aria-pressed="' + on + '" type="button">' +
        '<span class="shelf-tab-name">' + esc(s.name) + '</span><span class="shelf-tab-count">' + CZ.num(s.books.length) + '</span></button>';
    }).join('') || '<p class="empty">Tạo tủ đầu tiên — dành cho truyện muốn đọc, truyện yêu thích, hoặc một couple riêng.</p>') +
      '<span class="shelf-tab-ink" aria-hidden="true"></span>';
    $('#shelfContent').innerHTML = shelf
      ? shelfPanel(shelf)
      : '<div class="space-panel shelf-empty-panel"><span class="space-empty-mark" aria-hidden="true">✦</span><h3>Chưa có tủ nào</h3><p class="space-note">Tạo một tủ nhỏ cho những câu chuyện bạn đang để mắt tới.</p><button class="shelf-btn-primary shelf-sm" type="button" data-new-shelf>Tạo tủ truyện</button></div>';
    dockBatchbar();
    paintProfilePreview();   /* danh sách "Tủ công khai" trên thẻ xem trước hồ sơ bám theo */
    paintProfilePrivacy();
    requestAnimationFrame ? requestAnimationFrame(positionShelfInk) : positionShelfInk();
  }
  function paintAvatar() {
    $('#avatarPreview').innerHTML = portrait({ avatar: avatar, name: $('#profileName').value });
    var ring = $('#avatarRing');
    if (ring) ring.classList.toggle('is-vip', !!(member.active && badgeOn()));
    var removeBtn = $('#removeAvatar');
    if (removeBtn) removeBtn.hidden = !avatar;
    var adjust = $('#adjustAvatar');
    if (adjust) adjust.hidden = !avatarSource || !(window.CZ_AUTH && CZ_AUTH.cropAvatar);
    var google = $('#useAccountAvatar');
    if (google) {
      var acc = (user() || {}).picture || '';
      google.hidden = !acc || isOwnPicture(avatar);
    }
    profileSyncDirty(); paintProfilePreview();   /* ảnh đổi → thẻ xem trước đổi theo */
  }
  function counts() {
    var n = $('#profileName'), b = $('#profileBio'), nc = $('#profileNameCount'), bc = $('#profileBioCount');
    if (nc && n) { nc.textContent = n.value.length + '/40'; nc.classList.toggle('over', n.value.length >= 40); }
    if (bc && b) { bc.textContent = b.value.length + '/500'; bc.classList.toggle('over', b.value.length >= 500); }
  }
  /* --- Tab Hồ sơ bản 2 cột (24/12/2026, theo mockup): cột phải là thẻ "Xem
     trước công khai" vẽ lại NGAY khi gõ tên/mô tả hay đổi ảnh; chân form có chấm
     "Có thay đổi chưa lưu" + nút Bỏ thay đổi so với bản đã lưu trên máy chủ. --- */
  var profileBase = null;
  function profileSnapshot() {
    return {
      info: JSON.stringify([($('#profileName') ? $('#profileName').value.trim() : ''), ($('#profileBio') ? $('#profileBio').value : '')]),
      ava: JSON.stringify([avatar, avatarOff])
    };
  }
  function profileSyncDirty() {
    var now = profileSnapshot();
    var infoDirty = !!profileBase && now.info !== profileBase.info;
    var avaDirty = !!profileBase && now.ava !== profileBase.ava;
    var dirty = infoDirty || avaDirty;
    var dot = $('#profileDirty'), reset = $('#resetProfile');
    /* 24/12 (đợt F5): dòng trạng thái chỉ hiện khi CÓ nháp — đã lưu xong thì
       chân form im lặng, khỏi lặp "đã đồng bộ" với toast. */
    if (dot) {
      dot.hidden = !dirty;
      dot.classList.toggle('is-dirty', dirty);
    }
    if (reset) reset.hidden = !dirty;
    /* nhãn "Đã sửa" theo từng mục như mockup */
    var fa = $('#secFlagAvatar'), fi = $('#secFlagInfo');
    if (fa) fa.hidden = !avaDirty;
    if (fi) fi.hidden = !infoDirty;
    /* tag "Đã lưu / Bản nháp" trên thẻ xem trước công khai */
    var tag = $('#profileSyncTag');
    if (tag) { tag.textContent = dirty ? 'Bản nháp' : 'Đã lưu'; tag.classList.toggle('is-draft', dirty); }
  }
  /* Mục "Hiển thị & quyền riêng tư" theo mockup: MỘT hàng huy hiệu Hội viên
     (mô tả trạng thái + nút sang tab Hội viên — công tắc thật nằm ở đó);
     phần Công khai/Riêng tư là danh sách tĩnh trong HTML. */
  function paintProfilePrivacy() {
    var host = $('#profilePrivacy');
    if (!host) return;
    if (!user() || !space) { host.innerHTML = ''; return; }
    var desc = !member.active ? 'Chưa kích hoạt · Đăng ký ở tab Hội viên để mở khóa huy hiệu.'
      : badgeOn() ? 'Đang hiển thị cạnh tên trên hồ sơ công khai.' : 'Đang ẩn trên hồ sơ công khai.';
    host.innerHTML = '<div class="profile-priv-row"><span class="profile-priv-main">' +
      '<span class="profile-priv-title">Huy hiệu Hội viên' + (member.active && badgeOn() ? ' ' + memberPillHtml() : '') + '</span>' +
      '<small>' + desc + '</small></span>' +
      '<a class="btn ghost sm profile-priv-link" href="#membership">Quản lý ở tab Hội viên →</a></div>';
  }
  function paintProfilePreview() {
    var host = $('#profilePreviewCard'), mini = $('#profileMiniComment');
    if (!host) return;
    if (!user() || !space) {
      host.innerHTML = '<p class="empty">Đăng nhập để xem trước hồ sơ công khai của bạn.</p>';
      if (mini) mini.innerHTML = '';
      return;
    }
    var name = ($('#profileName') && $('#profileName').value.trim()) || 'Bạn đọc';
    var bio = ($('#profileBio') && $('#profileBio').value) || '';
    var showVip = member.active && badgeOn();
    var pubShelves = ((space.shelves) || []).filter(function (s) { return s.visibility === 'public'; });
    host.innerHTML =
      '<div class="profile-preview-head"><span class="profile-preview-ring' + (showVip ? ' is-vip' : '') + '"><span class="space-avatar profile-preview-ava">' + portrait({ avatar: avatar, name: name }) + '</span></span>' +
      '<div class="profile-preview-id"><span class="profile-preview-nameline"><b>' + esc(name) + '</b>' + (showVip ? memberPillHtml() : '') + '</span>' +
      '<small class="profile-preview-handle">' + esc(location.host + '/profile?id=' + (space.id || '')) + '</small></div></div>' +
      (bio ? '<p class="profile-preview-bio">' + esc(bio) + '</p>' : '<p class="profile-preview-bio is-empty">Chưa có mô tả — vài dòng về gu đọc của bạn sẽ hiện ở đây.</p>') +
      '<div class="profile-preview-shelves"><div class="profile-preview-shelves-head"><span class="profile-preview-sub">Tủ truyện công khai</span><small>' + CZ.num(pubShelves.length) + ' tủ</small></div>' +
      (pubShelves.length
        ? pubShelves.map(function (s) {
          /* 3 bìa mini đầu tủ — như thẻ xem trước trong mockup */
          var covers = (s.books || []).slice(0, 3).map(function (slug) {
            var n = CZ.findLib(slug), src = n && (n.thumb || n.slide) || '';
            return src ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '';
          }).join('');
          return '<span class="profile-preview-shelf">' + (covers ? '<span class="profile-preview-covers" aria-hidden="true">' + covers + '</span>' : '') +
            '<span class="profile-preview-shelf-copy"><b>' + esc(s.name) + '</b><i>' + CZ.num((s.books || []).length) + ' truyện</i></span></span>';
        }).join('')
        : '<small class="profile-preview-none">Chưa có tủ công khai — bật Công khai ở tab Tủ truyện.</small>') +
      '</div>';
    /* Ngữ cảnh cỡ nhỏ: tên + huy hiệu dưới một bình luận mẫu (kiểm tra độ rõ ảnh). */
    if (mini) mini.innerHTML = '<span class="profile-mini-ava' + (showVip ? ' is-vip' : '') + '">' + portrait({ avatar: avatar, name: name }) + '</span>' +
      '<span class="profile-mini-copy"><span class="profile-mini-top"><b>' + esc(name) + '</b>' + (showVip ? memberPillHtml() : '') + '</span>' +
      '<i>Chương này dịch mượt quá, cảm ơn nhà nhiều!</i></span>';
  }
  function profileForm(profile) {
    profile = profile || displayProfile();
    $('#profileName').value = profile.name === 'My Space' ? '' : profile.name;
    $('#profileBio').value = profile.bio || '';
    releaseAvatarSource();
    avatar = picture(profile) || '';
    avatarOff = !!profile.avatarOff && !avatar;
    $('#profileFields').disabled = false;
    profileBase = profileSnapshot();   /* mốc so sánh "chưa lưu" = bản vừa đổ vào form */
    paintAvatar(); counts(); profileSyncDirty();
    var slugLine = $('#profileSlugLine');
    if (slugLine) { slugLine.hidden = false; $('#profileSlug').textContent = location.host + '/profile?id=' + space.id; }
    paintProfilePrivacy();
    setMessage($('#profileMessage'), '');
  }
  function releaseAvatarSource() {
    if (avatarSource && avatarSource.indexOf('blob:') === 0) {
      try { URL.revokeObjectURL(avatarSource); } catch (e) {}
    }
    avatarSource = '';
  }
  function guestLoginNote(show) {
    var note = $('#profileGuestNote'), fields = $('#profileFields');
    if (note) note.hidden = !show;
    if (fields) fields.disabled = !!show || !user();
    var shelfNotice = $('#shelfGuestNotice');
    if (shelfNotice) shelfNotice.hidden = !show;
    var openBtn = $('#openNewShelf');
    if (openBtn) openBtn.hidden = !!show;
  }
  function paintSession() {
    var st = authState(), u = user();
    $('#spaceGuest').hidden = !!u || st === 'checking';
    var loginBtn = $('#spaceLogin');
    if (loginBtn) loginBtn.hidden = !!u;
    var shelfNotice = $('#shelfGuestNotice');
    if (shelfNotice) shelfNotice.hidden = !!u || st === 'checking';
    var memberNotice = $('#memberGuestNotice');
    if (memberNotice) memberNotice.hidden = !!u || st === 'checking';
    var openBtn = $('#openNewShelf');
    if (openBtn) openBtn.hidden = !u;
  }
  function diagLine(k, v) { return '<dt>' + esc(k) + '</dt><dd>' + esc(String(v == null || v === '' ? '—' : v)) + '</dd>'; }
  function paintDiag(extra) {
    var box = $('#spaceDiag'), list = $('#spaceDiagList');
    if (!box || !list) return;
    var d = (window.CZ_AUTH && CZ_AUTH.diagnose) ? CZ_AUTH.diagnose() : null;
    if (!d) { box.hidden = true; return; }
    var rows = [
      ['Nhà cung cấp', d.provider + (d.configured ? ' (đã cấu hình)' : ' (chưa cấu hình)')],
      ['Project Supabase', d.supabaseUrl || '—'],
      ['Trạng thái phiên', { checking: 'đang kiểm tra', 'in': 'đã đăng nhập', out: 'chưa đăng nhập' }[d.state] || d.state],
      ['Tài khoản', d.uid ? (d.name + ' · ' + d.email) : '—'],
      ['Token đang dùng', d.tokenSource],
      ['Máy chủ xác thực', d.verify ? ('LỖI ' + d.verify.status + ' — ' + d.verify.error) : (d.tokenSource === 'worker' ? 'Worker đã xác nhận' : '—')]
    ];
    if (extra) rows.push(['Ghi chú', extra]);
    list.innerHTML = rows.map(function (r) { return diagLine(r[0], r[1]); }).join('');
    box.hidden = false;
  }
  function statusBlock(kind, text, actions, hint) {
    var host = $('#spaceStatus');
    host.innerHTML = '';
    host.setAttribute('data-kind', kind || '');
    var body = document.createElement('span');
    body.className = 'space-session-body';
    body.innerHTML = (kind === 'load' ? '<span class="spin" aria-hidden="true"></span>' : '') + esc(text) + (hint ? '<br><small>' + esc(hint) + '</small>' : '');
    host.appendChild(body);
    if (actions && actions.length) {
      var row = document.createElement('span');
      row.className = 'space-session-actions';
      actions.forEach(function (a) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'btn ghost sm'; b.textContent = a.label;
        b.onclick = a.onClick;
        row.appendChild(b);
      });
      body.appendChild(row);
    }
  }
  function clearStatus() { var host = $('#spaceStatus'); host.innerHTML = ''; host.removeAttribute('data-kind'); }
  async function loadAccount(force) {
    var u = user(), key = (u && u.uid) || '';
    if (!force && !loadFailed && key === identity) { heroFromAccount(); paintSession(); return; }
    identity = key; var ticket = ++epoch;
    refreshMembership();
    releaseAvatarSource(); space = null; selectedShelf = ''; avatar = ''; avatarOff = false;
    $('#shelfList').innerHTML = ''; $('#shelfContent').innerHTML = ''; dockBatchbar();
    $('#profileFields').disabled = true;
    $('#profileName').value = ''; $('#profileBio').value = ''; $('#avatarPreview').innerHTML = '';
    profileBase = null; profileSyncDirty(); paintProfilePreview();
    counts();
    if ($('#adjustAvatar')) $('#adjustAvatar').hidden = true;
    if ($('#useAccountAvatar')) $('#useAccountAvatar').hidden = true;
    setMessage($('#profileMessage'), '');
    guestLoginNote(!u);
    if ($('#shelfDialog') && $('#shelfDialog').open) $('#shelfDialog').close();
    closeEditor();
    paintSession(); cloud();
    if (!u) {
      hero({ name: 'My Space', bio: '', avatar: '', guest: authState() !== 'checking', checking: authState() === 'checking' }, true);
      if (authState() === 'checking') statusBlock('load', 'Đang kiểm tra phiên đăng nhập…');
      else clearStatus();
      paintDiag();
      return;
    }
    statusBlock('load', 'Đang mở không gian của bạn…');
    loadFailed = false;
    try {
      var data = await request('/api/me/space');
      if (ticket !== epoch) return;
      space = data;
      var shown = displayProfile();
      hero(shown, true);
      profileForm(shown);
      cloud(); localData();
      clearStatus();
      paintDiag();
      if (window.CZ_AUTH && CZ_AUTH.applyServerProfile) CZ_AUTH.applyServerProfile(Object.assign({}, space.profile, { avatarOff: shown.avatarOff }));
      await seedProfileIfNeeded();
    } catch (e) {
      if (ticket !== epoch) return;
      loadFailed = true;
      spaceError(e);
    }
  }
  /* Tài khoản mới tinh: hồ sơ máy chủ còn trống (version 0) nhưng tài khoản Google
     đã có tên/ảnh — ghi thẳng vào hồ sơ để hồ sơ công khai và máy khác thấy đúng
     danh tính, thay vì để "Bạn đọc". Chỉ chạy một lần cho mỗi tài khoản. */
  async function seedProfileIfNeeded() {
    var u = user();
    if (!u || !space || space.version !== 0 || seededFor === u.uid) return;
    var name = String(u.name || '').trim().slice(0, 40);
    var pic = String(u.picture || '').trim();
    var wantName = name || 'Bạn đọc';
    var wantPic = /^(data:image\/|https:\/\/)/i.test(pic) ? pic : '';
    if (!name && !wantPic) return;
    /* Worker 1.9.9 đã gieo sẵn đúng danh tính này lúc mở hồ sơ lần đầu thì khỏi
       ghi lại — giữ hồ sơ ở version 0 để tên/ảnh vẫn đi theo tài khoản, chứ không
       bị "đóng băng" thành hồ sơ người dùng đã tự lưu. */
    if (String((space.profile || {}).name || '') === wantName && String((space.profile || {}).avatar || '') === wantPic) { seededFor = u.uid; return; }
    seededFor = u.uid;
    try {
      await mutate({ profile: { name: wantName, bio: String(space.profile.bio || ''), avatar: wantPic, avatarOff: !wantPic && !!(space.profile.avatarOff) } });
      var shown = displayProfile();
      hero(shown, true); profileForm(shown); cloud();
    } catch (e) {
      /* Không ghi được thì thôi — giao diện vẫn đang hiện đúng tên/ảnh tài khoản. */
    }
  }
  function spaceError(e) {
    var msg = (e && e.message) || 'Không tải được dữ liệu.';
    var status = (e && e.status) || 0;
    var actions = [{ label: 'Thử lại', onClick: function () { loadAccount(true); } }];
    var hint = '';
    if (status === 401 || /đăng nhập|Phiên|phiên|token/i.test(msg)) {
      actions.push({ label: 'Kiểm tra lại phiên', onClick: async function () { statusBlock('load', 'Đang kiểm tra lại phiên đăng nhập…'); if (window.CZ_AUTH) await CZ_AUTH.refresh(); loadAccount(true); } });
      actions.push({ label: 'Đăng xuất & đăng nhập lại', onClick: async function () { if (!window.CZ_AUTH) return; try { await CZ_AUTH.logout(); } catch (x) {} CZ_AUTH.login(); } });
      hint = 'Phiên đăng nhập chưa được máy chủ hồ sơ chấp nhận.';
    } else if (e && e.offline) {
      hint = 'Mạng đang chập chờn, hoặc máy chủ hồ sơ bị chặn.';
    } else if (status === 503) {
      hint = 'Kho hồ sơ chưa được triển khai trên máy chủ — tủ trên thiết bị vẫn dùng bình thường.';
    } else if (status >= 500) {
      hint = 'Lỗi phía máy chủ, thử lại sau ít phút.';
    }
    statusBlock('err', msg, actions, hint);
    paintDiag(msg);
  }
  async function mutate(change) {
    if (!space || busy) throw Error('Vui lòng chờ dữ liệu hoặc thao tác trước hoàn tất.');
    var ticket = epoch; busy = true;
    try {
      var data;
      try {
        data = await request('/api/me/space', 'PUT', Object.assign({ version: space.version }, change));
      } catch (e) {
        if (e && e.status === 409) {
          /* Tab khác đã ghi trước — nạp lại rồi để người dùng bấm lưu lần nữa. */
          await loadAccount(true);
          throw Error('Dữ liệu vừa thay đổi ở tab khác nên lần lưu này chưa áp dụng. Bản nháp của bạn vẫn còn — bấm Lưu lần nữa.');
        }
        throw e;
      }
      if (ticket !== epoch) throw Error('Tài khoản đã thay đổi.');
      space = data; cloud(); return data;
    } finally { busy = false; }
  }
  /* ---- NGĂN KÉO tạo / đổi tên tủ (bản mẫu: mở rộng mượt ngay dưới tiêu đề,
     KHÔNG bật hộp thoại; quyền riêng tư đổi bằng pill, mô tả giữ nguyên dữ liệu) */
  function openEditor(mode) {
    if (!space) return;
    var shelf = shelfById(selectedShelf);
    editorMode = mode;
    $('#shelfEditorLabel').textContent = mode === 'rename' && shelf ? 'Đổi tên tủ “' + shelf.name + '”'
      : mode === 'import' ? 'Tên tủ cho danh sách đã lưu' : 'Tên tủ truyện mới';
    $('#shelfEditorSubmit').textContent = mode === 'rename' ? 'Lưu tên' : 'Tạo tủ';
    $('#shelfEditorName').value = mode === 'rename' && shelf ? shelf.name : (mode === 'import' ? 'Danh sách đã lưu' : '');
    var box = $('#shelfEditor');
    box.classList.add('is-open'); box.setAttribute('aria-hidden', 'false');
    setTimeout(function () { var i = $('#shelfEditorName'); i.focus(); if (mode === 'rename') i.select(); }, 60);
  }
  function closeEditor() {
    editorMode = '';
    var box = $('#shelfEditor');
    if (box) { box.classList.remove('is-open'); box.setAttribute('aria-hidden', 'true'); }
  }
  /* ---- HỘP "Thêm truyện vào tủ" kiểu danh mục: dựng DOM MỘT LẦN khi mở, lọc
     chỉ bật/tắt [hidden] nên tick chọn không bao giờ giật thanh cuộn ---------- */
  function catChipDefs() {
    var tally = {};
    CZ.lib().forEach(function (n) {
      if (n.slug.startsWith('private-')) return;
      var a = String(n.author || '').trim();
      if (a) tally[a] = (tally[a] || 0) + 1;
    });
    var top = Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; }).slice(0, 3);
    return [{ id: 'all', label: 'Tất cả' }].concat(top.map(function (a) { return { id: 'a:' + CZ.slugify(a), label: a }; }))
      .concat([{ id: 'short', label: 'Ngắn (≤ 15 ch.)' }]);
  }
  function paintCatChips() {
    $('#shelfPickerChips').innerHTML = catChipDefs().map(function (c) {
      var on = catFilter === c.id;
      return '<button type="button" class="shelf-chip' + (on ? ' on' : '') + '" data-cat-chip="' + esc(c.id) + '" aria-pressed="' + on + '">' + esc(c.label) + '</button>';
    }).join('');
  }
  function buildCatalog(shelf) {
    var saved = new Set(shelf.books);
    var avail = CZ.lib().filter(function (n) { return !n.slug.startsWith('private-') && !saved.has(n.slug); });
    $('#shelfPicker').innerHTML = avail.length ? avail.map(function (n) {
      return '<button type="button" class="shelf-cat-opt" role="checkbox" aria-checked="false" data-book="' + esc(n.slug) + '"' +
        ' data-s="' + esc(CZ.slugify(n.title + ' ' + (n.author || '') + ' ' + (n.couple || ''))) + '"' +
        ' data-a="' + esc(CZ.slugify(n.author || '')) + '" data-n="' + (Number(n.chapters) || 0) + '">' +
        shelfCover(n, 'shelf-cat-img') +
        '<span class="shelf-cat-info"><span class="shelf-cat-title">' + esc(n.title) + '</span>' +
        '<span class="shelf-cat-sub">' + esc(n.author || '') + (n.chapters ? ' · ' + CZ.num(n.chapters) + ' chương' : '') + '</span></span>' +
        '<span class="shelf-cat-check" aria-hidden="true">' + CZ.icon('check', 'i-s') + '</span></button>';
    }).join('') + '<p class="empty shelf-cat-empty" data-cat-nomatch hidden>Không tìm thấy truyện phù hợp.</p>'
      : '<p class="empty shelf-cat-empty">Tất cả truyện trong thư viện đã có trong tủ này.</p>';
  }
  function catVisible() {
    return [].slice.call($('#shelfPicker').querySelectorAll('[data-book]:not([hidden])'));
  }
  function filterCatalog() {
    var raw = $('#shelfSearch').value, q = CZ.slugify(raw);
    $('#shelfSearchClear').hidden = !raw;
    var visible = 0;
    $('#shelfPicker').querySelectorAll('[data-book]').forEach(function (b) {
      var ok = true;
      if (q && b.dataset.s.indexOf(q) < 0) ok = false;
      if (ok && catFilter.indexOf('a:') === 0 && b.dataset.a !== catFilter.slice(2)) ok = false;
      if (ok && catFilter === 'short' && Number(b.dataset.n) > 15) ok = false;
      b.hidden = !ok;
      if (ok) visible++;
    });
    $('#shelfPickerInfo').textContent = (q || catFilter !== 'all')
      ? CZ.num(visible) + ' kết quả phù hợp' : CZ.num(visible) + ' truyện có thể thêm';
    var nm = $('#shelfPicker [data-cat-nomatch]');
    if (nm) nm.hidden = visible > 0;
    syncSelectVisible();
  }
  function syncSelectVisible() {
    var btn = $('#selectVisible'), vis = catVisible();
    btn.hidden = !vis.length;
    var all = vis.length && vis.every(function (b) { return catPicks.has(b.dataset.book); });
    btn.textContent = all ? 'Bỏ chọn tất cả' : 'Chọn tất cả đang hiện';
  }
  function markCatOpt(slug) {
    var el = $('#shelfPicker').querySelector('[data-book="' + slug + '"]');
    if (!el) return;
    var on = catPicks.has(slug);
    el.classList.toggle('on', on);
    el.setAttribute('aria-checked', String(on));
  }
  function syncCatSel() {
    var n = catPicks.size;
    $('#selectedCount').textContent = n ? 'Đã chọn ' + CZ.num(n) + ' truyện' : 'Chưa chọn truyện nào';
    var btn = $('#saveShelf');
    btn.disabled = !n;
    btn.textContent = n ? 'Thêm ' + CZ.num(n) + ' truyện vào tủ' : 'Thêm vào tủ';
    var strip = $('#shelfSelStrip');
    strip.hidden = !n;
    strip.innerHTML = !n ? '' : [...catPicks].map(function (slug) {
      var b = CZ.findLib(slug);
      if (!b) return '';
      var t = String(b.title);
      if (t.length > 24) t = t.slice(0, 23) + '…';
      return '<span class="shelf-selchip"><span>' + esc(t) + '</span><button type="button" data-unpick="' + esc(slug) + '" aria-label="Bỏ chọn ' + esc(b.title) + '">×</button></span>';
    }).join('');
    syncSelectVisible();
  }
  function toggleCatPick(slug) {
    if (catPicks.has(slug)) catPicks.delete(slug); else catPicks.add(slug);
    markCatOpt(slug); syncCatSel();
  }
  function openCatalog(shelf) {
    if (!space || !shelf) return;
    catShelfId = shelf.id; catPicks = new Set(); catFilter = 'all';
    $('#shelfDialogSub').textContent = 'Đang thêm vào tủ “' + shelf.name + '”.';
    $('#shelfSearch').value = '';
    setMessage($('#shelfMessage'), '');
    paintCatChips(); buildCatalog(shelf); filterCatalog(); syncCatSel();
    $('#shelfDialog').showModal();
    setTimeout(function () { $('#shelfSearch').focus(); }, 60);
  }
  async function publicPage() {
    var id = new URLSearchParams(location.search).get('id');
    if (!/^[a-f0-9]{64}$/.test(id || '')) { statusBlock('err', 'Đường dẫn hồ sơ không hợp lệ.'); $('#publicShelves').innerHTML = ''; return; }
    statusBlock('load', 'Đang mở hồ sơ…');
    try {
      var data = await request('/api/profiles/' + id);
      hero(data.profile, false);
      document.title = (data.profile.name || 'Hồ sơ bạn đọc') + ' · ssochuz library';
      var pub = data.shelves || [], books = pub.reduce(function (a, s) { return a + s.books.length; }, 0);
      $('#publicShelves').innerHTML = pub.length
        ? '<p class="space-note space-public-summary">' + CZ.num(pub.length) + ' tủ công khai · ' + CZ.num(books) + ' truyện được giới thiệu</p>' +
          pub.map(function (s) {
            return '<section class="space-panel"><div class="sechead"><div><p class="section-eyebrow">TỦ CÔNG KHAI</p><h3>' + esc(s.name) + '</h3></div><span class="space-count small">' + CZ.num(s.books.length) + ' truyện</span></div>' +
              (s.description ? '<p class="space-bio">' + esc(s.description) + '</p>' : '') + bookGrid(s.books) + '</section>';
          }).join('')
        : '<p class="empty">Bạn đọc này chưa chia sẻ tủ truyện nào.</p>';
      clearStatus();
    } catch (e) { statusBlock('err', e.message, [{ label: 'Thử lại', onClick: publicPage }]); }
  }
  function bindProfile() {
    $('#removeAvatar').onclick = function () {
      releaseAvatarSource(); avatar = ''; avatarOff = true;
      $('#avatarFile').value = '';
      paintAvatar();
      setMessage($('#profileMessage'), 'Ảnh đại diện sẽ được bỏ khi bạn lưu hồ sơ.', '');
    };
    $('#useAccountAvatar').onclick = function () {
      var acc = (user() || {}).picture || '';
      if (!acc) return;
      releaseAvatarSource(); avatar = acc; avatarOff = false; avatarSource = acc;
      $('#avatarFile').value = '';
      paintAvatar();
      setMessage($('#profileMessage'), 'Đã chọn ảnh Google — bấm Lưu hồ sơ.', '');
    };
    $('#adjustAvatar').onclick = async function () {
      if (!avatarSource || !window.CZ_AUTH || !CZ_AUTH.cropAvatar) return;
      var button = this; button.disabled = true;
      try {
        var cropped = await CZ_AUTH.cropAvatar(avatarSource);
        if (cropped) {
          avatar = cropped; avatarSource = cropped; avatarOff = false;
          paintAvatar();
          setMessage($('#profileMessage'), 'Đã căn chỉnh — bấm Lưu hồ sơ.', '');
        }
      } catch (err) { setMessage($('#profileMessage'), err.message, 'err'); }
      finally { button.disabled = false; }
    };
    async function takeAvatarFile(file) {
      if (!file) return;
      avatarBusy = true;
      var ticket = epoch;
      try {
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw Error('Chỉ nhận ảnh PNG, JPEG hoặc WebP.');
        if (file.size > 8 * 1024 * 1024) throw Error('Ảnh lớn hơn 8 MB — chọn ảnh nhỏ hơn.');
        setMessage($('#profileMessage'), 'Đang mở hộp cắt ảnh…');
        releaseAvatarSource();
        avatarSource = URL.createObjectURL(file);
        /* mở hộp cắt NGAY khi tải ảnh lên — không bắt người dùng bấm thêm nút
           riêng. Huỷ hoặc đóng hộp cắt = KHÔNG đổi ảnh (trước đây vẫn tự cắt
           256px rồi áp ảnh mới — lỡ tay thoát ra là mất ảnh cũ, bệnh có thật). */
        var cropped = null;
        if (window.CZ_AUTH && CZ_AUTH.cropAvatar) {
          try { cropped = await CZ_AUTH.cropAvatar(avatarSource); } catch (e) { cropped = null; }
        }
        if (ticket !== epoch) return;
        /* blob: URL của lượt chọn này phải được thu hồi trước khi thay bằng data
           URL — gán đè sẽ để blob sống tới khi đóng tab (rò rỉ bộ nhớ). */
        releaseAvatarSource();
        if (!cropped) {
          avatarSource = avatar || '';
          paintAvatar();
          setMessage($('#profileMessage'), 'Đã đóng hộp cắt — ảnh đại diện giữ nguyên.', '');
          return;
        }
        avatar = cropped; avatarSource = cropped; avatarOff = false;
        paintAvatar();
        setMessage($('#profileMessage'), 'Đã cắt ảnh — bấm Lưu hồ sơ.', 'ok');
      } catch (err) {
        releaseAvatarSource();
        setMessage($('#profileMessage'), err.message || 'Không đọc được ảnh này.', 'err');
      } finally { avatarBusy = false; }
    }
    var uploadBtn = $('#uploadAvatar');
    if (uploadBtn) uploadBtn.onclick = function () { $('#avatarFile').click(); };
    $('#avatarFile').onchange = function () {
      var file = this.files && this.files[0];
      takeAvatarFile(file);
      this.value = '';
    };
    var box = $('#avatarEditor'), preview = $('#avatarPreview');
    if (preview) preview.onclick = function () { if (!$('#profileFields').disabled) $('#avatarFile').click(); };
    var avatarBtn = $('#avatarOpenBtn');
    if (avatarBtn) avatarBtn.onclick = function () { if (!$('#profileFields').disabled) $('#avatarFile').click(); };
    if (box) {
      ['dragenter', 'dragover'].forEach(function (ev) {
        box.addEventListener(ev, function (e) { e.preventDefault(); box.classList.add('dragging'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        box.addEventListener(ev, function (e) { e.preventDefault(); box.classList.remove('dragging'); });
      });
      box.addEventListener('drop', function (e) {
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (!$('#profileFields').disabled) takeAvatarFile(f);
      });
    }
    ['#profileName', '#profileBio'].forEach(function (sel) {
      var el = $(sel); if (el) el.addEventListener('input', function () { counts(); profileSyncDirty(); paintProfilePreview(); });
    });
    var resetBtn = $('#resetProfile');
    if (resetBtn) resetBtn.onclick = function () {
      if (!space) return;
      profileForm(displayProfile());
      setMessage($('#profileMessage'), 'Đã bỏ thay đổi — form trở về bản đã lưu.', '');
    };
    /* Dán ảnh trực tiếp (Ctrl+V) khi đang mở tab Hồ sơ — như mockup. */
    document.addEventListener('paste', function (e) {
      var panel = $('#space-edit-profile');
      if (!panel || panel.hidden || $('#profileFields').disabled) return;
      var tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;   /* đừng cướp dán chữ vào ô nhập */
      var items = (e.clipboardData && e.clipboardData.items) || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].kind === 'file' && /^image\//.test(items[i].type)) {
          e.preventDefault();
          takeAvatarFile(items[i].getAsFile());
          return;
        }
      }
    });
    /* Tab Chỉnh sửa | Xem công khai trên màn hẹp (mockup): chỉ đổi class,
       CSS quyết định cột nào hiện; màn rộng hai cột luôn cùng hiện. */
    document.querySelectorAll('[data-profile-pane]').forEach(function (b) {
      b.onclick = function () {
        var preview = b.dataset.profilePane === 'preview';
        var layout = $('#profileLayout');
        if (layout) layout.classList.toggle('show-preview', preview);
        document.querySelectorAll('[data-profile-pane]').forEach(function (x) {
          var on = x === b;
          x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on));
        });
      };
    });
    /* Ctrl/Cmd+S lưu nhanh khi đang ở tab Hồ sơ (như mockup). */
    document.addEventListener('keydown', function (e) {
      if (!(e.ctrlKey || e.metaKey) || String(e.key).toLowerCase() !== 's') return;
      var panel = $('#space-edit-profile');
      if (!panel || panel.hidden || $('#profileFields').disabled) return;
      e.preventDefault();
      var form = $('#profileForm');
      if (form.requestSubmit) form.requestSubmit(); else $('#saveProfile').click();
    });
    var pnEl = $('#profileName');
    if (pnEl) pnEl.addEventListener('input', function () { pnEl.removeAttribute('aria-invalid'); });
    $('#profileForm').onsubmit = async function (e) {
      e.preventDefault();
      var button = $('#saveProfile');
      var name = $('#profileName').value.trim();
      if (!name) {
        setMessage($('#profileMessage'), 'Tên hiển thị không được để trống.', 'err');
        /* 3.3.1 Error Identification: lỗi phải được gắn với Ô SINH RA LỖI, không
           chỉ hiện ở một chỗ khác trên trang. #profileMessage vốn đã là live region
           (role="status") nên câu lỗi ĐƯỢC ĐỌC LÊN, nhưng người dùng trình đọc màn
           hình khi quay lại ô nhập thì không nghe thấy gì về lỗi đó — aria-invalid
           đánh dấu ô, aria-describedby (khai trong my-space.html) nối ô với thông
           báo. Gõ lại là bỏ đánh dấu ngay, đừng để cờ sai dính mãi. */
        $('#profileName').setAttribute('aria-invalid', 'true');
        $('#profileName').focus();
        return;
      }
      $('#profileName').removeAttribute('aria-invalid');
      button.disabled = true; button.textContent = 'Đang lưu…';
      try {
        if (avatarBusy) throw Error('Vui lòng chờ xử lý ảnh xong.');
        await mutate({ profile: { name: name, bio: $('#profileBio').value, avatar: avatar, avatarOff: avatarOff && !avatar } });
        releaseAvatarSource(); avatarSource = space.profile.avatar;
        var shown = displayProfile();
        hero(shown, true); profileForm(shown);
        window.CZ_AUTH.applyServerProfile(Object.assign({}, space.profile, { avatarOff: space.profile.avatarOff }));
        setMessage($('#profileMessage'), CZ.toast ? '' : 'Đã lưu hồ sơ.', 'ok');
        if (CZ.toast) CZ.toast('Đã lưu hồ sơ.', 'ok');
      } catch (err) { setMessage($('#profileMessage'), err.message, 'err'); }
      finally { button.disabled = false; button.textContent = 'Lưu hồ sơ'; }
    };
  }
  function bindTabs() {
    document.querySelectorAll('[data-space-tab]').forEach(function (b) {
      b.onclick = function () { location.hash = b.dataset.spaceTab; };
      b.onkeydown = function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); moveTab(1); }
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); moveTab(-1); }
        else if (e.key === 'Home') { e.preventDefault(); location.hash = 'shelves'; document.querySelector('[data-space-tab]').focus(); }
        else if (e.key === 'End') { e.preventDefault(); var all = document.querySelectorAll('[data-space-tab]'); location.hash = all[all.length - 1].dataset.spaceTab; all[all.length - 1].focus(); }
      };
    });
  }
  async function init() {
    CZ.mountShell({ active: 'space' });
    /* BÁO ĐANG TẢI TRƯỚC KHI CHỜ (đợt 1.39). `await CZ.registry()` đứng TRƯỚC mọi
       lời gọi statusBlock(), nên trên mạng chậm cả hai trang im lặng suốt thời gian
       đó: đo bằng jsdom với fetch trễ 1,2s thì ở mốc 400ms live region #spaceStatus
       vẫn rỗng và không có spinner — đúng loại "chờ mà không nói" khiến người ta
       tưởng trang chết. statusBlock() đã có sẵn spinner nên chỉ việc gọi sớm;
       loadAccount() sẽ ghi đè bằng câu chính xác hơn ngay sau đó. */
    statusBlock('load', isPublic ? 'Đang mở hồ sơ…' : 'Đang mở không gian của bạn…');
    await CZ.registry();
    CZ._setLib();
    if (isPublic) { await publicPage(); CZ.reveal(); return; }
    localData(); tab(); bindTabs(); bindProfile();
    hero({ name: 'My Space', bio: '', avatar: '', guest: authState() !== 'checking', checking: authState() === 'checking' }, true);
    paintSession();
    window.addEventListener('hashchange', function () { tab(false); });
    window.addEventListener('storage', function () { localData(); });
    window.addEventListener('pageshow', function () { localData(); loadAccount(false); });
    if (window.CZ_AUTH && CZ_AUTH.onAuth) {
      CZ_AUTH.onAuth(function () {
        heroFromAccount(); paintSession(); guestLoginNote(!user());
        loadAccount(false);
      });
    }
    if (window.CZ_AUTH && CZ_AUTH.onReady) CZ_AUTH.onReady(function () { paintSession(); paintDiag(); loadAccount(false); });
    $('#spaceLogin').onclick = async function () {
      this.disabled = true;
      statusBlock('load', 'Đang mở trang đăng nhập…');
      try { await CZ_AUTH.login(); clearStatus(); }
      catch (e) { statusBlock('err', 'Chưa đăng nhập được. Vui lòng thử lại.', [{ label: 'Thử lại', onClick: function () { $('#spaceLogin').click(); } }]); }
      finally { this.disabled = false; paintSession(); }
    };
    var profileLogin = $('#profileLogin');
    if (profileLogin) profileLogin.onclick = async function () { profileLogin.disabled = true; try { await CZ_AUTH.login(); } catch (e) {} finally { profileLogin.disabled = false; } };
    var memberLogin = $('#memberLogin');
    if (memberLogin) memberLogin.onclick = async function () { memberLogin.disabled = true; try { await CZ_AUTH.login(); } catch (e) {} finally { memberLogin.disabled = false; } };
    /* Thanh toán xong ở modal VietQR (bất kỳ nơi mở): cập nhật ngay cả ba mặt
       hero / header / tab Hội viên, khỏi chờ tải lại trang. */
    document.addEventListener('cz:membership-updated', function (e) {
      applyMembership(e.detail || {});
      loadOrders(true);
    });
    var localShelfEl = $('#localShelf');
    if (localShelfEl) localShelfEl.onclick = function (e) {
      var b = e.target.closest('[data-remove-local]');
      if (b) { CZ.toggleShelf({ slug: b.dataset.removeLocal }); localData(); }
    };
    $('#spaceHistory').onclick = async function (e) {
      var b = e.target.closest('[data-forget]');
      if (!b) return;
      var n = CZ.findLib(b.dataset.forget);
      if (!n) return;
      if (!await CZ.confirm('Xoá tiến độ đọc của “' + n.title + '” trên thiết bị này?', 'Xoá tiến độ')) return;
      [n.slug, n.postId].filter(Boolean).forEach(function (k) {
        try { localStorage.removeItem('ssochuz-prog-' + k); localStorage.removeItem('ssochuz-when-' + k); } catch (err) {}
      });
      localData();
      if (CZ.toast) CZ.toast('Đã xoá tiến độ của bộ này.');
    };
    var hq = $('#histQ');
    if (hq) hq.oninput = function () { histFilter(); };
    $('#clearHistory').onclick = async function () {
      if (!await CZ.confirm('Xoá lịch sử và tiến độ đọc trên thiết bị này? Thống kê và tủ truyện vẫn giữ nguyên.', 'Xoá lịch sử')) return;
      CZ.lib().forEach(function (n) {
        [n.slug, n.postId].filter(Boolean).forEach(function (k) {
          try { localStorage.removeItem('ssochuz-prog-' + k); localStorage.removeItem('ssochuz-when-' + k); } catch (err) {}
        });
      });
      localData();
      if (CZ.toast) CZ.toast('Đã xoá lịch sử đọc trên máy này.');
    };
    var openNewBtn = $('#openNewShelf');
    if (openNewBtn) openNewBtn.onclick = function () { openEditor('create'); };
    var shelfLoginBtn = $('#shelfLogin');
    if (shelfLoginBtn) shelfLoginBtn.onclick = async function () { shelfLoginBtn.disabled = true; try { await CZ_AUTH.login(); } catch (e) {} finally { shelfLoginBtn.disabled = false; } };
    $('#importShelf').onclick = function () { openEditor('import'); };
    $('#shelfList').onclick = function (e) {
      var b = e.target.closest('[data-shelf]');
      if (!b || b.dataset.shelf === selectedShelf) return;
      selectedShelf = b.dataset.shelf;
      shelfUI.q = ''; shelfUI.status = 'all'; shelfUI.batch = false; shelfUI.picks.clear();
      cloud();
    };
    var onShelfAreaClick = async function (e) {
      if (e.target.closest('[data-new-shelf]')) { openEditor('create'); return; }
      var shelf = space && space.shelves.find(function (s) { return s.id === selectedShelf; });
      if (!shelf) return;
      /* chọn/bỏ chọn trong chế độ Chọn nhiều — đổi lớp tại chỗ, không vẽ lại
         danh sách để vị trí cuộn và focus đứng yên */
      var pk = e.target.closest('[data-pick]');
      if (pk) {
        var slug0 = pk.dataset.pick, now = !shelfUI.picks.has(slug0);
        if (now) shelfUI.picks.add(slug0); else shelfUI.picks.delete(slug0);
        pk.setAttribute('aria-checked', String(now));
        var mark = pk.querySelector('.shelf-check'); if (mark) mark.classList.toggle('on', now);
        var card = pk.closest('[data-card]'); if (card) card.classList.toggle('on', now);
        paintBatchBar();
        return;
      }
      var mvTo = e.target.closest('[data-move-to]');
      if (mvTo) {
        closeShelfPops();
        var slugs = mvTo.dataset.moveSlug ? [mvTo.dataset.moveSlug] : [...shelfUI.picks];
        if (!mvTo.dataset.moveSlug) { shelfUI.batch = false; shelfUI.picks.clear(); }
        await moveBooks(slugs, mvTo.dataset.moveTo);
        return;
      }
      var mv = e.target.closest('[data-move-book]');
      if (mv) {
        var popScope = mv.closest('.shelf-pop-wrap') || mv.closest('.shelf-gcard');
        var pop = popScope && popScope.querySelector('.shelf-pop'), was = pop && pop.hidden;
        closeShelfPops();
        if (pop) { pop.hidden = !was; placePop(pop); }
        return;
      }
      var menuBtn = e.target.closest('[data-shelf-menu]');
      if (menuBtn) {
        var menu = menuBtn.parentElement.querySelector('.shelf-pop'), opened = menu && menu.hidden;
        closeShelfPops();
        if (menu) { menu.hidden = !opened; menuBtn.setAttribute('aria-expanded', String(opened)); placePop(menu); }
        return;
      }
      if (e.target.closest('[data-batch-move]')) {
        var bPop = e.target.closest('.shelf-pop-wrap').querySelector('.shelf-pop'), bWas = bPop && bPop.hidden;
        if (!shelfUI.picks.size) { if (CZ.toast) CZ.toast('Hãy chọn ít nhất 1 truyện trước.'); return; }
        closeShelfPops();
        if (bPop) { bPop.hidden = !bWas; placePop(bPop); }
        return;
      }
      if (e.target.closest('[data-batch-on]')) { closeShelfPops(); shelfUI.batch = true; shelfUI.picks.clear(); paintShelfStories(); return; }
      if (e.target.closest('[data-batch-off]')) { shelfUI.batch = false; shelfUI.picks.clear(); paintShelfStories(); return; }
      if (e.target.closest('[data-batch-remove]')) {
        if (!shelfUI.picks.size) { if (CZ.toast) CZ.toast('Hãy chọn ít nhất 1 truyện trước.'); return; }
        var keep = shelf.books.filter(function (s) { return !shelfUI.picks.has(s); });
        var backup = shelf.books.slice(), n = shelfUI.picks.size, sid = shelf.id;
        shelfUI.batch = false; shelfUI.picks.clear();
        if (await shelfSave(shelf, { books: keep }) && CZ.toast) {
          CZ.toast('Đã bỏ ' + CZ.num(n) + ' truyện khỏi tủ', 'ok',
            { actionLabel: 'Hoàn tác', onAction: function () { undoBooks(sid, backup, 'Đã khôi phục ' + CZ.num(n) + ' truyện'); } });
        }
        return;
      }
      if (e.target.closest('[data-clear-q]')) {
        shelfUI.q = '';
        var inp0 = $('#shelfQ'), lb0 = e.target.closest('.shelf-search');
        if (inp0) { inp0.value = ''; inp0.focus(); }
        if (lb0) {
          var c0 = lb0.querySelector('[data-clear-q]'), k0 = lb0.querySelector('kbd');
          if (c0) c0.hidden = true;
          if (k0) k0.hidden = false;
        }
        paintShelfStories();
        return;
      }
      if (e.target.closest('[data-toggle-privacy]')) {
        var nextVis = shelf.visibility === 'public' ? 'private' : 'public';
        await shelfSave(shelf, { visibility: nextVis }, nextVis === 'public' ? 'Tủ đã chuyển sang Công khai.' : 'Tủ đã chuyển sang Riêng tư.');
        return;
      }
      if (e.target.closest('[data-share-shelf]')) {
        var url = location.origin + '/profile?id=' + space.id;
        if (CZ.copy && CZ.copy(url)) CZ.toast('Đã sao chép liên kết hồ sơ có tủ này', 'ok');
        else if (CZ.toast) CZ.toast(url, '');
        return;
      }
      if (e.target.closest('[data-reset-filter]')) { shelfUI.q = ''; shelfUI.status = 'all'; cloud(); return; }
      var st = e.target.closest('[data-status]');
      if (st) {
        shelfUI.status = st.dataset.status;
        $('#shelfContent').querySelectorAll('[data-status]').forEach(function (b) {
          var on = b.dataset.status === shelfUI.status;
          b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
        });
        paintShelfStories();
        return;
      }
      var vw = e.target.closest('[data-view]');
      if (vw) {
        shelfUI.mode = vw.dataset.view === 'grid' ? 'grid' : 'list';
        try { localStorage.setItem('ssochuz-shelf-view', shelfUI.mode); } catch (err) {}
        $('#shelfContent').querySelectorAll('[data-view]').forEach(function (b) { b.classList.toggle('on', b.dataset.view === shelfUI.mode); });
        paintShelfStories();
        return;
      }
      var rm = e.target.closest('[data-remove-book]');
      if (rm) {
        var book = CZ.findLib(rm.dataset.removeBook), bTitle = (book && book.title) || rm.dataset.removeBook;
        var card0 = rm.closest('[data-card]'); if (card0) card0.classList.add('is-leaving');
        var prev = shelf.books.slice(), sid0 = shelf.id;
        var books = shelf.books.filter(function (s) { return s !== rm.dataset.removeBook; });
        try {
          await mutate({ shelf: { id: shelf.id, name: shelf.name, description: shelf.description, visibility: shelf.visibility, books: books } });
          if (CZ.toast) CZ.toast('Đã bỏ “' + bTitle + '” khỏi tủ', 'ok',
            { actionLabel: 'Hoàn tác', onAction: function () { undoBooks(sid0, prev, 'Đã khôi phục “' + bTitle + '”'); } });
        } catch (err) { shelfErr(err); }
        return;
      }
      if (e.target.closest('[data-add-books]')) { closeShelfPops(); openCatalog(shelf); return; }
      if (e.target.closest('[data-rename-shelf]')) { closeShelfPops(); openEditor('rename'); return; }
      /* xoá tủ: bước 1 biến menu ⋯ thành hộp xác nhận (đúng bản mẫu),
         bước 2 Hủy đóng lại / Xóa tủ ghi máy chủ kèm toast Hoàn tác tái tạo tủ */
      if (e.target.closest('[data-delete-shelf]')) {
        var menu0 = $('#shelfContent .shelf-pop-menu');
        if (menu0) { menu0.innerHTML = delConfirmHtml(shelf); menu0.hidden = false; }
        return;
      }
      if (e.target.closest('[data-cancel-del]')) { cloud(); return; }
      if (e.target.closest('[data-confirm-del]')) {
        var snap = { name: shelf.name, description: shelf.description, visibility: shelf.visibility, books: shelf.books.slice() };
        try {
          await mutate({ deleteShelf: shelf.id });
          if (CZ.toast) CZ.toast('Đã xóa tủ “' + snap.name + '”', 'ok', {
            actionLabel: 'Hoàn tác',
            onAction: function () {
              mutate({ shelf: snap }).then(function () {
                var back = space.shelves.find(function (s2) { return s2.name === snap.name; });
                if (back) { selectedShelf = back.id; cloud(); }
                if (CZ.toast) CZ.toast('Đã khôi phục tủ “' + snap.name + '”', 'ok');
              }).catch(shelfErr);
            }
          });
        } catch (err) { shelfErr(err); }
      }
    };
    $('#shelfContent').onclick = onShelfAreaClick;
    /* Thanh "Chọn nhiều truyện" được dockBatchbar() chuyển ra <body> nên click
       không còn nổi bọt qua #shelfContent — chuyển tiếp từ cấp document. */
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('body > .shelf-batchbar')) onShelfAreaClick(e);
    });
    $('#shelfContent').addEventListener('input', function (e) {
      if (e.target && e.target.id === 'shelfQ') {
        shelfUI.q = e.target.value;
        /* phím tắt "/" nhường chỗ cho nút × khi đang gõ — đúng hành vi bản mẫu */
        var lb = e.target.closest('.shelf-search');
        if (lb) {
          var c = lb.querySelector('[data-clear-q]'), k = lb.querySelector('kbd');
          if (c) c.hidden = !shelfUI.q;
          if (k) k.hidden = !!shelfUI.q;
        }
        paintShelfStories();
      }
    });
    $('#shelfContent').addEventListener('change', function (e) {
      var sel = e.target.closest && e.target.closest('[data-sort]');
      if (sel) { shelfUI.sort = sel.value; paintShelfStories(); }
    });
    /* bấm ra ngoài / Esc: đóng menu nổi; Esc còn thoát chế độ Chọn nhiều;
       phím “/” nhảy vào ô tìm trong tủ khi đang ở tab Tủ truyện */
    document.addEventListener('click', function (e) {
      /* đợt F5b: ở thẻ lưới nút ⇄ đứng ngoài .shelf-pop-wrap (menu là con của
         thẻ) — đừng coi cú bấm vào nút/menu là "bấm ra ngoài" rồi đóng oan */
      if (!e.target.closest('.shelf-pop-wrap, .shelf-pop, [data-move-book]')) closeShelfPops();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeShelfPops();
        if (editorMode) { closeEditor(); return; }
        if (shelfUI.batch) { shelfUI.batch = false; shelfUI.picks.clear(); paintShelfStories(); }
        return;
      }
      if (e.key === '/' && !$('#space-shelves').hidden) {
        var tag = (document.activeElement || {}).tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        var q = $('#shelfQ');
        if (q) { e.preventDefault(); q.focus(); }
      }
    });
    window.addEventListener('resize', function () { positionShelfInk(); });
    $('#closeShelf').onclick = function () { $('#shelfDialog').close(); };
    /* Nút "Hủy" ở chân hộp: cùng một hành động với dấu ✕, cho người quen nút chữ. */
    if ($('#cancelShelf')) $('#cancelShelf').onclick = function () { $('#shelfDialog').close(); };
    $('#shelfSearch').oninput = filterCatalog;
    $('#shelfSearchClear').onclick = function () { $('#shelfSearch').value = ''; filterCatalog(); $('#shelfSearch').focus(); };
    $('#shelfPickerChips').onclick = function (e) {
      var c = e.target.closest('[data-cat-chip]');
      if (c) { catFilter = c.dataset.catChip; paintCatChips(); filterCatalog(); }
    };
    $('#shelfPicker').onclick = function (e) {
      var b = e.target.closest('[data-book]');
      if (b) toggleCatPick(b.dataset.book);
    };
    $('#shelfSelStrip').onclick = function (e) {
      var u = e.target.closest('[data-unpick]');
      if (u) toggleCatPick(u.dataset.unpick);
    };
    $('#selectVisible').onclick = function () {
      var vis = catVisible();
      if (!vis.length) return;
      var all = vis.every(function (b) { return catPicks.has(b.dataset.book); });
      vis.forEach(function (b) {
        if (all) catPicks.delete(b.dataset.book); else catPicks.add(b.dataset.book);
        markCatOpt(b.dataset.book);
      });
      syncCatSel();
    };
    $('#shelfForm').onsubmit = async function (e) {
      e.preventDefault();
      var shelf = shelfById(catShelfId), button = $('#saveShelf');
      if (!shelf || !catPicks.size) return;
      button.disabled = true; button.textContent = 'Đang lưu…';
      try {
        var picked = [...catPicks].filter(function (s) { return shelf.books.indexOf(s) < 0; });
        /* truyện mới lên ĐẦU tủ như bản mẫu */
        var books = picked.concat(shelf.books);
        if (books.length > 200) throw Error('Mỗi tủ chứa tối đa 200 truyện.');
        await mutate({ shelf: { id: shelf.id, name: shelf.name, description: shelf.description, visibility: shelf.visibility, books: books } });
        catPicks = new Set();
        $('#shelfDialog').close();
        if (CZ.toast) CZ.toast('Đã thêm ' + CZ.num(picked.length) + ' truyện vào “' + shelf.name + '”', 'ok');
      } catch (err) { setMessage($('#shelfMessage'), err.message, 'err'); }
      finally { syncCatSel(); }
    };
    $('#shelfEditorCancel').onclick = closeEditor;
    $('#shelfEditorForm').onsubmit = async function (e) {
      e.preventDefault();
      if (!editorMode || !space) return;
      var name = $('#shelfEditorName').value.trim().slice(0, 60);
      if (!name) { $('#shelfEditorName').focus(); return; }
      var button = $('#shelfEditorSubmit'), renaming = editorMode === 'rename';
      button.disabled = true;
      try {
        if (renaming) {
          var shelf = shelfById(selectedShelf);
          if (shelf) {
            await mutate({ shelf: { id: shelf.id, name: name, description: shelf.description, visibility: shelf.visibility, books: shelf.books } });
            closeEditor();
            if (CZ.toast) CZ.toast('Đã đổi tên thành “' + name + '”', 'ok');
          }
        } else {
          var books = editorMode === 'import' ? CZ.shelfIds().filter(function (s) { return !s.startsWith('private-'); }).slice(0, 200) : [];
          var before = space.shelves.map(function (s) { return s.id; });
          await mutate({ shelf: { name: name, description: '', visibility: 'private', books: books } });
          selectedShelf = (space.shelves.find(function (s) { return !before.includes(s.id); }) || {}).id || selectedShelf;
          cloud(); closeEditor();
          if (CZ.toast) CZ.toast('Đã tạo tủ “' + name + '”', 'ok');
        }
      } catch (err) { shelfErr(err); }
      finally { button.disabled = false; }
    };
    loadAccount(true);
    CZ.reveal();
  }
  init().catch(function (e) { spaceError(e); });
})();

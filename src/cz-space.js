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
  var space = null, selectedShelf = '', editingShelf = '', selected = new Set(), avatar = '', avatarSource = '', avatarOff = false;
  var epoch = 0, identity, busy = false, avatarBusy = false, loadFailed = false, seededFor = '', pickerLimit = 40;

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
  var ADJUST_HINT = 'Bấm “Di chuyển & cắt ảnh” nếu muốn căn lại khung.';

  function renderMembershipDashboard(status, panel) {
    if (!panel) return;
    var active = !!(status && status.active), until = Number(status && status.until) || 0;
    var days = active && until > Date.now() ? Math.max(0, Math.ceil((until - Date.now()) / 86400000)) : 0;
    var date = until ? new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(until)) : '—';
    var profile = displayProfile(), name = profile.name || 'My Space';
    var avatarHtml = profile.avatar ? '<img src="' + esc(profile.avatar) + '" alt="">' : '<span aria-hidden="true">' + esc(String(name).charAt(0).toUpperCase()) + '</span>';
    panel.innerHTML = '<div class="space-member-dashboard"><article class="space-member-status-card ' + (active ? 'is-active' : 'is-free') + '"><p class="section-eyebrow">' + (active ? 'HỘI VIÊN SSOCHUZ' : 'GÓI ĐỌC TRUYỆN') + '</p><h3>' + (active ? 'Hội viên đang hoạt động' : 'Chưa có gói Hội viên') + '</h3>' +
      (active ? '<div class="space-member-expiry"><strong>Còn ' + days + ' ngày</strong><span>Đến ' + date + '</span></div><div class="space-member-progress"><i style="width:' + Math.max(4, Math.min(100, Math.round(days / 30 * 100))) + '%"></i></div>' : '<p>Mở khóa toàn bộ chương VIP và ngoại truyện bằng gói đọc truyện Hội viên.</p><div class="space-member-plan-row"><span>1 tháng <b>10.000đ</b></span><span>3 tháng <b>28.000đ</b></span><span>6 tháng <b>55.000đ</b></span></div>') +
      '<ul><li>Đọc trọn chương VIP và ngoại truyện</li><li>' + (active ? 'Gia hạn cộng dồn vào hạn hiện tại' : 'Chọn gói 1, 3 hoặc 6 tháng') + '</li><li>Không tự động gia hạn</li></ul><button class="btn pri space-member-open" type="button">' + (active ? 'Tiếp tục gia hạn' : 'Tiếp tục mua') + '</button></article>' +
      '<div class="space-member-side-stack"><article class="space-member-badge-card"><p class="section-eyebrow">HỒ SƠ CÔNG KHAI</p><h3>Huy hiệu VIP</h3><p>' + (active ? 'Huy hiệu VIP hiển thị cạnh tên khi bạn đang là Hội viên.' : 'Huy hiệu xuất hiện cạnh tên sau khi gói Hội viên được kích hoạt.') + '</p><div class="space-member-preview"><span class="space-member-preview-avatar">' + avatarHtml + '</span><strong>' + esc(name) + '</strong>' + (active ? '<span class="space-member-vip">✦ VIP</span>' : '') + '</div><a class="btn ghost" href="#edit-profile">Hồ sơ của tôi →</a></article><article class="space-member-history-card"><div class="space-member-history-head"><h3>Lịch sử thanh toán</h3><span>Giao dịch gần đây</span></div><div id="membershipOrders" role="status" aria-live="polite">Đang tải giao dịch…</div></article></div></div>';
    panel.querySelector('.space-member-open')?.addEventListener('click', function () { import('/membership-ui.js').then(function (m) { return m.open(); }).catch(function () { if (CZ.toast) CZ.toast('Không mở được thanh toán.'); }); });
    var token = window.CZ_AUTH && CZ_AUTH.token ? CZ_AUTH.token() : '';
    var orders = panel.querySelector('#membershipOrders');
    if (orders && token && CZ.API) fetch(CZ.API + '/api/membership/orders',{headers:{authorization:'Bearer '+token},cache:'no-store'}).then(function(r){if(!r.ok)throw Error();return r.json()}).then(function(data){var rows=Array.isArray(data.orders)?data.orders.slice(0,4):[];orders.innerHTML=rows.length?rows.map(function(o){var label=o.status==='paid'?'Đã thanh toán':o.status==='pending'?'Chờ thanh toán':o.status==='expired'?'Hết hạn':'Đã huỷ';return '<div class="space-member-order"><span><b>Giao dịch · '+esc(o.referenceCode||o.transferContent||'Hội viên')+'</b><small>'+esc(label)+'</small></span><strong>'+Number(o.amount||0).toLocaleString('vi-VN')+'đ</strong></div>'}).join(''):'<p class="space-member-orders-empty">Chưa có giao dịch thanh toán.</p>'}).catch(function(){orders.textContent='Chưa thể tải lịch sử giao dịch.'});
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
       Giữ đúng khung này trong HTML tĩnh để trang chưa nạp JS vẫn thẳng hàng. */
    host.innerHTML = '<div class="space-hero-portrait">' +
      '<span class="space-hero-ring" aria-hidden="true"></span>' +
      '<div class="space-avatar space-hero-avatar">' + portrait(p) + '</div>' +
      '</div>' +
      '<div class="space-intro">' +
      '<div class="space-hero-label"><span class="space-live-dot" aria-hidden="true"></span>' +
      '<p class="space-kicker">' + (owner ? 'Hồ sơ của bạn' : 'SSOCHUZ / HỒ SƠ BẠN ĐỌC') + '</p></div>' +
      '<div class="space-hero-name-line"><h1>' + esc(name) + '</h1><span class="space-member-badge" hidden aria-label="VIP đang hoạt động">✦ VIP</span></div><p class="space-bio">' + esc(bio) + '</p><div id="spaceHeroStatus" class="space-hero-status-line">' + (owner && !user() ? (authState() === 'checking' ? 'Đang kiểm tra phiên đăng nhập…' : 'Đăng nhập để đồng bộ hồ sơ và tủ truyện') : '') + '</div>' +
      '</div>' +
      (owner ? (user() ? '<div class="space-hero-side"><a class="btn ghost" href="#edit-profile">Chỉnh sửa hồ sơ</a><button class="btn pri space-hero-member-cta" type="button">Tiếp tục mua</button></div>' : '<div class="space-hero-side"><button class="btn pri space-hero-login" type="button">Đăng nhập</button></div>') : '');
    var heroLogin=host.querySelector('.space-hero-login');if(heroLogin)heroLogin.onclick=function(){var login=$('#spaceLogin');if(login&&login.onclick)login.onclick();};
    var memberCta=host.querySelector('.space-hero-member-cta');if(memberCta)memberCta.onclick=function(){import('/membership-ui.js').then(function(m){return m.open()}).catch(function(){if(CZ.toast)CZ.toast('Không mở được thanh toán.')})};
    if(owner&&user()){
      if(!document.querySelector('#czMembershipCss')){var cssLink=document.createElement('link');cssLink.id='czMembershipCss';cssLink.rel='stylesheet';cssLink.href='/membership-ui.css?v=20261223-space-dashboard-r1';document.head.appendChild(cssLink)}
      var syncMembershipBadge=function(active){host.classList.toggle('has-membership',!!active);var heroBadge=host.querySelector('.space-member-badge');if(heroBadge)heroBadge.hidden=!active;var heroCta=host.querySelector('.space-hero-member-cta');if(heroCta)heroCta.textContent=active?'Tiếp tục gia hạn':'Tiếp tục mua';var auth=document.querySelector('#czAuthBtn');if(auth){auth.classList.toggle('cz-member-vip',!!active);var badge=auth.querySelector('.cz-vip-label');if(active&&!badge){badge=document.createElement('small');badge.className='cz-vip-label';badge.textContent='Hội viên';badge.setAttribute('aria-label','Hội viên đang hoạt động');badge.title='Hội viên đang hoạt động';auth.appendChild(badge)}else if(!active&&badge)badge.remove()}};
      var panel=$('#membershipDashboard');if(!panel){panel=document.createElement('div');panel.id='membershipDashboard';host.appendChild(panel)}panel.textContent='Đang kiểm tra trạng thái Hội viên…';if(!host.dataset.memberEvent){host.dataset.memberEvent='1';document.addEventListener('cz:membership-updated',function(e){var v=e.detail||{};syncMembershipBadge(!!v.active);renderMembershipDashboard(v,panel);var status=host.querySelector('#spaceHeroStatus');if(status)status.textContent=v.active&&v.until?'Hội viên đang hoạt động · Còn '+Math.max(0,Math.ceil((Number(v.until)-Date.now())/86400000))+' ngày (đến '+new Date(Number(v.until)).toLocaleDateString('vi-VN')+')':'Tài khoản thường'})}
      var t=window.CZ_AUTH&&CZ_AUTH.token?CZ_AUTH.token():'';
      if(t&&CZ.API)fetch(CZ.API+'/api/membership/status',{headers:{authorization:'Bearer '+t},cache:'no-store'}).then(function(r){return r.json()}).then(function(v){var d=v.until?new Date(v.until):null,left=d?Math.max(0,Math.ceil((d-Date.now())/86400000)):0;syncMembershipBadge(!!v.active);renderMembershipDashboard(v,panel);var status=host.querySelector('#spaceHeroStatus');if(status)status.textContent=v.active&&d?'Hội viên đang hoạt động · Còn '+left+' ngày (đến '+d.toLocaleDateString('vi-VN')+')':'Tài khoản thường';if(user()&&user().admin){var admin=document.createElement('form');admin.className='space-membership-admin';admin.innerHTML='<b>Cấp Hội viên thủ công</b><input name="uid" required placeholder="UID người dùng" aria-label="UID người dùng"><select name="days" aria-label="Thời hạn Hội viên"><option value="30">30 ngày</option><option value="90">90 ngày</option><option value="180">180 ngày</option></select><button type="submit">Cấp Hội viên</button><output aria-live="polite"></output>';admin.onsubmit=function(e){e.preventDefault();var out=admin.querySelector('output');fetch(CZ.API+'/api/membership/admin/grant',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+t},body:JSON.stringify({uid:admin.elements.uid.value.trim(),durationDays:Number(admin.elements.days.value)})}).then(async function(r){var x=await r.json();if(!r.ok)throw Error(x.error||'Không cấp được');out.textContent='Đã cấp tới '+new Date(x.until).toLocaleDateString('vi-VN')}).catch(function(err){out.textContent=err.message})};if(!host.querySelector('.space-membership-admin'))host.appendChild(admin)}}).catch(function(){panel.textContent='Không tải được trạng thái Hội viên.'});
    }
    if (owner) host.hidden = false;
  }
  function heroFromAccount() {
    var u = user();
    var d = displayProfile();
    hero({ name: u ? d.name : 'My Space', bio: space ? d.bio : '', avatar: u ? d.avatar : '', checking: authState() === 'checking', guest: !u }, true);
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
        ? 'Danh sách lưu trên trình duyệt này — không nằm trong tủ đã đồng bộ theo tài khoản.'
        : 'Đã lưu trên trình duyệt này · đăng nhập để đồng bộ giữa các thiết bị.';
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
    $('#spaceHistory').innerHTML = history.map(function (n) {
      var ch = CZ.progress(n), total = Number(n.chapters) || 0;
      var pct = total ? Math.min(100, Math.round(ch / total * 100)) : 0;
      var done = total > 0 && ch >= total;
      var cover = n.thumb || n.slide || '';
      return '<div class="space-history-row' + (done ? ' is-done' : '') + '">' +
        '<a class="space-history-cover' + (cover ? '' : ' noimg') + '" href="' + esc(CZ.readURL(n.slug, ch)) + '" aria-hidden="true" tabindex="-1">' +
          (cover ? '<img src="' + esc(cover) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : esc(String(n.title || '?').charAt(0).toUpperCase())) + '</a>' +
        '<div class="space-history-main"><b>' + esc(n.title) + '</b>' +
          '<small>Chương ' + CZ.num(ch) + (total ? ' / ' + CZ.num(total) : '') + (CZ.lastReadAt(n) ? ' · ' + timeVN(CZ.lastReadAt(n)) : '') + (done ? ' · đã hết' : '') + '</small>' +
          '<span class="space-history-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span></div>' +
        '<div class="space-history-tail"><a class="go" href="' + esc(CZ.readURL(n.slug, ch)) + '">Đọc tiếp →</a>' +
          '<button class="btn ghost sm" type="button" data-forget="' + esc(n.slug) + '" title="Xoá tiến độ truyện này" aria-label="Xoá tiến độ đọc truyện ' + esc(n.title) + '">Xoá</button></div>' +
      '</div>';
    }).join('') || '<p class="empty">Những truyện bạn đã đọc sẽ xuất hiện tại đây. <a href="/">Chọn một bộ để bắt đầu →</a></p>';
    histFilter();   /* ô tìm đang gõ gì thì áp lại sau khi vẽ lại danh sách */

    var continueHost = $('#spaceContinue');
    if (continueHost) {
      var activeRead = history.find(function (n) { return !n.chapters || CZ.progress(n) < Number(n.chapters); }) || history[0];
      if (activeRead) {
        var currentChapter = CZ.progress(activeRead), totalChapters = Number(activeRead.chapters) || 0;
        var progressPct = totalChapters ? Math.min(100, Math.round(currentChapter / totalChapters * 100)) : 0;
        var finished = totalChapters > 0 && currentChapter >= totalChapters;
        var readHref = CZ.readURL(activeRead.slug, currentChapter);
        var coverSrc = activeRead.thumb || activeRead.slide || '';
        continueHost.innerHTML = '<article class="space-continue-card"><a class="space-continue-cover' + (coverSrc ? '' : ' no-cover') + '" href="' + esc(readHref) + '" tabindex="-1" aria-hidden="true">' + (coverSrc ? '<img src="' + esc(coverSrc) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : esc(String(activeRead.title || '?').charAt(0).toUpperCase())) + '</a><div class="space-continue-copy"><span class="space-continue-eyebrow">' + (finished ? 'VỪA ĐỌC XONG' : 'ĐANG ĐỌC') + '</span><h3>' + esc(activeRead.title) + '</h3><p>Chương ' + CZ.num(currentChapter) + (totalChapters ? ' / ' + CZ.num(totalChapters) : '') + (CZ.lastReadAt(activeRead) ? ' · ' + timeVN(CZ.lastReadAt(activeRead)) : '') + '</p><div class="space-continue-bar" role="progressbar" aria-label="Tiến độ ' + esc(activeRead.title) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + progressPct + '"><i style="width:' + progressPct + '%"></i></div></div><a class="space-continue-action" href="' + esc(readHref) + '">' + (finished ? 'Đọc lại' : 'Đọc tiếp') + '<span aria-hidden="true">→</span></a></article>';
      } else {
        continueHost.innerHTML = '<div class="space-continue-empty"><span aria-hidden="true">✦</span><div><b>Chưa có chương đang đọc</b><small>Mở một truyện bất kỳ, tiến độ của bạn sẽ xuất hiện tại đây.</small></div><a href="/">Khám phá truyện <span aria-hidden="true">→</span></a></div>';
      }
    }

    var s = CZ.myReadSummary(), max = Math.max(1, ...s.week.map(function (d) { return d.n; }));
    var overviewStats = $('#spaceOverviewStats');
    if (overviewStats) overviewStats.innerHTML = [[s.total, 'Chương đã đọc'], [s.streak, 'Ngày liên tiếp'], [history.length, 'Truyện đã mở']].map(function (item) {
      return '<div><strong>' + CZ.num(item[0]) + '</strong><span>' + item[1] + '</span></div>';
    }).join('');
    var tiles = [[s.total, 'Chương đã đọc'], [s.today, 'Chương hôm nay'], [s.streak, 'Ngày liên tiếp'], [history.length, 'Truyện đã mở']];
    $('#myStats').innerHTML = '<div id="myStatsPanel" class="space-stat-grid">' + tiles.map(function (p) {
      return '<div><strong>' + CZ.num(p[0]) + '</strong><span>' + p[1] + '</span></div>';
    }).join('') + '</div><div class="space-week" role="img" aria-label="Số chương đã đọc 7 ngày qua">' + s.week.map(function (d) {
      return '<div><b>' + d.n + '</b><i style="height:' + Math.max(3, 100 * d.n / max) + 'px"></i><small>' + d.k.slice(6) + '/' + d.k.slice(4, 6) + '</small></div>';
    }).join('') + '</div>' +
      (s.total ? '' : '<p class="empty">Chưa có số liệu — mở một chương và đọc tới cuối để bắt đầu đếm.</p>');
  }
  function tab(focusPanel) {
    var key = location.hash.slice(1), keys = ['shelves', 'history', 'stats', 'membership', 'edit-profile'];
    if (!keys.includes(key)) key = 'shelves';
    keys.forEach(function (k) {
      var panel = $('#space-' + k), active = k === key;
      panel.hidden = !active;
      panel.classList.toggle('space-view-active', active);
      if (active) {
        panel.classList.remove('space-view-enter');
        void panel.offsetWidth;
        panel.classList.add('space-view-enter');
      }
    });
    document.querySelectorAll('[data-space-tab]').forEach(function (b) {
      var active = b.dataset.spaceTab === key;
      b.classList.toggle('on', active);
      b.classList.toggle('is-active', active);
      b.removeAttribute('aria-pressed');
      b.setAttribute('aria-selected', String(active));
      b.tabIndex = active ? 0 : -1;
    });
    if (key === 'membership' && !user() && !document.body.classList.contains('space-demo-guest')) {
      var guestMember = $('#membershipDashboard');
      if (guestMember) {
        if (authState() === 'checking') guestMember.textContent = 'Đang kiểm tra phiên đăng nhập…';
        else {
          guestMember.innerHTML = '<article class="space-member-login"><div><p class="section-eyebrow">GÓI ĐỌC TRUYỆN</p><h3>Đăng nhập để xem Hội viên</h3><p>Xem hạn dùng, lịch sử thanh toán và quản lý gói đọc truyện sau khi đăng nhập.</p></div><div class="space-member-login-actions"><button class="btn pri" type="button">Đăng nhập</button></div></article>';
          guestMember.querySelector('button').onclick = function () { var login = $('#spaceLogin'); if (login && login.onclick) login.onclick(); };
        }
      }
    }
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
      shelfCount.innerHTML = space
        ? '<strong>' + CZ.num(space.shelves.length) + '</strong><span>tủ · ' + CZ.num(books) + ' truyện</span>'
        : '<strong>—</strong><span>tủ của bạn</span>';
    }
    if (!space) return;
    $('#shelfList').innerHTML = space.shelves.map(function (s, i) {
      return '<button class="space-shelf' + (s.id === selectedShelf ? ' on' : '') + '" data-shelf="' + esc(s.id) + '" aria-pressed="' + (s.id === selectedShelf) + '" style="--space-delay:' + (i * 45) + 'ms" type="button"><span class="space-shelf-icon">' + CZ.icon(s.visibility === 'public' ? 'users' : 'lock', 'i-s') + '</span><b>' + esc(s.name) + '</b><small>' + CZ.num(s.books.length) + ' truyện · ' + (s.visibility === 'public' ? 'Công khai' : 'Riêng tư') + '</small><span class="space-shelf-arrow" aria-hidden="true">↗</span></button>';
    }).join('') || '<p class="empty">Tạo tủ đầu tiên — dành cho truyện muốn đọc, truyện yêu thích, hoặc một couple riêng.</p>';
    var shelf = space.shelves.find(function (s) { return s.id === selectedShelf; });
    if (!shelf && space.shelves.length) { selectedShelf = space.shelves[0].id; return cloud(); }
    $('#shelfContent').innerHTML = shelf
      ? '<div class="space-panel shelf-detail-panel"><div class="sechead"><div><p class="section-eyebrow">ĐANG XEM</p><h3>' + esc(shelf.name) + '</h3></div><div class="space-toolbar"><button class="btn ghost sm" type="button" data-edit-shelf>Sửa tủ</button><button class="btn ghost sm" type="button" data-delete-shelf>Xoá tủ</button></div></div>' +
        (shelf.description ? '<p class="space-bio">' + esc(shelf.description) + '</p>' : '') +
        '<div class="shelf-detail-meta"><span>' + CZ.num(shelf.books.length) + ' truyện</span><span>' + (shelf.visibility === 'public' ? 'Công khai trên hồ sơ' : 'Chỉ mình bạn thấy') + '</span>' + (shelf.updatedAt ? '<span>Cập nhật ' + esc(timeVN(new Date(shelf.updatedAt).getTime())) + '</span>' : '') + '</div>' +
        (shelf.books.length ? bookGrid(shelf.books, true) : '<div class="shelf-detail-empty"><p>Tủ này còn trống.</p><button class="btn pri sm" type="button" data-edit-shelf>Thêm truyện</button></div>') +
        '</div>'
      : '<div class="space-panel shelf-empty-panel"><span class="space-empty-mark" aria-hidden="true">✦</span><h3>Chọn một tủ để bắt đầu</h3><p class="space-note">Tạo một tủ nhỏ cho những câu chuyện bạn đang để mắt tới.</p></div>';
  }
  function paintProfilePreview() {
    var nameInput = $('#profileName'), bioInput = $('#profileBio');
    var name = nameInput && nameInput.value.trim() || 'My Space';
    var avatarHost = $('#profilePublicAvatar'), nameHost = $('#profilePublicName'), bioHost = $('#profilePublicBio');
    if (nameHost) nameHost.textContent = name;
    if (bioHost) bioHost.textContent = bioInput && bioInput.value.trim() || 'Chưa có lời giới thiệu.';
    if (avatarHost) avatarHost.innerHTML = portrait({ avatar: avatar, name: name });
  }
  function paintAvatar() {
    $('#avatarPreview').innerHTML = portrait({ avatar: avatar, name: $('#profileName').value });
    paintProfilePreview();
    var adjust = $('#adjustAvatar');
    if (adjust) adjust.hidden = !avatarSource || !(window.CZ_AUTH && CZ_AUTH.cropAvatar);
    var google = $('#useAccountAvatar');
    if (google) {
      var acc = (user() || {}).picture || '';
      google.hidden = !acc || isOwnPicture(avatar);
    }
  }
  function counts() {
    var n = $('#profileName'), b = $('#profileBio'), nc = $('#profileNameCount'), bc = $('#profileBioCount');
    if (nc && n) { nc.textContent = n.value.length + '/40'; nc.classList.toggle('over', n.value.length >= 40); }
    if (bc && b) { bc.textContent = b.value.length + '/500'; bc.classList.toggle('over', b.value.length >= 500); }
    paintProfilePreview();
  }
  function profileForm(profile) {
    profile = profile || displayProfile();
    $('#profileName').value = profile.name === 'My Space' ? '' : profile.name;
    $('#profileBio').value = profile.bio || '';
    releaseAvatarSource();
    avatar = picture(profile) || '';
    avatarOff = !!profile.avatarOff && !avatar;
    $('#profileFields').disabled = false;
    paintAvatar(); counts();
    $('#myPublicLink').hidden = false; $('#myPublicLink').href = '/profile?id=' + space.id;
    var copy = $('#copyProfileLink'); if (copy) copy.hidden = false;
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
  function renderGuestDemo() {
    var demoName = 'Rin', demoBio = 'Gom những câu chuyện yêu thích về một nơi.';
    hero({ name: demoName, bio: demoBio, avatar: '', guest: true }, true);
    var badge = $('#spaceHero .space-member-badge'); if (badge) badge.hidden = false;
    var guest = $('#spaceGuest'); if (guest) guest.hidden = false;
    var shelfNotice = $('#shelfGuestNotice'); if (shelfNotice) shelfNotice.hidden = true;
    var cloud = $('#cloudShelves'); if (cloud) cloud.hidden = true;
    var demoShelves = $('#guestDemoShelves');
    if (demoShelves) {
      demoShelves.hidden = false;
      demoShelves.innerHTML = '<div class="space-demo-shelf-workspace"><div class="space-shelf-list"><button class="space-shelf on" type="button"><b>Yêu thích</b><small>12 truyện · mẫu</small></button><button class="space-shelf" type="button"><b>Đang đọc</b><small>04 truyện · mẫu</small></button><button class="space-shelf" type="button"><b>Muốn đọc</b><small>08 truyện · mẫu</small></button></div><div class="space-panel shelf-detail-panel"><div class="sechead"><div><p class="section-eyebrow">TỦ MẪU · CÔNG KHAI</p><h3>Yêu thích</h3></div><span class="space-count">12 truyện</span></div><p class="space-bio">Những câu chuyện muốn giữ lại và đọc thêm lần nữa.</p><div class="space-demo-books"><article><span class="demo-cover rose">月</span><div><b>Trăng qua hiên vắng</b><small>Ngôn tình · Hoàn thành</small></div><em>Đang đọc</em></article><article><span class="demo-cover blue">花</span><div><b>Mùa hoa cũ</b><small>Đô thị · 48 chương</small></div><em>Muốn đọc</em></article><article><span class="demo-cover gold">星</span><div><b>Dưới trời sao xa</b><small>Viễn tưởng · 32 chương</small></div><em>Yêu thích</em></article></div></div></div>';
    }
    var shelfList = $('#shelfList'), shelfContent = $('#shelfContent'), shelfCount = $('#spaceShelfCount');
    if (shelfList) shelfList.innerHTML = ''; if (shelfContent) shelfContent.innerHTML = '';
    if (shelfCount) shelfCount.innerHTML = '<strong>03</strong><span>tủ mẫu</span>';
    var cont = $('#spaceContinue'); if (cont) cont.innerHTML = '<article class="space-demo-continue"><span class="demo-cover rose">月</span><div><small>ĐỌC TIẾP · CHƯƠNG 18</small><b>Trăng qua hiên vắng</b><span>Cập nhật gần đây · 68% chương</span></div><span class="space-demo-progress"><i></i></span></article>';
    var overview = $('#spaceOverviewStats'); if (overview) overview.innerHTML = '<div><b>24</b><span>Truyện đã lưu</span></div><div><b>86</b><span>Chương đã đọc</span></div><div><b>12</b><span>Ngày hoạt động</span></div>';
    var demoHistory = $('#guestDemoHistory');
    if (demoHistory) { demoHistory.hidden = false; demoHistory.innerHTML = '<div class="space-demo-history-list"><article class="space-history-row"><span class="demo-cover rose">月</span><div class="space-history-main"><b>Trăng qua hiên vắng</b><small>Chương 18 · Đọc hôm nay</small><div class="space-history-bar"><i style="width:68%"></i></div></div><span class="space-history-tail"><span class="go">Tiếp tục →</span></span></article><article class="space-history-row"><span class="demo-cover blue">花</span><div class="space-history-main"><b>Mùa hoa cũ</b><small>Chương 12 · Hôm qua</small><div class="space-history-bar"><i style="width:42%"></i></div></div><span class="space-history-tail"><span class="go">Đọc tiếp →</span></span></article><article class="space-history-row"><span class="demo-cover gold">星</span><div class="space-history-main"><b>Dưới trời sao xa</b><small>Chương 7 · 3 ngày trước</small><div class="space-history-bar"><i style="width:25%"></i></div></div><span class="space-history-tail"><span class="go">Đọc tiếp →</span></span></article></div>'; }
    var realHistory = $('#spaceHistory'); if (realHistory) { realHistory.innerHTML = ''; realHistory.hidden = true; }
    var demoStats = $('#guestDemoStats');
    if (demoStats) { demoStats.hidden = false; demoStats.innerHTML = '<div class="space-stat-grid"><div><strong>86</strong><span>Chương đã đọc</span></div><div><strong>24</strong><span>Truyện đã đọc</span></div><div><strong>12</strong><span>Ngày hoạt động</span></div><div><strong>6</strong><span>Ngày liên tiếp</span></div></div><div class="space-demo-chart"><b>Hoạt động 7 ngày qua</b><div><i style="height:34%"></i><i style="height:62%"></i><i style="height:46%"></i><i style="height:82%"></i><i style="height:55%"></i><i style="height:95%"></i><i style="height:70%"></i></div><small>T2　 T3　 T4　 T5　 T6　 T7　 CN</small></div>'; }
    var realStats = $('#myStats'); if (realStats) { realStats.innerHTML = ''; realStats.hidden = true; }
    var member = $('#membershipDashboard');
    if (member) member.innerHTML = '<div class="space-member-demo"><article class="space-member-status-card is-active"><p class="section-eyebrow">HỘI VIÊN SSOCHUZ · DỮ LIỆU MẪU</p><h3>Hội viên đang hoạt động</h3><div class="space-member-expiry"><strong>Còn 28 ngày</strong><span>Đến 20/01/2027</span></div><div class="space-member-progress"><i style="width:74%"></i></div><ul><li>Đọc trọn chương VIP và ngoại truyện</li><li>Gia hạn cộng dồn vào hạn hiện tại</li><li>Không tự động gia hạn</li></ul><button class="btn pri" type="button" id="demoLoginMember">Đăng nhập để xem gói thật</button></article><article class="space-member-badge-card"><p class="section-eyebrow">HỒ SƠ CÔNG KHAI</p><h3>Huy hiệu VIP</h3><p>Mẫu xem trước huy hiệu bên cạnh tên hồ sơ.</p><div class="space-member-preview"><span class="space-member-preview-avatar">R</span><strong>Rin</strong><span class="space-member-vip">✦ VIP</span></div></article></div>';
    var note = $('#profileGuestNote');
    if (note) { note.hidden = false; note.querySelector('h3').textContent = 'Đang xem hồ sơ mẫu'; note.querySelector('p').textContent = 'Thông tin bên dưới chỉ để xem giao diện. Đăng nhập để chỉnh sửa hồ sơ thật.'; }
    var fields = $('#profileFields'); if (fields) fields.disabled = true;
    var previewName = $('#profilePublicName'), previewBio = $('#profilePublicBio'), previewAvatar = $('#profilePublicAvatar');
    if (previewName) previewName.textContent = demoName;
    if (previewBio) previewBio.textContent = demoBio;
    if (previewAvatar) previewAvatar.innerHTML = portrait({ name: demoName });
    var login = $('#demoLoginMember'); if (login) login.onclick = function () { var b = $('#spaceLogin'); if (b) b.click(); };
    document.body.classList.add('space-demo-guest');
  }
  async function loadAccount(force) {
    var u = user(), key = (u && u.uid) || '';
    if (u) { document.body.classList.remove('space-demo-guest'); ['guestDemoShelves','guestDemoHistory','guestDemoStats'].forEach(function(id){var n=$('#'+id);if(n)n.hidden=true}); var h=$('#spaceHistory'), st=$('#myStats'), c=$('#cloudShelves');if(h)h.hidden=false;if(st)st.hidden=false;if(c)c.hidden=false; }
    if (!force && !loadFailed && key === identity) {
      if (!u && authState() !== 'checking' && !document.body.classList.contains('space-demo-guest')) renderGuestDemo();
      else heroFromAccount();
      paintSession(); return;
    }
    identity = key; var ticket = ++epoch;
    releaseAvatarSource(); space = null; selectedShelf = ''; avatar = ''; avatarOff = false;
    $('#shelfList').innerHTML = ''; $('#shelfContent').innerHTML = '';
    $('#profileFields').disabled = true;
    $('#profileName').value = ''; $('#profileBio').value = ''; $('#avatarPreview').innerHTML = '';
    counts();
    if ($('#adjustAvatar')) $('#adjustAvatar').hidden = true;
    if ($('#useAccountAvatar')) $('#useAccountAvatar').hidden = true;
    $('#myPublicLink').hidden = true;
    if ($('#copyProfileLink')) $('#copyProfileLink').hidden = true;
    setMessage($('#profileMessage'), '');
    guestLoginNote(!u);
    if ($('#shelfDialog') && $('#shelfDialog').open) $('#shelfDialog').close();
    paintSession(); cloud();
    if (!u) {
      hero({ name: 'My Space', bio: '', avatar: '', guest: authState() !== 'checking', checking: authState() === 'checking' }, true);
      if (authState() !== 'checking') renderGuestDemo();
      var memberGuest = $('#membershipDashboard');
      if (memberGuest && authState() === 'checking') memberGuest.textContent = 'Đang kiểm tra phiên đăng nhập…';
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
  /* Đếm số truyện đã chọn, hiện cạnh nhãn "Thêm truyện vào tủ" theo đúng kiểu
     bộ đếm 0/2000 của khung bình luận (không còn ngoặc đơn "(3/200)"). */
  function pickedCount() {
    var el = $('#selectedCount');
    if (el) el.textContent = selected.size + '/200';
  }
  function picker() {
    var q = CZ.slugify($('#shelfSearch').value);
    var all = CZ.lib().filter(function (n) { return !n.slug.startsWith('private-') && (!q || CZ.slugify(n.title + ' ' + n.author + ' ' + n.couple).includes(q)); });
    var shown = all.slice(0, pickerLimit);
    $('#shelfPicker').innerHTML = shown.map(function (n) {
      return '<label><input type="checkbox" data-book="' + esc(n.slug) + '"' + (selected.has(n.slug) ? ' checked' : '') + '><span>' + esc(n.title) + '<small>' + esc(n.author || '') + '</small></span></label>';
    }).join('') || '<p class="empty">Không tìm thấy truyện nào khớp “' + esc($('#shelfSearch').value) + '”.</p>';
    var info = $('#shelfPickerInfo');
    if (info) {
      info.innerHTML = all.length > shown.length
        ? esc(shown.length + '/' + all.length + ' truyện') + ' <button class="btn ghost sm" type="button" data-picker-more>Hiện thêm</button>'
        : esc(all.length + ' truyện khớp');
    }
    pickedCount();
  }
  function editShelf(shelf, importLocal) {
    if (!space) return;
    editingShelf = shelf ? shelf.id : '';
    selected = new Set(shelf ? shelf.books : importLocal ? CZ.shelfIds().filter(function (s) { return !s.startsWith('private-'); }) : []);
    $('#shelfFormTitle').textContent = shelf ? 'Chỉnh sửa tủ' : (importLocal ? 'Nhập danh sách đã lưu' : 'Tạo tủ truyện');
    $('#shelfName').value = shelf ? shelf.name : (importLocal ? 'Danh sách đã lưu' : '');
    $('#shelfDescription').value = shelf ? shelf.description : '';
    $('#shelfVisibility').value = shelf ? shelf.visibility : 'private';
    $('#shelfSearch').value = ''; pickerLimit = 40;
    setMessage($('#shelfMessage'), '');
    picker(); $('#shelfDialog').showModal(); $('#shelfName').focus();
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
      setMessage($('#profileMessage'), 'Đã chọn lại ảnh Google. Bấm Lưu hồ sơ để cập nhật.', '');
    };
    $('#adjustAvatar').onclick = async function () {
      if (!avatarSource || !window.CZ_AUTH || !CZ_AUTH.cropAvatar) return;
      var button = this; button.disabled = true;
      try {
        var cropped = await CZ_AUTH.cropAvatar(avatarSource);
        if (cropped) {
          avatar = cropped; avatarSource = cropped; avatarOff = false;
          paintAvatar();
          setMessage($('#profileMessage'), 'Đã căn chỉnh ảnh. Bấm Lưu hồ sơ để cập nhật.', '');
        }
      } catch (err) { setMessage($('#profileMessage'), err.message, 'err'); }
      finally { button.disabled = false; }
    };
    /* cắt tự động 256px khi người dùng bỏ qua hộp thoại cắt (bấm Huỷ) */
    async function autoCrop256(file) {
      var image = await createImageBitmap(file);
      var canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      var size = Math.min(image.width, image.height);
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 256, 256);
      ctx.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 256, 256);
      try { image.close(); } catch (e) {}
      return canvas.toDataURL('image/jpeg', 0.85);
    }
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
        /* mở hộp cắt NGAY khi tải ảnh lên — không bắt người dùng bấm thêm
           nút riêng. Bỏ qua (Huỷ) thì tự cắt vuông 256px ở giữa. */
        var cropped = null;
        if (window.CZ_AUTH && CZ_AUTH.cropAvatar) {
          try { cropped = await CZ_AUTH.cropAvatar(avatarSource); } catch (e) { cropped = null; }
        }
        if (ticket !== epoch) return;
        /* blob: URL của lượt chọn này phải được thu hồi trước khi thay bằng data
           URL — trước đây gán đè nên mỗi lần chọn ảnh để lại một blob sống tới
           khi đóng tab (rò rỉ bộ nhớ). */
        if (cropped) {
          releaseAvatarSource();
          avatar = cropped; avatarSource = cropped; avatarOff = false;
        } else {
          avatar = await autoCrop256(file);
          releaseAvatarSource();
          avatarSource = avatar;          /* vẫn “Căn chỉnh” lại được như trước */
          avatarOff = false;
        }
        paintAvatar();
        setMessage($('#profileMessage'),
          cropped ? 'Đã cắt ảnh. Bấm Lưu hồ sơ để cập nhật.' : 'Ảnh đã sẵn sàng (cắt tự động). ' + ADJUST_HINT, 'ok');
      } catch (err) {
        releaseAvatarSource();
        setMessage($('#profileMessage'), err.message || 'Không đọc được ảnh này.', 'err');
      } finally { avatarBusy = false; }
    }
    $('#avatarFile').onchange = function () {
      var file = this.files && this.files[0];
      takeAvatarFile(file);
      this.value = '';
    };
    var box = $('#avatarEditor'), preview = $('#avatarPreview');
    if (preview) preview.onclick = function () { if (!$('#profileFields').disabled) $('#avatarFile').click(); };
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
      var el = $(sel); if (el) el.addEventListener('input', counts);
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
        setMessage($('#profileMessage'), 'Đã lưu hồ sơ — tên và ảnh này dùng chung cho bình luận và hồ sơ công khai.', 'ok');
        if (CZ.toast) CZ.toast('Đã lưu hồ sơ.', 'ok');
      } catch (err) { setMessage($('#profileMessage'), err.message, 'err'); }
      finally { button.disabled = false; button.textContent = 'Lưu hồ sơ'; }
    };
    $('#copyProfileLink').onclick = function () {
      if (!space) return;
      var url = location.origin + '/profile?id=' + space.id;
      if (CZ.copy && CZ.copy(url)) CZ.toast('Đã sao chép liên kết hồ sơ', 'ok');
      else if (CZ.toast) CZ.toast(url, '');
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
    $('#newShelf').onclick = function () { editShelf(); };
    var openNewBtn = $('#openNewShelf');
    if (openNewBtn) openNewBtn.onclick = function () { editShelf(); };
    var shelfLoginBtn = $('#shelfLogin');
    if (shelfLoginBtn) shelfLoginBtn.onclick = async function () { shelfLoginBtn.disabled = true; try { await CZ_AUTH.login(); } catch (e) {} finally { shelfLoginBtn.disabled = false; } };
    $('#importShelf').onclick = function () { editShelf(null, true); };
    $('#shelfList').onclick = function (e) {
      var b = e.target.closest('[data-shelf]');
      if (b) { selectedShelf = b.dataset.shelf; cloud(); }
    };
    $('#shelfContent').onclick = async function (e) {
      var shelf = space && space.shelves.find(function (s) { return s.id === selectedShelf; });
      if (!shelf) return;
      var rm = e.target.closest('[data-remove-book]');
      if (rm) {
        var book = CZ.findLib(rm.dataset.removeBook);
        var books = shelf.books.filter(function (s) { return s !== rm.dataset.removeBook; });
        try {
          await mutate({ shelf: { id: shelf.id, name: shelf.name, description: shelf.description, visibility: shelf.visibility, books: books } });
          if (CZ.toast) CZ.toast('Đã bỏ “' + ((book && book.title) || rm.dataset.removeBook) + '” khỏi tủ');
        } catch (err) { statusBlock('err', err.message, [{ label: 'Tải lại dữ liệu', onClick: function () { loadAccount(true); } }]); }
        return;
      }
      if (e.target.closest('[data-edit-shelf]')) editShelf(shelf);
      if (e.target.closest('[data-delete-shelf]') && await CZ.confirm('Xoá tủ “' + shelf.name + '”? Truyện gốc không bị xoá.', 'Xoá tủ')) {
        try {
          await mutate({ deleteShelf: shelf.id });
          if (CZ.toast) CZ.toast('Đã xoá tủ “' + shelf.name + '”');
        } catch (err) { statusBlock('err', err.message, [{ label: 'Tải lại dữ liệu', onClick: function () { loadAccount(true); } }]); }
      }
    };
    $('#closeShelf').onclick = function () { $('#shelfDialog').close(); };
    /* Nút "Huỷ" ở chân hộp: cùng một hành động với dấu ✕, cho người quen nút chữ. */
    if ($('#cancelShelf')) $('#cancelShelf').onclick = function () { $('#shelfDialog').close(); };
    $('#shelfSearch').oninput = function () { pickerLimit = 40; picker(); };
    $('#shelfPicker').onchange = function (e) {
      var b = e.target.closest('[data-book]');
      if (!b) return;
      if (b.checked) selected.add(b.dataset.book); else selected.delete(b.dataset.book);
      pickedCount();
    };
    $('#shelfPickerInfo').onclick = function (e) {
      if (e.target.closest('[data-picker-more]')) { pickerLimit += 40; picker(); }
    };
    $('#shelfForm').onsubmit = async function (e) {
      e.preventDefault();
      var button = $('#saveShelf');
      var name = $('#shelfName').value.trim();
      if (!name) { setMessage($('#shelfMessage'), 'Tên tủ không được để trống.', 'err'); $('#shelfName').focus(); return; }
      button.disabled = true; button.textContent = 'Đang lưu…';
      try {
        if (selected.size > 200) throw Error('Mỗi tủ chứa tối đa 200 truyện.');
        var before = space.shelves.map(function (s) { return s.id; });
        await mutate({ shelf: { id: editingShelf || undefined, name: name, description: $('#shelfDescription').value, visibility: $('#shelfVisibility').value, books: [...selected] } });
        if (!editingShelf) selectedShelf = (space.shelves.find(function (s) { return !before.includes(s.id); }) || {}).id;
        cloud();
        $('#shelfDialog').close();
        if (CZ.toast) CZ.toast(editingShelf ? 'Đã cập nhật tủ' : 'Đã tạo tủ mới', 'ok');
      } catch (err) { setMessage($('#shelfMessage'), err.message, 'err'); }
      finally { button.disabled = false; button.textContent = 'Lưu tủ truyện'; }
    };
    loadAccount(true);
    CZ.reveal();
  }
  init().catch(function (e) { spaceError(e); });
})();

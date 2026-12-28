/* Khu Admin "Quản trị Hội viên" — TÁCH KHỎI cz-space.js vì trần 65 kB
   (tools/bundle_budget.mjs: "khối tính năng mới tiếp theo phải tách tệp riêng").
   Chỉ admin mới tải tệp này: cz-space.js import() khi thẻ admin hiện ra, kèm
   ?v= để hết kẹt cache sau deploy (cùng kiểu membership-ui.js).
   Bản 26/12/2026 (đợt 3) — chủ trang: "đang thụ động, không chỉnh lại được
   nếu cấp nhầm ngày; muốn bù ngày thủ công cho bạn đọc bị lỗi". Bàn điều
   khiển của NGƯỜI ĐANG CHỌN giờ có hai chế độ:
     · CỘNG NGÀY — chip 30/90/180/365 + ô số ngày tự do (1–3650, dùng luôn để
       bù ngày lỗi); cộng dồn từ hạn hiện có, hiện "hạn mới dự kiến";
     · CHỈNH HẠN · THU HỒI — ô chọn NGÀY HẾT HẠN CHÍNH XÁC (lùi cũng được —
       đường sửa khi cấp nhầm) qua /api/membership/admin/adjust, và nút
       Thu hồi gói xác nhận 2 bước (hết hạn ngay lập tức).
   Trên đầu bàn có dòng trạng thái hiện tại: "VIP đến … · còn N ngày".
   Bản 28/12/2026: danh bạ nay PHÂN TRANG — mặc định 12 người mới nhất như
   trước, nút "Xem thêm" gọi ?offset= để duyệt hết (trước đây kẹt 12 người
   đầu, xem sót mọi người cũ). Tổng hiển thị cạnh ô tìm.
   mount(slot, ctx): slot = <section data-admin-slot> do cz-space dựng sẵn;
   ctx = { api: gốc Worker, token(): Bearer hiện tại, date(ms): dd/mm/yyyy }. */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function avaHtml(u) {
  const pic = String((u && u.picture) || '').trim();
  if (/^https:\/\//.test(pic)) return '<img src="' + esc(pic) + '" alt="" loading="lazy" referrerpolicy="no-referrer">';
  const ch = String((u && (u.name || u.email)) || '?').trim().charAt(0).toUpperCase();
  return esc(ch || '?');
}
/* yyyy-mm-dd (giờ máy admin) cho <input type=date> */
function dateInputValue(ms) {
  const d = new Date(Number(ms) || Date.now());
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
/* hết hạn = CUỐI ngày đã chọn (23:59:59 giờ máy admin) — chọn "hôm nay" vẫn
   còn hiệu lực tới nửa đêm thay vì chết ngay lúc bấm */
function dateInputToMs(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return NaN;
  return new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59).getTime();
}

function formHtml() {
  return '<form data-admin-grant>' +
    '<div class="space-admin-toolbar">' +
    '<div class="space-admin-search"><label class="fl" for="memberAdminQ">Tìm bạn đọc</label>' +
    '<input class="inp" id="memberAdminQ" name="q" autocomplete="off" placeholder="Gõ tên hoặc email…" aria-describedby="memberAdminHint"></div>' +
    '<button type="button" class="btn ghost sm space-admin-reload" data-admin-reload>Tải lại</button>' +
    '</div>' +
    '<p class="sm muted" id="memberAdminHint">Danh bạ tự ghi khi bạn đọc đăng nhập — để trống là thấy người mới hoạt động gần đây. <span data-admin-total></span></p>' +
    '<div class="space-admin-people" data-admin-people aria-live="polite"></div>' +
    '<input type="hidden" name="uid">' +
    '<div class="space-admin-grantbar" data-admin-grantbar hidden>' +
    '<div class="space-admin-picked"><span class="space-admin-ava" data-picked-ava aria-hidden="true"></span>' +
    '<span class="space-admin-picked-copy"><small>Đang thao tác với</small><b data-picked-name></b><small data-picked-email></small></span>' +
    '<span class="space-admin-person-vip" data-picked-status></span></div>' +
    '<div class="space-admin-modes" role="tablist" aria-label="Chế độ thao tác">' +
    '<button type="button" class="space-admin-mode on" data-admin-mode="add" aria-selected="true">Cộng ngày</button>' +
    '<button type="button" class="space-admin-mode" data-admin-mode="fix" aria-selected="false">Chỉnh hạn · Thu hồi</button>' +
    '</div>' +
    '<div class="space-admin-pane" data-admin-pane="add">' +
    '<div class="space-admin-controls">' +
    '<div class="space-admin-quick">' + [30, 90, 180, 365].map((d) => '<button type="button" class="space-chip" data-admin-days="' + d + '">' + d + ' ngày</button>').join('') + '</div>' +
    '<label class="space-admin-days-label" for="memberAdminDays">Số ngày<input class="inp" id="memberAdminDays" name="days" type="number" min="1" max="3650" value="30" required></label>' +
    '<span class="sm muted space-admin-until" data-admin-until aria-live="polite"></span>' +
    '<button class="btn pri sm" type="submit" disabled>Cộng ngày</button>' +
    '</div>' +
    '<p class="sm muted space-admin-panenote">Cộng dồn từ hạn hiện có — dùng cho gói tặng lẫn <b>bù ngày</b> khi bạn đọc gặp lỗi (gõ số ngày tuỳ ý).</p>' +
    '</div>' +
    '<div class="space-admin-pane" data-admin-pane="fix" hidden>' +
    '<div class="space-admin-controls">' +
    '<label class="space-admin-days-label" for="memberAdminFixDate">Hết hạn đúng ngày<input class="inp space-admin-fixdate" id="memberAdminFixDate" type="date" data-admin-fixdate></label>' +
    '<button type="button" class="btn pri sm" data-admin-setuntil>Đặt đúng hạn này</button>' +
    '<button type="button" class="btn sm space-admin-revoke" data-admin-revoke>Thu hồi gói</button>' +
    '</div>' +
    '<p class="sm muted space-admin-panenote">Đặt lại <b>chính xác</b> ngày hết hạn (lùi ngày cũng được — đường sửa khi cấp nhầm). Thu hồi = hết hạn ngay lập tức, cần bấm hai lần.</p>' +
    '</div>' +
    '</div>' +
    '<div class="space-admin-row">' +
    '<button type="button" class="space-admin-manual" data-admin-manual>Nhập UID/email thủ công</button>' +
    '</div>' +
    '<div class="space-admin-manualbox" hidden><label class="fl" for="memberAdminUid">UID hoặc email</label><input class="inp" id="memberAdminUid" name="manualId" autocomplete="off" placeholder="UID hoặc email bạn đọc"></div>' +
    '<output aria-live="polite"></output>' +
    '</form>';
}

export function mount(slot, ctx) {
  var body = slot.querySelector('.space-admin-body') || slot;
  body.innerHTML = formHtml();
  var adminForm = body.querySelector('[data-admin-grant]');
  var out = adminForm.querySelector('output');
  var box = adminForm.querySelector('[data-admin-people]');
  var submit = adminForm.querySelector('button[type="submit"]');
  var manualBox = adminForm.querySelector('.space-admin-manualbox');
  var grantBar = adminForm.querySelector('[data-admin-grantbar]');
  var totalEl = adminForm.querySelector('[data-admin-total]');
  var untilEl = adminForm.querySelector('[data-admin-until]');
  var fixDate = adminForm.querySelector('[data-admin-fixdate]');
  var revokeBtn = adminForm.querySelector('[data-admin-revoke]');
  var picked = null;      /* {uid, name, email, picture, vip, until} đang chọn */
  var reqSeq = 0, debounceTimer = null, revokeArmTimer = null;
  var accumulated = [], currentQ = '', pageSize = 12, lastTotal = 0;
  function memberName(u) { return String(u.name || '').trim() || String(u.email || '').trim() || u.uid; }
  function days() { return Math.max(1, parseInt(adminForm.elements.days.value, 10) || 30); }
  function target() { return picked ? picked.uid : (manualBox && !manualBox.hidden ? String(adminForm.elements.manualId.value || '').trim() : ''); }
  function targetLabel() { return picked ? memberName(picked) : target(); }
  function daysLeft(until) { return Math.max(0, Math.ceil((Number(until) - Date.now()) / 86400000)); }
  /* hạn mới dự kiến — sổ cái CỘNG DỒN: còn hạn thì cộng tiếp từ hạn cũ */
  function paintUntil() {
    if (!untilEl) return;
    if (!picked && (!manualBox || manualBox.hidden)) { untilEl.textContent = ''; return; }
    var base = picked && Number(picked.until) > Date.now() ? Number(picked.until) : Date.now();
    untilEl.textContent = 'Hạn mới dự kiến: ' + ctx.date(base + days() * 86400000);
  }
  function disarmRevoke() {
    clearTimeout(revokeArmTimer);
    if (revokeBtn) { revokeBtn.classList.remove('arm'); revokeBtn.textContent = 'Thu hồi gói'; }
  }
  function paintBar() {
    var manualOpen = manualBox && !manualBox.hidden;
    if (grantBar) grantBar.hidden = !picked && !manualOpen;
    var ava = adminForm.querySelector('[data-picked-ava]');
    var nameEl = adminForm.querySelector('[data-picked-name]');
    var mailEl = adminForm.querySelector('[data-picked-email]');
    var statusEl = adminForm.querySelector('[data-picked-status]');
    if (picked) {
      if (ava) ava.innerHTML = avaHtml(picked);
      if (nameEl) nameEl.textContent = memberName(picked);
      if (mailEl) mailEl.textContent = picked.email || picked.uid;
      if (statusEl) {
        var vip = picked.vip && Number(picked.until) > Date.now();
        statusEl.textContent = vip ? 'VIP đến ' + ctx.date(picked.until) + ' · còn ' + daysLeft(picked.until) + ' ngày' : 'Chưa có gói';
        statusEl.classList.toggle('is-on', !!vip);
      }
      if (fixDate) fixDate.value = dateInputValue(Number(picked.until) > Date.now() ? picked.until : Date.now());
    } else {
      if (ava) ava.innerHTML = '@';
      if (nameEl) nameEl.textContent = 'Nhập UID/email thủ công';
      if (mailEl) mailEl.textContent = 'điền ô bên dưới rồi thao tác như thường';
      if (statusEl) { statusEl.textContent = 'không rõ hạn hiện tại'; statusEl.classList.remove('is-on'); }
      if (fixDate && !fixDate.value) fixDate.value = dateInputValue(Date.now());
    }
    disarmRevoke();
    paintUntil();
  }
  function setPicked(u) {
    picked = u || null;
    adminForm.elements.uid.value = picked ? picked.uid : '';
    if (submit) submit.disabled = !picked && !(manualBox && !manualBox.hidden);
    box.querySelectorAll('.space-admin-person').forEach(function (row) {
      row.classList.toggle('on', !!picked && row.dataset.pickUid === picked.uid);
      row.setAttribute('aria-pressed', !!picked && row.dataset.pickUid === picked.uid ? 'true' : 'false');
    });
    paintBar();
  }
  function paintPeople(users, note, total) {
    if (totalEl) totalEl.textContent = total ? 'Đang có ' + total + ' người trong danh bạ.' : '';
    if (note !== undefined) { box.innerHTML = '<p class="sm muted space-admin-note">' + esc(note) + '</p>'; return; }
    if (!users.length) { box.innerHTML = '<p class="sm muted space-admin-note">Không thấy ai khớp — thử email, hoặc dùng “Nhập UID/email thủ công”.</p>'; return; }
    box.innerHTML = users.map(function (u) {
      var vip = u.vip ? 'VIP đến ' + ctx.date(u.until) : 'Chưa có gói';
      return '<button type="button" class="space-admin-person" data-pick-uid="' + esc(u.uid) + '" aria-pressed="false">' +
        '<span class="space-admin-ava" aria-hidden="true">' + avaHtml(u) + '</span>' +
        '<span class="space-admin-person-main"><b>' + esc(memberName(u)) + '</b>' +
        (u.email ? '<small>' + esc(u.email) + '</small>' : '') + '</span>' +
        '<span class="space-admin-person-vip' + (u.vip ? ' is-on' : '') + '">' + esc(vip) + '</span></button>';
    }).join('');
    box.querySelectorAll('[data-pick-uid]').forEach(function (row) {
      row.onclick = function () {
        var u = users.find(function (x) { return x.uid === row.dataset.pickUid; });
        setPicked(picked && u && picked.uid === u.uid ? null : u);
      };
    });
    /* giữ lựa chọn nhưng làm tươi số liệu hạn từ danh bạ mới */
    if (picked) {
      var again = users.find(function (x) { return x.uid === picked.uid; });
      if (again) picked = again;
    }
    setPicked(picked);
    /* 28/12/2026 — còn người chưa vẽ thì mời gọi tiếp (danh bạ > 12 người) */
    var rest = Number(total || 0) - users.length;
    if (rest > 0) {
      box.insertAdjacentHTML('beforeend',
        '<button type="button" class="btn ghost sm space-admin-more" data-admin-more style="margin-top:8px">Xem thêm · còn ' + esc(String(rest)) + ' người</button>');
      var moreBtn = box.querySelector('[data-admin-more]');
      if (moreBtn) moreBtn.onclick = function () { loadPeople(currentQ, true); };
    }
  }
  function loadPeople(q, append) {
    var seq = ++reqSeq;
    currentQ = String(q || '');
    var from = append ? accumulated.length : 0;
    if (append) {
      var pendingBtn = box.querySelector('[data-admin-more]');
      if (pendingBtn) { pendingBtn.disabled = true; pendingBtn.textContent = 'Đang tải…'; }
    } else {
      accumulated = [];
      paintPeople([], 'Đang tìm…');
    }
    fetch(ctx.api + '/api/membership/admin/users?q=' + encodeURIComponent(currentQ) + '&offset=' + from + '&limit=' + pageSize, {
      headers: { authorization: 'Bearer ' + ctx.token() }, cache: 'no-store'
    }).then(async function (r) {
      var x = await r.json();
      if (!r.ok) throw Error(x.error || 'Không tải được danh bạ');
      if (seq === reqSeq) {
        accumulated = append ? accumulated.concat(x.users || []) : (x.users || []).slice();
        lastTotal = Number(x.total || accumulated.length);
        paintPeople(accumulated, undefined, lastTotal);
      }
    }).catch(function (err) {
      if (seq !== reqSeq) return;
      if (append) {
        /* giữ nguyên phần đã tải; nút “Xem thêm” được vẽ lại nên bấm lần nữa là thử lại */
        paintPeople(accumulated, undefined, lastTotal);
        out.textContent = err.message;
        return;
      }
      paintPeople([], err.message);
    });
  }
  /* một đường gọi chung cho cộng ngày / đặt hạn / thu hồi */
  function act(path, payload, okText) {
    var who = targetLabel();
    if (!payload.uid) { out.textContent = 'Chọn một bạn đọc trong danh sách (hoặc nhập UID/email thủ công) trước đã.'; return; }
    out.textContent = 'Đang thực hiện…';
    fetch(ctx.api + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + ctx.token() },
      body: JSON.stringify(payload)
    }).then(async function (r) {
      var x = await r.json();
      if (!r.ok) throw Error(x.error || 'Không thực hiện được');
      out.textContent = okText(x, who);
      if (picked) { picked.until = Number(x.until || 0); picked.vip = Number(x.until || 0) > Date.now(); paintBar(); }
      loadPeople(adminForm.elements.q.value.trim());     /* vẽ lại chip hạn */
    }).catch(function (err) { out.textContent = err.message; });
  }
  adminForm.elements.q.oninput = function () {
    clearTimeout(debounceTimer);
    var q = adminForm.elements.q.value.trim();
    debounceTimer = setTimeout(function () { loadPeople(q); }, 300);
  };
  var reload = adminForm.querySelector('[data-admin-reload]');
  if (reload) reload.onclick = function () { loadPeople(adminForm.elements.q.value.trim()); };
  var manualBtn = adminForm.querySelector('[data-admin-manual]');
  if (manualBtn && manualBox) manualBtn.onclick = function () {
    manualBox.hidden = !manualBox.hidden;
    if (submit) submit.disabled = !picked && manualBox.hidden;
    paintBar();
    if (!manualBox.hidden) adminForm.elements.manualId.focus();
  };
  if (adminForm.elements.manualId) adminForm.elements.manualId.oninput = function () {
    if (submit) submit.disabled = !picked && !adminForm.elements.manualId.value.trim();
  };
  /* hai chế độ của bàn điều khiển */
  adminForm.querySelectorAll('[data-admin-mode]').forEach(function (tab) {
    tab.onclick = function () {
      adminForm.querySelectorAll('[data-admin-mode]').forEach(function (x) {
        var on = x === tab;
        x.classList.toggle('on', on);
        x.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      adminForm.querySelectorAll('[data-admin-pane]').forEach(function (pane) {
        pane.hidden = pane.dataset.adminPane !== tab.dataset.adminMode;
      });
      disarmRevoke();
    };
  });
  adminForm.querySelectorAll('[data-admin-days]').forEach(function (b) {
    b.onclick = function () {
      adminForm.elements.days.value = b.dataset.adminDays;
      adminForm.querySelectorAll('[data-admin-days]').forEach(function (x) { x.classList.toggle('on', x === b); });
      paintUntil();
    };
  });
  adminForm.elements.days.oninput = function () {
    adminForm.querySelectorAll('[data-admin-days]').forEach(function (x) { x.classList.toggle('on', x.dataset.adminDays === String(days())); });
    paintUntil();
  };
  /* CỘNG NGÀY (submit của form) — gói tặng lẫn bù ngày lỗi */
  adminForm.onsubmit = function (e) {
    e.preventDefault();
    var d = days();
    act('/api/membership/admin/grant', { uid: target(), durationDays: d }, function (x, who) {
      return 'Đã cộng ' + d + ' ngày cho ' + who + ' — hạn mới ' + ctx.date(x.until) + '.';
    });
  };
  /* ĐẶT ĐÚNG HẠN — đường sửa khi cấp nhầm (lùi ngày hợp lệ) */
  var setUntilBtn = adminForm.querySelector('[data-admin-setuntil]');
  if (setUntilBtn) setUntilBtn.onclick = function () {
    var ms = dateInputToMs(fixDate && fixDate.value);
    if (!Number.isFinite(ms)) { out.textContent = 'Chọn ngày hết hạn trước đã.'; return; }
    act('/api/membership/admin/adjust', { uid: target(), until: ms }, function (x, who) {
      return 'Đã đặt hạn của ' + who + ' thành ' + ctx.date(x.until) + (x.active ? '.' : ' — gói đã hết hiệu lực.');
    });
  };
  /* THU HỒI — xác nhận 2 bước để không lỡ tay */
  if (revokeBtn) revokeBtn.onclick = function () {
    if (!revokeBtn.classList.contains('arm')) {
      revokeBtn.classList.add('arm');
      revokeBtn.textContent = 'Bấm lần nữa để thu hồi';
      clearTimeout(revokeArmTimer);
      revokeArmTimer = setTimeout(disarmRevoke, 4000);
      return;
    }
    disarmRevoke();
    act('/api/membership/admin/adjust', { uid: target(), revoke: true }, function (x, who) {
      return 'Đã thu hồi gói của ' + who + ' — hết hiệu lực ngay.';
    });
  };
  loadPeople('');
}

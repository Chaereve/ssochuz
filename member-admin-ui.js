/* Khu Admin "Quản trị Hội viên" — TÁCH KHỎI cz-space.js vì trần 65 kB
   (tools/bundle_budget.mjs: "khối tính năng mới tiếp theo phải tách tệp riêng").
   Chỉ admin mới tải tệp này: cz-space.js import() khi thẻ admin hiện ra, kèm
   ?v= để hết kẹt cache sau deploy (cùng kiểu membership-ui.js).
   Bản 26/12/2026 (đợt 2) — theo góp ý chủ trang "khó chỉnh, vị trí chưa hợp
   lý": thẻ rời cột phụ chật chội thành khối toàn chiều ngang cuối tab Hội
   viên, và làm lại theo lối bàn làm việc:
     · danh bạ dạng hàng rộng: ảnh đại diện + tên + email + chip hạn gói;
     · bấm chọn người → THANH CẤP GÓI hiện ra ngay dưới, nêu rõ ĐANG CẤP CHO
       AI, chip 30/90/180/365 ngày + ô số ngày tự do + dòng "hạn mới dự kiến"
       (cộng dồn từ hạn hiện có — đúng luật cộng dồn của sổ cái);
     · nút "Tải lại" làm tươi danh bạ; ô UID/email thủ công vẫn giấu sau link.
   mount(slot, ctx): slot = <section data-admin-slot> do cz-space dựng sẵn;
   ctx = { api: gốc Worker, token(): Bearer hiện tại, date(ms): dd/mm/yyyy }. */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function avaHtml(u) {
  const pic = String((u && u.picture) || '').trim();
  if (/^https:\/\//.test(pic)) return '<img src="' + esc(pic) + '" alt="" loading="lazy" referrerpolicy="no-referrer">';
  const ch = String((u && (u.name || u.email)) || '?').trim().charAt(0).toUpperCase();
  return esc(ch || '?');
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
    '<span class="space-admin-picked-copy"><small>Đang cấp cho</small><b data-picked-name></b><small data-picked-email></small></span></div>' +
    '<div class="space-admin-controls">' +
    '<div class="space-admin-quick">' + [30, 90, 180, 365].map((d) => '<button type="button" class="space-chip" data-admin-days="' + d + '">' + d + ' ngày</button>').join('') + '</div>' +
    '<label class="space-admin-days-label" for="memberAdminDays">Số ngày<input class="inp" id="memberAdminDays" name="days" type="number" min="1" max="3650" value="30" required></label>' +
    '<span class="sm muted space-admin-until" data-admin-until aria-live="polite"></span>' +
    '<button class="btn pri sm" type="submit" disabled>Cấp Hội viên</button>' +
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
  var picked = null;      /* {uid, name, email, picture, vip, until} đang chọn */
  var reqSeq = 0, debounceTimer = null;
  function memberName(u) { return String(u.name || '').trim() || String(u.email || '').trim() || u.uid; }
  function days() { return Math.max(1, parseInt(adminForm.elements.days.value, 10) || 30); }
  /* hạn mới dự kiến — sổ cái CỘNG DỒN: còn hạn thì cộng tiếp từ hạn cũ */
  function paintUntil() {
    if (!untilEl) return;
    if (!picked && (!manualBox || manualBox.hidden)) { untilEl.textContent = ''; return; }
    var base = picked && Number(picked.until) > Date.now() ? Number(picked.until) : Date.now();
    untilEl.textContent = 'Hạn mới dự kiến: ' + ctx.date(base + days() * 86400000);
  }
  function paintBar() {
    var manualOpen = manualBox && !manualBox.hidden;
    if (grantBar) grantBar.hidden = !picked && !manualOpen;
    var ava = adminForm.querySelector('[data-picked-ava]');
    var nameEl = adminForm.querySelector('[data-picked-name]');
    var mailEl = adminForm.querySelector('[data-picked-email]');
    if (picked) {
      if (ava) ava.innerHTML = avaHtml(picked);
      if (nameEl) nameEl.textContent = memberName(picked);
      if (mailEl) mailEl.textContent = picked.email || picked.uid;
    } else {
      if (ava) ava.innerHTML = '@';
      if (nameEl) nameEl.textContent = 'Nhập UID/email thủ công';
      if (mailEl) mailEl.textContent = 'điền ô bên dưới rồi bấm Cấp';
    }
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
    setPicked(picked);
  }
  function loadPeople(q) {
    var seq = ++reqSeq;
    paintPeople([], 'Đang tìm…');
    fetch(ctx.api + '/api/membership/admin/users?q=' + encodeURIComponent(q || ''), {
      headers: { authorization: 'Bearer ' + ctx.token() }, cache: 'no-store'
    }).then(async function (r) {
      var x = await r.json();
      if (!r.ok) throw Error(x.error || 'Không tải được danh bạ');
      if (seq === reqSeq) paintPeople(x.users || [], undefined, Number(x.total || 0));
    }).catch(function (err) { if (seq === reqSeq) paintPeople([], err.message); });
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
  adminForm.onsubmit = function (e) {
    e.preventDefault();
    var manual = manualBox && !manualBox.hidden ? String(adminForm.elements.manualId.value || '').trim() : '';
    var target = picked ? picked.uid : manual;
    if (!target) { out.textContent = 'Chọn một bạn đọc trong danh sách (hoặc nhập UID/email thủ công) trước đã.'; return; }
    var label = picked ? memberName(picked) : manual;
    var d = days();
    out.textContent = 'Đang cấp…';
    fetch(ctx.api + '/api/membership/admin/grant', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + ctx.token() },
      body: JSON.stringify({ uid: target, durationDays: d })
    }).then(async function (r) {
      var x = await r.json();
      if (!r.ok) throw Error(x.error || 'Không cấp được');
      out.textContent = 'Đã cấp tới ' + ctx.date(x.until) + ' cho ' + label + '.';
      if (picked) { picked.vip = true; picked.until = Number(x.until || 0); paintBar(); }
      loadPeople(adminForm.elements.q.value.trim());     /* vẽ lại chip VIP */
    }).catch(function (err) { out.textContent = err.message; });
  };
  loadPeople('');
}

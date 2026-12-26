/* Khu Admin "Cấp Hội viên thủ công" — TÁCH KHỎI cz-space.js vì trần 65 kB
   (tools/bundle_budget.mjs: "khối tính năng mới tiếp theo phải tách tệp riêng").
   Chỉ admin mới tải tệp này: cz-space.js import() khi thẻ admin hiện ra, kèm
   ?v= để hết kẹt cache sau deploy (cùng kiểu membership-ui.js).
   26/12/2026: màn cấp VIP cũ bắt dán UID — thứ chủ trang không biết lấy ở đâu.
   Nay Worker giữ danh bạ bạn đọc (ghi lúc xác minh phiên đăng nhập): gõ
   tên/email → bấm chọn người → bấm cấp. Ô UID vẫn còn, giấu sau một nút, cho
   ca hãn hữu (người chưa đăng nhập lại nhưng biết uid cũ).
   mount(slot, ctx): slot = <section data-admin-slot> do cz-space dựng sẵn;
   ctx = { api: gốc Worker, token(): Bearer hiện tại, date(ms): dd/mm/yyyy }. */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function formHtml() {
  return '<form data-admin-grant>' +
    '<label class="fl" for="memberAdminQ">Tìm bạn đọc</label>' +
    '<input class="inp" id="memberAdminQ" name="q" autocomplete="off" placeholder="Gõ tên hoặc email…" aria-describedby="memberAdminHint">' +
    '<p class="sm muted" id="memberAdminHint">Danh bạ tự ghi khi bạn đọc đăng nhập — để trống là thấy người mới hoạt động gần đây.</p>' +
    '<div class="space-admin-people" data-admin-people aria-live="polite"></div>' +
    '<input type="hidden" name="uid">' +
    '<div class="space-admin-grid">' +
    '<div><label class="fl" for="memberAdminDays">Số ngày</label><input class="inp" id="memberAdminDays" name="days" type="number" min="1" max="3650" value="30" required></div>' +
    '<div class="space-admin-quick">' + [30, 90, 180].map((d) => '<button type="button" class="space-chip" data-admin-days="' + d + '">' + d + ' ngày</button>').join('') + '</div>' +
    '</div>' +
    '<div class="space-admin-row">' +
    '<button type="button" class="space-admin-manual" data-admin-manual>Nhập UID/email thủ công</button>' +
    '<button class="btn pri sm" type="submit" disabled>Cấp Hội viên</button>' +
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
  var picked = null;      /* {uid, name, email} đang chọn */
  var reqSeq = 0, debounceTimer = null;
  function memberName(u) { return String(u.name || '').trim() || String(u.email || '').trim() || u.uid; }
  function setPicked(u) {
    picked = u || null;
    adminForm.elements.uid.value = picked ? picked.uid : '';
    if (submit) submit.disabled = !picked && !(manualBox && !manualBox.hidden);
    box.querySelectorAll('.space-admin-person').forEach(function (row) {
      row.classList.toggle('on', !!picked && row.dataset.pickUid === picked.uid);
      row.setAttribute('aria-pressed', !!picked && row.dataset.pickUid === picked.uid ? 'true' : 'false');
    });
  }
  function paintPeople(users, note) {
    if (note !== undefined) { box.innerHTML = '<p class="sm muted space-admin-note">' + esc(note) + '</p>'; return; }
    if (!users.length) { box.innerHTML = '<p class="sm muted space-admin-note">Không thấy ai khớp — thử email, hoặc dùng “Nhập UID/email thủ công”.</p>'; return; }
    box.innerHTML = users.map(function (u) {
      var vip = u.vip ? 'VIP đến ' + ctx.date(u.until) : 'Chưa có gói';
      return '<button type="button" class="space-admin-person" data-pick-uid="' + esc(u.uid) + '" aria-pressed="false">' +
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
      if (seq === reqSeq) paintPeople(x.users || []);
    }).catch(function (err) { if (seq === reqSeq) paintPeople([], err.message); });
  }
  adminForm.elements.q.oninput = function () {
    clearTimeout(debounceTimer);
    var q = adminForm.elements.q.value.trim();
    debounceTimer = setTimeout(function () { loadPeople(q); }, 300);
  };
  var manualBtn = adminForm.querySelector('[data-admin-manual]');
  if (manualBtn && manualBox) manualBtn.onclick = function () {
    manualBox.hidden = !manualBox.hidden;
    if (submit) submit.disabled = !picked && manualBox.hidden;
    if (!manualBox.hidden) adminForm.elements.manualId.focus();
  };
  if (adminForm.elements.manualId) adminForm.elements.manualId.oninput = function () {
    if (submit) submit.disabled = !picked && !adminForm.elements.manualId.value.trim();
  };
  adminForm.querySelectorAll('[data-admin-days]').forEach(function (b) {
    b.onclick = function () { adminForm.elements.days.value = b.dataset.adminDays; };
  });
  adminForm.onsubmit = function (e) {
    e.preventDefault();
    var manual = manualBox && !manualBox.hidden ? String(adminForm.elements.manualId.value || '').trim() : '';
    var target = picked ? picked.uid : manual;
    if (!target) { out.textContent = 'Chọn một bạn đọc trong danh sách (hoặc nhập UID/email thủ công) trước đã.'; return; }
    var label = picked ? memberName(picked) : manual;
    var days = Math.max(1, parseInt(adminForm.elements.days.value, 10) || 30);
    out.textContent = 'Đang cấp…';
    fetch(ctx.api + '/api/membership/admin/grant', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + ctx.token() },
      body: JSON.stringify({ uid: target, durationDays: days })
    }).then(async function (r) {
      var x = await r.json();
      if (!r.ok) throw Error(x.error || 'Không cấp được');
      out.textContent = 'Đã cấp tới ' + ctx.date(x.until) + ' cho ' + label + '.';
      loadPeople(adminForm.elements.q.value.trim());     /* vẽ lại chip VIP */
    }).catch(function (err) { out.textContent = err.message; });
  };
  loadPeople('');
}

/* ============================================================================
   t_member_admin_ui.js · MÀN CẤP HỘI VIÊN TÌM THEO TÊN/EMAIL (26/12/2026)
   ----------------------------------------------------------------------------
   Vì sao có: màn cũ chỉ có một ô "UID người dùng" — chủ trang không biết UID
   lấy ở đâu nên không cấp được cho ai. Bài này mở My Space THẬT (jsdom) với
   phiên admin và khoá hợp đồng mới:
     1. thẻ admin có ô tìm + danh bạ tự tải (/api/membership/admin/users)
     2. gõ từ khoá → gọi lại ?q=…; bấm chọn một người → nút Cấp mở khoá
     3. bấm Cấp → POST /api/membership/admin/grant đúng {uid đã chọn, durationDays}
        và output nêu TÊN người (không bắt ai đọc UID)
     4. vẫn còn lối "Nhập UID/email thủ công" cho ca hãn hữu
   Chạy:  node tests/t_member_admin_ui.js  (cần jsdom: cd tests && npm ci)
   ========================================================================== */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { page, ROOT } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* Khu Admin nằm ở member-admin-ui.js nạp lười bằng import() — thứ jsdom không
   chạy được. cz-space.js chừa móc window.CZ_MEMBER_ADMIN cho đúng ca này: nạp
   CHÍNH MÃ THẬT của module (đổi `export function mount` thành hàm thường) rồi
   gắn vào móc — bài kiểm vẫn đo mã sẽ chạy ở trình duyệt thật. */
const ADMIN_MODULE = fs.readFileSync(path.join(ROOT, 'member-admin-ui.js'), 'utf8')
  .replace('export function mount', 'function mount')
  + '\n;window.CZ_MEMBER_ADMIN = { mount: mount };';

(async () => {
  const admin = { uid: 'admin-ui', name: 'Chủ Trang', email: 'chu-trang@x.vn', exp: Math.floor(Date.now() / 1000) + 3600 };
  const DIR = [
    { uid: 'fb-meo', name: 'Mèo Bự', email: 'meo@x.vn', vip: false, until: 0, at: Date.now() },
    { uid: 'fb-tho', name: 'Thỏ Trắng', email: 'tho@x.vn', vip: true, until: Date.now() + 10 * 86400000, at: Date.now() - 1 },
  ];
  const DIR2 = Array.from({ length: 15 }, (_, i) => ({ uid: 'big-' + (i + 1), name: 'Người Mẫu ' + String(i + 1).padStart(2, '0'), email: 'mau' + (i + 1) + '@x.vn', vip: false, until: 0, at: Date.now() - i }));
  const userCalls = [];
  const offsetCalls = [];
  const grants = [];
  const adjusts = [];
  const p = page('my-space.html', {
    url: 'https://ssochuz.pages.dev/my-space#membership',
    config: { CZ_API: 'https://cms.test' },
    fetch: async (url, options = {}) => {
      url = String(url);
      const J = (b, status = 200) => new Response(JSON.stringify(b), { status });
      if (url.includes('/api/auth/me')) return J({ ok: true, user: admin, admin: true });
      if (url.includes('/api/membership/admin/users')) {
        const q = decodeURIComponent((url.match(/[?&]q=([^&]*)/) || [])[1] || '');
        const offset = Number((url.match(/[?&]offset=([^&]*)/) || [])[1] || 0);
        userCalls.push(q);
        offsetCalls.push(offset);
        const src = q === 'big' ? DIR2 : (q ? DIR.filter((u) => (u.name + u.email).toLowerCase().includes(q.toLowerCase())) : DIR);
        const page = src.slice(offset, offset + 12);
        return J({ ok: true, users: page, total: src.length, offset, limit: 12, hasMore: offset + page.length < src.length });
      }
      if (url.includes('/api/membership/admin/grant')) {
        grants.push(JSON.parse(options.body || '{}'));
        return J({ ok: true, until: Date.now() + 30 * 86400000 });
      }
      if (url.includes('/api/membership/admin/adjust')) {
        const b = JSON.parse(options.body || '{}');
        adjusts.push(b);
        const until = b.revoke === true ? Date.now() : Number(b.until);
        return J({ ok: true, until, active: until > Date.now() });
      }
      if (url.includes('/api/membership/status')) return J({ active: false, until: 0 });
      if (url.includes('/api/membership/orders')) return J({ orders: [] });
      if (url.includes('/api/me/space')) return J({ ok: true, version: 1, profile: { name: 'Chủ Trang' }, shelves: [], history: [] });
      if (url.includes('/api/registry')) return J({ ok: true, reg: { novels: {}, settings: {} } });
      return J({ ok: true, items: {} });
    },
    setup(win) {
      win.localStorage.setItem('ssochuz-user', JSON.stringify(admin));
      win.localStorage.setItem('ssochuz-auth-token', 'tok-admin');
      /* via=firebase ⇒ verified() true: refresh() đi thẳng /api/auth/me (nhận
         admin:true), không rẽ nhánh đồng bộ Supabase (jsdom không tải SDK) */
      win.localStorage.setItem('ssochuz-auth-via', 'firebase');
      win.eval(ADMIN_MODULE);
    },
  });
  await wait(900);

  /* 1 · thẻ admin dựng với ô tìm + danh bạ đã tải */
  const form = p.doc.querySelector('[data-admin-grant]');
  assert(form, 'thẻ Cấp Hội viên phải tồn tại cho admin');
  assert(form.querySelector('#memberAdminQ'), 'phải có ô tìm bạn đọc (không còn bắt dán UID trần)');
  assert(userCalls.length >= 1, 'mở thẻ là tự tải danh bạ (q rỗng)');
  const rows = () => [...form.querySelectorAll('.space-admin-person')];
  assert.equal(rows().length, 2, 'danh bạ phải vẽ đủ 2 bạn đọc');
  assert(rows()[1].textContent.includes('VIP đến'), 'người có gói phải thấy hạn VIP ngay trên dòng');
  const submit = form.querySelector('button[type="submit"]');
  assert(submit.disabled, 'chưa chọn ai thì nút Cấp phải khoá');
  /* bản 26/12 đợt 2: khối admin phải là thẻ TOÀN CHIỀU NGANG (con trực tiếp
     của #membershipView, không nằm trong cột phụ) + thanh cấp gói còn ẩn */
  const slot = p.doc.querySelector('[data-admin-slot]');
  assert(slot && slot.parentElement && slot.parentElement.id === 'membershipView',
    'khu Quản trị Hội viên phải là khối riêng của tab (không kẹt trong cột phụ)');
  const grantBar = form.querySelector('[data-admin-grantbar]');
  assert(grantBar && grantBar.hidden, 'chưa chọn ai thì thanh cấp gói phải ẩn');
  assert(form.querySelector('[data-admin-reload]'), 'phải có nút Tải lại danh bạ');

  /* 2 · gõ từ khoá → gọi ?q=; chọn người → mở nút */
  const q = form.elements.q;
  q.value = 'meo';
  q.dispatchEvent(new p.win.Event('input', { bubbles: true }));
  await wait(450);
  assert(userCalls.includes('meo'), 'gõ từ khoá phải gọi lại danh bạ với ?q=meo, đang là ' + JSON.stringify(userCalls));
  const row = form.querySelector('[data-pick-uid="fb-meo"]');
  assert(row, 'kết quả lọc phải còn Mèo Bự');
  row.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  await wait(30);
  assert(!submit.disabled, 'chọn người xong nút Cấp phải mở');
  assert.equal(form.elements.uid.value, 'fb-meo', 'uid ẩn phải nhận đúng người đã chọn');
  assert(!grantBar.hidden, 'chọn người là thanh cấp gói hiện ra');
  assert(grantBar.textContent.includes('Mèo Bự'), 'thanh cấp gói phải nêu rõ ĐANG CẤP CHO AI');
  assert.equal(form.querySelector('[data-admin-until]').textContent.includes('Hạn mới dự kiến'), true,
    'phải thấy hạn mới dự kiến khi đã chọn người');

  /* 3 · cấp → POST đúng uid + số ngày, output gọi TÊN */
  form.querySelector('[data-admin-days="90"]').dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  form.dispatchEvent(new p.win.Event('submit', { bubbles: true, cancelable: true }));
  await wait(300);
  assert.equal(grants.length, 1, 'phải có đúng một lời gọi grant');
  assert.equal(grants[0].uid, 'fb-meo');
  assert.equal(grants[0].durationDays, 90, 'chip 90 ngày phải đổ vào durationDays');
  assert(form.querySelector('[data-admin-days="90"]').classList.contains('on'), 'chip 90 phải sáng khi được chọn');
  const out = form.querySelector('output').textContent;
  assert(out.includes('Mèo Bự'), 'output phải gọi tên người được cấp, đang là: ' + out);

  /* 3b · 26/12 đợt 3: bàn điều khiển phải nêu TRẠNG THÁI hiện tại của người
     đang chọn + có hai chế độ; mặc định là Cộng ngày */
  assert(form.querySelector('[data-picked-status]'), 'phải có dòng trạng thái hiện tại của người được chọn');
  const modeFix = form.querySelector('[data-admin-mode="fix"]');
  assert(modeFix, 'phải có chế độ "Chỉnh hạn · Thu hồi"');
  assert(form.querySelector('[data-admin-pane="fix"]').hidden, 'pane chỉnh hạn phải ẩn khi chưa chuyển chế độ');
  modeFix.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  assert(!form.querySelector('[data-admin-pane="fix"]').hidden, 'bấm chế độ là mở pane chỉnh hạn');
  assert(form.querySelector('[data-admin-pane="add"]').hidden, 'pane cộng ngày phải ẩn khi sang chế độ kia');

  /* 3c · đặt ĐÚNG hạn — ô date đã prefill, đổi ngày rồi bấm → POST adjust {uid, until} */
  const fixDate = form.querySelector('[data-admin-fixdate]');
  assert(fixDate && fixDate.value, 'ô ngày hết hạn phải được điền sẵn');
  fixDate.value = '2027-03-15';
  form.querySelector('[data-admin-setuntil]').dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  await wait(250);
  assert.equal(adjusts.length, 1, 'phải có đúng một lời gọi adjust');
  assert.equal(adjusts[0].uid, 'fb-meo', 'adjust phải nhắm đúng người đã chọn');
  const sent = new p.win.Date(adjusts[0].until);
  assert(sent.getFullYear() === 2027 && sent.getMonth() === 2 && sent.getDate() === 15,
    'until phải là CUỐI ngày 15/03/2027, đang là ' + sent.toString());
  const outFix = form.querySelector('output').textContent;
  assert(outFix.includes('Mèo Bự') && outFix.includes('Đã đặt hạn'), 'output đặt hạn phải gọi tên, đang là: ' + outFix);

  /* 3d · thu hồi phải xác nhận 2 BƯỚC: bấm một lần chưa được gọi API */
  const revoke = form.querySelector('[data-admin-revoke]');
  assert(revoke, 'phải có nút Thu hồi gói');
  revoke.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  assert.equal(adjusts.length, 1, 'bấm thu hồi LẦN MỘT không được gọi API (chỉ vũ trang)');
  assert(revoke.classList.contains('arm'), 'lần một phải chuyển nút sang trạng thái chờ xác nhận');
  revoke.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  await wait(250);
  assert.equal(adjusts.length, 2, 'bấm lần hai mới gọi API');
  assert.equal(adjusts[1].revoke, true, 'lời gọi thứ hai phải là revoke:true');
  assert.equal(adjusts[1].uid, 'fb-meo');
  const outRevoke = form.querySelector('output').textContent;
  assert(outRevoke.includes('thu hồi'), 'output phải xác nhận đã thu hồi, đang là: ' + outRevoke);

  /* 5 · PHÂN TRANG danh bạ: tìm “big” → 12 người đầu + nút “Xem thêm” → đủ 15 */
  const qBig = form.elements.q;
  qBig.value = 'big';
  qBig.dispatchEvent(new p.win.Event('input', { bubbles: true }));
  await wait(450);
  assert.equal(rows().length, 12, 'trang đầu phải vẽ đúng 12 người, đang có ' + rows().length);
  const more = form.querySelector('[data-admin-more]');
  assert(more, 'danh bạ còn người thì phải có nút Xem thêm');
  assert(more.textContent.includes('3'), 'nút Xem thêm phải nói còn 3 người, đang là: ' + more.textContent);
  more.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  await wait(400);
  assert.equal(rows().length, 15, 'Xem thêm phải vẽ nốt 3 người, đang có ' + rows().length);
  assert(!form.querySelector('[data-admin-more]'), 'hết người thì nút Xem thêm phải biến mất');
  assert(offsetCalls.includes(0) && offsetCalls.includes(12), 'phải gọi offset=0 rồi offset=12, đang là ' + JSON.stringify(offsetCalls));

  /* 4 · lối thủ công vẫn còn */
  const manualBtn = form.querySelector('[data-admin-manual]');
  assert(manualBtn, 'còn nút "Nhập UID/email thủ công"');
  manualBtn.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  assert(!form.querySelector('.space-admin-manualbox').hidden, 'bấm là mở ô thủ công');

  assert.deepEqual(p.errors, []);
  p.dom.window.close();
  console.log('Bàn Quản trị Hội viên: tìm-chọn-cộng ngày, đặt đúng hạn (sửa cấp nhầm), thu hồi 2 bước — đủ đường đi.');
})().catch((e) => { console.error(e); process.exit(1); });

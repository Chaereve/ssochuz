/* ============================================================================
   ADMIN KHÔNG ĐƯỢC MỜI TRÌNH DUYỆT TỰ ĐIỀN (03/12/2026)
   ----------------------------------------------------------------------------
   Lỗi người dùng báo: "tự động điền mã admin key vs worker trong thông tin
   truyện (couple vs mật mã)".

   Nguyên nhân: hàm `field()` của admin dựng <input> mà KHÔNG hề có thuộc tính
   `autocomplete`. Chrome/Safari thấy một ô mật mã nằm cạnh ô chữ trong cùng
   khối "Thông tin bộ" ⇒ đoán đây là form đăng nhập đã lưu ⇒ tự điền khoá quản
   trị (ADMIN_KEY của Worker) vào ô "Mật mã" và điền mật mã vào ô Couple/tên.
   Người dùng mở trang thấy ô mật mã đã có sẵn chữ, bấm "Đặt / đổi mật mã" là
   vô tình đặt mật mã truyện THÀNH khoá quản trị — và khoá quản trị thì lộ ra
   cho bất kỳ ai mở được trang quản trị.

   Vì sao `autocomplete="off"` không đủ cho ô mật khẩu: Chrome phớt lờ "off"
   với `type=password` (coi như gợi ý lưu mật khẩu). Phải dùng `new-password`.

   Bài này khoá:
     1. mọi ô mật khẩu admin sinh ra từ `field()` có `autocomplete="new-password"`;
     2. mọi ô chữ/textarea KHÔNG phải mật khẩu có `autocomplete="off"`;
     3. ô Couple (không đi qua `field()`) cũng có `off`;
     4. không ô nhập nào của admin mang `type="password"` mà thiếu autocomplete.
   Chạy: node tests/t_admin_autocomplete.mjs
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* ── 1. mở admin.html thật trong jsdom, gọi chính `field()` của nó ─────── */
const rawHtml = R('admin.html').replace(/<script src="\/admin-real\.js[^"]*"><\/script>/, '');
const vc = new VirtualConsole();
const errs = [];
vc.on('jsdomError', (e) => errs.push(String((e && e.message) || e)));
const dom = new JSDOM(rawHtml, { url: 'https://ssochuz.pages.dev/admin', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc });
const w = dom.window;
w.scrollTo = () => {};
w.HTMLElement.prototype.scrollIntoView = function () {};
assert.ok(errs.length === 0, 'admin.html phải chạy không lỗi script: ' + errs.slice(0, 2).join(' | '));
assert.equal(typeof w.field, 'function', 'phải tìm thấy field() trong admin.html');

const cases = [
  ['Mật mã (tối thiểu 8 ký tự)', 'eb-pass', '', { type: 'password', ph: '••••••••' }],
  ['Nhập lại mật mã', 'eb-pass2', '', { type: 'password', ph: '••••••••' }],
  ['Tên bộ *', 'eb-t', '', {}],
  ['Giới thiệu', 'eb-sum', '', { type: 'textarea' }],
  ['Gợi ý khi quên mật mã', 'eb-hint', '', {}],
  ['Tác giả gốc *', 'eb-a', '', {}],
];
const box = w.document.createElement('div');
box.innerHTML = cases.map((c) => w.field(c[0], c[1], c[2], c[3])).join('');
w.document.body.appendChild(box);

for (const [label, id, , opts] of cases) {
  const el = box.querySelector('#' + id);
  assert.ok(el, 'phải dựng được ô #' + id);
  const ac = el.getAttribute('autocomplete');
  if (opts && opts.type === 'password') {
    assert.equal(ac, 'new-password',
      'ô mật khẩu "' + label + '" PHẢI có autocomplete="new-password" (giá trị thực: ' + ac + ') — ' +
      'thiếu thì Chrome tự điền ADMIN_KEY của Worker vào đây');
  } else {
    assert.equal(ac, 'off',
      'ô "' + label + '" phải có autocomplete="off" (giá trị thực: ' + ac + ') — ' +
      'thiếu thì trình duyệt nhét email/mật mã đã lưu vào ô dữ liệu truyện');
  }
}

/* ── 2. ô Couple (không đi qua field()) ──────────────────────────────── */
w.state = w.state || {};
w.state.couples = w.state.couples || {};
w.state.couples.eb = ['Lingling x Orm'];
w.state.books = [];
const cpl = w.document.createElement('div');
cpl.innerHTML = w.coupleBlock('eb');
const rows = cpl.querySelectorAll('[data-role="couple-row"]');
assert.ok(rows.length >= 1, 'coupleBlock phải dựng được ít nhất 1 dòng couple');
rows.forEach((r, i) => {
  assert.equal(r.getAttribute('autocomplete'), 'off',
    'dòng couple #' + i + ' phải có autocomplete="off" (thực tế: ' + r.getAttribute('autocomplete') + ')');
});

/* ── 3. quét mã nguồn admin: không <input> TĨNH nào thiếu autocomplete ──────
   Ô mật khẩu trong admin KHÔNG viết tay — chúng sinh ra từ
   `field({type:'password'})`, nên mục 1 ở trên (gọi chính `field()`) mới là
   phép kiểm đúng cho chúng. Ở đây chỉ kiểm các thẻ <input> viết thẳng trong
   chuỗi, để không ô nào lọt lưới khi thêm mới. */
const sources = ['admin.html', 'mockup/ssochuz-admin-mockup.html', 'admin-real.js'];
let staticCount = 0, pwCount = 0;
for (const f of sources) {
  const src = R(f);
  const tags = src.match(/<input\b[^>]*>/gi) || [];
  staticCount += tags.length;
  for (const tag of tags) {
    if (/type=\\?['"]?password/i.test(tag)) pwCount++;
    /* checkbox/radio/file/hidden… không có khái niệm tự điền — bỏ qua */
    if (/type=\\?['"]?(?:checkbox|radio|file|hidden|range|number|date|time|color|submit|button|reset)/i.test(tag)) continue;
    assert.ok(/autocomplete=/i.test(tag),
      f + ' có <input> THIẾU autocomplete: ' + tag.slice(0, 130) +
      ' — trình duyệt sẽ tự điền dữ liệu đăng nhập vào ô dữ liệu truyện');
  }
}
assert.ok(staticCount > 20, 'phải quét được các thẻ input tĩnh (thực tế: ' + staticCount + ')');

/* và `field()` phải sinh autocomplete cho CẢ HAI loại, kể cả khi admin thêm ô
   mật khẩu mới mà quên — mục 1 đã kiểm, ở đây chốt thêm là nó KHÔNG bao giờ
   trả về chuỗi rỗng. */
const pwOut = w.field('x', 'zz-pw', '', { type: 'password' });
const txOut = w.field('x', 'zz-tx', '', {});
assert.ok(/autocomplete="new-password"/.test(pwOut), 'field(password) phải có new-password');
assert.ok(/autocomplete="off"/.test(txOut), 'field(text) phải có off');

console.log('ĐẠT: admin không còn ô nào mời trình duyệt tự điền (mật khẩu → new-password, còn lại → off), ô Couple cũng chặn.');

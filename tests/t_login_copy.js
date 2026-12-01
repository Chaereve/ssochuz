/* t_login_copy.js · Hộp thoại đăng nhập nói rõ lợi ích đồng bộ (jsdom).
   ------------------------------------------------------------------------------
   Đợt đánh giá UI/UX 01/12/2026, mục 2.6: hộp thoại “Đăng nhập” chỉ kể bình
   luận / thích / danh tính, còn câu “tủ truyện vẫn lưu trong máy kể cả khi chưa
   đăng nhập” đứng cuối — người đọc không biết đăng nhập để làm gì ngoài bình
   luận. Bản mới đặt lợi ích đồng bộ tủ truyện + tiến độ đọc lên ĐẦU, và nói rõ
   “chưa đăng nhập thì chỉ lưu trong máy này”. Nút “Đăng nhập” trên thanh đầu
   (title cho chuột/đọc màn hình) cũng phải kể cùng một thứ.

   Chạy:  node tests/t_login_copy.js   (cần jsdom: cd tests && npm i)
*/
const path = require('path');
process.chdir(path.join(__dirname, '..'));
const mk = require('./mk.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const pass = [], errors = [], out = {};
function ok(name, cond, extra) { if (!cond) errors.push(name + (extra ? ' — ' + extra : '')); pass.push(name); }

(async () => {
  const { win, doc } = await mk.page('/index.html', {
    files: ['cz-config.js', 'cz-app.js', 'cz-auth.js'],
    /* đăng nhập đã cấu hình (Supabase) ⇒ hộp thoại hiện 2 nút, không hiện cảnh
       báo “Chưa bật đăng nhập” — đúng trạng thái của web thật */
    setup(w) { w.CZ_SUPABASE_URL = 'https://demo.supabase.co'; w.CZ_SUPABASE_ANON_KEY = 'anon-demo'; },
    fetch: () => Promise.resolve(new Response(JSON.stringify({ ok: false }), { status: 500 })),
  });
  await wait(250);

  /* 1. nút Đăng nhập trên thanh đầu: title kể lợi ích đồng bộ */
  const btn = doc.querySelector('#czAuthBtn');
  ok('có nút Đăng nhập trên thanh đầu', !!btn);
  out.btnTitle = btn ? btn.title : '';
  ok('title nút Đăng nhập nhắc đồng bộ tủ truyện + tiến độ',
    /đồng bộ tủ truyện và tiến độ đọc/.test(out.btnTitle) && /mọi thiết bị/.test(out.btnTitle), out.btnTitle);
  ok('title vẫn giữ bình luận + thích (không bỏ lợi ích cũ)', /bình luận/.test(out.btnTitle) && /thích/.test(out.btnTitle), out.btnTitle);

  /* 2. mở hộp thoại đăng nhập — Promise chỉ resolve khi người đọc bấm, nên không
     await; bắt lỗi để không thành unhandled rejection */
  let settled = false;
  const p = win.CZ_AUTH.loginDialog();
  if (p && p.catch) p.catch(() => {}).then(() => { settled = true; });
  await wait(80);
  const m = doc.querySelector('#czLogin');
  ok('hộp thoại #czLogin được dựng', !!m);
  const txt = m ? m.textContent.replace(/\s+/g, ' ') : '';
  out.copy = (m && m.querySelector('p.sm.muted') ? m.querySelector('p.sm.muted').textContent : '').replace(/\s+/g, ' ').trim();
  ok('câu đồng bộ đứng ĐẦU đoạn giới thiệu (sau “Đăng nhập để ”)',
    /^Đăng nhập để đồng bộ tủ truyện và tiến độ đọc trên mọi thiết bị/.test(out.copy), out.copy);
  ok('nói rõ chưa đăng nhập thì chỉ lưu trong máy này', /Chưa đăng nhập thì .* chỉ lưu trong máy này/.test(out.copy), out.copy);
  ok('vẫn kể bình luận / thích / danh tính', /bình luận/.test(out.copy) && /thích từng chương/.test(out.copy) && /danh tính/.test(out.copy), out.copy);
  ok('câu cũ “vẫn lưu trong máy kể cả khi chưa đăng nhập” đã bỏ', !/kể cả khi chưa đăng nhập/.test(out.copy), out.copy);
  ok('đoạn giới thiệu có <b> nhấn lợi ích đồng bộ',
    !!(m && m.querySelector('p.sm.muted b') && /đồng bộ tủ truyện/.test(m.querySelector('p.sm.muted b').textContent)));
  ok('tiêu đề vẫn là “Đăng nhập”', !!m && !!m.querySelector('.mh h4') && m.querySelector('.mh h4').textContent.trim() === 'Đăng nhập');
  ok('vẫn có 2 nút Google / email', !!m && !!m.querySelector('#czLgGoogle') && !!m.querySelector('#czLgEmail'));
  ok('không hiện cảnh báo “Chưa bật đăng nhập” khi đã cấu hình', !/Chưa bật đăng nhập/.test(txt));
  /* CZ.modal đặt role/aria-modal trên .box bên trong (xem cz-app.js modal) */
  const box = m && m.querySelector('.box');
  ok('hộp thoại có role=dialog + aria-modal', !!box && box.getAttribute('role') === 'dialog' && box.getAttribute('aria-modal') === 'true',
    box ? (box.getAttribute('role') + '/' + box.getAttribute('aria-modal')) : 'không có .box');
  ok('hộp thoại đang mở (class on)', !!m && m.classList.contains('on'));

  /* 3. chưa cấu hình thì vẫn ra câu đồng bộ (không phụ thuộc nhà cung cấp) */
  const p2 = await mk.page('/index.html', {
    files: ['cz-config.js', 'cz-app.js', 'cz-auth.js'],
    fetch: () => Promise.resolve(new Response(JSON.stringify({ ok: false }), { status: 500 })),
  });
  let q = p2.win.CZ_AUTH.loginDialog();
  if (q && q.catch) q.catch(() => {});
  await wait(80);
  const m2 = p2.doc.querySelector('#czLogin p.sm.muted');
  out.copyChuaCauHinh = m2 ? m2.textContent.replace(/\s+/g, ' ').trim() : '';
  ok('chưa cấu hình Supabase: đoạn giới thiệu vẫn bắt đầu bằng lợi ích đồng bộ',
    /^Đăng nhập để đồng bộ tủ truyện và tiến độ đọc trên mọi thiết bị/.test(out.copyChuaCauHinh), out.copyChuaCauHinh);
  void settled;

  console.log(JSON.stringify(Object.assign({ pass: pass.length, errors }, out), null, 1));
  if (errors.length) { console.error('LỖI:', errors.length); process.exit(1); }
  console.log('ĐẠT ' + pass.length + ' phép · hộp thoại đăng nhập nói rõ đồng bộ tủ truyện + tiến độ');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

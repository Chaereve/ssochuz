#!/usr/bin/env node
/* ==========================================================================
   t_focus_parity.js — PARITY FOCUS CHO ĐIỀU KHIỂN THỨ CẤP + empty-state sạch.
   --------------------------------------------------------------------------
   Đợt "coi từng trang" (§1.26→1.27) soi ra hai thói quen lệch hệ thống:

     1. Điều khiển THỨ CẤP có :hover mà không có :focus-visible: hàng chương,
        nút gom nhóm, tab, pager, nút sắp xếp, hành động bình luận, hàng kệ…
        Người rê chuột thấy hàng sáng lên; người đi phím Tab thì KHÔNG biết
        mình đang đứng đâu — cùng một lớp bệnh với parity .card:hover ở 1.22,
        chỉ khác là lần này cho vòng focus. Bài này khoá danh sách đã nối thêm
        vào luật outline toàn cục, và đòi hàng chương focus phải SÁNG nền như
        hover (outline alone trên nền tối dễ chìm giữa 300 hàng giống nhau).
     2. Empty-state / lỗi viết bằng style="" inline trong JS, có chỗ nhét cả
        màu literal (`color:var(--err,#e55)`). Nay là class .empty.wide /
        .empty.bare / .empty.err trong cz.css — JS chỉ chọn class, không tự
        vẽ, và màu đến từ token.
   Chạy: node tests/t_focus_parity.js
   ========================================================================== */
const { read } = require('./mk');

const errors0 = [];
const ok = (c, m) => { if (!c) errors0.push(m); };
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ');

const CSS = strip(read('src/cz.css'));
const RCSS = strip(read('src/cz-reader.css'));

/* ---------- 1. mọi điều khiển thứ cấp phải có :focus-visible ---------- */
const PUB = ['#toTop', '#czJump', '.pg button', '.stab', '.tab', '.space-shelf',
  '.space-history-row', '.lnk', 'a.u', 'summary',
  /* 01/12/2026: bỏ '.ovchip', '.tile' — không markup/script công khai nào còn dựng
     hai lớp đó nên đã xoá khỏi cz.css; thêm '.pcard' (thẻ người có khung, có hover). */
  '.pcard',
  /* thẻ liên kết trang chủ (đợt 1.28) */
  '.nf', '.nr', '.wrank', '.rank', '.w3r', '.w3p', '.wcard', '.followbtn',
  '.personal-card-title'];
PUB.forEach((sel) => ok(CSS.indexOf(sel + ':focus-visible') >= 0,
  'cz.css thiếu ' + sel + ':focus-visible — có hover mà không có vòng focus thì người đi phím không thấy mình đứng đâu'));
const RD = ['.cha', '.cvol', '.sortbtn', '.cmt-reply', '.cmt-del', '.cmt-open', '.shelf-choice-item'];
RD.forEach((sel) => ok(RCSS.indexOf(sel + ':focus-visible') >= 0,
  'cz-reader.css thiếu ' + sel + ':focus-visible'));

const chaF = (RCSS.match(/\.cha:focus-visible\s*\{([^}]*)\}/) || [])[1] || '';
ok(/outline:\s*2px solid var\(--ring\)/.test(chaF), 'hàng chương focus phải có vòng outline token --ring');
ok(/background:\s*color-mix/.test(chaF),
  'hàng chương focus phải SÁNG nền y như hover: chỉ outline thì dễ chìm giữa vài trăm hàng giống nhau');

/* ---------- 2. empty-state không được tự vẽ bằng style inline ---------- */
const JS = ['src/cz-story.js', 'src/cz-home.js', 'src/cz-people.js', 'src/cz-series.js', 'src/cz-app.js', 'src/cz-space.js']
  .map((f) => read(f)).join('\n');
ok(JS.indexOf('class="empty" style') < 0,
  'còn empty-state viết bằng style="" inline trong JS — JS chỉ được chọn class, không tự vẽ');
ok(/\.empty\.wide\s*\{\s*grid-column: 1 \/ -1/.test(CSS), 'thiếu .empty.wide cho ô thông báo trải hết hàng lưới');
ok(/\.empty\.bare\s*\{[^}]*border:\s*0/.test(CSS), 'thiếu .empty.bare cho danh sách dọc không cần khung hộp');
const err = (CSS.match(/\.empty\.err\s*\{([^}]*)\}/) || [])[1] || '';
ok(/color:\s*var\(--err\)/.test(err), 'trạng thái lỗi .empty.err phải dùng token --err');
ok(!/#[0-9a-fA-F]{3,8}\b/.test(err), 'trạng thái lỗi không được kèm mã màu literal (bản cũ từng viết var(--err,#e55))');

/* ---------- 3. trang chủ không được trắng trống lúc chờ dữ liệu (1.28) ---------- */
const HOME = read('src/cz-home.js');
ok(/function homeSkel\(\)/.test(HOME) && /\n  homeSkel\(\);/.test(HOME),
  'cz-home.js phải có homeSkel() và gọi ngay khi khởi động: trước đây chỉ lưới thư viện có khung chờ, mạng chậm thì nửa trên trang chủ là đầu mục đứng trên khoảng trống');
['#newRail', '#worthRail', '#rank', '#sched'].forEach((id) =>
  ok(HOME.indexOf("$('" + id + "')") >= 0 && HOME.indexOf('homeSkel') >= 0,
    'homeSkel phải phủ khối ' + id));
ok(/\.hsk-feat \{ min-height/.test(CSS) && /\.hsk-line \{ height: 46px/.test(CSS),
  'cz.css phải có hình dạng khung chờ .hsk-feat/.hsk-line khớp bố cục thật của từng khối');

const out = {
  errors0,
  checked: 'parity focus đợt 1.27: 12 selector công khai + 7 selector trang đọc có :focus-visible,'
    + ' hàng chương focus sáng nền như hover; empty-state/lỗi hết style inline,'
    + ' thành .empty.wide/.bare/.err dùng token; trang chủ có khung chờ homeSkel cho bốn khối đầu trang',
};
console.log(JSON.stringify(out, null, 1));
if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }
process.exit(0);

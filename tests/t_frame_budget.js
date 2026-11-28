#!/usr/bin/env node
/* ==========================================================================
   t_frame_budget.js — ĐỘ MƯỢT & ỔN ĐỊNH: mỗi khung hình chỉ dàn trang MỘT lần.
   --------------------------------------------------------------------------
   Bài này không đo thời gian (đo trong jsdom thì vô nghĩa), nó khoá BỐN thói
   quen quyết định trang có mượt hay không, và đều là thứ sửa tay rất dễ làm hỏng
   mà không build nào báo:

     1. ĐỌC TRƯỚC, VIẾT SAU trong cùng một khung hình. Đọc `scrollHeight` /
        `offsetLeft` NGAY SAU khi đổi class hay style buộc trình duyệt dàn trang
        lại tại chỗ để trả lời cho đúng (forced synchronous layout). Xen kẽ
        đọc-ghi-đọc-ghi trong một vòng lặp cuộn là cách nhanh nhất làm tụt khung.
        Cả hai handler cuộn của kho này từng mắc: `scrollUI()` toggle class xong
        mới đọc `scrollHeight`; handler trang đọc thêm class `rd-hide` xong mới đọc.
        Chú thích trong handler trang đọc thậm chí đã viết ý là "dồn về một lần
        đọc-ghi duy nhất để không tính lại bố cục thừa" — tức mã cũ làm ngược lời
        chính nó. Bài này so VỊ TRÍ của lệnh đọc và lệnh ghi trong nguồn.
     2. Listener cuộn phải `{ passive: true }`. Không passive thì trình duyệt phải
        chờ JS chạy xong mới biết có `preventDefault()` không, tức là chờ trước
        khi cuộn được một pixel — đó là lý do cuộn bị rít trên máy yếu.
     3. Dồn về một lần mỗi khung hình (`requestAnimationFrame` + cờ tick). Sự kiện
        cuộn và resize bắn nhiều lần trong một khung hình; không dồn thì làm việc
        thừa. `resize` gọi thẳng `paintInk` là lỗi thật đã có: paintInk ĐỌC
        offsetLeft/offsetWidth rồi VIẾT transform, kéo cửa sổ một lượt là dàn trang
        lại hàng chục lần.
     4. ỔN ĐỊNH: mọi lệnh `fetch` do người dùng bấm mà có tắt nút chờ thì phải có
        MỐC THỜI GIAN. Cổng mật mã từng đặt `disabled = true` rồi chờ fetch không
        mốc — yêu cầu treo là nút chết vĩnh viễn, người đọc chỉ còn cách tải lại
        trang. Nay có AbortController 15 giây, và dùng aria-disabled thay disabled
        thật để nút không bị đẩy khỏi thứ tự Tab.
   Chạy: node tests/t_frame_budget.js
   ========================================================================== */
const { read } = require('./mk');

const errors0 = [];
const ok = (c, m) => { if (!c) errors0.push(m); };

/* BÓC CHÚ THÍCH trước khi so vị trí lệnh. Không bóc thì bài kiểm này rỗng
   tuếch: chú thích giải thích ngay trong handler có chứa chữ "scrollHeight"
   ("mã cũ lại thêm class rd-hide (VIẾT) rồi mới đọc scrollHeight"), nên
   indexOf('scrollHeight') khớp vào CHÚ THÍCH — luôn đứng trước lệnh ghi — và
   phép so "đọc trước viết sau" thành đúng mãi mãi kể cả khi xoá sạch lệnh đọc.
   Đã phát hiện bằng đột biến: xoá hẳn dòng đọc mà bài kiểm vẫn xanh. */
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ');
const APP = strip(read('src/cz-app.js'));
const STORY = strip(read('src/cz-story.js'));

/* ---------- 1+2+3. handler cuộn của cz-app.js (scrollUI) ---------- */
const suAt = APP.indexOf('function scrollUI()');
ok(suAt >= 0, 'không thấy function scrollUI() trong src/cz-app.js');
if (suAt >= 0) {
  const end = APP.indexOf('CHUYỂN ĐỘNG TƯƠNG TÁC', suAt);
  const su = APP.slice(suAt, end > suAt ? end : suAt + 2500);
  const iRead = su.indexOf('scrollHeight');
  const iCls = su.indexOf("classList.toggle('on'");
  const iCss = su.indexOf("setProperty('--pg'");
  ok(iRead >= 0, 'scrollUI không còn đọc scrollHeight — đồng hồ tiến trình chết');
  ok(iCls >= 0 && iCss >= 0, 'scrollUI thiếu lệnh ghi (toggle class / --pg)');
  ok(iRead >= 0 && iCls >= 0 && iRead < iCls,
    'scrollUI phải ĐỌC scrollHeight TRƯỚC khi toggle class — đọc sau ghi buộc trình duyệt dàn trang lại tại chỗ mỗi khung hình đang cuộn');
  ok(iRead >= 0 && iCss >= 0 && iRead < iCss,
    'scrollUI phải đọc chiều cao trang TRƯỚC khi ghi --pg, cùng lý do');
  ok(/requestAnimationFrame/.test(su) && /if \(tick\) return/.test(su),
    'scrollUI phải dồn về một lần mỗi khung hình bằng requestAnimationFrame + cờ tick');
  ok(/addEventListener\('scroll',\s*run,\s*\{\s*passive:\s*true\s*\}\)/.test(su),
    'listener cuộn của scrollUI phải { passive: true } — không passive thì trình duyệt phải chờ JS trước khi cho cuộn một pixel');
}

/* ---------- 1+2+3. handler cuộn của trang đọc ---------- */
const rsAt = STORY.indexOf("window.addEventListener('scroll'");
ok(rsAt >= 0, 'không thấy listener cuộn trong src/cz-story.js');
if (rsAt >= 0) {
  const closeAt = STORY.indexOf('{ passive: true });', rsAt);
  ok(closeAt > rsAt, 'listener cuộn của trang đọc phải kết thúc bằng { passive: true }');
  const rs = STORY.slice(rsAt, closeAt > rsAt ? closeAt : rsAt + 4000);
  const iRead = rs.indexOf('scrollHeight');
  const iWrite = rs.indexOf("classList.add('rd-hide')");
  ok(iRead >= 0 && iWrite >= 0 && iRead < iWrite,
    'handler trang đọc phải ĐỌC scrollHeight TRƯỚC khi thêm class rd-hide — chú thích trong chính hàm đó đã nói "dồn về một lần đọc-ghi duy nhất để không tính lại bố cục thừa", mã mà ghi trước đọc sau là làm ngược lời nó');
  ok(/requestAnimationFrame/.test(rs) && /if \(!reading \|\| rdTick\) return/.test(rs),
    'handler trang đọc phải dồn về một lần mỗi khung hình bằng requestAnimationFrame + cờ rdTick');
}

/* ---------- 3. resize phải được gộp, không gọi thẳng paintInk ---------- */
ok(STORY.indexOf("addEventListener('resize', paintInk)") < 0,
  "resize không được gọi thẳng paintInk: paintInk ĐỌC offsetLeft/offsetWidth rồi VIẾT transform, mà resize bắn hàng chục lần một lượt kéo cửa sổ ⇒ dàn trang lại liên tục");
const rzAt = STORY.indexOf("addEventListener('resize'");
ok(rzAt >= 0, 'mất listener resize — thanh mực dưới tab sẽ không cập nhật khi đổi cỡ cửa sổ');
if (rzAt >= 0) {
  const rz = STORY.slice(rzAt, rzAt + 400);
  ok(/requestAnimationFrame/.test(rz), 'listener resize phải gộp về một lần mỗi khung hình bằng requestAnimationFrame');
  ok(/if \(inkTick\) return/.test(rz), 'listener resize phải có cờ tick để bỏ qua các lần bắn thừa trong cùng khung hình');
}

/* ---------- 4. fetch do người bấm phải có mốc thời gian ---------- */
ok(/AbortController/.test(STORY),
  'cổng mật mã phải có AbortController: không có mốc thời gian thì một yêu cầu treo để nút ở trạng thái chờ mãi mãi, người đọc chỉ còn cách tải lại trang');
const abAt = STORY.indexOf('AbortController');
if (abAt >= 0) {
  const zone = STORY.slice(Math.max(0, abAt - 400), abAt + 1200);
  /* chuỗi phải đúng thứ tự: setTimeout → gọi .abort() → mốc 5–15 giây. Không dùng
     [^)]* vì setTimeout(function () {…}, 15000) có dấu ) ở giữa. */
  const mo = zone.match(/setTimeout\([\s\S]{0,120}?\.abort\(\)[\s\S]{0,60}?\b(1[0-9]{4}|[5-9]000)\b/);
  ok(!!mo, 'AbortController phải đi kèm một mốc thời gian thật (5–15 giây) và mốc đó phải dẫn tới lệnh abort(); thấy: '
    + (zone.match(/setTimeout\([\s\S]{0,80}/) || ['<không có setTimeout>'])[0].replace(/\s+/g, ' '));
  ok(/signal:/.test(zone), 'phải truyền signal vào fetch, nếu không AbortController chỉ là vật trang trí');
  ok(/\.abort\(\)/.test(zone), 'phải thật sự gọi abort() khi hết giờ');
}
ok(/setAttribute\('aria-disabled'/.test(STORY) && !/go\.disabled = true/.test(STORY),
  'nút chờ phải dùng aria-disabled, không dùng disabled thật — disabled đẩy nút ra khỏi thứ tự Tab nên người dùng bàn phím mất luôn chỗ bấm');
ok(/if \(busy\) return/.test(STORY), 'phải có cờ busy chặn bấm đúp, vì aria-disabled không tự chặn như disabled');

/* ---------- bản build ở thư mục gốc ---------- */
const bApp = read('cz-app.js');
const bStory = read('cz-story.js');
ok(/passive:!0/.test(bApp) || /passive:true/.test(bApp), 'bản build cz-app.js rơi mất passive của listener cuộn');
ok(/passive:!0/.test(bStory) || /passive:true/.test(bStory), 'bản build cz-story.js rơi mất passive của listener cuộn');
ok(/AbortController/.test(bStory), 'bản build cz-story.js rơi mất mốc thời gian của cổng mật mã');

const out = {
  errors0,
  checked: 'độ mượt & ổn định: cả hai handler cuộn ĐỌC trước VIẾT sau (so vị trí lệnh trong nguồn),'
    + ' cả hai { passive: true } và dồn về một lần mỗi khung hình,'
    + ' resize gộp qua requestAnimationFrame + cờ tick chứ không gọi thẳng paintInk,'
    + ' fetch cổng mật mã có AbortController + signal + mốc thời gian,'
    + ' aria-disabled thay disabled thật và có cờ busy chặn bấm đúp,'
    + ' bản build còn đủ passive/AbortController',
};
console.log(JSON.stringify(out, null, 1));
if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }
process.exit(0);

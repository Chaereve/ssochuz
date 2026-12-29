#!/usr/bin/env node
/* ============================================================================
   NAV ADMIN = NAV TRANG CHỦ (09/12/2026)
   ----------------------------------------------------------------------------
   Chủ trang: “Nav bar admin phải giống trang chủ nha.”
   Trước bản này admin là NGÔN NGỮ THỨ HAI: nhãn nhóm serif THƯỜNG 12px, kẻ tóc
   dưới TỪNG HÀNG mục, nhóm cách nhau 10px, hàng 36px, chữ 13px. Bên nav đọc
   (src/cz.css) đã chốt phương án C + nhãn B3: nhãn serif IN HOA 11px/700/.12em,
   kẻ chạy từ sau CHỮ NHÃN ra mép (::after), KHÔNG kẻ dưới hàng, hàng 44px, chữ
   15px/500, mục đang xem = chữ son + vạch 2px inset (không nền).
   Bài này đọc SỐ ĐO trong hai tệp CSS và bắt chúng phải bằng nhau — sửa một
   bên mà quên bên kia là đỏ ngay, không cần mở trình duyệt.
   Chạy: node tests/t_nav_parity.js
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };

const PUB = read('src/cz.css');
const ADM = read('mockup/ssochuz-admin-mockup.html');

/* Đọc CSS thành danh sách luật {sel, body, media}. Regex thuần không làm được
   việc này: '.mnav .nav-cap' cũng khớp bên trong chuỗi bộ chọn dài, và luật
   trong @media khai sau sẽ đè kết quả. Ở đây quét theo độ sâu ngoặc, đánh dấu
   luật nào nằm trong @media để bản kiểm chỉ so SỐ ĐO GỐC. */
function rules(css) {
  const out = []; let i = 0, buf = '', stack = [];
  while (i < css.length) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') { const j = css.indexOf('*/', i + 2); i = j < 0 ? css.length : j + 2; continue; }
    if (c === '{') {
      const prelude = buf.trim(); buf = '';
      const inMedia = stack.some((x) => x.media);
      if (prelude[0] === '@') stack.push({ media: inMedia || /@(media|supports|container)/.test(prelude), at: true });
      else { stack.push({ media: inMedia, at: false, sel: prelude }); out.push({ sel: prelude, body: '', media: inMedia }); }
      i++; continue;
    }
    if (c === '}') { stack.pop(); buf = ''; i++; continue; }
    const top = stack[stack.length - 1];
    if (top && !top.at) out[out.length - 1].body += c; else buf += c;
    i++;
  }
  return out.map((r) => ({ sel: r.sel, media: r.media, body: r.body.replace(/\s+/g, ' ').trim() }));
}
/* Luật GỐC (ngoài @media) khai đúng bộ chọn này. */
function body(css, sel) {
  const want = sel.replace(/\s+/g, ' ').trim();
  const hit = rules(css).filter((r) => !r.media && r.sel.replace(/\s+/g, ' ').trim() === want);
  return hit.length ? hit[hit.length - 1].body : null;
}

const has = (decl, ...parts) => !!decl && parts.every((p) => decl.replace(/\s/g, '').indexOf(p.replace(/\s/g, '')) >= 0);

/* ---------- 1. NHÃN NHÓM: cùng font, cùng cỡ, cùng chữ hoa, cùng màu bậc ---------- */
const pubCap = body(PUB, '.mnav .nav-cap');
const admCap = body(ADM, '.nav-group>.lb');
ok(!!pubCap && !!admCap, 'phải tìm thấy cả .mnav .nav-cap (nav đọc) lẫn .nav-group>.lb (nav admin)');
for (const [k, v] of [['font-size', 'font-size:11px'], ['font-weight', 'font-weight:700'],
  ['letter-spacing', 'letter-spacing:.12em'], ['text-transform', 'text-transform:uppercase'],
  ['display', 'display:flex'], ['gap', 'gap:10px']]) {
  ok(has(pubCap, v), 'nav đọc: nhãn nhóm phải có ' + k + ' = ' + v.split(':')[1]);
  ok(has(admCap, v), 'nav admin: nhãn nhóm phải có ' + k + ' = ' + v.split(':')[1] + ' (thấy: ' + admCap + ')');
}
/* Màu nhãn: hai panel dùng token khác nhau vì chủ trang đã BÁC bậc --dim ở nav
   admin (“title phân loại còn bị dìm quá”), nên không thể đòi cùng tên token.
   Khoá điều thật sự quan trọng: nhãn phải MỜ HƠN chữ mục nhưng vẫn là chữ đọc
   được — tức không dùng bậc sáng nhất (--txt). */
ok(/(^|[;\s])color:\s*var\(--mut\)/.test(pubCap || ''), 'nav đọc: nhãn nhóm ở bậc --mut (thấy: ' + pubCap + ')');
ok(/(^|[;\s])color:\s*var\(--(dim|mut)\)/.test(admCap || '') && !/color:\s*var\(--txt\)/.test(admCap || ''),
  'nav admin: nhãn nhóm phải ở bậc mờ (--dim/--mut), không được nâng lên --txt (thấy: ' + admCap + ')');
ok(has(pubCap, 'margin:26px 8px 8px') && has(admCap, 'margin:26px 8px 8px'),
  'nhịp nhãn giống nhau: 26px trên / 8px dưới / 8px lề — nhóm ngăn nhau bằng CHÍNH nhãn');

/* ---------- 2. KẺ NGĂN NHÓM: nằm ở ::after của NHÃN, không ở hàng mục ---------- */
const pubLine = body(PUB, '.mnav .nav-cap::after');
const admLine = body(ADM, '.nav-group>.lb::after');
ok(!!pubLine && !!admLine, 'cả hai panel phải có kẻ ::after trên nhãn');
ok(has(pubLine, 'flex:1 1 auto', 'height:1px', 'background:var(--bd)'), 'nav đọc: kẻ ::after chạy hết phần còn lại');
ok(has(admLine, 'flex:1 1 auto', 'height:1px', 'background:var(--bd)'), 'nav admin: kẻ ::after phải Y HỆT (thấy: ' + admLine + ')');
ok(!/\.nav-group>\.nav-item:last-of-type\s*\{\s*border-bottom/.test(ADM),
  'nav admin KHÔNG được kẻ dưới hàng cuối của nhóm (lỗi “title phân loại bị dìm” đã sửa ở nav đọc)');
const admGrpNext = body(ADM, '.nav-group+.nav-group');
ok(admGrpNext === null || has(admGrpNext, 'margin-top:0'),
  'nav admin không tự thêm khoảng giữa nhóm — nhịp do nhãn lo (thấy: ' + admGrpNext + ')');

/* ---------- 3. HÀNG MỤC: 44px, chữ 15px/500, icon 17px, gap 12px ---------- */
const pubItem = body(PUB, '.mnav a, #czAuthM');
const admItem = body(ADM, '.nav-item');
ok(has(pubItem, 'min-height:44px', 'font-size:15px', 'font-weight:500', 'gap:12px', 'padding:0 8px'),
  'nav đọc: hàng mục 44px · chữ 15px/500 (qua font:) · gap 12px · đệm 8px (thấy: ' + pubItem + ')');
/* nav admin khai SONG SONG font-size/font-weight (dễ đọc hơn shorthand), nav
   đọc khai trong `font:`. Chuẩn hoá: đòi '500' + '15px' ở đâu đó trong luật. */
/* admin khai shorthand `font:500 15px/1` ⇒ chuẩn hoá về cùng dạng để so */
ok(has(admItem.replace(/font:\s*500\s+15px\/1/, 'font-size:15px;font-weight:500'),
  'min-height:44px', 'font-size:15px', 'font-weight:500', 'gap:12px', 'padding:0 8px'),
  'nav admin: hàng mục phải cùng số đo (thấy: ' + admItem + ')');
ok(has(body(ADM, '.nav-item .ic'), 'width:17px', 'height:17px'), 'nav admin: icon 17px như .mnav a .i');

/* ---------- 4. MỤC ĐANG XEM: chữ son + vạch 2px inset, không nền ---------- */
/* nav đọc khai trạng thái này bằng HAI luật (.mnav a.on, #czAuthM.on chung một
   luật; luật thứ hai chỉ thêm box-shadow) ⇒ gộp mọi luật khai .mnav a.on. */
const pubOn = rules(PUB).filter((r) => !r.media && /(^|,\s*)\.mnav a\.on\s*(,|$)/.test(r.sel))
  .map((r) => r.body).join(' ; ');
const admOn = body(ADM, '.nav-item.on');
const admNav = body(ADM, '.nav-item');
ok(has(pubOn, 'color:var(--acc)', 'box-shadow:inset 2px 0 0 var(--acc)', 'background:transparent', 'font-weight:700'),
  'nav đọc: đang xem = chữ son + vạch 2px inset + 700, không nền (thấy: ' + pubOn + ')');
ok(has(admOn, 'color:var(--acc)', 'background:transparent', 'font-weight:700', 'box-shadow:inset 2px 0 0 var(--acc)'),
  'nav admin: đang xem = chữ son + vạch 2px inset + 700, không nền — y hệt mnav trang chủ (thấy: ' + admOn + ')');
/* 29/12/2026 (vòng 19) — owner chốt "sidebar admin giống sidebar trang chủ":
   vạch 2px inset quay lại cho admin vì "dấu ngoặc" 09/12 hoá ra do
   border-radius:8px cắt đầu vạch, không phải do kỹ thuật inset; nay
   .nav-item border-radius:0. Parity khoá ĐÚNG kỹ thuật mnav (inset 2px +
   radius 0) và cấm vạch vẽ bằng ::before. */
ok(has(admNav, 'border-radius:0'),
  'nav admin: hàng border-radius:0 — vạch 2px inset thẳng tuyệt đối (thấy: ' + admNav + ')');
ok(ADM.indexOf('.nav-item.on::before{') === -1,
  'nav admin: không còn luật .nav-item.on::before (pill) — vạch chỉ do box-shadow inset vẽ như mnav');

/* ---------- 5. ĐỆM VÙNG CUỘN + nhịp dòng ---------- */
ok(has(body(PUB, '.mnav nav'), 'gap:2px'), 'nav đọc: nhịp dòng 2px');
ok(has(body(ADM, '.nav-group'), 'gap:2px'), 'nav admin: nhịp dòng 2px');
ok(has(body(ADM, '.side-scroll'), 'padding:6px 12px 12px'), 'nav admin: đệm vùng cuộn 6/12/12 như .mnav nav');

if (loi) { console.error('\n' + loi + ' lỗi.'); process.exit(1); }
console.log(JSON.stringify({ bai: 't_nav_parity.js', dat: 1, loi: 0,
  ghiChu: 'nav admin = nav trang chủ: nhãn 11px/700/.12em in hoa + kẻ ::after, hàng 44px/chữ 15px/500/icon 17px, đang xem = son + vạch 2px, nhịp 2px, không kẻ dưới hàng' }, null, 1));

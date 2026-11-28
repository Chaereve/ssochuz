#!/usr/bin/env node
/* ==========================================================================
   t_wcag_tokens.js — KHOÁ SỐ ĐO TRỢ NĂNG của đợt rà WCAG 2.2 thành kiểm thử.
   --------------------------------------------------------------------------
   Bối cảnh: docs/reports/BAO-CAO-RA-SOAT-UI-WCAG-2-2.md chốt hàng loạt mốc
   (vòng focus 7,16:1 · mép điều khiển 3,67–3,80:1 · mực tối trên nền son
   6,75–8,70:1 · sàn chữ 10px …) nhưng trước giờ KHÔNG bài nào giữ chúng:
   đổi một mã màu trong :root là mọi con số trong báo cáo âm thầm sai lại.
   Bài này đọc token thẳng từ src/cz.css, TỰ TÍNH tương phản theo công thức
   WCAG (độ chói tương đối + tỉ số (L1+.05)/(L2+.05)) rồi so với ngưỡng AA,
   nên không hard-code tỉ số: sửa màu là số đo được tính lại ngay.

   Kiểm:
     1. token mới của đợt rà phải tồn tại; token ma đã xoá phải KHÔNG quay lại
        (--fg, --mono, --rd-dim từng được var() mà không ai khai báo);
     2. cặp CHỮ ≥ 4.5:1 (SC 1.4.3) — kể cả chữ trên nền trạng thái đặc;
     3. cặp KHÔNG-CHỮ ≥ 3:1 (SC 1.4.11) — mép điều khiển --bd-ui trên cả ba nền
        đang dùng, bậc hover --bd-ui-hi, và vòng focus --ring;
     4. bộ token trang đọc body[data-rd] cũng phải đạt 4.5:1 (đọc truyện là màn
        nhìn lâu nhất, không được nới chuẩn);
     5. @media (prefers-contrast: more) phải NÂNG được chữ mờ và mép điều khiển
        lên ≥ 6:1 / ≥ 3:1 — bật chế độ đó mà không khác gì thì khối ấy vô nghĩa;
     6. sàn cỡ chữ: --fs-min ≥ 10px, --fs-kick ≥ --fs-min;
     7. bản build ở thư mục gốc phải còn đủ token (build không được làm rơi).
   Chạy: node tests/t_wcag_tokens.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const errors0 = [];
const ok = (cond, msg) => { if (!cond) errors0.push(msg); };

/* ---------- 0. đọc token theo khối (bóc chú thích, đếm ngoặc) ---------- */
const css = read('src/cz.css');
const bare = css.replace(/\/\*[\s\S]*?\*\//g, ' ');

function blockOf(re) {
  const m = re.exec(bare);
  if (!m) return null;
  const open = bare.indexOf('{', m.index + m[0].length - 1);
  if (open < 0) return null;
  let depth = 0;
  for (let j = open; j < bare.length; j++) {
    if (bare[j] === '{') depth++;
    else if (bare[j] === '}') { depth--; if (depth === 0) return bare.slice(open + 1, j); }
  }
  return null;
}
function tokens(body) {
  const out = {};
  if (!body) return out;
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) out[m[1]] = m[2].trim();
  return out;
}
const T_ROOT = tokens(blockOf(/:root\s*\{/));
const T_HC = tokens(blockOf(/@media\s*\(prefers-contrast:\s*more\)\s*\{/));
const T_RD = tokens(blockOf(/body\[data-rd\]\s*\{/));

/* ---------- 1. màu → {r,g,b,a}; giải var() một cấp; alpha thì phủ lên nền ---------- */
function parse(v, tk, depth) {
  if (!v || depth > 6) return null;
  v = String(v).trim();
  /* cho phép truyền thẳng TÊN token ('--bg') hoặc var(--bg) — đều quy về giá trị */
  if (/^--[\w-]+$/.test(v)) return parse(tk[v], tk, depth + 1);
  const ref = /^var\(\s*(--[\w-]+)/.exec(v);
  if (ref) return parse(tk[ref[1]], tk, depth + 1);
  let m = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(v);
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/i.exec(v);
  if (m) {
    let a = 1;
    if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }
  /* color-mix(in srgb, A p%, B) — kho dùng dạng này cho huy hiệu khoá/mật mã.
     Trộn tuyến tính trong sRGB theo đúng CSS Color 5; B là `transparent` thì
     chỉ hạ alpha (đường viền trong suốt), để hàm contrast() tự phủ lên nền. */
  const COLOR = '(?:var\\(\\s*--[\\w-]+\\s*\\)|#[\\da-f]{3,8}|[\\w-]+)';
  m = new RegExp('^color-mix\\(\\s*in\\s+srgb\\s*,\\s*(' + COLOR + ')\\s+([\\d.]+)%\\s*,\\s*('
    + COLOR + ')(?:\\s+([\\d.]+)%)?\\s*\\)$', 'i').exec(v);
  if (m) {
    let p1 = Math.min(100, Math.max(0, parseFloat(m[2]))) / 100;
    /* CSS Color 5: nếu vế hai cũng ghi % thì hai vế co giãn về tổng 100 */
    if (m[4] !== undefined) {
      const tot = p1 + Math.min(100, parseFloat(m[4])) / 100;
      if (tot > 0) p1 = p1 / tot;
    }
    const c1 = parse(m[1], tk, depth + 1);
    if (!c1) return null;
    if (/^transparent$/i.test(m[3])) return { r: c1.r, g: c1.g, b: c1.b, a: (c1.a === undefined ? 1 : c1.a) * p1 };
    const c2 = parse(m[3], tk, depth + 1);
    if (!c2) return null;
    const a1 = c1.a === undefined ? 1 : c1.a, a2 = c2.a === undefined ? 1 : c2.a;
    return {
      r: c1.r * p1 + c2.r * (1 - p1), g: c1.g * p1 + c2.g * (1 - p1), b: c1.b * p1 + c2.b * (1 - p1),
      a: a1 * p1 + a2 * (1 - p1),
    };
  }
  return null; /* currentColor / gradient: bài này không đoán */
}
const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
const WHITE = { r: 255, g: 255, b: 255, a: 1 };
/* fg có alpha thì PHỦ lên nền trước khi đo — đúng như trình duyệt vẽ */
function contrast(fgName, bgName, tk) {
  const bg = parse(bgName, tk, 0);
  const fg = parse(fgName, tk, 0);   /* nhận cả tên token lẫn giá trị color-mix(...) */
  if (!bg || !fg) return null;
  const a = fg.a === undefined ? 1 : fg.a;
  const f = { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) };
  const L1 = lum(f); const L2 = lum(bg);
  return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
}
const r2 = (n) => (n === null ? '—' : n.toFixed(2));

/* ---------- 2. token phải có / không được quay lại ---------- */
const REQUIRED = ['--bg', '--surf', '--surf2', '--txt', '--mut', '--dim', '--acc', '--bd', '--bd2',
  '--bd-ui', '--bd-ui-hi', '--on-acc', '--acc-deep', '--bad-deep', '--new-deep', '--err', '--gold',
  '--ring', '--ring-halo', '--fs-min', '--fs-kick'];
for (const t of REQUIRED) ok(!!T_ROOT[t], 'src/cz.css thiếu token ' + t + ' trong :root');
for (const t of ['--fg', '--mono', '--rd-dim']) {
  ok(!T_ROOT[t], 'token ma ' + t + ' quay lại :root — nó từng được var() mà không ai khai báo');
  ok(!new RegExp('var\\(\\s*' + t.replace('-', '\\-') + '\\b').test(bare),
    'còn chỗ var(' + t + ') trong src/cz.css mà token không được khai báo');
}
for (const t of ['--rd-bg', '--rd-tx', '--rd-mut', '--rd-acc']) {
  ok(!!T_RD[t], 'body[data-rd] thiếu token trang đọc ' + t);
}
ok(!/--rd-bg:/.test(read('src/cz-reader.css')), 'cz-reader.css khai báo lại --rd-bg (hai nguồn token sẽ lệch nhau)');

/* ---------- 3. CHỮ ≥ 4.5:1 (SC 1.4.3 AA) ---------- */
const TEXT_PAIRS = [
  ['--txt', '--bg', 4.5, 'chữ chính'],
  ['--mut', '--bg', 4.5, 'chữ phụ'],
  ['--dim', '--bg', 4.5, 'chữ mờ nhất (bản cũ #837a6d chỉ 3,8–4,1:1)'],
  ['--acc', '--bg', 4.5, 'chữ nhấn hồng'],
  ['--err', '--bg', 4.5, 'chữ báo lỗi'],
  ['--gold', '--bg', 4.5, 'chữ chốt mật mã / bản khoá'],
  ['--ok', '--bg', 4.5, 'chữ trạng thái đạt'],
  ['--warn', '--bg', 4.5, 'chữ trạng thái cảnh báo'],
  ['--bad', '--bg', 4.5, 'chữ trạng thái nguy hiểm'],
];
const ON_SOLID = [
  ['--on-acc', '--acc', 4.5, 'mực tối trên nền son (nút chính)'],
  ['--on-acc', '--bad', 4.5, 'mực tối trên nền nguy hiểm'],
  ['--on-acc', '--ok', 4.5, 'mực tối trên nền đạt'],
  ['--on-acc', '--warn', 4.5, 'mực tối trên nền cảnh báo'],
];
const WHITE_ON_DEEP = [
  ['--acc-deep', 4.5, 'chữ TRẮNG trên --acc-deep (khi thiết kế cần giữ trắng)'],
  ['--bad-deep', 4.5, 'chữ TRẮNG trên --bad-deep'],
  ['--new-deep', 4.5, 'chữ TRẮNG trên --new-deep (băng NEW, nhãn 18+)'],
];
const measured = {};
for (const [fg, bg, min, label] of TEXT_PAIRS.concat(ON_SOLID)) {
  const c = contrast(fg, bg, T_ROOT);
  measured[fg + ' / ' + bg] = r2(c);
  ok(c !== null, 'không đo được ' + fg + ' trên ' + bg + ' (' + label + ') — giá trị token không phải màu đơn');
  ok(c !== null && c >= min, label + ': ' + fg + ' trên ' + bg + ' chỉ ' + r2(c) + ':1, cần ≥ ' + min + ':1');
}
for (const [bg, min, label] of WHITE_ON_DEEP) {
  const b = parse(bg, T_ROOT, 0);
  const c = b ? (Math.max(lum(WHITE), lum(b)) + 0.05) / (Math.min(lum(WHITE), lum(b)) + 0.05) : null;
  measured['trắng / ' + bg] = r2(c);
  ok(c !== null && c >= min, label + ': chỉ ' + r2(c) + ':1, cần ≥ ' + min + ':1');
}

/* ---------- 4. KHÔNG-CHỮ ≥ 3:1 (SC 1.4.11 AA) ---------- */
const UI_PAIRS = [
  ['--bd-ui', '--bg', 3, 'mép điều khiển trên nền trang'],
  ['--bd-ui', '--surf', 3, 'mép điều khiển trên mặt thẻ'],
  ['--bd-ui', '--surf2', 3, 'mép điều khiển trên ô nhập'],
  ['--bd-ui-hi', '--bg', 3, 'mép điều khiển bậc đang trỏ (hover) trên nền trang'],
  /* khi trỏ thì nền điều khiển đổi sang --surf3, nên mép phải đo trên CHÍNH nền
     đó (báo cáo ghi 5,9:1 cho cặp này; trên --bg thì được 6,9:1) */
  ['--bd-ui-hi', '--surf3', 3, 'mép điều khiển bậc đang trỏ trên nền hover --surf3'],
  ['--bd-ui', '--surf3', 3, 'mép điều khiển trên nền hover --surf3'],
  ['--ring', '--bg', 3, 'vòng focus (SC 2.4.7 / 2.4.11)'],
  ['--acc', '--bg', 3, 'màu nhấn khi dùng làm viền trạng thái chọn'],
];
for (const [fg, bg, min, label] of UI_PAIRS) {
  const c = contrast(fg, bg, T_ROOT);
  measured['[ui] ' + fg + ' / ' + bg] = r2(c);
  ok(c !== null && c >= min, label + ': ' + fg + ' trên ' + bg + ' chỉ ' + r2(c) + ':1, cần ≥ ' + min + ':1');
}

/* ---------- 5. token trang đọc ≥ 4.5:1 ---------- */
const RD_PAIRS = [['--rd-tx', '--rd-bg', 4.5, 'chữ trang đọc'], ['--rd-mut', '--rd-bg', 4.5, 'chữ phụ trang đọc'],
  ['--rd-acc', '--rd-bg', 4.5, 'chữ nhấn trang đọc']];
for (const [fg, bg, min, label] of RD_PAIRS) {
  const c = contrast(fg, bg, T_RD);
  measured['[đọc] ' + fg + ' / ' + bg] = r2(c);
  ok(c !== null && c >= min, label + ': ' + fg + ' trên ' + bg + ' chỉ ' + r2(c) + ':1, cần ≥ ' + min + ':1');
}

/* ---------- 6. prefers-contrast: more phải NÂNG chuẩn ---------- */
const hc = Object.assign({}, T_ROOT, T_HC);
ok(!!T_HC['--bd-ui'], '@media (prefers-contrast: more) không nâng --bd-ui');
ok(!!T_HC['--dim'] && !!T_HC['--mut'], '@media (prefers-contrast: more) không nâng --dim/--mut (chữ mờ)');
for (const bg of ['--bg', '--surf', '--surf2']) {
  const c = contrast('--bd-ui', bg, hc);
  measured['[hc] --bd-ui / ' + bg] = r2(c);
  ok(c !== null && c >= 3, 'tương phản cao: --bd-ui trên ' + bg + ' chỉ ' + r2(c) + ':1, cần ≥ 3:1');
}
for (const t of ['--dim', '--mut']) {
  const c = contrast(t, '--bg', hc);
  const cBase = contrast(t, '--bg', T_ROOT);
  measured['[hc] ' + t + ' / --bg'] = r2(c);
  ok(c !== null && c >= 6, 'tương phản cao: ' + t + ' trên --bg chỉ ' + r2(c) + ':1, cần ≥ 6:1');
  ok(c !== null && cBase !== null && c > cBase,
    'tương phản cao: ' + t + ' (' + r2(c) + ':1) không cao hơn bản thường (' + r2(cBase) + ':1) — khối @media vô tác dụng');
}
ok(/@media\s*\(forced-colors:\s*active\)/.test(bare),
  'thiếu khối @media (forced-colors: active) — Windows High Contrast sẽ tự tô lại màu');

/* ---------- 7. sàn cỡ chữ ---------- */
const px = (v) => { const m = /([\d.]+)px/.exec(v || ''); return m ? parseFloat(m[1]) : null; };
const fsMin = px(T_ROOT['--fs-min']); const fsKick = px(T_ROOT['--fs-kick']);
ok(fsMin !== null && fsMin >= 10, '--fs-min phải ≥ 10px, đang là ' + T_ROOT['--fs-min']);
ok(fsKick !== null && fsMin !== null && fsKick >= fsMin, '--fs-kick (' + T_ROOT['--fs-kick'] + ') phải ≥ --fs-min (' + T_ROOT['--fs-min'] + ')');

/* ---------- 8. bản build không được làm rơi token ---------- */
const built = read('cz.css');
for (const t of ['--bd-ui', '--bd-ui-hi', '--on-acc', '--acc-deep', '--bad-deep', '--new-deep', '--ring', '--fs-min', '--fs-kick']) {
  ok(built.includes(t + ':'), 'bản build cz.css rơi mất token ' + t + ' — chạy lại npm run build');
}

/* ---------- 9. cặp màu THẬT dựng bằng color-mix (không chỉ token trần) ----------
   .pill.lock (huy hiệu truyện khoá / chốt mật mã) không dùng thẳng --gold mà trộn
   color-mix: chữ = 75% --gold + 25% --txt, nền = 16% --gold + 84% --surf2, viền
   = 35% --gold trong suốt. Đo token trần sẽ ra 7,78:1 và bỏ lọt cặp thật 6,01:1. */
const LOCK_TXT = 'color-mix(in srgb, var(--gold) 75%, var(--txt))';
const LOCK_BG = 'color-mix(in srgb, var(--gold) 16%, var(--surf2))';
const LOCK_BD = 'color-mix(in srgb, var(--gold) 35%, transparent)';
const cLockTxt = contrast(LOCK_TXT, LOCK_BG, T_ROOT);
const cLockBd = contrast(LOCK_BD, LOCK_BG, T_ROOT);
measured['.pill.lock chữ / nền'] = r2(cLockTxt);
measured['.pill.lock viền / nền'] = r2(cLockBd);
ok(cLockTxt !== null && cLockTxt >= 4.5,
  'chữ .pill.lock trên nền của chính nó chỉ ' + r2(cLockTxt) + ':1, cần ≥ 4.5:1');
/* Viền của .pill.lock chỉ 1,84:1 và ĐƯỢC PHÉP như vậy: SC 1.4.11 chỉ đòi 3:1 cho
   "thông tin thị giác cần để NHẬN DIỆN điều khiển/trạng thái", còn huy hiệu này
   là nhãn tĩnh, đọc được nhờ chữ 6,01:1 trên nền tint — đường viền 1px là kẻ tóc
   trang trí, đúng nguyên tắc đã chốt ở mục 1.2 của báo cáo (--bd/--bd-soft không
   cần 3:1, chỉ --bd-ui mới cần). Vì thế chỉ ĐO và in ra, không bắt ngưỡng. */
ok(cLockBd !== null, 'không đo được viền color-mix của .pill.lock');
for (const src of [css, read('src/cz-reader.css')]) {
  ok(!/var\(\s*--gold\s*\)/.test(src.replace(/\/\*[\s\S]*?\*\//g, ' ')) || /--gold:/.test(src) || /--gold:/.test(css),
    'có chỗ gọi var(--gold) mà token không được khai báo ở đâu cả');
}

const out = {
  errors0,
  checked: 'token trợ năng WCAG 2.2 trong src/cz.css: ' + REQUIRED.length + ' token bắt buộc có mặt,'
    + ' 3 token ma không quay lại, ' + (TEXT_PAIRS.length + ON_SOLID.length) + ' cặp chữ ≥ 4.5:1,'
    + ' ' + WHITE_ON_DEEP.length + ' cặp chữ trắng trên nền đậm ≥ 4.5:1, ' + UI_PAIRS.length + ' cặp mép/vòng focus ≥ 3:1,'
    + ' ' + RD_PAIRS.length + ' cặp token trang đọc ≥ 4.5:1, chữ .pill.lock (color-mix thật) ≥ 4.5:1,'
    + ' prefers-contrast: more nâng thật,'
    + ' --fs-min ≥ 10px, bản build còn đủ token',
  tuongPhan: measured,
  sanChu: { '--fs-min': T_ROOT['--fs-min'], '--fs-kick': T_ROOT['--fs-kick'] },
};
console.log(JSON.stringify(out, null, 1));
if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }

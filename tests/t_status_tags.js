#!/usr/bin/env node
/* ĐỢT 1.30 · TAG TRẠNG THÁI / CỜ "MỚI" — khoá năm bệnh của hệ huy hiệu:
   1. Màu tag trạng thái từng là bốn mã literal rải trong luật .spill/.pill
      (#a9dcc0/#e7cd9a/#c3bce8 + một màu tím GẦN TRÙNG #d8d4ea cho pill.soon) —
      cùng một trạng thái hai nơi hai màu lệch nhau vài số thập phân. Nay về
      token --st-done/--st-run/--st-soon; mỗi mã chỉ được xuất hiện ĐÚNG MỘT lần
      trong cz.css (chỗ khai báo token).
   2. Băng dọc góc thẻ từng viết chữ tiếng Anh "NEW" — web chữ Việt toàn bộ.
      Nay là "MỚI" ở cả hai nơi render (thẻ lưới cz-app + truyện cùng tác giả cz-story).
   3. Mực trắng của băng/huy hiệu từng là #fff literal — nay là token --tx-inv.
   4. Từ vựng trạng thái mặt trước (STATUS_LABEL) phải khớp ĐÚNG bộ ba lựa chọn
      của bàn biên tập (stOpts trong admin.html) — lệch nhau là thẻ hiện một đằng,
      admin lọc một nẻo.
   5. Mọi biến thể tag có chữ phải có luật màu: .pill.lock ("Có mật mã"),
      .hb-st.done/.run/.soon (tag trên hero) — thiếu là chip hiện màu mặc định vô nghĩa.
   Chạy: node tests/t_status_tags.js  (không cần jsdom) */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };
const dem = (s, re) => (s.match(re) || []).length;

const CSS = read('src/cz.css');

/* ---------- 1. màu trạng thái phải là token, literal chỉ còn ở chỗ khai báo ---------- */
[['--st-done', '#a9dcc0'], ['--st-run', '#e7cd9a'], ['--st-soon', '#c3bce8']].forEach(([tok, hex]) => {
  ok(new RegExp(tok.replace('-', '\\-') + '\\s*:\\s*' + hex).test(CSS),
    'cz.css phải khai báo ' + tok + ': ' + hex + ' trong khối token');
  ok(dem(CSS, new RegExp(hex, 'gi')) === 1,
    hex + ' chỉ được xuất hiện đúng 1 lần (chỗ khai báo ' + tok + ') — thấy ' + dem(CSS, new RegExp(hex, 'gi')));
});
ok(!/#d8d4ea/i.test(CSS),
  'màu tím lệch #d8d4ea của .card .th .pill.soon phải bị gộp về --st-soon — cùng trạng thái "sắp" không được có hai sắc tím');
ok(/\.spill\.t-done \{ color: var\(--st-done\); \}/.test(CSS)
  && /\.spill\.t-run \{ color: var\(--st-run\); \}/.test(CSS)
  && /\.spill\.t-soon \{ color: var\(--st-soon\); \}/.test(CSS),
  'ba luật .spill.t-* phải đổ màu từ token --st-*');
ok(/\.card \.th \.pill\.soon \{ color: var\(--st-soon\); \}/.test(CSS),
  '.card .th .pill.soon phải dùng --st-soon');

/* ---------- 2+3. băng "MỚI" và mực trắng token ---------- */
for (const f of ['src/cz-app.js', 'src/cz-story.js']) {
  const s = read(f);
  ok(/nw-bookmark"><span>MỚI<\/span>/.test(s),
    f + ': băng dọc góc thẻ phải viết "MỚI" — chữ tiếng Anh "NEW" vi phạm quy tắc Việt-only');
  ok(!/nw-bookmark[^>]*><span>NEW/.test(s), f + ': không được còn băng "NEW" tiếng Anh');
}
ok(/--tx-inv\s*:\s*#fff/.test(CSS), 'cz.css phải khai báo --tx-inv: #fff (mực trắng trên nền đậm)');
ok(/\.nw-bookmark \{[^}]*color: var\(--tx-inv\)/.test(CSS.replace(/\n/g, ' ')) ||
   /\.nw-bookmark \{[\s\S]{0,220}?color: var\(--tx-inv\)/.test(CSS),
  'băng .nw-bookmark phải dùng var(--tx-inv), không phải #fff literal');
ok(/\.badge-newchap \{ background: var\(--new-deep\); color: var\(--tx-inv\);/.test(CSS),
  'huy hiệu chương mới .badge-newchap phải dùng var(--tx-inv)');

/* ---------- 4. từ vựng trạng thái trước/sau phải khớp nhau ---------- */
const APP = read('src/cz-app.js');
const mLab = APP.match(/var STATUS_LABEL = \{ done: '([^']+)', run: '([^']+)', soon: '([^']+)' \}/);
ok(mLab, 'cz-app.js phải còn STATUS_LABEL ba khoá done/run/soon');
const ADM = read('admin.html');
const mOpts = ADM.match(/var stOpts=\[([^\]]+)\]/);
ok(mOpts, 'admin.html phải còn danh sách stOpts');
if (mLab && mOpts) {
  const opts = mOpts[1].split(',').map((x) => x.trim().replace(/^'|'$/g, ''));
  const labs = [mLab[1], mLab[2], mLab[3]];
  const thieu = labs.filter((l) => opts.indexOf(l) < 0);
  ok(thieu.length === 0,
    'nhãn trạng thái mặt web phải trùng khớp lựa chọn của bàn biên tập — lệch: ' + JSON.stringify(thieu)
    + ' (web: ' + JSON.stringify(labs) + ' · admin: ' + JSON.stringify(opts) + ')');
}

/* ---------- 5. chữ băng "MỚI" phải xoay như gáy sách ---------- */
ok(/\.nw-bookmark > span \{ writing-mode: vertical-rl; text-orientation: mixed;/.test(CSS),
  'chữ băng .nw-bookmark phải xoay 90° như gáy sách (text-orientation: mixed) — '
  + 'kiểu xếp đứng upright từng làm nát dấu của chữ "Ớ" ở 10px');
ok(!/text-orientation: upright/.test(CSS), 'không được còn text-orientation: upright cho băng tiếng Việt có dấu');

/* ---------- 6. mọi biến thể tag có chữ phải có luật màu ---------- */
ok(/\.pill\.lock \{ background:/.test(CSS), '.pill.lock ("Có mật mã") phải có luật màu riêng');
['done', 'run', 'soon'].forEach((t) =>
  ok(new RegExp('\\.hero \\.hb-st\\.' + t + ' \\{ color:').test(CSS),
    'tag hero .hb-st.' + t + ' phải có luật màu — thiếu là hiện màu mặc định vô nghĩa'));

console.log(JSON.stringify({
  errors: loi,
  checked: 'tag trạng thái dùng token --st-* (không literal rải rác, gộp sắc tím lệch); băng góc thẻ viết "MỚI" chứ không "NEW"; mực trắng --tx-inv; STATUS_LABEL khớp stOpts của admin; pill.lock + hb-st đủ luật màu; chữ băng MỚI xoay như gáy sách chứ không xếp đứng upright'
}, null, 1));
process.exit(loi ? 1 : 0);

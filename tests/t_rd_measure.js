#!/usr/bin/env node
/* ==========================================================================
   t_rd_measure.js — ĐỘ DÀI DÒNG CỦA TRANG ĐỌC (§1.41)
   --------------------------------------------------------------------------
   Bối cảnh: §1.40 đổi chữ trang đọc từ serif của HỆ ĐIỀU HÀNH sang Literata tự
   host. Cùng một cột 720px, chữ mới đo ra ~78 ký tự/dòng trên chính văn bản
   trong data/book — ngoài dải 60–75 mà cả Material 3 (45–75, khuyến nghị ~65)
   lẫn Butterick's Practical Typography (45–90, "sweet spot" 60–70) nêu. Trước
   đó không ai biết con số này vì serif hệ thống mỗi máy một advance khác nhau;
   tự host thì đo được, và đo được thì phải khoá lại.
   §1.41 hạ cột mặc định 720 → 680px (không đổi --rd-size 18px: đổi cỡ chữ để
   cứu độ dài dòng sẽ kéo theo cả thang bốn mức người đọc đang dùng).

   Bài này giữ bốn điều, đều đọc từ tệp thật:
     1. MỘT CON SỐ Ở MỌI NƠI: mặc định cột đọc xuất hiện ở 5 tệp nguồn và 4 bản
        build (token, fallback var(), RD_DEF, ba nhánh mặc định trong cz-story,
        khung xem trước của admin). Lệch nhau một chỗ là trang hiện cột rộng cũ
        trong lúc JS tưởng đang đặt cột mới — lỗi kiểu này không ai nhìn thấy.
        §1b khoá y như vậy cho BA ĐẠI LƯỢNG KHÁC CỦA TRANG ĐỌC: --rd-size /
        --rd-line / --rd-para (ca gốc: token khai --rd-line 1.8 trong khi mọi
        mặc định của JS là 1.85 — một nhịp dàn trang nhỏ ở lần vẽ đầu MỌI trang
        đọc; token nay đã đổi thành 1.85);
     2. DẢI 60–75 KÝ TỰ/DÒNG: tính lại từ --rd-size, lề .rtext và advance trung
        bình ĐÃ ĐO của Literata, cho cả ba mức Hẹp/Vừa/Rộng. Ai nới cột hoặc tăng
        cỡ chữ mà không tính lại là đỏ ngay, kèm con số để biết đang ở đâu.
     3. CẤU HÌNH ĐÃ LƯU TRONG MÁY NGƯỜI ĐỌC: máy còn width:720 là máy CHƯA TỪNG
        chỉnh cột (720 là mặc định cũ) nên phải rơi về mặc định mới; máy còn 900
        là máy ĐÃ chọn "Rộng" nên phải sang mức "Rộng" mới — để nguyên thì không
        nút nào trong bảng cài đặt đang sáng; mức 640 không đổi thì không được đụng.
     4. BẢN BUILD PHỤC VỤ KHÁCH: khách không đọc src/, nên mọi khẳng định trên
        phải đúng lại một lần trên tệp đã rút gọn ở thư mục gốc.

   Chạy: node tests/t_rd_measure.js   (không cần jsdom)
   ========================================================================== */
'use strict';
const { read } = require('./mk');

const errors0 = [];
const ok = (c, m) => { if (!c) errors0.push(m); };
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^[ \t]*\/\/.*$/gm, ' ');

/* ---------------------------------------------------------------------------
   SỐ ĐO GỐC — ba đại lượng lấy từ tệp, không hard-code:
   · ADV: advance trung bình của chữ THƯỜNG trong Literata, đo bằng fontTools trên
     chính 1.283 chương của data/book (gộp cmap+hmtx của cả hai bộ latin và
     vietnamese, vì đo một bộ đơn lẻ thì hmtx thiếu nửa bảng chữ cái và cho kết
     quả sai hẳn: 0,437 hoặc 0,305 thay vì 0,479). Đơn vị: em.
     Đây là ĐẦU VÀO duy nhất không đọc được từ tệp trong repo (cần fontTools) —
     ghi ở đây kèm cách đo để ai đổi font thì đo lại đúng cách đó.
   · size: --rd-size của src/cz.css   · pad: lề ngang của .rtext
   ------------------------------------------------------------------------- */
const ADV = 0.479;
const BAND = [60, 75];          /* Material 3 45–75 · Butterick 60–70 "sweet spot" */

const CSS_SRC = strip(read('src/cz.css'));
const RCSS_SRC = strip(read('src/cz-reader.css'));
const APP_SRC = strip(read('src/cz-app.js'));
const STORY_SRC = strip(read('src/cz-story.js'));
const ACSS_SRC = strip(read('src/admin/styles/admin.css'));

const num = (re, s, ten) => {
  const m = re.exec(s);
  ok(!!m, 'không đọc được ' + ten + ' — biểu thức chính quy trong t_rd_measure.js đã lệch khỏi mã nguồn');
  return m ? Number(m[1]) : NaN;
};
/* matchAll đòi cờ g; vài biểu thức bên dưới chỉ cần một kết quả nên viết không cờ —
   tự thêm cờ còn hơn bắt người sửa sau này nhớ luật đó. */
const all = (re, s) => [...s.matchAll(re.global ? re : new RegExp(re.source, re.flags + 'g'))].map((m) => Number(m[1]));

const size = num(/--rd-size:\s*(\d+)px/, CSS_SRC, '--rd-size trong src/cz.css');
const rdw = num(/--rd-w:\s*(\d+)px/, CSS_SRC, '--rd-w trong src/cz.css');
const pads = all(/\.rtext \{[^}]*?padding:\s*\d+px (\d+)px/, CSS_SRC);
ok(pads.length === 1, 'mong đúng một luật .rtext khai lề ngang trong src/cz.css, thấy ' + pads.length);
const pad = pads[0];

/* ký tự/dòng = bề rộng cột CHỮ (bỏ lề) chia cho bề rộng trung bình một ký tự */
const cpl = (w) => Math.round((w - pad * 2) / (size * ADV));

/* ------------------------------------------------- 1. MỘT CON SỐ Ở MỌI NƠI */
/* Mỗi nơi khai mặc định cột đọc đều phải ra ĐÚNG một giá trị. Gom hết vào một
   tập rồi đòi tập đó có một phần tử: thêm một chỗ khai nữa mà quên đồng bộ là
   tập phình ra và bài đỏ, không cần sửa biểu thức chính quy. */
const macDinh = [];
/* min: mỗi nguồn PHẢI góp ít nhất bấy nhiêu chỗ. Không có chốt này thì một biểu
   thức chính quy lệch khoảng trắng với mã nguồn sẽ bắt rỗng, con số tổng vẫn đẹp
   và nhánh đó âm thầm không còn được kiểm soát (đã xảy ra đúng như vậy lần đầu
   viết bài này: (s.width||680) không có khoảng trắng quanh ||). */
const them = (arr, o, min) => {
  ok(arr.length >= min, 'chỉ thấy ' + arr.length + '/' + min + ' chỗ khai cột đọc ở ' + o +
    ' — biểu thức chính quy của t_rd_measure.js đã lệch khỏi dạng mã nguồn, nhánh đó đang không được ai giữ');
  arr.forEach((v) => macDinh.push({ v, o }));
};

them(all(/var\(--rd-w,\s*(\d+)px\)/g, CSS_SRC), 'fallback var(--rd-w) trong src/cz.css', 1);
them(all(/var\(--rd-w,\s*(\d+)px\)/g, RCSS_SRC), 'fallback var(--rd-w) trong src/cz-reader.css', 4);
them(all(/min\(\s*(\d+)px,\s*var\(--rd-w/g, RCSS_SRC), 'chặn trên của .rnav trong src/cz-reader.css', 1);
const rdDef = (APP_SRC.match(/var RD_DEF = \{([\s\S]*?)\};/) || [])[1] || '';
ok(rdDef.length > 0, 'không đọc được RD_DEF trong src/cz-app.js');
them(all(/width:\s*(\d+)/g, rdDef), 'RD_DEF.width trong src/cz-app.js', 1);
const widthsSrc = (STORY_SRC.match(/var WIDTHS = \[([\s\S]*?)\];/) || [])[1] || '';
ok(widthsSrc.length > 0, 'không đọc được WIDTHS trong src/cz-story.js');
them(all(/setProperty\('--rd-w',\s*\(s\.width\s*\|\|\s*(\d+)\)/g, STORY_SRC), 'nhánh (s.width||…) đặt --rd-w trong src/cz-story.js', 1);
them(all(/key\s*===\s*'para'\s*\?\s*[\d.]+\s*:\s*(\d+)/g, STORY_SRC), 'mặc định khi thiếu khoá width trong src/cz-story.js', 1);
them(all(/CZ\.rdSet\(\{[^}]*width:\s*(\d+)/g, STORY_SRC), 'nút "Về mặc định" trong src/cz-story.js', 1);
/* khung xem trước trong bàn biên tập phải rộng ĐÚNG bằng trang đọc thật */
them(all(/\.v2reader-preview \.reading\{max-width:(\d+)px/, ACSS_SRC), 'khung xem trước của admin (src/admin/styles/admin.css)', 1);

ok(macDinh.length >= 11,
  'chỉ gom được ' + macDinh.length + ' chỗ khai cột đọc — ít hơn 11 nghĩa là có nhánh đã đổi dạng và không còn được kiểm soát');
const lech = macDinh.filter((x) => x.v !== rdw);
ok(lech.length === 0,
  'cột đọc mặc định LỆCH NHAU: --rd-w = ' + rdw + 'px nhưng ' +
  lech.map((x) => x.o + ' = ' + x.v + 'px').join('; ') +
  ' — trang sẽ hiện một cột trong lúc JS tin cột khác');

/* ba mức Hẹp/Vừa/Rộng: tăng dần, và mức giữa CHÍNH LÀ mặc định */
const WIDTHS = all(/k:\s*(\d+)/g, widthsSrc);
ok(WIDTHS.length === 3, 'ngăn "Độ rộng cột chữ" phải có đúng ba mức, thấy ' + WIDTHS.length);
ok(WIDTHS[0] < WIDTHS[1] && WIDTHS[1] < WIDTHS[2],
  'ba mức cột phải tăng dần (Hẹp < Vừa < Rộng), thấy ' + WIDTHS.join(' < '));
ok(WIDTHS[1] === rdw,
  'mức "Vừa" (' + WIDTHS[1] + 'px) phải trùng mặc định --rd-w (' + rdw +
  'px): lệch nhau thì mở trang đọc ra không nút nào đang sáng, người đọc tưởng mình đã chỉnh');

/* ------------ 1b. BA ĐẠI LƯỢNG KHÁC CŨNG PHẢI LÀ MỘT CON SỐ Ở MỌI NƠI ------------
   Cùng họ lỗi với cột đọc, đúng ca mà mục 11 của báo cáo WCAG §4 nêu: --rd-line
   khai 1.8 trong token (token sống trước khi JS chạy — một nhịp dàn trang nhỏ ở
   lần vẽ đầu của MỌI trang đọc) trong lúc RD_DEF và mọi mặc định của cz-story đều
   1.85. Nay token đã đổi thành 1.85; bài này khoá cả ba đại lượng (--rd-size /
   --rd-line / --rd-para) về ĐÚNG một con số ở mọi nơi như --rd-w — để lần sau ai
   sửa một chỗ mà quên chỗ khác thì đỏ ngay, kèm tên chỗ lệch.
   CHỈ MỘT LẦN NÀY chấp nhận — không xin phép ai trước khi đổi giá trị hiển thị. */
const themMot = (bucket, hits, ten, min) => {
  ok(hits.length >= min, 'chỉ thấy ' + hits.length + '/' + min + ' chỗ khai ở ' + ten
    + ' — biểu thức chính quy của t_rd_measure.js đã lệch khỏi mã nguồn, nhánh đó đang không được ai giữ');
  hits.forEach((v) => bucket.push({ v, ten }));
};
const gomMot = (nhan, refValue, nguon) => {
  const bucket = [];
  nguon.forEach(([re, text, ten, min]) => themMot(bucket, all(re, text), ten, min));
  const lech = bucket.filter((x) => x.v !== refValue);
  ok(lech.length === 0,
    nhan + ' LỆCH NHAU: mặc định là ' + refValue + ' nhưng ' +
    lech.map((x) => x.ten + ' = ' + x.v).join('; ') +
    ' — trang sẽ hiện một giá trị trong lúc JS tin giá trị khác');
  return bucket.length;
};
const lineTok = num(/--rd-line:\s*([\d.]+)/, CSS_SRC, '--rd-line trong src/cz.css');
const paraTok = num(/--rd-para:\s*([\d.]+)em/, CSS_SRC, '--rd-para trong src/cz.css');
const MOCK = strip(read('mockup/ssochuz-admin-mockup.html'));
const nSize = gomMot('--rd-size', size, [
  [/--rd-size:\s*(\d+)px/, CSS_SRC, 'token src/cz.css', 1],
  [/var\(--rd-size,\s*(\d+)px\)/g, CSS_SRC, 'fallback var() trong src/cz.css', 1],
  [/size:\s*(\d+)/g, rdDef, 'RD_DEF.size trong src/cz-app.js', 1],
  [/s\.size\|\|(\d+)/g, STORY_SRC, '(s.size||…) đặt --rd-size', 1],
  [/key==='size'\?(\d+)/g, STORY_SRC, 'mặc định khi thiếu khoá size', 1],
  [/CZ\.rdSet\(\{[^}]*size:\s*(\d+)/g, STORY_SRC, 'nút "Về mặc định" size', 1],
]);
const nLine = gomMot('--rd-line', lineTok, [
  [/--rd-line:\s*([\d.]+)/, CSS_SRC, 'token src/cz.css', 1],
  [/var\(--rd-line,\s*([\d.]+)\)/g, CSS_SRC, 'fallback var() trong src/cz.css', 1],
  [/line:\s*([\d.]+)/g, rdDef, 'RD_DEF.line trong src/cz-app.js', 1],
  [/s\.line\s*\|\|\s*([\d.]+)/g, STORY_SRC, '(s.line||…) đặt --rd-line', 1],
  [/key==='line'\?([\d.]+)/g, STORY_SRC, 'mặc định khi thiếu khoá line', 1],
  [/pref\.line\)\s*\|\|\s*([\d.]+)/g, STORY_SRC, 'khung xem trước (sample.lineHeight)', 2],
  [/CZ\.rdSet\(\{[^}]*line:\s*([\d.]+)/g, STORY_SRC, 'nút "Về mặc định" line', 1],
  [/\.reader-preview \.rtext\{[^}]*line-height:([\d.]+)/, MOCK, 'khung xem trước admin (mockup)', 1],
]);
const nPara = gomMot('--rd-para', paraTok, [
  [/--rd-para:\s*([\d.]+)em/, CSS_SRC, 'token src/cz.css', 1],
  [/var\(--rd-para,\s*([\d.]+)em\)/g, CSS_SRC, 'fallback var() trong src/cz.css', 2],
  [/para:\s*([\d.]+)/g, rdDef, 'RD_DEF.para trong src/cz-app.js', 1],
  [/s\.para\|\|([\d.]+)/g, STORY_SRC, '(s.para||…) đặt --rd-para', 1],
  [/key==='para'\?([\d.]+)/g, STORY_SRC, 'mặc định khi thiếu khoá para', 1],
  [/CZ\.rdSet\(\{[^}]*para:\s*([\d.]+)/g, STORY_SRC, 'nút "Về mặc định" para', 1],
]);
ok(nSize + nLine + nPara >= 20, 'tổng số chỗ bị khoá cho ba đại lượng chỉ còn ' + (nSize + nLine + nPara) + ' — quá ít, chắc có nguồn bị lệch dạng');

/* --------------------------------------------------- 2. DẢI 60–75 KÝ TỰ/DÒNG */
const cplVua = cpl(WIDTHS[1]);
ok(cpl(WIDTHS[0]) >= BAND[0] - 8 && cpl(WIDTHS[0]) <= BAND[1],
  'mức "Hẹp" ' + WIDTHS[0] + 'px ra ~' + cpl(WIDTHS[0]) + ' ký tự/dòng — người chọn Hẹp là người muốn cột ngắn, nhưng ngắn quá thì mỗi dòng chỉ vài chữ');
ok(cplVua >= BAND[0] && cplVua <= BAND[1],
  'mặc định ' + rdw + 'px với --rd-size ' + size + 'px và lề ' + pad +
  'px ra ~' + cplVua + ' ký tự/dòng, NGOÀI dải ' + BAND[0] + '–' + BAND[1] +
  ' (Material 3 / Butterick). Đổi --rd-w hoặc --rd-size thì tính lại con số này.');
/* Trần 95 chứ không phải 100: mức 900px cũ ra ~99 ký tự/dòng, vẫn "chưa quá 100"
   nhưng đã là chỗ mắt mất đầu dòng — đúng lý do rút còn 820px (~90). Để trần 100
   thì bài này xanh khi ai đó khôi phục 900px, tức là khoá mỗi cái nhãn chứ không
   khoá quyết định. */
ok(cpl(WIDTHS[2]) <= 95,
  'mức "Rộng" ' + WIDTHS[2] + 'px ra ~' + cpl(WIDTHS[2]) +
  ' ký tự/dòng — vượt trần 95 có chủ ý thì mắt mất chỗ quay về đầu dòng (chính là lý do mức 900px cũ bị rút còn 820px)');
ok(cpl(WIDTHS[2]) > cplVua, 'mức "Rộng" phải dài hơn mức "Vừa" chứ không phải bằng');

/* Con số 720px → ~78 ký tự/dòng là LÝ DO của cả đợt đổi. Nếu phép đo này một
   ngày rơi VÀO trong dải thì lý do không còn nữa: phải xem lại cả mặc định lẫn
   nhánh di dời cấu hình cũ ở nhóm 3, đừng để mã chết nằm đó với lời chú thích sai. */
ok(cpl(720) > BAND[1],
  'đo lại thì 720px chỉ ra ~' + cpl(720) + ' ký tự/dòng (đã nằm trong dải) — lý do hạ cột mặc định không còn đúng, xem lại §1.41');

/* cỡ chữ đọc không được tự ý trôi khỏi thang người đọc đang chọn */
ok(size >= 16 && size <= 22,
  '--rd-size ' + size + 'px nằm ngoài 16–22px: đọc truyện dài mà chữ nhỏ hơn 16px thì dưới sàn dễ đọc');

/* --------------------------------------- 3. CẤU HÌNH CŨ TRONG MÁY NGƯỜI ĐỌC */
/* Ba mức cột từng là 640/720/900. Đổi sang 640/680/820 mà KHÔNG dời cấu hình đã
   lưu thì: máy còn 720 sẽ đọc ở cột cũ (rộng hơn mặc định mới, và nút "Vừa" không
   sáng), máy còn 900 thì cột vẫn rộng nhưng KHÔNG nút nào sáng vì 900 không còn là
   mức nào cả — người đọc tưởng mình chưa chọn gì. Nên rdGet() phải dời theo Ý chứ
   không theo con số: 720 là mặc định cũ (chưa từng chủ động chọn) thì cho rơi về
   mặc định mới; 900 là "đã chọn Rộng" thì sang "Rộng" mới. */
const iLay = APP_SRC.indexOf('function rdGet()');
const iGop = APP_SRC.indexOf('Object.assign({}, RD_DEF, cur)');
ok(iLay >= 0 && iGop > iLay, 'không nhận ra thân rdGet() trong src/cz-app.js');
const nhanhDoi = [...APP_SRC.matchAll(/cur\.width === (\d+)\)\s*(delete cur\.width|cur\.width = (\d+))/g)]
  .map((m) => ({ cu: Number(m[1]), moi: m[3] ? Number(m[3]) : null, tai: m.index }));
ok(nhanhDoi.length === 2,
  'mong đúng hai nhánh dời width cũ trong rdGet() (mặc định cũ 720 và mức Rộng cũ 900), thấy ' +
  nhanhDoi.length + ' — thêm mức nào nữa thì thêm nhánh đó VÀ thêm phép kiểm ở đây');
nhanhDoi.forEach((n) => {
  ok(n.tai > iLay && n.tai < iGop,
    'nhánh dời width:' + n.cu + ' phải nằm TRONG rdGet() và TRƯỚC lần gộp Object.assign({}, RD_DEF, cur) — đặt sau thì mặc định mới đã bị giá trị cũ đè lên');
  ok(WIDTHS.indexOf(n.cu) < 0,
    'nhánh di dời đang viết lại width:' + n.cu + ' — giá trị đó VẪN là một trong ba mức đang mời người đọc chọn (' +
    WIDTHS.join('/') + ') nên reset nó là cướp lựa chọn có ý');
});
const nXoa = nhanhDoi.find((n) => n.moi === null), nDoi = nhanhDoi.find((n) => n.moi !== null);
ok(!!nXoa && nXoa.cu === 720,
  'nhánh XOÁ width (cho rơi về mặc định mới) phải nhắm đúng 720 — mặc định của §1.40 trở về trước; thấy ' + (nXoa ? nXoa.cu : 'không có'));
ok(!!nDoi && nDoi.cu === 900 && nDoi.moi === WIDTHS[2],
  'nhánh ĐỔI width phải dời mức "Rộng" cũ 900 sang mức "Rộng" mới (' + WIDTHS[2] + '), thấy ' +
  (nDoi ? nDoi.cu + ' → ' + nDoi.moi : 'không có'));
ok(macDinh.every((x) => x.v !== 720),
  'vẫn còn chỗ khai cột 720px thì nhánh di dời thành mã chết — hoặc là quên đổi mặc định, hoặc là nhánh đó không còn lý do tồn tại');
ok(WIDTHS.indexOf(640) >= 0 && !nhanhDoi.some((n) => n.cu === 640),
  'mức "Hẹp" 640px không đổi nên KHÔNG được có nhánh di dời nào đụng vào nó');

/* ---------------------------------------------------- 4. BẢN BUILD Ở GỐC */
const CSS_B = read('cz.css'), RCSS_B = read('cz-reader.css');
const APP_B = read('cz-app.js'), STORY_B = read('cz-story.js'), ACSS_B = read('admin.css');
const co = (s, k, ten) => ok(s.indexOf(k) >= 0, 'bản build ' + ten + ' mất "' + k + '" — src/ đổi mà chưa chạy npm run build');
const khong = (s, k, ten) => ok(s.indexOf(k) < 0, 'bản build ' + ten + ' vẫn còn "' + k + '" của cột cũ — khách đang đọc bản này');

co(CSS_B, '--rd-w: ' + rdw + 'px', 'cz.css');
khong(CSS_B, '--rd-w: 720px', 'cz.css');
co(RCSS_B, 'var(--rd-w, ' + rdw + 'px)', 'cz-reader.css');
khong(RCSS_B, 'var(--rd-w, 720px)', 'cz-reader.css');
co(APP_B, 'width:' + rdw, 'cz-app.js');
khong(APP_B, 'width:720', 'cz-app.js');
co(APP_B, '.width===720?delete ', 'cz-app.js (nhánh dời mặc định cũ, dạng đã rút gọn)');
co(APP_B, '.width===900&&(', 'cz-app.js (nhánh dời mức Rộng cũ, dạng đã rút gọn)');
co(APP_B, '=' + WIDTHS[2] + ')', 'cz-app.js (đích của nhánh dời mức Rộng)');
co(STORY_B, '{k:' + rdw + ',l:"Vừa"}', 'cz-story.js');
khong(STORY_B, '{k:720,l:"Vừa"}', 'cz-story.js');
co(STORY_B, '.width||' + rdw + ')+"px"', 'cz-story.js');
co(STORY_B, '?1.05:' + rdw, 'cz-story.js (mặc định khi thiếu khoá width)');
co(STORY_B, 'width:' + rdw + ',justify:0', 'cz-story.js (nút Về mặc định)');
co(ACSS_B, '.v2reader-preview .reading{max-width:' + rdw + 'px', 'admin.css');
khong(ACSS_B, '.v2reader-preview .reading{max-width:720px', 'admin.css');
co(CSS_B, '--rd-line: 1.85', 'cz.css');
khong(CSS_B, '--rd-line: 1.8;', 'cz.css');
khong(CSS_B, '--rd-line, 1.8)', 'cz.css');
co(CSS_B, '--rd-size: 18px', 'cz.css');
co(CSS_B, '--rd-para: 1.05em', 'cz.css');
co(STORY_B, 'line:1.85', 'cz-story.js');
co(APP_B, 'line:1.85', 'cz-app.js');

console.log(JSON.stringify({
  errors0,
  do: {
    advanceEm: ADV, rdSizePx: size, leNgangPx: pad,
    cotMacDinhPx: rdw, baMucPx: WIDTHS,
    kyTuMoiDong: { Hep: cpl(WIDTHS[0]), Vua: cplVua, Rong: cpl(WIDTHS[2]), macDinhCu720: cpl(720) },
    daiChoPhep: BAND.join('–'),
    soChoKhaiMacDinh: macDinh.length,
  },
  checked: 'cột đọc mặc định ' + rdw + 'px nhất quán ở ' + macDinh.length +
    ' chỗ (token, fallback var() của cz.css/cz-reader.css, chặn trên .rnav, RD_DEF, ba nhánh mặc định của cz-story, khung xem trước của admin)' +
    ' và ở cả năm bản build; ~' + cplVua + ' ký tự/dòng nằm trong dải ' + BAND.join('–') +
    ' (Hẹp ~' + cpl(WIDTHS[0]) + ', Rộng ~' + cpl(WIDTHS[2]) + ', mặc định cũ 720px ~' + cpl(720) +
    '); rdGet() dời width:720 (mặc định cũ) về mặc định mới và 900 ("Rộng" cũ) sang ' + WIDTHS[2] +
    ', cả hai đặt trước Object.assign, không đụng mức nào còn đang mời chọn',
}, null, 1));
if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }
process.exit(0);

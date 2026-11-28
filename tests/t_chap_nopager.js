#!/usr/bin/env node
/* ==========================================================================
   t_chap_nopager.js — DANH SÁCH CHƯƠNG KHÔNG CÒN PHÂN TRANG.
   --------------------------------------------------------------------------
   Bối cảnh: trang truyện vốn cắt danh sách chương thành mỗi trang 24 chương
   (`chState.per = 24`), kèm cụm Trước · "Trang 3/13" · Sau. Muốn tới chương
   300 thì phải bấm "Sau" mười hai lần — trong khi ô "Tới chương" nằm NGAY
   phía trên đã biết chính xác số cần đến. Phân trang ở đây không mua được gì:
   nó không tiết kiệm tải (toàn bộ danh sách đã có sẵn trong bộ nhớ), chỉ chia
   nhỏ thứ mà người đọc muốn thấy một lượt. Đã gỡ.

   Gỡ phân trang nghĩa là bộ vài trăm chương in ra HẾT một lần, nên bài này
   khoá cả hai vế:
     1. danh sách phải in ĐỦ (300 chương thì 300 dòng, không cắt), và không còn
        dấu vết nào của cụm phân trang — kể cả trong CSS (`#chapSec.lockon`
        từng liệt kê `#chapPager`, để lại là thành selector trỏ vào phần tử ma);
     2. chi phí của việc in hết phải được trả bằng `content-visibility: auto`
        trên từng dòng. Bất biến quan trọng nhất ở đây: **`contain-intrinsic-size`
        phải BẰNG đúng `height` đã khai của `.cha`**. `.cha` cao cố định 38px nên
        cỡ nội suy trùng khít cỡ thật và thanh cuộn không nhảy một pixel; nếu sau
        này ai đổi height của dòng mà quên đổi cỡ nội suy thì thanh cuộn sẽ giật
        khi lăn — bài này bắt được bằng cách SO HAI CON SỐ với nhau chứ không
        hard-code 38px, nên sửa cả hai cùng lúc vẫn xanh;
     3. ô "Tới chương" phải còn đó: nó là thứ thay thế duy nhất cho việc bấm
        "Sau" nhiều lần, mất nó thì gỡ phân trang thành thụt lùi.
   Chạy: node tests/t_chap_nopager.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const { page, read } = require('./mk');

const errors0 = [];
const ok = (c, m) => { if (!c) errors0.push(m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (d, s) => d.querySelector(s);
const $$ = (d, s) => [...d.querySelectorAll(s)];

/* ---------------- 1. dấu vết phân trang phải sạch ---------------- */
/* Bóc chú thích: các phép kiểm dưới đây là PHỦ ĐỊNH ("không còn dấu vết X").
   Để nguyên chú thích thì một câu văn vô hại nhắc tới "#chapPager" hay
   "chState.per" cũng đủ làm bài kiểm đỏ oan. */
const strip = (t) => t.replace(/<!--[\s\S]*?-->/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
const HTML = strip(read('truyen.html'));
const STORY = strip(read('src/cz-story.js'));
const RCSS = strip(read('src/cz-reader.css'));

ok(HTML.indexOf('chapPager') < 0, 'truyen.html còn phần tử phân trang #chapPager');
ok(!/class="pager"/.test(HTML), 'truyen.html còn khối .pager của danh sách chương');
['chapPager', 'chState.page', 'chState.per'].forEach((k) => {
  ok(STORY.indexOf(k) < 0, 'cz-story.js còn "' + k + '" — phân trang chưa gỡ hết');
});
ok(RCSS.indexOf('chapPager') < 0,
  'cz-reader.css còn nhắc #chapPager: phần tử không còn tồn tại, để lại là thành selector trỏ vào phần tử ma');
ok(/#chapSec\.lockon[^{]*#chapGrid/.test(RCSS.replace(/\s+/g, ' ')),
  'luật ẩn danh sách chương khi khoá phải còn #chapGrid');

/* ô "Tới chương" là thứ thay thế cho việc bấm "Sau" nhiều lần */
ok(HTML.indexOf('id="chapJump"') >= 0, 'mất ô "Tới chương" #chapJump — gỡ phân trang mà không còn lối nhảy thì thành thụt lùi');
ok(/function jumpFrom|jumpFrom\(/.test(STORY), 'mất hàm nhảy tới chương');
/* Khoá luôn KHAI BÁO: để sót page/per trong chState là mã chết, và là chỗ người
   sau dễ "khôi phục" phân trang nhất. (Đột biến thêm lại `per: 24` mà không ai
   dùng từng lọt qua bài này — vì phần hành vi vẫn in đủ 300 dòng.) */
const decl = (STORY.match(/var chState = \{([^}]*)\}/) || [])[1] || '';
ok(decl.trim().length > 0, 'không đọc được khai báo chState trong src/cz-story.js');
ok(!/\bpage\b|\bper\b/.test(decl),
  'chState còn khoá page/per sau khi đã bỏ phân trang — mã chết, và là chỗ dễ khôi phục phân trang nhất: ' + decl.trim());

/* ---------------- 2. content-visibility phải khớp height của dòng ---------------- */
const bare = RCSS.replace(/\/\*[\s\S]*?\*\//g, ' ');
function bodyOf(sel) {
  const re = new RegExp('(^|})\\s*' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}');
  const m = re.exec(bare.replace(/\n/g, ' '));
  return m ? m[2].replace(/\s+/g, ' ') : null;
}
/* height của .cha có thể khai ở nhiều luật; lấy mọi giá trị height tìm thấy */
const chaHeights = [...bare.matchAll(/\.cha\s*\{[^}]*?height:\s*(\d+)px/g)].map((m) => +m[1]);
ok(chaHeights.length >= 1, 'không đọc được height của .cha — cần nó để đối chiếu cỡ nội suy');
/* quét MỌI luật .cha (kể cả trong media query) chứ không chỉ luật CÓ
   content-visibility: cỡ nội suy của breakpoint nào thì khai ở breakpoint đó,
   nên lọc theo content-visibility sẽ bỏ sót đúng những khai báo cần đối chiếu */
const chaRules = [...bare.matchAll(/\.cha\s*\{([^}]*)\}/g)].map((m) => m[1].replace(/\s+/g, ' '));
ok(chaRules.length >= 1, 'không đọc được luật .cha nào trong src/cz-reader.css');
const cv = chaRules.filter((b) => /content-visibility/.test(b));
ok(cv.length >= 1, '.cha thiếu content-visibility: đã bỏ phân trang nên bộ vài trăm chương in một lượt, không tắt dàn trang cho dòng chưa lăn tới thì cuộn sẽ nặng');
if (cv.length) {
  ok(/content-visibility:\s*auto/.test(cv.join(' ')), 'content-visibility phải là auto (chứ không phải hidden — hidden là tắt luôn cả khi lăn tới)');
  const intrinsic = [...chaRules.join(' ').matchAll(/contain-intrinsic-size:\s*(?:auto\s+)?(\d+)px/g)].map((m) => +m[1]);
  ok(intrinsic.length >= 1, 'thiếu contain-intrinsic-size: không có nó thì dòng bị bỏ qua co về 0 và thanh cuộn nhảy loạn');
  const uniqH = [...new Set(chaHeights)].sort((a, b) => a - b);
  const uniqI = [...new Set(intrinsic)].sort((a, b) => a - b);
  /* SO HAI TẬP TRÙNG KHÍT chứ không phải "mọi cỡ nội suy đều là một height hợp lệ".
     Khác biệt này bắt đúng lỗi thật đã mắc: .cha cao 38px, nhưng trong
     @media (max-width:620px) nó cao 42px mà cỡ nội suy chỉ khai mỗi 38px —
     kiểm lỏng vẫn cho qua vì 38 "là một height", trong khi trên máy nhỏ mọi dòng
     chưa vẽ đều hụt 4px, bộ 300 chương làm thanh cuộn nhảy cả nghìn pixel. */
  ok(uniqI.join(',') === uniqH.join(','),
    'tập contain-intrinsic-size (' + uniqI.join('/') + 'px) phải TRÙNG KHÍT tập height của .cha (' + uniqH.join('/') +
    'px), kể cả trong media query — lệch ở breakpoint nào thì dòng chưa vẽ ở breakpoint đó sai cỡ, thanh cuộn giật');
}

/* ---------------- 3. hành vi thật: 300 chương phải in đủ ---------------- */
const N_CH = 300;
const REG = {
  rev: '2026-11-26 10:00',
  lib: [{
    title: 'Bộ Dài Chương', slug: 'big-story', author: 'Người Viết', couple: '', year: '2026',
    status: 'Đang cập nhật', chapters: N_CH, is18: false, thumb: '', countLabel: N_CH + '/' + N_CH,
    updated: '2026-11-20', syn: 'Bộ dài để thử việc in hết danh sách chương.',
  }],
};
const BOOK = {
  title: 'Bộ Dài Chương', slug: 'big-story', author: 'Người Viết',
  chapters: Array.from({ length: N_CH }, (_, i) => ({ t: 'Chương ' + (i + 1), html: '<p>ruột chương ' + (i + 1) + '</p>' })),
};
function bigFetch(log) {
  return (url, opt = {}) => {
    url = String(url); opt = opt || {};
    log.push((opt.method || 'GET') + ' ' + url);
    const ret = (b, o, st) => Promise.resolve({
      ok: o !== false, status: st || 200,
      json: () => Promise.resolve(b), text: () => Promise.resolve(typeof b === 'string' ? b : JSON.stringify(b)),
    });
    const u = new URL(url, 'https://x');
    if (u.host === 'cms.test') {
      if (u.pathname === '/api/registry') return ret(REG);
      if (u.pathname === '/api/book/big-story') return ret(BOOK);
      if (u.pathname === '/api/stats') return ret({ ok: true, items: {} });
      if (u.pathname === '/api/schedule') return ret({ ok: true, items: [] });
      return ret({ ok: false }, false, 404);
    }
    return ret({}, false, 404);
  };
}

(async () => {
  const log = [];
  const p = page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen/big-story/',
    fetch: bigFetch(log),
    config: { CZ_API: 'https://cms.test' },
  });
  const { win, doc, errors } = p;
  await wait(1800);

  const rows = $$(doc, '#chapGrid .cha');
  ok(rows.length === N_CH, 'phải in ĐỦ ' + N_CH + ' chương, thấy ' + rows.length + ' — thiếu là phân trang chưa gỡ hết');
  ok($$(doc, '#chapSec .pager').length === 0, 'vẫn còn cụm phân trang trong #chapSec');
  ok(doc.body.textContent.indexOf('Trang 1/') < 0, 'vẫn còn chữ "Trang x/y" của phân trang cũ');
  const last = rows[rows.length - 1];
  ok(!!last && (last.textContent || '').indexOf(String(N_CH)) >= 0,
    'dòng cuối phải là chương ' + N_CH + ', thấy: ' + (last ? last.textContent.trim().slice(0, 40) : '<không có>'));
  ok(!!$(doc, '#chapJump'), 'ô "Tới chương" biến mất sau khi trang dựng xong');

  /* ---- TÌM KIẾM: đây mới là nhánh từng bị phân trang ----
     Không gõ gì thì danh sách được gộp theo cụm và in đủ (đo ở trên). Nhánh
     phẳng — nơi cụm Trước · "Trang x/y" · Sau từng sống — chỉ chạy khi có q.
     Nên phải đo đúng nhánh đó: gõ một từ khớp CẢ 300 chương thì phải thấy đủ
     300 dòng, chứ không phải 24 dòng kèm phân trang. Đột biến cắt còn 24 dòng
     từng lọt qua bài này chính vì thiếu phép đo này. */
  const q = $(doc, '#chapQ');
  ok(!!q, 'không thấy ô tìm chương #chapQ');
  if (q) {
    q.value = 'Chương';
    q.dispatchEvent(new win.Event('input', { bubbles: true }));
    await wait(500);
    const all = $$(doc, '#chapGrid .cha');
    ok(all.length === N_CH,
      'gõ "Chương" khớp cả ' + N_CH + ' chương thì phải in đủ ' + N_CH + ' dòng, thấy ' + all.length +
      ' — hụt là phân trang của nhánh tìm kiếm chưa gỡ (24 là cỡ trang cũ)');
    ok($$(doc, '#chapSec .pager').length === 0 && doc.body.textContent.indexOf('Trang 1/') < 0,
      'nhánh tìm kiếm vẫn còn cụm phân trang');

    q.value = 'Chương 250';
    q.dispatchEvent(new win.Event('input', { bubbles: true }));
    await wait(500);
    const f = $$(doc, '#chapGrid .cha');
    ok(f.length >= 1 && f.length < N_CH, 'gõ "Chương 250" phải lọc hẹp lại, thấy ' + f.length + ' dòng');
  }

  ok(errors.length === 0, 'jsdom báo lỗi: ' + errors.slice(0, 3).join(' · '));

  /* bản build ở thư mục gốc phải còn content-visibility (nằm trong cz-reader.css) */
  const built = read('cz-reader.css').replace(/\s+/g, '');
  ok(built.indexOf('content-visibility:auto') >= 0, 'bản build cz-reader.css rơi mất content-visibility');

  const out = {
    errors0,
    checked: 'danh sách chương không phân trang: 0 dấu vết #chapPager/chState.page/chState.per trong HTML·JS·CSS,'
      + ' in đủ ' + N_CH + ' dòng trong jsdom, dòng cuối là chương ' + N_CH + ', tìm kiếm vẫn lọc được,'
      + ' ô "Tới chương" còn đó, content-visibility:auto có contain-intrinsic-size BẰNG height của .cha',
    soDong: rows.length,
    heightCha: [...new Set(chaHeights)],
  };
  console.log(JSON.stringify(out, null, 1));
  if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }
  process.exit(0);
})();

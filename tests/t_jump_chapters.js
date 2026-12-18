/* ============================================================================
   t_jump_chapters.js · ⌘K tìm tên CHƯƠNG (mục rà soát duyệt 15/12/2026)
   ----------------------------------------------------------------------------
   Trước đây hộp nhảy chỉ tra truyện / tác giả / couple / tóm tắt / thể loại —
   gõ tên một chương (“Kẹo Ngọt”) ra đúng truyện chứa chương đó nhưng KHÔNG
   thấy chương. Bài này khoá nhóm “Chương”:
     · gõ tên chương của bộ ĐANG ĐỌC → có nhóm “Chương”, dòng trỏ đúng
       /truyen/<slug>/chuong-<vị trí>/;
     · gõ KHÔNG DẤU vẫn ra (fold);
     · cụm không khớp ai thì không có nhóm (token chống trộn kết quả cũ);
     · không ném lỗi JS.
   Chạy:  node tests/t_jump_chapters.js
   ========================================================================== */
const assert = require('node:assert/strict');
const { page, dataFetch, read } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* Worker giả: /api/registry (đỂ KHÔNG RỚT markFallback — một lần404 ở registry
   là cz-app cấm API10 phút và CZ.toc trả null) + /api/book/<slug>/toc. Đường
   khác để dataFetch trả 404 như bình thường. */
const REG = JSON.parse(read('data/registry.json'));
const J = (b, st) => Promise.resolve({
  ok: !st || st < 400, status: st || 200,
  json: async () => b, text: async () => JSON.stringify(b),
});
const api = (p) => {
  if (p === '/api/registry') return J(REG);
  const m = p.match(/^\/api\/book\/([^/]+)\/toc$/);
  if (!m) return undefined;
  let b;
  try { b = JSON.parse(read('data/book/' + m[1] + '.json')); }
  catch (e) { return J({ ok: false }, 404); }
  return J({ ok: true, slug: m[1], title: b.title || m[1],
    chapters: (b.chapters || []).map((c) => ({ t: c.t })) });
};

(async () => {
  const errors = [];
  const ok = (c, m) => { if (!c) errors.push(m); };
  const p = page('index.html', {
    url: 'https://ssochuz.pages.dev/',
    config: { CZ_API: 'https://cms.test' },
    fetch: dataFetch({ api, apiBase: 'https://cms.test' }),
    setup(w) {
      /* đang đọc dở Third Person (vị trí 5) → jump sẽ hỏi mục lục bộ này */
      w.localStorage.setItem('ssochuz-prog-third-person', '5');
      w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      w.HTMLDialogElement.prototype.close = function () { this.open = false; };
    },
  });
  await wait(1400);
  const doc = p.doc, win = p.win;

  const jumpBtn = doc.querySelector('#czJump');
  ok(!!jumpBtn, 'trang chủ phải có nút mở hộp ⌘K');
  jumpBtn.click();
  await wait(250);
  const inp = doc.querySelector('#czJumpInput');
  ok(!!inp, 'hộp ⌘K phải có ô nhập');
  const type = async (q) => {
    inp.value = q;
    inp.dispatchEvent(new win.Event('input', { bubbles: true }));
    await wait(500);
  };

  /*1. gõ tên chương có dấu */
  await type('kẹo ngọt');
  let grp = doc.querySelector('#czJumpRes [aria-label="Chương"]');
  ok(!!grp, 'gõ tên chương phải có nhóm “Chương” trong kết quả');
  const href = '/truyen/third-person/chuong-5/';
  let row = grp && grp.querySelector('a[href="' + href + '"]');
  ok(!!row, 'dòng chương phải trỏ đúng ' + href + ' — thấy: '
    + (grp ? grp.textContent.slice(0, 120) : 'không có nhóm'));
  ok(row && /kẹo ngọt/i.test(row.textContent), 'dòng chương phải chứa tên chương đang gõ');

  /*2. không dấu vẫn ra */
  await type('keo ngot');
  grp = doc.querySelector('#czJumpRes [aria-label="Chương"]');
  ok(!!grp && grp.querySelector('a[href="' + href + '"]'),
    'gõ không dấu vẫn phải tìm ra đúng chương');

  /*3. cụm lạ → không còn nhóm (kết quả cụm cũ không được sót lại) */
  await type('zzz-khong-co-chuong-nay');
  grp = doc.querySelector('#czJumpRes [aria-label="Chương"]');
  ok(!grp, 'cụm không khớp thì không được để sót nhóm “Chương”');

  ok(p.errors.length === 0, 'không được ném lỗi JS — thấy: ' + p.errors.slice(0, 3).join(' | '));
  console.log(JSON.stringify({
    errors0: errors,
    checked: '⌘K tìm tên chương: nhóm Chương + href đúng vị trí + khớp không dấu + token chống trộn,0 lỗi JS'
  }, null, 1));
  try { p.dom.window.close(); } catch (e) {}
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });

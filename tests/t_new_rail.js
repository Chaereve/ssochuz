/* ============================================================================
   t_new_rail.js · “MỚI CẬP NHẬT” IN ĐÚNG CHƯƠNG MỚI NHẤT, KHÔNG IN TỔNG SỐ
   ----------------------------------------------------------------------------
   Người dùng báo (23/11/2026):
     “sao t chỉ mới tạo chương nháp thôi mà nó đã hiện lên trong mục mới cập
     nhật chương đó r. ko có hiện trong trang truyện để bấm vào coi”
     “truyện beside the dragon, t chỉ mới up 2 chương (mở đầu và chương 1) mới
     tạo chương 2 nháp xong thì nó đã hiện trong mục mới cập nhật r”

   Mục “Mới cập nhật” của trang chủ in “Chương <số>”. Số đó trước đây là TỔNG
   SỐ CHƯƠNG của bộ (n.chapters), chứ không phải chương vừa lên sóng:
     · bộ “Mở đầu” + “Chương 1” = 2 chương đang hiện → in “Chương 2”;
     · người viết vừa tạo chương 2 ở dạng NHÁP → đọc thành “nháp đã lọt ra
       ngoài web”, trong khi trang truyện chỉ có 2 chương để bấm vào.
   Nhãn đúng ra phải là chương ĐANG HIỆN mới nhất: “Chương 1”.

   Hợp đồng kiểm ở đây (worker ghi `lastChapter` vào registry — xem
   lastVisibleChapterOf trong worker/cms.js, ca worker ở t_worker.mjs khối 11e):
     1. có `lastChapter` mang số  → “Chương <no>”
     2. có `lastChapter` không mang số (“Mở đầu”) → in nguyên tên chương
     3. dữ liệu cũ chưa có `lastChapter` → “<N> chương” (một LƯỢNG — không bao
        giờ đoán một số chương, vì đó chính là chỗ gây hiểu nhầm)
     4. KHÔNG mục nào được in “Chương 2” khi bộ chỉ có 2 chương (mở đầu + 1)

   Chạy:  node tests/t_new_rail.js
   Điều kiện đạt: errors0 rỗng, thoát mã 0.
   ========================================================================== */
const { page, dataFetch } = require('./mk');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];
let n = 0;
const ok = (cond, msg, got) => { n++; if (!cond) bad.push(msg + (got === undefined ? '' : '  («' + got + '»)')); };

const iso = (ms) => new Date(ms).toISOString();
const now = Date.now();

/* registry chỉ còn 3 bộ: thứ tự “Mới cập nhật” theo updatedAt (mới nhất trước) */
const REG = {
  rev: 'rail-t1',
  lib: [
    { slug: 'mo-dau-chuong-1', title: 'Bộ Mở Đầu Rồi Chương 1', chapters: 2, countLabel: '2/2',
      updated: '2026-11-23', updatedAt: iso(now), pubStatus: 'published', visibility: 'public',
      lastChapter: { t: 'Chương 1', no: 1 } },
    { slug: 'chi-mo-dau', title: 'Bộ Chỉ Có Mở Đầu', chapters: 1, countLabel: '1/1',
      updated: '2026-11-22', updatedAt: iso(now - 3600e3), pubStatus: 'published', visibility: 'public',
      lastChapter: { t: 'Mở đầu', no: 0 } },
    { slug: 'du-lieu-cu', title: 'Bộ Dữ Liệu Cũ', chapters: 2, countLabel: '2/2',
      updated: '2026-11-21', updatedAt: iso(now - 7200e3) },
  ],
  slides: [],
};
const api = (m) => {
  if (m.startsWith('/api/registry')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(REG), text: () => Promise.resolve('{}') });
  return undefined;
};

(async () => {
  const p = page('index.html', { config: { CZ_API: 'https://cms.test' }, fetch: dataFetch({ apiBase: 'https://cms.test', api }) });
  await wait(1200);
  const doc = p.doc, win = p.win;
  const CZ = win.CZ;
  const labelOf = (slug) => {
    const a = [...doc.querySelectorAll('#newRail a')].find((x) => (x.getAttribute('href') || '').indexOf('/truyen/' + slug + '/') >= 0);
    if (!a) return '<không có mục>';
    const el = a.querySelector('.nchap');
    return el ? el.textContent.trim() : '<không có .nchap>';
  };
  const titleOf = (slug) => {
    const a = [...doc.querySelectorAll('#newRail a')].find((x) => (x.getAttribute('href') || '').indexOf('/truyen/' + slug + '/') >= 0);
    const el = a && a.querySelector('.nchap');
    return el ? (el.getAttribute('title') || '') : '';
  };

  ok(CZ.lib().length === 3, 'trang chủ nhận đúng 3 bộ mẫu', CZ.lib().length);

  /* 1 · có lastChapter mang số → “Chương <no>” */
  ok(labelOf('mo-dau-chuong-1') === 'Chương 1',
    '1) bộ “Mở đầu + Chương 1” phải in “Chương 1” (chương mới nhất), KHÔNG phải “Chương 2” (tổng số)', labelOf('mo-dau-chuong-1'));
  ok(/Chương mới nhất: Chương 1/.test(titleOf('mo-dau-chuong-1')),
    '1) tooltip nói rõ đó là chương mới nhất', titleOf('mo-dau-chuong-1'));

  /* 2 · lastChapter không mang số → in nguyên tên */
  ok(labelOf('chi-mo-dau') === 'Mở đầu',
    '2) chương mới nhất không có số (“Mở đầu”) thì in nguyên tên', labelOf('chi-mo-dau'));

  /* 3 · dữ liệu cũ chưa có lastChapter → “<N> chương” */
  ok(labelOf('du-lieu-cu') === '2 chương',
    '3) dữ liệu cũ chưa có lastChapter thì in “N chương”, không đoán “Chương 2”', labelOf('du-lieu-cu'));

  /* 4 · không mục nào bị gắn “Chương 2” khi bộ chỉ có 2 chương */
  const all = [...doc.querySelectorAll('#newRail .nchap')].map((e) => e.textContent.trim());
  ok(!all.some((t) => /^Chương 2$/.test(t)),
    '4) không mục nào in “Chương 2” — chỉ có chương 2 đang là NHÁP, chưa ai đọc được', all.join(' | '));
  ok(all.length === 3, 'cả 3 bộ đều có nhãn chương', all.join(' | '));

  /* thẻ nêu bật + 2 dòng gọn vẫn đúng bố cục tạp chí */
  ok(doc.querySelectorAll('#newRail .nf').length === 1, 'vẫn đúng 1 thẻ nêu bật');
  ok(doc.querySelectorAll('#newRail .nr').length === 2, '2 dòng gọn còn lại');

  /* nhãn không làm vỡ dòng meta: .nchap phải tự cắt “…” */
  const css = fs.readFileSync(path.join(ROOT, 'cz.css'), 'utf8');
  ok(/\.nchap\s*\{[^}]*text-overflow:\s*ellipsis/.test(css), '.nchap phải có text-overflow:ellipsis (tên chương dài không tràn)');

  ok(p.errors.length === 0, 'trang chủ chạy không lỗi JS', p.errors.slice(0, 2).join(' | '));

  const out = { kiemtra: n, dat: n - bad.length, loi: bad, errors0: bad };
  console.log(JSON.stringify(out, null, 1));
  console.log(bad.length ? 'CÒN ' + bad.length + ' LỖI “MỚI CẬP NHẬT”' : 'Mới cập nhật in đúng chương mới nhất: đạt ' + n + ' kiểm tra');
  process.exit(bad.length ? 1 : 0);
})().catch((e) => {
  console.log(JSON.stringify({ errors0: ['ngoại lệ: ' + ((e && e.stack) || e)] }, null, 1));
  process.exit(1);
});

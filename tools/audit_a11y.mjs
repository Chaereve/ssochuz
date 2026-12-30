#!/usr/bin/env node
/* ============================================================================
   audit_a11y.mjs · MILESTONE C (D3): ĐO LIGHTHOUSE TĨNH & TRỢ NĂNG AXE-CORE
   ----------------------------------------------------------------------------
   Chạy kiểm toán tự động trên toàn bộ 6 trang công khai (8 trạng thái giao diện)
   và 16 màn của trang Quản trị (admin v2 + Tiptap 3):
     1. Trợ năng (Accessibility): chạy `axe-core` (WCAG 2.0/2.1 A & AA + Best
        Practices) trên DOM thật sau khi script + dữ liệu đã dựng xong.
     2. Chỉ số Lighthouse tĩnh (Performance / Best Practices / SEO):
        - kiểm tra thẻ `<html lang="vi">`, `<meta charset>`, `<meta viewport>`,
          `<title>`, `<meta name="description">` (trừ trang 404/admin),
          `<main id="main">`, liên kết bỏ qua điều hướng (`a.skip[href="#main"]`)
        - đo dung lượng tải ban đầu (raw + gzip) của `index.html`, `truyen.html`
          và `admin.html` so với chuẩn mạng di động.
   ========================================================================== */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const { page, dataFetch, read } = require(path.join(ROOT, 'tests/mk.js'));
const axeSource = fs.readFileSync(path.join(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function runAxe(win, label, context) {
  if (!win.axe) win.eval(axeSource);
  const res = await win.axe.run(context || win.document, {
    rules: {
      /* jsdom không có bộ dựng hình (canvas/layout) nên tắt color-contrast */
      'color-contrast': { enabled: false },
    },
  });
  return {
    label,
    passes: res.passes.length,
    incomplete: res.incomplete.length,
    violations: res.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 5).map((n) => ({
        target: n.target,
        html: n.html.slice(0, 140),
      })),
    })),
  };
}

function checkLighthouseMeta(doc, file, { requireDesc = true, requireSkip = true } = {}) {
  const issues = [];
  const lang = doc.documentElement.getAttribute('lang');
  if (lang !== 'vi') issues.push(`${file}: thiếu <html lang="vi"> (thấy ${lang})`);
  if (!doc.querySelector('meta[charset]')) issues.push(`${file}: thiếu <meta charset>`);
  const vp = doc.querySelector('meta[name="viewport"]');
  if (!vp || !/width=device-width/.test(vp.getAttribute('content') || '')) {
    issues.push(`${file}: thiếu <meta name="viewport" content="width=device-width...">`);
  }
  const title = (doc.title || '').trim();
  if (!title) issues.push(`${file}: thiếu <title>`);
  if (requireDesc) {
    const desc = doc.querySelector('meta[name="description"]');
    if (!desc || !(desc.getAttribute('content') || '').trim()) {
      issues.push(`${file}: thiếu <meta name="description">`);
    }
  }
  if (!doc.querySelector('main#main, main')) issues.push(`${file}: thiếu vùng chính <main>`);
  /* Skip link: KHÔNG đòi href="#main" cứng nữa — mỗi trang đặt id cho <main>
     khác nhau (index: main, truyen: story, my-space: space-…) nên cz-app.js trỏ
     tới id thật của <main> trên trang đó. Điều cần kiểm là ĐÍCH CÓ THẬT và focus
     được, chứ không phải một chuỗi cố định. */
  if (requireSkip) {
    const skip = doc.querySelector('a.skip[href^="#"]');
    const targetId = skip ? (skip.getAttribute('href') || '').slice(1) : '';
    const target = targetId ? doc.getElementById(targetId) : null;
    if (!skip) issues.push(`${file}: thiếu liên kết bỏ qua điều hướng a.skip`);
    else if (!target) issues.push(`${file}: skip link trỏ tới #${targetId} nhưng trang không có đích đó`);
    else if (!target.hasAttribute('tabindex')) issues.push(`${file}: skip link tới #${targetId} nhưng đích không focus được (thiếu tabindex="-1")`);
  }
  return issues;
}

function gzipSize(relPath) {
  const buf = fs.readFileSync(path.join(ROOT, relPath));
  return { rawKb: +(buf.length / 1024).toFixed(1), gzipKb: +(zlib.gzipSync(buf).length / 1024).toFixed(1) };
}

(async () => {
  /* Màn /the-loai/ phải quét với dữ liệu CÓ thể loại: registry thật hiện 0/67 bộ
     có n.genre nên trang chỉ ra dòng .gempty — axe chưa từng thấy thẻ .gcard,
     bìa .gth hay dòng .gmeta. Gán thể loại mẫu cho một nhóm bộ ĐÃ có bìa (chỉ
     trong bộ nhớ của bài audit, không đụng data/registry.json). */
  const fetchPublic = (url, opt) => {
    const r = dataFetch()(url, opt);
    if (!url.startsWith('/data/registry.json')) return r;
    return Promise.resolve(r).then((res) => {
      const reg = JSON.parse(read('data/registry.json'));
      const coAnh = reg.lib.filter((n) => n.thumb);
      const chon = coAnh.slice(0, 12);
      chon.forEach((n, i) => { n.genre = i % 3 === 0 ? ['Ngôn tình', 'Học đường', 'HEA'] : i % 3 === 1 ? ['Thanh xuân', 'Hài hước'] : ['Bí ẩn']; });
      return Object.assign({}, res, { json: () => Promise.resolve(reg) });
    });
  };
  const axeReports = [];
  const metaIssues = [];

  /* ---- 1. Các trang công khai ---- */
  /* §1.42 — /tac-gia/ và /couple/ CHƯA TỪNG có trong danh sách này, tức hai trang đó
     chưa một lần qua axe-core dù chúng dựng lưới 40 thẻ liên kết + ba nút sắp xếp
     role="group"/aria-pressed bằng JS. Thêm cả HAI chế độ của trang người vì DOM khác
     nhau hẳn: chế độ một người ẩn ô lọc + nhóm sắp xếp và vẽ .cardwrap của CZ.card().
     Tên tác giả lấy TỪ registry chứ không hardcode, và truyền dạng TÊN THÔ (readQ()
     khớp chính xác không phân biệt hoa/thường trước khi tới slug) để khỏi nhân bản
     thuật toán slugify của CZ vào tool này. */
  const regLib = JSON.parse(read('data/registry.json')).lib || {};
  /* Chọn NGƯỜI NHIỀU BỘ NHẤT chứ không lấy phần tử đầu: màn "một tác giả" chỉ đáng
     quét khi lưới có nhiều thẻ (nhiều bìa, nhiều h3, meta dài), và lấy theo thứ tự dữ
     liệu thì một lần sắp xếp lại registry có thể âm thầm đổi màn audit sang người chỉ
     có một bộ. Hoà số bộ thì giữ người gặp trước để kết quả tất định. Đếm trên CHUỖI
     TÁC GIẢ THÔ của registry, không qua CZ.lib() (lib gộp biến thể hoa/thường nên
     "người nhiều bộ nhất" trên trang có thể là người khác: thô Sawitchaya 5 bộ, trang
     hiện SalmonLover 6). Không sao — màn này chỉ cần một người có NHIỀU bộ, và gọi
     CZ.lib() ở đây thì phải nạp cả cz-app.js vào tool chỉ để đếm. */
  const demBo = {};
  for (const k of Object.keys(regLib)) {
    const a = (regLib[k] || {}).author;
    if (a) demBo[a] = (demBo[a] || 0) + 1;
  }
  const tenTacGia = Object.keys(demBo).sort((a, b) => demBo[b] - demBo[a])[0] || '';
  const publicScenarios = [
    { file: 'index.html', url: 'https://ssochuz.pages.dev/', label: 'index.html (Thư viện)', requireDesc: true, requireSkip: true },
    { file: 'truyen.html', url: 'https://ssochuz.pages.dev/truyen.html?s=third-person', label: 'truyen.html (Chi tiết truyện)', requireDesc: true, requireSkip: true },
    { file: 'truyen.html', url: 'https://ssochuz.pages.dev/truyen.html?s=third-person&c=1', label: 'truyen.html (Đọc chương 1)', requireDesc: true, requireSkip: true },
    { file: 'my-space.html', url: 'https://ssochuz.pages.dev/my-space.html', label: 'my-space.html (Tủ sách cá nhân)', requireDesc: true, requireSkip: true },
    { file: 'tac-gia/index.html', url: 'https://ssochuz.pages.dev/tac-gia/', label: 'tac-gia/index.html (Danh sách tác giả)', requireDesc: true, requireSkip: true },
    { file: 'the-loai/index.html', url: 'https://ssochuz.pages.dev/the-loai/', label: 'the-loai/index.html (Mục lục thể loại)', requireDesc: true, requireSkip: true },
    /* 09/12/2026 (1.26.2): trang Thể loại tách làm hai lớp — mục lục ô lớn và
       TRANG CỦA MỘT THỂ LOẠI (lưới bìa truyện + hai menu chọn-nhiều + menu sắp
       xếp do cz-genres.js dựng). Chưa quét thì lớp thứ hai chưa một lần qua axe,
       dù nó là chỗ chủ trang báo “bấm vào không hoạt động”. Đi qua đúng vỏ dự
       phòng the-loai-thu-muc.html + slug của một thể loại có thật trong dữ liệu
       mẫu (fetchPublic gán thể loại cho 12 bộ) — 'tinh-yeu-set-danh' KHÔNG có
       trong mẫu nên dùng đúng tên mẫu: /the-loai/ngon-tinh/ do cz-genres.js đọc
       registry đã trồng, không cần tệp tĩnh. */
    { file: 'the-loai-thu-muc.html', url: 'https://ssochuz.pages.dev/the-loai/ngon-tinh/', label: 'the-loai/ (Một thể loại: Ngôn tình)', requireDesc: true, requireSkip: true },
    { file: 'tac-gia/index.html', url: 'https://ssochuz.pages.dev/tac-gia/?q=' + encodeURIComponent(tenTacGia), label: 'tac-gia/index.html (Một tác giả: ' + tenTacGia + ')', requireDesc: true, requireSkip: true },
    /* Màn ?sort=most là trạng thái DUY NHẤT có tiêu đề nhóm <h2 class="plead"> — không
       quét nó thì bậc tiêu đề của nhánh nhóm (h1 → h2 → h3) chưa từng qua axe. */
    { file: 'tac-gia/index.html', url: 'https://ssochuz.pages.dev/tac-gia/?sort=most', label: 'tac-gia/index.html (Danh sách nhóm theo số truyện)', requireDesc: true, requireSkip: true },
    { file: 'couple/index.html', url: 'https://ssochuz.pages.dev/couple/', label: 'couple/index.html (Danh sách couple)', requireDesc: true, requireSkip: true },
    { file: 'profile.html', url: 'https://ssochuz.pages.dev/profile.html?u=admin', label: 'profile.html (Hồ sơ dịch giả)', requireDesc: true, requireSkip: true },
    { file: '404.html', url: 'https://ssochuz.pages.dev/404.html', label: '404.html (Trang không tìm thấy)', requireDesc: false, requireSkip: false },
  ];

  for (const sc of publicScenarios) {
    const p = page(sc.file, { url: sc.url, fetch: fetchPublic });
    await wait(250);
    metaIssues.push(...checkLighthouseMeta(p.doc, sc.label, { requireDesc: sc.requireDesc, requireSkip: sc.requireSkip }));
    axeReports.push(await runAxe(p.win, sc.label));
    p.win.close();
  }

  /* ---- 2. Trang Quản trị (cổng đăng nhập + 14 tab + soạn chương Tiptap 3) ---- */
  const registry = JSON.parse(read('data/registry.json'));
  const slug = 'third-person';
  const book = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/book', slug + '.json'), 'utf8'));
  const jsonRes = (body, ok = true, status = 200) => Promise.resolve({
    ok, status,
    headers: { get: (n) => /content-type/i.test(n) ? 'application/json' : '' },
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  });
  const apiFetch = (url) => {
    const u = new URL(String(url), 'https://ssochuz.pages.dev');
    if (u.pathname === '/api/health') return jsonRes({ ok: true, adminConfigured: true, kv: true });
    if (u.pathname === '/api/whoami') return jsonRes({ ok: true, role: 'admin', permissions: ['*'] });
    if (u.pathname === '/api/registry') return jsonRes(registry);
    if (u.pathname === '/api/admin/kv') return jsonRes({ ok: true, groups: [], writesToday: 2, lastReset: '2026-09-30' });
    if (u.pathname === '/api/admin/reports') return jsonRes({ ok: true, count: 0, items: [] });
    if (u.pathname === '/api/admin/comments') return jsonRes({ ok: true, count: 0, comments: [] });
    if (u.pathname === '/api/admin/users') return jsonRes({ ok: true, count: 1, users: [{ uid: 'u1', displayName: 'Reader', email: 'r@test', role: 'user', status: 'active' }] });
    if (u.pathname === '/api/admin/roles') return jsonRes({ ok: true, roles: { admin: ['*'] }, assignments: [{ uid: 'u1', email: 'r@test', role: 'editor' }] });
    if (u.pathname === '/api/admin/logs') return jsonRes({ ok: true, count: 1, logs: [{ ts: '2026-09-30T10:00:00Z', action: 'save_chapter', target: slug, actor: 'admin' }] });
    if (u.pathname === '/api/admin/featured') return jsonRes({ ok: true, featured: [slug], banners: [] });
    if (u.pathname === '/api/admin/pages') return jsonRes({ ok: true, pages: [{ slug: 'about', title: 'Giới thiệu', html: '<p>Test</p>' }] });
    if (u.pathname === '/api/admin/settings') return jsonRes({ ok: true, settings: { siteTitle: 'ssochuz' } });
    if (u.pathname === '/api/admin/media') return jsonRes({ ok: true, count: 1, items: [{ id: 'img1', url: '/api/img/img1', size: 1024, created: '2026-09-30T10:00:00Z' }] });
    if (u.pathname === '/api/book/' + slug) return jsonRes(book);
    return jsonRes({ ok: true });
  };

  const pAdmin = page('admin.html', {
    fetch: apiFetch,
    url: 'https://ssochuz.pages.dev/admin.html',
    config: { CZ_API: 'https://cms.test' },
  });
  await wait(350);
  metaIssues.push(...checkLighthouseMeta(pAdmin.doc, 'admin.html', { requireDesc: false, requireSkip: false }));
  axeReports.push(await runAxe(pAdmin.win, 'admin.html (Cổng đăng nhập)'));

  const input = (el, v) => { el.value = v; el.dispatchEvent(new pAdmin.win.Event('input', { bubbles: true })); };
  const click = (el) => el.dispatchEvent(new pAdmin.win.MouseEvent('click', { bubbles: true }));
  input(pAdmin.doc.querySelector('#v2Api'), 'https://cms.test');
  input(pAdmin.doc.querySelector('#v2Key'), 'test-key');
  await wait(80);
  pAdmin.doc.querySelector('.v2connect').dispatchEvent(new pAdmin.win.Event('submit', { bubbles: true, cancelable: true }));
  await wait(350);

  const tabs = [...pAdmin.doc.querySelectorAll('button[data-tab]')].map((b) => b.getAttribute('data-tab'));
  for (const t of tabs) {
    const b = pAdmin.doc.querySelector(`button[data-tab="${t}"]`);
    if (!b) continue;
    click(b);
    await wait(120);
    const ctx = t === 'overview' ? pAdmin.doc : (pAdmin.doc.querySelector('main') || pAdmin.doc);
    axeReports.push(await runAxe(pAdmin.win, `admin.html (tab: ${t})`, ctx));
  }

  click(pAdmin.doc.querySelector('button[data-tab="list"]'));
  await new Promise((r) => setTimeout(r, 250));
  /* Thư viện mặc định là LƯỚI; các bước tìm dòng bảng cần bật Bảng */
  [...pAdmin.doc.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Bảng')?.click();
  await wait(120);
  await wait(120);
  /* 08/12/2026 — thư viện nay 80 bộ / 20 dòng một trang nên 'third-person' nằm ở
     trang 2 ⇒ tìm dòng trên trang 1 là TypeError (row undefined). Lọc bằng ô tìm
     của chính Thư viện trước, đúng đường người dùng vẫn đi. */
  const qIn = pAdmin.doc.querySelector('main input[placeholder*="Tìm tên"]');
  if (qIn) { input(qIn, slug); await new Promise((r) => setTimeout(r, 250)); }
  const row = [...pAdmin.doc.querySelectorAll('.v2book-table tbody tr')].find((tr) => tr.textContent.includes(slug));
  if (!row) throw new Error('a11y: không thấy dòng ' + slug + ' sau khi lọc — dữ liệu đổi hay ô tìm hỏng?');
  click(row.querySelector('.v2actions button'));
  await wait(250);
  axeReports.push(await runAxe(pAdmin.win, 'admin.html (Soạn truyện & chương Tiptap 3)', pAdmin.doc.querySelector('#pane-edit') || pAdmin.doc));
  pAdmin.win.close();

  /* ---- 3. Đo dung lượng tải trang ban đầu (Lighthouse Performance) ---- */
  const payloads = {
    homeInitial: {
      files: ['index.html', 'cz.css', 'cz-config.js', 'cz-app.js', 'cz-auth.js', 'cz-home.js'],
      maxGzipKb: 140,
    },
    readerInitial: {
      /* 2026-11-26: trang truyện nạp thêm cz-reader.css (phần CSS chỉ nó dùng,
         tách khỏi cz.css). Tổng dung lượng trang đọc gần như không đổi — chỉ
         chia làm hai tệp để cz.css của MỌI trang khỏi chạm trần 215 kB. */
      files: ['truyen.html', 'cz.css', 'cz-reader.css', 'cz-config.js', 'cz-app.js', 'cz-auth.js', 'cz-story.js'],
      maxGzipKb: 160,
    },
    /* Vòng 10: /admin là admin.html (sinh từ mockup) + admin-real.js, KHÔNG còn
       nạp cz.css / admin.css / admin.js. Đo đúng những tệp trình duyệt tải thật.
       Vòng 17: nâng 100 → 115 kB cho cột “Xem trước” của trang chủ — nó dựng
       thẳng từ state đang sửa (banner, quạt hero, Mới cập nhật, Series, lịch)
       nên người chỉnh thấy kết quả trước khi ghi KV, thay cho 4 card rời không
       liên hệ gì với trang thật. Đây là màn hình quản trị trên máy tính, không
       phải trang người đọc; ngân sách trang đọc (home/reader) giữ nguyên. */
    adminInitial: {
      /* §1.41: thêm admin-fonts.css (4,6 kB thô) — tờ @font-face bóc từ src/cz.css
         mà admin.html nay nạp thay cho ba dòng Google Fonts cũ. Tệp woff2 vẫn KHÔNG
         tính ở đây, đúng chính sách sẵn có: font là tài nguyên cache immutable một
         năm, không nằm trong PRECACHE, và trang công khai cũng không bị tính.
         Đổi lại admin BỚT được hai lượt preconnect + một lượt CSS ra host ngoài
         (ba lượt đó chưa từng nằm trong bảng này vì không phải byte của ta). */
      files: ['admin.html', 'admin-real.js', 'admin-fonts.css'],
      /* Vòng 18c: 115 → 125 kB. Vòng 18 thêm số liệu THẬT cho tab Thống kê
         (biểu đồ lượt đọc theo ngày, phiếu theo chương), bảng Kiểm tra dữ liệu
         đọc số chương từ /api/book cho từng bộ, và khối Sức khoẻ KV ở Cài đặt.
         Đây vẫn là màn hình quản trị trên máy tính; ngân sách trang ĐỌC
         (home/reader/…) không đổi. DOCS_HTML lịch sử được sinh thành
         admin-docs.html và chỉ tải khi mở modal, không tính vào payload đầu.
         ------------------------------------------------------------------
         02/12/2026 · 125 → 127 kB: gợi ý thể loại nâng cấp (hàng “Cùng xuất
         hiện” theo dữ liệu thật + gợi ý sửa chính tả). Đã TỐI ƯU trước khi
         nới: rút chú thích trong mã mới, gộp luật CSS, bỏ attribute trùng —
         tổng thêm thực tế chỉ ~1,6 kB gzip, KHÔNG phải “nới cho xong”. Mốc
         này vẫn dưới ngân sách 133 kB của bảng kế hoạch; trang ĐỌC không đổi.
         ------------------------------------------------------------------
         03/12/2026 · 127 → 129 kB: nút SAO LƯU ẢNH về R2 trong tab Kiểm tra
         dữ liệu (bước dọn egress Supabase, chủ trang không gõ curl được) +
         card đọc trạng thái kho THẬT từ /api/health thay câu ghi cứng sai.
         Đã TỐI ƯU trước khi nới: rút 6 khối chú thích dài, gộp handler, bỏ
         biến thừa — 127,9 → 127,3 kB; phần nới thêm chỉ 0,3 kB. Trang ĐỌC
         (home/reader) không đổi.
         ------------------------------------------------------------------
         04/12/2026 · 129 → 130 kB: card ĐĂNG NHẬP trong Cài đặt — đổi nhà
         cung cấp (Supabase ⇄ Google) bằng nút bấm, không phải sửa
         cz-config.js rồi deploy lại (chủ trang không gõ lệnh được). Đã TỐI
         ƯU trước: rút 4 khối chú thích dài + gộp 2 request /api/health &
         /api/registry thành 1 ⇒ thêm thực tế 0,6 kB, chạm đúng 129,0/129
         nên nới 1 kB để còn biên. Trang ĐỌC (home/reader) không đổi.
         ------------------------------------------------------------------
         05/12/2026 · 130 → 132 kB: card CHUYỂN DỮ LIỆU NGƯỜI DÙNG (3 bước
         Supabase → KV) trong tab Kiểm tra dữ liệu. Bắt buộc phải có: uid do
         Supabase cấp KHÁC sub Google, nên đổi provider mà không chuyển là
         bình luận mất chủ + phiếu bầu lại được. Đã TỐI ƯU trước: rút 3 khối
         chú thích, gọn 4 câu hướng dẫn ⇒ thêm thực tế 0,8 kB. Trang ĐỌC
         không đổi.
         ------------------------------------------------------------------
         05/12/2026 · 132 → 133 kB: nút LÙI đổi chủ bình luận (đổi chủ là thao
         tác không hoàn tác tự nhiên; không có đường về thì không được phép
         làm) + sửa lỗi nhánh mở /admin thiếu phần đọc trạng thái (ba card
         đứng "đang đọc" mãi). Đã rút 3 vòng chú thích + gọn 3 câu hướng dẫn
         trước khi nới ⇒ thêm thực tế 0,4 kB. Trang ĐỌC không đổi.
         05/12/2026 · 133 → 135 kB: nút "Chạy tất cả 4 bước" (tự lặp tới khi
         xong) + sổ nhật ký từng dòng + khoá cứng nút Lưu provider. Đã rút
         chú thích 2 vòng. Đây là TRANG QUẢN TRỊ (người đọc không tải); trang
         đọc/sách vẫn giữ ngân sách riêng.
         05/12/2026 · 135 → 137 kB: nút "Kiểm tra đăng nhập Google" — chẩn đoán
         ba lớp (tải thư viện / hộp Google có mở / Worker nhận thẻ). Lỗi chặn
         đường khi bỏ Supabase là domain chưa khai trong Google Console, và lỗi
         đó KHÔNG hiện trong /admin — chỉ hiện trong popup Google hoặc Console.
         Không có nút này thì chủ trang chỉ biết "bấm đăng nhập không được".
         Đã rút chú thích trước khi nới.
         ------------------------------------------------------------------
         04/12/2026 · 137 → 138 kB: ba lỗi BỐ CỤC sidebar admin đo bằng trình
         duyệt thật (Chromium, 5 khổ + iPhone/iPad):
           • #toasts (z-index 140) phủ đáy màn hình, nằm TRÊN drawer ⇒ hai lối
             thoát cuối của sidebar ("Đăng nhập / nối Worker", "Tài liệu bàn
             giao") bị che, bấm không được. Nay chừa 120px trong chân sidebar.
           • .nav-item>.tx thiếu min-width:0 nên text-overflow:ellipsis không
             chạy: nhãn dài đẩy huy hiệu .ct ra sát mép/tràn hàng.
           • .nav-item .ct cần flex:none để không bị bóp khi hàng quá hẹp.
         Lưu ý mốc cũ: bản ngay trước thay đổi này đã nằm ĐÚNG 137,0/137 kB
         (không còn một byte dư), nên bất kỳ sửa giao diện nào cũng vượt trần.
         Phần thêm thực tế chỉ ~0,1 kB gzip. Trang ĐỌC (home/reader) không đổi.
         06/12/2026 · vẫn 138 kB, không nới thêm: logo admin đổi từ CHỮ GÕ TAY
         sang ẢNH thương hiệu (/assets/brand/ssochuz-logo.png, 699×98) ở hai
         chỗ (sidebar + màn đăng nhập) — nằm gọn trong mức 138 đã mở ở mốc
         trên. Ảnh KHÔNG tính vào payload (cache riêng, cùng chính sách với
         woff2 ở trên); đã rút chú thích ở mockup + admin.css để bù phần
         <img> thêm vào. Trang ĐỌC không đổi.
         08/12/2026 · 138 → 141 kB: tab THỂ LOẠI (danh mục thể loại dùng
         chung — thêm thể loại ngoài danh sách gợi ý, đổi tên để gộp chữ
         lệch). Đã TỐI ƯU trước khi nới: bỏ hẳn card “bộ chưa có thể loại”
         dạng lưới nút (thay bằng một dòng + lối sang Thư viện), rút chú
         thích, gộp câu ⇒ thêm thực tế 1,9 kB gzip cho cả tab mới và phần
         danh mục trong popup gợi ý thể loại. Trang ĐỌC không đổi.
        08/12/2026 · 141 → 142 kB: khối “Số liệu: KV hay Durable Object” ở tab
        Cài đặt (hai nút kiểm binding + chép dữ liệu cũ, câu giải thích
        idempotent). Đã rút chú thích trong mockup/admin-real để bù; phần thêm
        thực tế ~1 kB gzip. Trang ĐỌC không đổi.
        ------------------------------------------------------------------
        11/12/2026 · 142 → 151 kB: chốt an toàn + xử lý cho trình soạn CHƯƠNG —
        ghi nháp NGAY khi đóng/ẩn tab và khi rời tab đang gõ dở (pagehide +
        snapshot trước khi dựng lại — trước đây autosave 550ms bắn sau khi
        #editor đã biến mất ⇒ mất chữ), chặn bấm Lưu/Xuất bản/Thêm/Xoá lặp khi
        PUT đang bay, cấm lưu Hẹn giờ thiếu mốc giờ (Worker treo chương chờ
        vô hạn), dời/đổi khoá nháp theo index khi xoá/di chuyển/nhập thay thế,
        “Nạp lại từ KV” đọc lại KV thật (trước đây chỉ chép từ RAM), Alt+↑/↓
        đổi thứ tự (bấm lặp phím không đốt quota), bấm lọc chỉ dựng danh sách
        (giữ #editor + focus), thêm/nhập chương tự bỏ lọc để thấy ngay, trả
        focus + con trỏ về ô soạn sau khi Lưu, Enter ở ô Tên chương nhảy vào
        soạn. Tính năng mới theo yêu cầu: nút Chèn liên kết + Gỡ liên kết,
        Chèn ảnh từ link (validate http(s), XEM TRƯỚC trước khi chèn, chặn
        javascript:), menu "Chèn" gộp ảnh máy/ảnh link/ngăn cách, ô Tìm +
        Thay thế trong bài (Enter = match kế, Shift+Enter = match trước,
        Escape dọn), Ctrl/Cmd+Enter = Xuất bản ngay, khóa nút khi PUT đang
        bay, thẻ lỗi 403 "Worker từ chối quyền đọc" + Thử lại, nhân bản
        chương (Nháp), bỏ nháp (xác nhận mạnh), số từ mỗi chương trong danh
        sách, kéo-thả đổi thứ tự, dòng chú thích thu gọn. Đã TỐI ƯU trước
        khi nới: rút chú thích + xoá 2 hàm chết (revertChapterBook,
        voteBookLabel). Phần thêm thực tế ~9,7 kB gzip. Trang ĐỌC không đổi.
        11/12/2026 (sửa sau merge PR #166): nút "Ảnh từ máy" lỗi ReferenceError
        ($ chưa định nghĩa trong scope admin-real) ⇒ D.querySelector; tách
        "Ngăn cách" khỏi menu "Chèn" ra thanh công cụ cho dễ bấm. +0,13 kB.
        ------------------------------------------------------------------
        30/12/2026 · 152 → 155 kB: nút “Hộp thoại” trên thanh công cụ soạn
        chương — composer 2 chế độ (Từng dòng / Quick-Paste), xem trước sống,
        bấm thẳng vào khối .sc-chat hoặc .chat-container cũ trong #editor để
        sửa, chèn vào cuối chương. Đã TỐI ƯU trước khi nới: gộp CSS .sc-chat
        một khối (khai báo dùng chung editor + khung xem trước + modal), rút
        chú thích ở bản build, tái dùng token/.tabs/.sw sẵn có. Trang ĐỌC
        không đổi (cz-reader.css giữ nguyên). */
      maxGzipKb: 155,
    },
  };
  const payloadSummary = {};
  for (const [k, cfg] of Object.entries(payloads)) {
    let raw = 0, gz = 0;
    for (const f of cfg.files) {
      const s = gzipSize(f);
      raw += s.rawKb;
      gz += s.gzipKb;
    }
    raw = +raw.toFixed(1);
    gz = +gz.toFixed(1);
    payloadSummary[k] = { rawKb: raw, gzipKb: gz, maxGzipKb: cfg.maxGzipKb };
    if (gz > cfg.maxGzipKb) {
      metaIssues.push(`Payload ${k} vượt ngưỡng gzip ${cfg.maxGzipKb} kB: ${gz} kB`);
    }
  }

  const failedAxe = axeReports.filter((r) => r.violations.length > 0);
  const summary = {
    auditedViews: axeReports.length,
    totalPasses: axeReports.reduce((a, r) => a + r.passes, 0),
    axeViolations: failedAxe,
    lighthouseMetaIssues: metaIssues,
    initialPayloads: payloadSummary,
  };
  console.log(JSON.stringify(summary, null, 1));
  assert.deepStrictEqual(metaIssues, [], 'Lỗi Lighthouse tĩnh: ' + metaIssues.join(' · '));
  assert.deepStrictEqual(failedAxe, [], 'Lỗi trợ năng axe-core: ' + JSON.stringify(failedAxe));
  console.log(`Đạt: ${axeReports.length} màn giao diện đạt 0 lỗi axe-core và đạt chuẩn Lighthouse tĩnh.`);
})().catch((e) => { console.error(e.stack || e); process.exit(1); });

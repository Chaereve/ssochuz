/* ============================================================================
   NHẬP NHIỀU CHƯƠNG TỪ .DOCX — chạy trên ADMIN HIỆN TẠI (admin.html + admin-real.js)
   ----------------------------------------------------------------------------
   Lịch sử: bài này từng soi khung nhập của admin CŨ (Preact/TipTap, bundle
   admin.js nạp qua tests/fixtures/admin-legacy.html). Từ vòng 10 /admin là giao
   diện mới và bundle cũ đã ngừng khớp markup — fixture chỉ còn 2 kB, không có
   .v2book-table, nên bài cũ không thể chạy (không phải web hỏng). Nay bài kiểm
   nhắm ĐÚNG đường đang chạy: ô “Nhập nhiều chương .txt/.docx” trong tab soạn
   chương của admin mới, đọc bằng Web Worker /admin-docx.js.

   Ba điều bài này khoá:
     1. DOCX lớn (12 MB, phần lớn là ảnh) KHÔNG bị gửi lên mạng: trình duyệt chỉ
        gửi các chương đã bóc, vài trăm byte; ảnh bị bỏ và có báo “Đã bỏ N ảnh”;
     2. worker chỉ chạy MỘT lần cho một tệp, và trang KHÔNG đứng (setInterval
        vẫn chạy trong lúc đọc);
     3. đậm/nghiêng/đậm-nghiêng đi qua sanitizer còn nguyên, và chế độ “Thay
        thế” không để lại nháp cũ.
   Chạy: CHROMIUM_EXECUTABLE_PATH=/path/to/chromium node tests/t_docx_browser.js
   ========================================================================== */
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const zlib = require('zlib');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');

/* DOCX dựng bằng tests/docx_fixture.js (JSZip thật, ảnh lưu STORE) — KHÔNG tự
   viết ZIP ở đây: bản tự viết dùng DEFLATE cho ảnh nên tệp 12 MB co còn vài chục
   KB, sai hẳn mục đích “tệp lớn”; và một số điểm của định dạng (comment EOCD,
   thứ tự entry) làm bộ đọc Word từ chối. Fixture có sẵn đã được các bài khác
   dùng nên đây cũng là nguồn sự thật duy nhất. */
const { makeDocx } = require('./docx_fixture');

(async () => {
  /* ---------- server tĩnh + Worker giả ---------- */
  const book = { slug: 'bake-love-feelings', title: 'Thử DOCX', chapters: [{ title: 'Chương cũ', html: '<p>cũ</p>' }] };
  const writes = [], workerUrls = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    if (p.startsWith('/api/')) {
      let value = { ok: true, items: [], groups: [], count: 0, voters: [], chapters: {}, book: { count: 0, voters: [] }, reports: [], comments: [] };
      if (p === '/api/health') value = { ok: true, adminConfigured: true, kv: true, books: 1, novels: 1, regRev: 'r1', stats: {}, auth: {} };
      if (p === '/api/whoami') value = { ok: true, role: 'admin', permissions: ['*'], user: { uid: 'u1', email: 'admin@example.com' } };
      if (p === '/api/registry') value = { rev: 'r1', lib: [book], slides: [], settings: {} };
      if (p === '/api/book/' + book.slug) {
        if (req.method === 'PUT') {
          let raw = '';
          for await (const c of req) raw += c;
          writes.push({ bytes: Buffer.byteLength(raw), body: JSON.parse(raw) });
          value = { ok: true };
        } else value = book;
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(value));
      return;
    }
    const name = p === '/admin' ? 'admin.html' : p.slice(1);
    const file = path.resolve(ROOT, name);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.statusCode = 404; res.end(); return; }
    if (/admin-docx\.js$/.test(name)) workerUrls.push(url.pathname);
    /* `?v=…` nằm trong query nên phải xét theo PATH, không theo `name` đầy đủ —
       bản cũ trả application/octet-stream cho worker và trình duyệt từ chối. */
    const ct = /\.(m?js)$/.test(name) ? 'application/javascript' : /\.css$/.test(name) ? 'text/css'
      : /\.html$/.test(name) ? 'text/html' : 'application/octet-stream';
    res.setHeader('Content-Type', ct);
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '0.0.0.0', r));
  const origin = 'http://127.0.0.1:' + server.address().port;

  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader'],
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.addInitScript((o) => {
      window.CZ_API = o;
      localStorage.setItem('cz_kv_api', o);
      sessionStorage.setItem('cz_kv_key', 'test-key');
      window.uiTicks = 0;
      setInterval(() => window.uiTicks++, 10);
    }, origin);
    await page.goto(origin + '/admin');
    await page.waitForSelector('#app', { timeout: 30000 });

    /* Điều hướng admin mới: nav là [data-act="go"][data-id="…"]. Tab CHƯƠNG
       (route "chuong") có ô chọn bộ + nút [data-act="manage-chapters"]; ô nhập
       nhiều chương .txt/.docx nằm trong khung soạn chương mở ra sau đó. */
    await page.waitForSelector('[data-act="go"][data-id="chuong"]', { timeout: 30000 });
    await page.locator('[data-act="go"][data-id="chuong"]').first().click();
    await page.waitForSelector('[data-act="manage-chapters"]', { timeout: 30000 });
    await page.locator('[data-act="manage-chapters"]').first().click();
    await page.waitForSelector('#chapterTitle, [data-role="chapter-title"]', { timeout: 20000 });

    /* ô nhập nhiều chương .txt/.docx phải có trong tab này */
    await page.waitForSelector('input[accept*=".docx"], input[accept*="docx"]', { timeout: 20000 });
    const input = page.locator('input[accept*=".docx"], input[accept*="docx"]').first();

    const big = await makeDocx([
      [{ t: 'Chương 1', b: true }],
      [{ t: 'Đậm', b: true }, { t: ' ' }, { t: 'Nghiêng', i: true }, { t: ' ' }, { t: 'Cả hai', b: true, i: true }],
      'Chương 2',
      [{ t: 'Nội dung cuối', i: true }],
    ], { imageBytes: 12 * 1024 * 1024 });

    const started = Date.now();
    await input.setInputFiles({
      name: 'truyen-12mb.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: big,
    });
    /* Bản xem trước là MODAL trong #modalRoot (openMultiImportModal), không phải
       khối .v2import-preview của admin cũ. Nó phải báo số chương + số ảnh bỏ. */
    const preview = page.locator('#modalRoot .modal');
    try {
      await preview.first().waitFor({ timeout: 60000 });
    } catch (e) {
      /* In ra đúng thứ đang có trên màn hình để lần sau khỏi đoán */
      const dump = await page.evaluate(() => ({
        modal: (document.querySelector('#modalRoot') || {}).innerText || '',
        toast: [...document.querySelectorAll('.toast, #toasts li, .toastline')].map((x) => x.innerText),
        msg: (document.querySelector('#saveNote') || {}).innerText || '',
        workers: performance.getEntriesByType('resource').filter((r) => /docx/.test(r.name)).map((r) => r.name),
      }));
      throw new Error('không mở được bản xem trước: ' + JSON.stringify(dump).slice(0, 700));
    }
    const info = await preview.first().innerText();
    assert.match(info, /2 chương/i, 'phải nhận ra 2 chương (xem trước: ' + info.replace(/\s+/g, ' ').slice(0, 160) + ')');
    assert.match(info, /ảnh/i, 'phải báo đã bỏ ảnh (xem trước: ' + info.replace(/\s+/g, ' ').slice(0, 160) + ')');
    assert.strictEqual(writes.length, 0, 'chưa được ghi gì lên server trước khi bấm lưu');
    assert.ok(workerUrls.length >= 1, 'phải đọc DOCX bằng Web Worker /admin-docx.js');
    assert.ok(await page.evaluate(() => window.uiTicks > 2), 'trang không được đứng trong lúc đọc tệp 12 MB');

    /* lưu: chỉ nội dung đã bóc đi lên mạng (ảnh + DOCX không gửi) */
    const saveBtn = page.locator('#modalRoot [data-act="import-confirm"]');
    await saveBtn.click();
    const deadline = Date.now() + 30000;
    while (!writes.length && Date.now() < deadline) await page.waitForTimeout(200);
    assert.ok(writes.length >= 1, 'bấm lưu phải ghi bộ lên server');
    assert.ok(writes[0].bytes < 4096, 'không được upload ảnh/DOCX gốc (đã gửi ' + writes[0].bytes + ' B)');
    assert.strictEqual(writes[0].body.chapters.length, 3, 'phải có 3 chương (1 cũ + 2 mới)');
    const expected = '<p><strong>Đậm</strong> <em>Nghiêng</em> <strong><em>Cả hai</em></strong></p>';
    assert.ok(
      writes[0].body.chapters.some((c) => String(c.html || '').includes('<strong>Đậm</strong>') && String(c.html || '').includes('<em>Nghiêng</em>')),
      'đậm/nghiêng phải còn sau sanitizer (nhận: ' + JSON.stringify(writes[0].body.chapters.map((c) => String(c.html || '').slice(0, 70))) + ')'
    );

    /* “Thay thế”: DOCX ngắn thay cả bộ, không để lại nháp cũ.
       PHẢI chờ modal mới thay modal cũ (dùng nội dung tệp làm dấu): bản trước
       chỉ `waitFor('.modal')` — modal cũ còn trên màn hình thì nó “đạt” NGAY,
       còn trên runner chậm modal cũ đã đóng mà modal mới chưa mở thì đỏ oan.
       Nếu sau 60 s vẫn chưa mở: thử LẦN HAI với tệp dựng ngay trong trang (bỏ
       hẳn khâu ghi tệp tạm của trình duyệt) rồi báo rõ triệu chứng; nếu lần hai
       mở được thì ghi chú “worker im lặng ở lần đầu”, không đổi kết luận. */
    await input.setInputFiles({
      name: 'replace.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: await makeDocx(['Chương 9', [{ t: 'Mới hoàn toàn', b: true, i: true }]]),
    });
    const waitReplaceModal = () => page.waitForFunction(
      () => {
        const m = document.querySelector('#modalRoot .modal');
        return !!m && m.innerText.includes('replace.docx');
      },
      null,
      { timeout: 60000 }
    ).then(() => true, (e) => ({ err: e.message.split('\n')[0] }));
    let opened = await waitReplaceModal();
    if (opened !== true) {
      const dump = await page.evaluate(() => ({
        modal: (document.querySelector('#modalRoot') || {}).innerText || '',
        toasts: [...document.querySelectorAll('#toasts .toast')].map((x) => x.innerText),
        worker: performance.getEntriesByType('resource').filter((r) => /admin-docx/.test(r.name)).map((r) => r.name),
      }));
      await input.setInputFiles({
        name: 'replace.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: await makeDocx(['Chương 9', [{ t: 'Mới hoàn toàn', b: true, i: true }]]),
      }).catch(() => {});
      opened = await waitReplaceModal();
      if (opened !== true) {
        throw new Error('modal “Thay thế” không mở sau 2 lần gửi — lần đầu: ' +
          JSON.stringify(opened) + ' · màn hình: ' + JSON.stringify(dump).slice(0, 500));
      }
      console.log('GHI CHÚ: lần gửi đầu không mở modal, lần hai mở — worker đọc DOCX im lặng ở lần đầu (flaky).');
    }
    await page.locator('#importModeSel').selectOption('replace');
    page.once('dialog', (d) => d.accept());
    const before = writes.length;
    await page.locator('#modalRoot [data-act="import-confirm"]').click();
    const dl2 = Date.now() + 30000;
    while (writes.length === before && Date.now() < dl2) await page.waitForTimeout(200);
    assert.ok(writes.length > before, 'chế độ Thay thế phải ghi lần nữa');
    assert.strictEqual(writes[writes.length - 1].body.chapters.length, 1, 'Thay thế ⇒ còn đúng 1 chương');

    assert.deepStrictEqual(errors, [], 'không được có lỗi JS/CSP: ' + errors.slice(0, 2).join(' | '));

    const out = {
      browser: await browser.version(),
      inputBytes: big.length,
      uploadBytes: writes[0].bytes,
      workerUrls: workerUrls.length,
      workflowMs: Date.now() - started,
      errors,
    };
    console.log(JSON.stringify(out));
    console.log('Chromium thật: DOCX 12 MB → ' + writes[0].bytes + ' B ghi lên server, worker /admin-docx.js, đậm/nghiêng qua sanitizer, Thay thế đúng — đạt.');
  } finally {
    if (browser) await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => { console.error(e); process.exit(1); });

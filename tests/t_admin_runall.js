/* ============================================================================
   NÚT "CHẠY TẤT CẢ 4 BƯỚC" — CHẠY THẬT TRONG JSDOM (05/12/2026)
   ----------------------------------------------------------------------------
   Vì sao có bài này: chủ trang không rành kỹ thuật ("t ko rành ba cái này").
   Bốn nút riêng lẻ đòi nhớ thứ tự, nhớ "bấm lại khi còn dở", tự đối chiếu "đã
   xong chưa" — đó là chỗ sai. Nút "Chạy tất cả" gom lại thành một lần bấm.

   Bài này nạp admin.html + admin-real.js THẬT, Worker giả CÓ TRẠNG THÁI (nhớ
   đã chạy tới đâu), rồi bấm nút như người dùng. Mỗi ca dựng một trang mới để
   không dính trạng thái của nhau (bài t_admin_runtime từng bị đúng lỗi này:
   ca trước bật cờ, ca sau tưởng trang nói dối).

   Khoá những điều KHÔNG được sai:
     1. Đi ĐÚNG thứ tự 1→2→3→4. Đổi chủ (3) trước khi chép tủ truyện (2) là
        dữ liệu bị gán cho người chưa có tủ truyện.
     2. LẶP khi còn dở — nhưng dừng khi 3 lượt liền không tiến triển (không
        ngồi bấm 20 lần vô ích).
     3. Chỉ báo XONG sau khi /api/admin/uid-remain xác nhận `xong:true` —
        không tin chuỗi vừa chạy.
     4. Còn người chưa có mã Google ⇒ DỪNG ở bước 1 và nói cần gì.
     5. Lỗi giữa chừng ⇒ DỪNG, hiện nguyên văn, và câu "bấm lại không mất gì".
     6. Không lỗi JS nào.

   Chạy: node tests/t_admin_runall.js
   ========================================================================== */
const path = require('path');
process.chdir(path.join(__dirname, '..'));
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('./node_modules/jsdom');

let HTML = fs.readFileSync('admin.html', 'utf8');
HTML = HTML.replace(/<script src="\/admin-real\.js[^"]*"><\/script>/,
  () => '<script>' + fs.readFileSync('admin-real.js', 'utf8') + '</script>');

let bad = 0;
function fail(msg) { console.error('✗ ' + msg); bad++; }

/* ── Worker giả CÓ TRẠNG THÁI ────────────────────────────────────────────
   `migrateLeft`: số lượt nữa mới chép xong (để thử LẶP).
   `migrateStuck`: chép được 0 người mỗi lượt (để thử DỪNG khi bế tắc).
   `missing`: còn mấy người chưa có mã Google.
   `failAt`: đường dẫn nào đó trả 500. */
async function boot(opts) {
  opts = opts || {};
  const st = {
    calls: [],
    migrateLeft: opts.migrateLeft == null ? 2 : opts.migrateLeft,
    migrateStuck: !!opts.migrateStuck,
    missing: opts.missing || 0,
    failAt: opts.failAt || null,
    remain: opts.remain || { ok: true, xong: false, buoc: 2, lyDo: 'Chưa chép xong tủ truyện + tiến độ.' },
  };
  const J = (obj, status = 200) => ({
    ok: status >= 200 && status < 300, status,
    headers: { get: () => 'application/json' },
    json: async () => obj, text: async () => JSON.stringify(obj),
  });
  function fakeFetch(url, init = {}) {
    const u = String(url);
    const m = /^https:\/\/worker\.test(\/[^?]*)/.exec(u);
    const p = m ? m[1] : u;
    const method = String(init.method || 'GET').toUpperCase();
    st.calls.push(method + ' ' + p);
    if (st.failAt && p === st.failAt) {
      return J({ ok: false, error: 'Worker hỏng (giả lập)' }, 500);
    }
    if (p === '/api/health') {
      return J({ ok: true, overflow: { r2: true, supabase: false, covers: 0, images: 0 }, auth: { supabase: true, google: true, session: true } });
    }
    if (p === '/api/admin/uid-remain') return J(st.remain);
    if (p === '/api/admin/uidmap' && method === 'GET') {
      return J({ ok: true, status: { uidmap: { ready: st.missing === 0, total: 5, mapped: 5 - st.missing, missing: st.missing }, progress: {}, steps: {} }, deps: { items: [], conLai: 0, sanSangXoa: false } });
    }
    if (p === '/api/admin/uidmap' && method === 'POST') {
      return J({ ok: true, ready: st.missing === 0, total: 5, mapped: 5 - st.missing, missing: st.missing ? [{ email: 'x@y.z' }] : [] });
    }
    if (p === '/api/admin/uid-migrate') {
      if (st.migrateStuck) return J({ ok: true, written: 0, merged: 0, done: false, upcoming: 9 });
      if (st.migrateLeft > 0) { st.migrateLeft--; return J({ ok: true, written: 2, merged: 0, done: false, upcoming: st.migrateLeft }); }
      return J({ ok: true, written: 1, merged: 0, done: true, upcoming: 0 });
    }
    if (p === '/api/admin/uid-rewrite') return J({ ok: true, comments: 3, rates: 1, voters: 2, truncated: false, failed: [] });
    if (p === '/api/admin/uid-spaces') return J({ ok: true, moved: 1, empty: 0, done: true, upcoming: 0, failed: [] });
    if (p === '/api/registry') return J({ ok: true, lib: [], settings: { auth: { provider: 'supabase' } } });
    return J({ ok: true });
  }

  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String((e && e.detail && e.detail.message) || e)));
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://admin.test/admin.html', virtualConsole: vc,
    beforeParse(win) {
      win.fetch = fakeFetch;
      win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      win.scrollTo = () => {};
      win.Element.prototype.scrollIntoView = function () {};
      win.addEventListener('error', (e) => errors.push('win: ' + (e.message || '')));
      win.console.error = (...a) => errors.push('cerr: ' + a.join(' '));
      win.localStorage.setItem('cz_kv_api', 'https://worker.test');
      win.sessionStorage.setItem('cz_kv_key', 'k-thu');
    },
  });
  const win = dom.window;
  await new Promise((r) => setTimeout(r, 800));
  const doc = win.document;
  const click = (act, id) => {
    const sel = id ? '[data-act="' + act + '"][data-id="' + id + '"]' : '[data-act="' + act + '"]';
    const el = doc.querySelector(sel);
    if (!el) return false;
    if (el.disabled) return 'disabled';
    el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    return true;
  };
  /* admin-real.js được NHÚNG vào HTML nên `body.textContent` có cả mã nguồn —
     dò chữ trong đó là bắt chính chuỗi 'XONG CẢ 4 BƯỚC' viết trong code. Phải
     lấy chữ ĐANG HIỂN THỊ: bỏ mọi <script>/<style>, cộng textContent của phần
     còn lại. (Lỗi này từng làm test báo sai bệnh hai lần.) */
  const text = () => {
    const clone = doc.body.cloneNode(true);
    clone.querySelectorAll('script,style,template').forEach((el) => el.remove());
    return clone.textContent || '';
  };
  return { win, doc, st, errors, click, text };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return true; await wait(60); }
  return false;
}

(async () => {
  /* ── CA 1: chạy trọn 4 bước, có LẶP ở bước 2, kết thúc bằng KIỂM TRA ── */
  {
    const p = await boot({ migrateLeft: 2, remain: { ok: true, xong: true, buoc: 0, lyDo: 'Đã chuyển xong toàn bộ dữ liệu người dùng.' } });
    if (!p.click('go', 'kiem-tra-du-lieu')) fail('CA1: không mở được tab Kiểm tra dữ liệu');
    await wait(250);
    p.st.calls.length = 0;
    const r = p.click('uid-all');
    if (r !== true) fail('CA1: không bấm được nút "Chạy tất cả" (' + r + ')');
    await waitFor(() => /XONG|Dừng|dừng|Kiểm tra lại|CHƯA đăng nhập/.test(p.text()), 9000);
    await wait(300);

    const order = p.st.calls
      .filter((c) => /^POST \/api\/admin\/(uidmap|uid-migrate|uid-rewrite|uid-spaces)$/.test(c))
      .map((c) => c.replace('POST /api/admin/', ''));
    const want = ['uidmap', 'uid-migrate', 'uid-migrate', 'uid-migrate', 'uid-rewrite', 'uid-spaces'];
    if (JSON.stringify(order) !== JSON.stringify(want)) {
      fail('CA1: thứ tự/số lượt sai. Thấy ' + JSON.stringify(order) + ' — cần ' + JSON.stringify(want)
        + ' (bước 2 còn dở 2 lượt ⇒ phải LẶP đúng 2 lần rồi mới sang bước 3).');
    }
    const migrates = order.filter((x) => x === 'uid-migrate').length;
    if (migrates < 2) fail('CA1: bước 2 chỉ chạy ' + migrates + ' lần dù Worker báo còn dở — dừng giữa đường.');
    if (!p.st.calls.includes('GET /api/admin/uid-remain')) {
      fail('CA1: chạy xong mà KHÔNG kiểm tra lại bằng /api/admin/uid-remain — trang chỉ tin chuỗi vừa chạy, có thể nói dối.');
    }
    if (!/XONG CẢ 4 BƯỚC/.test(p.text())) {
      fail('CA1: Worker đã xác nhận xong mà trang không báo XONG cho người dùng.');
    }
    const real = p.errors.filter((e) => !/Not implemented|navigation/i.test(e));
    if (real.length) fail('CA1 lỗi JS: ' + real.slice(0, 2).join(' | '));
    p.win.close();
  }

  /* ── CA 2: còn người CHƯA có mã Google ⇒ DỪNG ở bước 1, nói rõ cần gì ── */
  {
    const p = await boot({ missing: 2 });
    if (!p.click('go', 'kiem-tra-du-lieu')) fail('CA2: không mở được tab');
    await wait(250);
    p.st.calls.length = 0;
    p.click('uid-all');
    await waitFor(() => /dry-run|Google identity|UID chưa ghép/i.test(p.text()), 6000);
    await wait(200);
    if (p.st.calls.some((c) => c.includes('uid-migrate'))) {
      fail('CA2: còn người chưa có mã Google mà vẫn sang bước 2 — chép dữ liệu cho một tập người thiếu (người còn lại mất tủ truyện khi đổi provider).');
    }
    if (!/dry-run|Google identity|UID chưa ghép/i.test(p.text())) {
      fail('CA2: dừng ở bước 1 mà không hướng dẫn dry-run/kiểm tra Google identity.');
    }
    if (!/Supabase/.test(p.text())) {
      fail('CA2: không trấn an "dữ liệu của họ vẫn ở Supabase" — người dùng sẽ tưởng mất.');
    }
    p.win.close();
  }

  /* ── CA 3: bước 2 KHÔNG TIẾN TRIỂN ⇒ dừng sau 3 lượt, không bấm 20 lần ── */
  {
    const p = await boot({ migrateStuck: true });
    if (!p.click('go', 'kiem-tra-du-lieu')) fail('CA3: không mở được tab');
    await wait(250);
    p.st.calls.length = 0;
    p.click('uid-all');
    await waitFor(() => /không tiến triển|không chép thêm|Dừng/.test(p.text()), 8000);
    await wait(300);
    const n = p.st.calls.filter((c) => c.includes('uid-migrate')).length;
    if (n > 4) {
      fail('CA3: gọi bước 2 tới ' + n + ' lần dù KHÔNG chép thêm được ai. Người dùng phải ngồi chờ vô ích rồi nhận câu chung chung.');
    }
    if (!/không chép thêm|không tiến triển/.test(p.text())) {
      fail('CA3: dừng mà không nói lý do ("không chép thêm được ai").');
    }
    p.win.close();
  }

  /* ── CA 4: Worker lỗi giữa chừng ⇒ dừng, nói rõ, KHÔNG nói xong ──────── */
  {
    const p = await boot({ failAt: '/api/admin/uid-rewrite' });
    if (!p.click('go', 'kiem-tra-du-lieu')) fail('CA4: không mở được tab');
    await wait(250);
    p.click('uid-all');
    await waitFor(() => /Bước 3 lỗi|Dừng vì lỗi|XONG CẢ 4 BƯỚC/.test(p.text()), 8000);
    await wait(300);
    const t = p.text();
    if (/XONG CẢ 4 BƯỚC/.test(t)) {
      fail('CA4: Worker lỗi ở bước 3 mà trang báo "XONG CẢ 4 BƯỚC" — loại lỗi tệ nhất.');
    }
    if (!/không mất gì|Bấm lại|bấm lại/.test(t)) {
      fail('CA4: gặp lỗi mà không trấn an "bấm lại, không mất gì".');
    }
    if (p.st.calls.some((c) => c.includes('uid-spaces'))) {
      fail('CA4: bước 3 lỗi mà vẫn chạy bước 4 — đi tiếp cho có.');
    }
    p.win.close();
  }

  /* ── CA 5: lỗi MẠNG/HẾT GIỜ ở bước 2 ⇒ phải báo, không "XONG" ────────
     Đây là lỗi thật đã tái hiện (05/12/2026): `call()` không bắt lỗi nên chuỗi
     promise bị ngắt, `step1()` không biết, và trang vẫn chạy tiếp tới kết luận
     "XONG CẢ 4 BƯỚC" trong khi bước 3 trả 500. Khoá lại bằng ca này.
     Mô phỏng khác CA4: KHÔNG trả HTTP lỗi, mà NÉM lỗi mạng (đứt kết nối, hết
     giờ) — đúng loại lỗi apiCall đổi thành exception. */
  {
    const p = await boot({});
    /* thay fetch sau khi trang đã nạp: từ đây uid-rewrite ném lỗi mạng */
    const origFetch = p.win.fetch;
    p.win.fetch = function (url, init) {
      if (String(url).includes('/api/admin/uid-rewrite')) return Promise.reject(new TypeError('Failed to fetch'));
      return origFetch(url, init);
    };
    if (!p.click('go', 'kiem-tra-du-lieu')) fail('CA5: không mở được tab');
    await wait(250);
    p.click('uid-all');
    await waitFor(() => /Bước 3 lỗi|Dừng vì lỗi|XONG CẢ 4 BƯỚC/.test(p.text()), 9000);
    await wait(300);
    const t = p.text();
    if (/XONG CẢ 4 BƯỚC/.test(t)) {
      fail('CA5: đứt mạng ở bước 3 mà trang báo "XONG CẢ 4 BƯỚC" — người dùng tưởng xong, đổi provider, mất chủ bình luận.');
    }
    if (!/Bước 3 lỗi|Dừng vì lỗi/.test(t)) {
      fail('CA5: đứt mạng mà không hiện lỗi nào cho người dùng thấy.');
    }
    p.win.close();
  }

  if (!bad) console.log('ĐẠT: "Chạy tất cả 4 bước" đi đúng thứ tự, lặp khi còn dở, KHÔNG lặp vô ích khi bế tắc, dừng đúng chỗ khi lỗi, và chỉ báo xong sau khi Worker xác nhận.');
  process.exit(bad ? 1 : 0);
})();

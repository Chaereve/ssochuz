/* ============================================================================
   CHẠY THẬT admin-real.js TRONG JSDOM — TÌM LỖI TĨNH KHÔNG THẤY (05/12/2026)
   ----------------------------------------------------------------------------
   Các bài t_admin_*.js trước chỉ SOI CHUỖI trong tệp (regex). Cách đó bắt được
   "thiếu handler", "thiếu nút", nhưng KHÔNG bắt được: bấm nút rồi văng lỗi,
   gọi endpoint sai hai lần, nuốt lỗi rồi hiện "thành công", state gán sai kiểu.
   Bài này nạp admin.html THẬT + admin-real.js THẬT vào jsdom, có Worker giả
   đếm từng request, rồi BẤM NÚT như người dùng.

   Những gì nó khoá:
     1. Mở /admin: /api/health phải gọi ĐÚNG MỘT lần (không gọi hai lần cho
        hai card khác nhau — mỗi lượt gọi là một subrequest trên Cloudflare).
     2. Bấm nút 1 (dựng bảng ánh xạ) → phải gọi POST /api/admin/uidmap.
     3. Kết quả phải HIỆN RA cho người dùng thấy (không im lặng).
     4. Worker trả 401 → phải báo lỗi, KHÔNG được hiện như thành công.
     5. Bấm nút 2 khi chưa đủ điều kiện → không được gọi endpoint.
     6. Không có lỗi JS nào trong suốt quá trình (jsdom bắt được).

   Chạy: node tests/t_admin_runtime.js
   ========================================================================== */
const path = require('path');
process.chdir(path.join(__dirname, '..'));
const fs = require('fs');
const assert = require('assert/strict');
const { JSDOM, VirtualConsole } = require('./node_modules/jsdom');

/* admin.html nạp admin-real.js bằng <script src="…">. jsdom KHÔNG tải script
   qua mạng, nên phải nhúng nội dung thật vào (đúng tệp đang phát hành). */
let HTML = fs.readFileSync('admin.html', 'utf8');
HTML = HTML.replace(/<script src="\/admin-real\.js[^"]*"><\/script>/,
  () => '<script>' + fs.readFileSync('admin-real.js', 'utf8') + '</script>');
const CALLS = [];          /* { method, path } */
let failNext = null;       /* nếu đặt: request kế tiếp trả lỗi này */
/* /api/admin/uid-remain: dùng HÀNG ĐỢI để mô phỏng "đang dở → xong", đúng như
   Worker thật sau khi chạy 4 bước. */
const MAP_POST = { missing: false };
const REMAIN = {
  seq: [],
  last: { ok: true, xong: false, buoc: 2, lyDo: 'Chưa chép xong tủ truyện + tiến độ.' },
};

function fakeFetch(url, init = {}) {
  const u = String(url);
  const m = /^https:\/\/worker\.test(\/[^?]*)/.exec(u);
  const method = String(init.method || 'GET').toUpperCase();
  CALLS.push({ method, path: m ? m[1] : u });

  const J = (obj, status = 200) => ({
    ok: status >= 200 && status < 300, status,
    headers: { get: () => 'application/json' },
    json: async () => obj, text: async () => JSON.stringify(obj),
  });

  if (failNext) { const f = failNext; failNext = null; return f(); }

  if (u.includes('/api/health')) {
    return J({ ok: true, overflow: { r2: true, supabase: false, covers: 0, images: 0 }, auth: { supabase: true, google: true, session: true } });
  }
  if (u.includes('/api/admin/uidmap') && method === 'GET') {
    return J({ ok: true, status: { uidmap: { ready: false, total: 5, mapped: 4, missing: 1 }, progress: {}, steps: { one: 'blocked', two: 'todo', three: 'todo', four: 'todo' } }, deps: { items: [{ id: 'a', name: 'Đăng nhập', con: true, chiTiet: 'provider = supabase' }], conLai: 1, sanSangXoa: false } });
  }
  if (u.includes('/api/admin/uidmap') && method === 'POST') {
    /* MAP_POST.missing: ca "còn người chưa ánh xạ" dùng cờ này (xem 5d) */
    return J({ ok: true, ready: !MAP_POST.missing, total: 5, mapped: MAP_POST.missing ? 4 : 5,
      missing: MAP_POST.missing ? [{ email: 'x@y.z', name: 'X' }] : [] });
  }
  if (u.includes('/api/admin/uid-migrate')) {
    MIGRATE.n++;
    /* lượt 1 còn dở, lượt 2 xong ⇒ code PHẢI lặp, và chỉ lặp đúng số cần */
    return J(MIGRATE.n === 1
      ? { ok: true, written: 2, merged: 0, done: false, upcoming: 1 }
      : { ok: true, written: 1, merged: 0, done: true, upcoming: 0 });
  }
  if (u.includes('/api/admin/uid-remain')) return J(REMAIN.seq.length ? REMAIN.seq.shift() : REMAIN.last);
  if (u.includes('/api/admin/uid-rewrite')) return J({ ok: true, dryRun: true, comments: 3, rates: 1, voters: 2 });
  if (u.includes('/api/admin/uid-spaces')) return J({ ok: true, moved: 1, empty: 0, failed: [], done: true, upcoming: 0 });
  if (u.includes('/api/registry')) return J({ ok: true, lib: [], settings: { auth: { provider: 'supabase' } } });
  return J({ ok: true });
}

(async () => {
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
      /* Preload admin-real.js sau khi mockup chạy — như admin.html thật (2 script
         gộp trong một tệp sinh). jsdom runScripts xử lý tuần tự nên chỉ cần
         gán CFG trước khi nó chạy. */
      /* admin-real.js đọc CFG từ localStorage với khoá riêng của nó — xem
         admin-real.js để biết tên khoá đúng (bản đầu tôi đoán 'ssochuz-admin-cfg'
         nên CFG rỗng, trang không bao giờ gọi Worker ⇒ test báo sai bệnh). */
      win.localStorage.setItem('cz_kv_api', 'https://worker.test');
      win.sessionStorage.setItem('cz_kv_key', 'k-thu');
    },
  });
  const win = dom.window;
  await new Promise((r) => setTimeout(r, 900));

  const doc = win.document;

  /* ── 1. mở /admin: /api/health gọi mấy lần? ────────────────────────── */
  const healthCalls = CALLS.filter((c) => c.path === '/api/health');
  if (healthCalls.length > 1) {
    console.error('✗ LỖI: mở /admin gọi /api/health ' + healthCalls.length + ' lần (phải là 1).');
    console.error('  Mỗi lượt là một subrequest Cloudflare. Hai card (Sức khoẻ + Đăng nhập) đang gọi riêng.');
    process.exitCode = 1;
  }
  if (!healthCalls.length) {
    console.error('✗ LỖI: mở /admin KHÔNG gọi /api/health — hai card sẽ hiện "đang đọc trạng thái" mãi mãi.');
    process.exitCode = 1;
  }

  /* ── 2. sang tab "Kiểm tra dữ liệu" rồi bấm nút 1 ─────────────────── */
  /* Nút nằm trong tab con — phải mở tab trước (người dùng cũng phải bấm vào
     mục đó, nên bài kiểm đi đúng đường của người dùng). */
  const goTab = (id) => {
    const el = doc.querySelector('[data-act="go"][data-id="' + id + '"]');
    if (el) { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); return true; }
    return false;
  };
  const clickAct = (act) => {
    const el = doc.querySelector('[data-act="' + act + '"]');
    if (!el) return false;
    el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    return true;
  };

  if (!goTab('kiem-tra-du-lieu')) {
    console.error('✗ LỖI: không tìm thấy mục "Kiểm tra dữ liệu" trong menu.');
    process.exitCode = 1;
  }
  await new Promise((r) => setTimeout(r, 300));
  CALLS.length = 0;
  const hasBtn1 = clickAct('uid-map');
  await new Promise((r) => setTimeout(r, 400));
  if (!hasBtn1) {
    console.error('✗ LỖI: không tìm thấy nút "1. Dựng bảng ánh xạ" trong admin.html.');
    process.exitCode = 1;
  } else {
    const post = CALLS.filter((c) => c.method === 'POST' && c.path === '/api/admin/uidmap');
    if (!post.length) {
      console.error('✗ LỖI: bấm nút 1 mà KHÔNG gọi POST /api/admin/uidmap. Các request đã thấy: '
        + JSON.stringify(CALLS.map((c) => c.method + ' ' + c.path)));
      process.exitCode = 1;
    }
  }

  /* ── 3. kết quả phải hiện ra cho người dùng ────────────────────────── */
  const bodyText = () => doc.body.textContent || '';
  if (hasBtn1 && !/4\/5|Ánh xạ/.test(bodyText())) {
    console.error('✗ LỖI: bấm nút 1 xong không thấy kết quả nào hiện trên trang (người dùng bấm mà không biết chuyện gì xảy ra).');
    process.exitCode = 1;
  }

  /* ── 4. Worker 401 → phải báo lỗi, không được giả vờ thành công ────── */
  failNext = () => ({ ok: false, status: 401, headers: { get: () => 'application/json' }, json: async () => ({ ok: false, error: 'sai ADMIN_KEY' }), text: async () => 'sai ADMIN_KEY' });
  CALLS.length = 0;
  clickAct('uid-map');
  await new Promise((r) => setTimeout(r, 400));
  if (/Ánh xạ 4\/5/.test(bodyText()) && !/Chưa làm được|sai ADMIN_KEY|401/.test(bodyText())) {
    console.error('✗ LỖI: Worker trả 401 nhưng trang vẫn hiện như thành công — đây là loại lỗi tệ nhất (người dùng tưởng đã xong).');
    process.exitCode = 1;
  }

  /* ── 5. nút 2 phải BỊ KHOÁ khi uidmap chưa ready ───────────────────── */
  const btn2 = doc.querySelector('[data-act="uid-migrate"]');
  if (btn2 && !btn2.disabled) {
    /* sau lần bấm 1, trạng thái vẫn ready:false (4/5 người) ⇒ nút 2 phải tắt */
    console.error('✗ LỖI: còn người chưa ánh xạ (4/5) mà nút "2. Chép tủ truyện" vẫn bấm được — bấm là mất dữ liệu của người thứ 5.');
    process.exitCode = 1;
  }

  /* ── 5b. CHỐT CỨNG: nút Lưu provider phải TẮT khi chưa chuyển xong ──
     Đây là điều người dùng chọn ("khoá hẳn"). Trước đây chỉ là một dòng cảnh
     báo — bấm qua được, và đổi provider trước khi chuyển dữ liệu là MẤT chủ
     bình luận vĩnh viễn. */
  {
    /* card Đăng nhập nằm ở tab Cài đặt — phải mở tab như người dùng */
    goTab('cai-dat');
    await new Promise((r) => setTimeout(r, 250));
    /* phải CHỌN Google thì nút Lưu mới là nút "Lưu Google" cần khoá —
       khi đang là Supabase, nút Lưu phải sáng (lưu Supabase không mất gì). */
    const gBtn = doc.querySelector('[data-act="auth-provider"][data-id="google"]');
    if (gBtn) {
      gBtn.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 200));
    }
    const btnSave = doc.querySelector('[data-act="auth-save"]');
    if (!btnSave) {
      console.error('✗ LỖI: không thấy nút Lưu cấu hình đăng nhập để kiểm chốt cứng.');
      process.exitCode = 1;
    } else if (!btnSave.disabled) {
      console.error('✗ LỖI: dữ liệu người dùng CHƯA chuyển xong mà nút Lưu đăng nhập vẫn bấm được ⇒ đổi sang Google là mất chủ bình luận, không lấy lại được.');
      process.exitCode = 1;
    } else if (gBtn && gBtn.classList.contains('pri') && !/Nút Lưu đang tắt|còn <b>bước/.test(doc.body.innerHTML)) {
      /* tắt nút mà không nói VÌ SAO là chặn mù — người dùng không biết làm gì */
      console.error('✗ LỖI: đang chọn Google mà nút Lưu tắt mà không có câu giải thích nào trên trang.');
      process.exitCode = 1;
    }
  }

  /* ── 5d. còn người chưa ánh xạ ⇒ "Chạy tất cả" phải DỪNG ở bước 1 và nói
     rõ cần gì — chạy tiếp là bỏ rơi đúng người đó. ─────────────────────── */
  {
    MAP_POST.missing = true;
    REMAIN.seq = [];
    goTab('kiem-tra-du-lieu');
    await new Promise((r) => setTimeout(r, 250));
    CALLS.length = 0;
    clickAct('uid-all');
    for (let i = 0; i < 25 && !CALLS.some((c) => c.path === '/api/admin/uid-migrate'); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    if (CALLS.some((c) => c.path === '/api/admin/uid-migrate')) {
      console.error('✗ LỖI: còn người CHƯA có mã Google mà "Chạy tất cả" vẫn sang bước 2 — chép dữ liệu cho một tập người thiếu.');
      process.exitCode = 1;
    }
    const t = bodyText();
    if (!/CHƯA đăng nhập Google|chưa đăng nhập Google/.test(t)) {
      console.error('✗ LỖI: dừng ở bước 1 mà không nói người dùng cần làm gì (bảo người kia đăng nhập Google).');
      process.exitCode = 1;
    }
    MAP_POST.missing = false;
  }

  /* ── 6. không lỗi JS nào ───────────────────────────────────────────── */
  const real = errors.filter((e) => !/Not implemented|navigation/i.test(e));
  if (real.length) {
    console.error('✗ LỖI JS: ' + real.slice(0, 3).join('\n   '));
    process.exitCode = 1;
  }

  if (!process.exitCode) {
    console.log(JSON.stringify({ errors0: [], dat: 6, healthCalls: healthCalls.length, calls: CALLS.length }));
  }
  dom.window.close();
})();

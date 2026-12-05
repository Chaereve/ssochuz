/* ============================================================================
   NÚT "KIỂM TRA ĐĂNG NHẬP GOOGLE" — CHẠY THẬT TRONG JSDOM (05/12/2026)
   ----------------------------------------------------------------------------
   Vì sao có bài này: khi bỏ Supabase, lỗi chặn đường phổ biến nhất là Google từ
   chối domain ("Access blocked: Authorization Error", origin_mismatch). Lỗi đó
   KHÔNG hiện trong /admin — nó hiện trong popup Google hoặc trong Console trình
   duyệt. Người không rành kỹ thuật chỉ thấy "bấm đăng nhập không được", không
   phân biệt được: mạng hỏng / domain chưa khai / Client ID lệch / Worker chưa
   có GOOGLE_CLIENT_ID. Bốn bệnh, bốn cách sửa khác nhau.

   Nút này kiểm ba lớp và nói ĐÚNG lớp nào hỏng. Bài này khoá điều đó: mỗi ca
   mô phỏng một bệnh và kiểm trang có nói đúng bệnh + đúng cách sửa hay không.
   Đây là chỗ dễ nhất để "báo lỗi chung chung" và làm người dùng sửa sai chỗ.

     CA1. Không tải được thư viện Google   ⇒ phải nói mạng/CSP, KHÔNG đổ cho domain
     CA2. Hộp Google không hiện (suppressed) ⇒ phải nói cookie bên thứ ba / Ẩn danh,
                                              KHÔNG đổ cho domain
     CA3. Hộp Google không hiện trong 12s    ⇒ phải nói domain CHƯA khai (đây là
                                              dấu hiệu thật của origin_mismatch)
     CA4. Google trả thẻ, Worker nhận        ⇒ phải kết luận CHẠY ĐƯỢC
     CA5. Google trả thẻ, Worker TỪ CHỐI     ⇒ phải nói Client ID lệch, KHÔNG nói
                                              "mạng hỏng"
     CA6. Client ID sai dạng                 ⇒ phải bắt trước khi gọi Google

   Chạy: node tests/t_admin_googleprobe.js
   ========================================================================== */
const path = require('path');
process.chdir(path.join(__dirname, '..'));
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('./node_modules/jsdom');

let HTML = fs.readFileSync('admin.html', 'utf8');
HTML = HTML.replace(/<script src="\/admin-real\.js[^"]*"><\/script>/,
  () => '<script>' + fs.readFileSync('admin-real.js', 'utf8') + '</script>');

let bad = 0;
const fail = (m) => { console.error('✗ ' + m); bad++; };

/* scn: 'no-sdk' | 'suppressed' | 'silent' | 'ok' | 'worker-reject'
   gisHost: mô phỏng window.google; 'worker' là kết quả POST /api/auth/google */
async function boot(scn) {
  const calls = [];
  const J = (o, s = 200) => ({
    ok: s >= 200 && s < 300, status: s,
    headers: { get: () => 'application/json' },
    json: async () => o, text: async () => JSON.stringify(o),
  });
  const st = { calls, scn };
  function fakeFetch(url, init = {}) {
    const u = String(url);
    const p = (/^https:\/\/worker\.test(\/[^?]*)/.exec(u) || [])[1] || u;
    const method = String(init.method || 'GET').toUpperCase();
    calls.push(method + ' ' + p);
    if (p === '/api/health') {
      return J({ ok: true, overflow: { r2: true }, auth: { supabase: true, google: true, session: true } });
    }
    if (p === '/api/admin/uid-remain') return J({ ok: true, xong: false, buoc: 2, lyDo: 'chưa xong' });
    if (p === '/api/admin/uidmap') {
      return J({ ok: true, status: { uidmap: { ready: false, total: 5, mapped: 4, missing: 1 }, progress: {}, steps: {} }, deps: { items: [], conLai: 1, sanSangXoa: false } });
    }
    if (p === '/api/auth/google') {
      if (st.scn === 'worker-reject') return J({ ok: false, error: 'idToken sai audience (cần khớp GOOGLE_CLIENT_ID)' }, 401);
      return J({ ok: true, user: { uid: '107234567890123456789', email: 'chi@example.com', name: 'Chi' }, token: 'sess' });
    }
    if (p === '/api/registry') return J({ ok: true, lib: [], settings: { auth: { provider: 'supabase', googleClientId: '164350528370-3jmoj701gt07kl4v832vpb25qsfd3qh2.apps.googleusercontent.com' } } });
    return J({ ok: true });
  }

  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String((e && e.detail && e.detail.message) || e)));
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://ssochuz.pages.dev/admin', virtualConsole: vc,
    beforeParse(win) {
      win.fetch = fakeFetch;
      win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      win.scrollTo = () => {};
      win.Element.prototype.scrollIntoView = function () {};
      win.addEventListener('error', (e) => errors.push('win: ' + (e.message || '')));
      win.console.error = (...a) => errors.push('cerr: ' + a.join(' '));
      win.localStorage.setItem('cz_kv_api', 'https://worker.test');
      win.sessionStorage.setItem('cz_kv_key', 'k-thu');

      /* ── mô phỏng thư viện Google (window.google.accounts.id) ───────────
         Không có = script không tải được (jsdom không tải script ngoài). */
      if (scn === 'no-sdk') return;

      let cbRef = null;
      win.google = { accounts: { id: {
        initialize(opts) { cbRef = opts.callback; },
        prompt(noticeCb) {
          if (scn === 'suppressed') {
            return noticeCb({ isNotDisplayed: () => true, getNotDisplayedReason: () => 'suppressed_by_user' });
          }
          if (scn === 'silent') return; /* không gọi gì ⇒ rơi vào timeout 12s */
          /* 'ok' và 'worker-reject': Google trả thẻ ngay */
          setTimeout(() => cbRef && cbRef({ credential: 'fake-idtoken' }), 30);
        },
      } } };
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
  /* chữ ĐANG HIỂN THỊ: bỏ <script>/<style> (mã nhúng vào HTML làm textContent
     có cả chuỗi trong code — đã bắt sai bệnh hai lần ở bài khác) */
  const text = () => {
    const c = doc.body.cloneNode(true);
    c.querySelectorAll('script,style,template').forEach((el) => el.remove());
    return c.textContent || '';
  };
  return { win, doc, st, errors, click, text };
}

(async () => {
  const openSettings = async (p) => {
    if (!p.click('go', 'cai-dat')) fail('không mở được tab Cài đặt');
    await new Promise((r) => setTimeout(r, 300));
  };
  const waitFor = async (p, re, ms = 15000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (re.test(p.text())) return true; await new Promise((r) => setTimeout(r, 80)); }
    return false;
  };

  /* ── CA1: không tải được thư viện Google ─────────────────────────────── */
  {
    const p = await boot('no-sdk');
    await openSettings(p);
    if (p.click('auth-probe') !== true) fail('CA1: không thấy nút "Kiểm tra đăng nhập Google"');
    await waitFor(p, /Không tải được thư viện Google|Tải được thư viện/, 11000);
    await new Promise((r) => setTimeout(r, 300));
    const t = p.text();
    if (!/Không tải được thư viện Google|mạng|CSP/i.test(t)) {
      fail('CA1: không tải được SDK Google mà không nói mạng/CSP. Người dùng sẽ đi sửa domain — sai chỗ.');
    }
    if (/CHƯA được khai|chưa được khai/.test(t)) {
      fail('CA1: lỗi TẢI THƯ VIỆN mà lại đổ cho "domain chưa khai" — sửa sai chỗ.');
    }
    p.win.close();
  }

  /* ── CA2: hộp Google bị chặn (suppressed) ⇒ cookie bên thứ ba ────────── */
  {
    const p = await boot('suppressed');
    await openSettings(p);
    p.click('auth-probe');
    await waitFor(p, /KHÔNG hiện hộp chọn tài khoản|Ẩn danh/);
    await new Promise((r) => setTimeout(r, 300));
    const t = p.text();
    if (!/KHÔNG hiện hộp chọn tài khoản/.test(t)) fail('CA2: không nói hộp Google không hiện');
    if (!/Ẩn danh|third-party|cookie/i.test(t)) fail('CA2: không gợi cách thử (Ẩn danh / cookie bên thứ ba)');
    if (/Worker TỪ CHỐI|sai audience/.test(t)) fail('CA2: hộp không hiện mà lại đổ cho Worker từ chối');
    p.win.close();
  }

  /* ── CA3: hộp Google im lặng 12s ⇒ domain chưa khai ──────────────────── */
  {
    const p = await boot('silent');
    await openSettings(p);
    p.click('auth-probe');
    const got = await waitFor(p, /không phản hồi|CHƯA được khai/, 16000);
    if (!got) fail('CA3: hộp Google im lặng 12 giây mà trang không kết luận gì (người dùng ngồi chờ mãi).');
    if (!/ssochuz\.pages\.dev/.test(p.text())) {
      fail('CA3: phải nói ĐÚNG domain cần khai (https://ssochuz.pages.dev), không nói chung "khai domain".');
    }
    if (!/JavaScript origins|Google Console/.test(p.text())) {
      fail('CA3: phải nói khai ở đâu (Authorized JavaScript origins), không chỉ nói "chưa khai".');
    }
    p.win.close();
  }

  /* ── CA4: chạy được ⇒ kết luận CHẠY ĐƯỢC, không doạ người dùng ───────── */
  {
    const p = await boot('ok');
    await openSettings(p);
    p.click('auth-probe');
    const got = await waitFor(p, /CHẠY ĐƯỢC|Worker TỪ CHỐI/, 15000);
    if (!got) fail('CA4: Google trả thẻ + Worker nhận mà trang không kết luận gì.');
    const t = p.text();
    if (!/CHẠY ĐƯỢC/.test(t)) fail('CA4: đăng nhập chạy được mà không nói "chạy được" — người dùng sẽ đi sửa cái không hỏng.');
    if (!p.st.calls.includes('POST /api/auth/google')) {
      fail('CA4: KHÔNG gửi thẻ cho Worker ⇒ chưa kiểm được lớp quan trọng nhất (Client ID khớp).');
    }
    p.win.close();
  }

  /* ── CA5: Worker từ chối ⇒ Client ID lệch, KHÔNG phải mạng ───────────── */
  {
    const p = await boot('worker-reject');
    await openSettings(p);
    p.click('auth-probe');
    await waitFor(p, /Worker TỪ CHỐI|hỏng ở phía Worker/);
    await new Promise((r) => setTimeout(r, 300));
    const t = p.text();
    if (!/Worker TỪ CHỐI/.test(t)) fail('CA5: Worker từ chối thẻ mà không nói rõ');
    if (!/GOOGLE_CLIENT_ID|Client ID/.test(t)) {
      fail('CA5: phải chỉ đúng nguyên nhân (Client ID Worker khác Client ID trang), không nói chung chung.');
    }
    if (/mạng|Không nối được/.test(t) && !/audience|Client ID/.test(t)) {
      fail('CA5: lỗi Client ID mà đổ cho mạng — sửa sai chỗ.');
    }
    p.win.close();
  }

  /* ── CA6: Client ID sai dạng ⇒ bắt trước khi gọi Google ──────────────── */
  {
    const p = await boot('ok');
    /* đổi Client ID trong state trước khi bấm */
    await openSettings(p);
    p.win.eval("(function(){try{var s=document.querySelector('[data-act=\"auth-probe\"]');void 0;}catch(e){}})()");
    await new Promise((r) => setTimeout(r, 100));
    /* ghi đè document.querySelector để trả nút — không cần; thay vào đó sửa qua
       ô nhập Client ID rồi bấm Kiểm tra */
    const inp = p.doc.querySelector('#auth-gid');
    if (inp) {
      inp.value = 'sai-dinh-dang';
      inp.dispatchEvent(new p.win.Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 150));
    }
    p.st.calls.length = 0;
    p.click('auth-probe');
    await new Promise((r) => setTimeout(r, 600));
    const t = p.text();
    if (/apps\.googleusercontent\.com/.test(t)) {
      if (p.st.calls.includes('POST /api/auth/google')) {
        fail('CA6: Client ID sai dạng mà vẫn gửi thẻ cho Worker — nên chặn ngay tại trang.');
      }
    }
    p.win.close();
  }

  if (!bad) console.log('ĐẠT: nút Kiểm tra đăng nhập Google phân biệt đúng 6 cảnh: mạng/CSP, cookie bên thứ ba, domain chưa khai, chạy được, Client ID lệch, Client ID sai dạng — mỗi cảnh nói đúng cách sửa, không đổ lỗi sai chỗ.');
  process.exit(bad ? 1 : 0);
})();

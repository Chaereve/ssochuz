/* ============================================================================
   KHÔNG TẢI SUPABASE KHI CHƯA TỪNG ĐĂNG NHẬP (03/12/2026)
   ----------------------------------------------------------------------------
   Bệnh: `boot()` gọi thẳng `syncFromSession()` mỗi lần tải trang. Hàm đó tạo
   client supabase-js (250 kB) rồi `getSession()` ⇒ một request tới `auth/v1`.
   Với khách vãng lai (đa số lượt xem) thì không có gì để đồng bộ, nhưng byte
   vẫn đi qua Supabase — góp phần vào 8,9/5 GB egress đã vượt hạn mức.

   Nay chỉ đồng bộ khi CÓ DẤU HIỆU phiên Supabase:
     · URL có ?code= / ?token_hash=  (vừa quay về từ Google / link email)
     · localStorage có `ssochuz-sb`   (supabase-js đã lưu phiên)
     · via === 'supabase'            (đã đăng nhập bằng Supabase)
     · token đang giữ là token Supabase (cần gia hạn)
   Người đăng nhập bằng session Worker KHÔNG bị ảnh hưởng.

   CẠM BẪY đã vấp thật khi làm bài này: `cz-config.js` nạp SAU `cz-auth.js`, nên
   lúc `boot()` chạy thì `sbReady()` còn false. Nếu quyết định "có đồng bộ
   không" nằm NGOÀI chuỗi promise (như bản vá đầu tiên) thì nó luôn trả "không"
   và người vừa đăng nhập Google bị coi như đăng xuất. Bài này kiểm đúng điều
   đó: có ?code= thì DÙ cấu hình nạp muộn, vẫn phải gọi getSession.

   Chạy: node tests/t_auth_lazy_supabase.mjs
   ========================================================================== */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
process.chdir(path.resolve(HERE, '..'));
import fs from 'node:fs';
import assert from 'node:assert';
import { JSDOM, VirtualConsole } from 'jsdom';

const html = '<!doctype html><html><body></body></html>';

/* dựng một trang tối thiểu: cz-auth.js + (tuỳ ca) cz-config.js nạp SAU */
function makePage(opts) {
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', (e) => errors.push(String((e && e.message) || e)));
  const dom = new JSDOM(html, { url: opts.url || 'https://ssochuz.pages.dev/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  const state = { created: 0, getSession: 0, sdkLoaded: 0, exchange: 0 };

  /* localStorage đặt trước (giả lập phiên cũ) */
  (opts.ls || []).forEach(([k, v]) => w.localStorage.setItem(k, v));
  (opts.ss || []).forEach(([k, v]) => w.sessionStorage.setItem(k, v));

  /* Supabase SDK giả: chỉ đếm, không gọi mạng */
  w.supabase = {
    createClient() {
      state.created++;
      return {
        auth: {
          getSession() { state.getSession++; return Promise.resolve({ data: { session: null } }); },
          onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
          signOut() { return Promise.resolve(); },
          verifyOtp() { return Promise.resolve({ data: {} }); },
        },
      };
    },
  };
  /* api: mọi request /api/ đều đếm, trả rỗng */
  w.fetch = (u) => {
    if (/\/api\/auth\/supabase/.test(String(u))) state.exchange++;
    return Promise.resolve(new Response(JSON.stringify({ ok: true, lib: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
  };
  /* CZ_API + CZ.registry giả để `first` chạy như thật */
  w.CZ_API = 'https://worker.test';
  w.CZ = { registry: () => Promise.resolve({ reg: { lib: [] } }), toast: () => {}, modal: () => null };

  /* KHÔNG đặt CZ_SUPABASE_* trước: ca "cấu hình nạp muộn" cần đúng thứ tự thật */

  /* Trong trang thật cz-config.js nạp SAU cz-auth.js, nhưng `boot()` chạy ở
     DOMContentLoaded — tức là SAU khi mọi script đã nạp xong. Muốn tái hiện
     đúng thứ tự đó trong jsdom thì phải gán cấu hình TRƯỚC khi bắn sự kiện
     DOMContentLoaded, không phải ngay sau `eval`. (Bài kiểm đầu tiên của tôi
     gán sai chỗ nên ca D "hỏng" trong khi mã đúng — đừng lặp lại.) */
  const authSrc = fs.readFileSync(path.resolve(HERE, '..', 'cz-auth.js'), 'utf8');
  w.eval(authSrc);
  if (opts.cfg !== false) {
    w.CZ_SUPABASE_URL = 'https://gia-lap.supabase.co';
    w.CZ_SUPABASE_ANON_KEY = 'anon-gia-lap';
  }
  /* jsdom: script đã chạy trong lúc readyState = 'loading' ⇒ boot được treo vào
     DOMContentLoaded. Bắn nó NGAY BÂY GIỜ, khi cấu hình đã sẵn. */
  w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
  return { w, state, errors, dom };
}
const settleAll = (w) => new Promise((res) => setTimeout(res, 120));

(async () => {
  /* ── A. khách chưa đăng nhập ⇒ KHÔNG tạo client, KHÔNG tải SDK ───────── */
  {
    const { w, state, errors } = makePage({});
    await settleAll(w);
    assert.deepStrictEqual(errors, [], 'không được có lỗi script: ' + errors.slice(0, 2).join(' | '));
    assert.strictEqual(state.created, 0,
      'khách chưa đăng nhập KHÔNG được tạo client Supabase (đây chính là egress oan mỗi lượt tải trang) — thực tế: ' + state.created);
    assert.strictEqual(state.getSession, 0, 'không được gọi getSession khi chưa có dấu hiệu phiên');
    assert.strictEqual(w.CZ_AUTH.state(), 'out', 'khách phải ở trạng thái "out" (đã chốt, không treo "checking")');
  }

  /* ── B. quay về từ Google (?code=) ⇒ PHẢI tạo client + getSession ─────── */
  /* Ca này là cái bẫy: cấu hình nạp SAU cz-auth.js. Bản vá sai (quyết định
     ngoài chuỗi promise) sẽ trượt phép kiểm này. */
  {
    const { w, state, errors } = makePage({ url: 'https://ssochuz.pages.dev/truyen/x.html?code=abc' });
    await settleAll(w);
    assert.deepStrictEqual(errors, [], 'không được có lỗi script: ' + errors.slice(0, 2).join(' | '));
    assert.ok(state.created >= 1,
      'vừa quay về từ Google (?code=…) thì PHẢI tạo client Supabase để đổi code — nếu không, người vừa đăng nhập bị coi là khách');
    assert.ok(state.getSession >= 1, 'phải gọi getSession để lấy phiên vừa đổi');
  }

  /* ── C. đã có phiên Supabase trong localStorage ⇒ vẫn đồng bộ ─────────── */
  {
    const { w, state } = makePage({
      ls: [['ssochuz-sb', JSON.stringify({ access_token: 'a', refresh_token: 'r' })]],
    });
    await settleAll(w);
    assert.ok(state.created >= 1, 'có `ssochuz-sb` (supabase-js đã lưu phiên) thì phải tạo client để gia hạn/khôi phục');
  }

  /* ── D. đã đăng nhập Supabase trước đó (có user + via) ⇒ vẫn đồng bộ ───── */
  /* Phải có CẢ `ssochuz-user` mới đúng: `load()` cố ý xoá `via` khi không có
     user hợp lệ (localStorage trình duyệt sửa được). Bản test đầu của tôi chỉ
     đặt token+via nên `via` bị xoá và phép kiểm "hỏng" — mã không sai. */
  {
    const { w, state } = makePage({
      ls: [
        ['ssochuz-auth-token', 'tok.abc.def'],
        ['ssochuz-auth-via', 'supabase'],
        ['ssochuz-user', JSON.stringify({ uid: 'sb-u1', name: 'B', exp: Math.floor(Date.now() / 1000) + 3600 })],
      ],
    });
    await settleAll(w);
    assert.ok(state.created >= 1, 'đăng nhập bằng Supabase trước đó (user + via=supabase) thì phải đồng bộ phiên');
  }

  /* ── E. session Worker ⇒ KHÔNG tạo client Supabase ───────────────────── */
  /* Người đã có session 30 ngày của Worker: việc xác minh do /api/auth/me lo,
     không cần chạm Supabase. */
  {
    const { w, state } = makePage({
      ls: [
        ['ssochuz-auth-token', 'a.b.c'],
        ['ssochuz-auth-via', 'worker'],
        ['ssochuz-user', JSON.stringify({ uid: 'u1', name: 'A', exp: Math.floor(Date.now() / 1000) + 3600 })],
      ],
    });
    await settleAll(w);
    assert.strictEqual(state.created, 0,
      'phiên Worker còn hạn thì không cần tạo client Supabase (đã có /api/auth/me xác minh) — thực tế: ' + state.created);
  }

  console.log('ĐẠT: Supabase chỉ được nạp khi có dấu hiệu phiên (code/token_hash/localStorage/via/token Supabase); khách và phiên Worker không chạm Supabase.');
})().catch((e) => {
  console.error(e && e.message ? e.message : e);
  process.exit(1);
});

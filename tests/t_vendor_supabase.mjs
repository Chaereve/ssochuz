/* ============================================================================
   t_vendor_supabase.mjs · supabase-js phục vụ từ vendor/ — KHÔNG còn CDN ngoài

   Trước đây cz-auth.js tải động @supabase/supabase-js@2 từ jsDelivr rồi unpkg,
   không SRI — kẻ thay đổi CDN (hoặc CDN bị tấn công) chạy code tuỳ ý trong phiên
   quản trị. Bản vá: đóng gói CÙNG trang, ghim đúng 2.119.2.

   Bài kiểm này khoá lại:
     1. Tệp vendor/ đúng bản 2.119.2 (SHA-384 khớp THIRD-PARTY-NOTICES.md).
     2. Nạp được trong phạm vi sạch, có supabase.createClient (đúng hợp đồng mà
        cz-auth.js cần).
     3. src/cz-auth.js trỏ vào vendor/ và KHÔNG còn nhắc jsDelivr/unpkg.
     4. _headers (CSP trang) không còn jsDelivr/unpkg; script-src vẫn có 'self'
        và accounts.google.com (Google Identity Services).
   ========================================================================== */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = path.join(ROOT, 'vendor', 'supabase-js-2.119.2.min.js');
const PINNED_SHA384_B64 = 'A97u3Qnt9GZHURO9YJZRe7VQgGUeFzcv6I1oIGnUTxQrCxnpQMwR0/G8F2zt9abZ';
const errors0 = [];
const ok = (cond, msg) => { if (!cond) errors0.push(msg); };

/* ---------- 1. tệp vendor tồn tại + đúng bản (hash) ---------- */
ok(existsSync(VENDOR), 'thiếu vendor/supabase-js-2.119.2.min.js');
if (existsSync(VENDOR)) {
  const buf = readFileSync(VENDOR);
  const sha = createHash('sha384').update(buf).digest('base64');
  ok(sha === PINNED_SHA384_B64,
     'vendor/supabase-js-2.119.2.min.js: SHA-384 không khớp bản ghim. Đang là ' + sha +
     ' — nếu cố ý cập nhật phiên bản, sửa cả PINNED_SHA384_B64 lẫn THIRD-PARTY-NOTICES.md');
}

/* ---------- 2. nạp được trong phạm vi sạch ---------- */
try {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(VENDOR, 'utf8'), sandbox, { timeout: 5000 });
  ok(sandbox.supabase && typeof sandbox.supabase.createClient === 'function',
     'vendor/supabase-js-2.119.2.min.js không đặt được global `supabase` với createClient()');
} catch (e) {
  errors0.push('vendor/supabase-js-2.119.2.min.js nạp lỗi: ' + ((e && e.message) || e));
}

/* ---------- 3. cz-auth.js dùng vendor/, không còn CDN ---------- */
const auth = readFileSync(path.join(ROOT, 'src', 'cz-auth.js'), 'utf8');
ok(auth.includes('/vendor/supabase-js-2.119.2.min.js'), 'src/cz-auth.js không trỏ vào vendor/supabase-js-2.119.2.min.js');
ok(!/cdn\.jsdelivr\.net|unpkg\.com/.test(auth), 'src/cz-auth.js vẫn còn nhắc jsDelivr/unpkg');

/* ---------- 4. CSP trang không còn CDN, vẫn giữ 'self' + accounts.google.com ---------- */
const headers = readFileSync(path.join(ROOT, '_headers'), 'utf8');
const cspLine = (headers.split('\n').find((l) => l.trim().startsWith('Content-Security-Policy:')) || '');
ok(cspLine.includes("script-src 'self'"), "_headers: CSP trang mất script-src 'self'");
ok(cspLine.includes('accounts.google.com'), '_headers: CSP trang mất accounts.google.com (Google Identity Services sẽ hỏng)');
const scriptSrc = (cspLine.match(/script-src([^;]*);/) || [, ''])[1];
ok(!/jsdelivr|unpkg/.test(scriptSrc), '_headers: script-src vẫn mở cho CDN ngoài:' + scriptSrc);
ok(!/jsdelivr|unpkg/.test(headers), '_headers: còn nhắc jsDelivr/unpkg ở đâu đó (rà lại toàn tệp)');

if (errors0.length) {
  console.error(JSON.stringify({ soLoi: errors0.length, errors0 }, null, 1));
  process.exit(1);
}
console.log(JSON.stringify({
  dat: true,
  vendor: 'supabase-js-2.119.2.min.js',
  sha384: PINNED_SHA384_B64,
  ghiChu: 'supabase-js ghim 2.119.2, phục vụ từ vendor/, CSP không còn CDN',
}, null, 1));

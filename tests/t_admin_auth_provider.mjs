/* ============================================================================
   ĐỔI NHÀ CUNG CẤP ĐĂNG NHẬP BẰNG NÚT BẤM (04/12/2026)
   ----------------------------------------------------------------------------
   Vì sao có bài này: bước cuối để bỏ hẳn Supabase là đổi đường đăng nhập sang
   Google. Chủ trang không gõ lệnh được, nên việc đó phải làm được bằng nút
   trong /admin → Cài đặt → Đăng nhập. Một cú bấm sai ở đây không làm sập trang
   — nó làm KHÔNG AI ĐĂNG NHẬP ĐƯỢC, và triệu chứng (khách bảo "không vào
   được") cách nguyên nhân rất xa. Vì vậy ba chốt dưới đây phải khoá bằng test.

   Ba lỗi mà bài này khoá (hai cái đầu là lỗi thật, đã vấp):
     1. `boot()` trong cz-auth.js bản cũ chỉ đọc cấu hình KV khi `!configured()`.
        cz-config.js vốn đã cấu hình sẵn ⇒ cấu hình trong KV bị BỎ QUA IM LẶNG:
        /admin báo "đã lưu", mà web vẫn chạy nhà cung cấp cũ. Không có thông
        báo lỗi nào. Đây là loại lỗi tệ nhất trong ba loại.
     2. Cho lưu provider='google' khi Worker chưa có secret GOOGLE_CLIENT_ID ⇒
        khoá mọi người ra ngoài (lỗi cấu hình, không phải lỗi mã, nên test phải
        chặn ở lớp giao diện/ghi).
     3. Trạng thái "Google đã cấu hình hay chưa" phải lấy từ /api/health của
        chính Worker, KHÔNG phải lời khai của trình duyệt — nếu lấy từ client
        thì hộp cát/CTF chỉ cần sửa state là lưu được cấu hình chết.

   Chạy: node tests/t_admin_auth_provider.mjs
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const mockup = R('mockup/ssochuz-admin-mockup.html');
const real = R('admin-real.js');
const adminHtml = R('admin.html');
const authSrc = R('src/cz-auth.js');
const auth = R('cz-auth.js');

/* ── 1. card Đăng nhập có mặt trong mockup VÀ trong tệp sinh ───────────── */
assert.ok(/function authCard\(\)/.test(mockup), 'mockup: thiếu hàm authCard()');
assert.ok(/\+\s*authCard\(\)/.test(mockup),
  'mockup: authCard() chưa được nối vào settingsHTML() — hàm viết ra mà không gọi thì không hiện');
assert.ok(/<h3>Đăng nhập<\/h3>/.test(adminHtml),
  'admin.html (tệp SINH) thiếu card Đăng nhập — quên chạy `npm run build:admin` sau khi sửa mockup');
const configScriptAt = adminHtml.indexOf('<script src="/cz-config.js?v=');
const realScriptAt = adminHtml.indexOf('<script src="/admin-real.js?v=');
assert.ok(configScriptAt >= 0 && realScriptAt > configScriptAt,
  'admin.html phải nạp cz-config.js TRƯỚC admin-real.js để Firebase provider có CZ_FIREBASE_CONFIG');
assert.ok(/window\.CZ_FIREBASE_CONFIG\s*=\s*\{/.test(R('cz-config.js')),
  'cz-config.js phải cung cấp cấu hình Firebase web công khai cho admin');

/* Chỉ soi CHUỖI HTML của authCard, không soi chú thích (xem t_admin_mirror). */
const cStart = mockup.indexOf('function authCard()');
const cEnd = mockup.indexOf('\n}', cStart) + 2;
assert.ok(cStart > 0 && cEnd > cStart, 'không tìm thấy thân hàm authCard()');
const card = mockup.slice(cStart, cEnd);

/* ── 2. hai nút chọn nhà cung cấp + nút Lưu/Đọc lại, có data-act ──────── */
for (const act of ['auth-provider', 'auth-save', 'load-auth']) {
  assert.ok(card.includes(`data-act="${act}"`), `authCard: thiếu nút data-act="${act}"`);
}
/* Mã sinh nút bằng map trên [['supabase',…],['google',…]] nên 'data-id=' nằm
   trong chuỗi ghép, còn hai mã là literal của mảng. Soi cả hai dạng. */
assert.ok(/data-id='\+o\[0\]\+|data-id="'\+o\[0\]\+/.test(card),
  'authCard: nút chọn phải gắn data-id = mã nhà cung cấp');
assert.ok(/'supabase'/.test(card) && /'google'/.test(card) && /'firebase'/.test(card),
  'authCard: phải có Supabase, Google legacy và Firebase');
assert.ok(/Đang chọn:/.test(card) && /Firebase \+ Google/.test(card) && /Kiểm tra Worker: Supabase/.test(card),
  'authCard phải tách nhà cung cấp đang chọn khỏi trạng thái sức khoẻ Supabase/Google của Worker');

/* ── 3. nút Lưu phải TỰ TẮT (disabled) khi Google chưa cấu hình ────────── */
assert.ok(/canSave/.test(card),
  'authCard: thiếu biến canSave — nút Lưu phải bị tắt khi chưa đủ điều kiện');
assert.ok(/\(canSave\?'':''\s*:\s*' disabled'\)|\(canSave\s*\?\s*''\s*:\s*' disabled'\)/.test(card.replace(/\n/g, ' ')),
  "authCard: nút Lưu chưa gắn ' disabled' theo canSave — người dùng bấm được vào nút vô nghĩa");
/* 05/12/2026 — CHỐT CỨNG. Trước đây chỉ đòi `gReady` (Worker có Client ID).
   Nhưng đổi sang Google khi dữ liệu người dùng CHƯA chuyển xong là mất chủ
   bình luận vĩnh viễn: uid Google khác uid Supabase, mã cũ không còn ai dùng
   để đối chiếu. Chủ trang đã chọn "khoá hẳn" (không phải chỉ cảnh báo) nên
   canSave phải đòi THÊM `moved` — đọc từ /api/admin/uid-remain, tức sự thật
   của Worker, không phải biến trong trang (người dùng có thể đã bấm riêng lẻ
   ở tab khác). */
assert.ok(/cur\s*!==\s*'google'\s*\|\|\s*\(\s*gReady\s*===\s*true\s*&&\s*moved\s*\)/.test(card)
  || (/gReady\s*===\s*true/.test(card) && /&&\s*moved/.test(card)),
  'authCard: canSave phải đòi CẢ gReady===true VÀ dữ liệu đã chuyển xong (moved) — thiếu `moved` là đổi provider trước khi chép dữ liệu, mất chủ bình luận');
assert.ok(/state\.uidRemain/.test(card) && /uid-remain/.test(card),
  'authCard: phải đọc uidRemain từ /api/admin/uid-remain — không tự suy đoán "đã chuyển xong"');
assert.ok(/Nút Lưu đang tắt/.test(card),
  'authCard: tắt nút mà không nói VÌ SAO là chặn mù — người dùng không biết phải làm gì');

/* ── 4. UI nói rõ Google THIẾU thì không đăng nhập được (không hứa hão) ── */
assert.ok(/CHƯA cấu hình|THIẾU/.test(card),
  'authCard: phải báo rõ khi Worker chưa có GOOGLE_CLIENT_ID');
assert.ok(/warnbox/.test(card), 'authCard: thiếu warnbox cảnh báo khi chọn Google mà chưa cấu hình');

/* ── 5. handler phía admin: đủ ba, và chốt an toàn nằm ở LÚC GHI ───────── */
for (const k of ['auth-provider', 'auth-save', 'load-auth']) {
  assert.ok(real.includes(`'${k}':`) || real.includes(`"${k}":`),
    `admin-real.js: chưa đăng ký REAL_CLICK["${k}"] — bấm nút sẽ im lặng`);
}
const sv = real.slice(real.indexOf('function realAuthSave('));
const svBody = sv.slice(0, sv.indexOf('\n  }\n') + 4);
assert.ok(svBody.includes("apiCall('/api/health'") || /S\.healthAuth/.test(svBody),
  'realAuthSave phải dựa vào trạng thái lấy từ /api/health (lời khai của Worker), không phải state của trình duyệt');
assert.ok(/provider\s*===\s*'google'\s*&&\s*!h\.google|!h\.google/.test(svBody),
  'realAuthSave THIẾU chốt cứng: không được lưu google khi health báo google===false');
assert.ok(/provider === 'firebase'/.test(svBody) && /S\.uidRemain && S\.uidRemain\.xong/.test(svBody),
  'realAuthSave phải chặn Firebase nếu Worker chưa xác nhận toàn bộ mapping/di trú xong');
assert.ok(/return;/.test(svBody), 'chốt cứng phải `return` — chỉ cảnh báo rồi vẫn ghi thì vô nghĩa');
assert.ok(/apps\\\.googleusercontent\\\.com/.test(svBody),
  'realAuthSave phải kiểm hậu tố Client ID — chuỗi rác lưu vào là đăng nhập hỏng');
assert.ok(/settings\.auth|settings\['auth'\]/.test(svBody),
  'realAuthSave phải ghi vào registry.settings.auth (chỗ applySettings đọc)');
assert.ok(/a\.provider\s*===\s*'firebase'\s*\?\s*'Firebase \+ Google'/.test(svBody),
  'realAuthSave phải báo đúng Firebase + Google sau khi lưu, không được báo nhầm Supabase');

/* ── 6. boot() phải đọc registry CẢ KHI đã cấu hình sẵn (lỗi im lặng cũ) ─ */
const bootStart = authSrc.indexOf('function boot()');
const bootBody = authSrc.slice(bootStart, bootStart + 2600);
assert.ok(bootStart > 0, 'không tìm thấy boot() trong src/cz-auth.js');
assert.ok(/w\.CZ\.registry\(\)/.test(bootBody),
  'boot() phải đọc cấu hình từ KV (w.CZ.registry) — không đọc thì đổi provider trong admin vô hiệu');
assert.ok(!/if\s*\(\s*w\.CZ\s*&&\s*w\.CZ\.registry\s*&&\s*!configured\(\)\s*\)/.test(bootBody),
  'boot() KHÔNG được đặt điều kiện !configured() quanh lần đọc KV — cz-config.js vốn đã cấu hình sẵn nên điều kiện đó làm cấu hình KV bị bỏ qua im lặng (lỗi 04/12/2026)');
assert.ok(/applySettings\(s\)/.test(bootBody), 'boot() phải gọi applySettings với cấu hình đọc được');

/* ── 7. tệp đã build phải khớp nguồn ──────────────────────────────────── */
/* Bản build thu nhỏ tên hàm (boot → 1 ký tự) nên không soi được tên; soi thứ
   không thể mất: lời gọi CZ.registry trong tệp build, và không còn __DBG. */
assert.ok(/registry/.test(auth), 'cz-auth.js (bản build) không nhắc tới registry — bản build quá cũ, chạy `npm run build`');
assert.ok(!/__DBG/.test(auth), 'cz-auth.js còn dấu vết debug __DBG — gỡ trước khi phát hành');
assert.ok(auth.length > 18000, 'cz-auth.js (bản build) nhỏ bất thường — chưa build lại sau khi sửa nguồn?');

/* ── 8. applySettings ưu tiên provider từ KV, không đè URL/khoá ────────── */
const ap = authSrc.slice(authSrc.indexOf('function applySettings('));
const apBody = ap.slice(0, ap.indexOf('\n  }\n') + 4);
assert.ok(/s\.provider/.test(apBody), 'applySettings phải nhận s.provider từ KV');
assert.ok(/google|supabase/.test(apBody), 'applySettings phải xử lý hai nhà cung cấp');

console.log('ĐẠT: card Đăng nhập có thật (3 nút, nút Lưu tự tắt), chốt cứng không lưu google khi Worker thiếu GOOGLE_CLIENT_ID, boot() đọc cấu hình KV cả khi đã cấu hình sẵn.');

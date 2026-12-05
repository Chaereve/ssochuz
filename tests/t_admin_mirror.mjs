/* ============================================================================
   NÚT "SAO LƯU ẢNH VỀ R2" TRONG TAB KIỂM TRA DỮ LIỆU (03/12/2026)
   ----------------------------------------------------------------------------
   Vì sao có bài này: chủ trang báo "t ko rành ba cái này" khi nhận được hướng
   dẫn gõ curl. Việc dọn egress Supabase phải bấm được bằng nút trong /admin.
   Nhưng nút chỉ có ích nếu nó THẬT SỰ gọi endpoint và TỰ DỪNG đúng lúc —
   `mirrorImages` bên Worker có ngân sách 40 subrequest/lượt và trả `done`
   khi đã xử lý hết, nên client phải lặp tới `done` rồi thôi.

   Bốn lỗi mà bài này khoá (cả bốn tôi đã vấp thật khi làm):
     1. Gọi `M.openStrong` thay vì `M.openSimple` ⇒ hộp thoại đòi gõ cụm xác
        nhận, nút "Sao lưu" không bao giờ hiện ra.
     2. Trần số lượt kiểm SAU khi vòng lặp kết thúc ⇒ server cứ trả `done`
        falsy là lặp vô hạn, mỗi lượt một request (đo được 40 lượt/6 giây).
     3. Máy chủ trả cùng một câu mãi (0 ảnh, 0 lỗi) mà vẫn lặp ⇒ đốt hạn mức.
     4. Card ghi cứng "Supabase: unavailable · R2: unavailable · MẪU" ⇒ người
        dùng không biết kho thật đang ở đâu.

   Chạy: node tests/t_admin_mirror.mjs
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

/* ── 1. card có HAI nút sao lưu (bìa + ảnh chương) ─────────────────────── */
const nutCovers = /data-act="mirror-images" data-only="covers"/;
const nutChapters = /data-act="mirror-images" data-only="chapters"/;
assert.ok(nutCovers.test(mockup), 'mockup: thiếu nút "Sao lưu bìa về R2" (data-only="covers")');
assert.ok(nutChapters.test(mockup), 'mockup: thiếu nút "Sao lưu ảnh chương về R2" (data-only="chapters")');
assert.ok(nutCovers.test(adminHtml) && nutChapters.test(adminHtml),
  'admin.html (tệp SINH) thiếu nút — quên chạy `npm run build:admin` sau khi sửa mockup');

/* ── 2. card KHÔNG còn trạng thái giả ──────────────────────────────────── */
/* cắt đúng thân hàm migrationCard(): từ 'function migrationCard()' tới '
}' đầu tiên */
const cStart = mockup.indexOf('function migrationCard()');
const cEnd = mockup.indexOf('\n}', cStart) + 2;
assert.ok(cStart > 0 && cEnd > cStart, 'không tìm thấy hàm migrationCard() trong mockup');
const card = mockup.slice(cStart, cEnd);
/* Chỉ soi CHUỖI HTML mà hàm trả về, không soi chú thích: chú thích có nhắc
   chữ "unavailable" để giải thích lỗi cũ là chuyện tốt, còn chuỗi HTML in ra
   cho người dùng mới không được có nó. */
const cardHtml = (card.match(/'[^']*'/g) || []).join('');
assert.ok(!/unavailable/.test(cardHtml),
  'card còn chữ "unavailable" trong chuỗi HTML — trạng thái phải đọc từ state.overflow (server), không viết cứng');
/* chữ "MẪU" được phép nằm trong chú thích giải thích, KHÔNG được nằm trong chuỗi HTML */
assert.ok(!/MẪU/.test(cardHtml),
  'card còn chữ "MẪU" trong chuỗi HTML — bản phát hành không được ghi chữ mẫu lên trang thật');
assert.ok(/state\.overflow/.test(card), 'card phải đọc state.overflow để hiện R2/Supabase thật');
assert.ok(/ov\.covers|ov\.images/.test(card), 'card phải hiện SỐ bìa/ảnh còn kẹt ở Supabase');

/* ── 3. handler gọi đúng endpoint, dùng openSimple (không phải openStrong) ── */
assert.ok(/'mirror-images': function \(el\)/.test(real),
  'admin-real.js: thiếu handler REAL_CLICK["mirror-images"] — bấm nút sẽ im lặng');
const fn = real.slice(real.indexOf('function realMirrorImages('));
const body = fn.slice(0, fn.indexOf('\n  }\n') + 4);
assert.ok(body.includes("apiCall('/api/admin/mirror-images'"),
  'realMirrorImages phải gọi POST /api/admin/mirror-images');
assert.ok(/M\.openSimple\(/.test(body),
  'phải dùng M.openSimple (một cú bấm). openStrong đòi gõ cụm xác nhận ⇒ nút "Sao lưu" không hiện');
assert.ok(!/M\.openStrong\(/.test(body), 'KHÔNG được dùng openStrong cho thao tác cộng thêm này');

/* ── 4. vòng lặp: có trần TRONG vòng lặp + dừng khi không tiến triển ───── */
assert.ok(/MAX_ROUNDS/.test(body), 'thiếu trần số lượt (MAX_ROUNDS) — server trả done mãi falsy là lặp vô hạn');
const guardAtTop = /function oneRound\(\) \{\s*\/\*[\s\S]*?\*\/\s*if \(rounds >= MAX_ROUNDS\) return Promise\.resolve\(null\);/.test(body)
  || /function oneRound\(\) \{\s*if \(rounds >= MAX_ROUNDS\) return Promise\.resolve\(null\);/.test(body);
assert.ok(guardAtTop,
  'trần lượt phải kiểm Ở ĐẦU oneRound() — đặt sau khi vòng lặp xong thì không chặn được gì');
assert.ok(/!r\.mirrored && !r\.rewrites && !\(r\.failed/.test(body),
  'phải dừng khi lượt trả về không tiến triển (0 ảnh/0 lỗi/0 viết lại) — tránh đốt request vô ích');

/* ── 5. loadHealth đọc /api/health và gắn S.overflow ───────────────────── */
const lh = real.slice(real.indexOf('function loadHealth('));
const lhBody = lh.slice(0, lh.indexOf('\n  }\n') + 4);
assert.ok(lhBody.includes("apiCall('/api/health'"), 'loadHealth phải gọi /api/health');
/* 05/12/2026: việc gán S.overflow chuyển sang applyHealth() để MỘT lần đọc
   /api/health phục vụ cả ba card (Kho ảnh, Đăng nhập, Sức khoẻ) — trước đó
   trang gọi endpoint này 2–3 lần mỗi lượt mở. Điều cần khoá không đổi: sau khi
   đọc, S.overflow phải có dữ liệu thật của Worker. */
assert.ok(/S\.overflow\s*=/.test(real) && /function applyHealth\(/.test(real),
  'phải có applyHealth() gán S.overflow (từ /api/health) để card hiện trạng thái thật');
assert.ok(/applyHealth\(h\)/.test(lhBody), 'loadHealth phải chuyển kết quả qua applyHealth()');
assert.ok(/\.catch\(/.test(lhBody), 'loadHealth lỗi mạng KHÔNG được chặn cả tab — phải có catch');

/* ── 6. sau khi mirror xong phải nạp lại trạng thái ───────────────────── */
assert.ok(/return loadHealth\(\)/.test(body),
  'sao lưu xong phải gọi loadHealth() để cập nhật "còn N ảnh ở Supabase"');

console.log('ĐẠT: nút sao lưu ảnh về R2 có thật, gọi đúng endpoint, tự dừng (trần 8 lượt + dừng khi không tiến triển), card hiện trạng thái thật từ /api/health.');

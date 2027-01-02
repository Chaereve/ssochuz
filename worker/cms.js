import { pushTopics, pushAudience } from './push-audience.js';
import { profileId } from './member-spaces.js';
/* Chuyển dữ liệu người dùng ra khỏi Supabase (05/12/2026) — 3 bước, xem đầu
   worker/uid-migrate.js. Tách tệp cho dễ đọc và để test gọi thẳng. */
import { buildUidMap, readUidMap, learnUidMapping, migratePersonal, rewriteOwners, migrateSpaces, migrationStatus, supabaseDeps, undoOwnerRewrite, remainWork } from './uid-migrate.js';
import { handleCommunityTocs } from '../community-worker/community.js';
import { STICKER_BY_ID } from '../src/shared/stickers.js';
export { vipClassifyChapter, vipFreeLimitFor, vipPreviewHtml, redactVipBook };
export { MemberSpaces } from './member-spaces.js';
export { PrivateBooks } from './private-books.js';
/* Số liệu (lượt xem · phiếu · sao · bình luận) — xem worker/stats-hub.js.
   Tách khỏi KV để hết chạm trần 1.000 lượt ghi/ngày. Binding là `STATS_DO`;
   thiếu binding thì mọi đường đi tự quay về KV (xem soLieuHub ở dưới). */
export { StatsHub } from './stats-hub.js';
export { MembershipLedger } from './membership.js';
/* Bình chọn truyện lên kệ — PollHub DO, xem worker/poll-hub.js + worker/POLL.md. */
export { PollHub } from './poll-hub.js';
import { pollNormTitle } from './poll-hub.js';
import { dropOverflow, overflowStatusResolved, missingOverflowVars, persistBook, persistCover, persistChapterImage, persistImage, readBook, readBookChecked, readImage, materializeBookChecked, migrateOverflow, mirrorImages, sbPinUrl, sbPinReset as sbPinResetCache } from './overflow.js';
import { parseChapterTitle, nextMainChapterNo, chapterTextOf, chapterHasMedia } from '../src/shared/chapters.js';
import { isChapterPending, countVisibleChapters, countPendingChapters, nextScheduleMs, atMs, chapterAtMs, scheduleLabelOf } from '../src/shared/schedule.js';
import { KV_FLUSH, statsBudget, forcedFlushMs, budgetCredits, flushOnTimer, noteKvRead, noteKvKey, noteKvList, kvReadSnapshot } from '../src/shared/kv-budget.js';
import { cacheKeyOf, isJunkParam } from '../src/shared/cache-key.js';
import { VERSION } from '../src/shared/version.js';
/* Làm sạch HTML chương theo DANH SÁCH CHO PHÉP — bản dùng chung với bài kiểm
   tra trên 1.216 chương thật (tools/check_chapter_html.mjs). Bản cũ chặn theo
   danh sách cấm nên lọt <link>/<meta>/<base>/<svg onload>/<form>… */
import { sanitizeChapterHtml } from '../src/shared/sanitize.js';
/* ============================================================================
   ssochuz — Worker đọc/ghi dữ liệu truyện + số liệu xếp hạng trên Cloudflare KV
   ----------------------------------------------------------------------------
   Vì sao dùng cái này: sửa truyện/chương trên trang quản trị là người đọc thấy
   NGAY (1–2 giây). Không commit GitHub, không đợi build, không tốn phút CI.
   Từ bản 1.4.0: lượt đọc / bình chọn cũng nằm trên KV — KHÔNG cần Firebase nữa.

   ---------------------------------------------------------------------------
   BẢNG API
     GET    /api/health                 → tình trạng KV, số bộ, rev, tổng số liệu (mở)
     GET    /api/whoami                 → kiểm tra ADMIN_KEY          (cần X-Admin-Key)
     GET    /api/registry               → toàn bộ dữ liệu thư viện  (mở)
     GET    /api/book/<slug>            → 1 bộ: tiêu đề + các chương (mở)
                                           · bộ khóa mật mã: chỉ trả chương khi
                                             ?token=… đúng (do POST /api/lock cấp)
     GET    /api/book/<slug>/toc        → MỤC LỤC NHẸ: đầu sách + tên các chương
                                             đang hiện, KHÔNG kèm nội dung (1.16.0)
     GET    /api/book/<slug>/chapter/<n>→ ĐÚNG 1 chương (n = vị trí trong danh
                                             sách đang hiện) + mục lục (1.16.0)
                                             · trang đọc dùng 2 đường này để mở
                                               chương ~18 KB thay vì cả bộ 334 KB
     Cả 3 đường đọc bộ (1.16.1): 404 = KV KHÔNG có bộ; 502 = CÓ bộ mà Worker
     không đọc được nội dung (thiếu biến overflow) — body nêu tên biến thiếu
     (`missing`) + cách chữa (`hint`), không còn "(overflow?)" mù mờ.
     POST   /api/lock                   → nhập mật mã {slug, password, remember?} →
                                           token 6h (hoặc 30 ngày khi remember) (mở);
                                           403 kèm `hint` (gợi ý chủ web đặt, nếu có)
     GET    /api/img/<id>               → ảnh trong chương / ảnh bìa (mở, cache 1 năm)
     POST   /api/lock/set               → khóa/bỏ khóa/đổi mật mã {slug, password, hint?};
                                           không password + hint = chỉ sửa gợi ý (cần X-Admin-Key)
     GET    /api/admin/lockfail         → bộ nào đang bị nhập sai nhiều (15 phút) (cần X-Admin-Key)
     POST   /api/img                    → upload ảnh {data, type, kind?} (cần X-Admin-Key)
                                           · kind=cover + SUPABASE_SERVICE_ROLE → Storage bucket `covers`
                                           · không kind / ảnh chương / báo lỗi → KV `img:<id>` như cũ
     GET    /api/admin/kv               → kiểm kho KV: số khoá + byte theo tiền tố (cần X-Admin-Key)
     GET    /api/schedule               → lịch ra chương (mở)
     GET    /api/stats                  → lượt đọc/bình chọn + ĐÁNH GIÁ SAO TỪ KV (mở)
     GET    /feed.xml                   → RSS 2.0: 30 chương mới nhất (mở)
     GET    /feed.xml?slug=<slug>       → RSS 2.0: chương mới của 1 bộ (mở)

     POST   /api/push-sub               → đăng ký / huỷ nhận thông báo đẩy {endpoint, keys} (mở)
                                           · lưu key push:<hash>, Cron 10 phút/lần gửi tối đa 45 tin/invocation

     POST   /api/view                   → đếm 1 lượt đọc {slug, vid, ch} (mở)
     POST   /api/vote                   → bầu/bỏ bầu {slug, ch?, vote:1|0, vid}
     POST   /api/rate                   → đánh giá sao 1..5 {slug, rating} (1 người 1 điểm, sửa được)
                                           · không gửi ch = phiếu cho cả bộ
                                           · ch = 12      = phiếu riêng chương 12
                                           trả về { votes, total, chapVotes, votesDay/Week/Month }

     GET    /api/poll/current          → đợt bình chọn hiện tại + ứng viên + phiếu của tôi (mở)
     POST   /api/poll/vote             → gửi phiếu { campaignId, allocations, note?, voterToken } (mở)
     POST   /api/poll/nominate         → đề xuất truyện mới lên thẳng danh sách
     POST   /api/poll/wishlist         → gợi ý truyện cho đợt tới (khi chưa có đợt)
                                         { campaignId, title, authorOrLink?, voterToken } (mở)
     GET    /api/poll/admin/campaigns  → danh sách đợt bình chọn            (cần X-Admin-Key)
     POST   /api/poll/admin/campaign   → tạo/cập nhật đợt                  (cần X-Admin-Key)
     GET    /api/poll/admin/results    → kết quả đầy đủ + lời nhắn         (cần X-Admin-Key)
     POST   /api/poll/admin/nominee-add|nominee-update|merge → quản lý ứng viên (cần X-Admin-Key)
                                           · chi tiết: worker/poll-hub.js + worker/POLL.md

     PUT    /api/registry               → ghi dữ liệu thư viện      (cần X-Admin-Key)
     PUT    /api/book/<slug>            → ghi 1 bộ + chương, TỰ đếm lại số chương
                                           trong registry          (cần X-Admin-Key)
     DELETE /api/book/<slug>            → xoá 1 bộ                  (cần X-Admin-Key)
     POST   /api/recount                → đếm lại số chương của MỌI bộ, sửa registry
                                           (chữa bệnh "hiện 30 mà chỉ có 29") (cần X-Admin-Key)
     POST   /api/admin/mirror-images    → SAO LƯU ảnh NGOÀI về kho của mình (1.17.0)
                                           {limit?, only?: 'covers'|'chapters', edge?, dryRun?}
                                           · 63/63 bìa đang là link justwatch/amazon/twimg/
                                             blogger: host gỡ ảnh là mất bìa, repo không giữ byte nào
                                           · hỏi CHÍNH CDN đó bản nhỏ hơn (sửa URL theo luật host —
                                             src/shared/image-url.js) nên ảnh vẫn rõ mà nhẹ hơn
                                           · ghi Supabase Storage covers/images (không có thì KV),
                                             viết lại link trong registry + HTML chương
                                           · id theo BĂM URL → chạy lại không tạo bản sao
     POST   /api/admin/migrate-overflow → chuyển book/ảnh CŨ trong KV sang overflow
                                           {limit?, only?} — bìa → Storage `covers`,
                                           book/ảnh chương → ssochuz_blobs/R2 (cần X-Admin-Key)
     POST   /api/seed                   → nạp nhiều bộ một lần      (cần X-Admin-Key)
     POST   /api/sync                   → đồng bộ lại từ Blogger    (cần X-Admin-Key)
     POST   /api/import                 → 1 bài Blogger → 1 chương  (cần X-Admin-Key)
     POST   /api/stats/seed             → nạp số liệu cũ (Firebase/file) (cần X-Admin-Key)
     POST   /api/stats/import-firebase  → tự kéo số cũ từ Firestore (cần X-Admin-Key)
     POST   /api/stats/refresh          → ghi hết số đang đệm ra KV (cần X-Admin-Key)
     GET    /api/admin/comments         → mọi bình luận để kiểm duyệt (cần X-Admin-Key)
     GET    /api/admin/stats            → số liệu chi tiết + chuỗi 60 ngày (cần X-Admin-Key)
     GET    /api/admin/log              → nhật ký 200 thao tác gần nhất (cần X-Admin-Key)
     POST   /api/report                 → người đọc báo lỗi chữ trong chương (mở, có chống spam)
     GET    /api/admin/reports          → 300 báo lỗi gần nhất, ?q=TỪ KHOÁ (cần X-Admin-Key)
                                           · MỌI endpoint đều phải trả kèm `cors`: thiếu một
                                             dòng là trình duyệt chặn response (dù 200 OK) và
                                             trang quản trị chỉ báo "Failed to fetch"
                                             — đúng bệnh của bản ≤ 1.10.0 ở endpoint này
     GET    /api/admin/voters?slug=     → AI ĐÃ BẦU bộ này: phiếu cả bộ + phiếu từng
                                           chương, kèm khoá người bầu (cần X-Admin-Key)
     POST   /api/admin/vote-remove      → GỠ PHIẾU của người được chọn
                                           { slug, ch, keys: [...] } (cần X-Admin-Key)
     POST   /api/admin/votes/reset      → RESET dữ liệu bầu { slug?, ch? }
                                           · không có slug = reset MỌI bộ
                                           · không có ch   = xoá cả phiếu bộ lẫn phiếu chương
                                           (cần X-Admin-Key)

     POST   /api/auth/supabase          → access_token Supabase → session (mở)
     POST   /api/auth/google            → idToken Google → session (mở, cách cũ)
     GET    /api/auth/me                → user từ session           (cần Bearer)
     GET    /api/auth/config            → web đã bật đăng nhập chưa, bằng gì (mở)
     GET    /api/comments/<slug>        → đọc bình luận (?ch=12 để lọc theo chương) (mở)
                                           · trả thêm parentId để dựng chuỗi trả lời
     POST    /api/comments/<slug>       → gửi bình luận {text, ch}  (cần Bearer)
     DELETE /api/comments/<slug>/<id>   → xoá bình luận của mình (hoặc của ai nếu là
                                           quản trị: ADMIN_KEY / email trong ADMIN_EMAILS)

   ---------------------------------------------------------------------------
   BIẾN MÔI TRƯỜNG (Settings → Variables and Secrets)
     ADMIN_KEY         (secret, bắt buộc)  — khoá quản trị, dài ≥ 24 ký tự
     CZ_KV             (KV binding, bắt buộc)
     BLOG              (tuỳ chọn) = https://chuseoz.blogspot.com
     ALLOW_ORIGIN      (tuỳ chọn) = https://chuseoz.pages.dev  (nhiều domain: phẩy)
     SITE_BASE         (tuỳ chọn) = https://ssochuz.pages.dev  (gốc dựng link trong /feed.xml; để trống = domain này)
     SUPABASE_URL      (bắt buộc nếu đăng nhập Supabase HOẶC dùng overflow) = https://<ref>.supabase.co
                       ⚠ Đặt TRONG worker/wrangler.toml [vars] (đã làm sẵn từ 1.16.1), KHÔNG đặt tay
                         trên dashboard: `npx wrangler deploy` thay TOÀN BỘ biến thường bằng nội dung
                         wrangler.toml nên biến đặt tay BỊ XOÁ — sự cố 23/09 làm cả 63 bộ không đọc
                         được (xem BAO-CAO-SU-CO-DEPLOY-MAT-BIEN-SUPABASE.md). Secret thì wrangler giữ.
                       Nếu vẫn thiếu, Worker tự lấy Project URL quản trị lưu ở /admin → Cài đặt & đồng bộ.
     SUPABASE_JWT_SECRET (chỉ project cũ ký HS256) — Auth → Settings → JWT Secret
     SUPABASE_SERVICE_ROLE (secret, tuỳ chọn) — overflow book/img sang bảng ssochuz_blobs
                                            + bìa truyện (kind=cover) lên Storage bucket `covers`
                                            (KHÔNG BAO GIỜ đưa ra trình duyệt / registry)
     CZ_R2             (R2 binding, tuỳ chọn) — overflow song song, 10 GB free tier
     ADMIN_EMAILS      (secret/tuỳ chọn) — email được vào /admin; không đặt trong frontend/registry
     GOOGLE_CLIENT_ID  (secret/tuỳ chọn)    — Client ID của OAuth Web app (Google Identity Services)
     SESSION_SECRET    (secret, bắt buộc*)  — chuỗi ngẫu nhiên ≥ 32 ký tự, ký session bình luận/đăng nhập
                                            (*) bắt buộc nếu bật bình luận/đăng nhập người dùng
     STATS_FLUSH_MS    (tuỳ chọn)  — ép nhịp ghi số liệu (mili-giây), dùng khi thử nghiệm
                                       và cho bài kiểm thử; bản chạy thật tự giãn nhịp
     STATS_WRITE_BUDGET (tuỳ chọn) = 240 — trần lượt GHI khoá `stats` mỗi ngày (giữ chỗ
                                       cho các khoá khác trong hạn mức 1.000 ghi/ngày)
     FIREBASE_PROJECT  (KHÔNG cần nữa)      — chỉ dùng cho /api/stats/import-firebase
                                              khi muốn kéo số liệu cũ về KV một lần
     MAIL_TO           (tuỳ chọn)  — BẬT GỬI EMAIL báo lỗi chữ bằng FormSubmit, chỉ cần điền email nhận
                                     (lần đầu FormSubmit gửi 1 thư xác nhận, bấm Confirm là xong)
     RESEND_API_KEY    (tuỳ chọn)  — đường gửi chuyên nghiệp: khoá API resend.com (free 100 mail/ngày)
     MAIL_FROM         (tuỳ chọn)  — địa chỉ gửi của Resend, vd: ssochuz library <bao-loi@ten-mien-cua-ban>
     VAPID_PUBLIC      (bắt buộc nếu bật push) — khoá công khai VAPID base64url (nằm trong wrangler.toml, không nhạy cảm)
     VAPID_PRIVATE     (secret, bắt buộc nếu bật push) — khoá riêng VAPID base64url (`wrangler secret put VAPID_PRIVATE`)
   ============================================================================ */

/* VERSION nhập từ ../src/shared/version.js (nguồn duy nhất G10) */
const JSONH = {
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

/* ============================ LỐI VÀO WORKER ===============================
   `handler.fetch` chứa mọi endpoint. `export default` bên dưới chỉ thêm một lớp
   BẢO HIỂM: bảo đảm MỌI response đều mang header CORS.

   Vì sao cần lớp này: mỗi handler phải tự truyền `cors` vào json(); chỉ một
   handler quên là y như rằng… endpoint đó chết. Đúng cái bệnh của
   GET /api/admin/reports ở bản ≤ 1.10.0: Worker trả 200 OK, dữ liệu đúng,
   key đúng, nhưng không có `access-control-allow-origin` → TRÌNH DUYỆT chặn
   response, fetch() ném "Failed to fetch" và trang quản trị báo nhầm là
   "CORS, URL sai, Worker chưa deploy". Kiểm tra bằng mắt thường không ra. */
/* ============================================================================
   ĐẾM LƯỢT ĐỌC KV (A2 — xem src/shared/kv-budget.js)
   ----------------------------------------------------------------------------
   Gói miễn phí cho 100.000 lượt ĐỌC/ngày; vượt là mọi lối đọc trả lỗi. Phần GHI
   đã có ngân sách, phần ĐỌC thì chưa ai đếm. Cách đếm ở đây: bọc binding
   `env.CZ_KV` bằng một Proxy cho MỘT request — chỉ `get`/`getWithMetadata` (hai
   hàm chạm KV thật) mới tính, còn `put`/`delete`/`list` đi thẳng. Nhờ bọc ở đúng
   một chỗ nên mọi đường đọc hiện có (registry, book, toc, chapter, stats,
   comments, feed, health, overflow) đều được tính mà không phải sửa từng hàm —
   và đường phục vụ từ cache biên KHÔNG tính, vì nó không chạm KV.
   Bộ đếm nằm trong RAM isolate (không ghi KV: ghi thêm là đốt đúng thứ đang
   thiếu) nên đây là ƯỚC LƯỢNG — luôn ≤ số thật trên dashboard Cloudflare.
   ============================================================================ */
function meteredEnv(env) {
  if (!env || !env.CZ_KV || typeof env.CZ_KV.get !== 'function' || env.__czMetered) return env;
  const kv = env.CZ_KV;
  const out = Object.assign({}, env);
  out.__czMetered = true;
  out.CZ_KV = new Proxy(kv, {
    get(target, prop) {
      if (prop === 'get' || prop === 'getWithMetadata') {
        return function () {
          noteKvRead();
          noteKvKey(arguments[0]);      /* biết THỨ GÌ đang ăn hạn mức (RAM) */
          return target[prop].apply(target, arguments);
        };
      }
      if (prop === 'list') {
        return function () {
          noteKvList();
          return target.list.apply(target, arguments);
        };
      }
      const v = target[prop];
      if (typeof v === 'function') return v.bind(target);
      return v;
    },
  });
  return out;
}

const handler = {
  async fetch(req, env, ctx) {
    env = meteredEnv(env);
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let p = url.pathname.replace(/\/+$/, '') || '/';
    const org = url.origin;   /* gốc dùng dựng khoá cache khi cần xoá sau mỗi lần ghi */

    /* Cổng chặn dò khoá: áp cho MỌI endpoint có gửi X-Admin-Key (kể cả /api/whoami) */
    if (req.headers.get('x-admin-key')) {
      const blocked = await adminThrottle(req, env, cors);
      if (blocked) return blocked;
    }

    /* Mọi handler đều `await`: không await thì lỗi bên trong lọt ra ngoài try/catch
       và Cloudflare trả trang lỗi 1101 thay vì JSON — rất khó đoán bệnh. */
    try {
      const communityTocs = await handleCommunityTocs(req, env, cors, {
        json,
        lookupStory: (slug) => lookupCommunityStory(env, slug),
      });
      if (communityTocs) return communityTocs;
      if (p === '/api/me/space' || /^\/api\/profiles\/[a-f0-9]{12,64}$/.test(p)) {
        const owner = p === '/api/me/space';
        let id, seedName = '', seedPic = '';
        if (owner) {
          const auth = await userFromReq(req, env);
          const expired = auth.user && (!auth.user.uid || !auth.user.exp || auth.user.exp <= Date.now() / 1000);
          if (!auth.user || expired) {
            const why = expired ? 'Phiên đã hết hạn' : (auth.err ? auth.err : 'Chưa đăng nhập');
            return json({
              error: 'Chưa mở được không gian của bạn — ' + why + '. Vui lòng bấm “Đăng xuất & đăng nhập lại” rồi thử lại.',
              hint: 'Chủ trang: nếu lỗi nhắc ghim project Supabase, đặt biến SUPABASE_URL trên Worker hoặc lưu Project URL ở /admin → Cài đặt & đồng bộ → Đăng nhập (worker 1.9.9).',
            }, { status: 401, cors, headers: { 'cache-control': 'no-store' } });
          }
          id = await profileId(auth.user.uid);
          /* Danh tính đã xác thực — gửi kèm để hồ sơ MỚI không khởi tạo bằng
             "Bạn đọc" + ảnh rỗng (bệnh: đăng nhập Google xong My Space vẫn hiện
             tên chung chung cho tới khi người dùng tự lưu hồ sơ). */
          seedName = String(auth.user.name || '').slice(0, 40);
          seedPic = String(auth.user.picture || '').slice(0, 2048);
        } else {
          if (req.method !== 'GET') return json({ error: 'Không được phép.' }, { status: 405, cors });
          id = p.split('/').pop();
          /* 26/12/2026 — link hồ sơ GỌN: /profile?id=<12 hex> (bí danh KV pid:*)
             thay vì bắt chia sẻ nguyên chuỗi 64 ký tự. Link 64 hex cũ vẫn chạy
             nguyên trạng; bí danh chỉ được cấp khi CHÍNH CHỦ mở /api/me/space
             (xem ensureShortProfileId) nên không đoán mò được hồ sơ người khác. */
          if (id.length !== 64) {
            const full = env.CZ_KV ? await env.CZ_KV.get(SHORT_PID_PREFIX + id) : null;
            if (!/^[a-f0-9]{64}$/.test(full || '')) return json({ error: 'Hồ sơ không tồn tại hoặc liên kết đã cũ.' }, { status: 404, cors });
            id = full;
          }
        }
        if (!env.MEMBER_SPACES) return json({ error: 'Kho hồ sơ chưa được triển khai. Tủ trên thiết bị vẫn dùng được.' }, { status: 503, cors });
        if (!['GET', 'PUT'].includes(req.method)) return json({ error: 'Không được phép.' }, { status: 405, cors });
        let raw;
        if (req.method === 'PUT') {
          if (!env.CZ_KV || !await rateLimit(env, 'rl:space:' + id, 120, 3600)) return json({ error: 'Thao tác quá nhanh, vui lòng thử lại sau.' }, { status: 429, cors });
          const reader = req.body && req.body.getReader();
          if (!reader) return json({ error: 'Thiếu dữ liệu.' }, { status: 400, cors });
          const chunks = []; let size = 0;
          while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 300000) { await reader.cancel(); return json({ error: 'Dữ liệu quá lớn.' }, { status: 413, cors }); } chunks.push(part.value); }
          raw = new Blob(chunks);
        }
        const stub = env.MEMBER_SPACES.get(env.MEMBER_SPACES.idFromName(id));
        const inner = { method: req.method, body: raw };
        if (owner && (seedName || seedPic)) {
          inner.headers = {
            'x-cz-name': encodeURIComponent(seedName),
            'x-cz-pic': encodeURIComponent(seedPic),
          };
        }
        const res = await stub.fetch(new Request('https://members.internal/' + (owner ? 'owner' : 'public'), inner));
        const data = await res.json();
        /* 24/12/2026 — đổi công tắc huy hiệu thì gương cờ show vào member_badge
           để bình luận (tagVipComments) tôn trọng ẩn/hiện ngay, không đợi /status. */
        if (owner && req.method === 'PUT' && res.ok && data && data.profile && env.CZ_KV) {
          try {
            const b = JSON.parse(await env.CZ_KV.get('member_badge:' + id) || 'null');
            const show = data.profile.badgeVisible !== false;
            if (b && (b.show !== false) !== show) { b.show = show; await env.CZ_KV.put('member_badge:' + id, JSON.stringify(b)); }
          } catch (e) { /* KV lỗi: cờ sẽ được đồng bộ ở lượt /api/membership/status sau */ }
        }
        if (!owner && res.ok && data.profile && data.profile.badgeVisible !== false && env.CZ_KV) {
          try { const badge = JSON.parse(await env.CZ_KV.get('member_badge:' + id) || 'null'); data.profile.memberActive = !!(badge && badge.active && Number(badge.until) > Date.now()); }
          catch { data.profile.memberActive = false; }
        }
        const shortId = owner && res.ok ? await ensureShortProfileId(env, id) : '';
        return json({ ...data, id, ...(shortId ? { shortId } : {}) }, { status: res.status, cors, headers: { 'cache-control': 'private, no-store' } });
      }
      if (p === '/api/rate/me' && req.method === 'POST') return await myRating(req, env, cors);

      // A reserved namespace: never fall through to public KV or cached book routes.
      const privateMatch = /^\/api\/(?:book|private)\/(private-[a-z0-9-]+)$/.exec(p);
      if (privateMatch) {
        if (!env.PRIVATE_BOOKS) return json({ error: 'Kho riêng tư chưa được triển khai.' }, { status: 503, cors });
        if (req.method === 'PUT' && !authed(req, env)) return json({ error: 'Cần quyền quản trị.' }, { status: 401, cors });
        if (!['POST', 'PUT'].includes(req.method) || !p.startsWith('/api/private/'))
          return json({ error: 'Truyện được bảo vệ bằng mật khẩu.' }, { status: 403, cors });
        const raw = await req.text();
        if (raw.length > (req.method === 'PUT' ? 2000000 : 4096)) return json({ error: 'Dữ liệu quá lớn.' }, { status: 413, cors });
        const stub = env.PRIVATE_BOOKS.get(env.PRIVATE_BOOKS.idFromName(privateMatch[1]));
        const result = await stub.fetch(new Request('https://private.internal/', { method: req.method, body: raw }));
        return new Response(result.body, { status: result.status, headers: { ...cors, ...JSONH, 'cache-control': 'private, no-store' } });
      }
      /* ---------- mở: chỉ đọc ---------- */
      if (p === '/' || p === '/api/health') return await health(env, cors, req);
      if (p === '/api/whoami' || p === '/api/auth') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        return json({ ok: true, role: 'super_admin', permissions: ['*'], via: 'key', version: VERSION }, { cors });
      }
      if (p === '/api/registry' && req.method === 'GET') {
        if (authed(req, env)) return await getKV(env, 'registry', cors, 0, { admin: true });
        return await edgeCached(req, cors, EDGE_TTL.registry, () => getKV(env, 'registry', cors, EDGE_TTL.registry, { public: true }));
      }
      /* 24/11/2026: lịch từng là endpoint đọc công khai DUY NHẤT không có cache
         biên — mỗi lượt mở trang chủ là một lượt đọc NGUYÊN registry 64 KB.
         Nay lưu ở biên như mọi đường khác (mọi lượt ghi lịch đều purge). */
      if (p === '/api/schedule' && req.method === 'GET') {
        return await edgeCached(req, cors, EDGE_TTL.schedule, () => getSchedule(env, ctx, cors));
      }
      if (p === '/api/stats' && req.method === 'GET') return await edgeCached(req, cors, EDGE_TTL.stats, () => getStats(env, cors));

      /* ---------- TỦ TRUYỆN + TIẾN ĐỘ ĐỌC TRÊN KV (05/12/2026) -----------
         Đường thay thế Supabase khi chủ trang đổi provider sang Google trực
         tiếp (xem worker/uid-migrate.js). BA điều bắt buộc:
           · uid LẤY TỪ PHIÊN ĐÃ XÁC THỰC, không đọc từ body — nếu tin body thì
             ai cũng sửa được tủ truyện của người khác bằng một cURL.
           · KHÔNG cache biên (dữ liệu riêng của từng người).
           · mỗi người một khoá `pdata:<uid>` nên không phải quét KV. */
      if (p === '/api/personal' || p === '/api/personal/follow' || p === '/api/personal/progress') {
        const au = (await userFromReq(req, env)).user;
        if (!au || !au.uid) return json({ ok: false, error: 'cần đăng nhập' }, { status: 401, cors });
        if (!env.CZ_KV) return noKV(cors);
        const key = 'pdata:' + au.uid;
        let doc = null;
        try { doc = await env.CZ_KV.get(key, { type: 'json' }); } catch (e) { doc = null; }
        doc = doc || { v: 1, follows: {}, progress: {} };
        doc.follows = doc.follows || {}; doc.progress = doc.progress || {};

        if (p === '/api/personal' && req.method === 'GET') {
          return json({ ok: true, follows: doc.follows, progress: doc.progress }, { cors, headers: { 'cache-control': 'no-store' } });
        }
        if (p === '/api/personal/follow' && req.method === 'POST') {
          const b = await req.json().catch(() => ({}));
          const slug = cleanSlug(b && b.slug);
          if (!slug) return json({ ok: false, error: 'slug không hợp lệ' }, { status: 400, cors });
          if (b.on) {
            const r = (b.row && typeof b.row === 'object') ? b.row : {};
            doc.follows[slug] = {
              storyId: slug,
              lastSeenChapterIndex: Math.max(0, Math.min(100000, parseInt(r.lastSeenChapterIndex, 10) || 0)),
              createdAt: String(r.createdAt || new Date().toISOString()),
              lastSeenAt: String(r.lastSeenAt || new Date().toISOString()),
            };
          } else {
            delete doc.follows[slug];
          }
          doc.at = new Date().toISOString();
          await env.CZ_KV.put(key, JSON.stringify(doc));
          return json({ ok: true, follows: doc.follows }, { cors, headers: { 'cache-control': 'no-store' } });
        }
        if (p === '/api/personal/progress' && req.method === 'POST') {
          const b = await req.json().catch(() => ({}));
          const r = (b && b.row) || {};
          const slug = cleanSlug(r.storyId);
          const ch = Math.max(0, Math.min(100000, parseInt(r.chapterIndex, 10) || 0));
          if (!slug || !ch) return json({ ok: false, error: 'thiếu storyId/chapterIndex' }, { status: 400, cors });
          doc.progress[slug] = {
            storyId: slug,
            chapterId: String(r.chapterId || ('ch-' + ch)).slice(0, 40),
            chapterIndex: ch,
            scrollPercent: Math.max(0, Math.min(100, Number(r.scrollPercent) || 0)),
            completedAt: r.completedAt || null,
            updatedAt: String(r.updatedAt || new Date().toISOString()),
          };
          doc.at = new Date().toISOString();
          await env.CZ_KV.put(key, JSON.stringify(doc));
          /* Trả CẢ follows: client dùng phản hồi này để thay state, thiếu
             follows là nó tưởng vừa mất tủ truyện (test bắt được). */
          return json({ ok: true, follows: doc.follows, progress: doc.progress }, { cors, headers: { 'cache-control': 'no-store' } });
        }
        return json({ ok: false, error: 'phương thức không hỗ trợ' }, { status: 405, cors });
      }

      /* ---------- số liệu xếp hạng: đếm lượt đọc / bình chọn ----------
         Lượt đọc KHÔNG xoá cache (người đọc đông mà mỗi lượt lại xoá thì cache
         vô nghĩa — số đọc trễ tối đa 60 giây là chấp nhận được); bình chọn thì
         xoá để bảng xếp hạng thấy số mới ngay. */
      if (p === '/api/view' && req.method === 'POST') return await postView(req, env, ctx, cors);
      if (p === '/api/vote' && req.method === 'POST') {
        const vr = await postVote(req, env, cors);
        if (vr.ok) await edgePurge(org + '/api/stats');
        return vr;
      }
      if (p === '/api/rate' && req.method === 'POST') {
        const rr = await postRate(req, env, cors);
        if (rr.ok) await edgePurge(org + '/api/stats');
        return rr;
      }
      /* ---------- bình chọn truyện lên kệ (PollHub DO SQLite) ---------- */
      if (p === '/api/poll/current' || p === '/api/poll/vote' || p === '/api/poll/nominate' || p === '/api/poll/wishlist' || p.startsWith('/api/poll/admin/')) {
        return await pollRoute(req, env, cors, p, url);
      }
      /* báo lỗi chữ trong chương: người đọc bấm 1 nút là nội dung đi thẳng tới
         hộp thư ban biên tập — tự lưu vào KV, không cần copy/mở Gmail nữa */
      if (p === '/api/report-image' && req.method === 'POST') return await postReportImage(req, env, cors);
      if (p === '/api/report' && req.method === 'POST') return await postReport(req, env, ctx, cors);
      if (p === '/api/push-sub' && req.method === 'POST') return await pushSub(req, env, cors);

      /* ---------- membership: all state is held by the atomic SQLite DO ---------- */
      const memberStub = (uid) => env.MEMBERSHIP_DO.get(env.MEMBERSHIP_DO.idFromName('membership-ledger'));
      /* 23/12/2026 — các route membership/admin nhận HAI đường xác thực cùng
         một quyền: (1) phiên đăng nhập của tài khoản quản trị (My Space),
         (2) x-admin-key (trang quản trị admin.html vốn không có phiên người
         dùng). Thiếu cả hai mới trả 403. */
      const memberAdminOK = async () => authed(req, env) || isAdminUser((await userFromReq(req, env)).user, env);
      if (p === '/api/membership/status' && req.method === 'GET') {
        const a = await userFromReq(req, env); if (!a.user) return json({error:'Cần đăng nhập.'},{status:401,cors,headers:{'cache-control':'no-store'}});
        if (!env.MEMBERSHIP_DO) return json({error:'Membership ledger chưa được cấu hình.'},{status:503,cors});
        const memberUid = await membershipUid(env, a.user.uid);
        const r=await memberStub(memberUid).fetch('https://ledger/vip?uid='+encodeURIComponent(memberUid));
        const data=await r.json();
        if(env.CZ_KV && r.ok) {
          const badgeKey='member_badge:'+await profileId(a.user.uid);
          const badge={active:!!data.active,until:Number(data.until||0)};
          /* 24/12/2026: giữ cờ show (ẩn huy hiệu) đã gương từ /api/member-space */
          /* /api/membership/status runs on reader page loads. Rewriting the same
             public badge to KV on every visit was a write-per-view hotspot even
             though membership truth already lives in the Durable Object. */
          let previous=null;
          try { previous=JSON.parse(await env.CZ_KV.get(badgeKey)||'null'); } catch(e) {}
          if(previous && previous.show===false) badge.show=false;
          if(!previous || !!previous.active!==badge.active || Number(previous.until||0)!==badge.until) {
            await env.CZ_KV.put(badgeKey,JSON.stringify(badge));
          }
        }
        return json(data,{status:r.status,cors,headers:{'cache-control':'private, no-store'}});
      }
      if (p === '/api/membership/orders' && req.method === 'GET') {
        const a=await userFromReq(req,env); if(!a.user) return json({error:'Cần đăng nhập.'},{status:401,cors});
        if(!env.MEMBERSHIP_DO) return json({error:'Membership ledger chưa được cấu hình.'},{status:503,cors});
        const memberUid = await membershipUid(env, a.user.uid);
        const r=await memberStub(memberUid).fetch('https://ledger/orders?uid='+encodeURIComponent(memberUid));
        return json(await r.json(),{status:r.status,cors,headers:{'cache-control':'private, no-store'}});
      }
      if (p === '/api/membership/order' && req.method === 'GET') {
        const a=await userFromReq(req,env); if(!a.user) return json({error:'Cần đăng nhập.'},{status:401,cors});
        if(!env.MEMBERSHIP_DO) return json({error:'Membership ledger chưa được cấu hình.'},{status:503,cors});
        const memberUid = await membershipUid(env, a.user.uid);
        const id=new URL(req.url).searchParams.get('id')||'', mr=await memberStub(memberUid).fetch('https://ledger/order?id='+encodeURIComponent(id)); const data=await mr.json();
        if(data.uid&&data.uid!==memberUid) return json({error:'Không có quyền xem đơn.'},{status:403,cors});
        return json(data,{status:mr.status,cors,headers:{'cache-control':'private, no-store'}});
      }
      if (p === '/api/membership/order' && req.method === 'POST') {
        const a = await userFromReq(req, env);
        if (!a.user) return json({ error: 'Cần đăng nhập.' }, { status: 401, cors });
        if (!env.MEMBERSHIP_DO) return json({ error: 'Membership ledger chưa được cấu hình.' }, { status: 503, cors });
        /* 26/12/2026 (rà soát bảo mật): mỗi lần bấm "Tạo mã QR" là MỘT dòng
           pending vĩnh viễn trong sổ DO SQLite — trước đây không có trần nên
           một tài khoản đăng nhập có thể spam hàng vạn đơn làm phình sổ cái.
           10 đơn/giờ/người là quá đủ cho người mua thật (đổi gói vài lần). */
        if (!await rateLimit(env, 'rl:mborder:' + hash(a.user.uid), 10, 3600)) {
          return json({ error: 'Bạn vừa tạo quá nhiều đơn — dùng lại mã QR đang có hoặc quay lại sau 1 giờ.' }, { status: 429, cors, headers: { 'cache-control': 'private, no-store' } });
        }
        const body = await req.json().catch(() => ({}));
        const months = Number(body.months);
        const amount = ({ 1: 10000, 3: 28000, 6: 55000 })[months];
        if (!amount) return json({ error: 'Gói Hội viên không hợp lệ. Hãy chọn 1, 3 hoặc 6 tháng.' }, { status: 400, cors });
        const bankInput = String(env.VIETQR_BANK_NAME || env.BANK_NAME || env.BANK_BIN || env.VIETQR_BANK_ID || '').trim();
        const accountNo = String(env.BANK_ACCOUNT_NO || env.VIETQR_ACCOUNT_NO || '').trim();
        const accountName = String(env.VIETQR_ACCOUNT_NAME || env.BANK_ACCOUNT_NAME || '').trim();
        const webhookSecret = String(env.VIETQR_WEBHOOK_SECRET || env.MEMBERSHIP_WEBHOOK_SECRET || '').trim();
        if (!bankInput || !accountNo || !webhookSecret) {
          const missing = [!bankInput || !accountNo ? 'thông tin ngân hàng VietQR' : '', !webhookSecret ? 'secret webhook SePay' : ''].filter(Boolean).join(' và ');
          return json({ error: 'Thanh toán Hội viên chưa sẵn sàng: Worker đang thiếu ' + missing + '. Chưa tạo đơn; quản trị viên cần cấu hình trước.' }, { status: 503, cors, headers: { 'cache-control': 'no-store' } });
        }
        const id = crypto.randomUUID();
        const ref = 'SSO' + Array.from(crypto.getRandomValues(new Uint8Array(6)), function (x) { return 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]; }).join('');
        const memberUid = await membershipUid(env, a.user.uid);
        const r = await memberStub(memberUid).fetch('https://ledger/order', { method: 'POST', body: JSON.stringify({ id: id, ref: ref, uid: memberUid, amount: amount }) });
        if (!r.ok) return new Response(await r.text(), { status: r.status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });
        const created = await r.json();
        const bankKey = bankInput.replace(/[\s_-]/g, '').toUpperCase();
        const bank = bankKey === '970422' || bankKey === 'MB' || bankKey === 'MBBANK' ? 'MBBank' : bankInput;
        const qr = `https://qr.sepay.vn/img?bank=${encodeURIComponent(bank)}&acc=${encodeURIComponent(accountNo)}&template=compact2&amount=${amount}&des=${encodeURIComponent(created.ref)}`;
        return json({ orderId: id, referenceCode: created.ref, amount: amount, currency: 'VND', qr: qr, transferContent: created.ref, bankName: bank, accountName: accountName, accountNo: accountNo }, { cors, headers: { 'cache-control': 'private, no-store' } });
      }
      /* 26/12/2026: danh bạ cho màn cấp VIP — admin tìm theo tên/email thay vì
         dán UID. Trả kèm trạng thái gói của từng người (hỏi sổ DO, tối đa 12). */
      if (p === '/api/membership/admin/users' && req.method === 'GET') {
        if(!await memberAdminOK()) return json({error:'Chỉ quản trị viên.'},{status:403,cors});
        if (!env.CZ_KV) return noKV(cors);
        const u0=new URL(req.url);
        const qRaw=String(u0.searchParams.get('q')||'').trim(), q=vnFold(qRaw);
        const filter=String(u0.searchParams.get('filter')||'');
        const sort=String(u0.searchParams.get('sort')||'recent');
        let uidmapDoc=null;
        try { uidmapDoc=await env.CZ_KV.get('uidmap',{type:'json'}); } catch (e) { uidmapDoc=null; }
        const all=await listKnownUsers(env);
        /* 26/12/2026: dán MÃ CHUYỂN KHOẢN (SSOXXXXXX, gõ thường cũng nhận) là
           ra đúng đơn + đúng chủ đơn — trước đây ô tìm chỉ lọc tên/email/uid
           nên tra mã hoá đơn từ sao kê "không ra kết quả". */
        const refQ=qRaw.toUpperCase();
        if (env.MEMBERSHIP_DO && /^SSO[A-HJ-NP-Z2-9]{6}$/.test(refQ)) {
          const orr=await memberStub(refQ).fetch('https://ledger/order?id='+encodeURIComponent(refQ));
          if (orr.ok) {
            const o=await orr.json();
            const ouid=String(o.uid||'');
            /* chủ đơn: sổ VIP ghi theo uid cũ (membershipUid) nên thử khớp
               thẳng, không có thì tìm người trong danh bạ ánh xạ về uid này */
            let u=all.get(ouid)||null;
            if (!u) { for (const cand of all.values()) { if (membershipUidWith(uidmapDoc,cand.uid)===ouid) { u={...cand}; break; } } }
            if (!u) u={uid:ouid,email:'',name:'',picture:'',at:0};
            try {
              const vr=await memberStub(ouid).fetch('https://ledger/vip?uid='+encodeURIComponent(ouid));
              const v=await vr.json();
              u.vip=!!v.active; u.until=Number(v.until||0);
            } catch (e) { u.vip=false; u.until=0; }
            return json({ok:true,users:[u],total:1,order:{referenceCode:String(o.referenceCode||refQ),status:String(o.status||''),amount:Number(o.amount||0),createdAt:Number(o.createdAt||0),settledAt:Number(o.settledAt||0),durationDays:Number(o.durationDays||0)}},{cors,headers:{'cache-control':'private, no-store'}});
          }
          return json({ok:true,users:[],total:0,order:null,refMiss:refQ},{cors,headers:{'cache-control':'private, no-store'}});
        }
        /* lọc theo gói mà sổ cái chưa cấu hình → báo rõ, không trả sai danh sách */
        if ((filter==='vip'||filter==='expiring') && !env.MEMBERSHIP_DO) {
          return json({error:'Sổ cái VIP chưa cấu hình — không lọc được theo gói.'},{status:503,cors});
        }
        let users=[...all.values()];
        if (q) users=users.filter((u)=>vnFold(u.name).includes(q)||vnFold(u.email).includes(q)||u.uid===qRaw);
        /* 28/12/2026: hai cách xếp — “recent” (mới hoạt động gần nhất, mặc định)
           và “name” (tên A–Z, tìm người quen tay). */
        if (sort==='name') users.sort((x,y)=>vnFold(String(x.name||'')).localeCompare(vnFold(String(y.name||'')),'vi')||Number(y.at||0)-Number(x.at||0));
        else users.sort((x,y)=>Number(y.at||0)-Number(x.at||0));
        /* 28/12/2026 — PHÂN TRANG + LỌC VIP cho bàn Hội viên: trước đây hàm này
           cắt đúng 12 người đầu (mới đăng nhập nhất) nên quản trị KHÔNG THỂ duyệt
           hết danh bạ; nay nhận ?offset=&limit= (limit ≤ 50) và ?filter=vip|expiring
           (expiring = đang VIP và hết hạn trong 7 ngày). Trả kèm total + hasMore
           để giao diện xếp trang; mặc định khớp hành vi cũ (12 người đầu). */
        const limitRaw=Number(u0.searchParams.get('limit'));
        const limit=Number.isFinite(limitRaw)&&limitRaw>0?Math.min(50,Math.floor(limitRaw)):12;
        const offsetRaw=Number(u0.searchParams.get('offset'));
        const offset=Number.isFinite(offsetRaw)&&offsetRaw>0?Math.floor(offsetRaw):0;
        const nowMs=Date.now();
        /* filter=vip|expiring cần hạn VIP của TOÀN BỘ ứng viên — đọc GỘP theo
           lô 100 uid (DO /vips nhận mảng) rồi mới lọc + xếp trang. */
        if (env.MEMBERSHIP_DO && (filter==='vip'||filter==='expiring') && users.length) {
          const musAll=users.map((u)=>membershipUidWith(uidmapDoc,u.uid));
          const untilMap={};
          for (let i=0;i<musAll.length;i+=100) {
            try {
              const vr=await memberStub('batch').fetch('https://ledger/vips',{method:'POST',body:JSON.stringify({uids:musAll.slice(i,i+100)})});
              const vd=await vr.json();
              Object.assign(untilMap,(vd&&vd.vips)||{});
            } catch (e) { /* DO lỗi → coi như chưa có gói */ }
          }
          users=users.map((u,i)=>{const until=Number(untilMap[musAll[i]]||0); return Object.assign({},u,{until,vip:until>nowMs});});
          if (filter==='vip') users=users.filter((u)=>u.vip);
          else if (filter==='expiring') users=users.filter((u)=>u.vip&&(u.until-nowMs)<=7*86400000);
        }
        const total=users.length;
        users=users.slice(offset,offset+limit);
        if (env.MEMBERSHIP_DO && users.length && filter!=='vip' && filter!=='expiring') {
          /* 26/12/2026: đọc hạn VIP GỘP một chuyến (DO /vips) thay cho 12 vòng
             khứ hồi tuần tự + 12 lượt đọc uidmap — lý do bàn Hội viên chậm. */
          const mus=users.map((u)=>membershipUidWith(uidmapDoc,u.uid));
          try {
            const vr=await memberStub('batch').fetch('https://ledger/vips',{method:'POST',body:JSON.stringify({uids:mus})});
            const vd=await vr.json();
            users.forEach((u,i)=>{const until=Number(((vd&&vd.vips)||{})[mus[i]]||0); u.vip=until>nowMs; u.until=until;});
          } catch (e) { users.forEach((u)=>{u.vip=false;u.until=0;}); }
        }
        return json({ok:true,users,total,offset,limit,hasMore:offset+users.length<total},{cors,headers:{'cache-control':'private, no-store'}});
      }
      /* 23/12/2026 — HỒ SƠ GÓI đầy đủ của MỘT bạn đọc cho bàn Hội viên trong
         admin.html: hạn VIP hiện tại + toàn bộ lịch sử đơn (mã CK, số tiền,
         số ngày, trạng thái, mốc tạo/thanh toán). Trước đây admin chỉ thấy cờ
         vip/until trong danh bạ nên “chả biết mà cộng”. Nhận ?u=<uid|email>. */
      if (p === '/api/membership/admin/detail' && req.method === 'GET') {
        if(!await memberAdminOK()) return json({error:'Chỉ quản trị viên.'},{status:403,cors});
        if (!env.MEMBERSHIP_DO) return json({error:'Membership ledger chưa được cấu hình.'},{status:503,cors});
        let ident=String(new URL(req.url).searchParams.get('u')||'').trim();
        if(!ident) return json({error:'Thiếu uid hoặc email.'},{status:400,cors});
        /* 26/12/2026: ?u= nhận cả MÃ CHUYỂN KHOẢN — đơn thuộc ai thì mở hồ sơ
           gói của người đó. Khi tra ra từ đơn thì uid ĐÃ là uid sổ VIP, không
           đi qua membershipUid nữa (tránh ánh xạ hai lần). */
        let refResolved=false;
        const refU=ident.toUpperCase();
        if(env.MEMBERSHIP_DO && /^SSO[A-HJ-NP-Z2-9]{6}$/.test(refU)){
          const orr0=await memberStub(refU).fetch('https://ledger/order?id='+encodeURIComponent(refU));
          if(!orr0.ok) return json({error:'Không tìm thấy đơn có mã '+refU+'.'},{status:404,cors});
          const o0=await orr0.json();
          ident=String(o0.uid||''); refResolved=true;
        }
        else if(ident.indexOf('@')>0){
          const hit=await findUidByEmail(env,ident);
          if(!hit.uid) return json({error:hit.error||'Không tìm thấy bạn đọc này.'},{status:404,cors});
          ident=hit.uid;
        }
        const mu=refResolved?ident:await membershipUid(env,ident);
        /* vip + orders hỏi SONG SONG — hồ sơ gói mở nhanh gấp đôi */
        const [vr,orr]=await Promise.all([
          memberStub(mu).fetch('https://ledger/vip?uid='+encodeURIComponent(mu)),
          memberStub(mu).fetch('https://ledger/orders?uid='+encodeURIComponent(mu)),
        ]);
        const v=await vr.json().catch(()=>({}));
        const od=orr.ok?await orr.json().catch(()=>({orders:[]})):{orders:[]};
        return json({ok:true,uid:ident,memberUid:mu,until:Number(v.until||0),active:!!v.active,orders:Array.isArray(od.orders)?od.orders:[]},{cors,headers:{'cache-control':'private, no-store'}});
      }
      if (p === '/api/membership/admin/grant' && req.method === 'POST') {
        if(!await memberAdminOK()) return json({error:'Chỉ quản trị viên.'},{status:403,cors});
        const b=await req.json().catch(()=>({}));
        /* nhận uid HOẶC email (ô thủ công dán gì cũng chạy) */
        let ident=String(b.uid||b.email||'').trim();
        if(!ident) return json({error:'Thiếu uid.'},{status:400,cors});
        if(ident.indexOf('@')>0){
          const hit=await findUidByEmail(env,ident);
          if(!hit.uid) return json({error:hit.error||'Không tìm thấy bạn đọc này.'},{status:404,cors});
          ident=hit.uid;
        }
        const targetUid=await membershipUid(env,ident);
        const id=crypto.randomUUID(), ref='SSO'+Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x%32]).join(''); const cr=await memberStub(targetUid).fetch('https://ledger/order',{method:'POST',body:JSON.stringify({id,ref,uid:targetUid,amount:10000,durationDays:b.durationDays||30})});
        if(!cr.ok) return new Response(await cr.text(),{status:cr.status,headers:{...cors,'content-type':'application/json'}});
        const r=await memberStub(targetUid).fetch('https://ledger/settle',{method:'POST',body:JSON.stringify({id,uid:targetUid,manual:true})});
        await logAct(env,'quản trị cấp VIP thủ công cho '+String(ident).slice(0,80),req,{kind:'membership'});
        return new Response(await r.text(),{status:r.status,headers:{...cors,'content-type':'application/json','cache-control':'no-store'}});
      }
      /* 26/12/2026 — CHỈNH HẠN/THU HỒI: grant chỉ biết cộng ngày nên cấp nhầm
         là bó tay. Nhận {uid|email} + MỘT trong hai: until=<ms> (đặt đúng mốc,
         lùi cũng được) hoặc revoke=true (hết hạn ngay). Ghi logAct để tra lại. */
      if (p === '/api/membership/admin/adjust' && req.method === 'POST') {
        if(!await memberAdminOK()) return json({error:'Chỉ quản trị viên.'},{status:403,cors});
        const b=await req.json().catch(()=>({}));
        let ident=String(b.uid||b.email||'').trim();
        if(!ident) return json({error:'Thiếu uid.'},{status:400,cors});
        if(ident.indexOf('@')>0){
          const hit=await findUidByEmail(env,ident);
          if(!hit.uid) return json({error:hit.error||'Không tìm thấy bạn đọc này.'},{status:404,cors});
          ident=hit.uid;
        }
        const until = b.revoke === true ? Date.now() : Number(b.until);
        if (!Number.isSafeInteger(until) || until < 0 || until > Date.now() + 7300*86400000) {
          return json({error:'Hạn không hợp lệ — chọn một ngày trong vòng 20 năm tới.'},{status:400,cors});
        }
        const targetUid=await membershipUid(env,ident);
        const r=await memberStub(targetUid).fetch('https://ledger/adjust',{method:'POST',body:JSON.stringify({uid:targetUid,until})});
        await logAct(env,(b.revoke===true?'quản trị THU HỒI gói Hội viên của ':'quản trị chỉnh hạn Hội viên ('+new Date(until).toISOString().slice(0,10)+') của ')+String(ident).slice(0,80),req,{kind:'membership'});
        return new Response(await r.text(),{status:r.status,headers:{...cors,'content-type':'application/json','cache-control':'no-store'}});
      }
      /* 26/12/2026 — BÀN KIỂM DUYỆT ĐƠN VIP (3 route, đều memberAdminOK):
         /admin/orders: đơn mới nhất TOÀN hệ thống, kèm tên/email chủ đơn tra
         từ danh bạ (uid sổ VIP có thể là uid cũ — tra cả chiều ánh xạ).
         /admin/stats: số liệu kiểm duyệt (VIP hiệu lực, đơn chờ, tiền thật).
         /admin/settle: DUYỆT TAY một đơn chờ — chủ trang thấy tiền về trong
         app ngân hàng mà webhook trượt (sai secret, SePay nghỉ…) thì bấm một
         nút là gói chạy, không phải mò UID để cấp tay 30 ngày nữa. */
      if (p === '/api/membership/admin/orders' && req.method === 'GET') {
        if(!await memberAdminOK()) return json({error:'Chỉ quản trị viên.'},{status:403,cors});
        if (!env.MEMBERSHIP_DO) return json({error:'Membership ledger chưa được cấu hình.'},{status:503,cors});
        const u0=new URL(req.url);
        const st=String(u0.searchParams.get('status')||''), lim=Math.max(1,Math.min(100,Number(u0.searchParams.get('limit'))||30));
        const rr=await memberStub('recent').fetch('https://ledger/recent?limit='+lim+(st==='pending'||st==='paid'?'&status='+st:''));
        if(!rr.ok) return new Response(await rr.text(),{status:rr.status,headers:{...cors,'content-type':'application/json'}});
        const data=await rr.json();
        const orders=Array.isArray(data.orders)?data.orders:[];
        if (orders.length && env.CZ_KV) {
          /* tên/email chủ đơn: đọc danh bạ + uidmap MỘT lần, tra thẳng rồi tra
             chiều ngược (đơn ghi theo uid sổ VIP = uid cũ của người đã di trú) */
          let uidmapDoc=null;
          try { uidmapDoc=await env.CZ_KV.get('uidmap',{type:'json'}); } catch (e) { uidmapDoc=null; }
          const all=await listKnownUsers(env);
          const rev=new Map();
          for (const u of all.values()) { const mu=membershipUidWith(uidmapDoc,u.uid); if(!rev.has(mu)) rev.set(mu,u); }
          for (const o of orders) {
            const owner=all.get(String(o.uid))||rev.get(String(o.uid))||null;
            o.name=owner?String(owner.name||''):'';
            o.email=owner?String(owner.email||''):'';
            o.ownerUid=owner?String(owner.uid):String(o.uid||'');
          }
        }
        return json({ok:true,orders},{cors,headers:{'cache-control':'private, no-store'}});
      }
      if (p === '/api/membership/admin/stats' && req.method === 'GET') {
        if(!await memberAdminOK()) return json({error:'Chỉ quản trị viên.'},{status:403,cors});
        if (!env.MEMBERSHIP_DO) return json({error:'Membership ledger chưa được cấu hình.'},{status:503,cors});
        const sr=await memberStub('stats').fetch('https://ledger/stats');
        const sd=await sr.json().catch(()=>({}));
        return json(Object.assign({ok:sr.ok},sd),{status:sr.status,cors,headers:{'cache-control':'private, no-store'}});
      }
      if (p === '/api/membership/admin/settle' && req.method === 'POST') {
        if(!await memberAdminOK()) return json({error:'Chỉ quản trị viên.'},{status:403,cors});
        if (!env.MEMBERSHIP_DO) return json({error:'Membership ledger chưa được cấu hình.'},{status:503,cors});
        const b=await req.json().catch(()=>({}));
        const rawId=String(b.id||b.ref||'').trim();
        if(!rawId||rawId.length>80) return json({error:'Thiếu mã đơn.'},{status:400,cors});
        const lookId=/^SSO[A-HJ-NP-Z2-9]{6}$/i.test(rawId)?rawId.toUpperCase():rawId;
        const orr=await memberStub(lookId).fetch('https://ledger/order?id='+encodeURIComponent(lookId));
        if(!orr.ok) return json({error:'Không tìm thấy đơn '+lookId+'.'},{status:404,cors});
        const o=await orr.json();
        const r=await memberStub(String(o.uid||'')).fetch('https://ledger/settle',{method:'POST',body:JSON.stringify({id:String(o.orderId||lookId),uid:String(o.uid||''),manual:true})});
        await logAct(env,'quản trị DUYỆT TAY đơn '+String(o.referenceCode||lookId).slice(0,20)+' ('+Number(o.amount||0)+'₫) của '+String(o.uid||'').slice(0,80),req,{kind:'membership'});
        return new Response(await r.text(),{status:r.status,headers:{...cors,'content-type':'application/json','cache-control':'no-store'}});
      }
      if ((p === '/api/membership/webhook' || p === '/api/webhooks/vietqr') && req.method === 'POST') {
        const expected = String(env.VIETQR_WEBHOOK_SECRET || env.MEMBERSHIP_WEBHOOK_SECRET || '').trim();
        const authorization = String(req.headers.get('authorization') || '');
        const apikey = authorization.match(/^Apikey\s+(.+)$/i);
        const supplied = String(req.headers.get('x-webhook-secret') || (apikey && apikey[1]) || '');
        const expectedBytes = _enc(expected), suppliedBytes = _enc(supplied);
        let diff = expectedBytes.length ^ suppliedBytes.length;
        for (let i = 0; i < Math.max(expectedBytes.length, suppliedBytes.length); i++) diff |= (expectedBytes[i] || 0) ^ (suppliedBytes[i] || 0);
        if (!expected || diff) return json({ error: 'Unauthorized' }, { status: 401, cors, headers: { 'cache-control': 'no-store' } });

        const declaredLength = Number(req.headers.get('content-length') || 0);
        if (declaredLength > 16384) return json({ error: 'Webhook payload quá lớn.' }, { status: 413, cors });
        const rawBody = await req.text();
        if (rawBody.length > 16384) return json({ error: 'Webhook payload quá lớn.' }, { status: 413, cors });
        let body;
        try { body = JSON.parse(rawBody); } catch (error) { return json({ error: 'Webhook JSON không hợp lệ.' }, { status: 400, cors }); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Webhook payload không hợp lệ.' }, { status: 400, cors });

        const type = String(body.transferType || body.direction || body.type || '').trim().toLowerCase();
        if (type === 'out' || type === 'outgoing') return json({ ok: true, ignored: true }, { cors });
        if (!['in', 'incoming'].includes(type)) {
          console.log(JSON.stringify({ membershipWebhookIgnored: true, reason: 'unknown-transfer-type', transferType: type.slice(0, 24) }));
          return json({ ok: true, ignored: true }, { cors, headers: { 'cache-control': 'no-store' } });
        }

        const tx = String(body.transaction_id || body.id || '').trim();
        const content = String(body.content || body.description || '').slice(0, 4096);
        const reference = String(body.referenceCode || '').slice(0, 256);
        const match = (reference + ' ' + content).match(/(?:^|[^A-Z0-9])(SSO[A-HJ-NP-Z2-9]{6})(?![A-Z0-9])/i);
        const amount = Number(body.transferAmount ?? body.amount);
        if (!tx || tx.length > 160 || !match || !Number.isSafeInteger(amount) || amount < 10000) {
          console.log(JSON.stringify({ membershipWebhookIgnored: true, hasId: !!tx, hasRef: !!reference,
            contentLength: content.length, amount: Number.isFinite(amount) ? amount : null, transferType: type }));
          return json({ ok: true, ignored: true }, { cors, headers: { 'cache-control': 'no-store' } });
        }
        if (!env.MEMBERSHIP_DO) return json({ error: 'Membership ledger chưa được cấu hình.' }, { status: 503, cors });
        const response = await memberStub('membership-ledger').fetch('https://ledger/settle', {
          method: 'POST', body: JSON.stringify({ id: match[1].toUpperCase(), txid: tx, amount }),
        });
        const raw = await response.text();
        let settled = {};
        try { settled = JSON.parse(raw); } catch (error) {}
        if (['underpaid', 'transaction already used', 'order not found'].includes(settled.error)) {
          console.log(JSON.stringify({ membershipWebhookIgnored: true, reason: settled.error, hasId: true }));
          return json({ ok: true, ignored: true }, { cors, headers: { 'cache-control': 'no-store' } });
        }
        return new Response(raw, { status: response.status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });
      }
      /* ---------- người dùng: đăng nhập (Supabase/Google) + bình luận ---------- */
      if (p === '/api/auth/firebase' && req.method === 'POST') return await authFirebase(req, env, cors);
      if (p === '/api/auth/supabase' && req.method === 'POST') return await authSupabase(req, env, cors);
      if (p === '/api/auth/google' && req.method === 'POST') return await authGoogle(req, env, cors);
      if (p === '/api/auth/me' && req.method === 'GET') return await authMe(req, env, cors);
      if (p === '/api/auth/config' && req.method === 'GET') return await authConfig(env, cors);
      let mc = p.match(/^\/api\/comments\/([^/]+)\/([^/]+)$/);
      if (mc && req.method === 'DELETE') {
        const r = await deleteComment(decodeURIComponent(mc[1]), mc[2], req, env, cors);
        if (r.ok) await edgePurgePrefix(org, '/api/comments/' + mc[1]);
        return r;
      }
      let mc2 = p.match(/^\/api\/comments\/([^/]+)$/);
      /* Danh sách bình luận (ai cũng đọc được) lưu 15 giây ở biên: chương hot
         có 200 bình luận mà mỗi lượt mở là một lượt đọc KV. Bình luận mới →
         purge ngay nên người đọc vẫn thấy bình luận của mình tức thì. */
      if (mc2 && req.method === 'GET') {
        return await edgeCached(req, cors, EDGE_TTL.comments,
          () => getComments(decodeURIComponent(mc2[1]), req, env, cors), commentsKeyOf);
      }
      if (mc2 && req.method === 'POST') {
        const r = await postComment(decodeURIComponent(mc2[1]), req, env, cors);
        if (r.ok) await edgePurgePrefix(org, '/api/comments/' + mc2[1]);
        return r;
      }

      /* mục lục nhẹ + đọc 1 chương (1.16.0): xem getBookChapterPublic.
         Đặt TRƯỚC route /api/book/<slug> vì regex đó nuốt cả hai đường này. */
      let mtoc = p.match(/^\/api\/book\/(.+)\/toc$/);
      if (mtoc && req.method === 'GET') {
        return await getBookChapterPublic(req, env, cors, decodeURIComponent(mtoc[1]), 0, true);
      }
      let mchp = p.match(/^\/api\/book\/(.+)\/chapter\/(\d+)$/);
      if (mchp && req.method === 'GET') {
        return await getBookChapterPublic(req, env, cors, decodeURIComponent(mchp[1]), parseInt(mchp[2], 10) || 0, false);
      }

      /* chương của bộ ĐANG KHÓA MẬT MÃ chỉ trả khi token hợp lệ (xem
         getBookPublic) — không cho rớt về file tĩnh /data/book/*.json. */
      let m = p.match(/^\/api\/book\/(.+)$/);
      if (m && req.method === 'GET') return await getBookPublic(req, env, cors);

      /* Sửa MỘT chương trong bộ: PUT /api/book/<slug>/chapter
         { index, chapter } | { index, remove:true } | { from, to }
         Lý do có đường riêng: bản cũ bấm “Lưu chương” là gửi lại NGUYÊN bộ
         (mọi chương, có bộ vài MB) + ghi lại registry nên phản hồi rất lâu.
         Đường này chỉ gửi 1 chương, Worker tự ghép vào bản cũ trên KV. */
      let mch = p.match(/^\/api\/book\/(.+)\/chapter$/);
      if (mch && (req.method === 'PUT' || req.method === 'POST')) {
        const r = await putChapter(req, env, decodeURIComponent(mch[1]), cors);
        if (r.ok) {
          await edgePurge(org + '/api/book/' + mch[1], org + '/api/registry');
          /* biết chương nào vừa đổi để xoá đúng mục cache (đổi thứ tự/xoá thì xoá cả chùm) */
          const info = await r.clone().json().catch(() => null);
          if (info && info.ok) {
            await purgeChapterCache(org, mch[1], (parseInt(info.index, 10) || 0) + 1, info.action === 'move' || info.action === 'delete');
          } else {
            await purgeChapterCache(org, mch[1], 0, true);
          }
        }
        return r;
      }

      /* nhập mật mã truyện bị khóa → token 6 giờ (stateless, ký HMAC).
         Rate limit theo IP+slug chống dò mật mã. */
      if (p === '/api/lock' && req.method === 'POST') return await postLock(req, env, cors);

      /* ảnh trong chương / ảnh bìa: admin upload (base64 đã nén trong trình
         duyệt), người đọc đọc qua URL cố định — cache 1 năm (id ngẫu nhiên
         là khoá "immutable", không có chuyện trùng id). */
      if (p === '/api/img' && req.method === 'POST') return await postImage(req, env, cors);
      let mi = p.match(/^\/api\/img\/([A-Za-z0-9-]{12,64})$/);
      if (mi && req.method === 'GET') return await getImage(req, env, cors, mi[1]);

      /* ---------- cần khoá quản trị ---------- */
      if (p === '/api/registry' && req.method === 'PUT') {
        const r = await putKV(req, env, 'registry', cors, 'cập nhật thư viện (registry)');
        /* registry mang trạng thái xuất bản (visibility/pubStatus/cờ lock) —
           đổi ở đây phải hết bản lưu NỘI DUNG ở biên, không chỉ registry/feed */
        if (r.ok) { await edgePurge(org + '/api/registry'); await edgePurgePrefix(org, '/api/book/'); }
        return r;
      }
      if (m && req.method === 'PUT') {
        const r = await putBook(req, env, decodeURIComponent(m[1]), cors);
        if (r.ok) {
          await edgePurge(org + '/api/book/' + m[1], org + '/api/registry');
          await purgeChapterCache(org, m[1], 0, true);
        }   /* m[1] còn nguyên mã hoá — đúng khoá cache lúc GET */
        return r;
      }
      if (m && req.method === 'DELETE') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        if (!env.CZ_KV) return noKV(cors);
        const slug = decodeURIComponent(m[1]);
        await env.CZ_KV.delete('book:' + slug);
        await dropOverflow(env, 'book:' + slug);
        await syncCountToRegistry(env, slug, null);       /* registry không còn treo số chương của bộ đã xoá */
        await logAct(env, 'xoá bộ ' + slug, req, { kind: 'bo', target: slug });
        await edgePurge(org + '/api/book/' + m[1], org + '/api/registry');
        await purgeChapterCache(org, m[1], 0, true);
        return json({ ok: true, deleted: slug }, { cors });
      }
      /* khóa / bỏ khóa / đổi mật mã truyện (card vẫn công khai, chương thì khóa) */
      if (p === '/api/lock/set' && req.method === 'POST') {
        return await setLock(req, env, cors, org);
      }
      if (p === '/api/admin/migrate-overflow' && req.method === 'POST') {
        /* từng GET book/img vẫn materialize đúng nên không cần purge cache biên */
        return await migrateOverflowRun(req, env, cors);
      }
      /* ---- CHUYỂN DỮ LIỆU NGƯỜI DÙNG RA KHỎI SUPABASE (05/12/2026) ------
         Ba bước tách rời, mỗi bước gọi được nhiều lượt và có dryRun. Chủ
         trang bấm nút trong /admin → tab Kiểm tra dữ liệu, không gõ lệnh.
         Lý do phải có: uid do Supabase cấp (UUID) KHÁC sub Google, nên đổi
         provider mà không chuyển là bình luận mất chủ, phiếu bầu lại được,
         tủ truyện trống. tests/t_uid_switch.mjs chứng minh sự khác nhau đó. */
      if (p === '/api/admin/uid-bulk-complete' && req.method === 'POST') {
        if (!authed(req, env)) return json({ ok:false, error:adminAuthError(env) }, { status:401, cors });
        const body = await req.json().catch(() => ({}));
        if (!env.CZ_KV || String(body.projectId || '') !== String(env.FIREBASE_PROJECT_ID || '')) {
          return json({ ok:false, error:'Project Firebase không khớp hoặc thiếu KV.' }, { status:409, cors });
        }
        const users = Math.max(0, Math.floor(Number(body.users) || 0));
        if (!users || !body.authImported) return json({ ok:false, error:'Thiếu xác nhận nhập Firebase Auth.' }, { status:400, cors });
        const at = new Date().toISOString();
        const prev = await env.CZ_KV.get('sbmirror', { type:'json' }).catch(() => null) || {};
        await env.CZ_KV.put('sbmirror', JSON.stringify(Object.assign(prev, {
          bulkFirebaseComplete:true, bulkFirebaseProjectId:String(body.projectId), bulkFirebaseAt:at,
          bulkFirebaseUsers:users, bulkFirebaseFollows:Math.max(0, Number(body.follows) || 0),
          bulkFirebaseProgress:Math.max(0, Number(body.progress) || 0),
          personalFinished:true, personalDone:users, personalTotal:users,
          ownersAt:at, ownersComment:0, spaces:true, spacesFinished:true, spacesDone:users, spacesTotal:users,
        })));
        return json({ ok:true, completedAt:at, users }, { cors, headers:{ 'cache-control':'no-store' } });
      }
      if (p === '/api/admin/uidmap' && req.method === 'POST') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        const b = await req.json().catch(() => ({}));
        try {
          const targetProvider = env.FIREBASE_PROJECT_ID ? 'firebase' : 'google';
          const previousMap = targetProvider === 'firebase' ? await readUidMap(env) : null;
          const r = await buildUidMap(env, { dryRun: !!(b && b.dryRun), perPage: 200, targetProvider, prev: previousMap });
          await logAct(env, 'dựng bảng ánh xạ uid: ' + r.mapped + '/' + r.total + ' người'
            + (r.missing.length ? ', ' + r.missing.length + ' người chưa ánh xạ' : ' · sẵn sàng'), req, { kind: 'he-thong' });
          return json(r, { cors, headers: { 'cache-control': 'no-store' } });
        } catch (e) { return json({ ok: false, error: e.message }, { status: 409, cors }); }
      }
      if (p === '/api/admin/uidmap' && req.method === 'GET') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        return json({ ok: true, status: await migrationStatus(env), deps: await supabaseDeps(env), map: await readUidMap(env) }, { cors, headers: { 'cache-control': 'no-store' } });
      }
      if (p === '/api/admin/uid-migrate' && req.method === 'POST') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        const b = await req.json().catch(() => ({}));
        try {
          const r = await migratePersonal(env, { dryRun: !!(b && b.dryRun), limit: Number(b && b.limit) || 40, force: !!(b && b.force) });
          if (r.ok && !r.dryRun) {
            await logAct(env, 'chép tủ truyện + tiến độ: ' + r.written + ' người mới, ' + r.merged + ' gộp'
              + (r.upcoming ? ' · còn ' + r.upcoming : ' · xong'), req, { kind: 'he-thong' });
          }
          return json(r, { cors: cors, status: r.ok ? 200 : 409, headers: { 'cache-control': 'no-store' } });
        } catch (e) { return json({ ok: false, error: e.message }, { status: 409, cors }); }
      }
      if (p === '/api/admin/uid-rewrite' && req.method === 'POST') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        const b = await req.json().catch(() => ({}));
        try {
          const r = await rewriteOwners(env, { dryRun: !!(b && b.dryRun), only: String((b && b.only) || ''), force: !!(b && b.force) });
          /* đổi chủ phiếu/đánh giá ⇒ số trên trang chủ phải tính lại */
          if (r.ok && !r.dryRun && (r.voters || r.rates)) {
            await edgePurge(org + '/api/stats');
            await edgePurge(org + '/api/registry');
          }
          if (r.ok && !r.dryRun) {
            await logAct(env, 'đổi chủ dữ liệu cũ: ' + r.comments + ' bình luận, ' + r.rates + ' điểm, ' + r.voters + ' phiếu', req, { kind: 'he-thong' });
          }
          return json(r, { cors: cors, status: r.ok ? 200 : 409, headers: { 'cache-control': 'no-store' } });
        } catch (e) { return json({ ok: false, error: e.message }, { status: 409, cors }); }
      }
      /* "còn phải làm gì" — nút Lưu provider và nút Chạy tất cả cùng dùng */
      if (p === '/api/admin/uid-remain' && req.method === 'GET') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        try {
          const r = await remainWork(env);
          return json(r, { cors: cors, status: r.ok ? 200 : 409, headers: { 'cache-control': 'no-store' } });
        } catch (e) { return json({ ok: false, error: e.message }, { status: 409, cors }); }
      }
      if (p === '/api/admin/uid-undo' && req.method === 'POST') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        const b = await req.json().catch(() => ({}));
        try {
          const r = await undoOwnerRewrite(env, { dryRun: !!(b && b.dryRun) });
          if (r.ok && !r.dryRun) {
            await edgePurge(org + '/api/stats');
            await logAct(env, 'LÙI đổi chủ bình luận: ' + r.undone + ' câu'
              + ((r.failed || []).length ? ', ' + r.failed.length + ' lỗi' : ''), req, { kind: 'he-thong' });
          }
          return json(r, { cors: cors, status: r.ok ? 200 : 409, headers: { 'cache-control': 'no-store' } });
        } catch (e) { return json({ ok: false, error: e.message }, { status: 409, cors }); }
      }
      if (p === '/api/admin/uid-spaces' && req.method === 'POST') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        const b = await req.json().catch(() => ({}));
        try {
          const r = await migrateSpaces(env, { dryRun: !!(b && b.dryRun), limit: Number(b && b.limit) || 40, force: !!(b && b.force) });
          if (r.ok && !r.dryRun) {
            await logAct(env, 'chuyển hồ sơ thành viên: ' + r.moved + ' người'
              + (r.empty ? ', ' + r.empty + ' chưa có hồ sơ' : '')
              + (r.failed.length ? ', ' + r.failed.length + ' lỗi' : '') + (r.done ? ' · xong' : ' · còn'), req, { kind: 'he-thong' });
          }
          return json(r, { cors: cors, status: r.ok ? 200 : 409, headers: { 'cache-control': 'no-store' } });
        } catch (e) { return json({ ok: false, error: e.message }, { status: 409, cors }); }
      }
      if (p === '/api/admin/mirror-images' && req.method === 'POST') {
        /* sao lưu ảnh NGOÀI về kho của mình (1.17.0). Đổi link bìa trong
           registry nên phải purge cache biên của registry. */
        return await mirrorImagesRun(req, env, cors, org);
      }
      if (p === '/api/recount' && req.method === 'POST') {
        const r = await recount(req, env, cors);
        if (r.ok) await edgePurge(org + '/api/registry', org + '/api/stats');
        return r;
      }
      /* POST /api/admin/heal-updated — chữa NGAY ngày cập nhật của mọi bộ
         (không đợi cron chạy vòng). Xem healStaleUpdated: so `updated` với mốc
         lưu gần nhất của bản lưu chương, ngày chỉ tiến. */
      if (p === '/api/admin/heal-updated' && req.method === 'POST') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        if (!env.CZ_KV) return noKV(cors);
        const out = await healStaleUpdated(env, { all: true });
        if (out && out.fixed) await edgePurge(org + '/api/registry');
        return json(out || { ok: false }, { cors, headers: { 'cache-control': 'no-store' } });
      }
      if (p === '/api/admin/comments' && req.method === 'GET') return await adminComments(req, env, cors);
      if (p === '/api/admin/log' && req.method === 'GET') return await adminLog(req, env, cors);
      if (p === '/api/admin/lockfail' && req.method === 'GET') return await adminLockFail(req, env, cors);
      if (p === '/api/admin/stats' && req.method === 'GET') return await adminStats(req, env, cors);
      if (p === '/api/admin/reports' && req.method === 'GET') return await adminReports(req, env, cors);
      if (p === '/api/admin/reports' && req.method === 'PATCH') return await patchReport(req, env, cors);
      if (p === '/api/admin/voters' && req.method === 'GET') return await adminVoters(req, env, cors);
      if (p === '/api/admin/kv' && req.method === 'GET') return await kvAudit(req, env, cors);
      if (p === '/api/admin/do-health' && req.method === 'GET') return await adminDoHealth(req, env, cors);
      if (p === '/api/admin/import-to-do' && req.method === 'POST') return await adminImportToDo(req, env, cors);
      if (p === '/api/admin/vote-remove' && req.method === 'POST') {
        const r = await adminVoteRemove(req, env, cors);
        if (r.ok) await edgePurge(org + '/api/stats');
        return r;
      }
      if (p === '/api/admin/votes/reset' && req.method === 'POST') {
        const r = await adminVotesReset(req, env, cors);
        if (r.ok) await edgePurge(org + '/api/stats');
        return r;
      }
      if (p === '/api/seed' && req.method === 'POST') {
        const r = await seed(req, env, cors);
        if (r.ok) {
          await edgePurge(org + '/api/registry', org + '/api/stats');
          await edgePurgePrefix(org, '/api/book/');
        }
        return r;
      }
      if (p === '/api/sync' && req.method === 'POST') {
        const r = await syncBlogger(req, env, cors);
        if (r.ok) { await edgePurge(org + '/api/registry', org + '/api/stats'); }
        return r;
      }
      if (p === '/api/import' && req.method === 'POST') return await importPost(req, env, cors);
      if (p === '/api/stats/seed' && req.method === 'POST') {
        const r = await seedStats(req, env, cors);
        if (r.ok) await edgePurge(org + '/api/stats');
        return r;
      }
      if (p === '/api/stats/import-firebase' && req.method === 'POST') {
        const r = await importFirebaseStats(req, env, cors);
        if (r.ok) await edgePurge(org + '/api/stats');
        return r;
      }
      if (p === '/api/stats/refresh' && req.method === 'POST') {
        if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
        if (!env.CZ_KV) return noKV(cors);
        const flushed = await flushStats(env);
        await env.CZ_KV.delete('stats_cache');      /* khoá cache của bản cũ (nếu còn) */
        await edgePurge(org + '/api/stats');        /* và bản lưu ở biên của bản mới */
        return json({ ok: true, cleared: 'stats_cache', flushed }, { cors });
      }
      return json({ ok: false, error: 'không có endpoint này', path: p }, { status: 404, cors });
    } catch (e) {
      return json({ ok: false, error: String((e && e.message) || e), version: VERSION }, { status: 500, cors });
    }
  },
  /* Cron Trigger (10 phút/lần, cấu hình trong wrangler.toml) rút dần hàng đợi
     thông báo đẩy — mỗi invocation gửi tối đa 45 tin (free giới hạn 50 subrequest) */
  async scheduled(event, env, ctx) {
    env = meteredEnv(env);
    /* 1) chương hẹn giờ tới mốc → cập nhật lại số chương trong registry + báo
          đẩy “chương mới” cho người theo dõi
       2) rút hàng đợi thông báo đẩy (tối đa 45 tin mỗi lần) */
    /* 02/12/2026 · MỘT LƯỢT ĐỌC `registry` CHO CẢ CRON.
       Bản cũ: publishDueChapters đọc registry, rồi healStaleUpdated đọc LẦN
       NỮA ⇒ 144 lượt cron/ngày tốn 288 lượt đọc KV chỉ để lấy cùng một tài
       liệu. Nay đọc một lần ở đây (chỉ khi cron thật sự có việc) rồi truyền
       xuống; đọc hụt thì mỗi hàm tự đọc lại như cũ, hành vi không đổi. */
    ctx.waitUntil((async () => {
      let reg = null;
      try { reg = await env.CZ_KV.get('registry', { type: 'json' }); } catch (e) { reg = null; }
      await publishDueChapters(env, reg);
      await healStaleUpdated(env, { reg });
      await drainPushQueue(env);
      /* 1.29.0 — DỌN DỮ LIỆU CŨ TRONG DO, 10 phút một lần (đúng nhịp cron).
         Vì sao không dọn mỗi request: quét bảng ở mỗi lượt xem là tự bắn vào
         chân. Vì sao KHÔNG hẹn alarm trong DO: object thức = GB-s; cron của
         Worker đã có sẵn nhịp, dùng nó là đủ và DO vẫn ngủ được. */
      const hubCron = soLieuHub(env);
      if (hubCron) await hubJson(hubCron, '/view', { method: 'POST', body: { slug: '', sweep: 1 } });
    })().catch(() => {}));
  },
};

export default {
  /* Lớp bảo hiểm CORS — xem ghi chú ở `handler` phía trên. */
  async fetch(req, env, ctx) {
    let res;
    try {
      res = await handler.fetch(req, env, ctx);
    } catch (e) {
      /* Lỗi lọt ra NGOÀI try/catch của handler (URL hỏng, adminThrottle chết…)
         thì Cloudflare trả trang lỗi 1101 không kèm CORS — trình duyệt chỉ báo
         "Failed to fetch", admin lại đoán sai là chưa deploy. Trả JSON 500 có
         header CORS + lý do thật để trang quản trị in đúng bệnh. */
      res = json({ ok: false, error: 'Worker lỗi nội bộ: ' + String((e && e.message) || e), version: VERSION },
        { status: 500, cors: corsHeaders(req, env) });
    }
    return ensureCors(res, req, env);
  },
  scheduled: (event, env, ctx) => handler.scheduled(event, env, ctx),
};

/* Đắp header CORS lên response nếu handler nào đó quên gửi. Response đã có
   `access-control-allow-origin` (kể cả bản đắp theo origin từ cache biên) thì
   giữ nguyên — không ghi đè origin đã được chọn đúng ở lớp trong. */
function ensureCors(res, req, env) {
  if (!res || !res.headers) return res;
  if (res.headers.get('access-control-allow-origin')) return res;
  try {
    const cors = corsHeaders(req, env);
    const h = new Headers(res.headers);
    Object.keys(cors).forEach((k) => { if (!h.has(k)) h.set(k, cors[k]); });
    return new Response(res.body, { status: res.status, statusText: res.statusText || undefined, headers: h });
  } catch (e) { return res; }
}

/* ==================== lấy 1 bài viết Blogger thành chương ====================
   POST /api/import  { slug, url? }
   · Không truyền url: tự tìm bài mới nhất có tiêu đề khớp tên truyện.
   · Có url: lấy thẳng bài đó.
   Nội dung được làm sạch (bỏ script/quảng cáo/bình luận) rồi ghép vào cuối bộ
   và ghi lại registry — người đọc thấy ngay, không cần build.                 */
async function importPost(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  const body = await req.json().catch(() => ({}));
  const slug = String(body.slug || '').trim();
  if (!slug) return json({ ok: false, error: 'thiếu slug' }, { status: 400, cors });
  if (!env.CZ_KV) return noKV(cors);

  const blog = (env.BLOG || 'https://chuseoz.blogspot.com').replace(/\/+$/, '');
  const reg = (await env.CZ_KV.get('registry', { type: 'json' })) || { lib: [] };
  const nov = (reg.lib || []).find((n) => n.slug === slug);
  let url = String(body.url || '').trim();
  let title = '', raw = '';

  if (url) {
    if (!/^https?:\/\/([a-z0-9-]+\.)*blogspot\.com\//i.test(url)) {
      return json({ ok: false, error: 'chỉ nhận link blogspot.com' }, { status: 400, cors });
    }
    const r = await fetch(url, { headers: { 'user-agent': 'chuseoz-cms/' + VERSION } });
    if (!r.ok) return json({ ok: false, error: 'không tải được bài: HTTP ' + r.status }, { status: 502, cors });
    const t = await r.text();
    const tm = t.match(/<title>([^<]+)<\/title>/i);
    title = (tm ? tm[1] : '').replace(/\s*[|·—-]\s*chuseoz.*$/i, '').trim();
    raw = postBody(t);
  } else {
    const want = normTitle((nov && nov.title) || slug);
    const feed = await (await fetch(blog + '/feeds/posts/default?alt=json&max-results=60')).json();
    const ents = (feed && feed.feed && feed.feed.entry) || [];
    let hit = ents.find((e) => normTitle(e.title.$t) === want)
           || ents.find((e) => normTitle(e.title.$t).indexOf(want) >= 0 || want.indexOf(normTitle(e.title.$t)) >= 0);
    if (!hit) {
      return json({ ok: false, error: 'Không thấy bài nào khớp “' + ((nov && nov.title) || slug) + '”. Dán thẳng link bài viết vào ô bên dưới rồi bấm lại.' }, { status: 404, cors });
    }
    title = hit.title.$t;
    const alt = (hit.link || []).find((l) => l.rel === 'alternate');
    url = alt ? alt.href : '';
    raw = (hit.content && hit.content.$t) || '';
  }

  const html = cleanPost(raw);
  /* bài chỉ có HÌNH (truyện tranh/webtoon) vẫn là chương hợp lệ:
     trước đây yêu cầu ≥40 chữ nên bài toàn ảnh bị từ chối “không có nội dung” */
  const tooShort = chapterTextOf(html).length < 40;
  if (!html || (tooShort && !chapterHasMedia(html))) {
    return json({ ok: false, error: 'bài này không có nội dung đọc được', url }, { status: 422, cors });
  }

  /* 1.16.1: bộ có trên KV mà KHÔNG đọc được (mất biến overflow) thì DỪNG,
     không dựng bộ mới 1 chương rồi ghi đè — đúng thứ đã suýt mất 63 bộ. */
  const prev = await readBookChecked(env, slug);
  if (prev.status === 'unreadable') return overflowFailResponse(cors, slug, prev);
  const book = prev.book || { title: (nov && nov.title) || slug, slug, chapters: [] };
  book.chapters = book.chapters || [];
  /* đặt tên chương theo parser dùng chung (src/shared/chapters.js):
     · tiêu đề đã có số (“Chương 5”, “Chap 3”, “Chương 0”) → giữ nguyên
     · “Chương kết” / “Chương cuối” (từ “chương” không số, group 'chap') → giữ nguyên, KHÔNG ép thành “Chương N: …”
     · lời mở đầu / giới thiệu nhân vật / thông báo → giữ nguyên, KHÔNG ép thành “Chương N”
     · ngoại truyện / phụ chương (và số của nó) → giữ nguyên
     · còn lại → “Chương <số chính kế tiếp>: <tiêu đề>” (mở đầu không đếm là Chương 1) */
  const info = parseChapterTitle(title);
  const chapTitle = (info.has || info.kind !== 'main' || info.group === 'chap')
    ? (title || info.name || title)
    : ('Chương ' + nextMainChapterNo(book.chapters) + (title ? ': ' + title : ''));
  const key = (req.headers.get('x-import-mode') || 'append').toLowerCase();   /* append | replace-last */
  if (key === 'replace-last' && book.chapters.length) book.chapters[book.chapters.length - 1] = { t: chapTitle, html };
  else book.chapters.push({ t: chapTitle, html });
  await persistBook(env, slug, book);

  if (nov) {
    nov.updated = vnDay();
    if (nov.status === 'Sắp ra mắt') nov.status = 'Đang cập nhật';
    await applyRealCounts(env, reg);            /* số chương + nhãn lấy theo chương thật */
    reg.rev = new Date().toISOString().slice(0, 16).replace('T', ' ');
    reg.source = { synced: new Date().toISOString(), note: 'nhập từ bài viết Blogger qua trang quản trị' };
    await env.CZ_KV.put('registry', registryJSON(reg), { metadata: { saved: new Date().toISOString(), rev: reg.rev } });
  }
  await logAct(env, 'nhập chương từ Blogger: ' + slug + ' → ' + chapTitle, req, { kind: 'chuong', target: slug });
  const iorg = new URL(req.url).origin;
  await edgePurge(iorg + '/api/book/' + encodeURIComponent(slug), iorg + '/api/registry');
  await purgeChapterCache(iorg, encodeURIComponent(slug), 0, true);
  await enqueuePush(env, slug, book.chapters.length, chapTitle);   /* nhập từ Blogger cũng là chương mới */
  return json({ ok: true, added: chapTitle, chapters: book.chapters.length, url, title }, { cors });
}

function postBody(t) {
  let m = t.match(/<div[^>]+class="[^"]*post-body[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<div[^>]+class="[^"]*(post-footer|comments)/i);
  if (m) return m[1];
  m = t.match(/<div[^>]+class="[^"]*post-body[^"]*"[^>]*>([\s\S]*)/i);
  return m ? m[1].split(/<div[^>]+class="[^"]*(post-footer|comments|blog-pager)/i)[0] : t;
}

/* biến HTML bài viết thành HTML chương: chỉ giữ chữ, ảnh, in đậm/nghiêng, link */
function cleanPost(raw) {
  let h = String(raw || '');
  h = h.replace(/<script[\s\S]*?<\/script>/gi, '')
       .replace(/<style[\s\S]*?<\/style>/gi, '')
       .replace(/<ins[\s\S]*?<\/ins>/gi, '')
       .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
       .replace(/<form[\s\S]*?<\/form>/gi, '')
       .replace(/<div[^>]+class="[^"]*(share|comment|reaction|related|adsbygoogle|post-footer|blog-pager)[^"]*"[^>]*>[\s\S]*?<\/div>/gi, '');
  const keep = [];   /* giữ ảnh đúng thứ tự */
  h = h.replace(/<img[^>]+src="([^"]+)"[^>]*>/gi, (mm, src) => {
    keep.push(safeImageSrc(src));
    return '\u0000IMG' + (keep.length - 1) + '\u0000';
  });
  /* Bỏ MỌI thuộc tính ngoài href http(s) của thẻ <a>: chặn onclick/onerror và cả
     href="javascript:..." lọt từ bài Blogger vào thẳng trang đọc.
       · thẻ chữ (b/strong/i/em/u/p): gỡ hết thuộc tính
       · thẻ <a>: chỉ dựng lại khi href là http(s); còn lại bỏ thẻ, giữ chữ */
  h = h.replace(/<(b|strong|i|em|u|p)\b[^>]*>/gi, '<$1>')
       .replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, (m, inner) => {
         const href = (m.match(/href="(https?:\/\/[^"]+)"/i) || [])[1];
         return href ? '<a href="' + href + '" rel="noopener nofollow" target="_blank">' + inner + '</a>' : inner;
       })
       .replace(/<\/(?!p>|b>|strong>|i>|em>|u>|a>)[a-z0-9]+>/gi, '')
       .replace(/<(?!\/?p[ >]|\/?b[ >]|\/?strong[ >]|\/?i[ >]|\/?em[ >]|\/?u[ >]|\/?a[ >])[a-z0-9]+[^>]*>/gi, '');
  const out = [];
  h.split(/<\/p>|<br\s*\/?>|\n{2,}/i).forEach((chunk) => {
    let c = chunk.replace(/<\/?p[^>]*>/gi, '').trim();
    const imgs = [];
    c = c.replace(/\u0000IMG(\d+)\u0000/g, (mm, i) => { imgs.push(keep[+i]); return ''; });
    const txt = c.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
    if (txt) out.push('<p>' + c.replace(/\s+/g, ' ').trim() + '</p>');
    imgs.forEach((src) => { if (src) out.push('<p><img src="' + src.replace(/"/g, '') + '" alt="" loading="lazy"></p>'); });
  });
  return out.join('\n');
}

/* Ảnh từ Blogger là dữ liệu không tin cậy: chỉ giữ URL http(s), bỏ userinfo
   và control/quote để không thể biến thành javascript:/data: hoặc phá thuộc tính. */
function safeImageSrc(src) {
  const s = String(src || '').trim().slice(0, 1200);
  if (!/^https?:\/\//i.test(s) || /[\u0000-\u001f\u007f"'<>]/.test(s)) return '';
  try {
    const u = new URL(s);
    if (u.username || u.password) return '';
    return u.href;
  } catch (e) { return ''; }
}

function normTitle(t) {
  return String(t || '').toLowerCase().replace(/[^a-z0-9à-ỹ]+/gi, '');
}

/* ============================================================================
   THÔNG BÁO ĐẨY "RA CHƯƠNG MỚI" (Web Push + VAPID)
   ----------------------------------------------------------------------------
   Luồng: bấm "Theo dõi" → web hỏi bật thông báo → PushManager.subscribe →
   POST /api/push-sub lưu key `push:<hash>` (1 ghi/thiết bị, hiếm khi xảy ra).
   Admin lưu chương mới (PUT book / import) → ghi job vào key `pushq` (chỉ ghi
   khi đang có subscriber). Cron 10 phút/lần drain tối đa 45 tin/invocation
   (free giới hạn 50 subrequest). Push trả 404/410 → xoá subscription.
   Mã hoá aes128gcm (RFC 8291) + ký VAPID ES256 tự làm bằng WebCrypto, không
   thêm thư viện.
   ============================================================================ */
const PUSH_BATCH = 45;          /* số tin tối đa mỗi invocation cron */
const PUSH_TTL = 7 * 86400;     /* push service giữ tin 7 ngày nếu máy offline */
function pushKey(endpoint) {
  const tail = String(endpoint || '').replace(/[^a-zA-Z0-9]/g, '').slice(-10);
  return 'push:' + hash(String(endpoint || '')) + ':' + tail;
}
function b64uToBytes(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64u(b) {
  let s = '';
  const v = new Uint8Array(b);
  for (let i = 0; i < v.length; i++) s += String.fromCharCode(v[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function hmacSha256(keyBytes, dataBytes) {
  const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, dataBytes));
}
/* HKDF-Expand 1 vòng (đủ vì chỉ cần ≤ 32 bytes): T = HMAC(PRK, info || 0x01) */
async function hkdfExpand(prk, infoStr, len) {
  const info = new TextEncoder().encode(infoStr);
  const data = new Uint8Array(info.length + 1);
  data.set(info, 0);
  data[info.length] = 1;
  return (await hmacSha256(prk, data)).slice(0, len);
}
/* JWT VAPID (ES256): ký bằng private key, sub là domain web */
async function vapidToken(env, aud) {
  const pub = b64uToBytes(env.VAPID_PUBLIC || '');
  const prv = b64uToBytes(env.VAPID_PRIVATE || '');
  if (pub.length !== 65 || prv.length !== 32) throw new Error('VAPID key sai định dạng');
  const jwk = {
    kty: 'EC', crv: 'P-256',
    x: bytesToB64u(pub.slice(1, 33)), y: bytesToB64u(pub.slice(33, 65)), d: bytesToB64u(prv),
  };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = bytesToB64u(new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const pay = bytesToB64u(new TextEncoder().encode(JSON.stringify({
    aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: String(env.SITE_BASE || 'https://ssochuz.pages.dev').replace(/\/+$/, '') || 'https://ssochuz.pages.dev',
  })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(head + '.' + pay));
  return head + '.' + pay + '.' + bytesToB64u(sig);
}
/* mã hoá payload theo RFC 8291 (aes128gcm, 1 record duy nhất) */
async function encryptPush(sub, payloadBytes) {
  const cliPub = b64uToBytes(sub.keys.p256dh);
  const auth = b64uToBytes(sub.keys.auth);
  if (cliPub.length !== 65 || auth.length !== 16) throw new Error('subscription keys sai');
  // ECDH always generates a key pair; Workers types also include symmetric keys.
  const srv = /** @type {CryptoKeyPair} */ (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']));
  const srvPubRaw = new Uint8Array(/** @type {ArrayBuffer} */ (await crypto.subtle.exportKey('raw', srv.publicKey)));
  const cliKey = await crypto.subtle.importKey('raw', cliPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  // Web Crypto uses `public`, not `$public` from the generated Workers typings.
  const algorithm = { name: 'ECDH', public: cliKey };
  const shared = new Uint8Array(await crypto.subtle.deriveBits(algorithm, srv.privateKey, 256));
  const prk = await hmacSha256(auth, shared);   /* HKDF-Extract(salt=auth, ikm=shared) */
  const cek = await hkdfExpand(prk, 'Content-Encoding: aes128gcm\0', 16);
  const nonce = await hkdfExpand(prk, 'Content-Encoding: nonce\0', 12);
  /* plaintext || 0x02 (delimiter, không pad thêm vì tin ngắn) */
  const pt = new Uint8Array(payloadBytes.length + 1);
  pt.set(payloadBytes, 0);
  pt[payloadBytes.length] = 2;
  const cekKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, cekKey, pt));
  const out = new Uint8Array(16 + 4 + 1 + 65 + ct.length);
  crypto.getRandomValues(out.subarray(0, 16));  /* salt */
  new DataView(out.buffer).setUint32(16, 4096); /* record size */
  out[20] = 65;
  out.set(srvPubRaw, 21);
  out.set(ct, 86);
  return out;
}
/* gửi 1 tin: trả {ok, dead} — dead=true khi sub đã chết (404/410) cần xoá */
async function sendPush(env, sub, payload) {
  const aud = new URL(sub.endpoint).origin;
  const jwt = await vapidToken(env, aud);
  const body = await encryptPush(sub, new TextEncoder().encode(JSON.stringify(payload)));
  const r = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'content-encoding': 'aes128gcm',
      ttl: String(PUSH_TTL),
      authorization: 'vapid t=' + jwt + ', k=' + String(env.VAPID_PUBLIC || '').trim(),
    },
    body,
  });
  if (r.status === 404 || r.status === 410) return { ok: false, dead: true };
  return { ok: r.ok, dead: false, status: r.status };
}
/* POST /api/push-sub {endpoint, keys:{p256dh, auth}} — đăng ký;
   {endpoint, remove:true} — huỷ. Mở cho mọi người đọc (không cần khoá admin). */
async function pushSub(req, env, cors) {
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const endpoint = String(body.endpoint || '').trim().slice(0, 500);
  if (!/^https:\/\//.test(endpoint)) return json({ ok: false, error: 'thiếu endpoint push hợp lệ' }, { status: 400, cors });
  const key = pushKey(endpoint);
  /* người đăng ký mới ⇒ quên cờ “không có người nhận” để cron đi LIST lại ngay
     (xem drainPushQueue) */
  if (!body.remove) _noSubsAt = 0;
  if (body.remove) {
    await env.CZ_KV.delete(key);
    return json({ ok: true, removed: true }, { cors });
  }
  // Old clients cannot reactivate a legacy broadcast subscription.
  const topics = body.scopeVersion === 2 ? pushTopics(body.topics) : null;
  if (!topics) return json({ ok: false, error: 'Cần cập nhật web để đăng ký theo truyện' }, { status: 400, cors });
  let ownerId = '';
  if (body.account === true) {
    const auth = await userFromReq(req, env);
    /* Nhận CẢ HAI nguồn: `session` (token Worker tự ký — đường chính, sống 30
       ngày) và `supabase` (access token Supabase). Bản cũ chỉ nhận `supabase`
       ⇒ khi bỏ Supabase (chủ trang chuyển sang Google trực tiếp) thì bật thông
       báo đẩy theo tài khoản sẽ hỏng mà không ai thấy ngay.
       ⚠ SỬA 05/12/2026: câu cũ ở đây nói "uid ở hai đường là CÙNG một giá trị
       (sub của Google)" — SAI. Đường Supabase trả UUID nội bộ. Vì vậy đăng ký
       cũ mang UUID sẽ không khớp sau khi đổi provider; bước 3 của
       worker/uid-migrate.js chép lại `ownerId` cho đúng. */
    if (!auth.user || !auth.user.uid || (auth.source !== 'session' && auth.source !== 'supabase')) {
      return json({ ok: false, error: 'Cần đăng nhập để bật thông báo theo tài khoản' }, { status: 401, cors });
    }
    ownerId = auth.user.uid;
  }
  const keys = body.keys || {};
  let p, a;
  try { p = b64uToBytes(keys.p256dh); a = b64uToBytes(keys.auth); }
  catch (e) { return json({ ok: false, error: 'khoá push sai định dạng' }, { status: 400, cors }); }
  if (p.length !== 65 || a.length !== 16) return json({ ok: false, error: 'khoá push sai độ dài' }, { status: 400, cors });
  // Page navigation may re-sync the same device: don't spend a KV write or
  // the per-IP write quota unless the scope/keys actually changed.
  const previous = await env.CZ_KV.get(key, { type: 'json' });
  if (previous && previous.scopeVersion === 2 && previous.ownerId === ownerId &&
      JSON.stringify(previous.topics) === JSON.stringify(topics) &&
      previous.keys?.p256dh === String(keys.p256dh) && previous.keys?.auth === String(keys.auth)) {
    return json({ ok: true, unchanged: true }, { cors });
  }
  /* chống spam ghi KV: mỗi IP 30 lần/giờ */
  if (!await rateLimit(env, 'rl:push:' + hash(clientIp(req) || 'x'), 30, 3600)) {
    return json({ ok: false, error: 'thao tác hơi nhanh, thử lại sau ít phút' }, { status: 429, cors });
  }
  await env.CZ_KV.put(key, JSON.stringify({
    endpoint, keys: { p256dh: String(keys.p256dh), auth: String(keys.auth) },
    scopeVersion: 2, topics, ownerId,
    ua: String(req.headers.get('user-agent') || '').slice(0, 120), at: new Date().toISOString(),
  }));
  return json({ ok: true, hash: key.slice('push:'.length) }, { cors });
}
/* đọc toàn bộ subscription còn sống (tối đa 1000 — đủ cho quy mô web này) */
async function listPushSubs(env) {
  const out = [];
  let cursor;
  do {
    const l = await env.CZ_KV.list({ prefix: 'push:', limit: 1000, cursor });
    for (const k of l.keys) {
      try {
        const s = await env.CZ_KV.get(k.name, { type: 'json' });
        if (s && s.endpoint && s.keys) out.push({ key: k.name, sub: s });
      } catch (e) {}
    }
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  return out;
}
/* admin vừa lưu chương mới → ghi job vào hàng đợi (chỉ khi đang có subscriber) */
async function enqueuePush(env, slug, ch, chapTitle) {
  if (!env.CZ_KV) return { queued: false };
  try {
    const reg = await env.CZ_KV.get('registry', { type: 'json' });
    const nov = reg && reg.lib ? reg.lib.find((n) => n.slug === slug) : null;
    /* 09/12/2026 — BỎ `list({prefix:'push:'})` ở đây. Việc cần biết là “có ai
       đăng ký nhận thông báo chưa”, mà hỏi bằng LIST là trả giá 1/1000 hạn mức
       LIST của CẢ NGÀY cho mỗi lần lưu chương. Ngược lại, job nằm trong `pushq`
       khi chưa có người nhận cũng không tốn gì: cron thấy danh sách rỗng thì
       dọn sạch hàng đợi (drainPushQueue đã làm việc này từ trước) — đúng chỗ
       nên trả giá, vì cron chỉ chạy 144 lượt/ngày và chỉ khi CÓ job trong hàng
       đợi mới đi LIST. */
    const base = String(env.SITE_BASE || 'https://ssochuz.pages.dev').replace(/\/+$/, '') || 'https://ssochuz.pages.dev';
    const q = (await env.CZ_KV.get('pushq', { type: 'json' })) || [];
    /* gộp job trùng (lưu 2 lần liên tiếp cùng chương thì chỉ báo 1 lần) */
    if (!q.some((j) => j && j.slug === slug && j.ch === ch)) {
      q.push({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        slug, ch: ch || 0, chapTitle: String(chapTitle || '').slice(0, 140),
        title: (nov && nov.title) || slug,
        url: base + '/truyen/' + slug + '/chuong-' + ch + '/',
        at: new Date().toISOString(), sent: {},
      });
      if (q.length > 50) q.splice(0, q.length - 50);   /* hàng đợi không phình vô hạn */
      await env.CZ_KV.put('pushq', JSON.stringify(q));
    }
    return { queued: true };
  } catch (e) { return { queued: false, reason: String((e && e.message) || e) }; }
}
/* tách tên riêng của chương ("Chương 5: Cuốn Vở" → "Cuốn Vở") để ráp câu báo */
function pushChapName(chapTitle) {
  const m = /^(?:chương|chuong|chap|chapter)\s*\d+\s*[:.\-–—]?\s*(.*)$/i.exec(String(chapTitle || '').trim());
  return m ? m[1].trim() : String(chapTitle || '').trim();
}
/* ============================================================================
   CRON · CHƯƠNG HẸN GIỜ TỚI MỐC → LÊN SÓNG
   ----------------------------------------------------------------------------
   Nội dung chương hẹn giờ nằm sẵn trong book JSON; trang đọc tự lọc theo giờ
   (getBookPublic) nên chương hiện ra đúng lúc. Việc của Cron là hai thứ mà
   chỉ nó làm được khi không ai mở trang quản trị:
     · sửa lại số chương trong registry (thẻ truyện ngoài web hiện “N chương”)
     · báo đẩy “chương mới” ĐÚNG lúc lên sóng (chứ không phải lúc bấm hẹn giờ)
   Chỉ đụng tới những bộ có ghi chú hẹn giờ trong registry nên rất nhẹ. */
async function publishDueChapters(env, regIn) {
  const stat = { books: 0, published: 0, pushed: 0 };
  if (!env.CZ_KV) return stat;
  let reg = regIn || null;
  if (!reg) { try { reg = await env.CZ_KV.get('registry', { type: 'json' }); } catch (e) { return stat; } }
  if (!reg || !Array.isArray(reg.lib)) return stat;
  const due = reg.lib.filter((n) => n && n.slug && (n.schedNext || n.pending));
  stat.books = due.length;
  if (!due.length) return stat;
  const now = Date.now();
  let writeReg = false;
  for (const n of due) {
    const book = await readBook(env, n.slug).catch(() => null);
    if (!book || !Array.isArray(book.chapters)) continue;
    /* chương hẹn giờ ĐÃ tới mốc: báo đẩy một lần rồi đánh dấu */
    const last = book.chapters[book.chapters.length - 1];
    if (last && String(last.status || '').toLowerCase() === 'scheduled' && !last.notified && !isChapterPending(last, now)) {
      last.notified = true;
      await enqueuePush(env, n.slug, book.chapters.length, last.t || '');
      await persistBook(env, n.slug, book);
      stat.pushed++;
      {
        const sorg = new URL(env.SITE_BASE || 'https://ssochuz.pages.dev').origin;
        await edgePurge(sorg + '/api/book/' + encodeURIComponent(n.slug), sorg + '/api/registry');
        /* chương hẹn giờ lên sóng → mục lục đổi (vị trí mới) nên xoá cả chùm */
        await purgeChapterCache(sorg, encodeURIComponent(n.slug), 0, true);
      }
    }
    /* 09/12/2026 — CHỈ GHI REGISTRY KHI CÓ GÌ ĐỔI.
       Bản trước đặt `writeReg = true` cho MỌI bộ "due", mà "due" nghĩa là
       registry còn `pending`/`schedNext` — tức là bộ đang có chương hẹn giờ
       TƯƠNG LAI. Bộ đó "due" ở mọi lượt cron cho tới ngày lên sóng: mỗi 10
       phút một lượt `readBook` + một lượt GHI registry, dù chẳng có gì đổi
       (đo trên dữ liệu thật 09/12: bộ `be-my-boo` có 1 chương chờ ⇒ 144 lượt
       ghi/ngày = 14% trần ghi Free, chỉ để ghi lại đúng giá trị cũ).
       Nay mỗi trường được so TRƯỚC khi gán; chỉ một trường thật sự đổi mới
       bật cờ ghi. Việc chương lên sóng vẫn được bắt vì `live`/`schedNext`
       đổi đúng ở lượt đó. */
    const changed = (obj, key, val) => {
      if (val == null) { if (key in obj) { delete obj[key]; return true; } return false; }
      if (obj[key] === val) return false;
      obj[key] = val; return true;
    };
    const meta = scheduleMetaOf(book);
    /* Mốc hẹn giờ CỦA LẦN GHI TRƯỚC: còn nó nghĩa là bộ đang có chương chờ
       tới giờ. Nó đã qua ⇒ chính cron này là lúc chương lên sóng. */
    const wasNext = String(n.schedNext || '');
    if (meta.pending) {
      if (changed(n, 'pending', meta.pending)) writeReg = true;
      if (changed(n, 'schedNext', meta.schedNext || null)) writeReg = true;
    }
    else {
      if (n.pending || n.schedNext) stat.published++;
      if (changed(n, 'pending', null)) writeReg = true;
      if (changed(n, 'schedNext', null)) writeReg = true;
    }
    const live = countVisibleChapters(book.chapters, now);
    const labelNow = countLabelOf(n, live, meta.pending);
    /* chương tới mốc = chương MỚI lên sóng ⇒ ngày cập nhật nhảy theo. Cần HAI
       bằng chứng: (1) số chương đọc được tăng, và (2) trước đó bộ có mốc hẹn
       giờ đã qua. Chỉ dùng (1) là không đủ: registry là bản chép tay nên
       `chapters` có thể LỆCH — bộ có chương NHÁP (pending > 0) được cron soi
       mỗi 10 phút, và nếu registry đang ghi 0 chương thì chính lần đối chiếu
       đó bị coi là “vừa có chương mới”, kéo bộ lên đầu “Mới cập nhật” dù
       độc giả không có gì mới để đọc (lỗi chủ trang báo 23/11). */
    const dueMs = Date.parse(wasNext) || 0;
    const wentLive = dueMs > 0 && dueMs <= now && live > (Number(n.chapters) || 0);
    if (wentLive) { bumpUpdated(n, now); writeReg = true; }
    if (Number(n.chapters) !== live || String(n.countLabel || '') !== labelNow) {
      n.chapters = live; n.countLabel = labelNow; writeReg = true;
    }
    /* chương đang hiện mới nhất — mục “Mới cập nhật” gọi đúng chương vừa lên sóng */
    if (setLastChapter(n, book)) writeReg = true;
  }
  if (writeReg) {
    reg.rev = new Date().toISOString().slice(0, 16).replace('T', ' ');
    /* `saved` của metadata là “bản lưu này mới hơn ngày cập nhật hiển thị” —
       healStaleUpdated dùng nó làm một trong hai bằng chứng. Cron tự đẩy
       registry lên thì KHÔNG phải một lần sửa nội dung, nên giữ nguyên mốc
       cũ: nếu không, mỗi lượt cron lại tự làm mới bằng chứng cho chính nó. */
    let saved = new Date().toISOString();
    try {
      const mv = await env.CZ_KV.getWithMetadata('registry', { type: 'text' });
      if (mv && mv.metadata && mv.metadata.saved) saved = mv.metadata.saved;
    } catch (e) { /* không đọc được metadata thì đành lấy giờ hiện tại */ }
    await env.CZ_KV.put('registry', registryJSON(reg), {
      metadata: { saved, rev: reg.rev },
    });
  }
  return stat;
}
/* Cron drain: gửi tối đa PUSH_BATCH tin, sub chết thì xoá, job xong thì gỡ */
/* 09/12/2026 — CỜ “ĐÃ BIẾT KHÔNG CÓ NGƯỜI NHẬN” NẰM TRONG RAM.
   Cron chạy 144 lượt/ngày. Bản cũ: mỗi lượt, hễ `pushq` có job là LIST toàn
   bộ `push:` (1 lượt LIST + 1 lượt ĐỌC cho MỖI subscription) rồi mới biết
   không ai nhận, rồi ghi `pushq` = [] — tức là 144 lượt LIST/ngày chỉ để dọn
   một hàng đợi rỗng, đúng bằng trần LIST của gói Free.
   Nay: hàng đợi rỗng ⇒ không chạm gì; danh sách người nhận rỗng ⇒ nhớ trong
   RAM của isolate (PUSH_NO_SUBS_MS) rồi mới dọn, các lượt cron sau trong 6 giờ
   không LIST lại. Người đăng ký mới xoá cờ này ngay (xem pushSub) nên không
   có chuyện “đăng ký rồi mà không nhận được tin”. */
let _noSubsAt = 0;
const PUSH_NO_SUBS_MS = 6 * 3600 * 1000;
async function drainPushQueue(env) {
  const stat = { sent: 0, failed: 0, removed: 0, deferred: 0, jobs: 0, jobsLeft: 0 };
  if (!env.CZ_KV) return stat;
  if (!env.VAPID_PUBLIC || !env.VAPID_PRIVATE) return stat;   /* chưa cấu hình VAPID */
  let q = [];
  try { q = (await env.CZ_KV.get('pushq', { type: 'json' })) || []; } catch (e) { return stat; }
  if (!q.length) return stat;
  if (_noSubsAt && Date.now() - _noSubsAt < PUSH_NO_SUBS_MS) {
    /* đã biết chắc chưa có người nhận trong 6 giờ qua ⇒ khỏi LIST */
    stat.deferred = q.length;
    return stat;
  }
  const subs = await listPushSubs(env);
  if (!subs.length) {   /* không còn ai nhận → dọn sạch hàng đợi, nhớ 6 giờ */
    _noSubsAt = Date.now();
    await env.CZ_KV.put('pushq', '[]');
    return stat;
  }
  _noSubsAt = 0;
  const eligible = pushAudience(env);
  let budget = PUSH_BATCH;
  let checked = 0; // Bound Supabase reads as well as push sends per cron.
  const deadKeys = [];
  /* Sub cần tra Supabase (account) xếp SAU sub chỉ cần chủ đề. Trần 45 lượt
     kiểm/invocation là của CHUNG: thiếu SUPABASE_SERVICE_ROLE (hoặc backend
     sập) thì mỗi lượt tra trả `null` = hoãn, và nếu 45 sub account đứng trước
     thì trần hết sạch ⇒ sub theo chủ đề không bao giờ nhận được tin dù chỉ
     cần gửi một cái. Thứ tự cũ = theo khoá KV ⇒ tuỳ duyên. */
  const needsBackend = (s) => !!(s.sub && s.sub.ownerId && s.sub.scopeVersion === 2);
  const ordered = subs.slice().sort((a, b) => (needsBackend(a) ? 1 : 0) - (needsBackend(b) ? 1 : 0));
  for (const job of q) {
    if (budget <= 0) break;
    job.sent = job.sent || {};
    const todo = [];
    for (const s of ordered) {
      if (job.sent[s.key] || deadKeys.includes(s.key)) continue;
      if (checked >= PUSH_BATCH) break;
      if (s.sub.ownerId && s.sub.scopeVersion === 2) {
        if (budget - todo.length < 2) break;
        budget--; // account lookup shares the outbound budget with push delivery
      }
      checked++;
      const allowed = await eligible(s.sub, job.slug);
      if (allowed === null) { stat.deferred++; continue; } // fail closed; leave pending for next cron
      if (!allowed) { job.sent[s.key] = 1; continue; }
      todo.push(s);
      if (todo.length >= budget) break;
    }
    if (!todo.length) {
      if (subs.every(s => job.sent[s.key] || deadKeys.includes(s.key))) job.done = true;
      continue;
    }
    const nm = pushChapName(job.chapTitle);
    const payload = {
      title: '📖 ' + job.title,
      body: 'Chương ' + job.ch + (nm ? ': ' + nm : '') + ' đã ra mắt!',
      url: job.url, tag: 'chuong-moi-' + job.slug + '-' + job.ch,
    };
    /* gửi song song từng đợt 9 tin cho nhanh mà vẫn gọn log */
    for (let i = 0; i < todo.length; i += 9) {
      const batch = todo.slice(i, i + 9);
      const res = await Promise.all(batch.map((s) =>
        sendPush(env, s.sub, payload).then((r) => ({ s, r })).catch(() => ({ s, r: { ok: false } }))
      ));
      for (const it of res) {
        job.sent[it.s.key] = 1;
        budget--;
        if (it.r.ok) stat.sent++;
        else if (it.r.dead) { stat.removed++; deadKeys.push(it.s.key); }
        else stat.failed++;
      }
    }
    if (subs.every((s) => job.sent[s.key])) job.done = true;
  }
  for (const k of deadKeys) { try { await env.CZ_KV.delete(k); } catch (e) {} }
  const left = q.filter((j) => !j.done);
  stat.jobs = q.length - left.length;
  stat.jobsLeft = left.length;
  await env.CZ_KV.put('pushq', JSON.stringify(left));
  if (stat.sent || stat.removed || stat.failed) {
    await logAct(env, 'push chương mới: gửi ' + stat.sent + ' tin' +
      (stat.removed ? ' · xoá ' + stat.removed + ' sub chết' : '') +
      (stat.failed ? ' · lỗi ' + stat.failed : '') +
      (stat.deferred ? ' · hoãn ' + stat.deferred + ' lượt kiểm (chưa tra được người theo dõi)' : ''), null);
  }
  return stat;
}
/* =========================== tiện ích =========================== */
function corsHeaders(req, env) {
  /* Production mặc định đóng theo hai domain thật; chỉ mở * khi quản trị chủ động
     đặt ALLOW_ORIGIN="*" (không khuyến nghị). */
  const allowRaw = String((env && env.ALLOW_ORIGIN) || 'https://ssochuz.pages.dev,https://chuseoz.pages.dev,https://chuseoz.blogspot.com').trim();
  const origin = req.headers.get('Origin') || '';
  let ao = '*';
  if (allowRaw === '*') {
    ao = '*';
  } else {
    const list = allowRaw.split(',').map((s) => s.trim()).filter(Boolean);
    if (origin) {
      /* So khớp theo TÊN MIỀN, đúng ranh giới dấu chấm: "chuseoz.pages.dev" chỉ nhận
         chuseoz.pages.dev và x.chuseoz.pages.dev, KHÔNG nhận "acchuseoz.pages.dev"
         (kiểu lỗi cũ: origin.endsWith(tên miền) nên bất kỳ tên miền nào có đuôi
         giống vậy cũng được phản chiếu lại → trang lạ gọi được API). */
      let host = '';
      try { host = new URL(origin).host.toLowerCase(); } catch (e) { host = ''; }
      const hostMatch = (d) => {
        let dh = String(d || '').trim().toLowerCase();
        if (!dh) return false;
        dh = dh.replace(/^https?:\/\//, '').replace(/\/+$/, '').replace(/^\*\./, '');
        return !!host && (host === dh || host.endsWith('.' + dh));
      };
      if (list.includes(origin) || list.some(hostMatch)) {
        ao = origin;
      } else {
        /* Chỉ mở cho origin ĐỂ THỬ: localhost (máy chạy thử) và *.e2b.app (khung xem
           trước khi sửa). KHÔNG mở cho mọi *.pages.dev nữa — bản xem trước của chính
           web đã khớp ở luật đuôi tên miền bên trên (abc.ssochuz.pages.dev vẫn qua),
           còn *.pages.dev của người khác thì không. */
        const okPreview = /^(https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?|https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.e2b\.app)$/i.test(origin);
        if (okPreview || list.includes('*')) ao = origin;
        else ao = list[0] || '*' ;
      }
    } else {
      ao = list[0] || '*';
    }
  }
  const headers = {
    'access-control-allow-origin': ao,
    'access-control-allow-methods': 'GET,PUT,PATCH,POST,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,x-admin-key,x-import-mode,authorization',
    'access-control-max-age': '86400',
    vary: 'Origin',
  };
  /* KHÔNG gửi access-control-allow-credentials: web này xác thực bằng header
     (X-Admin-Key / Authorization), không dùng cookie phiên — nên không có lý do
     cho phép trình duyệt gửi kèm cookie từ một origin khác. */
  return headers;
}
function json(obj, { status = 200, cors = {}, headers = {} } = {}) {
  const h = { ...JSONH, ...cors, ...headers };
  Object.keys(h).forEach((k) => { if (h[k] === undefined || h[k] === null) delete h[k]; });
  return new Response(JSON.stringify(obj), { status, headers: h });
}
function noKV(cors) {
  return json({
    ok: false, kv: false,
    error: 'Worker chưa gắn KV CZ_KV — Settings → Bindings → KV namespace (Variable name CZ_KV), hoặc id trong wrangler.toml vẫn là DAN_ID_KV_VAO_DAY (placeholder). Tạo KV rồi dán id thật, deploy lại.',
  }, { status: 503, cors });
}
/* IP người gọi (Cloudflare luôn có cf-connecting-ip; x-forwarded-for chỉ là dự phòng). */
function clientIp(req) {
  if (!req || !req.headers) return '';
  return String(req.headers.get('cf-connecting-ip')
    || String(req.headers.get('x-forwarded-for') || '').split(',')[0]).trim().slice(0, 64);
}
/* Chống DÒ khoá quản trị: chỉ đếm các lần SAI (đúng thì không ảnh hưởng), quá
   25 lần sai trong 10 phút từ cùng một IP thì khoá tạm 10 phút. */
async function adminThrottle(req, env, cors) {
  if (!env.CZ_KV) return null;
  if (!req.headers.get('x-admin-key')) return null;
  if (authed(req, env)) return null;
  const ok = await rateLimit(env, 'rl:adm:' + hash(clientIp(req) || 'x'), 25, 600);
  if (ok) return null;
  return json({ ok: false, error: 'sai khoá quản trị quá nhiều lần — thử lại sau 10 phút' }, { status: 429, cors });
}

/* ADMIN_KEY thường bị dính khoảng trắng khi copy từ Dashboard/terminal.
   Chỉ bỏ khoảng trắng ở hai đầu — không đổi phần khoá ở giữa — để thao tác
   dán khoá an toàn hơn mà không làm giảm việc so sánh chính xác. */
function adminKey(env) {
  /* Dashboard/password manager đôi khi thêm ký tự zero-width khi copy secret. */
  return String((env && env.ADMIN_KEY) || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
}
function adminAuthError(env) {
  return adminKey(env)
    ? 'sai X-Admin-Key — Worker đã nhận yêu cầu nhưng ADMIN_KEY không khớp secret đang chạy'
    : 'Worker chưa đặt secret ADMIN_KEY — vào Settings → Variables and Secrets → Secret → ADMIN_KEY rồi Deploy lại';
}
function authed(req, env) {
  const want = adminKey(env);
  const got = String(req.headers.get('x-admin-key') || '').trim();
  if (!want) return false;
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}
/* Registry là API công khai. Chỉ cho qua đúng các trường cấu hình đăng nhập vốn
   bắt buộc phải công khai trong trình duyệt; xoá email quản trị, email nhận thư
   và mọi trường lạ để một lần dán nhầm secret không biến thành rò rỉ lâu dài. */
function isSafePublishableKey(value) {
  const key = String(value || '').trim();
  if (!key || /^sb_secret_/i.test(key)) return false;
  /* Legacy anon/service_role đều là JWT: đọc claim role (không cần verify chỉ để
     phân loại dữ liệu cấu hình). service_role tuyệt đối không được phát hành. */
  if (key.split('.').length === 3) {
    try {
      let p = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      while (p.length % 4) p += '=';
      const role = String(JSON.parse(atob(p)).role || '').toLowerCase();
      if (role === 'service_role') return false;
    } catch (e) { return false; }
  }
  return true;
}
function isPubliclyListed(n) {
  if (!n || typeof n !== 'object') return false;
  const vis = String(n.visibility || 'public').toLowerCase();
  if (vis === 'private') return false;
  const pub = String(n.pubStatus || 'published').toLowerCase();
  if (pub === 'draft' || pub === 'pending_review' || pub === 'pending' || pub === 'rejected' || pub === 'archived') return false;
  if (pub === 'scheduled') {
    const at = Date.parse(n.publishedAt || n.published_at || '');
    if (!at || at > Date.now()) return false;
  }
  return true;
}
/* entry của 1 slug trong registry — các đường đọc NỘI DUNG cần biết trạng thái
   xuất bản (riêng tư / bản nháp) vốn chỉ có ở danh sách, không nằm trong book.
   Cache trong isolate 60 giây + invalidate khi ghi registry: mỗi lượt mở chương
   vẫn chỉ tốn ĐÚNG 1 lượt đọc KV (giữ invariant test t_worker), đổi trạng thái
   xuất bản được tôn trọng tối đa trễ 60 giây ở isolate khác (isolate ghi thì
   invalidate ngay). */
const REG_ENTRY_TTL = 60 * 1000;   /* giây → ms */
let regEntryCache = { at: 0, lib: null };
function regEntryCachePut(lib) { regEntryCache = { at: Date.now(), lib: Array.isArray(lib) ? lib : [] }; }
function regEntryCacheDrop() { regEntryCache = { at: 0, lib: null }; }
async function readRegistryEntry(env, slug) {
  if (!env.CZ_KV || !slug) return null;
  if (!regEntryCache.lib || (Date.now() - regEntryCache.at) > REG_ENTRY_TTL) {
    try {
      const reg = await env.CZ_KV.get('registry', { type: 'json' });
      regEntryCachePut(reg && reg.lib);
    } catch (e) { return null; }
  }
  const lib = regEntryCache.lib;
  if (!lib) return null;
  return lib.find((x) => x && x.slug === slug) || null;
}
async function lookupCommunityStory(env, slug) {
  const entry = await readRegistryEntry(env, slug);
  if (!entry || !isPubliclyListed(entry)) return null;
  const result = await readBookChecked(env, slug).catch(() => null);
  if (!result || !result.book || !Array.isArray(result.book.chapters)) return null;
  return {
    public: true,
    entry: entry,
    book: result.book,
    visibleChapters: result.book.chapters.filter((chapter) => !isChapterPending(chapter)),
  };
}
function publicRegistryJSON(reg) {
  let copy;
  try { copy = JSON.parse(JSON.stringify(reg || {})); } catch (e) { copy = reg || {}; }
  if (copy.settings && typeof copy.settings === 'object') {
    delete copy.settings.staff;
    delete copy.settings.roles;
  }
  if (Array.isArray(copy.lib)) copy.lib = copy.lib.filter(isPubliclyListed);
  return JSON.stringify(stripPrivateRegistrySettings(copy));
}
function stripPrivateRegistrySettings(reg) {
  if (!reg || typeof reg !== 'object') return reg;
  const settings = reg.settings;
  if (!settings || typeof settings !== 'object') return reg;
  const auth = settings.auth;
  if (auth && typeof auth === 'object' && !Array.isArray(auth)) {
    const publicAuth = {};
    ['provider', 'supabaseUrl', 'googleClientId'].forEach((k) => {
      if (auth[k] !== undefined && auth[k] !== null && auth[k] !== '') publicAuth[k] = auth[k];
    });
    if (isSafePublishableKey(auth.supabaseAnonKey)) publicAuth.supabaseAnonKey = auth.supabaseAnonKey;
    if (Object.keys(publicAuth).length) settings.auth = publicAuth;
    else delete settings.auth;
  } else if (Object.prototype.hasOwnProperty.call(settings, 'auth')) delete settings.auth;
  const report = settings.report;
  if (report && typeof report === 'object' && !Array.isArray(report) && report.form) {
    settings.report = { form: report.form };
  } else if (Object.prototype.hasOwnProperty.call(settings, 'report')) delete settings.report;
  return reg;
}
/* ===== DỌN DÒNG RÁC TRONG REGISTRY, NGAY LÚC GHI =======================
   Vì sao: `lib`/`slides`/`editorChoice`/`schedule.items` từng nhận cả null,
   số, chuỗi rỗng hay object không slug (import hỏng, sửa KV tay). Ba lớp đọc
   của web đều đọc thuộc tính từng dòng, nên MỘT dòng rác đủ làm sập trang chủ
   và khoá luôn /admin (xem docs/reports/BAO-CAO-…, §2.8–2.9). Chặn ở đây —
   cửa ghi duy nhất của registry — để dữ liệu bẩn không bao giờ vào KV nữa;
   mọi lần ghi sau đó cũng tự làm sạch bản cũ (registryJSON dùng hàm này).
   Trả `{ reg, dropped }` để putKV báo cho admin biết đã bỏ bao nhiêu dòng. */
function registryRowOk(x) {
  return !!x && typeof x === 'object' && !Array.isArray(x) && String(x.slug || '').trim() !== '';
}
/* slides/editorChoice nhận cả CHUỖI slug (dạng cũ) lẫn object {slug, reason} */
function registryRefOk(x) {
  if (typeof x === 'string') return x.trim() !== '';
  return registryRowOk(x);
}
/* Dòng lịch ra chương có hai dạng hợp lệ: {days, slug} (admin ghi) và
   {days, title, detail} (syncBlogger đọc từ trang Blogger). Trang chủ ghép bộ
   theo slug, không khớp thì so tên (schedFind) ⇒ dòng chỉ có title VẪN dùng
   được, đừng bỏ oan. */
function registrySchedOk(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  return String(x.slug || '').trim() !== '' || String(x.title || '').trim() !== '';
}
/* ===== KIỂM TRA KIỂU + ĐỘ DÀI TỪNG TRƯỜNG CỦA REGISTRY, VÀ CHẶN TRÙNG SLUG =====
   Vì sao (02/12/2026): cleanRegistry mới chỉ bỏ DÒNG RÁC (`null`, số, object
   không slug). Probe gửi 6 dòng quá khổ (slug 5 000 ký tự, title là object,
   chapters là chuỗi, lib thành object, …) thì CẢ 6 đều lọt vào KV. Hậu quả
   không nổ ngay mà ẩn: `chapters: "12"` khiến vòng so sánh `Number(...)` coi
   như 12 chương nhưng nơi khác lại cộng chuỗi; slug lạ có ký tự lạ làm trang
   truyện 404 hàng loạt; hai dòng CÙNG slug (kể cả `Truyện` ≠ `truyện` ở URL)
   làm danh sách in hai lần cùng một bộ, sửa bộ này lại ghi đè bộ kia.
   Cách xử: THẨM ĐỊNH theo kiểu, và với slug/title/nhãn quá dài thì CẮT bớt
   (giữ dữ liệu, admin thấy ngay khi lưu) chứ không ném 400 — một dòng hỏng
   không được làm hỏng cả lần lưu của 100 bộ khác. Riêng trùng slug thì BỎ dòng
   sau (giữ dòng đầu, dòng đầu thường là bản người dùng vừa sửa) và báo số bỏ.
   Trả { reg, dropped, fixed } — `fixed` đếm trường bị sửa kiểu/cắt bớt để
   putKV trả về cho admin. */
const REG_LIMIT = {
  slug: 120,          // đủ cho slug tiếng Việt dài nhất thực tế (78 ký tự)
  title: 200,
  author: 120,
  cover: 600,         // URL ảnh (có thể là data: của ảnh bìa đã nén)
  countLabel: 40,
  genre: 60,
  status: 40,
};
/* Thể loại là MẢNG chuỗi trong registry (admin-real.js ghi out.genre = [...]),
   nhưng bản dọn dòng cũ chỉ nhận kiểu chuỗi ⇒ MỌI lần ghi registry đều coi
   `genre: ["Ngôn tình"]` là "kiểu hỏng", xoá sạch thể loại của bộ và đếm vào
   `fixed`. Đó là lý do chủ trang nhập thể loại xong vẫn thấy trống. Nay nhận
   cả hai dạng: mảng ⇒ cắt từng phần theo REG_LIMIT.genre (tối đa 12 phần, bỏ
   phần rỗng/trùng), chuỗi ⇒ giữ như cũ (bản cũ trong KV vẫn đọc được). */
const GENRE_MAX_ITEMS = 12;
function regGenre(v) {
  if (Array.isArray(v)) {
    const out = [];
    for (const part of v) {
      const s = regStr(part, REG_LIMIT.genre);
      if (!s) continue;
      const k = s.toLowerCase();
      if (out.some((x) => x.toLowerCase() === k)) continue;
      out.push(s);
      if (out.length >= GENRE_MAX_ITEMS) break;
    }
    return out;
  }
  return regStr(v, REG_LIMIT.genre);
}
function regStr(v, max) {
  if (v === null || v === undefined) return null;
  let s;
  if (typeof v === 'string') s = v;
  else if (typeof v === 'number' && Number.isFinite(v)) s = String(v);
  else return null;                       // object/boolean/mảng → không dùng được
  s = s.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();  // bỏ ký tự điều khiển
  if (!s) return '';
  return s.length > max ? s.slice(0, max) : s;
}
/* Slug phải ĐI ĐƯỢC trên URL: chữ thường, số, dấu gạch; giữ nguyên chuỗi nếu
   đã đúng để không phá link cũ. Slug có ký tự lạ → giữ nguyên bản gốc nhưng
   KHÔNG nhận (trả null) vì trang truyện sẽ 404; dòng đó bị bỏ như dòng rác. */
function regSlugOk(s) { return /^[a-z0-9][a-z0-9._-]*$/.test(s); }
function registryRowFix(m, fixes) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  let bad = false;
  /* trường kiểu hỏng thì XOÁ rồi điền lại bên dưới (title thiếu ⇒ lấy slug;
     các trường phụ thiếu thì bỏ hẳn) — TUYỆT ĐỐI không bỏ cả bộ vì một trường */
  ['slug', 'title', 'author', 'cover', 'countLabel', 'genre', 'status'].forEach((k) => {
    if (!(k in m)) return;
    const s = k === 'genre' ? regGenre(m[k]) : regStr(m[k], REG_LIMIT[k]);
    if (s === null) { fixes.push(k); delete m[k]; return; }   // kiểu hỏng
    if (k === 'genre') {
      /* mảng rỗng ⇒ bỏ khoá (đừng để `genre: []` nằm lại trong KV); so sánh
         theo nội dung chứ không theo địa chỉ mảng, kẻo lần đọc nào cũng báo
         "đã sửa" trong /api/health. */
      if (!s.length) { fixes.push(k); delete m[k]; return; }
      if (JSON.stringify(s) !== JSON.stringify(m[k])) { fixes.push(k); m[k] = s; }
      return;
    }
    if (s !== m[k]) { fixes.push(k); m[k] = s; }              // cắt/normalize
  });
  if (!m.slug) return null;
  /* Slug là KHOÁ của bộ trên URL ⇒ chuẩn hoá về chữ thường ngay lúc ghi. Nhờ đó
     `Truyện` và `truyen` không thể cùng tồn tại (bản cũ: hai dòng cùng một bộ,
     danh sách in hai lần, sửa bộ này ghi đè bộ kia) mà không phải từ chối link
     cũ — slug trong KV vốn đã viết thường nên không có gì đổi nghĩa. */
  if (m.slug !== m.slug.toLowerCase()) { fixes.push('slug:case'); m.slug = m.slug.toLowerCase(); }
  if (!regSlugOk(m.slug)) return null;         // slug không dùng được trên URL
  if (!m.title) m.title = m.slug;              // thiếu tên ⇒ lấy slug, đừng bỏ bộ
  /* số: chapters/pending/likes/views phải là số nguyên ≥ 0; chuỗi số thì đổi */
  ['chapters', 'pending', 'likes', 'views'].forEach((k) => {
    if (!(k in m)) return;
    const n = Number(m[k]);
    if (!Number.isFinite(n) || n < 0) { fixes.push(k); delete m[k]; return; }
    const i = Math.floor(n);
    if (i !== m[k]) { fixes.push(k); m[k] = i; }
  });
  /* `updated` phải là chuỗi ngày đọc được — nơi khác cắt 10 ký tự để so sánh */
  if ('updated' in m) {
    const u = regStr(m.updated, 40);
    if (!u) { fixes.push('updated'); delete m.updated; } else if (u !== m.updated) { fixes.push('updated'); m.updated = u; }
  }
  /* visibility/pubStatus: chuỗi nằm trong danh sách trạng thái web hiểu */
  if ('visibility' in m) {
    const v = regStr(m.visibility, 20);
    if (v !== 'private' && v !== 'unlisted' && v !== 'public') { fixes.push('visibility'); delete m.visibility; }
    else if (v !== m.visibility) { fixes.push('visibility'); m.visibility = v; }
  }
  return { row: m, bad: bad };
}
function dedupeBySlug(list, dropped) {
  const seen = new Set();
  return list.filter((m) => {
    const k = String(m.slug).toLowerCase();   // `Truyện` và `truyen` là MỘT bộ trên URL
    if (seen.has(k)) { dropped.push(m.slug); return false; }
    seen.add(k);
    return true;
  });
}

function cleanRegistry(reg) {
  const dropped = { total: 0 };
  if (!reg || typeof reg !== 'object' || Array.isArray(reg)) return { reg, dropped };
  const out = Object.assign({}, reg);
  const dropRows = (key, okRow) => {
    if (!Array.isArray(out[key])) return;
    const before = out[key].length;
    out[key] = out[key].filter(okRow);
    dropped[key] = before - out[key].length;
    dropped.total += dropped[key];
  };
  dropRows('lib', registryRowOk);
  dropRows('slides', registryRefOk);
  dropRows('editorChoice', registryRefOk);
  /* kiểu/độ dài từng trường + chặn trùng slug (khác hoa-thường vẫn là trùng) */
  const fixes = [], dupes = [];
  if (Array.isArray(out.lib)) {
    const before = out.lib.length;
    out.lib = out.lib
      .map((m) => { const r = registryRowFix(m, fixes); if (r && r.bad) dropped.fixedKind = (dropped.fixedKind || 0) + 1; return r && r.row; })
      .filter(Boolean);
    if (out.lib.length !== before) { dropped.lib = (dropped.lib || 0) + (before - out.lib.length); dropped.total += before - out.lib.length; }
    const n = out.lib.length;
    out.lib = dedupeBySlug(out.lib, dupes);
    if (out.lib.length !== n) { dropped.lib = (dropped.lib || 0) + (n - out.lib.length); dropped.total += n - out.lib.length; dropped.duplicateSlug = dupes.slice(0, 20); }
  }
  if (fixes.length) dropped.fixed = fixes.length;
  if (dupes.length) dropped.duplicateSlug = dupes.slice(0, 20);
  if (out.schedule && typeof out.schedule === 'object' && Array.isArray(out.schedule.items)) {
    const before = out.schedule.items.length;
    out.schedule = Object.assign({}, out.schedule, {
      items: out.schedule.items.filter(registrySchedOk),
    });
    dropped.schedule = before - out.schedule.items.length; dropped.total += dropped.schedule;
  }
  if (out.settings && typeof out.settings === 'object' && Array.isArray(out.settings.editorChoice)) {
    const before = out.settings.editorChoice.length;
    out.settings = Object.assign({}, out.settings, { editorChoice: out.settings.editorChoice.filter(registryRefOk) });
    dropped.settings = before - out.settings.editorChoice.length; dropped.total += dropped.settings;
  }
  return { reg: out, dropped };
}
function registryJSON(reg) { return JSON.stringify(stripPrivateRegistrySettings(cleanRegistry(reg).reg)); }
/* ================= CACHE BIÊN CHO 3 ĐƯỜNG ĐỌC NHIỀU ==================
   GET /api/registry, /api/book/<slug>, /api/stats: hàng trăm người cùng đọc
   trong một phút thì KV chỉ bị đọc 1 lần — các lần sau Worker phục vụ từ bản
   lưu ở biên (edge), không chạm KV nên không tốn quota đọc.
   · Worker TỰ quản lý hạn dùng: lúc ghi dán mốc giờ vào header nội bộ
     `x-cz-cached-at`, lần đọc sau quá hạn thì coi như trượt và đọc lại từ KV
     (không trông chờ tầng ngoài tôn trọng Cache-Control).
   · CORS theo từng origin nên PHẢI lột sạch trước khi ghi — khi đọc trúng thì
     đắp CORS mới đúng origin người đang hỏi (nếu không người sau nhận nhầm
     origin của người trước, trình duyệt chặn oan).
   · URL có query: KHOÁ CACHE bỏ hết tham số rác (`?fbclid=…`, `?utm_source=…`,
     `?_=…`) — xem src/shared/cache-key.js. Link chia sẻ qua Facebook/Zalo vì
     thế dùng CHUNG bản lưu với URL sạch (bản cũ: mọi link có `fbclid` đều đi
     thẳng KV, mỗi lượt mở là một lần đọc + phân tích cả bộ JSON).
     Tham số THẬT (vd `token=` của truyện khoá) vẫn đi thẳng KV, không cache.
   · Mỗi mục lưu có thể tự khai hạn dùng riêng bằng header nội bộ `x-cz-ttl`
     (giây): bộ còn chương hẹn giờ thì để 60 giây cho chương tự lên sóng đúng
     giờ, bộ thường thì dài (xem EDGE_TTL).
   · Mỗi lần GHI thành công (PUT/DELETE/vote/seed/…) đều xoá đúng mục cache
     liên quan nên “sửa thấy ngay” vẫn giữ nguyên. Header `x-cz-cache`
     (HIT/MISS/BYPASS) để ngoài trình duyệt kiểm chứng được bằng DevTools. */
function edgeCache() {
  try { return (typeof caches !== 'undefined' && caches.default) || null; } catch (e) { return null; }
}
const EDGE_TTL = {
  /* giây, theo URL. Registry đổi khi thêm/sửa bộ, chương đổi khi sửa chữ —
     mọi đường ghi đều purge đúng URL nên để dài là an toàn (mỗi lần trượt
     cache là 1 lượt đọc KV + một lần JSON.parse cả bộ 334 KB trong Worker).
     Bộ CÒN chương hẹn giờ tự hạ xuống EDGE_TTL.pending cho chương lên sóng
     đúng giờ (xem `ttlOf`).

     24/11/2026 · TĂNG HẠN DÙNG SAU KHI CLOUDFLARE BÁO 50% HẠN MỨC KV NGÀY:
     mỗi giá trị ở đây là số giây một điểm POP (colo) phải đọc lại KV cho đúng
     URL đó. `stats` 60 giây là chỗ tốn nhất: trang chủ xin /api/stats ở MỌI
     lượt mở trang, mà mỗi lần dựng lại là 2 lượt đọc (khoá `stats` + `rateagg`)
     ⇒ 144 × 2 = 2.880 lượt/ngày cho RIÊNG một colo. Lượt xem trễ 5 phút không
     ai nhận ra (bình chọn vẫn purge ngay nên số phiếu luôn tươi).
     · registry 600: mọi lượt ghi registry đều purge nó nên để dài là an toàn.
     · comments 45: POST bình luận purge ngay nên người vừa viết vẫn thấy ngay.
     · schedule 300: lịch đổi theo đăng/chương, mỗi lượt ghi đều purge. */
  registry: 600, book: 1800, pending: 60, stats: 300, feed: 900,
  toc: 1800, chapter: 86400, comments: 45, schedule: 300,
};
/* Trần cho `s-maxage` gửi RA NGOÀI. Bản lưu trong Worker (Cache API) là thứ mình
   XOÁ ĐƯỢC mỗi lần ghi, nên để dài (x-cz-ttl tới 24 giờ). Còn `s-maxage` nói với
   các tầng cache KHÁC (proxy/CDN trung gian) — mình không xoá được chúng, nên
   giữ tối đa 10 phút: sửa xong, cùng lắm 10 phút là mọi nơi thấy bản mới. */
const EDGE_SMAXAGE_MAX = 600;
const outerTTL = (secs) => Math.min(Number(secs) > 0 ? Number(secs) : 60, EDGE_SMAXAGE_MAX);
/* hạn dùng riêng của một mục cache: header nội bộ `x-cz-ttl` thắng `secs` mặc
   định của caller (dùng cho bộ có chương hẹn giờ). */
function ttlOfKey(req, secs) {
  return Number(secs) > 0 ? Number(secs) : EDGE_TTL.book;
}
async function edgeCached(req, cors, secs, load, keyFn) {
  let key = req.url;
  if (key.indexOf('?') >= 0) {
    /* URL có query: caller có hàm chuẩn hoá riêng (feed, bình luận) thì dùng;
       không thì bỏ tham số rác (fbclid/utm…). Còn tham số THẬT → BYPASS. */
    key = (typeof keyFn === 'function' && keyFn(req)) || cacheKeyOf(req.url) || '';
    if (!key) {
      const raw = await load();
      try { raw.headers.set('x-cz-cache', 'BYPASS'); } catch (e) {}
      return raw;
    }
  }
  const box = edgeCache();
  if (box) {
    let hit = null;
    try { hit = await box.match(key); } catch (e) { hit = null; }
    if (hit) {
      let fresh = false, ttl = ttlOfKey(req, secs);
      try {
        const own = parseFloat(hit.headers.get('x-cz-ttl') || '');
        if (own > 0) ttl = own;
        fresh = (Date.now() - (parseInt(hit.headers.get('x-cz-cached-at') || '0', 10) || 0)) < ttl * 1000;
      } catch (e) { fresh = false; }
      if (fresh) {
        try {
          const h = new Headers(hit.headers);
          h.delete('x-cz-cached-at');
          h.delete('x-cz-ttl');
          Object.keys(cors).forEach((k) => h.set(k, cors[k]));
          h.set('x-cz-cache', 'HIT');
          return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: h });
        } catch (e) { /* đọc ra hỏng thì làm lại từ KV bên dưới */ }
      } else { try { await box.delete(key); } catch (e) {} }
    }
  }
  const res = await load();
  /* Lưu cả 200 (nội dung tải từ KV) LẪN 302 (ảnh nằm trên Supabase Storage —
     Worker chỉ chuyển hướng). Bản cũ chỉ lưu 200 nên mỗi lượt xem một tấm bìa
     là một lượt ĐỌC KV: trang chủ 60 bìa × mỗi lần mở trang = vài chục nghìn
     lượt/ngày. URL ảnh là bất biến (id theo nội dung) nên chuyển hướng an toàn.
     Lỗi (404/503/…) vẫn luôn đọc lại từ KV. */
  if (box && res && (res.status === 200 || res.status === 302)) {
    try {
      const h = new Headers(res.headers);
      ['access-control-allow-origin', 'access-control-allow-methods', 'access-control-allow-headers',
       'access-control-max-age', 'vary', 'x-cz-cache'].forEach((k) => h.delete(k));
      h.set('x-cz-cached-at', String(Date.now()));
      await box.put(key, new Response(res.clone().body, { status: res.status, statusText: res.statusText, headers: h }));
    } catch (e) { /* ghi cache hỏng thì bỏ qua — đáp ứng thật vẫn trả bình thường */ }
  }
  try { res.headers.set('x-cz-cache', 'MISS'); } catch (e) {}
  return res;
}
async function edgePurge(...urls) {
  const box = edgeCache();
  if (!box) return;
  for (const u of urls) {
    try { await box.delete(u); } catch (e) {}
    /* 24/11/2026: `/api/schedule` là bản chiếu của registry (`reg.schedule`) và
       nay có cache biên riêng → mọi lượt xoá bản lưu registry phải xoá cả lịch,
       nếu không admin sửa lịch xong trang chủ còn giữ bản cũ tới 5 phút. */
    if (typeof u === 'string' && u.endsWith('/api/registry')) {
      try { await box.delete(u.slice(0, -'/api/registry'.length) + '/api/schedule'); } catch (e) {}
    }
  }
}
/* xoá cả chùm /api/book/* (khi seed chạm nhiều bộ một lúc) */
async function edgePurgePrefix(origin, prefix) {
  const box = edgeCache();
  if (!box || !('keys' in box) || typeof box.keys !== 'function') return;
  let keys = [];
  try { keys = await box.keys(); } catch (e) { return; }
  for (const k of keys) {
    const u = String((k && k.url) || k || '');
    if (u === origin + prefix || u.startsWith(origin + prefix)) {
      try { await box.delete(u); } catch (e) {}
    }
  }
}
/* Xoá bản lưu MỤC LỤC NHẸ + CHƯƠNG vừa đổi (bản 1.16.0).
   all = true khi vị trí các chương có thể đã đổi (xoá chương, đổi thứ tự, nạp
   lại cả bộ, chương hẹn giờ vừa lên sóng…) → xoá cả chùm /chapter/*. */
async function purgeChapterCache(org, rawSlug, idx, all) {
  const bases = [String(rawSlug || '')];
  let enc = '';
  try { enc = encodeURIComponent(decodeURIComponent(bases[0])); } catch (e) { enc = ''; }
  if (enc && bases.indexOf(enc) < 0) bases.push(enc);
  const urls = [];
  bases.forEach((b) => {
    if (!b) return;
    urls.push(org + '/api/book/' + b + '/toc');
    if (!all && idx > 0) urls.push(org + '/api/book/' + b + '/chapter/' + idx);
  });
  await edgePurge(...urls);
  if (all) for (const b of bases) if (b) await edgePurgePrefix(org, '/api/book/' + b + '/chapter/');
}
async function getKV(env, key, cors, cacheSec, mode) {
  if (!env.CZ_KV) return noKV(cors);
  /* LỖI ĐÃ SỬA (05/12/2026): destructure thẳng `getWithMetadata(...)` mà không
     kiểm kết quả. Khi khoá CHƯA CÓ, Cloudflare KV trả `null` ⇒
     "Cannot destructure property 'value' of null" ⇒ 500 cho CẢ /api/registry,
     tức TOÀN BỘ TRANG TRẮNG, và câu lỗi không nói gì về nguyên nhân thật.
     Chỉ cần deploy lần đầu với KV mới/rỗng là trúng ngay. Nay kiểm trước. */
  const got = await env.CZ_KV.getWithMetadata(key, { type: 'text' }).catch(() => null);
  const value = got ? got.value : null;
  const metadata = got ? got.metadata : null;
  if (value == null) return json({ ok: false, error: 'chưa có dữ liệu cho khoá ' + key }, { status: 404, cors });
  let publicValue = value;
  if (key === 'registry') {
    try {
      const parsed = JSON.parse(value);
      regEntryCachePut(parsed && parsed.lib);   /* vừa đọc xong — làm mới cache entry */
      publicValue = (mode && mode.admin) ? registryJSON(parsed) : publicRegistryJSON(parsed);
    } catch (e) { publicValue = value; }
  }
  /* max-age=0: trình duyệt luôn hỏi lại → trúng cache biên (nhanh mà không tốn
     lượt đọc KV); s-maxage: bản lưu ở biên dùng được từng này giây. */
  const h = { ...JSONH, ...cors, 'cache-control': (mode && mode.admin ? 'private, no-store' : 'public, max-age=0, s-maxage=' + outerTTL(cacheSec || 60)), 'x-kv-key': key };
  /* ETag cũ mô tả bản chưa lọc nên không gửi cho registry đã được làm sạch. */
  if (key !== 'registry' && metadata && metadata.etag) h.etag = metadata.etag;
  return new Response(publicValue, { headers: h });
}

/* ============================================================================
   KHÓA TRUYỆN BẰNG MẬT MÃ (bản 1.10.0)
   ----------------------------------------------------------------------------
   Yêu cầu: card truyện VẪN hiện ở trang chủ/thư viện (mang cờ `lock:1` trong
   registry — chỉ là cờ, không chứa mật mã), nhưng danh sách chương + nội dung
   chỉ trả khi trình giữ token đúng. Mật mã băm PBKDF2-SHA256 (100.000 vòng,
   salt 128-bit) nằm trong bản ghi `book:<slug>` — KHÔNG nằm trong registry
   công khai. Token là HMAC-SHA256(slug|exp) ký bằng SESSION_SECRET (dự phòng
   ADMIN_KEY), có hạn 6 giờ, stateless nên không tốn khoá KV.
   Chương bị khóa KHÔNG rớt về file tĩnh /data/book/*.json, KHÔNG vào RSS.
   ========================================================================== */
const LOCK_TTL = 6 * 3600;   /* giây — token mở truyện có hạn 6 giờ */
/* 1.23.0 — độc giả TỰ tick "Ghi nhớ trên thiết bị này" thì token sống 30 ngày
   (localStorage) thay vì 6 giờ (sessionStorage). Token mang exp là con số do
   Worker ký, client không tự kéo dài được. Trần kiểm 31 ngày để chặn exp giả. */
const LOCK_TTL_REMEMBER = 30 * 86400;
const LOCK_MAX_SPAN = 31 * 86400;
const PBKDF2_ITER = 100000;
/* 1.23.0 — chặn dò PHÂN TÁN + cho quản trị thấy. `rateLimit` theo IP chỉ chặn
   một máy: dàn 10 IP thì mỗi máy vẫn 20 lần/15 phút, mà mỗi lần thử là một lần
   PBKDF2 100.000 vòng (tốn CPU Worker). Nay đếm thêm theo TỪNG BỘ, chỉ tính lần
   SAI, mọi IP cộng dồn: đủ LOCK_FAIL_LIMIT lần sai trong LOCK_FAIL_TTL giây là
   mọi yêu cầu vào bộ đó nhận 429 tới hết cửa sổ (không chạy PBKDF2 nữa).
   Bộ đếm sống trong RAM của isolate; KV chỉ ghi ở lần sai thứ 2 và các mốc 10/20/…
   — một lần gõ nhầm của độc giả bình thường KHÔNG tốn thêm lượt ghi KV nào
   (ngân sách miễn phí 1.000 lượt ghi/ngày, xem src/shared/kv-budget.js). */
const LOCK_FAIL_LIMIT = 40;
const LOCK_FAIL_TTL = 900;
const LOCK_HINT_MAX = 120;
let _lockFail = new Map();        /* slug -> { n, exp, kv } — lần sai trong cửa sổ hiện tại */
async function pbkdf2Bits(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: PBKDF2_ITER }, key, 256));
}
function lockSecret(env) {
  return String((env && (env.SESSION_SECRET || env.ADMIN_KEY)) || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
}
function b64uFromBytes(b) {
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function bytesFromB64(s) {
  const t = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
/* `ver` = dấu vết THẾ HỆ mật mã (book.lock.set): đổi mật mã là đổi ver → mọi
   token cấp trước đó tự mất hiệu lực (F-004: token cũ từng sống sót qua
   rotation ≤6h vì chỉ ký slug|exp, không gắn thế hệ mật mã). */
async function lockSig(env, slug, exp, ver) {
  const secret = lockSecret(env);
  if (!secret) return '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(slug + '|' + exp + '|' + String(ver || ''))));
  return b64uFromBytes(sig);
}
async function makeLockToken(env, slug, ver, ttl) {
  const exp = Math.floor(Date.now() / 1000) + (ttl > 0 ? ttl : LOCK_TTL);
  const sig = await lockSig(env, slug, exp, ver);
  return sig ? sig + '.' + exp : '';
}
async function verifyLockToken(env, slug, token, ver) {
  token = String(token || '');
  const i = token.lastIndexOf('.');
  if (i < 8) return 0;
  const exp = parseInt(token.slice(i + 1), 10) || 0;
  const now = Math.floor(Date.now() / 1000);
  if (exp <= now || exp - now > LOCK_MAX_SPAN) return 0;   /* hết hạn hoặc xa vô lý */
  const cand = token.slice(0, i);
  const want = await lockSig(env, slug, exp, ver);
  if (!want || want.length !== cand.length) return 0;
  let diff = 0;
  for (let k = 0; k < want.length; k++) diff |= want.charCodeAt(k) ^ cand.charCodeAt(k);
  return diff === 0 ? exp : 0;
}
/* Gợi ý mật mã do chủ web đặt (1.23.0): chữ CÔNG KHAI, chỉ để độc giả nhớ lại
   (không bao giờ là mật mã) — hiện sau lần nhập sai đầu hoặc khi bấm "Quên mật
   mã?". Cắt 120 ký tự, bỏ < > và ký tự điều khiển: client vẽ bằng textContent
   nên không cần thoát HTML, nhưng JSON này còn đi vào chỗ khác nữa thì cũng sạch. */
function lockHintOf(book) {
  return String((book && book.lock && book.lock.hint) || '').replace(/[<>]/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LOCK_HINT_MAX);
}
/* Cửa sổ đếm lần sai theo bộ (RAM của isolate). Hết cửa sổ là đếm lại từ 0;
   `kv < 0` = chưa đọc bản đếm KV của isolate khác trong cửa sổ này. */
function lockFailWindow(slug) {
  const now = Date.now();
  let s = _lockFail.get(slug);
  if (s && s.exp > now) return s;
  if (_lockFail.size > 2000) _lockFail = new Map();
  s = { n: 0, exp: now + LOCK_FAIL_TTL * 1000, kv: -1 };
  _lockFail.set(slug, s);
  return s;
}
/* Còn được thử nữa không? Đọc KV MỘT lần mỗi cửa sổ (isolate khác đã đếm thì
   cộng vào). KV hỏng thì không chặn — throttling không được làm hỏng mở khóa. */
async function lockFailAllow(env, slug) {
  if (!env.CZ_KV) return true;
  const s = lockFailWindow(slug);
  if (s.kv < 0) {
    s.kv = 1;
    try {
      const n = parseInt(await env.CZ_KV.get('rl:lockfail:' + slug) || '0', 10) || 0;
      if (n > s.n) s.n = n;
    } catch (e) { return true; }
  }
  return s.n < LOCK_FAIL_LIMIT;
}
/* Ghi nhận một lần SAI. Ghi KV ở lần thứ 2 và các mốc 10/20/… (hoặc khi chạm
   trần) — để isolate khác và trang quản trị thấy, mà không đốt quota. Chạm trần
   thì ghi một dòng nhật ký (một lần mỗi cửa sổ) cho chủ web biết bộ đang bị dò. */
async function lockFailNote(env, slug, req) {
  const s = lockFailWindow(slug);
  s.n += 1;
  if (env.CZ_KV && (s.n === 2 || s.n % 10 === 0 || s.n >= LOCK_FAIL_LIMIT)) {
    await putRL(env, 'rl:lockfail:' + slug, s.n, LOCK_FAIL_TTL);
  }
  if (s.n === LOCK_FAIL_LIMIT) {
    await logAct(env, 'nghi đang dò mật mã: ' + slug + ' — ' + s.n + ' lần nhập sai trong ' + Math.round(LOCK_FAIL_TTL / 60) + ' phút', req, { kind: 'bao-mat', target: slug });
  }
  return s.n;
}
function lockFailRetryAfter(slug) {
  const s = _lockFail.get(slug);
  return s ? Math.max(1, Math.ceil((s.exp - Date.now()) / 1000)) : LOCK_FAIL_TTL;
}
/* GET /api/admin/lockfail (quản trị) — bộ nào đang bị nhập sai nhiều: đọc các
   khoá đếm `rl:lockfail:<slug>` còn sống (TTL 15 phút nên danh sách tự rỗng). */
async function adminLockFail(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const items = [];
  try {
    const listed = await env.CZ_KV.list({ prefix: 'rl:lockfail:' });
    for (const k of (listed && listed.keys) || []) {
      const slug = String(k.name || '').slice('rl:lockfail:'.length);
      if (!slug) continue;
      const n = parseInt(await env.CZ_KV.get(k.name) || '0', 10) || 0;
      if (n > 0) items.push({ slug: slug, n: n });
    }
  } catch (e) {}
  items.sort((a, b) => b.n - a.n);
  return json({ ok: true, items: items, limit: LOCK_FAIL_LIMIT, windowSec: LOCK_FAIL_TTL },
    { cors, headers: { 'cache-control': 'no-store' } });
}
/* BẢNG TRA "mã bệnh → cách chữa". Mỗi mã là MỘT nguyên nhân Worker tự xác định
   được, nên 502 chỉ bảo đúng một việc cần làm. Sự cố 24/09: `missing:[]` (biến
   đủ cả) mà hint vẫn bảo "thêm SUPABASE_URL" → người dùng sửa mãi chỗ không
   hỏng. Từ đó lời khuyên phải theo mã bệnh, kèm luôn slug để lệnh chạy được. */
function overflowHintFor(code, slug) {
  const restore = 'python3 tools/push_to_kv.py --api https://<worker> --key <ADMIN_KEY> --only ' + slug;
  const secret = 'cd worker && npx wrangler secret put SUPABASE_SERVICE_ROLE';
  if (code === 'sb-table-empty') {
    /* sự cố 24/09: bảng TRỐNG THẬT (SQL Editor `select count(*)` = 0), không phải
       do RLS — nên phải bảo người dùng phân biệt bằng đúng câu đó trước, đừng
       đổ ngay cho khoá. */
    return 'Worker gọi được Supabase nhưng bảng ssochuz_blobs RỖNG. Phân biệt 2 bệnh bằng Supabase Dashboard '
      + '→ SQL Editor: `select count(*) from ssochuz_blobs;` (câu này bỏ qua Row Level Security). '
      + '(1) = 0 → bảng trống thật, khôi phục từ bản sao lưu trong repo: `' + restore + '` '
      + '(hoặc bỏ `--only` để đẩy cả 63 bộ). '
      + '(2) > 0 → dữ liệu còn đó nhưng API key bị RLS che: `' + secret + '` rồi dán khoá `sb_secret_…` '
      + '(Project Settings → API Keys → tab SECRET keys) — KHÔNG dùng `sb_publishable_…`/anon, '
      + 'rồi `cd worker && npx wrangler deploy`.';
  }
  if (code === 'sb-row-missing') {
    return 'Bảng ssochuz_blobs ĐỌC ĐƯỢC và đang có dữ liệu — chỉ đúng khoá này bị mất. Khôi phục từ bản sao '
      + 'lưu trong repo: `' + restore + '` (đẩy lại data/book/' + slug + '.json, Worker tự ghi lại overflow). '
      + 'Đối chiếu trước/sau bằng `--verify` (chỉ so sánh, không ghi). Biến môi trường KHÔNG có lỗi.';
  }
  if (code === 'sb-http') {
    return 'Supabase trả HTTP 401/403 hoặc lỗi: đặt lại `' + secret + '` bằng khoá SECRET của đúng project '
      + 'đang trỏ trong SUPABASE_URL.';
  }
  if (code === 'sb-unreachable' || code === 'sb-probe-error') {
    return 'Worker không gọi được SUPABASE_URL (DNS/sai URL/Outbound Fetch). Kiểm tra `SUPABASE_URL` trong '
      + 'worker/wrangler.toml hoặc Dashboard → Variables and Secrets.';
  }
  if (code === 'no-overflow') {
    return 'Chưa cấu hình overflow nào. Thêm `SUPABASE_URL` (Text) trong Dashboard → Settings → Variables and '
      + 'Secrets, hoặc `cd worker && npx wrangler deploy` (biến đã nằm trong wrangler.toml); rồi `' + secret + '`.';
  }
  return '';
}
/* HTTP 502 khi KV chỉ còn STUB mà Worker không lấy được bản đầy đủ (1.16.1).
   Vì sao phải nói rõ: sự cố 23/09 (`wrangler deploy` xoá biến SUPABASE_URL) làm
   cả 63 bộ unreadable mà lỗi chỉ ghi "không đọc được dữ liệu bộ (overflow?)" —
   không ai đoán được là thiếu biến nào, và /toc còn báo 404 "chưa có dữ liệu"
   khiến tưởng bộ bị xoá. Nay lỗi nêu TÊN biến thiếu + 2 cách chữa. */
function overflowFailResponse(cors, slug, detail) {
  const miss = (detail && detail.missing) || [];
  const codes = ((detail && detail.codes) || []).map(String);
  const tried = ((detail && detail.why) || []).slice(0, 3).map((s) => String(s).slice(0, 220));
  /* thiếu biến môi trường luôn thắng: không có biến thì chẩn đoán khác vô nghĩa */
  const pick = miss.length ? overflowHintFor('no-overflow', slug)
    : overflowHintFor(codes.find((c) => overflowHintFor(c, slug)) || '', slug);
  return json({
    ok: false,
    error: 'Không đọc được nội dung bộ "' + slug + '": dữ liệu nằm NGOÀI KV (overflow) mà Worker không lấy được'
      + (miss.length ? ' — thiếu biến ' + miss.join(', ') : ' — biến môi trường đã đủ, không thấy dữ liệu trong overflow') + '.',
    slug: slug,
    missing: miss,
    codes: codes,
    tried: tried,
    hint: pick || 'Đọc mục `tried` ở trên để biết nguyên nhân. Supabase báo RỖNG thì nghi '
      + 'SUPABASE_SERVICE_ROLE không phải khoá SECRET; bảng vẫn có dữ liệu thì khôi phục bằng `'
      + 'python3 tools/push_to_kv.py --api https://<worker> --key <ADMIN_KEY> --only ' + slug + '`.',
  }, { status: 502, cors });
}
/* GET /api/book/<slug> — bản công khai: tự bóc khóa, che chương khi chưa mở */
async function getBookPublic(req, env, cors) {
  const u = new URL(req.url);
  const slug = decodeURIComponent(u.pathname.replace(/^\/api\/book\//, ''));
  /* quản trị (X-Admin-Key đúng) luôn đọc được TRỌN bộ — kể cả khi đang khóa.
     Không có đường này, sửa chương cho bộ khóa là sửa trên vỏ rỗng và bấm
     Lưu sẽ ghi đè mất chương. Admin PHẢI đi thẳng KV, không qua cache biên:
     cache chung theo URL, để bản trọn vào đó là bộ khóa lộ ra cho người đọc
     khi cùng URL trúng cache. */
  if (authed(req, env)) {
    if (!env.CZ_KV) return noKV(cors);
    const raw = await env.CZ_KV.get('book:' + slug, { type: 'text' });
    if (raw == null) return json({ ok: false, error: 'chưa có dữ liệu cho khoá book:' + slug }, { status: 404, cors });
    const got = await materializeBookChecked(env, raw, slug);
    if (!got.book) return overflowFailResponse(cors, slug, got);
    const book = got.book;
    const ah = { ...JSONH, ...cors, 'cache-control': 'private, no-store', 'x-kv-key': 'book:' + slug };
    return new Response(JSON.stringify(book), { headers: ah });
  }
  return await edgeCached(req, cors, EDGE_TTL.book, async () => {
    if (!env.CZ_KV) return noKV(cors);
    /* Cùng bệnh với getKV(): destructure khi KV trả null ⇒ 500 thay vì 404,
       và trang đọc truyện trắng. Kiểm trước. */
    const gotMeta = await env.CZ_KV.getWithMetadata('book:' + slug, { type: 'text' }).catch(() => null);
    const value = gotMeta ? gotMeta.value : null;
    const metadata = gotMeta ? gotMeta.metadata : null;
    if (value == null) return json({ ok: false, error: 'chưa có dữ liệu cho khoá book:' + slug }, { status: 404, cors });
    const got = await materializeBookChecked(env, value, slug);
    /* KV có khoá mà không đọc được ⇒ 502 kèm tên biến thiếu (KHÔNG phải 404:
       bộ vẫn còn, chỉ là Worker mất đường lấy nội dung) */
    if (!got.book) return overflowFailResponse(cors, slug, got);
    const book = got.book;
    /* riêng tư / chưa xuất bản (F-002): ẩn ở MỌI đường đọc nội dung, không chỉ
       ở danh sách public. Admin đã đi nhánh riêng phía trên nên vẫn đọc được. */
    const entryPub = await readRegistryEntry(env, slug);
    if (entryPub && !isPubliclyListed(entryPub)) {
      return json({ ok: false, error: 'chưa có dữ liệu cho khoá book:' + slug }, { status: 404, cors });
    }
    /* bộ còn chương hẹn giờ: bản lưu chỉ sống 60 giây, đủ để chương lên sóng
       gần đúng mốc giờ (bản cũ: 300 giây; nếu để 1.800 giây như bộ thường thì
       chương hẹn giờ hiện trễ tới nửa tiếng — đúng thứ người viết cần nhất). */
    const ttl = bookPending(book) ? EDGE_TTL.pending : EDGE_TTL.book;
    const h = {
      ...JSONH, ...cors, 'cache-control': 'public, max-age=0, s-maxage=' + outerTTL(ttl), 'x-kv-key': 'book:' + slug,
      'x-cz-ttl': String(ttl),
    };
    if (metadata && metadata.etag) h.etag = metadata.etag;
    const pub = publicBookShape(book);
    /* chương Hội viên: redact NGAY TẠI ĐÂY — nội dung đầy đủ chỉ đi qua
       /api/book/<slug>/chapter/<n> (nhánh có kiểm tra membership). Mirror tĩnh
       data/book/*.json kéo từ endpoint này nên cũng tự sạch theo. */
    redactVipBook(book, pub);
    if (book && book.lock) {
      const exp = await verifyLockToken(env, slug, u.searchParams.get('token'), String((book.lock && book.lock.set) || ''));
      if (!exp) {
        /* chỉ trả vỏ: KHÔNG có chương, không synFull, không salt/hash — chỉ kèm
           `hint` (gợi ý công khai chủ web đặt, 1.23.0) cho nút "Quên mật mã?" */
        return new Response(JSON.stringify({ title: book.title || slug, slug: slug, locked: true, chapters: [], hint: lockHintOf(book) }), { headers: h });
      }
      /* đã mở bằng token: nội dung riêng của người đã biết mật mã — KHÔNG cho
         trình duyệt/service worker lưu (cache-control private, no-store). Cache
         biên vốn đã bỏ qua URL có token= (cacheKeyOf trả ''), nhưng header cũ
         vẫn là `public, s-maxage=…` và sw.js thì chép theo ĐƯỜNG DẪN ⇒ bản đầy đủ
         của bộ khóa nằm lại trong Cache Storage của máy sau khi đổi mật mã. */
      const out = Object.assign({}, pub, { locked: true, lockUntil: exp });
      delete out.lock;
      return new Response(JSON.stringify(out), { headers: Object.assign({}, h, { 'cache-control': 'private, no-store' }) });
    }
    return new Response(JSON.stringify(pub), { headers: h });
  });
}
/* số chương đang bị giữ (hẹn giờ chưa tới / ẩn) — dùng để chọn hạn cache */
function bookPending(book) {
  return (book && Array.isArray(book.chapters)) ? countPendingChapters(book.chapters) : 0;
}
/* ============================================================================
   ĐỌC 1 CHƯƠNG + MỤC LỤC NHẸ  (bản 1.16.0)
     GET /api/book/<slug>/toc            → đầu sách + DANH SÁCH TÊN chương
     GET /api/book/<slug>/chapter/<n>    → đầu sách + đúng 1 chương (n = vị trí
                                           1-based trong danh sách ĐANG HIỆN)
   ----------------------------------------------------------------------------
   Vì sao có: trang đọc cũ tải CẢ bộ cho mỗi lần mở chương — trung bình 334 KB,
   bộ lớn 1,4 MB (1.216 chương thật trong repo). Mỗi lượt mở chương = 1 lượt đọc
   KV + một lần JSON.parse cả bộ trong Worker (tốn CPU 10 ms/request của free
   tier). Hai đường này chỉ trả phần cần dùng (chương trung bình 18 KB) và lưu ở
   biên rất lâu (EDGE_TTL.chapter = 24 giờ) vì mọi lần ghi chương/đổi thứ tự/xoá
   đều purge đúng URL.
   · /api/book/<slug> GIỮ NGUYÊN — trang đọc vẫn có đường lùi khi Worker cũ chưa
     deploy, và RSS/admin vẫn dùng.
   · Truyện khoá mật mã: chưa có token hợp lệ → chỉ trả vỏ {locked:true}; có
     `?token=…` thì đi thẳng KV (BYPASS cache) — không để nội dung riêng của
     người này lọt vào bản lưu chung.
   · Chương đang bị giữ (hẹn giờ chưa tới / ẩn) KHÔNG trả nội dung, trả 404
     kèm lý do; mục lục cũng không liệt kê chúng.
   ========================================================================== */
function bookHead(book, pub, slug) {
  /* 25/12: mục lục mang cờ locked + freeLimit tính tại máy chủ — client không
     phải đoán lại luật (free_limit_override/expected chỉ máy chủ biết). */
  const types = (pub && Array.isArray(pub.chapters) ? pub.chapters : []).map(vipClassifyChapter);
  const headFreeLimit = vipFreeLimitFor(book, types.filter((x) => x === 'main').length);
  let headMainPos = 0;
  const list = (pub && Array.isArray(pub.chapters) ? pub.chapters : []).map((c, i) => {
    const ty = types[i];
    if (ty === 'main') headMainPos++;
    const it = { t: String((c && c.t) || '').trim() || ('Chương ' + (i + 1)) };
    if (ty === 'extra' || (ty === 'main' && headMainPos > headFreeLimit)) it.locked = true;
    return it;
  });
  const rawCouples = Array.isArray(book && book.couples) && book.couples.length
    ? book.couples.map((c) => String(c || '').trim()).filter(Boolean)
    : [];
  const res = {
    ok: true, slug: slug,
    title: String((book && book.title) || slug),
    author: String((book && book.author) || ''),
    couple: String((book && book.couple) || rawCouples.join(', ') || ''),
    syn: String((book && book.syn) || '').slice(0, 600),
    synFull: String((book && book.synFull) || ''),
    pending: bookPending(book),
    total: list.length,
    freeLimit: headFreeLimit,
    chapters: list,
  };
  if (rawCouples.length > 1) res.couples = rawCouples;
  return res;
}
/* HTTP 404 cho chương đang bị giữ — nói rõ vì sao để trang đọc báo đúng */
async function getBookChapterPublic(req, env, cors, slug, n, tocOnly) {
  const u = new URL(req.url);
  const admin = authed(req, env);
  const ttl = tocOnly ? EDGE_TTL.toc : EDGE_TTL.chapter;
  let membershipPrivate=false;
  const load = async () => {
    if (!env.CZ_KV) return noKV(cors);
    /* 1.16.1: phân biệt "chưa có bộ" (404) với "có mà không đọc được" (502).
       Bản 1.16.0 trả 404 cho CẢ HAI vì readBook trả null chung — đúng lúc mất
       biến SUPABASE_URL, 63 bộ đang có bỗng báo "chưa có dữ liệu". */
    const got = await readBookChecked(env, slug).catch((e) => ({ status: 'unreadable', book: null, missing: missingOverflowVars(env), why: [String((e && e.message) || e)] }));
    const book = got.book;
    if (!book) {
      if (got.status === 'unreadable') return overflowFailResponse(cors, slug, got);
      return json({ ok: false, error: 'chưa có dữ liệu cho khoá book:' + slug }, { status: 404, cors });
    }
    /* riêng tư / chưa xuất bản (F-002): ẩn cả mục lục lẫn chương — trả 404 giống
       "chưa có dữ liệu" để không lộ sự tồn tại. Admin vẫn đọc được. */
    if (!admin) {
      const entryPub = await readRegistryEntry(env, slug);
      if (entryPub && !isPubliclyListed(entryPub)) {
        return json({ ok: false, error: 'chưa có dữ liệu cho khoá book:' + slug }, { status: 404, cors });
      }
    }
    /* bộ khoá mật mã: chỉ trả khi token hợp lệ, và KHÔNG qua cache chung */
    if (book.lock) {
      const exp = await verifyLockToken(env, slug, u.searchParams.get('token'), String((book.lock && book.lock.set) || ''));
      if (!exp) {
        return json({ ok: false, locked: true, error: 'Truyện đang khoá mật mã.', slug: slug, hint: lockHintOf(book) },
          { status: 403, cors, headers: { 'cache-control': 'private, no-store' } });
      }
    }
    const pub = publicBookShape(book);
    const head = bookHead(book, pub, slug);
    const pending = bookPending(book);
    /* chương đang hẹn giờ/ẩn: bản lưu chỉ sống 60 giây để chương tự lên sóng */
    const useTtl = pending ? EDGE_TTL.pending : ttl;
    const h = {
      ...JSONH, ...cors, 'x-kv-key': 'book:' + slug, 'x-cz-ttl': String(useTtl),
      'cache-control': membershipPrivate ? 'private, no-store' : 'public, max-age=0, s-maxage=' + outerTTL(useTtl),
    };
    /* mục lục/chương của bộ ĐÃ MỞ bằng token: private, no-store — trình duyệt và
       service worker không được giữ bản đã mở (đổi mật mã là phải hết hiệu lực) */
    if (book.lock) h['cache-control'] = 'private, no-store';
    if (tocOnly) return new Response(JSON.stringify(head), { headers: h });
    const total = head.total;
    if (!(n >= 1) || n > total) {
      return json({ ok: false, error: 'Bộ này chỉ có ' + total + ' chương đang hiện.', slug: slug, total: total }, { status: 404, cors });
    }
    /* chương gốc bị giữ (ẩn/hẹn giờ) nằm TRƯỚC vị trí n đang hỏi → khi chương
       đó lên sóng, đánh số vị trí đổi. Muốn biết vị trí n ứng với chương nào
       thì phải bỏ đúng những chương đang bị giữ, giống publicBookShape. */
    const vis = [];
    book.chapters.forEach((c, i) => { if (!isChapterPending(c)) vis.push({ c: c, i: i }); });
    if (!vis.length) return json({ ok: false, error: 'Bộ này chưa có chương nào đang hiện.' }, { status: 404, cors });
    const hit = vis[Math.min(n, vis.length) - 1];
    const ch = hit.c;
    /* Main chapters use one-third free preview; prologue is free, extras are VIP-only.
       Crucially this branch runs before serialization, so locked full HTML never leaves the Worker. */
    /* 25/12: luật phân loại + ngưỡng dồn về vipClassifyChapter/vipFreeLimitFor
       (một nguồn với /api/book redact + mirror) — đồng thời vá regex NFD cũ bị
       escape kép khiến tiêu đề có dấu không bao giờ khớp. */
    const chapterType=vipClassifyChapter(ch), prologue=chapterType==='prologue', extra=chapterType==='extra';
    const mains=vis.filter(x=>vipClassifyChapter(x.c)==='main');
    const freeLimit=vipFreeLimitFor(book, mains.length);
    const mainPos=mains.findIndex(x=>x.i===hit.i)+1, lockedByRule=extra||(!prologue&&mainPos>freeLimit);
    let vip=false;
    /* Anonymous readers never touch DO. Free/prologue chapters stay in shared edge cache. */
    if(!admin&&lockedByRule&&env.MEMBERSHIP_DO){const a=await userFromReq(req,env); if(a.user?.uid){const memberUid=await membershipUid(env,a.user.uid); const mr=await env.MEMBERSHIP_DO.get(env.MEMBERSHIP_DO.idFromName('membership-ledger')).fetch('https://ledger/vip?uid='+encodeURIComponent(memberUid)); vip=!!(await mr.json()).active;}}
    const blocked=!admin&&lockedByRule&&!vip;
    if(lockedByRule&&!admin) membershipPrivate=true;
    if(blocked){
      const preview=vipPreviewHtml(ch&&ch.html);
      const h={...JSONH,...cors,'cache-control':'private, no-store','x-cz-cache':'BYPASS'};
      return new Response(JSON.stringify({...head,index:Math.min(n,vis.length),sourceIndex:hit.i,chapter:{t:String((ch&&ch.t)||'').trim(),html:preview},locked:true,freeLimit,chapterType:extra?'extra':(prologue?'prologue':'main')}),{status:200,headers:h});
    }
    /* 26/12/2026: bản TRỌN của chương khoá (mở nhờ gói Hội viên) cũng phải
       private,no-store — bug cũ: `h` dựng từ đầu load() lúc membershipPrivate
       còn false nên bản trọn mang public,s-maxage, lọt được vào cache chung
       và cache trình duyệt/SW của máy dùng chung. */
    if(membershipPrivate) h['cache-control']='private, no-store';
    const out = Object.assign({}, head, {
      index: Math.min(n, vis.length),
      sourceIndex: hit.i,
      at: chapterAtMs(ch) ? new Date(chapterAtMs(ch)).toISOString() : '',
      chapter: { t: String((ch && ch.t) || '').trim(), html: String((ch && ch.html) || '') },
      nextAt: nextScheduleMs(book.chapters) ? new Date(nextScheduleMs(book.chapters)).toISOString() : '',
    });
    return new Response(JSON.stringify(out), { headers: h });
  };
  if (admin || slug.indexOf('private-') === 0) {
    /* quản trị / truyện riêng tư: đi thẳng KV, không cache biên */
    const raw = await load();
    try { raw.headers.set('x-cz-cache', 'BYPASS'); } catch (e) {}
    return raw;
  }
  /* Auth-dependent chapter output must never enter shared edge cache (including locked previews). */
  /* 26/12/2026: phép kiểm `membershipPrivate` cũ chạy TRƯỚC load() — mà biến
     này chỉ được gán BÊN TRONG load(), nên luôn false: người có gói vẫn đi
     qua edgeCached và bản trọn chương VIP có thể nằm lại cache chung theo URL
     cho khách đọc ké. Nay: cứ có Authorization là đi thẳng KV, không đọc/ghi
     cache chung. Client chỉ gắn Bearer khi gặp chương khoá (xem CZ.chapter)
     nên chương tự do của khách vẫn trúng cache biên như cũ. */
  if (req.headers.get('authorization')) {
    const raw = await load();
    try { raw.headers.set('x-cz-cache', 'BYPASS'); } catch (e) {}
    return raw;
  }
  return await edgeCached(req, cors, ttl, load);
}
/* Bản công khai của 1 bộ: BỎ chương chưa tới giờ hẹn và chương đang Ẩn.
   Vì sao lọc ở Worker chứ không ở trang đọc: giấu nội dung ở phía trình duyệt
   là giấu bằng niềm tin — ai mở DevTools cũng đọc được chương chưa tới giờ. */
/* ============================================================================
   KHOÁ CHƯƠNG HỘI VIÊN — LUẬT DUY NHẤT (25/12/2026)
   ----------------------------------------------------------------------------
   Trước đây luật phân loại + ngưỡng miễn phí chỉ nằm INLINE trong
   getBookChapterPublic, nên /api/book/<slug> (bộ đầy đủ) trả TRỌN nội dung
   chương khoá cho bất kỳ ai — và mirror tĩnh data/book/*.json (sinh bởi
   tools/pull_from_kv.py từ chính endpoint đó) cũng rò theo. Nay luật được
   tách ra đây, export cho tools/tests dùng CHUNG một nguồn, và /api/book
   redact mọi chương khoá trước khi serialize.
   Kèm vá lỗi thật: regex NFD cũ bị escape kép (\\u0300) nên tiêu đề tiếng
   Việt có dấu ("Lời mở đầu", "Ngoại truyện") không bao giờ khớp từ khoá —
   ngoại truyện bị xếp nhầm thành chương chính. */
function vipClassifyChapter(c) {
  const explicit = String((c && c.chapter_type) || '').toLowerCase();
  if (['prologue', 'extra', 'main'].includes(explicit)) return explicit;
  /* đ/Đ không phải dấu tổ hợp — NFD không tách, phải tự đổi ("mở đầu" →
     "mo đau" lệch khoá "mo dau"; lỗi tồn tại từ bản inline cũ). */
  const t = String((c && c.t) || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
  if (/loi mo dau|mo dau|prologue|mo man|van an|gioi thieu/.test(t)) return 'prologue';
  if (/ngoai truyen|phien ngoai|extra|special|bonus/.test(t)) return 'extra';
  return 'main';
}
function vipFreeLimitFor(book, mainCount) {
  const override = Number(book && book.free_limit_override);
  const expected = Number(book && book.expected_main_chapters);
  /* status trong kho ghi CÓ DẤU ("Hoàn thành") — regex không dấu cũ không bao
     giờ khớp nên mọi bộ đều bị tính là "đang cập nhật" (ngưỡng min(mains,5)).
     Chuẩn hoá NFD + đ→d trước khi so, như tiêu đề chương. */
  const st = String((book && (book.status || book.state)) || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
  const updating = !/hoan thanh|completed|complete/.test(st);
  return Number.isFinite(override) && override > 0 ? Math.floor(override)
    : updating ? (Number.isFinite(expected) && expected > 0 ? Math.max(2, Math.floor(expected / 3)) : Math.min(mainCount, 5))
    : (mainCount <= 2 ? mainCount : Math.max(2, Math.floor(mainCount / 3)));
}
function vipPreviewHtml(html) {
  /* chương trong kho dùng cả <p> lẫn <div> làm khối đoạn — bản cũ chỉ bắt <p>
     nên truyện soạn bằng <div> có "đoạn xem thử" rỗng. */
  const paras = String(html || '').match(/<(?:p|div)\b[^>]*>[\s\S]*?<\/(?:p|div)>/gi) || [];
  return paras.slice(0, 3).join('');
}
/* Redact TRÊN pub (đã lọc chương pending): chương khoá chỉ còn 3 đoạn đầu +
   locked:true; trả kèm freeLimit để client khỏi đoán. KHÔNG đụng bản gốc. */
function redactVipBook(book, pub) {
  if (!pub || !Array.isArray(pub.chapters)) return pub;
  const types = pub.chapters.map(vipClassifyChapter);
  const freeLimit = vipFreeLimitFor(book, types.filter((x) => x === 'main').length);
  let mainPos = 0;
  pub.chapters = pub.chapters.map((c, i) => {
    const ty = types[i];
    if (ty === 'main') mainPos++;
    const locked = ty === 'extra' || (ty === 'main' && mainPos > freeLimit);
    if (!locked) return c;
    return Object.assign({}, c, { html: vipPreviewHtml(c && c.html), locked: true });
  });
  pub.freeLimit = freeLimit;
  return pub;
}
function publicBookShape(book) {
  if (!book || typeof book !== 'object') return book;
  const out = Object.assign({}, book);
  if (!Array.isArray(book.chapters)) return out;
  const pending = countPendingChapters(book.chapters);
  out.chapters = book.chapters.filter((c) => !isChapterPending(c));
  if (pending) out.pendingChapters = pending;   /* số chương đang chờ — web đọc bỏ qua */
  return out;
}

/* POST /api/lock { slug, password, remember? } — nhập mật mã → token
   6 giờ (hoặc 30 ngày khi remember:true — "ghi nhớ trên thiết bị này").
   Mật mã được TRIM hai đầu trước khi so (1.23.0): setLock vốn trim khi đặt,
   nhưng postLock thì không — dán từ Zalo/Telegram hay kèm một xuống dòng là
   gõ đúng vẫn báo "không đúng". Đáp ứng lỗi 403 kèm `hint` (gợi ý chủ web đặt,
   nếu có) để cổng nhập hiện ngay sau lần sai đầu. */
async function postLock(req, env, cors) {
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const slug = cleanSlug(body.slug);
  const pw = String(body.password == null ? '' : body.password).trim();
  const remember = body.remember === true || body.remember === 1;
  const noStore = { cors, headers: { 'cache-control': 'private, no-store' } };
  if (!slug) return json({ ok: false, error: 'thiếu slug hợp lệ' }, { status: 400, cors });
  if (!pw) return json({ ok: false, error: 'Nhập mật mã để mở truyện.' }, Object.assign({ status: 400 }, noStore));
  if (!await rateLimit(env, 'rl:lock:' + hash(clientIp(req) || 'x') + ':' + slug, 20, 900)) {
    return json({ ok: false, error: 'Quá nhiều lần thử. Vui lòng quay lại sau 15 phút.' }, { status: 429, cors, headers: { 'cache-control': 'private, no-store' } });
  }
  const gotBook = await readBookChecked(env, slug);
  if (!gotBook.book && gotBook.status === 'unreadable') return overflowFailResponse(cors, slug, gotBook);
  const book = gotBook.book;
  const rec = book && book.lock;
  if (!rec || !Array.isArray(rec.salt) || !Array.isArray(rec.hash)) {
    return json({ ok: false, error: 'Truyện này không yêu cầu mật mã.' }, { status: 400, cors, headers: { 'cache-control': 'private, no-store' } });
  }
  /* trần theo BỘ (mọi IP cộng dồn, chỉ tính lần sai) — xem LOCK_FAIL_LIMIT */
  if (!await lockFailAllow(env, slug)) {
    return json({ ok: false, error: 'Bộ này vừa có quá nhiều lần nhập sai. Vui lòng quay lại sau 15 phút.', retryAfter: lockFailRetryAfter(slug) },
      Object.assign({ status: 429 }, noStore));
  }
  let diff = 0;
  /* luôn chạy PBKDF2 đủ vòng dù mật khẩu quá dài — giữ thời gian phản hồi đều */
  const got = await pbkdf2Bits(pw.slice(0, 256), new Uint8Array(rec.salt));
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ rec.hash[i];
  if (diff) {
    const n = await lockFailNote(env, slug, req);
    return json({ ok: false, error: 'Mật mã không đúng.', hint: lockHintOf(book), triesLeft: Math.max(0, LOCK_FAIL_LIMIT - n) },
      Object.assign({ status: 403 }, noStore));
  }
  const ttl = remember ? LOCK_TTL_REMEMBER : LOCK_TTL;
  const token = await makeLockToken(env, slug, String(rec.set || ''), ttl);
  return json({ ok: true, token: token, exp: Math.floor(Date.now() / 1000) + ttl, remember: remember, ttl: ttl }, noStore);
}
/* cờ `lock:1` trong registry — chỉ CỜ để thẻ truyện hiện huy hiệu + trang đọc
   biết phải chặn; mật mã/băm KHÔNG bao giờ nằm trong registry công khai. */
async function setLockFlag(env, slug, on) {
  if (!env.CZ_KV || !slug) return;
  const reg = (await env.CZ_KV.get('registry', { type: 'json' })) || { lib: [] };
  if (!Array.isArray(reg.lib)) return;
  const n = reg.lib.find((x) => x && x.slug === slug);
  if (!n) return;
  const was = n.lock ? 1 : 0, now = on ? 1 : 0;
  if (was === now) return;
  if (now) n.lock = 1; else delete n.lock;
  reg.rev = new Date().toISOString().slice(0, 16).replace('T', ' ');
  await env.CZ_KV.put('registry', registryJSON(reg), { metadata: { saved: new Date().toISOString(), rev: reg.rev } });
  regEntryCacheDrop();
}
/* POST /api/lock/set { slug, password, hint? } (quản trị) — password rỗng = bỏ
   khóa. `hint` (≤ 120 ký tự, tuỳ chọn) là gợi ý khi quên mật mã, lưu cùng lúc
   với mật mã; giữ nguyên gợi ý cũ khi đổi mật mã mà không gửi hint.
   1.23.0: KHÔNG gửi trường `password` (và bộ đang khóa) + có `hint` = chỉ sửa
   gợi ý, mật mã giữ nguyên — "thiếu trường" khác "trường rỗng" (rỗng = bỏ khóa). */
async function setLock(req, env, cors, org) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const slug = cleanSlug(body.slug);
  if (!slug) return json({ ok: false, error: 'thiếu slug hợp lệ' }, { status: 400, cors });
  const gotLock = await readBookChecked(env, slug);
  /* không đọc được bộ thì KHÔNG khoá: khoá là ghi lại book, ghi trên vỏ rỗng
     là xoá sạch chương (1.16.1) */
  if (!gotLock.book) {
    if (gotLock.status === 'unreadable') return overflowFailResponse(cors, slug, gotLock);
    return json({ ok: false, error: 'Bộ chưa có trên KV — nạp dữ liệu lên KV trước khi khóa.' }, { status: 404, cors });
  }
  const book = gotLock.book;
  const hasPw = Object.prototype.hasOwnProperty.call(body, 'password') && body.password != null;
  const pw = String(hasPw ? body.password : '').trim();
  const hasHint = Object.prototype.hasOwnProperty.call(body, 'hint') && body.hint != null;
  const hint = lockHintOf({ lock: { hint: hasHint ? String(body.hint) : '' } });
  /* chỉ sửa gợi ý: bộ đang khóa, KHÔNG có trường mật mã nhưng có hint. (Gửi cả
     password rỗng lẫn hint vẫn là BỎ KHÓA như trước — trường rỗng là bỏ khóa.) */
  if (!hasPw && hasHint && book.lock) {
    if (hint) book.lock.hint = hint; else delete book.lock.hint;
    await persistBook(env, slug, book);
    await logAct(env, (hint ? 'đặt gợi ý mật mã ' : 'xoá gợi ý mật mã ') + slug, req, { kind: 'bao-mat', target: slug });
    await edgePurge(org + '/api/book/' + encodeURIComponent(slug));
    await purgeChapterCache(org, encodeURIComponent(slug), 0, true);
    return json({ ok: true, slug: slug, locked: true, hint: hint }, { cors });
  }
  if (!pw) {
    if (book.lock) {
      delete book.lock;
      await persistBook(env, slug, book);
    }
    /* lỗi ghi cờ KHÔNG được chặn purge: nội dung đã đổi, cache biên phải xoá
       (cờ hỏng chỉ mất huy hiệu trên thẻ — không làm lộ nội dung) */
    try { await setLockFlag(env, slug, 0); } catch (e) {}
    await logAct(env, 'bỏ khóa ' + slug, req, { kind: 'bao-mat', target: slug });
    await edgePurge(org + '/api/book/' + encodeURIComponent(slug), org + '/api/registry');
    await purgeChapterCache(org, encodeURIComponent(slug), 0, true);
    return json({ ok: true, slug: slug, locked: false }, { cors });
  }
  if (pw.length < 8 || pw.length > 256) {
    return json({ ok: false, error: 'Mật mã cần từ 8 đến 256 ký tự.' }, { status: 400, cors });
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hashb = await pbkdf2Bits(pw, salt);
  const prevHint = hasHint ? hint : lockHintOf(book);
  book.lock = { salt: Array.from(salt), hash: Array.from(hashb), set: new Date().toISOString() };
  if (prevHint) book.lock.hint = prevHint;
  await persistBook(env, slug, book);
  /* như trên: book.lock đã ghi là nội dung ĐÃ khóa — dù ghi cờ registry lỗi
     cũng vẫn purge cache biên ngay (lần lưu sau sẽ tự ghi lại cờ) */
  try { await setLockFlag(env, slug, 1); } catch (e) {}
  await logAct(env, 'khóa/đổi mật mã ' + slug, req, { kind: 'bao-mat', target: slug });
  await edgePurge(org + '/api/book/' + encodeURIComponent(slug), org + '/api/registry');
  await purgeChapterCache(org, encodeURIComponent(slug), 0, true);
  return json({ ok: true, slug: slug, locked: true }, { cors });
}

/* ============================================================================
   ẢNH TRONG CHƯƠNG + ẢNH BÌA — lưu base64 đã nén trên KV, key `img:<id>`
   ----------------------------------------------------------------------------
   Web là trang tĩnh nên ảnh upload phải sống trên KV. Trình duyệt NÉN ảnh
   (WebP, tối đa ~1400px) rồi gửi base64; Worker chỉ kiểm kiểu + kích thước.
   URL /api/img/<id> là "immutable" (id ngẫu nhiên) → cache 1 năm không lo ảnh
   cũ dính khi đổi ảnh (đổi ảnh = id mới = URL mới).
   ========================================================================== */
async function postImage(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  if (!await rateLimit(env, 'rl:img:' + hash(clientIp(req) || 'x'), 120, 3600)) {
    return json({ ok: false, error: 'Lên ảnh hơi nhanh — thử lại sau ít phút.' }, { status: 429, cors });
  }
  const body = await req.json().catch(() => ({}));
  const type = String(body.type || '');
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(type) < 0) {
    return json({ ok: false, error: 'Chỉ nhận JPEG, PNG hoặc WebP.' }, { status: 400, cors });
  }
  const data = String(body.data || '').replace(/^data:[^;,]+;base64,/, '').replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]{16,}={0,2}$/.test(data)) {
    return json({ ok: false, error: 'Dữ liệu ảnh không hợp lệ.' }, { status: 400, cors });
  }
  if (data.length > 11 * 1024 * 1024) {
    return json({ ok: false, error: 'Ảnh quá lớn — giảm kích thước rồi thử lại (giới hạn ~8 MB).' }, { status: 413, cors });
  }
  const kind = String(body.kind || '').trim().toLowerCase();
  /* base64: 4 ký tự → 3 byte (bỏ ký tự đệm '=' — chính nó làm cách tính
     naob 0.75 bị thừa 1–2 byte với ảnh thật) */
  const bytesIn = Math.floor(data.replace(/=+$/, '').length * 3 / 4);
  /* ID do trình duyệt đặt theo NỘI DUNG ảnh (hash) → dán lại cùng một ảnh
     không tốn thêm chỗ: thấy khoá `img:<id>` đã có thì trả luôn URL cũ.
     Bản cũ dùng UUID ngẫu nhiên nên mỗi lần upload là một bản sao mới. */
  const wantId = String(body.id || '').trim().toLowerCase();
  const hashedId = /^[a-z0-9][a-z0-9-]{9,63}$/.test(wantId) ? wantId : '';
  if (hashedId) {
    const existed = await readImage(env, hashedId).catch(() => null);
    if (existed) {
      return json({
        ok: true, id: hashedId, url: existed.url || ('/api/img/' + hashedId),
        bytes: bytesIn, overflow: existed.url ? 'supabase-storage' : '', dedupe: true,
      }, { cors });
    }
  }
  const id = hashedId || ((typeof crypto.randomUUID === 'function') ? crypto.randomUUID()
    : 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  let stored;
  try {
    if (kind === 'cover') stored = await persistCover(env, id, data, type);
    else stored = await persistChapterImage(env, id, data, type);
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e) }, { status: 502, cors });
  }
  await logAct(env, 'lên ảnh ' + (kind === 'cover' ? 'bìa ' : '') + id.slice(0, 8) + '… (' + Math.max(1, Math.round(stored.bytes / 1024)) + ' KB)', req, { kind: 'anh', target: id });
  const url = stored.url || ('/api/img/' + id);
  return json({ ok: true, id: id, url, bytes: stored.bytes, overflow: stored.overflow || '', dedupe: false }, { cors });
}
async function getImage(req, env, cors, id) {
  if (!env.CZ_KV) return noKV(cors);
  return await edgeCached(req, cors, 31536000, async () => {
    const img = await readImage(env, id);
    if (!img) return json({ ok: false, error: 'không tìm thấy ảnh' }, { status: 404, cors });
    if (img.url && /^https:\/\//i.test(img.url)) {
      return new Response(null, {
        status: 302,
        headers: {
          ...cors,
          location: img.url,
          'cache-control': 'public, max-age=86400',
          'x-kv-key': 'img:' + id,
        },
      });
    }
    if (img.data == null) return json({ ok: false, error: 'không tìm thấy ảnh' }, { status: 404, cors });
    const h = {
      ...cors,
      'content-type': img.type || 'image/webp',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-kv-key': 'img:' + id,
    };
    return new Response(bytesFromB64(img.data), { headers: h });
  });
}

/* ============================================================================
   KIỂM KHO DỮ LIỆU KV (GET /api/admin/kv) — cho tab Kiểm tra dữ liệu
   ----------------------------------------------------------------------------
   Nhóm theo tiền tố khoá, đếm số khoá + tổng byte (từ metadata.bytes khi có).
   Dùng để trả lời "dữ liệu đang phình ở đâu, phần nào nên dọn".
   ========================================================================== */
async function kvAudit(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const groups = {};
  let totalKeys = 0, totalBytes = 0, unknown = 0;
  const add = (name, meta) => {
    const pre = String(name || '').split(':')[0] || 'other';
    const g = groups[pre] || (groups[pre] = { keys: 0, bytes: 0, unknownBytes: 0 });
    g.keys++;
    totalKeys++;
    const b = meta && meta.bytes;
    if (typeof b === 'number' && b >= 0) { g.bytes += b; totalBytes += b; }
    else { g.unknownBytes++; unknown++; }
  };
  let cursor;
  let writesToday = 0;
  const today = dayStr();
  for (let guard = 0; guard < 60; guard++) {
    const l = await env.CZ_KV.list({ limit: 1000, cursor });
    (l.keys || []).forEach((k) => {
      add(k.name, k.metadata);
      /* đếm lượt ghi HÔM NAY cho quota: key nào có mốc ghi (metadata.saved của
         book/registry, metadata.at của ảnh) đúng hôm nay tính 1 lần ghi */
      const stamp = (k.metadata && (k.metadata.saved || k.metadata.at)) || '';
      if (String(stamp).slice(0, 10) === today) writesToday++;
    });
    cursor = l.list_complete ? null : l.cursor;
    if (!cursor) break;
  }
  /* các thao tác không có metadata (lock/vote/import/sync/xoá bình luận…) đều
     ghi vào `log` — mỗi mục log hôm nay tính thêm 1 lượt ghi */
  try {
    const logs = (await env.CZ_KV.get('log', { type: 'json' })) || [];
    logs.forEach((x) => { if (String((x && x.at) || '').slice(0, 10) === today) writesToday++; });
  } catch (e) {}
  const order = ['book', 'img', 'cmt', 'voters', 'rateagg', 'stats_cache', 'registry', 'log', 'push', 'rl', 'seenview', 'other'];
  const out = [];
  const push = (p) => { const g = groups[p]; if (g) { out.push(Object.assign({ prefix: p }, g)); delete groups[p]; } };
  order.forEach(push);
  Object.keys(groups).forEach(push);
  const reads = kvReadSnapshot(env);
  return json({
    ok: true, keys: totalKeys, bytes: totalBytes, unknownBytes: unknown, groups: out,
    writesToday: Math.min(writesToday, 5000), lastReset: today + 'T00:00:00.000Z', quotaSupported: true,
    /* A2: lượt ĐỌC KV ước lượng trong ngày — cùng chỗ với số ghi để trang quản
       trị hiện một dòng "đang dùng bao nhiêu" thay vì chỉ nhìn phần ghi. */
    readsToday: reads.readsToday, readBudget: reads.readBudget,
    readWarn: reads.readWarn, readCritical: reads.readCritical, readSource: reads.readSource,
    /* 24/11/2026: breakdown THEO KHOÁ — biết thứ gì đang ăn hạn mức thay vì
       chỉ biết tổng. Cùng nguồn với /api/health. */
    byKey: reads.byKey, listsToday: reads.listsToday, listBudget: reads.listBudget,
  }, { cors });
}

async function putKV(req, env, key, cors, label) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  let body = await req.text();
  if (new TextEncoder().encode(body).length > 24 * 1024 * 1024) return json({ ok: false, error: 'dữ liệu quá lớn (>24MB)' }, { status: 413, cors });
  let parsed;
  try { parsed = JSON.parse(body); } catch (e) { return json({ ok: false, error: 'JSON lỗi: ' + e.message }, { status: 400, cors }); }
  /* dọn dòng rác TRƯỚC hàng rào "ghi rỗng đè lên kho có sách": bản chỉ toàn
     dòng rác cũng là bản rỗng, phải bị chặn như lib: [] */
  let cleaned = { total: 0 };
  if (key === 'registry' && parsed && typeof parsed === 'object') {
    const c = cleanRegistry(parsed);
    parsed = c.reg; cleaned = c.dropped;
  }
  /* tối ưu registry: tự bóc các trường CŨ/trùng lặp mỗi lần ghi — KV tự lành
     sau lần lưu đầu tiên. `postId` là di sản Blogger/Firebase cũ (không nơi
     nào đọc nữa); `count`/`canRead` là bản sao của `countLabel` + số chương
     (mọi trang tự tính lại qua CZ.norm). */
  if (key === 'registry' && parsed && Array.isArray(parsed.lib)) {
    parsed.lib.forEach((n) => {
      if (n && typeof n === 'object') { delete n.postId; delete n.count; delete n.canRead; }
    });
  }
  /* CHẶN GHI ĐÈ MẤT DỮ LIỆU (23/09): admin cũ đọc registry bản public đã lọc
     rồi PUT lại → mỗi lần lưu là một lần xoá sách khỏi KV, rỗng dần tới
     {lib: []} khiến trang tác giả/couple báo “Chưa tải được dữ liệu”. Nay từ
     chối ghi bản rỗng đè lên kho đang có sách, trừ khi client gửi kèm
     force:true (chỉ luồng “xoá bộ” đã gõ slug xác nhận mới gửi). */
  if (key === 'registry' && parsed && Array.isArray(parsed.lib) && parsed.lib.length === 0 && parsed.force !== true) {
    let cur = null;
    try { cur = await env.CZ_KV.get('registry', { type: 'json' }); } catch (e) { cur = null; }
    if (cur && Array.isArray(cur.lib) && cur.lib.length) {
      return json({ ok: false, error: 'từ chối ghi registry rỗng đè lên ' + cur.lib.length + ' bộ đang có — hãy đọc lại registry đầy đủ (kèm ADMIN_KEY) rồi lưu lại, hoặc dùng Khôi phục backup' }, { status: 400, cors });
    }
  }
  if (parsed && typeof parsed === 'object') delete parsed.force;
  /* KHÔNG CHO BẢN CŨ TRONG RAM CỦA ADMIN KÉO LÙI registry.
     Sự cố 19–21/11: admin mở trang (RAM giữ bản cũ) → đăng chương mới (Worker
     ghi đúng 7 chương, ngày 21/11) → bấm "Lưu bộ" ⇒ client PUT cả registry cũ
     ⇒ số chương về 6 và NGÀY VỀ 15/11. Người dùng thấy "ngày vẫn sai" dù dữ
     liệu trên KV đã đúng. Chặn ở đây vì client có thể là bản cũ chưa vá, hoặc
     một tab quên tải lại.
     Luật: `updated` chỉ tiến; `chapters`/`countLabel`/`pending` lấy theo bản
     đang có trên KV (Worker đếm từ bản lưu chương nên đó là sự thật). Ngoại lệ
     duy nhất: client gửi kèm `rev` MỚI HƠN — lúc đó chính client vừa đọc lại
     registry và có quyền ghi đè thật (đổi tên bộ, xoá bộ, sửa tay số chương). */
  if (key === 'registry' && parsed && Array.isArray(parsed.lib)) {
    let cur = null;
    try { cur = await env.CZ_KV.get('registry', { type: 'json' }); } catch (e) { cur = null; }
    if (cur && Array.isArray(cur.lib) && cur.lib.length) {
      const bySlug = {};
      cur.lib.forEach((m) => { if (m && m.slug) bySlug[String(m.slug)] = m; });
      let kept = 0;
      parsed.lib.forEach((m) => {
        if (!m || !m.slug) return;
        const kv = bySlug[String(m.slug)];
        if (!kv) return;
        const kvDay = String(kv.updated || '').slice(0, 10);
        if (kvDay && kvDay > String(m.updated || '').slice(0, 10)) { m.updated = kvDay; kept++; }
        if (Number.isFinite(Number(kv.chapters)) && Number(m.chapters) !== Number(kv.chapters)) { m.chapters = Number(kv.chapters); kept++; }
        if (kv.countLabel && String(m.countLabel || '') !== String(kv.countLabel)) { m.countLabel = String(kv.countLabel); kept++; }
        if (Number.isFinite(Number(kv.pending)) && Number(m.pending) !== Number(kv.pending)) { m.pending = Number(kv.pending); kept++; }
        /* chương mới nhất: bản RAM cũ (hoặc client chưa biết trường này) không
           được xoá mất “Chương 1” của bộ — mục “Mới cập nhật” lại in “Chương 2”. */
        if (kv.lastChapter && JSON.stringify(m.lastChapter || null) !== JSON.stringify(kv.lastChapter)) { m.lastChapter = kv.lastChapter; kept++; }
      });
      if (kept) parsed._healed = kept;
    }
  }
  if (key === 'registry') body = registryJSON(parsed);
  const bytes = new TextEncoder().encode(body).length;
  const saved = new Date().toISOString();
  await env.CZ_KV.put(key, body, { metadata: { saved, rev: parsed.rev || '', bytes } });
  if (key === 'registry') sbPinReset(env);       // ghim Supabase (nếu đổi) có hiệu lực ngay
  if (key === 'registry') regEntryCacheDrop();   // trạng thái xuất bản đổi → hạ cache entry
  if (label) await logAct(env, label, req, { kind: key === 'registry' ? 'registry' : 'he-thong', target: key });
  const extra = key === 'registry' && cleaned.total ? { dropped: cleaned } : {};
  return json(Object.assign({ ok: true, key, bytes, saved }, extra), { cors });
}

/* ============================================================================
   SỐ CHƯƠNG LUÔN KHỚP VỚI CHƯƠNG THẬT
   ----------------------------------------------------------------------------
   Bệnh cũ: sửa file JSON trên GitHub (30/30 → 29/29) nhưng web vẫn hiện 30, vì
   web đọc registry TRÊN KV trước, file trong repo chỉ là đường dự phòng. Con số
   trong registry lại là bản chép tay nên dễ lệch với số chương thật của bộ.
   Cách chữa: (1) mỗi lần ghi 1 bộ, Worker tự đếm lại chương và sửa registry;
   (2) có nút POST /api/recount để quét toàn bộ KV một lần;
   (3) web tự đối chiếu số chương thật khi mở bộ truyện (cz-app.js → reconcile).
   ============================================================================ */
function chapLen(book) {
  if (!book) return null;
  /* đếm theo chương ĐANG HIỆN: chương hẹn giờ chưa tới mốc hoặc đang Ẩn không
     được tính vào “N chương” mà độc giả thấy (trước đây đếm hết nên web hiện
     31 chương trong khi chỉ đọc được 30). */
  if (Array.isArray(book.chapters)) return countVisibleChapters(book.chapters);
  if (typeof book.chapters === 'number') return book.chapters; /* stub overflow */
  return null;
}
/* Chương ĐANG HIỆN mới nhất của bộ → ghi vào registry (`lastChapter`) để các
   danh sách ngoài web — trước hết là mục “Mới cập nhật” — gọi đúng chương vừa
   lên sóng. Trả null khi bộ chưa có chương nào đang hiện (chỉ toàn nháp/ẩn).
   `no` là số bóc được từ tên (“Chương 12”, “Chap 3.5”, số La Mã); 0 khi tên
   không mang số (“Mở đầu”, “Ngoại truyện: Tết”) — web sẽ in nguyên tên. */
function lastVisibleChapterOf(book) {
  const list = book && Array.isArray(book.chapters) ? book.chapters : null;
  if (!list) return null;
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i];
    if (!c || isChapterPending(c)) continue;
    const info = parseChapterTitle(String(c.t || ''));
    return { t: String(c.t || '').trim().slice(0, 300), no: info.has ? info.no : 0 };
  }
  return null;
}
/* Ghi chương mới nhất vào một dòng registry. Trả true khi có gì đổi (caller
   dựa vào đó để biết có phải ghi registry không). KHÔNG xoá `lastChapter` khi
   không đọc được mảng chương (bộ nằm ở kho overflow, bản KV chỉ còn số chương):
   thiếu dữ liệu không có nghĩa là bộ hết chương — xoá oan là mục “Mới cập
   nhật” lại in “Chương 2”. */
function setLastChapter(n, book) {
  if (!n || typeof n !== 'object') return false;
  const readable = !!(book && Array.isArray(book.chapters));
  const next = readable ? lastVisibleChapterOf(book) : null;
  const was = JSON.stringify(n.lastChapter || null);
  const now = JSON.stringify(next);
  if (was === now) return false;
  if (next) n.lastChapter = next;
  else if (readable) delete n.lastChapter;
  else return false;
  return true;
}
/* Thông tin hàng đợi hẹn giờ của 1 bộ — ghi vào registry để tab Chương và
   danh sách bộ biết đang có chương chờ lên sóng mà KHÔNG phải tải full HTML. */
function scheduleMetaOf(book) {
  const chapters = book && Array.isArray(book.chapters) ? book.chapters : [];
  const next = nextScheduleMs(chapters);
  return {
    pending: countPendingChapters(chapters),
    schedNext: next ? new Date(next).toISOString() : '',
  };
}
function applyScheduleMeta(n, book) {
  const meta = scheduleMetaOf(book);
  if (meta.pending) {
    n.pending = meta.pending;
    if (meta.schedNext) n.schedNext = meta.schedNext; else delete n.schedNext;
  } else {
    delete n.pending;
    delete n.schedNext;
  }
  return meta;
}
/* Nhãn số chương: "<đã đăng>/<dự kiến>". Dự kiến lấy từ trường `planned` (nếu
   biên tập viên khai) — KHÔNG moi lại con số cũ trong nhãn, vì chính con số cũ
   đó là thứ làm web hiện "30 chương" sau khi đã xoá chương và sửa nhãn thành 29/29. */
function countLabelOf(n, real, pending) {
  real = Math.max(0, parseInt(real, 10) || 0);
  pending = Math.max(0, parseInt(pending, 10) || 0);
  const plannedRaw = parseInt((n && (n.planned || n.declared)) || 0, 10) || 0;
  /* chương đang hẹn giờ/đang Ẩn vẫn là chương SẼ đọc được: cộng vào phần “dự
     kiến” để thẻ truyện hiện “12/13 chương” (còn nữa) thay vì “12/12” như đã
     xong — độc giả khỏi tưởng bộ đã hoàn thành. */
  const planned = Math.max(real + pending, plannedRaw);
  if (real === 0 && planned === 0) return '0/—';
  if (planned === 0) return real + '/—';
  return real + '/' + planned;
}
/* ghi lại số chương thật vào registry; trả về {changed, was, now, label}
   opts.liveBefore = số chương ĐANG HIỆN trước lần lưu này (nếu caller biết).
   Vì sao cần: registry có thể đã lệch sẵn (web tự đối chiếu số chương, lần
   recount trước, người sửa tay…). So `real > n.chapters` thôi thì một bộ đang
   lệch sẽ không bao giờ được ghi ngày — nên khi biết số cũ, so với số cũ. */
/* ============================================================================
   TỰ CHỮA NGÀY CẬP NHẬT CỦA DỮ LIỆU CŨ  (thêm 20/11)
   ----------------------------------------------------------------------------
   Lỗi chủ trang báo: “vẫn chưa fix được cái thời gian cập nhật truyện”.
   Dữ liệu thật cho thấy HAI tầng, chỉ sửa một tầng thì vẫn thấy y như cũ:

   1) Dữ liệu đã sai từ TRƯỚC bản vá: bộ có chương mới lên sóng nhưng `updated`
      vẫn là ngày cũ. Ví dụ thật trên KV: `nguoi-chong-lanh-lung-cua-co-vo-beo`
      có 24 chương (bản lưu 19/11) mà `updated` = 30/09; `nakira` 3 chương mà
      `updated` = 11/11 trong khi bản lưu cũ hơn. Phần vá 1.20.0 chỉ ghi ngày
      khi lưu chương QUA ĐƯỜNG MỚI — chương đã đăng trước đó không tự nhảy.
   2) Bản vá đó là mã trong `worker/cms.js`, mà Worker phải được DEPLOY LẠI mới
      chạy: RSS của Worker đang trả `Sun, 15 Nov 2026 00:00:00 GMT` (đọc ngày
      theo UTC — kiểu cũ) thay vì `Sat, 14 Nov 2026 17:00:00 GMT` (+07:00 —
      kiểu đã sửa). Tức bản đang chạy vẫn là bản CŨ.

   Hàm dưới đây chữa tầng (1) mà KHÔNG cần ADMIN_KEY và không cần ai bấm nút:
   mỗi lượt cron (10 phút) chỉ soi vài bộ, so `updated` với mốc ĐỔI GẦN NHẤT của
   bản lưu chương (`metadata.saved` do persistBook ghi mỗi lần lưu). Lệch quá
   một ngưỡng an toàn ⇒ ngày cập nhật đang cũ ⇒ nâng lên đúng ngày bản lưu.
   Ngày KHÔNG BAO GIỜ lùi: một bộ vừa được sửa metadata (Lưu bộ) mà chưa có
   chương mới thì `updated` = hôm nay > `saved` cũ ⇒ bỏ qua.
   Lượt ghi bị chặn bởi ngân sách ghi KV (budgetCredits) — cron không được đốt
   quota của người đọc.
============================================================================ */
const HEAL = { scan: 6, minLagMs: 20 * 3600 * 1000, tag: 'heal-updated-v1' };
async function healStaleUpdated(env, opts) {
  if (!env.CZ_KV) return { ok: false, why: 'no-kv' };
  /* cron không được đốt hạn mức ghi của người đọc: chỉ chạy khi đệm thống kê
     chưa dùng hết “tem” ngân sách của ngày UTC. Đệm đầy thì bỏ lượt này, 10
     phút sau thử lại — dữ liệu cũ chậm thêm vài giờ cũng không sao. */
  try {
    if (budgetCredits(env) - (_buf.size + pendingViews()) < 4) return { ok: false, why: 'quota' };
  } catch (e) { /* không đo được thì cứ chạy: chữa ngày quan trọng hơn */ }
  let reg = (opts && opts.reg) || null;
  if (!reg) reg = await env.CZ_KV.get('registry', { type: 'json' });
  if (!reg || !Array.isArray(reg.lib) || !reg.lib.length) return { ok: false, why: 'no-registry' };
  const lib = reg.lib.filter((n) => n && n.slug);
  /* con trỏ chạy vòng để mỗi lượt soi một khúc khác nhau, hết danh sách thì
     quay lại đầu — 67 bộ / 6 bộ mỗi lượt / 10 phút ⇒ rà hết khoảng 2 giờ.

     24/11/2026 · CON TRỏ NẰM TRONG KV LÀ LÃNG PHÍ: cron chạy 144 lượt/ngày,
     mỗi lượt ghi lại con trỏ ⇒ 144 lượt GHI + 144 lượt ĐỌC chỉ để nhớ một con
     số, tức 14% hạn mức ghi của cả ngày. Nay tính con trỏ từ THỜI GIAN
     (`Math.floor(ms / 10 phút)`) nên mỗi lượt vẫn nhảy sang khúc kế tiếp, hết
     vòng thì quay lại đầu — y hệt về hành vi, tốn 0 lượt KV. */
  const slot = Math.floor(Date.now() / 600000);
  let start = (slot * HEAL.scan) % Math.max(1, lib.length);   /* nhảy 6 bộ mỗi lượt như cũ */
  const all = !!(opts && opts.all);
  const take = all ? lib.length : Math.min(HEAL.scan, lib.length);
  const at = all ? 0 : start;
  const batch = [];
  for (let i = 0; i < take; i++) batch.push(lib[(at + i) % lib.length]);
  const fixed = [], checked = [];
  for (const n of batch) {
    if (!n || !n.slug) continue;
    let meta = null;
    try { meta = await env.CZ_KV.getWithMetadata('book:' + n.slug, { type: 'text' }); } catch (e) { meta = null; }
    const savedRaw = meta && meta.metadata && meta.metadata.saved;
    const savedMs = savedRaw ? Date.parse(savedRaw) : NaN;
    if (!Number.isFinite(savedMs)) continue;          /* book cũ chưa có metadata ⇒ không đoán */
    const updDay = String(n.updated || '').slice(0, 10);
    const updMs = updDay ? Date.parse(updDay + 'T00:00:00+07:00') : NaN;
    if (!Number.isFinite(updMs)) {
      /* chưa có ngày: CHỈ backfill khi bản lưu sách đã đủ cũ (quá minLagMs).
         `metadata.saved` không phân biệt được “chương mới lên sóng” với cú
         LƯU chỉ để sửa lỗi chính tả một chương cũ — bản lưu mới gần như chắc
         là cú lưu, không phải tín hiệu cập nhật. Bỏ qua lượt này; ngày sẽ
         được Worker ghi đúng lúc chương mới lên sóng (putChapter), hoặc ở
         lượt heal sau khi bản lưu đã đủ cũ. */
      if (Date.now() - savedMs < HEAL.minLagMs) {
        checked.push({ slug: n.slug, lag: 'mới-lưu' });
        continue;
      }
      n.updated = vnDay(savedMs);
      fixed.push({ slug: n.slug, was: '', now: n.updated, why: 'thieu-ngay' });
      checked.push({ slug: n.slug, lag: 'n/a' });
      continue;
    }
    const lag = savedMs - updMs;
    checked.push({ slug: n.slug, lag: Math.round(lag / 3600000) + 'h' });
    if (lag <= HEAL.minLagMs) continue;               /* ngày mới hơn/khớp bản lưu: bỏ qua */
    /* `metadata.saved` một mình KHÔNG đủ để nói “vừa có chương mới”: mỗi lần
       lưu đều bump nó, kể cả khi chỉ sửa lỗi chính tả một chương cũ. Dùng nó
       làm căn cứ là lại rơi đúng vào lỗi “bịa vừa cập nhật” mà bản vá trước
       đã dẹp. Nên bằng chứng duy nhất được chấp nhận: có chương mang mốc NGÀY
       GIỜ (`at`) MỚI HƠN ngày đang ghi — đó là chương vừa lên sóng. Bộ không
       có mốc nào (chương nhập từ Blogger) thì để nguyên, chờ người viết đăng
       chương tiếp theo (lúc đó đường lưu chương tự ghi ngày). */
    let newestAt = 0;
    try {
      const bk = JSON.parse(String((meta && meta.value) || 'null'));
      const chs = bk && Array.isArray(bk.chapters) ? bk.chapters : [];
      chs.forEach((c) => { const t = chapterAtMs(c); if (t > newestAt) newestAt = t; });
    } catch (e) { newestAt = 0; }
    if (!(newestAt > updMs + HEAL.minLagMs)) continue;
    const was = updDay;
    if (!bumpUpdated(n, newestAt)) continue;
    if (String(n.updated) === was) continue;
    fixed.push({ slug: n.slug, was, now: n.updated, why: 'chuong-moi-hon' });
  }
  if (!fixed.length) return { ok: true, checked: checked.length, fixed: 0, cursor: start };
  reg.rev = new Date().toISOString().slice(0, 16).replace('T', ' ');
  await env.CZ_KV.put('registry', registryJSON(reg), { metadata: { saved: new Date().toISOString(), rev: reg.rev } });
  try {
    await logAct(env, 'tự chữa ngày cập nhật: ' + fixed.map((f) => f.slug + ' ' + (f.was || '—') + '→' + f.now).join(', '), null, { kind: 'he-thong' });
  } catch (e) { /* ghi nhật ký lỗi vẫn phải trả kết quả đã chữa */ }
  return { ok: true, checked: checked.length, fixed: fixed.length, items: fixed, cursor: start };
}

async function syncCountToRegistry(env, slug, book, opts) {
  if (!env.CZ_KV || !slug) return { changed: false };
  const reg = await env.CZ_KV.get('registry', { type: 'json' });
  if (!reg || !Array.isArray(reg.lib)) return { changed: false };
  const n = reg.lib.find((x) => x && x.slug === slug);
  if (!n) return { changed: false };
  const real = chapLen(book);
  if (real == null) return { changed: false };          /* không có sách → không đoán */
  const was = Number(n.chapters) || 0;
  const labelWas = String(n.countLabel || '');
  const schedMeta = book ? scheduleMetaOf(book) : { pending: 0, schedNext: '' };
  const labelNow = countLabelOf(n, real, schedMeta.pending);
  const wasPending = Number(n.pending) || 0;
  const wasNext = String(n.schedNext || '');
  /* SỐ CHƯƠNG ĐỌC ĐƯỢC vừa tăng = có chương mới lên sóng ⇒ ngày cập nhật hiện
     ngoài web phải nhảy (xem bumpUpdated). Sửa chữ trong chương cũ, đổi thứ tự
     hay lưu nháp thì KHÔNG đụng ngày — ngày cập nhật là “lần cuối có chương
     mới”, không phải “lần cuối ai bấm Lưu”.
     Vì sao phải so với số CŨ chứ không phải `was` trong registry: registry là
     bản chép tay nên `chapters` dễ LỆCH (0 trong khi bộ đã có 2 chương). Nếu
     cứ `real > was` là coi là chương mới thì MỌI lần lưu của bộ đang lệch —
     kể cả lưu một chương NHÁP — đều thành “vừa có chương mới”: bộ nhảy lên đầu
     mục “Mới cập nhật” dù độc giả không có gì mới để đọc (lỗi chủ trang báo
     23/11: mới tạo chương 2 nháp mà “Mới cập nhật” đã hiện). Biết số cũ
     (`liveBefore`, caller vừa đọc bản cũ trên KV) thì chỉ số cũ mới là bằng
     chứng; `was` chỉ dùng khi không biết số cũ (ghi bộ lần đầu). */
  const before = opts && Number.isFinite(opts.liveBefore) ? opts.liveBefore : null;
  const wentLive = !!(opts && opts.wentLive);
  const grew = before != null ? (real > before || wentLive) : (real > was || wentLive);
  const dated = grew ? bumpUpdated(n) : false;
  /* Chương ĐANG HIỆN mới nhất — để mục “Mới cập nhật” ngoài web gọi đúng tên
     chương vừa lên sóng (“Chương 1”, “Mở đầu”…) thay vì “Chương <tổng số>”.
     Bộ “Mở đầu + Chương 1” có 2 chương đang hiện; mục cũ in “Chương 2” nên
     người viết vừa tạo chương 2 NHÁP tưởng nháp đã lọt ra ngoài web, trong khi
     trang truyện chỉ có 2 chương để đọc. */
  const lastChanged = setLastChapter(n, book);
  const changed = grew || dated || was !== real || labelWas !== labelNow || lastChanged
    || wasPending !== schedMeta.pending || wasNext !== String(schedMeta.schedNext || '');
  if (!changed) return { changed: false, was, now: real };
  n.chapters = real;
  n.countLabel = labelNow;   /* KHÔNG ghi lại `count`/`canRead`: web tự tính (CZ.norm),
                               registry chỉ giữ một nguồn sự thật cho nhãn */
  if (book) applyScheduleMeta(n, book);
  reg.rev = new Date().toISOString().slice(0, 16).replace('T', ' ');
  await env.CZ_KV.put('registry', registryJSON(reg), { metadata: { saved: new Date().toISOString(), rev: reg.rev } });
  return { changed: true, was, now: real, labelWas, labelNow, rev: reg.rev, updated: n.updated || '', dated, grew, pending: schedMeta.pending, schedNext: schedMeta.schedNext };
}
/* Chương có nội dung thật không? Chuỗi '<p></p>' hay '<p>&nbsp;</p>' KHÔNG phải
   nội dung — trước đây chỉ so chuỗi thô nên chương rỗng vẫn lọt vào bộ và làm
   lệch số chương. Ảnh (kể cả ảnh không chữ) vẫn tính là có nội dung. */
function chapterHasContent(c) {
  if (!c || typeof c !== 'object') return false;
  if (String(c.t || '').trim()) return true;
  const h = String(c.html || '');
  if (/<img\b/i.test(h)) return true;
  return h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&[a-z#0-9]+;/gi, ' ').trim().length > 0;
}
/* Trạng thái chương hợp lệ. Giá trị lạ (gõ tay trong JSON, dữ liệu cũ) không
   được lọt xuống tầng đọc: một chuỗi rác sẽ bị isChapterPending coi là “đang
   hiện”, trong khi ý người sửa có thể là nháp/ẩn. Không rõ thì giữ trạng thái
   đang có, cuối cùng mới về 'published' (dữ liệu cũ chưa từng có trường này). */
const CHAPTER_STATUS_SET = new Set(['published', 'scheduled', 'hidden', 'draft']);
function normChapterStatus(value, fallback) {
  const s = String(value == null ? '' : value).trim().toLowerCase();
  if (CHAPTER_STATUS_SET.has(s)) return s;
  const f = String(fallback == null ? '' : fallback).trim().toLowerCase();
  return CHAPTER_STATUS_SET.has(f) ? f : 'published';
}
/* PUT /api/book/<slug> — ghi 1 bộ RỒI tự sửa số chương trong registry */
async function putBook(req, env, slug, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  /* đọc bản cũ để biết có THÊM chương mới không (push chỉ báo chương mới, không báo sửa chữ) */
  const oldBook = await readBook(env, slug).catch(() => null);
  const oldLen = oldBook && Array.isArray(oldBook.chapters) ? oldBook.chapters.length : 0;
  const body = await req.text();
  const bytes = new TextEncoder().encode(body).length;
  if (bytes > 24 * 1024 * 1024) return json({ ok: false, error: 'dữ liệu quá lớn (>24MB)' }, { status: 413, cors });
  let parsed;
  try { parsed = JSON.parse(body); } catch (e) { return json({ ok: false, error: 'JSON lỗi: ' + e.message }, { status: 400, cors }); }
  if (!Array.isArray(parsed.chapters)) parsed.chapters = [];
  parsed.chapters.forEach((c) => { if (c) { c.html = sanitizeChapterHtml(c.html); c.status = normChapterStatus(c.status, 'published'); } });
  /* bỏ chương rỗng cả tiêu đề lẫn nội dung — chính chúng là thủ phạm làm lệch số chương */
  const before = parsed.chapters.length;
  parsed.chapters = parsed.chapters.filter(chapterHasContent);
  const dropped = before - parsed.chapters.length;
  parsed.slug = slug;
  /* khóa mật mã do /api/lock/set quản lý — web KHÔNG gửi trường `lock` lên
     (không thấy được nó), nên giữ nguyên bản cũ để tránh lưu chương là tự mở khóa */
  if (oldBook && oldBook.lock && !parsed.lock) parsed.lock = oldBook.lock;
  /* X-Restore: kv (25/12/2026) — chế độ HỒI HƯƠNG dữ liệu về KV khi dọn nhà
     khỏi Supabase: ghi trọn bộ vào KV (bỏ qua overflow) và KHÔNG bắn thông báo
     "chương mới" — bản cũ có thể là stub không đọc được (oldLen=0) nên thiếu
     cờ này là 83 bộ × 1 thông báo dội xuống mọi người đọc đã đăng ký. */
  const restoreKV = String(req.headers.get('x-restore') || '').trim().toLowerCase() === 'kv';
  /* ghi book + cập nhật registry SONG SONG: hai việc độc lập nhau, chạy nối
     tiếp chỉ làm phản hồi chậm thêm một vòng KV (~100–200ms). */
  const [stored, sync] = await Promise.all([
    persistBook(env, slug, parsed, restoreKV ? { forceKV: true } : undefined),
    syncCountToRegistry(env, slug, parsed, { liveBefore: chapLen(oldBook) }),
  ]);
  const last = parsed.chapters[parsed.chapters.length - 1] || {};
  if (!restoreKV && parsed.chapters.length > oldLen && !isChapterPending(last)) {
    last.notified = true;
    await enqueuePush(env, slug, parsed.chapters.length, last.t || '');
  }
  await logAct(env, 'lưu bộ ' + slug + ' (' + parsed.chapters.length + ' chương)', req, { kind: 'bo', target: slug });
  return json({ ok: true, key: 'book:' + slug, bytes: stored.bytes, saved: stored.saved, chapters: parsed.chapters.length, dropped, registry: sync, overflow: stored.overflow || '' }, { cors });
}

/* ============================================================================
   PUT /api/book/<slug>/chapter — ghi MỘT chương (nút “Lưu chương”)
   ----------------------------------------------------------------------------
   Bản cũ: sửa 1 chương = gửi lại cả bộ (mọi chương, có bộ vài MB) → phản hồi
   vài giây; mỗi lần lưu còn ghi lại cả registry. Đường này chỉ nhận 1 chương:
     { index, chapter }        → thay/thêm chương ở vị trí index (index = số
                                 chương hiện có nghĩa là thêm vào cuối)
     { index, remove: true }   → xoá chương
     { from, to }              → đổi thứ tự (kéo-thả / nút Lên-Xuống)
   Worker tự ghép vào bản cũ trên KV nên giữ nguyên các trường lạ của chương
   (notified, ghi chú…), tự đếm lại số chương ĐANG HIỆN + hàng đợi hẹn giờ.
   ========================================================================== */
async function putChapter(req, env, slug, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return json({ ok: false, error: 'JSON lỗi hoặc rỗng.' }, { status: 400, cors });
  const gotCh = await readBookChecked(env, slug).catch((e) => ({ status: 'unreadable', book: null, missing: missingOverflowVars(env), why: [String((e && e.message) || e)] }));
  if (!gotCh.book || typeof gotCh.book !== 'object') {
    /* 1.16.1: "có bộ mà không đọc được" ≠ "chưa có bộ". Lưu chương là ghi lại
       CẢ bộ — ghi trên vỏ rỗng sẽ xoá sạch chương, nên phải chặn kèm lý do. */
    if (gotCh.status === 'unreadable') return overflowFailResponse(cors, slug, gotCh);
    return json({ ok: false, error: 'Bộ chưa có trên KV — nạp dữ liệu bộ trước khi lưu chương.' }, { status: 404, cors });
  }
  const book = gotCh.book;
  book.chapters = Array.isArray(book.chapters) ? book.chapters : [];
  const oldLen = book.chapters.length;
  /* số chương ĐỘC GIẢ THẤY trước lần lưu này — để biết “vừa có chương mới lên
     sóng” mà ghi ngày cập nhật (xem syncCountToRegistry) */
  const liveBefore = chapLen(book);
  /* Cờ “vừa lên sóng”: một chương CHUYỂN từ chưa-hiện (nháp/ẩn/hẹn giờ) sang
     hiện tại lúc lưu. Số chương đọc được không đổi khi người viết soạn tiếp vào
     chính chương đó — nhưng lần bấm Xuất bản mới là lúc độc giả có chương để
     đọc, và đó cũng là lúc phải ghi ngày cập nhật (đường hay đi nhất: “+ Thêm”
     tạo chương nháp → soạn → Xuất bản). */
  let wentLive = false;
  let action = '';
  let idx = -1;

  if (body.from !== undefined && body.to !== undefined) {
    /* đổi thứ tự: kéo-thả hoặc nút Lên/Xuống */
    const from = parseInt(body.from, 10), to = parseInt(body.to, 10);
    if (!(from >= 0 && from < oldLen) || !(to >= 0 && to < oldLen) || from === to) {
      return json({ ok: false, error: 'Vị trí đổi thứ tự không hợp lệ.' }, { status: 400, cors });
    }
    const [item] = book.chapters.splice(from, 1);
    book.chapters.splice(to, 0, item);
    idx = to;
    action = 'move';
  } else {
    const index = parseInt(body.index, 10);
    if (!(index >= 0) || index > oldLen) return json({ ok: false, error: 'Vị trí chương không hợp lệ.' }, { status: 400, cors });
    if (body.remove) {
      if (!book.chapters[index]) return json({ ok: false, error: 'Không thấy chương cần xoá.' }, { status: 404, cors });
      book.chapters.splice(index, 1);
      idx = index;                 /* nhật ký/response phải chỉ đúng chương vừa xoá (trước là -1 ⇒ “#0”) */
      action = 'delete';
    } else {
      const incoming = body.chapter && typeof body.chapter === 'object' ? body.chapter : {};
      const prev = book.chapters[index] || {};
      const next = Object.assign({}, prev, {
        t: String(incoming.t == null ? prev.t || '' : incoming.t).slice(0, 300),
        html: sanitizeChapterHtml(incoming.html == null ? prev.html || '' : incoming.html),
        status: normChapterStatus(incoming.status !== undefined ? incoming.status : prev.status, prev.status),
      });
      /* mốc hẹn giờ: nhận ISO (admin gửi lên) hoặc bản cũ 'YYYY-MM-DD HH:mm'
         — dùng atMs() cho CHUỖI, chapterAtMs() chỉ dành cho object chương */
      const at = atMs(incoming.at !== undefined ? incoming.at : prev.at);
      if (next.status === 'scheduled' && at) next.at = new Date(at).toISOString();
      else if (incoming.at === '' || incoming.at === null || next.status !== 'scheduled') delete next.at;
      if (!chapterHasContent(next)) {
        return json({ ok: false, error: 'Chương rỗng cả tiêu đề lẫn nội dung — không ghi để khỏi lệch số chương.' }, { status: 400, cors });
      }
      /* có nội dung/giờ mới → cho phép báo đẩy lần sau (chương hẹn giờ báo lúc lên sóng) */
      const contentChanged = String(prev.html || '') !== String(next.html || '') || String(prev.t || '') !== String(next.t || '');
      if (contentChanged) delete next.notified;
      if (isChapterPending(prev) && !isChapterPending(next)) wentLive = true;
      book.chapters[index] = next;
      idx = index;
      action = oldLen === index ? 'append' : 'update';
    }
  }

  const stored = await persistBook(env, slug, book);
  const sync = await syncCountToRegistry(env, slug, book, { liveBefore, wentLive });
  /* push: chỉ báo khi có CHƯƠNG MỚI đã lên sóng ở cuối bộ; chương hẹn giờ để
     Cron báo đúng lúc tới giờ (publishDueChapters). */
  const last = book.chapters[book.chapters.length - 1];
  let push = null;
  if (action === 'append' && last && !isChapterPending(last) && !last.notified) {
    last.notified = true;
    push = await enqueuePush(env, slug, book.chapters.length, last.t || '');
    if (push && push.queued) await persistBook(env, slug, book);
  }
  await logAct(env, 'lưu chương ' + slug + ' #' + (idx + 1) + ' (' + action + ')', req, { kind: 'chuong', target: slug });
  const pending = countPendingChapters(book.chapters);
  const nextMs = nextScheduleMs(book.chapters);
  return json({
    ok: true, slug, index: idx, action,
    chapters: book.chapters.length, live: chapLen(book), pending,
    schedNext: nextMs ? new Date(nextMs).toISOString() : '',
    schedLabel: nextMs ? scheduleLabelOf(book.chapters.find((c) => chapterAtMs(c) === nextMs) || {}) : '',
    bytes: stored.bytes, saved: stored.saved, overflow: stored.overflow || '',
    registry: sync, push: push && push.queued ? 'queued' : '',
  }, { cors });
}
/* POST /api/recount — quét mọi bộ trên KV, đếm lại chương, sửa registry một lượt.
   Đây là nút "chữa cháy" cho những bộ đang hiện sai số chương ngoài web. */
/* đếm lại số chương THẬT của mọi bộ có trong KV rồi sửa registry.
   Dùng chung cho /api/recount, /api/seed và /api/sync (3 chỗ từng làm lệch số). */
async function applyRealCounts(env, reg) {
  const out = { fixed: [], missing: [], orphan: [], books: 0 };
  if (!env.CZ_KV || !reg || !Array.isArray(reg.lib)) return out;
  const keys = [];
  let cursor;
  do {
    const l = await env.CZ_KV.list({ prefix: 'book:', limit: 1000, cursor });
    l.keys.forEach((k) => keys.push(k.name));
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  out.books = keys.length;
  const bySlug = {};
  reg.lib.forEach((n) => { if (n && n.slug) bySlug[n.slug] = n; });
  for (const k of keys) {
    const slug = decodeURIComponent(k.slice('book:'.length));
    const book = await env.CZ_KV.get(k, { type: 'json' });
    const real = chapLen(book);
    /* KV chưa có chương nào (bộ mới, hoặc dữ liệu chưa được nạp lên) thì ĐỪNG sửa:
       ép về 0/0 sẽ xoá mất nhãn đúng vừa đồng bộ từ Blogger. */
    if (real == null || real === 0) continue;
    const n = bySlug[slug];
    if (!n) { out.orphan.push({ slug, chapters: real }); continue; }
    const was = Number(n.chapters) || 0;
    const labelWas = String(n.countLabel || '');
    const schedMeta = book ? scheduleMetaOf(book) : { pending: 0, schedNext: '' };
    const labelNow = countLabelOf(n, real, schedMeta.pending);
    const wasPending = Number(n.pending) || 0, wasNext = String(n.schedNext || '');
    const pendingChanged = wasPending !== schedMeta.pending || wasNext !== String(schedMeta.schedNext || '');
    /* số chương thật TĂNG so với registry KHÔNG phải bằng chứng “chương mới
       lên sóng hôm nay”: registry là bản chép tay nên dễ LỆCH (khôi phục dữ
       liệu, đối chiếu sổ…), và đây chỉ là lần chép sổ — không phải cú đăng
       chương. Ghi ngày ở đây là bộ nhảy oan lên đầu “Mới cập nhật” mỗi lần
       bấm “Đếm lại số chương”. Ngày cập nhật chỉ được ghi từ đường publish
       thật: putChapter/putBook (syncCountToRegistry), cron chương hẹn giờ
       (publishDueChapters), nhập từ Blogger. */
    const dated = false;
    /* chương đang hiện mới nhất — để “Mới cập nhật” gọi đúng chương vừa lên
       sóng (xem lastVisibleChapterOf). /api/recount là đường lấp lại cho dữ
       liệu cũ nên cũng phải ghi. */
    const lastChanged = setLastChapter(n, book);
    if (was !== real || labelWas !== labelNow || pendingChanged || dated || lastChanged) {
      n.chapters = real; n.countLabel = labelNow;
      if (book) applyScheduleMeta(n, book);
      out.fixed.push({ slug, title: n.title || '', was, now: real, labelWas, labelNow, dated, updated: n.updated || '', pending: schedMeta.pending });
    }
  }
  reg.lib.forEach((n) => {
    if (!n || !n.slug) return;
    if (keys.indexOf('book:' + n.slug) < 0) out.missing.push({ slug: n.slug, title: n.title || '', chapters: Number(n.chapters) || 0 });
  });
  if (out.fixed.length) reg.rev = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return out;
}
/* POST /api/admin/migrate-overflow — nút "chuyển data sang Supabase/R2" trong
   tab Kiểm tra dữ liệu. Chuyển book/ảnh CŨ khỏi KV theo lô nhỏ (mỗi lần gọi
   Worker chỉ nên làm vài chục subrequest); admin gọi lặp tới khi done:true. */
async function migrateOverflowRun(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const res = await migrateOverflow(env, body || {});
  if (!res.ok) return json(res, { status: 409, cors });
  const m = res.moved || { books: 0, covers: 0, images: 0 };
  if ((m.books | 0) || (m.covers | 0) || (m.images | 0)) {
    await logAct(env, 'chuyển overflow (' + (res.status && res.status.supabase ? 'supabase' : 'r2') + '): ' +
      (m.books | 0) + ' book, ' + (m.covers | 0) + ' bìa, ' + (m.images | 0) + ' ảnh' + (res.done ? ' · xong' : ''), req, { kind: 'he-thong' });
  }
  return json(res, { cors });
}

/* POST /api/admin/mirror-images — SAO LƯU ẢNH NGOÀI VỀ KHO (bản 1.17.0)
   body: { limit?, only?: 'covers'|'chapters', edge?, dryRun? }
   Vì sao: 63/63 bìa trong registry là link justwatch/amazon/twimg/blogger —
   host kia gỡ ảnh là mất bìa, repo không giữ byte nào để khôi phục. Endpoint
   này tải về (lấy bản nhỏ hơn từ chính CDN khi host có luật), ghi vào
   Supabase Storage/KV rồi viết lại link. Xem worker/overflow.js → mirrorImages. */
async function mirrorImagesRun(req, env, cors, org) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const res = await mirrorImages(env, body || {});
  if (!res.ok) return json(res, { status: 409, cors });
  /* bìa vừa đổi link → bản lưu registry ở biên phải bỏ, không thì thẻ truyện
     còn trỏ link cũ tới hết TTL */
  if (!res.dryRun && res.rewrites) await edgePurge(String(org || '') + '/api/registry');
  if (!res.dryRun && (res.mirrored || res.rewrites)) {
    await logAct(env, 'sao lưu ảnh ngoài: ' + res.mirrored + ' ảnh, ' + res.rewrites + ' link viết lại'
      + (res.failed.length ? ', ' + res.failed.length + ' lỗi' : '') + (res.done ? ' · xong' : ' · còn'), req, { kind: 'anh' });
  }
  return json(res, { cors });
}

/* POST /api/recount — nút "đếm lại số chương" trong trang quản trị.
   Chữa đúng bệnh: web hiện 30 chương dù bộ chỉ có 29 (registry treo số cũ). */
async function recount(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const reg = (await env.CZ_KV.get('registry', { type: 'json' })) || { lib: [] };
  reg.lib = reg.lib || [];
  const res = await applyRealCounts(env, reg);
  if (res.fixed.length) {
    reg.source = { synced: new Date().toISOString(), note: 'đếm lại số chương từ kho chương trên KV (/api/recount)' };
    await env.CZ_KV.put('registry', registryJSON(reg), { metadata: { saved: new Date().toISOString(), rev: reg.rev } });
    await logAct(env, 'đếm lại số chương: sửa ' + res.fixed.length + ' bộ', req, { kind: 'he-thong' });
  }
  return json({ ok: true, books: res.books, novels: reg.lib.length, fixed: res.fixed, missing: res.missing, orphan: res.orphan, rev: reg.rev || '' }, { cors });
}

/* ============================================================================
   NHẬT KÝ HOẠT ĐỘNG (activity log) — 200 dòng gần nhất, khoá KV `log`
   ============================================================================ */
/* meta (tuỳ chọn): { kind: 'chuong'|'bo'|'registry'|'binh-luan'|'bao-loi'|'phieu'|'anh'|'bao-mat'|'he-thong', target: 'slug / id' }
   Trước đây log chỉ có `text` gộp cả hành động lẫn đối tượng nên tab Nhật ký
   phải in lại đúng một chuỗi ở HAI cột (“Thao tác” và “Đối tượng” trùng nhau)
   và cột “Kết quả” luôn “Thành công”. Tách sẵn ở đây thì giao diện lọc/tìm
   được theo loại và đối tượng; bản ghi cũ không có kind/target vẫn đọc được. */
async function logAct(env, text, req, meta) {
  if (!env.CZ_KV) return;
  try {
    const arr = (await env.CZ_KV.get('log', { type: 'json' })) || [];
    let who = 'admin-key';
    try {
      const h = (req && req.headers && req.headers.get('authorization')) || '';
      const a = h ? await userFromReq(req, env) : null;
      if (a && a.user && a.user.email) who = a.user.email;
    } catch (e) {}
    const m = meta && typeof meta === 'object' ? meta : {};
    arr.unshift({
      at: new Date().toISOString(),
      text: String(text || '').slice(0, 200),
      who,
      kind: String(m.kind || 'he-thong').slice(0, 24),
      target: String(m.target || '').slice(0, 120),
    });
    if (arr.length > 200) arr.length = 200;
    await env.CZ_KV.put('log', JSON.stringify(arr));
  } catch (e) { /* nhật ký không được làm hỏng thao tác chính */ }
}
async function adminLog(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const arr = (await env.CZ_KV.get('log', { type: 'json' })) || [];
  return json({ ok: true, items: arr, count: arr.length }, { cors, headers: { 'cache-control': 'no-store' } });
}
/* GET /api/admin/comments?slug=&limit= — gộp bình luận của mọi bộ để kiểm duyệt */
async function adminComments(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const u = new URL(req.url);
  const only = String(u.searchParams.get('slug') || '');
  /* kẹp CẢ HAI đầu: limit âm ⇒ slice(0, -5) trả gần như TOÀN BỘ danh sách
     thay vì 5 mục — hàng rào duy nhất là 2.000 mục. */
  const limit = Math.max(1, Math.min(parseInt(u.searchParams.get('limit') || '500', 10) || 500, 2000));
  const keys = [];
  let cursor;
  do {
    const l = await env.CZ_KV.list({ prefix: 'cmt:', limit: 1000, cursor });
    l.keys.forEach((k) => keys.push(k.name));
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  const out = [];
  for (const k of keys) {
    const slug = decodeURIComponent(k.slice('cmt:'.length));
    if (only && slug !== only) continue;
    const arr = (await env.CZ_KV.get(k, { type: 'json' })) || [];
    arr.forEach((c) => out.push(Object.assign({ slug }, publicComment(c))));
    if (out.length >= limit) break;
  }
  out.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return json({ ok: true, comments: out.slice(0, limit), count: out.length, slugs: keys.length },
    { cors, headers: { 'cache-control': 'no-store' } });
}
/* ===== HAI ĐƯỜNG QUẢN TRỊ CỦA DO (bản 1.29.0) ==============================
   `do-health`  : binding có thật không, DO có trả lời không, đang giữ bao nhiêu.
   `import-to-do`: chép dữ liệu CŨ từ KV sang DO (chạy một lần sau khi bật).
   Cả hai chỉ để ĐỌC/chép, không tự xoá gì trong KV — đổi ý thì gỡ binding là
   mọi thứ quay lại như trước, dữ liệu KV vẫn còn nguyên.
   ========================================================================== */
async function adminDoHealth(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  const stub = soLieuHub(env);
  if (!stub) {
    return json({
      ok: false, bound: false, store: 'kv',
      hint: 'Chưa có binding STATS_DO trong worker/wrangler.toml (hoặc bản deploy chưa có migration). Mọi thứ đang chạy bằng KV — đúng như thiết kế đường lùi.',
    }, { cors, headers: { 'cache-control': 'no-store' } });
  }
  const h = await hubJson(stub, '/health');
  if (!h) {
    return json({
      ok: false, bound: true, store: 'kv',
      hint: 'Có binding nhưng DO không trả lời (chưa chạy migration `stats-hub-v1`?). Worker đang tự dùng KV nên web vẫn chạy bình thường.',
    }, { status: 200, cors, headers: { 'cache-control': 'no-store' } });
  }
  return json({ ok: true, bound: true, store: 'do', object: STATS_OBJECT, ...h },
    { cors, headers: { 'cache-control': 'no-store' } });
}

async function adminImportToDo(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const stub = soLieuHub(env);
  if (!stub) return json({ ok: false, error: 'chưa có binding STATS_DO — chưa có gì để nhập' }, { status: 400, cors });
  /* 1) khối `stats` từ KV (đọc thẳng, bỏ bản RAM để không chép bản cũ) */
  let stats = null;
  try { stats = await env.CZ_KV.get('stats', { type: 'json' }); } catch (e) { stats = null; }
  /* 2) khối `rateagg` — điểm sao cũ (tổng theo bộ + điểm từng người trong `u`) */
  let rateagg = null;
  try { rateagg = await env.CZ_KV.get('rateagg', { type: 'json' }); } catch (e) { rateagg = null; }
  /* 3) mọi khoá `cmt:<slug>` — bình luận. LIST chỉ tốn 1.000/ngày nên chia lô
     1.000 khoá/lần và DỪNG ở 20 lô (20.000 bộ) để không bao giờ chạy vô hạn. */
  const comments = {};
  let cursor, pages = 0;
  try {
    do {
      const l = await env.CZ_KV.list({ prefix: 'cmt:', limit: 1000, cursor });
      for (const k of l.keys) {
        const slug = decodeURIComponent(k.name.slice('cmt:'.length));
        const arr = (await env.CZ_KV.get(k.name, { type: 'json' })) || [];
        if (Array.isArray(arr) && arr.length) comments[slug] = arr;
      }
      cursor = l.list_complete ? null : l.cursor;
    } while (cursor && ++pages < 20);
  } catch (e) { /* KV lỗi giữa đường: vẫn nhập phần đã có */ }
  const nCmt = Object.keys(comments).reduce((a, k) => a + comments[k].length, 0);
  if (!stats && !nCmt) {
    return json({ ok: false, error: 'KV không có dữ liệu số liệu/bình luận nào để nhập' }, { status: 404, cors });
  }
  const out = await hubJson(stub, '/import', { method: 'POST', body: { stats, rateagg, comments } });
  if (!out || !out.ok) return json({ ok: false, error: 'DO không nhận được dữ liệu (xem /api/admin/do-health)' }, { status: 502, cors });
  await logAct(env, 'nhập dữ liệu số liệu từ KV sang DO: ' + out.statRows + ' bộ, ' + out.cmtRows + ' bình luận', req,
    { kind: 'he-thong', target: 'STATS_DO' });
  return json({
    ok: true, ...out,
    rateagg: rateagg ? { books: Object.keys(rateagg.a || {}).length, people: Object.keys(rateagg.u || {}).length } : null,
    hint: 'Dữ liệu KV KHÔNG bị xoá. Gỡ binding STATS_DO là quay lại đúng như trước khi nhập.',
  }, { cors, headers: { 'cache-control': 'no-store' } });
}

/* GET /api/admin/stats — số liệu chi tiết (kèm chuỗi ngày + phiếu theo chương) */
async function adminStats(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  /* 1.29.0 — trang quản trị cần số TUYỆT ĐỐI: đọc thẳng DO với toàn bộ ngày
     (không dùng bản RAM 15 giây). Bản KV bên dưới vẫn giữ nguyên. */
  const hubAdmin = soLieuHub(env);
  if (hubAdmin) {
    const full = await readStatsHubFull(env);
    if (full) {
      const todayA = dayStr();
      const itemsA = {};
      const seriesA = {};
      Object.keys(full.items).forEach((slug) => {
        const it = full.items[slug] || {};
        itemsA[slug] = publicStat(it, todayA);
        itemsA[slug].voters = Object.keys(it.voters || {}).length;
        itemsA[slug].chapVotes = it.chap || {};
        const days = it.days || {};
        Object.keys(days).forEach((d) => {
          const sr = seriesA[d] || (seriesA[d] = { views: 0, votes: 0 });
          sr.views += days[d].v || 0; sr.votes += days[d].o || 0;
        });
      });
      const daysA = Object.keys(seriesA).sort().slice(-60).map((d) => Object.assign({ day: d }, seriesA[d]));
      return json({ ok: true, updatedAt: full.updatedAt || '', items: itemsA, days: daysA, store: 'do' },
        { cors, headers: { 'cache-control': 'no-store' } });
    }
  }
  await flushStats(env);
  const st = await readStatsFresh(env);
  const today = dayStr();
  const items = {};
  const series = {};
  Object.keys(st.items).forEach((slug) => {
    const it = st.items[slug] || {};
    items[slug] = publicStat(it, today);
    items[slug].voters = Object.keys(it.voters || {}).length;
    items[slug].chapVotes = it.chap || {};
    const days = it.days || {};
    Object.keys(days).forEach((d) => {
      const s = series[d] || (series[d] = { views: 0, votes: 0 });
      s.views += days[d].v || 0; s.votes += days[d].o || 0;
    });
  });
  const days = Object.keys(series).sort().slice(-60).map((d) => Object.assign({ day: d }, series[d]));
  return json({ ok: true, updatedAt: st.updatedAt || '', items, days }, { cors, headers: { 'cache-control': 'no-store' } });
}
/* ============================================================================
   QUẢN TRỊ PHIẾU BẦU (gỡ phiếu của từng người · reset dữ liệu bầu)
   ----------------------------------------------------------------------------
   Khoá trong `voters` có dạng:
     `g:<hash>` / `a:<vid>` / `i:<hash>`         → phiếu cho CẢ BỘ
     `g:<hash>#12` / `a:<vid>#12` / …            → phiếu cho CHƯƠNG 12
   Trang quản trị đọc danh sách này để hiện từng người kèm ô tick; tick ai thì
   gọi /api/admin/vote-remove để gỡ đúng phiếu của người đó.
   Giá trị mỗi khoá: { t: <ISO lúc bầu> } — bản cũ lưu số 1, vẫn đọc được.
   ============================================================================ */
function voterKind(key) {
  const s = String(key || '');
  if (s.startsWith('g:')) return 'user';
  if (s.startsWith('a:')) return 'device';
  if (s.startsWith('i:')) return 'ip';
  return 'other';
}
const VOTER_KIND_VI = { user: 'Tài khoản', device: 'Thiết bị', ip: 'Địa chỉ IP', other: 'Khác' };
function voterInfo(key, ch) {
  const raw = String(key || '');
  const body = ch > 0 ? raw.replace(/#\d+$/, '') : raw;
  const kind = voterKind(body);
  return {
    key: raw,
    ch: ch || 0,
    kind,
    kindLabel: VOTER_KIND_VI[kind] || 'Khác',
    id: body.replace(/^[a-z]+:/, ''),
    at: '',
  };
}
/* GET /api/admin/voters?slug= — ai đã bầu bộ này, theo từng chương */
/* ---------------------------------------------------------------------------
   BÁO LỖI CHỮ  (POST /api/report)
   Người đọc chỉ bấm “Gửi báo lỗi” là xong: Worker lưu báo lỗi vào KV rồi GỬI
   EMAIL tới mọi địa chỉ trong ADMIN_EMAILS, kèm tên bộ + chương + link. Không
   phải copy nội dung rồi tự mở Gmail nữa.
   · Gửi email cần 2 biến (không bắt buộc): RESEND_API_KEY, MAIL_FROM
     (vd MAIL_FROM = "ssochuz library <bao-loi@ten-mien-cua-ban>").
     Chưa cấu hình thì báo lỗi vẫn được lưu vào KV và hiện ở trang quản trị,
     chỉ là không có email — hàm trả mailed:false kèm lý do.
   · Chống spam: 6 lần/giờ cho mỗi máy, 40 lần/giờ cho mỗi IP.
   --------------------------------------------------------------------------- */
/* Link người dùng gửi kèm báo lỗi: CHỈ nhận http/https (bỏ javascript:, data:,
   vbscript:…). Trang quản trị in link này ra nút “Mở” nên nếu nhận bừa thì
   người lạ có thể nhét javascript: vào và chạy mã trong phiên quản trị. */
function safeLink(u, env) {
  const s = String(u || '').trim().slice(0, 300);
  if (!/^https?:\/\//i.test(s)) return '';
  try {
    const h = new URL(s).host.toLowerCase();
    const allow = String((env && env.ALLOW_ORIGIN) || '').split(',').map((x) => x.trim().replace(/^https?:\/\//, '').replace(/^\*\./, '')).filter(Boolean);
    if (allow.length && allow.indexOf('*') < 0) {
      const ok = allow.some((d) => h === d || h.endsWith('.' + d)
        || /\.(pages\.dev|e2b\.app|blogspot\.com)$/i.test(h) || h === 'localhost');
      if (!ok) return '';
    }
    return s;
  } catch (e) { return ''; }
}
async function postReportImage(req, env, cors) {
  if (!env.CZ_KV) return noKV(cors);
  if (!await rateLimit(env, 'rl:report-image:' + hash(clientIp(req) || 'x'), 12, 3600)) {
    return json({ ok: false, error: 'Bạn đã tải lên hơi nhiều ảnh — thử lại sau ít phút nhé.' }, { status: 429, cors });
  }
  const body = await req.json().catch(() => ({}));
  const type = String(body.type || '');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) {
    return json({ ok: false, error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.' }, { status: 400, cors });
  }
  const data = String(body.data || '').replace(/^data:[^;,]+;base64,/, '').replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]{16,}={0,2}$/.test(data)) {
    return json({ ok: false, error: 'Dữ liệu ảnh không hợp lệ.' }, { status: 400, cors });
  }
  /* 4 MB sau khi nén, đủ cho ảnh chụp màn hình nhưng không cho phép lạm dụng KV. */
  if (data.length > 5.5 * 1024 * 1024) {
    return json({ ok: false, error: 'Ảnh quá lớn — ảnh chụp sẽ được nén tự động, giới hạn 4 MB.' }, { status: 413, cors });
  }
  const id = (typeof crypto.randomUUID === 'function') ? crypto.randomUUID()
    : 'ri' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const stored = await persistImage(env, id, data, type, { report: true });
  return json({ ok: true, url: '/api/img/' + id, bytes: stored.bytes, overflow: stored.overflow || '' }, { cors });
}
async function postReport(req, env, ctx, cors) {
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const text = String(body.text || '').trim().slice(0, 4000);
  if (text.length < 3) return json({ ok: false, error: 'nội dung báo lỗi quá ngắn' }, { status: 400, cors });
  const ip = clientIp(req);
  const who = viewerOf(req, body);
  if (!(await rateLimit(env, 'rl:report:' + (who || ('ip:' + hash(ip))), 6, 3600)) ||
      !(await rateLimit(env, 'rl:report-ip:' + hash(ip || 'x'), 40, 3600))) {
    return json({ ok: false, error: 'bạn đã gửi hơi nhiều báo lỗi — thử lại sau ít phút nhé' }, { status: 429, cors });
  }
  let user = null;
  try { user = (await userFromReq(req, env)).user; } catch (e) { user = null; }
  const it = {
    at: new Date().toISOString(),
    kind: String(body.kind || 'Báo lỗi chữ').replace(/[\r\n]+/g, ' ').slice(0, 60),
    slug: cleanSlug(body.slug) || '',
    title: String(body.title || '').replace(/[\r\n]+/g, ' ').slice(0, 140),
    ch: Math.max(0, parseInt(body.ch, 10) || 0),
    url: safeLink(body.url, env),
    image: /^\/api\/img\/[a-z0-9-]{10,80}$/i.test(String(body.image || '')) ? String(body.image) : '',
    text,
    who: (user && user.email) || who || 'khách',
  };
  it.id = reportIdOf(it);
  const list = (await env.CZ_KV.get('report', { type: 'json' })) || [];
  list.unshift(it);
  if (list.length > 300) list.length = 300;
  await env.CZ_KV.put('report', JSON.stringify(list));
  await logAct(env, 'báo lỗi mới: ' + (it.title || it.slug || '?') + (it.ch ? ' · chương ' + it.ch : ''), req, { kind: 'bao-loi', target: it.slug || '' });
  const mail = await mailReport(env, it);
  return json({ ok: true, mailed: !!mail.sent, note: mail.reason || '', at: it.at }, { cors });
}

/* id ổn định của 1 báo lỗi (báo lỗi cũ trong KV không có id — tính tại chỗ theo
   nội dung để PATCH đánh dấu đã xử lý mà không phải migrate dữ liệu cũ) */
function reportIdOf(it) {
  return hash([it.at, it.slug, it.ch, it.text].join('|'));
}

/* gửi email báo lỗi (Resend). Chưa cấu hình thì trả sent:false + lý do, KHÔNG ném lỗi. */
/* Gửi email báo lỗi cho quản trị. Hai đường, tự chọn:
   1) RESEND_API_KEY + MAIL_FROM  → Resend (thư đẹp, cần tên miền đã xác thực).
   2) MAIL_TO                     → FormSubmit (KHÔNG cần khoá, không cần tên miền:
      điền email nhận là xong; lần gửi đầu FormSubmit gửi 1 thư xác nhận, bấm
      Confirm trong thư đó là từ đó về sau thư về đều).
   Chưa đặt gì thì báo lỗi vẫn được lưu vào KV và hiện ở tab Báo lỗi trong /admin. */
async function mailReport(env, it) {
  const to = String(env.MAIL_TO || '').split(',').map((s) => s.trim()).filter(Boolean);
  const admins = adminEmails(env);
  const line = 'Báo lỗi · ' + (it.title || it.slug || 'không rõ bộ') + (it.ch ? ' · chương ' + it.ch : '');
  const body = [
    line,
    it.url ? it.url : '(không có link)',
    it.image ? 'Ảnh chụp: ' + new URL(it.image, String(env.SITE_BASE || 'https://ssochuz.pages.dev')).href : '',
    '',
    it.text,
    '',
    '— Gửi từ ssochuz library lúc ' + it.at + ' · người gửi: ' + it.who,
  ].join('\n');
  const key = env.RESEND_API_KEY, from = env.MAIL_FROM;
  if (key && from) {
    if (!admins.length) return { sent: false, reason: 'chưa đặt ADMIN_EMAILS nên không biết gửi cho ai' };
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: admins, subject: line, text: body, reply_to: (it.who && it.who.indexOf('@') > 0) ? it.who : undefined }),
      });
      await r.json().catch(() => ({}));
      if (r.ok) return { sent: true, reason: 'đã chuyển email tới ban biên tập' };
      return { sent: false, reason: 'dịch vụ email tạm từ chối (' + r.status + ')' };
    } catch (e) {
      return { sent: false, reason: 'chưa kết nối được dịch vụ email' };
    }
  }
  const box = to.length ? to : admins;
  if (key && !from) return { sent: false, reason: 'thiếu MAIL_FROM (địa chỉ gửi) — điền địa chỉ đã xác thực trong Resend' };
  if (!box.length) return { sent: false, reason: 'chưa đặt MAIL_TO (hoặc ADMIN_EMAILS) nên chưa biết gửi email cho ai' };
  try {
    const r = await fetch('https://formsubmit.co/ajax/' + encodeURIComponent(box[0]), {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        _subject: line,
        _template: 'table',
        _captcha: 'false',
        'Truyện': it.title || it.slug || '',
        'Chương': it.ch ? String(it.ch) : 'cả bộ',
        'Link': it.url || '',
        'Ảnh chụp': it.image || '(không có)',
        'Người gửi': it.who || 'khách',
        'Nội dung báo lỗi': it.text,
      }),
    });
    const d = await r.json().catch(() => ({}));
    const msg = String((d && (d.message || d.error)) || '');
    if (r.ok && String(d && d.success) === 'true') return { sent: true, reason: 'đã chuyển email tới ban biên tập' };
    if (/confirm|activat|xác nhận/i.test(msg)) {
      return { sent: false, reason: 'quản trị cần mở hộp thư nhận và bấm “Confirm/Activate” FormSubmit một lần' };
    }
    return { sent: false, reason: 'dịch vụ email tạm từ chối (' + r.status + ')' };
  } catch (e) {
    return { sent: false, reason: 'chưa kết nối được dịch vụ email' };
  }
}

/* GET /api/admin/reports — danh sách báo lỗi gần nhất để trang quản trị xem lại
   PATCH /api/admin/reports — đánh dấu đã xử lý / mở lại 1 báo lỗi {id, done} */
async function adminReports(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const items = ((await env.CZ_KV.get('report', { type: 'json' })) || []).map((x) => (
    Object.assign({}, x, { id: x.id || reportIdOf(x), done: !!x.done })
  ));
  const q = String(new URL(req.url).searchParams.get('q') || '').toLowerCase();
  const out = q ? items.filter((x) => (x.text + ' ' + x.title + ' ' + x.slug).toLowerCase().indexOf(q) >= 0) : items;
  const open = items.filter((x) => !x.done).length;
  const hasMail = (!!env.RESEND_API_KEY && !!env.MAIL_FROM) || !!env.MAIL_TO || !!(env.ADMIN_EMAILS && String(env.ADMIN_EMAILS).trim());
  /* Bản ≤ 1.10.0 thiếu `{ cors, … }` ở dòng dưới → trình duyệt chặn response
     (200 OK mà không có Access-Control-Allow-Origin), tab Báo lỗi chỉ báo
     "Failed to fetch" trong khi mọi tab khác vẫn chạy. ĐỪNG BỎ: endpoint admin
     nào cũng phải trả `cors`, và `no-store` vì danh sách này có email người đọc. */
  return json({ ok: true, items: out.slice(0, 300), count: out.length, open, mail: hasMail },
    { cors, headers: { 'cache-control': 'no-store' } });
}

async function patchReport(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const id = String(body.id || '');
  const done = !!body.done;
  if (!id) return json({ ok: false, error: 'thiếu id báo lỗi' }, { status: 400, cors });
  const list = (await env.CZ_KV.get('report', { type: 'json' })) || [];
  const it = list.find((x) => reportIdOf(x) === id);
  if (!it) return json({ ok: false, error: 'không thấy báo lỗi cần đổi trạng thái' }, { status: 404, cors });
  it.done = done;
  it.doneAt = done ? new Date().toISOString() : '';
  await env.CZ_KV.put('report', JSON.stringify(list));
  await logAct(env, (done ? 'đã xử lý báo lỗi: ' : 'mở lại báo lỗi: ') + (it.title || it.slug || '?'), req, { kind: 'bao-loi', target: it.slug || '' });
  const open = list.filter((x) => !x.done).length;
  return json({ ok: true, id, done, open }, { cors, headers: { 'cache-control': 'no-store' } });
}

async function adminVoters(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const u = new URL(req.url);
  const slug = cleanSlug(u.searchParams.get('slug'));
  if (!slug) return json({ ok: false, error: 'thiếu slug hợp lệ' }, { status: 400, cors });
  const hubV = soLieuHub(env);
  if (hubV) {
    /* Có DO: cùng một hình dạng trả về, chỉ khác chỗ lấy dữ liệu. */
    const one = await hubJson(hubV, '/stats?days=3650');
    const itV = one && one.items && one.items[slug];
    if (itV) {
      const bookV = [];
      const chaptersV = {};
      Object.keys(itV.voters || {}).forEach((key) => {
        const m = String(key).match(/#(\d+)$/);
        const chV = m ? parseInt(m[1], 10) : 0;
        const val = itV.voters[key];
        const info = voterInfo(key, chV);
        info.at = (val && typeof val === 'object' && val.t) ? val.t : '';
        if (chV > 0) {
          const box = chaptersV[chV] || (chaptersV[chV] = { count: 0, voters: [] });
          box.voters.push(info);
        } else bookV.push(info);
      });
      Object.keys(chaptersV).forEach((chX) => { chaptersV[chX].count = chaptersV[chX].voters.length; });
      const pubV = publicStat(itV, dayStr());
      return json({
        ok: true, slug, source: 'do',
        total: pubV.votes,
        counted: Math.max(0, (itV.got || {}).votes || 0),
        base: Math.max(0, (itV.base || {}).votes || 0),
        voters: Object.keys(itV.voters || {}).length,
        book: { count: bookV.length, voters: bookV },
        chapters: chaptersV, chapVotes: pubV.chapVotes,
        updatedAt: itV.updatedAt || '',
      }, { cors, headers: { 'cache-control': 'no-store' } });
    }
  }
  await flushStats(env);
  const st = await readStatsFresh(env);
  const it = statOf(st, slug);
  const book = [];
  const chapters = {};
  Object.keys(it.voters || {}).forEach((key) => {
    const m = String(key).match(/#(\d+)$/);
    const ch = m ? parseInt(m[1], 10) : 0;
    const val = it.voters[key];
    const info = voterInfo(key, ch);
    info.at = (val && typeof val === 'object' && val.t) ? val.t : '';
    if (ch > 0) {
      const box = chapters[ch] || (chapters[ch] = { count: 0, voters: [] });
      box.voters.push(info);
    } else book.push(info);
  });
  Object.keys(chapters).forEach((ch) => { chapters[ch].count = chapters[ch].voters.length; });
  const pub = publicStat(it, dayStr());
  return json({
    ok: true, slug, source: 'kv',
    total: pub.votes,                                   /* tổng phiếu đang hiện trên web */
    counted: Math.max(0, (it.got || {}).votes || 0),    /* phần web tự đếm được */
    base: Math.max(0, (it.base || {}).votes || 0),      /* số cũ nhập từ Firebase/file */
    voters: Object.keys(it.voters || {}).length,
    book: { count: book.length, voters: book },
    chapters, chapVotes: pub.chapVotes,
    updatedAt: it.updatedAt || '',
  }, { cors, headers: { 'cache-control': 'no-store' } });
}
/* Trừ phiếu khỏi tổng: ưu tiên trừ phần web đếm được, hết thì trừ tiếp số cũ,
   và trừ dần vào lịch sử ngày gần nhất để biểu đồ không đứng số cũ. */
function decVotes(it, n) {
  n = Math.max(0, Math.round(Number(n) || 0));
  if (!n) return;
  it.got = it.got || { views: 0, votes: 0 };
  it.base = it.base || { views: 0, votes: 0 };
  const cut = Math.min(it.got.votes || 0, n);
  it.got.votes = Math.max(0, (it.got.votes || 0) - cut);
  let left = n - cut;
  if (left > 0) { it.base.votes = Math.max(0, (it.base.votes || 0) - left); left = 0; }
  let rest = n;
  Object.keys(it.days || {}).sort().reverse().forEach((k) => {
    if (rest <= 0) return;
    const d = it.days[k];
    const take = Math.min(d.o || 0, rest);
    d.o = (d.o || 0) - take;
    rest -= take;
  });
}
/* POST /api/admin/vote-remove { slug, ch, keys: [...] } — gỡ phiếu của người được chọn */
async function adminVoteRemove(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const slug = cleanSlug(body.slug);
  if (!slug) return json({ ok: false, error: 'thiếu slug hợp lệ' }, { status: 400, cors });
  const ch = Math.max(0, Math.min(99999, parseInt(body.ch, 10) || 0));
  const keys = (Array.isArray(body.keys) ? body.keys : [])
    .map((k) => String(k || '').slice(0, 120)).filter(Boolean);
  if (!keys.length) return json({ ok: false, error: 'chưa chọn phiếu nào để gỡ' }, { status: 400, cors });
  const bad = keys.filter((k) => (ch > 0 ? !k.endsWith('#' + ch) : k.includes('#')));
  if (bad.length) {
    return json({ ok: false, error: 'có phiếu không thuộc ' + (ch > 0 ? ('chương ' + ch) : 'phiếu cả bộ') }, { status: 400, cors });
  }
  const hubRm = soLieuHub(env);
  if (hubRm) {
    /* Có DO: đọc đúng bộ này, bỏ các khoá được chọn, rồi ghi lại giá trị TUYỆT
       ĐỐI (một dòng). Luật “trừ vào tổng, giữ số không âm” nằm ở decVotes —
       dùng lại y nguyên, nên số hiển thị khớp bản KV từng li. */
    const fullRm = await readStatsHubFull(env);
    const itRm = fullRm && fullRm.items ? fullRm.items[slug] : null;
    if (itRm) {
      let removedR = 0;
      keys.forEach((k) => { if (itRm.voters[k] != null) { delete itRm.voters[k]; removedR++; } });
      if (removedR) {
        decVotes(itRm, removedR);
        if (ch > 0) {
          itRm.chap[ch] = Math.max(0, (Number(itRm.chap[ch]) || 0) - removedR);
          if (!itRm.chap[ch]) delete itRm.chap[ch];
        }
        const spec = {
          slug,
          gotVotes: Math.max(0, (itRm.got || {}).votes || 0),
          baseVotes: Math.max(0, (itRm.base || {}).votes || 0),
          voters: Object.keys(itRm.voters || {}),
          chap: itRm.chap || {},
          days: itRm.days || {},
          updatedAt: new Date().toISOString(),
        };
        const outRm = await hubJson(hubRm, '/stat', { method: 'POST', body: spec });
        if (outRm && outRm.ok) {
          await logAct(env, 'gỡ ' + removedR + ' phiếu ' + (ch > 0 ? ('chương ' + ch) : 'cả bộ') + ' · ' + slug, req, { kind: 'phieu', target: slug });
          const pubR = publicStat(itRm, dayStr());
          return json({ ok: true, slug, ch, removed: removedR, total: pubR.votes, chapVotes: pubR.chapVotes },
            { cors, headers: { 'cache-control': 'no-store' } });
        }
      } else {
        const pubR = publicStat(itRm, dayStr());
        return json({ ok: true, slug, ch, removed: 0, total: pubR.votes, chapVotes: pubR.chapVotes },
          { cors, headers: { 'cache-control': 'no-store' } });
      }
    }
  }
  await flushStats(env);
  const dropped = dropQueuedVotes(slug, ch);   /* đừng để hàng đợi đặt lại phiếu vừa gỡ */
  const st = await readStatsFresh(env);
  const it = statOf(st, slug);
  let removed = 0;
  keys.forEach((k) => { if (it.voters[k] != null) { delete it.voters[k]; removed++; } });
  if (removed) {
    decVotes(it, removed);
    if (ch > 0) {
      it.chap[ch] = Math.max(0, (Number(it.chap[ch]) || 0) - removed);
      if (!it.chap[ch]) delete it.chap[ch];
    }
    it.updatedAt = new Date().toISOString();
    await writeStats(env, st);
  }
  await logAct(env, 'gỡ ' + removed + ' phiếu ' + (ch > 0 ? ('chương ' + ch) : 'cả bộ') + ' · ' + slug, req, { kind: 'phieu', target: slug });
  const pub = publicStat(it, dayStr());
  return json({ ok: true, slug, ch, removed, total: pub.votes, chapVotes: pub.chapVotes },
    { cors, headers: { 'cache-control': 'no-store' } });
}
/* POST /api/admin/votes/reset { slug?, ch? } — đưa phiếu về 0 để bắt đầu lại
   · không có slug → reset MỌI bộ
   · không có ch   → xoá cả phiếu cả bộ lẫn phiếu từng chương (GIỮ lượt đọc)
   · ch = 12       → chỉ xoá phiếu của chương 12 (của 1 bộ, hoặc của mọi bộ) */
async function adminVotesReset(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const slug = cleanSlug(body.slug);
  const hasCh = body.ch != null && body.ch !== '';
  const ch = hasCh ? Math.max(1, Math.min(99999, parseInt(body.ch, 10) || 0)) : 0;
  const hubRs = soLieuHub(env);
  if (hubRs) {
    /* Có DO: cùng luật reset, chỉ khác là ghi thẳng giá trị tuyệt đối cho từng
       bộ (một dòng/bộ) thay vì ghi lại cả khoá JSON. */
    const fullRs = await readStatsHubFull(env);
    if (fullRs && fullRs.items) {
      const targetsR = slug ? [slug] : Object.keys(fullRs.items || {});
      let storiesR = 0, clearedR = 0;
      const specsR = {};
      targetsR.forEach((s2) => {
        const it = fullRs.items[s2];
        if (!it) return;
        it.got = it.got || { views: 0, votes: 0 };
        it.base = it.base || { views: 0, votes: 0 };
        it.days = it.days || {};
        let nR = 0;
        if (ch > 0) {
          Object.keys(it.voters || {}).forEach((k) => { if (String(k).endsWith('#' + ch)) { delete it.voters[k]; nR++; } });
          const shown = Number(it.chap[ch]) || 0;
          if (shown > nR) nR = shown;
          if (it.chap[ch]) delete it.chap[ch];
          decVotes(it, nR);
        } else {
          nR = Math.max(Object.keys(it.voters || {}).length,
            (Number(it.got.votes) || 0) + (Number(it.base.votes) || 0));
          it.voters = {};
          it.chap = {};
          it.got.votes = 0;
          it.base.votes = 0;
          Object.keys(it.days).forEach((d) => { it.days[d].o = 0; });
        }
        specsR[s2] = {
          gotVotes: Math.max(0, it.got.votes || 0),
          baseVotes: Math.max(0, it.base.votes || 0),
          voters: Object.keys(it.voters || {}),
          chap: it.chap || {},
          days: it.days,
          updatedAt: new Date().toISOString(),
        };
        if (nR) storiesR++;
        clearedR += nR;
      });
      if (Object.keys(specsR).length) {
        const outRs = await hubJson(hubRs, '/stat', { method: 'POST', body: { items: specsR } });
        if (outRs && outRs.ok) {
          await logAct(env, 'reset phiếu ' + (slug ? ('bộ ' + slug) : 'TẤT CẢ bộ') +
            (ch > 0 ? (' · chỉ chương ' + ch) : '') + ' — xoá ' + clearedR + ' phiếu', req,
            { kind: 'phieu', target: slug || 'TẤT CẢ' });
          return json({ ok: true, slug: slug || '', ch, stories: storiesR, cleared: clearedR },
            { cors, headers: { 'cache-control': 'no-store' } });
        }
      }
    }
  }
  await flushStats(env);
  /* 13/12/2026 — reset phải XOÁ Ý ĐỊNH trong hàng đợi phiếu, nếu không lần ghi
     kế tiếp đặt lại đúng những phiếu vừa reset (hàng đợi là “ý định cuối cùng”
     và giờ gộp lâu hơn nên cửa sổ lộ lỗi rộng hơn trước). */
  dropQueuedVotes(slug || null, hasCh ? ch : null);
  const st = await readStatsFresh(env);
  const targets = slug ? [slug] : Object.keys(st.items || {});
  let stories = 0, cleared = 0;
  targets.forEach((s) => {
    const it = statOf(st, s);
    it.got = it.got || { views: 0, votes: 0 };
    it.base = it.base || { views: 0, votes: 0 };
    it.days = it.days || {};
    let n = 0;
    if (ch > 0) {
      Object.keys(it.voters || {}).forEach((k) => { if (String(k).endsWith('#' + ch)) { delete it.voters[k]; n++; } });
      const shown = Number(it.chap[ch]) || 0;
      if (shown > n) n = shown;                    /* số phiếu chương có thể lớn hơn số khoá còn lại */
      if (it.chap[ch]) delete it.chap[ch];
      decVotes(it, n);
    } else {
      n = Math.max(Object.keys(it.voters || {}).length,
        (Number(it.got.votes) || 0) + (Number(it.base.votes) || 0));
      it.voters = {};
      it.chap = {};
      it.got.votes = 0;
      it.base.votes = 0;
      Object.keys(it.days).forEach((d) => { it.days[d].o = 0; });
    }
    it.updatedAt = new Date().toISOString();
    if (n) stories++;
    cleared += n;
  });
  await writeStats(env, st);
  await logAct(env, 'reset phiếu ' + (slug ? ('bộ ' + slug) : 'TẤT CẢ bộ') +
    (ch > 0 ? (' · chỉ chương ' + ch) : '') + ' — xoá ' + cleared + ' phiếu', req, { kind: 'phieu', target: slug || 'TẤT CẢ' });
  return json({ ok: true, slug: slug || '', ch, stories, cleared },
    { cors, headers: { 'cache-control': 'no-store' } });
}
/* LƯU Ý: health PHẢI gửi kèm header CORS. Trang quản trị (admin.js) gọi
   /api/health từ domain khác bằng fetch — nếu response thiếu
   Access-Control-Allow-Origin thì trình duyệt CHẶN kết quả (dù status 200),
   fetch ném "Failed to fetch" và admin báo nhầm là Worker chưa deploy. */
/* 02/12/2026 · CACHE `health()` TRONG RAM 20 GIÂY.
   Không có cache, mỗi lượt mở trang quản trị + mỗi phút của dịch vụ theo dõi
   là 3 lượt đọc KV (registry, stats, ghim Supabase). Trang quản trị tự hỏi lại
   theo nhịp, nhiều tab mở cùng lúc là nhân lên. Bản trong RAM chỉ phục vụ câu
   hỏi *cùng isolate* trong 20 giây; số liệu trong đó vốn đã là ảnh chụp nên
   không ai thấy gì khác. Lượt gọi `?fresh=1` (nút “làm mới”) bỏ qua cache.
   Lỗi bất kỳ ⇒ trả bản mới, KHÔNG giữ cache hỏng. */
let _healthAt = 0;
let _healthBody = null;
/* Dấu nhận dạng “cùng một môi trường” cho cache health(). Không dùng tham chiếu
   `env` (meteredEnv bọc lại mỗi request ⇒ object mới) cũng không dùng
   `env.CZ_KV` (proxy mới mỗi lượt). Gắn một chuỗi ngẫu nhiên lên ENV GỐC ở lần
   gặp đầu tiên — chuỗi này sống cùng env, nên mọi request tới cùng env đều
   đọc ra như nhau, còn env giả của bài kiểm thì khác nhau. */
let _healthEnvTag = '';
async function health(env, cors, req) {
  if (!env.CZ_KV) return json({ ok: true, version: VERSION, kv: false, books: 0, novels: 0, regRev: '', lastWrite: '', now: new Date().toISOString(), adminConfigured: !!adminKey(env), hint: 'chưa bind CZ_KV' }, { cors });
  /* Mốc ghi gần nhất nay nằm trong metadata của chính `registry` — bỏ hẳn khoá
     `_last` (mỗi thao tác lưu trước đây tốn thêm 1 lượt GHI chỉ để ghi mốc). */
  let fresh = false;
  try { fresh = new URL((req && req.url) || 'https://x/').searchParams.get('fresh') === '1'; } catch (e) { fresh = false; }
  /* Cache khoá theo KHOÁ KV GỐC, không theo object `env`: mỗi request đi qua
     meteredEnv() nên `env` là object BỌC MỚI mỗi lượt — so theo `env` thì không
     bao giờ trúng (đo được: 3 lượt gọi = 9 lượt đọc KV). `env.CZ_KV` là cùng
     một tham chiếu trên production; trong bài kiểm, mỗi env giả có KV riêng nên
     vẫn tách đúng (8 khẳng định health của t_worker không còn nhận bản cũ). */
  /* Thẻ gắn lên CHÍNH khoá KV GỐC (đi xuyên proxy bằng cách gán thuộc tính — proxy
     chuyển tiếp set xuống target). Nhờ vậy mọi request cùng một khoá KV đọc ra
     cùng thẻ, dù `env` và `env.CZ_KV` đều là object mới mỗi lượt. */
  let envTag = '';
  try {
    const kvTarget = env.CZ_KV;
    if (!kvTarget.__czHealthTag) {
      kvTarget.__czHealthTag = 'e' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    }
    envTag = String(kvTarget.__czHealthTag);
  } catch (e) { envTag = ''; }
  if (!fresh && _healthBody && _healthEnvTag === envTag && Date.now() - _healthAt < 20000) {
    return json(_healthBody, { cors, headers: { 'cache-control': 'no-store', 'x-cz-health': 'ram' } });
  }
  const regMeta = await env.CZ_KV.getWithMetadata('registry', { type: 'json' }).catch(() => ({ value: null, metadata: null }));
  const last = (regMeta && regMeta.metadata && regMeta.metadata.saved) || '';
  const reg = regMeta && regMeta.value;
  /* 24/11/2026: bỏ KV.list đếm `book:` — mỗi lượt gọi /api/health (monitor,
     admin) tốn 1 lượt LIST, mà hạn mức LIST chỉ 1.000/ngày. Số bộ lấy thẳng
     từ registry vừa đọc ở trên. */
  const books = reg && Array.isArray(reg.lib) ? reg.lib.length : 0;
  const st = await readStats(env);
  const reads = kvReadSnapshot(env);
  let views = 0, votes = 0;
  Object.keys(st.items).forEach((k) => {
    const it = st.items[k] || {};
    views += ((it.base || {}).views || 0) + ((it.got || {}).views || 0);
    votes += Math.max(0, ((it.base || {}).votes || 0) + ((it.got || {}).votes || 0));
  });
  const body = {
    ok: true, version: VERSION, kv: true, books, adminConfigured: !!adminKey(env), regRev: (reg && reg.rev) || '',
    novels: reg ? (reg.lib || []).length : 0, lastWrite: last, now: new Date().toISOString(),
    stats: {
      items: Object.keys(st.items).length, views, votes,
      /* theo dõi hạn mức: số lượt ghi khoá `stats` trong ngày + trần đang đặt */
      writesToday: Number(st.swd === dayStr() ? st.sw : 0) || 0,
      writeBudget: statsBudget(env), buffered: _buf.size, bufferedViews: pendingViews(),
      /* A2: lượt ĐỌC KV ước lượng (bộ đếm trong RAM, xem meteredEnv) */
      readsToday: reads.readsToday,
      readBudget: reads.readBudget,
      readWarn: reads.readWarn,
      readCritical: reads.readCritical,
      /* THỨ GÌ đang ăn hạn mức — xem kvKeyGroup() trong src/shared/kv-budget.js */
      byKey: reads.byKey,
      listsToday: reads.listsToday,
      listBudget: reads.listBudget,
      /* 1.29.0 — số liệu đang nằm ở đâu. `do` = Durable Object (đã bật binding);
         `kv` = đường cũ. `doLastOk` = lần cuối DO trả lời được trong máy chủ
         này, để nhìn ra “binding có nhưng DO lỗi” mà không phải đoán. */
      store: soLieuHub(env) ? 'do' : 'kv',
      doLastOk: hubLastOk() ? new Date(hubLastOk()).toISOString() : '',
    },
    overflow: await overflowStatusResolved(env),
    /* 25/12/2026: tự kiểm thanh toán Hội viên (SePay/VietQR) — CHỈ cờ boolean,
       không lộ giá trị secret. ready=true nghĩa là đủ 3 món để nhận tiền:
       ledger (binding MEMBERSHIP_DO), bank (tên NH + số TK), webhookSecret.
       Thiếu món nào thì /api/membership/order trả 503 kèm tên món thiếu. */
    membership: (() => {
      const bank = !!(String(env.VIETQR_BANK_NAME || env.BANK_NAME || env.BANK_BIN || env.VIETQR_BANK_ID || '').trim()
        && String(env.BANK_ACCOUNT_NO || env.VIETQR_ACCOUNT_NO || '').trim());
      const webhookSecret = !!String(env.VIETQR_WEBHOOK_SECRET || env.MEMBERSHIP_WEBHOOK_SECRET || '').trim();
      const ledger = !!env.MEMBERSHIP_DO;
      return { ledger, bank, webhookSecret, ready: ledger && bank && webhookSecret };
    })(),
    /* để trang quản trị biết kênh đăng nhập đã sẵn sàng chưa, thiếu biến nào.
       supabaseUrl = GHIM đang có hiệu lực (biến trên Worker hoặc URL quản trị
       lưu trong KV); supabaseKv = ghim đang lấy từ KV (không cần deploy lại). */
    auth: await (async () => {
      const pin = await supabasePin(env);
      return {
        supabase: !!pin, supabaseUrl: pin,
        supabaseEnv: !!supabaseURL(env), supabaseKv: !supabaseURL(env) && !!pin,
        supabaseHs256: !!(env.SUPABASE_JWT_SECRET), google: !!env.GOOGLE_CLIENT_ID,
        session: !!env.SESSION_SECRET, adminConfigured: adminEmails(env).length > 0,
        mail: (!!env.RESEND_API_KEY && !!env.MAIL_FROM) || !!env.MAIL_TO,
      };
    })(),
  };
  _healthBody = body; _healthAt = Date.now(); _healthEnvTag = envTag;
  return json(body, { cors });
}
async function getSchedule(env, ctx, cors) {
  if (!env.CZ_KV) return noKV(cors);
  const reg = await env.CZ_KV.get('registry', { type: 'json' });
  const sch = (reg && reg.schedule) || null;
  if (sch) return json({ ok: true, ...sch, source: (sch.source || (env.BLOG || 'https://chuseoz.blogspot.com') + '/p/lich-ra-chuong.html') }, { cors, headers: { 'cache-control': 'public, max-age=0, s-maxage=' + outerTTL(EDGE_TTL.schedule) } });
  const fresh = await readScheduleFromBlog(env);
  if (fresh) { ctx.waitUntil(env.CZ_KV.put('schedule_cache', JSON.stringify(fresh), { expirationTtl: 21600 })); return json({ ok: true, ...fresh }, { cors, headers: { 'cache-control': 'public, max-age=0, s-maxage=' + outerTTL(EDGE_TTL.schedule) } }); }
  const cached = await env.CZ_KV.get('schedule_cache', { type: 'json' });
  if (cached) return json({ ok: true, ...cached, stale: true }, { cors, headers: { 'cache-control': 'public, max-age=0, s-maxage=' + outerTTL(EDGE_TTL.schedule) } });
  return json({ ok: false, error: 'chưa có lịch ra chương' }, { status: 404, cors });
}
async function readScheduleFromBlog(env) {
  const blog = (env.BLOG || 'https://chuseoz.blogspot.com').replace(/\/+$/, '');
  /* dùng feed JSON của Blogger: nhẹ, không cần parse HTML nặng */
  const u = blog + '/feeds/pages/default?alt=json&path=' + encodeURIComponent('/p/lich-ra-chuong.html');
  const r = await fetch(u, { headers: { 'user-agent': 'chuseoz-worker/1.0' }, cf: { cacheTtl: 600, cacheEverything: true } });
  if (!r.ok) return null;
  let d; try { d = await r.json(); } catch (e) { return null; }
  const e0 = d && d.feed && d.feed.entry && d.feed.entry[0];
  if (!e0) return null;
  const html = (e0.content && e0.content.$t) || '';
  const text = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const items = [];
  const re = /(Thứ\s*[0-9](?:\s*[,và]+\s*Thứ\s*[0-9])?)\s*[:\-–]?\s*([^:]{0,90}?)\s*(?:[:\-–]\s*)(.{0,160})/gi;
  let m;
  while ((m = re.exec(text)) && items.length < 12) {
    items.push({ days: m[1].trim(), title: m[2].trim(), detail: m[3].trim().slice(0, 160) });
  }
  const note = (text.match(/Lịch có thể[^.]*\./) || [''])[0];
  return { items, note, updated: vnDay(), source: blog + '/p/lich-ra-chuong.html' };
}
async function seed(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  let d; try { d = await req.json(); } catch (e) { return json({ ok: false, error: 'JSON lỗi' }, { status: 400, cors }); }
  const out = { books: 0, failed: [] };
  if (d.registry) { await env.CZ_KV.put('registry', registryJSON(d.registry), { metadata: { saved: new Date().toISOString(), rev: d.registry.rev || '' } }); sbPinReset(env); }
  const books = d.books || {};
  for (const slug of Object.keys(books)) {
    try {
      /* giữ khóa mật mã đang có — nạp lại dữ liệu KHÔNG được tự mở khóa */
      const oldB = await env.CZ_KV.get('book:' + slug, { type: 'json' }).catch(() => null);
      if (oldB && oldB.lock && !books[slug].lock) books[slug].lock = oldB.lock;
      const b = books[slug];
      if (b && typeof b === 'object' && Array.isArray(b.chapters)) {
        /* seed là đường KHÔI PHỤC từ bản sao lưu (tools/pull_from_kv.py →
           push_to_kv.py → /api/seed). Bản sao lưu lấy từ KV — vốn đã được
           sanitize lúc ghi — nhưng tệp có thể bị sửa tay hoặc sinh từ nguồn
           ngoài, nên đường này phải sanitize như putBook/putChapter, không
           được ghi HTML thô vào KV. */
        b.chapters.forEach((c) => { if (c) { c.html = sanitizeChapterHtml(c.html); c.status = normChapterStatus(c.status, 'published'); } });
      }
      await env.CZ_KV.put('book:' + slug, JSON.stringify(books[slug])); out.books++;
    }
    catch (e) { out.failed.push(slug); }
  }
  /* nạp xong: đếm lại số chương để registry không treo con số cũ (bệnh "30 chương") */
  let counts = { fixed: [], missing: [], orphan: [], books: 0 };
  if (d.registry) {
    const reg2 = await env.CZ_KV.get('registry', { type: 'json' });
    counts = await applyRealCounts(env, reg2);
    if (counts.fixed.length) {
      await env.CZ_KV.put('registry', registryJSON(reg2), { metadata: { saved: new Date().toISOString(), rev: reg2.rev || '' } });
    }
  }
  await logAct(env, 'nạp dữ liệu: ' + out.books + ' bộ' + (counts.fixed && counts.fixed.length ? ' · sửa số chương ' + counts.fixed.length + ' bộ' : ''), req, { kind: 'he-thong' });
  return json({ ok: true, ...out, registry: !!d.registry, recount: counts.fixed || [] }, { cors });
}

/* ============================================================================
   SỐ LIỆU XẾP HẠNG TRÊN KV (thay cho Firebase)
   ----------------------------------------------------------------------------
   Tất cả nằm trong 1 khoá KV `stats`:
     { updatedAt, items: { <slug>: {
         base:   { views, votes }   ← số cũ mang sang (nạp 1 lần, không cộng dồn lại)
         got:    { views, votes }   ← số web đếm được từ khi dùng Worker
         days:   { 'YYYY-MM-DD': { v: lượt đọc, o: phiếu } }   ← giữ 45 ngày
         voters: { <uid|vid>: 1 }   ← để 1 người chỉ 1 phiếu, bỏ phiếu được
     } } }
   Số hiện ra = base + got.
   Lượt đọc được ĐỆM trong RAM của isolate rồi mới ghi (mỗi ~20 giây 1 lần) để
   không đụng trần ghi của KV; bình chọn thì ghi ngay vì ít.
   Muốn chính xác tuyệt đối ở lưu lượng lớn thì nâng lên Durable Object — với
   quy mô web này KV là đủ và rẻ hơn nhiều.
   ============================================================================ */
const STATS_KEY = 'stats';
/* ---------------------------------------------------------------------------
   NHỊP GHI KV — TIẾT KIỆM HẠN MỨC MIỄN PHÍ (bản 1.11.0)
   ---------------------------------------------------------------------------
   Gói miễn phí của Cloudflare chỉ cho ~1.000 lượt GHI mỗi ngày. Bản cũ ghi
   khoá `stats` mỗi 10 giây bất kể có ai xem hay không → riêng một khoá đã tốn
   8.640 lượt/ngày, vượt hạn mức, KV trả 429 và mọi thứ ghi được (số liệu,
   phiếu, lưu chương) bắt đầu lỗi.
   Nay số liệu gom trong RAM rồi chỉ ghi khi THẬT SỰ đáng ghi:
     · đệm đủ KV_FLUSH.events thay đổi → ghi ngay (web đông, không mất số);
     · hết giờ hẹn KV_FLUSH.timerMs    → ghi nếu có ≥3 thay đổi, hoặc nếu bản
       trong RAM đã giữ quá KV_FLUSH.holdMs, hoặc nếu còn “tem” hạn mức của
       ngày (xem budgetCredits — ngân sách chia đều theo thời gian trong ngày);
     · hết ngân sách thì nằm chờ trong RAM, vẫn hiện đủ trên /api/stats.
   Số lượt ghi đã dùng của ngày nằm ngay trong khoá `stats` (`sw`/`swd`) nên
   nhiều isolate vẫn nhìn chung một ngân sách. Ghi hỏng thì nhét lại vào đệm,
   không mất số. Người đọc không thấy chậm: /api/stats luôn cộng phần đang đệm
   trong RAM, còn bảng xếp hạng vốn đã lưu ở biên 60 giây.
   Đổi trần ghi bằng biến STATS_WRITE_BUDGET (mặc định 240 lượt/ngày).
   --------------------------------------------------------------------------- */
/* Các con số nhịp ghi nằm ở src/shared/kv-budget.js (Worker + bài kiểm thử dùng
   chung một nguồn): FLUSH_EVENTS, FLUSH_EVENTS_TIMER, FLUSH_TIMER_MS,
   FLUSH_HOLD_MAX, STATS_WRITE_BUDGET… */
const DAY_KEEP = 45;         /* giữ bao nhiêu ngày để xếp hạng ngày/tuần/tháng */
const VOTER_CAP = 20000;     /* tối đa bao nhiêu người bầu/bộ (chống phình khoá) */
let _buf = new Map();        /* slug -> { v: lượt đọc, o: phiếu } đang đệm */
/* 13/12/2026 — ĐẾM GỘP THAY VÌ MỘT PHẦN TỬ MAP CHO MỖI LƯỢT XEM.
   Bản cũ cộng thẳng vào Map, nên 300 lượt xem là 300 lần đụng Map + 300 lần
   đụng `_bufOps`; mỗi lượt xem còn chạy qua nhánh hẹn giờ. Nay chỉ cộng hai
   số nguyên trong RAM, tới ngưỡng (hoặc tới giờ hẹn) mới đổ vào `_buf`. Chi
   phí mỗi lượt xem về 0 thao tác KV và gần 0 thao tác bộ nhớ.
   `_pvN` chờ đổ; `_pvAt` để biết đã chờ bao lâu (cho shouldFlushOnTimer). */
let _pv = new Map();         /* slug -> lượt xem đếm gộp, chưa đổ vào _buf */
let _pvN = 0;                /* tổng số lượt xem đang chờ đổ */
let _pvAt = 0;               /* lúc bắt đầu chờ */
/* Hẹn giờ ghi vẫn giữ cho lượt xem (một lượt đọc lẻ loi phải xuống KV được kể
   cả khi không còn ai gọi /api/stats). `scheduleFlush` đã tự gộp: chỉ MỘT hẹn
   giờ sống tại một thời điểm, nên hẹn giờ không nhân theo số lượt xem. */
function addViewLite(slug) {
  _pv.set(slug, (_pv.get(slug) || 0) + 1);
  _pvN++;
  if (!_pvAt) _pvAt = Date.now();
}
/* đổ lượt xem đang chờ vào đệm chung (gọi trước khi đọc/ghi số liệu) */
function foldPendingViews() {
  if (!_pvN) return 0;
  const n = _pvN;
  _pv.forEach((v, slug) => {
    const c = _buf.get(slug) || { v: 0, o: 0 };
    c.v += v; _buf.set(slug, c);
  });
  _bufOps += n;
  if (!_bufStart) _bufStart = _pvAt || Date.now();
  if (!_bufAt) _bufAt = Date.now();
  _pv = new Map(); _pvN = 0; _pvAt = 0;
  return n;
}
function pendingViews() { return _pvN; }
let _bufAt = 0;              /* lúc ghi xong lần gần nhất */
let _bufOps = 0;             /* bao nhiêu thay đổi đang nằm trong đệm */
let _bufStart = 0;           /* lúc thay đổi ĐẦU TIÊN còn đang đệm */
let _chain = Promise.resolve();  /* hàng đợi đọc–sửa–ghi khoá `stats` */
let _swUsed = 0;             /* đã ghi khoá `stats` bao nhiêu lượt trong ngày */
let _swDay = '';
/* ===== HÀNG ĐỢI PHIẾU BẦU (02/12/2026) =====================================
   Bản trước: mỗi cú bấm thích là MỘT vòng đọc–sửa–ghi khoá `stats` (1 đọc +
   1 ghi KV). Một chương hot có 200 lượt thích trong buổi tối ⇒ 400 lượt chạm
   KV chỉ cho khoá đó, cộng với nhịp ghi số liệu ⇒ hết hạn mức ghi 1.000/ngày
   (xem docs/free-tier-verification.md). Nay phiếu nằm trong HÀNG ĐỢI trong
   RAM, gộp theo (slug, chương, who) và ghi chung một lượt với lượt đọc:
     · bấm thích → trả lời NGAY từ hàng đợi (người đọc không phải chờ KV);
     · người đọc thấy số của mình ngay (publicStat cộng phần đang đệm);
     · KHÔNG mất dữ liệu: bản thân phiếu là “ý định cuối cùng” nên bấm–
       bỏ–bấm chỉ còn một dòng; hàng đợi đi theo nhịp flushStats sẵn có
       (web đông / hẹn giờ / giữ quá 10 phút).
   Khoá: slug + '\u0000' + ch + '\u0000' + who  →  { want: 1|0, t }
   Ngoại lệ: chưa có `CZ_KV` hoặc hàng đợi phình quá VOTEQ_MAX thì ghi thẳng
   (giữ nguyên đường cũ, không bao giờ để RAM phình vô hạn). */
const VOTEQ_MAX = 4000;
let _vq = new Map();         /* "slug\u0000ch\u0000who" -> { slug, ch, who, want, t } */
let _vqDirty = 0;            /* số khoá đã đổi kể từ lần ghi gần nhất */
function voteKey(slug, ch, who) { return slug + '\u0000' + ch + '\u0000' + who; }
/* 13/12/2026 — QUẢN TRỊ GỠ PHIẾU THÌ HÀNG ĐỢI PHẢI QUÊN Ý ĐỊNH CŨ.
   Hàng đợi phiếu trong RAM chứa “ý định cuối cùng”; nếu quản trị gỡ một phiếu
   đang chờ, lần ghi kế tiếp sẽ đặt lại đúng phiếu đó. Trước đây phiếu vừa bấm
   là ghi gần như ngay (mỗi cú bấm một lượt đọc+ghi) nên gần như không lộ; nay
   phiếu gộp lâu hơn, phải xoá tường minh. Trả về số ý định đã bỏ. */
function dropQueuedVotes(slug, chFilter) {
  let n = 0;
  _vq.forEach((v, k) => {
    if (slug && v.slug !== slug) return;
    if (chFilter != null && Number(chFilter) > 0 && v.ch !== Number(chFilter)) return;
    _vq.delete(k); n++;
  });
  if (n) { _vqDirty = 0; }
  return n;
}
function queueVote(slug, ch, who, want) {
  const k = voteKey(slug, ch, who);
  const prev = _vq.get(k);
  _vq.set(k, { slug, ch, who, want, t: (prev && prev.t) || new Date().toISOString() });
  if (!prev) _vqDirty++;
  return _vq.get(k);
}
/* số phiếu của một bộ (hoặc một chương) đang nằm trong hàng đợi */
function queuedVotes(slug, ch) {
  let n = 0;
  _vq.forEach((v) => { if (v.slug === slug && (ch ? v.ch === ch : true) && v.want) n++; });
  return n;
}
/* Bản sao của MỘT bộ trong `stats` đã cộng phiếu đang nằm trong hàng đợi —
   dùng để trả lời con số hiện trên nút mà không phải ghi KV. Chỉ sao chép
   những bộ có phiếu đang chờ (thường 1–2 bộ) nên không tốn kém. */
function itemWithQueue(st, slug) {
  const src = st && st.items ? st.items[slug] : null;
  const copy = src ? JSON.parse(JSON.stringify(src)) : blankStat();
  const take = new Map();
  _vq.forEach((v, k) => { if (v.slug === slug) take.set(k, v); });
  if (take.size) applyVotes({ items: { [slug]: copy } }, take);
  return copy;
}
/* Áp hàng đợi phiếu lên bản `stats` đã đọc (không tự đọc/ghi — flushStats và
   postVote dùng chung). Trả số phiếu ĐÃ ĐỔI THẬT (bấm lại ý định cũ thì 0). */
function applyVotes(st, take) {
  let n = 0;
  take.forEach((v) => {
    const it = statOf(st, v.slug);
    const vkey = v.ch > 0 ? v.who + '#' + v.ch : v.who;
    const has = !!it.voters[vkey];
    if (v.want && !has) {
      if (Object.keys(it.voters).length < VOTER_CAP) it.voters[vkey] = { t: v.t };
      it.got.votes += 1;
      addDay(it, String(v.t).slice(0, 10) || dayStr(), 0, 1);
      if (v.ch > 0) it.chap[v.ch] = (Number(it.chap[v.ch]) || 0) + 1;
      n++;
    } else if (!v.want && has) {
      /* bỏ phiếu phải trừ vào NGÀY ĐÃ BẤM, không phải hôm nay */
      const originalDay = String(it.voters[vkey].t || '').slice(0, 10);
      if (it.days[originalDay]) it.days[originalDay].o = Math.max(0, (Number(it.days[originalDay].o) || 0) - 1);
      delete it.voters[vkey];
      it.got.votes = Math.max(0, it.got.votes - 1);
      if (v.ch > 0) {
        it.chap[v.ch] = Math.max(0, (Number(it.chap[v.ch]) || 0) - 1);
        if (!it.chap[v.ch]) delete it.chap[v.ch];
      }
      n++;
    }
    if (n) it.updatedAt = new Date().toISOString();
  });
  return n;
}
let _seen = new Set();       /* khử trùng lặp lượt đọc trong cùng isolate */
let _seenQ = [];
let _timer = null;           /* hẹn giờ ghi phần đang đệm, phòng khi không còn request nào nữa */

/* Tới giờ hẹn thì có nên ghi không? (web đông / giữ lâu / còn “tem” hạn mức) */
function shouldFlushOnTimer(env) {
  if (!_buf.size && !_pvN) return false;
  return flushOnTimer({
    ops: _bufOps + _pvN,
    heldMs: Date.now() - (_bufStart || _pvAt || Date.now()),
    used: _swUsed,
    credits: budgetCredits(env),
  });
}
/** Mọi thao tác đọc–sửa–ghi khoá `stats` đi qua hàng đợi này: hai lượt ghi
   chồng nhau (ghi số liệu + ghi phiếu bầu) không còn xoá số của nhau.
   @template T
   @param {() => Promise<T>} fn
   @returns {Promise<T>} */
/**
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
function statsLock(fn) {
  const run = _chain.then(fn, fn);
  _chain = run.then(() => {}, () => {});
  return run;
}
/* Không ai gọi tiếp thì vẫn ghi sau ít lâu (waitUntil giữ tiến trình sống ≤30s) */
function scheduleFlush(env, ctx) {
  if (_timer || (!_buf.size && !_pvN) || !ctx || !ctx.waitUntil) return;
  const forced = forcedFlushMs(env);
  const ms = forced || KV_FLUSH.timerMs;
  _timer = setTimeout(() => { _timer = null; }, ms + 500);
  ctx.waitUntil(new Promise((r) => setTimeout(r, ms))
    .then(() => ((forced || shouldFlushOnTimer(env)) ? flushStats(env) : 0))
    .catch(() => {})
    .then(() => { if (_timer) { clearTimeout(_timer); _timer = null; } }));
}

function dayStr(d) { return (d || new Date()).toISOString().slice(0, 10); }
/* Ngày “hôm nay” theo GIỜ VIỆT NAM (UTC+7), không theo UTC.
   Vì sao: `updated` là NGÀY ĐỘC GIẢ THẤY trên thẻ truyện (“Cập nhật 20/11”).
   Bản cũ lấy toISOString() (UTC) nên từ 00:00 tới 06:59 giờ Việt Nam vẫn ra
   ngày HÔM QUA — đăng chương lúc 1 giờ sáng thì web ghi ngày cũ, đúng lỗi
   “đăng hôm nay mà vẫn hiện ngày cũ”. Việt Nam không có giờ mùa hè nên cộng
   thẳng 7 giờ là đủ và không phụ thuộc TZ của máy chạy (Workers luôn là UTC). */
function vnDay(ms) {
  const t = Number(ms) || Date.now();
  return new Date(t + 7 * 3600000).toISOString().slice(0, 10);
}
/* `updated` (ngày cập nhật hiện trên thẻ truyện / trang truyện / RSS) phải nhảy
   khi CÓ CHƯƠNG MỚI LÊN SÓNG — trước đây chỉ đường nhập từ Blogger gán trường
   này, nên lưu chương từ /admin xong trang chủ vẫn hiện ngày cũ (lỗi người dùng
   báo). Luật: chỉ tiến, không lùi (bản ghi cũ có ngày tương lai do nhập tay thì
   giữ nguyên) và chỉ ghi khi đổi để khỏi đụng registry vô ích. */
function bumpUpdated(n, ms) {
  if (!n) return false;
  const nowMs = Number(ms) || Date.now();
  const day = vnDay(nowMs);
  let changed = false;
  /* `updated` = NGÀY (YYYY-MM-DD giờ VN) — in trên web, chỉ tiến. */
  const cur = String(n.updated || '').slice(0, 10);
  if (!cur || cur < day) { n.updated = day; changed = true; }
  /* `updatedAt` = GIỜ PHÚT chương lên sóng (ISO UTC), cũng chỉ tiến.
     Vì sao phải có thêm mốc GIỜ: `updated` chỉ là ngày nên hai bộ cùng ngày
     không biết bộ nào vừa lên sóng sau — mục “Mới cập nhật” từng nhảy theo
     SỐ CHƯƠNG thay vì thời điểm thật, người viết bấm Xuất bản mà mục chưa
     lên đầu. Có ISO giờ thì sắp xếp đúng “vừa xuất bản là lên liền”, và web
     in được “vừa xong / N giờ trước” thay vì “hôm nay” mơ hồ.
     · mốc mới hơn → ghi đúng mốc đó;
     · cùng mili-giây (hai lần lưu sát nhau) → đẩy thêm 1ms để mốc vẫn TIẾN
       nghiêm ngặt — thứ tự “ai lên sóng sau” không bao giờ hoà;
     · mốc CŨ hơn (heal lấy bằng chứng chương cũ) → giữ nguyên, không lùi
       nhưng cũng không được bịa “vừa xong”. */
  const prev = Date.parse(String(n.updatedAt || '')) || 0;
  const t = nowMs > prev ? nowMs : (nowMs === prev && prev > 0 ? prev + 1 : prev);
  if (t > prev) { n.updatedAt = new Date(t).toISOString(); changed = true; }
  return changed;
}
function cleanSlug(s) {
  s = String(s || '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{0,79}$/.test(s) ? s : '';
}
function blankStat() { return { base: { views: 0, votes: 0 }, got: { views: 0, votes: 0 }, days: {}, voters: {}, chap: {}, updatedAt: '' }; }
/* ===== BẢN ĐỌC DÙNG CHUNG TRONG RAM (13/12/2026 — giảm lượt ĐỌC KV) =========
   Vì sao: hạn mức miễn phí có 100.000 lượt ĐỌC/ngày, nghe rộng, nhưng MỖI cú
   bấm thích/bình luận/lượt xem đều đọc cả khoá `stats` (một bản JSON vài trăm
   KB) để biết trạng thái trước đó — bench đo được: 40 phiếu + 15 đánh giá =
   86 lượt đọc, 60 lần xem /api/stats = 61 lượt đọc. Web đông là ăn hạn mức chỉ
   vì đọc đi đọc lại MỘT khoá không đổi vài giây một lần.
   Nay: bản đọc gần nhất giữ trong RAM của isolate, dùng lại tối đa
   STATS_READ_TTL_MS. Ghi đi qua `writeStats` (đường DUY NHẤT ghi khoá này) nên
   bản RAM luôn được thay bằng bản vừa ghi ⇒ không bao giờ đọc phải bản cũ hơn
   chính mình vừa ghi. `readStatsFresh` dành cho chỗ cần số tuyệt đối
   (seed/import/nhập tay của quản trị).
   Đánh đổi: isolate khác ghi thì isolate này thấy chậm tối đa 15 giây — cùng
   mức “eventual” mà KV vốn có (60 giây ở biên), và mọi phép đọc–sửa–ghi đều
   chạy trong statsLock nên không ghi đè nhau. */
const STATS_READ_TTL_MS = 15000;
/* Bài kiểm cần đếm ĐÚNG số lượt đọc KV thì đặt STATS_READ_TTL=0 để tắt đệm
   (xem tests/t_worker.mjs) — mặc định 15 giây. */
function statsReadTtl(env) {
  const n = parseInt((env && env.STATS_READ_TTL) || '', 10);
  return Number.isFinite(n) && n >= 0 ? n : STATS_READ_TTL_MS;
}
let _stCache = null;          /* { at, st } */
/* `peek` = chỉ lấy bản đang có trong RAM, KHÔNG chạm KV (dùng cho đường nóng
   như /api/view: chưa có bản nào thì bỏ qua phép kiểm, lần ghi sau sẽ bù). */
async function readStats(env, opt) {
  if (!env.CZ_KV) return { updatedAt: '', items: {} };
  const fresh = opt && opt.fresh;
  /* Có DO thì số liệu nằm ở đó; đọc hụt (DO ngủ quá lâu, lỗi mạng) thì rơi
     xuống đường KV ngay bên dưới, không chặn gì. */
  const hub = await readStatsHub(env, fresh);
  if (hub) return hub;
  const peek = opt && opt.peek;
  const now = Date.now();
  if (!fresh && _stCache && now - _stCache.at < statsReadTtl(env)) return _stCache.st;
  if (peek) return _stCache ? _stCache.st : null;
  let s = null;
  try { s = await env.CZ_KV.get(STATS_KEY, { type: 'json' }); } catch (e) { s = null; }
  /* 13/12/2026 · KHOÁ CHƯA TỒN TẠI CŨNG PHẢI VÀO ĐỆM. Bản đầu tôi cho `return`
     sớm khi `stats` chưa có (bản cài mới, hoặc ngay sau khi bị xoá) ⇒ mỗi lượt
     đọc là một lượt ĐỌC KV thật, đúng lúc web mới lên còn thưa nên không ai
     thấy. Nay dựng bản rỗng rồi cũng đệm 15 giây. */
  if (!s || typeof s !== 'object') s = { updatedAt: '', items: {} };
  if (!s.items || typeof s.items !== 'object') s.items = {};
  /* học số lượt ghi của ngày từ chính khoá `stats` (nhiều isolate chung ngân sách) */
  if (s.swd === dayStr() && Number(s.sw) > _swUsed) _swUsed = Number(s.sw) || 0;
  _stCache = { at: now, st: s };
  return s;
}
/* đọc thẳng KV, bỏ qua bản RAM — cho nghiệp vụ quản trị cần số tuyệt đối */
async function readStatsFresh(env) {
  _stCache = null;
  return readStats(env, { fresh: true });
}

/* ===== BẢN ĐỌC SỐ LIỆU TỪ DO (bản 1.29.0) ================================
   Bật STATS_DO thì khối `stats` nằm trong Durable Object, đọc bằng SQL. Vẫn
   giữ một bản trong RAM 15 giây như đường KV: mỗi lượt mở trang đọc của mỗi bộ
   đều hỏi số liệu, mà số liệu vốn được phép chậm vài giây.
   ĐÁNH ĐỔI ĐÃ BIẾT: bản RAM này là của TỪNG isolate, nên hai người ở hai máy
   chủ khác nhau có thể thấy số lệch nhau trong ≤15 giây. Cùng mức “eventual”
   mà KV vốn có (60 giây ở biên), và mọi phép GHI đều chạy trong DO nên không
   có chuyện ghi đè làm mất số. */
let _hubSt = null;            /* { at, st } — bản đọc DO gần nhất */
let _hubOk = 0;               /* lần cuối DO trả lời được (để health biết DO sống) */
async function readStatsHub(env, force) {
  const stub = soLieuHub(env);
  if (!stub) return null;
  if (!force && _hubSt && Date.now() - _hubSt.at < statsReadTtl(env)) return _hubSt.st;
  const st = await hubJson(stub, '/stats?days=' + DAY_KEEP);
  if (!st || !st.items || typeof st.items !== 'object') return null;
  _hubOk = Date.now();
  _hubSt = { at: Date.now(), st };
  return st;
}
/* Toàn bộ số liệu (mọi ngày) — dùng cho đường quản trị cần số tuyệt đối. */
async function readStatsHubFull(env) {
  const stub = soLieuHub(env);
  if (!stub) return null;
  const st = await hubJson(stub, '/stats?days=' + 3650);
  return (st && st.items) ? st : null;
}
function hubLastOk() { return _hubOk; }
/* ===== GỘP LƯỢT XEM THEO TÊN BỘ (13/12/2026) ==============================
   Đo bằng tools/bench_kv.mjs (60 người đọc × 5 bộ = 300 lượt xem):
     17 lượt GHI + 17 lượt ĐỌC — mỗi lần ghi đều kèm một lần đọc CẢ khoá
     `stats` (bản JSON toàn bộ số liệu) chỉ để cộng thêm 1 vào một quầy.
   Nay lượt xem KHÔNG cần biết nội dung `stats`: gom trong RAM tới ngưỡng mới
   ghi (ngưỡng lấy từ KV_FLUSH có sẵn, nhịp hẹn giờ vẫn giữ để web thưa người
   không mất số). Đổi lại: lượt xem hiện trên web chậm hơn vài chục giây — đúng
   thứ không ai cần tức thì (bảng xếp hạng vốn lưu ở biên 60 giây).
   Ép nhịp bằng VIEW_FLUSH_EVENTS (1 = ghi ngay sau mỗi lượt, dùng cho bài
   kiểm thử cần số chính xác tức thì). */
function viewFlushEvents(env) {
  const n = parseInt((env && env.VIEW_FLUSH_EVENTS) || '', 10);
  return n > 0 ? Math.min(n, 1000) : (KV_FLUSH.viewEvents || KV_FLUSH.events);
}
async function writeStats(env, st) {
  const day = dayStr();
  /* đếm lượt ghi của khoá `stats` theo ngày — dùng cho ngân sách ở trên */
  st.sw = (st.swd === day ? (Number(st.sw) || 0) : 0) + 1;
  st.swd = day;
  st.updatedAt = new Date().toISOString();
  _swUsed = st.sw; _swDay = day;
  await env.CZ_KV.put(STATS_KEY, JSON.stringify(st), { metadata: { saved: st.updatedAt, items: Object.keys(st.items).length } });
  /* bản vừa ghi thành bản đọc dùng chung — nếu không, mọi phép đọc ngay sau
     lần ghi lại tốn một lượt ĐỌC (và có nguy cơ đọc phải bản cũ do KV eventual) */
  _stCache = { at: Date.now(), st };
}
function statOf(st, slug) {
  const it = st.items[slug] || (st.items[slug] = blankStat());
  it.base = it.base || { views: 0, votes: 0 };
  it.got = it.got || { views: 0, votes: 0 };
  it.days = it.days || {};
  it.voters = it.voters || {};
  it.chap = it.chap || {};          /* phiếu theo từng chương: { '12': 3 } */
  return it;
}
function addDay(it, day, v, o) {
  const d = it.days[day] || (it.days[day] = { v: 0, o: 0 });
  d.v += v; d.o += o;
  const ks = Object.keys(it.days).sort();
  while (ks.length > DAY_KEEP) { delete it.days[ks.shift()]; }
}
/* ghi phần đang đệm xuống KV; lỗi thì nhét lại vào đệm để khỏi mất số.
   KHÔNG ném lỗi ra ngoài: hết hạn mức KV (429) thì lượt đọc chỉ chậm lại,
   không được làm trang đọc báo lỗi. */
async function flushStats(env) {
  foldPendingViews();                 /* lượt xem đếm gộp phải vào đệm trước */
  /* 02/12/2026: ghi GỘP lượt đọc + phiếu bầu + điểm sao đang đệm trong MỘT
     lượt đọc–sửa–ghi khoá `stats` (bản cũ: mỗi cú thích là một lượt riêng,
     mỗi lượt đổi sao thêm hai lượt). Vẫn dùng chung statsLock nên không đè
     lên lần ghi khác; lỗi thì nhét lại đệm để khỏi mất số. */
  if (!env.CZ_KV) return 0;
  const hasVotes = _vq.size > 0;
  if (!_buf.size && !hasVotes) return 0;    /* foldPendingViews() đã gộp lượt xem vào _buf */
  let votes = 0;
  await statsLock(async () => {
    const takeBuf = _buf, ops = _bufOps, startAt = _bufStart;
    const takeVotes = _vq;
    _buf = new Map(); _bufOps = 0; _bufStart = 0; _bufAt = Date.now();
    _vq = new Map(); _vqDirty = 0;
    try {
      /* bản RAM dùng chung: trong 15 giây gần nhất đã có người đọc rồi thì
         không đọc lại khoá `stats` chỉ để cộng vài lượt (mỗi lần ghi trước đây
         luôn kèm một lần đọc) */
      const st = await readStats(env);
      const day = dayStr();
      for (const [slug, d] of takeBuf) {
        const it = statOf(st, slug);
        it.got.views += d.v; it.got.votes += d.o;
        addDay(it, day, d.v, d.o);
        it.updatedAt = new Date().toISOString();
      }
      votes = applyVotes(st, takeVotes);
      if (takeBuf.size || votes) await writeStats(env, st);
    } catch (e) {
      for (const [slug, d] of takeBuf) {
        const c = _buf.get(slug) || { v: 0, o: 0 };
        c.v += d.v; c.o += d.o; _buf.set(slug, c);
      }
      _bufOps += ops;
      if (!_bufStart) _bufStart = startAt || Date.now();
      /* phiếu đã bị lấy ra khỏi hàng đợi ⇒ phải trả lại, nếu không người bấm
         thích sẽ “mất” phiếu cho tới lần bấm sau. Giữ ý định CŨ NHẤT nếu trùng. */
      takeVotes.forEach((v, k) => { if (!_vq.has(k)) _vq.set(k, v); });
    }
  });
  return _buf.size ? 0 : votes;
}
function seenView(key) {
  if (_seen.has(key)) return true;
  _seen.add(key); _seenQ.push(key);
  while (_seenQ.length > 8000) _seen.delete(_seenQ.shift());
  return false;
}
/* mã người xem: vid do web gửi, không có thì lấy IP (đã băm) */
function viewerOf(req, body) {
  const vid = String((body && body.vid) || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64);
  if (vid) return 'a:' + vid;
  const ip = req.headers.get('cf-connecting-ip') || '';
  return ip ? 'i:' + hash(ip) : '';
}
/* 09/12/2026 · GỘP LÔ BỘ ĐẾM LƯỢT ĐỌC (chủ trang duyệt “gộp theo lô”).
   Cloudflare báo tài khoản chạm 50% hạn mức NGÀY của KV operations. Đo bằng KV
   giả trên chính worker này: 5 lượt xem từ 5 người ⇒ 5 đọc + 5 GHI KV (mỗi
   người một cửa sổ chống spam). Với 1.000 lượt GHI/ngày thì 200 người xem
   lần đầu trong ngày đã ăn 1/5 hạn mức, chưa kể vote/cron/registry.
   Nay khoá đếm gộp theo (bộ · KHUNG GIỜ · dải IP) thay vì từng người:
     · cửa sổ rộng hơn ⇒ cùng một khoá được dùng lại cho cả lô người xem ⇒ số
       lần ĐỌC và GHI giảm theo bậc (xem tests/t_kv_quota.mjs);
     · số liệu vẫn đếm đủ: mỗi người chỉ gộp MỘT lần trong khung, nên tổng
       lượt đọc không đổi về mặt thống kê, chỉ trễ tối đa một khung;
     · mất một lớp chống thổi số theo từng máy — bù lại khoá theo dải IP mà
       lô dùng vẫn chặn được một máy bơm số, và `seenView` (vid) vẫn giữ nguyên
       tầng chặn theo từng người trong RAM.
   Đổi độ rộng khung bằng VIEW_BUCKET_MS. */
const VIEW_BUCKET_MS = 30 * 60 * 1000;     /* 30 phút một khung cho mỗi bộ */
/* NGƯỠNG GHI của cửa sổ đếm: cứ 50 lượt gộp thì mới ghi KV một lần.
   Vì sao không ghi ngay từ lượt đầu: `rateLimit` ghi khi đếm chạm `persistAt`,
   nên đặt persistAt = 1 (bản đầu tôi thử) thì mỗi khung vẫn tốn ĐÚNG một lượt
   GHI — không giảm được gì (đo lại: 5 người xem vẫn 5 ghi). Muốn giảm thật thì
   phải chấp nhận bộ đếm nằm trong RAM isolate (miễn phí) và chỉ chốt xuống KV
   theo ngưỡng; đổi lại bộ đếm có thể “quên” khi Worker tái khởi động — chấp
   nhận được vì đây là hàng rào chống bơm số, không phải số liệu hiển thị. */
const VIEW_PERSIST_AT = 50;
/* KHOÁ KHÔNG CHỨA NGƯỜI ĐỌC. Đây là điểm cốt lõi của “gộp lô”: bản trước tôi
   để khoá có hậu tố người đọc ⇒ mỗi người một khoá ⇒ mỗi người vẫn một lượt
   ĐỌC + một lượt GHI (đo được: 5 người xem = 5 ghi, y như cũ). Bỏ hậu tố đó
   thì cả lô người xem trong cùng (bộ · khung 30 phút) dùng CHUNG một bộ đếm:
   lần đầu trong khung đọc KV một lượt, sau đó chỉ cộng trong RAM, tới ngưỡng
   50 mới ghi. Trần vẫn 1.800 lượt/khung cho mỗi bộ — quá trần thì vẫn đếm là
   “đã xem” nhưng ngừng ghi.
   Đánh đổi đã được chủ trang duyệt: mất khả năng tách lượt xem theo TỪNG máy
   (bản chất là bộ đếm chống bơm số, không phải số liệu hiển thị); giữ nguyên
   số tổng và giữ `seenView()` chặn lặp theo từng người trong RAM. */
function viewBucketKey(slug, now) {
  const slot = Math.floor((now || Date.now()) / VIEW_BUCKET_MS);
  return 'rl:view:' + slug + ':' + slot;
}
function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
function buckets(it, today) {
  const t = Date.parse(today + 'T00:00:00Z');
  const out = { vd: 0, od: 0, vw: 0, ow: 0, vm: 0, om: 0 };
  Object.keys(it.days || {}).forEach((k) => {
    const d = it.days[k], at = Date.parse(k + 'T00:00:00Z');
    if (!at || at > t) return;
    const age = (t - at) / 86400000;
    const v = d.v || 0, o = d.o || 0;
    if (age < 1) { out.vd += v; out.od += o; }
    if (age < 7) { out.vw += v; out.ow += o; }
    if (age < 31) { out.vm += v; out.om += o; }
  });
  ['vd', 'od', 'vw', 'ow', 'vm', 'om'].forEach((k) => { out[k] = Math.max(0, Math.round(out[k])); });
  return out;
}
function publicStat(it, today) {
  const b = buckets(it, today);
  const chapVotes = {};
  Object.keys(it.chap || {}).forEach((k) => {
    const v = Math.max(0, Number(it.chap[k]) || 0);
    if (v) chapVotes[k] = v;
  });
  return {
    views: ((it.base || {}).views || 0) + ((it.got || {}).views || 0),
    /* votes = TỔNG phiếu của bộ (phiếu chung + phiếu của từng chương) → bảng xếp hạng tăng thật */
    votes: Math.max(0, ((it.base || {}).votes || 0) + ((it.got || {}).votes || 0)),
    viewsDay: b.vd, votesDay: b.od,
    viewsWeek: b.vw, votesWeek: b.ow,
    viewsMonth: b.vm, votesMonth: b.om,
    chapVotes,
    trendingScore: Math.round(b.vd + 0.4 * b.vw + 2 * b.ow),
    updatedAt: it.updatedAt || '',
  };
}

/* GET /api/stats — web đọc chỗ này để vẽ bảng xếp hạng (không cần Firebase)
   · Đọc kèm phần đang ĐỆM trong RAM (chưa kịp ghi KV) để lượt đọc/bình chọn
     hiện ngay tức thì, không phải chờ đợt gom ~10 giây.
   · Bản lưu ở biên dùng được 60 giây (tiết kiệm lượt đọc KV). Bệnh cũ “vote
     xong không thấy tăng vì cache” nay khỏi bằng 2 lớp: Worker tự XOÁ cache
     sau mỗi lần ghi số liệu, còn web vẽ số mới ngay khi bấm (lạc quan). */
async function getStats(env, cors) {
  if (!env.CZ_KV) return noKV(cors);
  /* 1.29.0 — SỐ LIỆU TỪ DO: một câu SQL cho mọi bộ, không còn khoá JSON vài
     trăm KB phải đọc–cắt–gộp. Hình dạng trả về KHÔNG ĐỔI (đó là điều kiện của
     cả đợt chuyển này): web, bài kiểm, trang quản trị không phải biết số liệu
     nằm ở đâu. Phần `_buf`/`pendingVotes` bên dưới chỉ dành cho đường KV. */
  const stubS = soLieuHub(env);
  if (stubS) {
    const hubS = await readStatsHub(env, false);
    if (hubS) {
      const todayS = dayStr();
      const itemsS = {};
      Object.keys(hubS.items).forEach((slug) => { itemsS[slug] = publicStat(hubS.items[slug], todayS); });
      /* điểm sao đã nằm trong /stats của DO ⇒ KHÔNG gọi insertRatings (hàm đó
         đọc blob `rateagg` của KV, và trên đường DO sẽ là một lượt đọc + một
         lượt ghi KV vô ích — đúng thứ đợt chuyển này muốn bỏ). */
      applyRateAgg(itemsS, hubS.rateagg);
      return json({ ok: true, source: 'do', fetchedAt: new Date().toISOString(), updatedAt: hubS.updatedAt || '', items: itemsS },
        { cors, headers: { 'cache-control': 'public, max-age=0, s-maxage=' + outerTTL(EDGE_TTL.stats) } });
    }
  }
  const st = await readStats(env);
  const today = dayStr();
  /* bản sao CHỈ của những bộ đang có phiếu chờ, rồi áp hàng đợi lên đó — nhờ
     vậy người vừa bấm thích thấy số mới ngay mà KV chưa phải ghi. */
  const staged = { items: Object.assign({}, st.items) };
  if (_vq.size) {
    const touched = new Set();
    _vq.forEach((v) => touched.add(v.slug));
    touched.forEach((slug) => {
      staged.items[slug] = st.items[slug] ? JSON.parse(JSON.stringify(st.items[slug])) : blankStat();
    });
    applyVotes(staged, _vq);
  }
  const items = {};
  Object.keys(staged.items).forEach((slug) => { items[slug] = publicStat(staged.items[slug], today); });
  /* N11: + trung bình sao / số lượt đánh giá (KV rateagg:<slug>) — hòa vào cùng
     đáp ứng /api/stats để web KHÔNG phải thêm request mới. */
  await insertRatings(env, items);
  /* cộng phần đang đệm (của cả những bộ chưa có mặt trong KV) — gồm cả lượt
     xem đếm gộp chưa đổ vào _buf (13/12/2026) */
  foldPendingViews();
  for (const [slug, d] of _buf) {
    if (!d.v && !d.o) continue;
    const it = st.items[slug] || blankStat();
    const clone = {
      base: it.base || { views: 0, votes: 0 },
      got: { views: ((it.got || {}).views || 0) + d.v, votes: ((it.got || {}).votes || 0) + d.o },
      days: Object.assign({}, it.days), voters: it.voters, chap: it.chap, updatedAt: today,
    };
    const dd = Object.assign({ v: 0, o: 0 }, clone.days[today] || {});
    dd.v += d.v; dd.o += d.o;
    clone.days[today] = dd;
    items[slug] = publicStat(clone, today);
  }
  return json({ ok: true, source: 'kv', fetchedAt: new Date().toISOString(), updatedAt: st.updatedAt || '', items, pendingVotes: _vq.size },
    { cors, headers: { 'cache-control': 'public, max-age=0, s-maxage=' + outerTTL(EDGE_TTL.stats) } });
}

/* POST /api/view { slug, vid, ch } — 1 máy/1 bộ/1 ngày chỉ tính 1 lượt */
async function postView(req, env, ctx, cors) {
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const slug = cleanSlug(body.slug);
  if (!slug) return json({ ok: false, error: 'thiếu slug hợp lệ' }, { status: 400, cors });
  const who = viewerOf(req, body);
  const day = dayStr();
  if (who && seenView(slug + '|' + who + '|' + day)) return json({ ok: true, counted: false }, { cors, headers: { 'cache-control': 'no-store' } });
  /* Mã máy (vid) do web gửi nên có thể bị đổi liên tục để thổi số. Chặn theo IP
     làm lớp thứ hai: quá 1.800 lượt trong 6 giờ từ một IP thì thôi không đếm
     nữa — KHÔNG báo lỗi, người đọc bình thường (kể cả sau NAT) không thấy gì
     khác. Cửa sổ 6 giờ (thay vì 1 giờ) giữ nguyên tốc độ chặn nhưng mỗi IP chỉ
     tốn 1 lượt GHI KV cho cả buổi thay vì 1 lượt mỗi giờ. */
  /* Chặn theo IP làm lớp thứ hai, nay GỘP THEO KHUNG 3 PHÚT: cả lô người xem
     trong cùng khung dùng chung một khoá ⇒ mỗi khung tốn tối đa 1 lượt đọc +
     1 lượt ghi, thay vì mỗi người một cặp. Trần 1.800/khung không bao giờ chạm
     với lưu lượng thật, nó chỉ còn để chặn một máy bơm số. */
  /* 1.29.0 — có DO thì lượt xem KHÔNG chạm KV chút nào: DO tự khử trùng theo
     (bộ · người · ngày) bằng một dòng `seen`, tự cộng vào `stat`/`stat_day`.
     Trần theo IP của KV (một khoá mỗi 30 phút cho mỗi bộ) thay bằng chính
     khoá khử trùng đó, nên bỏ được cả lượt đọc lẫn lượt ghi. */
  const hubView = soLieuHub(env);
  if (hubView) {
    const r = await hubJson(hubView, '/view', { method: 'POST', body: { slug, who: who || '', day, sweep: 0 } });
    if (r && r.ok) {
      return json({ ok: true, counted: !!r.counted, day }, { cors, headers: { 'cache-control': 'no-store' } });
    }
    /* DO lỗi ⇒ rơi xuống đường KV bên dưới, không làm hỏng trang đọc */
  }
  if (!await rateLimit(env, viewBucketKey(slug), 1800, 7200, VIEW_PERSIST_AT)) {
    return json({ ok: true, counted: false }, { cors, headers: { 'cache-control': 'no-store' } });
  }
  addViewLite(slug);
  /* 13/12/2026 — KHÔNG ghi KV ngay (xem viewFlushEvents ở trên): web đông thì
     đệm đủ ngưỡng mới ghi, web thưa thì hẹn giờ. Bản cũ gọi flushStats ngay khi
     đệm đủ 25 lượt xem ⇒ cứ 25 lượt là một lần ĐỌC + một lần GHI cả khoá
     `stats`. Ngưỡng riêng của lượt xem là 100 (KV_FLUSH.viewEvents).
     Vì sao KHÔNG hẹn giờ 30 giây như bản ghi-cả-`stats`: `waitUntil` giữ
     isolate sống 30 giây SAU MỖI lượt xem ⇒ web đông là isolate sống liên tục,
     tốn thời gian chạy (GB-s) mà chẳng thêm số liệu nào. Nay lượt xem chỉ chờ
     ngưỡng; nhịp 10 phút của cron và các lần ghi khác (phiếu/đánh giá) sẽ đổ
     nốt phần đệm, còn /api/stats thì vẫn cộng phần đang chờ ngay khi trả lời. */
  if (_bufOps + _pvN >= viewFlushEvents(env)) await flushStats(env);
  else scheduleFlush(env, ctx);
  return json({ ok: true, counted: true, day }, { cors, headers: { 'cache-control': 'no-store' } });
}

/* POST /api/vote { slug, vote: 1|0, vid } — bầu/bỏ bầu, 1 người 1 phiếu */
/* POST /api/vote { slug, ch?, vote: 1|0, vid }
   · ch = 0 / không gửi  → phiếu cho CẢ BỘ (như cũ)
   · ch = 12              → phiếu cho riêng CHƯƠNG 12
   Mỗi người được thích MỖI CHƯƠNG MỘT LẦN (khoá voters là `who#ch`), và tổng
   phiếu của bộ vẫn tăng để bảng xếp hạng ngoài trang chủ phản ánh đúng.
   BỎ PHIẾU: nhận cả khoá đăng nhập (g:…) lẫn khoá máy (a:vid/i:ip) — phiếu
   đặt lúc ẩn danh vẫn gỡ được sau khi đăng nhập (và ngược lại), không còn
   cảnh "bỏ thích mà số không giảm". */
async function postVote(req, env, cors) {
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const slug = cleanSlug(body.slug);
  if (!slug) return json({ ok: false, error: 'thiếu slug hợp lệ' }, { status: 400, cors });
  const u = (await userFromReq(req, env)).user;
  const ids = [];
  if (u) ids.push('g:' + hash(u.uid));
  const anon = viewerOf(req, body);
  if (anon && ids.indexOf(anon) < 0) ids.push(anon);
  if (!ids.length) return json({ ok: false, error: 'thiếu vid (mã máy) để chống bầu nhiều lần' }, { status: 400, cors });
  const who = ids[0];
  const ch = Math.max(0, Math.min(99999, parseInt(body.ch, 10) || 0));
  const want = (body.vote === 1 || body.vote === true || body.vote === '1') ? 1 : 0;
  /* 09/12/2026 — BỎ cửa sổ chặn THEO TỪNG NGƯỜI (`rl:vote:<who>`).
     Đo bằng KV giả: 5 người bấm thích = 5 lượt GHI KV (mỗi người một khoá
     `rl:vote:a:…` + một PUT khi mở cửa sổ), cộng 1 lượt ĐỌC `stats` mỗi cú bấm.
     Với 1.000 lượt GHI/ngày thì chỉ 200 người bấm thích là ăn 1/5 hạn mức —
     trong khi bản thân phiếu bầu KHÔNG hề ghi KV (đã nằm trong hàng đợi RAM
     từ 02/12). Tức là phần lớn hạn mức bị đốt bởi chính cái hàng rào, không
     phải bởi dữ liệu.
     Thay bằng MỘT cửa sổ theo IP đã gộp lô sẵn (bên dưới): 150 phiếu/giờ cho
     mỗi IP là quá đủ cho người thật, mà cả lô người dùng chung NAT chỉ tốn
     một lượt đọc + lần ghi ở mốc 30. Chống bơm số vẫn còn hai tầng: `who`
     (1 người 1 phiếu/chương, gộp trong hàng đợi) và trần theo IP. */
  /* 1.29.0 — CÓ DO THÌ PHIẾU ĐI THẲNG VÀO DO: một dòng `voter` + một dòng
     `stat`, không đọc–sửa–ghi khoá JSON nào, và số trả về là số THẬT (không
     phải “số cũ + hàng đợi RAM”). Đây là chỗ KV đắt nhất sau khi gộp lô: mỗi
     cụm (bộ · chương · người) vẫn phải đọc cả khoá `stats` để biết đã có phiếu
     chưa. Chặn spam theo IP giữ nguyên, nhưng bộ đếm nằm trong DO nên chính
     xác toàn cục thay vì chỉ đúng trong một isolate. */
  const hubVote = soLieuHub(env);
  if (hubVote) {
    const rlOk = await hubRateLimit(hubVote, 'rl:vote-ip:' + hash(clientIp(req) || 'x'), 150, 3600);
    if (rlOk === false) return json({ ok: false, error: 'thao tác hơi nhanh, thử lại sau ít phút' }, { status: 429, cors });
    const out = await hubJson(hubVote, '/vote', { method: 'POST', body: { slug, ch, who, want } });
    if (out && out.ok) {
      return json({
        ok: true, slug, ch, changed: !!out.changed, voted: want === 1, queued: false,
        votes: out.votes, total: out.total,
        votesDay: out.votesDay, votesWeek: out.votesWeek, votesMonth: out.votesMonth,
        chapVotes: out.chapVotes,
      }, { cors, headers: { 'cache-control': 'no-store' } });
    }
    /* DO lỗi ⇒ rơi xuống đường KV + hàng đợi bên dưới (không mất cú bấm) */
  }
  /* Lớp theo IP: đổi vid liên tục cũng không bơm phiếu vô hạn được */
  if (!await rateLimit(env, 'rl:vote-ip:' + hash(clientIp(req) || 'x'), 150, 3600, 30)) {
    return json({ ok: false, error: 'thao tác hơi nhanh, thử lại sau ít phút' }, { status: 429, cors });
  }
  /* ĐẶT PHIẾU VÀO HÀNG ĐỢI (02/12/2026): KHÔNG đọc/ghi KV ngay.
     Bản cũ: mỗi cú bấm = 1 đọc + 1 ghi khoá `stats`. Một chương hot 200 lượt
     thích/tối là 400 lượt chạm KV ⇒ cạn hạn mức ghi 1.000/ngày (lượt đọc số
     liệu + lưu chương cũng đứng theo). Nay phiếu gộp theo (slug, chương, người)
     và đi ra cùng đợt ghi của flushStats; đổi–đổi lại chỉ còn MỘT dòng.
     Trả lời NGAY: số hiện trên nút = số đang có + hàng đợi (readStats cộng
     phần đệm, xem publicStat). Hàng đợi phình quá VOTEQ_MAX thì ghi thẳng. */
  /* chỉ ĐỌC để biết trạng thái hiện tại ⇒ không cần chiếm statsLock (khoá chỉ
     dành cho đọc–sửa–ghi); đọc lẫn với một đợt flush đang chạy là chấp nhận
     được vì kết quả chỉ dùng để hiện số và tính `changed`. */
  /* 13/12/2026 — đọc `stats` từ bản RAM dùng chung (xem readStats): mỗi cú bấm
     thích trước đây là MỘT lượt ĐỌC cả khoá JSON, chỉ để biết người này đã có
     phiếu chưa. Bản RAM chỉ cũ hơn tối đa 15 giây, mà chính phép kiểm dưới đây
     đã ưu tiên hàng đợi trong RAM (isQueued) nên cú bấm thứ hai vẫn đúng. */
  const st0 = (await readStats(env)) || { items: {} };
  const before = statOf(st0, slug);
  const keyOf = (x) => (ch > 0 ? x + '#' + ch : x);
  /* trạng thái TRƯỚC cú bấm này = KV + phiếu đang đệm (nếu chỉ xét KV thì bấm
     lại lần hai vẫn báo changed:true dù số không đổi — sai với người dùng). */
  const isQueued = (x) => {
    const rec = _vq.get(voteKey(slug, ch, x));
    return rec ? rec.want === 1 : null;
  };
  const hasBefore = ids.some((x) => {
    const q = isQueued(x);
    return q === null ? !!before.voters[keyOf(x)] : q;
  });
  /* ĐẶT: một danh tính (ưu tiên tài khoản). GỠ: MỌI danh tính của người này —
     người bấm thích lúc ẩn danh (a:vid) rồi đăng nhập bấm bỏ (g:uid) phải gỡ
     được phiếu cũ, nếu không lại là bệnh “bỏ thích mà số không giảm”. */
  const idsWant = want ? [who] : ids;
  let rec = null;
  /* vòng for thay cho forEach: trình kiểm kiểu theo dõi được phép gán trong
     thân vòng (gán trong callback thì nó coi `rec` vẫn là null). */
  for (const x of idsWant) rec = queueVote(slug, ch, x, want);
  const changed = (want === 1) !== hasBefore;
  /* 13/12/2026 — phiếu bầu là DỮ LIỆU NGƯỜI DÙNG nên vẫn giữ hẹn giờ ghi
     (một lượt `waitUntil`, và `scheduleFlush` chỉ cho MỘT hẹn giờ sống tại một
     thời điểm nên 40 cú bấm liên tiếp không nhân thành 40 hẹn giờ). Lượt xem
     thì khác: mất vài lượt đếm lại được, nên chỉ ghi theo ngưỡng/hẹn giờ chung. */
  if (_vq.size > VOTEQ_MAX) await flushStats(env);
  else scheduleFlush(env, { waitUntil() {} });   /* postVote không có ctx */
  /* con số hiện ngay: bản KV + TOÀN BỘ hàng đợi của bộ này (không chỉ phiếu
     vừa đặt — người thứ 2 bấm thích cũng phải thấy 2, không phải 1). */
  const nowIt = itemWithQueue(st0, slug);
  const pub0 = publicStat(nowIt, dayStr());
  return json({
    ok: true, slug, ch, changed, voted: want === 1, queued: true,
    votes: ch > 0 ? Math.max(0, Number(nowIt.chap[ch]) || 0) : pub0.votes,  /* số trên nút */
    total: pub0.votes,                                                       /* tổng phiếu của bộ */
    votesDay: pub0.votesDay, votesWeek: pub0.votesWeek, votesMonth: pub0.votesMonth,
    chapVotes: pub0.chapVotes,
    when: rec.t,
  }, { cors, headers: { 'cache-control': 'no-store' } });
}

/* BÌNH CHỌN TRUYỆN LÊN KỆ — cổng vào PollHub DO (worker/poll-hub.js).
   Worker lo: khoá quản trị, băm người bầu, join bìa thật từ registry, chống trùng kho truyện. */
const POLL_OBJECT = 'poll';
function pollStub(env) {
  const ns = env && env.POLL_DO;
  if (!ns || typeof ns.idFromName !== 'function') return null;
  try { return ns.get(ns.idFromName(POLL_OBJECT)); } catch (e) { return null; }
}
async function pollCall(stub, path, opt) {
  if (!stub) return null;
  try {
    const init = { method: (opt && opt.method) || 'GET', headers: { 'content-type': 'application/json' } };
    if (init.method === 'POST') init.body = JSON.stringify((opt && opt.body) || {});
    const res = await stub.fetch(new Request('https://poll.internal' + path, init));
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== 'object') return null;
    if (res.status >= 500) return null;   /* DO hỏng thật ⇒ 503 ở lớp trên, không nuốt thành dữ liệu trống */
    return { data, status: res.status };
  } catch (e) { return null; }
}
async function pollVoterHash(req, token) {
  const raw = [
    clientIp(req),
    String(req.headers.get('user-agent') || '').slice(0, 200),
    String(token || '').slice(0, 200),
  ].join('|');
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch (e) { return 'h' + hash(raw); }
}
let _pollLib = { at: 0, lib: null };
async function pollRegistryLib(env) {
  if (!env || !env.CZ_KV) return [];
  if (_pollLib.lib && (Date.now() - _pollLib.at) < 60000) return _pollLib.lib;
  try {
    const reg = await env.CZ_KV.get('registry', { type: 'json' });
    _pollLib = { at: Date.now(), lib: (reg && Array.isArray(reg.lib)) ? reg.lib : [] };
  } catch (e) { return _pollLib.lib || []; }
  return _pollLib.lib;
}
function pollSlugMap(lib) {
  const bySlug = {};
  (lib || []).forEach((r) => { if (r && r.slug) bySlug[r.slug] = r; });
  return bySlug;
}
/* Ứng viên gắn với bộ truyện thật: registry là nguồn đúng cho bìa (thumb),
   tác giả, năm, thể loại, cờ 18+ (is18), văn án (syn/synFull) — bản sao lưu
   trong DO chỉ là dự phòng khi bộ bị gỡ khỏi thư viện. */
function pollJoinNominee(n, bySlug) {
  if (!n || !n.storyId) return n;
  const row = bySlug[n.storyId];
  if (!row) return { ...n, url: '/truyen/' + n.storyId };
  return {
    ...n,
    title: row.title || n.title,
    author: row.author || n.author,
    coverUrl: row.thumb || n.coverUrl || '',
    year: (row.year == null ? n.year : row.year),
    tags: Array.isArray(row.genre) ? row.genre
      : (row.genre ? String(row.genre).split(',').map((s) => s.trim()).filter(Boolean) : n.tags),
    isAdult: !!row.is18,
    hook: row.syn || n.hook,
    synopsis: row.synFull || row.syn || n.synopsis,
    url: '/truyen/' + (row.slug || n.storyId),
  };
}
async function pollRoute(req, env, cors, p, url) {
  const stub = pollStub(env);
  const pub = { 'cache-control': 'private, no-store' };
  const noStub = () => json({
    ok: false, code: 'poll-not-configured',
    error: 'Kho bình chọn chưa được bật trên Worker (thiếu binding POLL_DO) — xem worker/POLL.md.',
  }, { status: 503, cors });
  const badStub = () => json({
    ok: false, code: 'poll-unavailable',
    error: 'Kho bình chọn đang bận, vui lòng thử lại sau giây lát.',
  }, { status: 503, cors });

  if (p === '/api/poll/current' && req.method === 'GET') {
    const lib = await pollRegistryLib(env);
    const bySlug = pollSlugMap(lib);
    const titles = lib
      .filter((r) => r && r.slug && isPubliclyListed(r))
      .map((r) => ({ title: r.title || '', status: r.status || '', url: '/truyen/' + r.slug }));
    if (!stub) {
      return json({
        ok: true, mode: 'idle', campaign: null, nominees: [], voterCount: 0, totalVotes: 0,
        myBallot: null, showResults: false, lastClosedArchive: null, existingLibraryTitles: titles,
      }, { cors, headers: pub });
    }
    const voter = await pollVoterHash(req, url.searchParams.get('token') || '');
    const out = await pollCall(stub, '/current?voter=' + encodeURIComponent(voter));
    if (!out) return badStub();
    out.data.nominees = (out.data.nominees || []).map((n) => pollJoinNominee(n, bySlug));
    if (out.data.lastClosedArchive) {
      out.data.lastClosedArchive.nominees = (out.data.lastClosedArchive.nominees || []).map((n) => pollJoinNominee(n, bySlug));
    }
    out.data.existingLibraryTitles = titles;
    return json(out.data, { status: out.status, cors, headers: pub });
  }

  if (p === '/api/poll/vote' && req.method === 'POST') {
    if (!stub) return noStub();
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== 'object') {
      return json({ ok: false, error: 'Dữ liệu phiếu gửi lên không hợp lệ.' }, { status: 400, cors });
    }
    const voter = await pollVoterHash(req, b.voterToken || '');
    const out = await pollCall(stub, '/vote', {
      method: 'POST',
      body: { campaignId: b.campaignId, voter, allocations: b.allocations, note: b.note },
    });
    if (!out) return badStub();
    if (Array.isArray(out.data.nominees)) {
      const bySlug = pollSlugMap(await pollRegistryLib(env));
      out.data.nominees = out.data.nominees.map((n) => pollJoinNominee(n, bySlug));
    }
    return json(out.data, { status: out.status, cors, headers: pub });
  }

  if (p === '/api/poll/nominate' && req.method === 'POST') {
    if (!stub) return noStub();
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== 'object') {
      return json({ ok: false, error: 'Dữ liệu đề xuất gửi lên không hợp lệ.' }, { status: 400, cors });
    }
    const title = String(b.title || '').trim();
    const norm = pollNormTitle(title);
    if (norm) {
      const lib = await pollRegistryLib(env);
      const hit = lib.find((r) => r && r.title && pollNormTitle(r.title) === norm);
      if (hit) {
        return json({
          ok: false, code: 'dup-library',
          error: 'Bộ truyện này đã có sẵn trên thư viện.',
          existing: { title: hit.title, status: hit.status || '', url: '/truyen/' + hit.slug },
        }, { status: 409, cors });
      }
    }
    const voter = await pollVoterHash(req, b.voterToken || '');
    const out = await pollCall(stub, '/nominate', {
      method: 'POST',
      body: {
        campaignId: b.campaignId, voter,
        ip: hash(clientIp(req) || 'x'),
        title, authorOrLink: b.authorOrLink,
      },
    });
    if (!out) return badStub();
    return json(out.data, { status: out.status, cors, headers: pub });
  }

  if (p === '/api/poll/wishlist' && req.method === 'POST') {
    if (!stub) return noStub();
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== 'object') {
      return json({ ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' }, { status: 400, cors });
    }
    const title = String(b.title || '').trim();
    const norm = pollNormTitle(title);
    if (norm) {
      const lib = await pollRegistryLib(env);
      const hit = lib.find((r) => r && r.title && pollNormTitle(r.title) === norm);
      if (hit) {
        return json({
          ok: false, code: 'dup-library',
          error: 'Bộ truyện này đã có sẵn trên thư viện.',
          existing: { title: hit.title, status: hit.status || '', url: '/truyen/' + hit.slug },
        }, { status: 409, cors });
      }
    }
    const voter = await pollVoterHash(req, b.voterToken || '');
    const out = await pollCall(stub, '/wishlist', {
      method: 'POST',
      body: {
        voter,
        ip: hash(clientIp(req) || 'x'),
        title, authorOrLink: b.authorOrLink,
      },
    });
    if (!out) return badStub();
    return json(out.data, { status: out.status, cors, headers: pub });
  }

  /* quản trị: cùng một cửa X-Admin-Key như mọi đường /api/admin/* */
  if (p.startsWith('/api/poll/admin/')) {
    if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
    if (!stub) return noStub();
    if (p === '/api/poll/admin/campaigns' && req.method === 'GET') {
      const out = await pollCall(stub, '/admin/campaigns');
      if (!out) return badStub();
      return json(out.data, { status: out.status, cors, headers: pub });
    }
    if (p === '/api/poll/admin/wishlist' && req.method === 'GET') {
      const out = await pollCall(stub, '/admin/wishlist');
      if (!out) return badStub();
      return json(out.data, { status: out.status, cors, headers: pub });
    }
    if (p === '/api/poll/admin/results' && req.method === 'GET') {
      const cid = url.searchParams.get('campaignId') || '';
      const out = await pollCall(stub, '/admin/results?campaignId=' + encodeURIComponent(cid));
      if (!out) return badStub();
      return json(out.data, { status: out.status, cors, headers: pub });
    }
    if (req.method === 'POST') {
      const map = {
        '/api/poll/admin/campaign': '/admin/campaign',
        '/api/poll/admin/nominee-add': '/admin/nominee-add',
        '/api/poll/admin/nominee-update': '/admin/nominee-update',
        '/api/poll/admin/merge': '/admin/merge',
      };
      const inner = map[p];
      if (!inner) return json({ ok: false, error: 'đường quản trị bình chọn không tồn tại: ' + p }, { status: 404, cors });
      const b = await req.json().catch(() => ({}));
      const out = await pollCall(stub, inner, { method: 'POST', body: b || {} });
      if (!out) return badStub();
      return json(out.data, { status: out.status, cors, headers: pub });
    }
    return json({ ok: false, error: 'phương thức không hỗ trợ' }, { status: 405, cors });
  }

  return json({ ok: false, error: 'đường bình chọn không tồn tại: ' + p }, { status: 404, cors });
}

/* ---- ĐÁNH GIÁ SAO (N11) -------------------------------------------------
   KHAY RIÊNG với bình chọn cũ: `rate:<slug>:<uid>` (điểm của từng người) +
   `rateagg:<slug>` (tổng khối lượng {sum, n} để tính trung bình). vote cũ và
   chapVotes KHÔNG đổi dáng. 1 người 1 điểm, gửi lại là SỬA điểm đó; rating 0
   = gỡ điểm. Khoá người dùng theo đăng nhập (`g:` băm uid) nếu có, nếu không
   mới về vid máy/IP (`a:…`) — tránh thay vid là bùng điểm. */
function ratingWho(ids) { return ids && ids[0] ? ids[0] : ''; }
/* ---- TỔNG ĐÁNH GIÁ GOM VỀ MỘT KHOÁ (bản 1.15.0) ---------------------------
   Bản cũ: mỗi bộ một khoá `rateagg:<slug>` → mỗi lần /api/stats trượt cache
   biên (mỗi 60 giây) là 1 lượt LIST + N lượt ĐỌC, mà LIST chỉ có 1.000
   lượt/ngày ở gói miễn phí — hết hạn mức chỉ vì bảng xếp hạng.
   Nay: một khoá `rateagg` = { v:1, m:1, a: { <slug>: { sum, n } } }
     · `m:1` = đã gộp các khoá `rateagg:<slug>` cũ (chạy đúng một lần);
     · bản trong RAM dùng lại trong 60 giây → /api/stats thường KHÔNG chạm KV;
     · lúc chấm điểm mới ghi (ghi cả kho = 1 lượt ghi, thay vì 1 đọc + 1 ghi).
   Khoá `rate:<slug>:<who>` (điểm của riêng từng người) giữ nguyên như cũ. */
const RATEAGG_KEY = 'rateagg';
const RATEAGG_TTL = 60000;
let _rateAgg = null;          /* { at, data } — bản trong RAM của khoá `rateagg` */
let _rateaggAt = 0;           /* lúc ghi khoá này (KV: tối đa 1 ghi/giây/khoá) */
function rateAggData(blob) { return (blob && blob.a && typeof blob.a === 'object') ? blob.a : {}; }
/* gom các khoá `rateagg:<slug>` của bản cũ về 1 khoá; trả null khi đọc lỗi
   (để KHÔNG ghi bản rỗng đè mất điểm đang có) */
async function legacyRateAgg(env) {
  const out = {};
  let cursor;
  try {
    do {
      const l = await env.CZ_KV.list({ prefix: 'rateagg:', limit: 1000, cursor });
      for (const k of l.keys) {
        const r = await env.CZ_KV.get(k.name, { type: 'json' }).catch(() => null);
        const n = Math.max(0, Math.round((r && r.n) || 0));
        const sum = Math.max(0, Math.round((r && r.sum) || 0));
        if (n > 0) out[k.name.slice('rateagg:'.length)] = { sum, n };
      }
      cursor = l.list_complete ? undefined : l.cursor;
    } while (cursor);
  } catch (e) { return null; }
  return out;
}
async function rateAggOf(env, force) {
  const now = Date.now();
  if (!force && _rateAgg && now - _rateAgg.at < RATEAGG_TTL) return _rateAgg.data;
  let blob = null;
  try { blob = await env.CZ_KV.get(RATEAGG_KEY, { type: 'json' }); } catch (e) { blob = null; }
  if (!blob || !blob.v || !blob.m) {
    const legacy = await legacyRateAgg(env);
    if (legacy) {
      blob = { v: 2, m: 1, a: Object.assign({}, legacy, rateAggData(blob)), u: (blob && blob.u) || _rateAggVals || {} };
      /* GHI NGAY: `m:1` là DẤU ĐÃ GỘP. Không ghi thì mỗi lần đọc số liệu lại
         LIST các khoá `rateagg:<slug>` cũ — đúng thứ hạn mức LIST 1.000/ngày
         đang thiếu. Chỉ tốn một lượt ghi, MỘT LẦN DUY NHẤT trong đời blob. */
      try { await env.CZ_KV.put(RATEAGG_KEY, JSON.stringify(blob)); _rateaggAt = Date.now(); } catch (e) {}
      _rateAggJustMigrated = true;
    } else {
      blob = { v: 2, m: 0, a: rateAggData(blob), u: (blob && blob.u) || _rateAggVals || {} };
    }
  }
  if (!_rateAggVals) _rateAggVals = (blob && blob.u && typeof blob.u === 'object') ? blob.u : {};
  _rateAgg = { at: now, data: rateAggData(blob) };
  return _rateAgg.data;
}
async function saveRateAgg(env, data) {
  const wait = _rateaggAt + 1100 - Date.now();     /* KV tối đa 1 ghi/giây/khoá */
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  _rateaggAt = Date.now();
  const blob = { v: 2, m: 1, a: data };            /* v:2 = có `u` (điểm của từng người) */
  if (_rateAggVals) blob.u = _rateAggVals;
  await env.CZ_KV.put(RATEAGG_KEY, JSON.stringify(blob));
  _rateAgg = { at: Date.now(), data, vals: _rateAggVals || {} };
}
/* ===== ĐIỂM CỦA TỪNG NGƯỜI NAY NẰM CHUNG BLOB `rateagg` (02/12/2026) =====
   Bản trước: gửi sao = ghi `rateagg` (tổng) + ghi `rate:<slug>:<uid>` (điểm
   riêng) ⇒ HAI lượt ghi KV cho MỘT cú bấm. Với 1.000 lượt ghi/ngày, 300 lượt
   đánh giá đã chiếm 600. Nay `rate:<slug>:<uid>` chỉ là đường ĐỌC tương thích;
   điểm mới đi vào `u` của cùng blob, gộp theo slug + uid.
   HAI RÀNG BUỘC, không được quên:
     · blob `rateagg` là khoá CÔNG KHAI (trang chủ đọc để hiện trung bình sao)
       ⇒ `u` phải được LỌC Ở CỬA ĐỌC (stripPrivateRegistrySettings không đụng
       khoá này; getStats/fetch công khai phải bỏ `u` trước khi trả). Xem
       publicRateBlob().
     · KV tối đa 1 ghi/giây/khoá nên cả hai đường đọc/ghi tiếp tục dùng
       `_rateaggAt` làm khoá nhịp — không được bỏ. */
let _rateAggVals = null;      /* { '<slug>|<who>': { s, t } } — điểm từng người */
let _rateAggJustMigrated = false;  /* vừa gộp khoá cũ ⇒ lần ghi kế tiếp không tính vào quota thường */
async function rateValsOf(env) {
  if (_rateAggVals) return _rateAggVals;
  /* Dùng lại bản RAM của `rateagg` nếu còn hạn (60 giây) — tránh LIST/đọc lần
     nữa cho mỗi cú chấm điểm khi blob vừa được đọc cho /api/stats. */
  if (_rateAgg && Date.now() - _rateAgg.at < RATEAGG_TTL && _rateAgg.vals) { _rateAggVals = _rateAgg.vals; return _rateAggVals; }
  let blob = null;
  try { blob = await env.CZ_KV.get(RATEAGG_KEY, { type: 'json' }); } catch (e) { blob = null; }
  _rateAggVals = (blob && blob.u && typeof blob.u === 'object') ? blob.u : {};
  if (!_rateAgg) _rateAgg = { at: 0, data: rateAggData(blob), vals: _rateAggVals };
  else { _rateAgg.vals = _rateAggVals; if (!_rateAgg.at) _rateAgg.at = 0; }
  return _rateAggVals;
}
function rateValKey(slug, who) { return slug + '|' + who; }
/* đọc điểm của một người: ưu tiên blob gộp; chưa có (người chưa bấm lần nào kể
   từ khi đổi định dạng) thì thử khoá `rate:` cũ để không mất điểm lịch sử. */
async function rateMineOf(env, slug, who) {
  const vals = await rateValsOf(env);
  const hit = vals[rateValKey(slug, who)];
  if (hit && Number.isFinite(Number(hit.s))) return { s: Number(hit.s), t: String(hit.t || '') };
  let old = null;
  try { old = await env.CZ_KV.get('rate:' + slug + ':' + who, { type: 'json' }); } catch (e) { old = null; }
  return old ? { s: Number(old.s) || 0, t: String(old.t || '') } : null;
}
/* bản CÔNG KHAI của blob (bỏ `u` — điểm của từng người không được ra ngoài) */
function publicRateBlob(blob) {
  if (!blob || typeof blob !== 'object') return blob;
  const out = Object.assign({}, blob);
  delete out.u;
  return out;
}
/* + trung bình/số lượt vào danh sách items của /api/stats — bản trong RAM dùng
   lại 60 giây nên đa số lần gọi KHÔNG tốn lượt đọc/list nào. */
/* Gộp { slug: {sum, n} } vào danh sách items của /api/stats. Hàm thuần để cả
   hai đường (KV đọc blob `rateagg`, DO trả `rateagg` trong /stats) dùng chung
   một luật — trung bình sao hiển thị không được lệch nhau tuỳ chỗ chứa. */
function applyRateAgg(items, a) {
  if (!a || typeof a !== 'object') return;
  Object.keys(a).forEach((slug) => {
    const box = a[slug] || {};
    const n = Math.max(0, Math.round(box.n) || 0);
    const sum = Math.max(0, Math.round(box.sum) || 0);
    if (n <= 0) return;
    const it = items[slug] || (items[slug] = { views: 0, votes: 0 });
    it.rating = Math.round((sum / n) * 10) / 10;
    it.ratingCount = n;
  });
}
async function insertRatings(env, items) {
  if (!env.CZ_KV) return;
  try {
    const a = await rateAggOf(env, false);
    Object.keys(a).forEach((slug) => {
      const box = a[slug] || {};
      const n = Math.max(0, Math.round(box.n) || 0);
      const sum = Math.max(0, Math.round(box.sum) || 0);
      if (n <= 0) return;
      const it = items[slug] || (items[slug] = { views: 0, votes: 0 });
      it.rating = Math.round((sum / n) * 10) / 10;
      it.ratingCount = n;
    });
  } catch (e) { /* lỗi đọc KV không được chặn /api/stats — bỏ phần sao đi */ }
}
let ratingWrites = new Map();   /* chặn 2 lần ghi cùng key trong <1s (KV tối đa 1 ghi/giây/key) */
function ratingLastKey(k) { return ratingWrites.get(k) || 0; }
function ratingSetLast(k, t) {
  ratingWrites.set(k, t);
  if (ratingWrites.size > 400) ratingWrites = new Map();
}
async function myRating(req, env, cors) {
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const slug = cleanSlug(body.slug);
  if (!slug) return json({ error: 'Thiếu truyện.' }, { status: 400, cors });
  const auth = await userFromReq(req, env);
  if (req.headers.has('authorization') && !auth.user) return json({ error: 'Phiên đăng nhập không hợp lệ.' }, { status: 401, cors });
  const who = auth.user ? 'g:' + hash(auth.user.uid) : viewerOf(req, body);
  if (!who) return json({ error: 'Thiếu danh tính.' }, { status: 400, cors });
  const hubMine = soLieuHub(env);
  if (hubMine) {
    const out = await hubJson(hubMine, '/rate?slug=' + encodeURIComponent(slug) + '&who=' + encodeURIComponent(who));
    if (out && out.ok) {
      return json({ ok: true, rating: Number(out.stars) || 0 }, { cors, headers: { 'cache-control': 'private, no-store' } });
    }
  }
  const r = await rateMineOf(env, slug, who);
  return json({ ok: true, rating: (r && r.s) || 0 }, { cors, headers: { 'cache-control': 'private, no-store' } });
}
async function postRate(req, env, cors) {
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const slug = cleanSlug(body.slug);
  if (!slug) return json({ ok: false, error: 'thiếu slug hợp lệ' }, { status: 400, cors });
  const u = (await userFromReq(req, env)).user;
  if (req.headers.has('authorization') && !u) return json({ error: 'Phiên đăng nhập không hợp lệ.' }, { status: 401, cors });
  const ids = [];
  if (u) ids.push('g:' + hash(u.uid));
  const anon = viewerOf(req, body);
  if (anon && ids.indexOf(anon) < 0) ids.push(anon);
  if (!ids.length) return json({ ok: false, error: 'thiếu vid (mã máy) để chống đánh giá nhiều lần' }, { status: 400, cors });
  const raw = body.rating;
  const wantF = (raw === 0 || raw === '0') ? 0 : Number(raw);
  if (!(raw !== null && raw !== undefined && raw !== '' && Number.isFinite(wantF) && Number.isInteger(wantF) && wantF >= 0 && wantF <= 5)) {
    return json({ ok: false, error: 'rating phải là số nguyên 1..5 (0 = gỡ điểm)' }, { status: 400, cors });
  }
  const want = wantF;
  const who = ratingWho(ids);
  /* 1.29.0 — CÓ DO THÌ MỘT CÚ CHẤM SAO = MỘT DÒNG SQL (`rating`), không phải
     một lượt ghi cả blob `rateagg` (blob đó từng phải chờ 1,1 giây giữa hai
     lần ghi vì KV giới hạn 1 ghi/giây/khoá). Trung bình sao vẫn trả về y như
     cũ: { rating, ratingCount, ratingAvg }. */
  const hubRate = soLieuHub(env);
  if (hubRate) {
    const rlOk = await hubRateLimit(hubRate, 'rl:rate:' + who, 60, 3600);
    if (rlOk === false) return json({ ok: false, error: 'thao tác hơi nhanh, thử lại sau ít phút' }, { status: 429, cors });
    const out = await hubJson(hubRate, '/rate', { method: 'POST', body: { slug, who, stars: want } });
    if (out && out.ok) {
      return json({ ok: true, slug, rating: want, ratingCount: out.ratingCount, ratingAvg: out.ratingAvg, source: 'do' },
        { cors, headers: { 'cache-control': 'no-store' } });
    }
  }
  if (!await rateLimit(env, 'rl:rate:' + who, 60, 3600)) {
    return json({ ok: false, error: 'thao tác hơi nhanh, thử lại sau ít phút' }, { status: 429, cors });
  }
  const KEY = 'rate:' + slug + ':' + who;
  const hold = ratingLastKey(KEY);
  const wait = hold + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  let prev = null; let mine = { sum: 0, n: 0 }; let error = null;
  try {
    prev = await rateMineOf(env, slug, who) || { s: 0, t: '' };
    for (let attempt = 0; attempt < 2; attempt++) {
      ratingSetLast(KEY, Date.now());
      try {
        /* 13/12/2026 — trước đây `rateAggOf(env, true)`: MỖI cú chấm sao là một
           lượt ĐỌC KV, cộng thêm rateValsOf đọc tiếp nếu blob chưa nằm trong
           RAM. Bench đo: 15 lượt đánh giá ≈ 30 lượt đọc chỉ cho một khoá. Nay
           dùng bản RAM (60 giây) — vừa ghi xong thì saveRateAgg đã thay bản
           RAM, nên người chấm thấy điểm của mình ngay; người khác thấy chậm
           tối đa 60 giây, đúng mức “eventual” sẵn có của số liệu sao. */
        const all = await rateAggOf(env);
        const vals = await rateValsOf(env);            /* điểm từng người: CÙNG blob */
        const agg = all[slug] || (all[slug] = { sum: 0, n: 0 });
        const prevStar = Math.max(1, Math.min(5, Math.trunc(prev.s) || 5));
        if (prev.s) { agg.sum = Math.max(0, (agg.sum || 0) - prevStar); agg.n = Math.max(0, (agg.n || 0) - 1); }
        if (want > 0) { agg.sum = (agg.sum || 0) + want; agg.n = (agg.n || 0) + 1; }
        mine = { sum: Math.max(0, agg.sum || 0), n: Math.max(0, agg.n || 0) };
        if (mine.n <= 0) delete all[slug];
        /* điểm của người này vào CÙNG blob ⇒ một cú bấm = MỘT lượt ghi */
        const vk = rateValKey(slug, who);
        if (want > 0) vals[vk] = { s: want, t: new Date().toISOString() };
        else delete vals[vk];
        await saveRateAgg(env, all);
        /* dọn khoá `rate:` cũ nếu còn (lần đầu chấm điểm sau khi đổi định dạng) */
        if (prev && prev.s) { try { await env.CZ_KV.delete(KEY); } catch (e) { /* không quan trọng */ } }
        prev = { s: want, t: new Date().toISOString() };
        error = null;
        break;                                     /* ghi xong là ra, không thử lại */
      } catch (e) { error = String((e && e.message) || e); }
    }
    if (error != null) return json({ ok: false, error: 'ghi KV lỗi, thử lại: ' + error }, { status: 502, cors });
  } catch (e) {
    return json({ ok: false, error: 'đọc KV lỗi: ' + String((e && e.message) || e) }, { status: 502, cors });
  }
  const n = mine.n;
  const avg = n > 0 ? Math.round(mine.sum / n * 10) / 10 : 0;
  return json({ ok: true, slug, rating: want, ratingCount: n, ratingAvg: avg, source: 'kv' },
    { cors, headers: { 'cache-control': 'no-store' } });
}

/* POST /api/stats/seed { items: { slug: { views, votes } } }  (cần khoá)
   Nạp số cũ (từ Firebase hoặc file) làm “nền”; chạy lại bao nhiêu lần cũng vậy. */
async function seedStats(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const body = await req.json().catch(() => ({}));
  const items = body.items || {};
  let n = 0;
  const skipped = [];
  const cleanItems = {};
  Object.keys(items).forEach((k) => {
    const slug = cleanSlug(k);
    if (!slug) { skipped.push(k); return; }
    cleanItems[slug] = {
      baseViews: Math.max(0, Math.round(Number(items[k].views) || 0)),
      baseVotes: Math.max(0, Math.round(Number(items[k].votes) || 0)),
      updatedAt: new Date().toISOString(),
    };
    n++;
  });
  /* 1.29.0 — có DO thì nạp số nền là ghi thẳng giá trị TUYỆT ĐỐI vào DO (một
     dòng/bộ), không đọc–sửa–ghi khoá JSON. */
  const hubSeed = soLieuHub(env);
  if (hubSeed) {
    const outSeed = await hubJson(hubSeed, '/stat', { method: 'POST', body: { items: cleanItems } });
    if (outSeed && outSeed.ok) return json({ ok: true, updated: n, skipped: skipped.slice(0, 10), source: 'seed', store: 'do' }, { cors });
  }
  await flushStats(env);
  const st = await readStatsFresh(env);
  Object.keys(cleanItems).forEach((slug) => {
    const it = statOf(st, slug);
    it.base.views = cleanItems[slug].baseViews;
    it.base.votes = cleanItems[slug].baseVotes;
    it.updatedAt = cleanItems[slug].updatedAt;
  });
  await writeStats(env, st);
  return json({ ok: true, updated: n, skipped: skipped.slice(0, 10), source: 'seed' }, { cors });
}

/* POST /api/stats/import-firebase (cần khoá) — kéo số cũ từ Firestore về KV 1 lần.
   Chỉ cần khi muốn giữ số lượt đọc/phiếu của site cũ; Firestore đang chặn đọc
   thì phải mở rules 1 lần (worker/README.md §5). Sau đó không dùng Firebase nữa. */
async function importFirebaseStats(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const project = env.FIREBASE_PROJECT || 'chuseoz-library';
  const items = {};
  let pageToken = '', pages = 0;
  try {
    do {
      const u = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/novelData?pageSize=300` +
        (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
      const r = await fetch(u, { headers: { 'user-agent': 'chuseoz-worker/' + VERSION } });
      if (!r.ok) throw new Error('Firestore trả về ' + r.status + (r.status === 403 ? ' (đang chặn quyền đọc — mở rules 1 lần rồi bấm lại)' : ''));
      const d = await r.json();
      (d.documents || []).forEach((doc) => {
        const key = cleanSlug(decodeURIComponent(String(doc.name || '').split('/').pop()).replace(/\.html$/, ''));
        if (!key) return;
        const f = {};
        Object.entries(doc.fields || {}).forEach(([k, v]) => { f[k] = fbVal(v); });
        items[key] = { views: Number(f.views) || 0, votes: Number(f.votes) || 0 };
      });
      pageToken = d.nextPageToken || '';
    } while (pageToken && ++pages < 10);
  } catch (e) {
    return json({ ok: false, error: 'chưa đọc được số liệu Firebase: ' + e.message, hint: 'mở quyền đọc Firestore cho novelData (worker/README.md §5) hoặc dán file JSON vào /api/stats/seed' }, { status: 502, cors });
  }
  if (!Object.keys(items).length) return json({ ok: false, error: 'Firestore không có bản ghi novelData nào' }, { status: 404, cors });
  const hubFb = soLieuHub(env);
  if (hubFb) {
    /* Số nền = MAX(số đang có, số Firebase): nạp lại bao nhiêu lần cũng vậy.
       Đọc khối hiện tại một lần rồi gửi giá trị tuyệt đối — vẫn ít hơn hẳn
       đường KV (đọc cả khoá JSON rồi ghi đè cả khoá). */
    const cur = await readStatsHub(env, true);
    const specs = {};
    Object.keys(items).forEach((slug) => {
      const it = (cur && cur.items && cur.items[slug]) || null;
      const bv = Math.max(0, Number((it && it.base && it.base.views) || 0));
      const bo = Math.max(0, Number((it && it.base && it.base.votes) || 0));
      specs[slug] = {
        baseViews: Math.max(bv, items[slug].views),
        baseVotes: Math.max(bo, items[slug].votes),
        updatedAt: new Date().toISOString(),
      };
    });
    const outFb = await hubJson(hubFb, '/stat', { method: 'POST', body: { items: specs } });
    if (outFb && outFb.ok) {
      return json({ ok: true, updated: Object.keys(specs).length, source: 'firebase:' + project + '/novelData', store: 'do' }, { cors });
    }
  }
  await flushStats(env);
  const st = await readStatsFresh(env);
  Object.keys(items).forEach((slug) => {
    const it = statOf(st, slug);
    it.base.views = Math.max(it.base.views || 0, items[slug].views);
    it.base.votes = Math.max(it.base.votes || 0, items[slug].votes);
    it.updatedAt = new Date().toISOString();
  });
  await writeStats(env, st);
  return json({ ok: true, updated: Object.keys(items).length, source: 'firebase:' + project + '/novelData' }, { cors });
}
function fbVal(v) {
  if (v == null) return null;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return Number(v.doubleValue);
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.timestampValue !== undefined) return v.timestampValue;
  if (v.arrayValue !== undefined) return (v.arrayValue.values || []).map(fbVal);
  if (v.mapValue !== undefined) { const o = {}; Object.entries(v.mapValue.fields || {}).forEach(([k, x]) => { o[k] = fbVal(x); }); return o; }
  return null;
}

/* ============================================================================
   CỬA DUY NHẤT SANG DURABLE OBJECT “SỐ LIỆU” (bản 1.29.0)
   ----------------------------------------------------------------------------
   Vì sao: gói Free của KV cho 1.000 lượt GHI/ngày cho TOÀN hệ thống. Sau khi
   gộp lô (1.28.3–1.28.4) chỗ còn đau là bình luận (1 ghi/câu) và đánh giá sao
   (1 ghi/người/lần) — một buổi tối đông là chạm trần, và chạm trần thì MỌI thứ
   ghi được (kể cả lưu chương của quản trị) hỏng tới 00:00 UTC.
   DO SQLite cho 100.000 dòng ghi/ngày, vẫn $0.

   LUẬT CỦA CỬA NÀY — đọc trước khi thêm đường mới:
     1. Thiếu `env.STATS_DO` (máy dev, bài kiểm, deploy chưa bật) ⇒ trả null,
        mọi hàm gọi nó tự đi đường KV như trước. Bật/tắt chỉ là cấu hình.
     2. Lỗi khi gọi DO ⇒ cũng trả null (đi tiếp bằng KV). Thà chậm một nhịp còn
        hơn mất bình luận của người đọc. KHÔNG ném lỗi ra ngoài.
     3. Một object duy nhất (`idFromName('stats')`) để gộp ghi; object sống
        trong vùng gần Worker nên mỗi lượt gọi là một chặng nội bộ.
   ========================================================================== */
const STATS_OBJECT = 'stats';
function soLieuHub(env) {
  const ns = env && env.STATS_DO;
  if (!ns || typeof ns.idFromName !== 'function') return null;
  try { return ns.get(ns.idFromName(STATS_OBJECT)); } catch (e) { return null; }
}
/* Gọi DO và đọc JSON. Trả null khi không có DO / lỗi mạng / lỗi máy chủ —
   người gọi PHẢI coi null là “đi đường KV”, không phải “thất bại”. */
async function hubJson(stub, path, opt) {
  if (!stub) return null;
  try {
    const init = { method: (opt && opt.method) || 'GET', headers: { 'content-type': 'application/json' } };
    if (init.method === 'POST') init.body = JSON.stringify((opt && opt.body) || {});
    const res = await stub.fetch(new Request('https://stats.internal' + path, init));
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== 'object') return null;
    /* 500 = DO hỏng thật ⇒ đi đường KV. 400 = yêu cầu sai (thiếu slug…) ⇒ vẫn
       trả về để người gọi báo đúng lỗi cho người dùng. */
    if (res.status >= 500) return null;
    return data;
  } catch (e) {
    return null;
  }
}

/* Chặn spam qua DO: trả true (được đi tiếp) / false (chạm trần) / null (DO
   lỗi ⇒ người gọi tự quyết, thường là cho qua rồi dùng đường KV). Chính xác
   toàn cục vì con số nằm trong một object, không phải trong RAM từng isolate. */
async function hubRateLimit(stub, key, limit, ttlSec) {
  const r = await hubJson(stub, '/rl', { method: 'POST', body: { key, limit, ttl: ttlSec } });
  if (!r) return null;
  return r.ok !== false;
}

/* ============================================================================
   CHỐNG SPAM KHÔNG ĐỐT HẠN MỨC KV (bản 1.15.0)
   ----------------------------------------------------------------------------
   Bản cũ: mỗi lượt xem/bình chọn/bình luận = 1 lượt ĐỌC + 1 lượt GHI khoá
   `rl:*`. Một người đọc lướt web 100 lượt là 200 lượt KV, còn gói miễn phí chỉ
   cho 1.000 lượt ghi/ngày cho TOÀN BỘ hệ thống → đọc báo buổi tối là hết.
   Nay bộ đếm nằm trong RAM của isolate (khoá, số đếm, hạn dùng):
     · lượt đầu của mỗi cửa sổ: đọc KV 1 lần rồi ghi 1 lần (mốc để máy khác
       và lần khởi động sau vẫn biết đã có người dùng);
     · các lượt sau trong cùng cửa sổ: chỉ cộng trong RAM, KHÔNG chạm KV;
     · chạm trần: ghi 1 lần cho các isolate khác biết là đã chặn, rồi từ chối
       luôn mà không đọc/ghi thêm (kẻ spam càng nhiều càng ít tốn).
   Đổi lại: hạn mức chính xác theo từng isolate thay vì toàn cầu — với quy mô
   web này là đánh đổi đúng (KV vốn đã "eventual" 60 giây). Muốn siết tuyệt đối
   thì phải dùng Durable Object.
   Tham số thứ 5 `persistAt`: khoá theo IP (lượng người qua lại rất lớn) đặt mốc
   ghi cao (200 lượt) nên người đọc bình thường tốn 0 lượt ghi, chỉ IP có dấu
   hiệu bất thường mới bắt đầu ghi xuống KV.
   KV lỗi (hết hạn mức trả 429) → cho qua, KHÔNG chặn người đọc bình thường.
   ========================================================================== */
let _rl = new Map();         /* key -> { n, exp } — bộ đếm trong RAM của isolate */
async function putRL(env, key, n, ttl) {
  try { await env.CZ_KV.put(key, String(n), { expirationTtl: ttl }); } catch (e) {}
}
/* persistAt = chỉ ghi KV từ lượt thứ mấy của cửa sổ (mặc định 1 = ghi ngay lượt
   đầu). Với khoá đông người qua lại (theo IP) đặt 200: người đọc bình thường
   KHÔNG tốn lượt ghi nào, chỉ những IP có dấu hiệu bất thường mới bắt đầu ghi —
   mà lúc đó ghi là đúng việc cần làm. */
async function rateLimit(env, key, limit, ttlSec, persistAt) {
  if (!env.CZ_KV) return true;
  const now = Date.now();
  const ttl = Math.max(60, parseInt(ttlSec, 10) || 60);   /* KV: expirationTtl ≥ 60 */
  const at = Math.max(1, parseInt(persistAt, 10) || 1);
  if (_rl.size > 4000) _rl = new Map();                   /* isolate sống lâu: dọn bộ đếm */
  const mem = _rl.get(key);
  if (mem && mem.exp > now) {
    if (mem.n >= limit) return false;
    mem.n += 1;
    /* chạm mốc cần ghi hoặc chạm trần → 1 lượt ghi để máy khác cũng biết */
    if (mem.n >= limit || mem.n === at) await putRL(env, key, mem.n, ttl);
    return true;
  }
  let cur = 0;
  try { cur = parseInt((await env.CZ_KV.get(key)) || '0', 10) || 0; } catch (e) { return true; }
  if (cur >= limit) {
    _rl.set(key, { n: limit, exp: now + ttl * 1000 });    /* nhớ luôn: khỏi đọc lại KV */
    return false;
  }
  const n = cur + 1;
  _rl.set(key, { n, exp: now + ttl * 1000 });
  /* lượt đầu cửa sổ (hoặc mốc đã hẹn, hoặc chạm trần) — KHÔNG ghi mỗi request */
  if (n >= limit || n === at) await putRL(env, key, n, ttl);
  return true;
}

/* ---------------------------------------------------------------------------
   Đồng bộ lại metadata từ Blogger: trang /p/list-novel.html có 62 thẻ
   <div class="truyen-card" data-author data-couple data-series data-year>
   → lấy tên (span.truyen-card-title), slug, ảnh bìa, nhãn đếm, tình trạng, 18+
   rồi ghép vào registry đang có trong KV. Chương thì đã nằm trong KV.
   --------------------------------------------------------------------------- */
async function syncBlogger(req, env, cors) {
  if (!authed(req, env)) return json({ ok: false, error: adminAuthError(env) }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const blog = (env.BLOG || 'https://chuseoz.blogspot.com').replace(/\/+$/, '');
  const [listRes, sched] = await Promise.all([
    fetch(blog + '/p/list-novel.html', { headers: { 'user-agent': 'chuseoz-worker/1.0' }, cf: { cacheTtl: 120, cacheEverything: true } }),
    readScheduleFromBlog(env),
  ]);
  if (!listRes.ok) return json({ ok: false, error: 'không tải được trang danh sách: ' + listRes.status }, { status: 502, cors });
  const html = await listRes.text();
  const cards = parseCards(html);
  if (!cards.length) {
    return json({ ok: false, error: 'không thấy thẻ truyện nào trong trang danh sách (định dạng trang đã đổi?)', cards: 0 }, { status: 422, cors });
  }
  const reg = (await env.CZ_KV.get('registry', { type: 'json' })) || { lib: [] };
  const bySlug = {};
  (reg.lib || []).forEach((n) => { if (n.slug) bySlug[n.slug] = n; });
  let changed = 0;
  const log = [];
  for (const c of cards) {
    const key = c.slug || slugify(c.title);
    let n = bySlug[key];
    if (!n) n = (reg.lib || []).find((x) => sameTitle(x.title, c.title));
    if (!n) { log.push({ action: 'mới (chưa có trong KV)', title: c.title }); continue; }
    ['author', 'couple', 'year', 'status', 'is18'].forEach((f) => {
      if (c[f] !== undefined && String(c[f]) !== String(n[f] === undefined ? '' : n[f])) { n[f] = c[f]; changed++; }
    });
    /* Ảnh bìa: chỉ nhận thumb từ Blogger khi KV chưa có ảnh. Bản upload lên Worker
       (/api/img/…) hoặc URL đã sửa tay không bị ghi đè bởi ảnh gốc trên trang blog —
       ảnh blog có thể chết (domain hỏng) hoặc khác bản đã chỉnh sửa. slide theo thumb. */
    if (c.thumb !== undefined && !String(n.thumb || '').trim() && String(c.thumb) !== String(n.thumb || '')) {
      n.thumb = c.thumb; n.slide = c.thumb; changed++;
    }
    if (c.count) {
      if (String(c.count) !== String(n.countLabel || '')) { n.countLabel = c.count; changed++; }
      const have = parseInt(String(c.count).split('/')[0], 10) || 0;
      if (have > (n.chapters || 0)) { n.chapters = have; changed++; }
    }
    n.statusRaw = c.status || n.statusRaw;
  }
  if (sched) reg.schedule = { ...sched, note: sched.note || 'Lịch có thể thay đổi nếu có việc đột xuất.' };
  /* nhãn "30/30" trên Blogger có thể cũ hơn kho chương: số chương THẬT trong KV thắng.
     (đây chính là chỗ từng kéo số chương đã xoá quay lại 30) */
  const rc = await applyRealCounts(env, reg);
  reg.rev = new Date().toISOString().slice(0, 16).replace('T', ' ');
  reg.source = { synced: new Date().toISOString(), note: 'đồng bộ từ blogspot (list-novel + lịch ra chương)' };
  await env.CZ_KV.put('registry', registryJSON(reg), { metadata: { saved: new Date().toISOString(), rev: reg.rev } });
  return json({ ok: true, cards: cards.length, changed, rev: reg.rev, schedule: !!sched, log: log.slice(0, 20), recount: rc.fixed }, { cors });
}
/* thẻ truyện trên Blogger là <div class="truyen-card" ...> (có <div> lồng bên
   trong) nên không bắt cặp <div>…</div> bằng regex được: cắt theo thẻ mở rồi
   đọc phần nội dung tới thẻ mở kế tiếp. */
function parseCards(html) {
  const out = [];
  const re = /<div[^>]+class="[^"]*truyen-card[^"]*"[^>]*>/g;
  const opens = [];
  let m;
  while ((m = re.exec(String(html)))) opens.push({ tag: m[0], end: m.index + m[0].length });
  for (let i = 0; i < opens.length; i++) {
    const tag = opens[i].tag;
    const body = String(html).slice(opens[i].end, i + 1 < opens.length ? opens[i + 1].end - opens[i + 1].tag.length : undefined);
    const attr = (k) => { const x = tag.match(new RegExp('data-' + k + '="([^"]*)"')); return x ? unesc(x[1]) : ''; };
    const titleSpan = body.match(/class="[^"]*truyen-card-title[^"]*"[^>]*>([\s\S]*?)<\/span>/);
    const title = (titleSpan ? titleSpan[1] : '').replace(/<[^>]+>/g, '').trim() || attr('title');
    const href = (body.match(/href="([^"]+)"/) || [, ''])[1];
    const img = (body.match(/<img[^>]+src="([^"]+)"/) || [, ''])[1];
    const count = (body.match(/class="[^"]*badge-count[^"]*"[^>]*>([^<]*)</) || [, ''])[1].replace(/\s+/g, ' ').trim();
    const status = (body.match(/class="[^"]*badge-chapters[^"]*"[^>]*>([^<]*)</) || [, ''])[1].replace(/\s+/g, ' ').trim();
    if (!title) continue;
    const series = attr('series').replace(/^series-/, '');
    const pslug = (href.match(/\/p\/([^/.]+)\.html/) || [, ''])[1];
    out.push({
      title: unesc(title), slug: series || pslug || slugify(title), url: href, thumb: img,
      author: attr('author'), couple: attr('couple'), year: attr('year'),
      is18: /badge-18/.test(body), count, status: status || '',
    });
  }
  return out;
}
function unesc(s) { return String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').trim(); }
function slugify(s) {
  return unesc(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function sameTitle(a, b) {
  const f = (x) => unesc(x).toLowerCase().replace(/[^a-z0-9à-ỹ]+/gi, '');
  return f(a) === f(b);
}

/* ============================================================================
   ĐĂNG NHẬP GOOGLE + BÌNH LUẬN (người dùng cuối)
   · Frontend lấy idToken từ Google Identity Services (GIS), gửi lên
     POST /api/auth/google. Worker xác thực chữ ký JWT bằng khoá công khai của
     Google (cache theo kid), rồi cấp session token (HS256, ký bằng SESSION_SECRET).
   · Bình luận POST lên /api/comments/<slug> kèm header Authorization: Bearer
     <token>, lưu trong KV (khoá cmt:<slug>, mới nhất ở đầu, tối đa 500/bộ).
   · GET /api/comments/<slug> lấy danh sách công khai.
   ============================================================================ */
const _b64 = {
  toBytes(s, url) {
    s = String(s);
    if (url) s = s.replace(/-/g, '+').replace(/_/g, '/');
    const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
    const bin = atob(s + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  },
  fromBytes(b) {
    let s = '';
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
};
const _enc = (s) => new TextEncoder().encode(s);
const _dec = (b) => new TextDecoder().decode(b);

/* Khoá công khai Google: JWKS trả cả n/e lẫn x5c. Bản cũ lấy x5c (là CHỨNG CHỈ
   X.509) đưa thẳng vào importKey('spki', …) → DataError: Invalid keyData, nên
   đăng nhập Google KHÔNG BAO GIỜ thành công. Giờ ưu tiên n/e, và nếu chỉ có x5c
   thì tự tách SubjectPublicKeyInfo ra khỏi chứng chỉ. */
const _keys = new Map();     /* kid -> CryptoKey */
async function googlePubKey(kid) {
  if (kid && _keys.has(kid)) return _keys.get(kid);
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error('không tải được khoá công khai Google (' + r.status + ')');
  const jwks = await r.json();
  const cert = (jwks.keys || []).find((k) => k.kid === kid) || (kid ? null : (jwks.keys || [])[0]);
  if (!cert) throw new Error('không tìm thấy khoá kid=' + kid);
  const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  let key = null;
  if (cert.n && cert.e) {
    key = await crypto.subtle.importKey('jwk', { kty: cert.kty || 'RSA', n: cert.n, e: cert.e, alg: 'RS256', ext: true }, alg, false, ['verify']);
  } else if (cert.x5c && cert.x5c[0]) {
    key = await crypto.subtle.importKey('spki', spkiFromCert(_b64.toBytes(cert.x5c[0], false)), alg, false, ['verify']);
  } else throw new Error('khoá Google thiếu cả n/e lẫn x5c');
  if (kid) { _keys.set(kid, key); if (_keys.size > 12) _keys.delete(_keys.keys().next().value); }
  return key;
}
/* đọc SubjectPublicKeyInfo ra khỏi chứng chỉ X.509 (DER) — chỉ cần đi qua vài
   trường ASN.1: version, serial, signature, issuer, validity, subject, SPKI */
function spkiFromCert(buf) {
  const len = (b, i) => {
    const f = b[i++];
    if (!(f & 0x80)) return [f, i];
    let n = f & 0x7f, v = 0;
    for (let j = 0; j < n; j++) v = (v << 8) | b[i++];
    return [v, i];
  };
  let i = 0;
  if (buf[i++] !== 0x30) throw new Error('chứng chỉ Google sai định dạng');
  [, i] = len(buf, i);                       /* Certificate */
  if (buf[i++] !== 0x30) throw new Error('chứng chỉ Google sai định dạng (TBS)');
  [, i] = len(buf, i);                       /* TBSCertificate */
  let j = i;
  if (buf[j] === 0xa0) { const [l, nx] = len(buf, j + 1); j = nx + l; }   /* version [0] */
  const skip = () => { const [l, nx] = len(buf, j + 1); j = nx + l; };
  skip(); skip(); skip(); skip(); skip();    /* serial, sigAlg, issuer, validity, subject */
  if (buf[j] !== 0x30) throw new Error('không thấy SubjectPublicKeyInfo trong chứng chỉ');
  const [l, start] = len(buf, j + 1);
  return buf.subarray(j, start + l);
}
async function verifyGoogleIdToken(idToken, clientId) {
  const parts = String(idToken).split('.');
  if (parts.length !== 3) throw new Error('idToken sai định dạng');
  const header = JSON.parse(_dec(_b64.toBytes(parts[0], true)));
  if (header.alg && String(header.alg).toUpperCase() !== 'RS256') throw new Error('idToken dùng thuật toán không hỗ trợ: ' + header.alg);
  const payload = JSON.parse(_dec(_b64.toBytes(parts[1], true)));
  const sig = _b64.toBytes(parts[2], true);
  const data = _enc(parts[0] + '.' + parts[1]);
  const key = await googlePubKey(header.kid);
  const ok = await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, key, sig, data);
  if (!ok) throw new Error('chữ ký idToken không hợp lệ');
  const now = Math.floor(Date.now() / 1000);
  /* Thiếu `exp` KHÔNG được bỏ qua kiểm hạn (03/12/2026). Bản cũ:
       if (payload.exp && payload.exp < now) throw ...
     Token không có `exp` hoặc `exp` không phải số sẽ lọt qua và sống mãi.
     Google luôn đặt `exp` (1 giờ), nên thiếu nó = token dựng tay ⇒ từ chối. */
  const exp = Number(payload.exp);
  if (!(exp > 0)) throw new Error('idToken thiếu hạn dùng (exp)');
  if (exp < now) throw new Error('idToken đã hết hạn');
  /* token phát hành ở tương lai (lệch đồng hồ > 5 phút) ⇒ dấu hiệu bất thường */
  const iat = Number(payload.iat);
  if (iat > 0 && iat > now + 300) throw new Error('idToken có thời điểm phát hành ở tương lai');
  /* `sub` là khoá liên kết bình luận/phiếu/thông báo (uid) — thiếu là không
     dùng được, mà nhận vào rồi mới hỏng thì khó lần. */
  if (!payload.sub) throw new Error('idToken thiếu sub');
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(clientId)) throw new Error('idToken sai audience (cần khớp GOOGLE_CLIENT_ID)');
  if (payload.iss !== 'accounts.google.com' && payload.iss !== 'https://accounts.google.com') throw new Error('idToken sai issuer');
  if (payload.email_verified === false) throw new Error('email Google chưa xác thực');
  return payload;
}
const _firebaseKeys = new Map();
async function verifyFirebaseIdToken(token, projectId) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('Firebase ID token sai định dạng');
  const header = JSON.parse(_dec(_b64.toBytes(parts[0], true)));
  const payload = JSON.parse(_dec(_b64.toBytes(parts[1], true)));
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Firebase ID token dùng khóa/thuật toán không hợp lệ');
  let key = _firebaseKeys.get(header.kid);
  if (!key) {
    const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com', { cf: { cacheTtl: 3600 } });
    if (!r.ok) throw new Error('không tải được khóa xác thực Firebase (' + r.status + ')');
    const jwks = await r.json();
    const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
    if (!jwk) throw new Error('không tìm thấy khóa Firebase kid=' + header.kid);
    key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    _firebaseKeys.set(header.kid, key);
    if (_firebaseKeys.size > 12) _firebaseKeys.delete(_firebaseKeys.keys().next().value);
  }
  if (!await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, key, _b64.toBytes(parts[2], true), _enc(parts[0] + '.' + parts[1]))) {
    throw new Error('chữ ký Firebase ID token không hợp lệ');
  }
  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== 'https://securetoken.google.com/' + projectId || payload.aud !== projectId) throw new Error('Firebase ID token sai project');
  if (!payload.sub || String(payload.sub).length > 128) throw new Error('Firebase ID token thiếu UID hợp lệ');
  if (!(Number(payload.exp) > now) || !(Number(payload.iat) > 0 && Number(payload.iat) <= now + 300)) throw new Error('Firebase ID token hết hạn hoặc thời gian sai');
  if (!(Number(payload.auth_time) > 0 && Number(payload.auth_time) <= now + 300)) throw new Error('Firebase ID token thiếu thời điểm xác thực');
  return payload;
}
/* ── DANH BẠ BẠN ĐỌC (26/12/2026) ──────────────────────────────────────────
   Vì sao có: ô "Cấp Hội viên thủ công" bắt admin dán UID — thứ không ai thuộc.
   Worker tự ghi {uid, email, tên, ảnh} mỗi lần một phiên đăng nhập được xác
   minh (đổi token Firebase/Google, hoặc /api/auth/me của phiên sẵn có — nhờ
   nhánh này danh bạ tự đầy ngay cả với người KHÔNG đăng nhập lại). Admin tìm
   theo tên/email rồi bấm chọn. Ghi có điều kiện (mục mới, đổi tên/ảnh, hoặc
   >24h) để không thành điểm nóng ghi KV theo lượt mở trang (bài học
   member_badge 24/12). */
/* ---- bí danh hồ sơ ngắn (26/12/2026) ------------------------------------
   profileId là SHA-256 (64 hex) — đúng cho tên DO nhưng quá xấu để chia sẻ.
   Bí danh = 12 hex ĐẦU của chính hash, lưu KV `pid:<ngắn>` → <đầy đủ>, chỉ
   cấp khi chính chủ mở /api/me/space. Trùng tiền tố (xác suất ~2^-48 với
   cộng đồng cỡ này) thì nới dần 16/20 hex; vẫn trùng nữa thì trả bản đầy đủ. */
const SHORT_PID_PREFIX = 'pid:';
async function ensureShortProfileId(env, fullId) {
  if (!env.CZ_KV || !/^[a-f0-9]{64}$/.test(fullId || '')) return '';
  for (const len of [12, 16, 20]) {
    const short = fullId.slice(0, len);
    let cur = null;
    try { cur = await env.CZ_KV.get(SHORT_PID_PREFIX + short); } catch (e) { return ''; }
    if (!cur) { try { await env.CZ_KV.put(SHORT_PID_PREFIX + short, fullId); } catch (e) { return ''; } return short; }
    if (cur === fullId) return short;
  }
  return fullId;
}

const USERDIR_KEY = 'userdir';
const USERDIR_MAX = 800;
export async function recordUserDir(env, user) {
  if (!env || !env.CZ_KV || !user || !user.uid) return false;
  const uid = String(user.uid);
  let doc = null;
  try { doc = await env.CZ_KV.get(USERDIR_KEY, { type: 'json' }); } catch (e) { doc = null; }
  if (!doc || typeof doc !== 'object' || !doc.users) doc = { users: {} };
  const prev = doc.users[uid];
  const entry = {
    email: String(user.email || '').toLowerCase().slice(0, 120),
    name: String(user.name || '').slice(0, 60),
    picture: String(user.picture || '').slice(0, 300),
    provider: String(user.provider || '').slice(0, 20),
    at: Date.now(),
  };
  if (prev && prev.email === entry.email && prev.name === entry.name && prev.picture === entry.picture
      && entry.at - Number(prev.at || 0) < 86400000) return false;
  doc.users[uid] = entry;
  const uids = Object.keys(doc.users);
  if (uids.length > USERDIR_MAX) {
    uids.sort((a, b) => Number(doc.users[a].at || 0) - Number(doc.users[b].at || 0))
      .slice(0, uids.length - USERDIR_MAX).forEach((k) => { delete doc.users[k]; });
  }
  try { await env.CZ_KV.put(USERDIR_KEY, JSON.stringify(doc)); } catch (e) { return false; }
  return true;
}
/* so khớp không dấu: "meo" tìm ra "Mèo", "đ" về "d" */
function vnFold(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}
/* Gom mọi người từng thấy: danh bạ (uid hiện hành) + bảng ánh xạ di trú
   (người cũ Supabase, kể cả người CHƯA đăng nhập lại — họ vẫn cấp được VIP
   vì sổ VIP ghi theo uid cũ qua membershipUid). */
async function listKnownUsers(env) {
  const out = new Map();
  let dir = null;
  try { dir = await env.CZ_KV.get(USERDIR_KEY, { type: 'json' }); } catch (e) { dir = null; }
  Object.keys((dir && dir.users) || {}).forEach((uid) => {
    const u = dir.users[uid] || {};
    out.set(uid, { uid, email: String(u.email || ''), name: String(u.name || ''), picture: String(u.picture || ''), at: Number(u.at || 0) });
  });
  let um = null;
  try { um = await env.CZ_KV.get('uidmap', { type: 'json' }); } catch (e) { um = null; }
  Object.keys((um && um.map) || {}).forEach((old) => {
    const m = um.map[old] || {};
    const uid = String(m.uid || old);
    if (!out.has(uid)) out.set(uid, { uid, email: String(m.email || '').toLowerCase(), name: String(m.name || ''), picture: '', at: Date.parse(m.learnedAt || '') || 0 });
  });
  ((um && um.missing) || []).forEach((m) => {
    const uid = String((m && m.uid) || '');
    if (uid && !out.has(uid)) out.set(uid, { uid, email: String(m.email || '').toLowerCase(), name: String(m.name || ''), picture: '', at: 0, legacy: true });
  });
  return out;
}
/* tìm đúng MỘT người theo email — mơ hồ (2+ uid cùng email) thì từ chối chứ
   không đoán, vì cấp VIP nhầm người là mất tiền thật */
async function findUidByEmail(env, email) {
  const want = String(email || '').trim().toLowerCase();
  if (!want) return { uid: '' };
  const all = await listKnownUsers(env);
  const hits = [...all.values()].filter((u) => u.email === want);
  if (!hits.length) return { uid: '', error: 'Không tìm thấy bạn đọc có email ' + want + ' — họ cần đăng nhập web ít nhất một lần.' };
  if (hits.length > 1) return { uid: '', error: 'Email ' + want + ' khớp ' + hits.length + ' tài khoản — hãy chọn đúng người trong danh sách thay vì gõ email.' };
  return { uid: hits[0].uid, name: hits[0].name };
}

/* 26/12/2026: tách phần tra cứu thuần ra để danh bạ admin tính uid sổ VIP cho
   CẢ TRANG bằng MỘT lượt đọc KV `uidmap` (trước: 12 người = 12 lượt đọc nối
   đuôi — một phần lý do bàn Hội viên hiện chậm). */
export function membershipUidWith(doc, uid) {
  const current = String(uid || '');
  if (!current) return current;
  const matches = Object.keys((doc && doc.map) || {}).filter((oldUid) => String(doc.map[oldUid] && doc.map[oldUid].uid) === current);
  /* Chỉ alias khi ánh xạ duy nhất; nếu mơ hồ không tự gộp quyền VIP. */
  return matches.length === 1 ? matches[0] : current;
}
export async function membershipUid(env, uid) {
  const current = String(uid || '');
  if (!current || !env.CZ_KV) return current;
  try {
    const doc = await env.CZ_KV.get('uidmap', { type: 'json' });
    return membershipUidWith(doc, current);
  } catch (e) { return current; }
}

async function authFirebase(req, env, cors) {
  const secret = env.SESSION_SECRET || '', projectId = String(env.FIREBASE_PROJECT_ID || '').trim();
  if (!secret || !projectId) return json({ ok: false, error: 'Worker chưa cấu hình Firebase Auth.' }, { status: 503, cors });
  const body = await req.json().catch(() => ({})), raw = String(body.idToken || '');
  if (!raw) return json({ ok: false, error: 'Thiếu Firebase ID token.' }, { status: 400, cors });
  let p;
  try { p = await verifyFirebaseIdToken(raw, projectId); }
  catch (e) { return json({ ok: false, error: 'Xác thực Firebase thất bại: ' + e.message }, { status: 401, cors }); }
  const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
  const user = { uid: p.sub, email: p.email || '', name: p.name || p.email || 'Bạn đọc', picture: p.picture || '', exp, provider: 'firebase' };
  let mappingLearned = false;
  if (env.CZ_KV && p.email_verified === true) {
    /* Chỉ dùng email Firebase đã xác minh để học mapping Supabase UID → Firebase UID. */
    mappingLearned = await learnUidMapping(env, { uid: user.uid, email: user.email, name: user.name, emailVerified: true }, { requireVerifiedEmail: true }).catch(() => false);
  }
  const token = await signSession(user, secret);
  /* danh bạ cho màn cấp VIP — chạy nền, lỗi không được làm hỏng đăng nhập */
  if (env.CZ_KV) await recordUserDir(env, user).catch(() => {});
  return json({ ok: true, token, user: publicUser(user, env), admin: isAdminUser(user, env), mappingLearned }, { cors, headers: { 'cache-control': 'no-store' } });
}

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', _enc(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function signSession(user, secret) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30;
  const payload = {
    uid: user.uid, email: user.email || '', name: user.name || '', picture: user.picture || '',
    iat: Math.floor(Date.now() / 1000), exp,
  };
  const data = _b64.fromBytes(_enc(JSON.stringify(header))) + '.' + _b64.fromBytes(_enc(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), _enc(data));
  return data + '.' + _b64.fromBytes(new Uint8Array(sig));
}
async function verifySession(token, secret) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  const data = parts[0] + '.' + parts[1];
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), _b64.toBytes(parts[2], true), _enc(data));
  if (!ok) return null;
  try {
    const p = JSON.parse(_dec(_b64.toBytes(parts[1], true)));
    /* Thiếu `exp` phải bị TỪ CHỐI (03/12/2026). Bản cũ `if (p.exp && …)` cho
       một session không có hạn dùng đi qua và sống mãi; `signSession` luôn đặt
       exp 30 ngày nên token hợp lệ không bao giờ rơi vào nhánh này. */
    const exp = Number(p && p.exp);
    if (!(exp > 0) || exp < Math.floor(Date.now() / 1000)) return null;
    if (!p.uid) return null;
    return p;
  } catch (e) { return null; }
}
/* ============================================================================
   XÁC THỰC TOKEN SUPABASE (JWT do Supabase Auth cấp)
   ----------------------------------------------------------------------------
   Supabase ký JWT bằng 1 trong 2 cách, Worker này nhận CẢ HAI:
     · HS256 với "JWT Secret" (project cũ)  → đặt biến SUPABASE_JWT_SECRET
     · RS256/ES256 với Signing Key mới      → không cần secret nào: Worker tự đọc
       JWKS tại <SUPABASE_URL>/auth/v1/.well-known/jwks.json rồi kiểm chữ ký.
   Chỉ cần đặt SUPABASE_URL (vd https://abcdef.supabase.co) là chạy.
   ============================================================================ */
function supabaseURL(env) { return String((env && env.SUPABASE_URL) || '').replace(/\/+$/, ''); }
const _sbKeys = new Map();          /* '<base>|kid|alg' -> CryptoKey (JWKS của Supabase) */
/* --- GHIM PROJECT SUPABASE (bản 1.9.8) -------------------------------------
   Vì sao cần: project đang dùng khoá public mới `sb_publishable_…` và Supabase
   ký access_token bằng cặp khoá BẤT ĐỐI XỨNG (ES256 — xem
   /auth/v1/.well-known/jwks.json của project). HS256 với "JWT secret" cũ thì
   KHÔNG còn đủ: token mới mang header alg=ES256, verify bằng secret cũ luôn
   thất bại ⇒ đăng nhập xong vẫn bị mọi API trả 401 (đúng bệnh "My Space lỗi
   nghiêm trọng / đánh giá sao không lưu được" của chủ trang).
   Worker phải biết ĐÚNG project để (a) lấy JWKS kiểm chữ ký, (b) chặn token do
   project KHÁC cấp — không ghim thì kẻ xấu tự tạo project riêng, tự ký token
   mang email quản trị là vào được trang quản trị.
   Ghim lấy theo thứ tự: biến SUPABASE_URL trên Worker → URL quản trị lưu trong
   KV (registry.settings.auth.supabaseUrl, dán ở /admin → Cài đặt & đồng bộ →
   Đăng nhập rồi Lưu). Nhờ đường KV mà sửa ghim KHÔNG cần deploy lại Worker. */
async function supabasePin(env) {
  const envUrl = supabaseURL(env);
  if (envUrl) return envUrl;
  /* từ 1.16.1 logic ghim nằm trong overflow.js để PHẦN ĐỌC TRUYỆN dùng chung
     một ghim (đường cứu hộ khi wrangler deploy xoá mất biến SUPABASE_URL) */
  return sbPinUrl(env);
}
/* quản trị vừa Lưu registry (đổi ghim?) → bỏ cache để hiệu lực ngay */
function sbPinReset(env) { sbPinResetCache(env); }
async function supabaseJWKS(env, base) {
  if (!base) throw new Error('Worker chưa ghim project Supabase — đặt biến SUPABASE_URL trên Worker, hoặc /admin → Cài đặt & đồng bộ → Đăng nhập rồi Lưu');
  const r = await fetch(base + '/auth/v1/.well-known/jwks.json', { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error('không đọc được JWKS của Supabase (' + r.status + ')');
  const jwks = await r.json();
  return (jwks && jwks.keys) || [];
}
/* Issuer của Supabase phải TRÙNG ĐÚNG project đã ghim, không phải “bắt đầu
   bằng”. Bản cũ so bằng tiền tố nên `https://sb.test.evil.test/auth/v1` (và
   `https://evil.test/?x=https://sb.test`) đều lọt — chữ ký vẫn phải khớp khoá
   của project nên chưa khai thác được, nhưng đây là lớp duy nhất còn hở nếu
   một ngày khoá bị lộ. Chấp nhận đúng 2 dạng thật của GoTrue: `<url>/auth/v1`
   và `<url>` (token cũ), có/không có scheme, tha dấu `/` cuối. */
function supabaseIssuerOk(iss, base) {
  const norm = (x) => String(x || '').trim().replace(/\/+$/, '').toLowerCase();
  const s = norm(iss);
  if (!s) return true;
  const full = norm(base);
  const bare = full.replace(/^https?:\/\//, '');
  const allowed = [full + '/auth/v1', full, bare + '/auth/v1', bare];
  return allowed.some((a) => a === s);
}
async function supabasePubKey(env, kid, alg, base) {
  const ck = base + '|' + kid + '|' + alg;
  if (_sbKeys.has(ck)) return _sbKeys.get(ck);
  const keys = await supabaseJWKS(env, base);
  const k = keys.find((x) => x.kid === kid) || keys[0];
  if (!k) throw new Error('JWKS của Supabase không có khoá nào');
  const upper = String(alg || k.alg || 'RS256').toUpperCase();
  let algo, key;
  if (upper === 'ES256') {
    algo = { name: 'ECDSA', namedCurve: 'P-256' };
    key = await crypto.subtle.importKey('jwk', { kty: k.kty || 'EC', crv: k.crv || 'P-256', x: k.x, y: k.y, alg: k.alg || 'ES256', ext: true }, algo, false, ['verify']);
  } else {
    algo = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    key = await crypto.subtle.importKey('jwk', { kty: k.kty || 'RSA', n: k.n, e: k.e, alg: k.alg || 'RS256', ext: true }, algo, false, ['verify']);
  }
  /* BUG ĐÃ SỬA: trước đây cache chỉ cất CryptoKey trần nhưng hàm trả về
     { key, algo, alg } — lần verify THỨ HAI với cùng kid sẽ destruct ra
     key = undefined → SubtleCrypto.verify ném lỗi → đăng nhập/bình luận 401. */
  const entry = { key, algo, alg: upper };
  _sbKeys.set(ck, entry);
  if (_sbKeys.size > 12) _sbKeys.delete(_sbKeys.keys().next().value);
  return entry;
}
async function verifySupabaseToken(tok, env) {
  const parts = String(tok || '').split('.');
  if (parts.length !== 3) throw new Error('access_token sai định dạng');
  const header = JSON.parse(_dec(_b64.toBytes(parts[0], true)));
  const payload = JSON.parse(_dec(_b64.toBytes(parts[1], true)));
  const alg = String(header.alg || '').toUpperCase();
  const data = _enc(parts[0] + '.' + parts[1]);
  const sig = _b64.toBytes(parts[2], true);
  /* ghim project TRƯỚC khi chọn đường verify — cả ES256/RS256 (JWKS) lẫn
     kiểm tra issuer đều phải trỏ đúng project đã ghim */
  const base = await supabasePin(env);
  let ok = false;
  if (alg === 'HS256') {
    const sec = env.SUPABASE_JWT_SECRET || env.SUPABASE_SECRET || '';
    if (!sec) throw new Error('token Supabase ký HS256 mà Worker chưa đặt SUPABASE_JWT_SECRET');
    ok = await crypto.subtle.verify('HMAC', await hmacKey(sec), sig, data);
  } else if (alg === 'RS256' || alg === 'ES256') {
    if (!base) throw new Error('token Supabase ký ' + alg + ' (khoá bất đối xứng — project dùng khoá public mới) mà Worker chưa ghim project: đặt biến SUPABASE_URL trên Worker (https://<ref>.supabase.co) hoặc /admin → Cài đặt & đồng bộ → Đăng nhập rồi Lưu');
    const { key, algo, alg: a } = await supabasePubKey(env, header.kid, alg, base);
    ok = a === 'ES256'
      ? await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, data)
      : await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, key, sig, data);
  } else throw new Error('thuật toán token không hỗ trợ: ' + alg);
  if (!ok) throw new Error('chữ ký token Supabase không hợp lệ');
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && payload.exp < now) throw new Error('phiên đăng nhập đã hết hạn — đăng nhập lại');
  /* CHỈ chấp nhận phiên người dùng thật: aud lẫn role đều phải là
     `authenticated` và token phải có `sub`. Bản cũ chấp nhận aud `anon` — đó là
     khoá API công khai của project, không phải người dùng đăng nhập: ai có mã
     nguồn web cũng đọc được anon key, uid (sub) thì GoTrue không cấp cho khoá
     đó ⇒ mọi uid rỗng dùng chung một bucket chống bầu / một chủ sở hữu bình
     luận. Bài học giống hệt bản vá community-worker. */
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.some((a) => a === 'authenticated')) throw new Error('token sai audience: ' + aud.join(',') + ' — chỉ chấp nhận aud "authenticated" (phiên người dùng thật), không chấp nhận khoá anon');
  const role = String(payload.role || '').toLowerCase();
  if (role !== 'authenticated') throw new Error('token sai role: ' + (role || '(trống)') + ' — chỉ chấp nhận role "authenticated"');
  if (!String(payload.sub || '').trim()) throw new Error('token thiếu claim sub — không xác định được người dùng');
  if (base && !payload.iss) {
    throw new Error('token thiếu issuer (iss) — Worker đang ghim project "' + base + '" nhưng token không nêu ai cấp');
  }
  if (base && payload.iss && !supabaseIssuerOk(payload.iss, base)) {
    throw new Error('token sai issuer — token do "' + payload.iss + '" cấp nhưng Worker đang ghim project "' + base + '" (đặt SUPABASE_URL trên Worker đúng project Supabase của web, hoặc sửa lại Project URL ở /admin)');
  }
  if (payload.email && payload.email_verified === false) throw new Error('email chưa xác thực');
  return payload;
}
/* payload Supabase → user của web */
function userFromSupabase(p) {
  /* `uid` = `p.sub` = UUID nội bộ Supabase (KHÔNG phải sub Google — xem chú
     thích dài ở userFromGoogle; test tests/t_uid_switch.mjs chứng minh). */
  const md = p.user_metadata || {};
  const am = p.app_metadata || {};
  const email = p.email || md.email || '';
  return {
    uid: String(p.sub || p.user_id || ''),
    email,
    name: md.full_name || md.name || md.user_name || email || 'Bạn đọc',
    picture: md.avatar_url || md.picture || '',
    provider: am.provider || p.provider || 'supabase',
    role: String(p.role || ''),
    aud: p.aud,
    iss: String(p.iss || ''),
    exp: Number(p.exp) || 0,
  };
}
/* Dựng user từ payload id_token của Google. `uid` = `sub` của Google.

   ⚠ SỬA 05/12/2026 — chú thích cũ ở đây khẳng định "Supabase cũng lấy `p.sub`"
   và kết luận "đổi sang Google không làm mồ côi bình luận". VẾ SAU ĐÚNG, VẾ
   TRƯỚC SAI, và cái sai đó nguy hiểm vì nó trấn an người đọc.
   Sự thật (test tests/t_uid_switch.mjs chạy cả hai cửa để chứng minh):
     · access_token của GoTrue mang `sub` = **UUID nội bộ trong auth.users**;
     · `sub` của Google chỉ nằm ở `user_metadata.sub`/`identities`.
   Nên khi provider = 'supabase', uid của người dùng là UUID; khi đổi sang
   Google trực tiếp, uid là `google-sub-…`. HAI GIÁ TRỊ KHÁC NHAU với cùng một
   người ⇒ bình luận/phiếu đã đăng bằng UUID sẽ mồ côi (người viết không sửa
   được câu của mình nữa), hồ sơ thành viên đổi chủ, bầu lại được lần hai.

   Vì vậy KHÔNG được đổi provider khi còn dữ liệu đang gắn với uid cũ. Bước
   chuyển phải kèm ánh xạ uid (bảng `uid_map` trong KV) — chỉ khi đó mới giữ
   nguyên chủ sở hữu. Đừng tin phiên bản trước của chú thích này. */
function userFromGoogle(p) {
  const email = p.email || '';
  return {
    uid: String(p.sub || ''),
    email,
    name: p.name || email || 'Bạn đọc',
    picture: p.picture || '',
    provider: 'google',
    role: '',
    aud: p.aud,
    iss: String(p.iss || ''),
    exp: Number(p.exp) || 0,
  };
}
/* Lấy `alg` trong header JWT mà KHÔNG ném lỗi (token rác thì trả ''). */
function algOf(tok) {
  try {
    const parts = String(tok || '').split('.');
    if (parts.length !== 3) return '';
    return String(JSON.parse(_dec(_b64.toBytes(parts[0], true))).alg || '').toUpperCase();
  } catch (e) { return ''; }
}
/* ai được coi là quản trị: ADMIN_EMAILS trong Worker, hoặc app_metadata.role */
function adminEmails(env) {
  return String((env && env.ADMIN_EMAILS) || '').split(',')
    .map((s) => s.trim().toLowerCase()).filter(Boolean);
}
function isAdminUser(u, env) {
  if (!u) return false;
  if (u.role === 'admin' || u.admin === true) return true;
  const e = String(u.email || '').trim().toLowerCase();
  return !!e && adminEmails(env).indexOf(e) >= 0;
}
/* Trả { user, err, source }: nguồn `session` (token riêng của Worker) hay
   `supabase` (access JWT Supabase đã xác minh). Community chỉ nhận source=supabase.
   err là LÝ DO token bị từ chối (hết hạn, sai chữ ký, sai issuer, thiếu biến) —
   người dùng không còn bị báo nhầm "phiên hết hạn" khi bệnh là cấu hình Worker. */
async function userFromReq(req, env) {
  const h = req.headers.get('authorization') || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return { user: null, err: '' };
  const tok = m[1];
  const secret = env.SESSION_SECRET || '';
  if (secret) {
    const s = await verifySession(tok, secret);
    if (s) return { user: s, err: '', source: 'session' };
  }
  /* Chưa phải session của Worker. Thử tiếp theo thứ tự ưu tiên: Google trực
     tiếp (khi chủ trang đã rời Supabase) rồi Supabase.
     Vì sao thêm nhánh Google: `CZ_AUTH_PROVIDER = 'google'` đổi được ngay, và
     người đã đăng nhập bằng Google trực tiếp đang giữ `id_token` trong
     `ssochuz-auth-token` — thiếu nhánh này thì mọi endpoint cần đăng nhập
     (bình luận, phiếu, tủ truyện) trả 401 dù người dùng đã đăng nhập. */
  if (env.GOOGLE_CLIENT_ID && algOf(tok) === 'RS256') {
    try {
      const p = await verifyGoogleIdToken(tok, env.GOOGLE_CLIENT_ID);
      return { user: userFromGoogle(p), err: '', source: 'google' };
    } catch (e) { /* rơi xuống Supabase, rồi mới báo lỗi */ }
  }
  /* chưa phải session của Worker → thử luôn access_token Supabase
     (để bình luận chạy được kể cả khi web chưa đổi token kịp) */
  if (supabaseURL(env) || env.SUPABASE_JWT_SECRET || (await supabasePin(env))) {
    try { return { user: userFromSupabase(await verifySupabaseToken(tok, env)), err: '', source: 'supabase' }; }
    catch (e) { return { user: null, err: String((e && e.message) || e), source: '' }; }
  }
  return { user: null, err: 'Worker chưa đặt SUPABASE_URL (hoặc SUPABASE_JWT_SECRET) nên không xác thực được token Supabase' };
}
/* exp gửi kèm để web tự biết khi nào hết phiên (không phải gọi /api/auth/me) */
function publicUser(u, env) {
  let exp = 0;
  try { exp = (u && u.exp) || 0; } catch (e) {}
  return {
    uid: u.uid, email: u.email || '', name: u.name || 'Bạn đọc', picture: u.picture || '', exp,
    provider: u.provider || '', admin: isAdminUser(u, env),
  };
}
function publicComment(c) {
  return {
    id: c.id, uid: c.uid, name: c.name || 'Bạn đọc', picture: c.picture || '', text: c.text,
    stickerId: Object.prototype.hasOwnProperty.call(STICKER_BY_ID, String(c.stickerId || '')) ? String(c.stickerId) : '',
    ch: Number(c.ch) || 0,
    /* chTitle: tên chương đầy đủ lúc gửi — mỏ neo để trang đọc neo lại chương
       khi kho chương đổi thứ tự (xem chú thích ở postComment). */
    chTitle: String(c.chTitle || '').slice(0, 200),
    parentId: c.parentId ? String(c.parentId) : '',
    guest: !!c.guest, createdAt: c.createdAt,
  };
}

async function authGoogle(req, env, cors) {
  const secret = env.SESSION_SECRET || '';
  const cid = env.GOOGLE_CLIENT_ID || '';
  if (!secret) return json({ ok: false, error: 'Worker chưa đặt secret SESSION_SECRET' }, { status: 500, cors });
  if (!cid) return json({ ok: false, error: 'Worker chưa đặt biến GOOGLE_CLIENT_ID' }, { status: 500, cors });
  const body = await req.json().catch(() => ({}));
  const cred = String(body.credential || '');
  if (!cred) return json({ ok: false, error: 'thiếu credential (idToken)' }, { status: 400, cors });
  if (!await rateLimit(env, 'rl:login:' + hash(req.headers.get('cf-connecting-ip') || 'x'), 30, 600)) {
    return json({ ok: false, error: 'thử đăng nhập hơi nhiều, đợi 10 phút nữa' }, { status: 429, cors });
  }
  let payload;
  try { payload = await verifyGoogleIdToken(cred, cid); }
  catch (e) { return json({ ok: false, error: 'xác thực Google thất bại: ' + e.message }, { status: 401, cors }); }
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30;
  const user = { uid: payload.sub, email: payload.email || '', name: payload.name || payload.email || 'Bạn đọc', picture: payload.picture || '', exp, provider: 'google' };
  const token = await signSession(user, secret);
  /* Người vừa đăng nhập Google lần đầu có thể là người còn nằm trong danh sách
     "chưa ánh xạ uid" (đăng nhập email OTP trước đây). Email khớp là điền được
     vào bảng ánh xạ ⇒ bước chuyển dữ liệu bớt phụ thuộc vào việc chủ trang
     phải đi hỏi từng người. Chạy nền, lỗi không được làm hỏng đăng nhập. */
  if (env.CZ_KV) learnUidMapping(env, user).catch(() => {});
  if (env.CZ_KV) await recordUserDir(env, user).catch(() => {});
  return json({ ok: true, token, user: publicUser(user, env), admin: isAdminUser(user, env) }, { cors });
}
/* POST /api/auth/supabase { accessToken } — đổi access_token Supabase lấy session
   token của Worker (HS256). Nếu Worker chưa đặt SESSION_SECRET thì vẫn trả user
   để web dùng thẳng access_token (Worker xác thực được ở mọi endpoint cần Bearer). */
async function authSupabase(req, env, cors) {
  const pinned = await supabasePin(env);
  if (!pinned && !env.SUPABASE_JWT_SECRET) {
    return json({
      ok: false,
      error: 'Worker chưa ghim project Supabase — đặt biến SUPABASE_URL (vd https://abcdef.supabase.co) trên Worker, hoặc /admin → Cài đặt & đồng bộ → Đăng nhập rồi Lưu (không cần deploy lại)',
      hint: 'Workers → Settings → Variables: SUPABASE_URL, và SUPABASE_JWT_SECRET nếu project ký JWT bằng HS256. Xem worker/README.md §7.',
    }, { status: 500, cors });
  }
  const body = await req.json().catch(() => ({}));
  const tok = String(body.accessToken || body.access_token || body.token || '');
  if (!tok) return json({ ok: false, error: 'thiếu accessToken' }, { status: 400, cors });
  if (!await rateLimit(env, 'rl:login:' + hash(req.headers.get('cf-connecting-ip') || 'x'), 60, 600)) {
    return json({ ok: false, error: 'thử đăng nhập hơi nhiều, đợi 10 phút nữa' }, { status: 429, cors });
  }
  let payload;
  try { payload = await verifySupabaseToken(tok, env); }
  catch (e) {
    /* trả kèm SUPABASE_URL đang cấu hình để web/dev đối chiếu ngay với project
       thật (lỗi phổ biến nhất: Worker đặt URL của project Supabase KHÁC) */
    return json({
      ok: false,
      error: 'xác thực Supabase thất bại: ' + e.message,
      supabaseUrl: supabaseURL(env), hs256: !!(env.SUPABASE_JWT_SECRET),
    }, { status: 401, cors });
  }
  const user = userFromSupabase(payload);
  const secret = env.SESSION_SECRET || '';
  if (!secret) {
    return json({ ok: true, token: tok, user: publicUser(user, env), admin: isAdminUser(user, env), session: 'supabase-direct' }, { cors });
  }
  const session = Object.assign({}, user, { exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30 });
  const token = await signSession(session, secret);
  return json({ ok: true, token, user: publicUser(user, env), admin: isAdminUser(user, env), session: 'worker' }, { cors });
}
/* GET /api/auth/config — chỉ trả trạng thái công khai. Không trả email quản trị,
   khoá ký token, ADMIN_KEY, khoá gửi mail hay bất kỳ secret nào. */
async function authConfig(env, cors) {
  const pin = await supabasePin(env);
  return json({
    ok: true,
    supabase: !!pin,
    supabaseUrl: pin,
    supabaseEnv: !!supabaseURL(env),
    supabaseKv: !supabaseURL(env) && !!pin,
    google: !!env.GOOGLE_CLIENT_ID,
    session: !!env.SESSION_SECRET,
    adminConfigured: adminEmails(env).length > 0,
    version: VERSION,
  }, { cors, headers: { 'cache-control': 'no-store' } });
}
async function authMe(req, env, cors) {
  const { user: u, err, source } = await userFromReq(req, env);
  if (!u) return json({ ok: false, error: err ? ('token không hợp lệ: ' + err) : 'chưa đăng nhập' }, { status: 401, cors });
  /* 26/12/2026: phiên sẵn có cũng vào danh bạ bạn đọc (recordUserDir tự giãn
     nhịp ghi >24h) — nhờ vậy admin thấy được cả người KHÔNG đăng nhập lại. */
  if (env.CZ_KV && source === 'session') await recordUserDir(env, u).catch(() => {});
  const aud = Array.isArray(u.aud) ? u.aud : [u.aud];
  const authenticated = source === 'supabase' ? u.role === 'authenticated' && aud.includes('authenticated') : true;
  return json({ ok: true, user: publicUser(u, env), admin: isAdminUser(u, env), authSource: source || '', authenticated }, { cors });
}
/* Khoá cache của danh sách bình luận: giữ `ch` (lọc theo chương) + `limit`
   (số lượng) vì chúng đổi nội dung trả về; bỏ tham số rác; còn tham số lạ thì
   KHÔNG cache (trả '') để không trả nhầm bản của người khác. */
function commentsKeyOf(req) {
  try {
    const u = new URL(req.url);
    const ch = u.searchParams.get('ch');
    const limit = u.searchParams.get('limit');
    let other = 0;
    u.searchParams.forEach((v, k) => {
      if (k === 'ch' || k === 'limit') return;
      if (!isJunkParam(k)) other++;
    });
    if (other) return '';
    const hasCh = ch != null && ch !== '';
    let key = u.origin + u.pathname;
    if (hasCh) key += '?ch=' + encodeURIComponent(ch);
    if (limit) key += (hasCh ? '&' : '?') + 'limit=' + encodeURIComponent(limit);
    return key;
  } catch (e) { return ''; }
}
/* ===== BÌNH LUẬN: BẢN ĐỌC DÙNG CHUNG TRONG RAM (13/12/2026) ================
   Vì sao KHÔNG tách mỗi bình luận thành một khoá `cmt:<slug>:<id>` (phương án
   đã cân nhắc và BỎ):
     · ghi thì đúng là từ 1 lượt/mỗi bình luận xuống 1 lượt/mỗi bình luận —
       không giảm gì, vì ghi danh sách cũng chỉ MỘT lượt;
     · đọc thì tệ hơn hẳn: muốn có danh sách phải LIST theo tiền tố, mà hạn mức
       LIST chỉ 1.000/ngày (hạn mức ĐỌC là 100.000). Mỗi lượt mở trang đọc của
       mỗi bộ sẽ ăn một lượt LIST ⇒ trang đông là hết hạn mức trong buổi sáng.
   Vậy giữ một khoá/bộ và cắt đúng chỗ đau: đường ĐỌC. Trang đọc gọi
   /api/comments vài lần từ nhiều máy trong cùng vài giây; mỗi lần lại đọc cả
   mảng JSON từ KV. Nay giữ bản đọc gần nhất trong RAM isolate (15 giây), còn
   ĐƯỜNG GHI (đăng/xoá) thì LUÔN đọc thẳng KV rồi ghi đè cả mảng — nhờ vậy
   không bao giờ dùng bản cũ để ghi đè mất bình luận của người khác (đây là dữ
   liệu người dùng gõ, mất là mất thật; khác số lượt xem đếm lại được).
   Bản RAM chỉ dùng để ĐỌC, và mọi lần ghi đều thay luôn bản RAM. */
const CMT_READ_TTL_MS = 15000;
/* như STATS_READ_TTL: bài kiểm đếm lượt đọc thì đặt CMT_READ_TTL=0 */
function cmtReadTtl(env) {
  const n = parseInt((env && env.CMT_READ_TTL) || '', 10);
  return Number.isFinite(n) && n >= 0 ? n : CMT_READ_TTL_MS;
}
let _cmtCache = new Map();          /* slug -> { at, arr } */
function cmtCached(env, slug) {
  const h = _cmtCache.get(slug);
  if (h && Date.now() - h.at < cmtReadTtl(env)) return h.arr;
  return null;
}
async function readComments(env, slug, opt) {
  const fresh = opt && opt.fresh;
  if (!fresh) {
    const hit = cmtCached(env, slug);
    if (hit) return hit;
  }
  const arr = (await env.CZ_KV.get('cmt:' + slug, { type: 'json' })) || [];
  _cmtCache.set(slug, { at: Date.now(), arr });
  /* đệm chỉ giữ vài bộ đang đọc — web đông mà quét cả kho thì tốn RAM vô ích */
  if (_cmtCache.size > 40) {
    const oldest = _cmtCache.keys().next().value;
    if (oldest !== slug) _cmtCache.delete(oldest);
  }
  return arr;
}
async function writeComments(env, slug, arr) {
  await env.CZ_KV.put('cmt:' + slug, JSON.stringify(arr));
  _cmtCache.set(slug, { at: Date.now(), arr });
}
/* 24/12/2026 — bình luận của Hội viên: tra member_badge:<profileId> trong KV
   (mỗi tác giả một lượt đọc, tối đa 50 tác giả/trang), chỉ gắn vip:true khi
   còn hạn và không tự ẩn huy hiệu (show:false — xem gương cờ ở /api/member-space).
   Đáp ứng được đệm ở biên 45 giây nên chi phí KV không đáng kể. */
async function tagVipComments(env, comments) {
  if (!env.CZ_KV || !comments.length) return comments;
  const ids = [...new Set(comments.map((c) => String(c.profileId || '')).filter(Boolean))].slice(0, 50);
  const map = {};
  await Promise.all(ids.map(async (id) => {
    try {
      const b = JSON.parse(await env.CZ_KV.get('member_badge:' + id) || 'null');
      map[id] = !!(b && b.active && Number(b.until) > Date.now() && b.show !== false);
    } catch { map[id] = false; }
  }));
  comments.forEach((c) => { if (map[String(c.profileId || '')]) c.vip = true; });
  return comments;
}

async function getComments(slug, req, env, cors) {
  if (!env.CZ_KV) return noKV(cors);
  /* Bình luận đi theo chính sách của CHƯƠNG (F-003): riêng tư/bản nháp → 404;
     truyện khóa mật mã → cần token hợp lệ (?token= — commentsKeyOf trả '' nên
     bản có token không bao giờ bị lưu chung). Quản trị bỏ qua. */
  if (!authed(req, env)) {
    const entryC = await readRegistryEntry(env, slug);
    if (entryC && !isPubliclyListed(entryC)) {
      return json({ ok: false, error: 'Không tìm thấy.' }, { status: 404, cors, headers: { 'cache-control': 'private, no-store' } });
    }
    if (entryC && entryC.lock) {
      const gotC = await readBookChecked(env, slug).catch(() => ({ book: null }));
      const recC = gotC.book && gotC.book.lock;
      let tokC = null;
      try { tokC = new URL(req.url).searchParams.get('token'); } catch (e) { tokC = null; }
      const expC = await verifyLockToken(env, slug, tokC, String((recC && recC.set) || ''));
      if (!expC) {
        return json({ ok: false, locked: true, error: 'Truyện đang khóa mật mã.' }, { status: 403, cors, headers: { 'cache-control': 'private, no-store' } });
      }
    }
  }
  let limit = 200, ch = null;
  /* 1.29.0 — có DO thì danh sách bình luận là một câu SQL, không còn đọc–sửa
     cả mảng JSON trong KV. Phần quyền/lock ở trên vẫn chạy y như cũ (chính
     sách của chương không đổi). */
  const hubC = soLieuHub(env);
  if (hubC) {
    let qs = 'slug=' + encodeURIComponent(slug);
    try {
      const q0 = new URL(req.url).searchParams;
      const lim0 = Math.max(1, Math.min(parseInt(q0.get('limit') || '200', 10) || 200, 500));
      qs += '&limit=' + lim0;
      if (q0.get('ch') != null && q0.get('ch') !== '') qs += '&ch=' + encodeURIComponent(q0.get('ch'));
    } catch (e) { /* URL lạ: dùng mặc định */ }
    const outC = await hubJson(hubC, '/comments?' + qs);
    if (outC && outC.ok && Array.isArray(outC.comments)) {
      const comments = await Promise.all(outC.comments.map(async c => ({
        ...publicComment(c), profileId: !c.guest && c.uid ? await profileId(c.uid) : '',
      })));
      await tagVipComments(env, comments);
      return json({
        ok: true, comments, count: outC.count, shown: comments.length, slug,
        ch: outC.ch, byChapter: outC.byChapter || {},
      }, { cors, headers: { 'cache-control': 'public, max-age=0, s-maxage=' + EDGE_TTL.comments } });
    }
  }
  const arr = await readComments(env, slug);
  try {
    const q = new URL(req.url).searchParams;
    /* limit âm từng lọt xuống slice(0, -1) ⇒ trả nhiều hơn số khách xin;
       kẹp dưới = 1 để "limit=-1" chỉ trả 1 bình luận như ý nghĩa tối thiểu. */
    limit = Math.max(1, Math.min(parseInt(q.get('limit') || '200', 10) || 200, 500));
    if (q.get('ch') != null && q.get('ch') !== '') ch = parseInt(q.get('ch'), 10) || 0;
  } catch (e) {}
  /* ch = số chương: chỉ trả bình luận của chương đó (0 = bình luận chung của bộ) */
  const pool = ch == null ? arr : arr.filter((c) => (Number(c.ch) || 0) === ch);
  const comments = await Promise.all(pool.slice(0, limit).map(async c => ({ ...publicComment(c), profileId: !c.guest && c.uid ? await profileId(c.uid) : '' })));
  await tagVipComments(env, comments);
  const byChap = {};
  arr.forEach((c) => { const k = String(Number(c.ch) || 0); byChap[k] = (byChap[k] || 0) + 1; });
  /* max-age=0 để trình duyệt luôn hỏi lại (trúng bản lưu 15 giây ở biên) —
     người vừa đăng bình luận không bị dính bản cũ trong tab của mình. */
  return json({ ok: true, comments, count: arr.length, shown: comments.length, slug, ch: ch, byChapter: byChap },
    { cors, headers: { 'cache-control': 'public, max-age=0, s-maxage=' + EDGE_TTL.comments } });
}
async function postComment(slug, req, env, cors) {
  const authHeader = req.headers.get('authorization') || '';
  const hasAuth = /^Bearer\s+/i.test(authHeader);
  const { user: u, err: authErr } = await userFromReq(req, env);
  /* Nếu gửi kèm Bearer nhưng Worker không xác thực được (token hết hạn, hoặc Worker chưa có
     SUPABASE_URL/SESSION_SECRET) thì TRẢ 401 chứ không âm thầm biến thành khách. */
  if (hasAuth && !u) {
    return json({
      ok: false,
      error: 'Không xác thực được phiên đăng nhập' + (authErr ? ' — ' + authErr : ' — hãy đăng nhập lại') + '.',
      hint: 'Nếu bạn là chủ trang, kiểm tra biến SUPABASE_URL (đúng project) và SESSION_SECRET trên Worker.',
    }, { status: 401, cors });
  }
  const body = await req.json().catch(() => ({}));
  const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
  const stickerId = String(body.stickerId || '').trim();
  if (stickerId && !Object.prototype.hasOwnProperty.call(STICKER_BY_ID, stickerId)) {
    return json({ ok: false, error: 'Sticker không nằm trong danh sách cho phép.' }, { status: 400, cors });
  }
  if (text.length < 1 && !stickerId) return json({ ok: false, error: 'Bình luận cần có chữ hoặc một sticker Sso.' }, { status: 400, cors });
  if (!env.CZ_KV) return noKV(cors);
  /* Khách chưa đăng nhập vẫn bình luận được — gắn với mã máy ẩn danh. */
  const vid = String(body.vid || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  if (!u && !vid) {
    return json({ ok: false, error: 'không nhận được mã máy — tải lại trang rồi thử lại' }, { status: 400, cors });
  }
  const uid = u ? u.uid : 'g:' + hash(vid);
  let name = u
    ? (String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 40) || u.name || 'Bạn đọc')
    : (String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Bạn đọc');
  /* Ảnh đại diện: chỉ nhận http/https (bỏ data:, javascript:…), tối đa 300 ký tự */
  var rawPic = String(body.picture || '').trim().slice(0, 2000);
  if (!/^https?:\/\//i.test(rawPic)) rawPic = '';
  var sessPic = String((u && u.picture) || '').trim();
  if (!/^https?:\/\//i.test(sessPic)) sessPic = '';
  let picture = u ? (rawPic || sessPic || '') : '';
  if (u && env.MEMBER_SPACES) {
    const id = await profileId(u.uid);
    const response = await env.MEMBER_SPACES.get(env.MEMBER_SPACES.idFromName(id)).fetch(new Request('https://members.internal/public'));
    if (response.ok) { const member = await response.json(); name = member.profile.name; picture = member.profile.avatar; }
  }
  const ch = Math.max(0, Math.min(99999, parseInt(body.ch, 10) || 0));
  /* chTitle: tên chương đầy đủ tại thời điểm gửi — MỎ NEO chống “bình luận lẫn
     vào chương khác”. `ch` là vị trí trong danh sách chương ĐANG HIỆN mà danh
     sách này đổi được (chương hẹn giờ lên sóng giữa danh sách, admin xoá/đảo/
     chèn chương) nên vị trí dịch chuyển và bình luận cũ dính sang chương bên
     cạnh. Khi hiển thị, trang đọc ưu tiên tìm chương đúng tên chTitle; không
     thấy (chương đã xoá/đổi tên) thì chỉ hiện ở “Tất cả”. Chuỗi thuần văn bản,
     cắt 200 ký tự, gộp khoảng trắng — không nhận HTML. */
  const chTitle = String(body.chTitle || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  /* parentId là id của bình luận mà người đọc đang trả lời. Chỉ nhận id trong
     cùng bộ; ch của reply được giữ theo bình luận cha để bộ lọc chương không
     làm rơi mất câu trả lời. Cho phép trả lời reply tiếp (thread nhiều tầng). */
  const parentId = String(body.parentId || body.replyTo || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
  /* đọc THẲNG KV (bỏ bản đệm): phải thấy bình luận mới nhất của mọi isolate
     trước khi ghi đè cả mảng, nếu không sẽ nuốt mất câu vừa đăng ở máy khác. */
  /* 1.29.0 — CÓ DO THÌ BÌNH LUẬN LÀ MỘT DÒNG INSERT.
     Vì sao đây là chỗ đáng chuyển nhất: bản KV phải ĐỌC cả mảng rồi GHI đè cả
     mảng cho mỗi câu (bench 1.28.4: 20 câu = 20 lượt ghi + 129 lượt đọc, phần
     lớn là đọc bộ đếm chống spam). Nay 1 câu = 1 dòng `comment` + 2 dòng `rl`.
     Hai người gửi cùng một giây cũng không còn làm mất câu của nhau (KV là
     đọc–sửa–ghi cả mảng, hai isolate chen nhau là mất). */
  const hubCmt = soLieuHub(env);
  if (hubCmt) {
    const perChapD = u ? 3 : 2, perAllD = u ? 12 : 6;
    const ok1 = await hubRateLimit(hubCmt, 'rl:cmt:' + hash(uid) + ':' + slug + ':' + ch, perChapD, 600);
    const ok2 = await hubRateLimit(hubCmt, 'rl:cmt-all:' + Math.floor(Date.now() / 600000), Math.max(2, perAllD) * 4, 600);
    if (ok1 === false || ok2 === false) {
      return json({ ok: false, error: 'bạn bình luận hơi nhanh — 10 phút nữa hãy gửi tiếp' }, { status: 429, cors });
    }
    const draft = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      uid, name, picture, text, stickerId, ch, chTitle, parentId, guest: !u,
      createdAt: new Date().toISOString(),
    };
    const outCmt = await hubJson(hubCmt, '/cmt', { method: 'POST', body: { slug, c: draft } });
    if (outCmt && outCmt.ok) {
      const saved = outCmt.comment || draft;
      const echoed = { ...publicComment(saved), profileId: u ? await profileId(u.uid) : '' };
      await tagVipComments(env, [echoed]);
      return json({
        ok: true, comment: echoed,
        count: outCmt.count, guest: !u, reply: !!saved.parentId,
      }, { cors });
    }
    if (outCmt && outCmt.gone) {
      return json({ ok: false, error: outCmt.error }, { status: 400, cors });
    }
    /* DO lỗi ⇒ rơi xuống đường KV bên dưới, không làm mất câu người ta gõ */
  }
  const arr = await readComments(env, slug, { fresh: true });
  let parent = null;
  if (parentId) {
    parent = arr.find((c) => String(c.id) === parentId);
    if (!parent) return json({ ok: false, error: 'bình luận gốc không còn tồn tại — tải lại trang rồi thử lại' }, { status: 400, cors });
  }
  const finalCh = parent ? (Number(parent.ch) || 0) : ch;
  /* trả lời dính CẢ chương lẫn mỏ neo của bình luận cha: mở “Tất cả” rồi trả lời
     một câu của chương khác thì câu trả lời vẫn nằm dưới đúng chương đó. */
  const finalChTitle = parent ? String(parent.chTitle || '') : chTitle;
  /* hai lớp chặn spam: theo mỗi chương và toàn trang. Reply dùng cùng giới hạn.
     13/12/2026 — LỚP TOÀN TRANG DÙNG KHUNG 10 PHÚT, KHÔNG DÙNG TỪNG NGƯỜI:
     `rl:cmt:<hash(uid)>` cũ khiến mỗi người bình luận tốn 2 khoá ⇒ 2 lượt đọc
     + 2 lượt ghi cho MỖI câu (bench: 20 câu = 20 ghi / 129 đọc, phần lớn là
     đọc khoá rate limit). Nay lớp toàn trang dùng chung MỘT khoá cho khung 10
     phút (`rl:cmt-all:<slot>`), trần tổng = 40 câu/khung — lưu lượng thật của
     trang không bao giờ chạm trần, một máy bơm thì vẫn bị chặn, còn một người
     bình luận nhiều thì lớp theo chương (khoá riêng từng người) vẫn giữ đúng
     hạn mức 3 câu/10 phút/chương. */
  const perChap = u ? 3 : 2, perAll = u ? 12 : 6;
  /* persistAt = 2: câu ĐẦU TIÊN của một người trong khung chỉ nằm trong RAM
     (bộ đếm vẫn chạy đúng), từ câu thứ hai mới chốt xuống KV để isolate khác
     cũng thấy. Nhờ vậy người bình luận bình thường (1 câu) không tốn lượt ghi
     nào, còn kẻ spam thì vẫn bị khoá sau 2 câu. */
  if (!await rateLimit(env, 'rl:cmt:' + hash(uid) + ':' + slug + ':' + finalCh, perChap, 600, 2) ||
      !await rateLimit(env, 'rl:cmt-all:' + Math.floor(Date.now() / 600000), Math.max(2, perAll) * 4, 600, 2)) {
    return json({ ok: false, error: 'bạn bình luận hơi nhanh — 10 phút nữa hãy gửi tiếp' }, { status: 429, cors });
  }
  const c = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    uid, name, picture, text, stickerId, ch: finalCh, chTitle: finalChTitle, parentId: parent ? String(parent.id) : '', guest: !u,
    createdAt: new Date().toISOString(),
  };
  arr.unshift(c);
  if (arr.length > 500) arr.length = 500;
  await writeComments(env, slug, arr);
  const echoed = { ...publicComment(c), profileId: u ? await profileId(u.uid) : '' };
  await tagVipComments(env, [echoed]);
  return json({ ok: true, comment: echoed, count: arr.length, guest: !u, reply: !!parent }, { cors });
}
async function deleteComment(slug, id, req, env, cors) {
  const byKey = authed(req, env);            /* quản trị (ADMIN_KEY) xoá được mọi bình luận */
  const u = (await userFromReq(req, env)).user;
  const mod = byKey || isAdminUser(u, env);
  if (!u && !byKey) return json({ ok: false, error: 'cần đăng nhập' }, { status: 401, cors });
  if (!env.CZ_KV) return noKV(cors);
  const hubDel = soLieuHub(env);
  if (hubDel) {
    /* Luật xoá (chỉ của mình / quản trị xoá được mọi câu, xoá cả cây trả lời)
       vẫn nằm Ở ĐÂY — DO chỉ nhận danh sách id cuối cùng. Nhờ vậy luật chỉ có
       một chỗ, và bài kiểm hiện tại vẫn kiểm đúng nó. */
    const listOut = await hubJson(hubDel, '/comments?slug=' + encodeURIComponent(slug) + '&limit=500');
    if (listOut && listOut.ok && Array.isArray(listOut.comments)) {
      const arrD = listOut.comments;
      const idxD = arrD.findIndex((c) => String(c.id) === String(id));
      if (idxD < 0) return json({ ok: false, error: 'không thấy bình luận' }, { status: 404, cors });
      if (!mod && arrD[idxD].uid !== (u && u.uid)) {
        return json({ ok: false, error: 'chỉ xoá được bình luận của chính bạn' }, { status: 403, cors });
      }
      const removedD = new Set([String(id)]);
      let changedD = true;
      while (changedD) {
        changedD = false;
        arrD.forEach((c) => {
          if (c.parentId && removedD.has(String(c.parentId)) && !removedD.has(String(c.id))) {
            removedD.add(String(c.id)); changedD = true;
          }
        });
      }
      const outDel = await hubJson(hubDel, '/cmt-del', { method: 'POST', body: { slug, ids: [...removedD] } });
      if (outDel && outDel.ok) {
        if (mod) await logAct(env, 'kiểm duyệt: xoá bình luận ' + id + ' của bộ ' + slug, req, { kind: 'binh-luan', target: slug });
        return json({ ok: true, deleted: id, deletedCount: removedD.size, count: outDel.count, moderated: !!mod }, { cors });
      }
    }
  }
  const arr = await readComments(env, slug, { fresh: true });
  const idx = arr.findIndex((c) => c.id === id);
  if (idx < 0) return json({ ok: false, error: 'không thấy bình luận' }, { status: 404, cors });
  if (!mod && arr[idx].uid !== (u && u.uid)) {
    return json({ ok: false, error: 'chỉ xoá được bình luận của chính bạn' }, { status: 403, cors });
  }
  const removed = new Set([id]);
  /* Xoá luôn các câu trả lời nằm dưới bình luận gốc; nếu có thread nhiều tầng,
     dọn tiếp tới khi không còn reply mồ côi. */
  let changed = true;
  while (changed) {
    changed = false;
    arr.forEach((c) => {
      if (c.parentId && removed.has(String(c.parentId)) && !removed.has(String(c.id))) {
        removed.add(String(c.id)); changed = true;
      }
    });
  }
  const kept = arr.filter((c) => !removed.has(String(c.id)));
  await writeComments(env, slug, kept);
  if (mod) await logAct(env, 'kiểm duyệt: xoá bình luận ' + id + ' của bộ ' + slug, req, { kind: 'binh-luan', target: slug });
  return json({ ok: true, deleted: id, deletedCount: arr.length - kept.length, count: kept.length, moderated: !!mod }, { cors });
}

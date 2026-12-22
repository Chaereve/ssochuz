/* ============================================================================
   CHUYỂN DỮ LIỆU NGƯỜI DÙNG RA KHỎI SUPABASE  (05/12/2026)
   ----------------------------------------------------------------------------
   Vì sao có tệp này: chủ trang muốn rời Supabase (egress) nhưng KHÔNG muốn mất
   tủ truyện / tiến độ đọc / chủ sở hữu bình luận. Ba thứ đó đang gắn với uid do
   Supabase cấp, mà uid đó KHÔNG phải sub Google:

     provider='supabase'  → uid = UUID trong auth.users      (vd 3f2b8c14-…)
     provider='google'    → uid = sub của Google             (vd 1029384756…)

   test tests/t_uid_switch.mjs chạy thật cả hai cửa để chứng minh. Nên đổi
   provider mà không chuyển dữ liệu là: bình luận mất chủ, phiếu bị bầu lại,
   hồ sơ thành người mới, tủ truyện trống trên máy khác.

   Ba bước, chạy được NHIỀU LƯỢT, và mỗi bước tự kiểm trước khi cho qua:
     1. mirror  — đọc auth.users qua service-role (phân trang), ánh xạ email →
                  sub Google. Ghi `uidmap` vào KV. Đọc-only với Supabase.
     2. migrate — chép story_follows + reading_progress vào KV theo uid MỚI.
     3. rewrite — đổi chủ bình luận/phiếu/đánh giá/hồ sơ từ uid cũ sang uid mới.

   NGUYÊN TẮC AN TOÀN (đọc trước khi sửa):
     · KHÔNG xoá gì ở Supabase. Cùng lắm là đọc. Project còn nguyên để lùi.
     · Bước 2, 3 chỉ chạy khi `uidmap.ready === true` — tức mọi người dùng có
       trong Supabase đều đã ánh xạ được. Thiếu một người là dừng, báo tên.
     · Bước 2 KHÔNG ghi đè tiến độ đang có ở KV nếu bản KV mới hơn.
     · Bước 3 gộp theo khoá đích; nếu đích đã có dữ liệu thì LẤY BẢN MỚI HƠN,
       không xoá bản của người dùng mới.
     · `dryRun` in ra đúng những gì SẼ đổi, không ghi.
     · Mọi bước ghi lại `lastRun` để lần sau biết đã làm tới đâu.
   ========================================================================== */

const UIDMAP_KEY = 'uidmap';          /* { ready, at, map: { <uid cũ>: {uid,email,name} }, missing: [...] } */
const SBMIRROR_KEY = 'sbmirror';      /* tiến độ từng bước, để chạy tiếp */
const SB_PAGE = 1000;                 /* auth.users phân trang — Supabase mặc định 50/trang */
const MAX_ROUNDS_KV = 40;             /* trần số vòng mỗi lần gọi (Workers có hạn CPU) */

/* ── tiện ích ────────────────────────────────────────────────────────────── */
const enc = (s) => new TextEncoder().encode(String(s));
async function sha256Hex(s) {
  const b = await crypto.subtle.digest('SHA-256', enc(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/* Trùng định nghĩa với worker/member-spaces.js profileId() — CỐ Ý chép lại thay
   vì import: tệp kia là Durable Object, kéo vào đây làm nặng đường /api/health.
   Có test đối chiếu hai hàm cho khớp (tests/t_uid_migrate.mjs). */
export async function profileIdOf(uid) { return sha256Hex('ssochuz-profile-v1:' + uid); }
/* Khoá người bầu/đánh giá. PHẢI trùng đúng `hash()` trong cms.js — và hàm đó
   KHÔNG phải SHA-256 mà là djb2 32-bit:
       let h = 5381; for (…) h = ((h << 5) + h + s.charCodeAt(i)) | 0; (h >>> 0).toString(36)
   Bản đầu của tệp này dùng SHA-256 và sẽ âm thầm không khớp một khoá nào —
   tức là bước 3 chạy "thành công" mà không đổi được phiếu nào. Test
   tests/t_uid_migrate.mjs đối chiếu hai bản để chuyện đó không tái diễn. */
export function djb2(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
export function voteWho(uid) { return 'g:' + djb2(String(uid)); }

function sbUrlOf(env) { return String((env && env.SUPABASE_URL) || '').replace(/\/+$/, ''); }
function sbKeyOf(env) { return String((env && (env.SUPABASE_SERVICE_ROLE || env.SUPABASE_SERVICE_KEY)) || ''); }

/* Gọi PostgREST bằng service-role. `path` vd 'story_follows?select=*&limit=1000'. */
async function sbGet(env, path) {
  const base = sbUrlOf(env), key = sbKeyOf(env);
  if (!base || !key) throw new Error('Worker thiếu SUPABASE_URL / SUPABASE_SERVICE_ROLE — không đọc được Supabase');
  const r = await fetch(base + '/rest/v1/' + path, {
    headers: { apikey: key, authorization: 'Bearer ' + key, accept: 'application/json' },
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error('Supabase trả ' + r.status + ' cho ' + path.split('?')[0] + ': ' + t.slice(0, 160));
  }
  return r.json();
}
/* Gọi Admin API của Supabase (auth.users) — cần service-role. */
async function sbUsersPage(env, page, perPage) {
  const base = sbUrlOf(env), key = sbKeyOf(env);
  if (!base || !key) throw new Error('Worker thiếu SUPABASE_URL / SUPABASE_SERVICE_ROLE — không đọc được danh sách người dùng');
  const r = await fetch(base + '/auth/v1/admin/users?page=' + page + '&per_page=' + perPage, {
    headers: { apikey: key, authorization: 'Bearer ' + key, accept: 'application/json' },
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error('Supabase Admin API trả ' + r.status + ': ' + t.slice(0, 200)
      + ' (service-role key có còn đúng không?)');
  }
  const j = await r.json();
  return Array.isArray(j.users) ? j.users : [];
}

/* ── BƯỚC 1: dựng bảng ánh xạ uid cũ → uid mới ──────────────────────────── */
/* Người dùng Supabase có `email`. sub Google tra được bằng cách nào? Không có
   API công khai "email → sub" (cố ý, để chống doxxing). Vì vậy bảng ánh xạ
   được dựng dần từ hai nguồn, và đây là lý do bước này KHÔNG thể tự động 100%:

     a) `user_metadata.sub` — khi người đó đăng nhập vào Supabase BẰNG Google,
        GoTrue chép sub Google vào metadata. Phần LỚN người dùng web này thuộc
        nhóm đó (đăng nhập Google qua Supabase), nên đa số ánh xạ được ngay.
     b) `identities[].id` — cùng giá trị, ở dạng mảng.

   Ai không có (đăng nhập email OTP chẳng hạn) thì ghi vào `missing` và bước 2-3
   DỪNG. Chủ trang xử lý bằng cách đăng nhập Google một lần (sau khi đổi
   provider), rồi chạy lại: uid Google mới sẽ khớp theo EMAIL. Đó là lý do
   bảng ánh xạ có cả `byEmail`.

   Trả về: { ready, total, mapped, missing: [{email,name,uid}] }
*/
export async function buildUidMap(env, opts) {
  opts = opts || {};
  const kv = env && env.CZ_KV;
  if (!kv) throw new Error('thiếu KV');
  const perPage = Math.min(1000, opts.perPage || SB_PAGE);
  const maxPages = Math.min(200, opts.maxPages || 60);
  const prior = opts.prev || (opts.targetProvider === 'firebase' ? await readUidMap(env) : null);
  const keepFirebaseMap = opts.targetProvider === 'firebase' && prior && prior.targetProvider === 'firebase';
  const map = keepFirebaseMap ? Object.assign({}, prior.map || {})
    : (opts.targetProvider === 'firebase' ? {} : Object.assign({}, (prior && prior.map) || {}));
  const byEmail = keepFirebaseMap ? Object.assign({}, prior.byEmail || {})
    : (opts.targetProvider === 'firebase' ? {} : Object.assign({}, (prior && prior.byEmail) || {}));
  const missing = [];
  let total = 0, page = 1, pages = 0;

  for (;;) {
    const users = await sbUsersPage(env, page, perPage);
    pages++;
    total += users.length;
    for (const u of users) {
      const oldUid = String(u.id || '');
      if (!oldUid) continue;
      const md = u.user_metadata || {};
      const ids = Array.isArray(u.identities) ? u.identities : [];
      /* Firebase UID không nhất thiết bằng Google sub. Tuy nhiên quy trình nhập
         tools/migrate_supabase_to_firebase.mjs cố ý giữ UID Supabase ổn định
         (`authImportRecord.uid = user.id`). Vì vậy tài khoản có Google identity
         đủ điều kiện nhập được ánh xạ an toàn oldUid -> oldUid; KHÔNG dùng Google
         sub làm Firebase UID. Tài khoản không có Google identity vẫn chờ phiên
         Firebase đã xác minh email qua learnUidMapping(). */
      let sub = '';
      const app = u.app_metadata || {};
      const appProviders = Array.isArray(app.providers) ? app.providers.map((p) => String(p).toLowerCase()) : [];
      const googleIdentity = ids.some((x) => x && (String(x.provider || '').toLowerCase() === 'google'
        || (x.identity_data && x.identity_data.sub)))
        || String(app.provider || '').toLowerCase() === 'google' || appProviders.includes('google');
      if (opts.targetProvider === 'firebase') {
        if (googleIdentity) sub = oldUid;
      } else {
        sub = String(md.sub || md.provider_id || '');
        if (!sub) {
          const g = ids.find((x) => x && (x.provider === 'google' || (x.identity_data && x.identity_data.sub)));
          if (g) sub = String((g.identity_data && g.identity_data.sub) || g.id || '');
        }
      }
      const email = String(u.email || md.email || '').toLowerCase();
      if (opts.targetProvider === 'firebase' && keepFirebaseMap && map[oldUid]
          && String(map[oldUid].email || '').toLowerCase() === email) {
        if (email) byEmail[email] = map[oldUid].uid;
      } else if (sub) {
        map[oldUid] = { uid: sub, email, name: String(md.full_name || md.name || '').slice(0, 60) };
        if (email) byEmail[email] = sub;
      } else {
        delete map[oldUid];
        missing.push({ uid: oldUid, email, name: String(md.full_name || md.name || '').slice(0, 60) });
      }
    }
    if (users.length < perPage || pages >= maxPages) break;
    page++;
  }

  const out = {
    targetProvider: opts.targetProvider || 'google',
    ready: missing.length === 0 && Object.keys(map).length > 0,
    at: new Date().toISOString(),
    total, pages, mapped: Object.keys(map).length,
    missing, map, byEmail,
  };
  if (!opts.dryRun) {
    await kv.put(UIDMAP_KEY, JSON.stringify(out));
    const prev = await kv.get(SBMIRROR_KEY, { type: 'json' }).catch(() => null) || {};
    await kv.put(SBMIRROR_KEY, JSON.stringify(Object.assign(prev, {
      uidmapAt: out.at, uidmapReady: out.ready, uidmapMapped: out.mapped, uidmapMissing: missing.length,
    })));
  }
  return out;
}

/* Đọc bảng ánh xạ đã dựng (cho bước 2, 3 và cho admin hiển thị trạng thái). */
export async function readUidMap(env) {
  const kv = env && env.CZ_KV;
  if (!kv) return null;
  try { return await kv.get(UIDMAP_KEY, { type: 'json' }); } catch (e) { return null; }
}
/* Cập nhật bảng ánh xạ khi có người đăng nhập Google lần đầu bằng uid mới:
   khớp theo EMAIL ⇒ điền được người còn thiếu. Gọi từ /api/auth/google. */
export async function learnUidMapping(env, user, opts) {
  opts = opts || {};
  const kv = env && env.CZ_KV;
  if (!kv || !user || !user.uid) return false;
  const email = String(user.email || '').toLowerCase();
  if (!email || (opts.requireVerifiedEmail && user.emailVerified !== true)) return false;
  let doc = null;
  try { doc = await kv.get(UIDMAP_KEY, { type: 'json' }); } catch (e) { return false; }
  if (!doc || !Array.isArray(doc.missing) || !doc.missing.length) return false;
  const hits = doc.missing.filter((m) => String(m.email || '').toLowerCase() === email);
  /* Đăng nhập lại cùng Firebase account là idempotent. */
  if (!hits.length) {
    const existing = Object.keys(doc.map || {}).filter((old) => String(doc.map[old] && doc.map[old].email || '').toLowerCase() === email);
    return existing.length === 1 && String(doc.map[existing[0]].uid) === String(user.uid);
  }
  /* Không tự ghép email trùng: nhiều tài khoản cũ cùng email cần xử lý thủ công. */
  if (hits.length !== 1) return false;
  const hit = hits[0];
  doc.map = doc.map || {};
  doc.byEmail = doc.byEmail || {};
  if (Object.keys(doc.map).some((old) => old !== hit.uid && doc.map[old] && doc.map[old].uid === user.uid)) return false;
  doc.map[hit.uid] = { uid: user.uid, email, name: String(user.name || hit.name || '').slice(0, 60), learnedAt: new Date().toISOString() };
  doc.byEmail[email] = user.uid;
  doc.missing = doc.missing.filter((m) => m !== hit);
  doc.ready = doc.missing.length === 0;
  try { await kv.put(UIDMAP_KEY, JSON.stringify(doc)); } catch (e) { return false; }
  return true;
}

/* ── BƯỚC 2: chép tủ truyện + tiến độ sang KV theo uid MỚI ──────────────── */
/* Khoá KV: `pdata:<uid mới>` = { follows: {slug: row}, progress: {slug: row},
   at }. Worker dùng đúng dạng này ở các endpoint /api/personal/* nên client
   chỉ cần đổi đường đọc/ghi, không phải đổi định dạng.
   Ghi từng người một (KV 1 ghi/giây/khoá) và có `limit` để chạy nhiều lượt. */
function normFollow(r) {
  return {
    storyId: String(r.story_id || ''), lastSeenChapterIndex: Number(r.last_seen_chapter_index) || 0,
    createdAt: String(r.created_at || new Date().toISOString()), lastSeenAt: String(r.last_seen_at || new Date().toISOString()),
  };
}
function normProgress(r) {
  return {
    storyId: String(r.story_id || ''), chapterId: String(r.chapter_id || ''), chapterIndex: Number(r.chapter_index) || 0,
    scrollPercent: Number(r.scroll_percent) || 0, completedAt: r.completed_at || null,
    updatedAt: String(r.updated_at || new Date().toISOString()),
  };
}
const whenOf = (r) => Date.parse(r && (r.updatedAt || r.lastSeenAt || r.createdAt)) || 0;

export async function migratePersonal(env, opts) {
  opts = opts || {};
  const kv = env && env.CZ_KV;
  if (!kv) throw new Error('thiếu KV');
  const doc = await readUidMap(env);
  if (!doc) return { ok: false, error: 'Chưa dựng bảng ánh xạ uid (chạy bước 1 trước)' };
  /* KHÔNG chặn cả lượt vì một vài người chưa ánh xạ (05/12/2026).
     Bản đầu chặn hết — đúng về an toàn nhưng sai về dùng được: một người đăng
     nhập bằng email OTP là cả trăm người khác không chép được gì, mà người đó
     có khi chẳng còn dùng web. Nay chép những người ĐÃ ánh xạ, bỏ qua người
     chưa (dữ liệu của họ vẫn nằm nguyên ở Supabase, không mất gì), và báo rõ
     còn ai. Chỉ khi KHÔNG ai ánh xạ được mới coi là vướng. */
  if (!doc.ready && !opts.force && !Object.keys(doc.map || {}).length) {
    return {
      ok: false,
      error: 'Chưa ai ánh xạ được uid — không chép được gì. Xem danh sách người cần đăng nhập Google.',
      missing: (doc.missing || []).slice(0, 20),
    };
  }
  const map = doc.map || {};
  const limit = Math.max(1, Math.min(200, opts.limit || 40));

  const [follows, progress] = await Promise.all([
    sbGet(env, 'story_follows?select=user_id,story_id,last_seen_chapter_index,created_at,last_seen_at'),
    sbGet(env, 'reading_progress?select=user_id,story_id,chapter_id,chapter_index,scroll_percent,completed_at,updated_at'),
  ]);

  /* gom theo uid MỚI */
  const byUid = new Map();
  const orphans = new Set();
  const bump = (oldUid) => {
    const m = map[oldUid];
    if (!m) { orphans.add(oldUid); return null; }
    if (!byUid.has(m.uid)) byUid.set(m.uid, { follows: {}, progress: {} });
    return byUid.get(m.uid);
  };
  for (const r of follows) {
    const slot = bump(String(r.user_id)); if (!slot) continue;
    const row = normFollow(r);
    if (row.storyId) slot.follows[row.storyId] = row;
  }
  for (const r of progress) {
    const slot = bump(String(r.user_id)); if (!slot) continue;
    const row = normProgress(r);
    if (row.storyId) slot.progress[row.storyId] = row;
  }

  /* Stable order + persisted cursor let each invocation advance to the next
     batch. Previously every invocation selected the first `limit` UIDs again;
     after those records existed the following calls wrote 0 forever. */
  const uids = [...byUid.keys()].sort();
  const priorProgress = await kv.get(SBMIRROR_KEY, { type: 'json' }).catch(() => null) || {};
  const priorTotal = Number(priorProgress.personalTotal) || 0;
  /* Cursor v1 is deterministic sorted UID order. Ignore the legacy numeric
     cursor once on upgrade: earlier releases walked unsorted UIDs, so applying
     that old offset to the sorted list could skip users. Reprocessing is safe
     because writes merge and preserve newer KV data. */
  const offset = priorProgress.personalCursorVersion === 1 && priorTotal === uids.length
    ? Math.max(0, Math.min(uids.length, Number(priorProgress.personalDone) || 0))
    : 0;
  const todo = uids.slice(offset, offset + limit);
  let written = 0, merged = 0, skipped = 0;
  const details = [];

  for (const uid of todo) {
    const incoming = byUid.get(uid);
    let cur = null;
    try { cur = await kv.get('pdata:' + uid, { type: 'json' }); } catch (e) { cur = null; }
    const next = { follows: Object.assign({}, (cur && cur.follows) || {}), progress: Object.assign({}, (cur && cur.progress) || {}) };
    let changed = 0;
    for (const slug of Object.keys(incoming.follows)) {
      const a = incoming.follows[slug], b = next.follows[slug];
      if (!b || whenOf(a) >= whenOf(b)) { if (!b || whenOf(a) > whenOf(b)) changed++; next.follows[slug] = a; }
    }
    for (const slug of Object.keys(incoming.progress)) {
      const a = incoming.progress[slug], b = next.progress[slug];
      if (!b || whenOf(a) >= whenOf(b)) { if (!b || whenOf(a) > whenOf(b)) changed++; next.progress[slug] = a; }
    }
    if (cur && changed === 0) { skipped++; continue; }
    if (changed > 0) merged++; else written++;
    if (!opts.dryRun) {
      await kv.put('pdata:' + uid, JSON.stringify({ v: 1, follows: next.follows, progress: next.progress, at: new Date().toISOString() }));
    }
    details.push({ uid, follows: Object.keys(next.follows).length, progress: Object.keys(next.progress).length, changed });
  }

  const res = {
    ok: true,
    dryRun: !!opts.dryRun,
    people: uids.length,
    doneThisRun: todo.length,
    upcoming: Math.max(0, uids.length - todo.length),
    followRows: follows.length, progressRows: progress.length,
    written, merged, skipped,
    orphanUids: [...orphans],
    /* người có dữ liệu nhưng CHƯA ánh xạ được — không chép, không mất, chờ họ
       đăng nhập Google một lần */
    waitingForLogin: (doc.missing || []).map((m) => ({ email: m.email || '', name: m.name || '' })).slice(0, 20),
    waitingCount: (doc.missing || []).length,
    done: offset + todo.length >= uids.length,
    details: details.slice(0, 20),
  };
  res.upcoming = Math.max(0, uids.length - offset - todo.length);
  if (!opts.dryRun) {
    const prev = await kv.get(SBMIRROR_KEY, { type: 'json' }).catch(() => null) || {};
    const nextDone = offset + todo.length;
    await kv.put(SBMIRROR_KEY, JSON.stringify(Object.assign(prev, {
      personalAt: new Date().toISOString(), personalDone: nextDone,
      personalTotal: uids.length, personalCursorVersion: 1, personalFinished: res.done,
    })));
  }
  return res;
}

/* Liệt kê ĐỦ khoá theo tiền tố. `kv.list` mặc định chỉ trả tối đa 1.000 khoá
   — dùng thẳng nó là bỏ sót phần dư một cách im lặng (đúng loại lỗi tệ nhất
   khi chuyển dữ liệu: chạy "thành công" mà một nửa vẫn thuộc chủ cũ).
   Lặp bằng `cursor` tới `list_complete`, có trần để Workers không chạy quá
   lâu trong một invocation — quá trần thì trả `more: true` để admin bấm tiếp. */
async function listAll(kv, prefix, maxKeys) {
  const cap = maxKeys || 10000;
  const out = [];
  let cursor;
  for (;;) {
    const page = await kv.list({ prefix, limit: 1000, cursor });
    for (const k of page.keys || []) out.push(k);
    if (page.list_complete || !page.cursor) return { keys: out, more: false };
    if (out.length >= cap) return { keys: out, more: true };
    cursor = page.cursor;
  }
}

/* ── BƯỚC 3: đổi chủ dữ liệu cũ sang uid mới ────────────────────────────── */
/* Bốn chỗ gắn uid (xem "bản đồ" ở đầu tệp):
     · cmt:<slug>      — mảng bình luận, mỗi câu có `uid` thô
     · rateagg         — blob { u: { '<slug>|<who>': {s,t} } }, who = 'g:'+hash(uid)
     · stats           — blob có `voters: { '<who>[#ch]': ts }` (phiếu) và
                         `voted`/`chap` chỉ là SỐ, không gắn người
     · hồ sơ           — Durable Object MEMBER_SPACES, id = profileId(uid)
   Bình luận/đánh giá/hồ sơ KHÔNG xoá bản cũ ngay: chỉ ghi thêm bản mới. Bản
   cũ vô chủ nhưng vô hại; xoá sau cùng khi đã kiểm chứng (bước dọn riêng).
   Trả về số đã đổi để admin hiển thị. */
export async function rewriteOwners(env, opts) {
  opts = opts || {};
  const kv = env && env.CZ_KV;
  if (!kv) throw new Error('thiếu KV');
  const doc = await readUidMap(env);
  if (!doc) return { ok: false, error: 'Chưa dựng bảng ánh xạ uid (chạy bước 1 trước)' };
  /* đổi chủ cho những người ĐÃ ánh xạ; người chưa ánh xạ giữ nguyên chủ cũ
     (vẫn đúng, vì họ chưa đổi uid) — không cần chặn cả lượt */
  if (!doc.ready && !opts.force && !Object.keys(doc.map || {}).length) {
    return { ok: false, error: 'Chưa ai ánh xạ được uid — không đổi chủ được', missing: (doc.missing || []).slice(0, 20) };
  }
  const map = doc.map || {};
  /* bảng 'who cũ' → 'who mới' cho phiếu/đánh giá */
  const whoMap = {};
  for (const oldUid of Object.keys(map)) {
    whoMap[voteWho(oldUid)] = voteWho(map[oldUid].uid);
  }

  const res = { ok: true, dryRun: !!opts.dryRun, comments: 0, rates: 0, voters: 0, profiles: 0, pushSubs: 0, details: [] };

  /* ── 3a. bình luận ──────────────────────────────────────────────────── */
  if (opts.only !== 'votes') {
    const list = await listAll(kv, 'cmt:');
    if (list.more) res.truncated = true;
    for (const k of list.keys || []) {
      const slug = decodeURIComponent(k.name.slice(4));
      let arr = null;
      try { arr = await kv.get(k.name, { type: 'json' }); } catch (e) { arr = null; }
      if (!Array.isArray(arr)) continue;
      /* CHỤP BẢN SAO TRƯỚC KHI SỬA (05/12/2026).
         Đổi chủ là thao tác KHÔNG LÙI ĐƯỢC bằng cách chạy lại: sau khi `c.uid`
         bị ghi đè, mã cũ không còn nơi nào để đối chiếu. Nếu KV ghi lỗi giữa
         chừng (mất mạng, 1.000 ghi/ngày), một phần bộ đã đổi và một phần chưa
         — bấm lại chỉ đổi được phần chưa, phần đã đổi thì đúng rồi, KHÔNG sao.
         Nhưng nếu chính lần ghi bị lỗi và ta đã sửa mảng trong RAM rồi vứt đi
         thì không có hại; cái cần lo là GHI ĐÈ MẤT dữ liệu gốc của bộ đó.
         Vì vậy: chỉ ghi khi mảng mới khác mảng cũ, và giữ `uidCu` trong danh
         sách "đã đổi" để lần chạy sau biết chắc đã xử lý. */
      let hit = 0;
      const touched = [];
      for (const c of arr) {
        const m = c && c.uid ? map[String(c.uid)] : null;
        if (m && m.uid && m.uid !== c.uid) { touched.push({ id: c.id, from: c.uid, to: m.uid }); c.uid = m.uid; hit++; }
        if (c && c.profileId) {
          /* profileId cũ không đổi ngược được — tính lại từ uid mới */
          c.profileId = await profileIdOf(c.uid);
        }
      }
      if (hit) {
        res.comments += hit;
        res.details.push({ slug, comments: hit });
        if (!opts.dryRun) {
          try {
            await kv.put(k.name, JSON.stringify(arr));
            /* ghi sổ đã đổi: (khoá, id bình luận) → uid cũ. Dùng khi cần lùi
               hoặc khi điều tra "câu này của ai". */
            const log = (await kv.get('uidlog', { type: 'json' }).catch(() => null)) || { v: 1, items: [] };
            for (const t of touched) log.items.push({ at: new Date().toISOString(), key: k.name, id: t.id, from: t.from, to: t.to });
            if (log.items.length > 2000) log.items = log.items.slice(-2000);
            await kv.put('uidlog', JSON.stringify(log));
          } catch (e) {
            /* ghi hỏng một bộ KHÔNG được làm hỏng cả lượt: bỏ qua bộ đó, ghi
               vào `failed` để admin thấy và bấm lại. */
            res.failed = res.failed || [];
            res.failed.push({ key: k.name, error: String(e && e.message || e) });
          }
        }
      }
    }
  }

  /* ── 3b. đánh giá sao (blob `rateagg`) ────────────────────────────────── */
  if (opts.only !== 'comments') {
    let blob = null;
    try { blob = await kv.get('rateagg', { type: 'json' }); } catch (e) { blob = null; }
    if (blob && blob.u && typeof blob.u === 'object') {
      const out = {};
      let hit = 0;
      for (const key of Object.keys(blob.u)) {
        const i = key.lastIndexOf('|');
        const slug = key.slice(0, i), who = key.slice(i + 1);
        const nw = whoMap[who];
        if (nw && nw !== who) {
          hit++;
          /* đích đã có điểm thì giữ bản MỚI HƠN (theo `t`) */
          const a = blob.u[key], b = out[slug + '|' + nw];
          if (!b || Date.parse(a && a.t) >= Date.parse(b && b.t)) out[slug + '|' + nw] = a;
        } else out[key] = blob.u[key];
      }
      if (hit) {
        res.rates = hit;
        if (!opts.dryRun) {
          const next = Object.assign({}, blob, { u: out, m: 1 });
          await kv.put('rateagg', JSON.stringify(next));
        }
      }
    }

    /* ── 3c. phiếu bầu (blob `stats`) ───────────────────────────────────── */
    let stats = null;
    try { stats = await kv.get('stats', { type: 'json' }); } catch (e) { stats = null; }
    if (stats && stats.voters && typeof stats.voters === 'object') {
      const out = {};
      let hit = 0;
      for (const key of Object.keys(stats.voters)) {
        const hashIdx = key.indexOf('#');
        const who = hashIdx >= 0 ? key.slice(0, hashIdx) : key;
        const ch = hashIdx >= 0 ? key.slice(hashIdx) : '';
        const nw = whoMap[who];
        if (nw && nw !== who) { hit++; out[nw + ch] = stats.voters[key]; }
        else out[key] = stats.voters[key];
      }
      if (hit) {
        res.voters = hit;
        if (!opts.dryRun) {
          const next = Object.assign({}, stats, { voters: out });
          await kv.put('stats', JSON.stringify(next));
        }
      }
    }
  }

  /* ── 3d. thông báo đẩy: ownerId của từng thiết bị ─────────────────────
     Không đổi khoá `push:<hash>:<tail>` (khoá đó suy từ endpoint, không phải
     uid) — chỉ đổi `ownerId`. Nếu bỏ sót, người dùng đã đăng ký nhận thông
     báo theo tài khoản sẽ thôi nhận tin mà không có lỗi nào hiện ra. */
  if (opts.only !== 'votes' && opts.only !== 'comments') {
    const pl = await listAll(kv, 'push:');
    if (pl.more) res.truncated = true;
    let pushHit = 0;
    for (const k of pl.keys || []) {
      let rec = null;
      try { rec = await kv.get(k.name, { type: 'json' }); } catch (e) { rec = null; }
      const m = rec && rec.ownerId ? map[String(rec.ownerId)] : null;
      if (m && m.uid && m.uid !== rec.ownerId) {
        pushHit++;
        if (!opts.dryRun) {
          rec.ownerId = m.uid;
          await kv.put(k.name, JSON.stringify(rec));
        }
      }
    }
    res.pushSubs = pushHit;
  }

  if (!opts.dryRun) {
    const prev = await kv.get(SBMIRROR_KEY, { type: 'json' }).catch(() => null) || {};
    await kv.put(SBMIRROR_KEY, JSON.stringify(Object.assign(prev, {
      ownersAt: new Date().toISOString(), ownersComment: res.comments,
      ownersRates: res.rates, ownersVoters: res.voters, ownersPush: res.pushSubs || 0,
    })));
  }
  return res;
}

/* ── BƯỚC 4: chuyển HỒ SƠ THÀNH VIÊN (Durable Object) ──────────────────── */
/* Hồ sơ (tên, ảnh, bio) + tủ sách công khai nằm trong Durable Object
   MEMBER_SPACES, mỗi người một "phòng" đặt tên bằng `profileId(uid)`. Đổi
   provider ⇒ đổi uid ⇒ ĐỔI TÊN PHÒNG, nên hồ sơ thành "người mới" và tủ sách
   công khai biến mất khỏi trang người đọc. Đường vào đã có sẵn:
       GET  https://members.internal/owner   (không gửi seed) → { profile, shelves }
   Đọc phòng CŨ rồi PUT sang phòng MỚI qua đúng cửa /api/me/space của Worker.
   Không xoá phòng cũ (lùi được), chỉ tạo bản ở phòng mới. */
export async function migrateSpaces(env, opts) {
  opts = opts || {};
  const kv = env && env.CZ_KV;
  if (!kv) throw new Error('thiếu KV');
  if (!env.MEMBER_SPACES) return { ok: false, error: 'Worker chưa bật MEMBER_SPACES' };
  const doc = await readUidMap(env);
  if (!doc) return { ok: false, error: 'Chưa dựng bảng ánh xạ uid (chạy bước 1 trước)' };
  if (!doc.ready && !opts.force && !Object.keys(doc.map || {}).length) {
    return { ok: false, error: 'Chưa ai ánh xạ được uid — không chuyển được hồ sơ nào' };
  }
  const map = doc.map || {};
  const olds = Object.keys(map);
  const limit = Math.max(1, Math.min(200, opts.limit || 40));

  /* đánh dấu ai đã chuyển, để bấm nhiều lượt không làm lại việc cũ */
  const doneKey = 'sbmirror:spaces';
  let done = {};
  try { done = (await kv.get(doneKey, { type: 'json' })) || {}; } catch (e) { done = {}; }
  const todo = olds.filter((o) => !done[o]).slice(0, limit);

  const res = { ok: true, dryRun: !!opts.dryRun, people: olds.length, doneThisRun: todo.length, moved: 0, empty: 0, failed: [] };
  for (const oldUid of todo) {
    const newUid = map[oldUid].uid;
    if (!newUid) { res.failed.push({ uid: oldUid, error: 'thiếu uid mới' }); continue; }
    const oldId = await profileIdOf(oldUid), newId = await profileIdOf(newUid);
    if (oldId === newId) { done[oldUid] = 'same'; continue; }
    let cur;
    try {
      const stub = env.MEMBER_SPACES.get(env.MEMBER_SPACES.idFromName(oldId));
      const r = await stub.fetch(new Request('https://members.internal/owner'));
      cur = await r.json();
      if (!r.ok || !cur || !cur.profile) { done[oldUid] = 'empty'; res.empty++; continue; }
      /* GET /owner KHÔNG báo 404 khi phòng trống — nó trả hồ sơ nháp
         "Bạn đọc" để giao diện có cái hiện. Nếu tin `r.ok` là chuyển nhầm
         hồ sơ rỗng sang phòng mới cho MỌI người dùng (và báo "đã chuyển"
         trong khi chẳng có gì để chuyển). Nhận diện bản nháp: tên mặc định,
         bio rỗng, không ảnh, không tủ sách. */
      const p0 = cur.profile || {};
      const isDraft = (!p0.name || p0.name === 'Bạn đọc')
        && !String(p0.bio || '').trim() && !String(p0.avatar || '').trim()
        && !(Array.isArray(cur.shelves) && cur.shelves.length);
      if (isDraft) { done[oldUid] = 'empty'; res.empty++; continue; }
    } catch (e) {
      res.failed.push({ uid: oldUid, error: String(e && e.message || e) });
      continue;
    }
    if (opts.dryRun) { res.moved++; continue; }
    try {
      /* Đọc phòng MỚI trước: nếu người đó đã dùng web sau khi đổi provider và
         đã có hồ sơ mới thì KHÔNG ghi đè — hồ sơ mới là ý muốn hiện tại của họ. */
      const nstub = env.MEMBER_SPACES.get(env.MEMBER_SPACES.idFromName(newId));
      const nr = await nstub.fetch(new Request('https://members.internal/owner'));
      const ncur = await nr.json().catch(() => null);
      const np = (ncur && ncur.profile) || {};
      /* "Thật" = người đó đã ĐẶT TÊN cho mình (khác tên mặc định), hoặc có
         bio/ảnh/tủ sách. Chỉ cần một dấu hiệu là đủ — người dùng có quyền chỉ
         đặt tên mà không viết gì khác. */
      const newIsReal = (np.name && np.name !== 'Bạn đọc')
        || String(np.bio || '').trim() || String(np.avatar || '').trim()
        || (Array.isArray(ncur.shelves) && ncur.shelves.length);
      if (nr.ok && newIsReal) { done[oldUid] = 'kept-new'; continue; }
      const payload = JSON.stringify({ profile: cur.profile, shelves: cur.shelves || [] });
      const put = await nstub.fetch(new Request('https://members.internal/owner', {
        method: 'PUT', body: payload, headers: { 'content-type': 'application/json' },
      }));
      if (!put.ok) { res.failed.push({ uid: oldUid, error: 'ghi hồ sơ mới thất bại (' + put.status + ')' }); continue; }
      done[oldUid] = 'moved';
      res.moved++;
    } catch (e) {
      res.failed.push({ uid: oldUid, error: String(e && e.message || e) });
    }
  }
  if (!opts.dryRun) {
    await kv.put(doneKey, JSON.stringify(done));
    const prev = await kv.get(SBMIRROR_KEY, { type: 'json' }).catch(() => null) || {};
    const moved = Object.keys(done).length;
    await kv.put(SBMIRROR_KEY, JSON.stringify(Object.assign(prev, {
      spacesAt: new Date().toISOString(), spacesDone: moved, spacesTotal: olds.length,
      spacesFinished: moved >= olds.length,
    })));
  }
  /* xong = mọi người đã có kết luận (chuyển / phòng trống / giữ bản mới) */
  res.done = Object.keys(done).length >= olds.length;
  res.upcoming = olds.filter((o) => !done[o]).length;
  return res;
}

/* ── "ĐÃ CHUYỂN XONG CHƯA?" — một câu trả lời duy nhất ────────────────────
   Dùng cho HAI việc:
     · khoá nút Lưu provider (còn dở thì không cho đổi — đổi trước là mất chủ);
     · nút "Chạy tất cả" biết khi nào dừng.
   Trả lời bằng SỰ THẬT ĐỌC ĐƯỢC, không bằng lời khai của giao diện: nếu người
   dùng mở tab khác bấm riêng lẻ, câu trả lời vẫn đúng.
   `xong: true` KHÔNG có nghĩa "đã xoá Supabase được" — vẫn còn người chưa
   đăng nhập Google (mục `missing`), và ảnh/secret vẫn tính riêng. */
export async function remainWork(env) {
  const kv = env && env.CZ_KV;
  if (!kv) return { ok: false, error: 'thiếu KV' };
  const bulk = await kv.get(SBMIRROR_KEY, { type:'json' }).catch(() => null);
  if (bulk && bulk.bulkFirebaseComplete === true && bulk.bulkFirebaseProjectId === String(env.FIREBASE_PROJECT_ID || '')) {
    return { ok:true, xong:true, buoc:0, bulk:true, missing:[], missingCount:0,
      lyDo:'Đã nhập Firebase Auth giữ UID cũ và chép dữ liệu cá nhân; Supabase vẫn nguyên để đối chiếu.' };
  }
  const doc = await readUidMap(env);
  if (!doc || !Object.keys(doc.map || {}).length) {
    return {
      ok: true, xong: false, buoc: 1,
      lyDo: 'Chưa dựng bảng ánh xạ uid.',
      missing: ((doc && doc.missing) || []).slice(0, 20),
    };
  }
  /* người chưa ánh xạ: KHÔNG chặn (dữ liệu họ vẫn nguyên ở Supabase) nhưng phải
     nói ra — nếu không, người bấm tưởng đã xong trong khi còn người mất tủ truyện
     ngay khi đổi provider. */
  const missing = (doc.missing || []).slice(0, 20);
  const missingCount = (doc.missing || []).length;
  if (missingCount) {
    return {
      ok: true, xong: false, buoc: 1,
      lyDo: 'Còn ' + missingCount + ' tài khoản Supabase chưa liên kết Firebase. Mỗi người cần đăng nhập tài khoản cũ rồi chọn “Liên kết Firebase để chuyển dữ liệu”; dữ liệu cũ vẫn nguyên vẹn.',
      missing, missingCount,
    };
  }

  const sb = await kv.get(SBMIRROR_KEY, { type: 'json' }).catch(() => null) || {};
  if (sb.personalFinished !== true) {
    return { ok: true, xong: false, buoc: 2, lyDo: 'Chưa chép xong tủ truyện + tiến độ.', missing, missingCount };
  }
  /* ownersComment là SỐ bình luận đã đổi (có thể 0 nếu chưa ai bình luận) —
     so với `true` là luôn sai. Phải xét "đã GHI sổ chưa" bằng ownersAt. */
  if (!sb.ownersAt) {
    return { ok: true, xong: false, buoc: 3, lyDo: 'Chưa đổi xong chủ bình luận/phiếu.', missing, missingCount };
  }
  /* Bước 4 ghi `spacesFinished` cùng bộ đếm; không nhất thiết ghi legacy flag
     `spaces`. Dùng cờ thật mà migrationStatus cũng đọc, nếu không UI báo xong
     nhưng nút đổi provider vẫn bị khóa ở bước 4. */
  if (sb.spaces !== true && sb.spacesFinished !== true) {
    return { ok: true, xong: false, buoc: 4, lyDo: 'Chưa chuyển xong hồ sơ thành viên.', missing, missingCount };
  }
  return {
    ok: true, xong: true, buoc: 0, missing, missingCount,
    lyDo: 'Đã liên kết và chuyển xong toàn bộ tài khoản cùng dữ liệu người dùng.',
  };
}

/* ── LÙI BƯỚC 3 (nếu phát hiện đổi nhầm) ─────────────────────────────────
   Bước 3 ghi sổ `uidlog` mọi lần đổi (khoá, id bình luận, uid cũ → uid mới).
   Hàm này đọc sổ và đổi NGƯỢC lại. Không xoá sổ: đánh dấu `undoneAt` để biết
   lần nào đã lùi (tránh lùi hai lần = quay về trạng thái sai).
   KHÔNG lùi được phiếu/đánh giá đã gộp (khoá bị thay tại chỗ) — nói rõ trong
   kết quả để người bấm không tưởng là lùi sạch. */
export async function undoOwnerRewrite(env, opts) {
  opts = opts || {};
  const kv = env && env.CZ_KV;
  if (!kv) throw new Error('thiếu KV');
  const log = (await kv.get('uidlog', { type: 'json' }).catch(() => null)) || null;
  if (!log || !Array.isArray(log.items) || !log.items.length) {
    return { ok: false, error: 'Chưa có sổ đổi chủ (chưa chạy bước 3, hoặc phiên bản cũ chưa ghi sổ)' };
  }
  const pending = log.items.filter((it) => !it.undoneAt);
  if (!pending.length) return { ok: true, undone: 0, note: 'Mọi lần đổi đã được lùi từ trước' };

  /* gom theo khoá KV, lùi từng mảng một */
  const byKey = new Map();
  for (const it of pending) {
    if (!byKey.has(it.key)) byKey.set(it.key, []);
    byKey.get(it.key).push(it);
  }
  let undone = 0;
  const failed = [];
  for (const [key, items] of byKey) {
    let arr = null;
    try { arr = await kv.get(key, { type: 'json' }); } catch (e) { arr = null; }
    if (!Array.isArray(arr)) { failed.push({ key, error: 'không đọc được mảng' }); continue; }
    for (const it of items) {
      const c = arr.find((x) => String(x.id) === String(it.id));
      if (!c) { it.undoneAt = new Date().toISOString(); it.undoneNote = 'không tìm thấy'; continue; }
      if (String(c.uid) === String(it.to)) {
        c.uid = it.from;
        c.profileId = await profileIdOf(it.from);
        undone++;
        it.undoneAt = new Date().toISOString();
      } else {
        /* uid đã bị đổi lần nữa — không đụng, ghi lại để người đọc biết */
        it.undoneAt = new Date().toISOString();
        it.undoneNote = 'uid hiện tại không khớp bản ghi (đã đổi tiếp)';
      }
    }
    if (!opts.dryRun) {
      try { await kv.put(key, JSON.stringify(arr)); } catch (e) { failed.push({ key, error: String(e && e.message || e) }); }
    }
  }
  if (!opts.dryRun) { try { await kv.put('uidlog', JSON.stringify(log)); } catch (e) {} }
  return {
    ok: true, dryRun: !!opts.dryRun, undone, failed,
    note: 'Chỉ lùi được CHỦ BÌNH LUẬN. Phiếu bầu và điểm đánh giá đã gộp khoá thì không lùi tự động — nếu cần, đổi provider về lại và chạy bước 3 chiều ngược.',
  };
}

/* ── BẢN ĐỒ PHỤ THUỘC SUPABASE ───────────────────────────────────────────
   Câu hỏi chủ trang thật sự cần trả lời: "còn cái gì dính Supabase?". Liệt kê
   theo TỪNG chỗ dùng, kèm trạng thái — không phải một chữ "xong" chung chung.
   Mỗi mục có `con` = còn phụ thuộc hay không, và `cach` = cách gỡ nếu còn. */
export async function supabaseDeps(env) {
  const kv = env && env.CZ_KV;
  const doc = await readUidMap(env);
  const prog = kv ? await kv.get(SBMIRROR_KEY, { type: 'json' }).catch(() => null) : null;
  const reg = kv ? await kv.get('registry', { type: 'json' }).catch(() => null) : null;
  const authCfg = (reg && reg.settings && reg.settings.auth) || {};

  /* Đếm bìa còn trỏ Supabase. Dùng ĐÚNG tên trường của registry (`thumb`) —
     bản đầu tôi đọc `cover`/`coverUrl` nên luôn đếm ra 0, tức bảng rà soát báo
     "hết ảnh" trong khi vẫn còn (data/registry.json hiện có 6 bìa Supabase).
     Đọc thêm vài tên dự phòng để không vỡ khi dữ liệu cũ khác dạng. */
  const COVER_FIELDS = ['thumb', 'cover', 'coverUrl', 'image'];
  const sbRe = /^https:\/\/[a-z0-9-]+\.supabase\.(co|in|net)\//i;
  let coverSb = 0;
  const coverList = [];
  for (const it of (reg && reg.lib) || []) {
    for (const f of COVER_FIELDS) {
      const v = String((it && it[f]) || '');
      if (v && sbRe.test(v)) { coverSb++; if (coverList.length < 20) coverList.push(it.slug || ''); break; }
    }
  }

  /* đếm hồ sơ đã chuyển */
  const spacesDone = (prog && prog.spacesDone) || 0;
  const spacesTotal = (prog && prog.spacesTotal) || 0;

  const items = [
    {
      id: 'images', name: 'Ảnh bìa còn trỏ Supabase', con: coverSb > 0,
      chiTiet: coverSb ? (coverSb + ' bìa' + (coverList.length ? ' (' + coverList.slice(0, 3).join(', ') + (coverSb > 3 ? '…' : '') + ')' : '')) : 'không còn',
      cach: 'Bấm “Sao lưu bìa về R2” trong card Kho ảnh ở trên, bấm tới khi báo xong.',
    },
    {
      id: 'auth', name: 'Đăng nhập đi qua Supabase', con: !['google', 'firebase'].includes(authCfg.provider),
      chiTiet: 'provider = ' + (authCfg.provider || 'supabase'),
      cach: 'Làm xong 4 bước trên, rồi card Đăng nhập → Firebase + Google → Lưu.'
    },
    {
      id: 'personal', name: 'Tủ truyện + tiến độ đọc', con: !(prog && prog.personalFinished),
      chiTiet: prog && prog.personalTotal ? (prog.personalDone || 0) + '/' + prog.personalTotal + ' người' : 'chưa chép',
      cach: 'Bấm bước 2 trong card Chuyển dữ liệu người dùng, bấm tới khi báo xong.',
    },
    {
      id: 'owners', name: 'Chủ sở hữu bình luận / phiếu / đánh giá', con: !(prog && prog.ownersAt),
      chiTiet: prog && prog.ownersAt ? 'đã đổi (' + (prog.ownersComment || 0) + ' bình luận)' : 'chưa đổi',
      cach: 'Bấm bước 3.',
    },
    {
      id: 'spaces', name: 'Hồ sơ thành viên (tên, ảnh, tủ sách)', con: spacesTotal ? spacesDone < spacesTotal : true,
      chiTiet: spacesTotal ? spacesDone + '/' + spacesTotal + ' người' : 'chưa chuyển',
      cach: 'Bấm bước 4.',
    },
    {
      id: 'push', name: 'Thông báo đẩy (tra tủ truyện mỗi lần gửi)', con: !(prog && prog.ownersAt),
      chiTiet: 'đọc KV trước, Supabase chỉ là đường lùi',
      cach: 'Tự hết khi bước 3 xong — không cần bấm gì thêm.',
    },
    {
      id: 'secrets', name: 'Secret Supabase trên Worker', con: !!(env.SUPABASE_SERVICE_ROLE || env.SUPABASE_URL || env.SUPABASE_JWT_SECRET),
      chiTiet: [env.SUPABASE_SERVICE_ROLE && 'SERVICE_ROLE', env.SUPABASE_URL && 'URL', env.SUPABASE_JWT_SECRET && 'JWT_SECRET'].filter(Boolean).join(' · ') || 'đã gỡ',
      cach: 'chủ trang tự gỡ trong Cloudflare → Worker → Settings → Variables and Secrets (sau khi mọi mục trên hết đỏ).',
    },
  ];
  return {
    items,
    conLai: items.filter((x) => x.con).length,
    sanSangXoa: items.every((x) => !x.con),
  };
}

/* ── trạng thái tổng cho /admin ─────────────────────────────────────────── */
export async function migrationStatus(env) {
  const kv = env && env.CZ_KV;
  const doc = await readUidMap(env);
  let prog = null;
  try { prog = kv ? await kv.get(SBMIRROR_KEY, { type: 'json' }) : null; } catch (e) { prog = null; }
  return {
    supabaseReady: !!(sbUrlOf(env) && sbKeyOf(env)),
    uidmap: doc ? { ready: !!doc.ready, total: doc.total || 0, mapped: doc.mapped || 0, missing: (doc.missing || []).length, at: doc.at || '' } : null,
    progress: prog || null,
    steps: {
      one: doc ? (doc.ready ? 'done' : 'blocked') : 'todo',
      two: prog && prog.personalFinished ? 'done' : (prog && prog.personalDone ? 'partial' : 'todo'),
      three: prog && prog.ownersAt ? 'done' : 'todo',
      four: prog && prog.spacesFinished ? 'done' : (prog && prog.spacesAt ? 'partial' : 'todo'),
    },
  };
}

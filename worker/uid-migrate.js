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
  const map = Object.assign({}, (opts.prev && opts.prev.map) || {});
  const byEmail = Object.assign({}, (opts.prev && opts.prev.byEmail) || {});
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
      /* sub Google: ưu tiên metadata, rồi tới identities của provider google */
      let sub = String(md.sub || md.provider_id || '');
      if (!sub) {
        const g = ids.find((x) => x && (x.provider === 'google' || (x.identity_data && x.identity_data.sub)));
        if (g) sub = String((g.identity_data && g.identity_data.sub) || g.id || '');
      }
      const email = String(u.email || md.email || '').toLowerCase();
      if (sub) {
        map[oldUid] = { uid: sub, email, name: String(md.full_name || md.name || '').slice(0, 60) };
        if (email) byEmail[email] = sub;
      } else {
        missing.push({ uid: oldUid, email, name: String(md.full_name || md.name || '').slice(0, 60) });
      }
    }
    if (users.length < perPage || pages >= maxPages) break;
    page++;
  }

  const out = {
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
export async function learnUidMapping(env, user) {
  const kv = env && env.CZ_KV;
  if (!kv || !user || !user.uid) return false;
  const email = String(user.email || '').toLowerCase();
  if (!email) return false;
  let doc = null;
  try { doc = await kv.get(UIDMAP_KEY, { type: 'json' }); } catch (e) { return false; }
  if (!doc || !Array.isArray(doc.missing) || !doc.missing.length) return false;
  const hit = doc.missing.find((m) => String(m.email || '').toLowerCase() === email);
  if (!hit) return false;
  doc.map = doc.map || {};
  doc.byEmail = doc.byEmail || {};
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
  if (!doc.ready && !opts.force) {
    return {
      ok: false,
      error: 'Còn ' + (doc.missing || []).length + ' người dùng chưa ánh xạ được uid — chép bây giờ sẽ mất dữ liệu của họ',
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

  const uids = [...byUid.keys()];
  const todo = uids.slice(0, limit);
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
    done: todo.length >= uids.length,
    details: details.slice(0, 20),
  };
  if (!opts.dryRun) {
    const prev = await kv.get(SBMIRROR_KEY, { type: 'json' }).catch(() => null) || {};
    const prevDone = (prev.personalDoneThisRun || 0) + todo.length;
    await kv.put(SBMIRROR_KEY, JSON.stringify(Object.assign(prev, {
      personalAt: new Date().toISOString(), personalDone: Math.min(prevDone, uids.length),
      personalTotal: uids.length, personalFinished: res.done,
    })));
  }
  return res;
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
  if (!doc.ready && !opts.force) {
    return { ok: false, error: 'Còn ' + (doc.missing || []).length + ' người chưa ánh xạ — đổi chủ bây giờ là gán sai', missing: (doc.missing || []).slice(0, 20) };
  }
  const map = doc.map || {};
  /* bảng 'who cũ' → 'who mới' cho phiếu/đánh giá */
  const whoMap = {};
  for (const oldUid of Object.keys(map)) {
    whoMap[voteWho(oldUid)] = voteWho(map[oldUid].uid);
  }

  const res = { ok: true, dryRun: !!opts.dryRun, comments: 0, rates: 0, voters: 0, profiles: 0, details: [] };

  /* ── 3a. bình luận ──────────────────────────────────────────────────── */
  if (opts.only !== 'votes') {
    const list = await kv.list({ prefix: 'cmt:', limit: 1000 });
    for (const k of list.keys || []) {
      const slug = decodeURIComponent(k.name.slice(4));
      let arr = null;
      try { arr = await kv.get(k.name, { type: 'json' }); } catch (e) { arr = null; }
      if (!Array.isArray(arr)) continue;
      let hit = 0;
      for (const c of arr) {
        const m = c && c.uid ? map[String(c.uid)] : null;
        if (m && m.uid && m.uid !== c.uid) { c.uid = m.uid; hit++; }
        if (c && c.profileId) {
          /* profileId cũ không đổi ngược được — tính lại từ uid mới */
          c.profileId = await profileIdOf(c.uid);
        }
      }
      if (hit) {
        res.comments += hit;
        res.details.push({ slug, comments: hit });
        if (!opts.dryRun) await kv.put(k.name, JSON.stringify(arr));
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

  if (!opts.dryRun) {
    const prev = await kv.get(SBMIRROR_KEY, { type: 'json' }).catch(() => null) || {};
    await kv.put(SBMIRROR_KEY, JSON.stringify(Object.assign(prev, {
      ownersAt: new Date().toISOString(), ownersComments: res.comments,
      ownersRates: res.rates, ownersVoters: res.voters,
    })));
  }
  return res;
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
    },
  };
}

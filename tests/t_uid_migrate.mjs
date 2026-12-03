/* ============================================================================
   CHUYỂN DỮ LIỆU NGƯỜI DÙNG RA KHỎI SUPABASE — 3 BƯỚC (05/12/2026)
   ----------------------------------------------------------------------------
   Bài này khoá những chỗ dễ "báo thành công mà không làm gì", đúng loại lỗi
   tệ nhất khi chuyển dữ liệu người dùng thật:

     1. `voteWho()` phải TRÙNG BYTE với `hash()` trong cms.js. Bản đầu tôi viết
        SHA-256 trong khi cms.js dùng djb2 32-bit ⇒ bước 3 sẽ không khớp khoá
        nào, chạy xong vẫn "ok: true", phiếu vẫn thuộc chủ cũ. Đã sửa; bài này
        so hai hàm trên cùng tập uid.
     2. `profileIdOf()` phải trùng `profileId()` của member-spaces.js (khoá
        Durable Object giữ hồ sơ thành viên). Lệch là hồ sơ mất chủ.
     3. Bước 2/3 PHẢI từ chối chạy khi bảng ánh xạ chưa `ready` — thiếu một
        người là mất dữ liệu của đúng người đó, mà không ai thấy.
     4. Bước 3 không được làm mất dữ liệu của người dùng mới: gộp theo khoá
        đích phải giữ bản MỚI HƠN.
     5. Mọi bước phải chạy được ở chế độ dryRun (không ghi).

   Cách làm: KV giả trong RAM + `fetch` giả trả dữ liệu PostgREST/Admin API
   đúng dáng Supabase. Không gọi mạng ra ngoài.

   Chạy: node tests/t_uid_migrate.mjs
   ========================================================================== */
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = await import(pathToFileURL(path.join(ROOT, 'worker', 'uid-migrate.js')).href);
const { profileId } = await import(pathToFileURL(path.join(ROOT, 'worker', 'member-spaces.js')).href);

/* ── 1. hai hàm băm phải TRÙNG BYTE ─────────────────────────────────────── */
/* chép nguyên văn hash() từ cms.js — nếu ai sửa bên đó mà quên bên này, bài
   này đỏ và chỉ đúng chỗ. */
function hashInCms(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
const samples = ['', 'a', 'uid-1', '3f2b8c14-9d61-4a77-8d0e-77c1f0a2b345', '102938475610293847', 'người-có-dấu', '🎉 emoji'];
for (const s of samples) {
  assert.equal(UID.djb2(s), hashInCms(s), 'djb2() phải trùng hash() của cms.js với chuỗi ' + JSON.stringify(s));
  assert.equal(UID.voteWho(s), 'g:' + hashInCms(s), 'voteWho() phải = "g:" + hash(uid) — sai là bước 3 không khớp khoá nào');
}
assert.equal(await UID.profileIdOf('alice'), await profileId('alice'), 'profileIdOf() phải trùng profileId() của member-spaces.js');

/* ── KV giả + fetch giả ─────────────────────────────────────────────────── */
class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, o) { const v = this.m.get(k); if (v == null) return null; return o && o.type === 'json' ? JSON.parse(v) : v; }
  async put(k, v) { this.m.set(k, String(v)); }
  async delete(k) { this.m.delete(k); }
  async list(opts) {
    const p = (opts && opts.prefix) || '';
    return { keys: [...this.m.keys()].filter((k) => k.startsWith(p)).map((name) => ({ name })), list_complete: true };
  }
}

const OLD_A = '3f2b8c14-9d61-4a77-8d0e-77c1f0a2b345';   /* UUID Supabase của A */
const OLD_B = '7c1d2e33-1111-4abc-9def-0123456789ab';   /* UUID Supabase của B (đăng nhập email → chưa có sub) */
const NEW_A = '102938475610293847';                     /* sub Google của A */
const NEW_B = '555666777888999000';                     /* sub Google của B (học được sau khi đăng nhập) */

const AUTH_USERS = [
  {
    id: OLD_A, email: 'a@example.com',
    user_metadata: { sub: NEW_A, full_name: 'Người A', email: 'a@example.com' },
    identities: [{ provider: 'google', identity_data: { sub: NEW_A } }],
  },
  {
    id: OLD_B, email: 'b@example.com',
    user_metadata: { full_name: 'Người B' },
    identities: [{ provider: 'email', identity_data: {} }],
  },
];
const NOW = new Date().toISOString();
const FOLLOWS = [
  { user_id: OLD_A, story_id: 'co-vo-ho', last_seen_chapter_index: 12, created_at: NOW, last_seen_at: NOW },
  { user_id: OLD_B, story_id: 'truyen-b', last_seen_chapter_index: 3, created_at: NOW, last_seen_at: NOW },
];
const PROGRESS = [
  { user_id: OLD_A, story_id: 'co-vo-ho', chapter_id: 'ch-12', chapter_index: 12, scroll_percent: 55, completed_at: null, updated_at: NOW },
];

const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => {
  const url = String(u);
  if (/\/auth\/v1\/admin\/users\?page=1&per_page=/.test(url)) {
    return new Response(JSON.stringify({ users: AUTH_USERS }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (url.includes('/rest/v1/story_follows')) {
    return new Response(JSON.stringify(FOLLOWS), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (url.includes('/rest/v1/reading_progress')) {
    return new Response(JSON.stringify(PROGRESS), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  throw new Error('bài kiểm không được gọi mạng ra ngoài: ' + url);
};

const env = () => ({
  CZ_KV: new FakeKV(),
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_SERVICE_ROLE: 'service-role-thu',
});

/* ── 2. bước 1: dựng bảng ánh xạ, chưa đủ thì phải báo THIẾU ──────────── */
const e = env();
const m1 = await UID.buildUidMap(e);
assert.equal(m1.total, 2, 'phải đọc được 2 người dùng');
assert.equal(m1.mapped, 1, 'chỉ A có sub Google ⇒ ánh xạ được 1');
assert.equal(m1.missing.length, 1, 'B đăng nhập email nên chưa ánh xạ được — phải nằm trong missing');
assert.equal(m1.missing[0].uid, OLD_B);
assert.equal(m1.ready, false, 'còn người chưa ánh xạ thì ready PHẢI là false');

/* ── 3. bước 2/3 phải TỪ CHỐI khi chưa ready ──────────────────────────── */
const blocked = await UID.migratePersonal(e);
assert.equal(blocked.ok, false, 'bước 2 phải TỪ CHỐI khi bảng ánh xạ chưa đủ — chạy là mất dữ liệu của B');
assert.match(blocked.error, /chưa ánh xạ/);
const blocked3 = await UID.rewriteOwners(e);
assert.equal(blocked3.ok, false, 'bước 3 cũng phải từ chối vì cùng lý do');

/* ── 4. học ánh xạ khi B đăng nhập Google lần đầu ──────────────────────── */
const learned = await UID.learnUidMapping(e, { uid: NEW_B, email: 'b@example.com', name: 'Người B' });
assert.equal(learned, true, 'B đăng nhập Google bằng email đã biết ⇒ phải điền được vào bảng ánh xạ');
const doc = await UID.readUidMap(e);
assert.equal(doc.ready, true, 'học xong thì ready phải là true');
assert.equal(doc.map[OLD_B].uid, NEW_B, 'ánh xạ mới phải trỏ uid Google của B');

/* ── 5. bước 2: chép tủ truyện + tiến độ theo uid MỚI ─────────────────── */
const m2 = await UID.migratePersonal(e, { dryRun: true });
assert.equal(m2.ok, true);
assert.equal(m2.dryRun, true);
assert.equal(m2.people, 2, 'hai người, hai uid mới');
assert.equal(await e.CZ_KV.get('pdata:' + NEW_A), null, 'dryRun KHÔNG được ghi KV');

const m2b = await UID.migratePersonal(e);
assert.equal(m2b.ok, true);
const pA = await e.CZ_KV.get('pdata:' + NEW_A, { type: 'json' });
assert.ok(pA, 'phải ghi pdata:<uid mới của A>');
assert.equal(pA.follows['co-vo-ho'].lastSeenChapterIndex, 12, 'tủ truyện phải chép đúng');
assert.equal(pA.progress['co-vo-ho'].chapterIndex, 12, 'tiến độ phải chép đúng');
assert.equal(pA.progress['co-vo-ho'].scrollPercent, 55);
const pB = await e.CZ_KV.get('pdata:' + NEW_B, { type: 'json' });
assert.equal(pB.follows['truyen-b'].lastSeenChapterIndex, 3, 'B cũng phải có tủ truyện riêng');

/* ── 6. bước 2 KHÔNG ghi đè bản KV mới hơn ────────────────────────────── */
const newer = new Date(Date.now() + 60000).toISOString();
await e.CZ_KV.put('pdata:' + NEW_A, JSON.stringify({
  v: 1,
  follows: { 'co-vo-ho': { storyId: 'co-vo-ho', lastSeenChapterIndex: 99, createdAt: NOW, lastSeenAt: newer } },
  progress: {}, at: newer,
}));
await UID.migratePersonal(e, { force: true });
const pA2 = await e.CZ_KV.get('pdata:' + NEW_A, { type: 'json' });
assert.equal(pA2.follows['co-vo-ho'].lastSeenChapterIndex, 99,
  'bản KV MỚI HƠN phải được giữ — chạy lại bước 2 không được kéo lùi người đang đọc');

/* ── 7. bước 3: đổi chủ bình luận / đánh giá / phiếu ──────────────────── */
const whoAOld = UID.voteWho(OLD_A), whoANew = UID.voteWho(NEW_A);
const e2 = env();
await UID.buildUidMap(e2);
await UID.learnUidMapping(e2, { uid: NEW_B, email: 'b@example.com' });

await e2.CZ_KV.put('cmt:co-vo-ho', JSON.stringify([
  { id: 'c1', uid: OLD_A, name: 'A', profileId: await profileId(OLD_A), text: 'hay' },
  { id: 'c2', uid: OLD_B, name: 'B', profileId: await profileId(OLD_B), text: 'quá' },
  { id: 'c3', uid: OLD_A, name: 'khách', text: 'cũ', guest: false },
]));
await e2.CZ_KV.put('rateagg', JSON.stringify({ v: 1, m: 1, u: { ['co-vo-ho|' + whoAOld]: { s: 5, t: NOW } } }));
await e2.CZ_KV.put('stats', JSON.stringify({ items: {}, voters: { [whoAOld + '#12']: NOW, ['a:abc']: NOW } }));

const dry = await UID.rewriteOwners(e2, { dryRun: true });
assert.equal(dry.ok, true);
assert.equal(dry.rates, 1, 'dryRun phải ĐẾM được 1 điểm đánh giá cần đổi');
const before = await e2.CZ_KV.get('cmt:co-vo-ho', { type: 'json' });
assert.equal(before[0].uid, OLD_A, 'dryRun KHÔNG được ghi');

const r3 = await UID.rewriteOwners(e2);
assert.equal(r3.ok, true);
assert.equal(r3.comments, 3, 'cả 3 bình luận của A (2) và B (1) đều phải đổi chủ');
const after = await e2.CZ_KV.get('cmt:co-vo-ho', { type: 'json' });
assert.equal(after[0].uid, NEW_A, 'bình luận của A nay phải thuộc uid Google của A');
assert.equal(after[1].uid, NEW_B);
assert.equal(after[0].profileId, await profileId(NEW_A), 'profileId phải tính lại theo uid mới');

const ra = await e2.CZ_KV.get('rateagg', { type: 'json' });
assert.ok(ra.u['co-vo-ho|' + whoANew], 'điểm đánh giá phải chuyển sang khoá uid mới');
assert.ok(!ra.u['co-vo-ho|' + whoAOld], 'khoá cũ phải biến mất (không để hai chủ cho một điểm)');
assert.equal(ra.u['co-vo-ho|' + whoANew].s, 5, 'điểm phải giữ nguyên giá trị');

const st = await e2.CZ_KV.get('stats', { type: 'json' });
assert.ok(st.voters[whoANew + '#12'], 'phiếu phải chuyển sang khoá uid mới');
assert.ok(st.voters['a:abc'], 'phiếu của khách ẩn danh KHÔNG được đụng tới');

/* ── 8. trạng thái cho /admin ─────────────────────────────────────────── */
const status = await UID.migrationStatus(e2);
assert.equal(status.supabaseReady, true);
assert.equal(status.uidmap.ready, true);
assert.equal(status.steps.one, 'done', 'bước 1 xong thì trạng thái phải là done');
assert.equal(status.steps.three, 'done');

console.log('ĐẠT: bảng ánh xạ uid (chặn khi thiếu người), chép tủ truyện+tiến độ theo uid mới (giữ bản mới hơn), đổi chủ bình luận/đánh giá/phiếu (không đụng phiếu khách), dryRun không ghi — và djb2/profileId trùng byte với cms.js/member-spaces.js.');

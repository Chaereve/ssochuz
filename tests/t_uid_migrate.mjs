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

/* Firebase UID có thể khác Google sub, nhưng tool import Auth giữ nguyên
   Supabase UID. Vì vậy Google identity hợp lệ được map oldUid -> oldUid; user
   không có Google identity chỉ được học sau phiên Firebase email verified. */
const ef = env();
const fm = await UID.buildUidMap(ef, { targetProvider: 'firebase' });
assert.equal(fm.mapped, 1, 'tài khoản Google được map về UID ổn định đã nhập Firebase');
assert.equal(fm.map[OLD_A].uid, OLD_A, 'không được dùng Google sub làm Firebase UID');
assert.equal(fm.missing.length, 1);
assert.equal(fm.missing[0].uid, OLD_B);
assert.equal(await UID.learnUidMapping(ef, { uid: 'firebase-b', email: 'b@example.com', emailVerified: false }, { requireVerifiedEmail: true }), false,
  'không được học mapping từ email chưa xác minh');
assert.equal(await UID.learnUidMapping(ef, { uid: 'firebase-b', email: 'b@example.com', emailVerified: true }, { requireVerifiedEmail: true }), true,
  'email Firebase đã xác minh thì mới học mapping');
assert.equal((await UID.readUidMap(ef)).map[OLD_B].uid, 'firebase-b');
const fm2 = await UID.buildUidMap(ef, { targetProvider: 'firebase' });
assert.equal(fm2.map[OLD_B].uid, 'firebase-b', 'rerunning the Firebase map must preserve verified mappings');
assert.equal(fm2.missing.length, 0, 'all users are linked after verified Firebase login for the account without Google identity');
const blockedSwitch = await UID.remainWork(ef);
assert.equal(blockedSwitch.xong, false, 'provider switch must stay blocked until every existing Supabase UID is linked');
assert.equal(blockedSwitch.buoc, 2, 'sau khi UID map đủ, chuyển provider vẫn bị khóa cho tới khi bước 2 hoàn tất');
const spacesCompleteEnv = { CZ_KV:new FakeKV(), FIREBASE_PROJECT_ID:'ssochuz-userdata' };
await spacesCompleteEnv.CZ_KV.put('uidmap', JSON.stringify({ ready:true, map:{ [OLD_A]:{ uid:OLD_A } }, missing:[] }));
await spacesCompleteEnv.CZ_KV.put('sbmirror', JSON.stringify({ personalFinished:true, ownersAt:NOW,
  spacesFinished:true, spacesDone:1, spacesTotal:1 }));
assert.equal((await UID.remainWork(spacesCompleteEnv)).xong, true,
  'spacesFinished is the authoritative completion flag written by step 4 and must unlock provider');
const bulkEnv = { CZ_KV:new FakeKV(), FIREBASE_PROJECT_ID:'ssochuz-userdata' };
await bulkEnv.CZ_KV.put('sbmirror', JSON.stringify({ bulkFirebaseComplete:true, bulkFirebaseProjectId:'ssochuz-userdata' }));
assert.equal((await UID.remainWork(bulkEnv)).xong, true, 'owner-run bulk migration marker unlocks provider only for the configured Firebase project');
assert.equal((await UID.remainWork({ ...bulkEnv, FIREBASE_PROJECT_ID:'wrong-project' })).xong, false, 'wrong Firebase project must not unlock provider');

/* ── 3. bước 2 KHÔNG được chép sai người chưa ánh xạ ────────────────────
   (Đổi hành vi 05/12/2026: chặn cả lượt vì một người là sai về dùng được —
   một người đăng nhập email OTP là cả trăm người khác không chép được gì.
   Nay: chép người đã ánh xạ, BỎ QUA người chưa, báo tên họ. Điều bất biến
   cần khoá là KHÔNG rơi dữ liệu vào khoá của người khác.) */
const partial = await UID.migratePersonal(e);
assert.equal(partial.ok, true, 'bước 2 vẫn phải chạy cho những người ĐÃ ánh xạ');
assert.equal(partial.people, 1, 'chỉ có A ánh xạ được ⇒ chỉ chép A');
assert.ok(partial.waitingCount >= 1, 'phải BÁO còn người chưa ánh xạ, không im lặng bỏ qua');
const onlyA = await e.CZ_KV.get('pdata:' + NEW_A, { type: 'json' });

/* Cursor phân trang phải tiến lên sau mỗi batch, không chọn lại 40 UID đầu. */
const paged = env();
await paged.CZ_KV.put('uidmap', JSON.stringify({ ready:true, map:{
  [OLD_A]:{ uid:NEW_A, email:'a@example.com' },
  [OLD_B]:{ uid:NEW_B, email:'b@example.com' },
}, missing:[] }));
const page1 = await UID.migratePersonal(paged, { limit:1 });
assert.equal(page1.done, false, 'batch đầu còn người phía sau');
assert.equal(page1.upcoming, 1);
assert.ok(await paged.CZ_KV.get('pdata:' + NEW_A, { type:'json' }), 'batch đầu chép UID đầu');
assert.equal(await paged.CZ_KV.get('pdata:' + NEW_B, { type:'json' }), null, 'batch đầu không nhảy sang UID sau');
const page2 = await UID.migratePersonal(paged, { limit:1 });
assert.equal(page2.done, true, 'batch sau phải tiến tới hết danh sách');
assert.equal(page2.upcoming, 0);
assert.ok(await paged.CZ_KV.get('pdata:' + NEW_B, { type:'json' }), 'batch sau chép UID kế tiếp');
const legacyCursor = env();
await legacyCursor.CZ_KV.put('uidmap', JSON.stringify({ ready:true, map:{
  [OLD_A]:{ uid:NEW_A, email:'a@example.com' },
  [OLD_B]:{ uid:NEW_B, email:'b@example.com' },
}, missing:[] }));
await legacyCursor.CZ_KV.put('sbmirror', JSON.stringify({ personalDone:1, personalTotal:2 }));
const legacyFirst = await UID.migratePersonal(legacyCursor, { limit:1 });
assert.equal(legacyFirst.details[0].uid, NEW_A,
  'legacy unsorted cursor must reset instead of skipping users in the newly sorted order');
assert.equal((await legacyCursor.CZ_KV.get('sbmirror', { type:'json' })).personalCursorVersion, 1);
assert.ok(onlyA, 'A phải được chép');
for (const k of (await e.CZ_KV.list({ prefix: 'pdata:' })).keys) {
  assert.ok(!k.name.includes(NEW_B),
    'TUYỆT ĐỐI không được tạo tủ truyện cho người chưa ánh xạ (B) — đó là gán dữ liệu của người khác');
}

/* chưa ai ánh xạ được ⇒ mới là vướng thật */
const e0 = env();
await e0.CZ_KV.put('uidmap', JSON.stringify({ ready: false, map: {}, missing: [{ uid: 'x', email: 'y@z' }] }));
const none = await UID.migratePersonal(e0);
assert.equal(none.ok, false, 'chưa ai ánh xạ được thì phải báo vướng, không chạy rỗng');

/* ── 4. học ánh xạ khi B đăng nhập Google lần đầu ──────────────────────── */
const learned = await UID.learnUidMapping(e, { uid: NEW_B, email: 'b@example.com', name: 'Người B' });
assert.equal(learned, true, 'B đăng nhập Google bằng email đã biết ⇒ phải điền được vào bảng ánh xạ');
const doc = await UID.readUidMap(e);
assert.equal(doc.ready, true, 'học xong thì ready phải là true');
assert.equal(doc.map[OLD_B].uid, NEW_B, 'ánh xạ mới phải trỏ uid Google của B');

/* ── 5. bước 2: chép tủ truyện + tiến độ theo uid MỚI ─────────────────── */
/* lúc này bảng ánh xạ đã đủ (học xong ở bước 4 phía trên) */
const m2 = await UID.migratePersonal(e, { dryRun: true, force: true });
assert.equal(m2.ok, true);
assert.equal(m2.dryRun, true);
assert.equal(m2.people, 2, 'hai người, hai uid mới');

const m2b = await UID.migratePersonal(e, { force: true });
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

/* ── 8b. bước 3 phải TỰ PHỤC HỒI và LÙI ĐƯỢC ──────────────────────────── */
/* Hai điều khoá:
     · KV ghi hỏng một bộ ⇒ các bộ khác vẫn phải xong, và lỗi được BÁO (không
       im lặng) — nếu không, nửa dữ liệu đã đổi mà admin tưởng đã xong;
     · bước 3 ghi sổ để LÙI được — đổi chủ là thao tác không hoàn tác tự nhiên. */
const e6 = env();
await UID.buildUidMap(e6);
await UID.learnUidMapping(e6, { uid: NEW_B, email: 'b@example.com' });
await e6.CZ_KV.put('cmt:bo-1', JSON.stringify([{ id: 'x1', uid: OLD_A, name: 'A', text: 'một' }]));
await e6.CZ_KV.put('cmt:bo-2', JSON.stringify([{ id: 'x2', uid: OLD_A, name: 'A', text: 'hai' }]));

/* cho lần ghi 'cmt:bo-2' hỏng */
const realPut = e6.CZ_KV.put.bind(e6.CZ_KV);
e6.CZ_KV.put = async (k, v) => { if (k === 'cmt:bo-2') throw new Error('KV ghi lỗi (giả lập)'); return realPut(k, v); };
const r6 = await UID.rewriteOwners(e6);
e6.CZ_KV.put = realPut;
assert.equal(r6.ok, true, 'ghi hỏng một bộ KHÔNG được làm hỏng cả lượt');
assert.equal(r6.comments, 2, 'cả hai bình luận đều được tính đã đổi');
assert.equal((r6.failed || []).length, 1, 'bộ ghi hỏng phải nằm trong `failed` — im lặng là admin tưởng xong');
assert.equal(r6.failed[0].key, 'cmt:bo-2');
const b1 = await e6.CZ_KV.get('cmt:bo-1', { type: 'json' });
assert.equal(b1[0].uid, NEW_A, 'bộ ghi được thì phải đổi thật');
const b2 = await e6.CZ_KV.get('cmt:bo-2', { type: 'json' });
assert.equal(b2[0].uid, OLD_A, 'bộ ghi hỏng thì phải GIỮ NGUYÊN mã cũ, không nửa vời');

/* chạy lại sau khi ghi được ⇒ phần còn lại xong */
const r6b = await UID.rewriteOwners(e6);
assert.equal(r6b.comments, 1, 'chạy lại chỉ đổi phần còn sót');
const b2b = await e6.CZ_KV.get('cmt:bo-2', { type: 'json' });
assert.equal(b2b[0].uid, NEW_A, 'bấm lại phải xong nốt');
assert.equal(r6b.comments + r6.comments, 3, 'không được đổi lặp một bình luận hai lần');

/* lùi được */
const log6 = await e6.CZ_KV.get('uidlog', { type: 'json' });
assert.ok(log6 && log6.items.length >= 2, 'bước 3 phải ghi sổ đổi chủ để lùi được');
const undo = await UID.undoOwnerRewrite(e6);
assert.equal(undo.ok, true);
assert.ok(undo.undone >= 2, 'phải lùi được ít nhất 2 bình luận');
const b1u = await e6.CZ_KV.get('cmt:bo-1', { type: 'json' });
assert.equal(b1u[0].uid, OLD_A, 'lùi xong phải về chủ cũ');
assert.equal(b1u[0].profileId, await profileId(OLD_A), 'profileId cũng phải về chủ cũ');
/* lùi lần hai không làm gì (tránh quay về trạng thái sai) */
const undo2 = await UID.undoOwnerRewrite(e6);
assert.equal(undo2.undone, 0, 'lùi hai lần không được đổi tiếp');

/* ── 9. bước 4: chuyển hồ sơ thành viên (Durable Object) ──────────────── */
/* Hồ sơ nằm trong "phòng" đặt tên bằng profileId(uid). Đổi uid ⇒ đổi tên
   phòng ⇒ hồ sơ thành người mới. Ba điều phải khoá:
     · chuyển được hồ sơ từ phòng cũ sang phòng mới;
     · KHÔNG ghi đè hồ sơ mà người đó đã tạo ở phòng mới (ý muốn hiện tại);
     · người chưa có hồ sơ không bị tạo phòng rỗng rồi báo "đã chuyển". */
const spaces = new Map();   /* id → { profile, shelves } */
const mkNS = () => ({
  idFromName: (n) => n,
  get: (id) => ({
    async fetch(req) {
      const doc = spaces.get(id);
      if (req.method === 'GET') {
        if (!doc) return new Response(JSON.stringify({ error: 'chưa tạo' }), { status: 404 });
        return new Response(JSON.stringify(doc), { status: 200 });
      }
      const body = await req.json();
      spaces.set(id, body);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  }),
});
const e4 = env();
e4.MEMBER_SPACES = mkNS();
await UID.buildUidMap(e4);
await UID.learnUidMapping(e4, { uid: NEW_B, email: 'b@example.com', name: 'Người B' });
const oldIdA = await UID.profileIdOf(OLD_A), newIdA = await UID.profileIdOf(NEW_A);
spaces.set(oldIdA, { profile: { name: 'Người A', bio: 'thích truyện', avatar: '', avatarOff: false }, shelves: [{ id: 's1', visibility: 'public', items: ['co-vo-ho'] }] });
/* B chưa có hồ sơ ở phòng cũ */
const s4dry = await UID.migrateSpaces(e4, { dryRun: true });
assert.equal(s4dry.ok, true);
assert.equal(s4dry.moved, 1, 'dryRun phải đếm được 1 hồ sơ cần chuyển');
assert.equal(spaces.get(newIdA), undefined, 'dryRun không được ghi');

const s4 = await UID.migrateSpaces(e4);
assert.equal(s4.moved, 1, 'phải chuyển hồ sơ của A');
assert.ok(spaces.get(newIdA), 'phòng MỚI phải có hồ sơ');
assert.equal(spaces.get(newIdA).profile.name, 'Người A', 'tên phải giữ nguyên');
assert.equal(spaces.get(newIdA).shelves[0].items[0], 'co-vo-ho', 'tủ sách công khai phải đi theo');
assert.ok(spaces.get(oldIdA), 'phòng CŨ phải còn (lùi được), không xoá');
assert.equal(spaces.size >= 2, true);
assert.equal(spaces.get(await UID.profileIdOf(NEW_B)), undefined,
  'người CHƯA có hồ sơ không được bị tạo phòng rỗng rồi báo đã chuyển');

/* ── ca BẢN NHÁP: GET /owner không báo 404 khi phòng trống, nó trả hồ sơ
   "Bạn đọc" để giao diện có cái hiện. Tin `r.ok === true` là tạo hồ sơ rỗng
   cho MỌI người dùng và báo "đã chuyển" trong khi chẳng có gì để chuyển. ── */
const eDraft = env();
eDraft.MEMBER_SPACES = {
  idFromName: (n) => n,
  get: (id) => ({
    async fetch(req) {
      if (req.method === 'GET') {
        /* phòng trống ⇒ Durable Object trả bản nháp, KHÔNG 404 */
        return new Response(JSON.stringify({ profile: { name: 'Bạn đọc', bio: '', avatar: '', avatarOff: false }, shelves: [] }), { status: 200 });
      }
      /* nếu bị ghi thì đánh dấu để test phát hiện */
      eDraft.__wrote = (eDraft.__wrote || 0) + 1;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  }),
};
await UID.buildUidMap(eDraft);
await UID.learnUidMapping(eDraft, { uid: NEW_B, email: 'b@example.com' });
const sD = await UID.migrateSpaces(eDraft);
if ((sD.moved || 0) > 0) {
  console.error('✗ LỖI: chuyển ' + sD.moved + ' "hồ sơ" trong khi mọi phòng đều trống — đang coi bản nháp "Bạn đọc" là hồ sơ thật.');
  process.exit(1);
}
if (eDraft.__wrote) {
  console.error('✗ LỖI: đã GHI ' + eDraft.__wrote + ' hồ sơ rỗng sang phòng mới — mọi người dùng sẽ thấy hồ sơ rác.');
  process.exit(1);
}
if (sD.ok && (sD.empty || 0) < 1) {
  console.error('✗ LỖI: phải báo rõ số người CHƯA có hồ sơ (empty), nhận: ' + JSON.stringify(sD).slice(0, 160));
  process.exit(1);
}

/* chạy lại: không làm lại việc cũ */
const s4again = await UID.migrateSpaces(e4);
assert.equal(s4again.doneThisRun, 0, 'chạy lại không được làm lại người đã chuyển');

/* người đã tạo hồ sơ mới ⇒ KHÔNG ghi đè */
const e5 = env();
e5.MEMBER_SPACES = mkNS();
await UID.buildUidMap(e5);
await UID.learnUidMapping(e5, { uid: NEW_B, email: 'b@example.com' });
const nIdA = await UID.profileIdOf(NEW_A);
spaces.set(await UID.profileIdOf(OLD_A), { profile: { name: 'Tên cũ', bio: '', avatar: '' }, shelves: [] });
spaces.set(nIdA, { profile: { name: 'Tên MỚI do người đó tự đặt', bio: '', avatar: '' }, shelves: [] });
const s5 = await UID.migrateSpaces(e5);
assert.equal(spaces.get(nIdA).profile.name, 'Tên MỚI do người đó tự đặt',
  'hồ sơ người dùng đã tạo ở tài khoản mới KHÔNG được bị bản cũ ghi đè');

const st4 = await UID.migrationStatus(e5);
assert.ok(['done', 'partial', 'todo'].includes(st4.steps.four), 'trạng thái phải có bước 4');

console.log('ĐẠT: bảng ánh xạ uid (chặn khi thiếu người), chép tủ truyện+tiến độ theo uid mới (giữ bản mới hơn), đổi chủ bình luận/đánh giá/phiếu (không đụng phiếu khách), dryRun không ghi — djb2/profileId trùng byte với cms.js/member-spaces.js, và bước 4 chuyển hồ sơ thành viên mà không ghi đè hồ sơ mới.');

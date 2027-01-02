/* ============================================================================
   t_poll_api.mjs · API bình chọn truyện lên kệ qua CHÍNH worker/cms.js
   (KV giả trong RAM + binding POLL_DO giả chạy PollHub thật bằng node:sqlite
   — cùng cách tests/fake_stats_do.mjs giả STATS_DO cho t_worker/t_stats_do).

   Soi: trạng thái trống khi chưa có đợt · khoá quản trị cho mọi đường
   /api/poll/admin/* · join bìa thật từ registry theo storyId · phiếu bị ẩn
   trước khi bầu (after_vote) · bầu xong thấy myBallot · bầu trùng 409 ·
   đề xuất trùng với KHO TRUYỆN (dup-library) · đề xuất mới lên đầu danh sách.

   Chạy:  node tests/t_poll_api.mjs   (npm test cũng gọi bài này)
============================================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeSql } from './fake_stats_do.mjs';
import { PollHub } from '../worker/poll-hub.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;

/* KV giả (thuần tối thiểu cho các khoá bài này đọc) */
class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, opt) {
    const v = this.m.get(k);
    if (v === undefined) return null;
    if (opt && opt.type === 'json') { try { return JSON.parse(v); } catch (e) { return null; } }
    return v;
  }
  async getWithMetadata(k, opt) {
    const v = this.m.get(k);
    if (v === undefined) return { value: null, metadata: null };
    return { value: opt && opt.type === 'json' ? JSON.parse(v) : v, metadata: null };
  }
  async put(k, v) { this.m.set(k, String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = '', limit = 1000, cursor } = {}) {
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    const start = cursor ? all.indexOf(cursor) + 1 : 0;
    const keys = all.slice(start, start + limit).map((name) => ({ name, metadata: null }));
    return { keys, list_complete: start + limit >= all.length, cursor: undefined };
  }
}

/* Binding POLL_DO giả: chạy PollHub THẬT trên node:sqlite trong bộ nhớ */
function makePollBinding() {
  const sql = makeSql();
  const state = {
    storage: {
      sql,
      transactionSync(fn) {
        sql.raw.exec('BEGIN');
        try { fn(); sql.raw.exec('COMMIT'); } catch (e) { sql.raw.exec('ROLLBACK'); throw e; }
      },
    },
  };
  const hub = new PollHub(state, {});
  return {
    sql,
    ns: {
      idFromName: (n) => n,
      get: () => ({ fetch: (req) => hub.fetch(req) }),
    },
  };
}

const kv = new FakeKV();
const ADMIN = 'khoa-quan-tri-dai-cho-du-24-ky-tu';
const poll = makePollBinding();
const env = {
  ADMIN_KEY: ADMIN, CZ_KV: kv, POLL_DO: poll.ns,
  ALLOW_ORIGIN: 'https://web.test', BLOG: 'https://chuseoz.blogspot.com',
  SESSION_SECRET: 'session-secret-dai-hon-32-ky-tu-cho-chac',
};

/* Registry thật tối giản: 2 bộ công khai + 1 bộ private (không được lọt vào
   existingLibraryTitles). */
await kv.put('registry', JSON.stringify({
  lib: [
    {
      slug: 'busaba-book', title: 'Busaba Lạc Lối Giữa Đêm Trăng', author: 'Jay_Jaylix',
      thumb: 'https://img.example/busaba.jpg', year: 2025, genre: ['Lãng mạn', 'Cổ trang'],
      is18: false, syn: 'Hook bìa Busaba', synFull: 'Văn án đầy đủ Busaba.',
      status: 'Hoàn thành',
    },
    {
      slug: 'mermaid-book', title: 'My Mermaid: Ôm Trọn Tiểu Nhân Ngư', author: 'Nalin Thara',
      thumb: 'https://img.example/mermaid.jpg', year: 2026, genre: ['Kỳ ảo'],
      is18: true, syn: 'Hook tiên cá', synFull: 'Văn án tiên cá.', status: 'Đang tiến hành',
    },
    { slug: 'private-book', title: 'Truyện Riêng Tư', visibility: 'private', status: 'Hoàn thành' },
  ],
}));

const waits = [];
const ctx = { waitUntil: (p) => waits.push(Promise.resolve(p)) };
async function call(method, p, { body, headers = {}, token } = {}) {
  const h = Object.assign({ origin: 'https://web.test', 'user-agent': 'poll-test-agent' }, headers);
  if (body !== undefined) h['content-type'] = 'application/json';
  const req = new Request('https://cms.test' + p, {
    method, headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
    cf: { /* Worker thật có cf-connecting-ip; bản giả đặt IP qua header riêng dưới */ },
  });
  /* node:fetch bỏ qua thuộc tính cf — IP đi qua x-forwarded-for (clientIp dự phòng) */
  req.headers.set('x-forwarded-for', '203.0.113.7');
  let res;
  try { res = await worker.fetch(req, env, ctx); }
  catch (e) {
    await Promise.all(waits.splice(0));
    return { status: 500, body: { ok: false, error: 'worker ném lỗi: ' + e.message } };
  }
  await Promise.all(waits.splice(0));
  const j = await res.json().catch(() => null);
  return { status: res.status, body: j };
}
const ADMH = { 'x-admin-key': ADMIN };
/* Phiên đăng nhập giả đúng định dạng Worker (HS256 + SESSION_SECRET của env) —
   bầu phiếu giờ chỉ dành cho tài khoản đã xác thực. */
const _b64u = (buf) => Buffer.from(buf).toString('base64url');
async function sessionToken(uid) {
  const now = Math.floor(Date.now() / 1000);
  const data = _b64u(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))) + '.'
    + _b64u(Buffer.from(JSON.stringify({ uid, email: '', name: '', picture: '', iat: now, exp: now + 3600 })));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return data + '.' + _b64u(new Uint8Array(sig));
}
const authH = async (uid) => ({ authorization: 'Bearer ' + (await sessionToken(uid)) });
const AUTH1 = await authH('user-tok1');
const fail = [];
const ck = (name, ok, got) => { if (!ok) fail.push(name + ' got=' + JSON.stringify(got)?.slice(0, 300)); };
const future = new Date(Date.now() + 11 * 86400000).toISOString();

/* ---- chưa có đợt: thân thiện (200 + campaign null), vẫn có danh sách kho để chống trùng ---- */
let r = await call('GET', '/api/poll/current?token=tok0');
ck('chưa có đợt ⇒ 200 campaign null', r.status === 200 && r.body.campaign === null && r.body.nominees.length === 0, r.body);
ck('existingLibraryTitles từ registry (bỏ bộ private)',
  r.body.existingLibraryTitles?.length === 2 &&
  r.body.existingLibraryTitles[0].url === '/truyen/busaba-book' &&
  !r.body.existingLibraryTitles.some((t) => t.title === 'Truyện Riêng Tư'), r.body.existingLibraryTitles);

/* ---- khoá quản trị ---- */
r = await call('POST', '/api/poll/admin/campaign', { body: { campaign: { id: 'c1' } } });
ck('admin không khoá ⇒ 401', r.status === 401, r.body);
r = await call('POST', '/api/poll/admin/campaign', { body: { campaign: { id: 'x' } }, headers: { 'x-admin-key': 'sai-khoa' } });
ck('admin khoá sai ⇒ 401', r.status === 401, r.body);

/* ---- tạo đợt + ứng viên gắn bộ thật ---- */
r = await call('POST', '/api/poll/admin/campaign', {
  body: { campaign: { id: 'c1', label: 'Đợt 01/2027', maxVotesPerUser: 3, endsAt: future, showResultsMode: 'after_vote', autoPublishNomination: true, status: 'active' } },
  headers: ADMH,
});
ck('tạo đợt bằng X-Admin-Key', r.status === 200 && r.body.campaign?.id === 'c1', r.body);
r = await call('POST', '/api/poll/admin/nominee-add', {
  body: { nominee: { campaignId: 'c1', storyId: 'busaba-book', title: 'Busaba Lạc Lối Giữa Đêm Trăng' } },
  headers: ADMH,
});
ck('thêm ứng viên storyId', r.status === 201, r.body);
const busabaId = r.body.nominee.id;
r = await call('POST', '/api/poll/admin/nominee-add', {
  body: { nominee: { campaignId: 'c1', storyId: 'mermaid-book', title: 'My Mermaid: Ôm Trọn Tiểu Nhân Ngư' } },
  headers: ADMH,
});
const mermaidId = r.body.nominee.id;
ck('thêm ứng viên thứ hai', r.status === 201, r.body);

/* ---- current: join bìa thật + ẩn phiếu ---- */
r = await call('GET', '/api/poll/current?token=tok1');
ck('current có đợt c1', r.body.campaign?.label === 'Đợt 01/2027' && r.body.nominees.length === 2, r.body.campaign);
const bus = r.body.nominees.find((n) => n.id === busabaId);
ck('join bìa thumb từ registry', bus.coverUrl === 'https://img.example/busaba.jpg', bus);
ck('join văn án synFull + tác giả + năm + tags + url',
  bus.synopsis === 'Văn án đầy đủ Busaba.' && bus.author === 'Jay_Jaylix' && bus.year === 2025 &&
  Array.isArray(bus.tags) && bus.tags[0] === 'Lãng mạn' && bus.url === '/truyen/busaba-book', bus);
const mer = r.body.nominees.find((n) => n.id === mermaidId);
ck('join cờ 18+ từ is18', mer.isAdult === true, mer);
ck('after_vote: votes bị gỡ trước khi bầu', r.body.showResults === false && r.body.nominees.every((n) => n.votes === null), r.body.nominees.map((n) => n.votes));

/* ---- chưa đăng nhập ⇒ 401 login-required (vote chỉ cho tài khoản) ---- */
{
  const g = await call('POST', '/api/poll/vote', { body: { campaignId: 'c1', allocations: { [busabaId]: 1 }, voterToken: 'tok-guest' } });
  ck('chưa đăng nhập ⇒ 401 login-required', g.status === 401 && g.body.code === 'login-required', g.body);
  const bad = await call('POST', '/api/poll/vote', {
    body: { campaignId: 'c1', allocations: { [busabaId]: 1 }, voterToken: 'tok-guest' },
    headers: { authorization: 'Bearer token-rac' },
  });
  ck('token rác ⇒ 401 login-required', bad.status === 401 && bad.body.code === 'login-required', bad.body);
}

/* ---- bầu 2 phiếu dồn một bộ (đã đăng nhập) ---- */
r = await call('POST', '/api/poll/vote', {
  headers: AUTH1,
  body: { campaignId: 'c1', allocations: { [busabaId]: 2, [mermaidId]: 1 }, note: 'hai bộ đều thích', voterToken: 'tok1' },
});
ck('bầu ok + mở kết quả', r.status === 200 && r.body.ok && r.body.showResults === true, r.body);
ck('số phiếu sau bầu đúng', r.body.nominees.find((n) => n.id === busabaId)?.votes === 2 && r.body.voterCount === 1, r.body.nominees);

/* cùng tài khoản ⇒ GET current thấy myBallot (định danh theo uid) */
r = await call('GET', '/api/poll/current?token=tok1', { headers: AUTH1 });
ck('myBallot theo tài khoản', r.body.myBallot?.allocations?.[busabaId] === 2 && r.body.myBallot?.note === 'hai bộ đều thích' && r.body.loggedIn === true, r.body.myBallot);
/* khách chưa đăng nhập ⇒ không có myBallot dù mang cùng voterToken cũ */
r = await call('GET', '/api/poll/current?token=tok1');
ck('khách chưa đăng nhập: loggedIn false + myBallot null', r.body.loggedIn === false && r.body.myBallot === null, r.body);
r = await call('GET', '/api/poll/current?token=tok1', { headers: AUTH1 });
ck('thấy lại kết quả sau khi bầu', r.body.showResults === true && r.body.totalVotes === 3, r.body.totalVotes);

/* bầu trùng cùng tài khoản ⇒ 409 — kể cả khi đổi voterToken (định danh là uid) */
r = await call('POST', '/api/poll/vote', { headers: AUTH1, body: { campaignId: 'c1', allocations: { [busabaId]: 1 }, voterToken: 'tok1' } });
ck('bầu trùng 409 already-voted', r.status === 409 && r.body.code === 'already-voted', r.body);
r = await call('POST', '/api/poll/vote', { headers: AUTH1, body: { campaignId: 'c1', allocations: { [busabaId]: 1 }, voterToken: 'tok-xoay-khac' } });
ck('đổi voterToken cùng tài khoản vẫn 409', r.status === 409 && r.body.code === 'already-voted', r.body);

/* đợt không tồn tại ⇒ 404 rõ ràng */
r = await call('POST', '/api/poll/vote', { headers: AUTH1, body: { campaignId: 'khong-co', allocations: { x: 1 }, voterToken: 'tok9' } });
ck('đợt lạ 404 no-campaign', r.status === 404 && r.body.code === 'no-campaign', r.body);

/* ---- đề xuất: trùng kho truyện (không dấu) ⇒ dup-library; mới ⇒ lên đầu ---- */
r = await call('POST', '/api/poll/nominate', { body: { campaignId: 'c1', title: 'busaba lac loi giua dem trang', voterToken: 'tok2' } });
ck('trùng kho truyện ⇒ 409 dup-library + url đọc ngay',
  r.status === 409 && r.body.code === 'dup-library' && r.body.existing?.url === '/truyen/busaba-book', r.body);
r = await call('POST', '/api/poll/nominate', { body: { campaignId: 'c1', title: 'Mùa hè không tên', authorOrLink: 'https://example.com/mua-he', voterToken: 'tok2' } });
ck('đề xuất mới 201', r.status === 201 && r.body.nominee?.source === 'community' && r.body.nominee?.referenceUrl === 'https://example.com/mua-he', r.body);
r = await call('GET', '/api/poll/current?token=tok3');
ck('đề cử mới lên ĐẦU danh sách công khai', r.body.nominees[0]?.title === 'Mùa hè không tên', r.body.nominees.map((n) => n.title));
ck('người lạ vẫn không thấy phiếu', r.body.showResults === false && r.body.nominees.every((n) => n.votes === null));

/* đề xuất trùng ngay trong đợt (server DO chặn) */
r = await call('POST', '/api/poll/nominate', { body: { campaignId: 'c1', title: 'MUA HE KHÔNG TÊN', voterToken: 'tok4' } });
ck('trùng trong đợt ⇒ 409 dup-nominee', r.status === 409 && r.body.code === 'dup-nominee', r.body);

/* ---- admin results: đủ phiếu + lời nhắn, cần khoá ---- */
r = await call('GET', '/api/poll/admin/results?campaignId=c1');
ck('results không khoá ⇒ 401', r.status === 401, r.body);
r = await call('GET', '/api/poll/admin/results?campaignId=c1', { headers: ADMH });
ck('results đủ ballots + lời nhắn',
  r.body.ballots?.length === 1 && r.body.ballots[0].note === 'hai bộ đều thích' && r.body.voterCount === 1, r.body.ballots);
ck('results thấy votes kể cả khi công khai đang ẩn',
  r.body.nominees.find((n) => n.id === busabaId)?.votes === 2, r.body.nominees?.map((n) => n.votes));

/* ---- daily: phiếu của hôm qua KHÔNG khoá hôm nay; reset 0h VN; voterCount = người duy nhất ---- */
{
  const vnDay = (t) => new Date(t + 7 * 3600000).toISOString().slice(0, 10);
  const today = vnDay(Date.now());
  const yesterday = vnDay(Date.now() - 86400000);
  poll.sql.exec(`UPDATE ballot SET vote_day = ? WHERE campaign_id = ?`, yesterday, 'c1');
  r = await call('GET', '/api/poll/current?token=tok1', { headers: AUTH1 });
  ck('daily/hôm trước đã bầu: myBallot hôm nay trống nhưng vẫn thấy kết quả',
    r.body.myBallot === null && r.body.hasVotedToday === false && r.body.hasVotedBefore === true
    && r.body.voteDay === today && r.body.showResults === true, r.body);
  const resetAt = Date.parse(r.body.nextVoteAt || '');
  ck('daily/nextVoteAt là 0h VN kế tiếp (17h UTC)',
    Number.isFinite(resetAt) && resetAt > Date.now() && resetAt <= Date.now() + 86400000
    && new Date(resetAt).getUTCHours() === 17 && new Date(resetAt).getUTCMinutes() === 0, r.body.nextVoteAt);
  r = await call('POST', '/api/poll/vote', { headers: AUTH1, body: { campaignId: 'c1', allocations: { [busabaId]: 1 }, voterToken: 'tok1' } });
  ck('daily/sang ngày mới bầu lại được', r.status === 200 && r.body.ok === true, r.body);
  ck('daily/voterCount vẫn 1 người duy nhất dù 2 phiếu theo ngày',
    r.body.voterCount === 1 && r.body.myBallotToday?.voteDay === today && r.body.myBallotToday?.allocations?.[busabaId] === 1, r.body);
  ck('daily/tổng phiếu cộng dồn đúng (2 cũ + 1 mới = 3 cho busaba)',
    r.body.nominees.find((n) => n.id === busabaId)?.votes === 3, r.body.nominees);
  r = await call('POST', '/api/poll/vote', { headers: AUTH1, body: { campaignId: 'c1', allocations: { [busabaId]: 1 }, voterToken: 'tok1' } });
  ck('daily/bầu lần 2 trong cùng ngày ⇒ 409', r.status === 409 && r.body.code === 'already-voted' && /ngày mai/.test(r.body.error || ''), r.body);
}

/* ---- wishlist: gửi gợi ý khi chưa có đợt + admin xem hàng chờ ---- */
r = await call('POST', '/api/poll/wishlist', { body: { title: 'Gợi Ý Qua API', authorOrLink: 'Tác Giả API', voterToken: 'tok-w1' } });
ck('wishlist qua API 201 count=1', r.status === 201 && r.body.wishlist?.requestCount === 1 && r.body.wishlist?.author === 'Tác Giả API', r.body);
r = await call('GET', '/api/poll/admin/wishlist');
ck('admin wishlist không khoá ⇒ 401', r.status === 401, r.body);
r = await call('GET', '/api/poll/admin/wishlist', { headers: ADMH });
ck('admin wishlist thấy gợi ý đã gửi', r.body.wishlist?.some((w) => w.title === 'Gợi Ý Qua API' && w.requestCount === 1), r.body);

/* ---- thiếu binding POLL_DO: 503 rõ ràng, không nuốt thành rỗng (riêng write) ---- */
const saved = env.POLL_DO;
env.POLL_DO = undefined;
r = await call('POST', '/api/poll/vote', { body: { campaignId: 'c1', allocations: { [busabaId]: 1 }, voterToken: 'tok5' } });
ck('thiếu binding ⇒ vote 503 poll-not-configured', r.status === 503 && r.body.code === 'poll-not-configured', r.body);
r = await call('POST', '/api/poll/wishlist', { body: { title: 'Gợi Ý Không Kho', voterToken: 'tok-z9' } });
ck('thiếu binding ⇒ wishlist 503 poll-not-configured', r.status === 503 && r.body.code === 'poll-not-configured', r.body);
r = await call('GET', '/api/poll/current?token=tok5');
ck('thiếu binding ⇒ current vẫn 200 trống (trang hiện chưa mở đợt)', r.status === 200 && r.body.campaign === null, r.body);
env.POLL_DO = saved;

/* ---- chống bơm phiếu: nhiều TÀI KHOẢN khác nhau từ cùng một IP vẫn bị trần theo IP ---- */
{
  const statuses = [];
  for (let i = 0; i < 35; i++) {
    const rr = await call('POST', '/api/poll/vote', {
      headers: await authH('flood-' + i),
      body: { campaignId: 'c1', allocations: { [busabaId]: 1 }, voterToken: 'flood-' + i },
    });
    statuses.push(rr.status);
  }
  ck('nhiều tài khoản từ cùng IP bị chặn 429 sau trần', statuses.includes(429) && statuses.filter((s) => s === 200).length <= 30, statuses);
}

console.log(JSON.stringify({
  errors: fail,
  checks: [
    'current trống + existingLibraryTitles (bỏ private)',
    'admin 401 khi thiếu/sai X-Admin-Key',
    'tạo đợt + nominee-add theo storyId',
    'join thumb/synFull/author/year/tags/is18/url từ registry',
    'after_vote ẩn votes → bầu 2+1 → myBallot + thấy kết quả',
    'bầu trùng 409 · đợt lạ 404',
    'daily: phiếu hôm trước không khoá hôm nay · reset 0h VN (17h UTC) · voterCount distinct · bầu lần 2 cùng ngày 409',
    'dup-library theo tên không dấu · đề xuất mới lên đầu · dup-nominee ở DO',
    'admin/results đủ phiếu + lời nhắn',
    'wishlist API 201 + admin list 401/200',
    'thiếu POLL_DO: vote 503 / current 200 trống',
    'chỉ tài khoản đăng nhập mới bầu được (401 login-required) · định danh theo uid, đổi voterToken vẫn trùng',
    'nhiều tài khoản cùng IP bị trần 30/giờ/đợt (429)',
  ],
}));
poll.sql.close();
if (fail.length) process.exit(1);

/* poll-hub.js · Durable Object SQLite "Bình chọn truyện lên kệ" (PollHub).
   Binding POLL_DO (migration poll-hub-v1); cms.js gọi qua fetch nội bộ, trình
   duyệt không gọi thẳng. Thiếu binding ⇒ /api/poll/* 503. Hợp đồng chi tiết:
   worker/POLL.md.
   Ba điều bắt buộc khi sửa:
     1. Không alarm — xong trong request rồi ngủ (0 GB-s).
     2. Không đệm phiếu trong RAM — mọi thay đổi là SQL trong transaction.
     3. Một object duy nhất idFromName('poll') để cộng phiếu tuần tự hoá. */

/* Bỏ dấu (gồm đ/Đ — NFD không tách được) + dấu câu, gộp khoảng trắng. Bản sao ở src/cz-poll.js. */
export function pollNormTitle(s) {
  return String(s || '')
    .replace(/\u0111/g, 'd').replace(/\u0110/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SHOW_MODES = ['always', 'after_vote', 'after_end'];
const MAX_ALLOC_KEYS = 20;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS campaign (
     id TEXT PRIMARY KEY,
     label TEXT NOT NULL DEFAULT '',
     max_votes INTEGER NOT NULL DEFAULT 3,
     ends_at TEXT NOT NULL DEFAULT '',
     show_mode TEXT NOT NULL DEFAULT 'after_vote',
     auto_publish INTEGER NOT NULL DEFAULT 1,
     status TEXT NOT NULL DEFAULT 'active',
     created_at TEXT NOT NULL DEFAULT ''
   )`,
  `CREATE TABLE IF NOT EXISTS nominee (
     id TEXT PRIMARY KEY,
     campaign_id TEXT NOT NULL,
     story_id TEXT NOT NULL DEFAULT '',
     source TEXT NOT NULL DEFAULT 'library',
     needs_enrich INTEGER NOT NULL DEFAULT 0,
     title TEXT NOT NULL DEFAULT '',
     norm_title TEXT NOT NULL DEFAULT '',
     author TEXT NOT NULL DEFAULT '',
     ref_url TEXT NOT NULL DEFAULT '',
     cover_url TEXT NOT NULL DEFAULT '',
     year INTEGER,
     tags TEXT NOT NULL DEFAULT '[]',
     is_adult INTEGER NOT NULL DEFAULT 0,
     hook TEXT NOT NULL DEFAULT '',
     synopsis TEXT NOT NULL DEFAULT '',
     votes INTEGER NOT NULL DEFAULT 0,
     status TEXT NOT NULL DEFAULT 'published',
     merged_into TEXT NOT NULL DEFAULT '',
     sort_order INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL DEFAULT ''
   )`,
  `CREATE INDEX IF NOT EXISTS nominee_camp ON nominee (campaign_id, sort_order, created_at)`,
  `CREATE INDEX IF NOT EXISTS nominee_norm ON nominee (campaign_id, norm_title)`,
  /* Bình chọn theo NGÀY (bổ sung 31/12/2026): mỗi người mỗi ngày một
     phiếu (tối đa max_votes phiếu trong phiếu đó) — UNIQUE(campaign_id,
     voter, vote_day) là hàng rào cuối cùng, kể cả khi hai request bầu cùng
     lúc lọt qua vòng kiểm tra ở trên. vote_day = ngày VN (Asia/Ho_Chi_Minh,
     UTC+7 cố định) dạng YYYY-MM-DD. */
  `CREATE TABLE IF NOT EXISTS ballot (
     id TEXT PRIMARY KEY,
     campaign_id TEXT NOT NULL,
     voter TEXT NOT NULL,
     vote_day TEXT NOT NULL DEFAULT '',
     allocations TEXT NOT NULL DEFAULT '{}',
     total INTEGER NOT NULL DEFAULT 0,
     note TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL DEFAULT '',
     UNIQUE (campaign_id, voter, vote_day)
   )`,
  /* Gợi ý truyện cho đợt tới khi trang ở trạng thái idle: trùng tên
     (không dấu) thì tăng request_count thay vì tạo mới. */
  `CREATE TABLE IF NOT EXISTS wishlist (
     id TEXT PRIMARY KEY,
     norm_title TEXT NOT NULL DEFAULT '',
     title TEXT NOT NULL DEFAULT '',
     author TEXT NOT NULL DEFAULT '',
     ref_url TEXT NOT NULL DEFAULT '',
     request_count INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL DEFAULT '',
     updated_at TEXT NOT NULL DEFAULT '',
     UNIQUE (norm_title)
   )`,
  `CREATE TABLE IF NOT EXISTS rl (
     key TEXT PRIMARY KEY,
     n INTEGER NOT NULL DEFAULT 0,
     reset_at INTEGER NOT NULL DEFAULT 0
   )`,
];

function str(v, max) {
  const s = String(v == null ? '' : v);
  return max ? s.slice(0, max) : s;
}
function clampInt(v, lo, hi, dflt) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, n));
}
function tagsOf(v) {
  if (Array.isArray(v)) return v.map((x) => str(x, 40).trim()).filter(Boolean).slice(0, 12);
  if (typeof v === 'string' && v.trim()) return v.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12);
  return [];
}
function slugOf(norm) {
  return norm.replace(/\s+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '') || 'truyen';
}

export class PollHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.sql = state.storage.sql;
    for (const q of SCHEMA) this.sql.exec(q);
    this.migrateBallotDaily();
  }
  /* Migration một lần: bảng ballot cũ (UNIQUE campaign+voter, bầu 1 lần cả đợt)
     → thêm vote_day theo ngày VN của created_at. Bảng mới đã tạo ở trên bằng
     CREATE IF NOT EXISTS nên không đụng gì khi đã có vote_day — chỉ khi
     sqlite_master còn schema cũ mới phải dựng lại bảng và chép dữ liệu. */
  migrateBallotDaily() {
    try {
      const row = this.one(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ballot'`);
      if (!row || !row.sql || /vote_day/.test(row.sql)) return;
      const createStmt = SCHEMA.find((q) => /CREATE TABLE IF NOT EXISTS ballot/.test(q));
      if (!createStmt) return;
      const oldRows = this.all(`SELECT * FROM ballot`);
      this.transact(() => {
        this.sql.exec(`ALTER TABLE ballot RENAME TO ballot_pre_daily`);
        this.sql.exec(createStmt);
        for (const b of oldRows) {
          this.sql.exec(
            `INSERT INTO ballot (id, campaign_id, voter, vote_day, allocations, total, note, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            b.id, b.campaign_id, b.voter, this.voteDayOf(b.created_at),
            b.allocations || '{}', Number(b.total) || 0, b.note || '', b.created_at || '');
        }
        this.sql.exec(`DROP TABLE ballot_pre_daily`);
      });
    } catch (e) { /* giữ nguyên trạng — phiếu cũ vẫn đọc được qua created_at */ }
  }
  /* Ngày VN (UTC+7, không DST) của một mốc thời gian → 'YYYY-MM-DD' | '' */
  voteDayOf(input) {
    const t = input instanceof Date ? input.getTime() : Date.parse(input || '');
    if (!Number.isFinite(t)) return '';
    return new Date(t + 7 * 3600000).toISOString().slice(0, 10);
  }
  todayVoteDay() { return this.voteDayOf(new Date()); }
  /* Mốc 0h VN tiếp theo (ISO UTC) — UI báo "mai quay lại" cho đúng giờ. */
  nextVoteResetIso() {
    const shifted = Date.now() + 7 * 3600000;
    const nextShifted = (Math.floor(shifted / 86400000) + 1) * 86400000;
    return new Date(nextShifted - 7 * 3600000).toISOString();
  }

  /* ---------- tiện ích ---------- */
  json(data, status = 200) {
    return Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
  }
  /* Chạy khối ghi trong MỘT transaction khi runtime hỗ trợ (Cloudflare và
     bài kiểm đều có `transactionSync`); không có thì SQL đồng bộ liên tiếp
     vẫn nguyên tử vì không có `await` nào chen giữa đọc–kiểm–ghi. */
  transact(fn) {
    const st = this.state && this.state.storage;
    if (st && typeof st.transactionSync === 'function') return st.transactionSync(fn);
    return fn();
  }
  one(sql, ...args) {
    const rows = this.sql.exec(sql, ...args).toArray();
    return rows[0] || null;
  }
  all(sql, ...args) { return this.sql.exec(sql, ...args).toArray(); }
  nowIso() { return new Date().toISOString(); }
  /* Bộ đếm chặn spam (mẫu StatsHub): trả false khi đã chạm trần trong cửa sổ. */
  rlHit(key, limit, ttlSec) {
    const now = Date.now();
    const ttl = Math.max(60, parseInt(ttlSec, 10) || 3600);
    const row = this.one(`SELECT n, reset_at FROM rl WHERE key = ?`, key);
    if (!row || row.reset_at <= now) {
      this.sql.exec(`INSERT OR REPLACE INTO rl (key, n, reset_at) VALUES (?, 1, ?)`, key, now + ttl * 1000);
      return true;
    }
    if (row.n >= limit) return false;
    this.sql.exec(`UPDATE rl SET n = n + 1 WHERE key = ?`, key);
    return true;
  }
  isEnded(c) {
    if (!c) return true;
    if (c.status === 'closed' || c.status === 'archived') return true;
    if (c.ends_at) {
      const t = Date.parse(c.ends_at);
      if (Number.isFinite(t) && Date.now() >= t) return true;
    }
    return false;
  }
  showResults(campaign, myBallot) {
    if (!campaign) return false;
    const mode = SHOW_MODES.includes(campaign.show_mode) ? campaign.show_mode : 'after_vote';
    if (mode === 'always') return true;
    if (this.isEnded(campaign)) return true;
    if (mode === 'after_vote' && myBallot) return true;
    return false;
  }
  campaignJson(c) {
    if (!c) return null;
    return {
      id: c.id, label: c.label || '',
      maxVotesPerUser: Number(c.max_votes) || 3,
      votesPerDay: Number(c.max_votes) || 3,
      dailyVoting: true,
      endsAt: c.ends_at || '', showResultsMode: c.show_mode || 'after_vote',
      autoPublishNomination: !!c.auto_publish,
      status: c.status || 'active', ended: this.isEnded(c),
      createdAt: c.created_at || '',
    };
  }
  nomineeJson(r, withVotes) {
    let tags = [];
    try { tags = JSON.parse(r.tags || '[]'); } catch (e) { tags = []; }
    return {
      id: r.id, campaignId: r.campaign_id,
      storyId: r.story_id || '',
      source: r.source || 'library',
      needsEnrich: !!r.needs_enrich,
      title: r.title || '', author: r.author || '',
      referenceUrl: r.ref_url || '', coverUrl: r.cover_url || '',
      year: r.year == null ? null : Number(r.year),
      tags: Array.isArray(tags) ? tags : [],
      isAdult: !!r.is_adult,
      hook: r.hook || '', synopsis: r.synopsis || '',
      votes: withVotes ? Math.max(0, Number(r.votes) || 0) : null,
      status: r.status || 'published',
      createdAt: r.created_at || '',
    };
  }
  currentCampaign() {
    /* Ưu tiên đợt đang active mới nhất; không có thì đợt gần nhất chưa lưu
       trữ (đã đóng vẫn hiện màn công bố); đợt archived nhường sân khấu cho
       trạng thái chưa-mở-đợt kèm khung lưu trữ. */
    return this.one(`SELECT * FROM campaign WHERE status = 'active' ORDER BY created_at DESC LIMIT 1`)
      || this.one(`SELECT * FROM campaign WHERE status != 'archived' ORDER BY created_at DESC LIMIT 1`);
  }
  ballotJson(b) {
    if (!b) return null;
    let allocations = {};
    try { allocations = JSON.parse(b.allocations || '{}'); } catch (e) { allocations = {}; }
    return {
      allocations, total: Number(b.total) || 0,
      note: b.note || '', createdAt: b.created_at || '',
      voteDay: b.vote_day || this.voteDayOf(b.created_at),
    };
  }
  /* Không day ⇒ phiếu mới nhất của người này trong đợt (để mở kết quả after_vote).
     Có day ⇒ phiếu CỦA NGÀY ĐÓ (mặc định hôm nay VN) — frontend khoá gửi phiếu
     theo phiếu hôm nay, không phải phiếu đã bầu từ hôm trước. */
  myBallotOf(campaignId, voter, day) {
    if (!campaignId || !voter) return null;
    if (day) {
      const hit = this.one(
        `SELECT * FROM ballot WHERE campaign_id = ? AND voter = ? AND vote_day = ?`,
        campaignId, voter, day);
      if (hit) return this.ballotJson(hit);
      const rows = this.all(
        `SELECT * FROM ballot WHERE campaign_id = ? AND voter = ?`, campaignId, voter);
      /* Hàng cũ sót vote_day rỗng (trước migration) mới suy ngày từ created_at;
         phiếu đã có vote_day thì đó là nguồn đúng — không được suy lại. */
      const byCreated = rows.find((r) => !r.vote_day && this.voteDayOf(r.created_at) === day);
      return byCreated ? this.ballotJson(byCreated) : null;
    }
    const b = this.one(
      `SELECT * FROM ballot WHERE campaign_id = ? AND voter = ? ORDER BY created_at DESC LIMIT 1`,
      campaignId, voter);
    return b ? this.ballotJson(b) : null;
  }
  lastClosedArchive() {
    const c = this.one(`SELECT * FROM campaign WHERE status = 'archived' ORDER BY created_at DESC LIMIT 1`);
    if (!c) return null;
    const rows = this.all(
      `SELECT * FROM nominee WHERE campaign_id = ? AND status = 'published' AND votes > 0
       ORDER BY votes DESC, sort_order ASC, created_at ASC LIMIT 5`, c.id);
    const cnt = this.one(`SELECT COUNT(*) AS n FROM nominee WHERE campaign_id = ? AND status = 'published'`, c.id);
    const tal = this.tallies(c.id);
    return {
      campaign: this.campaignJson(c),
      nominees: rows.map((r) => this.nomineeJson(r, true)),
      voterCount: tal.voterCount, totalVotes: tal.totalVotes,
      totalCandidatesCount: cnt ? Number(cnt.n) || 0 : 0,
    };
  }
  tallies(campaignId) {
    /* voterCount = người duy nhất từng bầu trong đợt (bầu nhiều ngày vẫn là
       1 người); ballotCount = tổng số phiếu theo ngày. */
    const v = this.one(`SELECT COUNT(DISTINCT voter) AS n FROM ballot WHERE campaign_id = ?`, campaignId);
    const bc = this.one(`SELECT COUNT(*) AS n FROM ballot WHERE campaign_id = ?`, campaignId);
    const t = this.one(`SELECT COALESCE(SUM(votes), 0) AS s FROM nominee WHERE campaign_id = ? AND status != 'merged'`, campaignId);
    return {
      voterCount: v ? Number(v.n) || 0 : 0,
      ballotCount: bc ? Number(bc.n) || 0 : 0,
      totalVotes: t ? Number(t.s) || 0 : 0,
    };
  }

  /* ---------- GET /current ---------- */
  handleCurrent(url) {
    const voter = url.searchParams.get('voter') || '';
    const c = this.currentCampaign();
    if (!c) {
      return this.json({
        ok: true, mode: 'idle', campaign: null, nominees: [],
        voterCount: 0, totalVotes: 0, myBallot: null, showResults: false,
        lastClosedArchive: this.lastClosedArchive(),
        myBallotToday: null, hasVotedBefore: false, hasVotedToday: false,
        voteDay: this.todayVoteDay(), nextVoteAt: this.nextVoteResetIso(), votesUsedToday: 0,
      });
    }
    const day = this.todayVoteDay();
    const mineToday = voter ? this.myBallotOf(c.id, voter, day) : null;
    const mineEver = voter ? this.myBallotOf(c.id, voter) : null;
    const show = this.showResults(c, mineEver);
    const rows = this.all(
      `SELECT * FROM nominee WHERE campaign_id = ? AND status = 'published' ORDER BY sort_order ASC, created_at ASC`, c.id);
    const tal = this.tallies(c.id);
    return this.json({
      ok: true, mode: this.isEnded(c) ? 'closed' : 'active',
      campaign: this.campaignJson(c),
      nominees: rows.map((r) => this.nomineeJson(r, show)),
      voterCount: tal.voterCount,
      totalVotes: show ? tal.totalVotes : 0,
      myBallot: mineToday,
      myBallotToday: mineToday,
      hasVotedBefore: !!mineEver, hasVotedToday: !!mineToday,
      voteDay: day, nextVoteAt: this.nextVoteResetIso(),
      votesUsedToday: mineToday ? mineToday.total : 0,
      showResults: show,
    });
  }

  /* ---------- POST /vote ---------- */
  handleVote(body) {
    const campaignId = str(body.campaignId, 80);
    const voter = str(body.voter, 200);
    const ipKey = str(body.ip, 80) || 'x';
    const note = str(body.note, 200).trim();
    const allocations = (body.allocations && typeof body.allocations === 'object') ? body.allocations : {};
    const c = campaignId ? this.one(`SELECT * FROM campaign WHERE id = ?`, campaignId) : null;
    if (!c) return this.json({ ok: false, code: 'no-campaign', error: 'Đợt bình chọn không tồn tại.' }, 404);
    if (this.isEnded(c) || c.status !== 'active') {
      return this.json({ ok: false, code: 'ended', error: 'Đợt bình chọn này đã kết thúc.' }, 409);
    }
    if (!voter) return this.json({ ok: false, code: 'no-voter', error: 'Thiếu định danh người bầu — tải lại trang rồi thử lại.' }, 400);
    const maxVotes = clampInt(c.max_votes, 1, 10, 3);
    const entries = Object.entries(allocations);
    if (!entries.length || entries.length > MAX_ALLOC_KEYS) {
      return this.json({ ok: false, code: 'bad-allocations', error: 'Chưa chọn bộ truyện nào.' }, 400);
    }
    let total = 0;
    const clean = [];
    for (const [nomId, nRaw] of entries) {
      const n = parseInt(nRaw, 10);
      if (!Number.isInteger(n) || n < 1) {
        return this.json({ ok: false, code: 'bad-allocations', error: 'Số phiếu cho mỗi bộ phải từ 1 trở lên.' }, 400);
      }
      total += n;
      clean.push([str(nomId, 120), n]);
    }
    if (total < 1 || total > maxVotes) {
      return this.json({ ok: false, code: 'bad-total', error: `Tổng phiếu mỗi ngày phải từ 1 đến ${maxVotes}.` }, 400);
    }
    for (const [nomId] of clean) {
      const r = this.one(`SELECT id, status FROM nominee WHERE id = ? AND campaign_id = ?`, nomId, c.id);
      if (!r || r.status !== 'published') {
        return this.json({ ok: false, code: 'bad-nominee', error: 'Có bộ truyện không còn trong danh sách bình chọn.' }, 400);
      }
    }
    /* Chống xoay voterToken: định danh người bầu gồm token máy tự sinh nên
       kẻ xấu có thể đổi token liên tục để bầu lại. Trần theo IP + đợt vẫn hào
       phóng cho NAT dùng chung (30 lần/giờ), nhưng chặn bơm phiếu bằng script. */
    if (!this.rlHit('vote:ip:' + c.id + ':' + ipKey, 30, 3600)) {
      return this.json({ ok: false, code: 'rate-limited', error: 'Mạng này vừa gửi quá nhiều phiếu — thử lại sau ít phút nhé.' }, 429);
    }
    /* Hàng rào cuối: kiểm + ghi trong cùng transaction. Mỗi ngày (VN) một
       phiếu — hôm nay đã gửi rồi thì chờ 0h ngày mai, không cộng dồn trong ngày. */
    const day = this.todayVoteDay();
    /** @type {{ dup?: any, mine?: any } | null} */
    let outcome = null;
    this.transact(() => {
      const mineToday = this.myBallotOf(c.id, voter, day);
      if (mineToday) { outcome = { dup: mineToday }; return; }
      const allocObj = {};
      for (const [nomId, n] of clean) {
        allocObj[nomId] = n;
        this.sql.exec(`UPDATE nominee SET votes = votes + ? WHERE id = ?`, n, nomId);
      }
      this.sql.exec(
        `INSERT INTO ballot (id, campaign_id, voter, vote_day, allocations, total, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        'bal-' + ((typeof crypto.randomUUID === 'function') ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)),
        c.id, voter, day, JSON.stringify(allocObj), total, note, this.nowIso());
      outcome = { mine: { allocations: allocObj, total, note, createdAt: this.nowIso(), voteDay: day } };
    });
    if (outcome && outcome.dup) {
      return this.json({
        ok: false, code: 'already-voted',
        error: 'Bạn đã gửi phiếu hôm nay rồi — 0h ngày mai quay lại sẽ có phiếu mới nhé.',
        myBallot: outcome.dup, myBallotToday: outcome.dup,
        hasVotedBefore: true, hasVotedToday: true,
        voteDay: day, nextVoteAt: this.nextVoteResetIso(), votesUsedToday: outcome.dup.total,
      }, 409);
    }
    const mineToday = this.myBallotOf(c.id, voter, day);
    const mineEver = this.myBallotOf(c.id, voter);
    const show = this.showResults(c, mineEver);
    const rows = this.all(
      `SELECT * FROM nominee WHERE campaign_id = ? AND status = 'published' ORDER BY sort_order ASC, created_at ASC`, c.id);
    const tal = this.tallies(c.id);
    return this.json({
      ok: true, campaign: this.campaignJson(c),
      nominees: rows.map((r) => this.nomineeJson(r, show)),
      voterCount: tal.voterCount, totalVotes: show ? tal.totalVotes : 0,
      myBallot: mineToday, myBallotToday: mineToday,
      hasVotedBefore: !!mineEver, hasVotedToday: !!mineToday,
      voteDay: day, nextVoteAt: this.nextVoteResetIso(),
      votesUsedToday: mineToday ? mineToday.total : 0,
      showResults: show,
    });
  }

  /* ---------- POST /nominate ---------- */
  uniqueNomineeId(campaignId, norm) {
    const base = 'nom-' + slugOf(norm);
    let id = base;
    let k = 2;
    while (this.one(`SELECT id FROM nominee WHERE id = ?`, id)) {
      id = base + '-' + k;
      k++;
      if (k > 99) break;
    }
    return id;
  }
  handleNominate(body) {
    const campaignId = str(body.campaignId, 80);
    const voter = str(body.voter, 200);
    const ipKey = str(body.ip, 80) || 'x';
    const title = str(body.title, 300).trim();
    const meta = str(body.authorOrLink, 200).trim();
    const c = campaignId ? this.one(`SELECT * FROM campaign WHERE id = ?`, campaignId) : null;
    if (!c) return this.json({ ok: false, code: 'no-campaign', error: 'Đợt bình chọn không tồn tại.' }, 404);
    if (this.isEnded(c) || c.status !== 'active') {
      return this.json({ ok: false, code: 'ended', error: 'Đợt bình chọn này đã kết thúc.' }, 409);
    }
    if (title.length < 2 || title.length > 120) {
      return this.json({ ok: false, code: 'bad-title', error: 'Tên truyện cần từ 2 đến 120 ký tự.' }, 400);
    }
    const norm = pollNormTitle(title);
    if (!norm) return this.json({ ok: false, code: 'bad-title', error: 'Tên truyện không hợp lệ.' }, 400);
    const dup = this.one(
      `SELECT id, title FROM nominee WHERE campaign_id = ? AND norm_title = ? AND status != 'merged' LIMIT 1`,
      c.id, norm);
    if (dup) {
      return this.json({
        ok: false, code: 'dup-nominee',
        error: 'Bộ truyện này đã có trong danh sách bình chọn.',
        existing: { id: dup.id, title: dup.title },
      }, 409);
    }
    /* Chống spam: tối đa 3 đề xuất/giờ theo cả người bầu lẫn IP (đếm lượt
       gửi hợp lệ — yêu cầu sai định dạng đã bị loại ở trên không tốn suất). */
    if (voter && !this.rlHit('nom:voter:' + voter, 3, 3600)) {
      return this.json({ ok: false, code: 'rate-limited', error: 'Bạn đã đề xuất khá nhiều — thử lại sau ít phút nhé.' }, 429);
    }
    if (!this.rlHit('nom:ip:' + ipKey, 3, 3600)) {
      return this.json({ ok: false, code: 'rate-limited', error: 'Đề xuất đang quá đông từ mạng này — thử lại sau ít phút nhé.' }, 429);
    }
    const isUrl = /^https?:\/\/\S+$/i.test(meta);
    let refUrl = '';
    let author = '';
    if (isUrl) {
      try {
        const u = new URL(meta);
        if (!u.username && !u.password) refUrl = u.href.slice(0, 500);
      } catch (e) { /* giữ rỗng */ }
      if (!refUrl) author = meta;
    } else {
      author = meta;
    }
    const head = this.one(`SELECT MIN(sort_order) AS m FROM nominee WHERE campaign_id = ?`, c.id);
    const sortOrder = (head && head.m != null ? Number(head.m) : 0) - 1; /* lên thẳng ĐẦU danh sách */
    const id = this.uniqueNomineeId(c.id, norm);
    const status = c.auto_publish ? 'published' : 'hidden';
    const needsEnrich = 1;
    this.sql.exec(
      `INSERT INTO nominee (id, campaign_id, story_id, source, needs_enrich, title, norm_title,
         author, ref_url, cover_url, year, tags, is_adult, hook, synopsis, votes, status, sort_order, created_at)
       VALUES (?, ?, '', 'community', ?, ?, ?, ?, ?, '', NULL, '[]', 0, '', '', 0, ?, ?, ?)`,
      id, c.id, needsEnrich, title, norm, author.slice(0, 200), refUrl, status, sortOrder, this.nowIso());
    const row = this.one(`SELECT * FROM nominee WHERE id = ?`, id);
    return this.json({
      ok: true,
      nominee: this.nomineeJson(row, true),
      published: status === 'published',
    }, 201);
  }

  /* ---------- POST /wishlist (gợi ý khi chưa có đợt) ---------- */
  handleWishlist(body) {
    const voter = str(body.voter, 200);
    const ipKey = str(body.ip, 80) || 'x';
    const title = str(body.title, 300).trim();
    const meta = str(body.authorOrLink, 200).trim();
    if (title.length < 2 || title.length > 120) {
      return this.json({ ok: false, code: 'bad-title', error: 'Tên truyện cần từ 2 đến 120 ký tự.' }, 400);
    }
    const norm = pollNormTitle(title);
    if (!norm) return this.json({ ok: false, code: 'bad-title', error: 'Tên truyện không hợp lệ.' }, 400);
    if (voter && !this.rlHit('wish:voter:' + voter, 3, 3600)) {
      return this.json({ ok: false, code: 'rate-limited', error: 'Bạn đã gửi khá nhiều gợi ý — thử lại sau ít phút nhé.' }, 429);
    }
    if (!this.rlHit('wish:ip:' + ipKey, 3, 3600)) {
      return this.json({ ok: false, code: 'rate-limited', error: 'Gợi ý đang quá đông từ mạng này — thử lại sau ít phút nhé.' }, 429);
    }
    const isUrl = /^https?:\/\/\S+$/i.test(meta);
    let refUrl = '';
    let author = '';
    if (isUrl) {
      try {
        const u = new URL(meta);
        if (!u.username && !u.password) refUrl = u.href.slice(0, 500);
      } catch (e) { /* giữ rỗng */ }
      if (!refUrl) author = meta;
    } else {
      author = meta;
    }
    const now = this.nowIso();
    const ex = this.one(`SELECT * FROM wishlist WHERE norm_title = ?`, norm);
    if (ex) {
      this.sql.exec(`UPDATE wishlist SET request_count = request_count + 1, updated_at = ? WHERE id = ?`, now, ex.id);
      const row = this.one(`SELECT * FROM wishlist WHERE id = ?`, ex.id);
      return this.json({ ok: true, merged: true, wishlist: {
        id: row.id, title: row.title, author: row.author, referenceUrl: row.ref_url,
        requestCount: Number(row.request_count) || 1,
      } });
    }
    let id = 'wish-' + slugOf(norm);
    let k = 2;
    while (this.one(`SELECT id FROM wishlist WHERE id = ?`, id)) { id = 'wish-' + slugOf(norm) + '-' + k; k++; if (k > 99) break; }
    this.sql.exec(
      `INSERT INTO wishlist (id, norm_title, title, author, ref_url, request_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      id, norm, title, author.slice(0, 200), refUrl, now, now);
    return this.json({ ok: true, merged: false, wishlist: {
      id, title, author: author.slice(0, 200), referenceUrl: refUrl, requestCount: 1,
    } }, 201);
  }

  /* ---------- quản trị ---------- */
  handleAdminCampaigns() {
    const rows = this.all(`SELECT * FROM campaign ORDER BY created_at DESC`);
    const list = rows.map((c) => {
      const n = this.one(`SELECT COUNT(*) AS c FROM nominee WHERE campaign_id = ? AND status != 'merged'`, c.id);
      const tal = this.tallies(c.id);
      return {
        ...this.campaignJson(c),
        nomineeCount: n ? Number(n.c) || 0 : 0,
        voterCount: tal.voterCount, totalVotes: tal.totalVotes,
      };
    });
    return this.json({ ok: true, campaigns: list });
  }
  handleAdminWishlist() {
    const rows = this.all(`SELECT * FROM wishlist ORDER BY request_count DESC, updated_at DESC`);
    return this.json({ ok: true, wishlist: rows.map((r) => ({
      id: r.id, title: r.title, author: r.author, referenceUrl: r.ref_url,
      requestCount: Number(r.request_count) || 0,
      createdAt: r.created_at || '', updatedAt: r.updated_at || '',
    })) });
  }
  handleAdminCampaign(body) {
    const src = (body.campaign && typeof body.campaign === 'object') ? body.campaign : body;
    let id = str(src.id, 80).trim();
    const label = str(src.label, 80).trim();
    const existing = id ? this.one(`SELECT * FROM campaign WHERE id = ?`, id) : null;
    if (!id) {
      const d = new Date();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      id = 'poll-' + d.getFullYear() + mm + '-' + Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, '0');
    }
    const fields = {};
    if ('label' in src) fields.label = label || (existing ? existing.label : 'Đợt bình chọn');
    if ('maxVotesPerUser' in src) fields.max_votes = clampInt(src.maxVotesPerUser, 1, 10, 3);
    if ('endsAt' in src) fields.ends_at = str(src.endsAt, 60).trim();
    if ('showResultsMode' in src) {
      const m = str(src.showResultsMode, 20);
      fields.show_mode = SHOW_MODES.includes(m) ? m : 'after_vote';
    }
    if ('autoPublishNomination' in src) fields.auto_publish = src.autoPublishNomination ? 1 : 0;
    if ('status' in src) fields.status = (src.status === 'closed' || src.status === 'archived') ? src.status : 'active';
    if (fields.ends_at && !Number.isFinite(Date.parse(fields.ends_at))) {
      return this.json({ ok: false, code: 'bad-endsat', error: 'Mốc kết thúc (endsAt) không hợp lệ.' }, 400);
    }
    if (existing) {
      const sets = Object.keys(fields);
      if (sets.length) {
        this.sql.exec(
          `UPDATE campaign SET ${sets.map((k) => k + ' = ?').join(', ')} WHERE id = ?`,
          ...sets.map((k) => fields[k]), id);
      }
    } else {
      /* Đợt mới không đặt hạn ⇒ mặc định 2 tuần. */
      const endsAtDefault = new Date(Date.now() + 14 * 86400000).toISOString();
      this.sql.exec(
        `INSERT INTO campaign (id, label, max_votes, ends_at, show_mode, auto_publish, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        fields.label || label || 'Đợt bình chọn',
        fields.max_votes != null ? fields.max_votes : 3,
        fields.ends_at || endsAtDefault,
        fields.show_mode || 'after_vote',
        fields.auto_publish != null ? fields.auto_publish : 1,
        fields.status || 'active',
        this.nowIso());
    }
    const row = this.one(`SELECT * FROM campaign WHERE id = ?`, id);
    return this.json({ ok: true, campaign: this.campaignJson(row) });
  }
  handleAdminNomineeAdd(body) {
    const src = (body.nominee && typeof body.nominee === 'object') ? body.nominee : body;
    const campaignId = str(src.campaignId || body.campaignId, 80);
    const c = campaignId ? this.one(`SELECT * FROM campaign WHERE id = ?`, campaignId) : null;
    if (!c) return this.json({ ok: false, code: 'no-campaign', error: 'Đợt bình chọn không tồn tại.' }, 404);
    const title = str(src.title, 300).trim();
    if (title.length < 2) return this.json({ ok: false, code: 'bad-title', error: 'Thiếu tên truyện.' }, 400);
    const norm = pollNormTitle(title);
    const dup = this.one(
      `SELECT id, title FROM nominee WHERE campaign_id = ? AND norm_title = ? AND status != 'merged' LIMIT 1`,
      c.id, norm);
    if (dup) {
      return this.json({
        ok: false, code: 'dup-nominee', error: 'Bộ này đã có trong đợt.',
        existing: { id: dup.id, title: dup.title },
      }, 409);
    }
    const storyId = str(src.storyId, 80).trim();
    const source = src.source === 'community' ? 'community' : 'library';
    const coverUrl = str(src.coverUrl, 1000).trim();
    const synopsis = str(src.synopsis, 5000);
    const tail = this.one(`SELECT MAX(sort_order) AS m FROM nominee WHERE campaign_id = ?`, c.id);
    const sortOrder = (tail && tail.m != null ? Number(tail.m) : -1) + 1;
    const status = (src.status === 'hidden') ? 'hidden' : 'published';
    let id = str(src.id, 120).trim();
    if (!id || this.one(`SELECT id FROM nominee WHERE id = ?`, id)) id = this.uniqueNomineeId(c.id, norm);
    const yearRaw = parseInt(src.year, 10);
    this.sql.exec(
      `INSERT INTO nominee (id, campaign_id, story_id, source, needs_enrich, title, norm_title,
         author, ref_url, cover_url, year, tags, is_adult, hook, synopsis, votes, status, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      id, c.id, storyId, source,
      (src.needsEnrich != null ? (src.needsEnrich ? 1 : 0) : ((coverUrl || synopsis) ? 0 : (source === 'community' ? 1 : 0))),
      title, norm,
      str(src.author, 200), str(src.referenceUrl, 500), coverUrl,
      Number.isFinite(yearRaw) ? yearRaw : null,
      JSON.stringify(tagsOf(src.tags)),
      src.isAdult ? 1 : 0,
      str(src.hook, 500), synopsis,
      status, sortOrder, this.nowIso());
    const row = this.one(`SELECT * FROM nominee WHERE id = ?`, id);
    return this.json({ ok: true, nominee: this.nomineeJson(row, true) }, 201);
  }
  handleAdminNomineeUpdate(body) {
    const id = str(body.id, 120);
    const patch = (body.patch && typeof body.patch === 'object') ? body.patch : {};
    const row = id ? this.one(`SELECT * FROM nominee WHERE id = ?`, id) : null;
    if (!row) return this.json({ ok: false, code: 'no-nominee', error: 'Không thấy ứng viên.' }, 404);
    const sets = {};
    if ('title' in patch) {
      const t = str(patch.title, 300).trim();
      if (t.length < 2) return this.json({ ok: false, code: 'bad-title', error: 'Tên truyện cần từ 2 ký tự.' }, 400);
      const norm = pollNormTitle(t);
      const dup = this.one(
        `SELECT id FROM nominee WHERE campaign_id = ? AND norm_title = ? AND id != ? AND status != 'merged' LIMIT 1`,
        row.campaign_id, norm, id);
      if (dup) return this.json({ ok: false, code: 'dup-nominee', error: 'Tên này trùng với ứng viên khác trong đợt.' }, 409);
      sets.title = t; sets.norm_title = norm;
    }
    if ('storyId' in patch) sets.story_id = str(patch.storyId, 80).trim();
    if ('author' in patch) sets.author = str(patch.author, 200);
    if ('referenceUrl' in patch) sets.ref_url = str(patch.referenceUrl, 500);
    if ('coverUrl' in patch) sets.cover_url = str(patch.coverUrl, 1000).trim();
    if ('year' in patch) {
      const y = parseInt(patch.year, 10);
      sets.year = Number.isFinite(y) ? y : null;
    }
    if ('tags' in patch) sets.tags = JSON.stringify(tagsOf(patch.tags));
    if ('isAdult' in patch) sets.is_adult = patch.isAdult ? 1 : 0;
    if ('hook' in patch) sets.hook = str(patch.hook, 500);
    if ('synopsis' in patch) sets.synopsis = str(patch.synopsis, 5000);
    if ('status' in patch) {
      if (patch.status !== 'published' && patch.status !== 'hidden') {
        return this.json({ ok: false, code: 'bad-status', error: 'Trạng thái chỉ gồm published/hidden (gộp trùng dùng /admin/merge).' }, 400);
      }
      sets.status = patch.status;
    }
    if ('source' in patch) sets.source = patch.source === 'community' ? 'community' : 'library';
    if ('needsEnrich' in patch) {
      sets.needs_enrich = patch.needsEnrich ? 1 : 0;
    } else if (('coverUrl' in patch && sets.cover_url) || ('synopsis' in patch && sets.synopsis)) {
      sets.needs_enrich = 0; /* bổ sung bìa/văn án xong thì hết cờ "cần bổ sung" */
    }
    const keys = Object.keys(sets);
    if (keys.length) {
      this.transact(() => {
        this.sql.exec(
          `UPDATE nominee SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE id = ?`,
          ...keys.map((k) => sets[k]), id);
      });
    }
    const fresh = this.one(`SELECT * FROM nominee WHERE id = ?`, id);
    return this.json({ ok: true, nominee: this.nomineeJson(fresh, true) });
  }
  handleAdminMerge(body) {
    const fromId = str(body.fromId, 120);
    const toId = str(body.toId, 120);
    if (!fromId || !toId || fromId === toId) {
      return this.json({ ok: false, code: 'bad-merge', error: 'Chọn hai bộ khác nhau để gộp.' }, 400);
    }
    let err = null;
    this.transact(() => {
      const from = this.one(`SELECT * FROM nominee WHERE id = ?`, fromId);
      const to = this.one(`SELECT * FROM nominee WHERE id = ?`, toId);
      if (!from || !to) { err = ['no-nominee', 'Không thấy một trong hai ứng viên.', 404]; return; }
      if (from.campaign_id !== to.campaign_id) { err = ['diff-campaign', 'Hai bộ không cùng đợt bình chọn.', 400]; return; }
      if (from.status === 'merged' || to.status === 'merged') { err = ['bad-merge', 'Một trong hai bộ đã bị gộp rồi.', 400]; return; }
      this.sql.exec(`UPDATE nominee SET votes = votes + ? WHERE id = ?`,
        Math.max(0, Number(from.votes) || 0), toId);
      this.sql.exec(`UPDATE nominee SET votes = 0, status = 'merged', merged_into = ? WHERE id = ?`,
        toId, fromId);
      /* Dồn luôn trong từng phiếu đã gửi để thẻ xác nhận của độc giả đúng. */
      const ballots = this.all(`SELECT id, allocations FROM ballot WHERE campaign_id = ?`, from.campaign_id);
      for (const b of ballots) {
        let alloc = {};
        try { alloc = JSON.parse(b.allocations || '{}'); } catch (e) { continue; }
        if (alloc[fromId] == null) continue;
        const moved = Number(alloc[fromId]) || 0;
        delete alloc[fromId];
        alloc[toId] = (Number(alloc[toId]) || 0) + moved;
        this.sql.exec(`UPDATE ballot SET allocations = ? WHERE id = ?`, JSON.stringify(alloc), b.id);
      }
    });
    if (err) return this.json({ ok: false, code: err[0], error: err[1] }, err[2]);
    const to = this.one(`SELECT * FROM nominee WHERE id = ?`, toId);
    return this.json({ ok: true, nominee: this.nomineeJson(to, true) });
  }
  handleAdminResults(url) {
    const campaignId = str(url.searchParams.get('campaignId') || '', 80);
    const c = campaignId
      ? this.one(`SELECT * FROM campaign WHERE id = ?`, campaignId)
      : this.currentCampaign();
    if (!c) return this.json({ ok: true, campaign: null, nominees: [], ballots: [], voterCount: 0, totalVotes: 0 });
    const rows = this.all(
      `SELECT * FROM nominee WHERE campaign_id = ? ORDER BY sort_order ASC, created_at ASC`, c.id);
    const ballots = this.all(
      `SELECT allocations, total, note, created_at, vote_day FROM ballot WHERE campaign_id = ? ORDER BY created_at ASC`, c.id)
      .map((b) => {
        let allocations = {};
        try { allocations = JSON.parse(b.allocations || '{}'); } catch (e) { allocations = {}; }
        return {
          allocations, total: Number(b.total) || 0, note: b.note || '', createdAt: b.created_at || '',
          voteDay: b.vote_day || this.voteDayOf(b.created_at),
        };
      });
    const tal = this.tallies(c.id);
    return this.json({
      ok: true,
      campaign: this.campaignJson(c),
      /* Trang quản trị luôn thấy số phiếu thật — kể cả ứng viên đã ẩn/đã gộp. */
      nominees: rows.map((r) => ({ ...this.nomineeJson(r, true), mergedInto: r.merged_into || '' })),
      ballots, ballotCount: tal.ballotCount,
      voterCount: tal.voterCount, totalVotes: tal.totalVotes,
    });
  }
  handleRl(body) {
    const key = str(body.key, 200);
    if (!key) return this.json({ ok: false }, 400);
    const okHit = this.rlHit(key, clampInt(body.limit, 1, 100000, 10), clampInt(body.ttl, 60, 86400, 3600));
    return this.json({ ok: okHit, n: 0 });
  }

  /* ---------- router nội bộ ---------- */
  async fetch(req) {
    try {
      const url = new URL(req.url);
      const p = url.pathname.replace(/\/+$/, '') || '/';
      if (p === '/health' && req.method === 'GET') {
        const c = this.one(`SELECT COUNT(*) AS n FROM campaign`);
        const n = this.one(`SELECT COUNT(*) AS n FROM nominee`);
        const b = this.one(`SELECT COUNT(*) AS n FROM ballot`);
        return this.json({
          ok: true, schema: 'poll-hub-v1',
          campaigns: c ? Number(c.n) || 0 : 0,
          nominees: n ? Number(n.n) || 0 : 0,
          ballots: b ? Number(b.n) || 0 : 0,
        });
      }
      if (p === '/current' && req.method === 'GET') return this.handleCurrent(url);
      if (p === '/admin/campaigns' && req.method === 'GET') return this.handleAdminCampaigns();
      if (p === '/admin/wishlist' && req.method === 'GET') return this.handleAdminWishlist();
      if (p === '/admin/results' && req.method === 'GET') return this.handleAdminResults(url);
      if (req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        if (p === '/vote') return this.handleVote(body || {});
        if (p === '/nominate') return this.handleNominate(body || {});
        if (p === '/wishlist') return this.handleWishlist(body || {});
        if (p === '/rl') return this.handleRl(body || {});
        if (p === '/admin/campaign') return this.handleAdminCampaign(body || {});
        if (p === '/admin/nominee-add') return this.handleAdminNomineeAdd(body || {});
        if (p === '/admin/nominee-update') return this.handleAdminNomineeUpdate(body || {});
        if (p === '/admin/merge') return this.handleAdminMerge(body || {});
      }
      return this.json({ ok: false, error: 'đường nội bộ không tồn tại: ' + p }, 404);
    } catch (e) {
      return this.json({ ok: false, error: 'PollHub lỗi: ' + (e && e.message ? e.message : String(e)) }, 500);
    }
  }
}

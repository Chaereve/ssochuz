/* ============================================================================
   worker/stats-hub.js · DO SQLite “Số liệu” (StatsHub)
   ----------------------------------------------------------------------------
   TRẠNG THÁI: **chưa bật**. Không có binding trong wrangler.toml, chưa có
   migration, `worker/cms.js` KHÔNG import tệp này. Đây là đường đi đã trích
   sẵn để chủ trang duyệt hướng DO (xem docs/decisions/0002-…), KHÔNG phải hạ
   tầng đang chạy.

   Vì sao cần: hạn mức KV Free là 1.000 lượt GHI/ngày; một ngày có bài mới là
   dễ chạm trần, và chạm trần thì MỌI thao tác ghi (bình luận, phiếu, lưu
   chương) lỗi tới 00:00 UTC. DO SQLite Free cho 100.000 dòng ghi/ngày — gấp
   100 lần, vẫn $0, và repo đã dùng sẵn hai DO SQLite (`PrivateBooks`,
   `MemberSpaces`) nên không thêm dịch vụ mới.

   BA ĐIỀU BẮT BUỘC, đọc trước khi bật:
     1. **KHÔNG giữ DO thức 24/7.** Một object luôn thức ≈ 11.059 GB-s/ngày,
        sát trần 13.000 GB-s của gói Free. Mọi thứ ở đây chạy theo REQUEST và
        Alarm (2 phút/lần khi còn việc); hết việc thì để object ngủ — ngủ
        KHÔNG tính GB-s.
     2. **Một object duy nhất** (`idFromName('stats')`) để gộp ghi. Object này
        là điểm tuần tự: 5.000 người/ngày vẫn thoải mái, nhưng nếu web vượt
        ~100.000 request/ngày thì phải đo lại (lúc đó nên chia theo nhóm bộ).
     3. **Đường lùi**: thiếu binding `STATS_DO` (máy dev, bài kiểm, deploy chưa
        bật) thì Worker dùng KV y như hiện nay. Bật DO là đổi CẤU HÌNH, không
        phải một lần “big bang”.

   Giao thức (JSON qua `fetch`, do `worker/cms.js` gọi):
     POST /view    { slug, n? }              → +n lượt đọc (mặc định 1)
     POST /vote    { slug, ch, who, want }   → đặt (±1) phiếu, idempotent
     POST /rate    { slug, who, stars }      → điểm sao 1..5, 0 = rút
     POST /cmt     { slug, c }               → thêm MỘT bình luận
     DELETE /cmt   { slug, id, ids? }        → xoá (kèm danh sách con nếu có)
     GET  /stats?days=45                     → khối số liệu y hệt khoá `stats` của KV
     GET  /comments?slug=&limit=&ch=         → mảng bình luận mới nhất trước
     GET  /rl?key=                           → số đếm hiện tại của cửa sổ
     POST /rl     { key, limit, ttl, inc? }  → tăng 1 và trả { ok, n }
     POST /import { stats, comments }        → nhập dữ liệu cũ từ KV (1 lần)
     GET  /health                            → { ok, schema, rows }

   Vì sao trả khối `stats` GIỐNG HỆT KV: để web, bài kiểm và trang quản trị
   không phải biết số liệu đang nằm ở đâu. Đổi hạ tầng không được đổi hình dạng
   dữ liệu mà mọi thứ khác đang đọc.
   ========================================================================== */

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS stat (
     slug TEXT PRIMARY KEY,
     base_views INTEGER NOT NULL DEFAULT 0,
     base_votes INTEGER NOT NULL DEFAULT 0,
     got_views INTEGER NOT NULL DEFAULT 0,
     got_votes INTEGER NOT NULL DEFAULT 0,
     updated_at TEXT NOT NULL DEFAULT ''
   )`,
  `CREATE TABLE IF NOT EXISTS stat_day (
     slug TEXT NOT NULL,
     day TEXT NOT NULL,
     v INTEGER NOT NULL DEFAULT 0,
     o INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (slug, day)
   )`,
  `CREATE TABLE IF NOT EXISTS voter (
     slug TEXT NOT NULL,
     vkey TEXT NOT NULL,          -- 'a:<vid>' hoặc 'g:<hash>' (+ '#<chương>')
     day TEXT NOT NULL DEFAULT '',
     at TEXT NOT NULL DEFAULT '',
     PRIMARY KEY (slug, vkey)
   )`,
  `CREATE TABLE IF NOT EXISTS chap_vote (
     slug TEXT NOT NULL,
     ch INTEGER NOT NULL,
     n INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (slug, ch)
   )`,
  `CREATE TABLE IF NOT EXISTS rating (
     slug TEXT NOT NULL,
     who TEXT NOT NULL,
     stars INTEGER NOT NULL,
     at TEXT NOT NULL DEFAULT '',
     PRIMARY KEY (slug, who)
   )`,
  `CREATE TABLE IF NOT EXISTS comment (
     id TEXT PRIMARY KEY,
     slug TEXT NOT NULL,
     ch INTEGER NOT NULL DEFAULT 0,
     parent_id TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL DEFAULT '',
     body TEXT NOT NULL               -- JSON của bình luận (y hệt phần tử trong KV)
   )`,
  `CREATE INDEX IF NOT EXISTS comment_slug ON comment (slug, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS rl (
     key TEXT PRIMARY KEY,
     n INTEGER NOT NULL DEFAULT 0,
     reset_at INTEGER NOT NULL DEFAULT 0
   )`,
];

/* Số ngày giữ chuỗi ngày — trùng DAY_KEEP của worker/cms.js (45) */
const DAY_KEEP = 45;
/* Nhịp alarm: 2 phút. Đủ nhanh để số liệu không lạc quá 2 phút, đủ thưa để
   object ngủ giữa các đợt (ngủ = không tính GB-s). */
const ALARM_MS = 120000;

export class StatsHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.sql = state.storage.sql;
    for (const q of SCHEMA) this.sql.exec(q);
    /* đệm trong RAM của CHÍNH object: gộp nhiều request thành ít dòng ghi.
       Mất khi object ngủ — chấp nhận được với lượt xem (đếm lại được), KHÔNG
       chấp nhận với bình luận (dữ liệu người gõ) nên bình luận INSERT ngay. */
    this.pending = new Map();     // slug -> { v, o }
    this.pendingN = 0;
  }

  /* ---------- tiện ích ---------- */
  json(data, status = 200) {
    return Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
  }
  day() { return new Date().toISOString().slice(0, 10); }

  /* Ghi phần đang gộp xuống SQL. Một dòng/bộ cho mỗi cụm thay đổi, cộng một
     dòng `stat_day` — thay vì ghi lại cả khối JSON như KV. */
  flushPending() {
    if (!this.pendingN) return 0;
    const day = this.day();
    let rows = 0;
    for (const [slug, d] of this.pending) {
      this.sql.exec(
        `INSERT INTO stat (slug, got_views, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(slug) DO UPDATE SET got_views = got_views + excluded.got_views, updated_at = excluded.updated_at`,
        slug, d.v, new Date().toISOString());
      this.sql.exec(
        `INSERT INTO stat_day (slug, day, v) VALUES (?, ?, ?)
         ON CONFLICT(slug, day) DO UPDATE SET v = v + excluded.v`,
        slug, day, d.v);
      rows += 2;
    }
    this.pending = new Map();
    this.pendingN = 0;
    this.pruneDays();
    return rows;
  }
  pruneDays() {
    const cut = new Date(Date.now() - DAY_KEEP * 86400000).toISOString().slice(0, 10);
    this.sql.exec(`DELETE FROM stat_day WHERE day < ?`, cut);
  }
  /* Alarm: chốt phần đang gộp rồi TỰ TẮT. Không đặt alarm lặp vô hạn ⇒ object
     ngủ được ⇒ không đốt GB-s. Alarm chỉ được hẹn lại khi lại có việc. */
  async alarm() { this.flushPending(); }

  async fetch(req) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === '/health') {
        const n = this.sql.exec(`SELECT COUNT(*) AS c FROM stat`).one().c;
        const c = this.sql.exec(`SELECT COUNT(*) AS c FROM comment`).one().c;
        return this.json({ ok: true, schema: 'statshub-v1', statRows: n, commentRows: c });
      }
      if (req.method === 'GET' && p === '/stats') return this.getStats(url);
      if (req.method === 'GET' && p === '/comments') return this.getComments(url);
      if (req.method === 'GET' && p === '/rl') {
        const key = String(url.searchParams.get('key') || '');
        const row = this.sql.exec(`SELECT n, reset_at FROM rl WHERE key = ?`, key).toArray()[0];
        const n = row && row.reset_at > Date.now() ? row.n : 0;
        return this.json({ ok: true, n });
      }
      const body = await req.json().catch(() => ({}));
      if (req.method === 'POST' && p === '/view') {
        const slug = String(body.slug || '');
        if (!slug) return this.json({ ok: false, error: 'thiếu slug' }, 400);
        const n = Math.max(1, Math.min(1000, parseInt(body.n, 10) || 1));
        const d = this.pending.get(slug) || { v: 0, o: 0 };
        d.v += n; this.pending.set(slug, d); this.pendingN += n;
        /* gộp tới 200 lượt hoặc 2 phút mới ghi; alarm bảo đảm không lạc quá 2 phút */
        if (this.pendingN >= 200) this.flushPending();
        else await this.state.storage.setAlarm(Date.now() + ALARM_MS);
        return this.json({ ok: true, buffered: this.pendingN });
      }
      if (req.method === 'POST' && p === '/vote') return this.vote(body);
      if (req.method === 'POST' && p === '/rate') return this.rate(body);
      if (req.method === 'POST' && p === '/cmt') return this.addComment(body);
      if (req.method === 'POST' && p === '/rl') return this.rl(body);
      if (req.method === 'POST' && p === '/import') return this.importData(body);
      return this.json({ ok: false, error: 'không có endpoint này', path: p }, 404);
    } catch (e) {
      return this.json({ ok: false, error: String((e && e.message) || e) }, 500);
    }
  }

  /* ---------- phiếu bầu: idempotent theo (bộ, chương, người) ---------- */
  vote(b) {
    const slug = String(b.slug || '');
    const ch = Math.max(0, parseInt(b.ch, 10) || 0);
    const who = String(b.who || '');
    const want = b.want ? 1 : 0;
    if (!slug || !who) return this.json({ ok: false, error: 'thiếu slug/who' }, 400);
    const vkey = ch > 0 ? who + '#' + ch : who;
    const has = this.sql.exec(`SELECT 1 FROM voter WHERE slug = ? AND vkey = ?`, slug, vkey).toArray().length > 0;
    if (want && !has) {
      this.sql.exec(`INSERT INTO voter (slug, vkey, day, at) VALUES (?, ?, ?, ?)`, slug, vkey, this.day(), new Date().toISOString());
      this.sql.exec(`INSERT INTO stat (slug, got_votes) VALUES (?, 1)
        ON CONFLICT(slug) DO UPDATE SET got_votes = got_votes + 1`, slug);
      this.sql.exec(`INSERT INTO stat_day (slug, day, o) VALUES (?, ?, 1)
        ON CONFLICT(slug, day) DO UPDATE SET o = o + 1`, slug, this.day());
      if (ch > 0) this.sql.exec(`INSERT INTO chap_vote (slug, ch, n) VALUES (?, ?, 1)
        ON CONFLICT(slug, ch) DO UPDATE SET n = n + 1`, slug, ch);
    } else if (!want && has) {
      const row = this.sql.exec(`SELECT day FROM voter WHERE slug = ? AND vkey = ?`, slug, vkey).toArray()[0];
      const day = (row && row.day) || this.day();
      this.sql.exec(`DELETE FROM voter WHERE slug = ? AND vkey = ?`, slug, vkey);
      this.sql.exec(`UPDATE stat SET got_votes = MAX(0, got_votes - 1) WHERE slug = ?`, slug);
      this.sql.exec(`UPDATE stat_day SET o = MAX(0, o - 1) WHERE slug = ? AND day = ?`, slug, day);
      if (ch > 0) this.sql.exec(`UPDATE chap_vote SET n = MAX(0, n - 1) WHERE slug = ? AND ch = ?`, slug, ch);
    }
    const changed = (want === 1) !== has;
    return this.json({ ok: true, changed, voted: want === 1 });
  }

  /* ---------- điểm sao: 1 người 1 điểm, gửi lại là SỬA ---------- */
  rate(b) {
    const slug = String(b.slug || '');
    const who = String(b.who || '');
    const stars = Math.max(0, Math.min(5, parseInt(b.stars, 10) || 0));
    if (!slug || !who) return this.json({ ok: false, error: 'thiếu slug/who' }, 400);
    if (stars > 0) {
      this.sql.exec(`INSERT INTO rating (slug, who, stars, at) VALUES (?, ?, ?, ?)
        ON CONFLICT(slug, who) DO UPDATE SET stars = excluded.stars, at = excluded.at`,
        slug, who, stars, new Date().toISOString());
    } else {
      this.sql.exec(`DELETE FROM rating WHERE slug = ? AND who = ?`, slug, who);
    }
    const r = this.sql.exec(`SELECT COUNT(*) AS n, COALESCE(SUM(stars), 0) AS s FROM rating WHERE slug = ?`, slug).one();
    const n = r.n, avg = n > 0 ? Math.round((r.s / n) * 10) / 10 : 0;
    return this.json({ ok: true, rating: stars, ratingCount: n, ratingAvg: avg });
  }

  /* ---------- bình luận: MỘT dòng, không đọc–sửa–ghi cả mảng ---------- */
  addComment(b) {
    const slug = String(b.slug || '');
    const c = b.c || null;
    if (!slug || !c || !c.id) return this.json({ ok: false, error: 'thiếu slug hoặc bình luận' }, 400);
    this.sql.exec(
      `INSERT INTO comment (id, slug, ch, parent_id, created_at, body) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET body = excluded.body`,
      String(c.id), slug, Number(c.ch) || 0, String(c.parentId || ''),
      String(c.createdAt || new Date().toISOString()), JSON.stringify(c));
    /* giữ tối đa 500 bình luận/bộ như KV, xoá cũ nhất */
    const keep = 500;
    this.sql.exec(
      `DELETE FROM comment WHERE slug = ? AND id NOT IN (
         SELECT id FROM comment WHERE slug = ? ORDER BY created_at DESC LIMIT ?)`, slug, slug, keep);
    const count = this.sql.exec(`SELECT COUNT(*) AS n FROM comment WHERE slug = ?`, slug).one().n;
    return this.json({ ok: true, comment: c, count });
  }

  getComments(url) {
    const slug = String(url.searchParams.get('slug') || '');
    if (!slug) return this.json({ ok: false, error: 'thiếu slug' }, 400);
    const limit = Math.max(1, Math.min(500, parseInt(url.searchParams.get('limit') || '200', 10) || 200));
    const chRaw = url.searchParams.get('ch');
    const rows = (chRaw != null && chRaw !== '')
      ? this.sql.exec(`SELECT body FROM comment WHERE slug = ? AND ch = ? ORDER BY created_at DESC LIMIT ?`, slug, parseInt(chRaw, 10) || 0, limit).toArray()
      : this.sql.exec(`SELECT body FROM comment WHERE slug = ? ORDER BY created_at DESC LIMIT ?`, slug, limit).toArray();
    const byChap = {};
    for (const r of this.sql.exec(`SELECT ch, COUNT(*) AS n FROM comment WHERE slug = ? GROUP BY ch`, slug).toArray()) {
      byChap[String(r.ch)] = r.n;
    }
    const total = this.sql.exec(`SELECT COUNT(*) AS n FROM comment WHERE slug = ?`, slug).one().n;
    return this.json({
      ok: true,
      comments: rows.map((r) => JSON.parse(r.body)),
      count: total, byChapter: byChap, slug, ch: chRaw == null || chRaw === '' ? null : (parseInt(chRaw, 10) || 0),
    });
  }

  /* ---------- rate limit: bộ đếm trong SQL, 1 dòng/khoá ---------- */
  rl(b) {
    const key = String(b.key || '');
    if (!key) return this.json({ ok: false, error: 'thiếu key' }, 400);
    const now = Date.now();
    const ttl = Math.max(60, parseInt(b.ttl, 10) || 60) * 1000;
    const limit = Math.max(1, parseInt(b.limit, 10) || 1);
    const row = this.sql.exec(`SELECT n, reset_at FROM rl WHERE key = ?`, key).toArray()[0];
    let n = row && row.reset_at > now ? row.n : 0;
    if (n >= limit) return this.json({ ok: false, n, resetAt: row.reset_at });
    n += 1;
    const resetAt = row && row.reset_at > now ? row.reset_at : now + ttl;
    this.sql.exec(`INSERT INTO rl (key, n, reset_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET n = excluded.n, reset_at = excluded.reset_at`, key, n, resetAt);
    return this.json({ ok: true, n, resetAt });
  }

  /* ---------- trả khối số liệu GIỐNG HỆT khoá `stats` của KV ---------- */
  getStats(url) {
    const days = Math.max(1, Math.min(DAY_KEEP, parseInt(url.searchParams.get('days') || String(DAY_KEEP), 10) || DAY_KEEP));
    const items = {};
    for (const r of this.sql.exec(`SELECT * FROM stat`).toArray()) {
      items[r.slug] = {
        base: { views: r.base_views, votes: r.base_votes },
        got: { views: r.got_views, votes: r.got_votes },
        days: {}, voters: {}, chap: {}, updatedAt: r.updated_at || '',
      };
    }
    const touch = (slug) => (items[slug] || (items[slug] = {
      base: { views: 0, votes: 0 }, got: { views: 0, votes: 0 }, days: {}, voters: {}, chap: {}, updatedAt: '',
    }));
    const cut = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    for (const r of this.sql.exec(`SELECT slug, day, v, o FROM stat_day WHERE day >= ?`, cut).toArray()) {
      touch(r.slug).days[r.day] = { v: r.v, o: r.o };
    }
    for (const r of this.sql.exec(`SELECT slug, vkey, at FROM voter`).toArray()) {
      touch(r.slug).voters[r.vkey] = { t: r.at };
    }
    for (const r of this.sql.exec(`SELECT slug, ch, n FROM chap_vote WHERE n > 0`).toArray()) {
      touch(r.slug).chap[String(r.ch)] = r.n;
    }
    const agg = {};
    for (const r of this.sql.exec(`SELECT slug, COUNT(*) AS n, SUM(stars) AS s FROM rating GROUP BY slug`).toArray()) {
      agg[r.slug] = { sum: Number(r.s) || 0, n: Number(r.n) || 0 };
    }
    return this.json({ updatedAt: new Date().toISOString(), items, rateagg: agg });
  }

  /* ---------- nhập dữ liệu cũ từ KV, chạy MỘT lần ---------- */
  importData(b) {
    let statRows = 0, cmtRows = 0;
    const st = b && b.stats;
    if (st && st.items && typeof st.items === 'object') {
      for (const [slug, it] of Object.entries(st.items)) {
        const base = it.base || {}, got = it.got || {};
        this.sql.exec(
          `INSERT INTO stat (slug, base_views, base_votes, got_views, got_votes, updated_at) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(slug) DO UPDATE SET base_views = excluded.base_views, base_votes = excluded.base_votes,
             got_views = excluded.got_views, got_votes = excluded.got_votes, updated_at = excluded.updated_at`,
          slug, Number(base.views) || 0, Number(base.votes) || 0, Number(got.views) || 0, Number(got.votes) || 0, String(it.updatedAt || ''));
        for (const [day, d] of Object.entries(it.days || {})) {
          this.sql.exec(`INSERT INTO stat_day (slug, day, v, o) VALUES (?, ?, ?, ?)
            ON CONFLICT(slug, day) DO UPDATE SET v = excluded.v, o = excluded.o`, slug, day, Number(d.v) || 0, Number(d.o) || 0);
        }
        for (const [vkey, v] of Object.entries(it.voters || {})) {
          this.sql.exec(`INSERT INTO voter (slug, vkey, day, at) VALUES (?, ?, ?, ?)
            ON CONFLICT(slug, vkey) DO NOTHING`, slug, vkey, String((v && v.t) || '').slice(0, 10), String((v && v.t) || ''));
        }
        for (const [ch, n] of Object.entries(it.chap || {})) {
          this.sql.exec(`INSERT INTO chap_vote (slug, ch, n) VALUES (?, ?, ?)
            ON CONFLICT(slug, ch) DO UPDATE SET n = excluded.n`, slug, parseInt(ch, 10) || 0, Number(n) || 0);
        }
        statRows++;
      }
    }
    const cm = (b && b.comments) || {};
    for (const [slug, arr] of Object.entries(cm)) {
      for (const c of (Array.isArray(arr) ? arr : [])) {
        if (!c || !c.id) continue;
        this.sql.exec(`INSERT INTO comment (id, slug, ch, parent_id, created_at, body) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO NOTHING`,
          String(c.id), slug, Number(c.ch) || 0, String(c.parentId || ''), String(c.createdAt || ''), JSON.stringify(c));
        cmtRows++;
      }
    }
    return this.json({ ok: true, statRows, cmtRows });
  }
}

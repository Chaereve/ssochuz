/* ============================================================================
   worker/stats-hub.js · Durable Object SQLite “Số liệu” (StatsHub)
   ----------------------------------------------------------------------------
   TRẠNG THÁI: **đã nối** (bản 1.29.0). Có binding `STATS_DO` trong
   worker/wrangler.toml + migration `stats-hub-v1`; `worker/cms.js` import lớp
   này và đi qua cửa `soLieuHub(env)`. Thiếu binding (máy dev, bài kiểm, bản
   deploy chưa bật) thì mọi đường đi tự quay về KV — bật/tắt chỉ là cấu hình.

   Vì sao cần: hạn mức KV Free là 1.000 lượt GHI/ngày. Một ngày có bài mới là
   dễ chạm trần, và chạm trần thì MỌI thao tác ghi (bình luận, phiếu, lưu
   chương) lỗi tới 00:00 UTC. DO SQLite Free cho 100.000 dòng ghi/ngày — gấp
   100 lần, vẫn $0, và repo đã dùng sẵn hai DO SQLite (`PrivateBooks`,
   `MemberSpaces`) nên không thêm dịch vụ mới.

   BA ĐIỀU BẮT BUỘC, đọc trước khi sửa:
     1. **KHÔNG giữ DO thức 24/7.** Một object luôn thức ≈ 11.059 GB-s/ngày, sát
        trần 13.000 GB-s của gói Free. Tệp này KHÔNG đặt alarm và KHÔNG có hẹn
        giờ nào: mọi việc xong ngay trong request rồi object ngủ (ngủ = 0 GB-s).
     2. **KHÔNG đệm số liệu trong RAM giữa các request.** Object ngủ được giữa
        hai request, ngủ là RAM mất. Bản đầu của tệp này đệm lượt xem rồi chốt
        theo alarm 2 phút — sai đúng chỗ đó. Nay mỗi request ghi thẳng vài dòng
        SQL (rẻ), không mất số, và không cần alarm.
     3. **Một object duy nhất** (`idFromName('stats')`, xem STATS_OBJECT ở
        cms.js) để gộp ghi. Đây là điểm tuần tự: 5.000 người/ngày vẫn thoải mái;
        nếu web vượt ~100.000 request/ngày thì phải đo lại và chia theo nhóm bộ.

   Giao thức (JSON qua `fetch`, do `worker/cms.js` gọi):
     GET  /health                            → { ok, schema, statRows, commentRows }
     GET  /stats?days=45                     → khối y hệt khoá `stats` của KV
                                               ({ updatedAt, items, rateagg })
     POST /view  { slug, who, day, n?, sweep? } → { ok, counted } (1 người/1 bộ/1 ngày)
     POST /vote  { slug, ch, who, want }     → { ok, changed, voted, votes, total,
                                               chapVotes, votesDay, votesWeek, votesMonth }
     POST /rate  { slug, who, stars }        → { ok, rating, ratingCount, ratingAvg }
     GET  /rate?slug=&who=                   → { ok, stars }
     POST /cmt   { slug, c }                 → { ok, comment, count, reply }
     GET  /comments?slug=&limit=&ch=         → { ok, comments, count, byChapter }
     POST /cmt-del { slug, ids: [...] }      → { ok, removed, count }
     GET  /rl?key=                           → { ok, n }
     POST /rl    { key, limit, ttl }         → { ok, n }  (ok:false = đã chạm trần)
     POST /stat  { slug, … } | { items: {…} }→ ghi giá trị TUYỆT ĐỐI (quản trị)
     POST /import { stats, rateagg, comments } → nhập dữ liệu cũ từ KV (1 lần)

   Vì sao trả khối `stats` GIỐNG HỆT KV: web, bài kiểm và trang quản trị không
   phải biết số liệu đang nằm ở đâu. Đổi hạ tầng không được đổi hình dạng dữ
   liệu mà mọi thứ khác đang đọc.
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
  /* 1 người 1 phiếu / bộ (hoặc / chương): khoá 'a:<vid>' · 'g:<hash>' (+ '#<ch>') */
  `CREATE TABLE IF NOT EXISTS voter (
     slug TEXT NOT NULL,
     vkey TEXT NOT NULL,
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
  /* điểm sao của từng người (1 người 1 điểm, gửi lại là SỬA) */
  `CREATE TABLE IF NOT EXISTS rating (
     slug TEXT NOT NULL,
     who TEXT NOT NULL,
     stars INTEGER NOT NULL,
     at TEXT NOT NULL DEFAULT '',
     PRIMARY KEY (slug, who)
   )`,
  /* điểm sao của bản CŨ: KV chỉ giữ {sum, n} gộp cả bộ, không biết từng người.
     Phần chênh lệch nằm ở đây để trung bình không tụt sau khi chuyển. */
  `CREATE TABLE IF NOT EXISTS rating_base (
     slug TEXT PRIMARY KEY,
     sum INTEGER NOT NULL DEFAULT 0,
     n INTEGER NOT NULL DEFAULT 0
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
  /* khử trùng lượt xem: 1 người / 1 bộ / 1 ngày */
  `CREATE TABLE IF NOT EXISTS seen (
     slug TEXT NOT NULL,
     who TEXT NOT NULL,
     day TEXT NOT NULL,
     PRIMARY KEY (slug, who, day)
   )`,
  `CREATE TABLE IF NOT EXISTS rl (
     key TEXT PRIMARY KEY,
     n INTEGER NOT NULL DEFAULT 0,
     reset_at INTEGER NOT NULL DEFAULT 0
   )`,
];

/* Giữ chuỗi ngày tối đa bao nhiêu ngày. `GET /stats` mặc định chỉ trả 45 ngày
   (trùng DAY_KEEP của worker/cms.js); dọn hẳn thì 90 ngày, chạy trong cron. */
const DAY_KEEP = 45;
const DAY_SWEEP = 90;
/* Giữ tối đa bao nhiêu bình luận mỗi bộ — trùng luật của KV (500). */
const CMT_KEEP = 500;

export class StatsHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.sql = state.storage.sql;
    for (const q of SCHEMA) this.sql.exec(q);
  }

  /* ---------- tiện ích ---------- */
  json(data, status = 200) {
    return Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
  }
  day() { return new Date().toISOString().slice(0, 10); }
  one(sql, ...args) {
    const rows = this.sql.exec(sql, ...args).toArray();
    return rows[0] || null;
  }

  /* Quét dọn: ngày cũ hơn DAY_SWEEP và lượt xem cũ hơn 2 ngày (bảng `seen` chỉ
     để khử trùng trong ngày). Chỉ gọi từ cron, không gọi mỗi request. */
  prune() {
    const cutDay = new Date(Date.now() - DAY_SWEEP * 86400000).toISOString().slice(0, 10);
    const cutSeen = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    const cutRl = Date.now();
    this.sql.exec(`DELETE FROM stat_day WHERE day < ?`, cutDay);
    this.sql.exec(`DELETE FROM seen WHERE day < ?`, cutSeen);
    this.sql.exec(`DELETE FROM rl WHERE reset_at < ?`, cutRl);
  }

  /* ---------- số hiệu CÔNG KHAI của một bộ (đúng hình dạng publicStat) ---------- */
  publicStat(slug) {
    const s = this.one(`SELECT * FROM stat WHERE slug = ?`, slug) || {
      base_views: 0, base_votes: 0, got_views: 0, got_votes: 0, updated_at: '',
    };
    const today = this.day();
    const dayOf = (back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
    const sumIn = (from, col) => Number(this.one(
      `SELECT COALESCE(SUM(${col}), 0) AS n FROM stat_day WHERE slug = ? AND day >= ?`, slug, from).n) || 0;
    const chapVotes = {};
    for (const r of this.sql.exec(`SELECT ch, n FROM chap_vote WHERE slug = ? AND n > 0`, slug).toArray()) {
      chapVotes[String(r.ch)] = r.n;
    }
    const vd = sumIn(today, 'v'), od = sumIn(today, 'o');
    const vw = sumIn(dayOf(6), 'v'), ow = sumIn(dayOf(6), 'o');
    const vm = sumIn(dayOf(30), 'v'), om = sumIn(dayOf(30), 'o');
    return {
      views: Number(s.base_views) + Number(s.got_views),
      votes: Math.max(0, Number(s.base_votes) + Number(s.got_votes)),
      viewsDay: vd, votesDay: od,
      viewsWeek: vw, votesWeek: ow,
      viewsMonth: vm, votesMonth: om,
      chapVotes,
      trendingScore: Math.round(vd + 0.4 * vw + 2 * ow),
      updatedAt: s.updated_at || '',
    };
  }

  async fetch(req) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === '/health') {
        const n = this.one(`SELECT COUNT(*) AS c FROM stat`).c;
        const c = this.one(`SELECT COUNT(*) AS c FROM comment`).c;
        return this.json({ ok: true, schema: 'statshub-v1', statRows: n, commentRows: c });
      }
      if (req.method === 'GET' && p === '/stats') return this.getStats(url);
      if (req.method === 'GET' && p === '/comments') return this.getComments(url);
      if (req.method === 'GET' && p === '/rate') {
        const row = this.one(`SELECT stars FROM rating WHERE slug = ? AND who = ?`,
          String(url.searchParams.get('slug') || ''), String(url.searchParams.get('who') || ''));
        return this.json({ ok: true, stars: row ? row.stars : 0 });
      }
      if (req.method === 'GET' && p === '/rl') {
        const key = String(url.searchParams.get('key') || '');
        const row = this.one(`SELECT n, reset_at FROM rl WHERE key = ?`, key);
        const n = row && row.reset_at > Date.now() ? row.n : 0;
        return this.json({ ok: true, n });
      }
      const body = await req.json().catch(() => ({}));
      if (req.method === 'POST' && p === '/view') return this.view(body);
      if (req.method === 'POST' && p === '/vote') return this.vote(body);
      if (req.method === 'POST' && p === '/rate') return this.rate(body);
      if (req.method === 'POST' && p === '/cmt') return this.addComment(body);
      if (req.method === 'POST' && p === '/cmt-del') return this.delComments(body);
      if (req.method === 'POST' && p === '/rl') return this.rl(body);
      if (req.method === 'POST' && p === '/stat') return this.patchStat(body);
      if (req.method === 'POST' && p === '/import') return this.importData(body);
      return this.json({ ok: false, error: 'không có endpoint này', path: p }, 404);
    } catch (e) {
      return this.json({ ok: false, error: String((e && e.message) || e) }, 500);
    }
  }

  /* ---------- lượt xem: 1 người / 1 bộ / 1 ngày ---------- */
  view(b) {
    const slug = String(b.slug || '');
    const who = String(b.who || '').slice(0, 80);
    const day = String(b.day || this.day());
    /* `sweep` một mình (không slug) = request dọn dẹp của cron, không phải lượt
       xem: chỉ quét rồi về. */
    if (!slug) {
      if (b.sweep) { this.prune(); return this.json({ ok: true, swept: true }); }
      return this.json({ ok: false, error: 'thiếu slug' }, 400);
    }
    const n = Math.max(1, Math.min(2000, parseInt(b.n, 10) || 1));
    /* Không có `who` (máy chủ không nhận ra người xem) ⇒ cứ đếm: thà cộng thừa
       một lượt của người lạ còn hơn bỏ mất lượt đọc thật. */
    let counted = true;
    if (who) {
      const dup = this.one(`SELECT 1 AS x FROM seen WHERE slug = ? AND who = ? AND day = ?`, slug, who, day);
      if (dup) counted = false;
      else this.sql.exec(`INSERT INTO seen (slug, who, day) VALUES (?, ?, ?)`, slug, who, day);
    }
    if (counted) {
      this.sql.exec(
        `INSERT INTO stat (slug, got_views, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(slug) DO UPDATE SET got_views = got_views + excluded.got_views,
           updated_at = excluded.updated_at`,
        slug, n, new Date().toISOString());
      this.sql.exec(
        `INSERT INTO stat_day (slug, day, v) VALUES (?, ?, ?)
         ON CONFLICT(slug, day) DO UPDATE SET v = v + excluded.v`,
        slug, day, n);
    }
    if (b.sweep) this.prune();
    return this.json({ ok: true, counted, day });
  }

  /* ---------- phiếu bầu: idempotent theo (bộ, chương, người) ---------- */
  vote(b) {
    const slug = String(b.slug || '');
    const ch = Math.max(0, Math.min(99999, parseInt(b.ch, 10) || 0));
    const who = String(b.who || '').slice(0, 120);
    const want = b.want ? 1 : 0;
    if (!slug || !who) return this.json({ ok: false, error: 'thiếu slug/who' }, 400);
    /* phiếu cả bộ và phiếu chương là hai khoá khác nhau (#ch) như KV */
    const vkey = ch > 0 ? who + '#' + ch : who;
    const has = !!this.one(`SELECT 1 AS x FROM voter WHERE slug = ? AND vkey = ?`, slug, vkey);
    const day = this.day();
    if (want && !has) {
      this.sql.exec(`INSERT INTO voter (slug, vkey, day, at) VALUES (?, ?, ?, ?)
        ON CONFLICT(slug, vkey) DO NOTHING`, slug, vkey, day, new Date().toISOString());
      this.sql.exec(`INSERT INTO stat (slug, got_votes, updated_at) VALUES (?, 1, ?)
        ON CONFLICT(slug) DO UPDATE SET got_votes = got_votes + 1`, slug, new Date().toISOString());
      this.sql.exec(`INSERT INTO stat_day (slug, day, o) VALUES (?, ?, 1)
        ON CONFLICT(slug, day) DO UPDATE SET o = o + 1`, slug, day);
      if (ch > 0) {
        this.sql.exec(`INSERT INTO chap_vote (slug, ch, n) VALUES (?, ?, 1)
          ON CONFLICT(slug, ch) DO UPDATE SET n = n + 1`, slug, ch);
      }
    } else if (!want && has) {
      const row = this.one(`SELECT day FROM voter WHERE slug = ? AND vkey = ?`, slug, vkey);
      const vday = (row && row.day) || day;
      this.sql.exec(`DELETE FROM voter WHERE slug = ? AND vkey = ?`, slug, vkey);
      this.sql.exec(`UPDATE stat SET got_votes = MAX(0, got_votes - 1) WHERE slug = ?`, slug);
      this.sql.exec(`UPDATE stat_day SET o = MAX(0, o - 1) WHERE slug = ? AND day = ?`, slug, vday);
      if (ch > 0) {
        this.sql.exec(`UPDATE chap_vote SET n = MAX(0, n - 1) WHERE slug = ? AND ch = ?`, slug, ch);
      }
    }
    const changed = (want === 1) !== has;
    const pub = this.publicStat(slug);
    return this.json({
      ok: true, changed, voted: want === 1,
      votes: ch > 0 ? Math.max(0, Number(pub.chapVotes[ch]) || 0) : pub.votes,
      total: pub.votes,
      votesDay: pub.votesDay, votesWeek: pub.votesWeek, votesMonth: pub.votesMonth,
      chapVotes: pub.chapVotes,
    });
  }

  /* ---------- điểm sao: 1 người 1 điểm, gửi lại là SỬA, 0 = rút ---------- */
  rate(b) {
    const slug = String(b.slug || '');
    const who = String(b.who || '').slice(0, 120);
    const stars = Math.max(0, Math.min(5, parseInt(b.stars, 10) || 0));
    if (!slug || !who) return this.json({ ok: false, error: 'thiếu slug/who' }, 400);
    if (stars > 0) {
      this.sql.exec(`INSERT INTO rating (slug, who, stars, at) VALUES (?, ?, ?, ?)
        ON CONFLICT(slug, who) DO UPDATE SET stars = excluded.stars, at = excluded.at`,
        slug, who, stars, new Date().toISOString());
    } else {
      this.sql.exec(`DELETE FROM rating WHERE slug = ? AND who = ?`, slug, who);
    }
    const live = this.one(`SELECT COUNT(*) AS n, COALESCE(SUM(stars), 0) AS s FROM rating WHERE slug = ?`, slug);
    const base = this.one(`SELECT COALESCE(n, 0) AS n, COALESCE(sum, 0) AS s FROM rating_base WHERE slug = ?`, slug)
      || { n: 0, s: 0 };
    const n = Number(live.n) + Number(base.n);
    const avg = n > 0 ? Math.round(((Number(live.s) + Number(base.s)) / n) * 10) / 10 : 0;
    return this.json({ ok: true, rating: stars, ratingCount: n, ratingAvg: avg });
  }

  /* ---------- bình luận: MỘT dòng, không đọc–sửa–ghi cả mảng ---------- */
  addComment(b) {
    const slug = String(b.slug || '');
    const c = b.c || null;
    if (!slug || !c || !c.id) return this.json({ ok: false, error: 'thiếu slug hoặc bình luận' }, 400);
    /* Trả lời: kế thừa chương + mỏ neo của bình luận cha (đúng luật cũ), và
       KHÔNG nhận nếu cha đã bị xoá. Làm ở đây để Worker không phải đọc cả mảng
       chỉ để tìm một câu. */
    let ch = Number(c.ch) || 0;
    let chTitle = String(c.chTitle || '');
    let parentId = String(c.parentId || '');
    if (parentId) {
      const row = this.one(`SELECT body FROM comment WHERE id = ? AND slug = ?`, parentId, slug);
      if (!row) {
        return this.json({ ok: false, error: 'bình luận gốc không còn tồn tại — tải lại trang rồi thử lại', gone: true }, 400);
      }
      const parent = JSON.parse(row.body);
      ch = Number(parent.ch) || 0;
      chTitle = String(parent.chTitle || '');
      parentId = String(parent.id);
    }
    const full = Object.assign({}, c, { ch, chTitle, parentId });
    this.sql.exec(
      `INSERT INTO comment (id, slug, ch, parent_id, created_at, body) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET body = excluded.body`,
      String(full.id), slug, ch, parentId, String(full.createdAt || new Date().toISOString()), JSON.stringify(full));
    /* giữ tối đa CMT_KEEP bình luận/bộ như KV, xoá cũ nhất */
    this.sql.exec(
      `DELETE FROM comment WHERE slug = ? AND id NOT IN (
         SELECT id FROM comment WHERE slug = ? ORDER BY created_at DESC LIMIT ?)`,
      slug, slug, CMT_KEEP);
    const count = this.one(`SELECT COUNT(*) AS n FROM comment WHERE slug = ?`, slug).n;
    return this.json({ ok: true, comment: full, count, reply: !!parentId });
  }

  getComments(url) {
    const slug = String(url.searchParams.get('slug') || '');
    if (!slug) return this.json({ ok: false, error: 'thiếu slug' }, 400);
    const limit = Math.max(1, Math.min(500, parseInt(url.searchParams.get('limit') || '200', 10) || 200));
    const chRaw = url.searchParams.get('ch');
    const hasCh = chRaw != null && chRaw !== '';
    const rows = hasCh
      ? this.sql.exec(`SELECT body FROM comment WHERE slug = ? AND ch = ? ORDER BY created_at DESC LIMIT ?`,
        slug, parseInt(chRaw, 10) || 0, limit).toArray()
      : this.sql.exec(`SELECT body FROM comment WHERE slug = ? ORDER BY created_at DESC LIMIT ?`,
        slug, limit).toArray();
    const byChap = {};
    for (const r of this.sql.exec(`SELECT ch, COUNT(*) AS n FROM comment WHERE slug = ? GROUP BY ch`, slug).toArray()) {
      byChap[String(r.ch)] = r.n;
    }
    const total = this.one(`SELECT COUNT(*) AS n FROM comment WHERE slug = ?`, slug).n;
    return this.json({
      ok: true,
      comments: rows.map((r) => JSON.parse(r.body)),
      count: total, byChapter: byChap, slug,
      ch: hasCh ? (parseInt(chRaw, 10) || 0) : null,
    });
  }

  /* Xoá đúng danh sách id Worker đã chọn (Worker biết luật: xoá cả cây trả lời). */
  delComments(b) {
    const ids = Array.isArray(b.ids) ? b.ids.map((x) => String(x || '')).filter(Boolean).slice(0, 2000) : [];
    for (const id of ids) this.sql.exec(`DELETE FROM comment WHERE id = ?`, id);
    const slug = String(b.slug || '');
    const count = slug ? this.one(`SELECT COUNT(*) AS n FROM comment WHERE slug = ?`, slug).n : 0;
    return this.json({ ok: true, removed: ids.length, count });
  }

  /* ---------- rate limit: bộ đếm trong SQL, 1 dòng/khoá ----------
     Khác bản KV: CHÍNH XÁC toàn cục (KV chỉ đúng trong một isolate). Số này
     dùng để chặn spam, nên đúng hơn là tốt hơn — và mỗi lượt chỉ tốn 1 dòng. */
  rl(b) {
    const key = String(b.key || '').slice(0, 200);
    if (!key) return this.json({ ok: false, error: 'thiếu key' }, 400);
    const now = Date.now();
    const ttlSec = Math.max(60, parseInt(b.ttl, 10) || 60);
    const limit = Math.max(1, parseInt(b.limit, 10) || 1);
    const row = this.one(`SELECT n, reset_at FROM rl WHERE key = ?`, key);
    let n = row && row.reset_at > now ? Number(row.n) : 0;
    if (n >= limit) return this.json({ ok: false, n, resetAt: row.reset_at });
    n += 1;
    const resetAt = row && row.reset_at > now ? row.reset_at : now + ttlSec * 1000;
    this.sql.exec(`INSERT INTO rl (key, n, reset_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET n = excluded.n, reset_at = excluded.reset_at`, key, n, resetAt);
    return this.json({ ok: true, n, resetAt });
  }

  /* ---------- trả khối số liệu GIỐNG HỆT khoá `stats` của KV ---------- */
  getStats(url) {
    const days = Math.max(1, Math.min(DAY_SWEEP, parseInt(url.searchParams.get('days') || String(DAY_KEEP), 10) || DAY_KEEP));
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
    for (const r of this.sql.exec(`SELECT slug, n, sum FROM rating_base`).toArray()) {
      agg[r.slug] = { sum: Number(r.sum) || 0, n: Number(r.n) || 0 };
    }
    for (const r of this.sql.exec(`SELECT slug, COUNT(*) AS n, SUM(stars) AS s FROM rating GROUP BY slug`).toArray()) {
      const box = agg[r.slug] || (agg[r.slug] = { sum: 0, n: 0 });
      box.sum += Number(r.s) || 0;
      box.n += Number(r.n) || 0;
    }
    return this.json({ updatedAt: new Date().toISOString(), items, rateagg: agg });
  }

  /* ---------- ghi THẲNG giá trị TUYỆT ĐỐI (đường quản trị) ----------
     Dùng cho: nạp số nền (/api/stats/seed, nhập Firebase), gỡ phiếu, reset
     phiếu. Những đường đó vốn đã đọc–sửa–ghi, nên ở đây nhận giá trị CUỐI CÙNG
     (không cộng dồn) — đúng ý nghĩa của chúng. */
  patchStat(b) {
    if (b && b.items && typeof b.items === 'object') {
      for (const [slug, spec] of Object.entries(b.items)) {
        const r = this.applyOne(String(slug), spec || {});
        if (!r.ok) return this.json(r, 400);
      }
      return this.json({ ok: true, count: Object.keys(b.items).length });
    }
    const r = this.applyOne(String(b.slug || ''), b);
    return this.json(r, r.ok ? 200 : 400);
  }

  applyOne(slug, b) {
    if (!slug) return { ok: false, error: 'thiếu slug' };
    const has = (k) => b[k] !== undefined && b[k] !== null;
    this.sql.exec(`INSERT INTO stat (slug) VALUES (?) ON CONFLICT(slug) DO NOTHING`, slug);
    if (has('baseViews') || has('baseVotes') || has('gotViews') || has('gotVotes') || has('updatedAt')) {
      this.sql.exec(`UPDATE stat SET
          base_views = COALESCE(?, base_views), base_votes = COALESCE(?, base_votes),
          got_views  = COALESCE(?, got_views),  got_votes  = COALESCE(?, got_votes),
          updated_at = COALESCE(?, updated_at)
        WHERE slug = ?`,
        has('baseViews') ? Math.max(0, Math.round(Number(b.baseViews) || 0)) : null,
        has('baseVotes') ? Math.max(0, Math.round(Number(b.baseVotes) || 0)) : null,
        has('gotViews') ? Math.max(0, Math.round(Number(b.gotViews) || 0)) : null,
        has('gotVotes') ? Math.max(0, Math.round(Number(b.gotVotes) || 0)) : null,
        has('updatedAt') ? String(b.updatedAt) : null, slug);
    }
    /* lịch sử ngày: { '2026-12-08': {v,o} } → ghi đè ĐÚNG các ngày đó */
    if (b.days && typeof b.days === 'object') {
      for (const [day, d] of Object.entries(b.days)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        this.sql.exec(`INSERT INTO stat_day (slug, day, v, o) VALUES (?, ?, ?, ?)
          ON CONFLICT(slug, day) DO UPDATE SET v = excluded.v, o = excluded.o`,
          slug, day, Math.max(0, Math.round(Number((d || {}).v) || 0)), Math.max(0, Math.round(Number((d || {}).o) || 0)));
      }
    }
    /* phiếu: `voters` = danh sách khoá CUỐI CÙNG còn hiệu lực */
    if (Array.isArray(b.voters)) {
      this.sql.exec(`DELETE FROM voter WHERE slug = ?`, slug);
      for (const k of b.voters.slice(0, 50000)) {
        this.sql.exec(`INSERT INTO voter (slug, vkey, day, at) VALUES (?, ?, ?, ?)
          ON CONFLICT(slug, vkey) DO NOTHING`, slug, String(k), this.day(), new Date().toISOString());
      }
    }
    if (b.chap && typeof b.chap === 'object') {
      this.sql.exec(`DELETE FROM chap_vote WHERE slug = ?`, slug);
      for (const [ch, n] of Object.entries(b.chap)) {
        const v = Math.max(0, Math.round(Number(n) || 0));
        if (!v) continue;
        this.sql.exec(`INSERT INTO chap_vote (slug, ch, n) VALUES (?, ?, ?)
          ON CONFLICT(slug, ch) DO UPDATE SET n = excluded.n`, slug, parseInt(ch, 10) || 0, v);
      }
    }
    /* điểm sao: `ratings` = { who: stars }, `ratingsClear` = xoá sạch điểm của bộ.
       `ratingSum/ratingCount` = phần nền (bản cũ chỉ có tổng). */
    if (b.ratingsClear) {
      this.sql.exec(`DELETE FROM rating WHERE slug = ?`, slug);
      this.sql.exec(`DELETE FROM rating_base WHERE slug = ?`, slug);
    }
    if (b.ratings && typeof b.ratings === 'object') {
      for (const [who, stars] of Object.entries(b.ratings)) {
        const st = Math.max(0, Math.min(5, parseInt(stars, 10) || 0));
        if (!st) { this.sql.exec(`DELETE FROM rating WHERE slug = ? AND who = ?`, slug, who); continue; }
        this.sql.exec(`INSERT INTO rating (slug, who, stars, at) VALUES (?, ?, ?, ?)
          ON CONFLICT(slug, who) DO UPDATE SET stars = excluded.stars, at = excluded.at`,
          slug, String(who), st, new Date().toISOString());
      }
    }
    if (has('ratingSum') || has('ratingCount')) {
      this.sql.exec(`INSERT INTO rating_base (slug, sum, n) VALUES (?, ?, ?)
        ON CONFLICT(slug) DO UPDATE SET sum = COALESCE(?, sum), n = COALESCE(?, n)`,
        slug,
        Math.max(0, Math.round(Number(b.ratingSum) || 0)), Math.max(0, Math.round(Number(b.ratingCount) || 0)),
        has('ratingSum') ? Math.max(0, Math.round(Number(b.ratingSum) || 0)) : null,
        has('ratingCount') ? Math.max(0, Math.round(Number(b.ratingCount) || 0)) : null);
    }
    return { ok: true, slug };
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
          slug, Number(base.views) || 0, Number(base.votes) || 0, Number(got.views) || 0, Number(got.votes) || 0,
          String(it.updatedAt || ''));
        for (const [day, d] of Object.entries(it.days || {})) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
          this.sql.exec(`INSERT INTO stat_day (slug, day, v, o) VALUES (?, ?, ?, ?)
            ON CONFLICT(slug, day) DO UPDATE SET v = excluded.v, o = excluded.o`,
            slug, day, Number(d.v) || 0, Number(d.o) || 0);
        }
        for (const [vkey, v] of Object.entries(it.voters || {})) {
          this.sql.exec(`INSERT INTO voter (slug, vkey, day, at) VALUES (?, ?, ?, ?)
            ON CONFLICT(slug, vkey) DO NOTHING`, slug, vkey,
            String((v && v.t) || '').slice(0, 10), String((v && v.t) || ''));
        }
        for (const [ch, n] of Object.entries(it.chap || {})) {
          this.sql.exec(`INSERT INTO chap_vote (slug, ch, n) VALUES (?, ?, ?)
            ON CONFLICT(slug, ch) DO UPDATE SET n = excluded.n`, slug, parseInt(ch, 10) || 0, Number(n) || 0);
        }
        statRows++;
      }
    }
    /* điểm sao cũ: `a` = tổng theo bộ, `u` = điểm từng người ('slug|who').
       Dựng lại được người nào thì dựng, phần còn lại (người đã mất dấu) để vào
       bảng nền — trung bình hiển thị không đổi so với trước khi chuyển. */
    const ra = (b && b.rateagg) || null;
    if (ra && typeof ra === 'object') {
      const per = {};
      const u = ra.u && typeof ra.u === 'object' ? ra.u : {};
      for (const [k, v] of Object.entries(u)) {
        const i = k.indexOf('|');
        if (i <= 0) continue;
        const slug = k.slice(0, i), who = k.slice(i + 1);
        const stars = Math.max(0, Math.min(5, parseInt(v && v.s, 10) || 0));
        if (!stars) continue;
        this.sql.exec(`INSERT INTO rating (slug, who, stars, at) VALUES (?, ?, ?, ?)
          ON CONFLICT(slug, who) DO UPDATE SET stars = excluded.stars, at = excluded.at`,
          slug, who, stars, String((v && v.t) || ''));
        const box = per[slug] || (per[slug] = { n: 0, s: 0 });
        box.n += 1; box.s += stars;
      }
      const a = ra.a && typeof ra.a === 'object' ? ra.a : {};
      for (const [slug, box] of Object.entries(a)) {
        const n = Math.max(0, Math.round(Number((box || {}).n) || 0));
        const sum = Math.max(0, Math.round(Number((box || {}).sum) || 0));
        const done = per[slug] || { n: 0, s: 0 };
        const restN = Math.max(0, n - done.n);
        const restS = Math.max(0, sum - done.s);
        delete per[slug];
        if (!restN && !restS) continue;
        this.sql.exec(`INSERT INTO rating_base (slug, sum, n) VALUES (?, ?, ?)
          ON CONFLICT(slug) DO UPDATE SET sum = excluded.sum, n = excluded.n`, slug, restS, restN);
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

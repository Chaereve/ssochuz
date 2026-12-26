/* Strongly-consistent membership/order ledger. All order settlement and VIP extension
   happen in one DO SQLite transaction; KV is intentionally not used for money state. */
export class MembershipLedger {
  constructor(state) {
    this.state = state;
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS vip(uid TEXT PRIMARY KEY, until_ms INTEGER NOT NULL DEFAULT 0)');
    this.sql.exec(`CREATE TABLE IF NOT EXISTS orders(
      id TEXT PRIMARY KEY,
      ref TEXT UNIQUE,
      uid TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_ms INTEGER NOT NULL,
      duration_days INTEGER NOT NULL DEFAULT 30,
      txid TEXT UNIQUE,
      settled_ms INTEGER
    )`);
  }

  json(value, status = 200) {
    return Response.json(value, { status, headers: { 'cache-control': 'private, no-store' } });
  }

  async fetch(req) {
    const url = new URL(req.url);
    const now = Date.now();

    if (req.method === 'GET' && url.pathname === '/vip') {
      const uid = url.searchParams.get('uid') || '';
      if (!uid) return this.json({ error: 'uid required' }, 400);
      const row = this.sql.exec('SELECT until_ms FROM vip WHERE uid = ?', uid).toArray()[0];
      const until = Number(row && row.until_ms) || 0;
      return this.json({ until, active: until > now });
    }

    if (req.method === 'GET' && url.pathname === '/orders') {
      const uid = url.searchParams.get('uid') || '';
      if (!uid) return this.json({ error: 'uid required' }, 400);
      const rows = this.sql.exec(
        'SELECT id, ref, amount, status, created_ms, duration_days, settled_ms FROM orders WHERE uid = ? ORDER BY created_ms DESC LIMIT 50', uid,
      ).toArray();
      return this.json({ orders: rows.map((row) => ({
        orderId: row.id,
        referenceCode: row.ref,
        amount: row.amount,
        status: row.status,
        createdAt: row.created_ms,
        durationDays: row.duration_days,
        /* 23/12/2026: bàn Hội viên trong admin cần cột “Thanh toán lúc” */
        settledAt: row.settled_ms || 0,
      })) });
    }

    if (req.method === 'GET' && url.pathname === '/order') {
      const id = url.searchParams.get('id') || '';
      if (!id || id.length > 80) return this.json({ error: 'invalid order id' }, 400);
      /* 26/12/2026: nhận cả MÃ CHUYỂN KHOẢN (SSO…) — admin dán mã hoá đơn từ
         sao kê vào ô tìm là ra đúng đơn + đúng người, thay vì "không có kết
         quả" như trước (bàn Hội viên chỉ biết tìm theo tên/email/uid). Cùng
         mẫu WHERE id OR ref như /settle; ref lưu chữ HOA nên so bản HOA. */
      const row = this.sql.exec('SELECT id, ref, uid, amount, status, created_ms, duration_days, settled_ms FROM orders WHERE id = ? OR ref = ?', id, id.toUpperCase()).toArray()[0];
      return row ? this.json({
        orderId: row.id,
        referenceCode: row.ref,
        uid: row.uid,
        status: row.status,
        amount: row.amount,
        createdAt: row.created_ms,
        durationDays: row.duration_days,
        settledAt: row.settled_ms || 0,
      }) : this.json({ error: 'order not found' }, 404);
    }

    /* 26/12/2026 — BÀN KIỂM DUYỆT ĐƠN VIP: hai đường đọc cho admin.
       /recent: đơn MỚI NHẤT toàn hệ thống (mọi uid) — trước đây admin chỉ xem
       được lịch sử đơn của TỪNG người đã mở hồ sơ, đơn chờ của người lạ thì
       vô hình, webhook trượt một phát là tiền treo không ai biết.
       /stats: số liệu kiểm duyệt trong MỘT chuyến SQL — VIP đang hiệu lực,
       đơn chờ, đơn/doanh thu 30 ngày. Doanh thu CHỈ đếm tiền thật (txid không
       mang tiền tố manual: — cấp tay/duyệt tay không phải doanh thu). */
    if (req.method === 'GET' && url.pathname === '/recent') {
      const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 30));
      const status = String(url.searchParams.get('status') || '');
      const rows = (status === 'pending' || status === 'paid'
        ? this.sql.exec('SELECT id, ref, uid, amount, status, created_ms, duration_days, settled_ms, txid FROM orders WHERE status = ? ORDER BY created_ms DESC LIMIT ?', status, limit)
        : this.sql.exec('SELECT id, ref, uid, amount, status, created_ms, duration_days, settled_ms, txid FROM orders ORDER BY created_ms DESC LIMIT ?', limit)
      ).toArray();
      return this.json({ orders: rows.map((row) => ({
        orderId: row.id,
        referenceCode: row.ref,
        uid: row.uid,
        amount: row.amount,
        status: row.status,
        createdAt: row.created_ms,
        durationDays: row.duration_days,
        settledAt: row.settled_ms || 0,
        manual: String(row.txid || '').indexOf('manual:') === 0,
      })) });
    }

    if (req.method === 'GET' && url.pathname === '/stats') {
      const one = (q, ...a) => this.sql.exec(q, ...a).toArray()[0] || {};
      const d30 = now - 30 * 86400000;
      return this.json({
        vipActive: Number(one('SELECT COUNT(*) AS n FROM vip WHERE until_ms > ?', now).n) || 0,
        pending: Number(one("SELECT COUNT(*) AS n FROM orders WHERE status = 'pending'").n) || 0,
        paid30: Number(one("SELECT COUNT(*) AS n FROM orders WHERE status = 'paid' AND settled_ms > ?", d30).n) || 0,
        revenue30: Number(one("SELECT COALESCE(SUM(amount),0) AS s FROM orders WHERE status = 'paid' AND settled_ms > ? AND txid NOT LIKE 'manual:%'", d30).s) || 0,
        paidAll: Number(one("SELECT COUNT(*) AS n FROM orders WHERE status = 'paid'").n) || 0,
        revenueAll: Number(one("SELECT COALESCE(SUM(amount),0) AS s FROM orders WHERE status = 'paid' AND txid NOT LIKE 'manual:%'").s) || 0,
        now,
      });
    }

    /* 26/12/2026 — đọc GỘP hạn VIP của nhiều người trong MỘT chuyến: danh bạ
       admin trước đây hỏi /vip tuần tự 12 lần (12 vòng khứ hồi DO) nên bảng
       Hội viên hiện rất chậm. POST {uids:[…]} → {vips:{uid:until_ms}}. */
    if (req.method === 'POST' && url.pathname === '/vips') {
      const body = await req.json().catch(() => null);
      const uids = body && Array.isArray(body.uids)
        ? body.uids.filter((u) => typeof u === 'string' && u && u.length <= 128).slice(0, 50)
        : null;
      if (!uids) return this.json({ error: 'invalid uids' }, 400);
      const vips = {};
      for (const u of uids) {
        const row = this.sql.exec('SELECT until_ms FROM vip WHERE uid = ?', u).toArray()[0];
        vips[u] = Number(row && row.until_ms) || 0;
      }
      return this.json({ vips, now });
    }

    if (req.method === 'POST' && url.pathname === '/order') {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)) return this.json({ error: 'invalid order' }, 400);
      const id = String(body.id || '');
      const ref = String(body.ref || '');
      const uid = String(body.uid || '');
      const amount = Number(body.amount);
      const daysByAmount = { 10000: 30, 28000: 90, 55000: 180 };
      const requestedDays = Number(body.durationDays);
      const days = Number.isFinite(requestedDays) && requestedDays > 0
        ? Math.max(1, Math.min(3650, Math.floor(requestedDays)))
        : (daysByAmount[amount] || 30);
      if (!/^[a-f0-9-]{20,80}$/i.test(id) || !/^SSO[A-HJ-NP-Z2-9]{6}$/.test(ref) ||
          !uid || uid.length > 128 || !Number.isSafeInteger(amount) || ![10000, 28000, 55000].includes(amount)) {
        return this.json({ error: 'invalid order' }, 400);
      }
      this.sql.exec(
        "INSERT OR IGNORE INTO orders(id, ref, uid, amount, status, created_ms, duration_days) VALUES(?, ?, ?, ?, 'pending', ?, ?)",
        id, ref, uid, amount, now, days,
      );
      const row = this.sql.exec('SELECT id, ref, uid, amount, status, created_ms FROM orders WHERE id = ?', id).toArray()[0];
      if (!row || row.uid !== uid || row.ref !== ref || row.amount !== amount) return this.json({ error: 'order conflict' }, 409);
      return this.json(row);
    }

    if (req.method === 'POST' && url.pathname === '/settle') {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)) return this.json({ error: 'invalid settlement' }, 400);
      const id = String(body.id || '');
      const tx = String(body.txid || '').trim();
      const uid = String(body.uid || '');
      const manual = body.manual === true;
      const paidAmount = Number(body.amount);
      if (!id || id.length > 80 || (!manual && (!tx || tx.length > 160))) {
        return this.json({ error: 'invalid settlement' }, 400);
      }

      let result;
      let status = 200;
      this.state.storage.transactionSync(() => {
        const order = this.sql.exec('SELECT * FROM orders WHERE id = ? OR ref = ?', id, id).toArray()[0];
        if (!order || (uid && uid !== order.uid)) {
          result = { error: 'order not found' };
          status = 404;
          return;
        }
        if (order.status === 'paid') {
          result = { ok: true, duplicate: true, until: Number(this.sql.exec('SELECT until_ms FROM vip WHERE uid = ?', order.uid).toArray()[0]?.until_ms) || 0 };
          return;
        }
        if (!manual && (!Number.isSafeInteger(paidAmount) || paidAmount <= 0)) {
          result = { error: 'invalid settlement' };
          status = 400;
          return;
        }
        if (!manual && paidAmount < Number(order.amount)) {
          result = { error: 'underpaid' };
          status = 409;
          return;
        }
        if (tx && this.sql.exec('SELECT id FROM orders WHERE txid = ?', tx).toArray().length) {
          result = { error: 'transaction already used' };
          status = 409;
          return;
        }
        const currentUntil = Number(this.sql.exec('SELECT until_ms FROM vip WHERE uid = ?', order.uid).toArray()[0]?.until_ms) || 0;
        const until = Math.max(now, currentUntil) + Number(order.duration_days || 30) * 86400000;
        this.sql.exec(
          'INSERT INTO vip(uid, until_ms) VALUES(?, ?) ON CONFLICT(uid) DO UPDATE SET until_ms = excluded.until_ms',
          order.uid, until,
        );
        this.sql.exec(
          "UPDATE orders SET status = 'paid', txid = ?, settled_ms = ? WHERE id = ?",
          tx || 'manual:' + crypto.randomUUID(), now, order.id,
        );
        result = { ok: true, until };
      });
      return this.json(result || { error: 'settlement failed' }, status);
    }

    /* 26/12/2026 — admin CHỈNH HẠN trực tiếp (đặt đúng mốc / thu hồi).
       Vì sao cần: /settle manual chỉ biết CỘNG ngày — cấp nhầm là không có
       đường lùi. Route này đặt until_ms = đúng giá trị gửi lên (lùi cũng hợp
       lệ; until <= now nghĩa là thu hồi ngay). Chỉ Worker gọi được DO qua
       binding; quyền admin do cms.js kiểm ở /api/membership/admin/adjust. */
    if (req.method === 'POST' && url.pathname === '/adjust') {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)) return this.json({ error: 'invalid adjust' }, 400);
      const uid = String(body.uid || '');
      const until = Number(body.until);
      if (!uid || uid.length > 128 || !Number.isSafeInteger(until) || until < 0 || until > now + 7300 * 86400000) {
        return this.json({ error: 'invalid adjust' }, 400);
      }
      this.sql.exec(
        'INSERT INTO vip(uid, until_ms) VALUES(?, ?) ON CONFLICT(uid) DO UPDATE SET until_ms = excluded.until_ms',
        uid, until,
      );
      return this.json({ ok: true, until, active: until > now });
    }

    return this.json({ error: 'not found' }, 404);
  }
}

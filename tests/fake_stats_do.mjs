/* ============================================================================
   tests/fake_stats_do.mjs · DURABLE OBJECT GIẢ, CHẠY LỚP THẬT `StatsHub`
   ----------------------------------------------------------------------------
   Vì sao có tệp này: sau 1.29.0 phần lớn số liệu (lượt xem · phiếu · sao ·
   bình luận) đi qua Durable Object. Không thể kiểm bằng cách đọc mã nguồn —
   phải CHẠY lớp thật với một `state.storage.sql` thật, rồi so hành vi với
   đường KV.

   Cách làm: `node:sqlite` (có sẵn trong Node 22) đóng vai `state.storage.sql`
   của Cloudflare — cùng một câu SQL, cùng một kiểu trả về (`toArray()`,
   `.one()`). Nhờ vậy `worker/stats-hub.js` được nạp NGUYÊN VĂN, không có bản
   sao thứ hai để lệch.

   Dùng:
     const hub = await makeStatsHub();      // { ns, sql, close }
     const env = { CZ_KV: kv, STATS_DO: hub.ns };
   `hub.ns` đúng hình dạng binding của Cloudflare (`idFromName` + `get` →
   stub có `fetch`), nên `worker/cms.js` không biết đây là bản giả.

   KHÔNG dùng cho production — chỉ cho bài kiểm và máy chủ giả lập.
   ========================================================================== */
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Lớp mỏng bọc `node:sqlite` cho đúng API mà Durable Object SQLite đưa ra:
     sql.exec(câu, ...tham số) → { toArray(), one(), rowsWritten }
   Cloudflare trả kết quả dạng iterator có `.one()`; một số bản chỉ có
   `.toArray()`. Tệp này phục vụ CẢ HAI để lớp thật không phải quan tâm. */
export function makeSql() {
  const db = new DatabaseSync(':memory:');
  const wrap = (stmt, args) => {
    const run = () => {
      try {
        return stmt.all(...args);
      } catch (e) {
        /* câu không trả hàng (INSERT/UPDATE/DELETE/CREATE) ⇒ node:sqlite ném
           khi .all(); chạy bằng .run() để lấy số dòng đã ghi. */
        const info = stmt.run(...args);
        return { rowsWritten: Number(info.changes) || 0 };
      }
    };
    const res = run();
    if (Array.isArray(res)) {
      return {
        toArray: () => res,
        one: () => {
          if (!res.length) throw new Error('Query returned no rows');
          return res[0];
        },
        [Symbol.iterator]: () => res[Symbol.iterator](),
      };
    }
    return {
      toArray: () => [],
      one: () => { throw new Error('Query returned no rows'); },
      rowsWritten: res.rowsWritten,
      [Symbol.iterator]: () => [][Symbol.iterator](),
    };
  };
  return {
    exec(sql, ...args) {
      return wrap(db.prepare(sql), args);
    },
    /* chỉ dùng trong bài kiểm để soi bảng */
    raw: db,
    close: () => { try { db.close(); } catch (e) {} },
  };
}

/* Một binding STATS_DO giả: mọi tên đều trỏ về CÙNG một object (giống
   `idFromName('stats')` thật), và mỗi object là một instance StatsHub. */
export async function makeStatsHub(opts = {}) {
  const mod = await import(pathToFileURL(path.join(ROOT, 'worker', 'stats-hub.js')).href);
  const sql = makeSql();
  const state = { storage: { sql } };
  const calls = [];
  const cls = mod.StatsHub;
  const instance = new cls(state, opts.env || {});
  const stub = {
    async fetch(req) {
      /* đếm lượt gọi để bài kiểm biết “có đi qua DO hay không” */
      const url = new URL(req.url);
      calls.push({ path: url.pathname, method: req.method });
      const res = await instance.fetch(req);
      return res;
    },
  };
  const ns = {
    idFromName: (name) => ({ name }),
    get: () => stub,
  };
  return {
    ns, sql, instance, calls,
    count: (p) => calls.filter((c) => c.path === p).length,
    close: () => sql.close(),
  };
}

export default makeStatsHub;

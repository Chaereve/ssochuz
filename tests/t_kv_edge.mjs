/* ============================================================================
   t_kv_edge.mjs · CACHE BIÊN GIẢM LƯỢT ĐỌC KV (đáp thư Cloudflare “50% hạn mức”)

   Cloudflare gửi thư: tài khoản đã dùng 50% hạn mức KV miễn phí/ngày. Thứ đốt
   nhiều nhất là các endpoint đọc công khai: mỗi lần trượt cache biên là một lượt
   đọc KV thật. Bài này lắp một CACHE BIÊN GIẢ (`globalThis.caches.default`) để
   đo đúng: cùng một URL gọi nhiều lần phải chỉ tốn MỘT lượt đọc KV.

     A. /api/schedule (trước đây KHÔNG có cache biên — mỗi lượt mở trang chủ là
        một lượt đọc nguyên registry 64 KB): gọi 5 lần → 1 lượt đọc.
     B. /api/stats (TTL 60 giây → 300 giây): gọi 5 lần → 1 lần dựng.
     C. /api/registry: 5 lần → 1 lần dựng.
     D. ghi (PUT /api/registry) phải XOÁ bản lưu → lần đọc sau đi KV lại; và vì
        /api/schedule là bản chiếu của registry, bản lưu lịch cũng phải bị xoá.
     E. /api/health KHÔNG còn tốn lượt LIST nào (trước đây 1 lượt list mỗi lần
        gọi — monitor/admin gọi là ăn thẳng hạn mức 1.000 list/ngày).
     F. bộ đếm đọc báo được THEO KHOÁ (biết thứ gì đang ăn hạn mức).
     G. healStaleUpdated KHÔNG còn ghi/đọc con trỏ KV (trước đây 144+144/ngày).
   Chạy:  node tests/t_kv_edge.mjs
   ========================================================================== */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;
const budgetMod = await import(pathToFileURL(path.join(ROOT, 'src', 'shared', 'kv-budget.js')).href);

/* ---------------------------- KV giả (đếm thao tác) ------------------------ */
class FakeKV {
  constructor() { this.m = new Map(); this.writes = 0; this.reads = 0; this.lists = 0; this.deletes = 0; }
  async get(k, opt) {
    this.reads++;
    const v = this.m.get(k);
    if (v === undefined) return null;
    if (opt && opt.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async getWithMetadata(k, opt) {
    this.reads++;
    const v = this.m.get(k);
    if (v === undefined) return { value: null, metadata: null };
    return { value: opt && opt.type === 'json' ? JSON.parse(v.value) : v.value, metadata: v.metadata || null };
  }
  async put(k, value, opt) { this.writes++; this.m.set(k, { value: String(value), metadata: (opt && opt.metadata) || null }); }
  async delete(k) { this.deletes++; this.m.delete(k); }
  async list({ prefix = '', limit = 1000, cursor } = {}) {
    this.lists++;
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    const start = cursor ? all.indexOf(cursor) + 1 : 0;
    const keys = all.slice(start, start + limit).map((name) => ({ name, metadata: (this.m.get(name) || {}).metadata }));
    const done = start + limit >= all.length;
    return { keys, list_complete: done, cursor: done ? undefined : all[start + limit - 1] };
  }
}

/* ---------------------------- CACHE BIÊN GIẢ ------------------------------- */
/* edgeCached() chỉ dùng caches.default + match/put/delete/keys — đủ để mô phỏng
   tầng cache của Cloudflare mà không cần deploy. */
const edgeStore = new Map();
globalThis.caches = {
  default: {
    async match(req) {
      const k = typeof req === 'string' ? req : req.url;
      const v = edgeStore.get(k);
      return v ? v.clone() : undefined;
    },
    async put(req, res) {
      const k = typeof req === 'string' ? req : req.url;
      edgeStore.set(k, res.clone());
    },
    async delete(req) {
      const k = typeof req === 'string' ? req : req.url;
      return edgeStore.delete(k);
    },
    async keys() {
      return [...edgeStore.keys()].map((url) => ({ url }));
    },
  },
};

const kv = new FakeKV();
const ADMIN = 'khoa-quan-tri-dai-cho-du-24-ky-tu';
const env = {
  ADMIN_KEY: ADMIN, CZ_KV: kv, BLOG: 'https://chuseoz.blogspot.com', ALLOW_ORIGIN: 'https://web.test',
  SESSION_SECRET: 'session-secret-dai-hon-32-ky-tu-cho-chac',
};
const ctx = { waitUntil: () => {} };
async function call(method, p, { body, headers = {} } = {}) {
  const h = Object.assign({ origin: 'https://web.test' }, headers);
  if (body !== undefined) h['content-type'] = 'application/json';
  const req = new Request('https://cms.test' + p, {
    method, headers: h,
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  const res = await worker.fetch(req, env, ctx);
  const txt = await res.text();
  let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
  return { status: res.status, body: j, headers: res.headers };
}

const checks = [];
const ck = (name, ok, got, want) => checks.push({ name, ok: !!ok, got, want });
const eq = (name, got, want) => ck(name, JSON.stringify(got) === JSON.stringify(want), got, want);
const errors = [];

/* seed dữ liệu để mọi endpoint có gì mà trả */
kv.m.set('registry', {
  value: JSON.stringify({
    rev: '2026-11-24 10:00',
    lib: [{ slug: 'a', title: 'A', chapters: 2, updated: '2026-11-20' }],
    schedule: { items: [{ slug: 'a', days: 'Thứ 3', detail: 'Ra chương 3' }], note: 'Lịch có thể đổi' },
  }),
  metadata: { saved: '2026-11-24T10:00:00.000Z' },
});
kv.m.set('stats', { value: JSON.stringify({ items: {}, swd: '', sw: 0 }), metadata: null });

(async () => {
  /* ---------- A. /api/schedule có cache biên ---------- */
  kv.reads = 0;
  for (let i = 0; i < 5; i++) await call('GET', '/api/schedule');
  eq('A/schedule 5 lần chỉ 1 lượt đọc KV', kv.reads, 1);
  ck('A/schedule trả 200', (await call('GET', '/api/schedule')).status === 200, 200, 200);

  /* ---------- B. /api/stats có cache biên ---------- */
  kv.reads = 0;
  for (let i = 0; i < 5; i++) await call('GET', '/api/stats');
  ck('B/stats 5 lần chỉ 1 lần dựng (≤2 lượt đọc: stats + rateagg)', kv.reads <= 2, kv.reads, '≤ 2');

  /* ---------- C. /api/registry có cache biên ---------- */
  kv.reads = 0;
  for (let i = 0; i < 5; i++) await call('GET', '/api/registry');
  eq('C/registry 5 lần chỉ 1 lượt đọc KV', kv.reads, 1);

  /* ---------- D. ghi xoá bản lưu ---------- */
  kv.reads = 0;
  const put = await call('PUT', '/api/registry', {
    headers: { 'x-admin-key': ADMIN },
    body: {
      lib: [{ slug: 'a', title: 'A2', chapters: 3, updated: '2026-11-24' }],
      schedule: { items: [{ slug: 'a', days: 'Thứ 4', detail: 'Ra chương 4' }], note: 'Lịch VỪA SỬA' },
    },
  });
  ck('D/PUT registry thành công', put.status === 200, put.status, 200);
  kv.reads = 0;
  const after = await call('GET', '/api/registry');
  ck('D/sau ghi, registry đọc lại KV (không trả bản cũ)', kv.reads >= 1, kv.reads, '≥ 1');
  ck('D/bản mới có hiệu lực', JSON.stringify(after.body || {}).indexOf('A2') >= 0, true, true);
  /* lịch nằm TRONG registry → sửa registry là sửa lịch: bản lưu /api/schedule
     phải đi theo, không để trang chủ giữ lịch cũ 5 phút */
  kv.reads = 0;
  const sch2 = await call('GET', '/api/schedule');
  ck('D/sau ghi registry, schedule đọc lại KV (bản lưu lịch bị xoá)', kv.reads >= 1, kv.reads, '≥ 1');
  ck('D/schedule có nội dung mới', String((sch2.body || {}).note || '') === 'Lịch VỪA SỬA', (sch2.body || {}).note, 'Lịch VỪA SỬA');

  /* ---------- E. /api/health không tốn LIST ---------- */
  kv.lists = 0;
  await call('GET', '/api/health');
  eq('E/health 1 lần không LIST nào', kv.lists, 0);
  const h = await call('GET', '/api/health');
  const st = (h.body || {}).stats || {};
  ck('E/health vẫn đếm đúng số bộ', (h.body || {}).books === 1, (h.body || {}).books, 1);
  ck('E/health có trần đọc', st.readBudget === 100000, st.readBudget, 100000);

  /* ---------- F. bộ đếm đọc THEO KHOÁ ---------- */
  eq('F/kvKeyGroup gộp đúng tiền tố', [
    budgetMod.kvKeyGroup('registry'), budgetMod.kvKeyGroup('book:abc'),
    budgetMod.kvKeyGroup('rate:x'), budgetMod.kvKeyGroup('rl:view-ip:1'),
  ], ['registry', 'book:abc', 'rate', 'rl']);
  ck('F/health trả byKey là mảng', Array.isArray(st.byKey), st.byKey, 'array');
  ck('F/byKey có ít nhất một khoá', (st.byKey || []).length >= 1, st.byKey, '≥1');
  ck('F/health trả listsToday', typeof st.listsToday === 'number', st.listsToday, 'number');
  const adm = await call('GET', '/api/admin/kv', { headers: { 'x-admin-key': ADMIN } });
  ck('F/admin/kv cũng trả byKey', Array.isArray((adm.body || {}).byKey), (adm.body || {}).byKey, 'array');

  /* ---------- G. healStaleUpdated không đụng con trỏ KV ---------- */
  kv.reads = 0; kv.writes = 0;
  const heal = await call('POST', '/api/admin/heal-updated', { headers: { 'x-admin-key': ADMIN }, body: {} });
  ck('G/heal chạy được', heal.status === 200 || heal.status === 404, heal.status, '200 hoặc 404');
  ck('G/không còn khoá heal:cursor', !kv.m.has('heal:cursor'), kv.m.has('heal:cursor'), false);

  const out = {
    tongSo: checks.length,
    dat: checks.filter((c) => c.ok).length,
    chiTiet: checks.map((c) => (c.ok ? '✓ ' : '✗ ') + c.name + (c.ok ? '' : '  (nhận: ' + JSON.stringify(c.got) + ', cần: ' + JSON.stringify(c.want) + ')')),
    errors: errors.concat(checks.filter((c) => !c.ok).map((c) => c.name)),
  };
  console.log(JSON.stringify(out, null, 1));
  process.exit(out.errors.length ? 1 : 0);
})().catch((e) => { console.error(e.stack || e); process.exit(1); });

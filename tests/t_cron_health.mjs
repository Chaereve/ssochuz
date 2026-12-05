/* ============================================================================
   TIẾT KIỆM LƯỢT ĐỌC: cron đọc `registry` MỘT lần, `health()` có cache RAM
   (02/12/2026) — chạy THẬT worker/cms.js, KV giả đếm lượt đọc/ghi.
   ----------------------------------------------------------------------------
   Bệnh cũ:
     · cron 10 phút = 144 lượt/ngày, mỗi lượt publishDueChapters đọc registry
       rồi healStaleUpdated đọc LẦN NỮA ⇒ 288 lượt đọc/ngày cho cùng một tài liệu;
     · /api/health đọc 3 khoá (registry + stats + ghim Supabase) MỖI lượt gọi,
       mà trang quản trị hỏi lại theo nhịp ⇒ mở 3 tab là 9 lượt đọc mỗi nhịp.
   Nay: cron chia sẻ một bản `registry` cho cả hai bước; health() dùng bản RAM
   20 giây, `?fresh=1` bỏ qua cache. Chạy: node tests/t_cron_health.mjs
   ========================================================================== */
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href);
const handler = mod.default;

class FakeKV {
  constructor() { this.m = new Map(); this.reads = []; this.puts = []; }
  async get(k, opt) {
    this.reads.push(k);
    const v = this.m.get(k); if (v === undefined) return null;
    if (opt && opt.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async getWithMetadata(k, opt) {
    this.reads.push(k);
    const v = this.m.get(k);
    if (v === undefined) return { value: null, metadata: null };
    return { value: opt && opt.type === 'json' ? JSON.parse(v.value) : v.value, metadata: v.metadata || null };
  }
  async put(k, value, opt) { this.puts.push(k); this.m.set(k, { value: String(value), metadata: (opt && opt.metadata) || null }); }
  async delete(k) { this.m.delete(k); }
  async list() { return { keys: [], list_complete: true }; }
}
const mkEnv = () => {
  const kv = new FakeKV();
  kv.m.set('registry', { value: JSON.stringify({ rev: 'r1', lib: [{ slug: 'a', title: 'A', updated: '2026-12-01', chapters: 2 }] }), metadata: { saved: '2026-12-01T00:00:00.000Z' } });
  return { CZ_KV: kv, ADMIN_KEY: 'k', ADMIN_EMAILS: 'a@b.c' };
};

/* ── 1. cron chỉ đọc `registry` MỘT lần ─────────────────────────────────── */
{
  const env = mkEnv();
  const pending = [];
  await handler.scheduled({ cron: '*/10 * * * *' }, env, { waitUntil(p) { pending.push(p); } });
  await Promise.all(pending);
  const regReads = env.CZ_KV.reads.filter((k) => k === 'registry').length;
  assert.equal(regReads, 1, 'một lượt cron phải đọc `registry` ĐÚNG MỘT lần (thực tế: ' + regReads + ')');
}

/* ── 2. health() cache RAM: 5 lượt gọi liên tiếp chỉ đọc KV một lần ─────── */
{
  const env = mkEnv();
  const call = () => handler.fetch(new Request('https://chuseoz-cms/api/health'), env, { waitUntil() {} });
  const r1 = await call();
  assert.equal(r1.status, 200, 'health phải trả 200');
  const readsAfterFirst = env.CZ_KV.reads.length;
  const bodies = [];
  for (let i = 0; i < 5; i++) {
    const r = await call();
    bodies.push(await r.text());
  }
  assert.equal(env.CZ_KV.reads.length, readsAfterFirst, '5 lượt gọi tiếp theo KHÔNG được đọc KV thêm (thực tế: ' + (env.CZ_KV.reads.length - readsAfterFirst) + ')');
  assert.ok(bodies.every((b) => b === bodies[0]), '5 phản hồi phải giống hệt bản cache');
  assert.ok(bodies[0].includes('"books":1'), 'bản cache vẫn phải có số bộ đúng');

  /* ── 3. ?fresh=1 bỏ qua cache ─────────────────────────────────────────── */
  const before = env.CZ_KV.reads.length;
  const rf = await handler.fetch(new Request('https://chuseoz-cms/api/health?fresh=1'), env, { waitUntil() {} });
  await rf.text();
  assert.ok(env.CZ_KV.reads.length > before, '?fresh=1 phải đọc lại KV (bỏ qua cache)');
}

console.log('ĐẠT: cron 1 lượt đọc registry; health() cache RAM 20 giây + ?fresh=1.');

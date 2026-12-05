/* ============================================================================
   KV TRẢ NULL ⇒ 404, KHÔNG phải 500 (05/12/2026)
   ----------------------------------------------------------------------------
   Lỗi thật đã tái hiện, và nó là loại tệ nhất: TRANG TRẮNG.

   `const { value, metadata } = await env.CZ_KV.getWithMetadata(key)` văng
   "Cannot destructure property 'value' of null" khi khoá CHƯA CÓ, vì Cloudflare
   KV trả `null` chứ không trả `{ value: null }`. Hệ quả:
     · /api/registry  → 500 ⇒ TRANG CHỦ, TRANG TRUYỆN, TRANG ĐỌC trắng
     · /api/book/<slug> → 500 thay vì 404 ⇒ trình đọc báo "lỗi máy chủ"
     · /api/img/<id>  → 500 thay vì trả ảnh dự phòng

   Khi nào trúng: lần deploy đầu với KV rỗng, sau khi xoá KV, hoặc bất kỳ khoá
   nào chưa kịp ghi. Câu báo "Cannot destructure property 'value' of null" không
   nói gì cho người đọc, và chủ trang sẽ đi tìm nhầm chỗ.

   Bài này chạy BUNDLE THẬT (đúng tệp sẽ deploy) trong Node, với KV giả trả
   `null` đúng như Cloudflare, và khoá rằng:
     1. KV rỗng  ⇒ 404 (hoặc trang lỗi có CORS), TUYỆT ĐỐI không 500-không-giải-thích
     2. KV có dữ liệu ⇒ 200, không hồi quy
     3. Lỗi KV (ném exception) ⇒ vẫn trả JSON có CORS, không sập im lặng

   Chạy: node tests/t_kv_null.mjs     (cần `npm run build:worker` trước)
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = path.join(ROOT, 'worker', 'cms.bundle.js');
/* `cms.bundle.js` bị .gitignore (là tệp SINH RA lúc deploy), nên CI không có
   sẵn và `npm run build` cũng không sinh nó. Bản đầu bài này thoát lỗi khi
   thiếu ⇒ CI đỏ vì lý do không liên quan tới mã. Nay tự build một lần. */
const BUILT_HERE = !fs.existsSync(BUNDLE);
function cleanupBuilt() { if (BUILT_HERE) { try { fs.unlinkSync(BUNDLE); } catch (e) {} } }
if (BUILT_HERE) {
  const { execFileSync } = await import('node:child_process');
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build_worker.mjs')], { cwd: ROOT, stdio: 'pipe' });
  } catch (e) {
    console.error('✗ không build được worker/cms.bundle.js: ' + String(e && e.message || e));
    process.exit(1);
  }
}
if (!fs.existsSync(BUNDLE)) {
  console.error('✗ vẫn thiếu worker/cms.bundle.js sau khi build.');
  process.exit(1);
}

/* Node không có Cache API — Cloudflare LUÔN có. Cấp bản giả để `edgeCached`
   chạy được, nếu không mọi endpoint đều 500 và bài này báo sai bệnh. */
globalThis.caches = { default: { async match() { return undefined; }, async put() {}, async delete() {} } };

const src = fs.readFileSync(BUNDLE, 'utf8');
const mod = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
const handler = mod.default;

const REG = JSON.stringify({ lib: [], settings: { auth: { provider: 'supabase' } } });

/* KV giả - hành xử ĐÚNG như Cloudflare: khoá không có ⇒ null */
function kvNull() {
  return {
    async get() { return null; },
    async getWithMetadata() { return null; },          /* ← đây là chỗ trúng lỗi */
    async put() { throw new Error('không được ghi trong bài này'); },
    async delete() {},
    async list() { return { keys: [], list_complete: true }; },
  };
}
function kvWith(map, opts = {}) {
  return {
    async get(k, o) { const v = map[k]; if (v == null) return null; return o && o.type === 'json' ? JSON.parse(v) : v; },
    async getWithMetadata(k) {
      if (opts.throwOn) return Promise.reject(new Error('KV hỏng (giả lập)'));
      const v = map[k];
      return v == null ? null : { value: v, metadata: null };
    },
    async put() {}, async delete() {},
    async list({ prefix = '' } = {}) {
      return { keys: Object.keys(map).filter((x) => x.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
    },
  };
}

async function call(env, p, method = 'GET') {
  const r = await handler.fetch(new Request('https://w.test' + p, { method, headers: { 'content-type': 'application/json' } }), env);
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { status: r.status, body: j, raw: t, cors: r.headers.get('access-control-allow-origin') };
}

const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); };

/* ── 1. KV RỖNG — chỗ trúng lỗi thật ──────────────────────────────────── */
{
  const env = { CZ_KV: kvNull(), SESSION_SECRET: 'x'.repeat(40) };
  /* KHÔNG đưa /api/schedule vào đây: nó gọi ra host ngoài (Supabase) để lấy
     lịch, nên trong môi trường không có mạng nó trả "fetch failed" — lỗi MÔI
     TRƯỜNG, không phải lỗi KV. Đưa vào là báo sai bệnh. */
  for (const [p, what] of [['/api/registry', 'trang chủ/trang truyện'], ['/api/book/khong-co', 'trang đọc truyện']]) {
    const r = await call(env, p);
    if (r.status === 500) {
      const msg = String((r.body && r.body.error) || '');
      check(!/destructure|Cannot read properties of null/i.test(msg),
        'KV rỗng làm ' + p + ' nổ 500 "' + msg.slice(0, 70) + '" — ' + what + ' sẽ TRẮNG với người đọc.');
      /* 500 mà là lỗi nội bộ không giải thích được cũng là lỗi */
      check(false, 'KV rỗng: ' + p + ' trả 500 (phải 404 "chưa có dữ liệu") — ' + what + ' trắng.');
    } else {
      check(r.status === 404 || r.status === 200, 'KV rỗng: ' + p + ' trả ' + r.status + ' (lạ)');
      if (r.status === 404) {
        check(/chưa có dữ liệu/.test(String((r.body && r.body.error) || '')),
          'KV rỗng: ' + p + ' trả 404 nhưng câu báo không nói "chưa có dữ liệu" cho người đọc hiểu.');
      }
    }
  }
  /* ảnh chưa có: KHÔNG được 500 */
  const img = await call(env, '/api/img/khongco');
  check(img.status !== 500, '/api/img khi ảnh chưa có trả 500 — phải là 404 hoặc ảnh dự phòng.');
}

/* ── 2. KHÔNG HỒI QUY: KV có dữ liệu ⇒ 200 ───────────────────────────── */
{
  const env = { CZ_KV: kvWith({ registry: REG }), SESSION_SECRET: 'x'.repeat(40) };
  const r = await call(env, '/api/registry');
  check(r.status === 200, 'KV có registry mà /api/registry trả ' + r.status + ' — hồi quy.');
  check(r.body && Array.isArray(r.body.lib), '/api/registry không trả mảng lib.');
}

/* ── 3. KV NÉM LỖI ⇒ vẫn phải là JSON, không sập im lặng ─────────────── */
{
  const env = { CZ_KV: kvWith({}, { throwOn: true }), SESSION_SECRET: 'x'.repeat(40) };
  const r = await call(env, '/api/registry');
  check(r.status !== 0 && r.raw.length > 0, 'KV ném lỗi ⇒ phản hồi rỗng (trình duyệt chỉ thấy "Failed to fetch").');
  check(!!r.cors, 'KV ném lỗi ⇒ thiếu header CORS (trình duyệt báo "Failed to fetch", chủ trang đoán nhầm là chưa deploy).');
}

/* ── 4. KHÔNG CÓ KV BINDING ⇒ 503 kèm chỉ dẫn (đã có, giữ cho khỏi hồi quy) ── */
{
  const r = await call({ SESSION_SECRET: 'x'.repeat(40) }, '/api/registry');
  check(r.status === 503, 'thiếu binding CZ_KV mà trả ' + r.status + ' (phải 503 kèm chỉ dẫn cách gắn KV).');
  check(/CZ_KV/.test(String((r.body && r.body.error) || '')), 'thiếu CZ_KV mà câu báo không nhắc tên biến.');
}

if (fails.length) {
  fails.forEach((f) => console.error('✗ ' + f));
  cleanupBuilt();
  process.exit(1);
}
cleanupBuilt();
console.log('ĐẠT: KV rỗng ⇒ 404 "chưa có dữ liệu" (KHÔNG phải 500 trắng trang) cho registry, truyện, ảnh; KV có dữ liệu vẫn 200; KV hỏng vẫn trả JSON có CORS; thiếu binding ⇒ 503 kèm chỉ dẫn.');

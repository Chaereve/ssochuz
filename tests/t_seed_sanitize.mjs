/* ============================================================================
   t_seed_sanitize.mjs · POST /api/seed PHẢI sanitize HTML chương
   ----------------------------------------------------------------------------
   seed là đường KHÔI PHỤC bản sao lưu (tools/pull_from_kv.py → push_to_kv.py →
   /api/seed). Bản cũ ghi thẳng HTML từ JSON vào KV không qua sanitizer — một
   tệp sao lưu bị sửa tay (hoặc sinh từ nguồn ngoài) sẽ phát ngược <script> /
   onerror / javascript: ra trang đọc cho mọi người đọc.

   putBook/putChapter luôn sanitize; bài này khoá hành vi giống hệt cho seed.
   Chạy:  node tests/t_seed_sanitize.mjs
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;

class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, opt) {
    const v = this.m.get(k);
    if (v === undefined) return null;
    if (opt && opt.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async put(k, value, opt) { this.m.set(k, { value: String(value), metadata: (opt && opt.metadata) || null }); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = '', limit = 1000, cursor } = {}) {
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    const start = cursor ? all.indexOf(cursor) + 1 : 0;
    const keys = all.slice(start, start + limit).map((name) => ({ name, metadata: this.m.get(name).metadata }));
    const done = start + limit >= all.length;
    return { keys, list_complete: done, cursor: done ? undefined : all[start + limit - 1] };
  }
}
const kv = new FakeKV();
const env = {
  ADMIN_KEY: 'a'.repeat(32), CZ_KV: kv, ALLOW_ORIGIN: 'https://web.test',
  SESSION_SECRET: 'session-secret-dai-hon-32-ky-tu-cho-chac',
};
globalThis.caches = undefined;

async function call(method, p, body) {
  const req = new Request('https://cms.test' + p, {
    method,
    headers: { origin: 'https://web.test', 'x-admin-key': env.ADMIN_KEY, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await worker.fetch(req, env, { waitUntil: () => {} });
  const txt = await res.text();
  let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
  return { status: res.status, body: j, text: txt };
}

const errors0 = [];
const ck = (cond, msg) => { if (!cond) errors0.push(msg); };
const evil = '<p>noi dung hop le</p>'
  + '<script>window.__pwned = 1</script>'
  + '<img src="https://x.test/a.png" onerror="window.__pwned = 2">'
  + '<a href="javascript:alert(1)">bam</a>'
  + '<div style="position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:9999">ke overlay</div>';

{
  const r = await call('POST', '/api/seed', { books: { 'seed-xss': { slug: 'seed-xss', chapters: [{ t: 'Chuong 1', html: evil, status: 'bogus-status' }] } } });
  ck(r.status === 200 && r.body && r.body.ok === true, 'seed/bộ có HTML độc → 200 ok, đang là: ' + r.status + ' ' + r.text);
  const got = await call('GET', '/api/book/seed-xss');
  const html = String((got.body && got.body.chapters && got.body.chapters[0] && got.body.chapters[0].html) || '');
  ck(!/<script/i.test(html), 'seed: còn thẻ <script> trong chương: ' + html);
  ck(!/onerror/i.test(html), 'seed: còn thuộc tính onerror: ' + html);
  ck(!/javascript:/i.test(html), 'seed: còn javascript: trong href: ' + html);
  ck(!/position\s*:\s*fixed/i.test(html), 'seed: còn position:fixed trong style: ' + html);
  ck(html.includes('<p>noi dung hop le</p>'), 'seed: chữ hợp lệ bị mất luôn: ' + html);
  const status = got.body && got.body.chapters && got.body.chapters[0] && got.body.chapters[0].status;
  ck(status === 'published', 'seed: status rác phải chuẩn hoá về published, đang là: ' + status);
}
/* đọc lại bộ vừa seed: sanity (bản cũ từng kiểm khóa mật mã ở đây) */
{
  const got = await call('GET', '/api/book/seed-xss');
  ck(got.status === 200, 'sanity: bộ seed-xss đọc lại được');
}

if (errors0.length) {
  console.error(JSON.stringify({ soLoi: errors0.length, errors0 }, null, 1));
  process.exit(1);
}
console.log(JSON.stringify({ dat: true, ghiChu: '/api/seed sanitize HTML chương như putBook (script/on*/javascript:/position:fixed bị gỡ)' }, null, 1));

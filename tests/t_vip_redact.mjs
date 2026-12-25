/* ============================================================================
   t_vip_redact.mjs · CHƯƠNG HỘI VIÊN KHÔNG ĐƯỢC RÒ QUA /api/book (25/12/2026)
   ----------------------------------------------------------------------------
   Lỗ hổng từng có: /api/book/<slug>/chapter/<n> đã gác Hội viên, nhưng
   /api/book/<slug> (bộ ĐẦY ĐỦ) vẫn trả TRỌN nội dung mọi chương cho bất kỳ ai
   — mở DevTools gõ một URL là đọc hết, khỏi cần Hội viên. Mirror tĩnh
   data/book/*.json sinh từ chính endpoint đó nên rò theo.

   Bài này CHẠY THẬT worker/cms.js (KV giả trong RAM) và khoá 5 hành vi:
     1. /api/book ẩn danh: chương khoá chỉ còn 3 đoạn xem thử + locked:true,
        kèm freeLimit; chương tự do giữ nguyên chữ.
     2. /toc: cờ locked trên từng chương + freeLimit (client dùng số máy chủ,
        không đoán lại luật).
     3. /chapter/<n> ẩn danh với chương khoá: locked:true + private,no-store.
     4. Quản trị (X-Admin-Key): vẫn đọc TRỌN bộ, không bị redact.
     5. free_limit_override được tôn trọng; tiêu đề có đ/Đ ("Lời Mở Đầu",
        "Ngoại Truyện") phân loại đúng (vá lỗi NFD không tách được đ).
   Chạy:  node tests/t_vip_redact.mjs
   ========================================================================== */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href);
const worker = mod.default;

class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, opt) {
    const v = this.m.get(k);
    if (v === undefined) return null;
    if (opt && opt.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async getWithMetadata(k, opt) {
    const v = this.m.get(k);
    if (v === undefined) return { value: null, metadata: null };
    const value = opt && opt.type === 'json' ? JSON.parse(v.value) : v.value;
    return { value, metadata: v.metadata };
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

async function call(method, p, body, admin) {
  const headers = { origin: 'https://web.test', 'content-type': 'application/json' };
  if (admin) headers['x-admin-key'] = env.ADMIN_KEY;
  const req = new Request('https://cms.test' + p, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await worker.fetch(req, env, { waitUntil: () => {} });
  const txt = await res.text();
  let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
  return { status: res.status, headers: res.headers, body: j, text: txt };
}

const errors = [];
const ck = (cond, msg) => { if (!cond) errors.push(msg); };

/* chương 4 đoạn: đoạn 4 mang dấu vết BI-MAT — thứ TUYỆT ĐỐI không được rò */
const para4 = (i) => '<p>mo dau ' + i + '</p><p>giua a ' + i + '</p><p>giua b ' + i + '</p><p>BI-MAT-' + i + '</p>';
const chapters = [{ t: 'Lời Mở Đầu', html: para4(0) }];
for (let i = 1; i <= 9; i++) chapters.push({ t: 'Chương ' + i, html: para4(i) });
chapters.push({ t: 'Ngoại Truyện', html: para4(10) });

{
  const r = await call('POST', '/api/seed', {
    books: {
      'vip-redact': { slug: 'vip-redact', status: 'Hoàn thành', chapters },
      'vip-override': { slug: 'vip-override', status: 'Hoàn thành', free_limit_override: 1, chapters: chapters.slice(1, 10) },
    },
  }, true);
  ck(r.status === 200 && r.body && r.body.ok === true, 'seed: phải 200 ok, đang là ' + r.status + ' ' + r.text);
}

/* 1 · bộ đầy đủ, ẩn danh: 9 chương chính, Hoàn thành → freeLimit = 3 */
{
  const r = await call('GET', '/api/book/vip-redact');
  ck(r.status === 200, 'book ẩn danh: 200, đang là ' + r.status);
  const b = r.body || {};
  ck(b.freeLimit === 3, 'book ẩn danh: freeLimit=3 (9 chính ÷ 3), đang là ' + b.freeLimit);
  const cs = b.chapters || [];
  ck(cs.length === 11, 'book ẩn danh: đủ 11 mục chương, đang là ' + cs.length);
  const full = (i) => String((cs[i] || {}).html || '').includes('BI-MAT-' + i) && !cs[i].locked;
  const redacted = (i) => {
    const h = String((cs[i] || {}).html || '');
    return cs[i] && cs[i].locked === true && !h.includes('BI-MAT-') && (h.match(/<p\b/gi) || []).length === 3 && h.includes('mo dau');
  };
  ck(full(0), 'Lời Mở Đầu (có Đ) phải TỰ DO + trọn chữ — lỗi NFD/đ tái phát nếu fail');
  for (const i of [1, 2, 3]) ck(full(i), 'Chương ' + i + ' trong ngưỡng phải trọn chữ');
  for (const i of [4, 5, 6, 7, 8, 9]) ck(redacted(i), 'Chương ' + i + ' quá ngưỡng phải redact còn 3 đoạn + locked, đang là: ' + JSON.stringify(cs[i]).slice(0, 160));
  ck(redacted(10), 'Ngoại Truyện (có đ... dấu tiếng Việt) phải khoá, đang là: ' + JSON.stringify(cs[10]).slice(0, 160));
}

/* 2 · mục lục nhẹ: cờ locked + freeLimit, không mang html */
{
  const r = await call('GET', '/api/book/vip-redact/toc');
  const b = r.body || {};
  ck(r.status === 200 && b.ok === true, 'toc: 200 ok, đang là ' + r.status + ' ' + r.text.slice(0, 120));
  ck(b.freeLimit === 3, 'toc: freeLimit=3, đang là ' + b.freeLimit);
  const cs = b.chapters || [];
  ck(cs.every((c) => !('html' in c)), 'toc: không được mang html');
  ck(!cs[0].locked && !cs[1].locked && !cs[3].locked, 'toc: mở đầu + chương 1–3 không khoá');
  ck(cs[4].locked === true && cs[9].locked === true && cs[10].locked === true, 'toc: chương 4–9 + ngoại truyện phải mang locked:true, đang là ' + JSON.stringify(cs.map((c) => !!c.locked)));
}

/* 3 · đọc 1 chương khoá, ẩn danh: xem thử + locked + không cache chung */
{
  const r = await call('GET', '/api/book/vip-redact/chapter/5'); /* vị trí 5 = 'Chương 4' — chính thứ 4 > ngưỡng 3 */
  const b = r.body || {};
  ck(r.status === 200 && b.locked === true, 'chapter khoá ẩn danh: locked:true, đang là ' + r.status + ' ' + r.text.slice(0, 160));
  const h = String((b.chapter && b.chapter.html) || '');
  ck(!h.includes('BI-MAT-'), 'chapter khoá: KHÔNG được rò đoạn BI-MAT, đang là: ' + h.slice(0, 160));
  ck(/private/.test(String(r.headers.get('cache-control') || '')), 'chapter khoá: cache-control phải private, đang là ' + r.headers.get('cache-control'));
}

/* 4 · quản trị: đọc trọn, không redact */
{
  const r = await call('GET', '/api/book/vip-redact', undefined, true);
  const cs = (r.body && r.body.chapters) || [];
  ck(cs.length === 11 && cs.every((c, i) => String(c.html || '').includes('BI-MAT-' + i)), 'admin: phải đọc TRỌN mọi chương (sửa bài trên vỏ rỗng là mất chương)');
  ck(/private/.test(String(r.headers.get('cache-control') || '')), 'admin: private,no-store để bản trọn không lọt cache chung');
}

/* 5 · free_limit_override=1: chỉ chương 1 tự do */
{
  const r = await call('GET', '/api/book/vip-override');
  const b = r.body || {};
  ck(b.freeLimit === 1, 'override: freeLimit=1, đang là ' + b.freeLimit);
  const cs = b.chapters || [];
  ck(cs[0] && !cs[0].locked && cs[1] && cs[1].locked === true, 'override: chương 1 tự do, chương 2 khoá, đang là ' + JSON.stringify(cs.map((c) => !!c.locked)));
}

/* 6 · /api/health tự kiểm thanh toán: cờ boolean, không secret; env bài này
   thiếu MEMBERSHIP_DO + bank + webhook secret → ready phải là false */
{
  const r = await call('GET', '/api/health');
  const m = (r.body || {}).membership;
  ck(r.status === 200 && m && typeof m === 'object', 'health: phải có khối membership, đang là ' + JSON.stringify(m));
  ck(m && m.ledger === false && m.bank === false && m.webhookSecret === false && m.ready === false,
    'health: env trống → ledger/bank/webhookSecret/ready đều false, đang là ' + JSON.stringify(m));
  ck(!r.text.includes(env.SESSION_SECRET) && !r.text.includes(env.ADMIN_KEY), 'health: không được lộ secret');
}

if (errors.length) {
  console.error('t_vip_redact: THẤT BẠI\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log('Chống rò chương Hội viên: /api/book + /toc + /chapter redact đúng, admin đọc trọn, override tôn trọng.');

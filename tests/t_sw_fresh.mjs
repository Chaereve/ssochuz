/* ============================================================================
   24/11/2026 · service worker — mục lục/chương không còn bị phục vụ bản cũ

   Đo CHÍNH sw.js trong một hộp cát (vm) với kho cache giả + mạng giả:
     1. chưa có bản lưu        → đi mạng, trả bản mới, chép vào kho
     2. bản lưu còn TƯƠII      → trả ngay, KHÔNG đi mạng (nhanh như cũ)
     3. bản lưu đã CŨ          → đi mạng, trả bản mới
     4. bản lưu cũ + mạng chậm → trả bản cũ ngay (không để trang trắng), mạng
                                chạy nốt và tự cập nhật kho
     5. bản lưu cũ + mất mạng  → trả bản cũ (đọc offline vẫn sống)
     6. ghi API xong (PUT)     → xoá kho API + báo các tab khác CZ_DATA_CHANGED
     7. URL có ?token= (truyện khoá mật mã đã mở) → thẳng mạng, KHÔNG vào kho
   ========================================================================== */
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

const bad = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) bad.push(m); };

/* ---------- kho cache giả (mỗi tên một Map) ---------- */
function makeCache() {
  const map = new Map();
  const k = (r) => (typeof r === 'string' ? r : r.url);
  return {
    _map: map,
    match: async (r) => { const v = map.get(k(r)); return v ? v.clone() : undefined; },
    put: async (r, res) => { map.set(k(r), res.clone()); },
    delete: async (r) => map.delete(k(r)),
    keys: async () => [...map.keys()].map((u) => ({ url: u }))
  };
}
const stores = {};
const caches = {
  open: async (name) => (stores[name] = stores[name] || makeCache()),
  keys: async () => Object.keys(stores),
  match: async () => undefined,
  delete: async (n) => delete stores[n]
};

/* ---------- mạng giả ---------- */
const net = { calls: 0, next: null, hang: false };
const fakeFetch = async (req) => {
  net.calls++;
  if (net.hang) return new Promise(() => {});          /* không bao giờ trả lời */
  const body = JSON.stringify({ chapters: net.next || ['a'] });
  return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
};

/* ----------MessageChannel giả cho clients ---------- */
const posted = [];
const listeners = {};
const sandbox = {
  self: {
    location: { origin: 'https://ssochuz.pages.dev', href: 'https://ssochuz.pages.dev/sw.js' },
    addEventListener: (t, fn) => { listeners[t] = fn; },
    clients: { matchAll: async () => [{ postMessage: (m) => posted.push(m) }, { postMessage: (m) => posted.push(m) }] },
    skipWaiting: () => {},
    navigator: { onLine: true }
  },
  caches,
  fetch: fakeFetch,
  Response, Headers, Request, Promise, Date, JSON, Math, Object, Array, String, Number, Boolean, Symbol, Map, Set,
  URL, URLSearchParams, parseInt, parseFloat, isFinite, encodeURIComponent, decodeURIComponent, RegExp, Error, TypeError,
  setTimeout: (fn, ms) => setTimeout(fn, Math.min(Number(ms) || 0, 25)),   /* NET_WAIT_MS 3.5s → 25ms */
  clearTimeout,
  console
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(SRC, sandbox, { filename: 'sw.js' });

const URL_ = 'https://ssochuz.pages.dev/api/book/beside-dragon/toc';
const fire = async (url, opts = {}) => {
  const ev = { request: new Request(url, opts), respondWith: (p) => { ev._p = p; } };
  listeners.fetch(ev);
  return ev._p;
};

/* 1 — chưa có bản lưu: đi mạng, chép vào kho */
net.next = ['a', 'b'];
let res = await fire(URL_);
let body = await res.json();
ok(net.calls === 1, '1a: chưa có bản lưu ⇒ đi mạng (calls=' + net.calls + ')');
ok(body.chapters.length === 2, '1b: trả đúng bản mạng (' + body.chapters.length + ' chương)');
const apiCache = stores['ssochuz-api'];
ok(!!apiCache && apiCache._map.has(URL_), '1c: bản mới được chép vào kho ssochuz-api');
const stored = apiCache._map.get(URL_);
ok(!!stored.headers.get('x-cz-cached-at'), '1d: bản lưu có mốc giờ x-cz-cached-at');

/* 2 — bản lưu còn tươi: trả ngay, không đi mạng */
net.calls = 0;
res = await fire(URL_);
body = await res.json();
ok(net.calls === 0, '2a: bản lưu còn tươi ⇒ KHÔNG đi mạng (calls=' + net.calls + ')');
ok(body.chapters.length === 2, '2b: vẫn trả đúng dữ liệu');

/* 3 — bản lưu đã cũ (quá FRESH_MS): đi mạng, trả bản mới */
const old = new Response(JSON.stringify({ chapters: ['a', 'b'] }), {
  status: 200, headers: { 'content-type': 'application/json', 'x-cz-cached-at': String(Date.now() - 10 * 60 * 1000) }
});
apiCache._map.set(URL_, old);
net.calls = 0; net.next = ['a', 'b', 'c'];
res = await fire(URL_);
body = await res.json();
ok(net.calls === 1, '3a: bản lưu đã cũ ⇒ đi mạng (calls=' + net.calls + ')');
ok(body.chapters.length === 3, '3b: trả bản MỚI của mạng (' + body.chapters.length + ' chương)');

/* 4 — bản lưu cũ + mạng treo: trả bản cũ ngay, rồi mạng tự cập nhật kho */
apiCache._map.set(URL_, new Response(JSON.stringify({ chapters: ['a'] }), {
  status: 200, headers: { 'content-type': 'application/json', 'x-cz-cached-at': String(Date.now() - 10 * 60 * 1000) }
}));
net.calls = 0; net.hang = true;
res = await fire(URL_);
body = await res.json();
ok(body.chapters.length === 1, '4a: mạng treo ⇒ trả bản lưu cũ cho trang (không trắng trang)');
net.hang = false; net.next = ['a', 'b', 'c', 'd'];
/* lần này mạng trả lời ⇒ kho được cập nhật */
await fire(URL_);
const after = apiCache._map.get(URL_);
const afterBody = await after.json();
ok(afterBody.chapters.length === 4, '4b: khi mạng về, kho được cập nhật bản mới (' + afterBody.chapters.length + ')');

/* 5 — bản lưu cũ + mất mạng: trả bản cũ */
apiCache._map.set(URL_, new Response(JSON.stringify({ chapters: ['a'] }), {
  status: 200, headers: { 'content-type': 'application/json', 'x-cz-cached-at': String(Date.now() - 10 * 60 * 1000) }
}));
net.calls = 0; net.hang = true;
res = await fire(URL_);
body = await res.json();
ok(body.chapters.length === 1, '5: mất mạng ⇒ dùng bản lưu cũ, đọc offline vẫn sống');
net.hang = false;

/* 6 — registry vẫn là netFirst: luôn đi mạng */
net.calls = 0;
await fire('https://ssochuz.pages.dev/api/registry');
ok(net.calls === 1, '6: /api/registry luôn đi mạng (netFirst — ngày cập nhật không trễ)');

/* 7 — ghi API xong ⇒ báo các tab khác */
posted.length = 0;
listeners.fetch({
  request: new Request('https://chuseoz-cms.kimtong1906.workers.dev/api/book/beside-dragon/chapter', { method: 'PUT', body: '{}' }),
  respondWith: () => {}
});
await new Promise((r) => setTimeout(r, 40));
ok(posted.length === 2, '7a: ghi xong báo đúng 2 tab đang mở (' + posted.length + ')');
ok(posted.every((m) => m && m.type === 'CZ_DATA_CHANGED'), '7b: thông điệp là CZ_DATA_CHANGED');
ok(posted.every((m) => /beside-dragon/.test(m.path || '')), '7c: kèm đường dẫn vừa ghi');

/* 8 — lượt ĐỌC (POST /api/view) KHÔNG được xoá sạch kho api và KHÔNG được báo
   các tab khác: mỗi lượt đọc một chương là một POST, mà bản cũ xoá toàn bộ kho
   ⇒ mục lục vừa lưu mất ngay, trang sau đó luôn đi mạng; lại còn báo các tab
   refresh theo mỗi lượt đọc. */
posted.length = 0;
net.hang = false; net.next = ['a', 'b', 'c'];
await fire(URL_);                                     /* nạp lại để có bản trong kho */
ok(apiCache._map.has(URL_), '8a: kho api có mục lục trước khi đọc');
listeners.fetch({
  request: new Request('https://ssochuz.pages.dev/api/view', { method: 'POST', body: '{}' }),
  respondWith: () => {}
});
await new Promise((r) => setTimeout(r, 40));
ok(apiCache._map.has(URL_), '8b: POST /api/view KHÔNG xoá mất mục lục đã lưu');
ok(posted.length === 0, '8c: POST /api/view KHÔNG báo các tab khác (' + posted.length + ')');

/* 9 — request no-store có khoá quản trị thì KHÔNG được chép vào kho chung:
   GET /api/registry của /admin trả registry đầy đủ (trường riêng); cất vào
   kho là người đọc sau đó trên cùng máy nhận nhầm. */
posted.length = 0;
const before9 = apiCache._map.size;
await fire('https://ssochuz.pages.dev/api/registry', { cache: 'no-store', headers: { 'x-admin-key': 'K' } });
ok(apiCache._map.size === before9, '9: no-store + x-admin-key KHÔNG ghi vào kho (' + before9 + ' → ' + apiCache._map.size + ')');

/* 10 — URL mang token= (truyện khoá mật mã ĐÃ MỞ, 1.23.0): nội dung chỉ dành cho
   người vừa nhập đúng mật mã — phải đi thẳng mạng và KHÔNG được chép vào kho,
   kể cả khi request có cache:'no-store' (toc) hay không có (chapter). Bản cũ
   gộp theo đường dẫn nên bản đầy đủ của bộ khoá nằm lại trong ssochuz-api sau
   khi chủ web đổi mật mã, offline vẫn đọc được không cần token. */
const TOK_URL = 'https://ssochuz.pages.dev/api/book/ma-duong-bi-khoa/chapter/1?token=abc.1700000000';
const TOK_TOC = 'https://ssochuz.pages.dev/api/book/ma-duong-bi-khoa/toc?token=abc.1700000000';
const before10 = apiCache._map.size;
net.calls = 0; net.next = ['bí mật'];
res = await fire(TOK_URL);
body = await res.json();
ok(net.calls === 1, '10a: token= đi thẳng mạng (calls=' + net.calls + ')');
ok(body.chapters[0] === 'bí mật', '10b: vẫn trả đúng bản mạng');
ok(!apiCache._map.has(TOK_URL) && apiCache._map.size === before10, '10c: chương mở bằng token KHÔNG bị chép vào kho');
await fire(TOK_TOC, { cache: 'no-store' });
ok(!apiCache._map.has(TOK_TOC) && apiCache._map.size === before10, '10d: mục lục mở bằng token (no-store) cũng không vào kho');
/* gọi lại lần hai vẫn đi mạng — không có bản lưu nào để trả cả */
net.calls = 0; await fire(TOK_URL);
ok(net.calls === 1, '10e: lần hai vẫn đi mạng, không có bản lưu (calls=' + net.calls + ')');
/* URL không token vẫn vào kho như cũ (đường thường không bị ảnh hưởng) */
net.calls = 0; net.next = ['x'];
const PLAIN = 'https://ssochuz.pages.dev/api/book/ma-duong-bi-khoa/chapter/2';
await fire(PLAIN);
ok(apiCache._map.has(PLAIN), '10f: chương KHÔNG token vẫn được chép vào kho như cũ');

/* ── /api/personal* KHÔNG BAO GIỜ được cache (05/12/2026) ────────────────
   Tủ truyện + tiến độ đọc là dữ liệu RIÊNG. Chặn theo đường dẫn, không chỉ
   theo header authorization: phiên hết hạn thì request không có header, và
   nếu rơi vào nhánh cache thì người sau trên cùng máy đọc được tủ người trước. */
if (!/personal\(\$\|/.test(SRC) && !SRC.includes('personal($|')) {
  console.error('✗ sw.js: /api/personal* chưa nằm trong danh sách KHÔNG cache theo đường dẫn');
  process.exitCode = 1;
}

console.log(JSON.stringify({ bai: 't_sw_fresh.mjs', kiemTra: checks, loi: bad.length, errors0: bad }, null, 1));
process.exit(bad.length ? 1 : 0);

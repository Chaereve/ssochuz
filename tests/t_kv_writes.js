/* ============================================================================
   t_kv_writes.js · GIẢM LƯỢT GHI KV Ở ĐƯỜNG CỦA NGƯỜI DÙNG (09/12/2026)
   ----------------------------------------------------------------------------
   Cloudflare báo tài khoản đã dùng 50% hạn mức NGÀY của Workers KV operations
   (gói Free: 1.000 lượt GHI + 1.000 XOÁ + 1.000 LIST, reset 00:00 UTC).
   Đo bằng KV giả trên chính worker/cms.js (xem /tmp/m2.mjs khi làm) thì phần
   lớn hạn mức bị đốt bởi HÀNG RÀO, không phải bởi dữ liệu:
     A. mỗi người xem lần đầu trong ngày: 1 khoá `rl:view…` riêng + 1 lượt GHI;
     B. mỗi cú bấm thích: 1 khoá `rl:vote:<người>` + 1 lượt GHI (dù phiếu bầu
        KHÔNG ghi KV — đã nằm trong hàng đợi RAM từ 02/12);
     C. mỗi lần lưu chương: LIST toàn bộ khoá `push:` chỉ để biết “có ai nhận
        thông báo chưa”; cron còn LIST 144 lượt/ngày để dọn một hàng đợi rỗng.
   Bài này khoá bốn thay đổi, đo bằng số thao tác KV THẬT, không đọc mã nguồn:
     1. 5 người xem một bộ trong cùng khung ⇒ KHÔNG lượt ghi nào, tối đa 1 đọc;
     2. 5 người bấm thích ⇒ 0 lượt ghi, 0 lượt LIST;
     3. cron khi không có việc ⇒ 0 lượt GHI, 0 lượt LIST;
     4. lưu chương khi chưa có người nhận thông báo ⇒ 0 lượt LIST.
   Chạy: node tests/t_kv_writes.js
   ========================================================================== */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;

class FakeKV {
  constructor(seed = {}) {
    this.m = new Map(Object.entries(seed));
    this.reads = 0; this.writes = 0; this.lists = 0; this.deletes = 0; this.byKey = {};
  }
  async get(k, o) {
    this.reads++; this.byKey[k] = (this.byKey[k] || 0) + 1;
    const v = this.m.get(k); if (v === undefined) return null;
    if (o && o.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async getWithMetadata(k, o) { return { value: await this.get(k, o), metadata: null }; }
  async put(k, v) { this.writes++; this.byKey[k] = (this.byKey[k] || 0) + 1; this.m.set(k, { value: String(v) }); }
  async delete(k) { this.deletes++; this.m.delete(k); }
  async list({ prefix = '', limit = 1000 } = {}) {
    this.lists++;
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    return { keys: all.slice(0, limit).map((n) => ({ name: n })), list_complete: true };
  }
}

const reg = { rev: 'r1', lib: [{ slug: 'truyen-a', title: 'A', author: 'X', chapters: 2, status: 'published' }] };
const book = { slug: 'truyen-a', title: 'A', chapters: [{ t: 'C1', html: '<p>x</p>' }, { t: 'C2', html: '<p>y</p>' }] };
const kv = new FakeKV({ registry: { value: JSON.stringify(reg) }, 'book:truyen-a': { value: JSON.stringify(book) } });
const env = { ADMIN_KEY: 'k'.repeat(30), CZ_KV: kv, BLOG: 'https://b.blogspot.com', ALLOW_ORIGIN: 'https://web.test' };
/* ctx KHÔNG chờ: đúng như Cloudflare — hẹn giờ ghi chạy nền, không tính vào lượt
   đồng bộ. (Bản đo đầu tiên của tôi chờ waitUntil nên thấy “5 người = 5 ghi” và
   tưởng bản sửa không có tác dụng; thực ra đó là các lượt ghi HẸN GIỜ.) */
const ctx = { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); } };
async function call(method, p, body, extra) {
  const h = Object.assign({ origin: 'https://web.test' }, extra || {});
  if (body !== undefined) h['content-type'] = 'application/json';
  const req = new Request('https://cms.test' + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await worker.fetch(req, env, ctx);
  const txt = await res.text();
  let j = null; try { j = JSON.parse(txt); } catch (e) {}
  return { status: res.status, body: j };
}
/* gọi worker với MỘT env khác (bài 6 dùng KV riêng để đếm chính xác) */
async function callWith(envX, method, p, body, extra) {
  const h = Object.assign({ origin: 'https://web.test' }, extra || {});
  if (body !== undefined) h['content-type'] = 'application/json';
  const req = new Request('https://cms.test' + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await worker.fetch(req, envX, ctx);
  const txt = await res.text();
  let j = null; try { j = JSON.parse(txt); } catch (e) {}
  return { status: res.status, body: j };
}
const snap = () => ({ r: kv.reads, w: kv.writes, l: kv.lists, d: kv.deletes });
const delta = (a, b) => ({ reads: b.r - a.r, writes: b.w - a.w, lists: b.l - a.l, deletes: b.d - a.d });

const bad = [];
const ok = (c, m) => { if (!c) bad.push(m); };

/* ---------- 1. năm người xem cùng một bộ ---------- */
{
  const a = snap();
  for (let i = 0; i < 5; i++) await call('POST', '/api/view', { slug: 'truyen-a', vid: 'may-x' + i, ch: 1 });
  const d = delta(a, snap());
  ok(d.writes === 0, '5 người xem cùng một bộ trong cùng khung KHÔNG được ghi KV (thấy ' + d.writes + ' lượt ghi; bản cũ: 5)');
  ok(d.reads <= 1, '5 người xem chỉ được ĐỌC KV tối đa 1 lần — bộ đếm gộp lô nằm trong RAM (thấy ' + d.reads + ')');
  ok(!Object.keys(kv.byKey).some((k) => /^rl:view-ip:/.test(k)), 'không còn khoá chặn theo TỪNG IP cho lượt xem (khoá cũ đốt 1 ghi/người)');
}

/* ---------- 2. năm người bấm thích ---------- */
{
  const a = snap();
  for (let i = 0; i < 5; i++) await call('POST', '/api/vote', { slug: 'truyen-a', vid: 'may-y' + i, ch: 1, vote: 1 });
  const d = delta(a, snap());
  ok(d.writes === 0, '5 người bấm thích KHÔNG được ghi KV (thấy ' + d.writes + '; bản cũ: 5 khoá rl:vote:<người>)');
  ok(d.lists === 0, 'bấm thích không được LIST');
  ok(!Object.keys(kv.byKey).some((k) => /^rl:vote:a:/.test(k)), 'không còn khoá chặn theo TỪNG NGƯỜI khi bỏ phiếu');
}

/* ---------- 3. cron khi không có việc ---------- */
{
  const a = snap();
  for (let i = 0; i < 6; i++) await worker.scheduled({ cron: '*/10 * * * *' }, env, ctx);
  await new Promise((r) => setTimeout(r, 200));
  const d = delta(a, snap());
  ok(d.writes === 0, 'cron lúc rảnh KHÔNG được ghi KV (thấy ' + d.writes + ')');
  ok(d.lists === 0, 'cron lúc rảnh KHÔNG được LIST — bản cũ LIST toàn bộ `push:` (144 lượt/ngày = đúng trần LIST) (thấy ' + d.lists + ')');
}

/* ---------- 4. lưu chương khi chưa có người nhận thông báo ---------- */
{
  /* không có sub nào trong KV ⇒ enqueuePush phải không LIST */
  const a = snap();
  const r = await call('PUT', '/api/book/truyen-a/chapter', { index: 1, chapter: { t: 'C1', html: '<p>sửa</p>' } }, { 'x-admin-key': env.ADMIN_KEY });
  const d = delta(a, snap());
  ok(r.status === 200, 'lưu chương phải thành công (thấy ' + r.status + ')');
  ok(d.lists === 0, 'lưu chương không được LIST toàn KV để dò người nhận thông báo (thấy ' + d.lists + ' lượt LIST)');
}

/* ---------- 5. cron khi có bộ ĐANG CHỜ GIỜ (chưa tới mốc) ---------- */
/* Đây là lỗi đo được trên dữ liệu thật 09/12/2026: bộ `be-my-boo` có 1 chương
   hẹn giờ TƯƠNG LAI nên registry còn `pending`/`schedNext` ⇒ mọi lượt cron đều
   coi bộ đó là "due", `readBook` rồi GHI LẠI registry dù không có gì đổi (144
   lượt đọc + 144 lượt ghi/ngày = 14% trần ghi Free, chỉ để ghi lại đúng giá
   trị cũ). Registry dưới đây ở ĐÚNG trạng thái production sau một lượt cron:
   đã có `pending`, `schedNext`, `countLabel`, `lastChapter`, `updated`. */
{
  const far = new Date(Date.now() + 6 * 3600 * 1000).toISOString();
  const reg2 = {
    rev: 'r2',
    lib: [{
      slug: 'truyen-b', title: 'B', author: 'Y', chapters: 1, status: 'published',
      updated: '2026-12-01', countLabel: '1/2', pending: 1, schedNext: far,
      lastChapter: { t: 'B1', no: 0 },
    }],
  };
  const book2 = {
    slug: 'truyen-b', title: 'B',
    chapters: [
      { t: 'B1', html: '<p>a</p>', status: 'published' },
      { t: 'B2', html: '<p>b</p>', status: 'scheduled', at: far },
    ],
  };
  const kv2 = new FakeKV({
    registry: { value: JSON.stringify(reg2) },
    'book:truyen-b': { value: JSON.stringify(book2) },
  });
  const env2 = Object.assign({}, env, { CZ_KV: kv2 });
  const b2 = kv2.writes;
  for (let i = 0; i < 6; i++) await worker.scheduled({ cron: '*/10 * * * *' }, env2, ctx);
  await new Promise((r) => setTimeout(r, 300));
  const dw = kv2.writes - b2;
  ok(dw === 0, 'bộ đang CHỜ GIỜ (mốc còn ở tương lai) không được làm cron GHI registry mỗi 10 phút — bản cũ 144 lượt/ngày (thấy ' + dw + ' lượt ghi/6 lần cron)');

  /* …nhưng khi chương ĐÃ tới mốc thì phải ghi thật: không ghi là chương
     không lên sóng, đúng thứ không được đánh đổi để tiết kiệm hạn mức. */
  const past = new Date(Date.now() - 60 * 1000).toISOString();
  const book3 = {
    slug: 'truyen-b', title: 'B',
    chapters: [
      { t: 'B1', html: '<p>a</p>', status: 'published' },
      { t: 'B2', html: '<p>b</p>', status: 'scheduled', at: past },
    ],
  };
  const kv3 = new FakeKV({
    registry: { value: JSON.stringify(reg2) },
    'book:truyen-b': { value: JSON.stringify(book3) },
  });
  const env3 = Object.assign({}, env, { CZ_KV: kv3 });
  const b3 = kv3.writes;
  await worker.scheduled({ cron: '*/10 * * * *' }, env3, ctx);
  await new Promise((r) => setTimeout(r, 400));
  ok(kv3.writes > b3, 'chương hẹn giờ ĐÃ tới mốc thì cron PHẢI ghi registry (nếu không chương không lên sóng)');
}


/* ---------- 6. đọc lại `stats` / `cmt:` không tốn lượt ĐỌC (13/12/2026) ---------- */
/* Hạn mức Free: 100.000 đọc / 100.000 ghi / 1.000 LIST mỗi ngày. Đo trên web
   thật thì phần lớn lượt ĐỌC không phải dữ liệu mới, mà là ĐỌC LẠI CÙNG một
   khoá trong vài giây: mỗi lượt xem, mỗi cú thích, mỗi lần mở trang đọc bình
   luận đều `get()` cả khoá `stats` / `cmt:<slug>`. Nay có bản đệm trong RAM
   (15 giây). Bài này khoá lại đúng hành vi đó, và khoá luôn ĐIỀU KIỆN AN TOÀN:
   đường GHI thì vẫn phải đọc thẳng KV, nếu không sẽ ghi đè mất dữ liệu mới. */
{
  const kv4 = new FakeKV({
    registry: { value: JSON.stringify(reg) },
    'book:truyen-a': { value: JSON.stringify(book) },
  });
  const env4 = Object.assign({}, env, { CZ_KV: kv4 });
  const r4 = (m, p, b, x) => callWith(env4, m, p, b, x);
  /* 3 lần đọc /api/stats liên tiếp: chỉ lần đầu chạm KV */
  const a = { r: kv4.reads, w: kv4.writes, l: kv4.lists, k: kv4.byKey.stats || 0 };
  for (let i = 0; i < 3; i++) await r4('GET', '/api/stats');
  const docStats = (kv4.byKey.stats || 0) - a.k;
  ok(docStats <= 1, '3 lần đọc /api/stats liên tiếp chỉ được ĐỌC khoá `stats` MỘT lần — bản đệm 15 giây trong RAM (thấy ' + docStats + ' lượt đọc)');

  /* 5 người bấm thích: mỗi người trước đây là 1 lượt ĐỌC khoá `stats` */
  const b = { r: kv4.reads, k: kv4.byKey.stats || 0 };
  for (let i = 0; i < 5; i++) await r4('POST', '/api/vote', { slug: 'truyen-a', vid: 'may-z' + i, ch: 1, vote: 1 });
  const docVote = (kv4.byKey.stats || 0) - b.k;
  ok(docVote === 0, '5 cú bấm thích liên tiếp không được ĐỌC KV (dùng bản đệm `stats`; bản cũ: 5 lượt đọc) — thấy ' + docVote);

  /* bình luận: đọc trang đọc nhiều lần, đăng 1 câu */
  const w0 = kv4.writes;
  await r4('POST', '/api/comments/truyen-a', { text: 'xin chào', vid: 'may-c1', ch: 1, chTitle: 'Chương 1' });
  const wCmt = kv4.writes - w0;
  ok(wCmt <= 1, 'đăng MỘT bình luận chỉ được ghi MỘT khoá `cmt:<slug>` (không thêm khoá rate limit riêng cho người thứ nhất) — thấy ' + wCmt);
  const c = { r: kv4.reads };
  for (let i = 0; i < 3; i++) await r4('GET', '/api/comments/truyen-a');
  const docCmt = kv4.reads - c.r;
  ok(docCmt <= 3, '3 lần đọc bình luận liên tiếp không đọc lại KV mỗi lần (bản đệm 15 giây) — thấy ' + docCmt);

  /* ĐIỀU KIỆN AN TOÀN: bình luận thứ hai phải thấy câu thứ nhất (đọc thẳng KV
     trước khi ghi đè cả mảng) — bản đệm chỉ được dùng cho đường ĐỌC. */
  await r4('POST', '/api/comments/truyen-a', { text: 'câu hai', vid: 'may-c2', ch: 1 });
  const arr = JSON.parse(kv4.m.get('cmt:truyen-a').value);
  ok(arr.length === 2, 'hai bình luận liên tiếp phải còn đủ cả hai trong KV (đường ghi không được dùng bản đệm cũ) — thấy ' + arr.length);

  /* Lượt xem không được ghi KV ngay (đệm tới ngưỡng hoặc hẹn giờ) */
  const v0 = kv4.writes;
  for (let i = 0; i < 20; i++) await r4('POST', '/api/view', { slug: 'truyen-a', vid: 'may-v' + i, ch: 1 });
  ok(kv4.writes - v0 === 0, '20 lượt xem không được ghi KV ngay (ngưỡng gộp 100 lượt) — thấy ' + (kv4.writes - v0));
}

/* ---------- 7. membership status không ghi lại badge giống hệt ---------- */
{
  const kvM = new FakeKV();
  const until = Date.now() + 30 * 86400000;
  const ns = {
    idFromName: (name) => name,
    get: () => ({ fetch: async () => Response.json({ active: true, until }) }),
  };
  const envM = Object.assign({}, env, { CZ_KV: kvM, SESSION_SECRET: 's'.repeat(40), MEMBERSHIP_DO: ns });
  const enc = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const head = enc({ alg: 'HS256', typ: 'JWT' });
  const payload = enc({ uid: 'member-test', email: 'reader@example.test', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 });
  const signingInput = head + '.' + payload;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(envM.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput))).toString('base64url');
  const token = signingInput + '.' + sig;
  const before = kvM.writes;
  const callMember = () => callWith(envM, 'GET', '/api/membership/status', undefined, { authorization: 'Bearer ' + token });
  const first = await callMember();
  const second = await callMember();
  ok(first.status === 200 && second.status === 200, 'membership status cần tiếp tục trả thành công cho hai lượt đọc');
  ok(kvM.writes - before === 1, 'hai lượt xem trạng thái giống nhau chỉ được ghi badge KV một lần — thấy ' + (kvM.writes - before));
  const badgeKey = 'member_badge:' + await (await import(pathToFileURL(path.join(ROOT, 'worker', 'member-spaces.js')).href)).profileId('member-test');
  const stored = JSON.parse(kvM.m.get(badgeKey).value);
  ok(stored.active === true && stored.until === until, 'badge KV phải giữ đúng trạng thái/thời hạn membership');
}

if (bad.length) { console.error('✗ t_kv_writes.js — ' + bad.length + ' lỗi:'); bad.forEach((m, i) => console.error('  ' + (i + 1) + '. ' + m)); process.exit(1); }
console.log(JSON.stringify({
  bai: 't_kv_writes.js', dat: 1, loi: 0,
  ghiChu: 'gộp lô lượt xem, bỏ khoá chặn ghi theo từng người khi bầu, cron rảnh không LIST, lịch tương lai không ghi registry lại, cache membership badge chỉ ghi khi đổi trạng thái',
}, null, 1));

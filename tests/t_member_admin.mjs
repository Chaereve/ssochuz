/* ============================================================================
   t_member_admin.mjs · DANH BẠ BẠN ĐỌC + CẤP HỘI VIÊN KHÔNG CẦN UID (26/12/2026)
   ----------------------------------------------------------------------------
   Vì sao có: màn "Cấp Hội viên thủ công" cũ bắt admin dán UID — chủ trang
   không biết UID lấy ở đâu ("nó để UID mà t ko hiểu"). Nay Worker giữ danh bạ
   (userdir trên KV, ghi lúc xác minh phiên) và:
     1. GET /api/membership/admin/users          → danh sách + trạng thái gói
     2. ?q= tìm KHÔNG DẤU theo tên/email ("meo" ra "Mèo")
     3. POST grant nhận cả EMAIL, tự tìm đúng một người; email mơ hồ → từ chối
     4. grant đi qua membershipUid: người di trú (uid mới) được cộng gói vào
        đúng sổ cũ, /api/membership/status của họ thấy ngay
     5. /api/auth/me của phiên sẵn có tự ghi danh bạ (recordUserDir)
     6. người thường gọi 2 đường admin → 403
   Chạy THẬT worker/cms.js + MembershipLedger (node:sqlite), KV giả trong RAM.
   Chạy:  node tests/t_member_admin.mjs
   ========================================================================== */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeSql } from './fake_stats_do.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href);
const worker = mod.default;
const { MembershipLedger } = await import(pathToFileURL(path.join(ROOT, 'worker', 'membership.js')).href);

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
    return { value: opt && opt.type === 'json' ? JSON.parse(v.value) : v.value, metadata: v.metadata };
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

const sql = makeSql();
const ledger = new MembershipLedger({ storage: { sql, transactionSync(fn) { sql.raw.exec('BEGIN'); try { fn(); sql.raw.exec('COMMIT'); } catch (e) { sql.raw.exec('ROLLBACK'); throw e; } } } });
const kv = new FakeKV();
const env = {
  ADMIN_KEY: 'a'.repeat(32), CZ_KV: kv, ALLOW_ORIGIN: 'https://web.test',
  SESSION_SECRET: 'session-secret-dai-hon-32-ky-tu-cho-chac',
  ADMIN_EMAILS: 'chu-trang@x.vn',
  MEMBERSHIP_DO: { idFromName: () => 'membership-ledger', get: () => ({ fetch: (u, i) => ledger.fetch(new Request(u, i)) }) },
};
globalThis.caches = undefined;

const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sessionTokenOf(user) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const data = b64u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))) + '.' +
    b64u(enc.encode(JSON.stringify({ uid: user.uid, email: user.email || '', name: user.name || '', picture: user.picture || '', iat: now, exp: now + 3600 })));
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return data + '.' + b64u(new Uint8Array(sig));
}
async function call(method, p, { token, body } = {}) {
  const headers = { origin: 'https://web.test', 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const req = new Request('https://cms.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await worker.fetch(req, env, { waitUntil: () => {} });
  const txt = await res.text();
  let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
  return { status: res.status, body: j, text: txt };
}

const errors = [];
const ck = (cond, msg) => { if (!cond) errors.push(msg); };

/* ---------- dữ liệu nền: danh bạ 2 người + 1 người di trú chưa đăng nhập lại
   (uidmap: uid Supabase cũ ↔ uid Firebase mới + 1 người missing) ---------- */
await kv.put('userdir', JSON.stringify({ users: {
  'fb-meo': { email: 'meo@x.vn', name: 'Mèo Bự', picture: '', provider: 'firebase', at: Date.now() - 1000 },
  'fb-tho': { email: 'tho@x.vn', name: 'Thỏ Trắng', picture: '', provider: 'firebase', at: Date.now() - 2000 },
} }));
await kv.put('uidmap', JSON.stringify({
  map: { 'sb-tho-cu': { uid: 'fb-tho', email: 'tho@x.vn', name: 'Thỏ Trắng', learnedAt: new Date().toISOString() } },
  byEmail: { 'tho@x.vn': 'fb-tho' },
  missing: [{ uid: 'sb-gau-cu', email: 'gau@x.vn', name: 'Gấu Nâu' }],
  ready: false,
}));

const adminTok = await sessionTokenOf({ uid: 'admin-1', email: 'chu-trang@x.vn', name: 'Chủ Trang' });
const readerTok = await sessionTokenOf({ uid: 'fb-meo', email: 'meo@x.vn', name: 'Mèo Bự' });

/* 1 · danh sách đầy đủ: 2 người danh bạ + 1 người di trú chưa về */
{
  const r = await call('GET', '/api/membership/admin/users', { token: adminTok });
  const us = (r.body && r.body.users) || [];
  ck(r.status === 200 && us.length === 3, 'users: 200 + đủ 3 người (2 danh bạ + 1 missing), đang là ' + r.status + ' n=' + us.length);
  ck(us.every((u) => typeof u.vip === 'boolean'), 'users: mỗi người phải kèm cờ vip, đang là ' + JSON.stringify(us.map((u) => u.vip)));
  ck(!us.some((u) => u.uid === 'sb-tho-cu'), 'users: người ĐÃ ánh xạ chỉ hiện uid MỚI (không nhân đôi), đang là ' + JSON.stringify(us.map((u) => u.uid)));
}

/* 2 · tìm không dấu */
{
  const r = await call('GET', '/api/membership/admin/users?q=meo', { token: adminTok });
  const us = (r.body && r.body.users) || [];
  ck(us.length === 1 && us[0].uid === 'fb-meo', 'q=meo (không dấu) phải ra đúng Mèo Bự, đang là ' + JSON.stringify(us.map((u) => u.uid)));
}

/* 3 · cấp theo EMAIL cho người di trú → vào đúng sổ uid CŨ, status của uid MỚI thấy */
{
  const r = await call('POST', '/api/membership/admin/grant', { token: adminTok, body: { uid: 'tho@x.vn', durationDays: 30 } });
  ck(r.status === 200 && r.body && r.body.ok === true, 'grant theo email: phải ok, đang là ' + r.status + ' ' + r.text.slice(0, 120));
  const vipOld = await (await ledger.fetch(new Request('https://ledger/vip?uid=sb-tho-cu'))).json();
  ck(vipOld.active === true, 'grant phải cộng vào sổ uid CŨ (membershipUid), đang là ' + JSON.stringify(vipOld));
  const thoTok = await sessionTokenOf({ uid: 'fb-tho', email: 'tho@x.vn', name: 'Thỏ Trắng' });
  const st = await call('GET', '/api/membership/status', { token: thoTok });
  ck(st.body && st.body.active === true, 'status của uid MỚI phải thấy gói ngay, đang là ' + st.text.slice(0, 120));
  const r2 = await call('GET', '/api/membership/admin/users?q=tho', { token: adminTok });
  const u2 = ((r2.body && r2.body.users) || [])[0] || {};
  ck(u2.vip === true && u2.until > Date.now(), 'users sau grant: chip VIP phải sáng kèm hạn, đang là ' + JSON.stringify(u2));
}

/* 4 · email không có / email mơ hồ → từ chối rõ lời */
{
  const r = await call('POST', '/api/membership/admin/grant', { token: adminTok, body: { uid: 'khongai@x.vn' } });
  ck(r.status === 404 && /Không tìm thấy/.test((r.body && r.body.error) || ''), 'email lạ: 404 + lời rõ, đang là ' + r.status + ' ' + r.text.slice(0, 120));
  const dup = JSON.parse((await kv.get('userdir')) || '{}');
  dup.users['fb-tho-2'] = { email: 'tho@x.vn', name: 'Thỏ Trắng Nick Phụ', at: Date.now() };
  await kv.put('userdir', JSON.stringify(dup));
  const r2 = await call('POST', '/api/membership/admin/grant', { token: adminTok, body: { uid: 'tho@x.vn' } });
  ck(r2.status === 404 && /khớp 2 tài khoản/.test((r2.body && r2.body.error) || ''), 'email trùng 2 người: phải từ chối chứ không đoán, đang là ' + r2.status + ' ' + r2.text.slice(0, 160));
  delete dup.users['fb-tho-2'];
  await kv.put('userdir', JSON.stringify(dup));
}

/* 5 · /api/auth/me của phiên sẵn có tự ghi danh bạ */
{
  const tok = await sessionTokenOf({ uid: 'fb-vit', email: 'vit@x.vn', name: 'Vịt Bầu' });
  const r = await call('GET', '/api/auth/me', { token: tok });
  ck(r.status === 200 && r.body && r.body.ok === true, 'auth/me: 200 ok, đang là ' + r.status);
  const dir = JSON.parse((await kv.get('userdir')) || '{}');
  ck(dir.users && dir.users['fb-vit'] && dir.users['fb-vit'].email === 'vit@x.vn',
    'auth/me phải ghi người vào danh bạ (recordUserDir), đang là ' + JSON.stringify(Object.keys((dir || {}).users || {})));
}

/* 6 · người thường: cả ba đường admin phải 403 */
{
  const r1 = await call('GET', '/api/membership/admin/users', { token: readerTok });
  const r2 = await call('POST', '/api/membership/admin/grant', { token: readerTok, body: { uid: 'fb-meo' } });
  const r3 = await call('POST', '/api/membership/admin/adjust', { token: readerTok, body: { uid: 'fb-meo', revoke: true } });
  ck(r1.status === 403 && r2.status === 403 && r3.status === 403, 'người thường: users/grant/adjust phải 403, đang là ' + r1.status + '/' + r2.status + '/' + r3.status);
}

/* 7 · adjust: đặt ĐÚNG hạn (lùi được — sửa cấp nhầm) + thu hồi, qua email,
   vào đúng sổ uid CŨ nhờ membershipUid — như grant */
{
  const exact = Date.now() + 9 * 86400000;
  let r = await call('POST', '/api/membership/admin/adjust', { token: adminTok, body: { email: 'tho@x.vn', until: exact } });
  ck(r.status === 200 && r.body && r.body.ok === true && r.body.until === exact,
    'adjust theo email phải đặt đúng mốc, đang là ' + r.status + ' ' + r.text.slice(0, 120));
  const thoTok2 = await sessionTokenOf({ uid: 'fb-tho', email: 'tho@x.vn', name: 'Thỏ Trắng' });
  let st = await call('GET', '/api/membership/status', { token: thoTok2 });
  ck(st.body && st.body.active === true && Number(st.body.until) === exact,
    'status của uid MỚI phải thấy mốc vừa đặt (đường membershipUid), đang là ' + JSON.stringify(st.body));
  /* LÙI hạn — chính là ca "cấp nhầm" */
  const lower = Date.now() + 1 * 86400000;
  r = await call('POST', '/api/membership/admin/adjust', { token: adminTok, body: { email: 'tho@x.vn', until: lower } });
  ck(r.status === 200 && r.body.until === lower, 'adjust phải LÙI được hạn, đang là ' + r.status);
  /* thu hồi 2 bước phía UI → server chỉ cần revoke:true */
  r = await call('POST', '/api/membership/admin/adjust', { token: adminTok, body: { email: 'tho@x.vn', revoke: true } });
  ck(r.status === 200 && r.body.ok === true && r.body.active === false, 'revoke phải tắt gói ngay, đang là ' + r.text.slice(0, 120));
  st = await call('GET', '/api/membership/status', { token: thoTok2 });
  ck(st.body && st.body.active === false, 'sau thu hồi, status phải hết hiệu lực, đang là ' + JSON.stringify(st.body));
  /* hạn vô lý phải bị chặn từ Worker */
  r = await call('POST', '/api/membership/admin/adjust', { token: adminTok, body: { email: 'tho@x.vn', until: Date.now() + 9000 * 86400000 } });
  ck(r.status === 400, 'hạn quá 20 năm phải 400, đang là ' + r.status);
}

/* 8 · x-admin-key (admin.html) đi được CẢ 4 đường membership/admin — trang
   quản trị không có phiên người dùng, chỉ có ADMIN_KEY (23/12/2026) */
{
  const keyCall = async (method, p, body) => {
    const headers = { origin: 'https://web.test', 'content-type': 'application/json', 'x-admin-key': env.ADMIN_KEY };
    const req = new Request('https://cms.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const res = await worker.fetch(req, env, { waitUntil: () => {} });
    const txt = await res.text();
    let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
    return { status: res.status, body: j, text: txt };
  };
  const r1 = await keyCall('GET', '/api/membership/admin/users?q=meo');
  ck(r1.status === 200 && ((r1.body && r1.body.users) || []).length === 1, 'x-admin-key: users phải 200, đang là ' + r1.status + ' ' + r1.text.slice(0, 120));
  const r2 = await keyCall('POST', '/api/membership/admin/grant', { uid: 'meo@x.vn', durationDays: 7 });
  ck(r2.status === 200 && r2.body && r2.body.ok === true, 'x-admin-key: grant phải 200 ok, đang là ' + r2.status + ' ' + r2.text.slice(0, 120));
  /* detail: hồ sơ gói ĐẦY ĐỦ — hạn + lịch sử đơn (bàn Hội viên trong admin) */
  const r3 = await keyCall('GET', '/api/membership/admin/detail?u=meo@x.vn');
  ck(r3.status === 200 && r3.body && r3.body.ok === true && r3.body.uid === 'fb-meo' && r3.body.active === true,
    'detail theo email: phân giải uid + active, đang là ' + r3.status + ' ' + r3.text.slice(0, 160));
  ck(Array.isArray(r3.body && r3.body.orders) && r3.body.orders.length >= 1 &&
    r3.body.orders[0].status === 'paid' && Number(r3.body.orders[0].durationDays) === 7 && Number(r3.body.orders[0].settledAt) > 0,
    'detail phải kèm lịch sử đơn (ref/amount/durationDays/settledAt), đang là ' + JSON.stringify(r3.body && r3.body.orders));
  const r4 = await keyCall('POST', '/api/membership/admin/adjust', { uid: 'fb-meo', revoke: true });
  ck(r4.status === 200 && r4.body && r4.body.active === false, 'x-admin-key: adjust/revoke phải chạy, đang là ' + r4.status + ' ' + r4.text.slice(0, 120));
  /* detail cũng là đường admin: thiếu cả phiên lẫn key → 403 */
  const r5 = await call('GET', '/api/membership/admin/detail?u=fb-meo', { token: readerTok });
  const r6 = await call('GET', '/api/membership/admin/detail?u=fb-meo', {});
  ck(r5.status === 403 && r6.status === 403, 'detail: người thường/vô danh phải 403, đang là ' + r5.status + '/' + r6.status);
  /* key SAI không được lọt */
  const badHeaders = { origin: 'https://web.test', 'x-admin-key': 'b'.repeat(32) };
  const badRes = await worker.fetch(new Request('https://cms.test/api/membership/admin/users', { headers: badHeaders }), env, { waitUntil: () => {} });
  ck(badRes.status === 403, 'x-admin-key SAI: users phải 403, đang là ' + badRes.status);
}

/* 9 · BÀN KIỂM DUYỆT ĐƠN (26/12/2026): /admin/orders thấy đơn TOÀN hệ thống
   kèm tên chủ đơn (kể cả khi sổ VIP ghi uid CŨ — tra ngược uidmap),
   /admin/stats trả số liệu, /admin/settle duyệt tay đơn chờ theo mã CK
   (gõ thường cũng nhận) và lặp lại thì báo duplicate chứ không cộng đôi. */
{
  const keyCall = async (method, p, body) => {
    const headers = { origin: 'https://web.test', 'content-type': 'application/json', 'x-admin-key': env.ADMIN_KEY };
    const req = new Request('https://cms.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const res = await worker.fetch(req, env, { waitUntil: () => {} });
    const txt = await res.text();
    let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
    return { status: res.status, body: j, text: txt };
  };
  /* đơn chờ của Thỏ — sổ VIP ghi theo uid CŨ sb-tho-cu (di trú) */
  await ledger.fetch(new Request('https://ledger/order', { method: 'POST', body: JSON.stringify({ id: crypto.randomUUID(), ref: 'SSOTEST22', uid: 'sb-tho-cu', amount: 28000 }) }));
  const o1 = await keyCall('GET', '/api/membership/admin/orders?limit=50');
  ck(o1.status === 200 && Array.isArray(o1.body && o1.body.orders) && o1.body.orders.length >= 2,
    'orders: phải 200 + đủ đơn toàn hệ thống, đang là ' + o1.status + ' ' + o1.text.slice(0, 160));
  const rowTho = ((o1.body && o1.body.orders) || []).find((o) => o.referenceCode === 'SSOTEST22');
  ck(!!rowTho && rowTho.status === 'pending' && rowTho.name === 'Thỏ Trắng' && rowTho.ownerUid === 'fb-tho',
    'orders: đơn uid CŨ phải tra ngược ra đúng chủ (Thỏ Trắng/fb-tho), đang là ' + JSON.stringify(rowTho));
  const manualRow = ((o1.body && o1.body.orders) || []).find((o) => o.status === 'paid' && o.manual === true);
  ck(!!manualRow, 'orders: đơn cấp tay phải mang cờ manual:true');
  const o2 = await keyCall('GET', '/api/membership/admin/orders?status=pending');
  ck(o2.status === 200 && ((o2.body && o2.body.orders) || []).length >= 1 && (o2.body.orders || []).every((o) => o.status === 'pending'),
    'orders?status=pending: chỉ trả đơn chờ, đang là ' + o2.status + ' ' + o2.text.slice(0, 160));
  const st1 = await keyCall('GET', '/api/membership/admin/stats');
  ck(st1.status === 200 && st1.body && Number(st1.body.pending) >= 1 && typeof st1.body.vipActive === 'number' && typeof st1.body.revenue30 === 'number',
    'stats: pending/vipActive/revenue30 phải có, đang là ' + st1.status + ' ' + st1.text.slice(0, 160));
  /* duyệt tay theo mã CK gõ thường */
  const before = Number(st1.body.pending);
  const s1 = await keyCall('POST', '/api/membership/admin/settle', { id: 'ssotest22' });
  ck(s1.status === 200 && s1.body && s1.body.ok === true && Number(s1.body.until) > Date.now(),
    'settle: duyệt tay mã thường phải ok + hạn mới, đang là ' + s1.status + ' ' + s1.text.slice(0, 160));
  const s2 = await keyCall('POST', '/api/membership/admin/settle', { id: 'SSOTEST22' });
  ck(s2.status === 200 && s2.body && s2.body.duplicate === true, 'settle lặp: phải duplicate, không cộng đôi, đang là ' + s2.status + ' ' + s2.text.slice(0, 120));
  const st2 = await keyCall('GET', '/api/membership/admin/stats');
  ck(Number(st2.body && st2.body.pending) === before - 1, 'stats: pending phải giảm 1 sau duyệt tay, đang là ' + (st2.body && st2.body.pending));
  const o3 = await keyCall('GET', '/api/membership/admin/orders?limit=50');
  const rowSau = ((o3.body && o3.body.orders) || []).find((o) => o.referenceCode === 'SSOTEST22');
  ck(!!rowSau && rowSau.status === 'paid' && rowSau.manual === true && Number(rowSau.settledAt) > 0,
    'orders sau settle: đơn phải paid + manual + settledAt, đang là ' + JSON.stringify(rowSau));
  const sBad = await keyCall('POST', '/api/membership/admin/settle', { id: 'SSOKHONG9' });
  ck(sBad.status === 404, 'settle mã lạ: phải 404, đang là ' + sBad.status);
  /* người thường / vô danh: cả 3 route mới đều 403 */
  const f1 = await call('GET', '/api/membership/admin/orders', { token: readerTok });
  const f2 = await call('GET', '/api/membership/admin/stats', {});
  const f3 = await call('POST', '/api/membership/admin/settle', { token: readerTok, body: { id: 'SSOTEST22' } });
  ck(f1.status === 403 && f2.status === 403 && f3.status === 403,
    'orders/stats/settle: người thường + vô danh phải 403, đang là ' + f1.status + '/' + f2.status + '/' + f3.status);
}


/* 10 · PHÂN TRANG + LỌC/TÌM cho bàn Hội viên (28/12/2026): ?offset=&limit=
   (limit ≤ 50), ?filter=vip|expiring (7 ngày), ?sort=name|recent. Quản trị
   nay duyệt hết danh bạ thay vì kẹt ở 12 người mới nhất. */
{
  const keyCall = async (method, p, body) => {
    const headers = { origin: 'https://web.test', 'content-type': 'application/json', 'x-admin-key': env.ADMIN_KEY };
    const req = new Request('https://cms.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const res = await worker.fetch(req, env, { waitUntil: () => {} });
    const txt = await res.text();
    let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
    return { status: res.status, body: j, text: txt };
  };
  /* ghim hạn: Mèo sắp hết (3 ngày), Thỏ còn xa (100 ngày) — Vịt & Gấu không gói */
  await keyCall('POST', '/api/membership/admin/adjust', { uid: 'fb-meo', until: Date.now() + 3 * 86400000 });
  await keyCall('POST', '/api/membership/admin/adjust', { uid: 'fb-tho', until: Date.now() + 100 * 86400000 });
  /* danh bạ lúc này: meo, tho, vit (danh bạ) + gau (missing) = 4 người */
  const p1 = await keyCall('GET', '/api/membership/admin/users?limit=3&offset=0');
  ck(p1.status === 200 && ((p1.body && p1.body.users) || []).length === 3 && Number(p1.body.total) === 4 && p1.body.hasMore === true,
    'offset=0 limit=3: 3 người đầu + total 4 + hasMore, đang là ' + p1.status + ' ' + p1.text.slice(0, 160));
  const p2 = await keyCall('GET', '/api/membership/admin/users?limit=3&offset=3');
  ck(((p2.body && p2.body.users) || []).length === 1 && p2.body.hasMore === false && Number(p2.body.offset) === 3,
    'offset=3 limit=3: nốt 1 người + hasMore false, đang là ' + p2.text.slice(0, 160));
  const vipAll = await keyCall('GET', '/api/membership/admin/users?filter=vip&limit=50');
  ck(vipAll.status === 200 && ((vipAll.body && vipAll.body.users) || []).every((u) => u.vip === true) && (vipAll.body.users || []).length === 2,
    'filter=vip: đúng 2 VIP (Mèo+Thỏ), đang là ' + vipAll.text.slice(0, 200));
  const exp = await keyCall('GET', '/api/membership/admin/users?filter=expiring');
  ck(exp.status === 200 && ((exp.body && exp.body.users) || []).length === 1 && exp.body.users[0].uid === 'fb-meo',
    'filter=expiring: đúng Mèo (3 ngày), đang là ' + exp.text.slice(0, 200));
  const byName = await keyCall('GET', '/api/membership/admin/users?sort=name&limit=50');
  const names = ((byName.body && byName.body.users) || []).map((u) => u.name);
  ck(names.length === 4 && names.join('|') === 'Gấu Nâu|Mèo Bự|Thỏ Trắng|Vịt Bầu',
    'sort=name: A→Z theo tên không dấu, đang là ' + JSON.stringify(names));
  const cap = await keyCall('GET', '/api/membership/admin/users?limit=999');
  ck(Number(cap.body && cap.body.limit) === 50, 'limit bị cắt về trần 50, đang là ' + (cap.body && cap.body.limit));
}

if (errors.length) {
  console.error('t_member_admin: THẤT BẠI\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log('Danh bạ bạn đọc + cấp/chỉnh hạn/thu hồi Hội viên + bàn kiểm duyệt đơn + phân trang/lọc: 10 nhóm hành vi đạt.');

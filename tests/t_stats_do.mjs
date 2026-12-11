/* ============================================================================
   t_stats_do.mjs · SỐ LIỆU CHẠY TRÊN DURABLE OBJECT (bản 1.29.0)
   ----------------------------------------------------------------------------
   Bối cảnh: gói Free của KV cho 1.000 lượt GHI/ngày; bình luận (1 ghi/câu) và
   đánh giá sao (1 ghi/người/lần) là hai chỗ còn đốt hạn mức sau khi đã gộp lô.
   Nay bốn nhóm (lượt xem · phiếu · sao · bình luận) đi qua DO SQLite.

   Bài này CHẠY THẬT: `worker/cms.js` + lớp `StatsHub` THẬT, chỉ thay
   `state.storage.sql` bằng `node:sqlite` (xem tests/fake_stats_do.mjs). Nên nó
   kiểm được đúng thứ dễ sai:
     1. ĐI QUA DO: bật binding thì `/api/*` trả lời bằng DO, và số lượt GHI KV
        phải bằng 0 cho lượt xem / phiếu / sao / bình luận.
     2. HÌNH DẠNG KHÔNG ĐỔI: `/api/stats` trả đúng khối cũ (views/votes/…,
        rating, ratingCount), `source` báo `do`.
     3. LUẬT CŨ GIỮ NGUYÊN: 1 người 1 lượt xem/bộ/ngày; 1 người 1 phiếu (bấm
        lại = bỏ); 1 người 1 điểm sao (gửi lại = sửa, 0 = rút); trả lời bình
        luận đã bị xoá ⇒ 400; chỉ xoá được bình luận của chính mình.
     4. ĐƯỜNG LÙI (quan trọng nhất): DO chết ⇒ Worker vẫn trả lời và vẫn ghi
        được bằng KV, KHÔNG mất dữ liệu người dùng.
     5. NHẬP DỮ LIỆU CŨ: `/api/admin/import-to-do` chép `stats` + `rateagg` +
        `cmt:*` từ KV, và trung bình sao KHÔNG tụt sau khi chép.

   Chạy:  node tests/t_stats_do.mjs
   Điều kiện đạt: mọi khoá "errors*" là [] và thoát mã 0.
   ========================================================================== */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeStatsHub } from './fake_stats_do.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(ROOT, 'worker', 'cms.js')).href)).default;

/* ------------------------------- KV giả (đếm thao tác) --------------------- */
class FakeKV {
  constructor() { this.m = new Map(); this.writes = 0; this.reads = 0; this.lists = 0; }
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
  async delete(k) { this.m.delete(k); }
  async list({ prefix = '', limit = 1000, cursor } = {}) {
    this.lists++;
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    const start = cursor ? all.indexOf(cursor) + 1 : 0;
    const keys = all.slice(start, start + limit).map((name) => ({ name, metadata: (this.m.get(name) || {}).metadata }));
    const done = start + limit >= all.length;
    return { keys, list_complete: done, cursor: done ? undefined : all[start + limit - 1] };
  }
}

const checks = [];
const bad = [];
const ck = (name, cond, got, want) => {
  checks.push(name);
  if (!cond) bad.push(name + (got === undefined ? '' : ' — thấy: ' + JSON.stringify(got) + (want === undefined ? '' : ', cần: ' + JSON.stringify(want))));
};
const eq = (name, got, want) => ck(name, JSON.stringify(got) === JSON.stringify(want), got, want);

const ADMIN = 'khoa-quan-tri-dai-cho-du-24-ky-tu';
const BLOG = 'https://chuseoz.blogspot.com';

function makeEnv(kv, hubNs) {
  const env = {
    ADMIN_KEY: ADMIN, CZ_KV: kv, BLOG, ALLOW_ORIGIN: 'https://web.test',
    SESSION_SECRET: 'session-secret-dai-hon-32-ky-tu-cho-chac',
    /* tắt đệm đọc để mỗi lần gọi là một lần đọc thật (đo được) */
    STATS_READ_TTL: '0', CMT_READ_TTL: '0',
    VIEW_FLUSH_EVENTS: '1',
  };
  if (hubNs) env.STATS_DO = hubNs;
  return env;
}

async function call(env, method, p, { body, headers = {} } = {}) {
  const h = Object.assign({ origin: 'https://web.test' }, headers);
  if (body !== undefined) h['content-type'] = 'application/json';
  const req = new Request('https://cms.test' + p, {
    method, headers: h,
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  const waits = [];
  const ctx = { waitUntil: (x) => waits.push(Promise.resolve(x)) };
  let res;
  try {
    res = await worker.fetch(req, env, ctx);
  } catch (e) {
    await Promise.all(waits);
    return { status: 500, body: { error: String(e.message) }, headers: new Headers() };
  }
  await Promise.all(waits);
  const txt = await res.text();
  let j = null;
  try { j = JSON.parse(txt); } catch (e) { j = null; }
  return { status: res.status, body: j, headers: res.headers };
}

(async () => {
  const out = {};

  /* ============ 1. LƯỢT XEM: 1 người/1 bộ/1 ngày, KHÔNG chạm KV ========== */
  {
    const kv = new FakeKV();
    const hub = await makeStatsHub();
    const env = makeEnv(kv, hub.ns);
    kv.writes = 0; kv.reads = 0;
    const v1 = await call(env, 'POST', '/api/view', { body: { slug: 'lunar-secret', vid: 'may-1', ch: 1 } });
    const v2 = await call(env, 'POST', '/api/view', { body: { slug: 'lunar-secret', vid: 'may-1', ch: 2 } });
    const v3 = await call(env, 'POST', '/api/view', { body: { slug: 'lunar-secret', vid: 'may-2', ch: 1 } });
    out.luotXem = {
      counted: [v1.body && v1.body.counted, v2.body && v2.body.counted, v3.body && v3.body.counted],
      kvWrites: kv.writes,
      doCalls: hub.count('/view'),
    };
    eq('xem/cùng một máy trong ngày chỉ tính MỘT lượt', out.luotXem.counted, [true, false, true]);
    eq('xem/không tốn lượt GHI KV nào', out.luotXem.kvWrites, 0);
    /* 2 (không phải 3): lượt trùng bị Worker chặn ngay trong RAM (`seenView`)
       nên không cần hỏi DO — đó là tiết kiệm, không phải thiếu sót. */
    ck('xem/đi qua DO', out.luotXem.doCalls >= 2, out.luotXem.doCalls, '≥ 2');

    const s = await call(env, 'GET', '/api/stats');
    const it = (s.body && s.body.items && s.body.items['lunar-secret']) || {};
    out.statsSauXem = { source: s.body && s.body.source, views: it.views, viewsDay: it.viewsDay, kvWrites: kv.writes };
    eq('stats/nguồn là DO', out.statsSauXem.source, 'do');
    eq('stats/2 máy ⇒ 2 lượt', out.statsSauXem.views, 2);
    eq('stats/có viewsDay', out.statsSauXem.viewsDay, 2);
    /* 1 lượt ghi duy nhất là bộ đếm chống spam `/api/view` trước khi rẽ vào DO
       (khoá `rl:*` của lớp IP). Bản thân số liệu không ghi KV. */
    ck('stats/đọc số liệu không ghi KV (ngoài 1 bộ đếm chống spam)', out.statsSauXem.kvWrites <= 1,
      out.statsSauXem.kvWrites, '≤ 1');
    hub.close();
  }

  /* ============ 2. PHIẾU BẦU: đặt / bấm lại / bỏ, số THẬT ngay ============ */
  {
    const kv = new FakeKV();
    const hub = await makeStatsHub();
    const env = makeEnv(kv, hub.ns);
    kv.writes = 0;
    const v1 = await call(env, 'POST', '/api/vote', { body: { slug: 'lunar-secret', vote: 1, vid: 'may-v' } });
    const v2 = await call(env, 'POST', '/api/vote', { body: { slug: 'lunar-secret', vote: 1, vid: 'may-v' } });
    const v3 = await call(env, 'POST', '/api/vote', { body: { slug: 'lunar-secret', vote: 0, vid: 'may-v' } });
    const v4 = await call(env, 'POST', '/api/vote', { body: { slug: 'lunar-secret', ch: 2, vote: 1, vid: 'may-v' } });
    out.phieu = {
      lan1: [v1.body && v1.body.changed, v1.body && v1.body.votes],
      lan2: [v2.body && v2.body.changed, v2.body && v2.body.votes],
      bo: [v3.body && v3.body.changed, v3.body && v3.body.votes],
      chuong: [v4.body && (v4.body.votes), v4.body && v4.body.total, v4.body && v4.body.chapVotes],
      queued: v1.body && v1.body.queued,
      kvWrites: kv.writes,
    };
    eq('bầu/lần đầu đặt được, 1 phiếu', out.phieu.lan1, [true, 1]);
    eq('bầu/bấm lại không tăng (changed:false)', out.phieu.lan2, [false, 1]);
    eq('bầu/bỏ phiếu về 0', out.phieu.bo, [true, 0]);
    eq('bầu/phiếu chương riêng (2) + tổng bộ (1)', out.phieu.chuong, [1, 1, { 2: 1 }]);
    eq('bầu/không còn “hàng đợi” khi số đã là số thật', out.phieu.queued, false);
    eq('bầu/không tốn lượt GHI KV nào', out.phieu.kvWrites, 0);
    hub.close();
  }

  /* ============ 3. ĐÁNH GIÁ SAO: 1 người 1 điểm, sửa, rút ================ */
  {
    const kv = new FakeKV();
    const hub = await makeStatsHub();
    const env = makeEnv(kv, hub.ns);
    kv.writes = 0;
    const r1 = await call(env, 'POST', '/api/rate', { body: { slug: 'lunar-secret', rating: 4, vid: 'may-r1' } });
    const r2 = await call(env, 'POST', '/api/rate', { body: { slug: 'lunar-secret', rating: 2, vid: 'may-r2' } });
    const me1 = await call(env, 'POST', '/api/rate/me', { body: { slug: 'lunar-secret', vid: 'may-r1' } });
    const r3 = await call(env, 'POST', '/api/rate', { body: { slug: 'lunar-secret', rating: 5, vid: 'may-r1' } });
    const me2 = await call(env, 'POST', '/api/rate/me', { body: { slug: 'lunar-secret', vid: 'may-r1' } });
    const r4 = await call(env, 'POST', '/api/rate', { body: { slug: 'lunar-secret', rating: 0, vid: 'may-r2' } });
    out.sao = {
      r1: [r1.body && r1.body.ratingCount, r1.body && r1.body.ratingAvg],
      r2: [r2.body && r2.body.ratingCount, r2.body && r2.body.ratingAvg],
      cuaToi: [me1.body && me1.body.rating, me2.body && me2.body.rating],
      sua: [r3.body && r3.body.ratingCount, r3.body && r3.body.ratingAvg],
      rut: [r4.body && r4.body.ratingCount, r4.body && r4.body.ratingAvg],
      kvWrites: kv.writes,
    };
    eq('sao/1 người ⇒ 1 lượt, 4.0', out.sao.r1, [1, 4]);
    eq('sao/2 người ⇒ (4+2)/2 = 3.0', out.sao.r2, [2, 3]);
    eq('sao/đọc được điểm của mình (4)', out.sao.cuaToi[0], 4);
    eq('sao/gửi lại là SỬA, không cộng thêm người', out.sao.sua, [2, 3.5]);
    eq('sao/đọc lại thấy điểm mới (5)', out.sao.cuaToi[1], 5);
    eq('sao/rút điểm ⇒ còn 1 người, 5.0', out.sao.rut, [1, 5]);
    eq('sao/không tốn lượt GHI KV nào', out.sao.kvWrites, 0);

    const s = await call(env, 'GET', '/api/stats');
    const it = (s.body && s.body.items && s.body.items['lunar-secret']) || {};
    eq('sao//api/stats vẫn trả rating + ratingCount như cũ', [it.rating, it.ratingCount], [5, 1]);
    hub.close();
  }

  /* ============ 4. BÌNH LUẬN: 1 câu = 1 dòng, không đọc–sửa–ghi cả mảng == */
  {
    const kv = new FakeKV();
    const hub = await makeStatsHub();
    const env = makeEnv(kv, hub.ns);
    kv.writes = 0;
    const c1 = await call(env, 'POST', '/api/comments/lunar-secret', { body: { text: 'câu một', vid: 'may-c1', name: 'A' } });
    const c2 = await call(env, 'POST', '/api/comments/lunar-secret', { body: { text: 'câu hai', vid: 'may-c2', name: 'B', ch: 2 } });
    const id1 = c1.body && c1.body.comment && c1.body.comment.id;
    const reply = await call(env, 'POST', '/api/comments/lunar-secret', { body: { text: 'trả lời', vid: 'may-c3', parentId: id1 } });
    const list = await call(env, 'GET', '/api/comments/lunar-secret');
    const listCh2 = await call(env, 'GET', '/api/comments/lunar-secret?ch=2');
    out.binhLuan = {
      tao: [c1.body && c1.body.ok, c2.body && c2.body.ok, c1.body && c1.body.count],
      traLoi: [reply.body && reply.body.ok, reply.body && reply.body.reply, reply.body && reply.body.comment && reply.body.comment.ch],
      doc: [list.body && list.body.count, (list.body && list.body.comments || []).length],
      locChuong: (listCh2.body && listCh2.body.comments || []).map((c) => c.text),
      byChapter: list.body && list.body.byChapter,
      kvWrites: kv.writes,
    };
    /* count trả về của lần đăng = số câu CỦA CHÍNH lượt đó (1), không phải tổng
       — đúng hành vi bản KV cũ; tổng thì xem mục `doc` bên dưới. */
    eq('bình luận/đăng được 2 câu, mỗi lần đếm đúng', out.binhLuan.tao, [true, true, 1]);
    eq('bình luận/trả lời kế thừa chương của câu cha (0)', out.binhLuan.traLoi, [true, true, 0]);
    eq('bình luận/đọc lại thấy đủ 3 câu, mới nhất trước', out.binhLuan.doc, [3, 3]);
    eq('bình luận/lọc theo chương 2', out.binhLuan.locChuong, ['câu hai']);
    eq('bình luận/đếm theo chương', out.binhLuan.byChapter, { 0: 2, 2: 1 });
    eq('bình luận/KHÔNG tốn lượt GHI KV nào (bản KV: 1 câu = 1 ghi)', out.binhLuan.kvWrites, 0);

    /* xoá: người khác không xoá được; xoá câu cha thì con đi theo */
    const other = await call(env, 'DELETE', '/api/comments/lunar-secret/' + encodeURIComponent(id1),
      { body: { vid: 'may-c2' } });
    ck('bình luận/người khác không xoá được (403)', other.status === 403 || other.status === 401, other.status, '403');
    const del = await call(env, 'DELETE', '/api/comments/lunar-secret/' + encodeURIComponent(id1),
      { headers: { 'x-admin-key': ADMIN } });
    out.binhLuan.xoa = { status: del.status, deletedCount: del.body && del.body.deletedCount, count: del.body && del.body.count };
    eq('bình luận/quản trị xoá câu cha ⇒ xoá CẢ câu trả lời', out.binhLuan.xoa, { status: 200, deletedCount: 2, count: 1 });
    const after = await call(env, 'GET', '/api/comments/lunar-secret');
    eq('bình luận/sau khi xoá còn 1 câu', after.body && after.body.count, 1);
    /* trả lời một câu đã bị xoá ⇒ 400 kèm lời nhắn, không tạo câu mồ côi */
    const orphan = await call(env, 'POST', '/api/comments/lunar-secret', { body: { text: 'mồ côi', vid: 'may-c4', parentId: id1 } });
    ck('bình luận/trả lời câu đã xoá ⇒ 400', orphan.status === 400, orphan.status, 400);
    hub.close();
  }

  /* ============ 5. HEALTH + do-health: biết mình đang ở đâu =============== */
  {
    const kv = new FakeKV();
    const hub = await makeStatsHub();
    const env = makeEnv(kv, hub.ns);
    await call(env, 'POST', '/api/view', { body: { slug: 'a', vid: 'm1' } });
    const h = await call(env, 'GET', '/api/health');
    out.health = { store: ((h.body || {}).stats || {}).store, doLastOk: !!((h.body || {}).stats || {}).doLastOk };
    eq('health/báo số liệu đang ở DO', out.health.store, 'do');
    ck('health/có mốc DO trả lời lần cuối', out.health.doLastOk === true, out.health.doLastOk, true);
    const dh = await call(env, 'GET', '/api/admin/do-health', { headers: { 'x-admin-key': ADMIN } });
    eq('do-health/khoẻ + đúng schema', [dh.status, dh.body && dh.body.ok, dh.body && dh.body.schema], [200, true, 'statshub-v1']);
    const dhNo = await call(env, 'GET', '/api/admin/do-health', { headers: { 'x-admin-key': ADMIN } }, {});
    ck('do-health/cần khoá quản trị', (await call(env, 'GET', '/api/admin/do-health')).status === 401, (await call(env, 'GET', '/api/admin/do-health')).status, 401);
    void dhNo;

    const kvOnly = new FakeKV();
    const h2 = await call(makeEnv(kvOnly), 'GET', '/api/health');
    eq('health/không có binding ⇒ store kv (đường lùi)', ((h2.body || {}).stats || {}).store, 'kv');
    const dh2 = await call(makeEnv(kvOnly), 'GET', '/api/admin/do-health', { headers: { 'x-admin-key': ADMIN } });
    eq('do-health/chưa bật binding ⇒ nói rõ là chưa bật', [dh2.status, dh2.body && dh2.body.bound], [200, false]);
    hub.close();
  }

  /* ============ 6. ĐƯỜNG LÙI: DO chết thì vẫn ghi được bằng KV ============ */
  {
    const kv = new FakeKV();
    const env = makeEnv(kv, {
      idFromName: (n) => n,
      get: () => ({ fetch: async () => { throw new Error('DO ngủ quá lâu / lỗi mạng'); } }),
    });
    kv.writes = 0;
    const v = await call(env, 'POST', '/api/vote', { body: { slug: 'lunar-secret', vote: 1, vid: 'may-fail' } });
    const c = await call(env, 'POST', '/api/comments/lunar-secret', { body: { text: 'vẫn phải lưu được', vid: 'may-fail' } });
    const s = await call(env, 'GET', '/api/stats');
    out.lui = {
      vote: [v.status, v.body && v.body.ok, v.body && v.body.votes],
      cmt: [c.status, c.body && c.body.ok, c.body && c.body.count],
      statsSource: s.body && s.body.source,
      kvWrites: kv.writes,
    };
    eq('lùi/DO chết vẫn bấm thích được (đi KV)', out.lui.vote, [200, true, 1]);
    eq('lùi/DO chết vẫn đăng được bình luận (đi KV)', out.lui.cmt, [200, true, 1]);
    eq('lùi/số liệu đọc từ KV', out.lui.statsSource, 'kv');
    ck('lùi/có ghi KV thật (đúng là đường cũ)', out.lui.kvWrites > 0, out.lui.kvWrites, '> 0');
    /* bình luận vừa ghi bằng KV vẫn đọc lại được bằng KV */
    const list = await call(env, 'GET', '/api/comments/lunar-secret');
    eq('lùi/bình luận ghi bằng KV đọc lại được', list.body && list.body.count, 1);
  }

  /* ============ 7. NHẬP DỮ LIỆU CŨ: stats + rateagg + cmt:* từ KV ========= */
  {
    const kv = new FakeKV();
    /* dữ liệu "của bản cũ": khối stats, blob rateagg (tổng theo bộ + điểm từng
       người), và một khoá bình luận. */
    kv.m.set('stats', { value: JSON.stringify({
      updatedAt: '2026-12-01T00:00:00.000Z',
      items: {
        'lunar-secret': {
          base: { views: 500, votes: 40 }, got: { views: 12, votes: 3 },
          days: { '2026-12-01': { v: 7, o: 2 } },
          voters: { 'a:may-1': { t: '2026-12-01T10:00:00.000Z' }, 'a:may-1#2': { t: '2026-12-01T10:05:00.000Z' } },
          chap: { 2: 1 }, updatedAt: '2026-12-01T00:00:00.000Z',
        },
        'third-person': { base: { views: 10, votes: 1 }, got: { views: 0, votes: 0 }, days: {}, voters: {}, chap: {} },
      },
    }), metadata: null });
    /* rateagg: bộ kia có 3 người chấm (1 người còn dựng lại được trong `u`) */
    kv.m.set('rateagg', { value: JSON.stringify({
      v: 2, m: 1,
      a: { 'lunar-secret': { sum: 14, n: 4 }, 'third-person': { sum: 5, n: 1 } },
      u: { 'lunar-secret|g:abc': { s: 5, t: '2026-12-01T00:00:00.000Z' } },
    }), metadata: null });
    kv.m.set('cmt:lunar-secret', { value: JSON.stringify([
      { id: 'old1', uid: 'g:abc', name: 'Cũ', text: 'bình luận cũ', ch: 1, chTitle: 'Chương 1', guest: false, createdAt: '2026-12-01T00:00:00.000Z' },
    ]), metadata: null });

    const hub = await makeStatsHub();
    const env = makeEnv(kv, hub.ns);
    const imp = await call(env, 'POST', '/api/admin/import-to-do', { headers: { 'x-admin-key': ADMIN } });
    out.nhap = { status: imp.status, statRows: imp.body && imp.body.statRows, cmtRows: imp.body && imp.body.cmtRows };
    eq('nhập/chép đủ 2 bộ + 1 bình luận', [out.nhap.status, out.nhap.statRows, out.nhap.cmtRows], [200, 2, 1]);

    const s = await call(env, 'GET', '/api/stats');
    const it = (s.body && s.body.items && s.body.items['lunar-secret']) || {};
    out.nhapSau = {
      source: s.body && s.body.source,
      views: it.views, votes: it.votes,
      day: (it.viewsDay !== undefined || true) ? [it.viewsDay, it.votesDay] : null,
      rating: [it.rating, it.ratingCount],
      chapVotes: it.chapVotes,
    };
    eq('nhập/đọc từ DO sau khi chép', out.nhapSau.source, 'do');
    eq('nhập/lượt xem = nền + đếm được', out.nhapSau.views, 512);
    eq('nhập/phiếu = nền + đếm được', out.nhapSau.votes, 43);
    eq('nhập/phiếu theo chương giữ nguyên', out.nhapSau.chapVotes, { 2: 1 });
    /* trung bình sao phải KHÔNG TỤT: bản cũ 14/4 = 3.5, không phải 5/1 = 5.0 */
    eq('nhập/trung bình sao không tụt sau khi chép', out.nhapSau.rating, [3.5, 4]);

    const cm = await call(env, 'GET', '/api/comments/lunar-secret');
    out.nhapCmt = (cm.body && cm.body.comments || []).map((c) => c.text);
    eq('nhập/bình luận cũ đọc được từ DO', out.nhapCmt, ['bình luận cũ']);

    /* người vẫn giữ phiếu: bấm bỏ phiếu của chính họ ⇒ tổng giảm, không nhân đôi */
    const un = await call(env, 'POST', '/api/vote', { body: { slug: 'lunar-secret', ch: 2, vote: 0, vid: 'may-1' } });
    out.nhapBoPhieu = { total: un.body && un.body.total, chap: un.body && un.body.chapVotes };
    eq('nhập/phiếu cũ bỏ được (không nhân đôi)', out.nhapBoPhieu, { total: 42, chap: {} });

    /* chạy lại lần nữa: phải KHÔNG nhân đôi số (nhập là idempotent) */
    await call(env, 'POST', '/api/admin/import-to-do', { headers: { 'x-admin-key': ADMIN } });
    const s2 = await call(env, 'GET', '/api/stats');
    const it2 = (s2.body && s2.body.items && s2.body.items['lunar-secret']) || {};
    out.nhapLai = { views: it2.views, votes: it2.votes, rating: [it2.rating, it2.ratingCount] };
    eq('nhập/chạy lại KHÔNG nhân đôi lượt xem', out.nhapLai.views, 512);
    eq('nhập/chạy lại KHÔNG nhân đôi điểm sao', out.nhapLai.rating, [3.5, 4]);
    hub.close();
  }

  /* ============ 8. QUẢN TRỊ TRÊN DO: gỡ phiếu + reset ==================== */
  {
    const kv = new FakeKV();
    const hub = await makeStatsHub();
    const env = makeEnv(kv, hub.ns);
    await call(env, 'POST', '/api/vote', { body: { slug: 'lunar-secret', vote: 1, vid: 'm1' } });
    await call(env, 'POST', '/api/vote', { body: { slug: 'lunar-secret', vote: 1, vid: 'm2' } });
    await call(env, 'POST', '/api/vote', { body: { slug: 'lunar-secret', ch: 1, vote: 1, vid: 'm1' } });
    const vt = await call(env, 'GET', '/api/admin/voters?slug=lunar-secret', { headers: { 'x-admin-key': ADMIN } });
    out.quanTri = {
      source: vt.body && vt.body.source,
      total: vt.body && vt.body.total,
      soNguoi: vt.body && vt.body.voters,
      chuong1: vt.body && vt.body.chapters && vt.body.chapters[1] && vt.body.chapters[1].count,
    };
    eq('quản trị/nguồn DO', out.quanTri.source, 'do');
    /* 3 phiếu (2 cả bộ + 1 chương 1) của 2 máy, nhưng khoá phiếu là 3: m1,
       m2, m1#1 — đúng như KV (phiếu chương là một khoá riêng). */
    eq('quản trị/tổng phiếu + số khoá phiếu', [out.quanTri.total, out.quanTri.soNguoi], [3, 3]);
    eq('quản trị/thấy phiếu chương 1', out.quanTri.chuong1, 1);

    const rm = await call(env, 'POST', '/api/admin/vote-remove',
      { headers: { 'x-admin-key': ADMIN }, body: { slug: 'lunar-secret', ch: 0, keys: ['a:m1'] } });
    eq('quản trị/gỡ phiếu cả bộ của một người', [rm.body && rm.body.removed, rm.body && rm.body.total], [1, 2]);
    const rs = await call(env, 'POST', '/api/admin/votes/reset',
      { headers: { 'x-admin-key': ADMIN }, body: { slug: 'lunar-secret' } });
    eq('quản trị/reset toàn bộ phiếu', [rs.body && rs.body.cleared, rs.body && rs.body.stories], [2, 1]);

    const st = await call(env, 'GET', '/api/admin/stats', { headers: { 'x-admin-key': ADMIN } });
    const it = (st.body && st.body.items && st.body.items['lunar-secret']) || {};
    eq('quản trị/admin/stats đọc DO, số đã reset', [st.body && st.body.store, it.votes], ['do', 0]);
    /* lượt xem KHÔNG bị reset theo phiếu (đúng luật cũ) */
    await call(env, 'POST', '/api/view', { body: { slug: 'lunar-secret', vid: 'm1' } });
    const st2 = await call(env, 'GET', '/api/admin/stats', { headers: { 'x-admin-key': ADMIN } });
    eq('quản trị/reset phiếu KHÔNG xoá lượt xem',
      ((st2.body.items || {})['lunar-secret'] || {}).views, 1);
    hub.close();
  }

  /* ============ 9. CRON: dọn dữ liệu cũ trong DO ========================== */
  {
    const kv = new FakeKV();
    const hub = await makeStatsHub();
    const env = makeEnv(kv, hub.ns);
    /* trồng một dòng rất cũ để xem cron có dọn không */
    hub.sql.exec(`INSERT INTO stat_day (slug, day, v, o) VALUES ('a', '2020-01-01', 5, 5)`);
    const waits = [];
    const ctx = { waitUntil: (p) => waits.push(Promise.resolve(p)) };
    await worker.scheduled({ scheduledTime: Date.now(), cron: '*/10 * * * *' }, env, ctx);
    await Promise.all(waits);
    const left = hub.sql.exec(`SELECT COUNT(*) AS n FROM stat_day WHERE day = '2020-01-01'`).one().n;
    out.cron = { swept: hub.count('/view'), rowsLeft: left };
    eq('cron/dọn sạch ngày cũ trong DO', out.cron.rowsLeft, 0);
    ck('cron/có gọi DO để dọn', out.cron.swept >= 1, out.cron.swept, '≥ 1');
    hub.close();
  }

  const errors0 = bad;
  console.log(JSON.stringify({ soKiemTra: checks.length, dat: checks.length - bad.length, hong: bad.length, errors0, chiTiet: out }, null, 2));
  if (bad.length) {
    console.error('\n✗ HỎNG ' + bad.length + ' mục');
    bad.forEach((b) => console.error('  · ' + b));
    process.exit(1);
  }
  console.log('\nDO “StatsHub” đạt hết ' + checks.length + ' kiểm tra');
})().catch((e) => {
  console.error('✗ LỖI CHẠY: ' + (e && e.stack || e));
  process.exit(1);
});

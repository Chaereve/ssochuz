/* ============================================================================
   t_check_quota.mjs · CÔNG CỤ ĐO HẠN MỨC TOÀN TÀI KHOẢN (tools/check_quota.mjs)
   ----------------------------------------------------------------------------
   Vì sao có bài này: công cụ đo hạn mức chỉ có giá trị khi SỐ TRẦN TRONG NÓ
   khớp tài liệu. Một công cụ ghi “60%” trong khi trần thật khác đi là loại sai
   nguy hiểm nhất: nó làm người vận hành yên tâm đúng lúc sắp chạm trần.

   Khoá bốn điều:
     A. mọi con số trần + ngưỡng 70% trong tools/check_quota.mjs phải XUẤT HIỆN
        trong docs/free-tier-verification.md (hai bên lệch là đỏ);
     B. evaluate(): 69,9% chưa cảnh báo, 70% cảnh báo, 100% “vượt”; tài khoản
        chưa bật R2 thì KHÔNG sinh dòng R2 (không báo động giả);
     C. measureAccount(): cộng đúng request theo từng script, đúng 4 loại thao
        tác KV, đúng Class A/B của R2; khoảng thời gian gửi lên là NGÀY UTC
        (hạn mức reset 00:00 UTC, không phải 00:00 giờ VN); có gửi Bearer token;
     D. chạy CLI khi KHÔNG có token: in phần A, nói rõ thiếu gì, thoát mã 0 —
        thiếu quyền đọc Analytics không được làm đỏ CI (bài nào đỏ mãi cũng
        bị người ta tắt).
   Chạy: node tests/t_check_quota.mjs
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errs = [];
const ok = (c, m) => { if (!c) errs.push(m); };

const mod = await import(path.join(ROOT, 'tools', 'check_quota.mjs'));
const { LIMITS, WARN_AT, evaluate, measureAccount, measureLocal, utcDay, utcMonth } = mod;

/* ---------- A. trần trong mã phải khớp tài liệu ---------- */
const doc = fs.readFileSync(path.join(ROOT, 'docs', 'free-tier-verification.md'), 'utf8');
const vn = (n) => n.toLocaleString('vi-VN');
const mustDoc = [
  [vn(LIMITS.workerRequestsPerDay) + ' request/ngày', 'request Worker/ngày'],
  [vn(LIMITS.kvReadsPerDay) + ' lượt đọc/ngày', 'lượt đọc KV/ngày'],
  [vn(LIMITS.kvWritesPerDay) + ' lượt ghi/ngày', 'lượt ghi KV/ngày'],
  [vn(LIMITS.kvDeletesPerDay) + ' xoá/ngày', 'lượt xoá KV/ngày'],
  [vn(LIMITS.kvListsPerDay) + ' LIST/ngày', 'lượt LIST KV/ngày'],
];
for (const [s, what] of mustDoc) {
  ok(doc.includes(s), `docs/free-tier-verification.md phải ghi "${s}" (${what}) để khớp LIMITS trong tools/check_quota.mjs`);
}
ok(/1 GB lưu/.test(doc), 'tài liệu phải còn câu "1 GB lưu" (trần dung lượng KV) — mã đang dùng 1 GiB');
ok(doc.includes(String(Math.round(WARN_AT * 100)) + '% hạn mức'),
  `tài liệu phải ghi ngưỡng "${Math.round(WARN_AT * 100)}% hạn mức" — mã dùng WARN_AT=${WARN_AT}`);

/* ---------- B. evaluate(): ngưỡng và trường hợp thiếu R2 ---------- */
const mk = (req, kv = {}, r2 = null) => ({ workerRequests: req, kv, r2 });
let rows = evaluate(mk(69999, { read: 69999, write: 699, delete: 700, list: 699 }));
ok(rows.some((r) => r.name.includes('Request Worker') && !r.warn && !r.over), '69.999/100.000 request KHÔNG được cảnh báo (dưới 70%)');
rows = evaluate(mk(70000));
ok(rows.some((r) => r.name.includes('Request Worker') && r.warn && !r.over), '70.000/100.000 request PHẢI cảnh báo (đúng ngưỡng 70%)');
rows = evaluate(mk(100000));
ok(rows.some((r) => r.name.includes('Request Worker') && r.over), '100.000/100.000 request PHẢI là "vượt"');
rows = evaluate(mk(10, {}, null));
ok(!rows.some((r) => r.name.startsWith('R2')), 'tài khoản chưa bật R2 ⇒ KHÔNG sinh dòng R2 (không báo động giả)');
rows = evaluate(mk(10, {}, { classA: 700000, classB: 1 }));
ok(rows.some((r) => r.name === 'R2 Class A' && r.warn), 'R2 Class A 700.000/1.000.000 phải cảnh báo');

/* ---------- C. measureAccount(): cộng số + đúng khoảng thời gian ---------- */
const calls = [];
const fakeFetch = async (url, opt) => {
  const body = JSON.parse(opt.body);
  calls.push({ url, auth: opt.headers && opt.headers.authorization, query: body.query, vars: body.variables });
  let data;
  if (/workersInvocationsAdaptive/.test(body.query)) {
    data = { viewer: { accounts: [{ workersInvocationsAdaptive: [
      { dimensions: { scriptName: 'chuseoz-cms' }, sum: { requests: 1200, errors: 3, subrequests: 900 } },
      { dimensions: { scriptName: 'chuseoz-cms' }, sum: { requests: 800, errors: 0, subrequests: 100 } },
      { dimensions: { scriptName: 'ssochuz-community' }, sum: { requests: 400, errors: 1, subrequests: 0 } },
    ] }] } };
  } else if (/kvOperationsAdaptiveGroups/.test(body.query)) {
    data = { viewer: { accounts: [{ kvOperationsAdaptiveGroups: [
      { dimensions: { actionType: 'read' }, sum: { requests: 5000 } },
      { dimensions: { actionType: 'read' }, sum: { requests: 500 } },
      { dimensions: { actionType: 'write' }, sum: { requests: 42 } },
      { dimensions: { actionType: 'list' }, sum: { requests: 7 } },
      { dimensions: { actionType: 'delete' }, sum: { requests: 1 } },
    ] }] } };
  } else {
    data = { viewer: { accounts: [{ r2OperationsAdaptiveGroups: [
      { dimensions: { actionType: 'ClassA' }, sum: { requests: 300 } },
      { dimensions: { actionType: 'ClassB' }, sum: { requests: 9000 } },
      /* tên loại KHÔNG khớp khuôn nào — ca thật khi Cloudflare đổi nhãn */
      { dimensions: { actionType: 'ListObjects' }, sum: { requests: 11 } },
    ] }] } };
  }
  return { ok: true, status: 200, json: async () => ({ data, errors: null }) };
};

const now = new Date('2026-12-04T23:30:00Z');   /* 23:30 UTC = 06:30 sáng 05/12 giờ VN */
const acc = await measureAccount({ account: 'acc123', fetchImpl: fakeFetch, now, auth: 'tok-gia' });
ok(acc.workerRequests === 2400, 'phải cộng request của MỌI Worker trong tài khoản (1200+800+400=2400), nhận: ' + acc.workerRequests);
const cms = acc.workers.find((w) => w.script === 'chuseoz-cms');
ok(cms && cms.requests === 2000 && cms.errors === 3, 'phải gộp hai dòng cùng script chuseoz-cms thành 2000 request / 3 lỗi');
ok(acc.kv.read === 5500 && acc.kv.write === 42 && acc.kv.list === 7 && acc.kv.delete === 1,
  'phải cộng theo loại thao tác KV: read 5500 · write 42 · list 7 · delete 1, nhận: ' + JSON.stringify(acc.kv));
ok(acc.r2 && acc.r2.classA === 300, 'phải tách đúng R2 Class A = 300 — nhận: ' + JSON.stringify(acc.r2));
/* Loại tên lạ (Cloudflare đổi nhãn) KHÔNG được cộng vào Class A: Class A là
   loại trần thấp hơn (1 triệu/tháng) nên cộng nhầm vào đó = báo động giả. */
ok(acc.r2 && acc.r2.classB === 9011,
  'tên loại lạ phải cộng vào Class B (nhóm rộng, không bỏ sót) chứ không vào Class A — nhận: ' + JSON.stringify(acc.r2));

ok(calls.every((c) => c.auth === 'Bearer tok-gia'), 'mọi lệnh phải gửi Authorization: Bearer <token>, nhận: ' + JSON.stringify(calls.map((c) => c.auth)));
ok(calls.every((c) => c.url === 'https://api.cloudflare.com/client/v4/graphql'), 'phải gọi đúng endpoint GraphQL');
const wq = calls.find((c) => /workersInvocationsAdaptive/.test(c.query));
ok(wq && wq.vars.datetimeStart === undefined && wq.vars.start === '2026-12-04T00:00:00Z',
  'phải đo từ 00:00 UTC của ngày UTC (hạn mức reset 00:00 UTC), nhận: ' + JSON.stringify(wq && wq.vars));
const kq = calls.find((c) => /kvOperationsAdaptiveGroups/.test(c.query));
ok(kq && kq.vars.start === '2026-12-04',
  'ngày KV phải là NGÀY UTC (2026-12-04), không phải giờ máy — 23:30 UTC vẫn thuộc ngày 04: ' + JSON.stringify(kq && kq.vars));
ok(utcDay(new Date('2026-12-04T23:30:00Z')) === '2026-12-04', 'utcDay() phải theo UTC (23:30 UTC vẫn là ngày 04)');
/* Đột biến đã lọt một lần ở đây: máy chạy UTC nên `toLocaleDateString('sv')`
   ra ĐÚNG cùng chuỗi — phép kiểm một mốc không phân biệt nổi. Phải kiểm trên
   MỌI mốc 24 giờ của một ngày: chỉ cách tính thuần UTC mới ra đúng một giá trị. */
const days = new Set();
for (let h = 0; h < 24; h++) {
  for (const m of [0, 30, 59]) days.add(utcDay(new Date(Date.UTC(2026, 11, 4, h, m, 0))));
}
ok(days.size === 1 && days.has('2026-12-04'),
  'utcDay() phải trả CÙNG một ngày cho cả 72 mốc trong ngày 04/12 UTC (cách tính theo giờ máy sẽ lệch khi máy không ở UTC), nhận: ' + JSON.stringify([...days]));
/* Máy chạy bài này ở UTC ⇒ mọi cách tính "theo giờ máy" cũng ra đúng. Cách duy
   nhất phân biệt được là chạy lại trong một TIẾN TRÌNH có TZ khác (Honolulu,
   UTC-10): 23:30 UTC ngày 04 ở đó là 13:30 ngày 04, nhưng 02:00 UTC ngày 05 ở
   đó vẫn là 16:00 ngày 04 — một cách tính theo giờ máy sẽ trả 2026-12-04 cho
   mốc thứ hai trong khi hạn mức Cloudflare đã sang ngày 05. */
const tzProbe = spawnSync(process.execPath, ['-e', `
  import(${JSON.stringify('file://' + path.join(ROOT, 'tools', 'check_quota.mjs'))}).then((m) => {
    console.log(JSON.stringify([
      m.utcDay(new Date('2026-12-05T02:00:00Z')),
      m.utcDay(new Date('2026-12-04T23:30:00Z')),
    ]));
  });
`], { encoding: 'utf8', env: Object.assign({}, process.env, { TZ: 'Pacific/Honolulu' }) });
ok(tzProbe.status === 0, 'phải chạy được phép kiểm múi giờ, lỗi: ' + String(tzProbe.stderr || '').slice(0, 200));
ok(tzProbe.stdout.trim() === '["2026-12-05","2026-12-04"]',
  'utcDay() phải theo UTC kể cả khi máy ở múi giờ khác (TZ=Pacific/Honolulu) — nhận: ' + tzProbe.stdout.trim());

ok(utcMonth(new Date('2026-12-31T23:59:00Z')) === '2026-12-01', 'utcMonth() phải trả ngày đầu tháng UTC');
ok(utcMonth(new Date('2026-12-01T00:00:00Z')) === '2026-12-01', 'utcMonth() đầu tháng vẫn là 01');

/* R2 lỗi ở tài khoản chưa bật: KHÔNG làm hỏng cả lần đo */
const noR2 = await measureAccount({
  account: 'acc123', now, auth: 'tok-gia',
  fetchImpl: async (url, opt) => {
    const q = JSON.parse(opt.body).query;
    if (/r2OperationsAdaptiveGroups/.test(q)) return { ok: false, status: 400, json: async () => ({ errors: [{ message: 'unknown dataset' }] }) };
    return fakeFetch(url, opt);
  },
});
ok(noR2.r2 === null && noR2.notes.some((n) => /R2/.test(n)), 'R2 lỗi ⇒ r2=null + ghi chú, phần còn lại vẫn đo được');
ok(noR2.workerRequests === 2400, 'lỗi R2 không được làm mất số request Worker');

/* ---------- A2. phần đo không cần token phải khớp repo thật ---------- */
const local = measureLocal(ROOT);
const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'registry.json'), 'utf8'));
ok(local.books === (reg.lib || []).length, 'số bộ phải bằng data/registry.json');
ok(local.chapters > 1000 && local.chapters < 2000, 'số chương phải đọc từ data/book (hiện ~1.283), nhận: ' + local.chapters);
ok(local.bookFiles === fs.readdirSync(path.join(ROOT, 'data', 'book')).filter((f) => f.endsWith('.json')).length,
  'số tệp book phải bằng số tệp .json trong data/book');
/* Số đo THẬT ngày 04/12/2026: 6 URL còn trỏ Supabase, 70 bìa đã sao lưu. Đây là
   phép đo mà sổ tay dựa vào để biết còn phải chạy lô mirror nào — sai một con
   số là người vận hành tưởng đã xong. */
ok(local.coverFilesMirrored >= 60, 'phải đếm bìa đã sao lưu từ src/shared/covers-manifest.json, nhận: ' + local.coverFilesMirrored);
ok(local.coverFilesOnDisk >= local.coverFilesMirrored - 5, 'số tệp bìa trên đĩa phải xấp xỉ số đã sao lưu (chênh ≤ 5 vì tệp cũ còn sót)');
ok(local.kvStoragePct > 0 && local.kvStoragePct < 100, 'dung lượng bản tĩnh phải dưới trần KV');
/* So với phép đếm ĐỘC LẬP trên registry (không dùng lại hàm của công cụ): nếu
   công cụ quên nhận diện Supabase thì cả hai đầu cùng về 0 và phép so "hai đầu
   bằng nhau" vẫn xanh — đúng loại đột biến đã lọt một lần. */
const sbIndep = new Set();
for (const b of (reg.lib || [])) {
  for (const k of ['thumb', 'slide', 'cover', 'cover_image_url']) {
    if (/supabase\.co/i.test(String(b[k] || ''))) sbIndep.add(b.slug);
  }
}
ok(local.imageUrls.supabaseBooks.length === sbIndep.size,
  `số bộ còn ảnh ở Supabase phải khớp phép đếm độc lập trên registry (${sbIndep.size}), nhận: ${local.imageUrls.supabaseBooks.length}`);
if (sbIndep.size) {
  ok(local.imageUrls.supabase > 0, 'registry còn URL Supabase thì công cụ KHÔNG được báo 0 (đã từng lọt: đếm 0 mà vẫn xanh)');
  ok([...sbIndep].every((s2) => local.imageUrls.supabaseBooks.includes(s2)), 'phải nêu đúng slug của mọi bộ còn ảnh Supabase');
}
ok(Array.isArray(local.imageUrls.supabaseBooks), 'phải có danh sách slug còn ảnh Supabase để biết chạy lô mirror nào');

/* ---------- D. CLI khi thiếu token: KHÔNG được đỏ ---------- */
const env = Object.assign({}, process.env);
delete env.CLOUDFLARE_API_TOKEN; delete env.CLOUDFLARE_ACCOUNT_ID;
const cli = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'check_quota.mjs')], { encoding: 'utf8', env, timeout: 60000 });
ok(cli.status === 0, 'chạy CLI không có token phải thoát mã 0 (thiếu quyền Analytics không phải lỗi repo), nhận: ' + cli.status);
ok(/CLOUDFLARE_API_TOKEN/.test(cli.stdout), 'CLI phải nói rõ đang thiếu CLOUDFLARE_API_TOKEN');
ok(/trần KV/.test(cli.stdout), 'CLI phải in phần đo không cần token');

/* ---------- E. công cụ phải nằm trong `npm test` và tài liệu ---------- */
const runjs = fs.readFileSync(path.join(ROOT, 'tests', 'run.js'), 'utf8');
ok(/'t_check_quota.mjs'/.test(runjs), 'tests/run.js phải chạy t_check_quota.mjs');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
ok(typeof pkg.scripts['check:quota'] === 'string', 'package.json phải có script "check:quota" cho chủ trang bấm một lệnh');

console.log(JSON.stringify({
  limits: LIMITS, warnAt: WARN_AT,
  workers: acc.workers, kv: acc.kv, r2: acc.r2,
  local: { books: local.books, chapters: local.chapters, kvStoragePct: local.kvStoragePct, supabaseUrls: local.imageUrls.supabase },
  cliExit: cli.status,
  fail: errs,
}, null, 1));
console.log(errs.length ? 'CÒN ' + errs.length + ' LỖI' : 'ĐẠT: số trần khớp tài liệu, ngưỡng 70% đúng, cộng số đúng, thiếu token không làm đỏ');
process.exit(errs.length ? 1 : 0);

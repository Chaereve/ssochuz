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
import os from 'node:os';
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
/* 08/12/2026 — TRẦN PAGES phải thành số ĐO ĐƯỢC, không phải câu chuyện trong
   chú thích workflow. Vượt 20.000 tệp là hỏng TOÀN BỘ deploy (ảnh chương mới
   cũng không lên), và mirror-covers.yml tự chạy 30 lần/tháng trên trần 500 lần
   build — hai con số đều phải khớp tài liệu. */
ok(LIMITS.pagesFilesPerDeploy === 20000, 'LIMITS.pagesFilesPerDeploy phải là 20000 — trần tệp/lần deploy của Pages');
ok(LIMITS.pagesBuildsPerMonth === 500, 'LIMITS.pagesBuildsPerMonth phải là 500 — trần build/tháng của Pages');
ok(doc.includes(vn(LIMITS.pagesFilesPerDeploy) + ' tệp/trang'),
  'docs/free-tier-verification.md phải ghi "' + vn(LIMITS.pagesFilesPerDeploy) + ' tệp/trang" (trần Pages) khớp LIMITS');
ok(doc.includes(vn(LIMITS.pagesBuildsPerMonth) + ' lần build/tháng'),
  'docs/free-tier-verification.md phải ghi "' + vn(LIMITS.pagesBuildsPerMonth) + ' lần build/tháng" khớp LIMITS');
/* phép ĐO phải thật: đo trên repo này ra số > 0 và < trần, và đúng bằng số tệp git
   theo dõi (đó chính là thứ Pages deploy) */
{
  const local = measureLocal(ROOT);
  ok(typeof local.deployFiles === 'number' && local.deployFiles > 500,
    'measureLocal phải đếm được số tệp sẽ deploy (thấy ' + JSON.stringify(local.deployFiles) + ')');
  ok(local.deployFiles < LIMITS.pagesFilesPerDeploy,
    'repo hiện tại đã vượt trần tệp Pages: ' + local.deployFiles + '/' + LIMITS.pagesFilesPerDeploy);
  ok(typeof local.pagesFilesPct === 'number' && Math.abs(local.pagesFilesPct - Math.round((local.deployFiles / LIMITS.pagesFilesPerDeploy) * 1000) / 10) < 0.001,
    'pagesFilesPct phải là phần trăm của deployFiles/trần: ' + local.pagesFilesPct);
}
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
/* Z7 (05/12/2026): ảnh chương đi đường tệp tĩnh trên Pages — công cụ phải đếm
   được cả hai đầu (manifest ↔ tệp) để báo đúng "còn bao nhiêu ảnh chưa có tệp". */
ok(typeof local.chapterFilesMirrored === 'number', 'measureLocal() phải trả chapterFilesMirrored (số ảnh chương đã sao lưu)');
const chMan = path.join(ROOT, 'src', 'shared', 'chapters-manifest.json');
if (fs.existsSync(chMan)) {
  const keys = JSON.parse(fs.readFileSync(chMan, 'utf8')).keys || [];
  ok(local.chapterFilesMirrored === keys.length, 'số ảnh chương đã sao lưu phải bằng số khoá trong chapters-manifest.json');
  const files = fs.readdirSync(path.join(ROOT, 'assets', 'chapters')).filter((f) => f !== '.gitkeep');
  ok(local.chapterFilesOnDisk === files.length, 'phải đếm tệp thật trong assets/chapters (trừ .gitkeep), nhận: ' + local.chapterFilesOnDisk);
} else {
  ok(false, 'thiếu src/shared/chapters-manifest.json — cz-story.js import tệp này, thiếu là build hỏng');
}
/* Tách URL nguồn còn lưu trong dữ liệu khỏi URL người đọc thực sự phải tải.
   Phép đếm độc lập trên registry chỉ kiểm số URL tham chiếu; sau đó kiểm riêng
   trạng thái mirror (manifest + tệp tồn tại) để không báo egress giả. */
const sbIndep = new Set(), sbUrlsIndep = new Set();
for (const b of (reg.lib || [])) {
  for (const k of ['thumb', 'slide', 'cover', 'cover_image_url']) {
    const u = String(b[k] || '');
    if (/supabase\.co/i.test(u)) { sbIndep.add(b.slug); sbUrlsIndep.add(u); }
  }
}
ok(local.imageUrls.supabaseReferenceBooks.length === sbIndep.size,
  `số bộ có URL nguồn Supabase phải khớp registry (${sbIndep.size}), nhận: ${local.imageUrls.supabaseReferenceBooks.length}`);
ok(local.imageUrls.supabaseReferences === sbUrlsIndep.size,
  `số URL nguồn Supabase phải khớp registry (${sbUrlsIndep.size}), nhận: ${local.imageUrls.supabaseReferences}`);
ok(Array.isArray(local.imageUrls.supabaseBooks), 'phải trả danh sách bộ còn thiếu bản mirror');
ok(local.imageUrls.supabase === 0 && local.imageUrls.supabaseBooks.length === 0,
  'URL gốc còn trong registry nhưng đã có manifest + tệp Pages không được báo là còn egress');
ok(local.imageUrls.mirroredSupabase === sbUrlsIndep.size,
  'mọi URL Supabase hiện tại phải được tính là mirror hoàn chỉnh nếu manifest và tệp đều có');

/* ẢNH CHƯƠNG: URL gốc có thể còn trong JSON; chỉ ảnh src chưa có mirror mới
   được tính là tải trực tiếp. */
const chapIndep = new Set();
for (const f of fs.readdirSync(path.join(ROOT, 'data', 'book'))) {
  if (!f.endsWith('.json')) continue;
  const b = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'book', f), 'utf8'));
  for (const ch of b.chapters || []) {
    const html = String(ch.html || '');
    for (const m of html.matchAll(/<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const u = String(m[1] || m[2] || '').replace(/&amp;/g, '&');
      if (/^https?:\/\//i.test(u) && /supabase\.co/i.test(u)) chapIndep.add(u);
    }
  }
}
ok(local.chapterImagesSupabaseReferences === chapIndep.size,
  `số URL ảnh chương nguồn phải khớp HTML (${chapIndep.size}), nhận: ${local.chapterImagesSupabaseReferences}`);
ok(local.chapterImagesSupabase === 0 && local.chapterImagesBooks.length === 0,
  'URL ảnh chương đã mirror (manifest + tệp) không được báo là còn egress');
ok(local.chapterImagesMirrored === chapIndep.size,
  'mọi ảnh chương Supabase hiện tại phải được tính là mirror hoàn chỉnh');

/* Fixture regression: manifest đơn lẻ không đủ nếu tệp bị thiếu; trong trường
   hợp đó ứng dụng rơi về URL nguồn và công cụ phải cảnh báo đúng 1 URL. */
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-quota-mirror-'));
  try {
    const cover = 'https://project.supabase.co/storage/v1/object/public/covers/cover.webp';
    const chapter = 'https://project.supabase.co/storage/v1/object/public/images/chapter.webp';
    const key = (url) => {
      let h = 0x811c9dc5;
      for (const b of new TextEncoder().encode(url)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
      return ('0000000' + h.toString(16)).slice(-8);
    };
    const dirs = ['data/book', 'src/shared', 'assets/covers', 'assets/chapters'];
    for (const d of dirs) fs.mkdirSync(path.join(tmp, d), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'data/registry.json'), JSON.stringify({ lib: [{ slug: 'fixture', thumb: cover }] }));
    fs.writeFileSync(path.join(tmp, 'data/book/fixture.json'), JSON.stringify({ chapters: [{ html: `<img src="${chapter}">` }] }));
    fs.writeFileSync(path.join(tmp, 'src/shared/covers-manifest.json'), JSON.stringify({ keys: [key(cover)] }));
    fs.writeFileSync(path.join(tmp, 'src/shared/chapters-manifest.json'), JSON.stringify({ keys: [key(chapter)] }));
    fs.writeFileSync(path.join(tmp, 'assets/covers', key(cover) + '.webp'), 'cover');
    fs.writeFileSync(path.join(tmp, 'assets/chapters', key(chapter) + '.webp'), 'chapter');
    let fixture = measureLocal(tmp);
    ok(fixture.imageUrls.supabase === 0 && fixture.chapterImagesSupabase === 0,
      'fixture có manifest + tệp cho cả hai loại ảnh thì không có egress Supabase');
    fs.unlinkSync(path.join(tmp, 'assets/covers', key(cover) + '.webp'));
    fs.unlinkSync(path.join(tmp, 'assets/chapters', key(chapter) + '.webp'));
    fixture = measureLocal(tmp);
    ok(fixture.imageUrls.supabase === 1 && fixture.chapterImagesSupabase === 1,
      'thiếu tệp dù manifest còn phải bị tính là fallback/egress');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/* ---------- C2. MÃ TÀI KHOẢN: đọc từ wrangler.toml, không bắt chủ trang tự khai ---------- *
 * `wrangler deploy` thay TOÀN BỘ biến thường bằng khối [vars] ⇒ mã tài khoản đặt
 * tay trên dashboard sẽ biến mất sau mỗi lần deploy. Vì vậy nó nằm trong
 * wrangler.toml cạnh SUPABASE_URL. Máy chủ đọc thẳng từ đó nghĩa là chủ trang chỉ
 * cần chuẩn bị MỘT thứ (token). Sai ở đây = check:quota im lặng bỏ phần B, và
 * người vận hành tưởng mình đang trong hạn mức trong khi chưa hề đo. */
const tomlSrc = fs.readFileSync(path.join(ROOT, 'worker', 'wrangler.toml'), 'utf8');
const accInToml = /^\s*CLOUDFLARE_ACCOUNT_ID\s*=\s*"([0-9a-f]{32})"/im.exec(tomlSrc);
ok(!!accInToml, 'worker/wrangler.toml phải có CLOUDFLARE_ACCOUNT_ID = "<32 hex>" (không phải secret, để deploy không xoá)');
ok(!!accInToml && accInToml[1] === 'a2093991b03038ce832f5cf39f732676',
  'mã tài khoản phải là mã thật của tài khoản Cloudflare đang dùng, nhận: ' + (accInToml && accInToml[1]));
/* Mã phải ĐỌC RA ĐƯỢC, không chỉ "có chuỗi trong tệp": một hằng regex sai làm
   accountFromWrangler() trả '' và cả phần B lặng lẽ bị bỏ — đỏ ở đây. */
ok(typeof mod.accountFromWrangler === 'function', 'phải export accountFromWrangler() để kiểm được nó');
if (typeof mod.accountFromWrangler === 'function') {
  ok(mod.accountFromWrangler(ROOT) === 'a2093991b03038ce832f5cf39f732676',
    'accountFromWrangler() phải đọc ra đúng mã 32 hex từ worker/wrangler.toml, nhận: "' + mod.accountFromWrangler(ROOT) + '"');
  ok(mod.accountFromWrangler(path.join(ROOT, 'docs')) === '', 'thư mục không có wrangler.toml ⇒ trả "" chứ không ném lỗi');
}
ok(!/CLOUDFLARE_API_TOKEN\s*=/.test(tomlSrc),
  'TUYỆT ĐỐI không đặt CLOUDFLARE_API_TOKEN trong wrangler.toml — token là chìa khoá, phải là secret (wrangler secret put)');
/* Mã tài khoản đã có sẵn thì thiếu biến môi trường KHÔNG còn là lý do để bỏ đo. */
const noEnv = Object.assign({}, process.env);
delete noEnv.CLOUDFLARE_ACCOUNT_ID;
for (const k of Object.keys(noEnv)) {
  ok(!/^(CLOUDFLARE_API_TOKEN|CLOUDFLARE_ACCOUNT_ID)$/.test(k) || !noEnv[k], 'phép thử môi trường: ' + k + ' không được rỗng'); 
}

/* F2 — GHÉP NỐI: mã đọc từ tệp phải ĐI VÀO đường đo, không chỉ "tệp có chuỗi
 * hex đúng". Đột biến M3 đã lọt đúng ở đây: bỏ accountFromWrangler() thì
 * main() lặng lẽ không chạy phần B, mà mọi phép kiểm trên tệp vẫn xanh.
 * Cách kiểm: dựng lại ĐÚNG biểu thức main() dùng để quyết định đo hay không. */
ok(typeof mod.resolveAccount === 'function' && typeof mod.resolveToken === 'function',
  'phải export resolveAccount()/resolveToken() — quyết định "có đo được không" phải kiểm được');
if (typeof mod.resolveAccount === 'function') {
  const envNoAcc = { CLOUDFLARE_API_TOKEN: 'tok' };          /* chỉ có token, không có biến mã */
  ok(mod.resolveAccount(envNoAcc, ROOT) === 'a2093991b03038ce832f5cf39f732676',
    'chỉ có token + mã trong wrangler.toml ⇒ vẫn đủ điều kiện đo (chủ trang chỉ cần MỘT thứ)');
  ok(mod.resolveToken(envNoAcc) === 'tok', 'resolveToken() phải đọc CLOUDFLARE_API_TOKEN');
  ok(mod.resolveAccount({ CLOUDFLARE_ACCOUNT_ID: 'ffffffffffffffffffffffffffffffff' }, ROOT)
     === 'ffffffffffffffffffffffffffffffff', 'biến môi trường CLOUDFLARE_ACCOUNT_ID phải THẮNG mã trong tệp (đo tài khoản khác được)');
  ok(mod.resolveToken({}) === '', 'không có token ⇒ rỗng (để CLI in phần A thay vì gọi mạng)');
  /* Điều kiện thật của main(): token && accountId */
  const wouldMeasure = (env) => !!(mod.resolveToken(env) && mod.resolveAccount(env, ROOT));
  ok(wouldMeasure({ CLOUDFLARE_API_TOKEN: 'tok' }) === true,
    'thiếu biến môi trường mã tài khoản KHÔNG được chặn phần B nữa');
  ok(wouldMeasure({ CLOUDFLARE_ACCOUNT_ID: 'a2093991b03038ce832f5cf39f732676' }) === false,
    'thiếu token thì KHÔNG gọi mạng (không có chìa khoá thì đừng thử)');
}

/* F3 — và main() phải DÙNG đường đó. Đột biến M5 (main tự đọc
 * process.env.CLOUDFLARE_ACCOUNT_ID, bỏ qua mã trong tệp) sống sót qua mọi
 * phép kiểm hành vi vì mọi phép kiểm đều gọi resolveAccount() trực tiếp. Chỉ
 * đọc mã nguồn mới bắt được: biến môi trường chỉ được đọc Ở MỘT CHỖ (trong hàm
 * resolve*), và main() phải lấy qua hàm đó. */
const toolSrc = fs.readFileSync(path.join(ROOT, 'tools', 'check_quota.mjs'), 'utf8');
const count = (re) => (toolSrc.match(re) || []).length;
ok(count(/\.CLOUDFLARE_ACCOUNT_ID\b/g) === 1,
  'CLOUDFLARE_ACCOUNT_ID chỉ được đọc từ env đúng 1 lần (trong resolveAccount) — đọc rải rác là chỗ để quên mã trong wrangler.toml, nhận: ' + count(/\.CLOUDFLARE_ACCOUNT_ID\b/g));
ok(count(/\.CLOUDFLARE_API_TOKEN\b/g) === 1,
  'CLOUDFLARE_API_TOKEN chỉ được đọc từ env đúng 1 lần (trong resolveToken), nhận: ' + count(/\.CLOUDFLARE_API_TOKEN\b/g));
ok(/const accountId = resolveAccount\(\);/.test(toolSrc),
  'main()/module phải lấy accountId qua resolveAccount() — đây là mắt nối giữa wrangler.toml và phần B');
ok(/const token = resolveToken\(\);/.test(toolSrc), 'phải lấy token qua resolveToken()');

/* ---------- D. CLI khi thiếu token: KHÔNG được đỏ ---------- */
const env = Object.assign({}, process.env);
delete env.CLOUDFLARE_API_TOKEN; delete env.CLOUDFLARE_ACCOUNT_ID;
const cli = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'check_quota.mjs')], { encoding: 'utf8', env, timeout: 60000 });
ok(cli.status === 0, 'chạy CLI không có token phải thoát mã 0 (thiếu quyền Analytics không phải lỗi repo), nhận: ' + cli.status);
ok(/CLOUDFLARE_API_TOKEN/.test(cli.stdout), 'CLI phải nói rõ đang thiếu CLOUDFLARE_API_TOKEN');
ok(/trần KV/.test(cli.stdout), 'CLI phải in phần đo không cần token');
/* Chủ trang đọc màn hình này để biết còn phải làm gì. Khi token thiếu nhưng mã
   tài khoản đã có trong wrangler.toml, câu "thiếu CLOUDFLARE_ACCOUNT_ID" là
   SAI và làm người ta đi tìm một việc không cần làm. */
ok(/Mã tài khoản đã có sẵn trong worker\/wrangler\.toml/.test(cli.stdout),
  'khi chỉ thiếu token, CLI phải nói rõ mã tài khoản đã có sẵn ⇒ chỉ cần một thứ');
ok(!/Thiếu CLOUDFLARE_ACCOUNT_ID/.test(cli.stdout),
  'CLI KHÔNG được đòi CLOUDFLARE_ACCOUNT_ID khi mã đã nằm trong wrangler.toml');
/* Và lời khuyên phải khớp thứ tự hai phần: bìa + ảnh chương (nếu còn). */
ok(!/còn ảnh ở Supabase \(/.test(cli.stdout) || /ẢNH CHƯƠNG/.test(cli.stdout),
  'khi còn ảnh Supabase, CLI phải nói cả ảnh chương — không chỉ "ảnh" chung chung');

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

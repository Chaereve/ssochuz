#!/usr/bin/env node
/* ============================================================================
   check_quota.mjs · ĐO HẠN MỨC MIỄN PHÍ CỦA **CẢ TÀI KHOẢN** CLOUDFLARE
   ----------------------------------------------------------------------------
   Vì sao cần: `/api/health` chỉ biết số của **chính nó**, và lại là ước lượng
   trong RAM của một isolate. Nhưng trần nguy hiểm nhất (100.000 request/ngày)
   là trần **dùng chung** cho `chuseoz-cms` + `ssochuz-community` + mọi Worker
   khác của tài khoản. Không có công cụ này thì mọi biện pháp tiết kiệm hạn mức
   đều mù: không biết mình đang ở 12% hay 94% trần.

   BA PHẦN ĐO, HAI PHẦN CHẠY KHÔNG CẦN GÌ:

     A. KHÔNG CẦN TOKEN — đo những gì repo tự biết
        · số bộ / số chương / dung lượng bản tĩnh so với trần KV 1 GB
        · số ảnh bìa đã sao lưu về `assets/covers/` (Pages: băng thông $0)
        · còn bao nhiêu URL ảnh trỏ Supabase / host ngoài
        · số ảnh chương đã sao lưu về `assets/chapters/` (Pages: băng thông $0)
        Cả khối này chạy trong CI, luôn xanh — nó là **bản chụp sức khoẻ dữ liệu**,
        không phải phép đo lưu lượng.

     B. CẦN TOKEN — số THẬT của cả tài khoản (Cloudflare GraphQL Analytics API)
        · `workersInvocationsAdaptive` → request Worker theo từng script
        · `kvOperationsAdaptiveGroups` → đọc / ghi / xoá / LIST của mọi namespace
        · `r2OperationsAdaptiveGroups` → Class A / Class B (nếu tài khoản có R2)
        Token cần đúng một quyền: **Account Analytics: Read**.
        Đây là API chỉ-đọc: công cụ này KHÔNG ghi, KHÔNG xoá, KHÔNG đổi gì
        trên Cloudflare.

   CHẠY

     node tools/check_quota.mjs
         → phần A + nhắc còn thiếu gì cho phần B. Luôn thoát mã 0.

     CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… node tools/check_quota.mjs
         → phần A + phần B, in bảng % trần và **mã thoát 1** nếu mục nào ≥ 70%
           (ngưỡng đã ghi trong docs/free-tier-verification.md §5).

     node tools/check_quota.mjs --json
         → cùng dữ liệu dạng JSON (để workflow/bảng theo dõi đọc).

   LẤY TOKEN (một lần, ~1 phút)
     dash.cloudflare.com → My Profile → API Tokens → Create Token →
     “Create Custom Token” → Permissions: **Account · Account Analytics · Read**
     → Account Resources: tài khoản của bạn → Continue → Create.
     Account ID: Workers & Pages → cột phải (hoặc cuối URL dash.cloudflare.com).
     Đặt vào GitHub: Settings → Secrets and variables → Actions →
     · Secret   CLOUDFLARE_API_TOKEN     (dùng CHUNG tên với workflow deploy)
     · Variable CLOUDFLARE_ACCOUNT_ID    (workflow deploy đã dùng tên này)
     KHÔNG dán token vào tệp trong repo (`check_secrets.js` sẽ báo đỏ).
   ========================================================================== */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { coverKey } from '../src/shared/cover-mirror.js';
import { imageKey, remoteImageSrcs } from '../src/shared/static-images.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AS_JSON = process.argv.includes('--json');
/* Mã tài khoản KHÔNG phải bí mật ⇒ nó nằm sẵn trong worker/wrangler.toml (đặt
   ở đó để `wrangler deploy` không xoá mất, xem chú thích trong tệp). Nhờ vậy
   chủ trang chỉ phải chuẩn bị ĐÚNG MỘT thứ: token. Biến môi trường vẫn thắng. */
export function accountFromWrangler(root = ROOT) {
  try {
    const toml = readFileSync(path.join(root, 'worker', 'wrangler.toml'), 'utf8');
    const m = /^\s*CLOUDFLARE_ACCOUNT_ID\s*=\s*"([0-9a-f]{32})"/im.exec(toml);
    return m ? m[1] : '';
  } catch (e) { return ''; }
}
/* Hai hàm nhỏ để phép kiểm chứng minh được "mã đọc từ tệp ĐI VÀO đường đo",
   chứ không chỉ "tệp có chuỗi hex đúng". Biến môi trường luôn thắng. */
export function resolveToken(env = process.env) {
  return String(env.CLOUDFLARE_API_TOKEN || '').trim();
}
export function resolveAccount(env = process.env, root = ROOT) {
  return String(env.CLOUDFLARE_ACCOUNT_ID || '').trim() || accountFromWrangler(root);
}
const token = resolveToken();
const accountId = resolveAccount();

const KB = 1024, MB = 1024 * 1024;
const fmt = (n) => (n >= MB ? (n / MB).toFixed(2) + ' MB' : (n / KB).toFixed(1) + ' KB');
const num = (n) => Number(n || 0).toLocaleString('vi-VN');

/* Trần gói Free — nguồn: docs/free-tier-verification.md (đã xác minh 30/09/2026).
   Đổi trần ở đây thì sửa cả tài liệu đó; bài tests/t_check_quota.mjs khoá hai
   bên khớp nhau nên không thể lệch âm thầm. */
export const LIMITS = {
  workerRequestsPerDay: 100000,
  /* TRẦN CLOUDFLARE PAGES — không phải quota theo tháng mà là trần CỨNG của một
     lần deploy: vượt 20.000 tệp là hỏng TOÀN BỘ lần deploy, không chỉ ảnh mới.
     Cùng với 500 lần build/tháng và 25 MB/tệp (mirror-covers.yml ghi rõ lý do
     chọn Pages thay R2). Đếm tệp trong bản deploy = số tệp git theo dõi. */
  pagesFilesPerDeploy: 20000,
  pagesBuildsPerMonth: 500,
  kvReadsPerDay: 100000,
  kvWritesPerDay: 1000,
  kvDeletesPerDay: 1000,
  kvListsPerDay: 1000,
  kvStorageBytes: 1 * 1024 * MB,
  r2ClassAPerMonth: 1_000_000,
  r2ClassBPerMonth: 10_000_000,
};
/* Ngưỡng cảnh báo: docs/free-tier-verification.md §5 — “> 70% coi như sự kiện
   vận hành”. Một con số, một chỗ. */
export const WARN_AT = 0.7;

/* ============================ A · KHÔNG CẦN TOKEN ======================== */

function dirSize(dir) {
  let bytes = 0, files = 0;
  if (!existsSync(dir)) return { bytes, files };
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const s = dirSize(p); bytes += s.bytes; files += s.files; }
    else if (e.isFile()) { bytes += statSync(p).size; files++; }
  }
  return { bytes, files };
}

export function measureLocal(root = ROOT) {
  const reg = JSON.parse(readFileSync(path.join(root, 'data', 'registry.json'), 'utf8'));
  const lib = Array.isArray(reg.lib) ? reg.lib : [];
  let chapters = 0;
  const bookDir = path.join(root, 'data', 'book');
  const bookFiles = existsSync(bookDir) ? readdirSync(bookDir).filter((f) => f.endsWith('.json')) : [];
  for (const f of bookFiles) {
    try {
      const b = JSON.parse(readFileSync(path.join(bookDir, f), 'utf8'));
      const ch = Array.isArray(b.chapters) ? b.chapters : (Array.isArray(b.ch) ? b.ch : []);
      chapters += ch.length;
    } catch (e) { /* tệp hỏng: bài t_data_audit lo, ở đây không chặn */ }
  }
  const bookBytes = bookFiles.reduce((s, f) => s + statSync(path.join(bookDir, f)).size, 0);

  const manifestPath = path.join(root, 'src', 'shared', 'covers-manifest.json');
  let mirrored = 0;
  const mirroredKeys = new Set();
  try {
    const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const keys = Array.isArray(m.keys) ? m.keys : [];
    mirrored = keys.length;
    keys.forEach((k) => mirroredKeys.add(k));
  } catch (e) { /* chưa chạy mirror */ }
  const covers = dirSize(path.join(root, 'assets', 'covers'));

  /* SỐ TỆP SẼ DEPLOY (08/12/2026): mỗi tệp trong repo = một tệp trên Pages, và
     trần 20.000 tệp/lần deploy là trần CỨNG — chạm là deploy hỏng toàn bộ, ảnh
     chương mới nhất cũng không lên. Trước đây con số này chỉ nằm trong chú thích
     của mirror-covers.yml, tức là không ai thấy cho tới lúc hỏng.
     Đếm bằng `git ls-files` (đúng thứ được deploy, không tính node_modules hay
     tệp nháp); không có git (bản sao lưu trữ) thì đếm cây thư mục trừ node_modules. */
  let deployFiles = null;
  try {
    const out = execFileSync('git', ['-C', root, 'ls-files'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    deployFiles = out.split('\n').filter(Boolean).length;
  } catch (e) {
    const skip = new Set(['node_modules', '.git', '_backup']);
    const walk = (d) => {
      let n = 0;
      for (const ent of readdirSync(d, { withFileTypes: true })) {
        if (ent.isDirectory()) { if (!skip.has(ent.name)) n += walk(path.join(d, ent.name)); }
        else if (ent.isFile()) n++;
      }
      return n;
    };
    try { deployFiles = walk(root); } catch (e2) { deployFiles = null; }
  }

  /* Đo ảnh Supabase mà trình duyệt CÒN PHẢI TẢI TỪ NGUỒN GỐC, không đếm URL
     gốc còn nằm trong registry/HTML: coverSrc() và staticImgs() có thể đổi chúng
     sang bản Pages. Chỉ coi là đã mirror khi cả manifest LẪN tệp thật đều tồn tại;
     nếu thiếu một trong hai, trình duyệt sẽ rơi về URL gốc và vẫn phát sinh egress. */
  const coverDir = path.join(root, 'assets', 'covers');
  const chapterDir = path.join(root, 'assets', 'chapters');
  let chapterMirrored = 0;
  const chapterKeys = new Set();
  try {
    const m = JSON.parse(readFileSync(path.join(root, 'src', 'shared', 'chapters-manifest.json'), 'utf8'));
    const keys = Array.isArray(m.keys) ? m.keys : [];
    chapterMirrored = keys.length;
    keys.forEach((k) => chapterKeys.add(k));
  } catch (e) { /* chưa chạy mirror ảnh chương */ }
  const chapFiles = dirSize(chapterDir);

  const isCoverMirrored = (url) => {
    const key = coverKey(url);
    return mirroredKeys.has(key) && existsSync(path.join(coverDir, key + '.webp'));
  };
  const isChapterMirrored = (url) => {
    const key = imageKey(url);
    return chapterKeys.has(key) && existsSync(path.join(chapterDir, key + '.webp'));
  };

  /* Chỉ xét URL src của thẻ img, đúng thứ trình duyệt tải; URL gốc vẫn có thể
     nằm trong JSON nhưng không phát sinh egress nếu đã map sang tệp Pages. */
  const chapterSupabaseRefs = new Set();
  const chapterSupabaseMissing = new Map();
  for (const f of bookFiles) {
    let book;
    try { book = JSON.parse(readFileSync(path.join(bookDir, f), 'utf8')); } catch (e) { continue; }
    const slug = f.replace(/\.json$/, '');
    const hits = new Set();
    for (const ch of (book.chapters || book.ch || [])) {
      for (const url of remoteImageSrcs(ch && ch.html || '')) {
        if (!/supabase\.co/i.test(url)) continue;
        chapterSupabaseRefs.add(url);
        if (!isChapterMirrored(url)) hits.add(url);
      }
    }
    if (hits.size) chapterSupabaseMissing.set(slug, hits);
  }
  const chapSb = [...chapterSupabaseMissing].map(([slug, hits]) => ({ slug, urls: hits.size }));

  const urls = {
    supabase: 0, supabaseReferences: 0, mirroredSupabase: 0,
    external: 0, local: 0, supabaseBooks: [], supabaseReferenceBooks: [],
  };
  const seen = new Set();
  const seenSupabase = new Set();
  const seenMirroredSupabase = new Set();
  for (const b of lib) {
    let hasRef = false, hasMissingMirror = false;
    for (const k of ['thumb', 'slide', 'cover', 'cover_image_url']) {
      const v = String(b[k] || '').trim();
      if (!v) continue;
      if (/supabase\.co/i.test(v)) {
        hasRef = true;
        if (!seenSupabase.has(v)) { seenSupabase.add(v); urls.supabaseReferences++; }
        if (isCoverMirrored(v)) {
          if (!seenMirroredSupabase.has(v)) { seenMirroredSupabase.add(v); urls.mirroredSupabase++; }
        } else {
          hasMissingMirror = true;
          if (!seen.has(v)) { seen.add(v); urls.supabase++; }
        }
      } else if (!seen.has(v)) {
        seen.add(v);
        if (/^https?:/i.test(v)) urls.external++;
        else urls.local++;
      }
    }
    if (hasRef) urls.supabaseReferenceBooks.push(b.slug);
    if (hasMissingMirror) urls.supabaseBooks.push(b.slug);
  }

  return {
    books: lib.length,
    chapterImagesSupabase: chapSb.reduce((a, x) => a + x.urls, 0),
    chapterImagesSupabaseReferences: chapterSupabaseRefs.size,
    chapterImagesMirrored: chapterSupabaseRefs.size - chapSb.reduce((a, x) => a + x.urls, 0),
    chapterImagesBooks: chapSb,
    chapters,
    bookFiles: bookFiles.length,
    bookBytes,
    kvStoragePct: +(bookBytes / LIMITS.kvStorageBytes * 100).toFixed(2),
    deployFiles,
    pagesFilesPct: deployFiles == null ? null : Math.round((deployFiles / LIMITS.pagesFilesPerDeploy) * 1000) / 10,
    coverFilesMirrored: mirrored,
    coverFilesMirroredUnique: mirroredKeys.size,
    coverFilesOnDisk: covers.files,
    coverBytes: covers.bytes,
    chapterFilesMirrored: chapterMirrored,
    /* trừ .gitkeep: tệp giữ thư mục, không phải ảnh */
    chapterFilesOnDisk: Math.max(0, chapFiles.files - (existsSync(path.join(root, 'assets', 'chapters', '.gitkeep')) ? 1 : 0)),
    chapterBytes: chapFiles.bytes,
    imageUrls: urls,
  };
}

/* ============================ B · CẦN TOKEN ============================== */

const GQL = 'https://api.cloudflare.com/client/v4/graphql';

async function gql(query, variables, fetchImpl = fetch, auth = token) {
  const r = await fetchImpl(GQL, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + auth, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (body && body.errors && body.errors[0] && body.errors[0].message) || ('HTTP ' + r.status);
    const e = new Error(msg);
    e.status = r.status;
    throw e;
  }
  if (body.errors && body.errors.length) {
    const e = new Error(body.errors.map((x) => x.message).join('; '));
    e.graphql = true;
    throw e;
  }
  return body.data;
}

/* Ngày theo UTC — hạn mức Cloudflare reset 00:00 UTC, nên “hôm nay” phải là
   ngày UTC chứ không phải ngày theo giờ máy (máy ở VN lệch 7 tiếng: 23:00 UTC
   còn là “hôm qua” theo lịch VN nhưng đã gần hết ngày của Cloudflare). */
export function utcDay(now = new Date()) {
  return now.toISOString().slice(0, 10);
}
export function utcMonth(now = new Date()) {
  return now.toISOString().slice(0, 7) + '-01';
}

const Q_WORKERS = `query Workers($accountTag: string!, $start: Time!, $end: Time!) {
  viewer { accounts(filter: { accountTag: $accountTag }) {
    workersInvocationsAdaptive(limit: 1000, filter: { datetime_geq: $start, datetime_leq: $end }) {
      sum { requests errors subrequests }
      dimensions { scriptName }
    } } } }`;

const Q_KV = `query Kv($accountTag: string!, $start: Date!, $end: Date!) {
  viewer { accounts(filter: { accountTag: $accountTag }) {
    kvOperationsAdaptiveGroups(limit: 10000, filter: { date_geq: $start, date_leq: $end }) {
      sum { requests }
      dimensions { actionType }
    } } } }`;

const Q_R2 = `query R2($accountTag: string!, $start: Date!, $end: Date!) {
  viewer { accounts(filter: { accountTag: $accountTag }) {
    r2OperationsAdaptiveGroups(limit: 10000, filter: { date_geq: $start, date_leq: $end }) {
      sum { requests }
      dimensions { actionType }
    } } } }`;

/**
 * Đo cả tài khoản. `fetchImpl` để bài kiểm tiêm bản giả — hàm này KHÔNG tự
 * đọc biến môi trường, nhận tham số rõ ràng.
 */
export async function measureAccount({ account = accountId, fetchImpl = fetch, now = new Date(), auth = token } = {}) {
  if (!auth) throw new Error('Thiếu CLOUDFLARE_API_TOKEN');
  if (!account) throw new Error('Thiếu CLOUDFLARE_ACCOUNT_ID');
  const day = utcDay(now);
  const startOfDay = day + 'T00:00:00Z';
  const endOfDay = day + 'T23:59:59Z';
  const month = utcMonth(now);
  const today = day;

  const out = { day, month, workers: [], kv: {}, r2: null, warnings: [], notes: [] };

  /* --- request Worker (cả ngày hôm nay, mọi script) --- */
  const w = await gql(Q_WORKERS, { accountTag: account, start: startOfDay, end: endOfDay }, fetchImpl, auth);
  const rows = (w && w.viewer && w.viewer.accounts && w.viewer.accounts[0] && w.viewer.accounts[0].workersInvocationsAdaptive) || [];
  const byScript = new Map();
  for (const r of rows) {
    const name = (r.dimensions && r.dimensions.scriptName) || '(không tên)';
    const cur = byScript.get(name) || { script: name, requests: 0, errors: 0, subrequests: 0 };
    cur.requests += Number(r.sum && r.sum.requests) || 0;
    cur.errors += Number(r.sum && r.sum.errors) || 0;
    cur.subrequests += Number(r.sum && r.sum.subrequests) || 0;
    byScript.set(name, cur);
  }
  out.workers = [...byScript.values()].sort((a, b) => b.requests - a.requests);
  out.workerRequests = out.workers.reduce((s, x) => s + x.requests, 0);

  /* --- KV: 4 loại thao tác, cả tài khoản, hôm nay --- */
  const kvRows = await gql(Q_KV, { accountTag: account, start: today, end: today }, fetchImpl, auth);
  const kvData = (kvRows && kvRows.viewer && kvRows.viewer.accounts && kvRows.viewer.accounts[0] && kvRows.viewer.accounts[0].kvOperationsAdaptiveGroups) || [];
  for (const r of kvData) {
    const at = String((r.dimensions && r.dimensions.actionType) || '').toLowerCase();
    const n = Number(r.sum && r.sum.requests) || 0;
    /* API trả 'read' | 'write' | 'delete' | 'list' */
    out.kv[at] = (out.kv[at] || 0) + n;
  }

  /* --- R2 (tháng): tài khoản chưa bật R2 thì dataset không tồn tại --- */
  try {
    const r2Rows = await gql(Q_R2, { accountTag: account, start: month, end: today }, fetchImpl, auth);
    const d = (r2Rows && r2Rows.viewer && r2Rows.viewer.accounts && r2Rows.viewer.accounts[0] && r2Rows.viewer.accounts[0].r2OperationsAdaptiveGroups) || [];
    const acc = { classA: 0, classB: 0 };
    for (const r of d) {
      const at = String((r.dimensions && r.dimensions.actionType) || '').toLowerCase();
      const n = Number(r.sum && r.sum.requests) || 0;
      if (/classa|class_a/.test(at)) acc.classA += n;
      else if (/classb|class_b/.test(at)) acc.classB += n;
      else acc.classB += n;      /* tên khác: tính vào nhóm rộng hơn, không bỏ sót */
    }
    out.r2 = acc;
  } catch (e) {
    out.r2 = null;
    out.notes.push('Không đọc được số R2 (' + e.message + ') — tài khoản chưa bật R2 thì bình thường.');
  }

  return out;
}

/* --- đánh giá % trần + cảnh báo --- */
export function evaluate(account, limits = LIMITS, warnAt = WARN_AT) {
  const rows = [];
  const push = (name, used, max, unit) => {
    if (!max) return;
    const pct = used / max;
    rows.push({ name, used, max, unit, pct, over: pct >= 1, warn: pct >= warnAt });
  };
  push('Request Worker (cả tài khoản)', account.workerRequests || 0, limits.workerRequestsPerDay, 'ngày');
  push('KV đọc', account.kv.read || 0, limits.kvReadsPerDay, 'ngày');
  push('KV ghi', account.kv.write || 0, limits.kvWritesPerDay, 'ngày');
  push('KV xoá', account.kv.delete || 0, limits.kvDeletesPerDay, 'ngày');
  push('KV LIST', account.kv.list || 0, limits.kvListsPerDay, 'ngày');
  if (account.r2) {
    push('R2 Class A', account.r2.classA, limits.r2ClassAPerMonth, 'tháng');
    push('R2 Class B', account.r2.classB, limits.r2ClassBPerMonth, 'tháng');
  }
  return rows;
}

/* ================================ CLI ==================================== */
function pctStr(pct) { return (pct * 100).toFixed(1) + '%'; }
function bar(pct) {
  const n = Math.min(20, Math.round(pct * 20));
  return '█'.repeat(n) + '·'.repeat(20 - n);
}

async function main() {
  const local = measureLocal(ROOT);
  const report = { generatedAt: new Date().toISOString(), local, account: null, rows: [], errors: [] };

  if (token && accountId) {
    try {
      report.account = await measureAccount();
      report.rows = evaluate(report.account);
    } catch (e) {
      report.errors.push(e.message + (e.status === 403 ? ' — token thiếu quyền “Account Analytics: Read”?' : ''));
    }
  }

  if (AS_JSON) {
    console.log(JSON.stringify(report, null, 1));
  } else {
    console.log('=== A · DỮ LIỆU CỦA REPO (không cần token) ===');
    console.log(`  ${local.books} bộ · ${local.chapters} chương · ${local.bookFiles} tệp book`);
    console.log(`  Bản tĩnh: ${fmt(local.bookBytes)} / trần KV ${fmt(LIMITS.kvStorageBytes)} → ${local.kvStoragePct}%`);
    if (local.deployFiles != null) {
      const pct = local.pagesFilesPct;
      const canh = pct >= WARN_AT * 100 ? ' ⚠ ĐÃ QUÁ 70% TRẦN — đừng thêm tệp vô ích, và cân nhắc gộp ảnh' : '';
      console.log(`  Tệp sẽ deploy: ${local.deployFiles} / trần ${LIMITS.pagesFilesPerDeploy} Pages → ${pct}%${canh}`);
    }
    console.log(`  Bìa đã sao lưu: ${local.coverFilesMirrored} URL · ${local.coverFilesOnDisk} tệp trên đĩa (${fmt(local.coverBytes)}) — Pages, băng thông $0`);
    /* .gitkeep là tệp giữ thư mục, không phải ảnh — trừ ra cho khỏi in "1 tệp"
       khi chưa sao lưu ảnh nào. */
    console.log(`  Ảnh chương đã sao lưu: ${local.chapterFilesMirrored} ảnh · ${local.chapterFilesOnDisk} tệp trên đĩa (${fmt(local.chapterBytes)}) — Pages, băng thông $0`);
    const u = local.imageUrls;
    console.log(`  URL ảnh chưa mirror: ${u.local} nội bộ · ${u.external} host ngoài · ${u.supabase} URL còn tải trực tiếp từ Supabase`);
    if (u.supabaseReferences) {
      console.log(`  ↳ Bìa: ${u.supabaseReferences} URL gốc trỏ Supabase; ${u.mirroredSupabase} đã được thay bằng tệp Pages; ${u.supabase} còn thiếu bản mirror.`);
    }
    if (local.chapterImagesSupabaseReferences) {
      console.log(`  ↳ Ảnh chương: ${local.chapterImagesSupabaseReferences} URL gốc trỏ Supabase; ${local.chapterImagesMirrored} đã được thay bằng tệp Pages; ${local.chapterImagesSupabase} còn thiếu bản mirror.`);
    }
    if (local.chapterImagesSupabase) {
      console.log(`     Bộ còn ảnh chương tải trực tiếp: ${local.chapterImagesBooks.map((x) => x.slug).join(', ')}`);
      /* Hai chỗ KHÁC nhau và được xử lý khác nhau:
           · bản tĩnh trong repo (data/book/*.json) → chỉ là bản sao lưu; KHÔNG
             phải chỗ người đọc tải ảnh. Số URL này tự hết sau khi workflow
             "Đồng bộ KV → repo" kéo bản KV về.
           · KV (người đọc thật đang đọc) → tự hết sau lần chạy workflow
             "Sao lưu ảnh về repo" kế tiếp, vì trình duyệt đổi `src` sang tệp
             tĩnh `/assets/chapters/<khoá>.webp` MÀ KHÔNG cần sửa dữ liệu.
         05/12/2026: hướng dẫn cũ bảo "sửa ảnh trong bài gốc Blogger" — chủ trang
         đã bỏ Blogger, và không cần sửa bài: ảnh tĩnh đã thay thế đường tải. */
      console.log('     · bản trong repo: tự hết sau workflow "Đồng bộ KV → repo" (00:17 hằng đêm)');
      console.log('     · bản trên KV (người đọc thật): workflow "Sao lưu ảnh về repo" (01:37 hằng ngày) chép ảnh thành tệp tĩnh — dữ liệu KHÔNG bị sửa');
    }
    if (u.supabase || local.chapterImagesSupabase) {
      console.log('    Không cần bấm gì: workflow "Sao lưu ảnh về repo" chạy 01:37 hằng ngày.');
      console.log('    Muốn làm ngay: tab Actions → "Sao lưu ảnh về repo" → Run workflow.');
      console.log('    Chi tiết: docs/reports/ANH-TINH-TREN-PAGES-2026-12-05.md');
    } else {
      console.log('  ✓ Không còn ảnh nào phải tải trực tiếp từ Supabase (bìa + ảnh chương).');
    }

    if (!report.account) {
      console.log('\n=== B · CẢ TÀI KHOẢN (chưa đo được) ===');
      if (!token) {
        console.log('  Thiếu CLOUDFLARE_API_TOKEN (token chỉ-đọc “Account · Account Analytics · Read”).');
        console.log('  Mã tài khoản đã có sẵn trong worker/wrangler.toml ⇒ chỉ cần một thứ này.');
      } else {
        console.log('  Thiếu CLOUDFLARE_ACCOUNT_ID (đặt biến môi trường, hoặc điền vào worker/wrangler.toml).');
      }
      report.errors.forEach((e) => console.log('  ✗ ' + e));
      console.log('  Cần 1 lần đặt: token quyền “Account · Account Analytics · Read”. Hướng dẫn ở đầu tệp này.');
      console.log('  Đây KHÔNG phải lỗi của repo — chỉ là lần đo này thiếu quyền đọc Analytics.');
    } else {
      console.log('\n=== B · CẢ TÀI KHOẢN · ngày ' + report.account.day + ' (UTC) ===');
      if (!report.account.workers.length) console.log('  (chưa có request Worker nào được ghi nhận hôm nay)');
      for (const w of report.account.workers) {
        console.log(`  Worker ${w.script.padEnd(22)} ${num(w.requests).padStart(9)} request · ${num(w.errors)} lỗi · ${num(w.subrequests)} subrequest`);
      }
      console.log('');
      for (const r of report.rows) {
        const flag = r.over ? '✗ VƯỢT' : (r.warn ? '⚠ CAO ' : '  ok  ');
        console.log(`  ${flag} ${r.name.padEnd(28)} ${bar(r.pct)} ${pctStr(r.pct).padStart(6)}  ${num(r.used)}/${num(r.max)} · ${r.unit}`);
      }
      report.account.notes.forEach((n) => console.log('  · ' + n));
      console.log('\n  Hạn mức reset 00:00 UTC (07:00 giờ VN). Ngưỡng cảnh báo 70% theo docs/free-tier-verification.md §5.');
    }
  }

  const hot = report.rows.filter((r) => r.over || r.warn);
  if (hot.length) {
    if (!AS_JSON) console.log('\n⚠ ' + hot.length + ' mục đã chạm ngưỡng 70% — xem §3 của docs/reports/PHAN-TICH-DANG-NHAP-SUPABASE-VA-CLOUDFLARE-2026-12-02.md');
    process.exit(1);
  }
  process.exit(0);
}

/* Chỉ chạy CLI khi gọi trực tiếp — bài kiểm import để dùng evaluate()/measureLocal(). */
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) main().catch((e) => { console.error('check_quota: ' + e.message); process.exit(2); });

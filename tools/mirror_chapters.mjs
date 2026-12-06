/* ============================================================================
   mirror_chapters.mjs · Z7 (05/12/2026) — sao lưu ẢNH TRONG CHƯƠNG thành TỆP
   TĨNH `assets/chapters/<khoá>.webp` trên Cloudflare Pages
   ----------------------------------------------------------------------------
   Chạy ở nơi có mạng ra ngoài (GitHub Actions: workflow "Sao lưu ảnh chương về
   repo", hoặc máy chủ trang). Cần ImageMagick (`convert`).

     node tools/mirror_chapters.mjs [--registry <tệp|URL>] [--api <URL Worker>]
                                    [--root <thư mục>] [--only <slug>]

   Vì sao tệp tĩnh mà không phải R2: bật R2 Cloudflare BẮT BUỘC có thẻ/PayPal
   (kể cả gói free) — chủ trang không muốn đưa thẻ. Cloudflare Pages không cần
   thẻ và không tính băng thông/request tĩnh.

   Làm gì:
   1. Đọc registry: mặc định `<Worker>/api/registry` (bản công khai, KHÔNG cần
      khoá); lỗi thì dùng `data/registry.json`. Chỉ ĐỌC — không ghi gì lên
      Worker/KV.
   2. Với từng bộ: lấy HTML chương. Nguồn ưu tiên là **API công khai của Worker**
      (`/api/book?slug=…` / `/api/chapter`) vì KV mới là bản NGƯỜI ĐỌC THẬT đang
      đọc; `data/book/<slug>.json` trong repo là bản sao lưu (có thể cũ hơn, do
      workflow "Đồng bộ KV → repo" kéo về mỗi đêm). Worker lỗi ⇒ dùng bản repo,
      và ghi rõ trong tóm tắt để không ai tưởng đã phủ hết.
   3. Ảnh chưa có tệp: tải (xin bản nhỏ hơn từ chính CDN nguồn nếu host có luật
      — `src/shared/image-url.js`), đổi WebP cạnh dài ≤ 1200 px, bỏ metadata.
      Ảnh đã có tệp: giữ nguyên, KHÔNG tải lại.
   4. Ghi `src/shared/chapters-manifest.json` = các khoá đang được dùng VÀ có
      tệp; xoá tệp không còn chương nào dùng (repo không phình theo thời gian).

   Sau đó chạy `npm run build` để cz-story.js mang manifest mới.

   Ảnh chết (404) chỉ được liệt kê trong `failed` — ảnh đó tiếp tục dùng URL gốc
   như cũ; muốn sửa thì thay ảnh ngay trong bài ở /admin.
   ========================================================================== */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { imageKey, imagePath, remoteImageSrcs } = await import(pathToFileURL(path.join(HERE, 'src/shared/static-images.js')).href);
const { shrinkRemoteImageUrl } = await import(pathToFileURL(path.join(HERE, 'src/shared/image-url.js')).href);

const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : ''; };
const ROOT = path.resolve(arg('root') || HERE);
/* 1200 px: ảnh truyện tranh phải đọc được chữ; dưới ngưỡng này là mất nội dung.
   Trần 25 MB/tệp của Pages thì WebP 1200 px không bao giờ chạm. */
const MAX_EDGE = Math.max(240, parseInt(arg('edge'), 10) || 1200);
const QUALITY = 80, MAX_BYTES = 20 * 1024 * 1024, TIMEOUT_MS = 20000;
const ONLY = String(arg('only') || '').trim();
const SITE_HOSTS = ['ssochuz.pages.dev'];
/* Trần số ảnh mỗi lượt chạy — Pages Free cho 20.000 tệp/trang, nhưng một lượt
   tải 10.000 ảnh trong 20 phút (giới hạn của job) là bất khả thi. Vượt trần thì
   lần chạy sau làm tiếp; tóm tắt in `pending` để biết còn việc. */
const MAX_NEW = Math.max(1, parseInt(arg('limit'), 10) || 200);

/* y hệt fix() trong cz-config.js: thiếu https:// thì thêm, bỏ / ở cuối */
function fixApi(u) {
  u = String(u || '').trim().replace(/\/+$/, '');
  return (u && !/^https?:\/\//i.test(u)) ? 'https://' + u : u;
}
function apiFromConfig() {
  const f = path.join(HERE, 'cz-config.js');
  if (!existsSync(f)) return '';
  const m = readFileSync(f, 'utf8').match(/window\.CZ_API\s*=\s*'([^']*)'/);
  return m ? fixApi(m[1]) : '';
}
const API = fixApi(arg('api') || apiFromConfig());

async function fetchWithTimeout(url, asJson) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      signal: ctrl.signal, redirect: 'follow',
      headers: asJson
        ? { 'user-agent': 'ssochuz-chapter-mirror/1.0 (+https://ssochuz.pages.dev)', accept: 'application/json' }
        : { 'user-agent': 'ssochuz-chapter-mirror/1.0 (+https://ssochuz.pages.dev)', accept: 'image/*,*/*;q=0.5' },
    });
  } finally { clearTimeout(t); }
}

async function loadRegistry() {
  const src = arg('registry');
  if (src && !/^https?:\/\//i.test(src)) return { reg: JSON.parse(readFileSync(src, 'utf8')), from: src };
  const url = src || (API ? API + '/api/registry' : '');
  if (url) {
    try {
      const res = await fetchWithTimeout(url, true);
      if (res.ok) return { reg: await res.json(), from: url };
      console.error('registry ' + url + ' → HTTP ' + res.status + ', dùng data/registry.json');
    } catch (e) { console.error('không đọc được ' + url + ' (' + ((e && e.message) || e) + '), dùng data/registry.json'); }
  }
  return { reg: JSON.parse(readFileSync(path.join(ROOT, 'data', 'registry.json'), 'utf8')), from: 'data/registry.json' };
}

/* HTML các chương của MỘT bộ: ưu tiên KV (bản người đọc thật), rồi bản repo. */
async function chaptersOf(slug) {
  if (API) {
    try {
      const res = await fetchWithTimeout(API + '/api/book?slug=' + encodeURIComponent(slug), true);
      if (res.ok) {
        const b = await res.json();
        const ch = (b && (b.chapters || b.ch)) || null;
        if (Array.isArray(ch) && ch.length) return { chapters: ch, from: 'worker' };
      }
    } catch (e) { /* rơi xuống bản repo */ }
  }
  const f = path.join(ROOT, 'data', 'book', slug + '.json');
  if (!existsSync(f)) return { chapters: [], from: 'missing' };
  try {
    const b = JSON.parse(readFileSync(f, 'utf8'));
    const ch = (b && (b.chapters || b.ch)) || [];
    return { chapters: Array.isArray(ch) ? ch : [], from: 'repo' };
  } catch (e) { return { chapters: [], from: 'broken' }; }
}

/* link ảnh → URL tuyệt đối đúng như trình duyệt thấy; '' = không sao lưu */
function absolute(u) {
  u = String(u || '').trim().replace(/&amp;/g, '&');
  if (/^\/api\/img\//i.test(u)) return API ? API + u : '';
  if (!/^https?:\/\//i.test(u)) return '';
  try { if (SITE_HOSTS.includes(new URL(u).hostname)) return ''; } catch (e) { return ''; }
  return u;
}

async function download(url) {
  const tried = [];
  const small = shrinkRemoteImageUrl(url, MAX_EDGE);
  for (const u of (small ? [small, url] : [url])) {
    try {
      const res = await fetchWithTimeout(u, false);
      const type = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok) { tried.push(u + ' → HTTP ' + res.status); continue; }
      if (type && !type.startsWith('image/') && !type.includes('octet-stream')) { tried.push(u + ' → ' + type); continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > MAX_BYTES) { tried.push(u + ' → ' + buf.length + ' byte'); continue; }
      return { buf };
    } catch (e) { tried.push(u + ' → ' + ((e && e.name === 'AbortError') ? 'hết giờ' : ((e && e.message) || e))); }
  }
  return { error: tried.join(' · ') };
}

try { execFileSync('convert', ['-version'], { stdio: 'ignore' }); }
catch (e) { console.error('Thiếu ImageMagick (convert). Ubuntu: sudo apt-get install -y imagemagick'); process.exit(1); }

const { reg, from } = await loadRegistry();
const lib = ((reg && reg.lib) || []).filter((n) => n && n.slug && (!ONLY || n.slug === ONLY));
if (!lib.length) { console.error('registry không có bộ nào' + (ONLY ? ' khớp --only ' + ONLY : '') + ' (' + from + ')'); process.exit(1); }

const dir = path.join(ROOT, 'assets', 'chapters');
mkdirSync(dir, { recursive: true });
const wanted = new Map();   /* khoá → { url, slug, chapter } */
const summary = {
  registry: from, api: API, only: ONLY || null, edge: MAX_EDGE,
  books: 0, booksFromWorker: 0, booksFromRepo: 0, scanned: 0,
  referenced: 0, downloaded: 0, kept: 0, removed: 0, pending: 0,
  failed: [], bytes: 0, mirrored: 0,
};

for (const n of lib) {
  const got = await chaptersOf(n.slug);
  if (got.from === 'worker') summary.booksFromWorker++;
  else if (got.from === 'repo') summary.booksFromRepo++;
  if (!got.chapters.length) continue;
  summary.books++;
  got.chapters.forEach((c, i) => {
    remoteImageSrcs(c && c.html).forEach((raw) => {
      const url = absolute(raw);
      if (!url) return;
      summary.scanned++;
      if (!wanted.has(imageKey(url))) wanted.set(imageKey(url), { url, slug: n.slug, chapter: i + 1 });
    });
  });
}
summary.referenced = wanted.size;

const tmp = mkdtempSync(path.join(os.tmpdir(), 'cz-chap-'));
try {
  let fresh = 0;
  for (const [key, item] of wanted) {
    const out = path.join(dir, key + '.webp');
    if (existsSync(out)) { summary.kept++; continue; }
    if (fresh >= MAX_NEW) { summary.pending++; continue; }
    fresh++;
    const got = await download(item.url);
    if (!got.buf) { summary.failed.push({ slug: item.slug, chapter: item.chapter, url: item.url, error: got.error }); continue; }
    const src = path.join(tmp, key + '.src');
    writeFileSync(src, got.buf);
    try {
      /* [0] = khung đầu (GIF động); '>' = chỉ thu nhỏ, KHÔNG phóng to ảnh nhỏ */
      execFileSync('convert', [src + '[0]', '-auto-orient', '-resize', MAX_EDGE + 'x' + MAX_EDGE + '>', '-strip', '-quality', String(QUALITY), 'webp:' + out], { stdio: ['ignore', 'ignore', 'pipe'] });
      summary.downloaded++;
    } catch (e) {
      if (existsSync(out)) unlinkSync(out);
      summary.failed.push({ slug: item.slug, chapter: item.chapter, url: item.url, error: 'đổi WebP lỗi: ' + String((e && e.stderr) || e).slice(0, 160) });
    }
  }
  /* manifest = ảnh đang được dùng VÀ đã có tệp. Ảnh chưa kịp tải (pending) thì
     KHÔNG vào manifest — trình duyệt tiếp tục dùng URL gốc cho ảnh đó, đúng ý. */
  /* 06/12/2026 — CÙNG LỖI ĐÃ XẢY RA VỚI BÌA (commit 1d9b852), chặn trước ở đây:
     bản cũ xoá mọi tệp không nằm trong `wanted`, mà `wanted` dựng từ HTML chương
     đọc ở LẦN CHẠY NÀY (Worker lỗi ⇒ rơi về repo, hoặc chương bị sửa nội dung ⇒
     URL ảnh đổi). Hệ quả: một lần Worker trả HTML khác là ảnh chương cũ bị dọn
     sạch khỏi repo, dù trang đọc không hề đổi.
     Nguyên tắc: ảnh chương đã sao lưu KHÔNG bị xoá vì "lần này không thấy nhắc
     tới". Chỉ dọn tệp của ảnh mà KHÔNG còn chương nào dùng nữa — mà điều đó
     không kiểm được một cách chắc chắn từ một lần chạy, nên KHÔNG tự dọn. Repo
     phình thêm vài chục kB mỗi ảnh; đổi lại không bao giờ mất ảnh đang phục vụ.
     Muốn dọn tay: xoá tệp trong assets/chapters/ rồi chạy lại — manifest tự khớp. */
  const keys = [...wanted.keys()].filter((k) => existsSync(path.join(dir, k + '.webp'))).sort();
  const stale = readdirSync(dir)
    .filter((f) => f.endsWith('.webp') && !keys.includes(f.replace(/\.webp$/, '')));
  if (stale.length) summary.keptOnDisk = stale.length;   /* báo để biết, KHÔNG xoá */
  for (const k of keys) summary.bytes += statSync(path.join(dir, k + '.webp')).size;
  summary.mirrored = keys.length;
  writeFileSync(path.join(ROOT, 'src', 'shared', 'chapters-manifest.json'), JSON.stringify({ keys }, null, 2) + '\n');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
/* kiểm cuối: ảnh CÒN trỏ Supabase trong những bộ đã quét — con số duy nhất chủ
   trang cần nhìn để biết "xong chưa". */
summary.supabaseLeft = [...wanted.values()].filter((it) => /supabase\./i.test(it.url)).length;
console.log(JSON.stringify(summary, null, 1));
/* mã thoát 0 kể cả khi còn ảnh lỗi: workflow phải commit phần đã tải được,
   tóm tắt mới là chỗ báo còn việc (giống mirror_covers.mjs). */

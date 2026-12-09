/* ============================================================================
   check_og.mjs · G6 — thẻ chia sẻ tĩnh (OG/JSON-LD) phải KHỚP registry hiện tại
   ----------------------------------------------------------------------------
   Vì sao: tools/build_og.mjs chạy tay (`npm run og`). Quên chạy sau khi thêm bộ
   hoặc sửa tên/bìa/giới thiệu ⇒ bot Zalo/Facebook/Google đọc thẻ cũ, hoặc bộ mới
   rơi về shell chung có <title>Truyện</title>.

   Cách kiểm: KHÔNG viết lại logic của build_og (hai bản sẽ lệch nhau theo thời
   gian). Chép build_og.mjs + đúng 3 tệp đầu vào (data/registry.json, truyen.html,
   _redirects) sang thư mục tạm, chạy script ở đó, rồi so từng byte với các tệp
   đã commit. Lệch bất kỳ chỗ nào (tiêu đề, mô tả, bìa, canonical, JSON-LD, shell
   truyen.html, luật _redirects) hay thiếu/thừa thư mục truyen/<slug>/ ⇒ đỏ,
   kèm tên slug và trường bị lệch. Sửa: `npm run og` rồi commit.

   Giới hạn: chỉ thấy registry TRONG REPO (bản sao lưu). Bộ mới chỉ có trên KV
   thì cần chạy workflow "Đồng bộ KV → repo" trước, check mới thấy được.
   ========================================================================== */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* dùng CHUNG hàm băm với build_og / mirror_covers ⇒ không có đường nào hai bên
   tính ra hai tên tệp khác nhau cho cùng một link bìa. */
const { coverKey: coverKeyOf } = await import(
  pathToFileURL(path.join(ROOT, 'src', 'shared', 'cover-mirror.js')).href
);
const SITE_RE = /ssochuz\.pages\.dev/i;
let COVER_KEYS_FOR_AUDIT = [];
try {
  COVER_KEYS_FOR_AUDIT = JSON.parse(readFileSync(path.join(ROOT, 'src', 'shared', 'covers-manifest.json'), 'utf8')).keys || [];
} catch (e) { /* bài kiểm sẽ báo thiếu manifest ở dưới */ }
/* Bản sao phải có ĐỦ đầu vào của build_og — kể cả bìa tĩnh và manifest: từ
   04/12/2026 og:image trỏ /assets/covers/<khoá>.webp (để bot không tải ảnh từ
   Supabase), nên thiếu thư mục đó là mọi bộ lệch giả và bài kiểm đỏ vô nghĩa. */
const INPUTS = [
  'tools/build_og.mjs',
  'src/shared/cover-mirror.js',
  'src/shared/covers-manifest.json',
  'assets/covers',
  'data/registry.json',
  'truyen.html',
  '_redirects',
  'the-loai/index.html',
  'tools/the-loai-shell.html',
];

/* các trường đáng báo tên khi lệch — giúp biết ngay là "đổi tên bộ" hay "đổi bìa" */
const FIELDS = [
  ['title', /<title>([\s\S]*?)<\/title>/],
  ['description', /<meta name="description" content="([^"]*)">/],
  ['canonical', /<link rel="canonical" href="([^"]*)">/],
  ['og:title', /<meta property="og:title" content="([^"]*)">/],
  ['og:description', /<meta property="og:description" content="([^"]*)">/],
  ['og:image', /<meta property="og:image" content="([^"]*)">/],
  ['JSON-LD', /<script type="application\/ld\+json">([\s\S]*?)<\/script>/],
];
function fieldDiff(a, b) {
  const out = FIELDS.filter(([, re]) => ((a.match(re) || [])[1]) !== ((b.match(re) || [])[1])).map(([name]) => name);
  return out.length ? out : ['phần thân trang (truyen.html đổi mà chưa chạy lại npm run og?)'];
}
/* ----------------------------------------------------------------------------
   06/12/2026 — BẪY THẬT ĐÃ XẢY RA (run 47548179857, commit 1d9b852):
   `data/registry.json` (bản repo, do "đồng bộ KV → repo" ghi) vẫn còn bìa CŨ,
   trong khi registry của Worker đã trỏ bìa MỚI. Workflow sao lưu đọc Worker ⇒
   dọn 3 bìa cũ; `build_og` đọc repo ⇒ thẻ chia sẻ trỏ tệp vừa bị dọn.
   Nay: mọi bìa mà DỮ LIỆU TRONG REPO nhắc tới phải có tệp tĩnh, nếu không thì
   báo ngay tại đây thay vì để bot Facebook/Zalo cache ảnh 404.
   ---------------------------------------------------------------------------- */
function coverAudit() {
  const errs = [];
  const regFile = path.join(ROOT, 'data', 'registry.json');
  let reg = null;
  try { reg = JSON.parse(readFileSync(regFile, 'utf8')); } catch (e) { return ['không đọc được data/registry.json: ' + e.message]; }
  const keys = new Set(COVER_KEYS_FOR_AUDIT);
  const need = new Map();      /* khoá → { slug, url } đầu tiên dùng nó */
  for (const b of (reg && reg.lib) || []) {
    for (const f of ['thumb', 'slide', 'cover', 'cover_image_url']) {
      const u = String((b && b[f]) || '').trim();
      if (!/^https?:\/\//i.test(u) || SITE_RE.test(u)) continue;
      const k = coverKeyOf(u);
      if (!need.has(k)) need.set(k, { slug: b.slug || '', url: u });
    }
  }
  /* 08/12/2026 — CHỈ BÁO KHI THIẾU TỆP MÀ THẺ SẼ DÙNG.
     Trước đây: bìa chưa kịp sao lưu (manifest không có khoá) cũng bị coi là lỗi
     ⇒ mỗi lần thêm bộ mới là CI đỏ cho tới lần chạy job kế tiếp, và đúng ca
     oxytoxin (thêm 07/12) đã làm job 48000780265 đỏ ở bước tự kiểm rồi bỏ luôn
     bước commit ⇒ vòng lặp không bao giờ đóng.
     Nay: bìa chưa có bản tĩnh là CHUYỆN BÌNH THƯỜNG — build_og rơi về link gốc
     (đúng luật C của tests/t_og_cover_static.mjs). Chỉ khi manifest ĐÃ khai khoá
     mà tệp không có (thẻ trỏ 404) mới là lỗi, và lỗi đó do vòng lặp bên dưới bắt. */
  const chuaSaoLuu = [];
  for (const [k, { slug }] of need) {
    if (!keys.has(k)) {
      chuaSaoLuu.push(slug + ' ' + k);
      continue;
    }
    if (!existsSync(path.join(ROOT, 'assets', 'covers', k + '.webp'))) {
      errs.push(slug + ': covers-manifest.json đã khai bìa ' + k + ' nhưng THIẾU tệp '
        + 'assets/covers/' + k + '.webp ⇒ thẻ chia sẻ của bộ này trỏ 404 (bot cache ảnh hỏng). '
        + 'Chạy lại job "Sao lưu ảnh về repo" rồi `npm run build` + `npm run og`.');
    }
  }
  if (chuaSaoLuu.length) {
    console.log(JSON.stringify({ canhBaoChuaSaoLuu: chuaSaoLuu }, null, 1));
  }
  /* chiều ngược: manifest khai khoá mà tệp không có ⇒ cz-app.js cũng trỏ 404 */
  for (const k of keys) {
    if (!existsSync(path.join(ROOT, 'assets', 'covers', k + '.webp'))) {
      errs.push('covers-manifest.json khai ' + k + ' nhưng thiếu assets/covers/' + k + '.webp');
    }
  }
  return errs;
}

function slugDirs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => statSync(path.join(dir, name)).isDirectory()).sort();
}

const errors0 = [];
const tmp = mkdtempSync(path.join(os.tmpdir(), 'cz-og-'));
let checked = 0;
try {
  for (const rel of INPUTS) {
    mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    cpSync(path.join(ROOT, rel), path.join(tmp, rel), { recursive: true });
  }
  const run = spawnSync(process.execPath, [path.join(tmp, 'tools', 'build_og.mjs')], { encoding: 'utf8', timeout: 60000 });
  if (run.status !== 0) {
    errors0.push('build_og.mjs chạy lỗi trên bản sao: ' + String(run.stderr || run.stdout || run.error || '').trim().split('\n').slice(0, 3).join(' | '));
  } else {
    const want = slugDirs(path.join(tmp, 'truyen'));
    const have = new Set(slugDirs(path.join(ROOT, 'truyen')));
    for (const slug of want) {
      checked++;
      const repoFile = path.join(ROOT, 'truyen', slug, 'index.html');
      if (!existsSync(repoFile)) { errors0.push(slug + ': thiếu truyen/' + slug + '/index.html — bộ có trong registry nhưng chưa chạy npm run og'); continue; }
      const got = readFileSync(repoFile, 'utf8');
      const exp = readFileSync(path.join(tmp, 'truyen', slug, 'index.html'), 'utf8');
      if (got !== exp) errors0.push(slug + ': thẻ chia sẻ lệch registry ở ' + fieldDiff(got, exp).join(', ') + ' — chạy npm run og');
      /* JSON-LD phải là JSON hợp lệ kiểu Book có tên (bot Google bỏ qua cả khối nếu hỏng) */
      const ld = (got.match(FIELDS[FIELDS.length - 1][1]) || [])[1];
      try {
        const obj = JSON.parse(ld || '');
        if (obj['@type'] !== 'Book' || !String(obj.name || '').trim()) errors0.push(slug + ': JSON-LD thiếu @type Book hoặc name');
      } catch (e) {
        errors0.push(slug + ': JSON-LD không phải JSON hợp lệ (' + String((e && e.message) || e).slice(0, 80) + ')');
      }
      have.delete(slug);
    }
    for (const extra of have) errors0.push(extra + ': còn thư mục truyen/' + extra + '/ nhưng registry không có bộ này (đã xoá/đổi slug?) — xoá thư mục hoặc kiểm lại registry');
    const rdGot = readFileSync(path.join(ROOT, '_redirects'), 'utf8');
    const rdExp = readFileSync(path.join(tmp, '_redirects'), 'utf8');
    if (rdGot !== rdExp) errors0.push('_redirects: khối luật OG-BEGIN/OG-END lệch registry — chạy npm run og');
    /* §42 + 09/12/2026: mục lục /the-loai/, vỏ dự phòng /the-loai/thu-muc/ và
       TỪNG trang /the-loai/<slug>/ đều phải khớp registry (bot đọc HTML tĩnh) */
    checked++;
    const glGot = readFileSync(path.join(ROOT, 'the-loai/index.html'), 'utf8');
    const glExp = readFileSync(path.join(tmp, 'the-loai/index.html'), 'utf8');
    if (glGot !== glExp) errors0.push('the-loai/index.html: khối GENRES:START/END (hoặc #gSub) lệch registry — chạy npm run og');
    const shellGot = readFileSync(path.join(ROOT, 'the-loai/thu-muc/index.html'), 'utf8');
    const shellExp = readFileSync(path.join(tmp, 'the-loai/thu-muc/index.html'), 'utf8');
    if (shellGot !== shellExp) errors0.push('the-loai/thu-muc/index.html: vỏ dự phòng lệch khuôn (tools/the-loai-shell.html) — chạy npm run og');
    const gDirs = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => statSync(path.join(dir, n)).isDirectory()).sort() : []);
    const gWant = gDirs(path.join(tmp, 'the-loai')), gHave = new Set(gDirs(path.join(ROOT, 'the-loai')));
    for (const slug of gWant) {
      checked++;
      const f = path.join(ROOT, 'the-loai', slug, 'index.html');
      if (!existsSync(f)) { errors0.push('the-loai/' + slug + '/index.html: thiếu trang thể loại — chạy npm run og'); continue; }
      if (readFileSync(f, 'utf8') !== readFileSync(path.join(tmp, 'the-loai', slug, 'index.html'), 'utf8'))
        errors0.push('the-loai/' + slug + '/: trang thể loại lệch registry (tiêu đề / số bộ / danh sách in sẵn / JSON-LD) — chạy npm run og');
      gHave.delete(slug);
    }
    for (const extra of gHave) errors0.push('the-loai/' + extra + '/: còn thư mục thể loại mà registry không có (đã xoá/đổi tên?) — xoá thư mục hoặc chạy npm run og');
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

/* phép kiểm bìa tĩnh ↔ dữ liệu repo (ca 1d9b852) — chạy SAU cùng, độc lập với
   việc sao chép tệp nên không bị nhiễu bởi thư mục tạm. */
errors0.push(...coverAudit());

console.log(JSON.stringify({ checked, errors0 }, null, 1));
process.exit(errors0.length ? 1 : 0);

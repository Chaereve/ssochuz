/* Z7 (05/12/2026) — ẢNH CHƯƠNG sao lưu thành TỆP TĨNH trên Cloudflare Pages.

   Vì sao: Supabase free 5 GB egress/tháng, web đã vượt ⇒ từ 02/01/2027 trả 402
   và ảnh trong chương thành khung trống. Bật R2 thì Cloudflare BẮT BUỘC có
   thẻ/PayPal; Pages thì không cần thẻ và KHÔNG tính băng thông/request tĩnh.

   Hợp đồng kiểm ở đây — mỗi mục ứng với một lỗi thật có thể xảy ra:
   A. hàm thuần: khoá ổn định + đổi src chỉ khi ảnh đã có tệp, luôn kèm data-fb.
   B. cz-story.js: có import manifest + CÓ bundle (bundle:false ⇒ tệp phát hành
      còn câu `import` ⇒ trình duyệt SyntaxError ⇒ chết CẢ TRANG ĐỌC).
   C. tệp phát hành cz-story.js THẬT SỰ không còn `import` và mang đúng khoá
      trong manifest (bắt lỗi "quên npm run build").
   D. bất biến repo: manifest ↔ tệp trong assets/chapters/.
   E. đổi src chạy trên chuỗi HTML thật (không DOM) và không đụng ảnh khác.
   F. tools/mirror_chapters.mjs chạy thật với máy chủ ảnh cục bộ: ảnh chưa có
      thì tải, ảnh đã có thì KHÔNG tải lại, ảnh chết vào `failed`, tệp không còn
      dùng bị dọn, và ảnh trong tệp phát hành trỏ tệp tĩnh.
      (Bỏ qua phần này nếu máy không có ImageMagick.)
*/
import assert from 'node:assert';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { imageKey, imagePath, remoteImageSrcs, rewriteImageSrcs, CHAPTER_MIRROR_DIR } =
  await import(pathToFileURL(path.join(ROOT, 'src', 'shared', 'static-images.js')).href);
const out = { errors0: [] };

function runTool(argv) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 120000);
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
  });
}

/* ---------- A. hàm thuần ---------- */
const sup = 'https://hnyzrkdlmvelbgcowztk.supabase.co/storage/v1/object/public/images/h3c7e18dd9edc478965211631c39b5250.webp';
assert.match(imageKey(sup), /^[0-9a-f]{8}$/, 'imageKey phải là 8 ký tự hex');
assert.strictEqual(imageKey(sup), imageKey(String(sup)), 'imageKey phải ổn định');
assert.strictEqual(imageKey(''), '811c9dc5', 'FNV-1a 32 của chuỗi rỗng phải là 811c9dc5 — đổi thuật toán là đổi tên mọi tệp đã sao lưu');
assert.strictEqual(CHAPTER_MIRROR_DIR, '/assets/chapters/');
assert.strictEqual(imagePath(sup, [imageKey(sup)]), '/assets/chapters/' + imageKey(sup) + '.webp');
assert.strictEqual(imagePath(sup, []), '', 'chưa sao lưu thì KHÔNG đổi link');
assert.strictEqual(imagePath('/api/img/abc', [imageKey('/api/img/abc')]), '', 'link tương đối (/api/img) không bao giờ bị đổi');
assert.strictEqual(imagePath('data:image/png;base64,xx', [imageKey('data:image/png;base64,xx')]), '');
out.keysMatchCover = imageKey(sup) === (await import(pathToFileURL(path.join(ROOT, 'src', 'shared', 'cover-mirror.js')).href)).coverKey(sup);

/* ---------- E. đổi src trên chuỗi HTML ---------- */
const keys = [imageKey(sup)];
const html = '<div><img src="' + sup + '" alt=""><p>chữ</p><img src="https://other.test/x.png"></div>';
const rw = rewriteImageSrcs(html, keys);
assert.strictEqual(rw.hits, 1, 'chỉ được đổi ĐÚNG ảnh đã sao lưu — nhận: ' + rw.hits);
assert.ok(rw.html.includes('src="/assets/chapters/' + imageKey(sup) + '.webp"'), 'ảnh đã sao lưu phải trỏ tệp tĩnh: ' + rw.html);
assert.ok(rw.html.includes('data-fb="' + sup + '"'), 'ảnh tĩnh PHẢI có data-fb = link gốc để còn đường lui: ' + rw.html);
assert.ok(rw.html.includes('src="https://other.test/x.png"'), 'ảnh chưa sao lưu phải giữ nguyên link cũ');
assert.ok(rw.html.includes('<p>chữ</p>'), 'phần chữ của chương không được đụng tới');
assert.strictEqual(rewriteImageSrcs(html, []).html, html, 'manifest rỗng ⇒ HTML y nguyên (chưa sao lưu gì)');
/* chạy 2 lần không được gắn data-fb hai lớp (ảnh tĩnh cũng có thể bị quét lại) */
assert.strictEqual(rewriteImageSrcs(rw.html, keys).hits, 0, 'đã đổi rồi thì không đổi lần nữa');
/* src trong nháy đơn + &amp; trong URL vẫn phải nhận */
const q = rewriteImageSrcs("<img src='" + sup + "'>", keys);
assert.strictEqual(q.hits, 1, 'src trong nháy đơn phải nhận được');
assert.deepStrictEqual(remoteImageSrcs('<img src="' + sup + '"><img src="/api/img/x"><img src="' + sup + '">'), [sup],
  'remoteImageSrcs: chỉ URL http(s) tuyệt đối, không trùng');

/* ---------- B/C. cz-story.js phải BUNDLE ---------- */
/* Danh sách bundle phải có MỘT nguồn. Bài này đã bắt được đúng lỗi thật: bản
   đầu chỉ thêm cz-story.js vào build_site.mjs, còn tools/check_src.js khai danh
   sách riêng ⇒ build bundle nhưng phép so lại build không-bundle ⇒ báo lệch giả
   (và nếu làm ngược thì bài kiểm sẽ bỏ qua lỗi "tệp phát hành còn câu import"). */
const buildSrc = readFileSync(path.join(ROOT, 'tools', 'build_site.mjs'), 'utf8');
const checkSrc = readFileSync(path.join(ROOT, 'tools', 'check_src.js'), 'utf8');
const bundleList = readFileSync(path.join(ROOT, 'tools', 'bundle_list.mjs'), 'utf8');
assert.ok(/from '\.\/bundle_list\.mjs'/.test(buildSrc),
  'build_site.mjs phải lấy danh sách bundle từ tools/bundle_list.mjs (đừng khai lại tại chỗ)');
assert.ok(/await import\('\.\/bundle_list\.mjs'\)/.test(checkSrc),
  'check_src.js phải lấy danh sách bundle từ CÙNG tools/bundle_list.mjs — hai danh sách riêng là lệch giả hoặc bỏ sót lỗi thật');
assert.ok(!/needBundle = file ===|needBundle = f ===/.test(buildSrc + checkSrc),
  'còn chỗ nào tự viết lại danh sách bundle (needBundle = file === …) thay vì dùng tools/bundle_list.mjs');
assert.ok(/cz-story\.js/.test(bundleList),
  'tools/bundle_list.mjs: thiếu cz-story.js — nó `import` manifest, để bundle:false là tệp phát hành còn câu import và CẢ TRANG ĐỌC chết (SyntaxError)');
const storySrc = readFileSync(path.join(ROOT, 'src', 'cz-story.js'), 'utf8');
assert.ok(/from '\.\/shared\/static-images\.js'/.test(storySrc) && /chapters-manifest\.json/.test(storySrc),
  'cz-story.js thiếu import static-images/manifest');
const builtStory = readFileSync(path.join(ROOT, 'cz-story.js'), 'utf8');
assert.ok(!/^\s*import\s/m.test(builtStory), 'cz-story.js ĐÃ BUILD còn câu `import` — chạy npm run build');
const chManifest = JSON.parse(readFileSync(path.join(ROOT, 'src', 'shared', 'chapters-manifest.json'), 'utf8'));
assert.ok(Array.isArray(chManifest.keys), 'chapters-manifest.json phải có mảng keys');
for (const k of chManifest.keys) {
  if (!builtStory.includes(k)) out.errors0.push('cz-story.js đã build thiếu khoá ' + k + ' — chạy npm run build');
}

/* ---------- D. bất biến repo ---------- */
const dir = path.join(ROOT, 'assets', 'chapters');
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f !== '.gitkeep') : [];
for (const k of chManifest.keys) if (!files.includes(k + '.webp')) out.errors0.push('manifest có ' + k + ' nhưng thiếu assets/chapters/' + k + '.webp');
for (const f of files) if (!/^[0-9a-f]{8}\.webp$/.test(f) || !chManifest.keys.includes(f.slice(0, 8))) out.errors0.push('assets/chapters/' + f + ' không có trong manifest (tệp thừa)');
out.mirrored = chManifest.keys.length;

/* ---------- F. công cụ sao lưu chạy thật ---------- */
let hasConvert = false;
try { execFileSync('convert', ['-version'], { stdio: 'ignore' }); hasConvert = true; } catch (e) { hasConvert = false; }
if (!hasConvert) {
  out.toolSkipped = 'không có ImageMagick (convert) — bỏ qua phần chạy thật của mirror_chapters.mjs';
} else {
  const png = readFileSync(path.join(ROOT, 'assets', 'pwa-512.png'));
  let hits = 0;
  const srv = http.createServer((req, resp) => {
    if (req.url.startsWith('/img/ok')) { hits++; resp.writeHead(200, { 'content-type': 'image/png' }); return resp.end(png); }
    resp.writeHead(404); resp.end('nope');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const work = mkdtempSync(path.join(os.tmpdir(), 'cz-chap-tool-'));
    for (const d of ['assets/chapters', 'src/shared', 'data/book']) mkdirSync(path.join(work, d), { recursive: true });
    /* 06/12/2026 — ca THẬT với bìa (commit 1d9b852) khoá lại ở đây trước khi ảnh
       chương lặp lại: tệp cũ KHÔNG được tự dọn. `wanted` dựng từ HTML đọc ở lần
       chạy này; Worker lỗi/đổi nội dung là danh sách đó khác đi, và bản trước
       xoá sạch ảnh chương đã sao lưu. Nay tệp lạ chỉ được ĐẾM (keptOnDisk). */
    writeFileSync(path.join(work, 'assets', 'chapters', 'deadbeef.webp'), 'old');
    writeFileSync(path.join(work, 'src', 'shared', 'chapters-manifest.json'), JSON.stringify({ keys: ['deadbeef'] }));
    writeFileSync(path.join(work, 'data', 'registry.json'), JSON.stringify({ lib: [{ slug: 's1' }, { slug: 's2' }] }));
    const okUrl = base + '/img/ok1.png';
    writeFileSync(path.join(work, 'data', 'book', 's1.json'), JSON.stringify({ chapters: [
      { t: 'c1', html: '<div><img src="' + okUrl + '"><p>chữ</p><img src="' + base + '/img/dead.png"></div>' },
      { t: 'c2', html: '<img src="/api/img/tuong-doi">' },
    ] }));
    writeFileSync(path.join(work, 'data', 'book', 's2.json'), JSON.stringify({ chapters: [{ t: 'x', html: '<img src="' + okUrl + '">' }] }));
    const run = await runTool([path.join(ROOT, 'tools', 'mirror_chapters.mjs'), '--root', work, '--api', base, '--registry', path.join(work, 'data', 'registry.json')]);
    assert.strictEqual(run.status, 0, 'mirror_chapters.mjs lỗi: ' + (run.stderr || run.stdout));
    const summary = JSON.parse(run.stdout.slice(run.stdout.indexOf('{')));
    const got = readdirSync(path.join(work, 'assets', 'chapters')).sort();
    const want = [imageKey(okUrl) + '.webp', 'deadbeef.webp'].sort();
    assert.deepStrictEqual(got, want, 'phải có ảnh tải được VÀ giữ deadbeef (không tự xoá ảnh đang có) — nhận: ' + JSON.stringify(got));
    assert.strictEqual(summary.downloaded, 1, 'ảnh dùng ở 2 chương/2 bộ chỉ được tải MỘT lần — nhận: ' + summary.downloaded);
    assert.strictEqual(summary.failed.length, 1, 'ảnh chết phải vào failed (không làm hỏng lô) — nhận: ' + JSON.stringify(summary.failed));
    assert.strictEqual(summary.keptOnDisk, 1, 'tệp không thấy trong lần chạy này chỉ được ĐẾM, không được xoá — nhận: ' + summary.keptOnDisk);
    assert.strictEqual(summary.supabaseLeft, 0);
    const man = JSON.parse(readFileSync(path.join(work, 'src', 'shared', 'chapters-manifest.json'), 'utf8'));
    assert.deepStrictEqual(man.keys, [imageKey(okUrl)], 'manifest phải khớp đúng tệp đã tải');
    /* mọi phép đọc ảnh đi qua khuôn /img/… của máy chủ thử; không có lần GHI nào */
    assert.ok(hits >= 1);
  } finally {
    srv.close();
  }
}
console.log(JSON.stringify(out, null, 1));
assert.deepStrictEqual(out.errors0, []);

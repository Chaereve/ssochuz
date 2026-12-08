/* ============================================================================
   t_og_cover_static.mjs · THẺ CHIA SẺ KHÔNG ĐƯỢC TẢI ẢNH TỪ SUPABASE
   ----------------------------------------------------------------------------
   Vì sao có bài này: từ 03/12/2026 trình duyệt đã lấy bìa từ tệp tĩnh
   (`coverSrc` → `mirrorPath`), nên nhìn web thì tưởng đã xong. Nhưng thẻ
   `og:image` / `twitter:image` / JSON-LD `image` trong `truyen/<slug>/index.html`
   vẫn giữ link gốc của registry. Bot Zalo/Facebook/Telegram KHÔNG chạy JS — nó
   chỉ đọc HTML thô đó. Nghĩa là mỗi lần thẻ được chia sẻ, bot tải nguyên ảnh từ
   Supabase, cộng vào đúng 5 GB egress đã vượt 179% và sẽ trả 402 từ 02/01/2027.
   Một dòng `og:image` trỏ Supabase là chỗ rò egress mà mắt người không thấy.

   Khoá bốn điều:
     A. KHÔNG tệp thẻ nào còn trỏ Supabase (hay host ngoài) khi bìa đã có bản tĩnh;
     B. mọi URL /assets/covers/… trong thẻ phải là TỆP THẬT trên đĩa (trỏ 404 còn
        tệ hơn trỏ link gốc — bot cache ảnh hỏng);
     C. bìa tĩnh được ưu tiên có điều kiện: bộ CHƯA sao lưu thì thẻ vẫn dùng link
        gốc (không bịa ra tệp không có);
     D. `npm run og` chạy lại phải ra ĐÚNG byte đang commit (check_og.mjs giữ),
        tức là không ai sửa tay HTML thẻ.
   Chạy: node tests/t_og_cover_static.mjs
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errs = [];
const ok = (c, m) => { if (!c) errs.push(m); };

const SITE = 'https://ssochuz.pages.dev';
const coverKey = (u) => {
  const b = Buffer.from(String(u == null ? '' : u), 'utf8');
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return ('0000000' + h.toString(16)).slice(-8);
};

const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'registry.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'shared', 'covers-manifest.json'), 'utf8'));
const keys = new Set(manifest.keys || []);
ok(keys.size > 0, 'covers-manifest.json phải có keys (chạy workflow “Sao lưu bìa về repo”)');

/* ---------- đọc 3 chỗ chứa ảnh trong một tệp thẻ ---------- */
const IMG_RES = [
  ['og:image', /<meta property="og:image" content="([^"]*)">/],
  ['twitter:image', /<meta name="twitter:image" content="([^"]*)">/],
  ['JSON-LD image', /"image":"([^"]*)"/],
];
const slugs = reg.lib.map((n) => n.slug).filter(Boolean);
let staticUsed = 0, rawUsed = 0, supabaseSeen = [];

for (const n of slugs) {
  const f = path.join(ROOT, 'truyen', n, 'index.html');
  if (!fs.existsSync(f)) { errs.push('thiếu truyen/' + n + '/index.html — chạy npm run og'); continue; }
  const html = fs.readFileSync(f, 'utf8');
  const b = (reg.lib || []).find((x) => x.slug === n) || {};
  const raw = String(b.thumb || b.slide || '');
  /* đầu vào nào THẬT SỰ được dùng để chọn ảnh (cùng thứ tự build_og) */
  const candidates = [b.thumb, b.slide].map((u) => String(u || '').trim()).filter(Boolean);
  const mirrored = candidates.map((u) => (/^https?:\/\//i.test(u) && keys.has(coverKey(u)))
    ? '/assets/covers/' + coverKey(u) + '.webp' : '').find((p) => p);

  for (const [name, re] of IMG_RES) {
    const m = html.match(re);
    ok(!!m, n + ': thiếu ' + name);
    if (!m) continue;
    const url = m[1];
    /* A. không được để bot tải ảnh của chúng ta từ Supabase */
    if (/supabase\.co/i.test(url)) supabaseSeen.push(n + ' ' + name + ' → ' + url.slice(0, 70));
    /* B. mọi tệp tĩnh được nêu phải có thật */
    if (url.startsWith(SITE + '/assets/covers/')) {
      const rel = url.slice(SITE.length + 1);
      const p = path.join(ROOT, rel);
      ok(fs.existsSync(p) && fs.statSync(p).isFile() && fs.statSync(p).size > 0,
        n + ': ' + name + ' trỏ ' + rel + ' nhưng tệp không tồn tại (hoặc rỗng) — bot sẽ cache ảnh hỏng');
      /* C. và phải trùng tệp mà trình duyệt dùng (coverSrc → mirrorPath) */
      if (mirrored) ok(url === SITE + mirrored,
        n + ': ' + name + ' trỏ ' + rel + ' nhưng trang (coverSrc) dùng ' + mirrored + ' — hai nơi lệch nhau');
      staticUsed++;
    } else if (mirrored) {
      /* C. bìa ĐÃ có bản tĩnh mà thẻ vẫn dùng link gốc ⇒ rò egress */
      errs.push(n + ': ' + name + ' vẫn dùng link gốc (' + String(url).slice(0, 60) + ') dù đã có bản tĩnh ' + mirrored + ' — chạy npm run og');
    } else {
      rawUsed++;
    }
  }
  /* ảnh gốc phải là ảnh thật của bộ đó, không phải ảnh bộ khác */
  if (raw && /^https?:\/\//i.test(raw)) {
    const goc = candidates.filter((u) => /^https?:\/\//i.test(u) && keys.has(coverKey(u)))[0] || '';
    if (goc) ok(!html.includes('"' + goc + '"'), n + ': thẻ vẫn nhúng link gốc Supabase (' + goc.slice(0, 50) + '…)');
  }
}

/* A (toàn cục): không một tệp thẻ nào còn trỏ Supabase — TRỪ KHI bản tĩnh chưa
   tồn tại. Luật B/C ở trên đã khoá đúng điều kiện đó cho từng thẻ: hễ có tệp
   trong covers-manifest.json thì thẻ BUỘC phải dùng tệp tĩnh. Vì vậy câu này chỉ
   bắt phần dư: host ngoài mà KHÔNG có bản tĩnh ⇒ chưa sao lưu, chờ job “Sao lưu
   ảnh về repo”, không phải lỗi của mã.
   08/12/2026: trước đây câu này đếm cả những bộ chưa kịp sao lưu, nên mỗi lần
   thêm bộ mới là CI đỏ oan cho tới lần chạy job kế tiếp (đúng ca oxytoxin thêm
   07/12 — job 48000780265 đỏ ở bước tự kiểm và bỏ luôn bước commit). */
const chuaSaoLuu = reg.lib.filter((b) => [b.thumb, b.slide].map((u) => String(u || '').trim())
  .some((u) => /^https?:\/\//i.test(u) && !keys.has(coverKey(u))))
  .filter((b) => supabaseSeen.some((x) => x.startsWith(b.slug + ' ')));
const khongDuocPhep = supabaseSeen.filter((x) => !chuaSaoLuu.some((b) => x.startsWith(b.slug + ' ')));
ok(khongDuocPhep.length === 0,
  'thẻ trỏ Supabase dù bìa ĐÃ có bản tĩnh ⇒ rò egress: ' + khongDuocPhep.slice(0, 3).join(' · '));
if (chuaSaoLuu.length) {
  console.log(JSON.stringify({ canhBaoChuaSaoLuu: chuaSaoLuu.map((b) => b.slug) }));
}

/* Đếm theo bộ đã mirror: phải có ít nhất đúng chừng ấy bộ dùng bản tĩnh. */
const booksMirrored = reg.lib.filter((b) => [b.thumb, b.slide].map((u) => String(u || '').trim())
  .some((u) => /^https?:\/\//i.test(u) && keys.has(coverKey(u)))).length;
ok(booksMirrored > 0, 'phải có ít nhất một bộ đã sao lưu bìa để phép kiểm này có nghĩa');
ok(staticUsed >= booksMirrored * 3,
  'mỗi bộ đã sao lưu phải có 3 chỗ trong thẻ dùng tệp tĩnh (og:image, twitter:image, JSON-LD): cần ≥ '
  + booksMirrored * 3 + ', thấy ' + staticUsed);
console.log(JSON.stringify({ booksMirrored, staticUsed, rawUsed, supabaseSeen: supabaseSeen.length }, null, 1));

/* ---------- D. build_og phải DÙNG chung logic với cz-app (không chép lại) ---- */
const src = fs.readFileSync(path.join(ROOT, 'tools', 'build_og.mjs'), 'utf8');
ok(/from '\.\.\/src\/shared\/cover-mirror\.js'/.test(src),
  'build_og.mjs phải import coverKey/mirrorPath từ src/shared/cover-mirror.js — chép lại hàm băm là hai bản sẽ lệch nhau lúc nào không biết');
ok(/covers-manifest\.json/.test(src), 'build_og.mjs phải đọc COVER_KEYS từ src/shared/covers-manifest.json (cùng danh sách cz-app dùng)');
ok(!/function coverKey/.test(src), 'build_og.mjs KHÔNG được tự định nghĩa lại coverKey()');
/* Điều kiện "tệp thật": một `mirrorPath` trả về đường dẫn không tồn tại vẫn phải
   rơi về link gốc — thà trỏ link gốc còn sống hơn trỏ tệp 404 (bot cache lâu). */
ok(/statSync\(/.test(src) && /isFile\(\)/.test(src),
  'build_og.mjs phải kiểm tệp bìa là TỆP THẬT trên đĩa trước khi đưa vào og:image');
/* Và check_og phải sao chép đủ đầu vào mới (nếu thiếu assets/covers, mọi bộ lệch
   giả ⇒ bài kiểm đỏ vô nghĩa và người ta sẽ tắt nó). */
const chk = fs.readFileSync(path.join(ROOT, 'tools', 'check_og.mjs'), 'utf8');
ok(/assets\/covers/.test(chk), 'check_og.mjs phải chép assets/covers vào bản sao — build_og giờ đọc thư mục đó');
ok(/cover-mirror\.js/.test(chk) && /covers-manifest\.json/.test(chk),
  'check_og.mjs phải chép cover-mirror.js + covers-manifest.json vào bản sao');
ok(/recursive: true/.test(chk), 'check_og.mjs phải chép thư mục (recursive) — assets/covers là thư mục');

/* ---------- E. gói npm phải có đường chạy ---------- */
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
ok(typeof pkg.scripts.og === 'string', 'package.json phải giữ script "og" (npm run og)');

/* ---------- F. bài này nằm trong npm test ---------- */
const runjs = fs.readFileSync(path.join(ROOT, 'tests', 'run.js'), 'utf8');
ok(/'t_og_cover_static\.mjs'/.test(runjs), 'tests/run.js phải chạy t_og_cover_static.mjs');

console.log(errs.length ? 'CÒN ' + errs.length + ' LỖI' : 'ĐẠT: thẻ chia sẻ dùng bìa tĩnh, không còn đường nào cho bot tải ảnh từ Supabase');
if (errs.length) console.log(JSON.stringify(errs.slice(0, 25), null, 1));
process.exit(errs.length ? 1 : 0);

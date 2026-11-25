#!/usr/bin/env node
/* ============================================================================
   check_csp.mjs · CSP script-src phải KHỚP với mã nội tuyến THẬT đang có trong repo
   ----------------------------------------------------------------------------
   Vì sao cần: `_headers` giờ bỏ hẳn 'unsafe-inline' trong script-src — mọi
   <script> nội tuyến muốn chạy trên Pages phải có hash SHA-256 nằm trong CSP.
   Ai sửa nội dung một đoạn inline (dù một ký tự) mà không cập nhật `_headers`
   thì trang đó vỡ im lặng trên production. Bài này khoá lại:

     1. Quét mọi *.html được track trong git, BỎ QUA các đường _redirects 301
        (không bao giờ được phục vụ nên script của chúng không chạy):
        _inbox/, docs/, blogger-theme/, tests/ (bản chụp Blogger dùng làm fixture
        cho test — Pages 301 /tests/* nên fixture không bao giờ được phục vụ) —
        đồng thời khẳng định chúng vẫn còn 301 trong _redirects (nếu ai gỡ luật
        chặn thì bài này đỏ, bắt phải tính hash cho chúng).
     2. Mỗi <script> nội tuyến (không src, type JS hoặc importmap) ⇒ hash.
     3. CSP ở khối `/*` của `_headers` phải chứa ĐỦ các hash đó và KHÔNG còn
        'unsafe-inline'; connect-src KHÔNG còn *.e2b.app (chỉ cho preview dev).

   Chạy:  node tools/check_csp.mjs
   ========================================================================== */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const ok = (cond, msg) => { if (!cond) errors.push(msg); };

/* ---------- 1. đường _redirects 301 ⇒ bỏ qua khi quét inline script ---------- */
const EXCLUDED_PREFIX = ['_inbox/', 'docs/', 'blogger-theme/', 'tests/'];
const redirects = readFileSync(path.join(ROOT, '_redirects'), 'utf8');
for (const prefix of EXCLUDED_PREFIX) {
  const pat = new RegExp('^/' + prefix.replace(/\/$/, '') + '/\\*\\s+/\\s+301\\b', 'm');
  ok(pat.test(redirects), '_redirects: mất luật 301 cho /' + prefix + '* — bài check_csp bỏ qua thư mục đó khi tính hash; nếu giờ nó phục vụ thật thì phải tính hash cho inline script trong đó');
}

/* ---------- 2. tính hash của mọi <script> nội tuyến "thực thi được" ---------
   Bỏ qua: <script src=…>, và các type không phải JavaScript (application/ld+json
   là "data block" — trình duyệt không chạy nên CSP không áp). */
const files = execFileSync('git', ['ls-files', '*.html'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').map((l) => l.trim()).filter(Boolean)
  .filter((f) => !EXCLUDED_PREFIX.some((p) => f.startsWith(p)));

const needed = new Map();   /* hash → [files] */
let inlineCount = 0;
for (const f of files) {
  const s = readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of s.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1], body = m[2];
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const t = /\btype\s*=\s*(["'])(.*?)\1/i.exec(attrs);
    const ty = (t ? t[2] : '').trim().toLowerCase();
    if (ty && ty !== 'text/javascript' && ty !== 'application/javascript' && ty !== 'module' && ty !== 'importmap') continue;
    inlineCount++;
    const h = 'sha256-' + createHash('sha256').update(body, 'utf8').digest('base64');
    if (!needed.has(h)) needed.set(h, []);
    needed.get(h).push(f);
  }
}

/* ---------- 3. soi CSP trong khối `/*` của `_headers` ------------------------ */
const headers = readFileSync(path.join(ROOT, '_headers'), 'utf8');
const cspLine = (headers.split('\n').find((l) => l.trim().startsWith('Content-Security-Policy:')) || '');
ok(cspLine.length > 0, '_headers: thiếu Content-Security-Policy');
const scriptSrc = (cspLine.match(/script-src([^;]*);/) || [, ''])[1];
ok(/script-src 'self'/.test(cspLine), "_headers: script-src mất 'self'");
ok(!/'unsafe-inline'/.test(scriptSrc), "_headers: script-src vẫn còn 'unsafe-inline' — mọi trang bị mất lá chắn CSP");
ok(/https:\/\/accounts\.google\.com/.test(scriptSrc), '_headers: script-src mất accounts.google.com (Google Identity Services sẽ hỏng)');
const connectSrc = (cspLine.match(/connect-src([^;]*);/) || [, ''])[1];
ok(!/e2b\.app/.test(connectSrc), '_headers: connect-src vẫn còn *.e2b.app — sandbox dev không được nằm trong CSP production');

const have = new Set([...scriptSrc.matchAll(/'(sha256-[^']+)'/g)].map((m) => m[1]));
for (const [hash, who] of needed) {
  ok(have.has(hash),
    '_headers: CSP thiếu hash ' + hash.slice(0, 24) + '… cho inline script trong ' + who.join(', ') +
    ' — sửa nội dung inline mà không cập nhật CSP thì trang vỡ trên production');
}
/* hash thừa: chỉ cảnh báo, không fail (trang có thể vừa bị xoá inline script) */
const extra = [...have].filter((h) => !needed.has(h));

if (errors.length) {
  console.error(JSON.stringify({ soLoi: errors.length, errors0: errors }, null, 1));
  process.exit(1);
}
console.log(JSON.stringify({
  dat: true,
  htmlQuet: files.length,
  inlineCanHash: inlineCount,
  hashTrongCSP: have.size,
  hashThua: extra,
  ghiChu: "script-src chỉ 'self' + 6 hash + accounts.google.com; connect-src không còn *.e2b.app",
}, null, 1));

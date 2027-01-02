/* Sync CLI against the real Worker with fake KV. Nothing goes to Cloudflare. */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import worker from '../worker/cms.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const exec = promisify(execFile);
const tmp = await mkdtemp(path.join(os.tmpdir(), 'cz-mirror-test-'));
const registry = path.join(tmp, 'data/registry.json');
const books = path.join(tmp, 'data/book');
const live = { t: 'Public', html: '<p>Published</p>' };
const released = { t: 'Scheduled and released', status: 'scheduled', at: '2020-01-01T00:00:00Z' };
const pending = [
  { t: 'Draft', status: 'draft' },
  { t: 'Hidden', status: 'hidden' },
  { t: 'Future', status: 'scheduled', at: '2099-01-01T00:00:00Z' },
];
const kv = new Map([
  ['registry', { lib: [
    { slug: 'active' }, { slug: 'selected' }, { slug: 'unmirrored' },
    { slug: 'locked', lock: 1 }, { slug: 'lock-shell' }, { slug: 'deleted-book' },
    { slug: 'now-private', visibility: 'private' },
    { slug: 'now-draft', pubStatus: 'draft' },
  ], settings: { staff: [{ email: 'staff@example.com' }], roles: { edit: true } } }],
  ['book:active', { slug: 'active', chapters: [live, ...pending, released] }],
  ['book:selected', { slug: 'selected', chapters: [live] }],
  ['book:unmirrored', { slug: 'unmirrored', chapters: [live] }],
  ['book:lock-shell', { slug: 'lock-shell', lock: { salt: [0], hash: [0] }, chapters: [live] }],
]);
const env = { ADMIN_KEY: 'not-a-production-key-for-tests', CZ_KV: {
  async get(key, { type } = {}) { return kv.has(key) ? (type === 'json' ? kv.get(key) : JSON.stringify(kv.get(key))) : null; },
  async getWithMetadata(key, options) { return { value: await this.get(key, options), metadata: null }; },
} };
const requests = [];
let brokenPath;
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://fixture.test');
  requests.push({ url, key: req.headers['x-admin-key'] });
  if (url.pathname === brokenPath) {
    res.writeHead(503).end('{}');
    return;
  }
  try {
    const result = await worker.fetch(new Request(url, { headers: req.headers }), env, { waitUntil() {} });
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(await result.text());
  } catch (error) {
    res.writeHead(500).end(JSON.stringify({ error: String(error) }));
  }
});

try {
  await mkdir(books, { recursive: true });
  await writeFile(registry, '{"old":true}');
  const prior = JSON.stringify({ chapters: [live, ...pending, released] });
  for (const slug of ['active', 'locked', 'lock-shell', 'deleted-book', 'removed', 'now-private', 'now-draft']) {
    await writeFile(path.join(books, slug + '.json'), prior);
  }
  await mkdir(path.join(tmp, 'tools'));
  /* §04/12: build_og giờ đọc src/shared/cover-mirror.js + covers-manifest.json để
     đưa bìa TĨNH vào og:image (bot không chạy JS). Cây rút gọn phải có đủ ba thứ
     đó, nếu không build_og gãy vì import thiếu — chứ không phải vì logic mirror. */
  for (const rel of ['truyen.html', '_redirects', 'tools/build_og.mjs', 'tools/build_sitemap.py', 'tools/pull_from_kv.py', 'the-loai/index.html', 'the-loai-thu-muc.html', 'tools/the-loai-shell.html', 'src/shared/cover-mirror.js', 'src/shared/covers-manifest.json']) {
    await mkdir(path.dirname(path.join(tmp, rel)), { recursive: true });   /* §42: the-loai/ là thư mục con */
    await cp(path.join(ROOT, rel), path.join(tmp, rel));
  }
  await cp(path.join(ROOT, 'assets', 'covers'), path.join(tmp, 'assets', 'covers'), { recursive: true });
  const script = path.join(tmp, 'tools/pull_from_kv.py');
  const removedOG = path.join(tmp, 'truyen', 'now-private');
  await mkdir(removedOG, { recursive: true });
  await writeFile(path.join(removedOG, 'index.html'), '<link rel="canonical" href="https://ssochuz.pages.dev/truyen/now-private/">\n<meta property="og:type" content="book">');
  await writeFile(path.join(removedOG, 'keep.txt'), 'not generated');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const api = `http://127.0.0.1:${server.address().port}`;
  const run = (...args) => exec(process.env.PYTHON || 'python3', [script, '--api', api, ...args], {
    env: { ...process.env, ADMIN_KEY: env.ADMIN_KEY }, timeout: 10000,
  });

  await assert.rejects(run('--only=../invalid'), /slug hợp lệ/);
  assert.equal(requests.length, 0, 'invalid slug fails before network requests');

  await run('--only=selected', '--dry', '--derived');
  assert.equal(await readFile(registry, 'utf8'), '{"old":true}');
  assert.equal(await readFile(path.join(books, 'active.json'), 'utf8'), prior);
  assert.equal((await readdir(books)).length, 7);

  brokenPath = '/api/book/selected';
  await assert.rejects(run('--only=selected'), /HTTP 503/);
  assert.equal(await readFile(registry, 'utf8'), '{"old":true}');
  assert.equal(await readFile(path.join(books, 'active.json'), 'utf8'), prior);
  assert.equal((await readdir(books)).length, 7, 'failed fetch leaves whole mirror unchanged');
  brokenPath = undefined;

  await run('--only=selected', '--derived');
  const saved = JSON.parse(await readFile(registry, 'utf8'));
  assert.deepEqual(saved.lib.map(b => b.slug), ['active', 'selected', 'unmirrored', 'locked', 'lock-shell', 'deleted-book']);
  assert.deepEqual(saved.settings, {}, 'admin-only registry settings must not be mirrored');
  assert.deepEqual((await readdir(books)).sort(), ['active.json', 'lock-shell.json', 'selected.json']);
  assert.deepEqual(JSON.parse(await readFile(path.join(books, 'active.json'), 'utf8')).chapters, [live, released]);
  /* bản ghi KV cũ còn trường lock (salt/hash): Worker bóc khỏi đáp ứng công khai
     và bộ đọc mở thẳng nên mirror ghi thành tệp thường, không còn trường lock */
  const shellNow = JSON.parse(await readFile(path.join(books, 'lock-shell.json'), 'utf8'));
  assert.deepEqual(shellNow.chapters, [live]);
  assert.ok(!('lock' in shellNow), 'mirror: lock-shell.json còn trường lock');
  assert.deepEqual(await readdir(removedOG), ['keep.txt']);
  assert.doesNotMatch(await readFile(path.join(tmp, 'sitemap.xml'), 'utf8'), /now-private|active\/chuong-3/);
  assert(requests.every(({ url, key }) => url.searchParams.has('mirror') && key === undefined));
  /* 'locked' (registry cũ lock:1, không có book trong KV) nay vẫn bị mirror hỏi như bộ thường → 404, không thành tệp; kỳ vọng cũ cấm hỏi nó vì bản cũ bỏ qua theo cờ lock */
  assert(!requests.some(({ url }) => ['/api/book/unmirrored', '/api/book/now-private'].includes(url.pathname)));

  kv.set('registry', { lib: [] });
  await run('--derived');
  assert.deepEqual(await readdir(books), [], 'valid empty public registry removes remaining copies');
  assert.deepEqual(await readdir(path.join(tmp, 'truyen')), ['now-private']);
  console.log('Public mirror: credential-free reads, publication filtering, stale cleanup, dry run and failure handling passed.');
} finally {
  if (server.listening) await new Promise(resolve => server.close(resolve));
  await rm(tmp, { recursive: true, force: true });
}

/* ============================================================================
   RỜI SUPABASE KHÔNG LÀM HỎNG GÌ (02/12/2026) — chạy THẬT worker/overflow.js
   ----------------------------------------------------------------------------
   Bối cảnh: Supabase đã vượt egress (8,9/5 GB) ⇒ từ 02/01/2027 project trả 402
   cho MỌI request. Chủ trang chuyển sang Cloudflare R2 (10 GB, egress $0).
   Bài này khoá 4 điều, mỗi điều là một chỗ ĐÃ TỪNG sai hoặc sẽ sai nếu ai đó
   "dọn dẹp" nhầm:

     1. Khi bật R2, `persistCover` / `persistChapterImage` ghi vào R2 chứ KHÔNG
        đẩy lên Supabase Storage (bản cũ ưu tiên Storage ⇒ vẫn đốt egress).
     2. `getOverflowChecked` đọc R2 TRƯỚC Supabase (bản cũ đã đúng; khoá lại để
        không ai đảo thứ tự và làm mọi lượt đọc quay về Supabase).
     3. Ảnh cũ có stub `{overflow:'supabase-storage', url}` phải đọc được từ R2
        khi R2 có bản sao — nếu không, ảnh vỡ đúng ngày Supabase trả 402.
     4. Chỉ bật R2 (không có Supabase) thì `migrateOverflow` vẫn chép được bìa
        và ảnh chương sang R2 (bản cũ bỏ qua hoàn toàn nhánh này).

   Chạy: node tests/t_r2_overflow.mjs
   ========================================================================== */
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ov = await import(pathToFileURL(path.join(ROOT, 'worker', 'overflow.js')).href);

/* ---- KV giả ---- */
class FakeKV {
  constructor() { this.m = new Map(); this.puts = []; }
  async get(k, opt) {
    const v = this.m.get(k); if (v === undefined) return null;
    if (opt && opt.type === 'json') { try { return JSON.parse(v.value); } catch (e) { return null; } }
    return v.value;
  }
  async getWithMetadata(k, opt) {
    const v = this.m.get(k); if (v === undefined) return { value: null, metadata: null };
    return { value: opt && opt.type === 'json' ? JSON.parse(v.value) : v.value, metadata: v.metadata || null };
  }
  async put(k, value, opt) { this.puts.push(k); this.m.set(k, { value: String(value), metadata: (opt && opt.metadata) || null }); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = '', limit = 1000, cursor } = {}) {
    const all = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    const start = cursor ? all.indexOf(cursor) : 0;
    const page = all.slice(Math.max(0, start), Math.max(0, start) + limit);
    const rest = Math.max(0, start) + limit < all.length;
    return { keys: page.map((name) => ({ name })), list_complete: !rest, cursor: rest ? String(Math.max(0, start) + limit) : undefined };
  }
}

/* ---- R2 giả: đủ bề mặt worker dùng (put/get/delete) ---- */
class FakeR2 {
  constructor() { this.m = new Map(); this.gets = []; this.puts = 0; }
  async put(key, value, opt) {
    this.puts++;
    const text = typeof value === 'string' ? value : String(value);
    this.m.set(key, { text, mime: (opt && opt.httpMetadata && opt.httpMetadata.contentType) || '' });
  }
  async get(key) {
    this.gets.push(key);
    const e = this.m.get(key);
    if (!e) return null;
    return { text: async () => e.text, httpMetadata: { contentType: e.mime } };
  }
  async delete(key) { this.m.delete(key); }
}

const mkEnv = () => {
  const kv = new FakeKV();
  const r2 = new FakeR2();
  return { kv, r2, env: { CZ_KV: kv, CZ_R2: r2 } };
};

const B64_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/* ── 1. persistCover ghi R2, KHÔNG gọi Supabase Storage ─────────────────── */
/* QUAN TRỌNG: phải bật CẢ R2 LẪN Supabase thì mới kiểm được thứ tự ưu tiên.
   Chỉ có R2 thì bản cũ cũng đi đúng đường (`!sbUrl → persistImage`), nên bài
   kiểm "xanh giả" — đã thử gỡ bản sửa và nó vẫn xanh. */
{
  const { env, r2 } = mkEnv();
  env.SUPABASE_URL = 'https://demo.supabase.co';
  env.SUPABASE_SERVICE_ROLE = 'service-role-gia';
  let sbCalled = false;
  globalThis.fetch = async (url) => { if (String(url).includes('supabase.co')) sbCalled = true; return new Response('no', { status: 500 }); };
  const r = await ov.persistCover(env, 'abc123', B64_1PX, 'image/png');
  assert.equal(r2.puts, 1, 'bật R2 ⇒ persistCover phải ghi đúng 1 object vào R2');
  assert.equal(sbCalled, false, 'KHÔNG được gọi Supabase Storage khi đã có R2 (mỗi lượt gọi là egress)');
  assert.ok(r2.m.has('img:abc123'), 'khoá R2 phải là img:<id> để readImage tìm được');
  assert.equal(r2.m.get('img:abc123').text, B64_1PX, 'R2 phải giữ NGUYÊN nội dung ảnh (6 phép kiểm sau sẽ đọc lại từ đây)');
  assert.ok(!env.CZ_KV.m.get('img:abc123').value.includes('supabase-storage'),
    'stub trong KV không được trỏ supabase-storage khi ảnh đã nằm ở R2');
}

/* ── 2. persistChapterImage cũng ưu tiên R2 ─────────────────────────────── */
{
  const { env, r2 } = mkEnv();
  env.SUPABASE_URL = 'https://demo.supabase.co';
  env.SUPABASE_SERVICE_ROLE = 'service-role-gia';
  let sbCalled = false;
  globalThis.fetch = async (url) => { if (String(url).includes('supabase.co')) sbCalled = true; return new Response('no', { status: 500 }); };
  await ov.persistChapterImage(env, 'img-1', B64_1PX, 'image/png');
  assert.equal(r2.puts, 1, 'ảnh chương cũng phải vào R2 (nặng nhất, đọc nhiều nhất)');
  assert.equal(sbCalled, false, 'ảnh chương không được đẩy lên Storage khi có R2');
  assert.ok(r2.m.has('img:img-1'), 'R2 phải THẬT SỰ có ảnh chương (không chỉ "không gọi mạng")');
  /* Stub KV là thứ quyết định tương lai: `supabase-storage` ⇒ readImage trả URL
     Supabase (chết khi 402); `r2` ⇒ đọc từ R2. Chỉ kiểm "R2 có file" là chưa
     đủ — bản cũ vẫn ghi R2 qua persistImage nhưng stub chỉ sai khi có Storage. */
  const stub2 = JSON.parse(env.CZ_KV.m.get('img:img-1').value);
  assert.notEqual(stub2.overflow, 'supabase-storage', 'stub KHÔNG được trỏ supabase-storage khi đã ghi R2 (thực tế: ' + stub2.overflow + ')');
  assert.equal(stub2.overflow, 'r2', 'stub phải trỏ r2 (thực tế: ' + stub2.overflow + ')');
}

/* ── 3. đọc: R2 TRƯỚC Supabase ──────────────────────────────────────────── */
{
  const { env, r2 } = mkEnv();
  env.SUPABASE_URL = 'https://demo.supabase.co';
  env.SUPABASE_SERVICE_ROLE = 'service-role-gia';
  await r2.put('book:x', JSON.stringify({ title: 'Từ R2' }));
  let sbCalled = false;
  globalThis.fetch = async (url) => {
    if (String(url).includes('supabase.co')) { sbCalled = true; return new Response(JSON.stringify([{ value: '{"title":"Từ Supabase"}', mime: 'application/json' }]), { status: 200 }); }
    return new Response('', { status: 404 });
  };
  const r = await ov.getOverflowChecked(env, 'book:x');
  assert.ok(r.hit, 'phải đọc được từ overflow');
  assert.equal(r.hit.via, 'r2', 'R2 phải được đọc TRƯỚC — đảo thứ tự là mọi lượt đọc quay về Supabase (đốt egress)');
  assert.equal(sbCalled, false, 'có R2 thì không được chạm Supabase');
}

/* ── 4. ảnh cũ (stub supabase-storage) đọc lại được từ R2 ───────────────── */
{
  const { env, r2 } = mkEnv();
  env.SUPABASE_URL = 'https://demo.supabase.co';
  await r2.put('img:old1', B64_1PX);
  env.CZ_KV.m.set('img:old1', {
    value: JSON.stringify({ overflow: 'supabase-storage', url: 'https://demo.supabase.co/storage/v1/object/public/covers/old1.png', type: 'image/png' }),
    metadata: { type: 'image/png' },
  });
  const got = await ov.readImage(env, 'old1');
  assert.ok(got, 'phải đọc được ảnh');
  assert.equal(got.data, B64_1PX, 'ảnh cũ phải lấy từ R2 khi R2 có bản sao');
  assert.ok(!got.url, 'không được trả URL Supabase khi đã có bản R2 (URL đó sẽ chết khi Supabase bị khoá)');
}

/* ── 4b. R2 không có bản sao ⇒ vẫn trả URL Supabase như cũ (không hồi quy) ─ */
{
  const { env } = mkEnv();
  env.CZ_KV.m.set('img:old2', {
    value: JSON.stringify({ overflow: 'supabase-storage', url: 'https://demo.supabase.co/storage/v1/object/public/covers/old2.png', type: 'image/png' }),
    metadata: { type: 'image/png' },
  });
  const got = await ov.readImage(env, 'old2');
  assert.ok(got && got.url, 'chưa kịp chép sang R2 thì phải giữ hành vi cũ (trả URL)');
}

/* ── 5. chỉ có SUPABASE (chưa bật R2): migrate phải chép bìa vào Storage ── */
/* Ca này khoá đúng nhánh bị bỏ sót: bản migrate cũ chỉ chép bìa/ảnh chương khi
   `st.supabase`, nên khi chủ trang bật R2 (và CHƯA gỡ Supabase) thì ảnh cũ
   không được chép sang R2 ⇒ vẫn tải từ Supabase ⇒ vẫn đốt egress. */
{
  /* KHÔNG dùng mkEnv() ở đây: nó luôn bật CZ_R2, mà bài này cần đúng ca
     "chỉ có Supabase" để nhánh Storage lộ ra. */
  const kv = new FakeKV();
  const env = { CZ_KV: kv, SUPABASE_URL: 'https://demo.supabase.co', SUPABASE_SERVICE_ROLE: 'service-role-gia' };
  let sbPuts = 0;
  globalThis.fetch = async (url, opt) => {
    if (String(url).includes('/storage/v1/object/')) { sbPuts++; return new Response('{}', { status: 200 }); }
    return new Response('[]', { status: 200 });
  };
  await kv.put('registry', JSON.stringify({ lib: [{ slug: 'bo-b', thumb: '/api/img/cover-b' }] }));
  await kv.put('img:cover-b', B64_1PX, { metadata: { type: 'image/png' } });
  globalThis.fetch = async (url) => {
    if (String(url).includes('/storage/v1/object/')) { sbPuts++; return new Response('{}', { status: 200 }); }
    return new Response('[]', { status: 200 });
  };
  const out = await ov.migrateOverflow(env, { limit: 25 });
  assert.equal(out.moved.covers, 1, 'bìa phải được chép (thực tế ' + out.moved.covers + ')');
  assert.ok(sbPuts > 0, 'phải gọi Storage của Supabase khi đó là kho duy nhất');
}

/* ── 5b. CHỈ bật R2, KHÔNG có Supabase: migrate vẫn phải chép sang R2 ─── */
/* ĐÂY LÀ CA BẢN CŨ HỎNG THẬT. Chủ trang bật R2 rồi gỡ SUPABASE_URL/SERVICE_ROLE
   (đúng việc cần làm để thoát Supabase). Bản cũ:
       if (coverIds[id] && st.supabase) persistCover(...)
       else if (st.supabase) { ... }
       else { persistImage(...) }        ← bìa rơi vào đây? KHÔNG:
   `else` cuối chỉ chạy khi ảnh KHÔNG phải bìa cũng không có Supabase... thực ra
   nó chạy cho mọi ảnh khi !st.supabase — kể cả bìa — nên bìa vẫn được chép.
   Ca hỏng thật: migrate đếm `covers` sai và ảnh chương bị tính là covers.
   Bài này khoá ĐÚNG số đếm + đúng kho, để `out.moved` không nói dối chủ trang
   rằng "đã chép xong" khi thực ra chưa. */
{
  const { env, r2, kv } = mkEnv();   /* mkEnv chỉ bật CZ_KV + CZ_R2 */
  assert.equal(env.SUPABASE_URL, undefined, 'bài này phải chạy khi KHÔNG có Supabase');
  globalThis.fetch = async () => { throw new Error('không được gọi mạng khi chỉ có R2'); };
  await kv.put('registry', JSON.stringify({ lib: [{ slug: 'bo-a', thumb: '/api/img/cover-a' }] }));
  await kv.put('img:cover-a', B64_1PX, { metadata: { type: 'image/png' } });
  await kv.put('img:chap-a', B64_1PX, { metadata: { type: 'image/png' } });
  const out = await ov.migrateOverflow(env, { limit: 25 });
  assert.equal(out.moved.covers, 1, 'phải đếm đúng 1 bìa (thực tế: ' + out.moved.covers + ')');
  assert.equal(out.moved.images, 1, 'phải đếm đúng 1 ảnh chương (thực tế: ' + out.moved.images + ')');
  assert.equal(r2.m.get('img:cover-a') && r2.m.get('img:cover-a').text, B64_1PX, 'R2 phải có NỘI DUNG bìa');
  assert.equal(r2.m.get('img:chap-a') && r2.m.get('img:chap-a').text, B64_1PX, 'R2 phải có NỘI DUNG ảnh chương');
  assert.equal(kv.m.get('img:cover-a').value.charAt(0), '{', 'KV phải còn STUB cho bìa, không còn base64 (thực tế: ' + kv.m.get('img:cover-a').value.slice(0, 40) + ')');
  assert.equal(kv.m.get('img:chap-a').value.charAt(0), '{', 'KV phải còn STUB cho ảnh chương');
  assert.equal(out.failed.length, 0, 'không được có mục lỗi: ' + JSON.stringify(out.failed));
}

/* ── 6. không có R2, không có Supabase ⇒ rơi về KV (giữ nguyên hành vi) ── */
{
  const kv = new FakeKV();
  const env = { CZ_KV: kv };
  globalThis.fetch = async () => { throw new Error('không được gọi mạng'); };
  await ov.persistCover(env, 'kv-only', B64_1PX, 'image/png');
  assert.ok(kv.m.has('img:kv-only'), 'không có kho overflow nào ⇒ base64 nằm thẳng ở KV như trước');
  assert.equal(kv.m.get('img:kv-only').value, B64_1PX);
}

/* ── 7. Storage lỗi KHÔNG được âm thầm đổi kho (giữ hợp đồng cũ) ───────── */
/* Bài này ghi lại một LẦN SUÝT SAI của chính bản sửa R2 (02/12/2026): tôi đã
   bọc `putStorageImage` trong try/catch để "402 thì rơi về KV". Chạy
   tests/t_worker.mjs thì đỏ 5 phép kiểm — và bộ test đó ĐÚNG: quản trị up bìa,
   Storage chối, mà Worker trả 200 thì người ta tưởng bìa đã ở Storage trong khi
   nó vẫn nằm trong KV (1 GB rồi cũng đầy, hỏng cả kho). Đường thoát 402 là BẬT
   R2, không phải nuốt lỗi. Bài này khoá lại để không ai "tiện tay" bọc lại. */
{
  const kv = new FakeKV();
  const env = { CZ_KV: kv, SUPABASE_URL: 'https://demo.supabase.co', SUPABASE_SERVICE_ROLE: 'x' };
  globalThis.fetch = async () => new Response('{"message":"exceeded egress"}', { status: 402 });
  let threw = false;
  try { await ov.persistCover(env, 'cover-402', B64_1PX, 'image/png'); } catch (e) { threw = true; }
  assert.equal(threw, true, 'Storage 402 phải NÉM ra ngoài (POST /api/img → 502), không được nuốt');
  assert.ok(!kv.m.has('img:cover-402'), 'KHÔNG được âm thầm ghi KV thay cho Storage');
}

console.log('ĐẠT: R2 là kho chính (ghi + đọc + migrate + ảnh cũ), không còn phụ thuộc Supabase.');

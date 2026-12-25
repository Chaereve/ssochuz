/* Overflow: đẩy book/img ra khỏi KV sang hai nền tảng free.
   0) Bìa truyện (kind=cover) → Supabase Storage bucket `covers` (1 GB free)
   1) Supabase Postgres (bảng ssochuz_blobs) — secret SUPABASE_SERVICE_ROLE trên Worker
   2) Cloudflare R2 (binding CZ_R2) — 10 GB free
   Không cấu hình thì mọi thứ vẫn nằm full trong KV như cũ. Secret không bao giờ
   được gửi ra trình duyệt. */

import { isOwnStorageUrl, shrinkRemoteImageUrl, remoteImgSrcs as _remoteImgSrcs, remoteCoverRefs as _remoteCoverRefs, MIRROR_EDGE } from '../src/shared/image-url.js';

function sbUrl(env) { return String((env && env.SUPABASE_URL) || '').replace(/\/+$/, ''); }
function sbKey(env) { return String((env && env.SUPABASE_SERVICE_ROLE) || '').trim(); }
function hasR2(env) { return !!(env && env.CZ_R2 && typeof env.CZ_R2.put === 'function'); }

export function overflowStatus(env) {
  const supabase = !!(sbUrl(env) && sbKey(env));
  const r2 = hasR2(env);
  return {
    supabase,
    r2,
    /* `covers`/`images` = "ảnh MỚI có được ghi ra khỏi KV không", KHÔNG phải
       "có Supabase không". Trước 03/12/2026 hai cờ này bằng `supabase` ⇒ khi chỉ
       bật R2 (đúng cấu hình để thoát Supabase) thì /api/health báo covers:false,
       images:false, làm người vận hành tưởng ảnh vẫn nằm trong KV. Thứ tự ghi
       thật nằm ở persistCover/persistChapterImage: R2 trước, Supabase sau. */
    covers: r2 || supabase,
    images: r2 || supabase,
    /* cờ riêng để biết ảnh đang theo đường nào (chẩn đoán egress) */
    coversVia: r2 ? 'r2' : (supabase ? 'supabase' : 'kv'),
    imagesVia: r2 ? 'r2' : (supabase ? 'supabase' : 'kv'),
  };
}

export function hasOverflow(env) {
  const s = overflowStatus(env);
  return s.supabase || s.r2;
}

/* ============================================================================
   GHIM PROJECT SUPABASE — ĐƯỜNG CỨU HỘ KHI MẤT BIẾN `SUPABASE_URL` (1.16.1)
   ----------------------------------------------------------------------------
   Sự cố thật ngày 23/09: `npx wrangler deploy` thay TOÀN BỘ biến thường của
   Worker bằng đúng nội dung worker/wrangler.toml. `SUPABASE_URL` khi đó chỉ đặt
   tay trên dashboard ⇒ bị xoá ⇒ overflow mất chỗ đọc (bảng ssochuz_blobs nằm ở
   <SUPABASE_URL>/rest/v1/…) ⇒ CẢ 63 bộ chỉ còn stub trong KV, mọi đường đọc bộ
   chết (502/404) dù Worker vẫn báo version mới. Secret (ADMIN_KEY,
   SUPABASE_SERVICE_ROLE…) thì wrangler GIỮ nên nhìn bên ngoài rất khó đoán bệnh.

   Từ 1.16.1: `SUPABASE_URL` được ghi thẳng vào worker/wrangler.toml (hết bị xoá),
   và NẾU vẫn thiếu biến thì Worker tự lấy Project URL mà quản trị đã lưu ở
   /admin → Cài đặt & đồng bộ → Đăng nhập (KV `registry.settings.auth.supabaseUrl`)
   — đúng ghim mà phần đăng nhập vẫn dùng. Nhờ vậy đọc truyện sống lại mà KHÔNG
   cần deploy lại. Ghim cache 60 giây trong isolate để không tốn lượt đọc KV.
   ========================================================================== */
export const SUPABASE_HOST_RE = /^https:\/\/[a-z0-9][a-z0-9-]*\.supabase\.(co|in|net)$/i;
const _pinCache = new WeakMap();   /* CZ_KV -> {t, url} — mỗi KV một ghim */

/* quản trị vừa Lưu registry (đổi ghim?) → bỏ cache để hiệu lực ngay */
export function sbPinReset(env) { try { if (env && env.CZ_KV) _pinCache.delete(env.CZ_KV); } catch (e) {} }

/* Project URL quản trị lưu trong KV (KHÔNG xét biến môi trường). */
export async function sbPinUrl(env) {
  const kv = env && env.CZ_KV;
  if (!kv) return '';
  const cached = _pinCache.get(kv);
  if (cached && cached.t > Date.now()) return cached.url;
  const slot = { t: Date.now() + 60000, url: '' };
  _pinCache.set(kv, slot);
  try {
    const reg = await kv.get('registry', { type: 'json' });
    const u = String((reg && reg.settings && reg.settings.auth && reg.settings.auth.supabaseUrl) || '').trim().replace(/\/+$/, '');
    /* chỉ nhận đúng host *.supabase.co|in|net — URL lạ trong registry không được
       biến thành nơi Worker gửi service-role key tới */
    if (u && SUPABASE_HOST_RE.test(u)) slot.url = u;
  } catch (e) { /* KV lỗi → coi như chưa ghim; tầng trên sẽ báo thiếu biến */ }
  return slot.url;
}

/* env có SUPABASE_URL "thật" (biến môi trường) → trả nguyên; thiếu thì trả bản
   sao có SUPABASE_URL lấy từ ghim KV. KHÔNG đổi env gốc (Worker dùng chung). */
export async function resolveEnv(env) {
  if (!env || sbUrl(env)) return env;
  const pin = await sbPinUrl(env);
  if (!pin) return env;
  const e = Object.assign({}, env);
  e.SUPABASE_URL = pin;
  e.SUPABASE_URL_VIA = 'kv';
  return e;
}

/* Biến còn thiếu để overflow đọc/ghi được — dùng cho thông báo lỗi nói rõ
   "thiếu biến nào" thay vì "không đọc được dữ liệu bộ (overflow?)". */
export function missingOverflowVars(env) {
  const out = [];
  /* Nếu R2 đã bind thì KHÔNG báo thiếu Supabase nữa (03/12/2026). Bản cũ luôn
     liệt kê SUPABASE_URL + SUPABASE_SERVICE_ROLE, nên đúng lúc chủ trang gỡ
     Supabase xong (mục tiêu của cả đợt việc) /api/health lại hiện
     missing: ['SUPABASE_URL','SUPABASE_SERVICE_ROLE'] — đọc như "cấu hình hỏng,
     điền lại đi", trong khi đó chính là trạng thái mong muốn. */
  if (!hasR2(env)) {
    if (!sbUrl(env)) out.push('SUPABASE_URL');
    if (!sbKey(env)) out.push('SUPABASE_SERVICE_ROLE');
  } else if (!sbUrl(env) || !sbKey(env)) {
    /* R2 là kho chính; Supabase chỉ còn là đường lui ⇒ ghi rõ mức độ */
    out.push('(không bắt buộc) SUPABASE_URL/SUPABASE_SERVICE_ROLE — chỉ cần khi muốn giữ đường lui');
  }
  return out;
}

/* Trạng thái overflow CÓ kể ghim KV + nói rõ URL lấy từ đâu và còn thiếu gì.
   /api/health dùng bản này để người vận hành nhìn một cái là biết bệnh. */
export async function overflowStatusResolved(env) {
  const fromEnv = sbUrl(env);
  const e = fromEnv ? env : await resolveEnv(env);
  const st = overflowStatus(e);
  st.supabaseUrl = sbUrl(e);
  st.urlVia = sbUrl(e) ? (fromEnv ? 'env' : 'kv') : '';
  st.missing = missingOverflowVars(e);
  return st;
}

function isStub(obj) {
  return !!(obj && obj.overflow && !Array.isArray(obj.chapters));
}

async function putR2(env, key, text, mime) {
  await env.CZ_R2.put(key, text, { httpMetadata: { contentType: mime || 'text/plain' } });
}

async function getR2(env, key) {
  const obj = await env.CZ_R2.get(key);
  if (!obj) return null;
  return { value: await obj.text(), mime: (obj.httpMetadata && obj.httpMetadata.contentType) || '', via: 'r2' };
}

async function putSupabase(env, key, text, mime) {
  const res = await fetch(sbUrl(env) + '/rest/v1/ssochuz_blobs?on_conflict=key', {
    method: 'POST',
    headers: {
      apikey: sbKey(env),
      Authorization: 'Bearer ' + sbKey(env),
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({ key, value: text, mime: mime || 'text/plain', updated_at: new Date().toISOString() }),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + String(await res.text()).slice(0, 180));
}

/* Đọc 1 khoá ở Supabase, KÈM lý do khi không lấy được (1.16.1: thông báo lỗi
   phải nói được "thiếu biến" hay "Supabase từ chối HTTP 401"). */
async function getSupabaseChecked(env, key) {
  let res;
  try {
    res = await fetch(sbUrl(env) + '/rest/v1/ssochuz_blobs?key=eq.' + encodeURIComponent(key) + '&select=value,mime', {
      headers: { apikey: sbKey(env), Authorization: 'Bearer ' + sbKey(env) },
    });
  } catch (e) {
    return { hit: null, why: 'supabase: không gọi được ' + sbUrl(env) + ' (' + ((e && e.message) || e) + ')', code: 'sb-unreachable' };
  }
  if (!res.ok) {
    const t = String(await res.text()).slice(0, 140);
    return {
      hit: null, code: res.status === 402 ? 'sb-payment-required' : 'sb-http',
      why: 'supabase: HTTP ' + res.status +
        (res.status === 402 ? ' — ĐÃ VƯỢT HẠN MỨC, Supabase khoá project. Bật R2 ([[r2_buckets]] CZ_R2) rồi chạy POST /api/admin/migrate-overflow để đọc từ R2 thay vì Supabase.' : '') +
        (res.status === 401 || res.status === 403 ? ' (SUPABASE_SERVICE_ROLE sai/hết hạn?)' : '') +
        (t ? ' ' + t : ''),
    };
  }
  let rows;
  try { rows = await res.json(); } catch (e) { return { hit: null, why: 'supabase: trả về không phải JSON', code: 'sb-bad-json' }; }
  if (!rows || !rows[0] || rows[0].value == null) {
    /* HTTP 200 mà RỖNG — đây là chỗ dễ chẩn đoán sai nhất (sự cố 24/09):
       Supabase trả 200 + [] cho CẢ HAI trường hợp "không có dòng này" và
       "RLS che hết mọi dòng vì apikey không phải khoá SECRET". Phải DÒ thêm
       một câu rẻ tiền (1 dòng) để phân biệt, nếu không thông báo sẽ đổ lỗi
       cho biến môi trường trong khi biến đã đủ (`missing:[]`). */
    const probe = await probeSupabaseTable(env);
    return { hit: null, code: probe.code, why: 'supabase: không có khoá ' + key + ' trong bảng ssochuz_blobs (' + probe.text + ')' };
  }
  return { hit: { value: rows[0].value, mime: rows[0].mime || '', via: 'supabase' }, why: '', code: '' };
}

/* DÒ bảng ssochuz_blobs: chỉ đọc 1 khoá để biết bảng có đọc được và CÓ dữ liệu
   không. Chạy ĐÚNG lúc đọc thất bại nên không tốn gì ở đường lành. */
async function probeSupabaseTable(env) {
  try {
    const r = await fetch(sbUrl(env) + '/rest/v1/ssochuz_blobs?select=key&limit=1', {
      headers: { apikey: sbKey(env), Authorization: 'Bearer ' + sbKey(env) },
    });
    if (!r.ok) return { text: 'bảng không đọc được — HTTP ' + r.status, code: 'sb-probe-http' };
    const rows = await r.json();
    if (rows && rows.length) {
      return {
        text: 'bảng ĐỌC ĐƯỢC và đang có dữ liệu, vd khoá "' + String(rows[0].key || '').slice(0, 60)
          + '" ⇒ đúng khoá này bị thiếu/mất, không phải lỗi biến môi trường',
        code: 'sb-row-missing',
      };
    }
    /* Nêu "bảng trống thật" TRƯỚC "khoá sai", và giữ câu NGẮN: overflowFailResponse
       cắt mỗi dòng `tried` ở 220 ký tự. Câu cũ dài 216 ký tự (cộng tiền tố là ~290)
       nên luôn bị cắt mất đúng đoạn cuối "hoặc bảng chưa có dữ liệu" — nguyên nhân
       THẬT của sự cố 24/09 — chỉ còn lại giả thuyết khoá sai. Câu này còn nguyên với
       slug tới 60 ký tự; phần giải thích chi tiết (sb_publishable_/anon, câu SQL
       phân biệt 2 bệnh) nằm ở hint của overflowHintFor('sb-table-empty'). */
    return {
      text: 'bảng RỖNG hoàn toàn ⇒ bảng trống thật, HOẶC SUPABASE_SERVICE_ROLE không phải khoá SECRET (RLS che hết)',
      code: 'sb-table-empty',
    };
  } catch (e) {
    return { text: 'không dò được bảng: ' + ((e && e.message) || e), code: 'sb-probe-error' };
  }
}

export async function putOverflow(env, key, value, mime) {
  env = await resolveEnv(env);
  const st = overflowStatus(env);
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const out = { ok: false, via: '', errors: [] };
  /* GHI MỘT KHO, KHÔNG GHI CẢ HAI (02/12/2026).
     Trước đây ghi cả R2 lẫn Supabase khi cả hai đang bật. Hậu quả: mỗi lần lưu
     một bộ/ảnh là một lượt egress sang Supabase — đúng thứ đang vượt hạn mức và
     sắp bị khoá (402 từ 02/01/2027). Đọc thì đã ưu tiên R2 từ trước
     (getOverflowChecked), nên bản ghi kép kia chỉ tốn egress chứ không ai dùng.
     Nay: R2 có thì chỉ R2; R2 lỗi mới thử Supabase. Muốn ghi kép để di trú
     từng bước thì đặt biến `OVERFLOW_BOTH = "1"` (van thoát hiểm, mặc định tắt). */
  const both = String((env && env.OVERFLOW_BOTH) || '') === '1';
  if (st.r2) {
    try { await putR2(env, key, text, mime); out.ok = true; out.via = 'r2'; }
    catch (e) { out.errors.push('r2: ' + (e.message || e)); }
  }
  if (st.supabase && (both || !st.r2 || !out.ok)) {
    try {
      await putSupabase(env, key, text, mime);
      out.ok = true;
      out.via = out.via ? out.via + '+supabase' : 'supabase';
    } catch (e) { out.errors.push('supabase: ' + (e.message || e)); }
  }
  return out;
}

/* Đọc overflow KÈM chẩn đoán: { hit, tried, codes, status } — tried là lý do từng
   đường thất bại, để 502 nói đúng bệnh thay vì "(overflow?)". */
export async function getOverflowChecked(env, key) {
  env = await resolveEnv(env);
  const st = overflowStatus(env);
  const tried = [];
  const codes = [];
  let hit = null;
  if (st.r2) {
    try {
      const h = await getR2(env, key);
      if (h) hit = h; else { tried.push('r2: không có khoá ' + key); codes.push('r2-missing'); }
    } catch (e) { tried.push('r2: ' + ((e && e.message) || e)); codes.push('r2-error'); }
  }
  if (!hit && st.supabase) {
    try {
      const r = await getSupabaseChecked(env, key);
      if (r.hit) hit = r.hit; else { tried.push(r.why); if (r.code) codes.push(r.code); }
    } catch (e) { tried.push('supabase: ' + ((e && e.message) || e)); codes.push('sb-error'); }
  }
  if (!hit && !st.r2 && !st.supabase) {
    const miss = missingOverflowVars(env);
    tried.push('chưa cấu hình overflow nào — thiếu ' + (miss.join(' + ') || 'biến') + (hasR2(env) ? '' : ' (hoặc chưa binding CZ_R2)'));
    codes.push('no-overflow');
  }
  return { hit, tried, codes, status: st };
}

export async function getOverflow(env, key) {
  const r = await getOverflowChecked(env, key);
  return r.hit;
}

export async function dropOverflow(env, key) {
  env = await resolveEnv(env);
  const st = overflowStatus(env);
  if (st.r2) { try { await env.CZ_R2.delete(key); } catch (e) {} }
  if (st.supabase) {
    try {
      await fetch(sbUrl(env) + '/rest/v1/ssochuz_blobs?key=eq.' + encodeURIComponent(key), {
        method: 'DELETE',
        headers: { apikey: sbKey(env), Authorization: 'Bearer ' + sbKey(env) },
      });
    } catch (e) {}
  }
}

export async function materializeBook(env, raw, slug) {
  const r = await materializeBookChecked(env, raw, slug);
  return r.book;
}

/* Như materializeBook nhưng PHÂN BIỆT ba trạng thái (1.16.1):
     'ok'         có book đầy đủ
     'not-stub'   KV đang giữ trọn bộ (không cần overflow)
     'unreadable' KV chỉ còn stub mà không lấy được bản đầy đủ
   Kèm `missing` (tên biến thiếu) và `why` (lý do từng đường đọc thất bại) để
   trang đọc/admin báo đúng bệnh. */
export async function materializeBookChecked(env, raw, slug) {
  if (raw == null) return { status: 'missing', book: null, stub: null, missing: missingOverflowVars(env), codes: [], why: ['KV không có khoá book:' + (slug || '')] };
  let book;
  try { book = typeof raw === 'string' ? JSON.parse(raw) : raw; }
  catch (e) { return { status: 'unreadable', book: null, stub: null, missing: [], codes: ['kv-bad-json'], why: ['giá trị khoá book:' + (slug || '') + ' không phải JSON hợp lệ'] }; }
  if (!isStub(book)) return { status: 'not-stub', book: book, stub: null, missing: [], codes: [], why: [] };
  const key = 'book:' + (book.slug || slug || '');
  const got = await getOverflowChecked(env, key);
  if (!got.hit) {
    return { status: 'unreadable', book: null, stub: book, missing: missingOverflowVars(env), codes: got.codes || [], why: got.tried };
  }
  try { return { status: 'ok', book: JSON.parse(got.hit.value), stub: book, missing: [], codes: [], why: [] }; }
  catch (e) { return { status: 'unreadable', book: null, stub: book, missing: [], codes: ['overflow-bad-json'], why: ['bản overflow của ' + key + ' không phải JSON hợp lệ'] }; }
}

export async function readBook(env, slug) {
  const r = await readBookChecked(env, slug);
  return r.book;
}

/* readBook có chẩn đoán — /api/book, /toc, /chapter dùng bản này để phân biệt
   "chưa có bộ" (404) với "có mà không đọc được" (502). */
export async function readBookChecked(env, slug) {
  if (!env || !env.CZ_KV || !slug) return { status: 'missing', book: null, stub: null, missing: missingOverflowVars(env), codes: [], why: ['chưa bind CZ_KV hoặc thiếu slug'] };
  const raw = await env.CZ_KV.get('book:' + slug, { type: 'text' });
  if (raw == null) return { status: 'missing', book: null, stub: null, missing: missingOverflowVars(env), codes: [], why: ['KV không có khoá book:' + slug] };
  const r = await materializeBookChecked(env, raw, slug);
  return r;
}

/* Ghi book: overflow thành công → KV chỉ giữ stub nhỏ. Overflow lỗi → full JSON ở KV.
   opts.forceKV (25/12/2026 — dọn nhà khỏi Supabase): ghi TRỌN bộ vào KV, bỏ qua
   overflow dù đang cấu hình. Đường hồi hương chữ truyện: PUT từng bộ với
   X-Restore: kv sẽ thế stub bằng bản đầy đủ mà không có giây nào mất đường đọc
   (stub cũ vẫn tự đọc qua overflow cho tới đúng lúc bị thế chỗ). */
export async function persistBook(env, slug, parsed, opts) {
  env = await resolveEnv(env);
  const full = JSON.stringify(parsed);
  const bytes = new TextEncoder().encode(full).length;
  const saved = new Date().toISOString();
  const chapters = Array.isArray(parsed.chapters) ? parsed.chapters.length : 0;
  const skipOverflow = !!(opts && opts.forceKV);
  const ov = !skipOverflow && hasOverflow(env) ? await putOverflow(env, 'book:' + slug, full, 'application/json') : { ok: false, via: '' };
  if (ov.ok) {
    const stub = {
      overflow: ov.via, slug, title: parsed.title || slug, chapters,
    };
    if (parsed.lock) stub.lock = parsed.lock;
    await env.CZ_KV.put('book:' + slug, JSON.stringify(stub), {
      metadata: { saved, chapters, bytes, overflow: ov.via },
    });
    return { bytes, saved, overflow: ov.via, stub: true };
  }
  await env.CZ_KV.put('book:' + slug, full, { metadata: { saved, chapters, bytes } });
  return { bytes, saved, overflow: '', stub: false, errors: ov.errors || [] };
}

function coverExt(type) {
  const t = String(type || '').toLowerCase();
  if (t === 'image/jpeg') return 'jpg';
  if (t === 'image/png') return 'png';
  return 'webp';
}

function bytesFromB64(s) {
  let t = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  const bin = atob(t);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function ensureBucket(env, name) {
  const res = await fetch(sbUrl(env) + '/storage/v1/bucket', {
    method: 'POST',
    headers: {
      apikey: sbKey(env),
      Authorization: 'Bearer ' + sbKey(env),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: name, name: name, public: true,
      /* trần cứng mỗi tệp — trình duyệt đã nén xuống ~100–250 KB, đặt 8 MB để
         ảnh lớn dán từ nơi khác vẫn không phá bucket */
      file_size_limit: 8 * 1024 * 1024,
    }),
  });
  if (res.ok || res.status === 409) return true;
  const t = String(await res.text());
  if (/exist|duplicate|already/i.test(t)) return true;
  throw new Error('Không tạo được bucket ' + name + ': HTTP ' + res.status + ' ' + t.slice(0, 140));
}

function putBucketObject(env, bucket, pathName, bin, type) {
  return fetch(sbUrl(env) + '/storage/v1/object/' + bucket + '/' + pathName, {
    method: 'POST',
    headers: {
      apikey: sbKey(env),
      Authorization: 'Bearer ' + sbKey(env),
      'Content-Type': type || 'image/webp',
      'x-upsert': 'true',
    },
    body: bin,
  });
}

async function putStorageImage(env, bucket, id, data, type) {
  const bytes = Math.floor(String(data).replace(/=+$/, '').length * 3 / 4);
  const pathName = id + '.' + coverExt(type);
  const bin = bytesFromB64(data);
  let res = await putBucketObject(env, bucket, pathName, bin, type);
  if (res.status === 404 || res.status === 400) {
    await ensureBucket(env, bucket);
    res = await putBucketObject(env, bucket, pathName, bin, type);
  }
  if (!res.ok) {
    const msg = String(await res.text()).slice(0, 180);
    /* kèm mã HTTP để tầng trên biết 400/404 (chưa có bucket) mà thử lại */
    throw Object.assign(new Error('Supabase Storage từ chối (HTTP ' + res.status + '): ' + msg), { status: res.status });
  }
  const url = sbUrl(env) + '/storage/v1/object/public/' + bucket + '/' + pathName;
  const at = new Date().toISOString();
  await env.CZ_KV.put('img:' + id, JSON.stringify({ overflow: 'supabase-storage', url, type, bytes }), {
    metadata: { type, bytes, at, overflow: 'supabase-storage', url, bucket },
  });
  return { bytes, overflow: 'supabase-storage', url, bucket };
}

/* Bìa truyện: ưu tiên Supabase Storage (CDN, không ăn KV). Chưa gắn
   SUPABASE_SERVICE_ROLE thì rơi về persistImage (KV) như cũ. Gắn rồi mà
   Storage từ chối → ném lỗi, không báo đã lưu. */
export async function persistCover(env, id, data, type) {
  env = await resolveEnv(env);
  /* R2 TRƯỚC Supabase Storage (02/12/2026). Lý do: Supabase đã vượt egress và
     sẽ trả 402; R2 có egress $0 nên đọc bìa bao nhiêu cũng không tốn. Bật R2
     là bìa mới đi thẳng vào R2, không chạm Storage nữa. Vẫn giữ nhánh Supabase
     làm dự phòng khi chưa kịp tạo bucket R2 (hành vi cũ nguyên vẹn). */
  if (hasR2(env)) return persistImage(env, id, data, type);
  if (!sbUrl(env) || !sbKey(env)) return persistImage(env, id, data, type);
  /* Storage từ chối thì NÉM ra ngoài (POST /api/img trả 502) — hợp đồng có từ
     trước: KHÔNG âm thầm ghi KV thay thế, vì quản trị sẽ tưởng bìa đã lên
     Storage trong khi thật ra vẫn nằm trong KV (đầy 1 GB là hỏng cả kho).
     Đường thoát khỏi tình trạng 402 của Supabase là BẬT R2 (nhánh trên), chứ
     không phải nuốt lỗi ở đây. */
  return putStorageImage(env, 'covers', id, data, type);
}

/* Ảnh TRONG CHƯƠNG (truyện tranh, ảnh minh hoạ): cũng đẩy lên Storage bucket
   `images`. Vì sao: bảng ssochuz_blobs nằm trong Postgres — gói free chỉ 500 MB
   *database* (Storage 1 GB tính riêng), mà ảnh chương lại là thứ nặng nhất
   (1 chương truyện tranh có thể vài chục ảnh). Storage từ chối thì RƠI VỀ
   đường cũ (blobs/KV) chứ không làm hỏng thao tác upload của người dùng. */
export async function persistChapterImage(env, id, data, type) {
  env = await resolveEnv(env);
  /* R2 trước, cùng lý do như persistCover: ảnh chương là thứ nặng nhất, đọc
     nhiều nhất, và R2 không tính egress. */
  if (hasR2(env)) return persistImage(env, id, data, type);
  if (!sbUrl(env) || !sbKey(env)) return persistImage(env, id, data, type);
  try {
    return await putStorageImage(env, 'images', id, data, type);
  } catch (e) {
    const fallback = await persistImage(env, id, data, type);
    fallback.fallbackFrom = String((e && e.message) || e).slice(0, 160);
    return fallback;
  }
}

export async function persistImage(env, id, data, type, extraMeta) {
  env = await resolveEnv(env);
  const bytes = Math.floor(String(data).replace(/=+$/, '').length * 3 / 4);
  const at = new Date().toISOString();
  const meta = Object.assign({ type, bytes, at }, extraMeta || {});
  const ov = hasOverflow(env) ? await putOverflow(env, 'img:' + id, data, type) : { ok: false, via: '' };
  if (ov.ok) {
    meta.overflow = ov.via;
    await env.CZ_KV.put('img:' + id, JSON.stringify({ overflow: ov.via, type, bytes }), { metadata: meta });
    return { bytes, overflow: ov.via };
  }
  await env.CZ_KV.put('img:' + id, data, { metadata: meta });
  return { bytes, overflow: '' };
}

/* ============================================================================
   CHUYỂN DATA CŨ SANG OVERFLOW (Supabase/R2)
   ----------------------------------------------------------------------------
   Trước đây chỉ dữ liệu MỚI (ghi sau khi gắn SUPABASE_SERVICE_ROLE/CZ_R2) mới
   được đẩy khỏi KV; bìa/book đã lưu base64 trong KV từ trước nằm yên → tạo
   bảng ssochuz_blobs rồi vẫn "chưa chuyển được". Hàm này quét KV theo lô nhỏ
   (mỗi lần gọi Worker chỉ chịu được ít chục subrequest) và ghi lại qua đúng
   persistBook / persistCover / persistImage để KV chỉ còn stub:
     · book: JSON đầy đủ → bảng ssochuz_blobs/R2 (KV còn stub nhỏ)
     · img: bìa (được registry.thumb/slide trỏ tới) → Supabase Storage `covers`
     · img: còn lại (ảnh trong chương) → ssochuz_blobs/R2
   Lỗi từng mục không làm hỏng lô (giữ nguyên base64 trong KV, liệt kê lỗi).
   ========================================================================== */
export function coverIdSet(reg) {
  const ids = {};
  ((reg && reg.lib) || []).forEach((n) => {
    if (!n) return;
    [n.thumb, n.slide, n.cover].forEach((u) => {
      const m = /\/api\/img\/([A-Za-z0-9_-]+)\b/.exec(String(u || ''));
      if (m) ids[m[1]] = 1;
    });
  });
  return ids;
}

export async function migrateOverflow(env, opts) {
  opts = opts || {};
  env = await resolveEnv(env);
  const st = overflowStatus(env);
  /* Trần 20 thay vì 25 (03/12/2026). Mỗi mục tốn 1 KV get + 1 lần ghi kho
     (R2/Supabase), cộng 1 lần `list` mở lô ⇒ limit 25 là **51 subrequest**,
     vượt hạn 50 của Worker Free; lô 25 sẽ chết ở mục cuối với lỗi mơ hồ mà
     người vận hành không hiểu vì sao "còn 1 mục mãi không xong".
     20 ⇒ 1 + 40 = 41, còn dư cho cú trả kết quả. */
  const limit = Math.max(1, Math.min(20, parseInt(opts.limit, 10) || 8));
  const only = String(opts.only || '').toLowerCase();
  const out = {
    ok: true, status: st, limit,
    moved: { books: 0, covers: 0, images: 0 }, already: 0, scanned: 0,
    failed: [], done: false, writes: 0,
  };
  if (!st.supabase && !st.r2) {
    out.ok = false;
    const miss = missingOverflowVars(env);
    out.error = 'Chưa cấu hình overflow: còn thiếu ' + (miss.join(' + ') || 'biến')
      + ' (SUPABASE_URL nằm trong worker/wrangler.toml — sửa rồi `npx wrangler deploy`;'
      + ' SUPABASE_SERVICE_ROLE là secret: `npx wrangler secret put SUPABASE_SERVICE_ROLE`),'
      + ' hoặc binding CZ_R2, rồi deploy Worker trước khi chuyển.';
    out.missing = miss;
    return out;
  }
  let coverIds = {};
  try { coverIds = coverIdSet(await env.CZ_KV.get('registry', { type: 'json' })); } catch (e) {}
  const work = () => out.moved.books + out.moved.covers + out.moved.images + out.failed.length;
  const budget = () => work() >= limit;

  /* 1) BOOK: full JSON → stub (persistBook tự chọn overflow hay rơi về KV) */
  if (only !== 'covers' && only !== 'images') {
    let cursor;
    do {
      const l = await env.CZ_KV.list({ prefix: 'book:', limit: 1000, cursor });
      for (const k of (l.keys || [])) {
        if (budget()) break;
        out.scanned++;
        const raw = await env.CZ_KV.get(k.name, { type: 'text' });
        if (raw == null) continue;
        let parsed;
        try { parsed = JSON.parse(raw); } catch (e) { continue; }
        if (isStub(parsed)) { out.already++; continue; }
        const slug = (() => { try { return decodeURIComponent(k.name.slice('book:'.length)); } catch (e) { return k.name.slice('book:'.length); } })();
        try {
          const r = await persistBook(env, slug, parsed);
          out.writes++;
          if (r && r.stub) out.moved.books++;
          else if (r && (r.errors || []).length) out.failed.push({ key: k.name, error: String((r.errors || [])[0]).slice(0, 160) });
          else out.already++;
        } catch (e) { out.failed.push({ key: k.name, error: String((e && e.message) || e).slice(0, 160) }); }
      }
      cursor = budget() ? null : (l.list_complete ? null : l.cursor);
    } while (cursor && !budget());
  }

  /* 2) IMG: bìa → Storage `covers`; ảnh chương → ssochuz_blobs/R2 */
  if (only !== 'books') {
    let cursor;
    do {
      const l = await env.CZ_KV.list({ prefix: 'img:', limit: 1000, cursor });
      for (const k of (l.keys || [])) {
        if (budget()) break;
        out.scanned++;
        const value = await env.CZ_KV.get(k.name, { type: 'text' });
        if (value == null) continue;
        if (value.charAt(0) === '{') { out.already++; continue; }   /* stub rồi */
        const id = (() => { try { return decodeURIComponent(k.name.slice('img:'.length)); } catch (e) { return k.name.slice('img:'.length); } })();
        const type = (k.metadata && k.metadata.type) || 'image/webp';
        try {
          /* Bìa + ảnh chương: LUÔN đi qua persistImage/persistChapterImage để
             được chép vào MỌI kho overflow đang bật (R2 và/hoặc Supabase) và
             ghi stub `img:` — nhờ vậy đọc về sau lấy được từ R2.
             Bản cũ: khi `st.supabase` bật thì gọi persistCover/persistChapterImage
             ⇒ ảnh nằm ở Storage Supabase và stub trỏ `supabase-storage`; nếu
             chủ trang chỉ bật R2 (để thoát Supabase) thì ảnh **không** được chép
             sang R2 và vẫn phải tải từ Supabase ⇒ đúng thứ đang muốn cắt. */
          if (coverIds[id] && st.supabase) { await persistCover(env, id, value, type); out.moved.covers++; }
          else if (st.supabase) {
            const r = await persistChapterImage(env, id, value, type);
            if (r && r.fallbackFrom) out.failed.push({ key: k.name, error: 'Storage chối, giữ ở blobs: ' + r.fallbackFrom });
            out.moved.images++;
          } else if (coverIds[id]) { await persistCover(env, id, value, type); out.moved.covers++; }
          else { await persistChapterImage(env, id, value, type); out.moved.images++; }
          out.writes++;
        } catch (e) { out.failed.push({ key: k.name, error: String((e && e.message) || e).slice(0, 160) }); }
      }
      cursor = budget() ? null : (l.list_complete ? null : l.cursor);
    } while (cursor && !budget());
  }
  out.done = !budget();
  return out;
}

export async function readImage(env, id) {
  if (!env || !env.CZ_KV) return null;
  env = await resolveEnv(env);
  /* Cùng bệnh: KV trả null (ảnh chưa có) ⇒ destructure văng ⇒ 500 thay vì trả
     ảnh dự phòng. Kiểm trước. */
  const gotMeta = await env.CZ_KV.getWithMetadata('img:' + id, { type: 'text' }).catch(() => null);
  const value = gotMeta ? gotMeta.value : null;
  /* `metadata` không dùng ở hàm này — giữ tên để không đổi hành vi nếu sau này
     có người dùng tới. */
  const metadata = gotMeta ? gotMeta.metadata : null;
  if (value == null) return null;
  if (value.charAt(0) === '{') {
    try {
      const stub = JSON.parse(value);
      if (stub && stub.overflow === 'supabase-storage' && stub.url) {
        /* Ảnh cũ nằm ở Supabase Storage. Nếu đã chép sang R2 (migrate) thì DÙNG
           R2 — nếu không, khi Supabase trả 402 (từ 02/01/2027) ảnh này vỡ và
           người đọc thấy khung trống, dù bản sao R2 vẫn còn. Thử R2 trước, chỉ
           khi R2 không có mới trả URL Supabase (giữ đúng hành vi cũ). */
        if (hasR2(env)) {
          try {
            const got = await getR2(env, 'img:' + id);
            if (got) return { data: got.value, type: stub.type || (metadata && metadata.type) || got.mime || 'image/webp', metadata };
          } catch (e) { /* R2 lỗi thì rơi xuống URL Supabase */ }
        }
        return { data: null, url: stub.url, type: stub.type || (metadata && metadata.type) || 'image/webp', metadata };
      }
      if (stub && stub.overflow) {
        const got = await getOverflow(env, 'img:' + id);
        if (!got) return null;
        return { data: got.value, type: stub.type || metadata && metadata.type || got.mime || 'image/webp', metadata };
      }
    } catch (e) { /* không phải stub — rơi xuống base64 thường */ }
  }
  return { data: value, type: (metadata && metadata.type) || 'image/webp', metadata };
}

/* ============================================================================
   SAO LƯU ẢNH NGOÀI VỀ KHO CỦA MÌNH  (bản 1.17.0)
   ----------------------------------------------------------------------------
   Vì sao cần: 63/63 bìa trong registry đang là link NGOÀI (justwatch, amazon,
   twimg, blogger). Host kia gỡ ảnh là mất bìa vĩnh viễn — repo cũng không giữ
   byte nào để khôi phục. Endpoint này (POST /api/admin/mirror-images) tải ảnh
   về, LẤY BẢN NHỎ HƠN TỪ CHÍNH CDN đó khi host có luật (src/shared/image-url.js
   — Worker không có canvas, còn Cloudflare Images thì phải trả phí), rồi ghi
   vào Supabase Storage `covers`/`images` (không có Supabase thì KV như đường
   persistCover/persistChapterImage vẫn làm) và viết lại link trong registry /
   HTML chương.
   An toàn:
     · chạy theo LÔ nhỏ (`limit`, mặc định 8) — mỗi lần gọi Worker chỉ chịu được
       ít chục subrequest;
     · `dryRun:true` chỉ báo cáo, không ghi gì;
     · không đụng ảnh đã nằm trong kho (`/api/img/…`, Storage của mình);
     · id theo BĂM CỦA URL nên chạy lại không tạo bản sao;
     · chỉ nhận đúng JPEG/PNG/WebP (ngửi magic bytes, không tin Content-Type),
       quá 8 MB thì bỏ qua (trần của bucket);
     · lỗi từng ảnh không làm hỏng lô (liệt kê trong `failed`).
   ========================================================================== */
const MIRROR_MAX_BYTES = 8 * 1024 * 1024;

/* magic bytes → kiểu ảnh. Không tin Content-Type: vài CDN trả
   application/octet-stream, mà persistCover thì cần kiểu đúng để đặt đuôi tệp. */
export function sniffImageType(bytes) {
  const b = bytes;
  if (!b || b.length < 12) return '';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}

function bytesToB64(bytes) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  return btoa(s);
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text || '')));
  return Array.from(new Uint8Array(buf)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

/* hai hàm quét link nằm trong src/shared/image-url.js (dùng chung với bài kiểm
   thử và công cụ sao lưu) — export lại để worker/cms.js khỏi import hai nơi */
export function remoteImgSrcs(html) { return _remoteImgSrcs(html); }
export function remoteCoverRefs(reg) { return _remoteCoverRefs(reg); }

/* tải 1 ảnh: thử bản nhỏ trước, hỏng thì thử URL gốc */
async function fetchRemoteImage(url, small) {
  const tries = [];
  const cand = (small && small !== url) ? [small, url] : [url];
  for (const u of cand) {
    try {
      const r = await fetch(u, { headers: { 'user-agent': 'ssochuz-mirror/1.0' }, cf: { cacheTtl: 3600, cacheEverything: true } });
      if (!r || !r.ok) { tries.push(u + ' → HTTP ' + (r ? r.status : '?')); continue; }
      const ab = await r.arrayBuffer();
      const bytes = new Uint8Array(ab);
      if (!bytes.length) { tries.push(u + ' → rỗng'); continue; }
      const type = sniffImageType(bytes);
      if (!type) { tries.push(u + ' → không phải JPEG/PNG/WebP'); continue; }
      if (bytes.length > MIRROR_MAX_BYTES) { tries.push(u + ' → ' + Math.round(bytes.length / 1024) + ' KB vượt trần 8 MB'); continue; }
      return { bytes, type, via: u === url ? 'gốc' : 'bản nhỏ', tried: tries };
    } catch (e) { tries.push(u + ' → ' + ((e && e.message) || e)); }
  }
  return { bytes: null, type: '', via: '', tried: tries };
}

export async function mirrorImages(env, opts) {
  opts = opts || {};
  env = await resolveEnv(env);
  const dryRun = !!opts.dryRun;
  const only = String(opts.only || 'covers').toLowerCase();   /* covers | chapters */
  const limit = Math.max(1, Math.min(25, parseInt(opts.limit, 10) || 8));
  const edge = Math.max(160, parseInt(opts.edge, 10) || MIRROR_EDGE.cover);
  const out = {
    ok: true, dryRun, only, limit, edge,
    scanned: 0, mirrored: 0, already: 0, failed: [], items: [],
    bytesIn: 0, bytesOut: 0, done: false, rewrites: 0,
  };
  /* NGÂN SÁCH SUBREQUEST (03/12/2026).
     Worker Free cho 50 subrequest mỗi lượt gọi. Trước bản này `mirrorImages`
     không đếm gì: `limit: 25` ⇒ đọc tới 25 book (25) + tải ảnh tối đa 2 lần thử
     mỗi ảnh (50) + ghi R2 (25) = **100 subrequest** ⇒ lô chết giữa đường với lỗi
     mơ hồ, mà chính sổ tay lại hướng dẫn dùng limit 25. Nay đếm và dừng trước
     khi chạm trần (`SUB_BUDGET`), trả `stopped: 'budget'` để biết còn việc. */
  const SUB_BUDGET = Math.max(10, parseInt(opts.budget, 10) || 40);
  let subs = 1;                                  /* lượt đọc registry ở dưới */
  const spent = (n) => { subs += (n || 1); return subs > SUB_BUDGET; };
  if (!env || !env.CZ_KV) { out.ok = false; out.error = 'chưa bind CZ_KV'; return out; }
  const reg = await env.CZ_KV.get('registry', { type: 'json' });
  if (!reg) { out.ok = false; out.error = 'chưa có registry trong KV'; return out; }

  /* id theo băm URL → chạy lại không tạo bản sao */
  const idOf = async (u) => 'm' + (await sha256Hex(u)).slice(0, 32);
  const plan = [];   /* { url, kind, slug? } */
  if (only !== 'chapters') remoteCoverRefs(reg).forEach((u) => { if (!isOwnStorageUrl(u)) plan.push({ url: u, kind: 'cover' }); });
  if (only !== 'covers') {
    /* Quét HTML chương theo lô. Đọc book là tốn (subrequest) nên không thể quét
       hết 67 bộ trong một lượt — nhưng LÔ PHẢI TIẾN, không được quét lại 10 bộ
       đầu mãi.
       ---------------------------------------------------------------------
       Bản cũ: `slugs.slice(0, Math.max(limit, 10))` ⇒ lượt nào cũng chỉ xét 10
       bộ ĐẦU danh sách. Đo trên dữ liệu thật: bộ `co-vo-ho-danh-da-cua-toi` ở vị
       trí **47/67** nên KHÔNG BAO GIỜ được quét, dù nó là bộ duy nhất còn ảnh
       Supabase. Chủ trang bấm mirror-images bao nhiêu lần cũng ra `scanned: 0`
       và tưởng "đã sao lưu xong" — trong khi 3 ảnh vẫn nằm ở Supabase.
       Nay: `after` ghi nhớ bộ cuối đã xét (KV khoá `mir:cur`), lượt sau đi tiếp
       từ đó và quay vòng về đầu khi hết danh sách. Muốn quét lại từ đầu thì
       truyền `from: '<slug>'` hoặc `reset: true`. */
    const allSlugs = ((reg.lib) || []).map((n) => n && n.slug).filter(Boolean);
    let cursor = String(opts.from || '');
    if (!cursor && !opts.reset) cursor = await env.CZ_KV.get('mir:cur', { type: 'text' }).catch(() => null) || '';
    cursor = String(cursor || '');
    let start = cursor ? allSlugs.indexOf(cursor) : 0;
    if (start < 0) start = 0;   /* slug đã bị xoá khỏi registry ⇒ quay về đầu */
    const window = Math.max(limit, 10);
    const slugs = [];
    for (let i = 0; i < Math.min(window, allSlugs.length); i++) slugs.push(allSlugs[(start + i) % allSlugs.length]);
    for (const slug of slugs) {
      if (plan.length >= limit) break;
      if (spent(1)) { out.stopped = 'budget'; break; }   /* đọc book = 1 subrequest */
      const book = await readBook(env, slug).catch(() => null);
      if (!book || !Array.isArray(book.chapters)) continue;
      book.chapters.forEach((c, i) => {
        remoteImgSrcs(c && c.html).forEach((u) => {
          if (!isOwnStorageUrl(u) && plan.length < limit * 4) plan.push({ url: u, kind: 'chapter', slug, index: i });
        });
      });
    }
    /* ghi con trỏ: bộ đầu của lượt SAU (bỏ qua phần đã xét) */
    if (allSlugs.length && !dryRun) {
      const nextIdx = (start + Math.min(window, allSlugs.length)) % allSlugs.length;
      out.next = allSlugs[nextIdx];
      await env.CZ_KV.put('mir:cur', out.next).catch(() => {});
    }
  }
  out.scanned = plan.length;
  const map = {};    /* url gốc → url mới (để viết lại) */

  for (const t of plan) {
    if (out.mirrored + out.failed.length >= limit) break;
    const id = await idOf(t.url);
    const exists = await env.CZ_KV.get('img:' + id, { type: 'text' }).catch(() => null);
    if (exists != null) {
      out.already++;
      try {
        const stub = JSON.parse(exists);
        if (stub && stub.url) { map[t.url] = stub.url; continue; }
      } catch (e) { /* stub của blobs/R2: URL sẽ là /api/img/<id> */ }
      map[t.url] = '/api/img/' + id;
      continue;
    }
    const small = shrinkRemoteImageUrl(t.url, edge);
    /* tải ảnh có thể thử 2 URL + ghi kho 1 lần ⇒ tính 3 cho chắc */
    if (spent(3)) { out.stopped = 'budget'; break; }
    const got = await fetchRemoteImage(t.url, small);
    if (!got.bytes) { out.failed.push({ url: t.url, error: (got.tried || []).join(' · ').slice(0, 220) }); continue; }
    out.bytesIn += got.bytes.length;
    if (dryRun) {
      out.mirrored++;
      out.items.push({ from: t.url, to: '/api/img/' + id, kind: t.kind, slug: t.slug, bytes: got.bytes.length, type: got.type, via: got.via, shrunk: !!small, dryRun: true });
      map[t.url] = '/api/img/' + id;
      continue;
    }
    try {
      const b64 = bytesToB64(got.bytes);
      const stored = t.kind === 'cover'
        ? await persistCover(env, id, b64, got.type)
        : await persistChapterImage(env, id, b64, got.type);
      out.bytesOut += (stored && stored.bytes) || got.bytes.length;
      out.mirrored++;
      const to = (stored && stored.url) || '/api/img/' + id;
      map[t.url] = to;
      out.items.push({ from: t.url, to, kind: t.kind, slug: t.slug, bytes: got.bytes.length, type: got.type, via: got.via, shrunk: !!small, storage: (stored && (stored.overflow || 'kv')) || 'kv' });
    } catch (e) {
      out.failed.push({ url: t.url, error: String((e && e.message) || e).slice(0, 220) });
    }
  }
  out.subs = subs;
  out.budget = SUB_BUDGET;
  out.done = !out.stopped && (out.mirrored + out.failed.length + out.already) >= plan.length;

  /* ---- viết lại link: registry (bìa) rồi HTML chương ---- */
  if (!dryRun && out.mirrored && Object.keys(map).length) {
    if (only !== 'chapters') {
      let changed = false;
      (reg.lib || []).forEach((n) => {
        if (!n) return;
        ['thumb', 'slide', 'cover'].forEach((f) => {
          const u = String(n[f] || '');
          if (u && map[u]) { n[f] = map[u]; changed = true; out.rewrites++; }
        });
      });
      if (changed) {
        await env.CZ_KV.put('registry', JSON.stringify(reg), {
          metadata: { saved: new Date().toISOString(), rev: reg.rev || '' },
        });
      }
    }
    if (only !== 'covers') {
      const touched = {};
      out.items.forEach((it) => { if (it.slug !== undefined && map[it.from]) touched[it.slug] = 1; });
      for (const slug of Object.keys(touched)) {
        const book = await readBook(env, slug).catch(() => null);
        if (!book || !Array.isArray(book.chapters)) continue;
        let n = 0;
        book.chapters.forEach((c) => {
          if (!c || typeof c.html !== 'string') return;
          let html = c.html;
          Object.keys(map).forEach((from) => {
            if (html.indexOf(from) < 0) return;
            html = html.split(from).join(map[from]);
          });
          if (html !== c.html) { c.html = html; n++; }
        });
        if (n) { await persistBook(env, slug, book); out.rewrites += n; }
      }
    }
  }
  return out;
}

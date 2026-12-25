#!/usr/bin/env node
/* HỒI HƯƠNG CHỮ TRUYỆN VỀ CLOUDFLARE KV — bước cuối của cuộc dọn nhà khỏi Supabase.
   (25/12/2026 — user Supabase mất quyền dashboard; login đã sang Firebase 22/12,
   dữ liệu cá nhân đã sang D1 23/12, chỉ còn bảng ssochuz_blobs giữ chữ truyện.)

   CHẠY TRÊN MÁY CHỦ TRANG (không chạy trong CI — cần ADMIN_KEY):

     1) Sơ tán về máy (an toàn, chỉ ĐỌC):
          ADMIN_KEY=... node tools/hoi_huong_sach_ve_kv.mjs
        → tải bản TRỌN (không redact) của mọi bộ về backup-sach/<slug>.json

     2) Đổ về KV (zero-downtime, cần worker ≥ bản có X-Restore: kv):
          ADMIN_KEY=... node tools/hoi_huong_sach_ve_kv.mjs --day-len
        → PUT từng bộ với X-Restore: kv ⇒ worker ghi TRỌN bộ vào KV (bỏ qua
          overflow) và KHÔNG bắn thông báo "chương mới". Stub cũ vẫn đọc được
          qua Supabase cho tới đúng giây bị thế chỗ — không có downtime.

     3) Xong mới gỡ secret SUPABASE_SERVICE_ROLE khỏi worker. GỠ TRƯỚC là mất
        đường đọc stub ⇒ script này không còn gì để sơ tán.

   Script chỉ nói chuyện với Worker của chính mình qua ADMIN_KEY; không đụng
   thẳng Supabase, không cần service role, không ghi gì vào repo (backup-sach/
   nằm trong .gitignore). */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const API = 'https://' + String(process.env.CZ_API || 'chuseoz-cms.kimtong1906.workers.dev').replace(/^https?:\/\//, '').replace(/\/+$/, '');
const KEY = String(process.env.ADMIN_KEY || '').trim();
const DIR = path.resolve(process.cwd(), 'backup-sach');
const DAY_LEN = process.argv.includes('--day-len') || process.argv.includes('--restore');
const ONLY = (() => { const i = process.argv.indexOf('--only'); return i >= 0 ? String(process.argv[i + 1] || '').trim() : ''; })();

if (!KEY) { console.error('Thiếu ADMIN_KEY. Chạy: ADMIN_KEY=... node tools/hoi_huong_sach_ve_kv.mjs [--day-len]'); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, p, body, extra) {
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(API + p, {
        method,
        headers: { 'x-admin-key': KEY, ...(body ? { 'content-type': 'application/json' } : {}), ...(extra || {}) },
        body: body || undefined,
      });
      if (res.status === 429 || res.status >= 500) { last = new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 160)); await sleep(1500 * (i + 1)); continue; }
      return res;
    } catch (e) { last = e; await sleep(1500 * (i + 1)); }
  }
  throw last || new Error('gọi ' + p + ' thất bại');
}

function soChuongCoChu(book) {
  const chs = Array.isArray(book && book.chapters) ? book.chapters : [];
  return chs.filter((c) => c && String(c.html || '').trim().length > 0).length;
}

async function main() {
  console.log((DAY_LEN ? 'ĐỔ VỀ KV' : 'SƠ TÁN VỀ MÁY') + ' — worker: ' + API);

  /* Danh sách slug lấy từ registry bản QUẢN TRỊ (có cả bộ ẩn/riêng tư). */
  const regRes = await call('GET', '/api/registry');
  if (!regRes.ok) { console.error('Không đọc được registry: HTTP ' + regRes.status + ' — ADMIN_KEY đúng chưa?'); process.exit(1); }
  const reg = await regRes.json();
  const lib = Array.isArray(reg.lib) ? reg.lib : [];
  /* registry là trọng tài cho bộ 0 chương: "Sắp ra mắt" chưa đăng chương nào
     thì 0 chương là ĐÚNG THIẾT KẾ (lần chạy 25/12 báo lỗi oan 16 bộ như vậy);
     chỉ đáng sợ khi registry nói CÓ chương mà tải về lại rỗng. */
  const choDoi = new Map(lib.filter((e) => e && e.slug).map((e) => [e.slug, Number(e.chapters) || 0]));
  let slugs = lib.map((e) => e && e.slug).filter(Boolean);
  if (ONLY) slugs = slugs.filter((s) => s === ONLY);
  console.log('Registry có ' + slugs.length + ' bộ.');
  if (!slugs.length) process.exit(1);

  fs.mkdirSync(DIR, { recursive: true });
  const loi = [];
  let stubConLai = 0;

  for (const [i, slug] of slugs.entries()) {
    const tag = '[' + (i + 1) + '/' + slugs.length + '] ' + slug;
    try {
      if (!DAY_LEN) {
        /* ---- SƠ TÁN: GET bản trọn (admin đi thẳng KV + overflow) ---- */
        const res = await call('GET', '/api/book/' + encodeURIComponent(slug));
        if (!res.ok) throw new Error('GET HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200));
        const book = await res.json();
        const n = soChuongCoChu(book);
        const tong = Array.isArray(book.chapters) ? book.chapters.length : 0;
        if (!tong && (choDoi.get(slug) || 0) > 0) throw new Error('registry nói có ' + choDoi.get(slug) + ' chương mà tải về RỖNG — kiểm tra tay trước khi tin bản sơ tán');
        fs.writeFileSync(path.join(DIR, slug + '.json'), JSON.stringify(book));
        console.log(tag + ' ✓ ' + (tong ? tong + ' chương (' + n + ' có chữ)' : '0 chương — Sắp ra mắt, đúng thiết kế'));
      } else {
        /* ---- ĐỔ VỀ KV: PUT với X-Restore: kv, rồi kiểm lại ---- */
        const file = path.join(DIR, slug + '.json');
        if (!fs.existsSync(file)) throw new Error('chưa có bản sơ tán backup-sach/' + slug + '.json — chạy bước 1 trước');
        const body = fs.readFileSync(file, 'utf8');
        const goc = JSON.parse(body);
        const res = await call('PUT', '/api/book/' + encodeURIComponent(slug), body, { 'x-restore': 'kv' });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || !out.ok) throw new Error('PUT HTTP ' + res.status + ': ' + JSON.stringify(out).slice(0, 200));
        /* worker báo overflow='' nghĩa là bản trọn đã nằm trong KV */
        if (out.overflow) { stubConLai++; throw new Error('worker vẫn đẩy ra overflow (' + out.overflow + ') — worker chưa chạy bản có X-Restore: kv?'); }
        /* đọc lại bằng quyền admin để chắc không rơi chữ */
        const back = await call('GET', '/api/book/' + encodeURIComponent(slug));
        const book2 = await back.json();
        if (soChuongCoChu(book2) < soChuongCoChu(goc)) throw new Error('đọc lại thấy ÍT chương có chữ hơn bản sơ tán (' + soChuongCoChu(book2) + ' < ' + soChuongCoChu(goc) + ')');
        console.log(tag + ' ✓ về KV, ' + out.chapters + ' chương, ' + out.bytes + ' byte');
      }
    } catch (e) {
      loi.push(slug + ': ' + (e && e.message || e));
      console.error(tag + ' ✗ ' + (e && e.message || e));
    }
    await sleep(250);
  }

  console.log('\n===== TỔNG KẾT =====');
  console.log((slugs.length - loi.length) + '/' + slugs.length + ' bộ ' + (DAY_LEN ? 'đã về KV trọn vẹn' : 'đã sơ tán về ' + DIR));
  if (loi.length) {
    console.error('\nLỖI (' + loi.length + ' bộ):'); loi.forEach((l) => console.error('  · ' + l));
    if (DAY_LEN && stubConLai) console.error('\n⚠ Worker có vẻ CHƯA chạy bản hỗ trợ X-Restore: kv — merge + deploy bản vá trước rồi chạy lại.');
    console.error('\n⚠ CHƯA gỡ secret SUPABASE_SERVICE_ROLE chừng nào danh sách lỗi chưa về 0.');
    process.exit(1);
  }
  if (DAY_LEN) console.log('\nToàn bộ chữ đã nằm trong KV. Giờ mới được gỡ secret SUPABASE_SERVICE_ROLE khỏi worker, rồi mở /api/health kiểm tra lại.');
  else console.log('\nBản sơ tán đầy đủ. Bước kế: node tools/hoi_huong_sach_ve_kv.mjs --day-len (sau khi worker có bản vá X-Restore: kv).');
}

main().catch((e) => { console.error('Hỏng: ' + (e && e.message || e)); process.exit(1); });

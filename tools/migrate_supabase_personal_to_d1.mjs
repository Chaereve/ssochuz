#!/usr/bin/env node
/* Additive, repeatable Supabase → Cloudflare D1 personal-data backfill.
 * Default is read-only. Never deletes/updates the source or prints PII. */
import process from 'node:process';
import { coalesceRows, needsCopy, upsertStatements } from './lib/d1_personal_migration.mjs';
import { followRecord, progressRecord } from './lib/firebase_migration.mjs';

const apply = process.argv.includes('--apply');
const env = process.env;
const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE', 'CLOUDFLARE_D1_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_D1_DATABASE_ID'];
const missing = required.filter((key) => !String(env[key] || '').trim());
if (missing.length) throw new Error('Thiếu biến môi trường: ' + missing.join(', '));
const supabaseUrl = String(env.SUPABASE_URL).replace(/\/+$/, '');
const cfApi = 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)
  + '/d1/database/' + encodeURIComponent(env.CLOUDFLARE_D1_DATABASE_ID) + '/query';

async function supabase(path) {
  const response = await fetch(supabaseUrl + path, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE, authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE, accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Supabase trả HTTP ' + response.status + ' khi đọc dữ liệu nguồn.');
  return response.json();
}
async function readRows(table, uid, select) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const query = new URLSearchParams({ select, user_id: 'eq.' + uid, limit: '500', offset: String(offset) });
    const batch = await supabase('/rest/v1/' + table + '?' + query.toString());
    rows.push(...batch);
    if (batch.length < 500) return rows;
  }
}
async function d1(sql, params = []) {
  const response = await fetch(cfApi, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.CLOUDFLARE_D1_API_TOKEN, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sql, params }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) {
    const first = Array.isArray(result.errors) && result.errors[0];
    if (response.status === 403 || Number(first && first.code) === 7403) {
      throw new Error('Cloudflare D1 từ chối quyền (HTTP ' + response.status + (first && first.code ? ', code ' + first.code : '')
        + '). Kiểm tra CLOUDFLARE_D1_API_TOKEN có quyền Account D1 Read cho dry-run và Account D1 Edit cho apply; xác nhận CLOUDFLARE_ACCOUNT_ID thuộc đúng account của database ID. Không gửi token qua chat.');
    }
    throw new Error('Cloudflare D1 trả HTTP ' + response.status + (first && first.code ? ' (code ' + first.code + ')' : '') + '.');
  }
  const payload = result.result;
  const statement = Array.isArray(payload) ? payload[0] : payload;
  if (!statement || statement.success === false) throw new Error('D1 từ chối truy vấn hoặc migration schema chưa được áp dụng.');
  return statement.results || [];
}
async function allRows(table, fields) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const batch = await d1('SELECT ' + fields + ' FROM ' + table + ' LIMIT 500 OFFSET ?', [offset]);
    rows.push(...batch);
    if (batch.length < 500) return rows;
    if (rows.length > 100000) throw new Error('D1 có hơn 100000 hàng; dừng để tránh quét ngoài dự kiến.');
  }
}
function reportKind(source, target, kind) {
  const key = (row) => String(row.uid || row.user_id) + '\u0000' + String(row.storyId || row.story_id);
  const targetMap = new Map(target.map((row) => [key(row), row]));
  let copy = 0, unchanged = 0;
  for (const row of source) {
    if (needsCopy(row, targetMap.get(key(row)), kind)) copy++; else unchanged++;
  }
  return { source: source.length, toCopy: copy, alreadyCurrentOrNewer: unchanged };
}

const users = [];
for (let page = 1; ; page++) {
  const result = await supabase('/auth/v1/admin/users?page=' + page + '&per_page=500');
  const batch = Array.isArray(result.users) ? result.users : [];
  users.push(...batch);
  if (batch.length < 500) break;
  if (users.length > 10000) throw new Error('Có hơn 10000 người dùng; dừng để review phân trang.');
}
const sourceFollowsRaw = [], sourceProgressRaw = [];
for (const user of users) {
  const uid = String(user && user.id || '');
  if (!uid || uid.length > 128) continue;
  const [follows, progress] = await Promise.all([
    readRows('story_follows', uid, 'user_id,story_id,last_seen_chapter_index,created_at,last_seen_at'),
    readRows('reading_progress', uid, 'user_id,story_id,chapter_id,chapter_index,scroll_percent,completed_at,updated_at'),
  ]);
  sourceFollowsRaw.push(...follows);
  sourceProgressRaw.push(...progress);
}
const follows = coalesceRows(sourceFollowsRaw, 'follows');
const progress = coalesceRows(sourceProgressRaw, 'progress');
const invalid = sourceFollowsRaw.filter((row) => !row.user_id || String(row.user_id).length > 128 || !followRecord(row)).length
  + sourceProgressRaw.filter((row) => !row.user_id || String(row.user_id).length > 128 || !progressRecord(row)).length;
if (invalid) throw new Error('Có ' + invalid + ' hàng không hợp lệ hoặc thiếu UID/story; dừng trước mọi ghi.');

// SELECTs also act as a read-only schema/credentials preflight.
const [existingFollows, existingProgress] = await Promise.all([
  allRows('user_story_follows', 'user_id, story_id, last_seen_chapter_index, created_at, last_seen_at, deleted_at'),
  allRows('user_reading_progress', 'user_id, story_id, chapter_id, chapter_index, scroll_percent, completed_at, updated_at, deleted_at'),
]);
const followSummary = reportKind(follows, existingFollows, 'follows');
const progressSummary = reportKind(progress, existingProgress, 'progress');
const summary = { mode: apply ? 'APPLY' : 'DRY RUN', sourceUsers: users.length,
  follows: followSummary, progress: progressSummary, invalidRows: 0,
  note: 'Chỉ thêm/cập nhật hàng mới hơn; không xóa hoặc sửa Supabase. UID nguồn được giữ nguyên.' };
console.log(JSON.stringify(summary, null, 2));
if (!apply) {
  console.log('Dry-run chỉ đọc; không ghi D1 hoặc Supabase.');
  process.exit(0);
}
const currentFollows = new Map(existingFollows.map((row) => [String(row.user_id) + '\u0000' + String(row.story_id), row]));
const currentProgress = new Map(existingProgress.map((row) => [String(row.user_id) + '\u0000' + String(row.story_id), row]));
const followWrites = follows.filter((row) => needsCopy(row, currentFollows.get(row.uid + '\u0000' + row.storyId), 'follows'));
const progressWrites = progress.filter((row) => needsCopy(row, currentProgress.get(row.uid + '\u0000' + row.storyId), 'progress'));
for (const statement of [...upsertStatements(followWrites, 'follows'), ...upsertStatements(progressWrites, 'progress')]) {
  await d1(statement.sql, statement.params);
}
const finalFollows = await allRows('user_story_follows', 'user_id, story_id, last_seen_chapter_index, created_at, last_seen_at, deleted_at');
const finalProgress = await allRows('user_reading_progress', 'user_id, story_id, chapter_id, chapter_index, scroll_percent, completed_at, updated_at, deleted_at');
const verifyFollows = reportKind(follows, finalFollows, 'follows');
const verifyProgress = reportKind(progress, finalProgress, 'progress');
if (verifyFollows.toCopy || verifyProgress.toCopy) {
  throw new Error('D1 ghi xong nhưng đối chiếu còn hàng cần cập nhật; giữ nguyên nguồn và chạy lại sau khi xem lỗi.');
}
console.log(JSON.stringify({ result: 'VERIFIED', followsWritten: followWrites.length, progressWritten: progressWrites.length,
  followsVerified: follows.length, progressVerified: progress.length }, null, 2));

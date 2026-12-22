#!/usr/bin/env node
/* Owner-run, additive migration. Defaults to dry-run; use --apply only after reviewing the report.
   Credentials are read from environment/files and are never printed or written to the repo. */
import fs from 'node:fs';
import process from 'node:process';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { authImportRecord, followRecord, newerTimestamp, progressRecord } from './lib/firebase_migration.mjs';

if (process.argv.includes('--help')) {
  console.log('Chạy dry-run: npm run migrate:supabase-firebase');
  console.log('Áp dụng sau khi dry-run sạch: npm run migrate:supabase-firebase -- --apply');
  console.log('Cần SUPABASE_URL, SUPABASE_SERVICE_ROLE, FIREBASE_PROJECT_ID, Google ADC hoặc GOOGLE_APPLICATION_CREDENTIALS.');
  console.log('Thêm --redact để ẩn email/UID trong ví dụ của báo cáo (dùng cho GitHub Actions).');
  console.log('Để mở khóa đổi provider cần thêm WORKER_API_URL và WORKER_ADMIN_KEY. Không gửi bí mật qua chat.');
  process.exit(0);
}
const apply = process.argv.includes('--apply');
const redact = process.argv.includes('--redact');
const env = process.env;
const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE', 'FIREBASE_PROJECT_ID'];
const missingEnv = required.filter((key) => !String(env[key] || '').trim());
if (missingEnv.length) {
  console.error('Thiếu biến môi trường: ' + missingEnv.join(', '));
  process.exit(2);
}
const supabaseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
const projectId = env.FIREBASE_PROJECT_ID.trim();
const credentialPath = env.GOOGLE_APPLICATION_CREDENTIALS;
let credential;
if (credentialPath) {
  if (!fs.existsSync(credentialPath)) throw new Error('Không tìm thấy tệp GOOGLE_APPLICATION_CREDENTIALS.');
  const serviceAccount = JSON.parse(fs.readFileSync(credentialPath, 'utf8'));
  if (serviceAccount.project_id !== projectId || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error('Service account phải thuộc đúng FIREBASE_PROJECT_ID và có client_email/private_key.');
  }
  credential = cert(serviceAccount);
} else {
  credential = applicationDefault(); // gcloud ADC; credentials stay outside this repository.
}
const app = getApps()[0] || initializeApp({ credential, projectId });
const auth = getAuth(app), db = getFirestore(app);
const PAGE = 1000;
function writeActionSummary(title, value) {
  if (redact && env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `## ${title}\n\n\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\`\n\n`, { mode: 0o600 });
  }
}

async function supabase(path) {
  const response = await fetch(supabaseUrl + path, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE, authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE, accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Supabase trả HTTP ' + response.status + ' khi đọc ' + path.split('?')[0]);
  return response.json();
}
async function listSupabaseUsers() {
  const users = [];
  for (let page = 1; ; page++) {
    const result = await supabase('/auth/v1/admin/users?page=' + page + '&per_page=' + PAGE);
    const rows = Array.isArray(result.users) ? result.users : [];
    users.push(...rows);
    if (rows.length < PAGE) return users;
  }
}
async function readRows(table, uid, select) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE) {
    const query = new URLSearchParams({ select, user_id: 'eq.' + uid, limit: String(PAGE), offset: String(offset) });
    const batch = await supabase('/rest/v1/' + table + '?' + query.toString());
    rows.push(...batch);
    if (batch.length < PAGE) return rows;
  }
}
function identityDiagnostics(users) {
  const providerCounts = {};
  let usersWithIdentityArray = 0, googleIdentityObjects = 0, appMetadataGoogle = 0, googleSubjectsInMetadata = 0;
  for (const user of users) {
    const identities = Array.isArray(user.identities) ? user.identities : [];
    if (identities.length) usersWithIdentityArray++;
    for (const identity of identities) {
      const provider = String(identity && identity.provider || 'unknown').toLowerCase();
      providerCounts[provider] = (providerCounts[provider] || 0) + 1;
      if (provider === 'google') googleIdentityObjects++;
    }
    const app = user.app_metadata || {}, md = user.user_metadata || {};
    const providers = Array.isArray(app.providers) ? app.providers.map((p) => String(p).toLowerCase()) : [];
    if (String(app.provider || '').toLowerCase() === 'google' || providers.includes('google')) {
      appMetadataGoogle++;
      if (md.sub || md.provider_id) googleSubjectsInMetadata++;
    }
  }
  return { usersWithIdentityArray, providerCounts, googleIdentityObjects, appMetadataGoogle, googleSubjectsInMetadata };
}
function reportIdentityIssues(users) {
  const records = [], unsupported = [], duplicates = [];
  const emails = new Map();
  for (const user of users) {
    const email = String(user.email || user.user_metadata && user.user_metadata.email || '').trim().toLowerCase();
    const prior = email && emails.get(email);
    if (prior && prior !== String(user.id)) duplicates.push({ email, uids: [prior, String(user.id)] });
    else if (email) emails.set(email, String(user.id));
    const record = authImportRecord(user);
    if (!record) { unsupported.push({ uid: user.id, email }); continue; }
    records.push(record);
  }
  return { records, unsupported, duplicates };
}
async function authPreflight(records) {
  const conflicts = [], toImport = [];
  for (const record of records) {
    let existing;
    try { existing = await auth.getUser(record.uid); }
    catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
    if (!existing) {
      try { existing = await auth.getUserByEmail(record.email); }
      catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
    }
    if (existing) {
      const google = (existing.providerData || []).find((provider) => provider.providerId === 'google.com');
      const expectedGoogle = record.providerData[0];
      if (existing.uid !== record.uid || !google || google.uid !== expectedGoogle.uid
          || String(existing.email || '').toLowerCase() !== record.email) {
        conflicts.push({ oldUid: record.uid, email: record.email, existingUid: existing.uid,
          reason: 'Firebase có tài khoản cùng UID/email nhưng danh tính Google khác hoặc chưa liên kết' });
      }
    } else {
      toImport.push(record);
    }
  }
  return { conflicts, toImport };
}
async function importAuthUsers(records) {
  let imported = 0;
  for (let start = 0; start < records.length; start += 1000) {
    const batch = records.slice(start, start + 1000).map(({ _source, ...record }) => record);
    const result = await auth.importUsers(batch);
    imported += result.successCount;
    if (result.failureCount) {
      const errors = (result.errors || []).slice(0, 20).map((entry) => redact
        ? { index: start + entry.index, code: entry.error && entry.error.code || 'unknown' }
        : { index: start + entry.index, uid: records[start + entry.index]?._source?.uid || '',
          code: entry.error && entry.error.code || 'unknown', message: entry.error && entry.error.message || 'Import thất bại' });
      throw new Error('Firebase Auth import lỗi ' + result.failureCount + ' tài khoản. Đã thêm ' + imported
        + ' tài khoản; chạy lại sau khi xử lý lỗi (an toàn, không ghi đè)' + (redact ? ' — chi tiết cá nhân được ẩn.' : ' — ' + JSON.stringify(errors)));
    }
  }
  return imported;
}
function toDate(value) { const n = Date.parse(value || ''); return Number.isFinite(n) ? Timestamp.fromMillis(n) : null; }
async function putIfNewer(uid, kind, row) {
  const ref = db.collection('users').doc(uid).collection(kind).doc(row.storyId);
  const snapshot = await ref.get();
  const existing = snapshot.exists ? snapshot.data() : null;
  if (!newerTimestamp(row, existing, kind)) return false;
  const value = { ...row };
  if (kind === 'follows') {
    value.createdAt = toDate(row.createdAt) || Timestamp.fromMillis(0);
    value.lastSeenAt = toDate(row.lastSeenAt) || Timestamp.fromMillis(0);
  } else {
    value.updatedAt = toDate(row.updatedAt) || Timestamp.fromMillis(0);
    value.completedAt = toDate(row.completedAt);
  }
  await ref.set(value, { merge: true });
  return true;
}

const users = await listSupabaseUsers();
const { records, unsupported, duplicates } = reportIdentityIssues(users);
const authState = await authPreflight(records);
const { conflicts } = authState;
const plans = [], invalidRows = [];
let sourceFollows = 0, sourceProgress = 0;
for (const record of records) {
  const uid = record._source.uid;
  const [followRows, progressRows] = await Promise.all([
    readRows('story_follows', uid, 'user_id,story_id,last_seen_chapter_index,created_at,last_seen_at'),
    readRows('reading_progress', uid, 'user_id,story_id,chapter_id,chapter_index,scroll_percent,completed_at,updated_at'),
  ]);
  sourceFollows += followRows.length; sourceProgress += progressRows.length;
  const follows = new Map(), progress = new Map();
  for (const source of followRows) {
    const row = followRecord(source);
    if (!row) { invalidRows.push({ uid, kind:'follow', storyId:String(source.story_id || '') }); continue; }
    if (newerTimestamp(row, follows.get(row.storyId), 'follows')) follows.set(row.storyId, row);
  }
  for (const source of progressRows) {
    const row = progressRecord(source);
    if (!row) { invalidRows.push({ uid, kind:'progress', storyId:String(source.story_id || '') }); continue; }
    if (newerTimestamp(row, progress.get(row.storyId), 'progress')) progress.set(row.storyId, row);
  }
  plans.push({ uid, follows:[...follows.values()], progress:[...progress.values()] });
}
const plannedFollows = plans.reduce((n, p) => n + p.follows.length, 0);
const plannedProgress = plans.reduce((n, p) => n + p.progress.length, 0);
let firestoreReadAccess = { checked: false, ok: false, code: 'no-eligible-users' };
if (records.length) {
  try {
    await db.collection('users').doc(records[0]._source.uid).collection('follows').limit(1).get();
    firestoreReadAccess = { checked: true, ok: true };
  } catch (error) {
    firestoreReadAccess = { checked: true, ok: false, code: String(error && error.code || 'unknown').slice(0, 48) };
  }
}
const preview = {
  mode: apply ? 'APPLY' : 'DRY RUN', projectId,
  supabaseUsers: users.length,
  googleAccountsReady: records.length,
  identityDiagnostics: identityDiagnostics(users),
  firebaseUsersToCreate: authState.toImport.length,
  firebaseUsersAlreadyImported: records.length - authState.toImport.length - conflicts.length,
  cannotAutoLink: unsupported.length,
  duplicateEmails: duplicates.length,
  firebaseConflicts: conflicts.length,
  sourceFollows, followsToCopy:plannedFollows, sourceProgress, progressToCopy:plannedProgress,
  invalidPersonalRows:invalidRows.length,
  firestoreReadAccess,
  examples: redact ? { cannotAutoLink: [], duplicateEmails: [], firebaseConflicts: [], invalidRows: [] }
    : { cannotAutoLink: unsupported.slice(0, 8), duplicateEmails: duplicates.slice(0, 8), firebaseConflicts: conflicts.slice(0, 8), invalidRows:invalidRows.slice(0, 8) },
  note: 'Firebase Auth UID sẽ được nhập bằng đúng Supabase UID; không xóa hoặc sửa dữ liệu Supabase.',
};
console.log(JSON.stringify(preview, null, 2));
writeActionSummary(apply ? 'Apply preflight report' : 'Dry-run report', preview);
if (!apply) {
  console.log('Chưa ghi gì. Nếu report không có vấn đề, chạy lại với --apply.');
  process.exit(0);
}
if (unsupported.length || duplicates.length || conflicts.length || invalidRows.length) {
  throw new Error('Dừng an toàn: xử lý hết danh tính thiếu/trùng/xung đột và dòng dữ liệu lỗi trước; chưa chuyển Firestore personal data.');
}
if (!records.length) throw new Error('Không có tài khoản Google nào đủ điều kiện để nhập.');
if (!firestoreReadAccess.ok) {
  throw new Error('Dừng trước khi nhập thêm Firebase Auth: service account chưa đọc được Firestore. Cấp Cloud Datastore User cho đúng service account rồi chạy dry-run lại.');
}

console.log('Đang nhập Firebase Auth…');
const importedUsers = await importAuthUsers(authState.toImport);
let followsWritten = 0, progressWritten = 0, followsKept = 0, progressKept = 0;
for (const plan of plans) {
  for (const row of plan.follows) {
    if (await putIfNewer(plan.uid, 'follows', row)) followsWritten++; else followsKept++;
  }
  for (const row of plan.progress) {
    if (await putIfNewer(plan.uid, 'progress', row)) progressWritten++; else progressKept++;
  }
}
const workerUrl = String(env.WORKER_API_URL || '').replace(/\/+$/, '');
const workerKey = String(env.WORKER_ADMIN_KEY || '');
if (!!workerUrl !== !!workerKey) throw new Error('WORKER_API_URL và WORKER_ADMIN_KEY phải được đặt cùng nhau để mở khóa xác nhận di trú.');
if (workerUrl && workerKey) {
  const response = await fetch(workerUrl + '/api/admin/uid-bulk-complete', {
    method:'POST', headers:{ 'content-type':'application/json', 'x-admin-key':workerKey },
    body:JSON.stringify({ projectId, users:records.length, follows:followsWritten+followsKept,
      progress:progressWritten+progressKept, authImported:true }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error('Dữ liệu Firebase đã chép nhưng Worker chưa ghi nhận cờ hoàn tất; KHÔNG đổi provider. Worker báo: ' + (result.error || response.status));
}
const outcome = {
  ok: true, importedUsers, followsWritten, progressWritten, followsKept, progressKept,
  workerMarkedComplete:!!(workerUrl && workerKey),
  source: 'Supabase remains intact; Firebase Auth UIDs are preserved as existing Supabase UIDs.',
};
console.log(JSON.stringify(outcome, null, 2));
writeActionSummary('Apply result', outcome);

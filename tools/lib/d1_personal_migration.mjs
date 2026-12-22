import { followRecord, progressRecord } from './firebase_migration.mjs';

export function coalesceRows(rows, kind) {
  const out = new Map();
  for (const source of rows || []) {
    const row = kind === 'follows' ? followRecord(source) : progressRecord(source);
    if (!row) continue;
    const uid = String(source.user_id || source.userId || '');
    if (!uid || uid.length > 128) continue;
    const key = uid + '\u0000' + row.storyId;
    const old = out.get(key);
    const stampKey = kind === 'follows' ? 'lastSeenAt' : 'updatedAt';
    if (!old || (Date.parse(row[stampKey]) || 0) > (Date.parse(old[stampKey]) || 0)) out.set(key, { uid, ...row });
  }
  return [...out.values()];
}

export function needsCopy(source, target, kind) {
  if (!target) return true;
  const when = (row) => kind === 'follows' ? row.last_seen_at || row.lastSeenAt : row.updated_at || row.updatedAt;
  const sourceAt = Date.parse(when(source) || '') || 0;
  const targetAt = Math.max(Date.parse(when(target) || '') || 0, Date.parse(target.deleted_at || '') || 0);
  return sourceAt > targetAt;
}

export function upsertStatements(rows, kind, chunkSize = 12) {
  const columns = kind === 'follows'
    ? ['user_id', 'story_id', 'last_seen_chapter_index', 'created_at', 'last_seen_at']
    : ['user_id', 'story_id', 'chapter_id', 'chapter_index', 'scroll_percent', 'completed_at', 'updated_at'];
  const table = kind === 'follows' ? 'user_story_follows' : 'user_reading_progress';
  const tuples = [];
  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const placeholders = chunk.map(() => '(' + columns.map(() => '?').join(',') + ',NULL)').join(',');
    const values = [];
    for (const row of chunk) {
      if (kind === 'follows') values.push(row.uid, row.storyId, row.lastSeenChapterIndex, row.createdAt, row.lastSeenAt);
      else values.push(row.uid, row.storyId, row.chapterId, row.chapterIndex, row.scrollPercent, row.completedAt, row.updatedAt);
    }
    const fullColumns = columns.concat('deleted_at').join(', ');
    const sql = kind === 'follows'
      ? `INSERT INTO ${table} (${fullColumns}) VALUES ${placeholders} ON CONFLICT (user_id, story_id) DO UPDATE SET
          last_seen_chapter_index = CASE WHEN excluded.last_seen_at >= MAX(${table}.last_seen_at, COALESCE(${table}.deleted_at, '')) THEN excluded.last_seen_chapter_index ELSE ${table}.last_seen_chapter_index END,
          created_at = MIN(${table}.created_at, excluded.created_at),
          last_seen_at = MAX(${table}.last_seen_at, excluded.last_seen_at),
          deleted_at = CASE WHEN excluded.last_seen_at > COALESCE(${table}.deleted_at, '') THEN NULL ELSE ${table}.deleted_at END`
      : `INSERT INTO ${table} (${fullColumns}) VALUES ${placeholders} ON CONFLICT (user_id, story_id) DO UPDATE SET
          chapter_id = excluded.chapter_id, chapter_index = excluded.chapter_index,
          scroll_percent = excluded.scroll_percent, completed_at = excluded.completed_at,
          updated_at = excluded.updated_at, deleted_at = NULL
        WHERE excluded.updated_at > MAX(${table}.updated_at, COALESCE(${table}.deleted_at, ''))`;
    tuples.push({ sql, params: values });
  }
  return tuples;
}

import assert from 'node:assert/strict';
import { coalesceRows, needsCopy, upsertStatements } from '../tools/lib/d1_personal_migration.mjs';

const follow1 = { user_id: 'uid-a', story_id: 'story-a', last_seen_chapter_index: 1,
  created_at: '2026-10-01T00:00:00.000Z', last_seen_at: '2026-10-02T00:00:00.000Z' };
const follow2 = { ...follow1, last_seen_chapter_index: 3, last_seen_at: '2026-10-03T00:00:00.000Z' };
const follows = coalesceRows([follow1, follow2], 'follows');
assert.equal(follows.length, 1);
assert.equal(follows[0].lastSeenChapterIndex, 3, 'dedupe keeps the most recently seen follow');
assert.equal(follows[0].uid, 'uid-a');
const prog = { uid: 'uid-a', user_id: 'uid-a', storyId: 'story-a', story_id: 'story-a', chapterId: 'ch-4', chapter_id: 'ch-4', chapterIndex: 4, chapter_index: 4,
  scroll_percent: 55, completed_at: null, updated_at: '2026-10-04T00:00:00.000Z' };
assert.equal(coalesceRows([prog], 'progress')[0].chapterIndex, 4);
assert.equal(needsCopy(follow2, { ...follow2, deleted_at: '2026-10-04T00:00:00.000Z' }, 'follows'), false,
  'old source data cannot revive a newer follow tombstone');
assert.equal(needsCopy({ ...prog, updated_at: '2026-10-05T00:00:00.000Z' }, { ...prog, updated_at: '2026-10-04T00:00:00.000Z' }, 'progress'), true);
assert.equal(needsCopy(prog, { ...prog, updated_at: '2026-10-05T00:00:00.000Z' }, 'progress'), false,
  'newer D1 progress is never overwritten');
const followSql = upsertStatements(follows, 'follows');
assert.equal(followSql.length, 1);
assert.match(followSql[0].sql, /ON CONFLICT \(user_id, story_id\)/);
assert.match(followSql[0].sql, /deleted_at/);
assert.deepEqual(followSql[0].params.slice(0, 2), ['uid-a', 'story-a']);
const chunks = upsertStatements(Array.from({ length: 101 }, (_, i) => ({ ...follows[0], uid: 'u' + i })), 'follows');
assert.equal(chunks.length, 9, 'large backfill statements stay within conservative bind parameter limits');
assert.ok(chunks.every((statement) => statement.params.length <= 96));
const progressSql = upsertStatements([prog], 'progress')[0];
assert.match(progressSql.sql, /WHERE excluded\.updated_at > MAX/);
assert.deepEqual(progressSql.params.slice(0, 2), ['uid-a', 'story-a']);
console.log('D1 personal migration: dedupe, timestamp guard, tombstone safety and bounded batches OK.');

import assert from 'node:assert/strict';
import { authImportRecord, followRecord, newerTimestamp, progressRecord } from '../tools/lib/firebase_migration.mjs';
const source = {
  id: 'supabase-uid-preserved', email: 'reader@example.com', email_confirmed_at: '2026-01-01T00:00:00Z',
  user_metadata: { full_name: 'Reader', avatar_url: 'https://img.test/a.jpg' },
  identities: [{ provider: 'google', identity_data: { sub: 'google-sub-42', email: 'reader@example.com' } }],
};
const imported = authImportRecord(source);
assert.equal(imported.uid, source.id, 'Firebase custom UID must preserve existing Worker/comments/membership ownership');
assert.equal(imported.email, 'reader@example.com');
assert.equal(imported.providerData[0].uid, 'google-sub-42');
assert.equal(imported.providerData[0].providerId, 'google.com');
assert.equal(authImportRecord({ ...source, identities: [] }), null, 'do not fabricate missing provider identity');
const metadataOnly = authImportRecord({ ...source, identities: [], app_metadata: { provider: 'google', providers: ['google'] }, user_metadata: { ...source.user_metadata, sub: 'google-sub-from-metadata' } });
assert.equal(metadataOnly.providerData[0].uid, 'google-sub-from-metadata', 'use Google metadata subject only when app metadata confirms Google provider');
assert.equal(authImportRecord({ ...source, identities: [], app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: { ...source.user_metadata, sub: 'not-google' } }), null,
  'never treat email provider metadata as a Google identity');
const follow = followRecord({ story_id: 'story-1', last_seen_chapter_index: 17, created_at: '2026-01-01T00:00:00Z', last_seen_at: '2026-02-01T00:00:00Z' });
assert.equal(follow.storyId, 'story-1'); assert.equal(follow.lastSeenChapterIndex, 17);
const progress = progressRecord({ story_id: 'story-1', chapter_id: 'ch-4', chapter_index: 4, scroll_percent: 51, updated_at: '2026-02-01T00:00:00Z' });
assert.equal(progress.chapterId, 'ch-4'); assert.equal(progress.scrollPercent, 51);
assert.equal(newerTimestamp({ updatedAt: '2026-02-01T00:00:00Z' }, { updatedAt: { toMillis: () => Date.parse('2026-01-01T00:00:00Z') } }, 'progress'), true);
assert.equal(newerTimestamp({ updatedAt: '2026-01-01T00:00:00Z' }, { updatedAt: { toMillis: () => Date.parse('2026-02-01T00:00:00Z') } }, 'progress'), false);
console.log('Owner-run migration helpers: preserve Supabase UID/Google identity; normalize rows; never overwrite newer Firestore data.');

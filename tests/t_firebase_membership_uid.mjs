import assert from 'node:assert/strict';
import { membershipUid } from '../worker/cms.js';

const doc = {
  map: {
    'supabase-old-a': { uid: 'firebase-a' },
    'supabase-old-b': { uid: 'firebase-b' },
  },
};
const env = { CZ_KV: { get: async (key, opts) => key === 'uidmap' && opts.type === 'json' ? doc : null } };
assert.equal(await membershipUid(env, 'firebase-a'), 'supabase-old-a', 'Firebase user should resolve to the legacy membership UID');
assert.equal(await membershipUid(env, 'supabase-old-b'), 'supabase-old-b', 'unmapped user keeps own UID');
assert.equal(await membershipUid({}, 'firebase-a'), 'firebase-a', 'without KV, do not guess an alias');
const ambiguous = { CZ_KV: { get: async () => ({ map: { old1: { uid: 'same' }, old2: { uid: 'same' } } }) } };
assert.equal(await membershipUid(ambiguous, 'same'), 'same', 'ambiguous aliases must not grant another account membership');
console.log('Firebase membership UID alias: mapped safely, unmapped and ambiguous IDs fail closed.');

import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(root, 'worker/cms.js')).href)).default;
const store = new Map();
const kv = { get: async (key, opts) => opts?.type === 'json' ? store.get(key) || null : null,
  put: async (key, value) => store.set(key, JSON.parse(value)) };
const env = { ADMIN_KEY:'owner-secret', FIREBASE_PROJECT_ID:'ssochuz-userdata', CZ_KV:kv };
async function call(key, payload) {
  const response = await worker.fetch(new Request('https://worker.test/api/admin/uid-bulk-complete', {
    method:'POST', headers:{ 'content-type':'application/json', 'x-admin-key':key }, body:JSON.stringify(payload),
  }), env, { waitUntil(){} });
  return { status:response.status, body:await response.json() };
}
assert.equal((await call('wrong', { projectId:'ssochuz-userdata', users:2, authImported:true })).status,401);
assert.equal((await call('owner-secret', { projectId:'other', users:2, authImported:true })).status,409);
const result = await call('owner-secret', { projectId:'ssochuz-userdata', users:2, follows:4, progress:3, authImported:true });
assert.equal(result.status,200); assert.equal(result.body.ok,true);
const progress = store.get('sbmirror');
assert.equal(progress.bulkFirebaseComplete,true);
assert.equal(progress.personalFinished,true);
assert.equal(progress.spacesFinished,true);
console.log('Bulk Firebase migration marker: admin-only, Firebase-project-bound, and unlocks provider checks only after migration confirmation.');

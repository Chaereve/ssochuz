import fs from 'node:fs';
import assert from 'node:assert/strict';

const workflow = fs.readFileSync('.github/workflows/firebase-migration-dry-run.yml', 'utf8');
assert.match(workflow, /workflow_dispatch:/, 'dry-run workflow must be manually triggered');
assert.match(workflow, /contents: read/, 'workflow must have read-only repository permissions');
assert.match(workflow, /MIGRATION_SUPABASE_SERVICE_ROLE/);
assert.match(workflow, /MIGRATION_FIREBASE_ADMIN_JSON/);
assert.match(workflow, /npm run migrate:supabase-firebase -- --redact/);
assert.doesNotMatch(workflow, /^\s+run:.*--apply/m, 'dry-run workflow must never apply changes');
assert.match(workflow, /RUNNER_TEMP\/firebase-admin\.json/, 'temporary file must use the runner-provided temp path');
assert.doesNotMatch(workflow, /\$\{\{\s*runner\.temp\s*\}\}/, 'runner context is not available in job-level env');
assert.match(workflow, /rm -f .*firebase-admin\.json/, 'temporary credential file must be removed');

const script = fs.readFileSync('tools/migrate_supabase_to_firebase.mjs', 'utf8');
assert.match(script, /const redact = process\.argv\.includes\('--redact'\)/);
assert.match(script, /examples: redact \?/);
console.log('Firebase migration dry-run workflow: manual only, redacted, no apply, temporary credential cleanup.');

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

const applyWorkflow = fs.readFileSync('.github/workflows/firebase-migration-apply.yml', 'utf8');
assert.match(applyWorkflow, /workflow_dispatch:/, 'apply must be manually triggered');
assert.match(applyWorkflow, /APPLY FIREBASE USER DATA/, 'apply requires an explicit confirmation phrase');
assert.match(applyWorkflow, /npm run migrate:supabase-firebase -- --apply --redact/);
assert.match(applyWorkflow, /MIGRATION_SUPABASE_SERVICE_ROLE/);
assert.match(applyWorkflow, /MIGRATION_FIREBASE_ADMIN_JSON/);
assert.match(applyWorkflow, /rm -f .*firebase-admin\.json/, 'apply must remove temporary credentials');
assert.doesNotMatch(applyWorkflow, /WORKER_API_URL|WORKER_ADMIN_KEY/, 'apply must not switch provider or mark completion implicitly');

const script = fs.readFileSync('tools/migrate_supabase_to_firebase.mjs', 'utf8');
assert.match(script, /const redact = process\.argv\.includes\('--redact'\)/);
assert.match(script, /examples: redact \?/);
assert.match(script, /writeActionSummary\('Apply result', outcome\)/);
assert.match(script, /firestoreReadAccess/);
assert.match(script, /Dừng trước khi nhập thêm Firebase Auth/);
assert.ok(script.indexOf('if (!firestoreReadAccess.ok)') < script.indexOf('importAuthUsers(authState.toImport)'),
  'Firestore access must be verified before any additional Firebase Auth imports');
console.log('Firebase migration workflows: dry-run is read-only; apply is manual, explicitly confirmed, redacted, and leaves provider marker separate.');

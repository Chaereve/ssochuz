/* ============================================================================
   t_deploy_config.mjs · CẤU HÌNH DEPLOY WORKER phải đúng — vì "sửa mã mà không
   deploy" đã hai lần làm người dùng tưởng bản vá không ăn (20/11: RSS vẫn đọc
   ngày theo UTC dù `rfc822` trong git đã sửa).

   Kiểm những thứ chỉ lộ ra LÚC DEPLOY hoặc SAU khi deploy:
     1. worker/wrangler.toml: mọi biến thường phải nằm TRONG [vars]. Trước đây
        FIREBASE_PROJECT nằm dưới [observability] ⇒ wrangler cảnh báo
        "Unexpected fields found in triggers field" và Worker production KHÔNG
        nhận được biến đó.
     2. Không còn placeholder id KV.
     3. Có workflow deploy tự động, và nó không chạy khi CI đỏ.
     4. SITE_BASE / ALLOW_ORIGIN vẫn là host thật (RSS + CORS dựa vào đó).
     5. community-worker: placeholder D1 chỉ được để nguyên dạng đã tài liệu
        hoá (hoặc thay bằng UUID hợp lệ), và KHÔNG workflow nào tự deploy nó
        (migration D1 là việc production — phải chạy tay theo README).
     6. CLOUDFLARE_ACCOUNT_ID phải nằm trong [vars] — KHÔNG phải cho Worker mà
        để `wrangler deploy` không xoá mất (deploy thay toàn bộ biến thường bằng
        đúng khối [vars]; biến đặt tay trên dashboard biến mất sau mỗi lần
        deploy — đúng sự cố 23/09 với SUPABASE_URL). tools/check_quota.mjs đọc
        mã từ đây, nên mất nó là phần đo "cả tài khoản" im lặng biến mất.
     7. Hai workflow đo/giữ ảnh: `quota.yml` phải có lịch chạy và CHỈ `contents:
        read` (một workflow được cấp quyền ghi có thể lỡ tay commit/cấu hình);
        `mirror-covers.yml` phải thật sự có `schedule` (đã bật 04/12/2026) —
        comment sẵn mà không ai bật là bìa mới không bao giờ được sao lưu.
   ========================================================================== */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* Bỏ dòng chú thích trước khi soi một tệp cấu hình. Chú thích thường NÓI TÊN
   những thứ bị cấm ("đừng đặt CLOUDFLARE_API_TOKEN ở đây", "workflow này không
   deploy community worker") — soi cả chú thích là báo đỏ đúng vào câu dặn dò,
   và một bài đỏ vô lý sẽ bị người ta tắt đi. Chỉ dòng thật mới tính. */
const codeOnly = (txt) => txt.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
const errors0 = [];
const ok = (cond, msg) => { if (!cond) errors0.push(msg); };

/* ---------- 1. wrangler.toml ---------- */
const tomlPath = path.join(ROOT, 'worker', 'wrangler.toml');
const toml = readFileSync(tomlPath, 'utf8');

/* tách các bảng [ten] và biến thuộc bảng nào (đủ dùng cho tệp này: không có
   bảng lồng nhau, giá trị đều là chuỗi một dòng) */
let table = '';
const inTable = {};
toml.split('\n').forEach((line) => {
  const t = line.trim();
  if (/^\[\[?[^\]]+\]\]?$/.test(t)) { table = t.replace(/[[\]]/g, ''); return; }
  const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=/);
  if (m && table) inTable[m[1]] = table;
});

/* SUPABASE_URL rời danh sách 25/12/2026: Supabase nghỉ hưu (chữ truyện đã về
   KV, login sang Firebase). Chiều NGƯỢC LẠI mới là điều cần khoá từ nay. */
const VAR_BINDS = ['BLOG', 'ALLOW_ORIGIN', 'SITE_BASE', 'VAPID_PUBLIC', 'FIREBASE_PROJECT', 'FIREBASE_PROJECT_ID'];
VAR_BINDS.forEach((k) => {
  ok(k in inTable, 'wrangler.toml thiếu biến ' + k);
  ok(inTable[k] === 'vars', 'wrangler.toml: ' + k + ' nằm trong [' + inTable[k] + '] — phải nằm trong [vars] (nằm sai bảng thì Worker production KHÔNG nhận được)');
});

/* chỉ tính dòng KHÔNG phải chú thích — placeholder trong chú thích hướng dẫn là
   bình thường, placeholder ở giá trị thật mới là lỗi */
const tomlCode = toml.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
ok(!/DAN_ID_KV_VAO_DAY/.test(tomlCode), 'wrangler.toml còn placeholder id KV');
ok(/id\s*=\s*"[0-9a-f]{32}"/.test(toml), 'wrangler.toml: id KV namespace không đúng dạng 32 ký tự hex');
ok(/binding\s*=\s*"CZ_KV"/.test(toml), 'wrangler.toml thiếu binding CZ_KV');
ok(!/^\s*SUPABASE_URL\s*=/m.test(tomlCode), 'wrangler.toml có lại SUPABASE_URL — Supabase đã nghỉ hưu 25/12/2026, thêm lại là tự bật overflow sang project không ai quản');
ok(/crons\s*=\s*\[/.test(toml), 'wrangler.toml thiếu cron (cron lo: hẹn giờ chương, tự chữa ngày, đẩy push)');
ok(/\[observability\]/.test(toml) && /enabled\s*=\s*true/.test(toml), 'wrangler.toml thiếu [observability] enabled = true');
const migrationTags = [...toml.matchAll(/^tag\s*=\s*"([^"]+)"/gm)].map((m) => m[1]);
const statsMigration = migrationTags.indexOf('stats-hub-v1');
const membershipMigration = migrationTags.indexOf('membership-ledger-v1');
ok(statsMigration >= 0 && membershipMigration > statsMigration, 'wrangler.toml: Durable Object migrations phải append-only; membership-ledger-v1 phải đứng sau stats-hub-v1 (đã deploy trước đó)');

const siteBase = (toml.match(/SITE_BASE\s*=\s*"([^"]+)"/) || [])[1] || '';
ok(/^https:\/\/[a-z0-9.-]+$/.test(siteBase), 'SITE_BASE phải là https://<host> (RSS dựng link chương từ đây), đang là: ' + siteBase);
const allow = (toml.match(/ALLOW_ORIGIN\s*=\s*"([^"]*)"/) || [])[1] || '';
ok(allow.includes('https://ssochuz.pages.dev'), 'ALLOW_ORIGIN thiếu https://ssochuz.pages.dev (trình duyệt sẽ chặn CORS)');

/* mọi tệp worker import phải tồn tại — wrangler gộp lúc deploy, thiếu 1 tệp là
   hỏng cả lần deploy, không liên quan gì tới test chạy máy */
const cms = readFileSync(path.join(ROOT, 'worker', 'cms.js'), 'utf8');
const imports = [...cms.matchAll(/from\s+'(\.[^']+)'/g)].map((m) => m[1]);
ok(imports.length >= 8, 'worker/cms.js: chỉ thấy ' + imports.length + ' import — có vẻ đọc sai tệp?');
imports.forEach((rel) => {
  const p = path.resolve(ROOT, 'worker', rel);
  ok(existsSync(p), 'worker/cms.js import tệp không tồn tại: ' + rel + ' (deploy sẽ hỏng)');
});
const membershipClient = readFileSync(path.join(ROOT, 'membership-ui.js'), 'utf8');
const membershipSources = ['src/cz-space.js', 'src/cz-story.js'].map((f) => readFileSync(path.join(ROOT, f), 'utf8'));
ok(!/fetch\(['\"]\/api\/membership\//.test(membershipClient), 'membership-ui.js không được gọi /api trên Pages origin; phải ghép CZ.API để tới Worker');
ok(membershipSources.every((s) => !/fetch\(['\"]\/api\/membership\//.test(s)), 'My Space/trang truyện membership status phải gọi qua CZ.API Worker origin');

/* ---------- 2. workflow deploy ---------- */
const wfPath = path.join(ROOT, '.github', 'workflows', 'deploy-worker.yml');
if (!existsSync(wfPath)) {
  errors0.push('thiếu .github/workflows/deploy-worker.yml — sửa worker/cms.js sẽ không bao giờ lên production');
} else {
  const wf = readFileSync(wfPath, 'utf8');
  ok(/workflow_run:/.test(wf), 'deploy-worker.yml phải chạy sau CI (workflow_run) để không deploy mã chưa kiểm');
  ok(/conclusion\s*==\s*'success'/.test(wf), 'deploy-worker.yml phải chặn khi CI đỏ (conclusion == success)');
  ok(/CLOUDFLARE_API_TOKEN/.test(wf), 'deploy-worker.yml thiếu CLOUDFLARE_API_TOKEN');
  ok(/wrangler@?\d*\s+deploy|wrangler.*deploy/.test(wf), 'deploy-worker.yml không chạy wrangler deploy');
  /* wrangler phải GHIM CỨNG phiên bản (deploy production không được tự nhảy bản
     mới): cả dry-run lẫn deploy thật đều phải trỏ đúng 1 phiên bản x.y.z */
  const wranglerPins = [...wf.matchAll(/wrangler@(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
  ok(wranglerPins.length >= 2, 'deploy-worker.yml phải gọi wrangler@<x.y.z> ở cả dry-run lẫn deploy (đang thấy ' + wranglerPins.length + ' chỗ ghim)');
  ok(new Set(wranglerPins).size === 1, 'deploy-worker.yml ghim wrangler KHÔNG đồng nhất: ' + wranglerPins.join(' vs '));
  ok(/--dry-run/.test(wf), 'deploy-worker.yml nên dry-run trước khi deploy thật (bắt lỗi cấu hình ngay trong CI)');
  ok(/head_sha/.test(wf), 'deploy-worker.yml phải checkout đúng head_sha mà CI đã kiểm');
  /* 05/12/2026: run deploy ĐẦU TIÊN sau khi merge thất bại mà không nói được
     hỏng ở đâu (log run bị chuyển sang Azure blob, không tải được). Một bước
     deploy "câm" là thứ khiến người vận hành phải đoán — nên buộc nó phải:
       · tự lấy mã tài khoản từ wrangler.toml khi biến môi trường trống (cùng
         nguồn với tools/check_quota.mjs, không phải chỗ thứ hai để lệch);
       · dùng PIPESTATUS để mã thoát là của wrangler, không phải của `tee`;
       · nêu nguyên nhân hay gặp khi lỗi (quyền token / sai mã tài khoản). */
  ok(/PIPESTATUS/.test(wf), 'bước Deploy phải kiểm mã thoát bằng PIPESTATUS — nếu không, `| tee` làm hỏng deploy vẫn báo XANH');
  ok(/CLOUDFLARE_ACCOUNT_ID[^\n]*wrangler\.toml|wrangler\.toml[^\n]*CLOUDFLARE_ACCOUNT_ID/.test(wf) || /grep -oE '\^\[\[:space:\]\]\*CLOUDFLARE_ACCOUNT_ID/.test(wf),
    'bước Deploy phải tự lấy mã tài khoản từ worker/wrangler.toml khi biến môi trường trống (người dùng chỉ phải đặt MỘT secret)');
  ok(/Edit Cloudflare Workers/.test(wf), 'thông báo lỗi deploy phải nêu nguyên nhân "token thiếu quyền Edit Cloudflare Workers"');
  /* 05/12/2026: binding R2 đã GỠ (Cloudflare bắt buộc thẻ để bật R2 ⇒ chủ trang
     chọn tệp tĩnh trên Pages). Nên không đòi workflow phải nhắc bucket nữa. */
  ok(/Edit Cloudflare Workers|tài khoản|account/i.test(wf), 'thông báo lỗi deploy phải chỉ ra nguyên nhân cụ thể (token/quyền hoặc mã tài khoản)');
  /* 05/12/2026 — chính bước chẩn đoán đã có hai lỗi tự gây, cả hai đều làm deploy
     ĐỎ vì lý do không liên quan gì tới mã Worker:
       (a) `wrangler deploy --outdir …` — `--outdir` chỉ dành cho `--dry-run`;
       (b) `sed`/`grep` với cú pháp thay thế riêng của GNU.
     Và log run có thể không tải được ⇒ lỗi phải thành ANNOTATION. */
  /* bỏ dòng --dry-run: cờ --outdir ở đó là ĐÚNG (wrangler chỉ nhận --outdir khi
     dry-run). Chỉ lệnh deploy THẬT mới bị kiểm. */
  const deployLine = (wf.match(/npx --yes wrangler@\d+\.\d+\.\d+ deploy[^\n]*/g) || [])
    .filter((l) => !/--dry-run/.test(l));
  ok(deployLine.length >= 1, 'phải thấy lệnh deploy thật');
  ok(!deployLine.some((l) => /--outdir/.test(l)),
    'lệnh `wrangler deploy` THẬT không được có --outdir (cờ đó chỉ dành cho --dry-run ⇒ deploy đỏ vì lý do không liên quan)');
  ok(/::error title=wrangler deploy::/.test(wf),
    'lỗi deploy phải phát ra ANNOTATION (không chỉ ghi vào log) — log của run có thể không tải được, annotation thì luôn đọc được');
  ok(/PIPESTATUS\[0\]/.test(wf), 'mã thoát phải lấy từ PIPESTATUS[0], không phải mã của tee');

  /* 05/12/2026 (lần 3): hai run đỏ liền mà annotation KHÔNG hề xuất hiện. Nguyên
     nhân không phải cú pháp — GitHub chạy khối `run:` bằng **bash -e**, nên lệnh
     `npx wrangler deploy` thất bại là script thoát NGAY, khối chẩn đoán phía sau
     không bao giờ chạy. Đã tái hiện ở máy: `bash -e step.sh` → chỉ có "Error…",
     không có `::error title=`; thêm `set +e` → annotation hiện. Bài kiểm phải
     khoá đúng điều đó, vì đây là loại lỗi "trông như đã sửa mà vẫn đỏ". */
  /* Chỉ xét phần mã, không xét chú thích: chú thích của bước này có nhắc `set +e`. */
  const wfCode = wf.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  ok(/^\s*set \+e\s*$/m.test(wfCode), 'bước Deploy phải có DÒNG `set +e` — GitHub chạy bash -e nên nếu không, khối chẩn đoán KHÔNG BAO GIỜ chạy khi deploy lỗi');
  const iCheck = wf.indexOf('Kiểm quyền');
  const iDeploy = wf.indexOf('- name: Deploy');
  ok(iCheck > 0, 'phải có bước kiểm quyền/mã tài khoản TRƯỚC khi deploy (hỏi Cloudflare thay vì đoán từ exit code)');
  ok(iCheck > 0 && iDeploy > iCheck, 'bước kiểm quyền phải đứng TRƯỚC bước Deploy');
  const checkStep = iCheck > 0 ? wf.slice(iCheck, iDeploy) : '';
  ok(/user\/tokens\/verify/.test(checkStep), 'bước kiểm phải gọi /user/tokens/verify để biết token còn sống');
  /* 05/12/2026: KHÔNG còn đòi bước kiểm gọi /r2/buckets — binding CZ_R2 đã gỡ
     khỏi wrangler.toml. Điều PHẢI giữ: nếu có ai bật lại [[r2_buckets]] thì
     phép kiểm bucket vẫn phải chạy (nếu không, deploy chết với 10085 và người
     vận hành lại phải mò). Đây là phép kiểm có điều kiện, không phải lúc nào
     cũng gọi. */
  ok(/r2\/buckets/.test(checkStep), 'bước kiểm phải CÒN khả năng kiểm /r2/buckets cho ca ai đó bật lại binding CZ_R2 mà quên tạo bucket');
  ok(/r2_buckets/.test(checkStep), 'phép kiểm bucket phải có ĐIỀU KIỆN theo sự tồn tại của [[r2_buckets]] trong wrangler.toml');
  ok(!/^\[\[r2_buckets\]\]/m.test(tomlCode),
    'wrangler.toml KHÔNG được bật [[r2_buckets]]: Cloudflare bắt buộc thẻ để bật R2 (chủ trang không đưa thẻ) ⇒ binding còn đó là deploy đỏ với 10085. Ảnh đi đường tệp tĩnh trên Pages (assets/chapters + assets/covers).');
  ok(/\|\| true/.test(checkStep), 'lệnh curl trong bước kiểm phải có `|| true` — mất mạng cũng không được làm chết bước chẩn đoán');
  /* 05/12/2026 — NGUYÊN NHÂN THẬT, đọc được sau khi annotation hoạt động:
       R2 bucket 'ssochuz-blobs' not found … [code: 10085]
     tức là deploy hỏng vì tài khoản chưa có bucket, KHÔNG phải token. Bài học:
     chẩn đoán phải dịch được mã lỗi của Cloudflare ra việc-cần-làm bằng tiếng
     Việt, ở chỗ luôn mở được (bản tóm tắt của run), chứ không để người đọc tự
     tra "10085" trong một annotation tiếng Anh. */
  ok(/10085/.test(wf), 'workflow phải nhận diện mã lỗi Cloudflare 10085 (R2 bucket not found) và nói việc cần làm');
  ok(/GITHUB_STEP_SUMMARY/.test(wf), 'phải ghi bản tóm tắt của run (tab Summary luôn mở được, khác log/annotation)');
  ok(/if: always\(\)/.test(wf), 'bước tóm tắt phải có `if: always()` — nó phải chạy cả khi deploy đỏ');
  ok(/tạo bucket|Create bucket/i.test(wf), 'bản tóm tắt phải nói rõ cách xử lý khi binding R2 bị bật lại mà thiếu bucket');
}

/* ---------- 2b. mã tài khoản Cloudflare sống trong [vars] ---------- */
/* Không phải bí mật (hiện trong mọi link dashboard) nhưng PHẢI ở đây: đó là chỗ
   duy nhất `wrangler deploy` không xoá. Đọc mã từ tệp = chủ trang chỉ phải đặt
   token, nhưng mất dòng này thì phần B của `npm run check:quota` lặng lẽ bị bỏ. */
ok('CLOUDFLARE_ACCOUNT_ID' in inTable, 'wrangler.toml thiếu CLOUDFLARE_ACCOUNT_ID (tools/check_quota.mjs đọc mã tài khoản từ đây)');
ok(inTable.CLOUDFLARE_ACCOUNT_ID === 'vars',
  'wrangler.toml: CLOUDFLARE_ACCOUNT_ID nằm trong [' + inTable.CLOUDFLARE_ACCOUNT_ID + '] — phải nằm trong [vars] để deploy không xoá');
const accId = (tomlCode.match(/CLOUDFLARE_ACCOUNT_ID\s*=\s*"([^"]*)"/) || [])[1] || '';
ok(/^[0-9a-f]{32}$/.test(accId), 'wrangler.toml: CLOUDFLARE_ACCOUNT_ID phải là 32 ký tự hex, đang là: ' + JSON.stringify(accId));
/* Token thì TUYỆT ĐỐI không: nó là chìa khoá, phải là secret. Một dòng dán nhầm
   vào [vars] là token công khai trong git — không có cách nào rút lại. */
ok(!/CLOUDFLARE_API_TOKEN\s*=/.test(tomlCode), 'wrangler.toml KHÔNG được đặt CLOUDFLARE_API_TOKEN — token phải là secret (wrangler secret put), không phải biến thường');

/* ---------- 2c. hai workflow đo hạn mức / sao lưu bìa ---------- */
const qPath = path.join(ROOT, '.github', 'workflows', 'quota.yml');
if (!existsSync(qPath)) {
  errors0.push('thiếu .github/workflows/quota.yml — không có cách nào thấy hạn mức cả tài khoản mà không mở dashboard');
} else {
  const q = readFileSync(qPath, 'utf8');
  const qCode = codeOnly(q);
  ok(/schedule:/.test(qCode) && /cron:\s*'\d+ \d+ \* \* \*'/.test(qCode), 'quota.yml phải chạy theo lịch (cron hằng ngày)');
  ok(/workflow_dispatch:/.test(qCode), 'quota.yml phải bấm chạy tay được (workflow_dispatch)');
  ok(/node tools\/check_quota\.mjs/.test(qCode), 'quota.yml phải chạy node tools/check_quota.mjs');
  ok(/permissions:/.test(qCode) && /contents:\s*read/.test(qCode), 'quota.yml phải khai permissions: contents: read');
  ok(!/contents:\s*write/.test(qCode), 'quota.yml KHÔNG được có contents: write — công cụ đo chỉ đọc, không được có khả năng commit');
  ok(!/secrets\..*\|\|.*echo|set -x/.test(qCode), 'quota.yml không được in token ra log');
  /* Cùng lý do với deploy: ngưỡng 70% phải thành ANNOTATION, không chỉ nằm trong
     bản tóm tắt của run. Và mã tài khoản phải lấy được từ wrangler.toml ⇒ chủ
     trang chỉ cần MỘT secret, đúng như hướng dẫn đã viết. */
  ok(/::warning title=/.test(qCode), 'quota.yml phải phát cảnh báo 70% thành ANNOTATION (bản tóm tắt của run có thể không mở được)');
  ok(/CLOUDFLARE_ACCOUNT_ID/.test(qCode) && /wrangler\.toml/.test(qCode),
    'quota.yml phải tự lấy mã tài khoản từ worker/wrangler.toml khi Variable trống');
}
const mcPath = path.join(ROOT, '.github', 'workflows', 'mirror-covers.yml');
if (existsSync(mcPath)) {
  const mc = readFileSync(mcPath, 'utf8');
  const mcCode = codeOnly(mc);
  ok(/^\s{2}schedule:/m.test(mcCode), 'mirror-covers.yml: `schedule:` phải đang BẬT (không comment) — nếu không, bìa mới thêm sẽ không bao giờ được sao lưu');

  /* 06/12/2026 — bài học thật: bước "tự kiểm" chạy t_cover_mirror.mjs, mà bài
     đó cần jsdom (package.json RIÊNG trong tests/). Workflow chỉ `npm ci` ở
     thư mục gốc ⇒ job ĐỎ với "Cannot find module 'jsdom'" ở MỌI lần chạy, dù
     ảnh đã sao lưu xong. Bắt buộc: cài thư viện tests/ TRƯỚC khi kiểm, và
     kiểm cả hai bài (bìa + ảnh chương). */
  const instTests = /npm ci[^\n]*--prefix tests|npm ci[^\n]*--prefix\s+\$?\{?\w*\}?tests/.test(mcCode)
    || /working-directory:\s*tests[\s\S]{0,120}npm ci/.test(mcCode);
  ok(instTests, "mirror-covers.yml phải cài thư viện của tests/ (`npm ci --prefix tests`) trước bước tự kiểm — thiếu là job đỏ vì 'Cannot find module jsdom'");

  const instAt = mcCode.search(/--prefix tests|working-directory:\s*tests/);
  const checkAt = mcCode.indexOf('t_cover_mirror.mjs');
  ok(instAt === -1 || checkAt === -1 || instAt < checkAt,
    'mirror-covers.yml: bước cài thư viện tests/ phải đứng TRƯỚC bước chạy t_cover_mirror.mjs');

  ok(/t_chapter_mirror\.mjs/.test(mcCode),
    'mirror-covers.yml: bước tự kiểm phải chạy cả t_chapter_mirror.mjs (ảnh chương cũng được sao lưu ở đây)');

  /* 08/12/2026 — VÒNG LẶP CHẾT (run 48000780265): bước tải bìa và tải ảnh chương
     đều XANH, bước tự kiểm ĐỎ, bước Commit bị skip ⇒ bìa vừa tải KHÔNG BAO GIỜ
     được lưu, và sự cố lặp lại y hệt ở lần chạy kế tiếp.
     Nguyên nhân: job chỉ `npm run build` mà KHÔNG `npm run og`. Manifest mới có
     khoá bìa mới ⇒ `build_og` (chạy trong check_og) muốn og:image trỏ tệp tĩnh,
     còn `truyen/<slug>/index.html` đã commit thì vẫn trỏ link Supabase ⇒ lệch.
     Hai điều dưới đây khoá lại đúng thứ tự khiến lần chạy tự lành:
       · `npm run og` phải có, và phải sau `npm run build`, TRƯỚC check_og;
       · bước commit phải `git add truyen` (và the-loai, _redirects — build_og
         sửa cả hai) nếu không tệp bìa mới đi lên main mà trang thì không. */
  const buildAt = mcCode.indexOf('npm run build');
  const ogAt = mcCode.search(/npm run og\b/);
  const checkOgAt = mcCode.indexOf('tools/check_og.mjs');
  ok(ogAt !== -1,
    'mirror-covers.yml thiếu `npm run og` — bìa mới tải về làm check_og đỏ (thẻ chia sẻ còn trỏ link cũ), '
    + 'bước Commit bị skip và bìa KHÔNG BAO GIỜ được lưu (run 48000780265)');
  ok(ogAt === -1 || buildAt === -1 || ogAt > buildAt,
    'mirror-covers.yml: `npm run og` phải chạy SAU `npm run build` (build_og đọc manifest vừa sinh)');
  ok(ogAt === -1 || checkOgAt === -1 || ogAt < checkOgAt,
    'mirror-covers.yml: `npm run og` phải đứng TRƯỚC `tools/check_og.mjs` — ngược lại job vẫn đỏ vì thẻ chia sẻ chưa được sinh lại');
  ok(/git add[^\n]*\btruyen\b/.test(mcCode),
    'mirror-covers.yml: bước commit phải `git add truyen` — `npm run og` sinh lại truyen/<slug>/index.html, '
    + 'bỏ lại thì commit ảnh đi lên main mà thẻ chia sẻ vẫn trỏ link Supabase');
  ok(/git add[^\n]*\bthe-loai\b/.test(mcCode) && /git add[^\n]*_redirects\b/.test(mcCode),
    'mirror-covers.yml: bước commit phải `git add the-loai _redirects` — build_og sửa cả hai, thiếu là diff bẩn nằm lại runner');
}

/* ---------- 3. README phải nói rõ deploy là bắt buộc ---------- */
const rd = readFileSync(path.join(ROOT, 'worker', 'README.md'), 'utf8');
ok(/npx wrangler deploy/.test(rd), 'worker/README.md thiếu lệnh deploy');
ok(/\/api\/health/.test(rd) && /version/.test(rd), 'worker/README.md nên chỉ cách kiểm đã deploy (xem "version" ở /api/health)');

/* ---------- 4. community-worker/wrangler.toml (D1) ---------- */
/* Contract deploy của community worker: placeholder CHỈ được để đúng một dạng
   đã tài liệu hoá; nếu ai đó cấu hình dở (xoá id, id không đúng dạng UUID) thì
   CI phải đỏ — deploy lên production lúc đó chỉ tổ lỗi khó hiểu. */
const cwPath = path.join(ROOT, 'community-worker', 'wrangler.toml');
if (!existsSync(cwPath)) {
  errors0.push('thiếu community-worker/wrangler.toml');
} else {
  const cw = readFileSync(cwPath, 'utf8');
  const cwCode = cw.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  ok(/binding\s*=\s*"CZ_DB"/.test(cw), 'community-worker/wrangler.toml thiếu binding CZ_DB');
  ok(/migrations_dir\s*=\s*"migrations"/.test(cw), 'community-worker/wrangler.toml thiếu migrations_dir');
  const migDir = path.join(ROOT, 'community-worker', 'migrations');
  ok(existsSync(migDir) && readdirSync(migDir).some((f) => f.endsWith('.sql')), 'community-worker/migrations thiếu tệp .sql');
  ok(/\[\[services\]\]/.test(cw) && /service\s*=\s*"chuseoz-cms"/.test(cw), 'community-worker/wrangler.toml thiếu service binding CMS → chuseoz-cms');
  ok(/ALLOW_ORIGIN\s*=\s*"[^"]*ssochuz\.pages\.dev/.test(cw), 'community-worker/wrangler.toml: ALLOW_ORIGIN thiếu ssochuz.pages.dev');
  const dbId = (cwCode.match(/database_id\s*=\s*"([^"]*)"/) || [])[1];
  const PLACEHOLDER = 'REPLACE_WITH_CLOUDFLARE_D1_DATABASE_ID';
  ok(dbId !== undefined, 'community-worker/wrangler.toml thiếu database_id');
  if (dbId !== undefined && dbId !== PLACEHOLDER) {
    ok(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dbId), 'community-worker/wrangler.toml: database_id không đúng dạng UUID (và không phải placeholder đã tài liệu hoá): ' + dbId);
  }
  /* Deploy community worker: CẤM TỰ ĐỘNG, chỉ cho workflow thuần thủ công.
     29/12/2026: điều kiện gốc của luật này ("placeholder chưa thay") đã hết —
     database_id trong wrangler.toml là UUID thật từ đợt provision D1 (README:
     chủ dự án đã áp schema 0002 + backfill thành công). Chủ dự án duyệt thêm
     một workflow deploy CHỈ BẤM TAY (workflow_dispatch, không push/workflow_run/
     schedule/pull_request): bấm Run chính là hành động "review/approve riêng"
     mà community-worker/README.md đòi hỏi. Điều cấm TUYỆT ĐỐI giữ nguyên:
     không workflow nào TỰ ĐỘNG deploy community worker; D1 migrations vẫn đi
     qua secret riêng CLOUDFLARE_D1_API_TOKEN và chỉ chạy khi chủ trang tick. */
  const wfDir = path.join(ROOT, '.github', 'workflows');
  const wfFiles = existsSync(wfDir) ? readdirSync(wfDir).filter((f) => /\.(yml|yaml)$/.test(f)) : [];
  wfFiles.forEach((f) => {
    /* Bỏ chú thích: quota.yml có câu "chuseoz-cms + ssochuz-community" trong
       phần giải thích vì sao phải đo cả tài khoản — câu đó KHÔNG deploy gì cả. */
    const wf = codeOnly(readFileSync(path.join(wfDir, f), 'utf8'));
    const mentions = /ssochuz-community|community-worker/.test(wf) && /wrangler[^\n]*deploy/.test(wf);
    if (!mentions) return;
    const hasManual = /^\s*workflow_dispatch\s*:/m.test(wf);
    const autoTrigger = /^\s*(push|pull_request|schedule|workflow_run|workflow_call)\s*:/m.test(wf);
    ok(hasManual && !autoTrigger,
       '.github/workflows/' + f + ' deploy community worker mà KHÔNG ở chế độ thuần thủ công (workflow_dispatch, không push/pull_request/schedule/workflow_run). Deploy tự động bị cấm — xem community-worker/README.md');
  });
}

/* ---------- 8. Workflow đồng bộ KV phải commit CẢ the-loai ----------
   10/12/2026 — LỖI THẬT, đã ra trang sống. `sync-kv-to-repo.yml` chạy
   `pull_from_kv.py --derived` ⇒ build_og.mjs sinh `the-loai/<slug>/index.html`
   và vỏ dự phòng `the-loai-thu-muc.html`; nhưng bước commit chỉ
   `git add data sitemap.xml robots.txt _redirects truyen` — KHÔNG có the-loai.
   Hệ quả dây chuyền, đúng cái chủ trang gặp:
     · _redirectsĐÃ có 47 luật tĩnh `/the-loai/<slug>/ → chính nó 200` (nằm
       trong khối OG do `git add _redirects` mang lên), nhưng
       `the-loai/<slug>/index.html` thì KHÔNG BAO GIỜ lên main;
     · Pages thấy luật trỏ vào một thư mục KHÔNG tồn tại ⇒ mỗi link thể loại
       thành vòng/chết (ERR_TOO_MANY_REDIRECTS);
     · `the-loai/thu-muc/index.html` (vỏ dự phòng cũ) cũng biến mất khỏi main
       trong khi luật splat còn trỏ tới nó.
   Bài này khoá cả hai vế: `the-loai` VÀ `the-loai-thu-muc.html` ở gốc.
   `git add the-loai` trần là KHÔNG đủ — vỏ dự phòng nằm ở gốc repo. */
{
  const sync = path.join(ROOT, '.github', 'workflows', 'sync-kv-to-repo.yml');
  if (existsSync(sync)) {
    const code = codeOnly(readFileSync(sync, 'utf8'));
    const adds = code.split('\n').filter((l) => /^\s*git add\b/.test(l));
    const coTheLoai = adds.some((l) => /(^|\s)the-loai(\s|$)/.test(l.replace(/^\s*git add\s*/, '')));
    const coVoDuPhong = adds.some((l) => /\bthe-loai-thu-muc\.html\b/.test(l));
    ok(adds.length > 0, 'sync-kv-to-repo.yml: không thấy bước `git add` nào — dữ liệu KV không lên main');
    ok(coTheLoai, 'sync-kv-to-repo.yml: `git add` phải có `the-loai` — pull_from_kv --derived chạy build_og, '
      + 'sinh the-loai/<slug>/index.html; thiếu là main có luật 200 trỏ vào thư mục KHÔNG tồn tại '
      + '⇒ mọi link thể loại gãy (ERR_TOO_MANY_REDIRECTS, 10/12/2026)');
    ok(coVoDuPhong, 'sync-kv-to-repo.yml: `git add` phải có `the-loai-thu-muc.html` — vỏ dự phòng nằm ở GỐC repo, '
      + '`git add the-loai` không với tới; luật splat /the-loai/* trỏ đúng tệp này');
    /* 13/12/2026 — lỗi thật: `git status --porcelain` sau `git add` vẫn liệt kê
       thay đổi ĐÃ STAGE ở cột trái (`M `), nên hai lần sync có dữ liệu mới đều tự
       đỏ trước commit. Chốt đúng phải dò thay đổi chưa stage bằng `git diff`, cộng
       tệp chưa theo dõi bằng `git ls-files`; staged changes không phải lỗi. */
    ok(/git diff --name-only --/.test(code),
      'sync-kv-to-repo.yml: phải dò thay đổi chưa stage bằng `git diff --name-only`');
    ok(/git ls-files --others --exclude-standard/.test(code),
      'sync-kv-to-repo.yml: phải dò tệp mới chưa stage bằng `git ls-files --others`');
    ok(code.indexOf('unstaged=') > 0 && code.indexOf('unstaged=') < code.indexOf('if git diff --cached --quiet'),
      'sync-kv-to-repo.yml: chốt tệp bỏ sót phải chạy trước nhánh “không có thay đổi staged”, nếu không tệp mới bị bỏ qua hoàn toàn');
    ok(!/git status --porcelain/.test(code),
      'sync-kv-to-repo.yml: không dùng `git status --porcelain` làm chốt sau git add vì nó báo nhầm thay đổi đã stage');
    ok(/::error title=Đồng bộ bỏ sót tệp::[^"']*\$list/.test(code),
      'sync-kv-to-repo.yml: thông báo đỏ phải CHÈN danh sách tệp vào annotation ($list) — '
      + 'danh sách phải xuất hiện ngay trong annotation để chẩn đoán được khi log thô không tải được');
    ok(/GITHUB_STEP_SUMMARY'/.test(code) || /\$GITHUB_STEP_SUMMARY/.test(code),
      'sync-kv-to-repo.yml: lần chạy phải ghi danh sách tệp vào Step Summary để đọc được ngay trên GitHub');
  }
}

if (errors0.length) {
  console.error(JSON.stringify({ soLoi: errors0.length, errors0 }, null, 1));
  process.exit(1);
}
console.log(JSON.stringify({
  dat: true,
  bienTrongVars: VAR_BINDS.filter((k) => inTable[k] === 'vars'),
  importWorker: imports.length,
  workflowDeploy: existsSync(wfPath),
  ghiChu: 'cấu hình deploy đúng: biến nằm trong [vars], có workflow tự deploy sau CI xanh',
}, null, 1));

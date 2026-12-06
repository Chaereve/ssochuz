/* ============================================================================
   t_ci_triggers.mjs · MỌI COMMIT VÀO MAIN ĐỀU PHẢI CÓ BÀI KIỂM CHẠY

   Sự cố thật (06/12/2026), không phải giả thiết:
     66b80e8  Sao lưu ảnh về repo   (bot push)
     5ae5d5b  Đồng bộ KV → repo     (bot push)
     1d9b852  Sao lưu ảnh về repo   (bot push, DỌN 3 bìa đang dùng)
   Cả ba vào main mà `Kiểm thử` KHÔNG chạy lần nào. Nguyên nhân không phải cấu
   hình sai của ci.yml — mà là luật của GitHub:

     "Sự kiện do GITHUB_TOKEN sinh ra không tạo ra lần chạy workflow mới
      (trừ workflow_dispatch và repository_dispatch)."

   Hai workflow kia commit + push bằng GITHUB_TOKEN ⇒ `on: push` của ci.yml
   KHÔNG BAO GIỜ nổ. Hậu quả: ảnh bị dọn khỏi repo trong khi trang còn trỏ tới,
   job mirror vẫn XANH, và người đọc nhận 404 ở thẻ chia sẻ.

   Cách chữa (khoá ở đây):
     · ci.yml phải có `workflow_dispatch` — đường DUY NHẤT một workflow gọi được
       workflow khác mà không bị luật trên chặn;
     · mọi workflow có `git push` phải tự gọi lại `Kiểm thử` cho đúng commit vừa
       đẩy, và chỉ sau khi push (không gọi khi không có gì để đẩy);
     · phải khai `actions: write` mới gọi được;
     · deploy Worker vẫn chỉ chạy sau CI xanh (đừng nới cổng đó cho tiện).

   Bài này KHÔNG cần YAML parser: cố ý đọc dạng văn bản để không thêm thư viện
   vào tests/ chỉ vì một bài kiểm cấu hình.
   ========================================================================== */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WFDIR = path.join(ROOT, '.github', 'workflows');
const errors0 = [];
const ok = (cond, msg) => { if (!cond) errors0.push(msg); };

const read = (f) => readFileSync(path.join(WFDIR, f), 'utf8');
/* Bỏ dòng chú thích: chú thích của chính các workflow này NÓI TÊN `git push`,
   `workflow_dispatch`, `GITHUB_TOKEN` khi giải thích lý do — soi cả chú thích là
   báo đỏ đúng vào câu dặn dò. */
const codeOnly = (txt) => txt.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

const files = readdirSync(WFDIR).filter((f) => /\.ya?ml$/.test(f));
ok(files.length >= 4, 'chỉ thấy ' + files.length + ' workflow — đọc sai thư mục?');

/* ---------- 1. ci.yml: có cửa cho workflow khác gọi ---------- */
const ciTxt = read('ci.yml');
const ci = codeOnly(ciTxt);
ok(/^\s{2}workflow_dispatch:/m.test(ci),
  'ci.yml thiếu `workflow_dispatch:` — workflow tự push của bot KHÔNG gọi được Kiểm thử, '
  + 'nên commit dữ liệu/ảnh vào main mà không bài kiểm nào chạy (đúng chuỗi 5ae5d5b → 1d9b852)');
ok(/^\s{2}actions:\s*write\b/m.test(ci),
  'ci.yml thiếu `permissions: actions: write` — không có quyền gọi workflow khác thì lời gọi bị từ chối');
/* vẫn phải chỉ ĐỌC mã nguồn: workflow kiểm thử không được có quyền ghi repo */
ok(!/^\s{2}contents:\s*write\b/m.test(ci),
  'ci.yml KHÔNG được có `contents: write` — bài kiểm chỉ đọc, cấp quyền ghi là mở đường cho nó tự sửa repo');

/* ---------- 2. mọi workflow có `git push` phải gọi lại Kiểm thử ---------- */
const pushers = [];
files.forEach((f) => {
  if (f === 'ci.yml') return;
  const code = codeOnly(read(f));
  if (!/git\s+push/.test(code)) return;
  pushers.push(f);

  ok(/^\s{2}actions:\s*write\b/m.test(code),
    f + ' có `git push` nhưng thiếu `permissions: actions: write` — không gọi lại được Kiểm thử, '
    + 'commit của nó vào main mà không bài kiểm nào chạy');

  /* lời gọi: `gh workflow run "Kiểm thử"` (hoặc tên biến) — phải trỏ đúng tên workflow */
  const call = code.match(/gh\s+workflow\s+run\s+(?:"([^"]+)"|'([^']+)'|(\S+))/);
  ok(!!call, f + ' có `git push` nhưng KHÔNG gọi lại `gh workflow run "Kiểm thử"` '
    + '⇒ commit của bot vào main không được kiểm (luật: sự kiện do GITHUB_TOKEN sinh ra không chạy workflow khác)');
  const called = call ? (call[1] || call[2] || call[3]) : '';
  ok(!called || called === 'Kiểm thử' || called.includes('Kiểm thử'),
    f + ' gọi workflow "' + called + '" — phải gọi đúng tên "Kiểm thử" (đúng `name:` của ci.yml)');

  /* phải là dispatch, không phải chờ `push` tự nổ */
  ok(/gh\s+workflow\s+run/.test(code) ? /--ref\s+main/.test(code) : true,
    f + ' phải gọi `gh workflow run ... --ref main` — CI cần chạy trên đúng nhánh main');

  /* chỉ gọi khi THẬT SỰ có commit: nếu không mỗi lần chạy không có gì đổi cũng
     đẻ ra một lần kiểm thử vô ích (30 lần/tháng của mirror × 15 phút CI) */
  ok(/pushed=yes/.test(code) && /pushed=no/.test(code),
    f + ' phải ghi `pushed=yes/no` ra $GITHUB_OUTPUT để biết lần chạy này có đẩy commit hay không');
  ok(/if:\s*steps\.commit\.outputs\.pushed\s*==\s*'yes'/.test(code),
    f + ' phải chỉ gọi Kiểm thử khi `steps.commit.outputs.pushed == \'yes\'` — '
    + 'không có commit thì đừng đốt một lần CI 15 phút');

  /* thứ tự: commit/push TRƯỚC, gọi CI SAU (gọi trước là kiểm commit cũ) */
  const iPush = code.search(/git\s+push/);
  const iCall = code.search(/gh\s+workflow\s+run/);
  ok(iPush > 0 && iCall > iPush, f + ': lời gọi Kiểm thử phải đứng SAU `git push` (gọi trước là kiểm commit cũ)');
});

ok(pushers.length >= 2,
  'phải thấy ≥ 2 workflow tự push (Đồng bộ KV → repo, Sao lưu ảnh về repo), thấy: ' + (pushers.join(', ') || 'không có'));

/* ---------- 3. không job nào được "xanh giả" bằng continue-on-error ----------
   `browser` từng có `continue-on-error: true` với lý do "chưa từng chạy trong CI".
   Job đó xanh 11 lần liền (main + PR) nên dòng đó chỉ còn tác dụng DUY NHẤT:
   biến một job đỏ thành xanh. Đúng loại che lỗi đã để 1d9b852 đi qua. */
ok(!/continue-on-error/.test(ci),
  'ci.yml còn `continue-on-error` — job đó đỏ cũng không chặn gì (xanh giả). '
  + 'Job `browser` đã xanh 11 lần liền: bỏ dòng đó để nó CHẶN như `test`');

/* ---------- 4. deploy Worker vẫn chỉ chạy sau CI xanh ---------- */
const dep = codeOnly(read('deploy-worker.yml'));
ok(/conclusion\s*==\s*'success'/.test(dep),
  'deploy-worker.yml mất điều kiện `conclusion == \'success\'` — sẽ deploy mã chưa kiểm');
ok(/needs\.guard\.outputs\.checked\s*==\s*'yes'/.test(dep),
  'deploy-worker.yml: deploy phải đòi `guard.outputs.checked == \'yes\'` — '
  + 'bấm tay kèm `sha` mà commit đó chưa có bài `test` xanh thì không được deploy');
ok(/commits\/\$SHA\/check-runs/.test(dep),
  'deploy-worker.yml phải HỎI GitHub xem commit được chỉ định đã có bài `test` xanh chưa '
  + '(không tin lời người bấm nút)');
ok(/head_sha/.test(dep), 'deploy-worker.yml phải checkout đúng head_sha mà CI đã kiểm');

if (errors0.length) {
  console.error(JSON.stringify({ soLoi: errors0.length, errors0 }, null, 1));
  process.exit(1);
}
console.log(JSON.stringify({
  dat: true,
  workflowTuPush: pushers,
  ciGoiDuoc: true,
  ghiChu: 'mọi workflow tự push đều gọi lại Kiểm thử; deploy Worker vẫn khoá sau CI xanh',
}, null, 1));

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
     đẻ ra một lần kiểm thử vô ích (30 lần/tháng của mirror × 25 phút CI) */
  ok(/pushed=yes/.test(code) && /pushed=no/.test(code),
    f + ' phải ghi `pushed=yes/no` ra $GITHUB_OUTPUT để biết lần chạy này có đẩy commit hay không');
  ok(/if:\s*steps\.commit\.outputs\.pushed\s*==\s*'yes'/.test(code),
    f + ' phải chỉ gọi Kiểm thử khi `steps.commit.outputs.pushed == \'yes\'` — '
    + 'không có commit thì đừng đốt một lần CI 25 phút');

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

/* ---------- 3b. action ghim SHA, và SHA phải nằm trong DANH SÁCH ĐÃ DUYỆT ----
   06/12/2026 — GitHub báo trên annotation của job `browser`:
     "Node.js 20 is deprecated. The following actions target Node.js 20 but are
      being forced to run on Node.js 24"
   Thủ phạm là `actions/setup-python@a26af69…` (v5.6.0, khai `using: node20`).
   GitHub đang chạy hộ nó trên Node 24; khi bỏ shim Node 20 thì bước đó CHẾT.
   Loại lỗi này không bao giờ đỏ trong repo — chỉ hiện thành một annotation vàng
   dễ bị bỏ qua, nên phải khoá bằng danh sách.

   Bảng dưới đây là hợp đồng: mỗi dòng đã đọc thẳng `action.yml` của đúng SHA đó
   để xác nhận `using:` là `node24` (hoặc không dùng Node: composite action).
   Thêm/nâng action ⇒ đọc `action.yml` của SHA mới rồi cập nhật bảng này. */
const ACTION_OK = [
  ['actions/checkout', '3d3c42e5aac5ba805825da76410c181273ba90b1', 'v7.0.1', 'node24'],
  ['actions/setup-node', '8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce', 'v7.2.0', 'node24'],
  ['actions/setup-python', '6d4fd22b20465ccc0f7354476588e8df7c9ca0e0', 'v7.1.0', 'node24'],
  ['actions/cache', '55cc8345863c7cc4c66a329aec7e433d2d1c52a9', 'v6.1.0', 'node24'],
  ['actions/upload-artifact', 'cf430e030ddbb5b0abf93d22962f4752f3646cd9', 'v7.0.2', 'node24'],
];
/* v5.6.0 và các bản setup-python cũ: khai `using: node20` ⇒ cảnh báo deprecated.
   Ghi đích danh để thông điệp đỏ nói được VIỆC CẦN LÀM, không chỉ "sai SHA". */
const NODE20 = {
  'actions/setup-python@a26af69be951a213d495a4c3e4e4022e16d87065': 'v5.6.0',
};
const byKey = new Map(ACTION_OK.map(([n, sha, ver]) => [n + '@' + sha, { ver }]));
const used = new Set();
files.forEach((f) => {
  const txt = codeOnly(read(f));
  for (const m of txt.matchAll(/uses:\s*([A-Za-z0-9_.-]+\/[A-Za-z0-9_.\/-]+)@([^\s#]+)\s*(?:#\s*(\S+))?/g)) {
    const name = m[1], ref = m[2], comment = m[3] || '';
    /* action nội bộ (./…) không tính; ở đây đều là action của GitHub */
    if (name.startsWith('.')) continue;
    if (NODE20[name + '@' + ref]) {
      errors0.push(f + ' dùng ' + name + '@' + ref + ' (' + NODE20[name + '@' + ref] + ') — bản này khai `using: node20`, '
        + 'GitHub đã cảnh báo "Node.js 20 is deprecated" và sẽ làm bước đó CHẾT khi bỏ shim. '
        + 'Nâng lên v7.1.0 (SHA 6d4fd22b20465ccc0f7354476588e8df7c9ca0e0).');
      continue;
    }
    if (!/^[0-9a-f]{40}$/i.test(ref)) {
      errors0.push(f + ': ' + name + '@' + ref + ' KHÔNG ghim SHA 40 ký tự — thẻ như @v7 trôi theo thời gian, '
        + 'một bản phát hành lỗi là vào thẳng production');
      continue;
    }
    const entry = byKey.get(name + '@' + ref);
    if (!entry) {
      errors0.push(f + ': ' + name + '@' + ref + ' không nằm trong ACTION_OK của bài kiểm này — '
        + 'đọc `action.yml` của SHA đó để xác nhận `using:` (phải là node24) rồi thêm vào bảng. '
        + 'Không thêm thì không ai biết action đó có bị cảnh báo Node deprecated hay không.');
      continue;
    }
    used.add(name + '@' + ref);
    if (comment && comment.replace(/^v/, '') !== entry.ver.replace(/^v/, '')) {
      errors0.push(f + ': ' + name + ' ghim ' + ref + ' nhưng chú thích "' + comment + '" trong khi bảng ghi "' + entry.ver + '" — '
        + 'chú thích lệch SHA làm người sau tin nhầm phiên bản');
    }
  }
});
ok(used.size >= 3, 'chỉ thấy ' + used.size + ' action khớp bảng — có vẻ bài kiểm đọc sai workflow');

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

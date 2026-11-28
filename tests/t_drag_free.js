#!/usr/bin/env node
/* ==========================================================================
   t_drag_free.js — WCAG 2.2 · SC 2.5.7 Dragging Movements (AA)
   --------------------------------------------------------------------------
   Bối cảnh: đợt rà WCAG 2.2 (docs/reports/BAO-CAO-RA-SOAT-UI-WCAG-2-2.md) để
   hở mục 2.5.7 — “mọi chức năng dùng thao tác KÉO phải làm được bằng một con
   trỏ mà KHÔNG cần kéo”. Rà cả kho thì chỉ hai chỗ dính:

     · Hộp cắt ảnh đại diện (src/cz-auth.js — dùng chung cho My Space và luồng
       đăng nhập, exported là CZ_AUTH.cropAvatar). Thu phóng vốn đã có lối không
       kéo (thanh trượt range + hai nút −/+), nhưng DỜI ảnh thì chỉ có kéo; nút
       “Căn giữa” chỉ trả về tâm chứ không căn tuỳ ý được ⇒ người run tay, người
       chỉ dùng phím, hoặc người chạm mà không kéo được thì chịu. Đã thêm lối
       phím: mũi tên dời 8px, giữ Shift 32px, +/− thu phóng quanh tâm, 0/Home
       căn giữa; khung cắt nhận focus (tabindex 0) nên có luôn vòng focus từ luật
       :focus-visible toàn cục, và pointerdown tự focus để vừa kéo xong là gõ
       phím ăn ngay.
     · Ô thả ảnh đại diện ở My Space (src/cz-space.js): kéo-thả tệp chỉ là lối
       vào PHỤ — luôn có input type=file thật và bấm vào ảnh là mở trình chọn tệp
       (chú thích trên trang cũng viết “Bấm vào ảnh hoặc kéo tệp vào đây”).

   Bàn biên tập KHÔNG có kéo-thả sắp xếp (admin-real.js và mockup nguồn đều 0
   lần dragstart/dragover/draggable) — mục 8 khoá luôn điều đó, để ai muốn thêm
   kéo-thả vào admin thì phải nghĩ tới 2.5.7 trước chứ không âm thầm thêm.

   Bài này soát ở mức NGUỒN (regex), không cần trình duyệt: sandbox không có
   chromium nên mọi bài cần render thật đều không chạy được ở đây.
   Chạy: node tests/t_drag_free.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const errors0 = [];
const ok = (cond, msg) => { if (!cond) errors0.push(msg); };

const auth = read('src/cz-auth.js');
const builtAuth = read('cz-auth.js');
const space = read('src/cz-space.js');
const mySpace = read('my-space.html');

/* ---------- 1. khung cắt phải focus được và có nhãn cho trình đọc ---------- */
ok(/id="czCropStage" tabindex="0" role="group"/.test(auth),
  'khung cắt #czCropStage mất tabindex="0" — không tới được bằng phím thì lối phím vô nghĩa');
ok(/aria-label="Khung cắt ảnh[^"]*mũi tên/.test(auth),
  'khung cắt thiếu aria-label kể ra lối phím (màn hình đọc sẽ chỉ báo "nhóm")');
ok(/aria-describedby="czCropHint"/.test(auth) && /id="czCropHint"/.test(auth),
  'aria-describedby của khung cắt không trỏ tới đoạn gợi ý #czCropHint');

/* ---------- 2. handler phím dời được ảnh theo cả 4 hướng ---------- */
const kdAt = auth.indexOf("stage.addEventListener('keydown'");
ok(kdAt > -1, 'thiếu handler keydown trên khung cắt — SC 2.5.7 chưa đạt');
const kd = kdAt > -1 ? auth.slice(kdAt, kdAt + 1200) : '';
for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
  ok(kd.includes("'" + key + "'"), 'lối phím thiếu ' + key + ' — chỉ dời được một chiều thì vẫn phải kéo');
}
ok(/e\.shiftKey/.test(kd), 'thiếu nhịp dời nhanh (giữ Shift) — 8px mỗi lần thì căn bìa ảnh quá lâu');
ok(/clampPos\(\);\s*apply\(\)/.test(kd), 'dời bằng phím không gọi clampPos()/apply() — ảnh sẽ trôi ra ngoài khung');
ok(/e\.preventDefault\(\)/.test(kd), 'dời bằng phím không preventDefault — trang sẽ cuộn theo mũi tên');
ok(/'\+'|'='/.test(kd) && /'-'/.test(kd), 'thiếu phím +/− để thu phóng không cần với tới thanh trượt');
ok(/'0'|'Home'/.test(kd), 'thiếu phím 0/Home để căn giữa không cần chuột');

/* ---------- 3. thu phóng vốn đã có lối không-kéo: giữ nguyên ---------- */
ok(/type="range" id="czCrZoom"/.test(auth), 'mất thanh trượt thu phóng #czCrZoom');
ok(/id="czCrOut"/.test(auth) && /id="czCrIn"/.test(auth), 'mất cặp nút −/+ thu phóng');
ok(/id="czCrReset"/.test(auth), 'mất nút "Căn giữa"');
ok(/zoomIn\.value = String\(st\.z\)/.test(auth),
  'thanh trượt không đồng bộ lại sau khi đổi zoom bằng phím/kéo — người dùng thấy sai trạng thái');

/* ---------- 4. gợi ý phải NÓI tới lối phím, không thì không ai biết ---------- */
ok(/id="czCropHint"[\s\S]{0,400}phím mũi tên/.test(auth),
  'đoạn gợi ý trong hộp cắt không nhắc "phím mũi tên" — lối không-kéo coi như không tồn tại với người dùng');
ok(/Shift/.test(auth.slice(auth.indexOf('id="czCropHint"'), auth.indexOf('id="czCropHint"') + 500)),
  'gợi ý không nhắc giữ Shift để dời nhanh');

/* ---------- 5. vừa kéo xong thì gõ phím phải ăn ngay ---------- */
const pdAt = auth.indexOf("stage.addEventListener('pointerdown'");
const pd = pdAt > -1 ? auth.slice(pdAt, pdAt + 600) : '';
ok(pdAt > -1 && /stage\.focus\(\{ preventScroll: true \}\)/.test(pd),
  'pointerdown không tự focus khung cắt: e.preventDefault() chặn focus nên kéo xong gõ mũi tên không ăn');

/* ---------- 6. ô thả ảnh My Space: kéo-thả chỉ là lối PHỤ ---------- */
ok(/type="file" id="avatarFile"/.test(mySpace),
  'my-space.html thiếu input type=file #avatarFile — nếu chỉ còn kéo-thả tệp là trượt 2.5.7');
ok(/\$\('#avatarFile'\)\.click\(\)/.test(space),
  'cz-space.js không mở trình chọn tệp khi bấm vào ảnh — mất lối vào không-kéo');
ok(/Bấm vào ảnh hoặc kéo tệp vào đây/.test(mySpace),
  'chú thích ô thả ảnh không còn nói rằng BẤM cũng được (chỉ nhắc kéo thì người không kéo được sẽ tưởng không dùng được)');
ok(/box\.addEventListener\('drop'/.test(space), 'ô thả ảnh mất handler drop (lối phụ, vẫn nên giữ)');

/* ---------- 7. hộp cắt là MỘT bản duy nhất, mọi nơi gọi chung ---------- */
ok(/cropAvatar: cropDialog/.test(auth), 'CZ_AUTH.cropAvatar không còn trỏ về cropDialog — có bản hộp cắt thứ hai ngoài tầm soát');
ok(/CZ_AUTH\.cropAvatar\(/.test(space), 'My Space không gọi CZ_AUTH.cropAvatar — nghi tự dựng hộp cắt riêng');

/* ---------- 8. bàn biên tập không có kéo-thả (nếu thêm thì phải có lối không-kéo) ---------- */
const DRAG = /dragstart|dragover|dragleave|draggable|dropzone/i;
for (const f of ['admin-real.js', 'mockup/ssochuz-admin-mockup.html']) {
  const hit = (read(f).match(new RegExp(DRAG.source, 'gi')) || []).length;
  ok(hit === 0, f + ' xuất hiện ' + hit + ' chỗ kéo-thả — SC 2.5.7 đòi lối không-kéo, hãy bổ sung nút/phím trước khi bật');
}

/* ---------- 9. bản build ở thư mục gốc phải theo kịp src ---------- */
for (const needle of ['czCropStage', 'ArrowLeft', 'preventScroll']) {
  ok(builtAuth.includes(needle), 'cz-auth.js ở thư mục gốc thiếu "' + needle + '" — chạy npm run build');
}

const out = {
  errors0,
  checked: 'SC 2.5.7 Dragging Movements: hộp cắt ảnh đại diện có lối KHÔNG kéo (4 phím mũi tên'
    + ' + Shift, +/− thu phóng, 0/Home căn giữa, khung focus được, gợi ý có nói tới phím, kéo xong'
    + ' tự focus), thanh trượt + nút −/+ còn nguyên; ô thả ảnh My Space vẫn có input type=file và'
    + ' bấm-để-chọn; hộp cắt chỉ một bản dùng chung; bàn biên tập 0 chỗ kéo-thả; bản build theo kịp src',
};
console.log(JSON.stringify(out, null, 1));
if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }

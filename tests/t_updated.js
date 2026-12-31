/* ============================================================================
   t_updated.js · “NGÀY CẬP NHẬT” PHẢI LÀ NGÀY THẬT, THEO GIỜ VIỆT NAM
   ----------------------------------------------------------------------------
   Người dùng báo: “t up truyện hqua nhưng lúc lên xem thì nó ko hiện lên ngày
   cập nhật hôm nay mà vẫn hiện ngày cũ”, và “check lại số liệu cập nhật trên
   trang, ngày tháng này kia”.

   Lỗi có HAI tầng, bài này khoá cả hai:

   1) WORKER ghi ngày (tests/t_worker.mjs, khối 11d): `updated` chỉ được gán ở
      đường nhập từ Blogger; lưu chương qua /admin không đụng tới ⇒ trang chủ
      vẫn hiện ngày cũ. Nay số chương đọc được TĂNG là ngày nhảy.

   2) WEB đọc/in ngày (bài này): `updated` là NGÀY theo giờ Việt Nam
      ('YYYY-MM-DD' = 00:00 +07:00). Bản cũ để JS hiểu thành 00:00 UTC rồi in
      theo múi giờ máy người đọc ⇒
        · máy đặt UTC-x in lùi 1 ngày (đăng hôm nay, hiện hôm qua);
        · “thời gian trước” lệch nửa ngày: đăng 1 giờ sáng hôm nay vẫn hiện
          “1 ngày trước” như chương của hôm qua;
        · nhãn “MỚI” so mili-giây giữa các bộ lệch múi giờ.
      Nay mọi chỗ in ngày dùng chung dayMs()/dateVN()/timeAgo() theo UTC+7,
      và trang tự đối chiếu số chương (reconcileCount) cũng đẩy `updated` lên
      hôm nay khi số chương thật tăng — máy người đọc còn registry cũ trong
      localStorage/cache SW thì ngày trên thẻ truyện vẫn phải đúng.

   Chạy:  node tests/t_updated.js        (mọi khoá "errors*" phải là [])
   ========================================================================== */
const { page, dataFetch } = require('./mk');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { pathToFileURL } = require('url');
const bad = [];
const ok = (cond, msg, got) => { if (!cond) bad.push(msg + (got === undefined ? '' : '  («' + got + '»)')); };

/* “hôm nay” theo giờ Việt Nam — cùng công thức với worker/cms.js (vnDay) */
const vnToday = (ms) => new Date((ms == null ? Date.now() : ms) + 7 * 3600000).toISOString().slice(0, 10);
const vnDayAgo = (n) => vnToday(Date.now() - n * 86400000);
const ddmm = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const ddmmyyyy = (iso) => ddmm(iso) + '/' + iso.slice(0, 4);

/* registry giả: 1 bộ “third-person” với ngày `updated` cho trước */
/* `giuTrongRail`: đẩy MỌI bộ khác về một ngày rất cũ để bộ đang thử chắc chắn nằm
   trong 8 dòng “Mới cập nhật”. Cần từ 06/12/2026: rail chỉ vẽ 8 dòng (renderNew
   .slice(0, 8)) trong khi dữ liệu thật có 8 bộ cập nhật trong 4 ngày gần nhất, nên
   một bộ ngày 20/09 rớt khỏi danh sách — bài kiểm cũ tưởng là lỗi định dạng ngày. */
function registryWith(updated, chapters, giuTrongRail) {
  const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/registry.json'), 'utf8'));
  const n = reg.lib.find((x) => x.slug === 'third-person');
  n.updated = updated;
  /* 06/12/2026 — `third-person` có `updatedAt` (ISO, giờ phút) cũ hơn hẳn ngày
     mình vừa gán. cz-app.js so bằng upMs = max(updatedAt, dayMs(updated)), nên
     gán `updated` mà để `updatedAt` cũ thì bộ cập nhật 2026-09-20 vẫn bị coi là
     "hôm nay" (updatedAt 2026-11-xx). Bài kiểm phải xoá mốc giờ đó. */
  delete n.updatedAt;
  if (chapters != null) n.chapters = chapters;
  if (giuTrongRail) {
    (reg.lib || []).forEach((x) => {
      if (x === n) return;
      x.updated = '2020-01-01';
      delete x.updatedAt;
    });
  }
  return reg;
}
function apiFor(reg) {
  return (m) => {
    if (m.startsWith('/api/registry')) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reg), text: () => Promise.resolve('x') });
    }
    return undefined;
  };
}
const text = (doc, sel) => { const e = doc.querySelector(sel); return e ? e.textContent.replace(/\s+/g, ' ').trim() : '<null>'; };

(async () => {
  const out = {};

  /* ---------- 1. ĐỊNH DẠNG NGÀY: độc lập với múi giờ máy ---------- */
  {
    const p = page('index.html', { config: { CZ_API: 'https://cms.test' }, fetch: dataFetch({ apiBase: 'https://cms.test', api: apiFor(registryWith('2026-09-29')) }) });
    await wait(1200);
    const CZ = p.win.CZ;
    out.dinhDang = {
      homNay: vnToday(),
      dateVN: CZ.dateVN('2026-11-20'),
      dateVN_iso: CZ.dateVN('2026-11-20T00:00:00+07:00'),
      dateVN_rong: CZ.dateVN(''),
      timeAgo_homNay: CZ.timeAgo(vnToday()),
      timeAgo_homQua: CZ.timeAgo(vnDayAgo(1)),
      timeAgo_5ngay: CZ.timeAgo(vnDayAgo(5)),
      timeAgo_cu: CZ.timeAgo('2026-05-29'),
    };
    ok(CZ.dateVN('2026-11-20') === '20/11/2026', 'dateVN: NGÀY phải in đúng ngày đã lưu, không lùi theo múi giờ máy', CZ.dateVN('2026-11-20'));
    ok(CZ.dateVN('2026-11-20T00:00:00+07:00') === '20/11/2026', 'dateVN: dạng ISO +07:00 phải ra cùng ngày', CZ.dateVN('2026-11-20T00:00:00+07:00'));
    ok(CZ.dateVN('') === '—', 'dateVN: chuỗi rỗng phải là “—”', CZ.dateVN(''));
    ok(CZ.timeAgo(vnToday()) === 'hôm nay', 'timeAgo: ngày hôm nay (giờ VN) phải là “hôm nay”, không phải “x ngày trước”', CZ.timeAgo(vnToday()));
    ok(CZ.timeAgo(vnDayAgo(1)) === 'hôm qua', 'timeAgo: ngày hôm qua phải là “hôm qua”', CZ.timeAgo(vnDayAgo(1)));
    ok(CZ.timeAgo(vnDayAgo(5)) === '5 ngày trước', 'timeAgo: 5 ngày trước là “5 ngày trước”', CZ.timeAgo(vnDayAgo(5)));
    ok(CZ.timeAgo('2026-05-29') === '29/05', 'timeAgo: quá 30 ngày thì in ngày/tháng', CZ.timeAgo('2026-05-29'));
    out.errors0 = p.errors.slice(0, 5);
    ok(p.errors.length === 0, 'trang chủ chạy không lỗi JS', p.errors.slice(0, 2).join(' | '));
    p.win.close();
  }

  /* ---------- 2. TRANG CHỦ: mục “Mới cập nhật” in đúng ngày ---------- */
  {
    /* 3 mốc: hôm nay · hôm qua · một ngày cũ nhưng vẫn nằm trong 12 dòng
       “Mới cập nhật” (bộ cũ hơn sẽ rớt khỏi danh sách — không phải lỗi) */
    const OLD_DAY = '2026-09-20';
    const cases = [
      { updated: vnToday(), want: 'hôm nay', nhan: 'hôm nay' },
      { updated: vnDayAgo(1), want: 'hôm qua', nhan: 'hôm qua' },
      { updated: OLD_DAY, want: ddmm(OLD_DAY), nhan: 'ngày cũ', giuTrongRail: true },
    ];
    out.trangChu = [];
    for (const c of cases) {
      const p = page('index.html', { config: { CZ_API: 'https://cms.test' }, fetch: dataFetch({ apiBase: 'https://cms.test', api: apiFor(registryWith(c.updated, null, c.giuTrongRail)) }) });
      await wait(1400);
      /* chỉ đọc ĐÚNG dòng của bộ đang thử (rail còn 11 bộ khác) */
      const link = [...p.doc.querySelectorAll('#newRail a')].find((a) => /Third Person/.test(a.textContent || ''));
      const row = link ? link.textContent.replace(/\s+/g, ' ').trim() : '<không thấy dòng Third Person>';
      const got = /hôm nay/.test(row) ? 'hôm nay' : /hôm qua/.test(row) ? 'hôm qua'
        : ((row.match(/(\d{2})\/(\d{2})/) || []).slice(1, 3).join('/') || '<không thấy>');
      out.trangChu.push({ updated: c.updated, got, row: row.slice(0, 60) });
      ok(got === c.want, 'trang chủ/“Mới cập nhật”: bộ cập nhật ' + c.nhan + ' phải hiện “' + c.want + '”', got);
      ok(p.errors.length === 0, 'trang chủ (' + c.nhan + ') chạy không lỗi JS', p.errors.slice(0, 2).join(' | '));
      p.win.close();
    }
  }

  /* ---------- 3. TRANG TRUYỆN: tab Thông tin + khối tiêu đề in đúng ngày ---------- */
  {
    for (const c of [{ updated: vnToday(), want: ddmmyyyy(vnToday()), nhan: 'hôm nay' },
                     { updated: '2026-09-29', want: '29/09/2026', nhan: 'ngày cũ' }]) {
      const p = page('truyen.html', {
        url: 'https://ssochuz.pages.dev/truyen/third-person/',
        config: { CZ_API: 'https://cms.test' },
        fetch: dataFetch({ apiBase: 'https://cms.test', api: apiFor(registryWith(c.updated)) }),
      });
      await wait(1600);
      const stat = text(p.doc, '#shero .stat');
      const info = text(p.doc, '#storyInfo');
      out['truyen_' + (c.updated === vnToday() ? 'homNay' : 'cu')] = { stat: stat.slice(0, 60), info: info.slice(0, 120) };
      ok(stat.indexOf(c.want) >= 0, 'trang truyện/khối tiêu đề: “Cập nhật” phải là ' + c.want + ' (' + c.nhan + ')', stat.slice(0, 60));
      ok(info.indexOf(c.want) >= 0, 'trang truyện/tab Thông tin: “Cập nhật” phải là ' + c.want + ' (' + c.nhan + ')', info.slice(0, 120));
      ok(p.errors.length === 0, 'trang truyện (' + c.nhan + ') chạy không lỗi JS', p.errors.slice(0, 2).join(' | '));
      p.win.close();
    }
  }

  /* ---------- 4. MÁY CÒN REGISTRY CŨ: số chương thật tăng ⇒ ngày cũng phải nhảy ----------
     Người đọc có sẵn registry cũ trong localStorage/cache của service worker:
     số chương trang tự đối chiếu được (reconcileCount) — trước đây ngày thì
     không, nên thẻ truyện hiện “42 chương” mà ngày vẫn của tháng trước. */
  {
    const OLD = '2026-01-15';
    const p = page('index.html', {
      config: { CZ_API: 'https://cms.test' },
      fetch: dataFetch({ apiBase: 'https://cms.test', api: apiFor(registryWith(OLD, 41)) }),
    });
    await wait(1200);
    const CZ = p.win.CZ;
    const truoc = (CZ.findLib('third-person') || {}).updated;
    CZ.reconcileCount('third-person', 42);       /* kho chương thật có 42 chương */
    const sau = (CZ.findLib('third-person') || {}).updated;
    out.reconcile = { truoc, sau, homNay: vnToday(), chuong: (CZ.findLib('third-person') || {}).chapters };
    ok(truoc === OLD, 'reconcile: trước khi đối chiếu, ngày là ngày cũ trong registry', truoc);
    ok(sau === vnToday(), 'reconcile: số chương thật TĂNG ⇒ ngày cập nhật phải lên hôm nay (giờ VN)', sau);
    ok((CZ.findLib('third-person') || {}).chapters === 42, 'reconcile: số chương vẫn đúng 42', (CZ.findLib('third-person') || {}).chapters);
    /* đối chiếu lại (không tăng) thì KHÔNG đẩy ngày của bộ khác/không đổi gì */
    const reg2 = registryWith('2026-01-15', 42);
    ok((CZ.findLib('third-person') || {}).updated === vnToday(), 'reconcile: giữ nguyên ngày mới sau khi đã đẩy', (CZ.findLib('third-person') || {}).updated);
    out.errors1 = p.errors.slice(0, 5);
    ok(p.errors.length === 0, 'reconcile: trang chạy không lỗi JS', p.errors.slice(0, 2).join(' | '));
    p.win.close();
  }

  /* ---------- 5. NGUỒN DỮ LIỆU: worker + admin dùng CÙNG một “hôm nay” ---------- */
  {
    const cms = fs.readFileSync(path.join(ROOT, 'worker/cms.js'), 'utf8');
    const real = fs.readFileSync(path.join(ROOT, 'admin-real.js'), 'utf8');
    const bk = fs.readFileSync(path.join(ROOT, 'src/admin/utils/books.js'), 'utf8');
    ok(/function vnDay\(ms\)[\s\S]{0,200}\+ 7 \* 3600000/.test(cms), 'worker: phải có vnDay() cộng 7 giờ (UTC+7) để tính ngày Việt Nam');
    ok(/function bumpUpdated/.test(cms), 'worker: phải có bumpUpdated() ghi ngày khi có chương mới');
    ok(/liveBefore/.test(cms), 'worker: syncCountToRegistry phải nhận số chương TRƯỚC khi lưu để biết “vừa có chương mới”');
    ok(/Date\.now\(\) \+ 7 \* 3600000/.test(real), 'admin-real.js: today() phải theo giờ Việt Nam');
    ok(/Date\.now\(\) \+ 7 \* 3600000/.test(bk), 'src/admin/utils/books.js: today() phải theo giờ Việt Nam');
    /* source đã đổi (PR #230): bộ MỚI (base rỗng) mới ghi ngày hôm nay — bộ cũ
       thiếu ngày giữ thiếu để không “bịa vừa cập nhật”; vẫn giữ nguyên ngày cũ
       cho bộ đã có ngày. */
    ok(/out\.updated = m\.updated \|\| out\.updated \|\| \(\(base && base\.slug\) \? '' : today\(\)\)/.test(real),
      'admin: sửa mô tả/ảnh bìa KHÔNG được gán lại ngày cập nhật hôm nay');
    out.nguon = { worker: /vnDay/.test(cms), admin: /Date\.now\(\) \+ 7 \* 3600000/.test(real) };
  }

  /* ---------- 6. MỌI MỐC “HÔM NAY” TRÊN GIAO DIỆN LÀ HÔM NAY Ở VIỆT NAM ----------
     Lịch ra chương (tuần bắt đầu thứ 2) và đầu trang bốc bài đều từng đọc
     getDate()/getDay() của GIỜ MÁY ⇒ máy đặt múi giờ khác thấy sai thứ/ngày. */
  {
    const p = page('index.html', { config: { CZ_API: 'https://cms.test' }, fetch: dataFetch({ apiBase: 'https://cms.test', api: apiFor(registryWith(vnToday())) }) });
    await wait(1200);
    const CZ = p.win.CZ;
    const now = new Date();
    const vn = CZ.vnNow ? CZ.vnNow() : null;
    ok(!!vn && vn.getTime() - now.getTime() > 6 * 3600e3 && vn.getTime() - now.getTime() < 8 * 3600e3,
      'CZ.vnNow(): mốc phải lệch giờ máy đúng +7 giờ (để getDate() ra lịch Việt Nam)', vn && (vn.getTime() - now.getTime()));
    if (vn) {
      ok(vn.getUTCDate() === Number(vnToday().slice(8, 10)), 'CZ.vnNow(): ngày đọc ra phải khớp vnToday()');
    }
    /* 06/12/2026: khối lịch ra chương (renderSched) đã tách sang src/cz-sched.js
       để cz-home.js rời mức 99% trần 35 kB ⇒ phép kiểm "tuần tính theo giờ VN"
       phải soi ĐÚNG tệp đang dựng lịch, không phải tệp cũ. */
    const sched = fs.readFileSync(path.join(ROOT, 'src/cz-sched.js'), 'utf8');
    ok(/CZ\.vnNow/.test(sched), 'lịch ra chương (src/cz-sched.js): tuần phải tính theo CZ.vnNow() (giờ VN)');
    /* khoá chống đếm trùng lượt đọc: cùng mốc ngày với thống kê của Worker */
    out.mocGioVN = { vnNow: vn && (vn.getTime() - now.getTime()), vnToday: vnToday() };
    const app = fs.readFileSync(path.join(ROOT, 'src/cz-app.js'), 'utf8');
    ok(/ssochuz-viewsent-' \+ slug \+ '-' \+ vnToday\(\)/.test(app),
      'reportView: khoá chống đếm trùng phải theo NGÀY VIỆT NAM (vnToday), không theo ngày máy');
    ok(p.errors.length === 0, 'trang chủ (mốc giờ VN) chạy không lỗi JS', p.errors.slice(0, 2).join(' | '));
    p.win.close();
  }

  /* ---------- 7. ADMIN: ghi registry KHÔNG được kéo lùi ngày Worker vừa bump ---------- */
  {
    const real = fs.readFileSync(path.join(ROOT, 'admin-real.js'), 'utf8');
    const main = fs.readFileSync(path.join(ROOT, 'src/admin/main.jsx'), 'utf8');
    const bk = fs.readFileSync(path.join(ROOT, 'src/admin/utils/books.js'), 'utf8');
    ok(/function mergeNewerUpdated/.test(real) && /function putRegistryLatest/.test(real),
      'admin-real.js: writeRegistry phải đọc registry mới nhất từ KV rồi hợp nhất NGÀY trước khi ghi');
    ok(/putRegistryLatest\(next\)/.test(real), 'admin-real.js: writeRegistry phải đi qua putRegistryLatest');
    ok(/mergeNewerUpdated/.test(main), 'admin v2: writeRegistry phải hợp nhất ngày mới từ KV trước khi ghi');
    ok(/export function mergeNewerUpdated/.test(bk), 'src/admin/utils/books.js: phải có mergeNewerUpdated()');
    ok(/out\.updated = values\.updated \|\| out\.updated \|\| today\(\)/.test(bk),
      'admin v2 metaFromForm: form không có ô ngày thì KHÔNG được gán lại hôm nay');
    ok(/function daysSince[\s\S]{0,400}\+07:00/.test(fs.readFileSync(path.join(ROOT, 'src/admin/utils/format.js'), 'utf8')),
      'admin “Sắp ra mắt > 45 ngày”: daysSince phải parse ngày theo +07:00, không nửa đêm máy');
    const cms = fs.readFileSync(path.join(ROOT, 'worker/cms.js'), 'utf8');
    ok(/updated: vnDay\(\), source: blog/.test(cms), 'worker: nhãn ngày của khối lịch ra chương phải là vnDay() (giờ VN)');
    /* ĐƠN VỊ: registry RAM (ngày cũ) gặp KV (ngày mới) ⇒ ngày phải TIẾN, và
       sửa tay của chủ trang (countLabel) không bị KV đè. */
    const merged = await import(pathToFileURL(path.join(ROOT, 'src/admin/utils/books.js')).href);
    const next = { lib: [{ slug: 'a', updated: '2026-01-15', countLabel: '40/40' }, { slug: 'b', updated: '2026-12-01' }] };
    const cur = { lib: [{ slug: 'a', updated: '2026-11-20', countLabel: '41/41' }] };
    merged.mergeNewerUpdated(next, cur);
    ok(next.lib[0].updated === '2026-11-20', 'mergeNewerUpdated: phải lấy ngày MỚI HƠN của KV', next.lib[0].updated);
    ok(next.lib[0].countLabel === '40/40', 'mergeNewerUpdated: không được đè nhãn chương admin vừa sửa', next.lib[0].countLabel);
    ok(next.lib[1].updated === '2026-12-01', 'mergeNewerUpdated: bộ ngày mới hơn của admin phải giữ nguyên (ngày chỉ tiến)', next.lib[1].updated);
    const older = { lib: [{ slug: 'a', updated: '2026-12-31' }] };
    merged.mergeNewerUpdated(older, cur);
    ok(older.lib[0].updated === '2026-12-31', 'mergeNewerUpdated: KV cũ hơn thì KHÔNG được kéo lùi', older.lib[0].updated);
    ok(merged.mergeNewerUpdated({ lib: [] }, null) !== undefined, 'mergeNewerUpdated: thiếu bản KV thì trả nguyên bản gửi lên, không ném lỗi');
    out.adminGhi = { nextA: next.lib[0].updated, nhan: next.lib[0].countLabel, nextB: next.lib[1].updated, luiKhiKVCu: older.lib[0].updated };
  }

  /* ---------- 8. GIỜ LÊN SÓNG (updatedAt): vừa Xuất bản là lên ĐẦU, giờ in đúng ----
     Người dùng báo: “t muốn vừa xuất bản chương mới là nó lên liền lun, ko lỗi
     ngày này kia”. `updated` chỉ là NGÀY nên hai bộ cùng ngày từng bị sắp theo
     SỐ CHƯƠNG — bấm Xuất bản mà mục chưa lên đầu. Worker nay ghi thêm
     `updatedAt` (ISO, giờ-phút thật lúc lên sóng — xem bumpUpdated), web sắp theo
     mốc đó và in “vừa xong / N giờ trước”. */
  {
    const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
    const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/registry.json'), 'utf8'));
    const set = (slug, fields) => Object.assign(reg.lib.find((x) => x.slug === slug), fields);
    /* 3 bộ cùng xuất bản: pls-love VỪA XUẤT BẢN (5 phút), third-person 2,5 giờ
       trước (cùng ngày, NHIỀU chương hơn — luật cũ sẽ để nó lên đầu), và
       buy-my-boss hôm qua (không có updatedAt — dữ liệu cũ).
       `updated` PHẢI là ngày VN của chính mốc updatedAt (đúng thứ Worker ghi —
       xem bumpUpdated), nếu gán bừa “hôm nay” thì mốc rơi qua nửa đêm sẽ tự
       mâu thuẫn với updatedAt. */
    const t3 = iso(2.5 * 3600e3), t5 = iso(5 * 60e3);
    set('third-person', { updated: vnToday(Date.parse(t3)), updatedAt: t3 });
    set('pls-love', { updated: vnToday(Date.parse(t5)), updatedAt: t5 });
    set('buy-my-boss', { updated: vnDayAgo(1) });
    const p = page('index.html', {
      config: { CZ_API: 'https://cms.test' },
      fetch: dataFetch({ apiBase: 'https://cms.test', api: (m) => (m.startsWith('/api/registry')
        ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reg), text: () => Promise.resolve('x') })
        : undefined) }),
    });
    await wait(1400);
    const CZ = p.win.CZ;

    /* --- thứ tự trên “Mới cập nhật”: mới LÊN SÓNG trước, không theo số chương */
    const links = [...p.doc.querySelectorAll('#newRail a')];
    const at = (slug) => links.findIndex((a) => (a.getAttribute('href') || '').indexOf('/' + slug + '/') >= 0);
    const featHref = (p.doc.querySelector('#postTop .poster5 .ptt') || {}).getAttribute
      ? p.doc.querySelector('#postTop .poster5 .ptt').getAttribute('href') : '';
    out.gioLenSong = {
      feat: featHref, viTri: { pls: at('pls-love'), third: at('third-person'), boss: at('buy-my-boss') },
      dong3: (links[at('third-person')] || {}).textContent, dongBoss: (links[at('buy-my-boss')] || {}).textContent,
    };
    ok(/pls-love/.test(featHref || ''), 'lên sóng: bộ VỪA XUẤT BẢN (kể cả ít chương) phải là tấm NÊU BẬT đầu mục', featHref);
    ok(at('pls-love') < at('third-person') && at('third-person') < at('buy-my-boss'),
      'lên sóng: thứ tự phải là 5 phút trước → 2,5 giờ trước → hôm qua (KHÔNG nhảy theo số chương)',
      'pls=' + at('pls-love') + ' third=' + at('third-person') + ' boss=' + at('buy-my-boss'));

    /* --- giờ in ra đúng mốc “vừa xong / N giờ trước / hôm qua” */
    const rowText = (slug) => ((links[at(slug)] || {}).textContent || '').replace(/\s+/g, ' ').trim();
    ok(/vừa xong/.test(rowText('pls-love')), 'lên sóng: vừa xuất bản 5 phút phải hiện “vừa xong”', rowText('pls-love').slice(0, 60));
    ok(/2 giờ trước/.test(rowText('third-person')), 'lên sóng: 2,5 giờ trước phải hiện “2 giờ trước” (không phải “hôm nay” mơ hồ)', rowText('third-person').slice(0, 60));
    ok(/hôm qua/.test(rowText('buy-my-boss')), 'lên sóng: dữ liệu cũ (chỉ có ngày) vẫn hiện “hôm qua”', rowText('buy-my-boss').slice(0, 60));

    /* --- đơn vị: upMs / upAt / byRecent / timeAgo(giờ) */
    ok(CZ.upMs({ updatedAt: iso(60e3) }) > CZ.upMs({ updated: vnDayAgo(3) }),
      'upMs: updatedAt phải thắng ngày `updated` cũ (mốc giờ thật)', CZ.upMs({ updatedAt: iso(60e3) }));
    ok(CZ.upMs({ updated: '2099-12-31' }) > CZ.upMs({ updatedAt: new Date().toISOString(), updated: vnToday() }),
      'upMs: bản ghi `updated` tương lai (nhập tay) vẫn đứng trước, không bị kéo lùi');
    ok(CZ.upAt({ updatedAt: iso(60e3), updated: vnDayAgo(3) }).indexOf('T') > 0, 'upAt: có updatedAt thì đưa mốc GIỜ vào timeAgo');
    ok(CZ.upAt({ updated: vnDayAgo(3) }) === vnDayAgo(3), 'upAt: thiếu updatedAt thì dùng ngày `updated`');
    ok(CZ.byRecent({ chapters: 1, updatedAt: iso(60e3) }, { chapters: 99, updatedAt: iso(2 * 3600e3) }) < 0,
      'byRecent: cùng ngày, ít chương nhưng lên sóng SAU vẫn xếp TRƯỚC');
    ok(CZ.timeAgo(iso(30 * 60e3)) === 'vừa xong', 'timeAgo(giờ): dưới 1 giờ phải là “vừa xong”', CZ.timeAgo(iso(30 * 60e3)));
    ok(CZ.timeAgo(iso(2.5 * 3600e3)) === '2 giờ trước', 'timeAgo(giờ): 2,5 giờ trước phải là “2 giờ trước”', CZ.timeAgo(iso(2.5 * 3600e3)));
    ok(CZ.timeAgo(vnDayAgo(3) + 'T12:00:00.000Z') === '3 ngày trước', 'timeAgo(giờ): mốc có giờ quá 1 ngày vẫn đếm theo ngày LỊCH VN', CZ.timeAgo(vnDayAgo(3) + 'T12:00:00.000Z'));

    /* --- máy còn registry cũ: reconcileCount cũng phải đẩy MỐC GIỜ */
    CZ.reconcileCount('pls-love', 72);
    const pl = CZ.findLib('pls-love');
    ok(/^\d{4}-\d{2}-\d{2}T/.test(String((pl || {}).updatedAt || '')), 'reconcile: đối chiếu số chương tăng phải ghi thêm updatedAt (ISO)', (pl || {}).updatedAt);

    out.errors3 = p.errors.slice(0, 5);
    ok(p.errors.length === 0, 'trang chủ (giờ lên sóng) chạy không lỗi JS', p.errors.slice(0, 2).join(' | '));
    p.win.close();
  }

  /* ---------- 7. SỐ ĐÃ NHỚ TRONG MÁY KHÔNG ĐƯỢC ĐÈ SỐ MỚI CỦA WORKER ----------
     Lỗi chủ trang báo 31/12: “truyện update xong hết mà trang chủ vẫn hiện số
     cũ mấy tuần trước, phải bấm vào truyện cho load xong quay lại mới đúng”.
     Nguyên nhân: norm() lấy `ssochuz-realcounts` (số thật đối chiếu lần cuối
     mở truyện, lưu TRƠN không mốc giờ) đè registry mãi mãi — mở truyện lúc 41
     chương thì trang chủ kẹt 41 kể cả khi Worker đã lên 42. Nay mỗi dòng nhớ
     là {n, t} và chỉ thắng khi t muộn hơn mốc bộ lên chương mới nhất (upMs);
     bản trơn cũ hết hạn ngay. Kèm: trang chủ quay lại bằng Back (pageshow
     persisted) tự hỏi lại registry thay vì giữ bản cũ trong bộ nhớ. */
  {
    const now7 = Date.now();
    const iso7 = (ms) => new Date(ms).toISOString();
    const cases7 = [
      { nhan: 'bản trơn cũ (số 41 tuần trước)', seed: { 'third-person': 41 }, want: 42 },
      { nhan: 'đối chiếu TRƯỚC mốc lên chương mới', seed: { 'third-person': { n: 41, t: now7 - 7 * 86400e3 } }, want: 42 },
      { nhan: 'đối chiếu SAU mốc lên sóng (registry ảo 42, thật 41)', seed: { 'third-person': { n: 41, t: now7 } }, want: 41 },
      { nhan: 'chưa từng đối chiếu', seed: {}, want: 42 },
    ];
    out.nhoSoCu = [];
    for (const c7 of cases7) {
      const reg7 = registryWith(vnToday(), 42);
      reg7.lib.find((x) => x.slug === 'third-person').updatedAt = iso7(now7 - 3600e3);
      const p7 = page('index.html', {
        config: { CZ_API: 'https://cms.test' },
        fetch: dataFetch({ apiBase: 'https://cms.test', api: apiFor(reg7) }),
        setup(win) { win.localStorage.setItem('ssochuz-realcounts', JSON.stringify(c7.seed)); },
      });
      await wait(1400);
      const got7 = (p7.win.CZ.findLib('third-person') || {}).chapters;
      out.nhoSoCu.push({ nhan: c7.nhan, got: got7, want: c7.want });
      ok(got7 === c7.want, 'số nhớ trong máy [' + c7.nhan + '] ⇒ trang chủ hiện ' + c7.want + ' (đang hiện ' + got7 + ')', got7);
      ok(p7.errors.length === 0, 'số nhớ trong máy [' + c7.nhan + ']: trang chạy không lỗi JS', p7.errors.slice(0, 2));
      p7.win.close();
    }

    /* reconcileCount ghi dạng {n,t}; nơi khác vừa ghi cùng kho thì trang này
       đọc lại ngay, không kẹt bản đã nhớ trong bộ nhớ (ca Back/bfcache). */
    const reg7b = registryWith(vnToday(), 42);
    reg7b.lib.find((x) => x.slug === 'third-person').updatedAt = iso7(now7 - 3600e3);
    const p7b = page('index.html', { config: { CZ_API: 'https://cms.test' }, fetch: dataFetch({ apiBase: 'https://cms.test', api: apiFor(reg7b) }) });
    await wait(1400);
    const CZ7 = p7b.win.CZ;
    CZ7.reconcileCount('third-person', 43);
    const stored7 = JSON.parse(p7b.win.localStorage.getItem('ssochuz-realcounts') || '{}');
    const entry7 = stored7['third-person'] || {};
    ok(entry7.n === 43 && entry7.t > 0, 'reconcile: số nhớ mới phải là {n,t} kèm mốc giờ đối chiếu', p7b.win.localStorage.getItem('ssochuz-realcounts'));
    ok((CZ7.findLib('third-person') || {}).chapters === 43, 'reconcile: số vừa đối chiếu phải hiện ngay 43', (CZ7.findLib('third-person') || {}).chapters);
    p7b.win.localStorage.setItem('ssochuz-realcounts', JSON.stringify({ 'third-person': { n: 44, t: Date.now() } }));
    CZ7._setLib();
    ok((CZ7.findLib('third-person') || {}).chapters === 44, 'realcounts: nơi khác vừa ghi thì đọc lại, không kẹt số cũ trong bộ nhớ', (CZ7.findLib('third-person') || {}).chapters);
    out.errors7 = p7b.errors.slice(0, 5);
    ok(p7b.errors.length === 0, 'reconcile/đọc lại realcounts: trang chạy không lỗi JS', p7b.errors.slice(0, 2));
    p7b.win.close();

    /* quay lại trang chủ bằng Back (pageshow persisted) ⇒ tự hỏi lại registry */
    const reg7c = registryWith(vnToday(), 42);
    reg7c.lib.find((x) => x.slug === 'third-person').updatedAt = iso7(now7 - 3600e3);
    let regCalls7 = 0;
    const api7 = (m) => {
      if (m.startsWith('/api/registry')) {
        regCalls7++;
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reg7c), text: () => Promise.resolve('x') });
      }
      return undefined;
    };
    const p7c = page('index.html', { config: { CZ_API: 'https://cms.test' }, fetch: dataFetch({ apiBase: 'https://cms.test', api: api7 }) });
    await wait(1400);
    const before7 = regCalls7;
    const n7c = reg7c.lib.find((x) => x.slug === 'third-person');
    n7c.chapters = 45;
    n7c.updatedAt = iso7(Date.now());
    const ev7 = new p7c.win.Event('pageshow');
    ev7.persisted = true;
    p7c.win.dispatchEvent(ev7);
    await wait(1500);
    const got7c = (p7c.win.CZ.findLib('third-person') || {}).chapters;
    out.quayLaiTrangChu = { regCallsTruoc: before7, regCallsSau: regCalls7, chuongHien: got7c };
    ok(regCalls7 > before7, 'quay lại trang chủ (Back): phải hỏi lại registry thay vì giữ bản cũ trong bộ nhớ', regCalls7 + '/' + before7);
    ok(got7c === 45, 'quay lại trang chủ (Back): số chương mới trên Worker phải hiện ngay (45)', got7c);
    ok(p7c.errors.length === 0, 'quay lại trang chủ: trang chạy không lỗi JS', p7c.errors.slice(0, 2));
    p7c.win.close();
  }

  out.errors2 = bad;
  console.log(JSON.stringify(out, null, 1));
  process.exit(bad.length ? 1 : 0);
})().catch((e) => {
  console.log(JSON.stringify({ errors0: ['bài kiểm ném lỗi: ' + (e && e.stack || e)] }, null, 1));
  process.exit(1);
});

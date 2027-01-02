/* ============================================================================
   t_poll_page.mjs · TRANG BÌNH CHỌN THẬT /khao-sat (cz-poll.js đã build)
   ----------------------------------------------------------------------------
   Bài API (t_poll_api.mjs) kiểm Worker; bài này kiểm CÁI TRANG nhìn thấy gì
   khi nối API đó, với fetch giả đúng hình dạng trả về của poll-hub/cms:
     1. nạp đợt đang mở → hiện đúng 3 thẻ ứng viên, bộ đếm tab 3/1, đồng hồ chạy
     2. bấm + dồn phiếu (2 cho bộ A, 1 cho bộ B) → stepper/khay đáy đúng số,
        mốc hết 3 phiếu khiến nút bộ còn lại báo "Đã hết 3 phiếu"; bấm − lui lại
     3. gửi phiếu → thẻ xác nhận + bảng xếp hạng mở (trước đó là thẻ niêm phong)
     4. ô đề xuất: gõ tên TRÙNG ứng viên (không hoa/thường) → gợi ý "Xem ngay" và
        khoá nút gửi; gõ tên đã có trên thư viện (không dấu) → "Đọc ngay"
     5. gửi đề xuất mới → bộ mới lên đầu danh sách, modal đóng
     6. tìm kiếm không dấu lọc đúng 1 bộ
     7. đợt trống (campaign null) → hiện trạng thái "chưa mở đợt", ẩn danh sách
   Chạy:  cd tests && node t_poll_page.mjs
   ========================================================================== */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { page } = require('./mk.js');

const fails = [];
const check = (name, cond) => { if (!cond) fails.push(name); };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
async function until(fn, tries = 80) {
  for (let i = 0; i < tries; i++) { if (fn()) return true; await tick(25); }
  return !!fn();
}
const ret = (body, ok = true, status = 200) => Promise.resolve({
  ok, status, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)),
});

const CAMPAIGN = {
  id: 'poll-2027-01', label: 'Đợt 01/2027', maxVotesPerUser: 3,
  endsAt: new Date(Date.now() + 3 * 86400000).toISOString(), ended: false, status: 'active',
};
const NOMINEES = [
  { id: 'n1', title: 'Reverse With Me', author: 'Tác giả A', coverUrl: '', source: 'library', needsEnrich: false, votes: null, hook: 'Hook A', synopsis: 'Văn án A', tags: ['Bách hợp'], year: 2024, isAdult: false, referenceUrl: '' },
  { id: 'n2', title: 'Whale Store xoxo', author: 'Tác giả B', coverUrl: 'https://img.test/w.jpg', source: 'library', needsEnrich: false, votes: null, hook: 'Hook B', synopsis: 'Văn án B', tags: [], year: 2025, isAdult: false, referenceUrl: '' },
  { id: 'n3', title: 'Truyện Cộng Đồng Mới', author: '', coverUrl: '', source: 'community', needsEnrich: true, votes: null, hook: '', synopsis: '', tags: [], year: null, isAdult: false, referenceUrl: '' },
];
const LIB = [{ title: 'Busaba Lạc Lối', status: 'Hoàn thành', url: '/truyen/busaba-lac-loi' }];

let voteBody = null;
function makeFetch(withCampaign, ended) {
  return (url, opt = {}) => {
    const u = String(url);
    if (u.includes('/api/poll/current')) {
      if (!withCampaign) {
        return ret({ ok: true, campaign: null, nominees: [], voterCount: 0, totalVotes: 0, showResults: false, myBallot: null, existingLibraryTitles: LIB });
      }
      if (ended) {
        const votes = { n1: 1, n2: 9, n3: 5 };
        return ret({
          ok: true,
          campaign: { ...CAMPAIGN, ended: true, endsAt: new Date(Date.now() - 86400000).toISOString() },
          nominees: NOMINEES.map((n) => ({ ...n, votes: votes[n.id] || 0 })),
          voterCount: 15, totalVotes: 15, showResults: true, myBallot: null, existingLibraryTitles: LIB,
        });
      }
      return ret({
        ok: true, campaign: CAMPAIGN, nominees: NOMINEES, voterCount: 12, totalVotes: 0,
        showResults: false, myBallot: null, existingLibraryTitles: LIB,
      });
    }
    if (u.includes('/api/poll/vote')) {
      voteBody = JSON.parse(opt.body || '{}');
      const votes = { n1: 5, n2: 3, n3: 1 };
      return ret({
        ok: true, campaign: CAMPAIGN,
        nominees: NOMINEES.map((n) => ({ ...n, votes: votes[n.id] || 0 })),
        voterCount: 13, totalVotes: 9, showResults: true,
      });
    }
    if (u.includes('/api/poll/nominate')) {
      const b = JSON.parse(opt.body || '{}');
      return ret({
        ok: true,
        nominee: { id: 'n9', title: b.title, author: '', coverUrl: '', source: 'community', needsEnrich: true, votes: 0, hook: '', synopsis: '', tags: [], year: null, isAdult: false, referenceUrl: '' },
      });
    }
    return ret({ ok: false, error: 'không có đường này trong test' }, false, 404);
  };
}

function loadPage(withCampaign, ended) {
  return page('khao-sat.html', {
    url: 'https://ssochuz.pages.dev/khao-sat',
    fetch: makeFetch(withCampaign, ended),
  });
}

/* ---------- ca 1: đợt đang mở ---------- */
{
  const { doc, errors } = loadPage(true);
  const okLoad = await until(() => doc.querySelectorAll('#bookGrid [data-card-id]').length === 3);
  check('1. hiện 3 thẻ ứng viên', okLoad);
  check('1. danh sách không bị ẩn', doc.getElementById('danh-sach').hidden === false);
  check('1. khối chưa-mở-đợt bị ẩn', doc.getElementById('noCampaign').hidden === true);
  check('1. thẻ niêm phong kết quả trước khi bầu', !!doc.querySelector('#rankingCard .sealed-card'));
  const counts = [...doc.querySelectorAll('[data-filter-count]')].map((e) => e.textContent);
  check('1. đếm tab 3/1 (' + counts.join('/') + ')', counts[0] === '3' && counts[1] === '1');
  check('1. đồng hồ đếm ngược chạy', /Còn \d+ ngày/.test(doc.getElementById('countdownText').textContent));
  check('1. nhãn công bố ẩn khi đợt chưa kết thúc', doc.getElementById('resultsEyebrow').hidden === true);
  /* 31/12/2026: logo + footer CHUẨN SITE (ảnh khoá chữ assets/brand + chân trang
     .ftr của mountFooter) — khoá lại để không trượt về wordmark chữ tự chế. */
  const topLogo = doc.querySelector('.poll-topbar .logo .mark');
  check('1. logo topbar là ảnh chuẩn site', !!topLogo && topLogo.getAttribute('src') === '/assets/brand/ssochuz-logo.png'
    && topLogo.getAttribute('alt') === 'ssochuz library');
  const ftr = doc.querySelector('footer.ftr');
  check('1. footer chuẩn .ftr + câu cảm ơn + bản quyền', !!ftr
    && /Cảm ơn bạn đã ủng hộ/.test(ftr.querySelector('.ft-note')?.textContent || '')
    && /© \d{4} ssochuz library/.test(ftr.querySelector('.ft-copy')?.textContent || ''));
  const ftrHrefs = [...ftr.querySelectorAll('.ft-links a')].map((a) => a.getAttribute('href') || '');
  check('1. footer đủ 4 liên kết thật (FB/bình chọn/MebMarket/MoMo)', ftrHrefs.length === 4
    && ftrHrefs[0].includes('facebook.com/profile.php?id=61592803761987')
    && ftrHrefs[1].includes('/khao-sat')
    && ftrHrefs[2].includes('mebmarket.com')
    && ftrHrefs[3].includes('me.momo.vn/'));

  const click = (sel) => { const el = doc.querySelector(sel); if (el) el.click(); return !!el; };
  /* dồn 2 phiếu cho n1 */
  click('#card-n1 [data-vote-inc="n1"]');
  click('#card-n1 [data-vote-inc="n1"]');
  await tick(40);
  check('1. stepper n1 hiện 2 phiếu', /2/.test(doc.querySelector('#card-n1 [data-vote-wrap]')?.textContent || ''));
  check('1. khay đáy hiện với 2 slot', doc.getElementById('voteTray').classList.contains('visible')
    && doc.querySelectorAll('#traySlots .tray-slot').length === 1);
  check('1. khay đếm 2/3', /Đã dùng 2 \/ 3 phiếu/.test(doc.getElementById('trayCounter').textContent));
  /* +1 cho n2 → đủ 3 */
  click('#card-n2 [data-vote-inc="n2"]');
  await tick(40);
  check('1. khay đếm 3/3', /Đã dùng 3 \/ 3 phiếu/.test(doc.getElementById('trayCounter').textContent));
  check('1. nút n3 báo hết phiếu', /Đã hết 3 phiếu/.test(doc.querySelector('#card-n3 [data-vote-wrap]')?.textContent || ''));
  /* bấm − lùi 1 phiếu ở n1 */
  click('#card-n1 [data-vote-dec="n1"]');
  await tick(40);
  check('1. lùi − về 2/3', /Đã dùng 2 \/ 3 phiếu/.test(doc.getElementById('trayCounter').textContent));

  /* gửi phiếu: qua hộp xác nhận */
  click('#submitVoteBtn');
  check('2. hộp xác nhận hiện trước khi gửi', doc.getElementById('confirmModal').classList.contains('open'));
  click('#doSubmitVoteBtn');
  const okVote = await until(() => !!doc.querySelector('#rankingCard .leader-card'));
  check('2. gửi phiếu xong bảng xếp hạng mở', okVote);
  check('2. thân POST đúng allocations', !!voteBody && voteBody.allocations && voteBody.allocations.n1 === 1 && voteBody.allocations.n2 === 1);
  check('2. thẻ xác nhận hiện', doc.getElementById('voteReceipt').hidden === false
    && /Đã gửi 2 phiếu/.test(doc.getElementById('voteReceipt').textContent));
  check('2. hạng 1 là Reverse With Me', (doc.querySelector('#rankingCard .leader-title')?.textContent || '').includes('Reverse With Me'));

  /* ô đề xuất: trùng ứng viên (khác hoa thường) */
  click('#openNominateBtn');
  const titleEl = doc.getElementById('nomTitleInput');
  const setTitle = (v) => { titleEl.value = v; titleEl.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true })); };
  setTitle('reverse with me');
  await tick(30);
  const hint = doc.getElementById('duplicateHint');
  check('3. trùng ứng viên → gợi ý Xem ngay + khoá nút', hint.hidden === false
    && /Xem ngay/.test(hint.textContent) && doc.getElementById('submitNominateBtn').disabled === true);
  /* trùng thư viện, gõ không dấu */
  setTitle('Busaba lac loi');
  await tick(30);
  check('3. trùng thư viện (không dấu) → Đọc ngay', hint.hidden === false && /Đọc ngay/.test(hint.textContent));
  /* tên mới → gửi được */
  setTitle('Truyện Mới Tinh');
  await tick(30);
  check('3. tên mới → không còn gợi ý trùng', hint.hidden === true && doc.getElementById('submitNominateBtn').disabled === false);
  doc.getElementById('nominateForm').dispatchEvent(new doc.defaultView.Event('submit', { bubbles: true, cancelable: true }));
  const okNom = await until(() => !!doc.getElementById('card-n9'));
  check('4. đề xuất mới lên danh sách', okNom);
  check('4. modal đề xuất đóng sau khi gửi', !doc.getElementById('nominateModal').classList.contains('open'));

  /* tìm kiếm không dấu */
  const searchEl = doc.getElementById('searchInput');
  searchEl.value = 'whale';
  searchEl.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
  await tick(250);
  const left = doc.querySelectorAll('#bookGrid [data-card-id]').length;
  check('5. tìm "whale" còn 1 bộ (được ' + left + ')', left === 1);

  check('6. không lỗi JS trên trang', errors.length === 0);
  if (errors.length) console.error(errors.join('\n'));
  doc.defaultView.close();
}

/* ---------- ca 2: chưa mở đợt ---------- */
{
  const { doc, errors } = loadPage(false);
  const okEmpty = await until(() => doc.getElementById('noCampaign').hidden === false);
  check('7. đợt trống hiện khối chưa-mở-đợt', okEmpty);
  check('7. danh sách bị ẩn', doc.getElementById('danh-sach').hidden === true);
  check('7. không lỗi JS ở ca trống', errors.length === 0);
  doc.defaultView.close();
}

/* ---------- ca 3: đợt đã kết thúc → chốt Top 3 ---------- */
{
  const { doc, errors } = loadPage(true, true);
  const okTop = await until(() => !!doc.querySelector('#rankingCard .fin-row.is-first'));
  check('8. đợt kết thúc chỉ hiện tối đa Top 5 trong một danh sách', okTop
    && doc.querySelectorAll('#rankingCard .fin-row').length >= 1
    && doc.querySelectorAll('#rankingCard .fin-row').length <= 5
    && !doc.querySelector('#rankingCard .leader-card')
    && !doc.querySelector('#rankingCard .top1-medal'));
  check('8. hạng 1 là bộ nhiều phiếu nhất (Whale 9 phiếu)',
    (doc.querySelector('#rankingCard .fin-row.is-first .fin-title')?.textContent || '').includes('Whale Store xoxo'));
  check('8. danh sách bình chọn bị ẩn khi đợt kết thúc', doc.getElementById('danh-sach').hidden === true);
  check('8. đồng hồ báo đã kết thúc', doc.getElementById('countdownText').textContent === 'Đã kết thúc');
  check('8. hero đổi thành Kết quả đợt bình chọn', /Kết quả đợt bình chọn/.test(doc.getElementById('heroTitleText')?.textContent || ''));
  check('8. nhãn công bố hiện + hàng quán quân có nhãn lên kệ', doc.getElementById('resultsEyebrow').hidden === false
    && /Công bố kết quả/.test(doc.getElementById('resultsEyebrow').textContent)
    && /Lên kệ đầu tiên/.test(doc.querySelector('#rankingCard .fin-row.is-first .fin-label')?.textContent || ''));
  check('8. nút đề xuất bị ẩn khi đợt kết thúc', doc.getElementById('openNominateBtn').hidden === true);
  check('8. hero phụ hiện thống kê chốt đợt', /phiếu từ/.test(doc.getElementById('heroSubText')?.textContent || ''));
  check('8. không lỗi JS ở ca chốt', errors.length === 0);
  doc.defaultView.close();
}

/* ---------- ca 4: admin khảo sát dùng chung khoá với admin chính ---------- */
{
  let adminKeySeen = null;
  const adminFetch = (url, opt = {}) => {
    const u = String(url);
    if (u.includes('/api/poll/admin/campaigns')) {
      adminKeySeen = (opt.headers || {})['x-admin-key'] || null;
      return ret({ ok: true, campaigns: [{ id: 'c1', label: 'Đợt test', status: 'active', ended: false, nomineeCount: 1, voterCount: 0 }] });
    }
    if (u.includes('/api/poll/admin/results')) {
      return ret({ ok: true,
        campaign: { id: 'c1', label: 'Đợt test', status: 'active', ended: false, endsAt: '', maxVotesPerUser: 3, showResultsMode: 'after_vote', autoPublishNomination: true },
        nominees: [{ id: 'm1', title: 'Truyện Mẫu', author: 'Tác Giả', status: 'published', votes: 2, source: 'library', needsEnrich: false, isAdult: false, tags: [], year: 2026, hook: '', synopsis: '', coverUrl: '', storyId: '', referenceUrl: '' }],
        ballots: [], voterCount: 0, totalVotes: 2 });
    }
    if (u.includes('/api/registry')) return ret({ lib: [] });
    return ret({ ok: false }, false, 404);
  };
  const { doc, errors } = page('khao-sat-admin.html', {
    url: 'https://ssochuz.pages.dev/khao-sat-admin',
    fetch: adminFetch,
    setup(w) { w.sessionStorage.setItem('cz_kv_key', 'khoa-chung-admin-chinh'); },
  });
  const okKey = await until(() => adminKeySeen !== null);
  check('9. admin khảo sát tự dùng khoá cz_kv_key của admin chính, không bắt nhập lại',
    okKey && adminKeySeen === 'khoa-chung-admin-chinh');
  /* bố cục mới: wizard tạo đợt mở được và chuyển bước */
  const createBtn = doc.getElementById('paCreateBtn');
  check('9. có nút Tạo đợt mới + thanh tab', !!createBtn && !!doc.querySelector('[data-pa-tab="nominees"]'));
  if (createBtn) createBtn.click();
  check('9. bấm Tạo đợt mở wizard', doc.getElementById('paWizard').classList.contains('open'));
  const wizNext = doc.getElementById('paWizNext');
  if (wizNext) wizNext.click();
  check('9. wizard sang bước 2 (ứng viên)', doc.getElementById('paWizStep2').hidden === false);
  const wizClose = doc.getElementById('paWizClose');
  if (wizClose) wizClose.click();
  check('9. đóng wizard', !doc.getElementById('paWizard').classList.contains('open'));
  /* sửa dở một ứng viên rồi gõ tìm kiếm (kích hoạt vẽ lại) -> giá trị không bị mất */
  const okRow = await until(() => !!doc.querySelector('[data-pa-toggle]'));
  const togBtn2 = doc.querySelector('[data-pa-toggle]');
  if (okRow && togBtn2) {
    togBtn2.click();
    const titleInput = doc.querySelector('[data-f="title"]');
    if (titleInput) titleInput.value = 'Tên Đã Sửa Dở';
    const nomSearchEl = doc.getElementById('paNomSearch');
    nomSearchEl.value = '';
    nomSearchEl.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
    await tick(300); /* chờ debounce tìm kiếm 150ms + vẽ lại */
    const kept = doc.querySelector('[data-f="title"]');
    check('9. sửa dở ứng viên không bị mất khi vẽ lại danh sách', !!kept && kept.value === 'Tên Đã Sửa Dở');
  } else {
    check('9. sửa dở ứng viên không bị mất khi vẽ lại danh sách', false);
  }
  check('9. không lỗi JS ở trang quản trị', errors.length === 0);
  doc.defaultView.close();
}

console.log(JSON.stringify({ errors: fails }));
process.exit(fails.length ? 1 : 0);

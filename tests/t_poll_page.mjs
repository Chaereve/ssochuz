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
let wishBody = null;
function makeFetch(withCampaign, ended, noArchive) {
  return (url, opt = {}) => {
    const u = String(url);
    if (u.includes('/api/poll/current')) {
      if (!withCampaign) {
        return ret({
          ok: true, mode: 'idle', campaign: null, nominees: [], voterCount: 0, totalVotes: 0,
          showResults: false, myBallot: null, existingLibraryTitles: LIB,
          lastClosedArchive: noArchive ? null : {
            campaign: { id: 'poll-2026-12', label: 'Đợt 12/2026', status: 'archived', ended: true, maxVotesPerUser: 3, endsAt: '2026-12-20T00:00:00.000Z' },
            nominees: NOMINEES.map((n) => ({ ...n, votes: { n1: 1, n2: 9, n3: 5 }[n.id] || 0 })),
            voterCount: 15, totalVotes: 15, totalCandidatesCount: 3,
          },
        });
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
    if (u.includes('/api/poll/wishlist')) {
      const b = JSON.parse(opt.body || '{}');
      wishBody = b;
      return ret({ ok: true, wishlist: { id: 'wish-1', title: b.title, requestCount: 1 } }, true, 201);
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

function loadPage(withCampaign, ended, noArchive) {
  return page('khao-sat.html', {
    url: 'https://ssochuz.pages.dev/khao-sat',
    fetch: makeFetch(withCampaign, ended, noArchive),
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
  check('1. nút Đăng nhập ở topbar (vote chỉ cho tài khoản)', !!doc.getElementById('pollLoginBtn')
    && /Đăng nhập/.test(doc.getElementById('pollLoginBtn').textContent));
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
  check('1. footer đủ 3 liên kết thật (FB/khảo sát/MoMo), nhãn Khảo sát truyện, không còn MebMarket', ftrHrefs.length === 3
    && ftrHrefs[0].includes('facebook.com/profile.php?id=61592803761987')
    && ftrHrefs[1].includes('/khao-sat')
    && ftrHrefs[2].includes('me.momo.vn/')
    && !ftrHrefs.some((x) => x.includes('mebmarket.com'))
    && /Khảo sát truyện/.test(ftr.querySelector('.ft-links')?.textContent || ''));
  const mebLink = doc.querySelector('.meb-banner a[href*="mebmarket.com"]');
  check('1. link Đề xuất truyện (MebMarket) nằm trong nội dung trang khảo sát', !!mebLink
    && /đề xuất truyện/i.test(mebLink.textContent || ''));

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

/* ---------- ca 2: chưa có đợt nhưng đã có lưu trữ → hiện giống trang chốt ---------- */
{
  const { doc, errors } = loadPage(false);
  const okClosed = await until(() => !!doc.querySelector('#closedViewBody .win-spot'));
  check('7. idle có lưu trữ hiện thẳng màn chốt (hero kết quả + Top 5)', okClosed
    && doc.getElementById('closedSection').hidden === false
    && doc.getElementById('heroClosedContent').hidden === false
    && doc.getElementById('heroSection').hidden === false
    && doc.getElementById('noCampaign').hidden === true
    && doc.getElementById('danh-sach').hidden === true
    && doc.getElementById('ket-qua').hidden === true
    && (doc.querySelector('#closedViewBody .win-spot .win-title')?.textContent || '').includes('Whale Store xoxo'));
  check('7. hero chốt từ lưu trữ: nhãn đợt + tổng phiếu/độc giả', /Đợt 12\/2026/.test(doc.getElementById('closedCampaignLabel')?.textContent || '')
    && doc.getElementById('closedTotalVotesHero').textContent === '15'
    && doc.getElementById('closedVotersHero').textContent === '15');
  check('7. không còn nút quay về idle / kệ lưu trữ', !doc.getElementById('backToIdleBtn')
    && !doc.getElementById('viewLastClosedBtn') && !doc.getElementById('idleArchive'));
  check('7. khối gợi ý dưới kết quả hiện', doc.getElementById('idleWishWrap').hidden === false
    && doc.getElementById('idleWishBtn').hidden === false);
  /* gợi ý truyện đợt tới ngay dưới màn chốt */
  const sugBtn2 = doc.getElementById('idleWishBtn');
  if (sugBtn2) sugBtn2.click();
  await tick(30);
  check('7. modal gợi ý đổi tiêu đề + nút gửi',
    /Gợi ý truyện cho đợt tới/.test(doc.getElementById('nominateHeading')?.textContent || '')
    && doc.getElementById('submitNominateBtn').textContent === 'Gửi gợi ý');
  const wt = doc.getElementById('nomTitleInput');
  wt.value = 'Gợi Ý Mới Tinh';
  wt.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
  await tick(30);
  doc.getElementById('nominateForm').dispatchEvent(new doc.defaultView.Event('submit', { bubbles: true, cancelable: true }));
  const okWish = await until(() => /Gợi Ý Mới Tinh/.test(doc.getElementById('wishlistStrip')?.textContent || ''));
  check('7. gửi gợi ý xong hiện dải xác nhận', okWish && !!wishBody && wishBody.title === 'Gợi Ý Mới Tinh');
  check('7. không lỗi JS ở ca idle-lưu-trữ', errors.length === 0);
  if (errors.length) console.error(errors.join('\n'));
  doc.defaultView.close();
}

/* ---------- ca 2b: chưa có đợt + chưa từng chốt đợt nào → sân khấu chờ ---------- */
{
  const { doc, errors } = loadPage(false, false, true);
  const okEmpty = await until(() => doc.getElementById('noCampaign').hidden === false);
  check('7b. idle chưa có lưu trữ hiện sân khấu chờ đợt mới', okEmpty
    && doc.getElementById('heroSection').hidden === true
    && doc.getElementById('closedSection').hidden === true
    && doc.getElementById('idleWishBtn').hidden === true);
  const sugBtn = doc.getElementById('idleSuggestBtn');
  if (sugBtn) sugBtn.click();
  await tick(30);
  check('7b. nút gợi ý ở sân khấu mở modal wishlist',
    /Gợi ý truyện cho đợt tới/.test(doc.getElementById('nominateHeading')?.textContent || ''));
  check('7b. không lỗi JS ở ca trống', errors.length === 0);
  if (errors.length) console.error(errors.join('\n'));
  doc.defaultView.close();
}

/* ---------- ca 3: đợt đã chốt → màn công bố Chọn 3 / Top 5 ---------- */
{
  const { doc, errors } = loadPage(true, true);
  const okSpot = await until(() => !!doc.querySelector('#closedViewBody .win-spot'));
  check('8. màn chốt hiện spotlight hạng 1', okSpot
    && doc.getElementById('closedSection').hidden === false
    && (doc.querySelector('#closedViewBody .win-spot .win-title')?.textContent || '').includes('Whale Store xoxo'));
  check('8. hạng 2-3 là 2 thẻ lên kệ (đủ 3 bộ khi chỉ có 3 ứng viên)', doc.querySelectorAll('#closedViewBody .win-grid .win-card').length === 2);
  check('8. không hiện hạng 4-5 khi Top chưa đủ 5', !doc.querySelector('#closedViewBody .closed-runners'));
  check('8. danh sách + mục kết quả cũ bị ẩn khi chốt', doc.getElementById('danh-sach').hidden === true
    && doc.getElementById('ket-qua').hidden === true);
  check('8. hero chốt sổ hiện, hero vote ẩn', doc.getElementById('heroClosedContent').hidden === false
    && doc.getElementById('heroActiveContent').hidden === true
    && /Đã chốt sổ/.test(doc.getElementById('heroClosedContent')?.textContent || '')
    && /Đợt 01\/2027/.test(doc.getElementById('closedCampaignLabel')?.textContent || ''));
  check('8. hero chốt hiện tổng phiếu + độc giả', doc.getElementById('closedTotalVotesHero').textContent === '15'
    && doc.getElementById('closedVotersHero').textContent === '15');
  check('8. đồng hồ báo đã kết thúc', doc.getElementById('countdownText').textContent === 'Đã kết thúc');
  check('8. có nút Copy kết quả ở hero chốt', !!doc.querySelector('#copyClosedBtn'));
  check('8. tiêu đề mục "3 bộ lên kệ đợt tới"', /3 bộ lên kệ đợt tới/.test(doc.querySelector('#closedViewBody .closed-head')?.textContent || ''));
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

/* ---------- ca 10: daily — đã bầu hôm trước thì hôm nay bầu lại được; đã bầu hôm nay thì khoá ---------- */
{
  const vnToday = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const votesNow = { n1: 5, n2: 3, n3: 1 };
  const mkDailyFetch = (myBallot, hasToday) => (url) => {
    const u = String(url);
    if (u.includes('/api/poll/current')) {
      return ret({
        ok: true, campaign: CAMPAIGN,
        nominees: NOMINEES.map((n) => ({ ...n, votes: votesNow[n.id] || 0 })),
        voterCount: 13, totalVotes: 9, showResults: true,
        myBallot, hasVotedToday: hasToday, hasVotedBefore: true,
        voteDay: vnToday, votesUsedToday: hasToday ? 2 : 0, existingLibraryTitles: LIB,
      });
    }
    return ret({ ok: false }, false, 404);
  };
  {
    const { doc, errors } = page('khao-sat.html', {
      url: 'https://ssochuz.pages.dev/khao-sat', fetch: mkDailyFetch(null, false),
    });
    const okCards = await until(() => doc.querySelectorAll('#bookGrid [data-card-id]').length === 3);
    check('10. hôm trước đã bầu: hôm nay vẫn hiện nút Bình chọn (không bị khoá theo phiếu cũ)',
      okCards && !!doc.querySelector('#card-n1 [data-vote-inc="n1"]') && !doc.querySelector('#rankingCard .sealed-card'));
    check('10. không lỗi JS (ca hôm trước)', errors.length === 0);
    doc.defaultView.close();
  }
  {
    const { doc, errors } = page('khao-sat.html', {
      url: 'https://ssochuz.pages.dev/khao-sat',
      fetch: mkDailyFetch({ allocations: { n1: 2 }, total: 2, note: '', createdAt: new Date().toISOString(), voteDay: vnToday }, true),
    });
    const okChip = await until(() => /Đã gửi 2 phiếu hôm nay/.test(doc.querySelector('#card-n1')?.textContent || ''));
    check('10. đã bầu hôm nay: thẻ hiện “Đã gửi 2 phiếu hôm nay”, không còn nút tăng phiếu',
      okChip && !doc.querySelector('#card-n2 [data-vote-inc="n2"]'));
    check('10. thẻ xác nhận nhắc phiếu mới ngày mai', /0h ngày mai/.test(doc.getElementById('voteReceipt')?.textContent || ''));
    check('10. không lỗi JS (ca hôm nay)', errors.length === 0);
    doc.defaultView.close();
  }
}

/* ---------- ca 11: chưa đăng nhập gửi phiếu ⇒ 401 login-required ⇒ mở đăng nhập ---------- */
{
  let loginCalled = false;
  const fetch401 = (url) => {
    const u = String(url);
    if (u.includes('/api/poll/current')) {
      return ret({
        ok: true, campaign: CAMPAIGN, nominees: NOMINEES, voterCount: 12, totalVotes: 0,
        showResults: false, myBallot: null, loggedIn: false, existingLibraryTitles: LIB,
      });
    }
    if (u.includes('/api/poll/vote')) {
      return ret({ ok: false, code: 'login-required', error: 'Đăng nhập tài khoản để bình chọn nhé.' }, false, 401);
    }
    return ret({ ok: false }, false, 404);
  };
  const { doc, errors } = page('khao-sat.html', {
    url: 'https://ssochuz.pages.dev/khao-sat', fetch: fetch401,
  });
  const w = doc.defaultView;
  if (w.CZ_AUTH) w.CZ_AUTH.login = () => { loginCalled = true; };
  const okCards = await until(() => doc.querySelectorAll('#bookGrid [data-card-id]').length === 3);
  const click = (sel) => { const el = doc.querySelector(sel); if (el) el.click(); return !!el; };
  click('#card-n1 [data-vote-inc="n1"]');
  await tick(40);
  click('#submitVoteBtn');
  click('#doSubmitVoteBtn');
  const okCall = await until(() => loginCalled, 40);
  check('11. gửi phiếu khi chưa đăng nhập ⇒ mở luồng đăng nhập', okCards && okCall);
  check('11. toast nhắc đăng nhập', /Đăng nhập/.test(doc.getElementById('toastStack')?.textContent || ''));
  check('11. không lỗi JS (ca 401)', errors.length === 0);
  doc.defaultView.close();
}

console.log(JSON.stringify({ errors: fails }));
process.exit(fails.length ? 1 : 0);

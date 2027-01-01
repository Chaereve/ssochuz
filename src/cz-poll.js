/* cz-poll.js · trang Bình chọn truyện lên kệ (/khao-sat) — API: worker/poll-hub.js
   (GET /api/poll/current · POST /api/poll/vote · POST /api/poll/nominate).
   Sửa ở src/ rồi `npm run build`. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  /* CZ_API có thể đã kèm https:// (cz-config.js chuẩn hoá) hoặc trơn — xử lý cả hai. */
  var API_BASE = (function () {
    var u = String(window.CZ_API || '').trim().replace(/\/+$/, '');
    if (!u) return '';
    return /^https?:\/\//i.test(u) ? u : 'https://' + u;
  })();
  function apiUrl(p) { return API_BASE + p; }

  var MAX_VOTES = 3; /* ghi đè bằng maxVotesPerUser của đợt khi nạp API */

  var state = {
    campaign: null,
    nominees: [],
    existingLibrary: [],
    filter: 'all',
    layout: 'grid',
    search: '',
    votesMap: {},
    hasVoted: false,
    votedMap: {},
    votedNote: '',
    showResults: false,
    voterCount: 0,
    totalVotes: 0,
    ended: false,
    activeModalId: null,
    flashId: null,
    filtersBuilt: false,
  };

  /* ---------- tiện ích ---------- */
  function voterToken() {
    try {
      var t = localStorage.getItem('ssochuz-poll-token');
      if (t && t.length >= 12) return t;
      t = '';
      if (window.crypto && crypto.getRandomValues) {
        var a = new Uint8Array(18);
        crypto.getRandomValues(a);
        for (var i = 0; i < a.length; i++) t += ('0' + a[i].toString(16)).slice(-2);
      } else {
        t = 'tok' + Date.now().toString(36) + Math.random().toString(36).slice(2, 14);
      }
      localStorage.setItem('ssochuz-poll-token', t);
      return t;
    } catch (e) {
      return 'tok-anon';
    }
  }

  function getTotalPicked() {
    return Object.values(state.votesMap).reduce(function (s, n) { return s + n; }, 0);
  }
  function getPickedEntries() {
    return Object.entries(state.votesMap).filter(function (pair) { return pair[1] > 0; });
  }
  var DRAFT_KEY = 'ssochuz-poll-draft';
  function saveDraft() {
    try {
      if (!state.campaign || state.hasVoted || state.ended || getTotalPicked() === 0) { localStorage.removeItem(DRAFT_KEY); return; }
      var noteEl = $('trayNoteInput');
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ cid: state.campaign.id, votes: state.votesMap, note: noteEl ? noteEl.value : '' }));
    } catch (e) {}
  }
  function loadDraft() {
    try {
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!d || !state.campaign || d.cid !== state.campaign.id || state.hasVoted || state.ended) return;
      var valid = {}, total = 0;
      Object.keys(d.votes || {}).forEach(function (id) {
        var n = parseInt(d.votes[id], 10) || 0;
        if (n > 0 && state.nominees.some(function (x) { return x.id === id; })) { valid[id] = n; total += n; }
      });
      if (total > MAX_VOTES) return;
      state.votesMap = valid;
      if (total > 0) showToast('Đã khôi phục ' + total + ' phiếu bạn chọn dở từ lần trước.', true);
      var noteEl = $('trayNoteInput');
      if (noteEl && typeof d.note === 'string') noteEl.value = d.note.slice(0, 200);
    } catch (e) {}
  }
  function saveLayout() { try { localStorage.setItem('ssochuz-poll-layout', state.layout); } catch (e) {} }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  /* Khớp thuật toán pollNormTitle phía server — báo trùng tức thì, không phải hàng rào. */
  function norm(s) {
    return String(s || '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function isHttpUrl(val) { return /^https?:\/\/\S+$/i.test(String(val || '').trim()); }
  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function smoothOrAuto() { return prefersReducedMotion() ? 'auto' : 'smooth'; }

  function showToast(msg, blush) {
    var stack = $('toastStack');
    if (!stack) return;
    var el = document.createElement('div');
    el.className = 'toast' + (blush ? ' blush' : '');
    el.textContent = msg;
    stack.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.remove(); }, 220);
    }, 2600);
  }

  function copyText(text, successMsg) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast(successMsg || 'Đã copy!', true);
      } catch (err) {
        showToast('Không thể copy tự động, hãy thử lại.');
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg || 'Đã copy!', true);
      }, fallback);
    } else {
      fallback();
    }
  }

  function spawnFloatPlus(anchorEl) {
    if (!anchorEl || prefersReducedMotion()) return;
    var spark = document.createElement('span');
    spark.className = 'float-plus';
    spark.textContent = '+1';
    anchorEl.appendChild(spark);
    spark.addEventListener('animationend', function () { spark.remove(); }, { once: true });
  }

  /* Gom toàn bộ bộ đếm bảng xếp hạng vào 1 vòng rAF duy nhất. */
  var countRafId = 0;
  function animateCountsBatch(items, duration) {
    duration = duration || 440;
    if (countRafId) cancelAnimationFrame(countRafId);
    if (!items.length) return;
    if (prefersReducedMotion()) {
      items.forEach(function (it) { it.el.textContent = it.target + it.suffix; });
      return;
    }
    var start = performance.now();
    function frame(now) {
      var t = Math.min(1, (now - start) / duration);
      var eased = 1 - Math.pow(1 - t, 3);
      for (var i = 0; i < items.length; i++) {
        items[i].el.textContent = Math.round(items[i].target * eased) + items[i].suffix;
      }
      if (t < 1) countRafId = requestAnimationFrame(frame);
      else countRafId = 0;
    }
    countRafId = requestAnimationFrame(frame);
  }

  /* ---------- bìa: ảnh thật (coverUrl) → fallback editorial theo băm id ---------- */
  var PALETTES = [
    ['linear-gradient(160deg,#1B2542,#13182B 55%,#0D0E14)', 'rgba(154,186,255,0.30)'],
    ['linear-gradient(160deg,#3A2B18,#221A12 55%,#100E0C)', 'rgba(244,206,132,0.28)'],
    ['linear-gradient(160deg,#3C1B26,#221218 55%,#100C0E)', 'rgba(242,168,189,0.30)'],
    ['linear-gradient(160deg,#202435,#151722 55%,#0E0D11)', 'rgba(225,92,124,0.28)'],
    ['linear-gradient(160deg,#322128,#1D1418 55%,#0F0C0D)', 'rgba(246,204,218,0.26)'],
    ['linear-gradient(160deg,#201A1D,#151214 55%,#0E0D0E)', 'rgba(242,168,189,0.14)'],
  ];
  function paletteFor(item) {
    var s = String(item.id || item.title || '');
    var h = 7;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return PALETTES[h % PALETTES.length];
  }
  function splitTitle(item) {
    var t = String(item.title || '');
    var i = t.indexOf(':');
    if (i > 0 && i < 64) {
      item.shortTitle = t.slice(0, i).trim();
      item.subTitle = t.slice(i + 1).trim();
    } else {
      item.shortTitle = t;
      item.subTitle = '';
    }
  }

  function renderCover(item, size) {
    var sz = size === 'mini' ? 'sz-mini' : (size === 'list' ? 'sz-list' : 'sz-grid');
    var pal = paletteFor(item);
    if (item.coverUrl && String(item.coverUrl).trim() !== '') {
      return '<div class="cover-fb ' + sz + '" style="background:' + pal[0] + '">' +
        '<div class="cover-spine"></div>' +
        '<div class="cover-vignette"></div>' +
        '<div class="cover-fb-center"><p class="cover-fb-title poll-serif">' + esc(item.shortTitle || item.title || '') + '</p></div>' +
        '<img class="cover-art" data-cover-img src="' + esc(item.coverUrl) + '" alt="Bìa ' + esc(item.title) + '" loading="lazy" decoding="async">' +
        '</div>';
    }
    var shortT = esc(item.shortTitle || item.title || '');
    if (item.needsEnrich) {
      return '<div class="cover-fb ' + sz + '" style="background:linear-gradient(160deg,#201A1D,#151214 55%,#0E0D0E)">' +
        '<div class="cover-spine"></div>' +
        (size === 'grid' ? '<div class="cover-fb-frame dashed"></div>' : '') +
        '<div class="cover-fb-center"><p class="cover-fb-title poll-serif">' + shortT + '</p></div>' +
        (size === 'grid' ? '<p class="cover-fb-pending">Đang cập nhật bìa</p>' : '') +
        '</div>';
    }
    return '<div class="cover-fb ' + sz + '" style="background:' + pal[0] + '">' +
      '<div class="cover-spine"></div>' +
      '<div style="position:absolute;inset:0;background:radial-gradient(circle at 75% 24%,' + pal[1] + ' 0%,transparent 64%)"></div>' +
      '<div class="cover-vignette"></div>' +
      (size === 'grid' ? '<div class="cover-fb-frame"></div>' : '') +
      '<div class="cover-fb-bottom">' +
      (size === 'grid' && item.subTitle ? '<p class="cover-fb-sub">' + esc(item.subTitle) + '</p>' : '') +
      '<p class="cover-fb-title poll-serif">' + shortT + '</p>' +
      (size === 'grid' && item.author ? '<p class="cover-fb-author">' + esc(item.author) + '</p>' : '') +
      '</div></div>';
  }

  /* ---------- tab lọc ---------- */
  var FILTERS = [
    { id: 'all', label: 'Tất cả' },
    { id: 'community', label: 'Độc giả đề cử' },
  ];
  function moveTabLine(instant) {
    var bar = $('filterBar');
    var line = $('tabLine');
    var btn = bar ? bar.querySelector('[data-filter="' + state.filter + '"]') : null;
    if (!line || !btn) return;
    if (instant) line.style.transition = 'none';
    line.style.width = btn.offsetWidth + 'px';
    line.style.transform = 'translate3d(' + btn.offsetLeft + 'px, 0, 0)';
    if (instant) {
      void line.offsetWidth;
      line.style.transition = '';
    }
  }
  function renderFilters(init) {
    var bar = $('filterBar');
    if (!bar) return;
    var allCount = state.nominees.length;
    var commCount = state.nominees.filter(function (n) { return n.source === 'community'; }).length;
    if (init || !state.filtersBuilt) {
      bar.innerHTML = '<div id="tabLine" class="tab-line" aria-hidden="true"></div>' + FILTERS.map(function (f) {
        return '<button type="button" role="tab" data-filter="' + esc(f.id) + '" class="filter-tab">' +
          '<span>' + esc(f.label) + '</span>' +
          '<span data-filter-count="' + esc(f.id) + '" class="filter-count"></span>' +
          '</button>';
      }).join('');
      state.filtersBuilt = true;
    }
    bar.querySelectorAll('[data-filter]').forEach(function (btn) {
      var on = btn.dataset.filter === state.filter;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      var cEl = btn.querySelector('[data-filter-count]');
      if (cEl) cEl.textContent = String(btn.dataset.filter === 'all' ? allCount : commCount);
    });
    requestAnimationFrame(function () { moveTabLine(init); });
  }
  function syncLayoutButtons() {
    document.querySelectorAll('.layout-btn').forEach(function (btn) {
      var on = btn.dataset.layout === state.layout;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* ---------- danh sách ứng viên ---------- */
  function getFiltered() {
    var q = norm(state.search);
    return state.nominees.filter(function (item) {
      if (state.filter === 'community' && item.source !== 'community') return false;
      if (q) {
        var hit = norm(item.title).includes(q) || norm(item.author).includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }
  function leftBadgeHtml(item, count, bump, compact) {
    if (count > 0) {
      var label = compact ? '×' + count : count + ' phiếu';
      return '<span class="badge-votes' + (compact ? ' sm' : '') + (bump ? ' badge-pop' : '') + '">' + label + '</span>';
    }
    if (item.source === 'community') {
      return '<span class="badge-nom">Đề cử</span>';
    }
    return '';
  }
  function renderVoteControlHtml(item, count, totalPicked, bumpNum) {
    var safeId = esc(item.id);
    if (state.hasVoted) {
      var sentCount = state.votedMap[item.id] || 0;
      return '<div class="sent-chip' + (sentCount > 0 ? ' mine' : '') + '">' +
        (sentCount > 0 ? '✓ Đã gửi ' + sentCount + ' phiếu' : 'Đã chốt phiếu') + '</div>';
    }
    if (state.ended) {
      return '<div class="sent-chip">Đợt đã kết thúc</div>';
    }
    var maxed = totalPicked >= MAX_VOTES;
    if (count > 0) {
      return '<div class="vote-stepper">' +
        '<button type="button" data-vote-dec="' + safeId + '" aria-label="Giảm 1 phiếu cho ' + esc(item.title) + '" class="step-btn">−</button>' +
        '<span class="step-num"><b class="' + (bumpNum ? 'num-bump' : '') + '">' + count + '</b> phiếu</span>' +
        '<button type="button" data-vote-inc="' + safeId + '" aria-label="Thêm 1 phiếu cho ' + esc(item.title) + '" class="step-btn"' + (maxed ? ' disabled' : '') + '>+</button>' +
        '</div>';
    }
    return '<button type="button" data-vote-inc="' + safeId + '" class="vote-btn' + (maxed ? ' is-maxed' : '') + '">' +
      (maxed ? 'Đã hết ' + MAX_VOTES + ' phiếu' : 'Bình chọn') + '</button>';
  }
  function renderGrid(animate) {
    var grid = $('bookGrid');
    var empty = $('emptyState');
    if (!grid) return;
    var list = getFiltered();
    var totalPicked = getTotalPicked();
    if (list.length === 0) {
      grid.innerHTML = '';
      if (empty) {
        empty.hidden = false;
        var et = $('emptyStateText');
        if (et) et.textContent = state.search.trim()
          ? 'Không tìm thấy truyện nào khớp với từ khóa này.'
          : (state.filter === 'community'
            ? 'Đợt này chưa có ứng viên nào do độc giả đề cử.'
            : 'Đợt này chưa có ứng viên nào.');
      }
      return;
    }
    if (empty) empty.hidden = true;
    var isList = state.layout === 'list';
    grid.className = 'book-grid' + (isList ? ' is-list' : '');
    grid.innerHTML = list.map(function (item, idx) {
      var safeId = esc(item.id);
      var count = state.votesMap[item.id] || 0;
      var isPicked = count > 0;
      var isFlashed = state.flashId === item.id;
      var authorLabel = item.needsEnrich ? 'Độc giả đề cử' : (item.author || '');
      var styleI = ' style="--i:' + Math.min(idx, 10) + '"';
      var enterCls = animate ? ' item-enter' : '';
      var cover = '<div data-open-detail="' + safeId + '" role="button" tabindex="0" aria-label="Xem văn án: ' + esc(item.title) + '"' +
        ' class="cover-box' + (isList ? ' w-thumb' : '') + (isPicked ? ' is-picked' : '') + (isFlashed ? ' ring-flash' : '') + '">' +
        renderCover(item, isList ? 'list' : 'grid') +
        '<span data-badge-slot>' + leftBadgeHtml(item, count, false, isList) + '</span>' +
        (item.isAdult ? '<span class="badge-18">18+</span>' : '') +
        (isList ? '' : '<div class="cover-peek"><span>Xem văn án ›</span></div>') +
        '</div>';
      var control = '<div data-vote-wrap class="vote-zone">' + renderVoteControlHtml(item, count, totalPicked) + '</div>';
      if (isList) {
        return '<article id="card-' + safeId + '" data-card-id="' + safeId + '"' + styleI +
          ' class="book-card is-list' + (isPicked ? ' is-picked' : '') + enterCls + '">' +
          cover +
          '<div class="book-meta"><div>' +
          '<h3 class="book-title line-clamp-1" data-open-detail="' + safeId + '" title="' + esc(item.title) + '">' + esc(item.title) + '</h3>' +
          '<p class="book-author">' + esc(authorLabel) + '</p>' +
          '<p class="book-hook line-clamp-2">' + esc(item.hook || 'Truyện do độc giả đề cử — admin sẽ bổ sung ảnh bìa và văn án sau.') + '</p>' +
          '</div>' + control + '</div></article>';
      }
      return '<article id="card-' + safeId + '" data-card-id="' + safeId + '"' + styleI +
        ' class="book-card' + (isPicked ? ' is-picked' : '') + enterCls + '">' +
        cover +
        '<div class="book-meta">' +
        '<h3 class="book-title line-clamp-2" data-open-detail="' + safeId + '" title="' + esc(item.title) + '">' + esc(item.title) + '</h3>' +
        '<p class="book-author">' + esc(authorLabel) + '</p>' +
        control +
        '</div></article>';
    }).join('');
  }
  /* Cập nhật DOM O(1): chỉ vá thẻ vừa bấm; quét cả lưới khi tổng chạm/rời mốc MAX. */
  function syncVoteUI(changedId, refreshAll, isIncrement) {
    var totalPicked = getTotalPicked();
    var isList = state.layout === 'list';
    var targets = (refreshAll || !changedId)
      ? document.querySelectorAll('#bookGrid [data-card-id]')
      : [document.getElementById('card-' + changedId)].filter(Boolean);
    targets.forEach(function (card) {
      var id = card.dataset.cardId;
      var item = state.nominees.find(function (n) { return n.id === id; });
      if (!item) return;
      var count = state.votesMap[id] || 0;
      var isTarget = id === changedId;
      card.classList.toggle('is-picked', count > 0);
      var coverBox = card.querySelector('.cover-box');
      if (coverBox) coverBox.classList.toggle('is-picked', count > 0);
      var badgeSlot = card.querySelector('[data-badge-slot]');
      if (badgeSlot) badgeSlot.innerHTML = leftBadgeHtml(item, count, isTarget && isIncrement, isList);
      var voteWrap = card.querySelector('[data-vote-wrap]');
      if (voteWrap) {
        voteWrap.innerHTML = renderVoteControlHtml(item, count, totalPicked, isTarget);
        if (isTarget && isIncrement) spawnFloatPlus(voteWrap);
      }
    });
  }

  /* ---------- kết quả ---------- */
  function getRankClass(rankNum) {
    if (rankNum === 1) return 'rank-badge rank-1';
    if (rankNum === 2) return 'rank-badge rank-2';
    if (rankNum === 3) return 'rank-badge rank-3';
    return 'rank-badge rank-other';
  }
  function readLinkFor(item) {
    if (item.url && /^\/truyen\/\S+$/.test(item.url)) return { href: item.url, external: false };
    if (isHttpUrl(item.referenceUrl)) return { href: item.referenceUrl, external: true };
    return null;
  }
  function renderAnnounce() {
    var wrap = $('announceWrap');
    if (!wrap) return;
    if (!state.campaign || !state.ended) { wrap.hidden = true; wrap.innerHTML = ''; return; }
    var sorted = state.nominees.slice().sort(function (a, b) { return (b.votes || 0) - (a.votes || 0); });
    var total = sorted.reduce(function (s, n) { return s + (n.votes || 0); }, 0);
    var winner = sorted[0] && (sorted[0].votes || 0) > 0 ? sorted[0] : null;
    var dateStr = '';
    if (state.campaign.endsAt && Number.isFinite(Date.parse(state.campaign.endsAt))) {
      dateStr = ' · ' + new Date(state.campaign.endsAt).toLocaleDateString('vi-VN');
    }
    if (!state.showResults || !winner) {
      wrap.innerHTML = '<div class="announce-card is-compact">' +
        '<p class="announce-eyebrow">★ ' + (state.showResults ? 'Công bố kết quả' : 'Thông báo') + dateStr + '</p>' +
        '<h2 class="announce-title poll-serif">' + (state.showResults ? 'Đợt bình chọn đã khép lại' : 'Đợt bình chọn đã kết thúc') + '</h2>' +
        '<p class="announce-sub">' + (state.showResults
          ? 'Cảm ơn bạn đã ghé qua — đợt bình chọn kết thúc mà chưa có phiếu hợp lệ nào. Hẹn gặp lại ở đợt bình chọn tiếp theo!'
          : 'Cảm ơn bạn đã tham gia! Kết quả đợt bình chọn sẽ sớm được công bố trên thư viện.') + '</p></div>';
      wrap.hidden = false;
      return;
    }
    var pct = total > 0 ? Math.round((winner.votes / total) * 100) : 0;
    var runners = sorted.slice(1, 3).filter(function (n) { return (n.votes || 0) > 0; }).map(function (n, i) {
      return 'Hạng ' + (i + 2) + ': <b>' + esc(n.title) + '</b> (' + n.votes + ' phiếu)';
    }).join(' · ');
    var rl = readLinkFor(winner);
    var readBtn = rl ? '<a class="btn-p btn-primary" href="' + esc(rl.href) + '"' + (rl.external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + (rl.external ? 'Xem trang truyện ›' : 'Đọc ngay trên thư viện ›') + '</a>' : '';
    wrap.innerHTML =
      '<div class="announce-card">' +
      '<p class="announce-eyebrow">★ Công bố kết quả' + dateStr + '</p>' +
      '<div class="announce-main">' +
      '<div class="announce-coverwrap">' +
      '<div class="announce-cover" data-open-detail="' + esc(winner.id) + '" role="button" tabindex="0" aria-label="Xem văn án: ' + esc(winner.title) + '">' +
      renderCover(winner, 'grid') + (winner.isAdult ? '<span class="badge-18">18+</span>' : '') + '</div>' +
      '<span class="announce-medal" aria-hidden="true">1</span>' +
      '</div>' +
      '<div class="announce-info">' +
      '<p class="announce-kicker">Chúc mừng · Lên kệ đợt này</p>' +
      '<h2 class="announce-title poll-serif"><em>' + esc(winner.title) + '</em></h2>' +
      '<p class="announce-sub">Bộ truyện được bạn đọc bình chọn nhiều nhất đợt “' + esc(state.campaign.label || 'bình chọn') + '” — chính thức gia nhập thư viện.</p>' +
      '<p class="announce-meta"><b>' + winner.votes + ' phiếu</b> · ' + pct + '% tổng số phiếu · ' + state.voterCount + ' bạn đọc tham gia</p>' +
      (runners ? '<p class="announce-runners">' + runners + '</p>' : '') +
      '<div class="announce-actions">' + readBtn +
      '<button type="button" id="shareResultBtn" class="btn-sheen btn-p btn-ghost-blush">Copy công bố</button>' +
      '<a class="btn-p" href="#ket-qua">Bảng xếp hạng ↓</a>' +
      '</div></div></div></div>';
    wrap.hidden = false;
    var shareBtn = $('shareResultBtn');
    if (shareBtn) shareBtn.addEventListener('click', function () {
      var link = rl ? (rl.external ? rl.href : location.origin + rl.href) : location.href.split('#')[0];
      copyText('🏆 Đợt bình chọn truyện lên kệ đã kết thúc! “' + winner.title + '” chính thức lên kệ với ' + winner.votes + ' phiếu trên ssochuz library: ' + link, 'Đã copy lời công bố!');
    });
  }
  function animateRankBars(card) {
    requestAnimationFrame(function () {
      card.querySelectorAll('.rank-bar').forEach(function (bar) {
        bar.style.transform = 'scaleX(' + bar.dataset.scale + ')';
      });
      var countItems = [];
      card.querySelectorAll('.rank-pct').forEach(function (el) {
        countItems.push({ el: el, target: Number(el.dataset.target) || 0, suffix: '%' });
      });
      card.querySelectorAll('.rank-cnt').forEach(function (el) {
        countItems.push({ el: el, target: Number(el.dataset.target) || 0, suffix: el.dataset.suffix || '' });
      });
      animateCountsBatch(countItems, 440);
    });
  }
  function endedTop5Html(sorted, safeTotal, maxVotes) {
    var top = sorted.filter(function (n) { return (n.votes || 0) > 0; }).slice(0, 5);
    if (!top.length) {
      return '<div class="rank-empty">Đợt bình chọn kết thúc mà chưa ghi nhận phiếu hợp lệ nào — cảm ơn bạn đã ghé qua!</div>';
    }
    var pctOf = function (n) { return Math.round(((n.votes || 0) / safeTotal) * 100); };
    var myOf = function (n) { return state.votedMap[n.id] || 0; };
    var w = top[0];
    var rl = readLinkFor(w);
    var html = '<div data-open-detail="' + esc(w.id) + '" role="button" tabindex="0" style="--i:0" class="leader-card rank-row-in" aria-label="Hạng 1: ' + esc(w.title) + '">' +
      '<div class="leader-in">' +
      '<span class="' + getRankClass(1) + '" aria-label="Hạng 1">1</span>' +
      '<div class="leader-cover">' + renderCover(w, 'list') + '</div>' +
      '<div class="leader-meta">' +
      '<div class="leader-badges"><span class="chot-badge">Lên kệ đầu tiên</span>' +
      (myOf(w) > 0 ? '<span class="you-badge">Bạn chọn' + (myOf(w) > 1 ? ' · ' + myOf(w) + ' phiếu' : '') + '</span>' : '') +
      (rl ? '<a class="chot-read" href="' + esc(rl.href) + '"' + (rl.external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>Đọc ngay ›</a>' : '') +
      '</div>' +
      '<h3 class="leader-title">' + esc(w.title) + '</h3>' +
      '<p class="leader-author">' + esc(w.needsEnrich ? 'Độc giả đề cử' : (w.author || '')) + (w.year ? ' · ' + esc(w.year) : '') + '</p>' +
      '<div class="rank-track leader"><div data-scale="1" style="--i:0;transform:scaleX(0)" class="rank-bar hot"></div></div>' +
      '</div>' +
      '<div class="rank-side">' +
      '<p class="rank-pct" data-target="' + pctOf(w) + '">0%</p>' +
      '<p class="rank-cnt" data-target="' + (w.votes || 0) + '" data-suffix=" phiếu">0 phiếu</p>' +
      '</div></div></div>';
    if (top.length > 1) {
      html += '<div class="rank-list">' + top.slice(1).map(function (item, idx) {
        var rankNum = idx + 2;
        var rel = Math.max(0.05, (item.votes || 0) / maxVotes);
        var rl3 = readLinkFor(item);
        return '<div data-open-detail="' + esc(item.id) + '" role="button" tabindex="0" style="--i:' + rankNum + '" class="rank-row rank-row-in">' +
          '<span class="' + getRankClass(rankNum) + '" aria-label="Hạng ' + rankNum + '">' + rankNum + '</span>' +
          '<div class="rank-thumb">' + renderCover(item, 'mini') + '</div>' +
          '<div class="rank-meta">' +
          '<div class="rank-name-line">' +
          '<span class="rank-name">' + esc(item.title) + '</span>' +
          (rankNum <= 3 ? '<span class="lead-badge">Lên kệ</span>' : '') +
          (item.source === 'community' ? '<span class="mini-badge">Đề cử</span>' : '') +
          (myOf(item) > 0 ? '<span class="you-badge">Bạn chọn' + (myOf(item) > 1 ? ' · ' + myOf(item) + ' phiếu' : '') + '</span>' : '') +
          (rl3 ? '<a class="chot-read" href="' + esc(rl3.href) + '"' + (rl3.external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>Đọc ›</a>' : '') +
          '</div>' +
          '<div class="rank-track"><div data-scale="' + rel.toFixed(3) + '" style="--i:' + rankNum + ';transform:scaleX(0)" class="rank-bar ' + (rankNum <= 3 ? 'mid' : 'dim') + '"></div></div>' +
          '</div>' +
          '<div class="rank-side">' +
          '<p class="rank-pct' + (rankNum <= 3 ? '' : ' dim') + '" data-target="' + pctOf(item) + '">0%</p>' +
          '<p class="rank-cnt" data-target="' + (item.votes || 0) + '" data-suffix=" phiếu">0 phiếu</p>' +
          '</div>' +
          '<span class="rank-chev" aria-hidden="true">›</span>' +
          '</div>';
      }).join('') + '</div>';
    }
    return html;
  }
  function renderResults() {
    var voters = state.voterCount;
    var totalVotes = state.showResults
      ? state.nominees.reduce(function (s, n) { return s + (n.votes || 0); }, 0)
      : 0;
    var votersEl = $('voterCountText');
    if (votersEl) votersEl.textContent = String(voters);
    var metaEl = $('resultsMetaText');
    if (metaEl) {
      metaEl.textContent = state.showResults
        ? totalVotes + ' phiếu · ' + voters + ' người đã tham gia'
        : 'Tạm ẩn tỷ lệ · ' + voters + ' người đã tham gia';
    }

    var receipt = $('voteReceipt');
    var votedEntries = Object.entries(state.votedMap).filter(function (pair) { return pair[1] > 0; });
    if (receipt && state.hasVoted && votedEntries.length > 0) {
      var picks = votedEntries.map(function (pair) {
        return { item: state.nominees.find(function (n) { return n.id === pair[0]; }), count: pair[1] };
      }).filter(function (p) { return p.item; });
      var totalMyVotes = picks.reduce(function (s, p) { return s + p.count; }, 0);
      receipt.hidden = false;
      receipt.innerHTML =
        '<div class="receipt"><div class="receipt-in">' +
        '<div class="receipt-main">' +
        '<div class="receipt-covers">' +
        picks.map(function (p) {
          return '<div class="receipt-cover">' + renderCover(p.item, 'mini') +
            (p.count > 1 ? '<span class="receipt-x">×' + p.count + '</span>' : '') + '</div>';
        }).join('') +
        '</div>' +
        '<div style="min-width:0">' +
        '<span class="receipt-title"><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m5 13 4 4L19 7" /></svg>' +
        'Đã gửi ' + totalMyVotes + ' phiếu của bạn</span>' +
        '<div class="receipt-chips">' +
        picks.map(function (p) {
          return '<button type="button" data-open-detail="' + esc(p.item.id) + '" class="receipt-chip">' +
            '<span class="t">' + esc(p.item.title) + '</span>' +
            '<span class="chip-n">' + p.count + ' phiếu</span></button>';
        }).join('') +
        '</div>' +
        (state.votedNote ? '<p class="receipt-note">“' + esc(state.votedNote) + '”</p>' : '') +
        '</div></div>' +
        '<button type="button" id="copyShareBtn" class="btn-sheen btn-p btn-ghost-blush">Copy chia sẻ</button>' +
        '</div></div>';
      var copyBtn = $('copyShareBtn');
      if (copyBtn) {
        copyBtn.addEventListener('click', function () {
          var txt = 'Mình vừa bình chọn truyện lên kệ tiếp theo trên ssochuz library ✦\n' +
            picks.map(function (p, i) { return (i + 1) + '. ' + p.item.title + (p.count > 1 ? ' (' + p.count + ' phiếu)' : ''); }).join('\n');
          copyText(txt, 'Đã copy lựa chọn để dán lên Facebook!');
          var old = copyBtn.textContent;
          copyBtn.textContent = '✓ Đã copy';
          setTimeout(function () { if (copyBtn.textContent === '✓ Đã copy') copyBtn.textContent = old; }, 1800);
        });
      }
    } else if (receipt) {
      receipt.hidden = true;
      receipt.innerHTML = '';
    }

    var card = $('rankingCard');
    if (!card) return;
    if (!state.showResults) {
      card.innerHTML =
        '<div class="sealed-card">' +
        '<div class="sealed-in">' +
        '<div class="sealed-main">' +
        '<div class="sealed-icon"><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 1 1 8 0v3" /></svg></div>' +
        '<div><p class="sealed-title">Kết quả đang tạm ẩn</p>' +
        '<p class="sealed-desc">Bảng xếp hạng sẽ tự mở ngay sau khi bạn gửi phiếu hoặc khi kết thúc đợt bình chọn.</p></div>' +
        '</div>' +
        '<div class="sealed-side">' +
        '<div><p class="sealed-num">' + voters + '</p><p class="sealed-num-label">người tham gia</p></div>' +
        (!state.hasVoted && !state.ended
          ? '<a href="#danh-sach" class="btn-p" style="height:32px;background:var(--poll-bg)">Chọn ngay ↑</a>'
          : '') +
        '</div></div>' +
        '<div class="sealed-strip" aria-hidden="true"><div class="sealed-strip-grid">' +
        '<div class="strip-item"><span class="strip-num s1">1</span><div class="strip-bar"><i class="f1"></i></div></div>' +
        '<div class="strip-item"><span class="strip-num s2">2</span><div class="strip-bar"><i class="f2"></i></div></div>' +
        '<div class="strip-item"><span class="strip-num s3">3</span><div class="strip-bar"><i class="f3"></i></div></div>' +
        '</div></div></div>';
      return;
    }

    var safeTotal = totalVotes || 1;
    var sorted = state.nominees.slice().sort(function (a, b) { return (b.votes || 0) - (a.votes || 0); });
    var leader = sorted[0] || null;
    var runnerUp = sorted[1] || null;
    var maxVotes = Math.max(1, leader ? (leader.votes || 0) : 1);
    var rest = sorted.slice(1);
    var leaderPct = leader ? Math.round(((leader.votes || 0) / safeTotal) * 100) : 0;
    var leaderMyVotes = leader ? (state.votedMap[leader.id] || 0) : 0;
    var gap = leader && runnerUp ? (leader.votes || 0) - (runnerUp.votes || 0) : 0;
    var gapText = !runnerUp ? '' : (gap > 0 ? 'Hơn hạng 2 · ' + gap + ' phiếu' : 'Đang đồng hạng 1');
    if (!sorted.length) {
      card.innerHTML = '<div class="sealed-card"><div class="sealed-in"><div class="sealed-main">' +
        '<div><p class="sealed-title">Chưa có phiếu nào</p>' +
        '<p class="sealed-desc">Bảng xếp hạng sẽ xuất hiện khi đợt này nhận được phiếu bầu đầu tiên.</p></div>' +
        '</div></div></div>';
      return;
    }

    if (state.ended) {
      card.innerHTML = endedTop5Html(sorted, safeTotal, maxVotes);
      animateRankBars(card);
      return;
    }
    var leaderHtml = leader ?
      '<div data-open-detail="' + esc(leader.id) + '" role="button" tabindex="0" style="--i:0" class="leader-card rank-row-in" aria-label="Hạng 1: ' + esc(leader.title) + '">' +
      '<div class="leader-in">' +
      '<span class="' + getRankClass(1) + '" aria-label="Hạng 1">1</span>' +
      '<div class="leader-cover">' + renderCover(leader, 'list') + '</div>' +
      '<div class="leader-meta">' +
      '<div class="leader-badges">' +
      '<span class="lead-badge">Đang dẫn đầu</span>' +
      (gapText ? '<span class="gap-text">' + esc(gapText) + '</span>' : '') +
      (leaderMyVotes > 0 ? '<span class="you-badge">Bạn chọn' + (leaderMyVotes > 1 ? ' · ' + leaderMyVotes + ' phiếu' : '') + '</span>' : '') +
      '</div>' +
      '<h3 class="leader-title">' + esc(leader.title) + '</h3>' +
      '<p class="leader-author">' + esc(leader.needsEnrich ? 'Độc giả đề cử' : (leader.author || '')) + '</p>' +
      '<div class="rank-track leader"><div data-scale="' + (leader.votes > 0 ? '1' : '0') + '" style="--i:0;transform:scaleX(0)" class="rank-bar hot"></div></div>' +
      '</div>' +
      '<div class="rank-side">' +
      '<p class="rank-pct" data-target="' + leaderPct + '">0%</p>' +
      '<p class="rank-cnt" data-target="' + (leader.votes || 0) + '" data-suffix=" phiếu">0 phiếu</p>' +
      '</div></div></div>'
      : '';

    var restHtml = rest.length > 0 ?
      '<div class="rank-list">' + rest.map(function (item, idx) {
        var rankNum = idx + 2;
        var pct = Math.round(((item.votes || 0) / safeTotal) * 100);
        var relScale = item.votes > 0 ? Math.max(0.05, (item.votes || 0) / maxVotes) : 0;
        var myVotes = state.votedMap[item.id] || 0;
        var isTop3 = rankNum <= 3;
        return '<div data-open-detail="' + esc(item.id) + '" role="button" tabindex="0" style="--i:' + (idx + 1) + '" class="rank-row rank-row-in">' +
          '<span class="' + getRankClass(rankNum) + '" aria-label="Hạng ' + rankNum + '">' + rankNum + '</span>' +
          '<div class="rank-thumb">' + renderCover(item, 'mini') + '</div>' +
          '<div class="rank-meta">' +
          '<div class="rank-name-line">' +
          '<span class="rank-name">' + esc(item.title) + '</span>' +
          (item.source === 'community' ? '<span class="mini-badge">Đề cử</span>' : '') +
          (myVotes > 0 ? '<span class="you-badge">Bạn chọn' + (myVotes > 1 ? ' · ' + myVotes + ' phiếu' : '') + '</span>' : '') +
          '</div>' +
          '<div class="rank-track"><div data-scale="' + relScale.toFixed(3) + '" style="--i:' + (idx + 1) + ';transform:scaleX(0)" class="rank-bar ' + (isTop3 ? 'mid' : 'dim') + '"></div></div>' +
          '</div>' +
          '<div class="rank-side">' +
          '<p class="rank-pct' + (isTop3 ? '' : ' dim') + '" data-target="' + pct + '">0%</p>' +
          '<p class="rank-cnt" data-target="' + (item.votes || 0) + '" data-suffix=" phiếu">0 phiếu</p>' +
          '</div>' +
          '<span class="rank-chev" aria-hidden="true">›</span>' +
          '</div>';
      }).join('') + '</div>'
      : '';

    card.innerHTML = leaderHtml + restHtml;
    animateRankBars(card);
  }

  /* ---------- khay đáy ---------- */
  function renderTray() {
    var tray = $('voteTray');
    if (!tray) return;
    var total = getTotalPicked();
    var entries = getPickedEntries();
    var remaining = MAX_VOTES - total;
    var counterEl = $('trayCounter');
    if (counterEl) counterEl.textContent = 'Đã dùng ' + total + ' / ' + MAX_VOTES + ' phiếu';
    var pipsEl = $('trayPips');
    if (pipsEl) {
      pipsEl.innerHTML = Array.from({ length: MAX_VOTES }, function (_, i) {
        return '<span class="tray-pip' + (i < total ? ' on' : '') + '"></span>';
      }).join('');
    }
    var hintEl = $('trayHint');
    if (hintEl) {
      hintEl.textContent = remaining > 0
        ? 'Còn ' + remaining + ' phiếu — bấm + để dồn thêm hoặc gửi ngay'
        : 'Đã đủ ' + MAX_VOTES + ' phiếu (' + entries.length + ' bộ) · Sẵn sàng gửi';
    }
    if (total > 0 && !state.hasVoted && !state.ended) {
      tray.classList.add('visible');
      document.body.classList.add('dock-open');
      var coverSlots = entries.map(function (pair) {
        var item = state.nominees.find(function (c) { return c.id === pair[0]; });
        if (!item) return '';
        return '<div class="tray-slot" title="Giảm 1 phiếu: ' + esc(item.title) + '">' +
          '<div class="cover-mini">' + renderCover(item, 'mini') + '</div>' +
          '<span class="tray-slot-n">×' + pair[1] + '</span>' +
          '<button type="button" data-vote-dec="' + esc(item.id) + '" aria-label="Giảm 1 phiếu cho ' + esc(item.title) + '" class="tray-slot-dec">−</button>' +
          '</div>';
      }).join('');
      var emptySlots = Array.from({ length: remaining }, function () {
        return '<div class="tray-empty-slot">+1</div>';
      }).join('');
      var slotsEl = $('traySlots');
      if (slotsEl) slotsEl.innerHTML = coverSlots + emptySlots;
    } else {
      tray.classList.remove('visible');
      document.body.classList.remove('dock-open');
    }
  }

  /* ---------- modal xem văn án ---------- */
  var lastFocusEl = null;
  function focusModalClose(modalId) {
    var btn = document.querySelector('#' + modalId + ' .modal-close');
    if (btn && btn.focus) btn.focus();
  }
  function openDetail(id, dir) {
    var pool = getFiltered();
    var navList = pool.some(function (n) { return n.id === id; }) ? pool : state.nominees;
    var curIdx = navList.findIndex(function (n) { return n.id === id; });
    var item = navList[curIdx];
    if (!item) return;
    var prevItem = navList[(curIdx - 1 + navList.length) % navList.length];
    var nextItem = navList[(curIdx + 1) % navList.length];
    state.activeModalId = id;
    var count = state.votesMap[id] || 0;
    var totalPicked = getTotalPicked();
    var slideCls = dir === 'next' ? 'modal-slide-next' : (dir === 'prev' ? 'modal-slide-prev' : '');
    var bodyEl = $('synopsisBody');
    if (!bodyEl) return;
    var refLink = item.referenceUrl && isHttpUrl(item.referenceUrl)
      ? '<a href="' + esc(item.referenceUrl) + '" target="_blank" rel="noopener noreferrer">Mở link tham khảo ›</a>'
      : '';
    bodyEl.innerHTML =
      '<div class="' + slideCls + '">' +
      '<div class="syn-layout">' +
      '<div class="syn-cover">' + renderCover(item, 'grid') +
      (item.isAdult ? '<span class="badge-18">18+</span>' : '') +
      '</div>' +
      '<div class="syn-info">' +
      '<h3 id="synopsisTitle" class="syn-title poll-serif">' + esc(item.title) + '</h3>' +
      '<p class="syn-byline">' + esc(item.needsEnrich ? 'Độc giả đề cử' : (item.author || 'Admin đang tra cứu')) + (item.year ? ' · ' + esc(item.year) : '') + '</p>' +
      (item.needsEnrich
        ? '<div class="syn-pending">Truyện do độc giả đề xuất, admin sẽ sớm bổ sung ảnh bìa và văn án. Bạn vẫn có thể bình chọn ngay!' + refLink + '</div>'
        : (item.tags && item.tags.length
          ? '<div class="syn-tags">' + item.tags.map(function (t) { return '<span class="tag-chip">' + esc(t) + '</span>'; }).join('') + '</div>'
          : '') +
          '<p class="syn-text">' + esc(item.synopsis || item.hook || '') + '</p>') +
      '</div></div>' +
      '<div class="syn-foot">' +
      (navList.length > 1 ? '<div class="syn-nav">' +
      '<button type="button" data-open-detail="' + esc(prevItem.id) + '" data-dir="prev" class="btn-p">← Trước</button>' +
      '<button type="button" data-open-detail="' + esc(nextItem.id) + '" data-dir="next" class="btn-p">Sau →</button>' +
      '</div>' : '') +
      '<div class="syn-vote" data-vote-wrap>' + renderVoteControlHtml(item, count, totalPicked) + '</div>' +
      '</div></div>';
    var modal = $('synopsisModal');
    if (modal && !modal.classList.contains('open')) {
      lastFocusEl = document.activeElement;
      modal.classList.add('open');
      document.body.style.overflow = 'hidden';
      focusModalClose('synopsisModal');
    }
  }
  function openNominate() {
    if (state.ended) { showToast('Đợt bình chọn đã kết thúc — cảm ơn bạn đã quan tâm!'); return; }
    var hint = $('duplicateHint');
    if (hint) { hint.hidden = true; hint.className = 'dup-hint'; }
    var submitBtn = $('submitNominateBtn');
    if (submitBtn) submitBtn.disabled = false;
    var modal = $('nominateModal');
    if (modal) {
      lastFocusEl = document.activeElement;
      modal.classList.add('open');
    }
    document.body.style.overflow = 'hidden';
    setTimeout(function () { var i = $('nomTitleInput'); if (i) i.focus(); }, 80);
  }
  function openConfirm() {
    var entries = getPickedEntries();
    if (!entries.length || state.hasVoted || state.ended) return;
    var listEl = $('confirmList');
    if (listEl) {
      listEl.innerHTML = entries.map(function (pair) {
        var item = state.nominees.find(function (n) { return n.id === pair[0]; });
        return item ? '<div class="cf-item"><span class="cf-title">' + esc(item.title) + '</span><span class="chip-n">' + pair[1] + ' phiếu</span></div>' : '';
      }).join('') + '<div class="cf-total">Tổng: ' + getTotalPicked() + ' / ' + MAX_VOTES + ' phiếu</div>';
    }
    var noteEl = $('trayNoteInput');
    var cn = $('confirmNote');
    if (cn) {
      var note = noteEl ? noteEl.value.trim() : '';
      cn.hidden = !note;
      cn.textContent = note ? '“' + note + '”' : '';
    }
    var m = $('confirmModal');
    if (m) m.classList.add('open');
    document.body.style.overflow = 'hidden';
    setTimeout(function () { var b = $('cancelConfirmBtn'); if (b) b.focus(); }, 60);
  }
  function closeConfirm() {
    var m = $('confirmModal');
    if (m) m.classList.remove('open');
    if (!document.querySelector('.modal-backdrop.open')) document.body.style.overflow = '';
    var sb = $('submitVoteBtn');
    if (sb && m && m.contains(document.activeElement)) sb.focus();
  }
  function closeModals() {
    var sm = $('synopsisModal');
    var nm = $('nominateModal');
    var cf = $('confirmModal');
    if (sm) sm.classList.remove('open');
    if (nm) nm.classList.remove('open');
    if (cf) cf.classList.remove('open');
    state.activeModalId = null;
    document.body.style.overflow = '';
    if (lastFocusEl && lastFocusEl.focus && document.contains(lastFocusEl)) {
      try { lastFocusEl.focus(); } catch (e) { /* phần tử đã bị vẽ lại */ }
    }
    lastFocusEl = null;
  }

  /* ---------- hành động phiếu ---------- */
  function adjustVote(id, delta) {
    if (state.hasVoted || state.ended) return;
    var prevTotal = getTotalPicked();
    var cur = state.votesMap[id] || 0;
    if (delta > 0) {
      if (prevTotal >= MAX_VOTES) {
        showToast('Bạn đã dùng hết ' + MAX_VOTES + ' phiếu — bấm − ở bộ khác để đổi nhé!');
        return;
      }
      state.votesMap[id] = cur + 1;
    } else {
      if (cur <= 0) return;
      if (cur === 1) delete state.votesMap[id];
      else state.votesMap[id] = cur - 1;
    }
    var nextTotal = getTotalPicked();
    var crossedLimit = (prevTotal >= MAX_VOTES) !== (nextTotal >= MAX_VOTES);
    syncVoteUI(id, crossedLimit, delta > 0);
    var modalVote = document.querySelector('#synopsisModal [data-vote-wrap]');
    if (state.activeModalId === id && modalVote) {
      var item = state.nominees.find(function (n) { return n.id === id; });
      if (item) {
        modalVote.innerHTML = renderVoteControlHtml(item, state.votesMap[id] || 0, nextTotal, delta > 0);
        if (delta > 0) spawnFloatPlus(modalVote);
      }
    }
    renderTray();
    saveDraft();
  }

  var voting = false;
  function submitVote() {
    if (voting || state.hasVoted || state.ended || !state.campaign) return;
    var entries = getPickedEntries();
    if (!entries.length) return;
    voting = true;
    var btn = $('submitVoteBtn');
    var oldText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Đang gửi…'; }
    var allocations = {};
    entries.forEach(function (pair) { allocations[pair[0]] = pair[1]; });
    var noteEl = $('trayNoteInput');
    var note = noteEl ? noteEl.value.trim() : '';
    fetch(apiUrl('/api/poll/vote'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ campaignId: state.campaign.id, allocations: allocations, note: note, voterToken: voterToken() }),
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        return { res: res, data: data };
      });
    }).then(function (out) {
      var res = out.res, data = out.data;
      if (res.ok && data && data.ok) {
        if (Array.isArray(data.nominees)) {
          var voteMap = {};
          data.nominees.forEach(function (n) { voteMap[n.id] = n.votes; });
          state.nominees.forEach(function (n) { if (voteMap[n.id] != null) n.votes = voteMap[n.id]; });
        }
        if (data.voterCount != null) state.voterCount = data.voterCount;
        if (data.totalVotes != null) state.totalVotes = data.totalVotes;
        state.showResults = !!data.showResults;
        state.hasVoted = true;
        saveDraft(); /* đã bầu -> saveDraft tự xoá nháp */
        state.votedMap = Object.assign({}, state.votesMap);
        state.votedNote = note;
        syncVoteUI(null, true, false);
        renderTray();
        renderResults();
        showToast('Cảm ơn bạn đã bình chọn!', true);
        var kr = $('ket-qua');
        if (kr && kr.scrollIntoView) kr.scrollIntoView({ behavior: smoothOrAuto(), block: 'start' });
      } else if (res.status === 409 && data && data.code === 'already-voted') {
        showToast((data && data.error) || 'Bạn đã gửi phiếu cho đợt này rồi.');
        loadCurrent();
      } else {
        showToast((data && data.error) || 'Chưa gửi được phiếu — thử lại nhé.');
      }
    }).catch(function () {
      showToast('Chưa gửi được phiếu — kiểm tra mạng rồi thử lại.');
    }).then(function () {
      voting = false;
      if (btn) { btn.disabled = false; btn.textContent = oldText; }
    });
  }

  /* ---------- đề xuất truyện mới ---------- */
  function showDupNominee(dupNom) {
    var hint = $('duplicateHint');
    var submitBtn = $('submitNominateBtn');
    if (submitBtn) submitBtn.disabled = true;
    if (!hint) return;
    hint.hidden = false;
    hint.className = 'dup-hint is-nom';
    hint.innerHTML = '<span><strong>' + esc(dupNom.title) + '</strong> đã có trong danh sách!</span>' +
      '<button type="button" data-jump-nom="' + esc(dupNom.id) + '" class="dup-act">Xem ngay ›</button>';
  }
  function showDupLibrary(dupLib) {
    var hint = $('duplicateHint');
    var submitBtn = $('submitNominateBtn');
    if (submitBtn) submitBtn.disabled = true;
    if (!hint) return;
    hint.hidden = false;
    hint.className = 'dup-hint is-lib';
    var url = dupLib.url && /^\/truyen\//.test(dupLib.url) ? dupLib.url : '/';
    hint.innerHTML = '<span><strong>' + esc(dupLib.title) + '</strong> đã có sẵn trên thư viện' +
      (dupLib.status ? ' (' + esc(dupLib.status) + ')' : '') + '!</span>' +
      '<a href="' + esc(url) + '" class="dup-act" target="_blank" rel="noopener noreferrer">Đọc ngay ›</a>';
  }
  function showNomError(msg) {
    var hint = $('duplicateHint');
    if (!hint) { showToast(msg); return; }
    hint.hidden = false;
    hint.className = 'dup-hint is-err';
    hint.textContent = msg;
  }
  function checkDuplicate() {
    var input = $('nomTitleInput');
    var hint = $('duplicateHint');
    var submitBtn = $('submitNominateBtn');
    if (!input || !hint) return;
    var q = norm(input.value);
    if (submitBtn) submitBtn.disabled = false;
    if (q.length < 2) { hint.hidden = true; return; }
    var dupNom = state.nominees.find(function (n) { return norm(n.title) === q; });
    if (dupNom) { showDupNominee(dupNom); return; }
    var dupLib = state.existingLibrary.find(function (b) { return norm(b.title) === q; });
    if (dupLib) { showDupLibrary(dupLib); return; }
    hint.hidden = true;
  }

  var nominating = false;
  function submitNominate(e) {
    e.preventDefault();
    if (nominating || !state.campaign || state.ended) return;
    var titleEl = $('nomTitleInput');
    var metaEl = $('nomAuthorInput');
    var title = titleEl ? titleEl.value.trim() : '';
    if (title.length < 2) { showNomError('Nhập tên truyện từ 2 ký tự nhé.'); return; }
    nominating = true;
    var submitBtn = $('submitNominateBtn');
    if (submitBtn) submitBtn.disabled = true;
    fetch(apiUrl('/api/poll/nominate'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        campaignId: state.campaign.id,
        title: title,
        authorOrLink: metaEl ? metaEl.value.trim() : '',
        voterToken: voterToken(),
      }),
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        return { res: res, data: data };
      });
    }).then(function (out) {
      var res = out.res, data = out.data;
      if (res.ok && data && data.ok && data.nominee) {
        var newItem = data.nominee;
        splitTitle(newItem);
        if (newItem.votes == null) newItem.votes = 0;
        state.nominees.unshift(newItem);
        state.flashId = newItem.id;
        if (!state.hasVoted && getTotalPicked() < MAX_VOTES) {
          state.votesMap[newItem.id] = 1;
        }
        var form = $('nominateForm');
        if (form) form.reset();
        closeModals();
        state.filter = 'all';
        state.search = '';
        var searchEl = $('searchInput');
        if (searchEl) searchEl.value = '';
        var clearBtn = $('clearSearchBtn');
        if (clearBtn) clearBtn.hidden = true;
        renderFilters(false);
        renderGrid(false);
        renderTray();
        renderResults();
        showToast('Đã thêm “' + title + '” vào danh sách bình chọn!', true);
        requestAnimationFrame(function () {
          var cardEl = document.getElementById('card-' + newItem.id);
          if (cardEl && cardEl.scrollIntoView) cardEl.scrollIntoView({ behavior: smoothOrAuto(), block: 'center' });
        });
        setTimeout(function () { state.flashId = null; }, 2000);
      } else if (res.status === 409 && data && data.code === 'dup-nominee' && data.existing) {
        showDupNominee(data.existing);
      } else if (res.status === 409 && data && data.code === 'dup-library' && data.existing) {
        showDupLibrary(data.existing);
      } else if (res.status === 429) {
        showNomError((data && data.error) || 'Bạn đang đề xuất quá nhanh — thử lại sau ít phút.');
      } else {
        showNomError((data && data.error) || 'Chưa đề xuất được — thử lại nhé.');
      }
    }).catch(function () {
      showNomError('Chưa đề xuất được — kiểm tra mạng rồi thử lại.');
    }).then(function () {
      nominating = false;
      var b = $('submitNominateBtn');
      if (b) { b.disabled = false; /* checkDuplicate() sẽ khoá lại nếu trùng */ checkDuplicate(); }
    });
  }

  /* ---------- đồng hồ đếm ngược ---------- */
  var cdTimer = null;
  function updateCountdown() {
    var el = $('countdownText');
    var wrap = $('countdownWrap');
    if (!el) return;
    var endsAt = state.campaign && state.campaign.endsAt;
    var end = endsAt ? Date.parse(endsAt) : NaN;
    if (!Number.isFinite(end)) {
      if (wrap) wrap.hidden = true;
      return;
    }
    if (wrap) wrap.hidden = false;
    var diff = end - Date.now();
    if (diff <= 0) {
      el.textContent = 'Đã kết thúc';
      el.classList.remove('soon');
      if (cdTimer) { clearInterval(cdTimer); cdTimer = null; }
      return;
    }
    var p2 = function (v) { return String(v).padStart(2, '0'); };
    var d = Math.floor(diff / 86400000);
    var h = Math.floor(diff / 3600000) % 24;
    var m = Math.floor(diff / 60000) % 60;
    var s = Math.floor(diff / 1000) % 60;
    el.textContent = 'Còn ' + d + ' ngày ' + p2(h) + ':' + p2(m) + ':' + p2(s);
    el.classList.toggle('soon', diff < 86400000);
  }
  function startCountdown() {
    if (cdTimer) { clearInterval(cdTimer); cdTimer = null; }
    updateCountdown();
    if (state.campaign && state.campaign.endsAt && Number.isFinite(Date.parse(state.campaign.endsAt))) {
      cdTimer = setInterval(updateCountdown, 1000);
    }
  }

  /* ---------- nạp dữ liệu đợt hiện tại ---------- */
  function applyCurrent(data) {
    state.campaign = data.campaign || null;
    state.nominees = (data.nominees || []).map(function (n) {
      splitTitle(n);
      if (n.votes == null) n.votes = 0;
      return n;
    });
    state.existingLibrary = data.existingLibraryTitles || [];
    state.voterCount = data.voterCount || 0;
    state.totalVotes = data.totalVotes || 0;
    state.showResults = !!data.showResults;
    state.ended = !!(state.campaign && state.campaign.ended);
    MAX_VOTES = state.campaign ? (parseInt(state.campaign.maxVotesPerUser, 10) || 3) : 3;
    if (data.myBallot) {
      state.hasVoted = true;
      state.votedMap = Object.assign({}, data.myBallot.allocations || {});
      state.votedNote = data.myBallot.note || '';
      state.votesMap = {};
    }
    if (!state.hasVoted) loadDraft();

    var labelEl = $('campaignLabelText');
    if (labelEl) labelEl.textContent = state.campaign ? (state.campaign.label || 'Đợt bình chọn') : 'Đợt bình chọn tiếp theo';
    var maxEl = $('heroMaxVotes');
    if (maxEl) maxEl.textContent = String(MAX_VOTES);
    if (state.ended) {
      var ht = $('heroTitleText');
      if (ht) ht.textContent = 'Kết quả đợt bình chọn';
      var heroSub = $('heroSubText');
      if (heroSub) {
        var top = null;
        state.nominees.forEach(function (n) { if (!top || (n.votes || 0) > (top.votes || 0)) top = n; });
        heroSub.textContent = top && (top.votes || 0) > 0
          ? 'Đợt bình chọn đã kết thúc — “' + top.title + '” chính thức lên kệ. Cảm ơn ' + state.voterCount + ' bạn đọc đã tham gia!'
          : 'Đợt bình chọn đã kết thúc. Cảm ơn bạn đã đồng hành cùng đợt bình chọn này!';
      }
      ['openNominateBtn', 'bottomNominateLink', 'emptyNominateBtn'].forEach(function (id) { var b = $(id); if (b) b.hidden = true; });
      var np = document.querySelector('.nom-prompt');
      if (np) np.hidden = true;
      try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
    }
    var votersEl = $('voterCountText');
    if (votersEl) votersEl.textContent = String(state.voterCount);

    var noCampaign = $('noCampaign');
    var listSection = $('danh-sach');
    var resultsSection = $('ket-qua');
    var loadingEl = $('pollLoading');
    if (loadingEl) loadingEl.hidden = true;
    if (!state.campaign) {
      if (noCampaign) noCampaign.hidden = false;
      if (listSection) listSection.hidden = true;
      if (resultsSection) resultsSection.hidden = true;
      renderTray();
      startCountdown();
      var aw = $('announceWrap');
      if (aw) { aw.hidden = true; aw.innerHTML = ''; }
      return;
    }
    if (noCampaign) noCampaign.hidden = true;
    if (listSection) listSection.hidden = state.ended;
    if (resultsSection) resultsSection.hidden = false;
    startCountdown();
    renderFilters(false);
    renderGrid(false);
    renderResults();
    renderTray();
    renderAnnounce();
  }
  function showLoadError() {
    var loadingEl = $('pollLoading');
    if (loadingEl) loadingEl.hidden = true;
    var noCampaign = $('noCampaign');
    if (noCampaign) noCampaign.hidden = false;
    var t = $('noCampaignTitle');
    if (t) t.textContent = 'Chưa tải được đợt bình chọn';
    var d = $('noCampaignDesc');
    if (d) d.textContent = 'Kết nối có thể đang chập chờn — bạn thử tải lại trang sau giây lát nhé.';
    var listSection = $('danh-sach');
    var resultsSection = $('ket-qua');
    if (listSection) listSection.hidden = true;
    if (resultsSection) resultsSection.hidden = true;
  }
  function loadCurrent() {
    return fetch(apiUrl('/api/poll/current?token=' + encodeURIComponent(voterToken())), {
      headers: { accept: 'application/json' },
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok || !data || data.ok === false) throw new Error('poll-current-failed');
        applyCurrent(data);
      });
    }).catch(function () {
      showLoadError();
    });
  }

  /* ---------- sự kiện ---------- */
  function bindEvents() {
    ['openNominateBtn', 'bottomNominateLink'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('click', openNominate);
    });
    var emptyNomBtn = $('emptyNominateBtn');
    if (emptyNomBtn) emptyNomBtn.addEventListener('click', function () {
      openNominate();
      var ti = $('nomTitleInput');
      var q = state.search.trim();
      if (ti && q) { ti.value = q; checkDuplicate(); }
    });
    var closeSyn = $('closeSynopsisBtn');
    if (closeSyn) closeSyn.addEventListener('click', closeModals);
    var closeNom = $('closeNominateBtn');
    if (closeNom) closeNom.addEventListener('click', closeModals);
    var cancelNom = $('cancelNominateBtn');
    if (cancelNom) cancelNom.addEventListener('click', closeModals);
    var synModal = $('synopsisModal');
    if (synModal) synModal.addEventListener('click', function (e) { if (e.target.id === 'synopsisModal') closeModals(); });
    var nomModal = $('nominateModal');
    if (nomModal) nomModal.addEventListener('click', function (e) { if (e.target.id === 'nominateModal') closeModals(); });

    var searchTimer = 0;
    var searchEl = $('searchInput');
    if (searchEl) {
      searchEl.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && searchEl.value) {
          e.stopPropagation();
          state.search = '';
          searchEl.value = '';
          var cb2 = $('clearSearchBtn');
          if (cb2) cb2.hidden = true;
          renderGrid(false);
        }
      });
      searchEl.addEventListener('input', function (e) {
        state.search = e.target.value;
        var clearBtn = $('clearSearchBtn');
        if (clearBtn) clearBtn.hidden = state.search.trim().length === 0;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { renderGrid(false); }, 120);
      });
    }
    var clearBtn = $('clearSearchBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        state.search = '';
        var si = $('searchInput');
        if (si) si.value = '';
        clearBtn.hidden = true;
        renderGrid(true);
        if (si) si.focus();
      });
    }
    var resetBtn = $('resetFilterBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state.search = '';
        state.filter = 'all';
        var si = $('searchInput');
        if (si) si.value = '';
        var cb = $('clearSearchBtn');
        if (cb) cb.hidden = true;
        renderFilters(false);
        renderGrid(true);
      });
    }
    var toggleNote = $('toggleNoteBtn');
    if (toggleNote) {
      toggleNote.addEventListener('click', function () {
        var wrap = $('trayNoteWrap');
        if (!wrap) return;
        wrap.hidden = !wrap.hidden;
        if (!wrap.hidden) {
          var input = $('trayNoteInput');
          if (input) input.focus();
        }
      });
    }
    var submitBtn = $('submitVoteBtn');
    if (submitBtn) submitBtn.addEventListener('click', openConfirm);
    var doSubmitBtn = $('doSubmitVoteBtn');
    if (doSubmitBtn) doSubmitBtn.addEventListener('click', function () { closeConfirm(); submitVote(); });
    ['closeConfirmBtn', 'cancelConfirmBtn'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('click', function () { closeConfirm(); var sb = $('submitVoteBtn'); if (sb) sb.focus(); });
    });
    var cfModal = $('confirmModal');
    if (cfModal) cfModal.addEventListener('click', function (e) { if (e.target.id === 'confirmModal') closeConfirm(); });
    var shareBtn = $('sharePollBtn');
    if (shareBtn) shareBtn.addEventListener('click', function () {
      var label = state.campaign ? (state.campaign.label || 'đợt bình chọn') : 'đợt bình chọn';
      copyText('Đợt bình chọn truyện lên kệ “' + label + '” đang mở trên ssochuz library — chọn ngay nhé: ' + location.href.split('#')[0], 'Đã copy link chia sẻ!');
    });
    var noteInput = $('trayNoteInput');
    if (noteInput) noteInput.addEventListener('input', saveDraft);
    var nomTitle = $('nomTitleInput');
    if (nomTitle) nomTitle.addEventListener('input', checkDuplicate);
    var nomForm = $('nominateForm');
    if (nomForm) nomForm.addEventListener('submit', submitNominate);

    /* Ảnh bìa lỗi tải ⇒ ẩn <img> (nghe ở capture vì 'error' không nổi bọt), nền fallback hiện lên. */
    document.addEventListener('error', function (e) {
      var t = e.target;
      if (t && t.tagName === 'IMG' && t.hasAttribute('data-cover-img')) {
        t.style.display = 'none';
      }
    }, true);

    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a[href]')) return;
      var f = e.target.closest('[data-filter]');
      if (f) {
        state.filter = f.dataset.filter;
        renderFilters(false);
        renderGrid(true);
        return;
      }
      var lay = e.target.closest('[data-layout]');
      if (lay) {
        var nextLayout = lay.dataset.layout;
        if (nextLayout !== state.layout) {
          state.layout = nextLayout;
          saveLayout();
          syncLayoutButtons();
          renderGrid(true);
        }
        return;
      }
      var inc = e.target.closest('[data-vote-inc]');
      if (inc) {
        e.stopPropagation();
        adjustVote(inc.dataset.voteInc, 1);
        return;
      }
      var dec = e.target.closest('[data-vote-dec]');
      if (dec) {
        e.stopPropagation();
        adjustVote(dec.dataset.voteDec, -1);
        return;
      }
      var jump = e.target.closest('[data-jump-nom]');
      if (jump) {
        closeModals();
        openDetail(jump.dataset.jumpNom);
        return;
      }
      var det = e.target.closest('[data-open-detail]');
      if (det) {
        openDetail(det.dataset.openDetail, det.dataset.dir || null);
      }
    });

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        var nomM = $('nominateModal');
        var cfM = $('confirmModal');
        if (state.activeModalId || (nomM && nomM.classList.contains('open')) || (cfM && cfM.classList.contains('open'))) return;
        e.preventDefault();
        var si = $('searchInput');
        if (si) si.focus();
        return;
      }
      if (e.key === 'Escape') { closeModals(); return; }
      if (state.activeModalId && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        var pool = getFiltered();
        var navList = pool.some(function (n) { return n.id === state.activeModalId; }) ? pool : state.nominees;
        var idx = navList.findIndex(function (n) { return n.id === state.activeModalId; });
        if (idx > -1 && navList.length > 1) {
          var isRight = e.key === 'ArrowRight';
          var nextIdx = isRight ? (idx + 1) % navList.length : (idx - 1 + navList.length) % navList.length;
          openDetail(navList[nextIdx].id, isRight ? 'next' : 'prev');
        }
        return;
      }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-open-detail]')) {
        var detEl = e.target.closest('[data-open-detail]');
        if (detEl === e.target) {
          e.preventDefault();
          openDetail(detEl.dataset.openDetail);
        }
      }
    });
  }

  function initObservers() {
    var hero = $('heroSection');
    if (hero && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        hero.classList.toggle('is-paused', !entries[0].isIntersecting);
      }, { threshold: 0.02 }).observe(hero);
    }
    var bar = $('filterBar');
    if (bar && 'ResizeObserver' in window) {
      var resizeRaf = 0;
      new ResizeObserver(function () {
        if (resizeRaf) return;
        resizeRaf = requestAnimationFrame(function () {
          resizeRaf = 0;
          moveTabLine(true);
        });
      }).observe(bar);
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { moveTabLine(true); }).catch(function () {});
    }
  }

  try { var savedLayout = localStorage.getItem('ssochuz-poll-layout'); if (savedLayout === 'list' || savedLayout === 'grid') state.layout = savedLayout; } catch (e) {}
  bindEvents();
  syncLayoutButtons();
  initObservers();
  loadCurrent();
})();

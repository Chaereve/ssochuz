/* ============================================================================
   cz-poll-admin.js · bàn quản trị tối thiểu cho đợt bình chọn (/khao-sat-admin)
   ----------------------------------------------------------------------------
   Vì sao không nhét vào trang quản trị chính: admin.html/admin.js là bundle
   Preact/TipTap rất lớn; đợt bình chọn chỉ cần vài thao tác (tạo đợt, thêm
   ứng viên từ thư viện, bổ sung bìa/văn án cho đề cử mới, gộp trùng, xem +
   xuất kết quả) nên trang riêng gọn nhẹ dùng chung X-Admin-Key với các đường
   /api/poll/admin/* là đủ và an toàn. Khoá chỉ lưu trong sessionStorage.
   Sửa ở src/ rồi chạy `npm run build` — tệp ở gốc là bản rút gọn.
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  /* CZ_API có thể đã kèm https:// (cz-config.js chuẩn hoá) hoặc trơn — xử lý cả hai. */
  var API_BASE = (function () {
    var u = String(window.CZ_API || '').trim().replace(/\/+$/, '');
    if (!u) return '';
    return /^https?:\/\//i.test(u) ? u : 'https://' + u;
  })();

  var state = {
    key: '',
    campaigns: [],
    currentId: '',
    results: null,
    library: [],
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function msg(text, isErr, top) {
    var el = $(top ? 'paMsgTop' : 'paMsg');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('err', !!isErr);
  }
  function api(path, opt) {
    opt = opt || {};
    var headers = { 'content-type': 'application/json' };
    if (state.key) headers['x-admin-key'] = state.key;
    return fetch(API_BASE + path, {
      method: opt.method || 'GET',
      headers: headers,
      body: opt.body ? JSON.stringify(opt.body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        return { res: res, data: data };
      });
    });
  }
  function apiErrText(out, fallback) {
    if (out.data && out.data.error) return out.data.error;
    if (out.res.status === 401) return 'Sai X-Admin-Key — kiểm tra lại khoá rồi Kết nối lại.';
    if (out.res.status === 503) return 'Kho bình chọn chưa bật (thiếu binding POLL_DO) — xem worker/POLL.md.';
    return fallback || 'Thao tác chưa thành công.';
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function toLocalInputValue(iso) {
    var d = new Date(iso || '');
    if (!Number.isFinite(d.getTime())) return '';
    var local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /* ---------- đợt bình chọn ---------- */
  function renderCampaignList() {
    var box = $('paCampaignList');
    if (!box) return;
    if (!state.campaigns.length) {
      box.innerHTML = '<span class="pa-empty">Chưa có đợt nào — tạo đợt đầu tiên bên dưới.</span>';
      return;
    }
    box.innerHTML = state.campaigns.map(function (c) {
      var on = c.id === state.currentId;
      return '<button type="button" class="btn-p' + (on ? ' is-on' : '') + '" data-pa-campaign="' + esc(c.id) + '">' +
        esc(c.label || c.id) +
        '<span class="chip-n">' + (c.ended ? 'Đã kết thúc' : esc(c.status || 'active')) + '</span>' +
        '<span class="pa-chip">' + (c.nomineeCount || 0) + ' bộ · ' + (c.voterCount || 0) + ' người</span>' +
        '</button>';
    }).join('');
  }
  function fillCampaignForm(c) {
    $('paCampaignId').value = c ? c.id : '';
    $('paLabel').value = c ? (c.label || '') : '';
    $('paEndsAt').value = c ? toLocalInputValue(c.endsAt) : toLocalInputValue(new Date(Date.now() + 14 * 86400000).toISOString());
    $('paMaxVotes').value = c ? (c.maxVotesPerUser || 3) : 3;
    $('paShowMode').value = c ? (c.showResultsMode || 'after_vote') : 'after_vote';
    $('paStatus').value = c && c.status === 'closed' ? 'closed' : 'active';
    $('paAutoPublish').checked = c ? !!c.autoPublishNomination : true;
  }
  function loadCampaigns(selectId) {
    return api('/api/poll/admin/campaigns').then(function (out) {
      if (!out.res.ok || !out.data || !out.data.ok) {
        msg(apiErrText(out, 'Chưa tải được danh sách đợt.'), true, true);
        return false;
      }
      state.campaigns = out.data.campaigns || [];
      var card = $('paCampaignCard');
      if (card) card.hidden = false;
      var want = selectId || state.currentId;
      if (!state.campaigns.some(function (c) { return c.id === want; })) {
        want = state.campaigns.length ? state.campaigns[0].id : '';
      }
      state.currentId = want;
      renderCampaignList();
      if (want) return selectCampaign(want);
      fillCampaignForm(null);
      return true;
    }).catch(function () {
      msg('Mạng có vấn đề — chưa tải được danh sách đợt.', true, true);
      return false;
    });
  }
  function selectCampaign(id) {
    state.currentId = id;
    renderCampaignList();
    return api('/api/poll/admin/results?campaignId=' + encodeURIComponent(id)).then(function (out) {
      if (!out.res.ok || !out.data || !out.data.ok) {
        msg(apiErrText(out, 'Chưa tải được đợt bình chọn.'), true);
        return false;
      }
      state.results = out.data;
      fillCampaignForm(out.data.campaign);
      renderWorkspace(out.data);
      return true;
    }).catch(function () {
      msg('Mạng có vấn đề — chưa tải được đợt bình chọn.', true);
      return false;
    });
  }
  function saveCampaign(e) {
    e.preventDefault();
    var endsVal = $('paEndsAt').value;
    var campaign = {
      id: $('paCampaignId').value.trim(),
      label: $('paLabel').value.trim(),
      endsAt: endsVal ? new Date(endsVal).toISOString() : '',
      maxVotesPerUser: parseInt($('paMaxVotes').value, 10) || 3,
      showResultsMode: $('paShowMode').value,
      autoPublishNomination: $('paAutoPublish').checked,
      status: $('paStatus').value,
    };
    api('/api/poll/admin/campaign', { method: 'POST', body: { campaign: campaign } }).then(function (out) {
      if (!out.res.ok || !out.data || !out.data.ok) {
        msg(apiErrText(out, 'Chưa lưu được đợt.'), true);
        return;
      }
      msg('Đã lưu đợt “' + (out.data.campaign.label || out.data.campaign.id) + '”.', false);
      return loadCampaigns(out.data.campaign.id);
    }).then(function () {
      if (state.results) msg('Đã lưu đợt.', false);
    }).catch(function () { msg('Mạng có vấn đề — chưa lưu được đợt.', true); });
  }

  /* ---------- không gian làm việc của một đợt ---------- */
  function showWorkspaceCards(show) {
    ['paWorkspace', 'paAddCard', 'paNomineesCard', 'paMergeCard', 'paBallotsCard'].forEach(function (id) {
      var el = $(id);
      if (el) el.hidden = !show;
    });
  }
  function renderWorkspace(data) {
    showWorkspaceCards(true);
    var c = data.campaign || {};
    var labelEl = $('paCurrentLabel');
    if (labelEl) labelEl.textContent = '“' + (c.label || c.id || '') + '”';
    var stats = $('paStats');
    if (stats) {
      var visible = (data.nominees || []).filter(function (n) { return n.status === 'published'; }).length;
      var needing = (data.nominees || []).filter(function (n) { return n.needsEnrich && n.status !== 'merged'; }).length;
      stats.innerHTML =
        '<span class="pa-chip hot">' + visible + ' bộ đang hiện</span>' +
        '<span class="pa-chip">' + needing + ' bộ cần bổ sung</span>' +
        '<span class="pa-chip">' + (data.voterCount || 0) + ' người đã bầu</span>' +
        '<span class="pa-chip">' + (data.totalVotes || 0) + ' phiếu</span>' +
        (c.ended ? '<span class="pa-chip hot">Đã kết thúc</span>' : '');
    }
    renderNominees(data.nominees || []);
    renderBallots(data.ballots || []);
    fillMergeSelects(data.nominees || []);
  }

  function field(labelText, inner) {
    return '<div class="pa-field"><label>' + labelText + '</label>' + inner + '</div>';
  }
  function inputCls() { return 'class="poll-input"'; }
  function renderNominees(list) {
    var box = $('paNominees');
    if (!box) return;
    var alive = list.filter(function (n) { return n.status !== 'merged'; });
    var merged = list.filter(function (n) { return n.status === 'merged'; });
    if (!alive.length && !merged.length) {
      box.innerHTML = '<p class="pa-empty">Đợt này chưa có ứng viên nào.</p>';
      return;
    }
    /* Ứng viên đang sống lên trước (đúng thứ tự hiện trên trang), bộ đã gộp xuống cuối dạng ghi chú. */
    var ordered = alive.concat(merged);
    box.innerHTML = ordered.map(function (n) {
      var isMerged = n.status === 'merged';
      var chips =
        '<span class="pa-chip">' + (n.source === 'community' ? 'Độc giả đề cử' : 'Thư viện') + '</span>' +
        '<span class="pa-chip hot">' + (n.votes || 0) + ' phiếu</span>' +
        (n.needsEnrich && !isMerged ? '<span class="pa-chip hot">Cần bổ sung</span>' : '') +
        (n.status === 'hidden' ? '<span class="pa-chip hot">Đang ẩn</span>' : '') +
        (isMerged ? '<span class="pa-chip">Đã gộp vào bộ khác</span>' : '');
      var head = '<div class="pa-nom-head"><div><span class="pa-nom-title">' + esc(n.title) + '</span>' + chips + '</div>' +
        (isMerged ? '' :
          '<div class="pa-row">' +
          '<button type="button" class="btn-p" style="height:32px" data-pa-hide="' + esc(n.id) + '">' + (n.status === 'hidden' ? 'Hiện lại' : 'Ẩn khỏi trang') + '</button>' +
          '<button type="button" class="btn-p btn-primary" style="height:32px" data-pa-save="' + esc(n.id) + '">Lưu bộ này</button>' +
          '</div>') +
        '</div>';
      if (isMerged) return '<div class="pa-nom">' + head + '</div>';
      var f = function (key) { return 'data-f="' + key + '" data-id="' + esc(n.id) + '"'; };
      return '<div class="pa-nom" data-nom-card="' + esc(n.id) + '">' + head +
        '<div class="pa-grid pa-grid-3">' +
        field('Tên truyện', '<input ' + inputCls() + ' maxlength="200" value="' + esc(n.title) + '" ' + f('title') + '>') +
        field('Tác giả', '<input ' + inputCls() + ' maxlength="200" value="' + esc(n.author) + '" ' + f('author') + '>') +
        field('Story slug (trống nếu không gắn bộ thật)', '<input ' + inputCls() + ' maxlength="80" value="' + esc(n.storyId || '') + '" ' + f('storyId') + '>') +
        field('Ảnh bìa URL', '<input ' + inputCls() + ' maxlength="1000" value="' + esc(n.coverUrl || '') + '" ' + f('coverUrl') + '>') +
        field('Link tham khảo', '<input ' + inputCls() + ' maxlength="500" value="' + esc(n.referenceUrl || '') + '" ' + f('referenceUrl') + '>') +
        field('Thể loại (phẩy ngăn cách)', '<input ' + inputCls() + ' maxlength="300" value="' + esc((n.tags || []).join(', ')) + '" ' + f('tags') + '>') +
        field('Năm', '<input ' + inputCls() + ' type="number" min="1900" max="2100" value="' + esc(n.year == null ? '' : n.year) + '" ' + f('year') + '>') +
        field('Câu hook ngắn', '<input ' + inputCls() + ' maxlength="500" value="' + esc(n.hook || '') + '" ' + f('hook') + '>') +
        field('Trạng thái trên trang', '<select ' + inputCls() + ' ' + f('status') + '>' +
          '<option value="published"' + (n.status === 'published' ? ' selected' : '') + '>Đang hiện</option>' +
          '<option value="hidden"' + (n.status === 'hidden' ? ' selected' : '') + '>Đang ẩn</option></select>') +
        '<label class="pa-check"><input type="checkbox" ' + f('isAdult') + (n.isAdult ? ' checked' : '') + '> Đánh dấu 18+</label>' +
        '<label class="pa-check"><input type="checkbox" ' + f('needsEnrich') + (n.needsEnrich ? ' checked' : '') + '> Còn cần bổ sung thông tin</label>' +
        '</div>' +
        '<div class="pa-field" style="margin-top:12px"><label>Văn án</label>' +
        '<textarea ' + inputCls() + ' rows="4" maxlength="5000" ' + f('synopsis') + '>' + esc(n.synopsis || '') + '</textarea></div>' +
        '</div>';
    }).join('');
  }
  function renderBallots(ballots) {
    var box = $('paBallots');
    if (!box) return;
    var byId = {};
    ((state.results && state.results.nominees) || []).forEach(function (n) { byId[n.id] = n; });
    var withNote = ballots.filter(function (b) { return (b.note || '').trim(); });
    if (!withNote.length) {
      box.innerHTML = '<p class="pa-empty">Chưa có lời nhắn nào.</p>';
      return;
    }
    box.innerHTML = '<ul class="pa-notes">' + withNote.map(function (b) {
      var detail = Object.entries(b.allocations || {}).map(function (pair) {
        var item = byId[pair[0]];
        return (item ? item.title : pair[0]) + ' ×' + pair[1];
      }).join('; ');
      var when = b.createdAt ? new Date(b.createdAt).toLocaleString('vi-VN') : '';
      return '<li>“' + esc(b.note) + '”<br><span style="color:var(--poll-ink-3)">' + esc(detail) +
        (when ? ' · ' + esc(when) : '') + '</span></li>';
    }).join('') + '</ul>';
  }
  function fillMergeSelects(list) {
    var alive = list.filter(function (n) { return n.status !== 'merged'; });
    ['paMergeFrom', 'paMergeTo'].forEach(function (id) {
      var sel = $(id);
      if (!sel) return;
      var cur = sel.value;
      sel.innerHTML = alive.map(function (n) {
        return '<option value="' + esc(n.id) + '">' + esc(n.title) + ' (' + (n.votes || 0) + ' phiếu)</option>';
      }).join('');
      if (cur && alive.some(function (n) { return n.id === cur; })) sel.value = cur;
    });
  }

  /* ---------- thêm ứng viên ---------- */
  function loadLibrary() {
    return fetch(API_BASE + '/api/registry', { headers: { accept: 'application/json' } })
      .then(function (res) { return res.json().catch(function () { return null; }); })
      .then(function (reg) {
        state.library = reg && Array.isArray(reg.lib) ? reg.lib : [];
        var sel = $('paStory');
        if (!sel) return;
        var keep = sel.value;
        sel.innerHTML = '<option value="">— Nhập tay (không gắn bộ thật) —</option>' + state.library.map(function (b) {
          return '<option value="' + esc(b.slug) + '">' + esc(b.title) + ' — ' + esc(b.author || '') + '</option>';
        }).join('');
        if (keep) sel.value = keep;
      })
      .catch(function () { /* thư viện tải lỗi: vẫn nhập tay được */ });
  }
  function onStoryPick() {
    var slug = $('paStory').value;
    if (!slug) return;
    var b = state.library.find(function (x) { return x.slug === slug; });
    if (!b) return;
    $('paAddTitle').value = b.title || '';
    $('paAddAuthor').value = b.author || '';
    $('paAddCover').value = b.thumb || '';
    $('paAddYear').value = b.year == null ? '' : b.year;
    $('paAddTags').value = Array.isArray(b.genre) ? b.genre.join(', ') : String(b.genre || '');
    $('paAddHook').value = b.syn || '';
    $('paAddSyn').value = b.synFull || b.syn || '';
    $('paAddAdult').checked = !!b.is18;
  }
  function addNominee(e) {
    e.preventDefault();
    if (!state.currentId) { msg('Chọn một đợt trước đã.', true); return; }
    var nominee = {
      campaignId: state.currentId,
      storyId: $('paStory').value.trim(),
      title: $('paAddTitle').value.trim(),
      author: $('paAddAuthor').value.trim(),
      coverUrl: $('paAddCover').value.trim(),
      year: $('paAddYear').value.trim(),
      tags: $('paAddTags').value.trim(),
      isAdult: $('paAddAdult').checked,
      hook: $('paAddHook').value.trim(),
      synopsis: $('paAddSyn').value,
      source: 'library',
    };
    if (nominee.title.length < 2) { msg('Nhập tên truyện đã nhé.', true); return; }
    api('/api/poll/admin/nominee-add', { method: 'POST', body: { nominee: nominee } }).then(function (out) {
      if (!out.res.ok || !out.data || !out.data.ok) {
        msg(apiErrText(out, 'Chưa thêm được ứng viên.'), true);
        return;
      }
      msg('Đã thêm “' + out.data.nominee.title + '” vào đợt.', false);
      var form = $('paAddForm');
      if (form) form.reset();
      return selectCampaign(state.currentId);
    }).catch(function () { msg('Mạng có vấn đề — chưa thêm được.', true); });
  }

  /* ---------- lưu / ẩn từng ứng viên ---------- */
  function patchNominee(id, patch, okMsg) {
    return api('/api/poll/admin/nominee-update', { method: 'POST', body: { id: id, patch: patch } }).then(function (out) {
      if (!out.res.ok || !out.data || !out.data.ok) {
        msg(apiErrText(out, 'Chưa lưu được ứng viên.'), true);
        return false;
      }
      if (okMsg) msg(okMsg, false);
      return selectCampaign(state.currentId);
    }).catch(function () {
      msg('Mạng có vấn đề — chưa lưu được.', true);
      return false;
    });
  }
  function saveNominee(id) {
    var card = document.querySelector('[data-nom-card="' + String(id).replace(/["\\]/g, '') + '"]');
    if (!card) return;
    var get = function (k) { var el = card.querySelector('[data-f="' + k + '"]'); return el ? el.value : ''; };
    var getChecked = function (k) { var el = card.querySelector('[data-f="' + k + '"]'); return !!(el && el.checked); };
    var patch = {
      title: get('title').trim(),
      author: get('author').trim(),
      storyId: get('storyId').trim(),
      coverUrl: get('coverUrl').trim(),
      referenceUrl: get('referenceUrl').trim(),
      tags: get('tags').trim(),
      year: get('year').trim(),
      hook: get('hook').trim(),
      status: get('status'),
      isAdult: getChecked('isAdult'),
      needsEnrich: getChecked('needsEnrich'),
      synopsis: card.querySelector('[data-f="synopsis"]') ? card.querySelector('[data-f="synopsis"]').value : '',
    };
    patchNominee(id, patch, 'Đã lưu ứng viên.');
  }

  /* ---------- gộp trùng (bấm hai lần để xác nhận) ---------- */
  var mergeArmed = false;
  var mergeArmedTimer = 0;
  function doMerge() {
    var fromId = $('paMergeFrom').value;
    var toId = $('paMergeTo').value;
    if (!fromId || !toId || fromId === toId) {
      msg('Chọn hai bộ khác nhau để gộp.', true);
      return;
    }
    api('/api/poll/admin/merge', { method: 'POST', body: { fromId: fromId, toId: toId } }).then(function (out) {
      if (!out.res.ok || !out.data || !out.data.ok) {
        msg(apiErrText(out, 'Chưa gộp được.'), true);
        return;
      }
      msg('Đã gộp phiếu vào “' + out.data.nominee.title + '”.', false);
      return selectCampaign(state.currentId);
    }).catch(function () { msg('Mạng có vấn đề — chưa gộp được.', true); });
  }

  /* ---------- xuất CSV ---------- */
  function exportCsv() {
    var data = state.results;
    if (!data || !data.campaign) { msg('Chưa có dữ liệu đợt để xuất.', true); return; }
    var lines = [];
    lines.push(['Ket qua binh chon', data.campaign.label || data.campaign.id].map(csvCell).join(','));
    lines.push(['Hang', 'Tieu de', 'Tac gia', 'Nguon', 'Can bo sung', '18+', 'So phieu', 'Trang thai', 'StoryId', 'Anh bia', 'Van an'].map(csvCell).join(','));
    var sorted = (data.nominees || []).slice().sort(function (a, b) { return (b.votes || 0) - (a.votes || 0); });
    sorted.forEach(function (n, i) {
      lines.push([
        n.status === 'merged' ? 'da gop' : String(i + 1),
        n.title, n.author,
        n.source === 'community' ? 'doc gia de cu' : 'thu vien',
        n.needsEnrich ? 'co' : 'khong',
        n.isAdult ? 'co' : 'khong',
        n.votes || 0, n.status, n.storyId || '', n.coverUrl || '', n.synopsis || '',
      ].map(csvCell).join(','));
    });
    lines.push([]);
    lines.push(['Loi nhan doc gia', 'Thoi gian', 'Tong phieu', 'Chi tiet phan bo'].map(csvCell).join(','));
    var byId = {};
    (data.nominees || []).forEach(function (n) { byId[n.id] = n; });
    (data.ballots || []).forEach(function (b) {
      var detail = Object.entries(b.allocations || {}).map(function (pair) {
        var item = byId[pair[0]];
        return (item ? item.title : pair[0]) + ' x' + pair[1];
      }).join('; ');
      lines.push([b.note || '', b.createdAt || '', b.total || 0, detail].map(csvCell).join(','));
    });
    var blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ket-qua-binh-chon.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    msg('Đã tải file ket-qua-binh-chon.csv.', false);
  }

  /* ---------- gắn sự kiện ---------- */
  function connect() {
    var keyEl = $('paKey');
    state.key = keyEl ? keyEl.value.trim() : '';
    try { sessionStorage.setItem('cz_poll_admin_key', state.key); } catch (e) { /* ẩn danh cũng chạy được */ }
    if (!state.key) { msg('Dán X-Admin-Key rồi bấm Kết nối nhé.', true, true); return; }
    msg('Đang kết nối…', false, true);
    loadLibrary();
    loadCampaigns('').then(function (ok) {
      if (ok === false) return;
      msg(state.campaigns.length ? 'Đã kết nối — chọn đợt ở dưới để quản lý.' : 'Đã kết nối — tạo đợt đầu tiên bên dưới.', false, true);
      if (!state.campaigns.length) fillCampaignForm(null);
    });
  }
  function bind() {
    var connectBtn = $('paConnect');
    if (connectBtn) connectBtn.addEventListener('click', connect);
    var keyEl = $('paKey');
    if (keyEl) {
      keyEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); connect(); } });
      try {
        var saved = sessionStorage.getItem('cz_poll_admin_key');
        if (saved) { keyEl.value = saved; state.key = saved; }
      } catch (e) { /* bỏ qua */ }
    }
    var list = $('paCampaignList');
    if (list) {
      list.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-pa-campaign]');
        if (btn) selectCampaign(btn.dataset.paCampaign);
      });
    }
    var campaignForm = $('paCampaignForm');
    if (campaignForm) campaignForm.addEventListener('submit', saveCampaign);
    var newBtn = $('paNewCampaign');
    if (newBtn) newBtn.addEventListener('click', function () {
      state.currentId = '';
      renderCampaignList();
      fillCampaignForm(null);
      msg('Đang ở mẫu đợt mới — điền rồi bấm “Lưu đợt”.', false);
    });
    var storySel = $('paStory');
    if (storySel) storySel.addEventListener('change', onStoryPick);
    var addForm = $('paAddForm');
    if (addForm) addForm.addEventListener('submit', addNominee);
    var reloadBtn = $('paReload');
    if (reloadBtn) reloadBtn.addEventListener('click', function () { if (state.currentId) selectCampaign(state.currentId); });
    var exportBtn = $('paExportCsv');
    if (exportBtn) exportBtn.addEventListener('click', exportCsv);
    var nomBox = $('paNominees');
    if (nomBox) {
      nomBox.addEventListener('click', function (e) {
        var saveBtn = e.target.closest('[data-pa-save]');
        if (saveBtn) { saveNominee(saveBtn.dataset.paSave); return; }
        var hideBtn = e.target.closest('[data-pa-hide]');
        if (hideBtn) {
          var id = hideBtn.dataset.paHide;
          var item = state.results && (state.results.nominees || []).find(function (n) { return n.id === id; });
          patchNominee(id, { status: item && item.status === 'hidden' ? 'published' : 'hidden' },
            item && item.status === 'hidden' ? 'Đã hiện lại bộ truyện.' : 'Đã ẩn bộ truyện khỏi trang bình chọn.');
        }
      });
    }
    var mergeBtn = $('paMergeBtn');
    if (mergeBtn) {
      mergeBtn.addEventListener('click', function () {
        if (!mergeArmed) {
          mergeArmed = true;
          mergeBtn.textContent = 'Bấm lần nữa để xác nhận gộp';
          mergeArmedTimer = setTimeout(function () {
            mergeArmed = false;
            mergeBtn.textContent = 'Gộp ngay';
          }, 3500);
          return;
        }
        clearTimeout(mergeArmedTimer);
        mergeArmed = false;
        mergeBtn.textContent = 'Gộp ngay';
        doMerge();
      });
    }
    if (state.key) connect();
  }

  bind();
})();

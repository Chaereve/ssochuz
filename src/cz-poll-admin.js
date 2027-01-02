/* cz-poll-admin.js · quản trị bình chọn (/khao-sat-admin) qua /api/poll/admin/*.
   Khoá ADMIN_KEY dùng chung với trang quản trị chính. Sửa ở src/ rồi `npm run build`. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var API_BASE = (function () {
    var u = String(window.CZ_API || '').trim().replace(/\/+$/, '');
    if (!u) return '';
    return /^https?:\/\//i.test(u) ? u : 'https://' + u;
  })();
  var KEY_STORAGE = 'cz_kv_key'; /* cùng khoá lưu trữ với trang quản trị chính (src/admin/api.js) */
  var SHOW_LABELS = { after_vote: 'Sau khi gửi phiếu', after_end: 'Khi đợt kết thúc', always: 'Hiện luôn' };

  var state = {
    key: '',
    campaigns: [],
    currentId: '',
    results: null,
    library: [],
    tab: 'nominees',
    expanded: {},
    nomFilter: 'all',
    nomSearch: '',
  };
  var wiz = { mode: 'create', step: 1, picked: {} };
  var wizBusy = false;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function normLoose(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function msg(text, isErr, top) {
    var el = $(top ? 'paMsgTop' : 'paMsg');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('err', !!isErr);
  }
  function wizMsg(text, isErr) {
    var el = $('paWizMsg');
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
  function copyText(text, okText) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { msg(okText, false); }, function () { msg('Link trang bình chọn: /khao-sat', false); });
      return;
    }
    msg('Link trang bình chọn: /khao-sat', false);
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
  function fmtDT(iso) {
    var d = new Date(iso || '');
    return Number.isFinite(d.getTime()) ? d.toLocaleString('vi-VN') : '';
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /* ---------- đợt: danh sách + tóm tắt ---------- */
  function renderCampaignList() {
    var box = $('paCampaignList');
    if (!box) return;
    box.innerHTML = state.campaigns.map(function (c) {
      var on = c.id === state.currentId;
      return '<button type="button" class="btn-p' + (on ? ' is-on' : '') + '" data-pa-campaign="' + esc(c.id) + '">' +
        esc(c.label || c.id) +
        '<span class="chip-n">' + (c.ended ? 'Đã kết thúc' : esc(c.status || 'active')) + '</span>' +
        '<span class="pa-chip">' + (c.nomineeCount || 0) + ' bộ · ' + (c.voterCount || 0) + ' người</span>' +
        '</button>';
    }).join('');
  }
  function loadCampaigns(selectId) {
    return api('/api/poll/admin/campaigns').then(function (out) {
      if (!out.res.ok || !out.data || !out.data.ok) {
        msg(apiErrText(out, 'Chưa tải được danh sách đợt.'), true, true);
        return false;
      }
      state.campaigns = out.data.campaigns || [];
      var app = $('paApp');
      if (app) app.hidden = false;
      var want = selectId || state.currentId;
      if (!state.campaigns.some(function (c) { return c.id === want; })) {
        want = state.campaigns.length ? state.campaigns[0].id : '';
      }
      state.currentId = want;
      renderCampaignList();
      if (want) return selectCampaign(want);
      var sum = $('paCampaignSummary');
      if (sum) sum.innerHTML = '<p class="pa-empty">Chưa có đợt nào — bấm “Tạo đợt mới” để bắt đầu.</p>';
      renderNominees([]);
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
      renderWorkspace(out.data);
      return true;
    }).catch(function () {
      msg('Mạng có vấn đề — chưa tải được đợt bình chọn.', true);
      return false;
    });
  }
  function renderWorkspace(data) {
    var app = $('paApp');
    if (app) app.hidden = false;
    var c = data.campaign || {};
    var nominees = data.nominees || [];
    var visible = nominees.filter(function (n) { return n.status === 'published'; }).length;
    var needing = nominees.filter(function (n) { return n.needsEnrich && n.status !== 'merged'; }).length;
    var sum = $('paCampaignSummary');
    if (sum) {
      sum.innerHTML =
        '<div class="pa-sum-meta">' +
        '<b style="color:var(--poll-ink)">' + esc(c.label || c.id || '') + '</b>' +
        '<span>' + (c.ended ? 'Đã kết thúc' : (c.status === 'closed' ? 'Đã đóng' : 'Đang mở')) + '</span>' +
        '<span>Kết thúc: ' + (c.endsAt ? esc(fmtDT(c.endsAt)) : 'không giới hạn') + '</span>' +
        '<span>' + (c.maxVotesPerUser || 3) + ' phiếu/người/ngày</span>' +
        '<span>Kết quả: ' + esc(SHOW_LABELS[c.showResultsMode] || c.showResultsMode || '') + '</span>' +
        '<span><a class="link-blush" href="/khao-sat" target="_blank" rel="noopener">Trang công khai ↗</a></span>' +
        '<button type="button" class="btn-p" style="height:28px" data-pa-copy-link>Copy link</button>' +
        '</div>' +
        '<div class="pa-stat">' +
        '<span class="pa-chip hot">' + visible + ' bộ đang hiện</span>' +
        '<span class="pa-chip">' + needing + ' bộ cần bổ sung</span>' +
        '<span class="pa-chip">' + (data.voterCount || 0) + ' người đã bầu</span>' +
        (data.voterCount ? '<span class="pa-chip">' + ((data.totalVotes || 0) / data.voterCount).toFixed(1).replace('.', ',') + ' phiếu/người cả đợt</span>' : '') +
        '<span class="pa-chip">' + (data.totalVotes || 0) + ' phiếu</span>' +
        '</div>';
    }
    renderNominees(nominees);
    renderBallots(data.ballots || []);
    fillMergeSelects(nominees);
  }

  /* ---------- tab ---------- */
  function setTab(name) {
    state.tab = name;
    document.querySelectorAll('[data-pa-tab]').forEach(function (btn) {
      var on = btn.dataset.paTab === name;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var map = { nominees: 'paTabNominees', merge: 'paTabMerge', ballots: 'paTabBallots' };
    Object.keys(map).forEach(function (k) {
      var el = $(map[k]);
      if (el) el.hidden = k !== name;
    });
  }

  /* ---------- ứng viên: hàng thu gọn, bấm để mở biên tập ---------- */
  function field(labelText, inner) {
    return '<div class="pa-field"><label>' + labelText + '</label>' + inner + '</div>';
  }
  function nomChips(n) {
    return '<span class="pa-chip">' + (n.source === 'community' ? 'Độc giả đề cử' : 'Thư viện') + '</span>' +
      (n.needsEnrich ? '<span class="pa-chip hot">Cần bổ sung</span>' : '') +
      (n.status === 'hidden' ? '<span class="pa-chip hot">Đang ẩn</span>' : '') +
      (n.isAdult ? '<span class="pa-chip">18+</span>' : '');
  }
  function nomRowHtml(n) {
    var open = !!state.expanded[n.id];
    var authorLabel = n.needsEnrich ? 'Độc giả đề cử' : (n.author || '—');
    var sub = [authorLabel, n.year].filter(Boolean).join(' · ');
    var letter = String(n.title || '?').trim().charAt(0).toUpperCase() || '?';
    var f = function (key) { return 'data-f="' + key + '" data-id="' + esc(n.id) + '"'; };
    var input = 'class="poll-input"';
    return '<div class="pa-nom-row' + (open ? ' is-open' : '') + '" data-nom-row="' + esc(n.id) + '">' +
      '<button type="button" class="pa-nom-headbtn" data-pa-toggle="' + esc(n.id) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
      '<span class="pa-nom-thumb" aria-hidden="true">' + esc(letter) +
      (n.coverUrl ? '<img class="pa-nom-img" src="' + esc(n.coverUrl) + '" alt="" loading="lazy" decoding="async">' : '') + '</span>' +
      '<span class="pa-nom-main"><span class="pa-nom-title">' + esc(n.title) + '</span>' +
      '<span class="pa-nom-sub">' + esc(sub) + '</span></span>' +
      '<span class="pa-nom-chips">' + nomChips(n) + '</span>' +
      '<span class="pa-nom-votes">' + (n.votes || 0) + ' phiếu</span>' +
      '<span class="pa-chev" aria-hidden="true">▾</span></button>' +
      '<div class="pa-nom-edit" data-nom-edit="' + esc(n.id) + '"' + (open ? '' : ' hidden') + '>' +
      '<div class="pa-grid pa-grid-3">' +
      field('Tên truyện', '<input ' + input + ' maxlength="200" value="' + esc(n.title) + '" ' + f('title') + '>') +
      field('Tác giả', '<input ' + input + ' maxlength="200" value="' + esc(n.author) + '" ' + f('author') + '>') +
      field('Story slug', '<input ' + input + ' maxlength="80" value="' + esc(n.storyId || '') + '" ' + f('storyId') + '>') +
      field('Ảnh bìa URL', '<input ' + input + ' maxlength="1000" value="' + esc(n.coverUrl || '') + '" ' + f('coverUrl') + '>') +
      field('Link tham khảo', '<input ' + input + ' maxlength="500" value="' + esc(n.referenceUrl || '') + '" ' + f('referenceUrl') + '>') +
      field('Thể loại (phẩy ngăn cách)', '<input ' + input + ' maxlength="300" value="' + esc((n.tags || []).join(', ')) + '" ' + f('tags') + '>') +
      field('Năm', '<input ' + input + ' type="number" min="1900" max="2100" value="' + esc(n.year == null ? '' : n.year) + '" ' + f('year') + '>') +
      field('Câu hook ngắn', '<input ' + input + ' maxlength="500" value="' + esc(n.hook || '') + '" ' + f('hook') + '>') +
      field('Trạng thái trên trang', '<select ' + input + ' ' + f('status') + '>' +
        '<option value="published"' + (n.status === 'published' ? ' selected' : '') + '>Đang hiện</option>' +
        '<option value="hidden"' + (n.status === 'hidden' ? ' selected' : '') + '>Đang ẩn</option></select>') +
      '<label class="pa-check"><input type="checkbox" ' + f('isAdult') + (n.isAdult ? ' checked' : '') + '> Đánh dấu 18+</label>' +
      '<label class="pa-check"><input type="checkbox" ' + f('needsEnrich') + (n.needsEnrich ? ' checked' : '') + '> Còn cần bổ sung</label>' +
      '</div>' +
      '<div class="pa-field" style="margin-top:12px"><label>Văn án</label>' +
      '<textarea ' + input + ' rows="4" maxlength="5000" ' + f('synopsis') + '>' + esc(n.synopsis || '') + '</textarea></div>' +
      '<div class="pa-row mt">' +
      '<button type="button" class="btn-p" style="height:32px" data-pa-hide="' + esc(n.id) + '">' + (n.status === 'hidden' ? 'Hiện lại' : 'Ẩn khỏi trang') + '</button>' +
      '<button type="button" class="btn-p btn-primary" style="height:32px" data-pa-save="' + esc(n.id) + '">Lưu bộ này</button>' +
      '</div></div></div>';
  }
  function harvestNomEdits(box) {
    if (!state.nomEdits) state.nomEdits = {};
    box.querySelectorAll('[data-nom-row]').forEach(function (row) {
      var id = row.dataset.nomRow;
      row.querySelectorAll('[data-f]').forEach(function (el) {
        if (!state.nomEdits[id]) state.nomEdits[id] = {};
        state.nomEdits[id][el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value;
      });
    });
  }
  function applyNomEdits(box) {
    if (!state.nomEdits) return;
    Object.keys(state.nomEdits).forEach(function (id) {
      var row = box.querySelector('[data-nom-row="' + String(id).replace(/["\\]/g, '') + '"]');
      if (!row) return;
      Object.keys(state.nomEdits[id]).forEach(function (k) {
        var el = row.querySelector('[data-f="' + k + '"]');
        if (!el) return;
        if (el.type === 'checkbox') el.checked = !!state.nomEdits[id][k];
        else el.value = state.nomEdits[id][k];
      });
    });
  }
  function nomineeEditsDirty() {
    var box = $('paNominees');
    if (!box) return false;
    var byId = {};
    ((state.results && state.results.nominees) || []).forEach(function (n) { byId[n.id] = n; });
    var dirty = false;
    /* soi cả hàng đã thu gọn: sửa xong thu gọn mà chưa lưu vẫn phải báo mất thay đổi */
    box.querySelectorAll('[data-nom-edit] [data-f]').forEach(function (el) {
      var row = el.closest('[data-nom-row]');
      var n = row && byId[row.dataset.nomRow];
      if (!n) return;
      var k = el.dataset.f;
      var exp;
      if (el.type === 'checkbox') exp = !!n[k];
      else if (k === 'tags') exp = (n.tags || []).join(', ');
      else if (k === 'year') exp = n.year == null ? '' : String(n.year);
      else exp = String(n[k] == null ? '' : n[k]);
      var got = el.type === 'checkbox' ? el.checked : el.value;
      if (got !== exp) dirty = true;
    });
    return dirty;
  }
  function guardUnsaved() {
    if (!nomineeEditsDirty()) return true;
    return confirm('Có thay đổi ứng viên chưa lưu sẽ bị mất. Tiếp tục?');
  }
  function clearNomEdits() {
    if (!state.nomEdits || !state.results) return;
    (state.results.nominees || []).forEach(function (n) { delete state.nomEdits[n.id]; });
  }
  function renderNominees(list) {
    var box = $('paNominees');
    if (!box) return;
    harvestNomEdits(box);
    var alive = list.filter(function (n) { return n.status !== 'merged'; });
    var merged = list.filter(function (n) { return n.status === 'merged'; });
    var countEl = $('paNomCount');
    if (countEl) countEl.textContent = alive.length ? String(alive.length) : '';
    var mergedHtml = merged.length ?
      '<details class="pa-merged"><summary>Đã gộp (' + merged.length + ' bộ)</summary>' +
      merged.map(function (n) { return '<div class="pa-merged-line">' + esc(n.title) + '</div>'; }).join('') +
      '</details>' : '';
    var q = normLoose(state.nomSearch);
    var vis = alive.filter(function (n) {
      if (state.nomFilter === 'published' && n.status !== 'published') return false;
      if (state.nomFilter === 'hidden' && n.status !== 'hidden') return false;
      if (state.nomFilter === 'enrich' && !n.needsEnrich) return false;
      if (q && !(normLoose(n.title).includes(q) || normLoose(n.author).includes(q))) return false;
      return true;
    });
    if (!vis.length) {
      box.innerHTML = '<p class="pa-empty">' + (alive.length ? 'Không có ứng viên nào khớp bộ lọc.' : 'Đợt này chưa có ứng viên — bấm “+ Thêm ứng viên”.') + '</p>' + mergedHtml;
      applyNomEdits(box);
      return;
    }
    box.innerHTML = vis.map(nomRowHtml).join('') + mergedHtml;
    applyNomEdits(box);
  }
  function toggleNominee(id) {
    state.expanded[id] = !state.expanded[id];
    var row = document.querySelector('[data-nom-row="' + String(id).replace(/["\\]/g, '') + '"]');
    if (!row) return;
    var edit = row.querySelector('[data-nom-edit]');
    var btn = row.querySelector('[data-pa-toggle]');
    if (edit) edit.hidden = !state.expanded[id];
    row.classList.toggle('is-open', !!state.expanded[id]);
    if (btn) btn.setAttribute('aria-expanded', state.expanded[id] ? 'true' : 'false');
  }

  function renderBallots(ballots) {
    var box = $('paBallots');
    var countEl = $('paBallotCount');
    if (!box) return;
    var byId = {};
    ((state.results && state.results.nominees) || []).forEach(function (n) { byId[n.id] = n; });
    var withNote = ballots.filter(function (b) { return (b.note || '').trim(); });
    if (countEl) countEl.textContent = withNote.length ? String(withNote.length) : '';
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

  /* ---------- thư viện + thêm ứng viên lẻ ---------- */
  function loadLibrary() {
    return fetch(API_BASE + '/api/registry', { headers: { accept: 'application/json' } })
      .then(function (res) { return res.json().catch(function () { return null; }); })
      .then(function (reg) {
        state.library = reg && Array.isArray(reg.lib) ? reg.lib : [];
        var sel = $('paStory');
        if (sel) {
          var keep = sel.value;
          sel.innerHTML = '<option value="">— Nhập tay —</option>' + state.library.map(function (b) {
            return '<option value="' + esc(b.slug) + '">' + esc(b.title) + ' — ' + esc(b.author || '') + '</option>';
          }).join('');
          if (keep) sel.value = keep;
        }
        renderWizLib();
      })
      .catch(function () { /* thư viện tải lỗi vẫn nhập tay được */ });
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
      if (form) { form.reset(); form.hidden = true; }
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
    var row = document.querySelector('[data-nom-row="' + String(id).replace(/["\\]/g, '') + '"]');
    if (!row) return;
    var get = function (k) { var el = row.querySelector('[data-f="' + k + '"]'); return el ? el.value : ''; };
    var getChecked = function (k) { var el = row.querySelector('[data-f="' + k + '"]'); return !!(el && el.checked); };
    patchNominee(id, {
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
      synopsis: get('synopsis'),
    }, 'Đã lưu ứng viên.');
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

  /* ---------- wizard tạo / sửa đợt ---------- */
  function wizPickedBooks() {
    return Object.keys(wiz.picked).filter(function (s) { return wiz.picked[s]; })
      .map(function (slug) { return state.library.find(function (b) { return b.slug === slug; }); })
      .filter(Boolean);
  }
  function wizManualTitles() {
    var el = $('paWizManual');
    if (!el) return [];
    return el.value.split('\n').map(function (t) { return t.trim(); }).filter(Boolean);
  }
  function renderWizLib() {
    var box = $('paWizLibList');
    if (!box) return;
    var q = normLoose(($('paWizSearch') || {}).value || '');
    var list = state.library.filter(function (b) {
      return !q || normLoose(b.title).includes(q) || normLoose(b.author).includes(q);
    });
    if (!state.library.length) {
      box.innerHTML = '<p class="pa-empty" style="padding:12px">Thư viện chưa tải được — hãy nhập tên truyện ở ô dưới.</p>';
      return;
    }
    if (!list.length) {
      box.innerHTML = '<p class="pa-empty" style="padding:12px">Không có bộ nào khớp tìm kiếm.</p>';
      return;
    }
    box.innerHTML = list.map(function (b) {
      var meta = [b.author, b.year, Array.isArray(b.genre) ? b.genre.join(', ') : ''].filter(Boolean).join(' · ');
      return '<label class="pa-wlib-item"><input type="checkbox" data-wiz-slug="' + esc(b.slug) + '"' + (wiz.picked[b.slug] ? ' checked' : '') + '>' +
        '<span style="min-width:0"><span class="pa-wlib-title">' + esc(b.title) + '</span>' +
        (meta ? '<br><span class="pa-wlib-meta">' + esc(meta) + '</span>' : '') + '</span></label>';
    }).join('');
  }
  function renderWizReview() {
    var names = wizPickedBooks().map(function (b) { return b.title; }).concat(wizManualTitles());
    var ends = $('paWizEndsAt').value;
    var extra = names.length > 12 ? '<li>…và ' + (names.length - 12) + ' bộ nữa</li>' : '';
    $('paWizReview').innerHTML =
      '<p><b>' + esc($('paWizLabel').value.trim() || 'Đợt bình chọn') + '</b></p>' +
      '<p>Kết thúc: ' + (ends ? esc(fmtDT(new Date(ends).toISOString())) : 'mặc định 2 tuần từ lúc tạo') +
      ' · ' + esc($('paWizMaxVotes').value || 3) + ' phiếu/người/ngày · Kết quả ' + esc(SHOW_LABELS[$('paWizShowMode').value] || '') + '</p>' +
      '<p>Ứng viên: <b>' + names.length + ' bộ</b></p>' +
      (names.length ? '<ul class="pa-notes">' + names.slice(0, 12).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + extra + '</ul>'
        : '<p class="pa-empty">Chưa chọn bộ nào — quay lại bước 2, hoặc thêm sau ở tab Ứng viên.</p>');
  }
  function gotoStep(n) {
    wiz.step = n;
    [1, 2, 3].forEach(function (i) { var el = $('paWizStep' + i); if (el) el.hidden = i !== n; });
    document.querySelectorAll('#paWizSteps li').forEach(function (li) {
      var s = Number(li.dataset.wstep);
      li.classList.toggle('is-on', s === n);
      li.classList.toggle('is-done', s < n);
    });
    var back = $('paWizBack'), next = $('paWizNext'), submit = $('paWizSubmit');
    if (back) back.hidden = n === 1;
    var isCreate = wiz.mode === 'create';
    if (next) next.hidden = !isCreate || n === 3;
    if (submit) submit.hidden = isCreate ? n !== 3 : false;
    if (n === 3 && isCreate) renderWizReview();
  }
  function openWizard(mode) {
    wiz.mode = mode;
    wiz.step = 1;
    wiz.picked = {};
    var isCreate = mode === 'create';
    var c = (!isCreate && state.results && state.results.campaign) || {};
    $('paWizTitle').textContent = isCreate ? 'Tạo đợt bình chọn' : 'Sửa thông tin đợt';
    var stepsEl = $('paWizSteps');
    if (stepsEl) stepsEl.style.display = isCreate ? '' : 'none';
    var statusField = $('paWizStatusField');
    if (statusField) statusField.hidden = isCreate;
    var submit = $('paWizSubmit');
    if (submit) submit.textContent = isCreate ? 'Tạo đợt' : 'Lưu thay đổi';
    $('paWizLabel').value = isCreate ? '' : (c.label || '');
    $('paWizEndsAt').value = isCreate
      ? toLocalInputValue(new Date(Date.now() + 14 * 86400000).toISOString())
      : toLocalInputValue(c.endsAt);
    $('paWizMaxVotes').value = isCreate ? 3 : (c.maxVotesPerUser || 3);
    $('paWizShowMode').value = isCreate ? 'after_vote' : (c.showResultsMode || 'after_vote');
    $('paWizAutoPublish').checked = isCreate ? true : !!c.autoPublishNomination;
    var statusSel = $('paWizStatus');
    if (statusSel) statusSel.value = (c.status === 'closed' || c.status === 'archived') ? c.status : 'active';
    var manual = $('paWizManual'); if (manual) manual.value = '';
    var search = $('paWizSearch'); if (search) search.value = '';
    wizMsg('', false);
    renderWizLib();
    gotoStep(1);
    var m = $('paWizard');
    if (m) m.classList.add('open');
    document.body.style.overflow = 'hidden';
    setTimeout(function () { var i = $('paWizLabel'); if (i) i.focus(); }, 60);
  }
  function closeWizard() {
    var m = $('paWizard');
    if (m) m.classList.remove('open');
    document.body.style.overflow = '';
  }
  function submitWizard() {
    if (wizBusy) return;
    var endsVal = $('paWizEndsAt').value;
    var isCreate = wiz.mode === 'create';
    var campaign = {
      label: $('paWizLabel').value.trim(),
      endsAt: endsVal ? new Date(endsVal).toISOString() : '',
      maxVotesPerUser: parseInt($('paWizMaxVotes').value, 10) || 3,
      showResultsMode: $('paWizShowMode').value,
      autoPublishNomination: $('paWizAutoPublish').checked,
      status: isCreate ? 'active' : $('paWizStatus').value,
    };
    if (!isCreate) campaign.id = state.currentId;
    wizBusy = true;
    var btn = $('paWizSubmit');
    var oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Đang lưu…';
    wizMsg('Đang lưu…', false);
    api('/api/poll/admin/campaign', { method: 'POST', body: { campaign: campaign } }).then(function (out) {
      if (!out.res.ok || !out.data || !out.data.ok) {
        wizMsg(apiErrText(out, 'Chưa lưu được đợt.'), true);
        return null;
      }
      if (!isCreate) {
        closeWizard();
        msg('Đã lưu đợt.', false);
        return loadCampaigns(campaign.id);
      }
      var cid = out.data.campaign.id;
      var libLabel = out.data.campaign.label || cid;
      var jobs = wizPickedBooks().map(function (b) { return { storyId: b.slug, title: b.title }; })
        .concat(wizManualTitles().map(function (t) { return { storyId: '', title: t }; }));
      var chain = Promise.resolve(0);
      jobs.forEach(function (j) {
        chain = chain.then(function (n) {
          return api('/api/poll/admin/nominee-add', {
            method: 'POST',
            body: { nominee: { campaignId: cid, storyId: j.storyId, title: j.title, source: 'library' } },
          }).then(function (o) { return n + ((o.res.ok && o.data && o.data.ok) ? 1 : 0); })
          .catch(function () { return n; });
        });
      });
      return chain.then(function (okCount) {
        closeWizard();
        return loadCampaigns(cid).then(function () {
          msg(jobs.length
            ? 'Đã tạo đợt “' + libLabel + '” — thêm được ' + okCount + '/' + jobs.length + ' ứng viên.'
            : 'Đã tạo đợt “' + libLabel + '” — thêm ứng viên ở tab Ứng viên.',
            okCount < jobs.length);
        });
      });
    }).catch(function () {
      wizMsg('Mạng có vấn đề — chưa lưu được đợt.', true);
    }).then(function () {
      wizBusy = false;
      btn.disabled = false;
      btn.textContent = oldText;
    });
  }

  /* ---------- xuất CSV ---------- */
  function exportCsv() {
    var data = state.results;
    if (!data || !data.campaign) { msg('Chưa có dữ liệu đợt để xuất.', true); return; }
    var lines = [];
    lines.push(['Ket qua binh chon', data.campaign.label || data.campaign.id].map(csvCell).join(','));
    lines.push(['Hang', 'Tieu de', 'Tac gia', 'Nguon', 'Can bo sung', '18+', 'So phieu', 'Trang thai', 'StoryId', 'Anh bia', 'Van an'].map(csvCell).join(','));
    var sorted = (data.nominees || []).slice().sort(function (a, b) { return (b.votes || 0) - (a.votes || 0); });
    var rankNo = 0;
    sorted.forEach(function (n) {
      if (n.status !== 'merged') rankNo += 1;
      lines.push([
        n.status === 'merged' ? 'da gop' : String(rankNo),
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

  /* ---------- kết nối + gắn sự kiện ---------- */
  function connect() {
    var keyEl = $('paKey');
    state.key = keyEl ? keyEl.value.trim() : '';
    try { sessionStorage.setItem(KEY_STORAGE, state.key); sessionStorage.removeItem('cz_poll_admin_key'); } catch (e) {}
    if (!state.key) { msg('Dán X-Admin-Key rồi bấm Kết nối nhé.', true, true); return; }
    msg('Đang kết nối…', false, true);
    loadLibrary();
    loadCampaigns('').then(function (ok) {
      if (ok === false) return;
      msg(state.campaigns.length ? 'Đã kết nối.' : 'Đã kết nối — bấm “Tạo đợt mới” để bắt đầu.', false, true);
    });
  }
  function bind() {
    var connectBtn = $('paConnect');
    if (connectBtn) connectBtn.addEventListener('click', connect);
    var keyEl = $('paKey');
    if (keyEl) {
      keyEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); connect(); } });
      try {
        var saved = sessionStorage.getItem(KEY_STORAGE) || sessionStorage.getItem('cz_poll_admin_key');
        if (saved) { keyEl.value = saved; state.key = saved; }
      } catch (e) {}
    }
    var sumBox = $('paCampaignSummary');
    if (sumBox) sumBox.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-pa-copy-link]')) copyText(location.origin + '/khao-sat', 'Đã copy link trang bình chọn.');
    });
    var list = $('paCampaignList');
    if (list) {
      list.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-pa-campaign]');
        if (btn && guardUnsaved()) { clearNomEdits(); selectCampaign(btn.dataset.paCampaign); }
      });
    }
    var createBtn = $('paCreateBtn');
    if (createBtn) createBtn.addEventListener('click', function () { openWizard('create'); });
    var editBtn = $('paEditCampaign');
    if (editBtn) editBtn.addEventListener('click', function () {
      if (!state.currentId) { msg('Chọn một đợt trước đã.', true); return; }
      openWizard('edit');
    });
    var reloadBtn = $('paReload');
    if (reloadBtn) reloadBtn.addEventListener('click', function () { if (state.currentId && guardUnsaved()) { clearNomEdits(); selectCampaign(state.currentId); } });
    var exportBtn = $('paExportCsv');
    if (exportBtn) exportBtn.addEventListener('click', exportCsv);

    document.querySelectorAll('[data-pa-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () { setTab(btn.dataset.paTab); });
    });

    var nomSearch = $('paNomSearch');
    var nomSearchTimer = 0;
    if (nomSearch) nomSearch.addEventListener('input', function (e) {
      state.nomSearch = e.target.value;
      clearTimeout(nomSearchTimer);
      nomSearchTimer = setTimeout(function () {
        renderNominees((state.results && state.results.nominees) || []);
      }, 150);
    });
    var nomFilter = $('paNomFilter');
    if (nomFilter) nomFilter.addEventListener('change', function (e) {
      state.nomFilter = e.target.value;
      renderNominees((state.results && state.results.nominees) || []);
    });
    var addToggle = $('paAddToggle');
    if (addToggle) addToggle.addEventListener('click', function () {
      var form = $('paAddForm');
      if (form) form.hidden = !form.hidden;
    });
    var storySel = $('paStory');
    if (storySel) storySel.addEventListener('change', onStoryPick);
    var addForm = $('paAddForm');
    if (addForm) addForm.addEventListener('submit', addNominee);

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
          return;
        }
        var tog = e.target.closest('[data-pa-toggle]');
        if (tog) toggleNominee(tog.dataset.paToggle);
      });
    }
    /* Ảnh bìa ứng viên hỏng tải ⇒ ẩn, chữ cái nền hiện lên. */
    document.addEventListener('error', function (e) {
      var t = e.target;
      if (t && t.classList && t.classList.contains('pa-nom-img')) t.style.display = 'none';
    }, true);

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

    /* Wizard */
    var wizClose = $('paWizClose');
    if (wizClose) wizClose.addEventListener('click', closeWizard);
    var wizCancel = $('paWizCancel');
    if (wizCancel) wizCancel.addEventListener('click', closeWizard);
    var wizModal = $('paWizard');
    if (wizModal) wizModal.addEventListener('click', function (e) { if (e.target.id === 'paWizard') closeWizard(); });
    var wizBack = $('paWizBack');
    if (wizBack) wizBack.addEventListener('click', function () { gotoStep(Math.max(1, wiz.step - 1)); });
    var wizNext = $('paWizNext');
    if (wizNext) wizNext.addEventListener('click', function () { gotoStep(Math.min(3, wiz.step + 1)); });
    var wizSubmit = $('paWizSubmit');
    if (wizSubmit) wizSubmit.addEventListener('click', submitWizard);
    var wizSearch = $('paWizSearch');
    if (wizSearch) wizSearch.addEventListener('input', renderWizLib);
    var wizList = $('paWizLibList');
    if (wizList) wizList.addEventListener('change', function (e) {
      var cb = e.target.closest && e.target.closest('input[data-wiz-slug]');
      if (cb) wiz.picked[cb.dataset.wizSlug] = cb.checked;
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('paWizard') && $('paWizard').classList.contains('open')) closeWizard();
    });

    setTab(state.tab);
    if (state.key) connect();
  }

  bind();
})();

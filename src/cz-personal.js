/* ============================================================================
   ssochuz · dữ liệu cá nhân: theo dõi + tiến độ đọc (v1)
   ----------------------------------------------------------------------------
   Nguồn thật khi đăng nhập: D1 qua Community Worker; Firebase giữ xác thực Google.
   Khách: localStorage versioned. Khi đăng nhập, merge guest/cache → D1 chỉ nếu
   timestamp/tiến độ cục bộ mới hơn; khi logout không trộn dữ liệu user vào kho
   guest dùng chung. Supabase chỉ còn là nguồn cũ trong giai đoạn chuyển tiếp.
   ========================================================================== */
(function (w) {
  'use strict';

  // Header-only pages retain their existing device history; hydrate follows only.
  var followOnly = !!(w.document && w.document.body && w.document.body.hasAttribute('data-personal-follow-only'));
  var CZ = w.CZ || {};
  var AUTH = w.CZ_AUTH || {};
  var KEY_PROGRESS = 'ssochuz:progress:v1';
  var KEY_FOLLOWS = 'ssochuz:follows:v1';
  var CACHE_PROGRESS_PREFIX = 'ssochuz:progress-cache:';
  var CACHE_FOLLOWS_PREFIX = 'ssochuz:follows-cache:';
  var LEGACY_PROGRESS = 'ssochuz-prog-';
  var LEGACY_WHEN = 'ssochuz-when-';
  var LEGACY_FOLLOWS = 'ssochuz-follow';
  var MAX_CHAPTER = 100000;
  var UPSERT_DELAY = 650;
  var CACHE_TTL = 5 * 60 * 1000;
  var SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,119}$/i;

  var active = { mode: 'guest', uid: '', progress: Object.create(null), follows: Object.create(null) };
  var authUid = '';
  var generation = 0;
  var currentTask = Promise.resolve();
  var progressTimers = Object.create(null);
  var progressPending = Object.create(null);
  var followPending = Object.create(null);
  var tocCache = Object.create(null);

  function safeGet(key) {
    try { return w.localStorage.getItem(key); } catch (e) { return null; }
  }
  function safeSet(key, value) {
    try { w.localStorage.setItem(key, value); return true; } catch (e) { return false; }
  }
  function safeRemove(key) { try { w.localStorage.removeItem(key); } catch (e) {} }
  function safeJSON(key, fallback) {
    try {
      var raw = w.localStorage.getItem(key);
      if (!raw) return fallback;
      var value = JSON.parse(raw);
      return value == null ? fallback : value;
    } catch (e) { return fallback; }
  }
  function validSlug(value) {
    var slug = String(value || '').trim();
    return SLUG_RE.test(slug) ? slug : '';
  }
  function clampNumber(value, min, max, fallback) {
    var n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }
  function stamp(value) {
    var n = typeof value === 'number' ? value : Date.parse(value || '');
    if (!Number.isFinite(n) || n <= 0) return 0;
    /* localStorage is editable; do not let a malformed far-future value replace
       a genuinely newer server row during guest/server merge. */
    return Math.min(n, Date.now() + 5 * 60 * 1000);
  }
  function iso(value) {
    var n = stamp(value);
    return n ? new Date(n).toISOString() : '';
  }
  function normalizeProgress(row, defaultSlug) {
    if (!row || typeof row !== 'object') return null;
    var slug = validSlug(row.storyId || row.story_id || row.slug || defaultSlug);
    var chapterIndex = clampNumber(row.chapterIndex != null ? row.chapterIndex : (row.chapter_index != null ? row.chapter_index : row.chapter), 1, MAX_CHAPTER, 0);
    if (!slug || !chapterIndex) return null;
    var updatedAt = iso(row.updatedAt || row.updated_at || row.at);
    if (!updatedAt) updatedAt = new Date(0).toISOString();
    var completedAt = iso(row.completedAt || row.completed_at);
    var scrollPercent = clampNumber(row.scrollPercent != null ? row.scrollPercent : row.scroll_percent, 0, 100, 0);
    var chapterId = String(row.chapterId || row.chapter_id || ('ch-' + chapterIndex)).slice(0, 160);
    return {
      storyId: slug,
      chapterId: chapterId || ('ch-' + chapterIndex),
      chapterIndex: Math.floor(chapterIndex),
      scrollPercent: scrollPercent,
      completedAt: completedAt || null,
      updatedAt: updatedAt,
    };
  }
  function normalizeFollow(row, defaultSlug) {
    if (typeof row === 'number' || typeof row === 'string') row = { lastSeenChapterIndex: row };
    if (!row || typeof row !== 'object') return null;
    var slug = validSlug(row.storyId || row.story_id || row.slug || defaultSlug);
    if (!slug) return null;
    var lastSeen = clampNumber(
      row.lastSeenChapterIndex != null ? row.lastSeenChapterIndex : (row.last_seen_chapter_index != null ? row.last_seen_chapter_index : row.baseline),
      0, MAX_CHAPTER, 0
    );
    return {
      storyId: slug,
      lastSeenChapterIndex: Math.floor(lastSeen),
      createdAt: iso(row.createdAt || row.created_at) || new Date(0).toISOString(),
      lastSeenAt: iso(row.lastSeenAt || row.last_seen_at) || new Date(0).toISOString(),
    };
  }
  function progressNewer(local, server) {
    if (!server) return !!local;
    if (!local) return false;
    var lt = stamp(local.updatedAt), st = stamp(server.updatedAt);
    if (lt !== st) return lt > st;
    if (local.chapterIndex !== server.chapterIndex) return local.chapterIndex > server.chapterIndex;
    if (local.completedAt && !server.completedAt) return true;
    if (!local.completedAt && server.completedAt) return false;
    return local.scrollPercent > server.scrollPercent;
  }
  function objectValues(input) {
    if (Array.isArray(input)) return input;
    if (input && typeof input === 'object') return Object.keys(input).map(function (key) {
      var value = input[key];
      return value && typeof value === 'object' ? Object.assign({ storyId: key }, value) : { storyId: key, lastSeenChapterIndex: value };
    });
    return [];
  }
  function oldProgress() {
    var out = Object.create(null);
    try {
      for (var i = 0; i < w.localStorage.length; i++) {
        var key = w.localStorage.key(i) || '';
        if (key.indexOf(LEGACY_PROGRESS) !== 0) continue;
        var slug = validSlug(key.slice(LEGACY_PROGRESS.length));
        var ch = parseInt(w.localStorage.getItem(key) || '0', 10) || 0;
        if (!slug || ch < 1) continue;
        var updated = parseInt(w.localStorage.getItem(LEGACY_WHEN + slug) || '0', 10) || 0;
        var row = normalizeProgress({ storyId: slug, chapterIndex: ch, updatedAt: updated || 1, scrollPercent: 0 });
        if (row && progressNewer(row, out[slug])) out[slug] = row;
      }
    } catch (e) {}
    return out;
  }
  function readProgressMap(value) {
    var out = Object.create(null);
    objectValues(value).forEach(function (item) {
      var row = normalizeProgress(item);
      if (row && progressNewer(row, out[row.storyId])) out[row.storyId] = row;
    });
    return out;
  }
  function readFollowMap(value) {
    var out = Object.create(null);
    objectValues(value).forEach(function (item) {
      var row = normalizeFollow(item);
      if (row) out[row.storyId] = row;
    });
    return out;
  }
  function mergeMap(target, source, isProgress) {
    Object.keys(source || {}).forEach(function (slug) {
      var value = source[slug];
      if (!target[slug] || (isProgress && progressNewer(value, target[slug]))) target[slug] = value;
    });
    return target;
  }
  function guestData() {
    var progress = readProgressMap(safeJSON(KEY_PROGRESS, []));
    mergeMap(progress, oldProgress(), true);
    var follows = readFollowMap(safeJSON(KEY_FOLLOWS, []));
    var legacy = safeJSON(LEGACY_FOLLOWS, {});
    if (legacy && typeof legacy === 'object' && !Array.isArray(legacy)) {
      Object.keys(legacy).forEach(function (slug) {
        if (!follows[slug]) {
          var row = normalizeFollow({ storyId: slug, lastSeenChapterIndex: legacy[slug] });
          if (row) follows[slug] = row;
        }
      });
    }
    return { progress: progress, follows: follows };
  }
  function cacheKey(prefix, uid) { return prefix + encodeURIComponent(String(uid || '')) + ':v1'; }
  function readUserCache(uid) {
    var keyP = cacheKey(CACHE_PROGRESS_PREFIX, uid);
    var keyF = cacheKey(CACHE_FOLLOWS_PREFIX, uid);
    var rawP = safeJSON(keyP, []);
    var rawF = safeJSON(keyF, []);
    return { progress: readProgressMap(rawP), follows: readFollowMap(rawF) };
  }
  function saveUserCache(uid, progress, follows) {
    if (!uid) return;
    if (!followOnly) safeSet(cacheKey(CACHE_PROGRESS_PREFIX, uid), JSON.stringify(Object.keys(progress || {}).map(function (slug) { return progress[slug]; })));
    safeSet(cacheKey(CACHE_FOLLOWS_PREFIX, uid), JSON.stringify(Object.keys(follows || {}).map(function (slug) { return follows[slug]; })));
  }
  function saveGuest(forceDuringAuthLoading) {
    if (active.mode !== 'guest' && !(forceDuringAuthLoading && active.mode === 'loading' && !active.uid)) return;
    /* New personal data is always namespaced and versioned. Legacy unversioned
       keys are read once for migration, never written again. */
    if (!followOnly) safeSet(KEY_PROGRESS, JSON.stringify(Object.keys(active.progress).map(function (slug) { return active.progress[slug]; })));
    safeSet(KEY_FOLLOWS, JSON.stringify(Object.keys(active.follows).map(function (slug) { return active.follows[slug]; })));
  }
  function clearGuestAfterMerge() {
    safeRemove(KEY_PROGRESS);
    safeRemove(KEY_FOLLOWS);
    safeRemove(LEGACY_FOLLOWS);
    try {
      var remove = [];
      for (var i = 0; i < w.localStorage.length; i++) {
        var key = w.localStorage.key(i) || '';
        if (key.indexOf(LEGACY_PROGRESS) === 0 || key.indexOf(LEGACY_WHEN) === 0) remove.push(key);
      }
      remove.forEach(safeRemove);
    } catch (e) {}
  }
  function emit(type, detail) {
    var data = Object.assign({ type: type, mode: active.mode, uid: active.uid || '' }, detail || {});
    try { w.dispatchEvent(new w.CustomEvent('cz:personal', { detail: data })); } catch (e) {}
  }
  function setGuest() {
    authUid = '';
    var local = guestData();
    active = { mode: 'guest', uid: '', progress: local.progress, follows: local.follows };
    currentTask = Promise.resolve(active);
    emit('ready');
    return currentTask;
  }
  function checkResult(result, label) {
    if (result && result.error) throw new Error((label || 'Supabase') + ': ' + (result.error.message || 'yêu cầu thất bại'));
    return result || {};
  }
  function supabaseSession(expectedUid) {
    if (!AUTH.getClient) return Promise.reject(new Error('CZ_AUTH chưa cung cấp client Supabase'));
    return AUTH.getClient().then(function (client) {
      return client.auth.getSession().then(function (result) {
        checkResult(result, 'Phiên Supabase');
        var session = result && result.data && result.data.session;
        if (!session || !session.access_token || !session.user || !session.user.id) throw new Error('Không tìm thấy phiên Supabase đang hoạt động');
        if (expectedUid && String(session.user.id) !== String(expectedUid)) throw new Error('UID phiên Supabase không khớp phiên đăng nhập');
        return { client: client, session: session };
      });
    });
  }
  function serverFollows(rows) {
    var out = Object.create(null);
    (rows || []).forEach(function (row) {
      var normalized = normalizeFollow(row);
      if (normalized) out[normalized.storyId] = normalized;
    });
    return out;
  }
  function firebaseMode() { return !!(AUTH.provider && AUTH.provider() === 'firebase'); }
  function firebaseSession(expectedUid) {
    /* 23/12/2026 — LỖI THẬT: bản cũ ĐÒI client.auth.currentUser, nhưng SDK
       Firebase có thể không còn phiên trong máy (Safari dọn IndexedDB, duyệt
       ẩn, SDK chưa khôi phục xong) trong khi phiên Worker 30 ngày vẫn còn
       hạn — và Worker mới là nơi xác thực thật của /api/personal (uid lấy từ
       token Bearer, không bao giờ tin client). Đòi cứng ở đây làm tủ truyện +
       tiến độ đọc báo "Phiên Firebase hết hạn" với người ĐANG đăng nhập hợp
       lệ. Nay chỉ còn MỘT lý do chặn: SDK đang giữ một NGƯỜI KHÁC (đổi tài
       khoản giữa chừng) — tránh trộn dữ liệu hai tài khoản trên cùng máy. */
    if (!AUTH.getFirebaseClient) return Promise.resolve(null);
    return AUTH.getFirebaseClient().then(function (client) {
      var current = client.auth && client.auth.currentUser;
      if (current && current.uid && expectedUid && String(current.uid) !== String(expectedUid)) {
        var mismatch = new Error('Tài khoản Google trong trình duyệt không khớp phiên đăng nhập — đăng xuất rồi đăng nhập lại.');
        mismatch.uidMismatch = true;
        throw mismatch;
      }
      return client;
    }).catch(function (error) {
      if (error && error.uidMismatch) throw error;
      /* SDK không tải được (CDN chập chờn…) cũng không chặn: token Worker là căn cứ */
      return null;
    });
  }
  function d1PersonalRequest(uid, method, body) {
    return firebaseSession(uid).then(function () {
      var base = CZ.COMMUNITY_API || CZ.API;
      var token = AUTH.token && AUTH.token();
      if (!base) throw new Error('Chưa kết nối Community Worker để đồng bộ dữ liệu cá nhân.');
      if (!token) throw new Error('Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.');
      var headers = { authorization: 'Bearer ' + token, accept: 'application/json' };
      var options = { method: method, headers: headers, cache: 'no-store' };
      if (body) {
        headers['content-type'] = 'application/json';
        options.body = JSON.stringify(body);
      }
      return w.fetch(base + '/api/personal', options).then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          if (!response.ok || !data || data.ok === false) throw apiError(response, data);
          return data;
        });
      });
    });
  }
  function firebaseRows(uid, kind) {
    return d1PersonalRequest(uid, 'GET').then(function (data) {
      return Array.isArray(data[kind]) ? data[kind] : [];
    });
  }
  function firebasePut(uid, kind, row) {
    var id = validSlug(row && (row.storyId || row.story_id));
    if (!id) return Promise.reject(new Error('Dữ liệu cá nhân không hợp lệ.'));
    var body = { follows: [], progress: [] };
    body[kind === 'follows' ? 'follows' : 'progress'].push(row);
    return d1PersonalRequest(uid, 'PUT', body);
  }
  function firebaseDelete(uid, kind, id) {
    var slug = validSlug(id);
    if (!slug) return Promise.reject(new Error('Truyện không hợp lệ.'));
    var body = { deleteFollows: [], deleteProgress: [] };
    body[kind === 'follows' ? 'deleteFollows' : 'deleteProgress'].push(slug);
    return d1PersonalRequest(uid, 'PUT', body);
  }
  function serverProgress(rows) {
    var out = Object.create(null);
    (rows || []).forEach(function (row) {
      var normalized = normalizeProgress(row);
      if (normalized) out[normalized.storyId] = normalized;
    });
    return out;
  }
  function tableRows(client, table, select) {
    return client.from(table).select(select).then(function (result) {
      checkResult(result, 'Đọc ' + table);
      return (result && result.data) || [];
    });
  }
  function hydrateFollows(uid, gen) {
    if (firebaseMode()) {
      return firebaseRows(uid, 'follows').then(function (rows) {
        var follows = serverFollows(rows), guest = guestData().follows, added = [];
        Object.keys(guest).forEach(function (slug) {
          if (!follows[slug]) { follows[slug] = guest[slug]; added.push(guest[slug]); }
        });
        return Promise.all(added.map(function (row) { return firebasePut(uid, 'follows', row); })).then(function () {
          if (gen !== generation || authUid !== uid) return active;
          active = { mode: 'server', uid: uid, progress: Object.create(null), follows: follows };
          saveUserCache(uid, active.progress, active.follows);
          safeRemove(KEY_FOLLOWS); safeRemove(LEGACY_FOLLOWS);
          emit('ready');
          return active;
        });
      });
    }
    return supabaseSession(uid).then(function (ctx) {
      var client = ctx.client;
      return tableRows(client, 'story_follows', '*').then(function (rows) {
        var server = serverFollows(rows), guest = guestData().follows;
        var added = Object.keys(guest).filter(function (slug) { return !server[slug]; }).map(function (slug) {
          var row = guest[slug];
          return { user_id: uid, story_id: slug, last_seen_chapter_index: row.lastSeenChapterIndex,
            created_at: row.createdAt, last_seen_at: row.lastSeenAt };
        });
        return (added.length ? client.from('story_follows').upsert(added, { onConflict: 'user_id,story_id', ignoreDuplicates: true }) : Promise.resolve({}));
      }).then(function (result) {
        checkResult(result, 'Gộp theo dõi');
        return tableRows(client, 'story_follows', '*');
      }).then(function (rows) {
        if (gen !== generation || authUid !== uid) return active;
        active = {mode: 'server', uid: uid, progress: Object.create(null), follows: serverFollows(rows)};
        saveUserCache(uid, active.progress, active.follows);
        safeRemove(KEY_FOLLOWS); safeRemove(LEGACY_FOLLOWS);
        emit('ready');
        return active;
      });
    });
  }
  function hydrateFirebase(uid, gen) {
    /* Firebase Auth supplies the verified UID/session; personal rows live in
       D1 via the Community Worker. Keep reading the legacy KV bridge during
       rollout and import only newer/missing rows. Never delete the KV/source. */
    var legacy = legacyKVRequest('/api/personal').catch(function () { return { follows: {}, progress: {} }; });
    return Promise.all([firebaseRows(uid, 'follows'), firebaseRows(uid, 'progress'), legacy]).then(function (rows) {
      var follows = serverFollows(rows[0]), progress = serverProgress(rows[1]);
      var guest = guestData(), cached = readUserCache(uid), addFollows = [], writeProgress = [];
      objectValues(rows[2].follows || {}).forEach(function (row) {
        var normalized = normalizeFollow(row);
        if (!normalized) return;
        var current = follows[normalized.storyId];
        if (!current || stamp(normalized.lastSeenAt) > stamp(current.lastSeenAt)) {
          follows[normalized.storyId] = normalized; addFollows.push(normalized);
        }
      });
      objectValues(rows[2].progress || {}).forEach(function (row) {
        var normalized = normalizeProgress(row);
        if (normalized && progressNewer(normalized, progress[normalized.storyId])) {
          progress[normalized.storyId] = normalized; writeProgress.push(normalized);
        }
      });
      Object.keys(guest.follows).forEach(function (slug) {
        if (!follows[slug]) { follows[slug] = guest.follows[slug]; addFollows.push(guest.follows[slug]); }
      });
      mergeMap(guest.progress, cached.progress, true);
      Object.keys(guest.progress).forEach(function (slug) {
        var local = guest.progress[slug];
        if (progressNewer(local, progress[slug])) { progress[slug] = local; writeProgress.push(local); }
      });
      return Promise.all(addFollows.map(function (row) { return firebasePut(uid, 'follows', row); })
        .concat(writeProgress.map(function (row) { return firebasePut(uid, 'progress', row); }))).then(function () {
        if (gen !== generation || authUid !== uid) return active;
        active = { mode: 'server', uid: uid, progress: progress, follows: follows };
        saveUserCache(uid, active.progress, active.follows);
        clearGuestAfterMerge();
        emit('ready');
        return active;
      });
    }).catch(function (error) {
      /* 23/12/2026: đồng bộ D1 lỗi (mạng, Worker…) — KHÔNG rơi về trạng thái
         'error' trống trơn: người dùng đăng nhập mà thấy tủ truyện trống là
         tưởng mất dữ liệu. Giữ cache của chính uid đó (giống kvHydrate) và
         báo lỗi để lớp trên hiện thông báo; lượt ghi sau vẫn thử lại được. */
      if (gen !== generation || authUid !== uid) return active;
      var cached = readUserCache(uid);
      active = { mode: 'server', uid: uid, error: String(error && error.message || error), progress: cached.progress, follows: cached.follows };
      emit('ready');
      emit('error', { error: active.error, operation: 'hydrate' });
      return active;
    });
  }
  function hydrate(uid, gen) {
    if (followOnly) return hydrateFollows(uid, gen);
    if (firebaseMode()) return hydrateFirebase(uid, gen);
    /* Google trực tiếp ⇒ không có Supabase để hỏi. Đi KV, xem kvHydrate(). */
    if (kvMode()) return kvHydrate(uid, gen);
    return supabaseSession(uid).then(function (ctx) {
      var cached = readUserCache(uid);
      var guest = guestData();
      var progressMerge = Object.create(null);
      mergeMap(progressMerge, guest.progress, true);
      mergeMap(progressMerge, cached.progress, true);
      var followMerge = Object.create(null);
      mergeMap(followMerge, guest.follows, false);
      // Server owns account follows: cached rows must not resurrect an unfollow.
      var client = ctx.client;
      return Promise.all([
        tableRows(client, 'story_follows', 'story_id,last_seen_chapter_index,created_at,last_seen_at'),
        tableRows(client, 'reading_progress', 'story_id,chapter_id,chapter_index,scroll_percent,completed_at,updated_at')
      ]).then(function (rows) {
        var follows = serverFollows(rows[0]);
        var progress = serverProgress(rows[1]);
        var addFollows = Object.keys(followMerge).filter(function (slug) { return !follows[slug]; }).map(function (slug) {
          var row = followMerge[slug];
          return {
            user_id: uid,
            story_id: slug,
            last_seen_chapter_index: row.lastSeenChapterIndex,
            created_at: row.createdAt,
            last_seen_at: row.lastSeenAt,
          };
        });
        var newerProgress = Object.keys(progressMerge).filter(function (slug) {
          return progressNewer(progressMerge[slug], progress[slug]);
        }).map(function (slug) {
          var row = progressMerge[slug];
          return {
            user_id: uid,
            story_id: slug,
            chapter_id: row.chapterId,
            chapter_index: row.chapterIndex,
            scroll_percent: row.scrollPercent,
            completed_at: row.completedAt,
            updated_at: row.updatedAt,
          };
        });
        var jobs = [];
        if (addFollows.length) {
          jobs.push(client.from('story_follows').upsert(addFollows, { onConflict: 'user_id,story_id', ignoreDuplicates: true }).then(function (r) { checkResult(r, 'Gộp danh sách theo dõi'); }));
        }
        if (newerProgress.length) {
          jobs.push(client.from('reading_progress').upsert(newerProgress, { onConflict: 'user_id,story_id' }).then(function (r) { checkResult(r, 'Gộp tiến độ đọc'); }));
        }
        return Promise.all(jobs).then(function () {
          return Promise.all([
            tableRows(client, 'story_follows', 'story_id,last_seen_chapter_index,created_at,last_seen_at'),
            tableRows(client, 'reading_progress', 'story_id,chapter_id,chapter_index,scroll_percent,completed_at,updated_at')
          ]);
        }).then(function (fresh) {
          /* Reader initialization may finish while auth hydration is still in
             flight. Re-read the UID cache + guest keys so a late local progress
             update joins this merge instead of disappearing at hydration. */
          var server = serverProgress(fresh[1]);
          var late = Object.create(null);
          var latestGuest = guestData();
          mergeMap(late, latestGuest.progress, true);
          mergeMap(late, readUserCache(uid).progress, true);
          var lateRows = Object.keys(late).filter(function (slug) { return progressNewer(late[slug], server[slug]); }).map(function (slug) {
            var row = late[slug];
            return { user_id: uid, story_id: slug, chapter_id: row.chapterId, chapter_index: row.chapterIndex,
              scroll_percent: row.scrollPercent, completed_at: row.completedAt, updated_at: row.updatedAt };
          });
          if (!lateRows.length) return fresh;
          return client.from('reading_progress').upsert(lateRows, { onConflict: 'user_id,story_id' }).then(function (r) {
            checkResult(r, 'Gộp tiến độ đọc mới phát sinh khi đồng bộ');
            return Promise.all([
              Promise.resolve(fresh[0]),
              tableRows(client, 'reading_progress', 'story_id,chapter_id,chapter_index,scroll_percent,completed_at,updated_at')
            ]);
          });
        }).then(function (fresh) {
          if (gen !== generation || authUid !== uid) return active;
          active = { mode: 'server', uid: uid, progress: serverProgress(fresh[1]), follows: serverFollows(fresh[0]) };
          saveUserCache(uid, active.progress, active.follows);
          clearGuestAfterMerge();
          currentTask = Promise.resolve(active);
          emit('ready');
          return active;
        });
      });
    });
  }
  function startUser(user) {
    var uid = String((user && (user.uid || user.id)) || '').trim();
    if (!uid) return setGuest();
    if (uid === authUid && (active.mode === 'loading' || active.mode === 'server')) return currentTask;
    authUid = uid;
    var gen = ++generation;
    active = { mode: 'loading', uid: uid, progress: Object.create(null), follows: Object.create(null) };
    emit('loading');
    currentTask = hydrate(uid, gen).catch(function (error) {
      if (gen !== generation || authUid !== uid) return active;
      active = { mode: 'error', uid: uid, progress: Object.create(null), follows: Object.create(null), error: String(error && error.message || error) };
      currentTask = Promise.resolve(active);
      emit('error', { error: active.error });
      return active;
    });
    return currentTask;
  }
  function authChanged(user) {
    if (user && (user.uid || user.id)) { startUser(user); return; }
    if (AUTH.state && AUTH.state() === 'checking') {
      if (active.mode !== 'loading') {
        generation++;
        authUid = '';
        active = { mode: 'loading', uid: '', progress: Object.create(null), follows: Object.create(null) };
        emit('loading');
      }
      if (AUTH.whenSettled) AUTH.whenSettled().then(function (settledUser) {
        if (settledUser && (settledUser.uid || settledUser.id)) startUser(settledUser);
        else if (active.mode === 'loading' && !authUid) setGuest();
      });
      return;
    }
    if (authUid || active.mode !== 'guest') generation++;
    setGuest();
  }
  if (AUTH.onAuth) AUTH.onAuth(authChanged);
  else setGuest();
  if (AUTH.whenSettled) AUTH.whenSettled().then(function (user) {
    if (user && (user.uid || user.id)) startUser(user);
    else if (active.mode === 'loading' && !authUid) setGuest();
  });

  function mode() { return active.mode; }
  function isServer() { return active.mode === 'server'; }
  function isFollowing(slug) { return !!active.follows[validSlug(slug)]; }
  function progressFor(slug) { return active.progress[validSlug(slug)] || null; }
  function progressRows() {
    return Object.keys(active.progress).map(function (slug) { return active.progress[slug]; })
      .sort(function (a, b) { return stamp(b.updatedAt) - stamp(a.updatedAt); });
  }
  function followRows() {
    return Object.keys(active.follows).map(function (slug) { return active.follows[slug]; })
      .sort(function (a, b) { return stamp(b.createdAt) - stamp(a.createdAt); });
  }
  function followMap() {
    var out = Object.create(null);
    Object.keys(active.follows).forEach(function (slug) { out[slug] = active.follows[slug].lastSeenChapterIndex; });
    return out;
  }
  function newChapters(slug, total) {
    var row = active.follows[validSlug(slug)];
    if (!row) return 0;
    var latest = clampNumber(total, 0, MAX_CHAPTER, 0);
    return Math.max(0, Math.floor(latest - row.lastSeenChapterIndex));
  }
  function getPosition(slug, chapterIndex) {
    var row = progressFor(slug);
    if (!row || (chapterIndex && row.chapterIndex !== Number(chapterIndex))) return 0;
    return row.scrollPercent;
  }
  function persistProgressRow(row, uid) {
    if (!uid || !row) return Promise.resolve(false);
    if (firebaseMode()) return firebasePut(uid, 'progress', row).then(function () { return true; });
    if (kvMode()) {
      return kvRequest('/api/personal/progress', { row: row }).then(function () { return true; });
    }
    return supabaseSession(uid).then(function (ctx) {
      var client = ctx.client;
      return client.from('reading_progress').upsert([{
        user_id: uid,
        story_id: row.storyId,
        chapter_id: row.chapterId,
        chapter_index: row.chapterIndex,
        scroll_percent: row.scrollPercent,
        completed_at: row.completedAt,
        updated_at: row.updatedAt,
      }], { onConflict: 'user_id,story_id' }).then(function (result) {
        checkResult(result, 'Lưu tiến độ đọc');
        return client.from('reading_progress').select('story_id,chapter_id,chapter_index,scroll_percent,completed_at,updated_at').eq('story_id', row.storyId).then(function (savedRows) {
          checkResult(savedRows, 'Đọc lại tiến độ đã lưu');
          return (savedRows && savedRows.data) || [];
        });
      }).then(function (rows) {
        var saved = serverProgress(rows)[row.storyId];
        if (saved && active.mode === 'server' && active.uid === uid) {
          active.progress[row.storyId] = saved;
          emit('progress', { storyId: row.storyId, progress: saved });
        }
        return true;
      });
    });
  }
  function flushProgress(queueKey, slug, uid) {
    delete progressTimers[queueKey];
    var row = progressPending[queueKey];
    delete progressPending[queueKey];
    if (!row || active.mode !== 'server' || active.uid !== uid) return Promise.resolve(false);
    return persistProgressRow(row, uid).then(function (ok) {
      if (active.mode === 'server' && active.uid === uid) saveUserCache(uid, active.progress, active.follows);
      return ok;
    }).catch(function (error) {
      if (active.uid === uid) {
        saveUserCache(uid, active.progress, active.follows);
        emit('error', { error: String(error && error.message || error), operation: 'progress' });
      }
      return false; /* offline queue stays in the uid-scoped cache; no retry loop */
    });
  }
  function setProgress(slug, chapterIndex, scrollPercent, completed) {
    slug = validSlug(slug);
    chapterIndex = Math.floor(clampNumber(chapterIndex, 1, MAX_CHAPTER, 0));
    if (!slug || !chapterIndex) return null;
    var previous = active.progress[slug];
    var same = previous && previous.chapterIndex === chapterIndex;
    var hasPercent = scrollPercent !== undefined && scrollPercent !== null;
    var percent = hasPercent ? clampNumber(scrollPercent, 0, 100, 0) : (same ? previous.scrollPercent : 0);
    var done = completed === true ? new Date().toISOString()
      : (completed === false ? null : (same ? previous.completedAt : null));
    if (done) percent = Math.max(90, percent);
    var row = {
      storyId: slug,
      chapterId: 'ch-' + chapterIndex,
      chapterIndex: chapterIndex,
      scrollPercent: percent,
      completedAt: done,
      updatedAt: new Date().toISOString(),
    };
    active.progress[slug] = row;
    if (active.mode === 'guest') saveGuest();
    else if (active.mode === 'loading' && !active.uid) saveGuest(true);
    else if (active.uid) saveUserCache(active.uid, active.progress, active.follows);
    if (active.mode === 'server') {
      /* Include UID in the debounce key: logging out or changing account during
         the timer must never flush one reader's row into another UID. */
      var uid = active.uid;
      var queueKey = uid + '\u0000' + slug;
      progressPending[queueKey] = row;
      if (!progressTimers[queueKey]) progressTimers[queueKey] = setTimeout(function () { flushProgress(queueKey, slug, uid); }, UPSERT_DELAY);
    }
    emit('progress', { storyId: slug, progress: row });
    return row;
  }
  function toggleFollowAsync(slug) {
    slug = validSlug(slug);
    if (!slug) return Promise.reject(new Error('Truyện không hợp lệ'));
    if (followPending[slug]) return followPending[slug];
    if (active.mode === 'loading') return Promise.reject(new Error('Đang đồng bộ dữ liệu cá nhân — thử lại sau ít giây'));
    if (active.mode === 'error') return Promise.reject(new Error('Không tải được dữ liệu cá nhân: ' + (active.error || 'lỗi kết nối')));
    var old = active.follows[slug] || null;
    var on = !old;
    var story = CZ.findLib ? CZ.findLib(slug) : null;
    var now = new Date().toISOString();
    if (on) {
      var count = story ? Math.max(0, Number(story.chapters) || 0) : 0;
      active.follows[slug] = { storyId: slug, lastSeenChapterIndex: count, createdAt: now, lastSeenAt: now };
    } else delete active.follows[slug];
    if (active.mode === 'guest') {
      saveGuest(); emit('follow', { storyId: slug, following: on });
      return Promise.resolve(on);
    }
    var uid = active.uid;
    emit('follow', { storyId: slug, following: on });
    var job;
    if (firebaseMode()) {
      job = on ? firebasePut(uid, 'follows', active.follows[slug]) : firebaseDelete(uid, 'follows', slug);
    } else if (kvMode()) {
      /* TikTok-style một đường cho cả thêm lẫn bỏ: gửi `on` + nguyên row, Worker
         tự ghi/xoá — tránh hai nhánh Supabase phải sửa đôi chỗ. */
      job = kvRequest('/api/personal/follow', { slug: slug, on: on, row: on ? active.follows[slug] : null });
    } else if (on) {
      var row = active.follows[slug];
      job = supabaseSession(uid).then(function (ctx) {
        return ctx.client.from('story_follows').insert({
          user_id: uid, story_id: slug,
          last_seen_chapter_index: row.lastSeenChapterIndex,
          created_at: row.createdAt,
          last_seen_at: row.lastSeenAt,
        }).then(function (result) { checkResult(result, 'Theo dõi truyện'); });
      });
    } else {
      job = supabaseSession(uid).then(function (ctx) {
        return ctx.client.from('story_follows').delete().eq('story_id', slug).then(function (result) { checkResult(result, 'Bỏ theo dõi'); });
      });
    }
    followPending[slug] = job.then(function () {
      delete followPending[slug];
      if (active.mode === 'server' && active.uid === uid) saveUserCache(uid, active.progress, active.follows);
      emit('follow', { storyId: slug, following: on });
      return on;
    }).catch(function (error) {
      delete followPending[slug];
      if (active.uid === uid) {
        if (old) active.follows[slug] = old; else delete active.follows[slug];
        saveUserCache(uid, active.progress, active.follows);
      }
      emit('follow', { storyId: slug, following: !!old, error: String(error && error.message || error) });
      throw error;
    });
    return followPending[slug];
  }
  function markFollowSeen(slug, chapters) {
    slug = validSlug(slug);
    var row = slug && active.follows[slug];
    if (!row) return Promise.resolve(false);
    var before = Object.assign({}, row);
    var nextIndex = Math.floor(clampNumber(chapters, 0, MAX_CHAPTER, row.lastSeenChapterIndex));
    if (nextIndex === before.lastSeenChapterIndex) return Promise.resolve(false);
    var next = Object.assign({}, row, {
      lastSeenChapterIndex: nextIndex,
      lastSeenAt: new Date().toISOString(),
    });
    active.follows[slug] = next;
    if (active.mode === 'guest') { saveGuest(); emit('follow-seen', { storyId: slug }); return Promise.resolve(true); }
    if (active.mode !== 'server') return Promise.resolve(false);
    var uid = active.uid;
    if (firebaseMode()) {
      return firebasePut(uid, 'follows', next).then(function () {
        if (active.mode === 'server' && active.uid === uid) saveUserCache(uid, active.progress, active.follows);
        emit('follow-seen', { storyId: slug });
        return true;
      }).catch(function (error) {
        if (active.uid === uid) active.follows[slug] = before;
        emit('error', { error: String(error && error.message || error), operation: 'follow-seen', storyId: slug });
        return false;
      });
    }
    if (kvMode()) {
      return kvRequest('/api/personal/follow', { slug: slug, on: true, row: next }).then(function () {
        if (active.mode === 'server' && active.uid === uid) saveUserCache(uid, active.progress, active.follows);
        emit('follow-seen', { storyId: slug });
        return true;
      }).catch(function (error) {
        if (active.uid === uid) active.follows[slug] = before;
        emit('error', { error: String(error && error.message || error), operation: 'follow-seen', storyId: slug });
        return false;
      });
    }
    return supabaseSession(uid).then(function (ctx) {
      return ctx.client.from('story_follows').update({
        last_seen_chapter_index: next.lastSeenChapterIndex,
        last_seen_at: next.lastSeenAt,
      }).eq('story_id', slug).then(function (result) { checkResult(result, 'Cập nhật mốc chương đã xem'); });
    }).then(function () {
      if (active.mode === 'server' && active.uid === uid) saveUserCache(uid, active.progress, active.follows);
      emit('follow-seen', { storyId: slug });
      return true;
    }).catch(function (error) {
      if (active.uid === uid) active.follows[slug] = before;
      emit('error', { error: String(error && error.message || error), operation: 'follow-seen', storyId: slug });
      return false;
    });
  }
  function whenReady(timeoutMs) {
    var promise = currentTask || Promise.resolve(active);
    if (!timeoutMs || !Number.isFinite(Number(timeoutMs)) || Number(timeoutMs) <= 0) return promise;
    return Promise.race([promise, new Promise(function (resolve) { setTimeout(function () { resolve(active); }, Number(timeoutMs)); })]);
  }
  function authToken() {
    /* Chế độ Google (KV): mã xác thực là phiên Worker tự ký (30 ngày), KHÔNG
       phải access_token Supabase — gọi getClient() ở đây sẽ ném lỗi và làm mọi
       thao tác cần đăng nhập (bình luận, phiếu) hỏng. Trả rỗng để lớp trên
       thoái lui về chế độ khách thay vì hỏng hẳn. */
    if (kvMode() || firebaseMode()) return Promise.resolve((AUTH.token && AUTH.token()) || '');
    return supabaseSession(active.uid || (AUTH.current && AUTH.current() && AUTH.current().uid)).then(function (ctx) {
      return ctx.session.access_token;
    });
  }
  function communityRequest(path, body, options) {
    options = options || {};
    var communityAPI = CZ.COMMUNITY_API || CZ.API;
    if (!communityAPI) return Promise.reject(new Error('Chưa kết nối Worker community'));
    function send(token) {
      var headers = { 'content-type': 'application/json' };
      if (token) headers.authorization = 'Bearer ' + token;
      return w.fetch(communityAPI + path, {
        method: 'POST', headers: headers, cache: 'no-store', body: JSON.stringify(body || {})
      }).then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          return { response: response, data: data };
        });
      });
    }
    var visibleUser = AUTH.current && AUTH.current();
    var tokenJob = options.requireAuth
      ? authToken()
      : ((!visibleUser || active.mode === 'guest' || active.mode === 'loading' || active.mode === 'error') ? Promise.resolve('') : authToken().catch(function () { return ''; }));
    return tokenJob.then(function (token) {
      if (options.requireAuth && !token) throw new Error((kvMode() || firebaseMode()) ? 'Bạn chưa đăng nhập — đăng nhập rồi thử lại' : 'Cần đăng nhập bằng Supabase để thực hiện thao tác này');
      return send(token).then(function (result) {
        if (result.response.status === 401 && token && !options.requireAuth && !options._retried) {
          return send('').then(function (retry) {
            if (!retry.response.ok || !retry.data || retry.data.ok === false) throw apiError(retry.response, retry.data);
            return retry.data;
          });
        }
        if (!result.response.ok || !result.data || result.data.ok === false) throw apiError(result.response, result.data);
        return result.data;
      });
    });
  }
  /* ================= ĐƯỜNG KV: BỎ HẲN SUPABASE KHỎI TỦ TRUYỆN ==============
     (05/12/2026) Khi chủ trang đổi provider sang Google trực tiếp, `getClient()`
     không còn dùng được (không có Supabase thì không có client). Nhưng tủ
     truyện + tiến độ đọc KHÔNG cần Supabase: Worker đã có KV và đã chép dữ
     liệu cũ sang `pdata:<uid>` (xem worker/uid-migrate.js). Vì vậy đường đọc/
     ghi được tách ra theo `AUTH.provider()`:

        'supabase' → giữ nguyên đường cũ (không đụng gì, đang chạy thật)
        'google'   → đi KV qua 3 endpoint /api/personal/*

     Vì sao KHÔNG dùng chung một hàm: đường Supabase đang chạy production cho
     người dùng thật; viết lại nó để "gọn" là rủi ro không đáng. Hai đường
     song song, chọn bằng một biến, dễ lùi (đổi provider về supabase là xong).

     Hợp đồng dữ liệu KV (khớp worker/cms.js):
       GET  /api/personal        → { ok, follows: {slug: row}, progress: {slug: row} }
       POST /api/personal/follow { slug, on, row? } → { ok, follows }
       POST /api/personal/progress { row }          → { ok, progress }
     Dùng cùng dạng row với Supabase (normalizeFollow/normalizeProgress đã có),
     nên phần còn lại của tệp không phải biết dữ liệu nằm đâu. */
  /* LỖI ĐÃ SỬA (05/12/2026): trước đây chỉ xét `provider === 'google'`.
     Nhưng người dùng có thể đã đăng nhập Google TRONG KHI cấu hình còn là
     supabase (đúng thứ tự chuyển nhà: chép dữ liệu trước, đổi provider sau).
     Khi đó uid là `sub` Google nhưng mã lại đi đường Supabase ⇒ ghi tủ truyện
     dưới một "user_id" mà Supabase không có (khoá là UUID) ⇒ LỖI IM LẶNG:
     người dùng theo dõi truyện, giao diện báo xong, tải lại thì mất sạch.
     Nay quyết định theo NGUỒN THẬT của uid, không theo cấu hình. */
  function looksGoogleUid(u) {
    return /^\d{15,25}$/.test(String(u || '')) || String(u || '').indexOf('google:') === 0;
  }
  function kvMode() {
    if (!(CZ.COMMUNITY_API || CZ.API)) return false;
    if (AUTH.provider && AUTH.provider() === 'google') return true;
    return looksGoogleUid(authUid);
  }
  function kvRequest(path, body) {
    var base = CZ.COMMUNITY_API || CZ.API;
    if (!base) return Promise.reject(new Error('Chưa kết nối Worker'));
    var token = (AUTH.token && AUTH.token()) || '';
    var headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    var opt = { method: body ? 'POST' : 'GET', headers: headers, cache: 'no-store' };
    if (body) opt.body = JSON.stringify(body);
    return w.fetch(base + path, opt).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok || !data || data.ok === false) throw apiError(response, data);
        return data;
      });
    });
  }
  function legacyKVRequest(path) {
    if (!CZ.API) return Promise.reject(new Error('Chưa cấu hình Worker legacy'));
    var token = (AUTH.token && AUTH.token()) || '';
    var headers = { accept: 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    return w.fetch(CZ.API + path, { method: 'GET', headers: headers, cache: 'no-store' }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok || !data || data.ok === false) throw apiError(response, data);
        return data;
      });
    });
  }
  function kvHydrate(uid, gen) {
    return kvRequest('/api/personal').then(function (data) {
      if (gen !== generation || authUid !== uid) return active;
      active = {
        mode: 'server', uid: uid,
        progress: serverProgress(objectValues(data.progress || {})),
        follows: serverFollows(objectValues(data.follows || {})),
      };
      saveUserCache(uid, active.progress, active.follows);
      safeRemove(KEY_FOLLOWS); safeRemove(LEGACY_FOLLOWS);
      emit('ready');
      return active;
    }).catch(function (error) {
      /* KHÔNG rơi về 'guest' một cách im lặng: người dùng đã đăng nhập mà tủ
         truyện trống thì họ tưởng mất dữ liệu. Giữ cache của chính uid đó và
         báo lỗi để lớp trên hiện thông báo. */
      if (gen !== generation || authUid !== uid) return active;
      var cached = readUserCache(uid);
      active = { mode: 'server', uid: uid, error: String(error && error.message || error), progress: cached.progress, follows: cached.follows };
      emit('ready');
      emit('error', { error: active.error, operation: 'hydrate' });
      return active;
    });
  }

  function apiError(response, data) {
    var error = new Error((data && data.error) || ('HTTP ' + (response && response.status || 0)));
    error.status = response && response.status || 0;
    error.data = data || {};
    return error;
  }
  function fetchTocs(slugs) {
    if (!CZ.API || !Array.isArray(slugs) || !slugs.length) return Promise.resolve(Object.create(null));
    var unique = Array.from(new Set(slugs.map(validSlug).filter(Boolean)));
    var now = Date.now();
    var missing = unique.filter(function (slug) { return !tocCache[slug] || (now - tocCache[slug].at) > CACHE_TTL; });
    var chunks = [];
    for (var i = 0; i < missing.length; i += 20) chunks.push(missing.slice(i, i + 20));
    return Promise.all(chunks.map(function (batch) {
      return w.fetch(CZ.API + '/api/community/tocs', {
        method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ storyIds: batch })
      }).then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          if (!response.ok || !data || data.ok === false) throw apiError(response, data);
          (data.items || []).forEach(function (item) {
            if (item && validSlug(item.storyId || item.slug)) tocCache[item.storyId || item.slug] = { at: Date.now(), item: item };
          });
        });
      });
    })).then(function () {
      var out = Object.create(null);
      unique.forEach(function (slug) { if (tocCache[slug]) out[slug] = tocCache[slug].item; });
      return out;
    }).catch(function () { return Object.create(null); });
  }

  w[followOnly ? 'CZFollowPersonal' : 'CZPersonal'] = {
    mode: mode,
    isServer: isServer,
    uid: function () { return active.uid || ''; },
    isFollowing: isFollowing,
    progressFor: progressFor,
    progressRows: progressRows,
    followRows: followRows,
    followMap: followMap,
    newChapters: newChapters,
    getPosition: getPosition,
    setProgress: setProgress,
    toggleFollow: toggleFollowAsync,
    toggleFollowAsync: toggleFollowAsync,
    markFollowSeen: markFollowSeen,
    whenReady: whenReady,
    authToken: authToken,
    communityRequest: communityRequest,
    fetchTocs: fetchTocs,
    _keys: { progress: KEY_PROGRESS, follows: KEY_FOLLOWS, cacheProgressPrefix: CACHE_PROGRESS_PREFIX, cacheFollowsPrefix: CACHE_FOLLOWS_PREFIX },
    _normalizeProgress: normalizeProgress,
    _progressNewer: progressNewer,
  };
})(window);

/* ============================================================================
   t_personal_worker_session.js · TỦ TRUYỆN PHẢI CHẠY BẰNG PHIÊN WORKER,
   KHÔNG ĐƯỢC ĐÒI SDK FIREBASE CÒN PHIÊN TRONG MÁY (lỗi thật 23/12/2026)
   ----------------------------------------------------------------------------
   Bản cũ: d1PersonalRequest đòi client.auth.currentUser — SDK Firebase mất
   phiên trong máy (Safari dọn IndexedDB, duyệt ẩn) là tủ truyện + tiến độ báo
   "Phiên Firebase hết hạn. Vui lòng đăng nhập lại." với người ĐANG có phiên
   Worker 30 ngày hợp lệ (uid của /api/personal lấy từ token Bearer, Worker
   không bao giờ tin client). Bài này khoá:
     1. SDK không còn user (currentUser=null) + phiên Worker hợp lệ
        ⇒ hydrate THÀNH CÔNG từ D1 (mode 'server', thấy truyện đang theo dõi).
     2. D1 lỗi (500) ⇒ KHÔNG rơi về trạng thái 'error' trống trơn: giữ cache
        của đúng uid đó (mode 'server' + vẫn thấy truyện từ cache).
   Chạy:  node tests/t_personal_worker_session.js  (cần jsdom: cd tests && npm ci)
   ========================================================================== */
const assert = require('node:assert/strict');
const { page } = require('./mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const EXP = Math.floor(Date.now() / 1000) + 20 * 86400;
const USER = { uid: 'fb-uid-9', email: 'reader@example.com', name: 'Bạn Đọc', picture: '', exp: EXP, provider: 'firebase' };
const FOLLOW_ROW = { storyId: 'test-book', lastSeenChapterIndex: 3, createdAt: '2026-12-01T00:00:00.000Z', lastSeenAt: '2026-12-20T00:00:00.000Z' };

/* SDK Firebase giả: KHÔNG còn phiên trong máy (đúng ca Safari dọn IndexedDB) */
function fakeFirebaseModule() {
  const auth = { currentUser: null };
  return {
    client() { return { app: {}, auth, db: {} }; },
    googleProvider() { return {}; },
    signInGoogle() { return Promise.reject(new Error('không dùng trong bài này')); },
    getRedirectResult() { return Promise.resolve(null); },
    onAuthStateChanged(a, cb) { setTimeout(() => cb(null), 0); },
    signOut() { return Promise.resolve(); },
  };
}

function makePage({ d1Down = false, seedCache = false } = {}) {
  return page('truyen.html', {
    url: 'https://ssochuz.pages.dev/truyen',
    config: { CZ_API: 'https://cms.test', CZ_COMMUNITY_API: 'https://community.test', CZ_AUTH_PROVIDER: 'firebase' },
    fetch: async (url) => {
      url = String(url);
      const J = (b, status = 200) => new Response(JSON.stringify(b), { status });
      if (url.includes('/api/registry')) return J({ ok: true, reg: { lib: [], settings: {} } });
      if (url.includes('/api/auth/me')) return J({ ok: true, user: USER, admin: false });
      if (url.startsWith('https://community.test/api/personal')) {
        if (d1Down) return J({ ok: false, error: 'D1 tạm thời lỗi' }, 500);
        return J({ ok: true, follows: [FOLLOW_ROW], progress: [] });
      }
      if (url.startsWith('https://cms.test/api/personal')) return J({ ok: true, follows: {}, progress: {} });
      return J({ ok: true, items: {} });
    },
    setup(win) {
      win.CZ_FIREBASE_SDK_IMPORT = () => Promise.resolve(fakeFirebaseModule());
      win.localStorage.setItem('ssochuz-user', JSON.stringify(USER));
      win.localStorage.setItem('ssochuz-auth-token', 'worker-session-token');
      win.localStorage.setItem('ssochuz-auth-via', 'firebase');
      if (seedCache) {
        win.localStorage.setItem('ssochuz:follows-cache:' + encodeURIComponent(USER.uid) + ':v1', JSON.stringify([FOLLOW_ROW]));
      }
    },
  });
}

(async () => {
  /* ── ca 1: SDK trống + phiên Worker hợp lệ ⇒ tủ truyện vẫn đồng bộ từ D1 ── */
  const p1 = makePage();
  await wait(1200);
  const P1 = p1.win.CZPersonal;
  assert.ok(P1, 'CZPersonal phải tồn tại');
  assert.equal(P1.mode(), 'server',
    'SDK Firebase không còn phiên trong máy nhưng phiên Worker hợp lệ ⇒ tủ truyện PHẢI đồng bộ (mode server) — đang là: ' + P1.mode());
  assert.equal(P1.isFollowing('test-book'), true, 'truyện đang theo dõi phải hiện ra từ D1');

  /* ── ca 2: D1 lỗi ⇒ giữ cache uid, không hiện tủ trống trơn ─────────────── */
  const p2 = makePage({ d1Down: true, seedCache: true });
  await wait(1200);
  const P2 = p2.win.CZPersonal;
  assert.equal(P2.mode(), 'server',
    'D1 lỗi thì phải rơi về cache của uid (mode server), không được thành trạng thái error trống — đang là: ' + P2.mode());
  assert.equal(P2.isFollowing('test-book'), true, 'truyện trong cache phải còn đó khi D1 lỗi');

  console.log('ĐẠT: tủ truyện chạy bằng phiên Worker (không đòi SDK Firebase còn phiên); D1 lỗi thì giữ cache, không hiện tủ trống.');
})().catch((e) => { console.error(e.stack || e); process.exit(1); });

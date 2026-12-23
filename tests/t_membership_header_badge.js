const assert = require('node:assert/strict');
const { page } = require('./mk');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  const user = { uid: 'member-header-test', name: 'Member', email: 'member@example.test', exp: Math.floor(Date.now() / 1000) + 3600 };
  const calls = [];
  const p = page('/index.html', {
    config: { CZ_API: 'https://cms.test' },
    fetch: async (url, options = {}) => {
      url = String(url); calls.push(url);
      if (url.includes('/api/membership/status')) return new Response(JSON.stringify({ active: true, until: Date.now() + 86400000 }));
      if (url.includes('/api/auth/me')) return new Response(JSON.stringify({ ok: true, user }));
      return new Response('{}');
    },
    setup(win) {
      win.localStorage.setItem('ssochuz-user', JSON.stringify(user));
      win.localStorage.setItem('ssochuz-auth-token', 'test-token');
    },
  });
  await wait(400);
  const button = p.doc.querySelector('#czAuthBtn');
  assert(button, 'header auth button exists');
  global.window = p.win;
  global.document = p.doc;
  global.CZ = p.win.CZ;
  global.fetch = async url => {
    calls.push(String(url));
    return new Response(JSON.stringify({ active: true, until: Date.now() + 86400000 }));
  };
  const badgeModule = await import('../membership-badge.js?test=' + Date.now());
  await badgeModule.refresh(button);
  assert(button.querySelector('.cz-vip-label'), 'active members get a visible VIP label in the global header');
  assert.equal(button.dataset.membership, 'vip');
  assert(calls.some(url => url.startsWith('https://cms.test/api/membership/status')), 'membership state uses configured Worker origin');
  p.win.CZ_AUTH.saveUser(null, null);
  await wait(30);
  assert(!button.querySelector('.cz-vip-label'), 'logout removes stale VIP label');
  assert.deepEqual(p.errors, []);
  p.dom.window.close();
  console.log('Membership header badge: active status appears globally and is cleared on logout.');
})().catch(error => { console.error(error); process.exit(1); });

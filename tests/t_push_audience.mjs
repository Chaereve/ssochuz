import assert from 'node:assert/strict';
import { pushAudience, pushTopics } from '../worker/push-audience.js';
assert.equal(pushTopics(undefined), null);
assert.equal(pushTopics(['a', '../b']), null);
assert.equal(pushTopics(Array(501).fill('a')), null);
assert.deepEqual(pushTopics(['b', 'a', 'a']), ['a', 'b']);
let calls = 0, failed = false, follows = ['a'];
const env = {SUPABASE_URL: 'https://test.supabase.co', SUPABASE_SERVICE_ROLE: 'test-only-key'};
const fake = async (url, opts) => {
  calls++;
  assert.equal(opts.headers.apikey, 'test-only-key');
  assert.equal(new URL(url).searchParams.get('user_id'), 'eq.user-a');
  const slug = new URL(url).searchParams.get('story_id').slice(3);
  return {ok: !failed, json: async () => follows.includes(slug) ? [{story_id: slug}] : []};
};
let allowed = pushAudience(env, fake);
const guest = {scopeVersion: 2, topics: ['a']};
assert.equal(await allowed(guest, 'a'), true);
assert.equal(await allowed(guest, 'b'), false);
assert.equal(await allowed({topics: ['a']}, 'a'), false, 'legacy fail closed');
assert.equal(calls, 0, 'guest does not need Supabase');
const account = {scopeVersion: 2, ownerId: 'user-a', topics: ['b']};
assert.equal(await allowed(account, 'a'), true, 'authoritative account follows override device snapshot');
assert.equal(await allowed(account, 'b'), false);
await allowed(account, 'a');
assert.equal(calls, 2, 'same owner/story cached within cron');
follows = [];
assert.equal(await pushAudience(env, fake)(account, 'a'), false, 'unfollow on another device respected next cron');
failed = true;
assert.equal(await pushAudience(env, fake)(account, 'a'), null, 'backend error defers without broadcasting');
assert.equal(await pushAudience({}, fake)(account, 'a'), null, 'missing secret fails closed');
assert.equal(await pushAudience(env, async () => { throw Error('offline'); })(account, 'a'), null);
assert.equal(await pushAudience(env, async () => { throw Error('offline'); })(account, 'a'), null);

/* ── ĐƯỜNG KV (05/12/2026) ────────────────────────────────────────────────
   Thông báo đẩy từng tra Supabase MỖI LẦN gửi tin — đó là egress khó thấy
   nhất (không phải ảnh, không phải trang web). Nay đọc `pdata:<uid>` trong KV
   trước. Ba điều phải khoá:
     · có dữ liệu KV ⇒ trả lời theo KV, KHÔNG gọi Supabase (0 egress);
     · KV có nhưng KHÔNG theo dõi ⇒ false (không được rơi xuống Supabase rồi
       trả lời bằng dữ liệu cũ đã bị người dùng bỏ theo dõi);
     · KV KHÔNG có người đó ⇒ mới thử Supabase (dữ liệu chưa chép sang). */
const kvMap = new Map();
kvMap.set('pdata:user-a', JSON.stringify({ v: 1, follows: { b: { storyId: 'b' } }, progress: {} }));
kvMap.set('pdata:user-c', JSON.stringify({ v: 1, follows: {}, progress: {} }));
const envKV = {
  ...env,
  CZ_KV: {
    async get(k, o) {
      const v = kvMap.get(k);
      if (v == null) return null;
      return o && o.type === 'json' ? JSON.parse(v) : v;
    },
  },
};
let kvCalls = 0;
const spy = async (u) => { kvCalls++; return { ok: true, json: async () => [{ story_id: 'a' }] }; };
const withKV = pushAudience(envKV, spy);
assert.equal(await withKV({ scopeVersion: 2, ownerId: 'user-a', topics: [] }, 'b'), true,
  'KV nói có theo dõi "b" ⇒ phải cho gửi');
assert.equal(kvCalls, 0, 'có dữ liệu KV thì KHÔNG được gọi Supabase — mỗi lượt gọi là egress');
assert.equal(await withKV({ scopeVersion: 2, ownerId: 'user-a', topics: [] }, 'a'), false,
  'KV nói KHÔNG theo dõi "a" ⇒ phải chặn, không được tin dữ liệu cũ ở Supabase');
assert.equal(kvCalls, 0, 'vẫn không gọi Supabase');
assert.equal(await withKV({ scopeVersion: 2, ownerId: 'user-c', topics: [] }, 'b'), false,
  'người có pdata nhưng không theo dõi gì ⇒ false, không hỏi Supabase');
assert.equal(await withKV({ scopeVersion: 2, ownerId: 'user-z', topics: [] }, 'a'), true,
  'KV chưa có người này ⇒ đường lùi Supabase vẫn phải chạy');
assert.ok(kvCalls > 0, 'đường lùi Supabase phải thật sự được gọi khi KV trống');

console.log(JSON.stringify({errors0: [], checked: 'guest/account A/B, legacy, cross-device unfollow, unavailable backend, KV-first (0 egress) + fallback'}));

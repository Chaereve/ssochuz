/* Scoped Web Push v2. Legacy subscriptions deliberately have no audience.
   Account follows are read at drain time (not a stale device snapshot).
   null = backend unavailable: defer, never broadcast or discard the job. */
export function pushTopics(value) {
  if (!Array.isArray(value) || value.length > 500) return null;
  if (value.some(x => typeof x !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,119}$/i.test(x))) return null;
  return [...new Set(value)].sort();
}

/* ĐỌC TỪ KV TRƯỚC, SUPABASE SAU (05/12/2026).
   Vì sao đổi: mỗi tin đẩy cho người theo dõi = 1 lượt gọi Supabase. Đó chính
   là loại egress khó thấy nhất — không phải ảnh, không phải trang web, mà là
   cron đọc bảng `story_follows` mỗi 5 phút. Khi chủ trang chuyển tủ truyện
   sang `pdata:<uid>` trong KV thì đường cũ (a) vẫn tốn lượt gọi Supabase vô
   ích, (b) trả `null` khi đã gỡ secret ⇒ tin bị HOÃN mãi mãi, người theo dõi
   không bao giờ nhận thông báo mới. Nay:
     · `pdata:<uid>` có trong KV ⇒ trả lời ngay, 0 subrequest, 0 egress;
     · KV không có và CHƯA chép dữ liệu ⇒ thử Supabase như cũ (đường lùi);
     · không có cách nào trả lời chắc chắn ⇒ `null` = hoãn (fail closed).
   Chú ý: KV miss KHÔNG được coi là "không theo dõi" — người dùng có thể chưa
   được chép sang KV ở lượt chạy trước. Phân biệt hai thứ đó là cả điểm của
   hàm này. */
export function pushAudience(env, request = fetch) {
  const checks = new Map();
  return async (sub, slug) => {
    if (sub.scopeVersion !== 2) return false;
    if (!sub.ownerId) return !!pushTopics(sub.topics)?.includes(slug);
    const key = sub.ownerId + ':' + slug;
    if (!checks.has(key)) checks.set(key, (async () => {
      /* ── đường KV ─────────────────────────────────────────────────────── */
      if (env.CZ_KV) {
        try {
          const doc = await env.CZ_KV.get('pdata:' + sub.ownerId, { type: 'json' });
          if (doc && doc.follows && typeof doc.follows === 'object') {
            return Object.prototype.hasOwnProperty.call(doc.follows, slug);
          }
        } catch (_) { /* KV lỗi ⇒ thử đường Supabase bên dưới */ }
      }
      /* ── đường lùi Supabase (dữ liệu chưa chép sang KV) ───────────────── */
      const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
      const secret = env.SUPABASE_SERVICE_ROLE;
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in|net)$/i.test(base) || !secret) return null;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 8000);
      try {
        const url = base + '/rest/v1/story_follows?select=story_id&user_id=eq.' +
          encodeURIComponent(sub.ownerId) + '&story_id=eq.' + encodeURIComponent(slug) + '&limit=1';
        const response = await request(url, { headers: { apikey: secret, Authorization: 'Bearer ' + secret }, signal: ctl.signal });
        if (!response.ok) return null;
        const rows = await response.json();
        return Array.isArray(rows) ? rows.some(row => row.story_id === slug) : null;
      } catch (_) { return null; }
      finally { clearTimeout(timer); }
    })());
    return checks.get(key);
  };
}

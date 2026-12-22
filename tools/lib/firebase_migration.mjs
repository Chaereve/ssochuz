/* Pure helpers for the owner-run Supabase → Firebase migration. */
export function googleIdentity(user) {
  if (!user) return null;
  const identities = Array.isArray(user.identities) ? user.identities : [];
  const appMeta = user.app_metadata || {};
  const md = user.user_metadata || {};
  const providers = Array.isArray(appMeta.providers) ? appMeta.providers.map((p) => String(p).toLowerCase()) : [];
  const hit = identities.find((x) => x && String(x.provider || '').toLowerCase() === 'google');
  const googleConfirmed = !!hit || String(appMeta.provider || '').toLowerCase() === 'google' || providers.includes('google');
  if (!googleConfirmed) return null;
  /* Supabase Admin list responses can include the Google subject in user_metadata
     even when identities[] is omitted. Accept that fallback only if Supabase's
     app metadata explicitly identifies Google as a linked provider. */
  const id = String((hit && hit.identity_data && (hit.identity_data.sub || hit.identity_data.provider_id))
    || (hit && hit.id) || md.sub || md.provider_id || '');
  if (!id) return null;
  const identityData = hit && hit.identity_data || {};
  return {
    uid: id,
    email: String(identityData.email || user.email || md.email || '').trim().toLowerCase(),
    displayName: String(md.full_name || md.name || '').slice(0, 128),
    photoURL: String(md.avatar_url || md.picture || '').slice(0, 2048),
  };
}

export function authImportRecord(user) {
  const google = googleIdentity(user);
  if (!google || !google.email) return null;
  const md = user.user_metadata || {};
  return {
    uid: String(user.id), // Keep the Supabase UID stable across Worker, comments, shelves and membership.
    email: google.email,
    emailVerified: true,
    displayName: google.displayName || String(user.email || 'Bạn đọc').slice(0, 128),
    photoURL: google.photoURL || undefined,
    providerData: [{
      uid: google.uid,
      email: google.email,
      displayName: google.displayName || undefined,
      photoURL: google.photoURL || undefined,
      providerId: 'google.com',
    }],
    disabled: user.banned_until ? Date.parse(user.banned_until) > Date.now() : false,
    _source: { uid: String(user.id), email: google.email, name: String(md.full_name || md.name || '') },
  };
}

export function followRecord(row) {
  const storyId = String(row && (row.story_id || row.storyId) || '');
  if (!/^[a-z0-9][a-z0-9._-]{0,119}$/i.test(storyId)) return null;
  return {
    storyId,
    lastSeenChapterIndex: Math.max(0, Math.min(100000, Number(row.last_seen_chapter_index ?? row.lastSeenChapterIndex) || 0)),
    createdAt: String(row.created_at || row.createdAt || new Date(0).toISOString()),
    lastSeenAt: String(row.last_seen_at || row.lastSeenAt || row.created_at || row.createdAt || new Date(0).toISOString()),
  };
}

export function progressRecord(row) {
  const storyId = String(row && (row.story_id || row.storyId) || '');
  const chapterIndex = Math.max(0, Math.min(100000, Number(row && (row.chapter_index ?? row.chapterIndex)) || 0));
  if (!/^[a-z0-9][a-z0-9._-]{0,119}$/i.test(storyId) || chapterIndex < 1) return null;
  return {
    storyId,
    chapterId: String(row.chapter_id || row.chapterId || ('ch-' + chapterIndex)).slice(0, 160),
    chapterIndex,
    scrollPercent: Math.max(0, Math.min(100, Number(row.scroll_percent ?? row.scrollPercent) || 0)),
    completedAt: row.completed_at || row.completedAt || null,
    updatedAt: String(row.updated_at || row.updatedAt || new Date(0).toISOString()),
  };
}

export function newerTimestamp(incoming, existing, kind) {
  const key = kind === 'follows' ? 'lastSeenAt' : 'updatedAt';
  const time = (row) => {
    const value = row && row[key];
    if (value && typeof value.toMillis === 'function') return Number(value.toMillis()) || 0;
    if (value && Number.isFinite(Number(value.seconds))) return Number(value.seconds) * 1000;
    return Date.parse(value || '') || 0;
  };
  return !existing || time(incoming) > time(existing);
}

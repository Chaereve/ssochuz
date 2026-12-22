/* Community actions — all writes are prepared D1 statements. Authenticated
 * actions accept only a verified Supabase access token with a JWT `sub` claim;
 * never read a user identifier from the request body or query string.
 */
import { STICKER_BY_ID } from '../src/shared/stickers.js';

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,119}$/i;
const MAX_CHAPTER = 100000;
const rateWindows = new Map();

async function bodyJSON(req, maxBytes = 4096) {
  const length = Number(req.headers.get('content-length') || 0);
  if (length > maxBytes) return { tooLarge: true };
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > maxBytes) return { tooLarge: true };
    return JSON.parse(raw);
  } catch (error) { return null; }
}
function integer(value, min, max) {
  if (!(typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)))) return 0;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : 0;
}
function validSlug(value) {
  const slug = String(value || '').trim();
  return SLUG_RE.test(slug) ? slug : '';
}
function rowsOf(result) {
  return result && Array.isArray(result.results) ? result.results : [];
}
async function authenticatedUser(req, env, userFromReq, json, cors) {
  const auth = await userFromReq(req, env);
  const user = auth && auth.user || {};
  const exp = Number(user.exp) || 0;
  const source = String(auth && auth.source || '');
  if (!auth || !['session', 'supabase', 'firebase', 'google'].includes(source) ||
      !String(user.uid || '') || !exp || exp <= Math.floor(Date.now() / 1000)) {
    return { response: json({ ok: false, error: 'Không xác thực được phiên đăng nhập.' }, { status: 401, cors }) };
  }
  return { userId: String(user.uid) };
}
/* Hạn mức chống spam — BEST EFFORT, không phải hàng rào an ninh:
   Map nằm trong bộ nhớ một isolate của Worker, nên mỗi isolate đếm riêng và
   isolate bị thu hồi là bộ đếm về 0. Người cố tình spam có thể vượt hạn mức
   bằng cách rơi vào isolate khác. Muốn chặn cứng thì phải đếm trong D1 (thêm
   bảng + index) hoặc dùng rate limiting của Cloudflare cho route — cả hai đều
   là việc hạ tầng, xem community-worker/README.md. */
function limited(key, limit, windowMs) {
  const now = Date.now();
  if (rateWindows.size > 5000) {
    for (const [k, value] of rateWindows) if (value.until <= now) rateWindows.delete(k);
    if (rateWindows.size > 5000) rateWindows.clear();
  }
  let value = rateWindows.get(key);
  if (!value || value.until <= now) value = { count: 0, until: now + windowMs };
  value.count += 1;
  rateWindows.set(key, value);
  return value.count <= limit;
}
function requireDb(env, json, cors) {
  if (!env.CZ_DB || typeof env.CZ_DB.prepare !== 'function') {
    return json({ ok: false, error: 'Cloudflare D1 chưa được bind dưới tên CZ_DB.' }, { status: 503, cors });
  }
  return null;
}
function validateChapter(body, json, cors) {
  const storyId = validSlug(body && (body.storyId || body.slug));
  const chapterIndex = integer(body && (body.chapterIndex != null ? body.chapterIndex : body.chapter), 1, MAX_CHAPTER);
  if (!storyId || !chapterIndex) return { response: json({ ok: false, error: 'storyId hoặc chapterIndex không hợp lệ.' }, { status: 400, cors }) };
  return { storyId, chapterIndex };
}
async function publicStory(slug, lookupStory, json, cors) {
  const story = await lookupStory(slug);
  if (!story || !story.public) return { response: json({ ok: false, error: 'Không tìm thấy truyện công khai.' }, { status: 404, cors }) };
  return story;
}
async function validateVisibleChapter(storyId, chapterIndex, lookupStory, json, cors) {
  const story = await publicStory(storyId, lookupStory, json, cors);
  if (story.response) return story;
  if (story.book && story.book.lock) {
    return { response: json({ ok: false, error: 'Chương của truyện khóa không khả dụng trong community.' }, { status: 404, cors }) };
  }
  const chapters = Array.isArray(story.visibleChapters) ? story.visibleChapters : [];
  if (chapterIndex > chapters.length) {
    return { response: json({ ok: false, error: 'Chương không tồn tại hoặc chưa được xuất bản.' }, { status: 400, cors }) };
  }
  return story;
}
async function readReactionSummary(env, storyId, chapterIndex, userId) {
  const statements = [
    env.CZ_DB.prepare(
      'SELECT sticker_id AS stickerId, total FROM community_reaction_totals WHERE story_id = ? AND chapter_index = ? ORDER BY sticker_id'
    ).bind(storyId, chapterIndex),
  ];
  if (userId) {
    statements.push(env.CZ_DB.prepare(
      'SELECT sticker_id AS stickerId FROM community_reactions WHERE story_id = ? AND chapter_index = ? AND user_id = ? AND active = 1 ORDER BY sticker_id'
    ).bind(storyId, chapterIndex, userId));
  }
  const results = await env.CZ_DB.batch(statements);
  const totals = Object.create(null);
  rowsOf(results && results[0]).forEach((row) => { totals[row.stickerId] = Math.max(0, Number(row.total) || 0); });
  const mine = userId ? rowsOf(results && results[1]).map((row) => row.stickerId) : [];
  return { totals, mine };
}
async function postReactions(req, env, cors, deps) {
  const dbError = requireDb(env, deps.json, cors);
  if (dbError) return dbError;
  const body = await bodyJSON(req);
  if (!body || body.tooLarge) return deps.json({ ok: false, error: body && body.tooLarge ? 'Yêu cầu quá lớn.' : 'JSON không hợp lệ.' }, { status: body && body.tooLarge ? 413 : 400, cors });
  const input = validateChapter(body, deps.json, cors);
  if (input.response) return input.response;
  const story = await validateVisibleChapter(input.storyId, input.chapterIndex, deps.lookupStory, deps.json, cors);
  if (story.response) return story.response;

  const bearer = req.headers.get('authorization') || '';
  let userId = '';
  if (bearer) {
    const auth = await authenticatedUser(req, env, deps.userFromReq, deps.json, cors);
    if (auth.response) return auth.response;
    userId = auth.userId;
  }
  const action = String(body.action || '').toLowerCase();
  if (action && action !== 'toggle') return deps.json({ ok: false, error: 'action chỉ nhận toggle hoặc bỏ trống để xem tổng.' }, { status: 400, cors });
  if (action !== 'toggle') {
    const summary = await readReactionSummary(env, input.storyId, input.chapterIndex, userId);
    return deps.json({ ok: true, storyId: input.storyId, chapterIndex: input.chapterIndex, totals: summary.totals, mine: summary.mine }, { cors, headers: { 'cache-control': userId ? 'private, no-store' : 'public, max-age=0, s-maxage=15' } });
  }
  if (!userId) return deps.json({ ok: false, error: 'Đăng nhập để thả reaction.' }, { status: 401, cors });
  if (!limited('react:' + userId, 60, 60 * 1000)) return deps.json({ ok: false, error: 'Bạn thả reaction quá nhanh; thử lại sau.' }, { status: 429, cors });
  const stickerId = String(body.stickerId || '').trim();
  if (!Object.prototype.hasOwnProperty.call(STICKER_BY_ID, stickerId)) {
    return deps.json({ ok: false, error: 'Sticker không nằm trong danh sách cho phép.' }, { status: 400, cors });
  }
  const results = await env.CZ_DB.batch([
    env.CZ_DB.prepare(
      `INSERT INTO community_reactions (story_id, chapter_index, user_id, sticker_id, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, unixepoch(), unixepoch())
       ON CONFLICT (story_id, chapter_index, user_id, sticker_id)
       DO UPDATE SET active = 1 - community_reactions.active, updated_at = unixepoch()
       RETURNING active`
    ).bind(input.storyId, input.chapterIndex, userId, stickerId),
    env.CZ_DB.prepare(
      'SELECT sticker_id AS stickerId, total FROM community_reaction_totals WHERE story_id = ? AND chapter_index = ? ORDER BY sticker_id'
    ).bind(input.storyId, input.chapterIndex),
    env.CZ_DB.prepare(
      'SELECT sticker_id AS stickerId FROM community_reactions WHERE story_id = ? AND chapter_index = ? AND user_id = ? AND active = 1 ORDER BY sticker_id'
    ).bind(input.storyId, input.chapterIndex, userId),
  ]);
  const changed = rowsOf(results && results[0])[0] || {};
  const totals = Object.create(null);
  rowsOf(results && results[1]).forEach((row) => { totals[row.stickerId] = Math.max(0, Number(row.total) || 0); });
  const mine = rowsOf(results && results[2]).map((row) => row.stickerId);
  return deps.json({ ok: true, storyId: input.storyId, chapterIndex: input.chapterIndex, stickerId, active: Number(changed.active) === 1, totals, mine }, { cors, headers: { 'cache-control': 'private, no-store' } });
}
async function postBrick(req, env, cors, deps) {
  const dbError = requireDb(env, deps.json, cors);
  if (dbError) return dbError;
  const body = await bodyJSON(req);
  if (!body || body.tooLarge) return deps.json({ ok: false, error: body && body.tooLarge ? 'Yêu cầu quá lớn.' : 'JSON không hợp lệ.' }, { status: body && body.tooLarge ? 413 : 400, cors });
  const storyId = validSlug(body.storyId || body.slug);
  if (!storyId) return deps.json({ ok: false, error: 'storyId không hợp lệ.' }, { status: 400, cors });
  const story = await publicStory(storyId, deps.lookupStory, deps.json, cors);
  if (story.response) return story.response;
  if ((story.book && story.book.lock) || !story.entry || story.entry.statusCls !== 'run') {
    return deps.json({ ok: false, error: 'Chỉ truyện đang ra chương mới nhận góp gạch.' }, { status: 400, cors });
  }

  const bearer = req.headers.get('authorization') || '';
  let userId = '';
  if (bearer) {
    const auth = await authenticatedUser(req, env, deps.userFromReq, deps.json, cors);
    if (auth.response) return auth.response;
    userId = auth.userId;
  }
  const action = String(body.action || '').toLowerCase();
  if (action && action !== 'give') return deps.json({ ok: false, error: 'action chỉ nhận give hoặc bỏ trống để xem tổng.' }, { status: 400, cors });
  if (action !== 'give') {
    const results = userId ? await env.CZ_DB.batch([
      env.CZ_DB.prepare('SELECT total FROM community_brick_totals WHERE story_id = ?').bind(storyId),
      env.CZ_DB.prepare("SELECT 1 AS given FROM community_bricks WHERE story_id = ? AND user_id = ? AND day_utc = date('now') LIMIT 1").bind(storyId, userId),
    ]) : await env.CZ_DB.batch([
      env.CZ_DB.prepare('SELECT total FROM community_brick_totals WHERE story_id = ?').bind(storyId),
    ]);
    const total = Math.max(0, Number(rowsOf(results && results[0])[0] && rowsOf(results[0])[0].total) || 0);
    const givenToday = !!(userId && rowsOf(results && results[1])[0]);
    return deps.json({ ok: true, storyId, total, givenToday }, { cors, headers: { 'cache-control': userId ? 'private, no-store' : 'public, max-age=0, s-maxage=15' } });
  }
  if (!userId) return deps.json({ ok: false, error: 'Đăng nhập để góp gạch.' }, { status: 401, cors });
  if (!limited('brick:' + userId, 30, 60 * 60 * 1000)) return deps.json({ ok: false, error: 'Bạn thao tác góp gạch quá nhanh; thử lại sau.' }, { status: 429, cors });
  const results = await env.CZ_DB.batch([
    env.CZ_DB.prepare(
      `INSERT INTO community_bricks (story_id, user_id, day_utc, sticker_id, created_at)
       VALUES (?, ?, date('now'), 'sso-brick', unixepoch())
       ON CONFLICT (story_id, user_id, day_utc) DO NOTHING
       RETURNING story_id`
    ).bind(storyId, userId),
    env.CZ_DB.prepare('SELECT total FROM community_brick_totals WHERE story_id = ?').bind(storyId),
    env.CZ_DB.prepare("SELECT 1 AS given FROM community_bricks WHERE story_id = ? AND user_id = ? AND day_utc = date('now') LIMIT 1").bind(storyId, userId),
  ]);
  const inserted = rowsOf(results && results[0]).length > 0;
  const total = Math.max(0, Number(rowsOf(results && results[1])[0] && rowsOf(results[1])[0].total) || 0);
  return deps.json({ ok: inserted, storyId, total, givenToday: !!(rowsOf(results && results[2])[0]), added: inserted,
    error: inserted ? undefined : 'Bạn đã góp gạch cho truyện này hôm nay.' },
  { status: inserted ? 200 : 409, cors, headers: { 'cache-control': 'private, no-store' } });
}
function isoTimestamp(value, fallback) {
  const time = Date.parse(value || '');
  if (!Number.isFinite(time) || time < 0 || time > Date.now() + 5 * 60 * 1000) return fallback;
  return new Date(time).toISOString();
}
function personalRow(kind, row) {
  const storyId = validSlug(row && (row.storyId || row.story_id));
  if (!storyId) return null;
  if (kind === 'follows') {
    const chapter = integer(row.lastSeenChapterIndex != null ? row.lastSeenChapterIndex : row.last_seen_chapter_index, 0, MAX_CHAPTER);
    const createdAt = isoTimestamp(row.createdAt || row.created_at, new Date(0).toISOString());
    return { storyId, lastSeenChapterIndex: chapter, createdAt,
      lastSeenAt: isoTimestamp(row.lastSeenAt || row.last_seen_at, createdAt) };
  }
  const chapterIndex = integer(row.chapterIndex != null ? row.chapterIndex : row.chapter_index, 1, MAX_CHAPTER);
  if (!chapterIndex) return null;
  return { storyId, chapterId: String(row.chapterId || row.chapter_id || ('ch-' + chapterIndex)).slice(0, 160),
    chapterIndex, scrollPercent: Math.max(0, Math.min(100, Number(row.scrollPercent ?? row.scroll_percent) || 0)),
    completedAt: row.completedAt || row.completed_at ? isoTimestamp(row.completedAt || row.completed_at, null) : null,
    updatedAt: isoTimestamp(row.updatedAt || row.updated_at, new Date(0).toISOString()) };
}
function publicPersonalRow(row, kind) {
  if (kind === 'follows') return { storyId: row.story_id, lastSeenChapterIndex: Number(row.last_seen_chapter_index) || 0,
    createdAt: row.created_at, lastSeenAt: row.last_seen_at };
  return { storyId: row.story_id, chapterId: row.chapter_id, chapterIndex: Number(row.chapter_index) || 0,
    scrollPercent: Number(row.scroll_percent) || 0, completedAt: row.completed_at || null, updatedAt: row.updated_at };
}
async function personalData(req, env, cors, deps) {
  const dbError = requireDb(env, deps.json, cors);
  if (dbError) return dbError;
  const auth = await authenticatedUser(req, env, deps.userFromReq, deps.json, cors);
  if (auth.response) return auth.response;
  if (req.method === 'GET') {
    const results = await env.CZ_DB.batch([
      env.CZ_DB.prepare('SELECT story_id, last_seen_chapter_index, created_at, last_seen_at FROM user_story_follows WHERE user_id = ? AND deleted_at IS NULL ORDER BY last_seen_at DESC LIMIT 500').bind(auth.userId),
      env.CZ_DB.prepare('SELECT story_id, chapter_id, chapter_index, scroll_percent, completed_at, updated_at FROM user_reading_progress WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 500').bind(auth.userId),
    ]);
    return deps.json({ ok: true, follows: rowsOf(results && results[0]).map((row) => publicPersonalRow(row, 'follows')),
      progress: rowsOf(results && results[1]).map((row) => publicPersonalRow(row, 'progress')) }, { cors, headers: { 'cache-control': 'private, no-store' } });
  }
  if (req.method !== 'PUT') return deps.json({ ok: false, error: 'Phương thức không hỗ trợ.' }, { status: 405, cors });
  const body = await bodyJSON(req, 32768);
  if (!body || body.tooLarge) return deps.json({ ok: false, error: body && body.tooLarge ? 'Yêu cầu quá lớn.' : 'JSON không hợp lệ.' }, { status: body && body.tooLarge ? 413 : 400, cors });
  const follows = Array.isArray(body.follows) ? body.follows : [];
  const progress = Array.isArray(body.progress) ? body.progress : [];
  const deleteFollows = Array.isArray(body.deleteFollows) ? body.deleteFollows : [];
  const deleteProgress = Array.isArray(body.deleteProgress) ? body.deleteProgress : [];
  if (follows.length + progress.length + deleteFollows.length + deleteProgress.length > 100) {
    return deps.json({ ok: false, error: 'Tối đa 100 hàng mỗi lần đồng bộ.' }, { status: 400, cors });
  }
  const followRows = follows.map((row) => personalRow('follows', row));
  const progressRows = progress.map((row) => personalRow('progress', row));
  const deletedFollowSlugs = deleteFollows.map(validSlug);
  const deletedProgressSlugs = deleteProgress.map(validSlug);
  if (followRows.some((row) => !row) || progressRows.some((row) => !row) ||
      deletedFollowSlugs.some((slug) => !slug) || deletedProgressSlugs.some((slug) => !slug)) {
    return deps.json({ ok: false, error: 'Có hàng hoặc slug follows/progress không hợp lệ.' }, { status: 400, cors });
  }
  const statements = [];
  followRows.forEach((row) => statements.push(env.CZ_DB.prepare(
    `INSERT INTO user_story_follows (user_id, story_id, last_seen_chapter_index, created_at, last_seen_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, NULL) ON CONFLICT (user_id, story_id) DO UPDATE SET
       last_seen_chapter_index = CASE WHEN excluded.last_seen_at >= MAX(user_story_follows.last_seen_at, COALESCE(user_story_follows.deleted_at, '')) THEN excluded.last_seen_chapter_index ELSE user_story_follows.last_seen_chapter_index END,
       created_at = MIN(user_story_follows.created_at, excluded.created_at),
       last_seen_at = MAX(user_story_follows.last_seen_at, excluded.last_seen_at),
       deleted_at = CASE WHEN excluded.last_seen_at > COALESCE(user_story_follows.deleted_at, '') THEN NULL ELSE user_story_follows.deleted_at END`
  ).bind(auth.userId, row.storyId, row.lastSeenChapterIndex, row.createdAt, row.lastSeenAt)));
  progressRows.forEach((row) => statements.push(env.CZ_DB.prepare(
    `INSERT INTO user_reading_progress (user_id, story_id, chapter_id, chapter_index, scroll_percent, completed_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL) ON CONFLICT (user_id, story_id) DO UPDATE SET
       chapter_id = excluded.chapter_id, chapter_index = excluded.chapter_index,
       scroll_percent = excluded.scroll_percent, completed_at = excluded.completed_at, updated_at = excluded.updated_at, deleted_at = NULL
     WHERE excluded.updated_at > MAX(user_reading_progress.updated_at, COALESCE(user_reading_progress.deleted_at, ''))`
  ).bind(auth.userId, row.storyId, row.chapterId, row.chapterIndex, row.scrollPercent, row.completedAt, row.updatedAt)));
  deletedFollowSlugs.forEach((slug) => statements.push(env.CZ_DB.prepare(
    "UPDATE user_story_follows SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id = ? AND story_id = ?"
  ).bind(auth.userId, slug)));
  deletedProgressSlugs.forEach((slug) => statements.push(env.CZ_DB.prepare(
    "UPDATE user_reading_progress SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id = ? AND story_id = ?"
  ).bind(auth.userId, slug)));
  if (statements.length) await env.CZ_DB.batch(statements);
  return deps.json({ ok: true, followsAccepted: followRows.length, progressAccepted: progressRows.length,
    followsDeleted: deletedFollowSlugs.length, progressDeleted: deletedProgressSlugs.length }, { cors, headers: { 'cache-control': 'no-store' } });
}
async function postTocs(req, env, cors, deps) {
  const body = await bodyJSON(req);
  if (!body || body.tooLarge) return deps.json({ ok: false, error: body && body.tooLarge ? 'Yêu cầu quá lớn.' : 'JSON không hợp lệ.' }, { status: body && body.tooLarge ? 413 : 400, cors });
  const ids = Array.isArray(body.storyIds) ? body.storyIds : [];
  if (ids.length > 20) return deps.json({ ok: false, error: 'Tối đa 20 truyện mỗi yêu cầu.' }, { status: 400, cors });
  const unique = Array.from(new Set(ids.map(validSlug).filter(Boolean)));
  if (unique.length !== ids.length) return deps.json({ ok: false, error: 'Danh sách storyIds không hợp lệ.' }, { status: 400, cors });
  const items = await Promise.all(unique.map(async (storyId) => {
    const story = await deps.lookupStory(storyId);
    if (!story || !story.public) return null;
    const chapters = Array.isArray(story.visibleChapters) ? story.visibleChapters : [];
    const visible = chapters.length;
    const locked = !!(story.book && story.book.lock);
    const recent = locked ? [] : chapters.slice(Math.max(0, visible - 10)).map((chapter, offset) => ({
      index: visible - Math.min(10, visible) + offset + 1,
      title: String((chapter && chapter.t) || '').slice(0, 240),
    }));
    return { storyId, chapterCount: visible, updatedAt: String((story.entry && story.entry.updated) || ''), chapters: recent };
  }));
  return deps.json({ ok: true, items: items.filter(Boolean) }, { cors, headers: { 'cache-control': 'public, max-age=0, s-maxage=30' } });
}

export async function handleCommunityTocs(req, env, cors, deps) {
  const path = new URL(req.url).pathname.replace(/\/+$/, '') || '/';
  if (path === '/api/community/tocs' && req.method === 'POST') return postTocs(req, env, cors, deps);
  return null;
}

export async function handleCommunity(req, env, cors, deps) {
  const path = new URL(req.url).pathname.replace(/\/+$/, '') || '/';
  if (path === '/api/community/tocs' && req.method === 'POST') return postTocs(req, env, cors, deps);
  if (path === '/api/community/reactions' && req.method === 'POST') return postReactions(req, env, cors, deps);
  if (path === '/api/community/brick' && req.method === 'POST') return postBrick(req, env, cors, deps);
  if (path === '/api/personal' && (req.method === 'GET' || req.method === 'PUT')) return personalData(req, env, cors, deps);
  return null;
}

-- User-owned reading data. D1 is the planned source of truth after cutover.
-- Keep IDs opaque (Firebase Auth UID) and never accept them from request bodies.
-- Timestamps are stored as normalized ISO-8601 UTC strings for stable comparison.

CREATE TABLE IF NOT EXISTS user_story_follows (
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 128),
  story_id TEXT NOT NULL CHECK (length(story_id) BETWEEN 1 AND 120),
  last_seen_chapter_index INTEGER NOT NULL DEFAULT 0 CHECK (last_seen_chapter_index BETWEEN 0 AND 100000),
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY (user_id, story_id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS user_story_follows_user_recent
  ON user_story_follows (user_id, last_seen_at DESC, story_id);

CREATE TABLE IF NOT EXISTS user_reading_progress (
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 128),
  story_id TEXT NOT NULL CHECK (length(story_id) BETWEEN 1 AND 120),
  chapter_id TEXT NOT NULL DEFAULT '',
  chapter_index INTEGER NOT NULL CHECK (chapter_index BETWEEN 1 AND 100000),
  scroll_percent REAL NOT NULL DEFAULT 0 CHECK (scroll_percent BETWEEN 0 AND 100),
  completed_at TEXT,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY (user_id, story_id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS user_reading_progress_user_recent
  ON user_reading_progress (user_id, updated_at DESC, story_id);

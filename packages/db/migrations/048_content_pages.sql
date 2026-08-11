-- Public, reusable content / gift pages for launch funnels.
-- Pages are account-scoped when line_account_id is set and remain drafts until
-- explicitly published. Blocks are JSON so the first version can support
-- headings, paragraphs, bullets, images, quotes and CTAs without a schema
-- migration for every presentation change.

CREATE TABLE IF NOT EXISTS content_pages (
  id               TEXT PRIMARY KEY,
  line_account_id  TEXT REFERENCES line_accounts(id) ON DELETE SET NULL,
  name             TEXT NOT NULL,
  description      TEXT,
  blocks           TEXT NOT NULL DEFAULT '[]',
  is_active        INTEGER NOT NULL DEFAULT 0,
  view_count       INTEGER NOT NULL DEFAULT 0,
  og_title         TEXT,
  og_description   TEXT,
  og_image_url     TEXT,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_content_pages_account
  ON content_pages(line_account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS content_page_views (
  id               TEXT PRIMARY KEY,
  content_page_id  TEXT NOT NULL REFERENCES content_pages(id) ON DELETE CASCADE,
  friend_id        TEXT REFERENCES friends(id) ON DELETE SET NULL,
  line_account_id  TEXT REFERENCES line_accounts(id) ON DELETE SET NULL,
  ref              TEXT,
  user_agent       TEXT,
  created_at       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_content_page_views_page
  ON content_page_views(content_page_id, created_at DESC);


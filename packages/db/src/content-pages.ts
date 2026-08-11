import { jstNow } from './utils.js';

export type ContentBlock =
  | { type: 'heading'; text: string; level?: 2 | 3 }
  | { type: 'text'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'image'; url: string; alt?: string }
  | { type: 'quote'; text: string; author?: string }
  | { type: 'cta'; label: string; url: string; style?: 'primary' | 'secondary' };

export interface ContentPage {
  id: string;
  line_account_id: string | null;
  name: string;
  description: string | null;
  blocks: string;
  is_active: number;
  view_count: number;
  og_title: string | null;
  og_description: string | null;
  og_image_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContentPageView {
  id: string;
  content_page_id: string;
  friend_id: string | null;
  line_account_id: string | null;
  ref: string | null;
  user_agent: string | null;
  created_at: string;
}

export async function getContentPages(
  db: D1Database,
  lineAccountId?: string | null,
): Promise<ContentPage[]> {
  if (lineAccountId) {
    const result = await db
      .prepare(
        `SELECT * FROM content_pages
         WHERE line_account_id IS NULL OR line_account_id = ?
         ORDER BY created_at DESC`,
      )
      .bind(lineAccountId)
      .all<ContentPage>();
    return result.results;
  }
  const result = await db
    .prepare(`SELECT * FROM content_pages ORDER BY created_at DESC`)
    .all<ContentPage>();
  return result.results;
}

export async function getContentPageById(
  db: D1Database,
  id: string,
): Promise<ContentPage | null> {
  return db
    .prepare(`SELECT * FROM content_pages WHERE id = ?`)
    .bind(id)
    .first<ContentPage>();
}

export interface CreateContentPageInput {
  name: string;
  description?: string | null;
  blocks?: ContentBlock[];
  lineAccountId?: string | null;
  isActive?: boolean;
  ogTitle?: string | null;
  ogDescription?: string | null;
  ogImageUrl?: string | null;
}

export async function createContentPage(
  db: D1Database,
  input: CreateContentPageInput,
): Promise<ContentPage> {
  const id = crypto.randomUUID();
  const now = jstNow();
  await db
    .prepare(
      `INSERT INTO content_pages
       (id, line_account_id, name, description, blocks, is_active, view_count,
        og_title, og_description, og_image_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.lineAccountId ?? null,
      input.name,
      input.description ?? null,
      JSON.stringify(input.blocks ?? []),
      input.isActive ? 1 : 0,
      input.ogTitle ?? null,
      input.ogDescription ?? null,
      input.ogImageUrl ?? null,
      now,
      now,
    )
    .run();
  return (await getContentPageById(db, id))!;
}

export interface UpdateContentPageInput {
  name?: string;
  description?: string | null;
  blocks?: ContentBlock[];
  lineAccountId?: string | null;
  isActive?: boolean;
  ogTitle?: string | null;
  ogDescription?: string | null;
  ogImageUrl?: string | null;
}

export async function updateContentPage(
  db: D1Database,
  id: string,
  input: UpdateContentPageInput,
): Promise<ContentPage | null> {
  const existing = await getContentPageById(db, id);
  if (!existing) return null;

  const fields: string[] = [];
  const values: unknown[] = [];
  const add = (field: string, value: unknown) => {
    fields.push(`${field} = ?`);
    values.push(value);
  };

  if (input.name !== undefined) add('name', input.name);
  if (input.description !== undefined) add('description', input.description);
  if (input.blocks !== undefined) add('blocks', JSON.stringify(input.blocks));
  if (input.lineAccountId !== undefined) add('line_account_id', input.lineAccountId);
  if (input.isActive !== undefined) add('is_active', input.isActive ? 1 : 0);
  if (input.ogTitle !== undefined) add('og_title', input.ogTitle);
  if (input.ogDescription !== undefined) add('og_description', input.ogDescription);
  if (input.ogImageUrl !== undefined) add('og_image_url', input.ogImageUrl);

  if (fields.length === 0) return existing;
  add('updated_at', jstNow());
  values.push(id);
  await db
    .prepare(`UPDATE content_pages SET ${fields.join(', ')} WHERE id = ?`)
    .bind(...values)
    .run();
  return getContentPageById(db, id);
}

export async function deleteContentPage(db: D1Database, id: string): Promise<void> {
  await db.prepare(`DELETE FROM content_pages WHERE id = ?`).bind(id).run();
}

export async function recordContentPageView(
  db: D1Database,
  input: Omit<ContentPageView, 'id' | 'created_at'>,
): Promise<void> {
  const now = jstNow();
  await db.batch([
    db
      .prepare(
        `INSERT INTO content_page_views
         (id, content_page_id, friend_id, line_account_id, ref, user_agent, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.content_page_id,
        input.friend_id ?? null,
        input.line_account_id ?? null,
        input.ref ?? null,
        input.user_agent ?? null,
        now,
      ),
    db
      .prepare(`UPDATE content_pages SET view_count = view_count + 1, updated_at = ? WHERE id = ?`)
      .bind(now, input.content_page_id),
  ]);
}

export async function getContentPageViews(
  db: D1Database,
  contentPageId: string,
): Promise<ContentPageView[]> {
  const result = await db
    .prepare(`SELECT * FROM content_page_views WHERE content_page_id = ? ORDER BY created_at DESC`)
    .bind(contentPageId)
    .all<ContentPageView>();
  return result.results;
}


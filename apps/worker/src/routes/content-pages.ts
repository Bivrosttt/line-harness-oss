import { Hono } from 'hono';
import {
  createContentPage,
  deleteContentPage,
  getContentPageById,
  getContentPageViews,
  getContentPages,
  getFriendById,
  getFriendByLineUserId,
  recordContentPageView,
  updateContentPage,
} from '@line-crm/db';
import type { ContentBlock } from '@line-crm/db';
import type { Env } from '../index.js';

const contentPages = new Hono<Env>();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

function parseBlocks(raw: string): ContentBlock[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((block): block is ContentBlock => {
      if (!block || typeof block !== 'object') return false;
      const type = (block as { type?: unknown }).type;
      return ['heading', 'text', 'bullets', 'image', 'quote', 'cta'].includes(String(type));
    });
  } catch {
    return [];
  }
}

function renderText(value: unknown): string {
  return escapeHtml(typeof value === 'string' ? value : '').replace(/\n/g, '<br>');
}

function renderBlock(block: ContentBlock): string {
  switch (block.type) {
    case 'heading':
      return `<h2 class="content-heading">${renderText(block.text)}</h2>`;
    case 'text':
      return `<p class="content-text">${renderText(block.text)}</p>`;
    case 'bullets':
      return `<ul class="content-bullets">${block.items.map((item) => `<li>${renderText(item)}</li>`).join('')}</ul>`;
    case 'image': {
      const url = safeUrl(block.url);
      return url
        ? `<img class="content-image" src="${escapeHtml(url)}" alt="${escapeHtml(block.alt ?? '')}" loading="lazy">`
        : '';
    }
    case 'quote':
      return `<blockquote class="content-quote"><p>${renderText(block.text)}</p>${block.author ? `<cite>${renderText(block.author)}</cite>` : ''}</blockquote>`;
    case 'cta': {
      const url = safeUrl(block.url);
      return url
        ? `<a class="content-cta ${block.style === 'secondary' ? 'secondary' : ''}" href="${escapeHtml(url)}">${renderText(block.label)}</a>`
        : '';
    }
  }
}

function serializePage(row: Awaited<ReturnType<typeof getContentPageById>>, baseUrl: string) {
  if (!row) return null;
  return {
    id: row.id,
    lineAccountId: row.line_account_id,
    name: row.name,
    description: row.description,
    blocks: parseBlocks(row.blocks),
    isActive: Boolean(row.is_active),
    viewCount: row.view_count,
    ogTitle: row.og_title,
    ogDescription: row.og_description,
    ogImageUrl: row.og_image_url,
    publicUrl: `${baseUrl}/content/${row.id}`,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function baseUrl(c: { req: { url: string } }): string {
  const url = new URL(c.req.url);
  return `${url.protocol}//${url.host}`;
}

// Admin CRUD. authMiddleware protects /api paths unless the path is one of the
// explicit public content endpoints below.
contentPages.get('/api/content-pages', async (c) => {
  try {
    const items = await getContentPages(c.env.DB, c.req.query('lineAccountId'));
    const base = baseUrl(c);
    return c.json({ success: true, data: items.map((item) => serializePage(item, base)) });
  } catch (err) {
    console.error('GET /api/content-pages error:', err);
    return c.json({ success: false, error: 'Internal server error' }, 500);
  }
});

// Public API counterpart for a future LIFF-rendered page. The server-rendered
// /content/:id route is the default, but keeping this endpoint makes the page
// content reusable in a LINE-native or embedded renderer.
contentPages.get('/api/content-pages/:id', async (c) => {
  const page = await getContentPageById(c.env.DB, c.req.param('id'));
  if (!page || !page.is_active) return c.json({ success: false, error: 'Content page not found' }, 404);
  const accountId = c.req.query('lineAccountId');
  if (page.line_account_id && accountId && page.line_account_id !== accountId) {
    return c.json({ success: false, error: 'Content page not found' }, 404);
  }
  return c.json({ success: true, data: serializePage(page, baseUrl(c)) });
});

contentPages.post('/api/content-pages', async (c) => {
  try {
    const body = await c.req.json<{
      name: string;
      description?: string | null;
      blocks?: ContentBlock[];
      lineAccountId?: string | null;
      isActive?: boolean;
      ogTitle?: string | null;
      ogDescription?: string | null;
      ogImageUrl?: string | null;
    }>();
    if (!body.name?.trim()) return c.json({ success: false, error: 'name is required' }, 400);
    const page = await createContentPage(c.env.DB, body);
    return c.json({ success: true, data: serializePage(page, baseUrl(c)) }, 201);
  } catch (err) {
    console.error('POST /api/content-pages error:', err);
    return c.json({ success: false, error: 'Internal server error' }, 500);
  }
});

contentPages.put('/api/content-pages/:id', async (c) => {
  try {
    const body = await c.req.json<{
      name?: string;
      description?: string | null;
      blocks?: ContentBlock[];
      lineAccountId?: string | null;
      isActive?: boolean;
      ogTitle?: string | null;
      ogDescription?: string | null;
      ogImageUrl?: string | null;
    }>();
    const page = await updateContentPage(c.env.DB, c.req.param('id'), body);
    if (!page) return c.json({ success: false, error: 'Content page not found' }, 404);
    return c.json({ success: true, data: serializePage(page, baseUrl(c)) });
  } catch (err) {
    console.error('PUT /api/content-pages/:id error:', err);
    return c.json({ success: false, error: 'Internal server error' }, 500);
  }
});

contentPages.delete('/api/content-pages/:id', async (c) => {
  try {
    const page = await getContentPageById(c.env.DB, c.req.param('id'));
    if (!page) return c.json({ success: false, error: 'Content page not found' }, 404);
    await deleteContentPage(c.env.DB, page.id);
    return c.json({ success: true, data: null });
  } catch (err) {
    console.error('DELETE /api/content-pages/:id error:', err);
    return c.json({ success: false, error: 'Internal server error' }, 500);
  }
});

contentPages.get('/api/content-pages/:id/views', async (c) => {
  try {
    const page = await getContentPageById(c.env.DB, c.req.param('id'));
    if (!page) return c.json({ success: false, error: 'Content page not found' }, 404);
    const views = await getContentPageViews(c.env.DB, page.id);
    return c.json({
      success: true,
      data: views.map((view) => ({
        id: view.id,
        friendId: view.friend_id,
        lineAccountId: view.line_account_id,
        ref: view.ref,
        createdAt: view.created_at,
      })),
    });
  } catch (err) {
    console.error('GET /api/content-pages/:id/views error:', err);
    return c.json({ success: false, error: 'Internal server error' }, 500);
  }
});

// Public view beacon. It is intentionally idempotent only at the browser
// layer; repeated opens are useful for measuring actual page consumption.
contentPages.post('/api/content-pages/:id/view', async (c) => {
  try {
    const page = await getContentPageById(c.env.DB, c.req.param('id'));
    if (!page || !page.is_active) return c.json({ success: false, error: 'Content page not found' }, 404);
    let body: { friendId?: string; lineUserId?: string; ref?: string } = {};
    try {
      body = await c.req.json<{ friendId?: string; lineUserId?: string; ref?: string }>();
    } catch {
      // Beacon bodies are best-effort; an anonymous view is still useful.
    }
    let friendId = body.friendId ?? null;
    if (!friendId && body.lineUserId) {
      friendId = (await getFriendByLineUserId(c.env.DB, body.lineUserId))?.id ?? null;
    }
    if (friendId) {
      friendId = (await getFriendById(c.env.DB, friendId))?.id ?? null;
    }
    await recordContentPageView(c.env.DB, {
      content_page_id: page.id,
      friend_id: friendId,
      line_account_id: page.line_account_id,
      ref: body.ref ?? null,
      user_agent: c.req.header('user-agent') ?? null,
    });
    return c.json({ success: true });
  } catch (err) {
    console.error('POST /api/content-pages/:id/view error:', err);
    return c.json({ success: true });
  }
});

// Public server-rendered content page. It works even when an account has not
// configured a LINE Login/LIFF channel yet, which is important for a gift URL
// placed in a launch message or shared from a browser.
contentPages.get('/content/:id', async (c) => {
  const page = await getContentPageById(c.env.DB, c.req.param('id'));
  if (!page || !page.is_active) {
    return c.html('<!doctype html><meta charset="utf-8"><title>ページが見つかりません</title><p>このページは公開されていないか、終了しました。</p>', 404);
  }
  const blocks = parseBlocks(page.blocks).map(renderBlock).join('');
  const title = page.og_title ?? page.name;
  const description = page.og_description ?? page.description ?? '';
  const image = page.og_image_url ? `<meta property="og:image" content="${escapeHtml(page.og_image_url)}">` : '';
  const viewUrl = `${baseUrl(c)}/api/content-pages/${page.id}/view`;
  const ref = c.req.query('ref') ?? '';
  return c.html(`<!doctype html>
<html lang="ja"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
${image}
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f7f5;color:#17231b;font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic",sans-serif;line-height:1.8}.content-shell{max-width:720px;margin:0 auto;padding:24px 16px 56px}.content-card{background:#fff;border:1px solid #e4ebe6;border-radius:20px;box-shadow:0 12px 32px rgba(24,60,38,.08);overflow:hidden}.content-header{padding:36px 28px 20px;background:linear-gradient(145deg,#ecfff2,#f9fffb)}.content-kicker{font-size:12px;letter-spacing:.12em;font-weight:700;color:#138a45;margin:0 0 8px}.content-title{font-size:clamp(24px,6vw,38px);line-height:1.3;margin:0}.content-description{font-size:15px;color:#5d6a62;margin:14px 0 0}.content-body{padding:28px}.content-heading{font-size:22px;line-height:1.45;margin:30px 0 12px}.content-heading:first-child{margin-top:0}.content-text{font-size:16px;margin:14px 0;color:#34423a}.content-bullets{padding-left:1.2em;margin:18px 0}.content-bullets li{padding:5px 0}.content-image{display:block;width:100%;height:auto;border-radius:14px;margin:20px 0}.content-quote{border-left:4px solid #06c755;background:#f4fff7;margin:22px 0;padding:14px 18px;color:#314438}.content-quote p{margin:0}.content-quote cite{display:block;margin-top:8px;font-size:13px;color:#6b7b70}.content-cta{display:block;text-align:center;margin:24px 0 8px;padding:15px 18px;border-radius:12px;background:#06c755;color:#fff;text-decoration:none;font-weight:700;box-shadow:0 6px 14px rgba(6,199,85,.2)}.content-cta.secondary{background:#fff;color:#078b3f;border:1px solid #06c755;box-shadow:none}.content-footer{text-align:center;color:#8a988f;font-size:12px;margin-top:16px}
</style></head><body><main class="content-shell"><article class="content-card"><header class="content-header"><p class="content-kicker">AI顧問室｜無料プレゼント</p><h1 class="content-title">${escapeHtml(page.name)}</h1>${page.description ? `<p class="content-description">${renderText(page.description)}</p>` : ''}</header><section class="content-body">${blocks}</section></article><p class="content-footer">このページはAI顧問室のご案内です。</p></main><script>fetch(${JSON.stringify(viewUrl)},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ref:${JSON.stringify(ref)}})}).catch(()=>{});</script></body></html>`);
});

export { contentPages };

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// Mock DB / LINE SDK — these tests only exercise the auth gate in front of
// the handler, so the heavy dependencies just need deterministic stand-ins.
const getFriendByLineUserId = vi.fn();

vi.mock('@line-crm/db', () => ({
  getFriendByLineUserId: (...args: unknown[]) => getFriendByLineUserId(...args),
  getLineAccountById: vi.fn().mockResolvedValue(null),
}));

vi.mock('@line-crm/line-sdk', () => ({
  LineClient: vi.fn(() => ({
    pushMessage: vi.fn().mockResolvedValue(undefined),
  })),
}));

async function loadRoute() {
  const mod = await import('./meet-callback.js');
  return mod.meetCallback;
}

const SECRET = 'test-meet-secret';

async function sign(secret: string, body: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
  return Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const validBody = JSON.stringify({
  session_id: 's1',
  scenario_id: 'sc1',
  line_user_id: 'U123',
  status: 'completed',
  transcripts: [],
  completed_at: '2026-01-01T00:00:00Z',
});

async function request(env: Record<string, unknown>, init: RequestInit) {
  const app = new Hono();
  app.route('/', await loadRoute());
  return app.request('/api/meet-callback', init, env);
}

beforeEach(() => {
  vi.clearAllMocks();
  getFriendByLineUserId.mockResolvedValue(null);
});

describe('POST /api/meet-callback auth gate', () => {
  it('returns 404 when MEET_CALLBACK_SECRET is not configured (endpoint disabled)', async () => {
    const res = await request({}, { method: 'POST', body: validBody });
    expect(res.status).toBe(404);
    expect(getFriendByLineUserId).not.toHaveBeenCalled();
  });

  it('rejects requests without x-meet-signature → 401', async () => {
    const res = await request(
      { MEET_CALLBACK_SECRET: SECRET },
      { method: 'POST', body: validBody },
    );
    expect(res.status).toBe(401);
    expect(getFriendByLineUserId).not.toHaveBeenCalled();
  });

  it('rejects requests with an invalid signature → 401', async () => {
    const res = await request(
      { MEET_CALLBACK_SECRET: SECRET },
      {
        method: 'POST',
        body: validBody,
        headers: { 'x-meet-signature': await sign('wrong-secret', validBody) },
      },
    );
    expect(res.status).toBe(401);
    expect(getFriendByLineUserId).not.toHaveBeenCalled();
  });

  it('accepts a correctly signed request (proceeds to friend lookup)', async () => {
    const res = await request(
      { MEET_CALLBACK_SECRET: SECRET },
      {
        method: 'POST',
        body: validBody,
        headers: { 'x-meet-signature': await sign(SECRET, validBody) },
      },
    );
    // Friend lookup returns null in this test → handler 404s AFTER auth passed.
    expect(res.status).toBe(404);
    expect(getFriendByLineUserId).toHaveBeenCalledWith(undefined, 'U123');
  });
});

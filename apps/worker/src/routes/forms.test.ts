import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';

// Auth-gate tests for the public LIFF form endpoints. Only the ID-token
// verification layer is exercised here — the submit/partial business logic
// runs against real D1 in integration environments.
const getFriendByLineUserId = vi.fn();
const getFormById = vi.fn();
const getLineAccounts = vi.fn();

vi.mock('@line-crm/db', () => ({
  getForms: vi.fn(),
  getFormsWithStats: vi.fn(),
  getFormById: (...args: unknown[]) => getFormById(...args),
  createForm: vi.fn(),
  updateForm: vi.fn(),
  deleteForm: vi.fn(),
  getFormSubmissions: vi.fn(),
  createFormSubmission: vi.fn(),
  jstNow: () => '2026-01-01T00:00:00',
  getFriendByLineUserId: (...args: unknown[]) => getFriendByLineUserId(...args),
  getFriendById: vi.fn(),
  addTagToFriend: vi.fn(),
  enrollFriendInScenario: vi.fn(),
  getLineAccounts: (...args: unknown[]) => getLineAccounts(...args),
}));

async function loadRoute() {
  const mod = await import('./forms.js');
  return mod.forms;
}

const baseEnv = {
  DB: {} as D1Database,
  LINE_LOGIN_CHANNEL_ID: 'login-channel-1',
} as Record<string, unknown>;

async function request(path: string, body: Record<string, unknown>) {
  const app = new Hono();
  app.route('/', await loadRoute());
  return app.request(
    path,
    { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } },
    baseEnv,
  );
}

/** Stub LINE's /oauth2/v2.1/verify endpoint. */
function mockVerifyEndpoint(result: { ok: boolean; sub?: string }) {
  vi.stubGlobal('fetch', vi.fn(async () =>
    result.ok
      ? new Response(JSON.stringify({ sub: result.sub }), { status: 200 })
      : new Response('{"error":"invalid_token"}', { status: 400 }),
  ));
}

beforeEach(() => {
  vi.clearAllMocks();
  getLineAccounts.mockResolvedValue([]);
  getFriendByLineUserId.mockResolvedValue(null);
  getFormById.mockResolvedValue({
    id: 'form1',
    name: 'Test form',
    fields: '[]',
    is_active: 1,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('POST /api/forms/:id/partial auth gate', () => {
  it('rejects requests without idToken → 401', async () => {
    const res = await request('/api/forms/form1/partial', {
      lineUserId: 'U123',
      data: { q1: 'a' },
    });
    expect(res.status).toBe(401);
    expect(getFriendByLineUserId).not.toHaveBeenCalled();
  });

  it('rejects requests with an invalid idToken → 401', async () => {
    mockVerifyEndpoint({ ok: false });
    const res = await request('/api/forms/form1/partial', {
      lineUserId: 'U123',
      idToken: 'bad-token',
      data: { q1: 'a' },
    });
    expect(res.status).toBe(401);
    expect(getFriendByLineUserId).not.toHaveBeenCalled();
  });

  it('rejects requests where token sub != lineUserId → 403', async () => {
    mockVerifyEndpoint({ ok: true, sub: 'U-someone-else' });
    const res = await request('/api/forms/form1/partial', {
      lineUserId: 'U123',
      idToken: 'valid-but-other-user',
      data: { q1: 'a' },
    });
    expect(res.status).toBe(403);
    expect(getFriendByLineUserId).not.toHaveBeenCalled();
  });

  it('accepts a verified caller (proceeds to friend lookup using the verified sub)', async () => {
    mockVerifyEndpoint({ ok: true, sub: 'U123' });
    const res = await request('/api/forms/form1/partial', {
      lineUserId: 'U123',
      // friendId must be ignored — resolution goes through the verified sub
      friendId: 'someone-elses-friend-id',
      idToken: 'valid-token',
      data: { q1: 'a' },
    });
    // Friend lookup returns null in this test → 404 AFTER auth passed.
    expect(res.status).toBe(404);
    expect(getFriendByLineUserId).toHaveBeenCalledWith(baseEnv.DB, 'U123');
  });
});

describe('POST /api/forms/:id/submit auth gate', () => {
  it('rejects requests without idToken → 401', async () => {
    const res = await request('/api/forms/form1/submit', {
      lineUserId: 'U123',
      data: {},
    });
    expect(res.status).toBe(401);
  });

  it('rejects requests where token sub != lineUserId → 403', async () => {
    mockVerifyEndpoint({ ok: true, sub: 'U-someone-else' });
    const res = await request('/api/forms/form1/submit', {
      lineUserId: 'U123',
      idToken: 'valid-but-other-user',
      data: {},
    });
    expect(res.status).toBe(403);
  });
});

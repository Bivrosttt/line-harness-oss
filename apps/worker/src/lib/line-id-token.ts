import { getLineAccounts } from '@line-crm/db';

/**
 * Verify a LIFF ID token (from `liff.getIDToken()`) against LINE's official
 * verify endpoint and return the token's `sub` (the caller's LINE user id).
 *
 * Tries the env-configured default Login channel first, then every
 * DB-registered LINE account's `login_channel_id` (multi-account support) —
 * the same strategy already used by `/api/liff/link` and
 * `/api/liff/send-form-link` in routes/liff.ts.
 *
 * Returns `null` when the token is invalid for every known channel. Callers
 * MUST compare the returned sub against any client-supplied lineUserId
 * before trusting it.
 */
export async function verifyLineIdToken(
  db: D1Database,
  defaultLoginChannelId: string | undefined,
  idToken: string,
): Promise<string | null> {
  const channelIds: string[] = [];
  if (defaultLoginChannelId) channelIds.push(defaultLoginChannelId);
  const dbAccounts = await getLineAccounts(db);
  for (const acct of dbAccounts) {
    if (acct.login_channel_id && !channelIds.includes(acct.login_channel_id)) {
      channelIds.push(acct.login_channel_id);
    }
  }

  for (const channelId of channelIds) {
    const verifyRes = await fetch('https://api.line.me/oauth2/v2.1/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ id_token: idToken, client_id: channelId }),
    });
    if (verifyRes.ok) {
      const data = await verifyRes.json() as { sub?: string };
      return data.sub ?? null;
    }
  }
  return null;
}

import 'server-only';
import { createHmac } from 'node:crypto';

// 고정 IP 중계 서버(Google Cloud Run → 솔라피)로 문자를 넘긴다.
// 서명 규칙은 relay/sign.mjs 와 같아야 한다.

/** hex(HMAC-SHA256(secret, `${ts}.${body}`)) */
export function relaySignature(secret: string, ts: string, body: string): string {
  return createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
}

export async function sendViaRelay(to: string, text: string): Promise<void> {
  const url = (process.env.RELAY_URL ?? '').trim().replace(/\/+$/, '');
  const secret = (process.env.RELAY_SECRET ?? '').trim();
  if (!url || !secret) throw new Error('중계 설정 누락: RELAY_URL, RELAY_SECRET');
  const body = JSON.stringify({ to, text });
  const ts = String(Date.now());
  const res = await fetch(`${url}/send`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-relay-ts': ts, 'x-relay-signature': relaySignature(secret, ts, body) },
    body,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 400);
    throw new Error(`중계 ${res.status}: ${detail}`);
  }
}

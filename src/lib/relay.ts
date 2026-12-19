import 'server-only';
import { createHmac, randomBytes } from 'node:crypto';

// 솔라피 키는 허용 IP 등록이 필수인데 Vercel 은 고정 IP가 없다.
// 그래서 서울 Lightsail 고정 IP 서버(Caddy)를 거쳐 api.solapi.com 으로 보낸다.
// Caddy 는 X-Relay-Token 이 맞을 때만 솔라피로 그대로 넘기고(헤더는 지움), 아니면 403.

/** 솔라피 API 인증 헤더: HMAC-SHA256(secret, date + salt) hex */
export function solapiAuthHeader(apiKey: string, apiSecret: string, date: string, salt: string): string {
  const signature = createHmac('sha256', apiSecret).update(date + salt).digest('hex');
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

interface SendManyResponse {
  failedMessageList?: { to?: string; statusCode?: string; statusMessage?: string }[];
  groupInfo?: { count?: { total?: number; registeredFailed?: number } };
  errorCode?: string;
  errorMessage?: string;
}

export async function sendViaRelay(to: string, from: string, text: string): Promise<void> {
  const env = (k: string) => (process.env[k] ?? '').trim();
  const url = env('RELAY_URL').replace(/\/+$/, '');
  const token = env('RELAY_TOKEN');
  const apiKey = env('SOLAPI_API_KEY');
  const apiSecret = env('SOLAPI_API_SECRET');
  const missing = Object.entries({ RELAY_URL: url, RELAY_TOKEN: token, SOLAPI_API_KEY: apiKey, SOLAPI_API_SECRET: apiSecret, SOLAPI_SENDER: from })
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) throw new Error(`중계 설정 누락: ${missing.join(', ')}`);

  const salt = randomBytes(16).toString('hex');
  const res = await fetch(`${url}/messages/v4/send-many/detail`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: solapiAuthHeader(apiKey, apiSecret, new Date().toISOString(), salt),
      'x-relay-token': token,
    },
    body: JSON.stringify({ messages: [{ to, from, text }] }),
    signal: AbortSignal.timeout(15000),
  });
  const raw = await res.text();
  if (res.status === 403 && !raw) throw new Error('중계 서버가 거절함(403): RELAY_TOKEN 확인');
  let data: SendManyResponse = {};
  try { data = JSON.parse(raw); } catch { /* 본문이 JSON 이 아님 */ }
  if (!res.ok) throw new Error(`솔라피 ${res.status}: ${data.errorCode ?? ''} ${data.errorMessage ?? raw.slice(0, 300)}`.trim());
  const failed = data.failedMessageList ?? [];
  if (failed.length > 0) {
    const f = failed[0];
    throw new Error(`솔라피 접수 실패: ${f.statusCode ?? ''} ${f.statusMessage ?? ''}`.trim());
  }
}

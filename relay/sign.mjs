// 앱(Vercel)과 중계 서버가 같은 규칙으로 서명한다. src/lib/relay.ts 의 relaySignature 와 반드시 같아야 한다.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const MAX_SKEW_MS = 5 * 60 * 1000;

/** hex(HMAC-SHA256(secret, `${ts}.${body}`)) */
export function relaySignature(secret, ts, body) {
  return createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
}

/** 서명이 맞고 ts 가 ±5분 이내일 때만 true */
export function verifyRelay(secret, ts, body, signature, nowMs = Date.now()) {
  if (!secret || !ts || !signature) return false;
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(nowMs - t) > MAX_SKEW_MS) return false;
  const expected = Buffer.from(relaySignature(secret, ts, body));
  const got = Buffer.from(String(signature));
  return expected.length === got.length && timingSafeEqual(expected, got);
}

/** 숫자만, 82로 시작하면 0으로 */
export function toSmsNumber(input) {
  const digits = String(input ?? '').replace(/\D/g, '');
  return digits.startsWith('82') ? '0' + digits.slice(2) : digits;
}

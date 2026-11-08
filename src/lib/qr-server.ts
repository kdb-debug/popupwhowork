import 'server-only';
import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { makeTotp, windowOf, QR_PERIOD_S } from './qr';

function masterKey(): string {
  const k = process.env.QR_MASTER_KEY;
  if (!k || k.length < 32) throw new Error('QR_MASTER_KEY 가 설정되지 않았습니다');
  return k;
}

/** 태블릿별 QR 비밀키. DB에 저장하지 않고 (태블릿ID, 버전)에서 매번 파생한다. */
export function deriveTabletSecret(tabletId: string, version: number): string {
  return createHmac('sha256', masterKey()).update(`tablet:${tabletId}:v${version}`).digest('hex');
}

export type ScanVerify = { ok: true; window: number } | { ok: false; reason: 'bad_format' | 'invalid_or_expired' };

/** QR 코드 검증. 현재 창과 직전 창만 허용 (최대 약 60초). 태블릿 시계가 조금 빠른 경우를 위해 다음 창도 허용. */
export function verifyScanCode(secretHex: string, code: string, nowMs: number): ScanVerify {
  if (!/^\d{8}$/.test(code)) return { ok: false, reason: 'bad_format' };
  const delta = makeTotp(secretHex).validate({ token: code, timestamp: nowMs, window: 1 });
  if (delta === null) return { ok: false, reason: 'invalid_or_expired' };
  return { ok: true, window: windowOf(nowMs) + delta };
}

export const SCAN_TICKET_TTL_S = 5 * 60;

function signingKey(): string {
  const k = process.env.APP_SIGNING_KEY;
  if (!k || k.length < 32) throw new Error('APP_SIGNING_KEY 가 설정되지 않았습니다');
  return k;
}

export interface ScanTicket {
  tabletId: string;
  storeId: string;
  window: number;
  iat: number; // 스캔 시각(ms)
}

/** 스캔 직후 발급하는 서명된 티켓. 로그인·확인에 시간이 걸려도 스캔 시점을 기준으로 처리하기 위함 (5분 유효). */
export function signTicket(t: ScanTicket): string {
  const body = Buffer.from(JSON.stringify(t)).toString('base64url');
  const sig = createHmac('sha256', signingKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function readTicket(raw: string | undefined, nowMs: number): ScanTicket | null {
  if (!raw) return null;
  const [body, sig] = raw.split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', signingKey()).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const t = JSON.parse(Buffer.from(body, 'base64url').toString()) as ScanTicket;
    if (nowMs - t.iat > SCAN_TICKET_TTL_S * 1000 || t.iat > nowMs + QR_PERIOD_S * 1000) return null;
    return t;
  } catch {
    return null;
  }
}

export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

/** 쿠키 값으로 현재 유효한 스캔 티켓 읽기 */
export function currentTicket(raw: string | undefined): ScanTicket | null {
  return readTicket(raw, Date.now());
}

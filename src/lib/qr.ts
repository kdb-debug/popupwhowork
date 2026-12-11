// 3분 회전 QR (TOTP). 태블릿(브라우저)과 서버에서 같이 쓴다.
import * as OTPAuth from 'otpauth';

export const QR_PERIOD_S = 180;
/** 창이 바뀐 직후 직전 QR 을 더 받아주는 시간(초). 코드 하나는 최대 약 4분 유효 */
export const QR_GRACE_S = 60;
export const QR_DIGITS = 8;

export function makeTotp(secretHex: string) {
  return new OTPAuth.TOTP({
    algorithm: 'SHA256',
    digits: QR_DIGITS,
    period: QR_PERIOD_S,
    secret: OTPAuth.Secret.fromHex(secretHex),
  });
}

/** 현재 시각 기준 QR 창 번호 */
export function windowOf(timestampMs: number): number {
  return Math.floor(timestampMs / 1000 / QR_PERIOD_S);
}

/** 다음 회전까지 남은 초 */
export function secondsLeft(timestampMs: number): number {
  return QR_PERIOD_S - (Math.floor(timestampMs / 1000) % QR_PERIOD_S);
}

/** '2분 30초' / '45초' */
export function formatLeft(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}초`;
  return s === 0 ? `${m}분` : `${m}분 ${s}초`;
}

/** 태블릿 화면에 띄울 QR 주소 */
export function buildScanUrl(origin: string, tabletId: string, secretHex: string, timestampMs: number): string {
  const code = makeTotp(secretHex).generate({ timestamp: timestampMs });
  return `${origin}/c?t=${tabletId}&c=${code}`;
}

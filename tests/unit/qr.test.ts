import { describe, it, expect } from 'vitest';
import { makeTotp, buildScanUrl, windowOf, formatLeft, QR_PERIOD_S } from '@/lib/qr';
import { deriveTabletSecret, verifyScanCode, signTicket, readTicket } from '@/lib/qr-server';

const secret = deriveTabletSecret('tablet-1', 1);
// 3분 창이 시작된 지 5초 뒤
const W0 = Math.floor(Date.UTC(2026, 10, 8, 1, 0, 0) / 1000 / QR_PERIOD_S) * QR_PERIOD_S * 1000;
const T0 = W0 + 5_000;
const NEXT = W0 + QR_PERIOD_S * 1000; // 다음 창 시작

describe('QR 코드', () => {
  it('태블릿별, 버전별로 비밀키가 다르다', () => {
    expect(deriveTabletSecret('tablet-1', 1)).not.toBe(deriveTabletSecret('tablet-2', 1));
    expect(deriveTabletSecret('tablet-1', 1)).not.toBe(deriveTabletSecret('tablet-1', 2));
  });

  it('현재 창 코드는 통과', () => {
    const code = makeTotp(secret).generate({ timestamp: T0 });
    expect(verifyScanCode(secret, code, T0)).toEqual({ ok: true, window: windowOf(T0) });
  });

  it('같은 3분 창 안에서는 통과', () => {
    const code = makeTotp(secret).generate({ timestamp: T0 });
    expect(verifyScanCode(secret, code, NEXT - 1_000).ok).toBe(true);
  });

  it('창이 바뀐 뒤 60초 안에는 직전 QR 도 통과', () => {
    const code = makeTotp(secret).generate({ timestamp: T0 });
    expect(verifyScanCode(secret, code, NEXT + 30_000).ok).toBe(true);
  });

  it('창이 바뀐 뒤 60초가 지나면 직전 QR 거부 — QR 사진 전달 차단', () => {
    const code = makeTotp(secret).generate({ timestamp: T0 });
    expect(verifyScanCode(secret, code, NEXT + 70_000)).toEqual({ ok: false, reason: 'invalid_or_expired' });
  });

  it('2창 이전 코드는 거부', () => {
    const code = makeTotp(secret).generate({ timestamp: T0 });
    expect(verifyScanCode(secret, code, NEXT + QR_PERIOD_S * 1000 + 5_000).ok).toBe(false);
  });

  it('태블릿 시계가 빠르면 창 끝 60초 안에서만 다음 창 코드 통과', () => {
    const early = makeTotp(secret).generate({ timestamp: NEXT + 1_000 });
    expect(verifyScanCode(secret, early, NEXT - 30_000).ok).toBe(true);
    expect(verifyScanCode(secret, early, NEXT - 90_000).ok).toBe(false);
  });

  it('남은 시간 표시', () => {
    expect(formatLeft(180)).toBe('3분');
    expect(formatLeft(150)).toBe('2분 30초');
    expect(formatLeft(45)).toBe('45초');
  });

  it('다른 태블릿 비밀키로 만든 코드는 거부', () => {
    const other = deriveTabletSecret('tablet-2', 1);
    const code = makeTotp(other).generate({ timestamp: T0 });
    expect(verifyScanCode(secret, code, T0).ok).toBe(false);
  });

  it('형식이 틀리면 거부', () => {
    expect(verifyScanCode(secret, '12ab', T0)).toEqual({ ok: false, reason: 'bad_format' });
  });

  it('QR 주소에 태블릿과 8자리 코드가 들어간다', () => {
    expect(buildScanUrl('https://x.kr', 'tab', secret, T0)).toMatch(/^https:\/\/x\.kr\/c\?t=tab&c=\d{8}$/);
  });
});

describe('스캔 티켓', () => {
  const ticket = { tabletId: 't', storeId: 's', window: 1, iat: T0 };
  it('5분 안에는 유효', () => {
    expect(readTicket(signTicket(ticket), T0 + 4 * 60_000)).toEqual(ticket);
  });
  it('5분이 지나면 무효', () => {
    expect(readTicket(signTicket(ticket), T0 + 6 * 60_000)).toBeNull();
  });
  it('위조하면 무효', () => {
    const raw = signTicket(ticket);
    const forged = Buffer.from(JSON.stringify({ ...ticket, storeId: 'x' })).toString('base64url') + '.' + raw.split('.')[1];
    expect(readTicket(forged, T0)).toBeNull();
  });
});

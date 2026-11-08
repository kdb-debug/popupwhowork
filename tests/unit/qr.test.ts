import { describe, it, expect } from 'vitest';
import { makeTotp, buildScanUrl, windowOf } from '@/lib/qr';
import { deriveTabletSecret, verifyScanCode, signTicket, readTicket } from '@/lib/qr-server';

const secret = deriveTabletSecret('tablet-1', 1);
const T0 = Date.UTC(2026, 10, 8, 1, 0, 5); // 창 시작 5초 뒤

describe('QR 코드', () => {
  it('태블릿별, 버전별로 비밀키가 다르다', () => {
    expect(deriveTabletSecret('tablet-1', 1)).not.toBe(deriveTabletSecret('tablet-2', 1));
    expect(deriveTabletSecret('tablet-1', 1)).not.toBe(deriveTabletSecret('tablet-1', 2));
  });

  it('현재 창 코드는 통과', () => {
    const code = makeTotp(secret).generate({ timestamp: T0 });
    expect(verifyScanCode(secret, code, T0)).toEqual({ ok: true, window: windowOf(T0) });
  });

  it('직전 창 코드(최대 약 60초)는 통과', () => {
    const code = makeTotp(secret).generate({ timestamp: T0 });
    expect(verifyScanCode(secret, code, T0 + 30_000).ok).toBe(true);
  });

  it('2창 이전(60초 이상 지난) 코드는 거부 — QR 사진 전달 차단', () => {
    const code = makeTotp(secret).generate({ timestamp: T0 });
    expect(verifyScanCode(secret, code, T0 + 61_000)).toEqual({ ok: false, reason: 'invalid_or_expired' });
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

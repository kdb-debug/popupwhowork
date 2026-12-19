import { describe, it, expect } from 'vitest';
import { relaySignature } from '@/lib/relay';
import { relaySignature as serverSignature, verifyRelay, toSmsNumber } from '../../relay/sign.mjs';

describe('문자 중계 서명', () => {
  const secret = 'shared-secret';
  const body = JSON.stringify({ to: '01012345678', text: '[근태] 인증번호 123456' });
  const now = 1_800_000_000_000;
  const ts = String(now);

  it('앱과 중계 서버의 서명 규칙이 같다', () => {
    expect(relaySignature(secret, ts, body)).toBe(serverSignature(secret, ts, body));
  });
  it('정상 서명은 통과', () => {
    expect(verifyRelay(secret, ts, body, relaySignature(secret, ts, body), now)).toBe(true);
  });
  it('본문이 바뀌면 거절', () => {
    const sig = relaySignature(secret, ts, body);
    expect(verifyRelay(secret, ts, body.replace('123456', '999999'), sig, now)).toBe(false);
  });
  it('비밀키가 다르면 거절', () => {
    expect(verifyRelay(secret, ts, body, relaySignature('other', ts, body), now)).toBe(false);
  });
  it('5분 넘게 지난 요청은 거절', () => {
    const sig = relaySignature(secret, ts, body);
    expect(verifyRelay(secret, ts, body, sig, now + 5 * 60 * 1000 + 1)).toBe(false);
    expect(verifyRelay(secret, ts, body, sig, now + 4 * 60 * 1000)).toBe(true);
  });
  it('서명·시각 누락은 거절', () => {
    expect(verifyRelay(secret, undefined, body, 'x', now)).toBe(false);
    expect(verifyRelay(secret, ts, body, undefined, now)).toBe(false);
    expect(verifyRelay('', ts, body, relaySignature('', ts, body), now)).toBe(false);
  });
  it('중계 서버 번호 정리', () => {
    expect(toSmsNumber('+82 10-1234-5678 ')).toBe('01012345678');
  });
});

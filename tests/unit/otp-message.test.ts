import { describe, it, expect } from 'vitest';
import { otpMessage } from '@/lib/otp-message';
import { smsType } from '@/lib/sens';

describe('인증번호 문자 본문 (자동 입력 형식)', () => {
  it('마지막 줄에 @도메인 #인증번호 를 붙인다', () => {
    const text = otpMessage('123456', 'https://popupwhowork.vercel.app');
    expect(text).toBe('[근태] 인증번호 123456\n\n@popupwhowork.vercel.app #123456');
    expect(text.split('\n').at(-1)).toMatch(/^@[a-z0-9.-]+ #\d{6}$/);
  });

  it('주소 형식이 달라도 도메인만 쓴다', () => {
    expect(otpMessage('123456', 'popupwhowork.vercel.app')).toBe('[근태] 인증번호 123456\n\n@popupwhowork.vercel.app #123456');
    expect(otpMessage('123456', 'https://popupwhowork.vercel.app/me?x=1')).toBe('[근태] 인증번호 123456\n\n@popupwhowork.vercel.app #123456');
    expect(otpMessage('123456', 'http://localhost:3000')).toBe('[근태] 인증번호 123456\n\n@localhost #123456');
  });

  it('주소가 없거나 이상하면 예전처럼 인증번호만 보낸다', () => {
    expect(otpMessage('123456')).toBe('[근태] 인증번호 123456');
    expect(otpMessage('123456', '')).toBe('[근태] 인증번호 123456');
    expect(otpMessage('123456', 'http://')).toBe('[근태] 인증번호 123456');
  });

  it('자동 입력 줄을 넣어도 단문(SMS, 90바이트 이하)이다', () => {
    expect(smsType(otpMessage('123456', 'https://popupwhowork.vercel.app'))).toBe('SMS');
  });
});

import { describe, it, expect } from 'vitest';
import { toSmsNumber } from '@/lib/sms';

describe('문자 번호 형식', () => {
  it('공백·하이픈·+82 를 정리해 010 형식으로', () => {
    expect(toSmsNumber('01058194653')).toBe('01058194653');
    expect(toSmsNumber('01058194653 \n')).toBe('01058194653');
    expect(toSmsNumber('010-5819-4653')).toBe('01058194653');
    expect(toSmsNumber('+82 10-5819-4653')).toBe('01058194653');
    expect(toSmsNumber('821058194653')).toBe('01058194653');
    expect(toSmsNumber('0212345678')).toBe('0212345678');
  });
});

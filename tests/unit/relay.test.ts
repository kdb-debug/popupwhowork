import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { solapiAuthHeader } from '@/lib/relay';

describe('솔라피 인증 헤더 (중계 경유)', () => {
  it('HMAC-SHA256(secret, date+salt) hex 를 SDK 와 같은 형식으로 만든다', () => {
    const date = '2026-12-19T06:00:00.000Z';
    const salt = 'abc123';
    const sig = createHmac('sha256', 'SECRET').update(date + salt).digest('hex');
    expect(solapiAuthHeader('KEY', 'SECRET', date, salt)).toBe(
      `HMAC-SHA256 apiKey=KEY, date=${date}, salt=${salt}, signature=${sig}`,
    );
  });
});

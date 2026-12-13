import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { sensSignature, smsByteLength, smsType } from '@/lib/sens';

describe('SENS', () => {
  it('서명: "METHOD URI\\nTIMESTAMP\\nACCESS_KEY" 를 HMAC-SHA256 후 base64', () => {
    const expected = createHmac('sha256', 'secret')
      .update('POST /sms/v2/services/ncp:sms:kr:1:abc/messages\n1700000000000\nAKEY')
      .digest('base64');
    expect(sensSignature('POST', '/sms/v2/services/ncp:sms:kr:1:abc/messages', '1700000000000', 'AKEY', 'secret')).toBe(expected);
  });
  it('문자 길이는 한글 2바이트', () => {
    expect(smsByteLength('abc')).toBe(3);
    expect(smsByteLength('[근태] 인증번호 123456')).toBe(22); // [ ] 공백2 숫자6 = 10, 한글 6자 = 12
  });
  it('인증번호 문자는 SMS, 긴 안내는 LMS', () => {
    expect(smsType('[근태] 인증번호 123456')).toBe('SMS');
    expect(smsType('[근태] 홍길동님, 강남점 10:00 출근 후 퇴근 기록이 없습니다. 퇴근했다면 앱에서 수정 요청을 해주세요. https://popupwhowork.vercel.app/me/request')).toBe('LMS');
  });
});

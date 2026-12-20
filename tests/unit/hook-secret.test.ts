import { describe, expect, it } from 'vitest';
import { Webhook } from 'standardwebhooks';
import { hookSecrets, verifyHook } from '@/lib/hook-secret';

const OLD = Buffer.from('o'.repeat(32)).toString('base64');
const NEW = Buffer.from('n'.repeat(32)).toString('base64');

function signed(secret: string, body: string) {
  const id = 'msg_1';
  const ts = new Date();
  const signature = new Webhook(secret).sign(id, ts, body);
  return { 'webhook-id': id, 'webhook-timestamp': String(Math.floor(ts.getTime() / 1000)), 'webhook-signature': signature };
}

describe('hookSecrets', () => {
  it('옛·새 비밀값을 접두어 없이, 빈 값은 빼고', () => {
    expect(hookSecrets({ SEND_SMS_HOOK_SECRET: `v1,whsec_${OLD}`, SEND_SMS_HOOK_SECRET_NEXT: `v1,whsec_${NEW}` })).toEqual([OLD, NEW]);
    expect(hookSecrets({ SEND_SMS_HOOK_SECRET: `v1,whsec_${OLD}` })).toEqual([OLD]);
    expect(hookSecrets({})).toEqual([]);
  });
});

describe('verifyHook', () => {
  const body = JSON.stringify({ user: { phone: '821012345678' }, sms: { otp: '123456' } });
  it('새 프로젝트 서명도 받는다', () => {
    expect(verifyHook(body, signed(NEW, body), [OLD, NEW])).toEqual(JSON.parse(body));
  });
  it('옛 프로젝트 서명은 그대로 받는다', () => {
    expect(verifyHook(body, signed(OLD, body), [OLD, NEW])).toEqual(JSON.parse(body));
  });
  it('맞는 비밀값이 없으면 null', () => {
    expect(verifyHook(body, signed(NEW, body), [OLD])).toBeNull();
    expect(verifyHook(body, signed(NEW, body), [])).toBeNull();
  });
});

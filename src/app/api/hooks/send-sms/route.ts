import { Webhook } from 'standardwebhooks';
import { sendSms } from '@/lib/sms';

/** Supabase Auth 'Send SMS Hook': 인증번호 생성·검증은 Supabase, 문자 발송만 여기서 한다. */
export async function POST(req: Request) {
  const raw = await req.text();
  const secret = (process.env.SEND_SMS_HOOK_SECRET ?? '').replace('v1,whsec_', '');
  let payload: { user: { phone: string }; sms: { otp: string } };
  try {
    payload = new Webhook(secret).verify(raw, Object.fromEntries(req.headers)) as typeof payload;
  } catch {
    return Response.json({ error: { http_code: 401, message: 'invalid signature' } }, { status: 401 });
  }
  const ok = await sendSms(payload.user.phone, `[근태] 인증번호 ${payload.sms.otp}`, 'otp');
  if (!ok) return Response.json({ error: { http_code: 500, message: '문자 발송 실패' } }, { status: 500 });
  return Response.json({});
}

import { Webhook } from 'standardwebhooks';
import { sendSms } from '@/lib/sms';
import { otpMessage } from '@/lib/otp-message';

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
  // 마지막 줄의 '@도메인 #번호' 로 휴대폰이 인증번호를 자동 입력한다
  const text = otpMessage(payload.sms.otp, process.env.APP_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL);
  const ok = await sendSms(payload.user.phone, text, 'otp');
  if (!ok) return Response.json({ error: { http_code: 500, message: '문자 발송 실패' } }, { status: 500 });
  return Response.json({});
}

import 'server-only';
import { adminDb } from './supabase/admin';
import { toLocalPhone } from './phone';

export type SmsKind = 'otp' | 'missing_out' | 'request' | 'suspicious' | 'tablet_offline' | 'request_result';

/**
 * 문자 발송. SMS_PROVIDER=console 이면 실제로 보내지 않고 서버 로그에만 남긴다(개발용).
 * 인증번호 본문은 DB에 저장하지 않는다.
 */
export async function sendSms(toStored: string, text: string, kind: SmsKind): Promise<boolean> {
  const provider = process.env.SMS_PROVIDER ?? 'console';
  const to = toLocalPhone(toStored);
  let status = 'sent';
  let error: string | null = null;
  try {
    if (provider === 'solapi') {
      const { SolapiMessageService } = await import('solapi');
      const svc = new SolapiMessageService(process.env.SOLAPI_API_KEY!, process.env.SOLAPI_API_SECRET!);
      await svc.send({ to, from: process.env.SOLAPI_SENDER!, text });
    } else {
      status = 'dry_run';
      console.log(`[SMS:${kind}] → ${to}: ${text}`);
    }
  } catch (e) {
    status = 'failed';
    error = e instanceof Error ? e.message : String(e);
    console.error('[SMS] 발송 실패', error);
  }
  await adminDb()
    .from('sms_logs')
    .insert({
      to_phone: toStored,
      kind,
      // 인증번호는 실제 발송 시 저장하지 않는다. 개발(console) 모드에서만 테스트를 위해 남긴다.
      body: kind === 'otp' && status !== 'dry_run' ? null : text,
      status,
      error,
    });
  return status !== 'failed';
}

/** 같은 키로는 한 번만 보낸다 (중복 알림 방지) */
export async function once(key: string): Promise<boolean> {
  const { error } = await adminDb().from('notifications').insert({ key });
  return !error;
}

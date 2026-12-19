import 'server-only';
import { adminDb } from './supabase/admin';
import { toLocalPhone } from './phone';
import { sendSens, sensConfigFromEnv } from './sens';
import { sendViaRelay } from './relay';

/** 문자 업체에 넘길 국내 번호 형식: 숫자만, 82로 시작하면 0으로 (예: '+82 10-1234-5678 ' → '01012345678') */
export function toSmsNumber(input: string): string {
  const digits = (input ?? '').replace(/\D/g, '');
  return digits.startsWith('82') ? '0' + digits.slice(2) : digits;
}

/** 긴 라이브러리 오류는 끝부분(실제 원인)만 남긴다 */
function shortError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.length > 400 ? '…' + msg.slice(-400) : msg;
}

export type SmsKind = 'otp' | 'missing_out' | 'request' | 'suspicious' | 'tablet_offline' | 'request_result';

/**
 * 문자 발송. SMS_PROVIDER: relay(Lightsail 고정 IP 경유 솔라피) | sens(네이버 클라우드) | solapi | console.
 * console 이면 실제로 보내지 않고 서버 로그에만 남긴다(개발용).
 * 인증번호 본문은 DB에 저장하지 않는다.
 */
export async function sendSms(toStored: string, text: string, kind: SmsKind): Promise<boolean> {
  const provider = (process.env.SMS_PROVIDER ?? 'console').trim();
  const to = toSmsNumber(toLocalPhone(toStored));
  let status = 'sent';
  let error: string | null = null;
  try {
    if (provider === 'relay') {
      await sendViaRelay(to, toSmsNumber(process.env.SOLAPI_SENDER ?? ''), text);
    } else if (provider === 'sens') {
      await sendSens(sensConfigFromEnv(), to, text);
    } else if (provider === 'solapi') {
      const { SolapiMessageService } = await import('solapi');
      const from = toSmsNumber(process.env.SOLAPI_SENDER ?? '');
      if (!from) throw new Error('SOLAPI_SENDER(발신번호)가 설정되지 않았습니다');
      const svc = new SolapiMessageService((process.env.SOLAPI_API_KEY ?? '').trim(), (process.env.SOLAPI_API_SECRET ?? '').trim());
      await svc.send({ to, from, text });
    } else {
      status = 'dry_run';
      console.log(`[SMS:${kind}] → ${to}: ${text}`);
    }
  } catch (e) {
    status = 'failed';
    error = shortError(e);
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

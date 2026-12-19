import 'server-only';
import { createHmac } from 'node:crypto';

// 네이버 클라우드 SENS 문자 발송. IP 등록 없이 Access Key + HMAC 서명으로 인증한다.
const SENS_HOST = 'https://sens.apigw.ntruss.com';

/** x-ncp-apigw-signature-v2: base64(HMAC-SHA256(secret, "METHOD URI\nTIMESTAMP\nACCESS_KEY")) */
export function sensSignature(method: string, uri: string, timestamp: string, accessKey: string, secretKey: string): string {
  const message = `${method} ${uri}\n${timestamp}\n${accessKey}`;
  return createHmac('sha256', secretKey).update(message).digest('base64');
}

/** 문자 길이(EUC-KR 기준): 한글 등 비ASCII는 2바이트 */
export function smsByteLength(text: string): number {
  let n = 0;
  for (const ch of text) n += ch.charCodeAt(0) > 0x7f ? 2 : 1;
  return n;
}

/** 90바이트 이하는 SMS, 넘으면 LMS */
export function smsType(text: string): 'SMS' | 'LMS' {
  return smsByteLength(text) <= 90 ? 'SMS' : 'LMS';
}

export interface SensConfig {
  accessKey: string;
  secretKey: string;
  serviceId: string;
  from: string;
}

export function sensConfigFromEnv(): SensConfig {
  const cfg = {
    accessKey: (process.env.NCP_ACCESS_KEY ?? '').trim(),
    secretKey: (process.env.NCP_SECRET_KEY ?? '').trim(),
    serviceId: (process.env.NCP_SENS_SERVICE_ID ?? '').trim(),
    from: (process.env.NCP_SENS_SENDER ?? '').replace(/\D/g, ''),
  };
  const missing = Object.entries(cfg).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new Error(`SENS 설정 누락: ${missing.join(', ')}`);
  return cfg;
}

/** 한 건 발송. 실패하면 상태 코드와 응답 본문 앞부분으로 오류를 던진다 */
export async function sendSens(cfg: SensConfig, to: string, text: string): Promise<void> {
  const uri = `/sms/v2/services/${encodeURIComponent(cfg.serviceId)}/messages`;
  const timestamp = Date.now().toString();
  const type = smsType(text);
  const res = await fetch(SENS_HOST + uri, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'x-ncp-apigw-timestamp': timestamp,
      'x-ncp-iam-access-key': cfg.accessKey,
      'x-ncp-apigw-signature-v2': sensSignature('POST', uri, timestamp, cfg.accessKey, cfg.secretKey),
    },
    body: JSON.stringify({
      type,
      contentType: 'COMM',
      countryCode: '82',
      from: cfg.from,
      ...(type === 'LMS' ? { subject: '근태관리' } : {}),
      content: text,
      messages: [{ to }],
    }),
  });
  if (res.status !== 202) {
    const body = (await res.text().catch(() => '')).slice(0, 300);
    throw new Error(`SENS ${res.status}: ${body}`);
  }
}

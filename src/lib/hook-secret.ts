import { Webhook } from 'standardwebhooks';

/**
 * Send SMS Hook 비밀값 목록 ('v1,whsec_' 접두어 제거).
 * DB 이전 중에는 옛 프로젝트(SEND_SMS_HOOK_SECRET)와 새 프로젝트(SEND_SMS_HOOK_SECRET_NEXT)의 요청을 모두 받는다.
 */
export function hookSecrets(env: Record<string, string | undefined> = process.env): string[] {
  return [env.SEND_SMS_HOOK_SECRET, env.SEND_SMS_HOOK_SECRET_NEXT]
    .filter((s): s is string => !!s)
    .map((s) => s.replace('v1,whsec_', ''));
}

/** 비밀값 중 하나로 서명이 맞으면 본문을, 하나도 안 맞으면 null */
export function verifyHook<T>(raw: string, headers: Record<string, string>, secrets: string[]): T | null {
  for (const secret of secrets) {
    try {
      return new Webhook(secret).verify(raw, headers) as T;
    } catch {
      // 다음 비밀값으로
    }
  }
  return null;
}

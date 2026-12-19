/**
 * 인증번호 문자 본문.
 *
 * 마지막 줄 `@도메인 #인증번호` 는 표준 형식이다. 안드로이드 Chrome(WebOTP)은 이 줄을 보고
 * '허용' 한 번으로 인증번호를 채우고, 아이폰 Safari 는 이 사이트에서만 키보드 위에 번호를 띄운다.
 * 이 줄까지 넣어도 90바이트 이하라 단문(SMS) 요금으로 나간다.
 */
export function otpMessage(otp: string, appUrl?: string | null): string {
  const text = `[근태] 인증번호 ${otp}`;
  const host = hostOf(appUrl);
  return host ? `${text}\n\n@${host} #${otp}` : text;
}

/** 'https://popupwhowork.vercel.app/' · 'popupwhowork.vercel.app' → 'popupwhowork.vercel.app' (포트·경로 제외) */
function hostOf(url?: string | null): string | null {
  const raw = (url ?? '').trim();
  if (!raw) return null;
  try {
    return new URL(raw.includes('://') ? raw : `https://${raw}`).hostname || null;
  } catch {
    return null;
  }
}

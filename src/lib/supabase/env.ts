/**
 * Supabase 접속 값 고르기.
 *
 * 1) 직접 넣은 값(NEXT_PUBLIC_APP_SUPABASE_URL 이 있으면) → 그 묶음만 쓴다.
 * 2) 없으면 Vercel–Supabase 연동이 넣은 값(NEXT_PUBLIC_SUPABASE_URL …)을 쓴다.
 *
 * 두 묶음을 섞지 않는다. 주소는 새 프로젝트인데 키는 옛 프로젝트 것이 되는 일을 막기 위해서다.
 * 연동 쪽 키 이름은 옛 키(anon·service_role)와 새 키(publishable·secret)를 모두 받는다.
 *
 * 브라우저에서도 쓰이므로 process.env 를 통째로 넘기지 않고 `process.env.NEXT_PUBLIC_…` 을 글자 그대로 쓴다.
 * Next 는 그렇게 쓴 곳만 빌드 때 값으로 바꾼다. 고르는 규칙은 resolvePublic·resolveSecret 에 따로 두어 시험한다.
 */

export type PublicVars = {
  appUrl?: string;
  appKey?: string;
  url?: string;
  anonKey?: string;
  publishableKey?: string;
};

export type SecretVars = {
  appUrl?: string;
  appSecret?: string;
  serviceRoleKey?: string;
  secretKey?: string;
};

function need(value: string | undefined, name: string): string {
  if (!value) throw new Error(`환경변수 ${name} 이(가) 없습니다`);
  return value;
}

export function resolvePublic(v: PublicVars): { url: string; key: string } {
  if (v.appUrl) return { url: v.appUrl, key: need(v.appKey, 'NEXT_PUBLIC_APP_SUPABASE_KEY') };
  return {
    url: need(v.url, 'NEXT_PUBLIC_SUPABASE_URL'),
    key: need(v.anonKey || v.publishableKey, 'NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  };
}

export function resolveSecret(v: SecretVars): string {
  if (v.appUrl) return need(v.appSecret, 'APP_SUPABASE_SECRET_KEY');
  return need(v.serviceRoleKey || v.secretKey, 'SUPABASE_SERVICE_ROLE_KEY');
}

/** 브라우저·서버 공용. 값은 빌드 때 박히므로 바꾸면 다시 배포해야 한다. */
export function supabasePublic() {
  return resolvePublic({
    appUrl: process.env.NEXT_PUBLIC_APP_SUPABASE_URL,
    appKey: process.env.NEXT_PUBLIC_APP_SUPABASE_KEY,
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

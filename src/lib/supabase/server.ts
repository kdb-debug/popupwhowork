import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { supabasePublic } from './env';

/** 로그인 세션(쿠키)용 클라이언트. 인증 확인에만 쓰고 데이터는 adminDb 로 읽는다. */
export async function authClient() {
  const cookieStore = await cookies();
  const { url, key } = supabasePublic();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // 서버 컴포넌트에서는 쿠키를 쓸 수 없다. proxy 가 세션을 갱신한다.
        }
      },
    },
  });
}

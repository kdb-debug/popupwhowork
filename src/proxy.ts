import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { loginRedirectFor } from '@/lib/login-gate';
import { supabasePublic } from '@/lib/supabase/env';

export const DEVICE_COOKIE = 'did';

/** 모든 요청: 로그인 세션 갱신 + 기기 ID 쿠키 발급. 로그아웃 상태로 보호된 화면에 오면 바로 로그인으로 보낸다. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const { url, key } = supabasePublic();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // 세션 갱신과 토큰 확인. 비대칭 서명키면 인증 서버를 다시 부르지 않고 검증한다.
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    const to = loginRedirectFor(request.nextUrl.pathname, request.nextUrl.searchParams);
    if (to) {
      // 화면을 그리기 전에 돌려보낸다. 위에서 바뀐 세션 쿠키(정리 포함)는 그대로 옮긴다.
      const redirect = NextResponse.redirect(new URL(to, request.url));
      response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
      return withDeviceCookie(request, redirect);
    }
  }
  return withDeviceCookie(request, response);
}

function withDeviceCookie(request: NextRequest, response: NextResponse) {
  if (!request.cookies.get(DEVICE_COOKIE)) {
    response.cookies.set(DEVICE_COOKIE, crypto.randomUUID(), {
      httpOnly: true,
      sameSite: 'lax',
      secure: request.nextUrl.protocol === 'https:',
      maxAge: 60 * 60 * 24 * 730,
      path: '/',
    });
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/hooks|api/cron|api/tablet|tablet|.*\\.(?:svg|png|jpg|webp|woff2)$).*)'],
};

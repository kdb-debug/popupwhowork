/**
 * 로그인해야 볼 수 있는 주소면 보낼 로그인 주소를, 아니면 null 을 돌려준다.
 * proxy 가 로그아웃 상태 요청을 화면을 그리기 전에 바로 돌려보낼 때 쓴다.
 * 보내는 곳은 페이지의 requireProfile / requireAdmin 과 같다.
 */
export function loginRedirectFor(pathname: string, searchParams: URLSearchParams): string | null {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return '/login?mode=admin';
  if (pathname === '/me' || pathname.startsWith('/me/')) return `/login?next=${encodeURIComponent(pathname)}`;
  // /punch?error=… 는 로그인 없이 안내 문구를 보여 준다
  if (pathname === '/punch' && !searchParams.has('error')) return `/login?next=${encodeURIComponent(pathname)}`;
  return null;
}

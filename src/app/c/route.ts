import { NextResponse, type NextRequest } from 'next/server';
import { adminDb } from '@/lib/supabase/admin';
import { deriveTabletSecret, verifyScanCode, signTicket, SCAN_TICKET_TTL_S } from '@/lib/qr-server';
import { SCAN_COOKIE } from '@/lib/scan';

/**
 * QR 스캔 진입점. 휴대폰 카메라가 이 주소를 연다.
 * 코드는 여기서 바로 검증하고(약 60초 유효), 통과하면 5분짜리 서명 티켓을 쿠키로 준다.
 * 로그인이 필요해도 스캔 시각 기준으로 처리할 수 있게 하기 위함.
 */
export async function GET(req: NextRequest) {
  const tabletId = req.nextUrl.searchParams.get('t') ?? '';
  const code = req.nextUrl.searchParams.get('c') ?? '';
  const now = Date.now();
  const db = adminDb();

  const fail = async (reason: string) => {
    await db.from('attendance_failed').insert({
      tablet_id: /^[0-9a-f-]{36}$/.test(tabletId) ? tabletId : null,
      reason,
      device_id: req.cookies.get('did')?.value ?? null,
      ip: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null,
      user_agent: req.headers.get('user-agent'),
    });
    const to = req.nextUrl.clone();
    to.pathname = '/punch';
    to.search = `?error=${reason}`;
    return NextResponse.redirect(to);
  };

  if (!/^[0-9a-f-]{36}$/.test(tabletId)) return fail('bad_qr');
  const { data: tablet } = await db.from('tablets').select('id, store_id, active, secret_version').eq('id', tabletId).maybeSingle();
  if (!tablet || !tablet.active) return fail('inactive_tablet');

  const v = verifyScanCode(deriveTabletSecret(tablet.id, tablet.secret_version), code, now);
  if (!v.ok) return fail(v.reason === 'bad_format' ? 'bad_qr' : 'expired');

  const to = req.nextUrl.clone();
  to.pathname = '/punch';
  to.search = '';
  const res = NextResponse.redirect(to);
  res.cookies.set(SCAN_COOKIE, signTicket({ tabletId: tablet.id, storeId: tablet.store_id, window: v.window, iat: now }), {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.nextUrl.protocol === 'https:',
    maxAge: SCAN_TICKET_TTL_S,
    path: '/',
  });
  return res;
}

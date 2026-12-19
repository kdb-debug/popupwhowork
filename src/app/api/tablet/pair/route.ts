import { timingSafeEqual } from 'node:crypto';
import { adminDb } from '@/lib/supabase/admin';
import { deriveTabletSecret, randomToken, sha256 } from '@/lib/qr-server';

/** 모든 매장 공통 등록 코드. 저장소가 공개라서 코드에 적지 않고 환경변수로만 둔다. */
function isPairingCode(code: string): boolean {
  const expected = (process.env.TABLET_PAIRING_CODE ?? '').trim();
  if (!expected) return false;
  const a = Buffer.from(sha256(code));
  const b = Buffer.from(sha256(expected));
  return timingSafeEqual(a, b);
}

/**
 * 태블릿 등록: 공통 등록 코드를 넣으면 매장 목록을 돌려주고,
 * 매장을 골라 다시 보내면(storeId) 그 매장 태블릿으로 등록한다.
 */
export async function POST(req: Request) {
  const { code, storeId } = (await req.json().catch(() => ({}))) as { code?: string; storeId?: string };
  if (!code || !/^\d{4,8}$/.test(code)) return Response.json({ error: '등록 코드를 입력하세요' }, { status: 400 });
  const db = adminDb();
  const now = new Date().toISOString();
  // 코드 대입 방지: 최근 10분간 실패가 20번을 넘으면 잠시 막는다
  const { count: recentFails } = await db
    .from('attendance_failed')
    .select('id', { count: 'exact', head: true })
    .eq('reason', 'pair_fail')
    .gte('created_at', new Date(Date.now() - 10 * 60_000).toISOString());
  if ((recentFails ?? 0) >= 20) return Response.json({ error: '시도가 너무 많습니다. 10분 뒤 다시 시도하세요' }, { status: 429 });

  if (!isPairingCode(code)) {
    await db.from('attendance_failed').insert({
      reason: 'pair_fail',
      ip: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null,
      user_agent: req.headers.get('user-agent'),
    });
    return Response.json({ error: '등록 코드가 맞지 않습니다' }, { status: 400 });
  }

  // 1단계: 매장 고르기
  if (!storeId) {
    const { data: stores } = await db.from('stores').select('id, name').eq('active', true).order('name');
    return Response.json({ stores: stores ?? [] });
  }

  // 2단계: 고른 매장으로 등록
  const { data: store } = await db.from('stores').select('id, name').eq('id', storeId).eq('active', true).maybeSingle();
  if (!store) return Response.json({ error: '매장을 찾을 수 없습니다' }, { status: 400 });

  const token = randomToken();
  const { data: tablet, error } = await db
    .from('tablets')
    .insert({ store_id: store.id, label: null, token_hash: sha256(token), last_seen_at: now })
    .select('id, secret_version')
    .single();
  if (error || !tablet) return Response.json({ error: '등록하지 못했습니다' }, { status: 500 });

  return Response.json({
    tabletId: tablet.id,
    token,
    secret: deriveTabletSecret(tablet.id, tablet.secret_version),
    storeName: store.name,
    serverTime: Date.now(),
  });
}

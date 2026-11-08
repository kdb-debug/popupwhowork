import { adminDb } from '@/lib/supabase/admin';
import { deriveTabletSecret, randomToken, sha256 } from '@/lib/qr-server';

/** 태블릿 페어링: 관리자 화면에서 받은 6자리 코드로 태블릿을 매장에 등록한다. */
export async function POST(req: Request) {
  const { code } = (await req.json().catch(() => ({}))) as { code?: string };
  if (!code || !/^\d{6}$/.test(code)) return Response.json({ error: '6자리 코드를 입력하세요' }, { status: 400 });
  const db = adminDb();
  const now = new Date().toISOString();
  // 코드 대입 방지: 최근 10분간 실패가 20번을 넘으면 잠시 막는다
  const { count: recentFails } = await db
    .from('attendance_failed')
    .select('id', { count: 'exact', head: true })
    .eq('reason', 'pair_fail')
    .gte('created_at', new Date(Date.now() - 10 * 60_000).toISOString());
  if ((recentFails ?? 0) >= 20) return Response.json({ error: '시도가 너무 많습니다. 10분 뒤 다시 시도하세요' }, { status: 429 });

  // 한 번만 쓰이도록 used_at 이 비어 있을 때만 갱신
  const { data: pc } = await db
    .from('tablet_pairing_codes')
    .update({ used_at: now })
    .eq('code_hash', sha256(code))
    .is('used_at', null)
    .gt('expires_at', now)
    .select('store_id, label')
    .maybeSingle();
  if (!pc) {
    await db.from('attendance_failed').insert({
      reason: 'pair_fail',
      ip: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null,
      user_agent: req.headers.get('user-agent'),
    });
    return Response.json({ error: '코드가 맞지 않거나 만료됐습니다' }, { status: 400 });
  }

  const token = randomToken();
  const { data: tablet, error } = await db
    .from('tablets')
    .insert({ store_id: pc.store_id, label: pc.label, token_hash: sha256(token), last_seen_at: now })
    .select('id, secret_version, stores(name)')
    .single();
  if (error || !tablet) return Response.json({ error: '등록하지 못했습니다' }, { status: 500 });

  return Response.json({
    tabletId: tablet.id,
    token,
    secret: deriveTabletSecret(tablet.id, tablet.secret_version),
    storeName: (tablet.stores as unknown as { name: string }).name,
    serverTime: Date.now(),
  });
}

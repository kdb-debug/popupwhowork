import { adminDb } from '@/lib/supabase/admin';
import { deriveTabletSecret, sha256 } from '@/lib/qr-server';

/** 태블릿 상태 보고 (1분마다). 서버 시각을 돌려줘 태블릿 시계 오차를 보정한다. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { tabletId?: string; token?: string; clientTime?: number };
  if (!body.tabletId || !body.token) return Response.json({ error: 'bad request' }, { status: 400 });
  const db = adminDb();
  const { data: t } = await db
    .from('tablets')
    .select('id, token_hash, active, secret_version, stores(name)')
    .eq('id', body.tabletId)
    .maybeSingle();
  if (!t || t.token_hash !== sha256(body.token)) return Response.json({ error: 'unknown tablet', revoked: true }, { status: 401 });
  if (!t.active) return Response.json({ error: '사용이 중지된 태블릿입니다', revoked: true }, { status: 403 });
  const serverTime = Date.now();
  await db
    .from('tablets')
    .update({
      last_seen_at: new Date(serverTime).toISOString(),
      clock_skew_ms: typeof body.clientTime === 'number' ? Math.round(body.clientTime - serverTime) : null,
    })
    .eq('id', t.id);
  return Response.json({
    serverTime,
    storeName: (t.stores as unknown as { name: string }).name,
    // 비밀키 버전이 바뀌었으면(관리자가 재발급) 새 키를 내려준다
    secret: deriveTabletSecret(t.id, t.secret_version),
  });
}

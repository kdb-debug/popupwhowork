import { timingSafeEqual } from 'node:crypto';
import { adminDb } from '@/lib/supabase/admin';
import { loadRecords } from '@/lib/data';
import { sendSms, once } from '@/lib/sms';
import { addDays, kstDate, kstTime } from '@/lib/time';

const TABLET_OFFLINE_MS = 10 * 60_000;

function authorized(req: Request) {
  const got = Buffer.from(req.headers.get('authorization') ?? '');
  const want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ''}`);
  return !!process.env.CRON_SECRET && got.length === want.length && timingSafeEqual(got, want);
}

/** pg_cron 이 5분마다 호출: 미퇴근 문자(직원), 태블릿 꺼짐 문자(점장) */
export async function POST(req: Request) {
  if (!authorized(req)) return new Response('unauthorized', { status: 401 });
  const now = new Date();
  const today = kstDate(now);
  const db = adminDb();
  let missingOut = 0;
  let tabletOff = 0;

  // 1) 미퇴근: 예정 퇴근 30분이 지났는데 퇴근 기록이 없는 직원
  const { records, profiles, stores } = await loadRecords({ from: addDays(today, -1), to: addDays(today, 1), scope: null, now });
  for (const r of records) {
    if (!r.statuses.includes('missing_out') || !r.session?.in) continue;
    const p = profiles.find((x) => x.id === r.user_id);
    if (!p?.active) continue;
    if (!(await once(`missing_out:${r.user_id}:${r.session.in.id}`))) continue;
    const store = stores.find((s) => s.id === r.store_id)?.name ?? '';
    await sendSms(
      p.phone,
      `[근태] ${p.name}님, ${store} ${kstTime(new Date(r.session.in.occurred_at))} 출근 후 퇴근 기록이 없습니다. 퇴근했다면 앱에서 수정 요청을 해주세요. ${process.env.APP_URL ?? ''}/me/request`,
      'missing_out',
    );
    missingOut++;
  }

  // 2) 태블릿 꺼짐: 근무 시간(스케줄 시작 30분 전 ~ 종료) 중인 매장만
  const { data: tablets } = await db.from('tablets').select('id, store_id, label, last_seen_at').eq('active', true);
  const { data: active } = await db
    .from('schedules')
    .select('store_id, start_at, end_at')
    .lte('start_at', new Date(now.getTime() + 30 * 60_000).toISOString())
    .gte('end_at', now.toISOString());
  const openStores = new Set((active ?? []).map((s) => s.store_id));
  for (const t of tablets ?? []) {
    const off = !t.last_seen_at || now.getTime() - new Date(t.last_seen_at).getTime() > TABLET_OFFLINE_MS;
    if (!off || !openStores.has(t.store_id)) continue;
    // 같은 태블릿은 3시간에 한 번만
    if (!(await once(`tablet_off:${t.id}:${today}:${Math.floor(Number(kstTime(now).slice(0, 2)) / 3)}`))) continue;
    const storeName = stores.find((s) => s.id === t.store_id)?.name ?? '';
    const { data: managers } = await db.from('profiles').select('phone').eq('role', 'manager').eq('store_id', t.store_id).eq('active', true);
    for (const m of managers ?? []) {
      await sendSms(m.phone, `[근태] ${storeName} 출퇴근 태블릿(${t.label ?? '태블릿'})이 10분 넘게 연결되지 않습니다. 화면이 켜져 있는지 확인해 주세요.`, 'tablet_offline');
    }
    tabletOff++;
  }

  return Response.json({ ok: true, missingOut, tabletOff });
}

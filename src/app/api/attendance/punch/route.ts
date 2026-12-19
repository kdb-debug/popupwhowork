import { cookies } from 'next/headers';
import { after } from 'next/server';
import { z } from 'zod';
import { apiProfile } from '@/lib/auth';
import { adminDb } from '@/lib/supabase/admin';
import { readTicket } from '@/lib/qr-server';
import { SCAN_COOKIE } from '@/lib/scan';
import { decidePunchType } from '@/lib/punch';
import { judgeGeo, GEO_LABEL } from '@/lib/geo';
import { readDevice, touchDevice, alertManagers } from '@/lib/device';
import { kstDate, kstTime } from '@/lib/time';

const Body = z.object({
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  accuracy: z.number().min(0).max(100000).optional(),
});

/** 출퇴근 확정. 스캔 티켓(쿠키)의 매장·QR 창으로 기록한다. */
export async function POST(req: Request) {
  const profile = await apiProfile();
  if (!profile) return Response.json({ error: '다시 로그인해 주세요.' }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  const pos = parsed.data;
  // 위치 없이는 기록하지 않는다 (대리 출근 방지)
  if (pos.lat == null || pos.lng == null) {
    return Response.json({ error: '위치를 확인해야 출퇴근할 수 있습니다. 휴대폰 위치를 켜고 다시 시도해 주세요.' }, { status: 400 });
  }

  const jar = await cookies();
  const now = new Date();
  const ticket = readTicket(jar.get(SCAN_COOKIE)?.value, now.getTime());
  if (!ticket) return Response.json({ error: 'QR 을 다시 찍어 주세요. (스캔 후 5분이 지났습니다)' }, { status: 400 });

  const db = adminDb();
  const today = kstDate(now);
  const { deviceId, ua, ip } = await readDevice();
  // 읽기만 하는 조회는 한 번에 보낸다 (서버 왕복 줄이기)
  const [{ data: tablet }, { data: store }, type, { data: others }, { data: sc }] = await Promise.all([
    db.from('tablets').select('id, active').eq('id', ticket.tabletId).maybeSingle(),
    db.from('stores').select('id, name, lat, lng, radius_m').eq('id', ticket.storeId).single(),
    decidePunchType(profile.id, now),
    // 오늘 다른 직원이 같은 기기로 찍었는지
    deviceId
      ? db.from('attendance_events').select('user_id').eq('device_id', deviceId).neq('user_id', profile.id).gte('occurred_at', `${today}T00:00:00+09:00`).limit(1)
      : Promise.resolve({ data: [] as { user_id: string }[] }),
    // 스케줄 대비 (출근일 때만 판정에 쓴다)
    db.from('schedules').select('store_id').eq('user_id', profile.id).eq('work_date', today).maybeSingle(),
  ]);
  if (!tablet?.active || !store) return Response.json({ error: '사용이 중지된 태블릿입니다.' }, { status: 400 });

  const geo = judgeGeo({ lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy }, store);
  const flags: string[] = [];

  // 기기 확인: 새 기기 / 오늘 다른 직원이 같은 기기로 찍었는지
  if (deviceId) {
    const { isNew } = await touchDevice(profile.id, deviceId, ua);
    if (isNew) flags.push('new_device');
    if (others && others.length > 0) flags.push('shared_device');
  }

  // 스케줄 대비: 출근일 때만 확인
  if (type === 'in') {
    if (!sc) flags.push('no_schedule');
    else if (sc.store_id !== store.id) flags.push('other_store');
  }

  const { error } = await db.from('attendance_events').insert({
    user_id: profile.id,
    store_id: store.id,
    tablet_id: tablet.id,
    type,
    source: 'qr',
    occurred_at: now.toISOString(),
    lat: pos.lat ?? null,
    lng: pos.lng ?? null,
    accuracy_m: pos.accuracy ?? null,
    distance_m: geo.distance,
    geo_status: geo.status,
    device_id: deviceId,
    ip,
    user_agent: ua,
    qr_window: ticket.window,
    flags,
  });
  if (error) {
    if (error.code === '23505') return Response.json({ error: '이미 처리됐습니다. 잠시 후 내 기록에서 확인하세요.' }, { status: 409 });
    console.error(error);
    return Response.json({ error: '저장하지 못했습니다. 다시 시도해 주세요.' }, { status: 500 });
  }
  jar.delete(SCAN_COOKIE);

  // 점장 알림 (직원·종류별 하루 한 번). 문자 발송은 기다리지 않고 응답 뒤에 처리한다.
  const who = `${profile.name}님 ${store.name} ${type === 'in' ? '출근' : '퇴근'} ${kstTime(now)}`;
  after(async () => {
    try {
      if (geo.status === 'outside') await alertManagers(store.id, `geo:${profile.id}`, `[근태] 위치 불일치: ${who} (매장에서 ${geo.distance}m)`);
      if (flags.includes('shared_device')) await alertManagers(store.id, `shared:${profile.id}`, `[근태] 한 기기 여러 명: ${who}`);
      else if (flags.includes('new_device')) await alertManagers(store.id, `newdev:${profile.id}`, `[근태] 새 기기 사용: ${who}`);
    } catch (e) {
      console.error('[punch] 점장 알림 실패', e);
    }
  });

  return Response.json({
    type,
    time: kstTime(now),
    storeName: store.name,
    geo: geo.status,
    geoLabel: GEO_LABEL[geo.status],
    distance: geo.distance,
    flags,
  });
}

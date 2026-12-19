import Link from 'next/link';
import { requireAdmin, storeScope } from '@/lib/auth';
import { loadProfiles, loadStores } from '@/lib/data';
import { adminDb } from '@/lib/supabase/admin';
import { addDays, kstDate, kstTime, mondayOf } from '@/lib/time';
import ScheduleGrid from './schedule-grid';

export default async function SchedulesPage({ searchParams }: PageProps<'/admin/schedules'>) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const week = typeof sp.week === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? mondayOf(sp.week) : mondayOf(kstDate(new Date()));
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  // 서로 상관없는 조회는 한 번에 보낸다
  const [stores, allStores, allPeople, { data: sched }] = await Promise.all([
    loadStores(storeScope(me)),
    loadStores(null),
    loadProfiles(null),
    adminDb().from('schedules').select('*').gte('work_date', week).lt('work_date', addDays(week, 7)),
  ]);
  const store = stores.find((s) => s.id === sp.store) ?? stores.find((s) => s.id === me.store_id) ?? stores[0];
  if (!store) return <p>매장이 없습니다. 먼저 매장을 등록하세요.</p>;

  const staff = allPeople.filter((p) => p.store_id === store.id && p.role !== 'hq');
  // 다른 매장 소속이지만 이 매장에 배정된 사람도 표시
  const otherIds = [...new Set((sched ?? []).filter((s) => s.store_id === store.id && !staff.some((p) => p.id === s.user_id)).map((s) => s.user_id))];
  const others = allPeople.filter((p) => otherIds.includes(p.id));
  const people = [...staff, ...others];

  const cells: Record<string, { start: string; end: string; storeId: string }> = {};
  for (const s of sched ?? []) {
    cells[`${s.user_id}:${s.work_date}`] = { start: kstTime(new Date(s.start_at)), end: kstTime(new Date(s.end_at)), storeId: s.store_id };
  }
  const storeNames = Object.fromEntries(allStores.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">근무 스케줄</h1>
        <div className="flex items-center gap-1">
          <Link href={`/admin/schedules?store=${store.id}&week=${addDays(week, -7)}`} className="btn-secondary btn-sm">‹ 이전 주</Link>
          <span className="px-2 text-sm font-semibold">{week} ~ {addDays(week, 6)}</span>
          <Link href={`/admin/schedules?store=${store.id}&week=${addDays(week, 7)}`} className="btn-secondary btn-sm">다음 주 ›</Link>
        </div>
      </div>
      {stores.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {stores.map((s) => (
            <Link key={s.id} href={`/admin/schedules?store=${s.id}&week=${week}`} className={s.id === store.id ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}>{s.name}</Link>
          ))}
        </div>
      )}
      <ScheduleGrid
        storeId={store.id}
        week={week}
        days={days}
        people={people.map((p) => ({ id: p.id, name: p.name, role: p.role, home: p.store_id === store.id }))}
        initial={cells}
        storeNames={storeNames}
      />
    </div>
  );
}

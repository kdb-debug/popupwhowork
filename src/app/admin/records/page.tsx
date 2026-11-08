import Link from 'next/link';
import { requireAdmin, storeScope, canManageStore } from '@/lib/auth';
import { loadRecords, loadStores } from '@/lib/data';
import { kstDate, kstTime, weekdayLabel, minutesToHm, addDays, mondayOf } from '@/lib/time';
import { isIssue } from '@/lib/judge';
import { StatusBadges, GeoBadge, FlagBadges } from '@/components/badges';
import { LocationMap } from '@/components/location-map';
import { EventActions, AddEventForm } from './record-actions';
import { GEO_LABEL } from '@/lib/geo';

const SOURCE_LABEL = { qr: 'QR', correction: '수정 요청', admin: '관리자 입력' } as const;

export default async function RecordsPage({ searchParams }: PageProps<'/admin/records'>) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '');
  const today = kstDate(new Date());
  const from = /^\d{4}-\d{2}-\d{2}$/.test(str('from')) ? str('from') : mondayOf(today);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(str('to')) ? str('to') : today;
  const scope = storeScope(me);
  const allowedStores = await loadStores(scope);
  const storeFilter = allowedStores.find((s) => s.id === str('store'))?.id ?? null;
  const userFilter = str('user') || null;
  const issuesOnly = str('issues') === '1';

  const { records, profiles, stores, events } = await loadRecords({
    from,
    to: addDays(to, 1),
    scope: storeFilter ? [storeFilter] : scope,
    userIds: userFilter ? [userFilter] : undefined,
  });
  let rows = records;
  if (issuesOnly) rows = rows.filter((r) => r.statuses.some(isIssue) || (r.session?.in && r.session.in.geo_status !== 'ok' && r.session.in.source === 'qr'));
  rows = rows.filter((r) => !r.statuses.includes('scheduled'));
  const name = (id: string) => profiles.find((p) => p.id === id)?.name ?? '-';
  const storeOf = (id: string) => stores.find((s) => s.id === id);
  const qs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams({ from, to, ...(storeFilter ? { store: storeFilter } : {}), ...(userFilter ? { user: userFilter } : {}), ...(issuesOnly ? { issues: '1' } : {}) });
    for (const [k, v] of Object.entries(patch)) v === null ? p.delete(k) : p.set(k, v);
    return `/admin/records?${p}`;
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">출퇴근 기록</h1>
      <form className="card flex flex-wrap items-end gap-3" action="/admin/records">
        <div>
          <label className="label" htmlFor="from">시작</label>
          <input id="from" name="from" type="date" defaultValue={from} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="to">끝</label>
          <input id="to" name="to" type="date" defaultValue={to} className="input" />
        </div>
        {allowedStores.length > 1 && (
          <div>
            <label className="label" htmlFor="store">매장</label>
            <select id="store" name="store" defaultValue={storeFilter ?? ''} className="input">
              <option value="">전체</option>
              {allowedStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="label" htmlFor="user">직원</label>
          <select id="user" name="user" defaultValue={userFilter ?? ''} className="input">
            <option value="">전체</option>
            {profiles.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-1 pb-2.5 text-sm">
          <input type="checkbox" name="issues" value="1" defaultChecked={issuesOnly} /> 이상만
        </label>
        <button className="btn-primary">조회</button>
        <Link href={qs({ from: addDays(mondayOf(today), -7), to: addDays(mondayOf(today), -1) })} className="btn-secondary btn-sm">지난주</Link>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>날짜</th><th>이름</th><th>근무 매장</th><th>예정</th><th>출근</th><th>퇴근</th><th>근무</th><th>상태</th><th>출근 위치</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={10} className="py-8 text-center text-muted">기록이 없습니다.</td></tr>
            )}
            {rows.map((r, i) => {
              const dayEvents = events.filter((e) => e.user_id === r.user_id && (e.id === r.session?.in?.id || e.id === r.session?.out?.id || (kstDate(new Date(e.occurred_at)) === r.date && e.voided_at)));
              const inEv = dayEvents.find((e) => e.id === r.session?.in?.id);
              const st = storeOf(r.store_id);
              const editable = canManageStore(me, r.store_id) || (r.schedule && canManageStore(me, r.schedule.store_id));
              return (
                <tr key={i}>
                  <td className="whitespace-nowrap">{r.date.slice(5)} ({weekdayLabel(r.date)})</td>
                  <td className="whitespace-nowrap font-semibold">{name(r.user_id)}</td>
                  <td className="whitespace-nowrap">{st?.name}</td>
                  <td className="whitespace-nowrap text-muted">{r.schedule ? `${kstTime(new Date(r.schedule.start_at))}~${kstTime(new Date(r.schedule.end_at))}` : '-'}</td>
                  <td>{r.session?.in ? kstTime(new Date(r.session.in.occurred_at)) : '-'}</td>
                  <td>{r.session?.out ? kstTime(new Date(r.session.out.occurred_at)) : '-'}</td>
                  <td>{r.workedMin ? minutesToHm(r.workedMin) : '-'}</td>
                  <td><StatusBadges statuses={r.statuses} /></td>
                  <td className="space-y-1">
                    {inEv && inEv.source === 'qr' && <GeoBadge status={inEv.geo_status} distance={inEv.distance_m} />}
                    {inEv && inEv.source !== 'qr' && <span className="badge-muted">{SOURCE_LABEL[inEv.source]}</span>}
                    {inEv && <FlagBadges flags={inEv.flags.filter((f) => f === 'new_device' || f === 'shared_device')} />}
                  </td>
                  <td>
                    <details className="min-w-0">
                      <summary className="cursor-pointer text-xs text-muted underline">상세</summary>
                      <div className="mt-2 w-80 space-y-3 sm:w-96">
                        {dayEvents.map((e) => {
                          const es = storeOf(e.store_id);
                          return (
                            <div key={e.id} className={`rounded-lg border border-line p-2 text-xs ${e.voided_at ? 'opacity-50' : ''}`}>
                              <div className="flex flex-wrap items-center gap-1">
                                <b>{e.type === 'in' ? '출근' : '퇴근'} {kstTime(new Date(e.occurred_at))}</b>
                                <span className="badge-muted">{SOURCE_LABEL[e.source]}</span>
                                <span>{es?.name}</span>
                                {e.voided_at && <span className="badge-bad">무효: {e.void_reason}</span>}
                              </div>
                              {e.source === 'qr' && (
                                <p className="mt-1 text-muted">
                                  위치 {GEO_LABEL[e.geo_status]}
                                  {e.distance_m != null && ` · 매장에서 ${e.distance_m}m`}
                                  {e.accuracy_m != null && ` · 오차 ${Math.round(e.accuracy_m)}m`}
                                  {e.device_id && ` · 기기 ${e.device_id.slice(0, 8)}`}
                                </p>
                              )}
                              <FlagBadges flags={e.flags} />
                              {e.lat != null && e.lng != null && es && (
                                <div className="mt-2">
                                  <LocationMap store={es} point={{ lat: e.lat, lng: e.lng, accuracy: e.accuracy_m }} />
                                </div>
                              )}
                              {editable && !e.voided_at && <EventActions eventId={e.id} />}
                            </div>
                          );
                        })}
                        {editable && <AddEventForm userId={r.user_id} storeId={r.schedule?.store_id ?? r.store_id} date={r.date} />}
                      </div>
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">근무시간은 휴게시간(4시간 이상 30분, 8시간 이상 60분)을 뺀 값입니다.</p>
    </div>
  );
}

import Link from 'next/link';
import { requireAdmin, storeScope } from '@/lib/auth';
import { loadRecords, loadStores } from '@/lib/data';
import { adminDb } from '@/lib/supabase/admin';
import { kstDate, kstTime, weekdayLabel } from '@/lib/time';
import { isIssue, type DayRecord } from '@/lib/judge';
import { StatusBadges, GeoBadge, FlagBadges } from '@/components/badges';
import { addDays } from '@/lib/time';

const TABLET_OFFLINE_MS = 10 * 60_000;

export default async function AdminToday() {
  const me = await requireAdmin();
  const scope = storeScope(me);
  const today = kstDate(new Date());
  const [{ records, profiles, events }, stores] = await Promise.all([
    loadRecords({ from: today, to: addDays(today, 1), scope }),
    loadStores(scope),
  ]);
  const db = adminDb();
  const storeIds = stores.map((s) => s.id);
  const [{ data: tablets }, { count: pending }, { count: failed }] = await Promise.all([
    db.from('tablets').select('id, store_id, label, last_seen_at, active').in('store_id', storeIds).eq('active', true),
    db.from('correction_requests').select('id', { count: 'exact', head: true }).in('store_id', storeIds).eq('status', 'pending'),
    db.from('attendance_failed').select('id', { count: 'exact', head: true }).neq('reason', 'pair_fail').gte('created_at', `${today}T00:00:00+09:00`),
  ]);

  const name = (id: string) => profiles.find((p) => p.id === id)?.name ?? '-';
  const count = (rs: DayRecord[], st: string) => rs.filter((r) => r.statuses.includes(st as never)).length;
  const todayEvents = events.filter((e) => kstDate(new Date(e.occurred_at)) === today && !e.voided_at);
  const suspicious = todayEvents.filter((e) => (e.source === 'qr' && e.geo_status !== 'ok') || e.flags.some((f) => f === 'new_device' || f === 'shared_device'));
  const issues = records.filter((r) => r.statuses.some(isIssue));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-xl font-bold">
          오늘 {today} ({weekdayLabel(today)})
        </h1>
        <div className="flex gap-2 text-sm">
          <Link href="/admin/requests" className={pending ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}>
            수정 요청 대기 {pending ?? 0}
          </Link>
          {me.role === 'hq' && <span className="badge-muted self-center">오늘 실패한 스캔 {failed ?? 0}</span>}
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stores.map((s) => {
          const rs = records.filter((r) => (r.schedule?.store_id ?? r.store_id) === s.id || r.store_id === s.id);
          const ts = (tablets ?? []).filter((t) => t.store_id === s.id);
          return (
            <div key={s.id} className="card" data-testid={`store-${s.name}`}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-bold">{s.name}</h2>
                <span className="flex gap-1">
                  {ts.length === 0 && <span className="badge-bad">태블릿 없음</span>}
                  {ts.map((t) => {
                    const off = !t.last_seen_at || Date.now() - new Date(t.last_seen_at).getTime() > TABLET_OFFLINE_MS;
                    return (
                      <span key={t.id} className={off ? 'badge-bad' : 'badge-ok'} title={t.last_seen_at ? `마지막 연결 ${kstTime(new Date(t.last_seen_at))}` : ''}>
                        {t.label ?? '태블릿'} {off ? '꺼짐' : '정상'}
                      </span>
                    );
                  })}
                </span>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center">
                {[
                  ['근무 중', count(rs, 'working') + count(rs, 'missing_out')],
                  ['예정', count(rs, 'scheduled')],
                  ['미출근', count(rs, 'not_in_yet')],
                  ['지각', count(rs, 'late')],
                  ['미퇴근', count(rs, 'missing_out')],
                  ['결근', count(rs, 'absent')],
                ].map(([label, n]) => (
                  <div key={label as string} className="rounded-lg bg-sand-soft py-2">
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className={`text-xl font-bold ${n && ['미출근', '지각', '미퇴근', '결근'].includes(label as string) ? 'text-red' : ''}`}>{n}</dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })}
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">확인 필요한 출퇴근 (위치·기기)</h2>
        {suspicious.length === 0 ? (
          <p className="text-sm text-muted">오늘은 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr><th>시각</th><th>이름</th><th>매장</th><th>구분</th><th>위치</th><th>기기</th></tr>
              </thead>
              <tbody>
                {suspicious.map((e) => (
                  <tr key={e.id}>
                    <td>{kstTime(new Date(e.occurred_at))}</td>
                    <td>
                      <Link className="underline" href={`/admin/records?user=${e.user_id}&from=${today}&to=${today}`}>{name(e.user_id)}</Link>
                    </td>
                    <td>{stores.find((s) => s.id === e.store_id)?.name}</td>
                    <td>{e.type === 'in' ? '출근' : '퇴근'}</td>
                    <td><GeoBadge status={e.geo_status} distance={e.distance_m} /></td>
                    <td><FlagBadges flags={e.flags.filter((f) => f === 'new_device' || f === 'shared_device')} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">근태 이상</h2>
        {issues.length === 0 ? (
          <p className="text-sm text-muted">지금까지 이상 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr><th>이름</th><th>예정</th><th>출근</th><th>퇴근</th><th>상태</th></tr>
              </thead>
              <tbody>
                {issues.map((r, i) => (
                  <tr key={i}>
                    <td>{name(r.user_id)}</td>
                    <td>{r.schedule ? `${kstTime(new Date(r.schedule.start_at))}~${kstTime(new Date(r.schedule.end_at))}` : '-'}</td>
                    <td>{r.session?.in ? kstTime(new Date(r.session.in.occurred_at)) : '-'}</td>
                    <td>{r.session?.out ? kstTime(new Date(r.session.out.occurred_at)) : '-'}</td>
                    <td><StatusBadges statuses={r.statuses} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

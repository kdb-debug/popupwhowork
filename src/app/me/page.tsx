import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { loadRecords } from '@/lib/data';
import { adminDb } from '@/lib/supabase/admin';
import { AppHeader } from '@/components/header';
import { StatusBadges } from '@/components/badges';
import { kstDate, kstTime, monthRange, minutesToHm, weekdayLabel, addDays } from '@/lib/time';

export default async function MePage({ searchParams }: PageProps<'/me'>) {
  const profile = await requireProfile('/me');
  const sp = await searchParams;
  const today = kstDate(new Date());
  const ym = typeof sp.m === 'string' && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const { from, to } = monthRange(ym);
  const [{ records, stores }, { data: requests }] = await Promise.all([
    loadRecords({ from, to, scope: null, userIds: [profile.id] }),
    adminDb()
      .from('correction_requests')
      .select('id, work_date, type, requested_at, reason, status, reject_reason')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? '';
  const todayRec = records.find((r) => r.date === today);
  const worked = records.reduce((a, r) => a + r.workedMin, 0);
  const prevM = addDays(`${ym}-01`, -1).slice(0, 7);
  const nextM = addDays(`${ym}-01`, 32).slice(0, 7);
  const isAdmin = profile.role !== 'staff';

  return (
    <>
      <AppHeader name={profile.name} links={isAdmin ? [{ href: '/admin', label: '관리자 화면' }] : []} />
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 py-5">
        <section className="card">
          <p className="text-sm text-muted">오늘 {today} ({weekdayLabel(today)})</p>
          {todayRec ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {todayRec.schedule && (
                <span className="text-sm">
                  예정 {storeName(todayRec.schedule.store_id)} {kstTime(new Date(todayRec.schedule.start_at))}~{kstTime(new Date(todayRec.schedule.end_at))}
                </span>
              )}
              <StatusBadges statuses={todayRec.statuses} />
            </div>
          ) : (
            <p className="mt-2 text-sm">오늘은 근무 일정이 없습니다.</p>
          )}
          {todayRec?.session?.in && (
            <p className="mt-2 text-lg font-semibold">
              출근 {kstTime(new Date(todayRec.session.in.occurred_at))}
              {todayRec.session.out && ` · 퇴근 ${kstTime(new Date(todayRec.session.out.occurred_at))}`}
            </p>
          )}
          <p className="mt-3 text-xs text-muted">출퇴근은 매장 태블릿의 QR 을 휴대폰 카메라로 찍으면 됩니다.</p>
        </section>

        <section className="card">
          <div className="mb-3 flex items-center justify-between">
            <Link href={`/me?m=${prevM}`} className="btn-secondary btn-sm">‹</Link>
            <h2 className="font-semibold">
              {ym} · 근무 {minutesToHm(worked)}
            </h2>
            <Link href={`/me?m=${nextM}`} className="btn-secondary btn-sm">›</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>날짜</th>
                  <th>매장</th>
                  <th>출근</th>
                  <th>퇴근</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {records.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-muted">기록이 없습니다.</td>
                  </tr>
                )}
                {records.map((r, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap">
                      {r.date.slice(5)} ({weekdayLabel(r.date)})
                    </td>
                    <td className="whitespace-nowrap">{storeName(r.store_id)}</td>
                    <td>{r.session?.in ? kstTime(new Date(r.session.in.occurred_at)) : '-'}</td>
                    <td>{r.session?.out ? kstTime(new Date(r.session.out.occurred_at)) : '-'}</td>
                    <td>
                      <StatusBadges statuses={r.statuses} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">기록 수정 요청</h2>
            <Link href="/me/request" className="btn-primary btn-sm">요청하기</Link>
          </div>
          <p className="mb-3 text-xs text-muted">퇴근을 안 찍었거나 기록이 빠졌을 때 요청하면 점장님이 확인 후 반영합니다.</p>
          <ul className="space-y-2 text-sm">
            {(requests ?? []).length === 0 && <li className="text-muted">요청 내역이 없습니다.</li>}
            {(requests ?? []).map((q) => (
              <li key={q.id} className="flex flex-wrap items-center gap-2 border-b border-line pb-2">
                <span>
                  {q.work_date} {q.type === 'in' ? '출근' : '퇴근'} {kstTime(new Date(q.requested_at))}
                </span>
                <span className={q.status === 'approved' ? 'badge-ok' : q.status === 'rejected' ? 'badge-bad' : 'badge-warn'}>
                  {q.status === 'approved' ? '승인' : q.status === 'rejected' ? '반려' : '대기'}
                </span>
                {q.reject_reason && <span className="text-xs text-muted">사유: {q.reject_reason}</span>}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}

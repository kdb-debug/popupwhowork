import { requireAdmin, storeScope } from '@/lib/auth';
import { loadStores } from '@/lib/data';
import { adminDb } from '@/lib/supabase/admin';
import { kstTime } from '@/lib/time';
import ReviewButtons from './review-buttons';

export default async function RequestsPage() {
  const me = await requireAdmin();
  const stores = await loadStores(storeScope(me));
  const ids = stores.map((s) => s.id);
  const { data } = await adminDb()
    .from('correction_requests')
    .select('*, requester:profiles!correction_requests_user_id_fkey(name), reviewer:profiles!correction_requests_reviewer_id_fkey(name)')
    .in('store_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])
    .order('created_at', { ascending: false })
    .limit(100);
  const rows = data ?? [];
  const pending = rows.filter((r) => r.status === 'pending');
  const done = rows.filter((r) => r.status !== 'pending');
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? '';
  const nm = (x: unknown) => (x as { name?: string } | null)?.name ?? '-';

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold">수정 요청</h1>
      <section className="card">
        <h2 className="mb-3 font-semibold">대기 {pending.length}건</h2>
        {pending.length === 0 && <p className="text-sm text-muted">처리할 요청이 없습니다.</p>}
        <ul className="space-y-3">
          {pending.map((r) => (
            <li key={r.id} className="rounded-lg border border-line p-3" data-testid="pending-request">
              <div className="flex flex-wrap items-center gap-2">
                <b>{nm(r.requester)}</b>
                <span>{storeName(r.store_id)}</span>
                <span className="badge-warn">{r.work_date} {r.type === 'in' ? '출근' : '퇴근'} {kstTime(new Date(r.requested_at))}</span>
              </div>
              <p className="mt-1 text-sm">사유: {r.reason}</p>
              <ReviewButtons id={r.id} />
            </li>
          ))}
        </ul>
      </section>
      <section className="card overflow-x-auto">
        <h2 className="mb-3 font-semibold">처리 내역</h2>
        <table className="table">
          <thead>
            <tr><th>이름</th><th>매장</th><th>요청</th><th>사유</th><th>결과</th><th>처리자</th></tr>
          </thead>
          <tbody>
            {done.map((r) => (
              <tr key={r.id}>
                <td>{nm(r.requester)}</td>
                <td>{storeName(r.store_id)}</td>
                <td className="whitespace-nowrap">{r.work_date} {r.type === 'in' ? '출근' : '퇴근'} {kstTime(new Date(r.requested_at))}</td>
                <td>{r.reason}</td>
                <td>
                  <span className={r.status === 'approved' ? 'badge-ok' : 'badge-bad'}>{r.status === 'approved' ? '승인' : '반려'}</span>
                  {r.reject_reason && <span className="ml-1 text-xs text-muted">{r.reject_reason}</span>}
                </td>
                <td>{nm(r.reviewer)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

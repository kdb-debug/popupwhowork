import { requireAdmin, storeScope } from '@/lib/auth';
import { loadProfiles, loadStores } from '@/lib/data';
import { adminDb } from '@/lib/supabase/admin';
import { formatPhone } from '@/lib/phone';
import { kstDate } from '@/lib/time';
import { AddStaffForm, StaffRowActions } from './staff-forms';

const ROLE = { hq: '본사', manager: '점장', staff: '직원' } as const;

export default async function StaffPage({ searchParams }: PageProps<'/admin/staff'>) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const showLeft = sp.left === '1';
  const scope = storeScope(me);
  const stores = await loadStores(scope);
  let people = await loadProfiles(scope, showLeft);
  if (me.role === 'hq') {
    const hq = (await loadProfiles(null, showLeft)).filter((p) => p.role === 'hq');
    people = [...hq, ...people.filter((p) => p.role !== 'hq')];
  }
  if (showLeft) people = people.filter((p) => !p.active);
  const ids = people.map((p) => p.id);
  const { data: devices } = await adminDb().from('devices').select('user_id, ua_summary, last_seen_at').in('user_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  const storeName = (id: string | null) => stores.find((s) => s.id === id)?.name ?? '-';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">직원</h1>
        <a href={showLeft ? '/admin/staff' : '/admin/staff?left=1'} className="btn-secondary btn-sm">{showLeft ? '재직자 보기' : '퇴사자 보기'}</a>
      </div>
      {!showLeft && <AddStaffForm stores={stores.map((s) => ({ id: s.id, name: s.name }))} isHq={me.role === 'hq'} defaultStore={me.store_id} />}
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr><th>이름</th><th>휴대폰</th><th>권한</th><th>소속</th><th>기기</th><th></th></tr>
          </thead>
          <tbody>
            {people.map((p) => {
              const ds = (devices ?? []).filter((d) => d.user_id === p.id);
              const editable = me.role === 'hq' || (p.role === 'staff' && p.store_id === me.store_id);
              return (
                <tr key={p.id}>
                  <td className="font-semibold">{p.name}</td>
                  <td className="whitespace-nowrap">{formatPhone(p.phone)}</td>
                  <td>{ROLE[p.role]}</td>
                  <td>{storeName(p.store_id)}</td>
                  <td className="text-xs">
                    {ds.length === 0 ? <span className="text-muted">없음</span> : ds.map((d, i) => (
                      <div key={i}>{d.ua_summary} · {kstDate(new Date(d.last_seen_at))}</div>
                    ))}
                    {ds.length > 1 && <span className="badge-warn mt-1">기기 {ds.length}대</span>}
                  </td>
                  <td>{editable && p.active && p.id !== me.id && <StaffRowActions id={p.id} name={p.name} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

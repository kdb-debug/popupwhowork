import { requireAdmin, storeScope } from '@/lib/auth';
import { loadStores } from '@/lib/data';
import { adminDb } from '@/lib/supabase/admin';
import { kstDate, kstTime } from '@/lib/time';
import { StoreForm, PairingButton, TabletActions } from './store-forms';

export default async function StoresPage() {
  const me = await requireAdmin();
  const stores = await loadStores(storeScope(me));
  const { data: tablets } = await adminDb()
    .from('tablets')
    .select('id, store_id, label, active, paired_at, last_seen_at, clock_skew_ms')
    .in('store_id', stores.map((s) => s.id).concat('00000000-0000-0000-0000-000000000000'))
    .order('paired_at');

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold">{me.role === 'hq' ? '매장·태블릿' : '태블릿'}</h1>
      <div className="card text-sm">
        <p className="font-semibold">태블릿 설치 방법</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-muted">
          <li>태블릿 Chrome 에서 <b>이 사이트 주소/tablet</b> 을 엽니다.</li>
          <li>아래 &lsquo;등록 코드 만들기&rsquo;로 받은 6자리 코드를 입력합니다. (10분 유효)</li>
          <li>Chrome 메뉴 → &lsquo;홈 화면에 추가&rsquo;로 전체화면으로 띄우고, 설정에서 &lsquo;앱 고정&rsquo;과 &lsquo;충전 중 화면 켜짐 유지&rsquo;를 켭니다.</li>
        </ol>
      </div>
      {stores.map((s) => (
        <section key={s.id} className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{s.name}</h2>
            <PairingButton storeId={s.id} />
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr><th>태블릿</th><th>상태</th><th>마지막 연결</th><th>시계 오차</th><th></th></tr>
              </thead>
              <tbody>
                {(tablets ?? []).filter((t) => t.store_id === s.id).map((t) => {
                  const off = !t.last_seen_at || Date.now() - new Date(t.last_seen_at).getTime() > 10 * 60_000;
                  return (
                    <tr key={t.id}>
                      <td>{t.label ?? '태블릿'} <span className="text-xs text-muted">{t.id.slice(0, 8)}</span></td>
                      <td>{!t.active ? <span className="badge-muted">중지</span> : off ? <span className="badge-bad">꺼짐</span> : <span className="badge-ok">정상</span>}</td>
                      <td className="whitespace-nowrap">{t.last_seen_at ? `${kstDate(new Date(t.last_seen_at)).slice(5)} ${kstTime(new Date(t.last_seen_at))}` : '-'}</td>
                      <td>{t.clock_skew_ms != null ? `${Math.round(t.clock_skew_ms / 1000)}초` : '-'}</td>
                      <td><TabletActions id={t.id} active={t.active} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {me.role === 'hq' && <StoreForm store={s} />}
        </section>
      ))}
      {me.role === 'hq' && (
        <section className="card">
          <h2 className="mb-3 font-bold">매장 추가</h2>
          <StoreForm store={null} />
        </section>
      )}
    </div>
  );
}

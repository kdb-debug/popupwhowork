import { requireAdmin, storeScope } from '@/lib/auth';
import { loadStores } from '@/lib/data';
import { kstDate, addDays } from '@/lib/time';

export default async function ExportPage() {
  const me = await requireAdmin();
  const stores = await loadStores(storeScope(me));
  const thisMonth = kstDate(new Date()).slice(0, 7);
  const lastMonth = addDays(`${thisMonth}-01`, -1).slice(0, 7);
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-xl font-bold">월별 엑셀</h1>
      <form action="/api/admin/export" method="get" className="card space-y-4">
        <div>
          <label className="label" htmlFor="month">월</label>
          <input id="month" name="month" type="month" defaultValue={lastMonth} max={thisMonth} className="input" required />
        </div>
        {stores.length > 1 && (
          <div>
            <label className="label" htmlFor="store">매장</label>
            <select id="store" name="store" className="input" defaultValue="">
              <option value="">전체 매장</option>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        )}
        <button className="btn-primary w-full">엑셀 다운로드</button>
      </form>
      <div className="card text-sm text-muted">
        <p className="font-semibold text-brown">들어가는 내용</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>직원별 요약: 근무일수, 총 근무·연장·야간 시간, 지각·조퇴·결근·미퇴근 횟수</li>
          <li>매장별 요약: 실제 근무한 매장 기준 시간</li>
          <li>일자별 상세: 예정·출근·퇴근·휴게·상태·출근 위치</li>
        </ul>
        <p className="mt-2">휴게·연장·야간 산정 기준은 노무 전문가 검토가 필요합니다.</p>
      </div>
    </div>
  );
}

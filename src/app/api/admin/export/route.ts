import { apiProfile, storeScope, audit } from '@/lib/auth';
import { loadRecords } from '@/lib/data';
import { buildMonthlyWorkbook } from '@/lib/export';
import { monthRange } from '@/lib/time';

export async function GET(req: Request) {
  const me = await apiProfile(['hq', 'manager']);
  if (!me) return new Response('권한이 없습니다', { status: 403 });
  const url = new URL(req.url);
  const month = url.searchParams.get('month') ?? '';
  if (!/^\d{4}-\d{2}$/.test(month)) return new Response('월을 확인하세요', { status: 400 });
  const scope = storeScope(me);
  const store = url.searchParams.get('store') || null;
  if (store && scope && !scope.includes(store)) return new Response('권한이 없습니다', { status: 403 });

  const { from, to } = monthRange(month);
  const { records, profiles, stores } = await loadRecords({ from, to, scope: store ? [store] : scope });
  const visibleStores = store ? stores.filter((s) => s.id === store) : scope ? stores.filter((s) => scope.includes(s.id)) : stores;
  const buf = await buildMonthlyWorkbook(month, profiles, visibleStores, records);
  await audit(me.id, 'export.monthly', { table: 'attendance_events', id: month }, null, { store });

  const label = store ? (stores.find((s) => s.id === store)?.name ?? '') : '전체';
  const filename = encodeURIComponent(`근태_${month}_${label}.xlsx`);
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
      'Cache-Control': 'no-store',
    },
  });
}

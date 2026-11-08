'use client';
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveSchedules, copyLastWeek } from '../actions';
import { weekdayLabel } from '@/lib/time';

type Cell = { start: string; end: string; storeId: string };

/** '10-19', '10:00-19:00', '1000-1900' 같은 입력을 시각 쌍으로 */
function parseRange(v: string): { start: string; end: string } | null | 'invalid' {
  const t = v.trim();
  if (!t) return null;
  const m = t.match(/^(\d{1,2})(?::?(\d{2}))?\s*[-~]\s*(\d{1,2})(?::?(\d{2}))?$/);
  if (!m) return 'invalid';
  const hh = (h: string) => Number(h);
  const [sh, sm, eh, em] = [hh(m[1]), Number(m[2] ?? 0), hh(m[3]), Number(m[4] ?? 0)];
  if (sh > 23 || eh > 24 || sm > 59 || em > 59) return 'invalid';
  const f = (h: number, mi: number) => `${String(h % 24).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
  return { start: f(sh, sm), end: f(eh, em) };
}

export default function ScheduleGrid(props: {
  storeId: string;
  week: string;
  days: string[];
  people: { id: string; name: string; role: string; home: boolean }[];
  initial: Record<string, Cell>;
  storeNames: Record<string, string>;
}) {
  const { storeId, days, people, initial, storeNames } = props;
  const router = useRouter();
  const toText = (c?: Cell) => (c ? `${c.start}-${c.end}` : '');
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(initial).filter(([, c]) => c.storeId === storeId).map(([k, c]) => [k, toText(c)])),
  );
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const changed = useMemo(() => {
    const out: string[] = [];
    for (const p of people)
      for (const d of days) {
        const k = `${p.id}:${d}`;
        const orig = initial[k]?.storeId === storeId ? toText(initial[k]) : '';
        if ((values[k] ?? '') !== orig) out.push(k);
      }
    return out;
  }, [values, initial, people, days, storeId]);

  const invalid = changed.filter((k) => parseRange(values[k] ?? '') === 'invalid');

  function save() {
    const cells = changed.map((k) => {
      const [userId, date] = k.split(':');
      const r = parseRange(values[k] ?? '');
      return { userId, date, start: r && r !== 'invalid' ? r.start : null, end: r && r !== 'invalid' ? r.end : null };
    });
    start(async () => {
      const r = await saveSchedules(storeId, cells);
      setMsg(r.error ?? '저장했습니다');
      if (!r.error) router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th className="sticky left-0 bg-sand-soft">이름</th>
              {days.map((d) => (
                <th key={d} className={weekdayLabel(d) === '일' ? 'text-red' : ''}>
                  {d.slice(5)} ({weekdayLabel(d)})
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <td className="sticky left-0 bg-white font-semibold whitespace-nowrap">
                  {p.name}
                  {p.role === 'manager' && <span className="ml-1 text-xs text-muted">점장</span>}
                  {!p.home && <span className="ml-1 text-xs text-muted">(타매장 소속)</span>}
                </td>
                {days.map((d) => {
                  const k = `${p.id}:${d}`;
                  const elsewhere = initial[k] && initial[k].storeId !== storeId ? initial[k] : null;
                  if (elsewhere) {
                    return (
                      <td key={d} className="text-xs text-muted">
                        {storeNames[elsewhere.storeId]}
                        <br />
                        {elsewhere.start}-{elsewhere.end}
                      </td>
                    );
                  }
                  const bad = parseRange(values[k] ?? '') === 'invalid';
                  return (
                    <td key={d} className="p-1">
                      <input
                        className={`input w-28 px-2 py-1.5 text-center ${bad ? 'border-red' : changed.includes(k) ? 'border-brown bg-yellow/20' : ''}`}
                        value={values[k] ?? ''}
                        placeholder="-"
                        aria-label={`${p.name} ${d}`}
                        onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">입력 예: 10-19, 10:30-19:00, 18-02(야간, 다음 날 02시 종료). 칸을 비우면 휴무입니다.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={save} disabled={pending || changed.length === 0 || invalid.length > 0}>
          저장 {changed.length > 0 && `(${changed.length}칸)`}
        </button>
        <button
          className="btn-secondary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await copyLastWeek(storeId, props.week);
              setMsg(r.error ?? `지난주에서 ${r.data}칸 복사했습니다`);
              router.refresh();
            })
          }
        >
          지난주 복사
        </button>
        {invalid.length > 0 && <span className="text-sm text-red">형식이 틀린 칸이 있습니다</span>}
        {msg && <span className="text-sm">{msg}</span>}
      </div>
    </div>
  );
}

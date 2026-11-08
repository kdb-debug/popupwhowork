'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function RequestForm({ today, stores, defaultStore }: { today: string; stores: { id: string; name: string }[]; defaultStore: string }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [type, setType] = useState<'in' | 'out'>('out');
  const [time, setTime] = useState('');
  const [storeId, setStoreId] = useState(defaultStore || stores[0]?.id || '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch('/api/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, type, time, storeId, reason }),
    });
    const body = await res.json();
    setBusy(false);
    if (!res.ok) return setError(body.error ?? '요청하지 못했습니다.');
    router.push('/me');
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card space-y-4">
      <div>
        <label className="label" htmlFor="date">근무 날짜</label>
        <input id="date" type="date" className="input" value={date} max={today} onChange={(e) => setDate(e.target.value)} required />
      </div>
      <div>
        <span className="label">항목</span>
        <div className="grid grid-cols-2 gap-2">
          {(['in', 'out'] as const).map((t) => (
            <button type="button" key={t} onClick={() => setType(t)} className={type === t ? 'btn-primary' : 'btn-secondary'}>
              {t === 'in' ? '출근' : '퇴근'}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="label" htmlFor="time">실제 시각</label>
        <input id="time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} required />
        <p className="mt-1 text-xs text-muted">자정을 넘겨 퇴근했다면 근무 시작 날짜를 고르고 실제 시각을 넣으세요.</p>
      </div>
      <div>
        <label className="label" htmlFor="store">매장</label>
        <select id="store" className="input" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="reason">사유</label>
        <textarea id="reason" className="input min-h-20" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 퇴근 때 QR 찍는 걸 잊었습니다" required maxLength={300} />
      </div>
      {error && <p className="text-sm text-red">{error}</p>}
      <button className="btn-primary w-full py-3" disabled={busy}>요청 보내기</button>
    </form>
  );
}

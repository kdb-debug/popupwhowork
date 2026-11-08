'use client';
import { useState, useTransition } from 'react';
import { voidEvent, addEvent } from '../actions';

export function EventActions({ eventId }: { eventId: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="mt-2 flex items-center gap-2">
      <button
        className="btn-secondary btn-sm"
        disabled={pending}
        onClick={() => {
          const reason = prompt('무효 처리 사유를 입력하세요 (기록은 지워지지 않고 무효로 표시됩니다)');
          if (!reason) return;
          start(async () => {
            const r = await voidEvent(eventId, reason);
            setMsg(r.error ?? null);
          });
        }}
      >
        무효 처리
      </button>
      {msg && <span className="text-red">{msg}</span>}
    </div>
  );
}

export function AddEventForm({ userId, storeId, date }: { userId: string; storeId: string; date: string }) {
  const [pending, start] = useTransition();
  const [type, setType] = useState<'in' | 'out'>('out');
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="space-y-2 rounded-lg bg-sand-soft p-2 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addEvent({ userId, storeId, type, date, time, reason });
          setMsg(r.error ?? '추가했습니다');
          if (!r.error) { setTime(''); setReason(''); }
        });
      }}
    >
      <p className="font-semibold">기록 직접 추가</p>
      <div className="flex gap-1">
        <select className="input py-1.5" value={type} onChange={(e) => setType(e.target.value as 'in' | 'out')} aria-label="구분">
          <option value="in">출근</option>
          <option value="out">퇴근</option>
        </select>
        <input className="input py-1.5" type="time" value={time} onChange={(e) => setTime(e.target.value)} required aria-label="시각" />
      </div>
      <input className="input py-1.5" placeholder="사유 (필수)" value={reason} onChange={(e) => setReason(e.target.value)} required />
      <button className="btn-primary btn-sm" disabled={pending}>추가</button>
      {msg && <span className="ml-2">{msg}</span>}
    </form>
  );
}

'use client';
import { useState, useTransition } from 'react';
import { reviewRequest } from '../actions';

export default function ReviewButtons({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="mt-2 flex items-center gap-2">
      <button className="btn-primary btn-sm" disabled={pending} onClick={() => start(async () => setMsg((await reviewRequest(id, true)).error ?? null))}>
        승인
      </button>
      <button
        className="btn-secondary btn-sm"
        disabled={pending}
        onClick={() => {
          const reason = prompt('반려 사유를 입력하세요');
          if (!reason) return;
          start(async () => setMsg((await reviewRequest(id, false, reason)).error ?? null));
        }}
      >
        반려
      </button>
      {msg && <span className="text-sm text-red">{msg}</span>}
    </div>
  );
}

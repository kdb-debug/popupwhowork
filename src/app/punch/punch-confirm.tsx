'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

type Pos = { lat: number; lng: number; accuracy: number } | null;
type Result = { type: 'in' | 'out'; time: string; storeName: string; geo: string; geoLabel: string; distance: number | null };

export default function PunchConfirm({ name, storeName, type }: { name: string; storeName: string; type: 'in' | 'out' }) {
  const [pos, setPos] = useState<Pos | undefined>(undefined); // undefined = 확인 중, null = 못 받음
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!navigator.geolocation) {
      const id = setTimeout(() => setPos(null), 0);
      return () => clearTimeout(id);
    }
    navigator.geolocation.getCurrentPosition(
      (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => setPos(null),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  }, []);

  async function submit() {
    setBusy(true);
    setError(null);
    const res = await fetch('/api/attendance/punch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pos ?? {}),
    });
    const body = await res.json();
    setBusy(false);
    if (!res.ok) return setError(body.error ?? '처리하지 못했습니다.');
    setResult(body);
  }

  const label = type === 'in' ? '출근' : '퇴근';

  if (result) {
    const ok = result.geo === 'ok';
    return (
      <div className="space-y-6 text-center" data-testid="punch-result">
        <div className={`mx-auto flex h-20 w-20 items-center justify-center rounded-full text-3xl ${ok ? 'bg-green/50' : 'bg-yellow'}`}>✓</div>
        <div>
          <p className="text-2xl font-bold">
            {result.type === 'in' ? '출근' : '퇴근'} {result.time}
          </p>
          <p className="mt-1 text-muted">{result.storeName}</p>
        </div>
        {!ok && (
          <p className="rounded-lg bg-yellow/40 p-3 text-sm">
            위치: {result.geoLabel}
            {result.distance != null ? ` (매장에서 ${result.distance}m)` : ''}
            <br />
            기록은 됐고, 관리자 화면에 표시됩니다.
          </p>
        )}
        <Link href="/me" className="btn-secondary w-full">
          내 기록 보기
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted">{name}님</p>
        <p className="mt-1 text-3xl font-bold">
          {storeName} <span className={type === 'in' ? 'text-green-dark' : 'text-brown'}>{label}</span>
        </p>
      </div>
      <p className="text-sm text-muted">
        {pos === undefined ? '현재 위치를 확인하는 중…' : pos ? `위치 확인됨 (오차 약 ${Math.round(pos.accuracy)}m)` : '위치를 확인하지 못했습니다. 기록은 되지만 관리자 화면에 "위치 없음"으로 표시됩니다.'}
      </p>
      {error && <p className="text-sm text-red">{error}</p>}
      <button className="btn-primary w-full py-4 text-lg" onClick={submit} disabled={busy || pos === undefined}>
        {busy ? '처리 중…' : `${label} 확인`}
      </button>
    </div>
  );
}

'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LOW_ACCURACY_M } from '@/lib/geo';

type Pos = { lat: number; lng: number; accuracy: number };
type Result = { type: 'in' | 'out'; time: string; storeName: string; geo: string; geoLabel: string; distance: number | null };
/** checking: 확인 중 · denied: 위치 권한 거부 · unavailable: 위치를 못 잡음(꺼짐·시간 초과·미지원) */
type Geo = { state: 'checking' } | { state: 'ok'; pos: Pos } | { state: 'denied' } | { state: 'unavailable' };

const PERMISSION_DENIED = 1;

/** 현재 위치를 구한다. 실내에서 GPS 가 늦으면 와이파이·기지국 위치로 한 번 더 시도한다. */
function locate(done: (g: Geo) => void) {
  if (!navigator.geolocation) {
    setTimeout(() => done({ state: 'unavailable' }), 0);
    return;
  }
  const ok = (p: GeolocationPosition) =>
    done({ state: 'ok', pos: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy } });
  navigator.geolocation.getCurrentPosition(
    ok,
    (e) => {
      if (e.code === PERMISSION_DENIED) return done({ state: 'denied' });
      navigator.geolocation.getCurrentPosition(
        ok,
        (e2) => done({ state: e2.code === PERMISSION_DENIED ? 'denied' : 'unavailable' }),
        { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
      );
    },
    { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
  );
}

export default function PunchConfirm({ name, storeName, type }: { name: string; storeName: string; type: 'in' | 'out' }) {
  const [geo, setGeo] = useState<Geo>({ state: 'checking' });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => locate(setGeo), []);

  function retry() {
    setGeo({ state: 'checking' });
    locate(setGeo);
  }

  async function submit() {
    if (geo.state !== 'ok') return;
    setBusy(true);
    setError(null);
    const res = await fetch('/api/attendance/punch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(geo.pos),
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
      <GeoStatus geo={geo} onRetry={retry} />
      {error && <p className="text-sm text-red">{error}</p>}
      <button className="btn-primary w-full py-4 text-lg" onClick={submit} disabled={busy || geo.state !== 'ok'}>
        {busy ? '처리 중…' : `${label} 확인`}
      </button>
    </div>
  );
}

function GeoStatus({ geo, onRetry }: { geo: Geo; onRetry: () => void }) {
  if (geo.state === 'checking') return <p className="text-sm text-muted">현재 위치를 확인하는 중…</p>;
  if (geo.state === 'ok') {
    return (
      <p className="text-sm text-muted">
        위치 확인됨 (오차 약 {Math.round(geo.pos.accuracy)}m)
        {geo.pos.accuracy > LOW_ACCURACY_M && (
          <>
            <br />
            위치가 대략적입니다. 위치 권한에서 &lsquo;정확한 위치&rsquo;를 허용하면 더 정확합니다.
          </>
        )}
      </p>
    );
  }
  return (
    <div className="space-y-3 rounded-lg bg-yellow/40 p-4 text-sm" data-testid="geo-required">
      {geo.state === 'denied' ? (
        <>
          <p className="font-semibold">위치 권한이 꺼져 있어 출퇴근할 수 없습니다.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>안드로이드(Chrome): 주소창 왼쪽 아이콘 → 권한 → 위치 → 허용</li>
            <li>아이폰: 설정 → 개인정보 보호 및 보안 → 위치 서비스 → Safari 웹 사이트 → &lsquo;앱을 사용하는 동안&rsquo;</li>
          </ul>
        </>
      ) : (
        <p className="font-semibold">위치를 확인하지 못해 출퇴근할 수 없습니다. 휴대폰의 위치(GPS)를 켜 주세요.</p>
      )}
      <button type="button" className="btn-secondary w-full" onClick={onRetry}>
        위치 다시 확인
      </button>
      <p className="text-xs text-muted">계속 안 되면 &lsquo;내 기록 → 기록 수정 요청&rsquo;으로 남겨 주세요.</p>
    </div>
  );
}

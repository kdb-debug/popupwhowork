'use client';
import { useState, useTransition } from 'react';
import { saveStore, createPairingCode, setTabletActive, rotateTabletSecret } from '../actions';

type Store = { id: string; name: string; address: string | null; lat: number; lng: number; radius_m: number; late_grace_min: number };

export function StoreForm({ store }: { store: Store | null }) {
  const [f, setF] = useState({
    name: store?.name ?? '',
    address: store?.address ?? '',
    lat: store?.lat?.toString() ?? '',
    lng: store?.lng?.toString() ?? '',
    radius_m: store?.radius_m?.toString() ?? '150',
    late_grace_min: store?.late_grace_min?.toString() ?? '5',
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const id = store?.id ?? 'new';
  return (
    <form
      className="grid gap-3 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveStore(store?.id ?? null, {
            name: f.name,
            address: f.address || null,
            lat: Number(f.lat),
            lng: Number(f.lng),
            radius_m: Number(f.radius_m),
            late_grace_min: Number(f.late_grace_min),
          });
          setMsg(r.error ?? '저장했습니다');
        });
      }}
    >
      <div><label className="label" htmlFor={`n-${id}`}>매장명</label><input id={`n-${id}`} className="input" value={f.name} onChange={set('name')} required /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor={`a-${id}`}>주소</label><input id={`a-${id}`} className="input" value={f.address} onChange={set('address')} /></div>
      <div><label className="label" htmlFor={`la-${id}`}>위도</label><input id={`la-${id}`} className="input" inputMode="decimal" value={f.lat} onChange={set('lat')} required placeholder="37.4979" /></div>
      <div><label className="label" htmlFor={`ln-${id}`}>경도</label><input id={`ln-${id}`} className="input" inputMode="decimal" value={f.lng} onChange={set('lng')} required placeholder="127.0276" /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className="label" htmlFor={`r-${id}`}>반경(m)</label><input id={`r-${id}`} className="input" inputMode="numeric" value={f.radius_m} onChange={set('radius_m')} required /></div>
        <div><label className="label" htmlFor={`g-${id}`}>지각 유예(분)</label><input id={`g-${id}`} className="input" inputMode="numeric" value={f.late_grace_min} onChange={set('late_grace_min')} required /></div>
      </div>
      <div className="flex items-center gap-2 sm:col-span-3">
        <button className="btn-secondary" disabled={pending}>{store ? '매장 정보 저장' : '매장 추가'}</button>
        <span className="text-xs text-muted">좌표는 카카오맵에서 매장을 우클릭 → &lsquo;이 위치 공유&rsquo;로 확인할 수 있습니다.</span>
        {msg && <span className="text-sm">{msg}</span>}
      </div>
    </form>
  );
}

export function PairingButton({ storeId }: { storeId: string }) {
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-2">
      {code && (
        <span className="rounded-lg bg-yellow px-3 py-1.5 font-mono text-xl font-bold tracking-widest" data-testid="pairing-code">
          {code.code}
        </span>
      )}
      {code && <span className="text-xs text-muted">{code.expiresAt}까지</span>}
      <button
        className="btn-primary btn-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const label = prompt('태블릿 이름 (예: 카운터)', '카운터') ?? '';
            const r = await createPairingCode(storeId, label);
            if (r.error) setErr(r.error);
            else setCode(r.data as { code: string; expiresAt: string });
          })
        }
      >
        등록 코드 만들기
      </button>
      {err && <span className="text-xs text-red">{err}</span>}
    </div>
  );
}

export function TabletActions({ id, active }: { id: string; active: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap gap-1">
      <button className="btn-secondary btn-sm" disabled={pending} onClick={() => start(async () => setMsg((await setTabletActive(id, !active)).error ?? null))}>
        {active ? '사용 중지' : '다시 사용'}
      </button>
      {active && (
        <button
          className="btn-secondary btn-sm"
          disabled={pending}
          onClick={() => confirm('QR 키를 새로 만들까요? 지금 화면의 QR 은 바로 무효가 되고, 태블릿은 1분 안에 새 QR 로 바뀝니다.') && start(async () => setMsg((await rotateTabletSecret(id)).error ?? '재발급했습니다'))}
        >
          QR 키 재발급
        </button>
      )}
      {msg && <span className="text-xs">{msg}</span>}
    </div>
  );
}

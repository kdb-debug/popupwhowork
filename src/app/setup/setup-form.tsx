'use client';
import { useState } from 'react';

export default function SetupForm() {
  const [f, setF] = useState({ secret: '', name: '', phone: '', storeName: '', lat: '', lng: '' });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const store = f.storeName.trim() ? { name: f.storeName.trim(), lat: Number(f.lat), lng: Number(f.lng) } : null;
    const res = await fetch('/api/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: f.secret, name: f.name, phone: f.phone, store }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(body.error ?? '설정하지 못했습니다.');
    setDone(true);
  }

  if (done) {
    return (
      <div className="card space-y-4" data-testid="setup-done">
        <p className="font-semibold">{f.name}님 본사 계정을 만들었습니다.</p>
        <p className="text-sm text-muted">이제 {f.phone} 번호로 로그인하세요. 매장·점장·직원은 관리자 화면에서 등록합니다.</p>
        <a href="/login" className="btn-primary w-full">로그인하러 가기</a>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="card space-y-4">
      <div>
        <label className="label" htmlFor="secret">설정 비밀번호</label>
        <input id="secret" type="password" className="input" value={f.secret} onChange={set('secret')} required autoComplete="off" />
        <p className="mt-1 text-xs text-muted">Vercel 환경변수 SETUP_SECRET 에 넣은 값입니다.</p>
      </div>
      <div>
        <label className="label" htmlFor="name">이름</label>
        <input id="name" className="input" value={f.name} onChange={set('name')} required />
      </div>
      <div>
        <label className="label" htmlFor="phone">휴대폰</label>
        <input id="phone" className="input" inputMode="tel" placeholder="010-0000-0000" value={f.phone} onChange={set('phone')} required />
      </div>
      <fieldset className="space-y-2 rounded-lg border border-line p-3">
        <legend className="px-1 text-xs font-semibold text-muted">첫 매장 (선택, 나중에 추가해도 됩니다)</legend>
        <input className="input" placeholder="매장명 (예: 강남점)" value={f.storeName} onChange={set('storeName')} aria-label="매장명" />
        {f.storeName.trim() && (
          <div className="grid grid-cols-2 gap-2">
            <input className="input" inputMode="decimal" placeholder="위도 37.4979" value={f.lat} onChange={set('lat')} required aria-label="위도" />
            <input className="input" inputMode="decimal" placeholder="경도 127.0276" value={f.lng} onChange={set('lng')} required aria-label="경도" />
          </div>
        )}
      </fieldset>
      {error && <p className="text-sm text-red">{error}</p>}
      <button className="btn-primary w-full py-3" disabled={busy}>본사 계정 만들기</button>
    </form>
  );
}

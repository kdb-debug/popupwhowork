'use client';
import { useState, useSyncExternalStore } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { browserClient } from '@/lib/supabase/client';
import { normalizePhone } from '@/lib/phone';

// 이 휴대폰(브라우저)에만 저장한다. 서버로는 보내지 않는다.
const SAVED_PHONE_KEY = 'savedPhone';

function readSavedPhone(): string {
  try {
    return localStorage.getItem(SAVED_PHONE_KEY) ?? '';
  } catch {
    return '';
  }
}

function subscribeNothing() {
  return () => {};
}

function writeSavedPhone(value: string | null) {
  try {
    if (value) localStorage.setItem(SAVED_PHONE_KEY, value);
    else localStorage.removeItem(SAVED_PHONE_KEY);
  } catch {
    /* 저장소를 쓸 수 없는 브라우저(사생활 보호 모드 등)는 무시 */
  }
}

export default function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next');
  const adminMode = params.get('mode') === 'admin';
  // 입력하기 전에는 이 휴대폰에 저장된 번호를 보여준다(서버 렌더 때는 빈 값).
  const savedPhone = useSyncExternalStore(subscribeNothing, readSavedPhone, () => '');
  const [typedPhone, setPhone] = useState<string | null>(null);
  const phone = typedPhone ?? savedPhone;
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remember, setRemember] = useState(true);

  const stored = normalizePhone(phone);

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    if (!stored) return setError('휴대폰 번호를 확인해 주세요.');
    setBusy(true);
    setError(null);
    const { error } = await browserClient().auth.signInWithOtp({
      phone: `+${stored}`,
      options: { shouldCreateUser: false },
    });
    setBusy(false);
    if (error) {
      if (/signups not allowed|not found|Signups/i.test(error.message)) setError('등록되지 않은 번호입니다. 점장님께 등록을 요청하세요.');
      else if (/seconds|rate/i.test(error.message)) setError('잠시 후 다시 시도해 주세요. (1분에 한 번 보낼 수 있어요)');
      else setError('인증번호를 보내지 못했습니다. 잠시 후 다시 시도해 주세요.');
      return;
    }
    setStep('code');
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await browserClient().auth.verifyOtp({ phone: `+${stored}`, token: code.trim(), type: 'sms' });
    if (error) {
      setBusy(false);
      return setError('인증번호가 맞지 않거나 만료됐습니다.');
    }
    const res = await fetch('/api/auth/after-login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: adminMode ? 'admin' : 'staff' }),
    });
    const body = await res.json();
    if (!res.ok) {
      await browserClient().auth.signOut();
      setBusy(false);
      return setError(body.error ?? '로그인할 수 없습니다.');
    }
    writeSavedPhone(remember ? phone.trim() : null);
    router.replace(next && next.startsWith('/') ? next : body.home);
    router.refresh();
  }

  return step === 'phone' ? (
    <form onSubmit={requestCode} className="space-y-3">
      <label className="label" htmlFor="phone">휴대폰 번호</label>
      <input
        id="phone"
        className="input text-lg"
        inputMode="tel"
        autoComplete="tel"
        placeholder="010-0000-0000"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
      />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        이 휴대폰에 번호 저장하기
      </label>
      {error && <p className="text-sm text-red">{error}</p>}
      <button className="btn-primary w-full py-3" disabled={busy || !phone}>
        {busy ? '보내는 중…' : '인증번호 받기'}
      </button>
    </form>
  ) : (
    <form onSubmit={verify} className="space-y-3">
      <p className="text-sm">{phone} 으로 보낸 6자리 인증번호를 입력하세요.</p>
      <input
        className="input text-center text-2xl tracking-[0.4em]"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        autoFocus
        aria-label="인증번호"
      />
      {error && <p className="text-sm text-red">{error}</p>}
      <button className="btn-primary w-full py-3" disabled={busy || code.length !== 6}>
        {busy ? '확인 중…' : '로그인'}
      </button>
      <button type="button" className="btn-secondary w-full" onClick={() => { setStep('phone'); setCode(''); setError(null); }}>
        번호 다시 입력
      </button>
    </form>
  );
}

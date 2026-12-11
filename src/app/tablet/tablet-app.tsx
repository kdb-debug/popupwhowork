'use client';
import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { buildScanUrl, secondsLeft, formatLeft, QR_PERIOD_S } from '@/lib/qr';

interface Config {
  tabletId: string;
  token: string;
  secret: string;
  storeName: string;
}
const KEY = 'attendance-tablet';

function loadConfig(): Config | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Config) : null;
  } catch {
    return null;
  }
}
function saveConfig(c: Config | null) {
  try {
    if (c) localStorage.setItem(KEY, JSON.stringify(c));
    else localStorage.removeItem(KEY);
  } catch {}
}

export default function TabletApp() {
  // 이 컴포넌트는 브라우저에서만 렌더링된다 (tablet-client.tsx 의 ssr:false)
  const [config, setConfig] = useState<Config | null>(() => loadConfig());
  return config ? (
    <QrDisplay config={config} onRevoked={() => { saveConfig(null); setConfig(null); }} onUpdate={(c) => { saveConfig(c); setConfig(c); }} />
  ) : (
    <PairForm onPaired={(c) => { saveConfig(c); setConfig(c); }} />
  );
}

function PairForm({ onPaired }: { onPaired: (c: Config) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch('/api/tablet/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
    const body = await res.json();
    setBusy(false);
    if (!res.ok) return setError(body.error ?? '등록하지 못했습니다');
    onPaired({ tabletId: body.tabletId, token: body.token, secret: body.secret, storeName: body.storeName });
  }
  return (
    <main className="flex flex-1 items-center justify-center bg-brown p-6">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-6">
        <h1 className="mb-1 text-xl font-bold">태블릿 등록</h1>
        <p className="mb-5 text-sm text-muted">관리자 화면 → 매장·태블릿에서 받은 6자리 코드를 입력하세요.</p>
        <input
          className="input mb-3 text-center text-3xl tracking-[0.4em]"
          inputMode="numeric"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          aria-label="등록 코드"
          autoFocus
        />
        {error && <p className="mb-3 text-sm text-red">{error}</p>}
        <button className="btn-primary w-full py-3" disabled={busy || code.length !== 6}>
          등록
        </button>
      </form>
    </main>
  );
}

function QrDisplay({ config, onRevoked, onUpdate }: { config: Config; onRevoked: () => void; onUpdate: (c: Config) => void }) {
  const [offset, setOffset] = useState(0); // 서버시각 - 태블릿시각
  const [now, setNow] = useState(() => Date.now());
  const [online, setOnline] = useState(true);
  const origin = window.location.origin;

  // 1초마다 화면 갱신 (QR 은 3분 경계에서 바뀐다)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // 1분마다 상태 보고 + 시계 보정
  const beat = useCallback(async () => {
    try {
      const sent = Date.now();
      const res = await fetch('/api/tablet/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabletId: config.tabletId, token: config.token, clientTime: sent }),
      });
      const body = await res.json();
      if (body.revoked) return onRevoked();
      if (!res.ok) throw new Error();
      const rtt = Date.now() - sent;
      setOffset(body.serverTime + rtt / 2 - Date.now());
      setOnline(true);
      if (body.secret !== config.secret || body.storeName !== config.storeName) {
        onUpdate({ ...config, secret: body.secret, storeName: body.storeName });
      }
    } catch {
      setOnline(false); // 인터넷이 끊겨도 QR 은 계속 바뀐다
    }
  }, [config, onRevoked, onUpdate]);

  useEffect(() => {
    const first = setTimeout(beat, 0);
    const id = setInterval(beat, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [beat]);

  // 화면 꺼짐 방지
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        lock = await navigator.wakeLock?.request('screen');
      } catch {}
    };
    request();
    const onVis = () => document.visibilityState === 'visible' && request();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock?.release().catch(() => {});
    };
  }, []);

  // 6시간마다 새로고침 (메모리 누수·멈춤 예방)
  useEffect(() => {
    const id = setTimeout(() => window.location.reload(), 6 * 3600_000);
    return () => clearTimeout(id);
  }, []);

  const serverNow = now + offset;
  const url = origin ? buildScanUrl(origin, config.tabletId, config.secret, serverNow) : '';
  const left = secondsLeft(serverNow);
  const clock = new Date(serverNow).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-brown p-6 text-white select-none">
      <div className="text-center">
        <p className="text-sand text-lg font-semibold">{config.storeName}</p>
        <p className="text-6xl font-bold tabular-nums">{clock}</p>
      </div>
      <div className="rounded-3xl bg-white p-6" data-testid="qr" data-url={url}>
        {url && <QRCodeSVG value={url} size={320} level="M" marginSize={0} fgColor="#2D2523" />}
      </div>
      <div className="w-80">
        <div className="h-1.5 overflow-hidden rounded-full bg-white/20">
          <div className="h-full bg-sand transition-all duration-1000 ease-linear" style={{ width: `${(left / QR_PERIOD_S) * 100}%` }} />
        </div>
        <p className="mt-2 text-center text-sm text-white/70">휴대폰 카메라로 찍으세요 · {formatLeft(left)} 후 바뀜</p>
      </div>
      <p className={`text-xs ${online ? 'text-white/40' : 'text-yellow'}`}>
        {online ? '연결됨' : '인터넷 연결 끊김 — QR 은 계속 사용할 수 있습니다'}
      </p>
    </main>
  );
}

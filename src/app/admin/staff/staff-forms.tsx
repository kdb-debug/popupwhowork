'use client';
import { useState, useTransition } from 'react';
import { createStaff, deactivateStaff, resetDevices } from '../actions';

export function AddStaffForm({ stores, isHq, defaultStore }: { stores: { id: string; name: string }[]; isHq: boolean; defaultStore: string | null }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'staff' | 'manager' | 'hq'>('staff');
  const [storeId, setStoreId] = useState(defaultStore ?? stores[0]?.id ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="card flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await createStaff({ name, phone, role, storeId: role === 'hq' ? null : storeId });
          setMsg(r.error ?? `${name}님을 등록했습니다. 이 번호로 로그인할 수 있습니다.`);
          if (!r.error) { setName(''); setPhone(''); }
        });
      }}
    >
      <div>
        <label className="label" htmlFor="sname">이름</label>
        <input id="sname" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div>
        <label className="label" htmlFor="sphone">휴대폰</label>
        <input id="sphone" className="input" inputMode="tel" placeholder="010-0000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} required />
      </div>
      {isHq && (
        <div>
          <label className="label" htmlFor="srole">권한</label>
          <select id="srole" className="input" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option value="staff">직원</option>
            <option value="manager">점장</option>
            <option value="hq">본사</option>
          </select>
        </div>
      )}
      {role !== 'hq' && (
        <div>
          <label className="label" htmlFor="sstore">소속 매장</label>
          <select id="sstore" className="input" value={storeId} onChange={(e) => setStoreId(e.target.value)} disabled={!isHq}>
            {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      )}
      <button className="btn-primary" disabled={pending}>직원 등록</button>
      {msg && <p className="w-full text-sm">{msg}</p>}
    </form>
  );
}

export function StaffRowActions({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap gap-1">
      <button className="btn-secondary btn-sm" disabled={pending} onClick={() => confirm(`${name}님의 등록 기기를 초기화할까요? (폰을 바꾼 경우)`) && start(async () => setMsg((await resetDevices(id)).error ?? null))}>
        기기 초기화
      </button>
      <button className="btn-secondary btn-sm" disabled={pending} onClick={() => confirm(`${name}님을 퇴사 처리할까요? 로그인이 막히고 기록은 보존됩니다.`) && start(async () => setMsg((await deactivateStaff(id)).error ?? null))}>
        퇴사 처리
      </button>
      {msg && <span className="text-xs text-red">{msg}</span>}
    </div>
  );
}

import { describe, it, expect } from 'vitest';
import { judgeUser, nextPunchType, nightMinutes, breakMinutes, type PunchEvent, type Schedule } from '@/lib/judge';

const U = 'u1';
const A = 'storeA';
const B = 'storeB';
const at = (d: string, hm: string) => `${d}T${hm}:00+09:00`;
let n = 0;
const ev = (type: 'in' | 'out', d: string, hm: string, store = A, extra: Partial<PunchEvent> = {}): PunchEvent => ({
  id: `e${n++}`,
  user_id: U,
  store_id: store,
  type,
  occurred_at: at(d, hm),
  ...extra,
});
const sc = (d: string, s: string, e: string, store = A, endDate = d): Schedule => ({
  id: `s-${d}`,
  user_id: U,
  store_id: store,
  work_date: d,
  start_at: at(d, s),
  end_at: at(endDate, e),
});
const D = '2026-11-02';
const AFTER = new Date(at('2026-11-03', '12:00'));

describe('근태 판정', () => {
  it('정상: 유예(5분) 안 출근, 종료 후 퇴근', () => {
    const [r] = judgeUser(U, [sc(D, '10:00', '19:00')], [ev('in', D, '10:04'), ev('out', D, '19:30')], AFTER);
    expect(r.statuses).toEqual(['ok']);
    // 10:04~19:30 = 566분 - 휴게 60분 = 506분, 8시간 초과 26분
    expect(r.workedMin).toBe(506);
    expect(r.overtimeMin).toBe(26);
  });

  it('지각: 유예 초과', () => {
    const [r] = judgeUser(U, [sc(D, '10:00', '19:00')], [ev('in', D, '10:06'), ev('out', D, '19:00')], AFTER);
    expect(r.statuses).toEqual(['late']);
    expect(r.lateMin).toBe(6);
  });

  it('매장 유예 설정을 따른다', () => {
    const [r] = judgeUser(U, [sc(D, '10:00', '19:00')], [ev('in', D, '10:08'), ev('out', D, '19:00')], AFTER, { [A]: 10 });
    expect(r.statuses).toEqual(['ok']);
  });

  it('조퇴', () => {
    const [r] = judgeUser(U, [sc(D, '10:00', '19:00')], [ev('in', D, '09:55'), ev('out', D, '17:30')], AFTER);
    expect(r.statuses).toEqual(['early_leave']);
    expect(r.earlyMin).toBe(90);
  });

  it('결근: 종료 시각까지 기록 없음', () => {
    const [r] = judgeUser(U, [sc(D, '10:00', '19:00')], [], AFTER);
    expect(r.statuses).toEqual(['absent']);
  });

  it('예정 / 미출근 / 근무 중', () => {
    const s = [sc(D, '10:00', '19:00')];
    expect(judgeUser(U, s, [], new Date(at(D, '09:00')))[0].statuses).toEqual(['scheduled']);
    expect(judgeUser(U, s, [], new Date(at(D, '11:00')))[0].statuses).toEqual(['not_in_yet']);
    expect(judgeUser(U, s, [ev('in', D, '10:00')], new Date(at(D, '15:00')))[0].statuses).toEqual(['working']);
  });

  it('미퇴근: 종료 30분 후에도 퇴근 없음', () => {
    const s = [sc(D, '10:00', '19:00')];
    expect(judgeUser(U, s, [ev('in', D, '10:00')], new Date(at(D, '19:20')))[0].statuses).toEqual(['working']);
    expect(judgeUser(U, s, [ev('in', D, '10:00')], new Date(at(D, '19:31')))[0].statuses).toEqual(['missing_out']);
  });

  it('타매장 출근', () => {
    const [r] = judgeUser(U, [sc(D, '10:00', '19:00', A)], [ev('in', D, '10:00', B), ev('out', D, '19:00', B)], AFTER);
    expect(r.statuses).toContain('other_store');
    expect(r.store_id).toBe(B);
  });

  it('스케줄 외 근무', () => {
    const recs = judgeUser(U, [], [ev('in', D, '13:00'), ev('out', D, '18:00')], AFTER);
    expect(recs).toHaveLength(1);
    expect(recs[0].statuses).toEqual(['no_schedule']);
    expect(recs[0].workedMin).toBe(270); // 5시간 - 30분
  });

  it('자정을 넘기는 근무는 출근한 날에 귀속되고 야간시간을 계산한다', () => {
    const recs = judgeUser(
      U,
      [sc(D, '18:00', '02:00', A, '2026-11-03')],
      [ev('in', D, '17:58'), ev('out', '2026-11-03', '02:05')],
      AFTER,
    );
    expect(recs).toHaveLength(1);
    expect(recs[0].date).toBe(D);
    expect(recs[0].statuses).toEqual(['ok']);
    expect(recs[0].nightMin).toBe(245); // 22:00~02:05
  });

  it('무효 처리된 이벤트는 제외', () => {
    const [r] = judgeUser(
      U,
      [sc(D, '10:00', '19:00')],
      [ev('in', D, '10:00', A, { voided_at: at(D, '20:00') }), ev('out', D, '19:00')],
      AFTER,
    );
    expect(r.statuses).toEqual(['missing_in']);
  });

  it('수정 요청으로 추가된 퇴근도 짝지어진다', () => {
    const [r] = judgeUser(U, [sc(D, '10:00', '19:00')], [ev('in', D, '10:00'), ev('out', D, '19:00', A, { source: 'correction' })], AFTER);
    expect(r.statuses).toEqual(['ok']);
  });
});

describe('중복 기록 합치기', () => {
  it('QR 출근 뒤 더 이른 시각으로 수정 요청 출근이 승인되면 수정 시각을 쓴다', () => {
    const [r, ...rest] = judgeUser(
      U,
      [sc(D, '10:00', '19:00')],
      [ev('in', D, '10:20'), ev('in', D, '09:58', A, { source: 'correction' }), ev('out', D, '19:00')],
      AFTER,
    );
    expect(rest).toHaveLength(0);
    expect(r.statuses).toEqual(['ok']);
    expect(r.session?.in?.source).toBe('correction');
  });
  it('QR 출근이 두 번 찍히면(2시간 안) 이른 것을 쓴다', () => {
    const recs = judgeUser(U, [sc(D, '10:00', '19:00')], [ev('in', D, '10:00'), ev('in', D, '10:40'), ev('out', D, '19:00')], AFTER);
    expect(recs).toHaveLength(1);
    expect(recs[0].statuses).toEqual(['ok']);
  });
  it('퇴근이 두 번이면 늦은 것, 수정 요청 퇴근이 있으면 그것을 쓴다', () => {
    const [r1] = judgeUser(U, [sc(D, '10:00', '19:00')], [ev('in', D, '10:00'), ev('out', D, '18:00'), ev('out', D, '19:10')], AFTER);
    expect(r1.statuses).toEqual(['ok']);
    const [r2] = judgeUser(U, [sc(D, '10:00', '19:00')], [ev('in', D, '10:00'), ev('out', D, '19:10'), ev('out', D, '18:00', A, { source: 'correction' })], AFTER);
    expect(r2.statuses).toEqual(['early_leave']);
  });
  it('퇴근을 잊고 다음 날 출근하면 합치지 않는다', () => {
    const recs = judgeUser(U, [sc(D, '10:00', '19:00'), sc('2026-11-03', '10:00', '19:00')], [ev('in', D, '10:00'), ev('in', '2026-11-03', '10:00'), ev('out', '2026-11-03', '19:00')], AFTER);
    expect(recs.map((r) => r.statuses)).toEqual([['missing_out'], ['ok']]);
  });
});

describe('다음 스캔 종류', () => {
  it('기록이 없으면 출근, 출근 중이면 퇴근', () => {
    expect(nextPunchType([], new Date(at(D, '10:00')))).toBe('in');
    expect(nextPunchType([ev('in', D, '10:00')], new Date(at(D, '18:00')))).toBe('out');
    expect(nextPunchType([ev('in', D, '10:00'), ev('out', D, '19:00')], new Date(at(D, '20:00')))).toBe('in');
  });
  it('16시간이 지난 미퇴근 기록은 무시하고 새 출근', () => {
    expect(nextPunchType([ev('in', D, '10:00')], new Date(at('2026-11-03', '09:00')))).toBe('in');
  });
});

describe('시간 계산', () => {
  it('휴게시간 차감 기준', () => {
    expect(breakMinutes(239)).toBe(0);
    expect(breakMinutes(240)).toBe(30);
    expect(breakMinutes(480)).toBe(60);
  });
  it('야간 시간 (22~06시)', () => {
    expect(nightMinutes(new Date(at(D, '20:00')).getTime(), new Date(at(D, '23:00')).getTime())).toBe(60);
    expect(nightMinutes(new Date(at(D, '05:00')).getTime(), new Date(at(D, '07:00')).getTime())).toBe(60);
    expect(nightMinutes(new Date(at(D, '09:00')).getTime(), new Date(at(D, '18:00')).getTime())).toBe(0);
  });
});

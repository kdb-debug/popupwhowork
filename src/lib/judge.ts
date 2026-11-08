// 스케줄 대비 근태 판정. 순수 함수라 화면·엑셀·알림에서 함께 쓴다.
import { kstDate } from './time';

export interface PunchEvent {
  id: string;
  user_id: string;
  store_id: string;
  type: 'in' | 'out';
  occurred_at: string;
  voided_at?: string | null;
  geo_status?: string;
  flags?: string[];
  source?: string;
}

export interface Schedule {
  id: string;
  user_id: string;
  store_id: string;
  work_date: string; // YYYY-MM-DD
  start_at: string;
  end_at: string;
}

export interface Session {
  in?: PunchEvent;
  out?: PunchEvent;
}

export type DayStatus =
  | 'ok' // 정상
  | 'late' // 지각
  | 'early_leave' // 조퇴
  | 'absent' // 결근
  | 'missing_out' // 미퇴근
  | 'missing_in' // 출근 기록 없음 (퇴근만 있음)
  | 'other_store' // 타매장 출근
  | 'no_schedule' // 스케줄 외 근무
  | 'scheduled' // 예정
  | 'not_in_yet' // 미출근 (근무 시간 중)
  | 'working'; // 근무 중

export const STATUS_LABEL: Record<DayStatus, string> = {
  ok: '정상',
  late: '지각',
  early_leave: '조퇴',
  absent: '결근',
  missing_out: '미퇴근',
  missing_in: '출근 누락',
  other_store: '타매장',
  no_schedule: '스케줄 외',
  scheduled: '예정',
  not_in_yet: '미출근',
  working: '근무 중',
};

export interface DayRecord {
  user_id: string;
  date: string;
  store_id: string;
  schedule?: Schedule;
  session?: Session;
  statuses: DayStatus[];
  lateMin: number;
  earlyMin: number;
  workedMin: number;
  breakMin: number;
  overtimeMin: number;
  nightMin: number;
}

/** 출근 후 이 시간 안에 찍힌 퇴근만 같은 근무로 본다 */
export const MAX_SHIFT_MS = 16 * 60 * 60 * 1000;
/** 예정 퇴근 후 이 시간이 지나도 퇴근이 없으면 미퇴근 */
export const MISSING_OUT_AFTER_MS = 30 * 60 * 1000;
/** 스케줄과 기록을 짝지을 때 허용하는 앞뒤 여유 */
const MATCH_MARGIN_MS = 4 * 60 * 60 * 1000;

const t = (s: string) => new Date(s).getTime();

/** 같은 종류 기록이 이 시간 안에 겹치면 하나로 본다 (예: QR 출근 + 수정 요청 출근) */
export const DUPLICATE_MS = 2 * 60 * 60 * 1000;

const manual = (e: PunchEvent) => e.source === 'correction' || e.source === 'admin';

/**
 * 겹치는 기록 중 쓸 것을 고른다.
 * 수정 요청·관리자 입력이 QR 보다 우선, 같은 출처끼리는 출근은 이른 것·퇴근은 늦은 것.
 */
function pick(a: PunchEvent, b: PunchEvent): PunchEvent {
  if (manual(a) !== manual(b)) return manual(a) ? a : b;
  if (a.type === 'in') return t(a.occurred_at) <= t(b.occurred_at) ? a : b;
  return t(a.occurred_at) >= t(b.occurred_at) ? a : b;
}

/** 이벤트를 출근-퇴근 묶음으로 만든다 (무효 처리된 이벤트 제외) */
export function buildSessions(events: PunchEvent[]): Session[] {
  const sorted = events.filter((e) => !e.voided_at).sort((a, b) => t(a.occurred_at) - t(b.occurred_at));
  const sessions: Session[] = [];
  let open: Session | null = null;
  for (const e of sorted) {
    const last = sessions[sessions.length - 1];
    if (e.type === 'in') {
      if (open?.in && t(e.occurred_at) - t(open.in.occurred_at) <= DUPLICATE_MS) {
        open.in = pick(open.in, e); // 중복 출근
        continue;
      }
      if (open) sessions.push(open); // 퇴근 없이 다시 출근 → 이전 근무는 미퇴근
      open = { in: e };
    } else {
      if (open && open.in && t(e.occurred_at) - t(open.in.occurred_at) <= MAX_SHIFT_MS) {
        open.out = e;
        sessions.push(open);
        open = null;
      } else if (!open && last?.out && t(e.occurred_at) - t(last.out.occurred_at) <= DUPLICATE_MS) {
        last.out = pick(last.out, e); // 중복 퇴근
      } else {
        if (open) {
          sessions.push(open);
          open = null;
        }
        sessions.push({ out: e });
      }
    }
  }
  if (open) sessions.push(open);
  return sessions;
}

function anchor(s: Session): number {
  return t((s.in ?? s.out)!.occurred_at);
}

/** 법정 휴게시간 자동 차감: 4시간 이상 30분, 8시간 이상 60분 (전문가 검토 필요) */
export function breakMinutes(rawMin: number): number {
  if (rawMin >= 480) return 60;
  if (rawMin >= 240) return 30;
  return 0;
}

/** [a,b] 구간 중 야간(22:00~06:00 KST)에 해당하는 분 */
export function nightMinutes(startMs: number, endMs: number): number {
  if (endMs <= startMs) return 0;
  let total = 0;
  // 시작일 전날부터 끝날까지 하루씩 야간 구간과 겹치는 부분을 더한다
  const firstDay = kstDate(new Date(startMs - 24 * 3600 * 1000));
  let day = firstDay;
  for (let i = 0; i < 4; i++) {
    const nightStart = new Date(`${day}T22:00:00+09:00`).getTime();
    const nightEnd = nightStart + 8 * 3600 * 1000;
    const overlap = Math.min(endMs, nightEnd) - Math.max(startMs, nightStart);
    if (overlap > 0) total += overlap;
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    day = d.toISOString().slice(0, 10);
  }
  return Math.round(total / 60000);
}

function work(session: Session | undefined) {
  if (!session?.in || !session?.out) return { workedMin: 0, breakMin: 0, overtimeMin: 0, nightMin: 0 };
  const a = t(session.in.occurred_at);
  const b = t(session.out.occurred_at);
  const raw = Math.max(0, Math.round((b - a) / 60000));
  const brk = breakMinutes(raw);
  const worked = raw - brk;
  return { workedMin: worked, breakMin: brk, overtimeMin: Math.max(0, worked - 480), nightMin: nightMinutes(a, b) };
}

/**
 * 한 직원의 스케줄과 이벤트로 일자별 근태를 만든다.
 * graceByStore: 매장별 지각·조퇴 유예(분)
 */
export function judgeUser(
  userId: string,
  schedules: Schedule[],
  events: PunchEvent[],
  now: Date,
  graceByStore: Record<string, number> = {},
): DayRecord[] {
  const nowMs = now.getTime();
  const sessions = buildSessions(events.filter((e) => e.user_id === userId));
  const used = new Set<Session>();
  const records: DayRecord[] = [];

  const mySchedules = schedules.filter((s) => s.user_id === userId).sort((a, b) => t(a.start_at) - t(b.start_at));

  for (const sc of mySchedules) {
    const start = t(sc.start_at);
    const end = t(sc.end_at);
    const grace = (graceByStore[sc.store_id] ?? 5) * 60000;
    const session = sessions.find((s) => {
      if (used.has(s)) return false;
      const a = anchor(s);
      return a >= start - MATCH_MARGIN_MS && a <= end + MATCH_MARGIN_MS;
    });
    if (session) used.add(session);

    const statuses: DayStatus[] = [];
    let lateMin = 0;
    let earlyMin = 0;

    if (!session) {
      if (nowMs < start) statuses.push('scheduled');
      else if (nowMs <= end) statuses.push('not_in_yet');
      else statuses.push('absent');
    } else {
      if (session.in) {
        const inMs = t(session.in.occurred_at);
        if (inMs > start + grace) {
          statuses.push('late');
          lateMin = Math.round((inMs - start) / 60000);
        }
        if (session.in.store_id !== sc.store_id) statuses.push('other_store');
      } else {
        statuses.push('missing_in');
      }
      if (session.out) {
        const outMs = t(session.out.occurred_at);
        if (outMs < end - grace) {
          statuses.push('early_leave');
          earlyMin = Math.round((end - outMs) / 60000);
        }
        if (!session.in && session.out.store_id !== sc.store_id) statuses.push('other_store');
      } else if (session.in) {
        statuses.push(nowMs > end + MISSING_OUT_AFTER_MS ? 'missing_out' : 'working');
      }
      if (statuses.length === 0) statuses.push('ok');
    }

    records.push({
      user_id: userId,
      date: sc.work_date,
      store_id: session?.in?.store_id ?? sc.store_id,
      schedule: sc,
      session,
      statuses,
      lateMin,
      earlyMin,
      ...work(session),
    });
  }

  // 스케줄과 짝이 없는 기록
  for (const s of sessions) {
    if (used.has(s)) continue;
    const ev = (s.in ?? s.out)!;
    const statuses: DayStatus[] = ['no_schedule'];
    if (!s.in) statuses.push('missing_in');
    else if (!s.out) statuses.push(nowMs - t(s.in.occurred_at) > MAX_SHIFT_MS ? 'missing_out' : 'working');
    records.push({
      user_id: userId,
      date: kstDate(new Date(ev.occurred_at)),
      store_id: ev.store_id,
      session: s,
      statuses,
      lateMin: 0,
      earlyMin: 0,
      ...work(s),
    });
  }

  return records.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** 다음 스캔이 출근인지 퇴근인지 */
export function nextPunchType(events: PunchEvent[], now: Date): 'in' | 'out' {
  const sessions = buildSessions(events);
  const last = sessions[sessions.length - 1];
  if (last?.in && !last.out && now.getTime() - t(last.in.occurred_at) <= MAX_SHIFT_MS) return 'out';
  return 'in';
}

/** 문제 상태인지 (관리자 화면 강조용) */
export function isIssue(st: DayStatus): boolean {
  return ['late', 'early_leave', 'absent', 'missing_out', 'missing_in', 'other_store', 'no_schedule'].includes(st);
}

// 한국 시간(Asia/Seoul, UTC+9, 서머타임 없음) 계산 도우미
export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** Date → 'YYYY-MM-DD' (KST) */
export function kstDate(d: Date): string {
  return new Date(d.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Date → 'HH:MM' (KST) */
export function kstTime(d: Date): string {
  return new Date(d.getTime() + KST_OFFSET_MS).toISOString().slice(11, 16);
}

/** 'YYYY-MM-DD' + 'HH:MM' (KST) → Date */
export function kstToDate(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+09:00`);
}

/** 날짜 더하기 ('YYYY-MM-DD') */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 해당 날짜가 속한 주의 월요일 */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // 월=0
  return addDays(date, -dow);
}

/** 'YYYY-MM' 의 첫날과 다음달 첫날 */
export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return { from: `${ym}-01`, to: `${next}-01` };
}

export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

export function weekdayLabel(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return WEEKDAYS[(d.getUTCDay() + 6) % 7];
}

export function minutesToHm(min: number): string {
  const sign = min < 0 ? '-' : '';
  const m = Math.abs(Math.round(min));
  return `${sign}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

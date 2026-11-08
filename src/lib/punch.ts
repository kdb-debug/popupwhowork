import 'server-only';
import { adminDb } from './supabase/admin';
import { nextPunchType, type PunchEvent } from './judge';
import { addDays, kstDate } from './time';

/** 최근 이틀 이벤트로 다음 스캔 종류를 정한다 */
export async function decidePunchType(userId: string, now: Date = new Date()): Promise<'in' | 'out'> {
  const since = `${addDays(kstDate(now), -1)}T00:00:00+09:00`;
  const { data } = await adminDb()
    .from('attendance_events')
    .select('id, user_id, store_id, type, occurred_at, voided_at')
    .eq('user_id', userId)
    .gte('occurred_at', since)
    .order('occurred_at');
  return nextPunchType((data ?? []) as PunchEvent[], now);
}

import 'server-only';
import { adminDb } from './supabase/admin';
import { judgeUser, type DayRecord, type PunchEvent, type Schedule } from './judge';
import { addDays } from './time';

export interface StoreRow {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  radius_m: number;
  late_grace_min: number;
  active: boolean;
}

export interface ProfileRow {
  id: string;
  name: string;
  phone: string;
  role: 'hq' | 'manager' | 'staff';
  store_id: string | null;
  active: boolean;
}

export interface EventRow extends PunchEvent {
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  distance_m: number | null;
  geo_status: 'ok' | 'outside' | 'low_accuracy' | 'none';
  device_id: string | null;
  flags: string[];
  source: 'qr' | 'correction' | 'admin';
  tablet_id: string | null;
  void_reason: string | null;
}

export async function loadStores(scope: string[] | null = null): Promise<StoreRow[]> {
  let q = adminDb().from('stores').select('*').order('name');
  if (scope) q = q.in('id', scope.length ? scope : ['00000000-0000-0000-0000-000000000000']);
  const { data } = await q;
  return (data ?? []) as StoreRow[];
}

/** 매장 범위 안의 직원 (소속 기준) */
export async function loadProfiles(scope: string[] | null = null, includeInactive = false): Promise<ProfileRow[]> {
  let q = adminDb().from('profiles').select('id, name, phone, role, store_id, active').order('name');
  if (scope) q = q.in('store_id', scope.length ? scope : ['00000000-0000-0000-0000-000000000000']);
  if (!includeInactive) q = q.eq('active', true);
  const { data } = await q;
  return (data ?? []) as ProfileRow[];
}

/**
 * 기간(from 포함 ~ to 미포함, KST 날짜) 근태를 판정한다.
 * 매장 범위가 있으면: 소속 직원 + 그 매장에서 찍힌 다른 매장 직원 기록까지 포함.
 */
export async function loadRecords(opts: {
  from: string;
  to: string;
  scope: string[] | null;
  userIds?: string[];
  now?: Date;
}): Promise<{ records: DayRecord[]; profiles: ProfileRow[]; stores: StoreRow[]; events: EventRow[] }> {
  const db = adminDb();
  const scopeIds = opts.scope;
  const fromTs = `${addDays(opts.from, -1)}T00:00:00+09:00`;
  const toTs = `${addDays(opts.to, 1)}T00:00:00+09:00`;

  let evq = db.from('attendance_events').select('*').gte('occurred_at', fromTs).lt('occurred_at', toTs).order('occurred_at');
  let scq = db.from('schedules').select('*').gte('work_date', opts.from).lt('work_date', opts.to);
  if (opts.userIds) {
    evq = evq.in('user_id', opts.userIds);
    scq = scq.in('user_id', opts.userIds);
  }
  // 서로 상관없는 조회 4개는 한 번에 보낸다
  const [stores, allProfiles, { data: evData }, { data: scData }] = await Promise.all([
    loadStores(null),
    loadProfiles(null, true),
    evq,
    scq,
  ]);
  let profiles = allProfiles;
  let events = (evData ?? []) as EventRow[];
  let schedules = (scData ?? []) as Schedule[];

  if (scopeIds) {
    const inScopeUsers = new Set(profiles.filter((p) => p.store_id && scopeIds.includes(p.store_id)).map((p) => p.id));
    for (const e of events) if (scopeIds.includes(e.store_id)) inScopeUsers.add(e.user_id);
    for (const s of schedules) if (scopeIds.includes(s.store_id)) inScopeUsers.add(s.user_id);
    events = events.filter((e) => inScopeUsers.has(e.user_id));
    schedules = schedules.filter((s) => inScopeUsers.has(s.user_id));
    profiles = profiles.filter((p) => inScopeUsers.has(p.id));
  } else if (opts.userIds) {
    profiles = profiles.filter((p) => opts.userIds!.includes(p.id));
  }

  const grace = Object.fromEntries(stores.map((s) => [s.id, s.late_grace_min]));
  const now = opts.now ?? new Date();
  const userIds = new Set([...events.map((e) => e.user_id), ...schedules.map((s) => s.user_id)]);
  let records: DayRecord[] = [];
  for (const uid of userIds) {
    records.push(...judgeUser(uid, schedules, events, now, grace));
  }
  records = records.filter((r) => r.date >= opts.from && r.date < opts.to);
  if (scopeIds) {
    // 점장은 자기 매장 소속 직원 전체 + 자기 매장에서 근무/예정된 날만
    records = records.filter((r) => {
      const p = profiles.find((x) => x.id === r.user_id);
      return (p?.store_id && scopeIds.includes(p.store_id)) || scopeIds.includes(r.store_id) || (r.schedule && scopeIds.includes(r.schedule.store_id));
    });
  }
  return { records, profiles, stores, events };
}

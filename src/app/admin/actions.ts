'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { apiProfile, audit, canManageStore, type Profile } from '@/lib/auth';
import { adminDb } from '@/lib/supabase/admin';
import { normalizePhone } from '@/lib/phone';
import { randomInt } from 'node:crypto';
import { sha256 } from '@/lib/qr-server';
import { sendSms } from '@/lib/sms';
import { kstToDate, addDays, kstTime } from '@/lib/time';

export type ActionResult = { ok?: boolean; error?: string; data?: unknown };

async function admin(): Promise<Profile> {
  const p = await apiProfile(['hq', 'manager']);
  if (!p) throw new Error('권한이 없습니다');
  return p;
}

function fail(e: unknown): ActionResult {
  return { error: e instanceof Error ? e.message : '처리하지 못했습니다' };
}

/* ───────── 수정 요청 승인/반려 ───────── */

export async function reviewRequest(id: string, approve: boolean, rejectReason?: string): Promise<ActionResult> {
  try {
    const me = await admin();
    const db = adminDb();
    const { data: rq } = await db.from('correction_requests').select('*, profiles!correction_requests_user_id_fkey(name, phone)').eq('id', id).single();
    if (!rq) throw new Error('요청을 찾을 수 없습니다');
    if (!canManageStore(me, rq.store_id)) throw new Error('이 매장의 요청을 처리할 권한이 없습니다');
    if (rq.status !== 'pending') throw new Error('이미 처리된 요청입니다');
    if (!approve && !rejectReason?.trim()) throw new Error('반려 사유를 입력하세요');

    const { data: updated } = await db
      .from('correction_requests')
      .update({ status: approve ? 'approved' : 'rejected', reviewer_id: me.id, reviewed_at: new Date().toISOString(), reject_reason: approve ? null : rejectReason })
      .eq('id', id)
      .eq('status', 'pending')
      .select()
      .single();
    if (!updated) throw new Error('이미 처리된 요청입니다');

    if (approve) {
      // 원본은 그대로 두고 보정 이벤트를 추가한다
      const { error } = await db.from('attendance_events').insert({
        user_id: rq.user_id,
        store_id: rq.store_id,
        type: rq.type,
        source: 'correction',
        occurred_at: rq.requested_at,
        geo_status: 'none',
        correction_id: rq.id,
        created_by: me.id,
      });
      if (error) throw new Error('기록 반영에 실패했습니다');
    }
    await audit(me.id, approve ? 'request.approve' : 'request.reject', { table: 'correction_requests', id }, rq, updated, rejectReason);
    const who = rq.profiles as unknown as { name: string; phone: string };
    await sendSms(
      who.phone,
      `[근태] ${rq.work_date} ${rq.type === 'in' ? '출근' : '퇴근'} 수정 요청이 ${approve ? '승인' : `반려(${rejectReason})`}됐습니다.`,
      'request_result',
    );
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ───────── 기록 직접 추가 / 무효 처리 ───────── */

const AddEvent = z.object({
  userId: z.string().uuid(),
  storeId: z.string().uuid(),
  type: z.enum(['in', 'out']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  reason: z.string().trim().min(2).max(300),
});

export async function addEvent(input: z.infer<typeof AddEvent>): Promise<ActionResult> {
  try {
    const me = await admin();
    const v = AddEvent.parse(input);
    if (!canManageStore(me, v.storeId)) throw new Error('이 매장 기록을 수정할 권한이 없습니다');
    // 퇴근이 새벽(06시 전)이면 근무일 다음 날로 본다 (자정 넘김)
    const at = v.type === 'out' && v.time < '06:00' ? kstToDate(addDays(v.date, 1), v.time) : kstToDate(v.date, v.time);
    if (at.getTime() > Date.now()) throw new Error('미래 시각은 넣을 수 없습니다');
    const db = adminDb();
    const { data, error } = await db
      .from('attendance_events')
      .insert({ user_id: v.userId, store_id: v.storeId, type: v.type, source: 'admin', occurred_at: at.toISOString(), geo_status: 'none', created_by: me.id })
      .select()
      .single();
    if (error) throw new Error('저장하지 못했습니다');
    await audit(me.id, 'event.add', { table: 'attendance_events', id: data.id }, null, data, v.reason);
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function voidEvent(eventId: string, reason: string): Promise<ActionResult> {
  try {
    const me = await admin();
    if (!reason?.trim()) throw new Error('사유를 입력하세요');
    const db = adminDb();
    const { data: ev } = await db.from('attendance_events').select('*').eq('id', eventId).single();
    if (!ev) throw new Error('기록을 찾을 수 없습니다');
    if (!canManageStore(me, ev.store_id)) throw new Error('이 매장 기록을 수정할 권한이 없습니다');
    if (ev.voided_at) throw new Error('이미 무효 처리됐습니다');
    const { data: after } = await db
      .from('attendance_events')
      .update({ voided_at: new Date().toISOString(), voided_by: me.id, void_reason: reason })
      .eq('id', eventId)
      .select()
      .single();
    await audit(me.id, 'event.void', { table: 'attendance_events', id: eventId }, ev, after, reason);
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ───────── 스케줄 ───────── */

const ScheduleCell = z.object({
  userId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start: z.string().regex(/^\d{2}:\d{2}$/).nullable(), // null = 삭제
  end: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
});

/** 한 매장의 스케줄 칸들을 저장. 종료가 시작보다 이르면 다음 날 종료(야간 근무)로 본다. */
export async function saveSchedules(storeId: string, cells: z.infer<typeof ScheduleCell>[]): Promise<ActionResult> {
  try {
    const me = await admin();
    if (!canManageStore(me, storeId)) throw new Error('이 매장 스케줄을 수정할 권한이 없습니다');
    const list = z.array(ScheduleCell).max(500).parse(cells);
    const db = adminDb();
    const upserts = [];
    for (const c of list) {
      if (!c.start || !c.end) {
        await db.from('schedules').delete().eq('user_id', c.userId).eq('work_date', c.date).eq('store_id', storeId);
        continue;
      }
      const start = kstToDate(c.date, c.start);
      let end = kstToDate(c.date, c.end);
      if (end <= start) end = kstToDate(addDays(c.date, 1), c.end);
      upserts.push({ user_id: c.userId, store_id: storeId, work_date: c.date, start_at: start.toISOString(), end_at: end.toISOString(), created_by: me.id });
    }
    if (upserts.length) {
      const { error } = await db.from('schedules').upsert(upserts, { onConflict: 'user_id,work_date' });
      if (error) throw new Error('저장하지 못했습니다');
    }
    await audit(me.id, 'schedule.save', { table: 'schedules', id: storeId }, null, { count: list.length });
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** 지난주 스케줄을 이번 주로 복사 (이미 있는 칸은 덮어쓰지 않음) */
export async function copyLastWeek(storeId: string, monday: string): Promise<ActionResult> {
  try {
    const me = await admin();
    if (!canManageStore(me, storeId)) throw new Error('권한이 없습니다');
    const db = adminDb();
    const { data: prev } = await db.from('schedules').select('*').eq('store_id', storeId).gte('work_date', addDays(monday, -7)).lt('work_date', monday);
    const { data: cur } = await db.from('schedules').select('user_id, work_date').gte('work_date', monday).lt('work_date', addDays(monday, 7));
    const taken = new Set((cur ?? []).map((c) => `${c.user_id}:${c.work_date}`));
    const shift = 7 * 86400_000;
    const rows = (prev ?? [])
      .map((s) => ({
        user_id: s.user_id,
        store_id: s.store_id,
        work_date: addDays(s.work_date, 7),
        start_at: new Date(new Date(s.start_at).getTime() + shift).toISOString(),
        end_at: new Date(new Date(s.end_at).getTime() + shift).toISOString(),
        created_by: me.id,
      }))
      .filter((r) => !taken.has(`${r.user_id}:${r.work_date}`));
    if (rows.length) await db.from('schedules').insert(rows);
    revalidatePath('/admin', 'layout');
    return { ok: true, data: rows.length };
  } catch (e) {
    return fail(e);
  }
}

/* ───────── 직원 ───────── */

const StaffInput = z.object({
  name: z.string().trim().min(1).max(30),
  phone: z.string(),
  role: z.enum(['hq', 'manager', 'staff']),
  storeId: z.string().uuid().nullable(),
});

export async function createStaff(input: z.infer<typeof StaffInput>): Promise<ActionResult> {
  try {
    const me = await admin();
    const v = StaffInput.parse(input);
    const phone = normalizePhone(v.phone);
    if (!phone) throw new Error('휴대폰 번호를 확인하세요');
    if (me.role === 'manager') {
      if (v.role !== 'staff') throw new Error('점장은 직원만 등록할 수 있습니다');
      if (v.storeId !== me.store_id) throw new Error('자기 매장 직원만 등록할 수 있습니다');
    }
    if (v.role !== 'hq' && !v.storeId) throw new Error('소속 매장을 고르세요');
    const db = adminDb();
    const { data: dup } = await db.from('profiles').select('id, active').eq('phone', phone).maybeSingle();
    if (dup?.active) throw new Error('이미 등록된 번호입니다');

    let id = dup?.id;
    if (!id) {
      const { data, error } = await db.auth.admin.createUser({ phone, phone_confirm: true });
      if (error) throw new Error(/already/i.test(error.message) ? '이미 등록된 번호입니다' : '계정을 만들지 못했습니다');
      id = data.user.id;
    }
    const row = { id, phone, name: v.name, role: v.role, store_id: v.role === 'hq' ? null : v.storeId, active: true, left_on: null };
    const { error } = await db.from('profiles').upsert(row);
    if (error) throw new Error('저장하지 못했습니다');
    await audit(me.id, dup ? 'staff.reactivate' : 'staff.create', { table: 'profiles', id }, null, row);
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function updateStaff(id: string, patch: { name?: string; storeId?: string | null; role?: 'hq' | 'manager' | 'staff' }): Promise<ActionResult> {
  try {
    const me = await admin();
    const db = adminDb();
    const { data: before } = await db.from('profiles').select('*').eq('id', id).single();
    if (!before) throw new Error('직원을 찾을 수 없습니다');
    if (me.role === 'manager' && (before.role !== 'staff' || before.store_id !== me.store_id || patch.role || (patch.storeId && patch.storeId !== me.store_id))) {
      throw new Error('권한이 없습니다');
    }
    const update: Record<string, unknown> = {};
    if (patch.name) update.name = patch.name.trim();
    if (patch.storeId !== undefined) update.store_id = patch.storeId;
    if (patch.role) update.role = patch.role;
    const { data: after, error } = await db.from('profiles').update(update).eq('id', id).select().single();
    if (error) throw new Error('저장하지 못했습니다 (점장은 매장이 필요합니다)');
    await audit(me.id, 'staff.update', { table: 'profiles', id }, before, after);
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** 퇴사 처리: 로그인 차단, 기록은 보존 */
export async function deactivateStaff(id: string): Promise<ActionResult> {
  try {
    const me = await admin();
    if (id === me.id) throw new Error('본인 계정은 퇴사 처리할 수 없습니다');
    const db = adminDb();
    const { data: before } = await db.from('profiles').select('*').eq('id', id).single();
    if (!before) throw new Error('직원을 찾을 수 없습니다');
    if (me.role === 'manager' && (before.role !== 'staff' || before.store_id !== me.store_id)) throw new Error('권한이 없습니다');
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const { data: after } = await db.from('profiles').update({ active: false, left_on: today }).eq('id', id).select().single();
    // 남아 있는 로그인 세션도 끊는다
    await db.auth.admin.signOut(id).catch(() => {});
    await db.from('schedules').delete().eq('user_id', id).gt('work_date', today);
    await audit(me.id, 'staff.deactivate', { table: 'profiles', id }, before, after);
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** 등록 기기 초기화 (폰을 바꾼 직원) */
export async function resetDevices(userId: string): Promise<ActionResult> {
  try {
    const me = await admin();
    const db = adminDb();
    const { data: p } = await db.from('profiles').select('store_id, role').eq('id', userId).single();
    if (!p || (me.role === 'manager' && p.store_id !== me.store_id)) throw new Error('권한이 없습니다');
    await db.from('devices').delete().eq('user_id', userId);
    await audit(me.id, 'devices.reset', { table: 'devices', id: userId }, null, null);
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ───────── 매장·태블릿 ───────── */

const StoreInput = z.object({
  name: z.string().trim().min(1).max(30),
  address: z.string().trim().max(100).optional().nullable(),
  lat: z.number().min(33).max(39), // 국내 범위
  lng: z.number().min(124).max(132),
  radius_m: z.number().int().min(30).max(2000),
  late_grace_min: z.number().int().min(0).max(60),
});

export async function saveStore(id: string | null, input: z.infer<typeof StoreInput>): Promise<ActionResult> {
  try {
    const me = await admin();
    if (me.role !== 'hq') throw new Error('본사 관리자만 매장을 수정할 수 있습니다');
    const v = StoreInput.parse(input);
    const db = adminDb();
    if (id) {
      const { data: before } = await db.from('stores').select('*').eq('id', id).single();
      const { data: after } = await db.from('stores').update(v).eq('id', id).select().single();
      await audit(me.id, 'store.update', { table: 'stores', id }, before, after);
    } else {
      const { data } = await db.from('stores').insert(v).select().single();
      await audit(me.id, 'store.create', { table: 'stores', id: data?.id }, null, data);
    }
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** 태블릿 등록 코드 발급 (6자리, 10분) */
export async function createPairingCode(storeId: string, label: string): Promise<ActionResult> {
  try {
    const me = await admin();
    if (!canManageStore(me, storeId)) throw new Error('권한이 없습니다');
    const code = String(randomInt(100000, 1000000));
    const expires = new Date(Date.now() + 10 * 60_000);
    const { error } = await adminDb()
      .from('tablet_pairing_codes')
      .insert({ code_hash: sha256(code), store_id: storeId, label: label.trim() || null, created_by: me.id, expires_at: expires.toISOString() });
    if (error) throw new Error('코드를 만들지 못했습니다. 다시 시도하세요');
    await audit(me.id, 'tablet.pairing_code', { table: 'stores', id: storeId }, null, { label });
    return { ok: true, data: { code, expiresAt: kstTime(expires) } };
  } catch (e) {
    return fail(e);
  }
}

export async function setTabletActive(tabletId: string, active: boolean): Promise<ActionResult> {
  try {
    const me = await admin();
    const db = adminDb();
    const { data: t } = await db.from('tablets').select('*').eq('id', tabletId).single();
    if (!t || !canManageStore(me, t.store_id)) throw new Error('권한이 없습니다');
    await db.from('tablets').update({ active }).eq('id', tabletId);
    await audit(me.id, active ? 'tablet.activate' : 'tablet.deactivate', { table: 'tablets', id: tabletId }, t, { active });
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** QR 비밀키 재발급: 기존 QR 즉시 무효. 태블릿은 다음 상태 보고(1분 이내) 때 새 키를 받는다. */
export async function rotateTabletSecret(tabletId: string): Promise<ActionResult> {
  try {
    const me = await admin();
    const db = adminDb();
    const { data: t } = await db.from('tablets').select('*').eq('id', tabletId).single();
    if (!t || !canManageStore(me, t.store_id)) throw new Error('권한이 없습니다');
    await db.from('tablets').update({ secret_version: t.secret_version + 1 }).eq('id', tabletId);
    await audit(me.id, 'tablet.rotate', { table: 'tablets', id: tabletId }, { v: t.secret_version }, { v: t.secret_version + 1 });
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

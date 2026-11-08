import 'server-only';
import { cookies, headers } from 'next/headers';
import { adminDb } from './supabase/admin';
import { sendSms, once } from './sms';
import { kstDate } from './time';

export async function readDevice() {
  const c = await cookies();
  const h = await headers();
  const ua = h.get('user-agent') ?? '';
  return {
    deviceId: c.get('did')?.value ?? null,
    ua,
    ip: (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || null,
  };
}

/** 'iPhone · Safari' 같은 짧은 기기 요약 */
export function summarizeUa(ua: string): string {
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : '기타';
  const br = /SamsungBrowser/.test(ua) ? '삼성 인터넷' : /KAKAOTALK/.test(ua) ? '카카오톡' : /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '브라우저';
  return `${os} · ${br}`;
}

/**
 * 기기 기록. 새 기기면 true.
 * 처음 쓰는 직원(기기 0대)은 '새 기기'로 보지 않는다.
 */
export async function touchDevice(userId: string, deviceId: string, ua: string): Promise<{ isNew: boolean }> {
  const db = adminDb();
  const { data: existing } = await db.from('devices').select('id, device_id').eq('user_id', userId);
  const known = existing?.find((d) => d.device_id === deviceId);
  if (known) {
    await db.from('devices').update({ last_seen_at: new Date().toISOString(), ua_summary: summarizeUa(ua) }).eq('id', known.id);
    return { isNew: false };
  }
  await db.from('devices').insert({ user_id: userId, device_id: deviceId, ua_summary: summarizeUa(ua) });
  return { isNew: (existing?.length ?? 0) > 0 };
}

/** 해당 매장 점장에게 알림. 같은 키는 하루 한 번만. */
export async function alertManagers(storeId: string, key: string, text: string) {
  if (!(await once(`${key}:${kstDate(new Date())}`))) return;
  const { data } = await adminDb()
    .from('profiles')
    .select('phone, role, store_id')
    .eq('active', true)
    .in('role', ['manager'])
    .eq('store_id', storeId);
  for (const m of data ?? []) await sendSms(m.phone, text, 'suspicious');
}

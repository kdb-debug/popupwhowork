import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { authClient } from './supabase/server';
import { adminDb } from './supabase/admin';

export type Role = 'hq' | 'manager' | 'staff';

export interface Profile {
  id: string;
  phone: string;
  name: string;
  role: Role;
  store_id: string | null;
  active: boolean;
}

/**
 * 현재 로그인한 직원 프로필 (없거나 비활성이면 null).
 * 한 요청 안에서는 한 번만 조회한다(관리자 layout 과 page 가 같이 쓴다).
 * 토큰은 getClaims 로 확인한다. 비대칭 서명키면 인증 서버를 다시 부르지 않는다.
 * 비활성 직원은 profiles.active 로 막는다.
 */
export const currentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await authClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) return null;
  const { data } = await adminDb()
    .from('profiles')
    .select('id, phone, name, role, store_id, active')
    .eq('id', userId)
    .maybeSingle();
  if (!data || !data.active) return null;
  return data as Profile;
});

export async function requireProfile(next?: string): Promise<Profile> {
  const p = await currentProfile();
  if (!p) redirect(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  return p;
}

/** 관리자(본사·점장)만 */
export async function requireAdmin(): Promise<Profile> {
  const p = await currentProfile();
  if (!p) redirect('/login?mode=admin');
  if (p.role === 'staff') redirect('/me');
  return p;
}

export async function requireHq(): Promise<Profile> {
  const p = await requireAdmin();
  if (p.role !== 'hq') redirect('/admin');
  return p;
}

/** 이 관리자가 볼 수 있는 매장 id 목록 (본사는 null = 전체) */
export function storeScope(p: Profile): string[] | null {
  if (p.role === 'hq') return null;
  return p.store_id ? [p.store_id] : [];
}

export function canManageStore(p: Profile, storeId: string): boolean {
  return p.role === 'hq' || (p.role === 'manager' && p.store_id === storeId);
}

/** API 라우트용: 실패 시 예외 대신 null */
export async function apiProfile(roles?: Role[]): Promise<Profile | null> {
  const p = await currentProfile();
  if (!p) return null;
  if (roles && !roles.includes(p.role)) return null;
  return p;
}

export async function audit(
  actorId: string | null,
  action: string,
  target: { table?: string; id?: string },
  before: unknown,
  after: unknown,
  reason?: string,
) {
  await adminDb()
    .from('audit_logs')
    .insert({
      actor_id: actorId,
      action,
      target_table: target.table ?? null,
      target_id: target.id ?? null,
      before: before ?? null,
      after: after ?? null,
      reason: reason ?? null,
    });
}

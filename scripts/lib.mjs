import './env.mjs';
import { createClient } from '@supabase/supabase-js';

export const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

export function normalizePhone(input) {
  const d = input.replace(/\D/g, '');
  const local = d.startsWith('82') ? '0' + d.slice(2) : d;
  if (!/^01[016789]\d{7,8}$/.test(local)) throw new Error(`휴대폰 번호 형식이 아닙니다: ${input}`);
  return '82' + local.slice(1);
}

/** auth 사용자 + 프로필 생성 (이미 있으면 프로필만 갱신) */
export async function upsertUser({ phone, name, role, store_id = null }) {
  const p = normalizePhone(phone);
  let { data: existing } = await db.from('profiles').select('id').eq('phone', p).maybeSingle();
  let id = existing?.id;
  if (!id) {
    const { data, error } = await db.auth.admin.createUser({ phone: p, phone_confirm: true });
    if (error) throw error;
    id = data.user.id;
  }
  const { error } = await db.from('profiles').upsert({ id, phone: p, name, role, store_id, active: true });
  if (error) throw error;
  return id;
}

import { z } from 'zod';
import { apiProfile } from '@/lib/auth';
import { adminDb } from '@/lib/supabase/admin';
import { sendSms } from '@/lib/sms';
import { kstDate, kstToDate, addDays } from '@/lib/time';

const Body = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(['in', 'out']),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  storeId: z.string().uuid(),
  reason: z.string().trim().min(2).max(300),
});

/** 직원 수정 요청 제출 → 해당 매장 점장에게 문자 */
export async function POST(req: Request) {
  const profile = await apiProfile();
  if (!profile) return Response.json({ error: '다시 로그인해 주세요.' }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: '입력값을 확인해 주세요.' }, { status: 400 });
  const { date, type, time, storeId, reason } = parsed.data;

  const today = kstDate(new Date());
  if (date > today || date < addDays(today, -31)) return Response.json({ error: '최근 31일 이내 날짜만 요청할 수 있습니다.' }, { status: 400 });

  // 퇴근 시각이 근무 날짜 새벽이면(자정 넘김) 다음 날로 본다
  let at = kstToDate(date, time);
  if (type === 'out' && time < '06:00') at = kstToDate(addDays(date, 1), time);
  if (at.getTime() > Date.now()) return Response.json({ error: '미래 시각은 요청할 수 없습니다.' }, { status: 400 });

  const db = adminDb();
  const { data: store } = await db.from('stores').select('id, name').eq('id', storeId).maybeSingle();
  if (!store) return Response.json({ error: '매장을 찾을 수 없습니다.' }, { status: 400 });

  const { error } = await db.from('correction_requests').insert({
    user_id: profile.id,
    store_id: storeId,
    work_date: date,
    type,
    requested_at: at.toISOString(),
    reason,
  });
  if (error) return Response.json({ error: '요청하지 못했습니다.' }, { status: 500 });

  const { data: managers } = await db.from('profiles').select('phone').eq('role', 'manager').eq('store_id', storeId).eq('active', true);
  for (const m of managers ?? []) {
    await sendSms(m.phone, `[근태] ${profile.name}님 ${date} ${type === 'in' ? '출근' : '퇴근'} ${time} 수정 요청이 있습니다.`, 'request');
  }
  return Response.json({ ok: true });
}

import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { adminDb } from '@/lib/supabase/admin';
import { normalizePhone } from '@/lib/phone';
import { audit } from '@/lib/auth';

const Body = z.object({
  secret: z.string().min(1),
  name: z.string().trim().min(1).max(30),
  phone: z.string(),
  store: z
    .object({
      name: z.string().trim().min(1).max(30),
      lat: z.number().min(33).max(39),
      lng: z.number().min(124).max(132),
    })
    .nullable(),
});

function secretOk(given: string): boolean {
  const want = process.env.SETUP_SECRET ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 1회용 초기 설정: 계정이 하나도 없을 때만 첫 본사 관리자를 만든다. */
export async function POST(req: Request) {
  if (!process.env.SETUP_SECRET) return new Response('not found', { status: 404 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: '입력값을 확인해 주세요.' }, { status: 400 });
  const v = parsed.data;
  if (!secretOk(v.secret)) return Response.json({ error: '설정 비밀번호가 맞지 않습니다.' }, { status: 403 });

  const db = adminDb();
  const { count } = await db.from('profiles').select('id', { count: 'exact', head: true });
  if ((count ?? 0) > 0) return Response.json({ error: '이미 설정이 끝났습니다. 로그인해 주세요.' }, { status: 409 });

  const phone = normalizePhone(v.phone);
  if (!phone) return Response.json({ error: '휴대폰 번호를 확인해 주세요.' }, { status: 400 });

  // 같은 번호의 인증 계정이 이미 있으면(이전 시도 실패 등) 그대로 쓴다
  let userId: string | undefined;
  const { data: created, error } = await db.auth.admin.createUser({ phone, phone_confirm: true });
  if (created?.user) userId = created.user.id;
  else if (error && /already/i.test(error.message)) {
    const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
    userId = list?.users.find((u) => u.phone === phone)?.id;
  }
  if (!userId) return Response.json({ error: '계정을 만들지 못했습니다.' }, { status: 500 });

  const { error: pErr } = await db.from('profiles').insert({ id: userId, phone, name: v.name, role: 'hq', active: true });
  if (pErr) return Response.json({ error: '계정을 만들지 못했습니다.' }, { status: 500 });

  if (v.store) await db.from('stores').insert({ name: v.store.name, lat: v.store.lat, lng: v.store.lng });
  await audit(null, 'setup.first_hq', { table: 'profiles', id: userId }, null, { name: v.name, store: v.store?.name ?? null });
  return Response.json({ ok: true });
}

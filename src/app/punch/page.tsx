import Link from 'next/link';
import { cookies } from 'next/headers';
import { requireProfile } from '@/lib/auth';
import { currentTicket } from '@/lib/qr-server';
import { SCAN_COOKIE } from '@/lib/scan';
import { adminDb } from '@/lib/supabase/admin';
import { decidePunchType } from '@/lib/punch';
import PunchConfirm from './punch-confirm';

const ERRORS: Record<string, string> = {
  expired: 'QR 코드가 만료됐습니다. 태블릿의 QR 을 다시 찍어 주세요.',
  bad_qr: '올바른 출퇴근 QR 이 아닙니다.',
  inactive_tablet: '사용이 중지된 태블릿입니다. 점장님께 알려 주세요.',
  no_ticket: '태블릿의 QR 을 먼저 찍어 주세요. (스캔 후 5분 안에 확인해야 합니다)',
};

export default async function PunchPage({ searchParams }: PageProps<'/punch'>) {
  const sp = await searchParams;
  const error = typeof sp.error === 'string' ? sp.error : null;
  if (error) return <Message text={ERRORS[error] ?? '처리하지 못했습니다.'} />;

  const profile = await requireProfile('/punch');
  const ticket = currentTicket((await cookies()).get(SCAN_COOKIE)?.value);
  if (!ticket) return <Message text={ERRORS.no_ticket} />;

  const [{ data: store }, type] = await Promise.all([
    adminDb().from('stores').select('name').eq('id', ticket.storeId).single(),
    decidePunchType(profile.id),
  ]);

  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-5 py-10">
      <PunchConfirm name={profile.name} storeName={store?.name ?? ''} type={type} />
    </main>
  );
}

function Message({ text }: { text: string }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-5 py-10 text-center">
      <p className="text-lg font-semibold">{text}</p>
      <Link href="/me" className="btn-secondary">
        내 기록 보기
      </Link>
    </main>
  );
}

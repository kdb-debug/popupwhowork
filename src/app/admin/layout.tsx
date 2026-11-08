import { requireAdmin } from '@/lib/auth';
import { AppHeader } from '@/components/header';

export default async function AdminLayout({ children }: LayoutProps<'/admin'>) {
  const me = await requireAdmin();
  const links = [
    { href: '/admin', label: '오늘' },
    { href: '/admin/records', label: '기록' },
    { href: '/admin/schedules', label: '스케줄' },
    { href: '/admin/requests', label: '수정 요청' },
    { href: '/admin/staff', label: '직원' },
    { href: '/admin/stores', label: me.role === 'hq' ? '매장·태블릿' : '태블릿' },
    { href: '/admin/export', label: '엑셀' },
  ];
  return (
    <>
      <AppHeader name={`${me.name} (${me.role === 'hq' ? '본사' : '점장'})`} links={links} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5">{children}</main>
    </>
  );
}

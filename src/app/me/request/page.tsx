import { requireProfile } from '@/lib/auth';
import { loadStores } from '@/lib/data';
import { AppHeader } from '@/components/header';
import { kstDate } from '@/lib/time';
import RequestForm from './request-form';

export default async function RequestPage() {
  const profile = await requireProfile('/me/request');
  const stores = await loadStores();
  return (
    <>
      <AppHeader name={profile.name} links={[{ href: '/me', label: '내 기록' }]} />
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-5">
        <h1 className="mb-4 text-xl font-bold">기록 수정 요청</h1>
        <RequestForm
          today={kstDate(new Date())}
          stores={stores.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name }))}
          defaultStore={profile.store_id ?? ''}
        />
      </main>
    </>
  );
}

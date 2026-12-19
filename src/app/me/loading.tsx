import { AppHeader } from '@/components/header';
import { SkeletonCards } from '@/components/skeleton';

/** 내 기록을 불러오는 동안 바로 보여 주는 화면 */
export default function Loading() {
  return (
    <>
      <AppHeader name="" />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-5">
        <SkeletonCards count={3} />
      </main>
    </>
  );
}

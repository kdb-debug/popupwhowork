import { SkeletonLine } from '@/components/skeleton';

/** QR 을 찍은 뒤 출퇴근 확인 화면을 불러오는 동안 바로 보여 주는 화면 */
export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-5 py-10" role="status" aria-label="불러오는 중">
      <div className="card space-y-4">
        <SkeletonLine className="h-4 w-1/2" />
        <SkeletonLine className="h-8 w-3/4" />
        <SkeletonLine className="h-4 w-full" />
        <SkeletonLine className="h-12 w-full" />
      </div>
    </main>
  );
}

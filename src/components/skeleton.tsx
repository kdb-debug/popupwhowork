/** 다음 화면을 불러오는 동안 보여 주는 뼈대 (loading.tsx 공용) */
export function SkeletonLine({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-sand-soft ${className}`} />;
}

export function SkeletonCards({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-4" role="status" aria-label="불러오는 중">
      {Array.from({ length: count }, (_, i) => (
        <section key={i} className="card space-y-3">
          <SkeletonLine className="h-4 w-1/3" />
          <SkeletonLine className="h-4 w-full" />
          <SkeletonLine className="h-4 w-2/3" />
        </section>
      ))}
    </div>
  );
}

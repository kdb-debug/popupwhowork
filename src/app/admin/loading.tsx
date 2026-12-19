import { SkeletonCards } from '@/components/skeleton';

/** 관리자 메뉴를 옮길 때 위쪽 메뉴는 그대로 두고 본문만 바로 바꿔 보여 준다 */
export default function Loading() {
  return <SkeletonCards count={3} />;
}

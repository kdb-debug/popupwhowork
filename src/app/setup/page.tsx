import Link from 'next/link';
import { adminDb } from '@/lib/supabase/admin';
import SetupForm from './setup-form';

export const metadata = { title: '초기 설정' };
// 요청 때마다 계정 수를 확인한다 (빌드 시점에 정적으로 굳으면 설정 후에도 화면이 닫히지 않음)
export const dynamic = 'force-dynamic';

export default async function SetupPage() {
  const enabled = !!process.env.SETUP_SECRET;
  const { count } = await adminDb().from('profiles').select('id', { count: 'exact', head: true });
  const done = (count ?? 0) > 0;
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-10">
      <h1 className="mb-1 text-2xl font-bold">초기 설정</h1>
      {done || !enabled ? (
        <div className="mt-6 space-y-4">
          <p className="text-sm">{done ? '설정이 이미 끝났습니다. 등록된 번호로 로그인하세요.' : '초기 설정이 꺼져 있습니다. (SETUP_SECRET 환경변수 없음)'}</p>
          <Link href="/login" className="btn-primary w-full">로그인</Link>
        </div>
      ) : (
        <>
          <p className="mb-6 text-sm text-muted">첫 본사 관리자 계정을 만듭니다. 계정이 생기면 이 화면은 자동으로 닫힙니다.</p>
          <SetupForm />
        </>
      )}
    </main>
  );
}

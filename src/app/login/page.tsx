import { Suspense } from 'react';
import Link from 'next/link';
import LoginForm from './login-form';

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const sp = await searchParams;
  const adminMode = sp.mode === 'admin';
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 py-10">
      <h1 className="mb-1 text-2xl font-bold">{adminMode ? '관리자 로그인' : '근태관리'}</h1>
      <p className="mb-8 text-sm text-muted">
        {adminMode ? '본사·점장 번호로 로그인하면 관리자 화면으로 들어갑니다.' : '등록된 휴대폰 번호로 로그인하세요.'}
      </p>
      <Suspense>
        <LoginForm key={adminMode ? 'admin' : 'staff'} />
      </Suspense>
      <div className="mt-10 text-center">
        <Link href={adminMode ? '/login' : '/login?mode=admin'} className="text-sm text-muted underline underline-offset-4">
          {adminMode ? '일반 로그인으로 돌아가기' : '관리자 로그인'}
        </Link>
      </div>
    </main>
  );
}

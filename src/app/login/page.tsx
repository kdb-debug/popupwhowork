import { Suspense } from 'react';
import LoginForm from './login-form';

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 py-10">
      <h1 className="mb-1 text-2xl font-bold">근태관리</h1>
      <p className="mb-8 text-sm text-muted">등록된 휴대폰 번호로 로그인하세요.</p>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}

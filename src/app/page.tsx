import { redirect } from 'next/navigation';
import { currentProfile } from '@/lib/auth';

// 로그인한 사람은 역할과 상관없이 일반(직원) 화면으로. 관리자 화면은 '관리자 로그인'으로 들어간다.
export default async function Home() {
  const p = await currentProfile();
  redirect(p ? '/me' : '/login');
}

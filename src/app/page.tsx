import { redirect } from 'next/navigation';
import { currentProfile } from '@/lib/auth';

export default async function Home() {
  const p = await currentProfile();
  if (!p) redirect('/login');
  redirect(p.role === 'staff' ? '/me' : '/admin');
}

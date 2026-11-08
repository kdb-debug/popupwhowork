import '../../scripts/env.mjs';
import { createClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';

export const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

/** 개발 모드(SMS_PROVIDER=console)에서 sms_logs 에 남은 최신 인증번호 */
export async function latestOtp(phoneStored: string, after: Date): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const { data } = await db
      .from('sms_logs')
      .select('body, created_at')
      .eq('to_phone', phoneStored)
      .eq('kind', 'otp')
      .gte('created_at', after.toISOString())
      .order('created_at', { ascending: false })
      .limit(1);
    const m = data?.[0]?.body?.match(/(\d{6})/);
    if (m) return m[1];
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`OTP not found for ${phoneStored}`);
}

export async function login(page: Page, phone: string) {
  const stored = '82' + phone.replace(/\D/g, '').slice(1);
  if (!page.url().includes('/login')) await page.goto('/login');
  const t0 = new Date(Date.now() - 2000);
  await page.getByLabel('휴대폰 번호').fill(phone);
  await page.getByRole('button', { name: '인증번호 받기' }).click();
  const code = await latestOtp(stored, t0);
  await page.getByLabel('인증번호').fill(code);
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

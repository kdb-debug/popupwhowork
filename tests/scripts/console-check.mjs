// 관리자 화면들을 열어 브라우저 콘솔 오류를 모은다 (로컬 개발용)
import { chromium } from 'playwright';
import { db } from '../../scripts/lib.mjs';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(`${page.url()} :: ${m.text().slice(0, 300)}`));
page.on('pageerror', (e) => errors.push(`${page.url()} :: PAGEERROR ${e.message}`));
await page.goto('http://localhost:3000/login');
const t0 = new Date(Date.now() - 2000);
await page.getByLabel('휴대폰 번호').fill('010-0000-0001');
await page.getByRole('button', { name: '인증번호 받기' }).click();
let code;
for (let i = 0; i < 20 && !code; i++) {
  const { data } = await db.from('sms_logs').select('body').eq('to_phone', '821000000001').gte('created_at', t0.toISOString()).order('id', { ascending: false }).limit(1);
  code = data?.[0]?.body?.match(/\d{6}/)?.[0];
  if (!code) await new Promise((r) => setTimeout(r, 500));
}
await page.getByLabel('인증번호').fill(code);
await page.getByRole('button', { name: '로그인' }).click();
await page.waitForURL(/admin/);
for (const p of ['/admin', '/admin/records', '/admin/schedules', '/admin/requests', '/admin/staff', '/admin/stores', '/admin/export', '/me']) {
  await page.goto('http://localhost:3000' + p);
  await page.waitForLoadState('networkidle');
}
console.log(errors.length ? errors.join('\n') : 'NO CONSOLE ERRORS');
await browser.close();

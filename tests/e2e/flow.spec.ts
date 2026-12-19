import { test, expect, type Browser } from '@playwright/test';
import ExcelJS from 'exceljs';
import { db, login } from './helpers';

const GANGNAM = { latitude: 37.4981, longitude: 127.0277 }; // 강남점 반경 안
const FAR = { latitude: 37.5665, longitude: 126.978 }; // 시청 (약 8km)
const SHOTS = 'tests/e2e/screenshots';

async function phone(browser: Browser, geo?: { latitude: number; longitude: number }) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    ...(geo ? { geolocation: { ...geo, accuracy: 25 }, permissions: ['geolocation'] } : {}),
  });
  return ctx.newPage();
}

test('출퇴근 전체 흐름', async ({ browser }) => {
  // ── 1. 본사 관리자 로그인 → 강남점 태블릿 등록 코드
  const hqCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const hq = await hqCtx.newPage();
  // 일반 로그인은 관리자 번호라도 직원 화면으로 간다
  await login(hq, '010-0000-0001');
  await expect(hq).toHaveURL(/\/me$/);
  // 하단 '관리자 로그인'으로 다시 들어가면 관리자 화면
  await hq.context().clearCookies();
  await hq.goto('/login?mode=admin');
  await login(hq, '010-0000-0001');
  await expect(hq).toHaveURL(/\/admin$/);
  await hq.goto('/admin/stores');
  const pairCode = process.env.TABLET_PAIRING_CODE!;
  await expect(hq.getByText(pairCode, { exact: true })).toBeVisible();

  // ── 2. 태블릿: 공통 코드 입력 → 매장 선택 → QR 표시
  const tabCtx = await browser.newContext({ viewport: { width: 800, height: 1280 } });
  const tablet = await tabCtx.newPage();
  await tablet.goto('/tablet');
  await tablet.getByLabel('등록 코드').fill('0000');
  await tablet.getByRole('button', { name: '등록' }).click();
  await expect(tablet.getByText('등록 코드가 맞지 않습니다')).toBeVisible();
  await tablet.getByLabel('등록 코드').fill(pairCode);
  await tablet.getByRole('button', { name: '등록' }).click();
  await tablet.getByRole('button', { name: '강남점' }).click();
  await expect(tablet.getByText('강남점')).toBeVisible();
  const qr = tablet.getByTestId('qr');
  await expect(qr).toHaveAttribute('data-url', /\/c\?t=.+&c=\d{8}$/);
  await tablet.screenshot({ path: `${SHOTS}/1-tablet.png` });
  const qrUrl1 = (await qr.getAttribute('data-url'))!;

  // ── 3. 직원 A(매장 안): QR 스캔 → 로그인 → 출근
  const a = await phone(browser, GANGNAM);
  await a.goto(qrUrl1);
  await expect(a).toHaveURL(/\/login\?next=%2Fpunch/);
  await login(a, '010-2000-0001');
  await expect(a).toHaveURL(/\/punch$/);
  await expect(a.getByText('강남점 출근')).toBeVisible();
  await expect(a.getByText(/위치 확인됨/)).toBeVisible();
  await expect(a.getByRole('button', { name: '출근 확인' })).toBeEnabled();
  await a.screenshot({ path: `${SHOTS}/2-phone-confirm.png` });
  await a.getByRole('button', { name: '출근 확인' }).click();
  await expect(a.getByTestId('punch-result')).toContainText('출근');
  await a.screenshot({ path: `${SHOTS}/3-phone-done.png` });

  // ── 4. 직원 B(매장 밖, 8km): 같은 QR 로 출근 → 위치 불일치 표시
  const b = await phone(browser, FAR);
  await b.goto(qrUrl1);
  await login(b, '010-2000-0002');
  await b.getByRole('button', { name: '출근 확인' }).click();
  await expect(b.getByTestId('punch-result')).toContainText('위치 불일치');
  await b.screenshot({ path: `${SHOTS}/4-phone-outside.png` });

  // ── 4-1. 위치 권한이 없는 직원: 안내가 뜨고 출근 버튼이 막힌다 (기록 안 됨)
  const c = await phone(browser);
  await c.goto(qrUrl1);
  await login(c, '010-2000-0003');
  if (c.url().endsWith('/punch')) {
    await expect(c.getByTestId('geo-required')).toBeVisible();
    await expect(c.getByRole('button', { name: '출근 확인' })).toBeDisabled();
    // 화면을 건너뛰고 API 를 직접 불러도 위치 없이는 거절
    const r = await c.request.post('/api/attendance/punch', { data: {} });
    expect(r.status()).toBe(400);
  }

  // ── 5. 같은 QR 로 A 가 다시 찍으면 중복 처리 차단 (같은 3분 창)
  await a.goto(qrUrl1);
  if (a.url().endsWith('/punch')) {
    await a.getByRole('button', { name: /확인/ }).click();
    await expect(a.getByText(/이미 처리됐습니다/)).toBeVisible();
  }

  // ── 6. QR 이 바뀐 뒤 A 퇴근
  await expect.poll(async () => qr.getAttribute('data-url'), { timeout: 200_000 }).not.toBe(qrUrl1);
  const qrUrl2 = (await qr.getAttribute('data-url'))!;
  await a.goto(qrUrl2);
  await expect(a.getByText('강남점 퇴근')).toBeVisible();
  await a.getByRole('button', { name: '퇴근 확인' }).click();
  await expect(a.getByTestId('punch-result')).toContainText('퇴근');

  // ── 7. 만료된 QR (2분 전 코드) 거부
  const { data: tab } = await db.from('tablets').select('id').order('paired_at', { ascending: false }).limit(1).single();
  await a.goto(`/c?t=${tab!.id}&c=12345678`);
  await expect(a.getByText(/만료/)).toBeVisible();

  // ── 8. 직원 B 수정 요청
  await b.goto('/me/request');
  // 지금(KST)보다 10분 전 시각으로 요청
  const tenMinAgo = new Date(Date.now() + 9 * 3600e3 - 10 * 60e3).toISOString();
  await b.getByLabel('근무 날짜').fill(tenMinAgo.slice(0, 10));
  await b.getByLabel('실제 시각').fill(tenMinAgo.slice(11, 16));
  await b.getByRole('button', { name: '출근' }).click();
  await b.getByLabel('사유').fill('QR 이 안 찍혀서 늦게 찍었습니다');
  await b.getByRole('button', { name: '요청 보내기' }).click();
  await expect(b).toHaveURL(/\/me$/);
  await expect(b.getByText('대기')).toBeVisible();
  await b.screenshot({ path: `${SHOTS}/5-phone-me.png`, fullPage: true });

  // ── 9. 강남 점장: 요청 승인, 다른 매장은 안 보임
  const mgrCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const mgr = await mgrCtx.newPage();
  await login(mgr, '010-1000-0001');
  await mgr.goto('/admin/requests');
  await expect(mgr.getByTestId('pending-request')).toHaveCount(1);
  await mgr.getByRole('button', { name: '승인' }).click();
  await expect(mgr.getByTestId('pending-request')).toHaveCount(0);
  await mgr.goto('/admin');
  await expect(mgr.getByTestId('store-강남점')).toBeVisible();
  await expect(mgr.getByTestId('store-홍대점')).toHaveCount(0);

  // ── 10. 본사 대시보드: 위치 불일치 표시
  await hq.goto('/admin');
  await expect(hq.getByText('확인 필요한 출퇴근')).toBeVisible();
  await expect(hq.locator('table').getByText('위치 불일치')).toBeVisible();
  // 수정 요청으로 바로잡은 출근은 QR 출근과 합쳐져 한 줄로 보인다
  await expect(hq.locator('section', { hasText: '근태 이상' }).getByRole('cell', { name: '정알바' })).toHaveCount(1);
  await hq.screenshot({ path: `${SHOTS}/6-admin-today.png`, fullPage: true });
  await hq.goto('/admin/records');
  await hq.screenshot({ path: `${SHOTS}/7-admin-records.png`, fullPage: true });
  await hq.goto('/admin/schedules');
  await hq.screenshot({ path: `${SHOTS}/8-admin-schedules.png`, fullPage: true });

  // ── 11. 월별 엑셀
  const month = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
  const res = await hq.request.get(`/api/admin/export?month=${month}`);
  expect(res.status()).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await res.body()) as unknown as ArrayBuffer);
  const detail = wb.getWorksheet('일자별 상세')!;
  const names = detail.getColumn(3).values.filter(Boolean);
  expect(names).toContain('최직원');
  expect(names).toContain('정알바');
  // 점장은 다른 매장 엑셀을 못 받는다
  const { data: hongdae } = await db.from('stores').select('id').eq('name', '홍대점').single();
  expect((await mgr.request.get(`/api/admin/export?month=${month}&store=${hongdae!.id}`)).status()).toBe(403);

  // ── 12. DB 확인: 원본 기록 + 보정 기록, 플래그
  const { data: evs } = await db.from('attendance_events').select('type, source, geo_status, flags, profiles!attendance_events_user_id_fkey(name)').order('created_at');
  const summary = (evs ?? []).map((e) => `${(e.profiles as unknown as { name: string }).name}:${e.type}:${e.source}:${e.geo_status}`);
  expect(summary).toEqual(['최직원:in:qr:ok', '정알바:in:qr:outside', '최직원:out:qr:ok', '정알바:in:correction:none']);
  const { count: fails } = await db.from('attendance_failed').select('id', { count: 'exact', head: true });
  expect(fails).toBeGreaterThanOrEqual(1);
});

test('직원은 관리자 화면·API 에 접근할 수 없다', async ({ browser }) => {
  const p = await phone(browser);
  await login(p, '010-2000-0003');
  await p.goto('/admin');
  await expect(p).toHaveURL(/\/me$/);
  expect((await p.request.get('/api/admin/export?month=2026-11')).status()).toBe(403);
  // 공개 키로 테이블 직접 조회 → RLS 로 빈 결과
  const r = await p.request.get(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/profiles?select=*`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
  });
  expect(await r.json()).toEqual([]);
});

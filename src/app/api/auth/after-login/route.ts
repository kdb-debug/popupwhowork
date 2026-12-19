import { after } from 'next/server';
import { apiProfile } from '@/lib/auth';
import { readDevice, touchDevice, alertManagers } from '@/lib/device';

/** 로그인 직후: 권한만 확인하고 바로 응답한다. 기기 기록과 새 기기 알림은 응답 뒤에 처리한다. */
export async function POST(req: Request) {
  const { mode } = (await req.json().catch(() => ({}))) as { mode?: string };
  const adminMode = mode === 'admin';
  const p = await apiProfile();
  if (!p) return Response.json({ error: '등록되지 않았거나 사용이 중지된 번호입니다' }, { status: 403 });
  if (adminMode && p.role === 'staff') return Response.json({ error: '관리자 권한이 없는 번호입니다. 일반 로그인을 이용해 주세요.' }, { status: 403 });
  const { deviceId, ua } = await readDevice();
  if (deviceId) {
    after(async () => {
      try {
        const { isNew } = await touchDevice(p.id, deviceId, ua);
        if (isNew && p.store_id && p.role === 'staff') {
          await alertManagers(p.store_id, `newdev-login:${p.id}:${deviceId}`, `[근태] ${p.name}님이 새 기기로 로그인했습니다.`);
        }
      } catch (e) {
        console.error('[after-login] 기기 기록 실패', e);
      }
    });
  }
  // 일반 로그인은 같은 번호라도 일반 화면, 관리자 로그인일 때만 관리자 화면
  const home = adminMode ? '/admin' : '/me';
  return Response.json({ home, name: p.name });
}

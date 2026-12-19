import { describe, it, expect } from 'vitest';
import { loginRedirectFor } from '@/lib/login-gate';

const q = (s = '') => new URLSearchParams(s);

describe('로그아웃 상태 요청을 로그인으로 보내는 주소', () => {
  it('내 기록과 하위 화면은 돌아올 주소를 붙인다', () => {
    expect(loginRedirectFor('/me', q())).toBe('/login?next=%2Fme');
    expect(loginRedirectFor('/me/request', q())).toBe('/login?next=%2Fme%2Frequest');
  });

  it('관리자 화면은 관리자 로그인으로 보낸다', () => {
    expect(loginRedirectFor('/admin', q())).toBe('/login?mode=admin');
    expect(loginRedirectFor('/admin/records', q('user=1'))).toBe('/login?mode=admin');
  });

  it('출퇴근 화면은 로그인 후 다시 출퇴근으로 돌아온다', () => {
    expect(loginRedirectFor('/punch', q())).toBe('/login?next=%2Fpunch');
  });

  it('QR 오류 안내는 로그인 없이 보여 준다', () => {
    expect(loginRedirectFor('/punch', q('error=expired'))).toBeNull();
  });

  it('나머지 주소는 그대로 둔다', () => {
    for (const p of ['/', '/login', '/c', '/tablet', '/setup', '/api/attendance/punch', '/meeting', '/administrator', '/punch/x']) {
      expect(loginRedirectFor(p, q())).toBeNull();
    }
  });
});

import { describe, expect, it } from 'vitest';
import { resolvePublic, resolveSecret } from '@/lib/supabase/env';

const SYD = 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co';
const SEL = 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co';

describe('resolvePublic', () => {
  it('직접 넣은 값이 없으면 연동 값(anon 우선)', () => {
    expect(resolvePublic({ url: SYD, anonKey: 'anon', publishableKey: 'sb_publishable_x' })).toEqual({ url: SYD, key: 'anon' });
  });
  it('연동이 새 키 이름만 주면 publishable 을 쓴다', () => {
    expect(resolvePublic({ url: SYD, publishableKey: 'sb_publishable_x' })).toEqual({ url: SYD, key: 'sb_publishable_x' });
  });
  it('직접 넣은 주소가 있으면 직접 넣은 묶음만 쓴다', () => {
    expect(resolvePublic({ appUrl: SEL, appKey: 'sb_publishable_new', url: SYD, anonKey: 'anon' })).toEqual({
      url: SEL,
      key: 'sb_publishable_new',
    });
  });
  it('직접 넣은 주소만 있고 키가 없으면 옛 키와 섞지 않고 멈춘다', () => {
    expect(() => resolvePublic({ appUrl: SEL, url: SYD, anonKey: 'anon' })).toThrow('NEXT_PUBLIC_APP_SUPABASE_KEY');
  });
  it('아무것도 없으면 멈춘다', () => {
    expect(() => resolvePublic({})).toThrow('NEXT_PUBLIC_SUPABASE_URL');
    expect(() => resolvePublic({ url: SYD })).toThrow('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  });
});

describe('resolveSecret', () => {
  it('연동 값: service_role 우선, 없으면 secret', () => {
    expect(resolveSecret({ serviceRoleKey: 'srk', secretKey: 'sb_secret_x' })).toBe('srk');
    expect(resolveSecret({ secretKey: 'sb_secret_x' })).toBe('sb_secret_x');
  });
  it('직접 넣은 주소가 있으면 직접 넣은 비밀키만', () => {
    expect(resolveSecret({ appUrl: SEL, appSecret: 'sb_secret_new', serviceRoleKey: 'srk' })).toBe('sb_secret_new');
    expect(() => resolveSecret({ appUrl: SEL, serviceRoleKey: 'srk' })).toThrow('APP_SUPABASE_SECRET_KEY');
  });
});

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  TABLES,
  bearerMatchesHash,
  cronBlocked,
  destructiveBlocked,
  fingerprintSql,
  ident,
  insertSql,
  insertableColumns,
  refFromApiUrl,
  refFromDbUrl,
  safeError,
} from '@/lib/migrate/plan';

const OLD = 'a'.repeat(20);
const NEW = 'b'.repeat(20);

describe('refFromDbUrl', () => {
  it('pooler 주소는 사용자명에서 ref 를 찾는다', () => {
    expect(refFromDbUrl(`postgres://postgres.${OLD}:pw@aws-0-ap-southeast-2.pooler.supabase.com:5432/postgres?sslmode=require`)).toBe(OLD);
  });
  it('직접 접속 주소는 호스트에서 찾는다', () => {
    expect(refFromDbUrl(`postgresql://postgres:pw@db.${NEW}.supabase.co:5432/postgres`)).toBe(NEW);
  });
  it('모르는 형식이나 빈 값은 null', () => {
    expect(refFromDbUrl('postgres://postgres:pw@localhost:5432/postgres')).toBeNull();
    expect(refFromDbUrl(undefined)).toBeNull();
    expect(refFromDbUrl('not a url')).toBeNull();
  });
});

describe('refFromApiUrl', () => {
  it('https://<ref>.supabase.co 에서 ref', () => {
    expect(refFromApiUrl(`https://${OLD}.supabase.co`)).toBe(OLD);
    expect(refFromApiUrl('https://example.com')).toBeNull();
  });
});

describe('destructiveBlocked', () => {
  it('앱이 원본을 쓰고 대상이 다르면 허용', () => {
    expect(destructiveBlocked({ app: OLD, source: OLD, target: NEW })).toBeNull();
  });
  it('전환 뒤(앱이 대상을 씀)에는 막는다', () => {
    expect(destructiveBlocked({ app: NEW, source: OLD, target: NEW })).toMatch(/대상이 지금 앱이 쓰는 DB/);
    expect(destructiveBlocked({ app: NEW, source: NEW, target: NEW })).toMatch(/같은 DB/);
  });
  it('원본이 앱 DB 가 아니거나 확인이 안 되면 막는다', () => {
    expect(destructiveBlocked({ app: OLD, source: 'x'.repeat(20), target: NEW })).toMatch(/원본이/);
    expect(destructiveBlocked({ app: OLD, source: null, target: NEW })).toMatch(/확인할 수 없/);
  });
});

describe('cronBlocked', () => {
  it('원본과 대상이 다를 때만', () => {
    expect(cronBlocked({ app: OLD, source: OLD, target: NEW })).toBeNull();
    expect(cronBlocked({ app: NEW, source: NEW, target: NEW })).not.toBeNull();
  });
});

describe('SQL 만들기', () => {
  it('인증 계정을 공개 표보다 먼저, 외래키 순서로 복사한다', () => {
    const order = TABLES.map((t) => `${t.schema}.${t.table}`);
    expect(order.slice(0, 2)).toEqual(['auth.users', 'auth.identities']);
    expect(order.indexOf('public.profiles')).toBeLessThan(order.indexOf('public.attendance_events'));
    expect(order.indexOf('public.correction_requests')).toBeLessThan(order.indexOf('public.attendance_events'));
    expect(order).toHaveLength(15);
  });
  it('생성 컬럼과 원본에 없는 컬럼은 넣지 않는다', () => {
    expect(
      insertableColumns(
        ['id', 'phone', 'confirmed_at', 'old_only'],
        [
          { name: 'id', generated: false },
          { name: 'phone', generated: false },
          { name: 'confirmed_at', generated: true },
          { name: 'new_only', generated: false },
        ],
      ),
    ).toEqual(['id', 'phone']);
  });
  it('insert·비교 SQL', () => {
    expect(insertSql('public', 'audit_logs', ['id', 'action'])).toBe(
      'insert into "public"."audit_logs" ("id", "action") overriding system value select "id", "action" from json_populate_recordset(null::"public"."audit_logs", $1::json)',
    );
    expect(fingerprintSql('auth', 'users', ['id'])).toContain('row("id")::text');
  });
  it('이상한 이름은 거부', () => {
    expect(() => ident('users; drop table x')).toThrow();
  });
  it('오류 문구에서 접속 주소를 가린다', () => {
    expect(safeError(new Error('connect failed postgres://postgres.abc:secret@host:5432/db now'))).toBe('connect failed [주소] now');
  });
});

describe('bearerMatchesHash', () => {
  const key = 'k'.repeat(40);
  const hash = createHash('sha256').update(key).digest('hex');
  it('맞는 키만 통과', () => {
    expect(bearerMatchesHash(`Bearer ${key}`, hash)).toBe(true);
    expect(bearerMatchesHash(`Bearer ${'x'.repeat(40)}`, hash)).toBe(false);
    expect(bearerMatchesHash(key, hash)).toBe(false);
    expect(bearerMatchesHash(null, hash)).toBe(false);
  });
  it('짧은 키는 해시가 맞아도 거부', () => {
    const short = 'short-key';
    expect(bearerMatchesHash(`Bearer ${short}`, createHash('sha256').update(short).digest('hex'))).toBe(false);
  });
  it('해시가 없거나 형식이 틀리면 거부', () => {
    expect(bearerMatchesHash(`Bearer ${key}`, undefined)).toBe(false);
    expect(bearerMatchesHash(`Bearer ${key}`, hash.toUpperCase())).toBe(false);
    expect(bearerMatchesHash(`Bearer ${key}`, hash.slice(0, 62))).toBe(false);
  });
});

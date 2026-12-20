/**
 * DB 이전(시드니 → 서울)용 순수 함수. 접속과 실행은 run.ts 가 한다.
 * 이전이 끝나면 이 폴더와 /api/ops/migrate-db 를 함께 지운다.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

export const ACTIONS = ['schema', 'copy', 'verify', 'cron-stop-source', 'cron-start-target', 'cron-rollback'] as const;
export type Action = (typeof ACTIONS)[number];

/** 복사 순서(외래키 순). 인증 계정을 먼저 넣어야 profiles 가 붙는다. */
export const TABLES: ReadonlyArray<{ schema: 'auth' | 'public'; table: string }> = [
  { schema: 'auth', table: 'users' },
  { schema: 'auth', table: 'identities' },
  ...[
    'stores',
    'profiles',
    'tablets',
    'tablet_pairing_codes',
    'devices',
    'schedules',
    'correction_requests',
    'attendance_events',
    'attendance_failed',
    'audit_logs',
    'sms_logs',
    'notifications',
    'app_config',
  ].map((table) => ({ schema: 'public' as const, table })),
];

/** 번호가 자동으로 붙는 표: 복사 뒤 다음 번호를 맞춘다 */
export const IDENTITY_COLUMNS: ReadonlyArray<{ table: string; column: string }> = [
  { table: 'audit_logs', column: 'id' },
  { table: 'sms_logs', column: 'id' },
];

const REF = /^[a-z0-9]{20}$/;

/** Postgres 접속 주소에서 Supabase 프로젝트 ref 를 찾는다. pooler 는 사용자명 postgres.<ref>, 직접 접속은 db.<ref>.supabase.co */
export function refFromDbUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const user = decodeURIComponent(u.username);
    const dot = user.lastIndexOf('.');
    if (dot > 0 && REF.test(user.slice(dot + 1))) return user.slice(dot + 1);
    const host = /^db\.([a-z0-9]{20})\.supabase\.co$/.exec(u.hostname);
    return host ? host[1] : null;
  } catch {
    return null;
  }
}

/** API 주소(https://<ref>.supabase.co)에서 ref 를 찾는다 */
export function refFromApiUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const m = /^([a-z0-9]{20})\.supabase\.co$/.exec(new URL(url).hostname);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export type Refs = { app: string | null; source: string | null; target: string | null };

/**
 * 대상 DB 를 비우고 다시 채우는 작업의 안전장치.
 * '앱이 지금 쓰는 DB 가 원본이고, 대상은 그와 다른 DB' 일 때만 허용한다.
 * 전환 뒤(앱이 서울 DB 를 쓰면)에는 자동으로 막힌다.
 */
export function destructiveBlocked(refs: Refs): string | null {
  if (!refs.app || !refs.source || !refs.target) return '프로젝트를 확인할 수 없습니다';
  if (refs.source === refs.target) return '원본과 대상이 같은 DB 입니다';
  if (refs.target === refs.app) return '대상이 지금 앱이 쓰는 DB 입니다';
  if (refs.source !== refs.app) return '원본이 지금 앱이 쓰는 DB 가 아닙니다';
  return null;
}

/** 정기 작업(cron) 전환은 원본과 대상이 다를 때만 */
export function cronBlocked(refs: Refs): string | null {
  if (!refs.source || !refs.target) return '프로젝트를 확인할 수 없습니다';
  if (refs.source === refs.target) return '원본과 대상이 같은 DB 입니다';
  return null;
}

export function ident(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`허용되지 않는 이름: ${name}`);
  return `"${name}"`;
}

export type Column = { name: string; generated: boolean };

/** 원본에도 있고, 대상에 직접 넣을 수 있는(생성 컬럼이 아닌) 컬럼 */
export function insertableColumns(sourceColumns: string[], targetColumns: Column[]): string[] {
  const source = new Set(sourceColumns);
  return targetColumns.filter((c) => !c.generated && source.has(c.name)).map((c) => c.name);
}

/** JSON 배열($1)을 표의 행으로 바꿔 넣는 SQL. 자동 번호 컬럼도 원본 값을 그대로 쓴다 */
export function insertSql(schema: string, table: string, columns: string[]): string {
  const t = `${ident(schema)}.${ident(table)}`;
  const list = columns.map(ident).join(', ');
  return `insert into ${t} (${list}) overriding system value select ${list} from json_populate_recordset(null::${t}, $1::json)`;
}

/** 원본과 대상을 비교할 행 수·해시 SQL (같은 컬럼만, 순서 무관) */
export function fingerprintSql(schema: string, table: string, columns: string[]): string {
  const t = `${ident(schema)}.${ident(table)}`;
  const row = columns.length ? `row(${columns.map(ident).join(', ')})::text` : `''`;
  return `select count(*)::int as n, md5(coalesce(string_agg(r, '|' order by r), '')) as h from (select ${row} as r from ${t}) s`;
}

/** 오류 문구에 접속 주소가 섞여 나가지 않게 한다 */
export function safeError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/postgres(?:ql)?:\/\/\S+/gi, '[주소]').slice(0, 300);
}

/**
 * 키 자체는 Vercel 에 두지 않고 SHA-256 해시(16진수 64자)만 둔다.
 * 해시가 새어도 키를 알 수 없고, 키는 32자 이상이어야 한다.
 */
export function bearerMatchesHash(authorization: string | null | undefined, hashHex: string | undefined): boolean {
  if (!hashHex || !/^[0-9a-f]{64}$/.test(hashHex)) return false;
  const m = /^Bearer (\S{32,})$/.exec(authorization ?? '');
  if (!m) return false;
  return timingSafeEqual(createHash('sha256').update(m[1]).digest(), Buffer.from(hashHex, 'hex'));
}

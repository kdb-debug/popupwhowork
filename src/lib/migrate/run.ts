import 'server-only';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { IDENTITY_COLUMNS, TABLES, fingerprintSql, ident, insertSql, insertableColumns, type Column } from './plan';

const PAGE = 1000;
const CRON_JOB = 'attendance-tick';

/** Postgres 접속. 주소의 sslmode 가 아래 ssl 설정을 덮어쓰지 않게 빼고, disable 일 때만(로컬 시험) 암호화를 끈다 */
export function connect(url: string): Client {
  const u = new URL(url);
  const sslmode = u.searchParams.get('sslmode');
  u.searchParams.delete('sslmode');
  return new Client({
    connectionString: u.toString(),
    // Supabase pooler 인증서는 Node 기본 CA 목록에 없다. 이전 작업 동안만 쓰는 연결이라 암호화만 한다.
    ssl: sslmode === 'disable' ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 10_000,
    query_timeout: 45_000,
    application_name: 'popupwhowork-migrate',
  });
}

async function columns(c: Client, schema: string, table: string): Promise<Column[]> {
  const r = await c.query<Column>(
    `select column_name as name, is_generated = 'ALWAYS' as generated
       from information_schema.columns
      where table_schema = $1 and table_name = $2
      order by ordinal_position`,
    [schema, table],
  );
  return r.rows;
}

/** 대상에 표가 없을 때만 마이그레이션 SQL 을 순서대로 적용한다 */
export async function applySchema(target: Client): Promise<{ applied: string[]; skipped: boolean }> {
  const r = await target.query<{ yes: boolean }>(`select to_regclass('public.stores') is not null as yes`);
  if (r.rows[0].yes) return { applied: [], skipped: true };
  const dir = join(process.cwd(), 'supabase', 'migrations');
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  await target.query('begin');
  try {
    for (const f of files) await target.query(readFileSync(join(dir, f), 'utf8'));
    await target.query('commit');
  } catch (e) {
    await target.query('rollback').catch(() => {});
    throw e;
  }
  return { applied: files, skipped: false };
}

/** 전환 전까지 대상의 정기 작업은 멈춰 두고, 서비스 키가 표를 쓸 수 있게 한다 */
export async function prepareTarget(target: Client): Promise<{ cronStopped: number }> {
  const cronStopped = await cronStop(target);
  await target.query(
    `grant usage on schema public to service_role;
     grant all on all tables in schema public to service_role;
     grant all on all sequences in schema public to service_role;
     notify pgrst, 'reload schema'`,
  );
  return { cronStopped };
}

/**
 * 원본 전체를 한 시점(스냅샷)으로 읽어, 대상을 비우고 같은 id 그대로 넣는다.
 * 대상 쪽은 한 트랜잭션이라 중간에 실패하면 아무것도 바뀌지 않는다.
 */
export async function copyAll(source: Client, target: Client): Promise<{ table: string; rows: number }[]> {
  type Plan = { schema: string; table: string; cols: string[]; pages: string[] };
  const plans: Plan[] = [];
  await source.query('begin isolation level repeatable read read only');
  try {
    for (const { schema, table } of TABLES) {
      const sourceCols = (await columns(source, schema, table)).map((c) => c.name);
      const targetCols = await columns(target, schema, table);
      if (!sourceCols.length) throw new Error(`원본에 ${schema}.${table} 표가 없습니다`);
      if (!targetCols.length) throw new Error(`대상에 ${schema}.${table} 표가 없습니다`);
      const pages: string[] = [];
      for (let offset = 0; ; offset += PAGE) {
        const r = await source.query<{ rows: string; n: number }>(
          `select coalesce(json_agg(t), '[]'::json)::text as rows, count(*)::int as n
             from (select * from ${ident(schema)}.${ident(table)} order by ctid limit ${PAGE} offset ${offset}) t`,
        );
        if (r.rows[0].n > 0) pages.push(r.rows[0].rows);
        if (r.rows[0].n < PAGE) break;
      }
      plans.push({ schema, table, cols: insertableColumns(sourceCols, targetCols), pages });
    }
  } finally {
    await source.query('rollback').catch(() => {});
  }

  await target.query('begin');
  try {
    // 비우기는 외래키 연쇄 삭제가 동작하도록 replica 모드 전에 한다
    const publicTables = TABLES.filter((t) => t.schema === 'public')
      .map((t) => `public.${ident(t.table)}`)
      .join(', ');
    await target.query(`truncate ${publicTables} restart identity cascade`);
    await target.query('delete from auth.identities');
    await target.query('delete from auth.users');
    // 넣는 동안은 트리거·외래키 검사를 끈다 (Supabase 공식 이전 가이드와 같은 방식)
    await target.query('set local session_replication_role = replica');
    const counts: { table: string; rows: number }[] = [];
    for (const p of plans) {
      let rows = 0;
      for (const page of p.pages) rows += (await target.query(insertSql(p.schema, p.table, p.cols), [page])).rowCount ?? 0;
      counts.push({ table: `${p.schema}.${p.table}`, rows });
    }
    for (const { table, column } of IDENTITY_COLUMNS) {
      await target.query(
        `select setval(pg_get_serial_sequence('public.${table}', '${column}'),
                       coalesce((select max(${ident(column)}) from public.${ident(table)}), 0) + 1, false)`,
      );
    }
    await target.query('commit');
    return counts;
  } catch (e) {
    await target.query('rollback').catch(() => {});
    throw e;
  }
}

export type VerifyResult = {
  tables: { table: string; source: number; target: number; same: boolean }[];
  allSame: boolean;
  serviceRoleMissing: number;
  cron: { source: number; target: number };
};

/** 표마다 행 수와 내용 해시(같은 컬럼만)를 비교한다. 값 자체는 돌려주지 않는다 */
export async function verifyAll(source: Client, target: Client): Promise<VerifyResult> {
  const tables: VerifyResult['tables'] = [];
  for (const { schema, table } of TABLES) {
    const sourceCols = (await columns(source, schema, table)).map((c) => c.name);
    const cols = insertableColumns(sourceCols, await columns(target, schema, table));
    const sql = fingerprintSql(schema, table, cols);
    const a = (await source.query<{ n: number; h: string }>(sql)).rows[0];
    const b = (await target.query<{ n: number; h: string }>(sql)).rows[0];
    tables.push({ table: `${schema}.${table}`, source: a.n, target: b.n, same: a.n === b.n && a.h === b.h });
  }
  const priv = await target.query<{ missing: number }>(
    `select count(*)::int as missing
       from information_schema.tables t
      where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
        and not has_table_privilege('service_role', format('%I.%I', t.table_schema, t.table_name), 'select,insert,update,delete')`,
  );
  return {
    tables,
    allSame: tables.every((t) => t.same),
    serviceRoleMissing: priv.rows[0].missing,
    cron: { source: await cronCount(source), target: await cronCount(target) },
  };
}

async function cronCount(c: Client): Promise<number> {
  const r = await c.query<{ n: number }>(`select count(*)::int as n from cron.job where jobname = $1 and active`, [CRON_JOB]);
  return r.rows[0].n;
}

/** 5분 정기 작업 해제. 해제한 개수를 돌려준다 */
export async function cronStop(c: Client): Promise<number> {
  const r = await c.query(`select cron.unschedule(jobid) from cron.job where jobname = $1`, [CRON_JOB]);
  return r.rowCount ?? 0;
}

/** 5분 정기 작업 등록(이미 있으면 그대로). 등록 뒤 개수를 돌려준다 */
export async function cronStart(c: Client): Promise<number> {
  if ((await cronCount(c)) === 0) {
    await c.query(`select cron.schedule($1, '*/5 * * * *', 'select public.run_cron_tick()')`, [CRON_JOB]);
  }
  return cronCount(c);
}

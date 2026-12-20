import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';
import { applySchema, connect, copyAll, cronStart, cronStop, prepareTarget, verifyAll } from '@/lib/migrate/run';

/**
 * 실제 Postgres 두 개로 DB 이전을 시험한다. 평소에는 건너뛴다.
 * MIGRATE_TEST_SOURCE_URL(스키마·데이터가 있는 DB)과 MIGRATE_TEST_TARGET_URL(auth 스키마만 있는 빈 DB)을 주면 실행된다.
 * 두 DB 에는 pg_cron·pg_net 이름의 확장과 anon·authenticated·service_role 역할이 있어야 한다.
 */
const SOURCE = process.env.MIGRATE_TEST_SOURCE_URL;
const TARGET = process.env.MIGRATE_TEST_TARGET_URL;

describe.skipIf(!SOURCE || !TARGET)('DB 이전 (실제 Postgres)', () => {
  let source: Client;
  let target: Client;

  beforeAll(async () => {
    source = connect(SOURCE!);
    target = connect(TARGET!);
    await Promise.all([source.connect(), target.connect()]);
  });
  afterAll(async () => {
    await Promise.all([source?.end(), target?.end()]);
  });

  it('빈 대상에 스키마를 만들고, 정기 작업은 멈춰 둔다', async () => {
    const first = await applySchema(target);
    expect(first.skipped).toBe(false);
    expect(first.applied.length).toBeGreaterThan(0);
    expect((await applySchema(target)).skipped).toBe(true);
    expect(await prepareTarget(target)).toEqual({ cronStopped: 1 });
  });

  it('모든 표를 같은 값으로 복사한다', async () => {
    const copied = await copyAll(source, target);
    expect(copied.find((c) => c.table === 'auth.users')?.rows).toBeGreaterThan(0);
    const check = await verifyAll(source, target);
    expect(check.tables.filter((t) => !t.same)).toEqual([]);
    expect(check.allSame).toBe(true);
    expect(check.serviceRoleMissing).toBe(0);
    expect(check.cron).toEqual({ source: 1, target: 0 });
  });

  it('생성 컬럼은 대상에서 다시 계산되고, 대상에만 있는 컬럼은 기본값', async () => {
    const r = await target.query(
      `select count(*)::int as n, count(*) filter (where confirmed_at = phone_confirmed_at)::int as ok,
              count(*) filter (where new_only = 'x')::int as defaulted
         from auth.users`,
    );
    expect(r.rows[0].ok).toBe(r.rows[0].n);
    expect(r.rows[0].defaulted).toBe(r.rows[0].n);
    const sessions = await target.query(`select count(*)::int as n from auth.sessions`);
    expect(sessions.rows[0].n).toBe(0);
  });

  it('자동 번호는 원본의 다음 번호부터 이어진다', async () => {
    const max = (await source.query(`select coalesce(max(id), 0)::int as m from public.audit_logs`)).rows[0].m;
    await target.query('begin');
    const next = await target.query(`insert into public.audit_logs (action) values ('test') returning id::int`);
    await target.query('rollback');
    expect(next.rows[0].id).toBe(max + 1);
  });

  it('다시 실행해도 같은 결과(대상을 비우고 다시 채움)', async () => {
    await target.query(`insert into public.notifications (key) values ('only-in-target')`);
    await copyAll(source, target);
    expect((await verifyAll(source, target)).allSame).toBe(true);
  });

  it('정기 작업을 대상에서 켜고 끌 수 있다', async () => {
    expect(await cronStart(target)).toBe(1);
    expect(await cronStart(target)).toBe(1);
    expect(await cronStop(target)).toBe(1);
    expect(await cronStop(target)).toBe(0);
  });
});

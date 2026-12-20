import type { Client } from 'pg';
import { z } from 'zod';
import { ACTIONS, bearerMatchesHash, cronBlocked, destructiveBlocked, refFromApiUrl, refFromDbUrl, safeError } from '@/lib/migrate/plan';
import { applySchema, connect, copyAll, cronStart, cronStop, prepareTarget, verifyAll } from '@/lib/migrate/run';
import { supabasePublic } from '@/lib/supabase/env';

/**
 * 임시: 근태 DB 이전(시드니 → 서울). 접속 주소는 Vercel 환경변수에만 있고 응답에는 표 이름과 개수만 나간다.
 * - 원본: 지금 앱이 쓰는 DB (Supabase 연동의 POSTGRES_URL_NON_POOLING, 안 되면 POSTGRES_URL)
 * - 대상: SEOUL_DATABASE_URL
 * 대상을 비우는 작업(schema·copy)은 앱이 아직 원본을 쓰는 동안에만 된다. 이전이 끝나면 이 파일을 지운다.
 * 호출: Authorization: Bearer <키>. Vercel 에는 키의 SHA-256 만 MIGRATE_SECRET_SHA256 으로 둔다.
 */
export const maxDuration = 60;

const Body = z.object({ action: z.enum(ACTIONS) });

/** 앱이 지금 쓰는 Supabase 주소. 직접 넣은 값이 있으면 그쪽이다. */
function appUrl() {
  try {
    return supabasePublic().url;
  } catch {
    return undefined;
  }
}

export async function POST(req: Request) {
  const hash = process.env.MIGRATE_SECRET_SHA256;
  if (!hash) return new Response('not found', { status: 404 });
  if (!bearerMatchesHash(req.headers.get('authorization'), hash)) return new Response('unauthorized', { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: `action: ${ACTIONS.join(' | ')}` }, { status: 400 });
  const { action } = parsed.data;

  const targetUrl = process.env.SEOUL_DATABASE_URL;
  const candidates: [string, string | undefined][] = [
    ['POSTGRES_URL_NON_POOLING', process.env.POSTGRES_URL_NON_POOLING],
    ['POSTGRES_URL', process.env.POSTGRES_URL],
  ];
  const sources = candidates.filter((s): s is [string, string] => !!s[1]);
  const refs = {
    app: refFromApiUrl(appUrl()),
    source: refFromDbUrl(sources[0]?.[1]),
    target: refFromDbUrl(targetUrl),
  };
  if (!targetUrl) return Response.json({ error: 'SEOUL_DATABASE_URL 이 없습니다', refs }, { status: 400 });

  const blocked =
    action === 'schema' || action === 'copy'
      ? destructiveBlocked(refs)
      : action === 'cron-stop-source' || action === 'cron-rollback'
        ? cronBlocked(refs)
        : null;
  if (blocked) return Response.json({ error: blocked, refs }, { status: 409 });

  const started = Date.now();
  const target = connect(targetUrl);
  let source: Client | null = null;
  let sourceVar: string | null = null;
  try {
    await target.connect();
    if (action !== 'schema' && action !== 'cron-start-target') {
      for (const [name, url] of sources) {
        const c = connect(url);
        try {
          await c.connect();
          source = c;
          sourceVar = name;
          break;
        } catch (e) {
          console.error('[migrate-db] 원본 접속 실패', name, safeError(e));
          await c.end().catch(() => {});
        }
      }
      if (!source) throw new Error('원본 DB 에 접속하지 못했습니다');
    }

    let result: unknown;
    switch (action) {
      case 'schema':
        result = { ...(await applySchema(target)), ...(await prepareTarget(target)) };
        break;
      case 'copy':
        result = { copied: await copyAll(source!, target), check: await verifyAll(source!, target) };
        break;
      case 'verify':
        result = await verifyAll(source!, target);
        break;
      case 'cron-stop-source':
        result = { sourceStopped: await cronStop(source!) };
        break;
      case 'cron-start-target':
        result = { targetJobs: await cronStart(target) };
        break;
      case 'cron-rollback':
        result = { targetStopped: await cronStop(target), sourceJobs: await cronStart(source!) };
        break;
    }
    console.log('[migrate-db]', action, 'ok', Date.now() - started, 'ms');
    return Response.json({ ok: true, action, refs, sourceVar, ms: Date.now() - started, result });
  } catch (e) {
    console.error('[migrate-db]', action, safeError(e));
    return Response.json({ ok: false, action, refs, sourceVar, error: safeError(e) }, { status: 500 });
  } finally {
    await Promise.all([target.end().catch(() => {}), source?.end().catch(() => {})]);
  }
}

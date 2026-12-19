// 솔라피 문자 중계 서버 (Google Cloud Run, 서울 리전 + Cloud NAT 고정 IP)
// POST /send  헤더: x-relay-ts, x-relay-signature  본문: {"to":"010...","text":"..."}
import { createServer } from 'node:http';
import { SolapiMessageService } from 'solapi';
import { verifyRelay, toSmsNumber } from './sign.mjs';

const env = (k) => (process.env[k] ?? '').trim();
const SECRET = env('RELAY_SECRET');
const FROM = toSmsNumber(env('SOLAPI_SENDER'));
const solapi = new SolapiMessageService(env('SOLAPI_API_KEY'), env('SOLAPI_API_SECRET'));

function reply(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function shortError(e) {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.length > 400 ? '…' + msg.slice(-400) : msg;
}

const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/healthz') return reply(res, 200, { ok: true });
  if (req.method !== 'POST' || req.url !== '/send') return reply(res, 404, { ok: false, error: 'not_found' });

  let body = '';
  let tooBig = false;
  req.setEncoding('utf8');
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 8192) { tooBig = true; req.destroy(); }
  });
  req.on('end', async () => {
    if (tooBig) return;
    if (!verifyRelay(SECRET, req.headers['x-relay-ts'], body, req.headers['x-relay-signature'])) {
      return reply(res, 401, { ok: false, error: 'bad_signature' });
    }
    let msg;
    try { msg = JSON.parse(body); } catch { return reply(res, 400, { ok: false, error: 'bad_json' }); }
    const to = toSmsNumber(msg?.to);
    const text = typeof msg?.text === 'string' ? msg.text : '';
    if (!/^01\d{8,9}$/.test(to) || !text || text.length > 1000) return reply(res, 400, { ok: false, error: 'bad_request' });
    if (!FROM) return reply(res, 500, { ok: false, error: 'SOLAPI_SENDER(발신번호)가 설정되지 않았습니다' });
    try {
      await solapi.send({ to, from: FROM, text });
      reply(res, 200, { ok: true });
    } catch (e) {
      const error = shortError(e);
      console.error('[relay] 발송 실패', error);
      reply(res, 502, { ok: false, error });
    }
  });
});

server.listen(Number(process.env.PORT ?? 8080), () => console.log('[relay] listening'));

import { db } from '../../scripts/lib.mjs';
import crypto from 'node:crypto';
import * as OTPAuth from 'otpauth';
const { data: store } = await db.from('stores').select('id').eq('name','강남점').single();
const code = String(crypto.randomInt(100000, 999999));
await db.from('tablet_pairing_codes').upsert({ code_hash: crypto.createHash('sha256').update(code).digest('hex'), store_id: store.id, label: 'test', expires_at: new Date(Date.now()+600e3).toISOString() });
let r = await fetch('http://localhost:3000/api/tablet/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
const t = await r.json(); console.log('pair', r.status, t.storeName, !!t.secret);
r = await fetch('http://localhost:3000/api/tablet/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
console.log('reuse code', r.status);
r = await fetch('http://localhost:3000/api/tablet/heartbeat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tabletId:t.tabletId,token:t.token,clientTime:Date.now()})});
console.log('heartbeat', r.status);
const totp = new OTPAuth.TOTP({algorithm:'SHA256',digits:8,period:30,secret:OTPAuth.Secret.fromHex(t.secret)});
const now = totp.generate({timestamp:Date.now()});
const old = totp.generate({timestamp:Date.now()-120e3});
for (const [name,c] of [['valid',now],['expired',old]]) {
  r = await fetch(`http://localhost:3000/c?t=${t.tabletId}&c=${c}`,{redirect:'manual'});
  console.log(name, r.status, r.headers.get('location'), (r.headers.get('set-cookie')||'').includes('scan='));
}

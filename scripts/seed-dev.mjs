// 로컬 개발용 샘플 데이터: 매장 3곳, 본사 1명, 점장 3명, 직원 6명, 이번 주 스케줄
import { db, upsertUser } from './lib.mjs';

const storesDef = [
  { name: '강남점', address: '서울 강남구 강남대로 396', lat: 37.4979, lng: 127.0276 },
  { name: '홍대점', address: '서울 마포구 양화로 160', lat: 37.5571, lng: 126.9245 },
  { name: '성수점', address: '서울 성동구 아차산로 100', lat: 37.5446, lng: 127.0559 },
];

const stores = [];
for (const s of storesDef) {
  let { data } = await db.from('stores').select('*').eq('name', s.name).maybeSingle();
  if (!data) ({ data } = await db.from('stores').insert(s).select().single());
  stores.push(data);
}

await upsertUser({ phone: '010-0000-0001', name: '본사관리자', role: 'hq' });
const people = [
  ['010-1000-0001', '김강남', 'manager', 0],
  ['010-1000-0002', '이홍대', 'manager', 1],
  ['010-1000-0003', '박성수', 'manager', 2],
  ['010-2000-0001', '최직원', 'staff', 0],
  ['010-2000-0002', '정알바', 'staff', 0],
  ['010-2000-0003', '한직원', 'staff', 1],
  ['010-2000-0004', '윤알바', 'staff', 1],
  ['010-2000-0005', '강직원', 'staff', 2],
  ['010-2000-0006', '조알바', 'staff', 2],
];
const ids = [];
for (const [phone, name, role, si] of people) {
  ids.push({ id: await upsertUser({ phone, name, role, store_id: stores[si].id }), si, role });
}

// 이번 주 월~일, 직원은 10:00~19:00 (주 5일), 점장은 09:00~18:00
const kst = new Date(Date.now() + 9 * 3600e3);
const dow = (kst.getUTCDay() + 6) % 7;
const monday = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() - dow));
const rows = [];
for (const { id, si, role } of ids) {
  for (let i = 0; i < 7; i++) {
    if (i >= 5 && role === 'manager') continue;
    if (role === 'staff' && (i === 2 || i === 6)) continue;
    const d = new Date(monday.getTime() + i * 86400e3).toISOString().slice(0, 10);
    const [s, e] = role === 'manager' ? ['09:00', '18:00'] : ['10:00', '19:00'];
    rows.push({ user_id: id, store_id: stores[si].id, work_date: d, start_at: `${d}T${s}:00+09:00`, end_at: `${d}T${e}:00+09:00` });
  }
}
await db.from('schedules').upsert(rows, { onConflict: 'user_id,work_date' });

// pg_cron 이 호출할 주소 (로컬: DB 컨테이너 → 호스트)
await db.from('app_config').upsert([
  { key: 'cron_url', value: 'http://host.docker.internal:3000/api/cron/tick' },
  { key: 'cron_secret', value: process.env.CRON_SECRET },
]);

console.log('샘플 데이터 완료');
console.log('본사 010-0000-0001 / 강남 점장 010-1000-0001 / 직원 010-2000-0001');
for (const s of stores) console.log(`  ${s.name}: ${s.id}`);

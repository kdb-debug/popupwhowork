// 미퇴근·태블릿 꺼짐 알림 확인 (로컬 개발 DB 전용)
import { db } from '../../scripts/lib.mjs';
const { data: u } = await db.from('profiles').select('id, store_id, name').eq('phone', '821020000005').single();
const now = Date.now();
const d = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
await db.from('schedules').upsert({ user_id: u.id, store_id: u.store_id, work_date: d, start_at: new Date(now - 5 * 3600e3).toISOString(), end_at: new Date(now - 40 * 60e3).toISOString() }, { onConflict: 'user_id,work_date' });
await db.from('attendance_events').insert({ user_id: u.id, store_id: u.store_id, type: 'in', source: 'admin', occurred_at: new Date(now - 5 * 3600e3).toISOString(), geo_status: 'none' });
// 지금 근무 중인 스케줄 + 오래전에 끊긴 태블릿
const { data: m } = await db.from('profiles').select('id').eq('phone', '821010000003').single();
await db.from('schedules').upsert({ user_id: m.id, store_id: u.store_id, work_date: d, start_at: new Date(now - 3600e3).toISOString(), end_at: new Date(now + 3600e3).toISOString() }, { onConflict: 'user_id,work_date' });
await db.from('tablets').insert({ store_id: u.store_id, label: '테스트', token_hash: 'x', last_seen_at: new Date(now - 30 * 60e3).toISOString() });
const call = () => fetch('http://localhost:3000/api/cron/tick', { method: 'POST', headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } }).then((r) => r.json());
console.log('1st', await call());
console.log('2nd (중복 방지)', await call());
const { data: logs } = await db.from('sms_logs').select('kind, to_phone, body').in('kind', ['missing_out', 'tablet_offline']).order('id');
for (const l of logs) console.log(l.kind, l.to_phone, l.body.slice(0, 60));

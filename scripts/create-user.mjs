// 사용법: node scripts/create-user.mjs 010-1234-5678 홍길동 hq
//        node scripts/create-user.mjs 010-1234-5678 김점장 manager <store_id>
// 운영 첫 본사 관리자 계정을 만들 때 사용한다.
import { upsertUser } from './lib.mjs';
const [phone, name, role = 'staff', store] = process.argv.slice(2);
if (!phone || !name) {
  console.error('사용법: node scripts/create-user.mjs <휴대폰> <이름> [hq|manager|staff] [store_id]');
  process.exit(1);
}
const id = await upsertUser({ phone, name, role, store_id: store ?? null });
console.log(`완료: ${name} (${role}) ${id}`);

import 'server-only';
import ExcelJS from 'exceljs';
import { STATUS_LABEL, type DayRecord } from './judge';
import { kstTime, minutesToHm, weekdayLabel } from './time';
import { formatPhone } from './phone';
import { GEO_LABEL, type GeoStatus } from './geo';

interface P {
  id: string;
  name: string;
  phone: string;
  store_id: string | null;
}
interface S {
  id: string;
  name: string;
}

const BROWN = 'FF2D2523';
const SAND = 'FFDDC0A0';

function styleHeader(ws: ExcelJS.Worksheet) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BROWN } };
  row.alignment = { vertical: 'middle', horizontal: 'center' };
  row.height = 22;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

const h = (min: number) => Math.round((min / 60) * 100) / 100;

/** 월별 근태 엑셀. 시간 값은 '시간(소수)'으로 넣어 급여 계산에 바로 쓸 수 있게 한다. */
export async function buildMonthlyWorkbook(
  ym: string,
  profiles: P[],
  stores: S[],
  records: DayRecord[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = '근태관리';
  wb.created = new Date();
  const storeName = (id: string | null | undefined) => stores.find((s) => s.id === id)?.name ?? '-';
  const done = records.filter((r) => !r.statuses.includes('scheduled') && !r.statuses.includes('not_in_yet'));

  // 1) 직원별 요약
  const sum = wb.addWorksheet('직원별 요약');
  sum.columns = [
    { header: '이름', key: 'name', width: 12 },
    { header: '휴대폰', key: 'phone', width: 15 },
    { header: '소속 매장', key: 'store', width: 12 },
    { header: '근무일수', key: 'days', width: 10 },
    { header: '총 근무(시간)', key: 'worked', width: 13 },
    { header: '연장(시간)', key: 'ot', width: 11 },
    { header: '야간(시간)', key: 'night', width: 11 },
    { header: '지각', key: 'late', width: 7 },
    { header: '조퇴', key: 'early', width: 7 },
    { header: '결근', key: 'absent', width: 7 },
    { header: '미퇴근', key: 'missing', width: 8 },
    { header: '스케줄 외', key: 'nosch', width: 10 },
  ];
  for (const p of profiles) {
    const rs = done.filter((r) => r.user_id === p.id);
    if (rs.length === 0) continue;
    sum.addRow({
      name: p.name,
      phone: formatPhone(p.phone),
      store: storeName(p.store_id),
      days: rs.filter((r) => r.session?.in).length,
      worked: h(rs.reduce((a, r) => a + r.workedMin, 0)),
      ot: h(rs.reduce((a, r) => a + r.overtimeMin, 0)),
      night: h(rs.reduce((a, r) => a + r.nightMin, 0)),
      late: rs.filter((r) => r.statuses.includes('late')).length,
      early: rs.filter((r) => r.statuses.includes('early_leave')).length,
      absent: rs.filter((r) => r.statuses.includes('absent')).length,
      missing: rs.filter((r) => r.statuses.includes('missing_out') || r.statuses.includes('missing_in')).length,
      nosch: rs.filter((r) => r.statuses.includes('no_schedule')).length,
    });
  }
  styleHeader(sum);

  // 2) 매장별 요약 (실제 근무한 매장 기준)
  const byStore = wb.addWorksheet('매장별 요약');
  byStore.columns = [
    { header: '매장', key: 'store', width: 14 },
    { header: '이름', key: 'name', width: 12 },
    { header: '근무일수', key: 'days', width: 10 },
    { header: '총 근무(시간)', key: 'worked', width: 13 },
    { header: '연장(시간)', key: 'ot', width: 11 },
    { header: '야간(시간)', key: 'night', width: 11 },
  ];
  for (const s of stores) {
    for (const p of profiles) {
      const rs = done.filter((r) => r.user_id === p.id && r.store_id === s.id && r.session?.in);
      if (rs.length === 0) continue;
      byStore.addRow({
        store: s.name,
        name: p.name,
        days: rs.length,
        worked: h(rs.reduce((a, r) => a + r.workedMin, 0)),
        ot: h(rs.reduce((a, r) => a + r.overtimeMin, 0)),
        night: h(rs.reduce((a, r) => a + r.nightMin, 0)),
      });
    }
  }
  styleHeader(byStore);

  // 3) 일자별 상세
  const det = wb.addWorksheet('일자별 상세');
  det.columns = [
    { header: '날짜', key: 'date', width: 12 },
    { header: '요일', key: 'dow', width: 6 },
    { header: '이름', key: 'name', width: 12 },
    { header: '근무 매장', key: 'store', width: 12 },
    { header: '예정', key: 'plan', width: 13 },
    { header: '출근', key: 'in', width: 8 },
    { header: '퇴근', key: 'out', width: 8 },
    { header: '휴게(분)', key: 'brk', width: 9 },
    { header: '근무(시:분)', key: 'worked', width: 11 },
    { header: '연장(시:분)', key: 'ot', width: 11 },
    { header: '야간(시:분)', key: 'night', width: 11 },
    { header: '상태', key: 'status', width: 16 },
    { header: '출근 위치', key: 'geo', width: 12 },
    { header: '비고', key: 'note', width: 20 },
  ];
  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.name ?? '-';
  const sorted = [...done].sort((a, b) => (a.date === b.date ? nameOf(a.user_id).localeCompare(nameOf(b.user_id)) : a.date < b.date ? -1 : 1));
  for (const r of sorted) {
    const notes: string[] = [];
    if (r.session?.in?.source && r.session.in.source !== 'qr') notes.push('출근 수정');
    if (r.session?.out?.source && r.session.out.source !== 'qr') notes.push('퇴근 수정');
    const row = det.addRow({
      date: r.date,
      dow: weekdayLabel(r.date),
      name: nameOf(r.user_id),
      store: storeName(r.store_id),
      plan: r.schedule ? `${kstTime(new Date(r.schedule.start_at))}~${kstTime(new Date(r.schedule.end_at))}` : '',
      in: r.session?.in ? kstTime(new Date(r.session.in.occurred_at)) : '',
      out: r.session?.out ? kstTime(new Date(r.session.out.occurred_at)) : '',
      brk: r.breakMin || '',
      worked: r.workedMin ? minutesToHm(r.workedMin) : '',
      ot: r.overtimeMin ? minutesToHm(r.overtimeMin) : '',
      night: r.nightMin ? minutesToHm(r.nightMin) : '',
      status: r.statuses.map((s) => STATUS_LABEL[s]).join(', '),
      geo: r.session?.in?.geo_status ? GEO_LABEL[r.session.in.geo_status as GeoStatus] : '',
      note: notes.join(', '),
    });
    if (r.statuses.some((s) => s !== 'ok')) {
      row.getCell('status').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SAND } };
    }
  }
  styleHeader(det);

  const info = wb.addWorksheet('안내');
  info.addRow([`${ym} 근태 자료`]);
  info.addRow(['휴게시간: 4시간 이상 30분, 8시간 이상 60분 자동 차감']);
  info.addRow(['연장: 하루 실근무 8시간 초과분 (주 40시간 초과분은 별도 확인 필요)']);
  info.addRow(['야간: 22:00~06:00 사이 근무 (휴게 미차감)']);
  info.addRow(['※ 휴게·연장·야간 산정 기준은 노무 전문가 검토가 필요합니다.']);
  info.getColumn(1).width = 70;

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

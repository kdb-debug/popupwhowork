import { STATUS_LABEL, type DayStatus } from '@/lib/judge';
import { GEO_LABEL, type GeoStatus } from '@/lib/geo';

const STATUS_CLASS: Record<DayStatus, string> = {
  ok: 'badge-ok',
  working: 'badge-ok',
  scheduled: 'badge-muted',
  not_in_yet: 'badge-warn',
  late: 'badge-warn',
  early_leave: 'badge-warn',
  other_store: 'badge-warn',
  no_schedule: 'badge-muted',
  absent: 'badge-bad',
  missing_out: 'badge-bad',
  missing_in: 'badge-bad',
};

export function StatusBadges({ statuses }: { statuses: DayStatus[] }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {statuses.map((s) => (
        <span key={s} className={STATUS_CLASS[s]}>
          {STATUS_LABEL[s]}
        </span>
      ))}
    </span>
  );
}

export function GeoBadge({ status, distance }: { status: GeoStatus; distance?: number | null }) {
  const cls = status === 'ok' ? 'badge-ok' : status === 'outside' ? 'badge-bad' : 'badge-warn';
  return (
    <span className={cls} title={distance != null ? `매장까지 ${distance}m` : undefined}>
      {GEO_LABEL[status]}
      {distance != null && status !== 'ok' ? ` ${distance >= 1000 ? (distance / 1000).toFixed(1) + 'km' : distance + 'm'}` : ''}
    </span>
  );
}

const FLAG_LABEL: Record<string, string> = {
  new_device: '새 기기',
  shared_device: '한 기기 여러 명',
  other_store: '타매장',
  no_schedule: '스케줄 외',
};

export function FlagBadges({ flags }: { flags: string[] }) {
  if (!flags?.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {flags.map((f) => (
        <span key={f} className={f === 'shared_device' || f === 'new_device' ? 'badge-bad' : 'badge-warn'}>
          {FLAG_LABEL[f] ?? f}
        </span>
      ))}
    </span>
  );
}

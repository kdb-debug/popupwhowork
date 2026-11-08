-- 매장 근태관리 초기 스키마
-- 원칙: 모든 데이터 접근은 Next.js 서버(서비스 키)를 거친다.
-- RLS를 켜고 anon/authenticated 정책을 두지 않아, 공개 키가 노출돼도 테이블을 읽을 수 없게 한다.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 매장
create table public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  lat double precision not null,
  lng double precision not null,
  radius_m integer not null default 150 check (radius_m between 30 and 2000),
  late_grace_min integer not null default 5 check (late_grace_min between 0 and 60),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 직원/관리자 프로필 (auth.users 1:1)
create type public.user_role as enum ('hq', 'manager', 'staff');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  phone text not null unique,          -- E.164, '+' 없이 (예: 821012345678)
  name text not null,
  role public.user_role not null default 'staff',
  store_id uuid references public.stores(id),  -- 소속 매장 (점장은 관리 매장)
  active boolean not null default true,
  hired_on date,
  left_on date,
  created_at timestamptz not null default now(),
  constraint manager_needs_store check (role <> 'manager' or store_id is not null)
);
create index on public.profiles (store_id);

-- 매장 태블릿
create table public.tablets (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  label text,
  secret_version integer not null default 1,   -- 올리면 기존 QR 비밀키 무효화
  token_hash text not null,                    -- 태블릿 상태 보고용 토큰 해시
  active boolean not null default true,
  paired_at timestamptz not null default now(),
  last_seen_at timestamptz,
  clock_skew_ms integer
);
create index on public.tablets (store_id);

-- 태블릿 페어링 코드 (1회용, 10분)
create table public.tablet_pairing_codes (
  code_hash text primary key,
  store_id uuid not null references public.stores(id),
  label text,
  created_by uuid references public.profiles(id),
  expires_at timestamptz not null,
  used_at timestamptz
);

-- 직원 기기
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  ua_summary text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (user_id, device_id)
);
create index on public.devices (device_id);

-- 근무 스케줄
create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_id uuid not null references public.stores(id),
  work_date date not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  note text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (end_at > start_at),
  unique (user_id, work_date)
);
create index on public.schedules (store_id, work_date);

-- 출퇴근 이벤트 (원본, 추가만. 관리자 무효화는 voided_* 로 표시하고 행은 보존)
create type public.punch_type as enum ('in', 'out');
create type public.punch_source as enum ('qr', 'correction', 'admin');
create type public.geo_status as enum ('ok', 'outside', 'low_accuracy', 'none');

create table public.attendance_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  store_id uuid not null references public.stores(id),
  tablet_id uuid references public.tablets(id),
  type public.punch_type not null,
  source public.punch_source not null default 'qr',
  occurred_at timestamptz not null default now(),
  lat double precision,
  lng double precision,
  accuracy_m double precision,
  distance_m double precision,
  geo_status public.geo_status not null default 'none',
  device_id text,
  ip text,
  user_agent text,
  qr_window bigint,
  flags text[] not null default '{}',   -- new_device, shared_device, other_store, no_schedule ...
  correction_id uuid,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles(id),
  void_reason text
);
create index on public.attendance_events (user_id, occurred_at);
create index on public.attendance_events (store_id, occurred_at);
-- 같은 QR 창에서 같은 직원 중복 처리 방지
create unique index attendance_events_user_window_uniq
  on public.attendance_events (user_id, qr_window) where qr_window is not null;

-- 실패한 스캔 (서명 오류, 만료, 비활성 태블릿 등) — 부정 시도 추적용
create table public.attendance_failed (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id),
  tablet_id uuid,
  reason text not null,
  device_id text,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index on public.attendance_failed (created_at);

-- 수정 요청
create type public.request_status as enum ('pending', 'approved', 'rejected');

create table public.correction_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  store_id uuid not null references public.stores(id),
  work_date date not null,
  type public.punch_type not null,
  requested_at timestamptz not null,
  reason text not null,
  status public.request_status not null default 'pending',
  reviewer_id uuid references public.profiles(id),
  reviewed_at timestamptz,
  reject_reason text,
  created_at timestamptz not null default now()
);
create index on public.correction_requests (store_id, status);

alter table public.attendance_events
  add constraint attendance_events_correction_fk
  foreign key (correction_id) references public.correction_requests(id);

-- 감사 로그
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id),
  action text not null,
  target_table text,
  target_id text,
  before jsonb,
  after jsonb,
  reason text,
  created_at timestamptz not null default now()
);
create index on public.audit_logs (created_at);

-- 문자 발송 기록 (인증번호 본문은 저장하지 않음)
create table public.sms_logs (
  id bigint generated always as identity primary key,
  to_phone text not null,
  kind text not null,       -- otp, missing_out, request, suspicious, tablet_offline
  body text,
  status text not null,     -- sent, failed, dry_run
  error text,
  created_at timestamptz not null default now()
);

-- 알림 중복 방지 키
create table public.notifications (
  key text primary key,
  created_at timestamptz not null default now()
);

-- 정기 작업 설정 (pg_cron 이 호출할 앱 주소와 비밀값)
create table public.app_config (
  key text primary key,
  value text not null
);

-- RLS: 켜기만 하고 정책은 두지 않는다 (서비스 키만 접근)
alter table public.stores enable row level security;
alter table public.profiles enable row level security;
alter table public.tablets enable row level security;
alter table public.tablet_pairing_codes enable row level security;
alter table public.devices enable row level security;
alter table public.schedules enable row level security;
alter table public.attendance_events enable row level security;
alter table public.attendance_failed enable row level security;
alter table public.correction_requests enable row level security;
alter table public.audit_logs enable row level security;
alter table public.sms_logs enable row level security;
alter table public.notifications enable row level security;
alter table public.app_config enable row level security;

-- 5분마다 앱의 /api/cron/tick 호출 (미퇴근 문자, 태블릿 꺼짐 알림)
create or replace function public.run_cron_tick() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from public.app_config where key = 'cron_url';
  select value into v_secret from public.app_config where key = 'cron_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    body := '{}'::jsonb
  );
end;
$$;
revoke all on function public.run_cron_tick() from public, anon, authenticated;

select cron.schedule('attendance-tick', '*/5 * * * *', 'select public.run_cron_tick()');

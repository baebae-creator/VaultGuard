-- 001_vaultguard_watch.sql
-- VaultGuard — 실시간 지갑 감시: 기기 구독 + 감시 지갑 + 승인 스냅샷 + 알림.
--
-- 적용
--   supabase db push                    (CLI, migrations/ 를 그대로 올릴 때)
--   또는 SQL 편집기에 이 파일을 붙여 실행.
--
-- 설계 메모
--  · 계정이 없는 앱이라 '기기'가 구독 단위다. 앱이 만든 임의 device_id 를 기본 키로 쓴다.
--  · 앱은 anon 키로 테이블을 직접 읽거나 쓸 수 없다(RLS 정책 없음).
--    아래 SECURITY DEFINER 함수 두 개만 anon 에게 열어 둔다.
--  · 저장하는 것: 지갑 '공개 주소', 체인, 푸시 토큰, 알림 설정. 개인키·시드구문·서명 권한은 저장하지 않는다.
--  · is_pro 는 앱이 보낸 값을 그대로 저장한다(스토어 영수증 검증 전 단계의 한계).
--    실제 과금을 붙일 때는 RevenueCat/Play 영수증 검증 결과로 이 컬럼을 갱신해야 한다.
--  · 워커(supabase/functions/watch-check)는 service_role 키로 접근한다.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 기기 구독
-- ---------------------------------------------------------------------------
create table if not exists public.vg_devices (
  device_id        text primary key,
  expo_push_token  text not null,
  platform         text not null default 'android',
  is_pro           boolean not null default false,
  watch_enabled    boolean not null default false,
  interval_min     int not null default 60,
  alert_access     boolean not null default true,
  alert_approval   boolean not null default true,
  alert_phishing   boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint vg_devices_interval_ck check (interval_min between 5 and 1440)
);

-- ---------------------------------------------------------------------------
-- 감시 지갑 (기기당 여러 개, Pro 만)
-- ---------------------------------------------------------------------------
create table if not exists public.vg_watch_wallets (
  id              uuid primary key default gen_random_uuid(),
  device_id       text not null references public.vg_devices(device_id) on delete cascade,
  address         text not null,
  chain_id        text not null,
  label           text,
  active          boolean not null default true,
  last_checked_at timestamptz,
  last_risk_level text,
  created_at      timestamptz not null default now(),
  constraint vg_wallets_address_ck check (address ~ '^0x[0-9a-fA-F]{40}$'),
  constraint vg_wallets_chain_ck check (chain_id in ('1', '56', '137', '8453', '42161')),
  unique (device_id, chain_id, address)
);

create index if not exists vg_watch_wallets_device_idx on public.vg_watch_wallets (device_id);

-- ---------------------------------------------------------------------------
-- 승인 스냅샷 — 워커가 '새 승인 / 무제한 / 악성'을 판별하는 기준
-- ---------------------------------------------------------------------------
create table if not exists public.vg_approval_snapshots (
  wallet_id       uuid not null references public.vg_watch_wallets(id) on delete cascade,
  token_address   text not null,
  token_symbol    text,
  spender         text not null,
  approved_amount text,
  unlimited       boolean not null default false,
  malicious       boolean not null default false,
  risk_level      text,
  first_seen_at   timestamptz not null default now(),
  last_seen_at    timestamptz not null default now(),
  primary key (wallet_id, token_address, spender)
);

-- ---------------------------------------------------------------------------
-- 알림 (중복 발송 방지 키 포함)
-- ---------------------------------------------------------------------------
create table if not exists public.vg_alerts (
  id           uuid primary key default gen_random_uuid(),
  wallet_id    uuid references public.vg_watch_wallets(id) on delete cascade,
  device_id    text,
  kind         text not null,
  severity     text not null,
  dedupe_key   text not null unique,
  title        text not null,
  body         text,
  created_at   timestamptz not null default now(),
  delivered_at timestamptz
);

create index if not exists vg_alerts_created_idx on public.vg_alerts (created_at desc);
create index if not exists vg_alerts_pending_idx on public.vg_alerts (device_id) where delivered_at is null;

alter table public.vg_devices enable row level security;
alter table public.vg_watch_wallets enable row level security;
alter table public.vg_approval_snapshots enable row level security;
alter table public.vg_alerts enable row level security;
-- 정책을 만들지 않는다 → anon/authenticated 직접 접근 불가. 워커는 service_role 로 우회한다.

-- ---------------------------------------------------------------------------
-- 앱 → 감시 목록 동기화 (upsert + 목록 교체)
-- ---------------------------------------------------------------------------
create or replace function public.vg_sync_watch(
  p_device_id      text,
  p_token          text,
  p_platform       text default 'android',
  p_is_pro         boolean default false,
  p_watch_enabled  boolean default false,
  p_interval_min   int default 60,
  p_alert_access   boolean default true,
  p_alert_approval boolean default true,
  p_alert_phishing boolean default true,
  p_wallets        jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet  jsonb;
  v_addr    text;
  v_chain   text;
  v_label   text;
  v_count   int := 0;
  v_keep    text[] := '{}';
  v_limit   int;
begin
  if p_device_id is null or length(p_device_id) < 8 then
    raise exception 'device_id required';
  end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[.+\]$' then
    raise exception 'invalid expo push token';
  end if;

  insert into vg_devices (
    device_id, expo_push_token, platform, is_pro, watch_enabled,
    interval_min, alert_access, alert_approval, alert_phishing, updated_at
  ) values (
    p_device_id, p_token, coalesce(nullif(p_platform, ''), 'android'),
    coalesce(p_is_pro, false), coalesce(p_watch_enabled, false),
    greatest(5, least(1440, coalesce(p_interval_min, 60))),
    coalesce(p_alert_access, true), coalesce(p_alert_approval, true), coalesce(p_alert_phishing, true),
    now()
  )
  on conflict (device_id) do update set
    expo_push_token = excluded.expo_push_token,
    platform        = excluded.platform,
    is_pro          = excluded.is_pro,
    watch_enabled   = excluded.watch_enabled,
    interval_min    = excluded.interval_min,
    alert_access    = excluded.alert_access,
    alert_approval  = excluded.alert_approval,
    alert_phishing  = excluded.alert_phishing,
    updated_at      = now();

  -- 무료는 1개, Pro 는 20개까지.
  v_limit := case when coalesce(p_is_pro, false) then 20 else 1 end;

  if jsonb_typeof(coalesce(p_wallets, '[]'::jsonb)) <> 'array' then
    raise exception 'p_wallets must be an array';
  end if;

  for v_wallet in select * from jsonb_array_elements(coalesce(p_wallets, '[]'::jsonb)) loop
    v_addr  := v_wallet ->> 'address';
    v_chain := coalesce(v_wallet ->> 'chainId', '1');
    v_label := left(coalesce(v_wallet ->> 'label', '지갑'), 40);

    if v_addr is null or v_addr !~ '^0x[0-9a-fA-F]{40}$' then
      raise exception 'invalid wallet address';
    end if;
    if v_chain not in ('1', '56', '137', '8453', '42161') then
      raise exception 'unsupported chain';
    end if;
    if v_count >= v_limit then
      raise exception 'wallet limit reached';
    end if;

    insert into vg_watch_wallets (device_id, address, chain_id, label, active)
    values (p_device_id, v_addr, v_chain, v_label, true)
    on conflict (device_id, chain_id, address) do update set
      label = excluded.label,
      active = true;

    v_keep := v_keep || (v_chain || ':' || lower(v_addr));
    v_count := v_count + 1;
  end loop;

  delete from vg_watch_wallets w
  where w.device_id = p_device_id
    and not ((w.chain_id || ':' || lower(w.address)) = any (v_keep));

  return jsonb_build_object('wallets', v_count, 'limit', v_limit);
end;
$$;

revoke all on function public.vg_sync_watch(text, text, text, boolean, boolean, int, boolean, boolean, boolean, jsonb) from public;
grant execute on function public.vg_sync_watch(text, text, text, boolean, boolean, int, boolean, boolean, boolean, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 앱 → 감시 해제 (설정 초기화·앱 삭제)
-- ---------------------------------------------------------------------------
create or replace function public.vg_delete_watch(p_device_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_device_id is null then
    return;
  end if;
  delete from vg_devices where device_id = p_device_id;
end;
$$;

revoke all on function public.vg_delete_watch(text) from public;
grant execute on function public.vg_delete_watch(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 워커용: 승인 스냅샷 교체(사라진 승인 삭제 + 현재 승인 upsert) — 한 트랜잭션
-- ---------------------------------------------------------------------------
create or replace function public.vg_replace_snapshots(p_wallet_id uuid, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_wallet_id is null then
    raise exception 'wallet_id required';
  end if;
  if jsonb_typeof(coalesce(p_rows, '[]'::jsonb)) <> 'array' then
    raise exception 'p_rows must be an array';
  end if;

  delete from vg_approval_snapshots where wallet_id = p_wallet_id;

  insert into vg_approval_snapshots (
    wallet_id, token_address, token_symbol, spender, approved_amount,
    unlimited, malicious, risk_level, first_seen_at, last_seen_at
  )
  select
    p_wallet_id,
    e ->> 'token_address',
    e ->> 'token_symbol',
    e ->> 'spender',
    e ->> 'approved_amount',
    coalesce((e ->> 'unlimited')::boolean, false),
    coalesce((e ->> 'malicious')::boolean, false),
    e ->> 'risk_level',
    now(),
    now()
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) e
  on conflict (wallet_id, token_address, spender) do update set
    token_symbol    = excluded.token_symbol,
    approved_amount = excluded.approved_amount,
    unlimited       = excluded.unlimited,
    malicious       = excluded.malicious,
    risk_level      = excluded.risk_level,
    last_seen_at    = now();
end;
$$;

revoke all on function public.vg_replace_snapshots(uuid, jsonb) from public;
grant execute on function public.vg_replace_snapshots(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 워커 보조: 오래된 알림/끊긴 기기 정리
-- ---------------------------------------------------------------------------
create or replace function public.vg_prune(p_days int default 30)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  delete from vg_alerts where created_at < now() - make_interval(days => greatest(p_days, 1));
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.vg_prune(int) from public;
grant execute on function public.vg_prune(int) to service_role;

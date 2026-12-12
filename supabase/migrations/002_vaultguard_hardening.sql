-- 002_vaultguard_hardening.sql
-- 001 이후 보안 보강.
--
--  1) vg_delete_watch: device_id 만 알면 남의 감시를 지울 수 있었다 → 그 기기의 푸시 토큰까지 맞아야 지운다.
--  2) vg_sync_watch: 이미 등록된 기기를 다른 토큰으로 덮어쓰려면 직전 토큰도 함께 보내야 한다
--     (p_prev_token). 앱은 저장해 둔 토큰을 그대로 보내므로 정상 사용에는 영향이 없고,
--     device_id 를 추측한 제3자가 알림을 가로채는 것을 막는다.
--  3) 감시 워커 조회용 인덱스.

create or replace function public.vg_delete_watch(p_device_id text, p_token text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_device_id is null or p_token is null then
    return;
  end if;
  delete from vg_devices where device_id = p_device_id and expo_push_token = p_token;
end;
$$;

drop function if exists public.vg_delete_watch(text);
revoke all on function public.vg_delete_watch(text, text) from public;
grant execute on function public.vg_delete_watch(text, text) to anon, authenticated;

-- 등록된 기기의 토큰을 바꾸려는 요청은 직전 토큰(p_prev_token)이 맞을 때만 허용하는 가드.
create or replace function public.vg_guard_token_change()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.expo_push_token is distinct from old.expo_push_token then
    if coalesce(current_setting('vg.prev_token', true), '') <> old.expo_push_token then
      raise exception 'push token mismatch';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists vg_devices_token_guard on public.vg_devices;
create trigger vg_devices_token_guard
  before update on public.vg_devices
  for each row execute function public.vg_guard_token_change();

-- 기존 시그니처를 감싸는 새 버전: p_prev_token 을 세션 변수로 넘긴 뒤 001 의 본문을 그대로 쓴다.
create or replace function public.vg_sync_watch_v2(
  p_device_id      text,
  p_token          text,
  p_prev_token     text default null,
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
begin
  perform set_config('vg.prev_token', coalesce(p_prev_token, p_token), true);
  return public.vg_sync_watch(
    p_device_id, p_token, p_platform, p_is_pro, p_watch_enabled, p_interval_min,
    p_alert_access, p_alert_approval, p_alert_phishing, p_wallets
  );
end;
$$;

revoke all on function public.vg_sync_watch_v2(text, text, text, text, boolean, boolean, int, boolean, boolean, boolean, jsonb) from public;
grant execute on function public.vg_sync_watch_v2(text, text, text, text, boolean, boolean, int, boolean, boolean, boolean, jsonb) to anon, authenticated;

create index if not exists vg_watch_wallets_due_idx
  on public.vg_watch_wallets (last_checked_at asc nulls first) where active;

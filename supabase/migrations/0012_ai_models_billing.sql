-- ============================================================
-- 0012: AI modellari, kalitlar, ovoz, pullik ruxsat va balans
-- Idempotent — qayta yuborish xavfsiz.
--
-- Oddiy xabarlar -> BEPUL Google AI Studio (Gemini) kaliti.
-- Kuchli/pro modellar -> admin ruxsati (is_allowed) VA balans (balance_uzs).
-- Admin to'lovni tasdiqlaganda ham ruxsati ochiladi. Kalitlar va karta
-- ma'lumotlari kodga yozilmaydi: app_settings da saqlanadi.
-- ============================================================

create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.app_settings add column if not exists value jsonb not null default '{}'::jsonb;
alter table public.app_settings add column if not exists updated_at timestamptz not null default now();
alter table public.app_settings enable row level security;

-- Telegram cheki qo'lda ko'rib chiqiladi va mavjud payments.method CHECK
-- ga mos 'manual' metodi bilan saqlanadi. payments constraint'i o'zgartirilmaydi.

create table if not exists public.ai_wallets (
  telegram_id      bigint primary key,
  balance_uzs      integer not null default 0 check (balance_uzs >= 0),
  is_allowed       boolean not null default false,
  total_spent_uzs  integer not null default 0 check (total_spent_uzs >= 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
alter table public.ai_wallets enable row level security;

create table if not exists public.ai_usage (
  id           uuid primary key default gen_random_uuid(),
  telegram_id  bigint not null,
  model        text not null,
  tier         text not null default 'free' check (tier in ('free', 'pro')),
  kind         text not null default 'chat' check (kind in ('chat', 'vision', 'image', 'video', 'check', 'tts')),
  cost_uzs     integer not null default 0,
  ok           boolean not null default true,
  detail       text,
  created_at   timestamptz not null default now()
);
create index if not exists ai_usage_tg_created_idx on public.ai_usage (telegram_id, created_at desc);
alter table public.ai_usage enable row level security;

create table if not exists public.ai_topups (
  id           uuid primary key default gen_random_uuid(),
  telegram_id  bigint not null,
  amount_uzs   integer not null default 0 check (amount_uzs >= 0),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  receipt_url  text,
  note         text,
  reviewed_by  bigint,
  created_at   timestamptz not null default now(),
  reviewed_at  timestamptz
);
create index if not exists ai_topups_status_idx on public.ai_topups (status, created_at desc);
create index if not exists ai_topups_tg_idx on public.ai_topups (telegram_id, created_at desc);
alter table public.ai_topups enable row level security;

-- Har bir charges so'rov — charge va refund idempotent bo'lsin.
create table if not exists public.ai_wallet_charges (
  id           uuid primary key default gen_random_uuid(),
  request_key  text not null unique,
  telegram_id  bigint not null,
  model        text not null,
  kind         text not null,
  cost_uzs     integer not null check (cost_uzs > 0),
  status       text not null default 'held' check (status in ('held', 'charged', 'refunded')),
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.ai_wallet_charges enable row level security;

-- Atomik charge: wallet yo'q bo'lsa yaratiladi, lekin balans yetmasa
-- yangi wallet hosil bo'lishi ham to'xtatiladi. Request key takrorlansa
-- natija bir xil qaytariladi.
create or replace function public.ai_charge_wallet(
  p_telegram_id bigint,
  p_cost integer,
  p_request_key text default null,
  p_model text default '',
  p_kind text default 'chat'
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_existing public.ai_wallet_charges%rowtype;
begin
  if p_telegram_id <= 0 then raise exception 'Telegram user required'; end if;
  if p_cost < 0 then raise exception 'Negative charge'; end if;
  if p_cost = 0 then return; end if;
  if p_request_key is not null and p_request_key <> '' then
    select * into v_existing from public.ai_wallet_charges where request_key = p_request_key;
    if found then
      if v_existing.telegram_id <> p_telegram_id or v_existing.cost_uzs <> p_cost then
        raise exception 'Conflicting wallet charge request';
      end if;
      return;
    end if;
    perform pg_advisory_xact_lock(hashtext(p_request_key));
    select * into v_existing from public.ai_wallet_charges where request_key = p_request_key;
    if found then return; end if;
  end if;
  insert into public.ai_wallets (telegram_id) values (p_telegram_id)
    on conflict (telegram_id) do nothing;
  update public.ai_wallets
     set balance_uzs = balance_uzs - p_cost,
         total_spent_uzs = total_spent_uzs + p_cost,
         updated_at = now()
   where telegram_id = p_telegram_id and balance_uzs >= p_cost;
  if not found then raise exception 'Insufficient AI balance'; end if;
  if p_request_key is not null and p_request_key <> '' then
    insert into public.ai_wallet_charges
    (request_key, telegram_id, model, kind, cost_uzs, status, completed_at)
    values (p_request_key, p_telegram_id, p_model, p_kind, p_cost, 'charged', now())
    on conflict (request_key) do nothing;
  end if;
end;
$$;

create or replace function public.ai_charge_result(p_request_key text)
returns table(status text, cost_uzs integer) language plpgsql security definer set search_path = public as $$
begin
  return query select c.status, c.cost_uzs from public.ai_wallet_charges c where c.request_key = p_request_key;
end;
$$;

-- Charge reservation paytida 'charged' sifatida finalized bo'ladi.
-- Provider/xato bo'lganda paidCall shu request key bilan refund qiladi.
-- Ikkinchi refund chaqiruv status 'refunded' bo'lsa qaytariladi; wallet
-- yaratilmaydi va balans ikki marta oshmaydi.
create or replace function public.ai_refund_wallet(p_telegram_id bigint, p_cost integer, p_request_key text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.ai_wallet_charges%rowtype;
begin
  if p_telegram_id <= 0 then raise exception 'Telegram user required'; end if;
  if p_cost < 0 then raise exception 'Negative refund'; end if;
  if p_cost = 0 then return; end if;
  if p_request_key is null or p_request_key = '' then
    raise exception 'Wallet refund request key required';
  end if;
  select * into v from public.ai_wallet_charges where request_key = p_request_key for update;
  if not found then raise exception 'Wallet charge not found'; end if;
  if v.telegram_id <> p_telegram_id or v.cost_uzs <> p_cost then
    raise exception 'Conflicting wallet refund request';
  end if;
  if v.status = 'refunded' then return; end if;
  if v.status <> 'held' and v.status <> 'charged' then
    raise exception 'Wallet charge already completed';
  end if;
  update public.ai_wallets
     set balance_uzs = balance_uzs + p_cost,
         total_spent_uzs = total_spent_uzs - p_cost,
         updated_at = now()
   where telegram_id = p_telegram_id and total_spent_uzs >= p_cost;
  if not found then raise exception 'Refund exceeds recorded spend'; end if;
  update public.ai_wallet_charges set status = 'refunded', completed_at = now() where id = v.id;
end;
$$;

create or replace function public.ai_credit_wallet(p_telegram_id bigint, p_amount integer, p_allowed boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_telegram_id <= 0 then raise exception 'Telegram user required'; end if;
  if p_amount < 0 then raise exception 'Negative topup'; end if;
  insert into public.ai_wallets (telegram_id, balance_uzs, is_allowed)
  values (p_telegram_id, p_amount, p_allowed)
  on conflict (telegram_id) do update set
    balance_uzs = public.ai_wallets.balance_uzs + excluded.balance_uzs,
    is_allowed = public.ai_wallets.is_allowed or excluded.is_allowed,
    updated_at = now();
end;
$$;

create or replace function public.ai_set_wallet_allowed(p_telegram_id bigint, p_allowed boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_telegram_id <= 0 then raise exception 'Telegram user required'; end if;
  insert into public.ai_wallets (telegram_id, is_allowed)
  values (p_telegram_id, p_allowed)
  on conflict (telegram_id) do update set
    is_allowed = excluded.is_allowed,
    updated_at = now();
end;
$$;

create or replace function public.ai_set_wallet_balance(p_telegram_id bigint, p_amount integer, p_add boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_telegram_id <= 0 then raise exception 'Telegram user required'; end if;
  if p_amount < 0 then raise exception 'Negative balance amount'; end if;
  if p_add then
    insert into public.ai_wallets (telegram_id, balance_uzs)
    values (p_telegram_id, p_amount)
    on conflict (telegram_id) do update set
      balance_uzs = public.ai_wallets.balance_uzs + excluded.balance_uzs,
      updated_at = now();
  else
    insert into public.ai_wallets (telegram_id, balance_uzs)
    values (p_telegram_id, p_amount)
    on conflict (telegram_id) do update set
      balance_uzs = excluded.balance_uzs,
      updated_at = now();
  end if;
end;
$$;

create or replace function public.ai_approve_topup(p_id uuid, p_reviewed_by bigint, p_amount integer default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.ai_topups%rowtype;
begin
  if p_reviewed_by <= 0 then raise exception 'Reviewer required'; end if;
  select * into v from public.ai_topups where id = p_id for update;
  if not found then raise exception 'Topup not found'; end if;
  if v.status <> 'pending' then raise exception 'Topup already reviewed'; end if;
  if coalesce(p_amount, v.amount_uzs) <= 0 then raise exception 'Topup amount must be positive'; end if;
  update public.ai_topups
     set status = 'approved', amount_uzs = coalesce(p_amount, v.amount_uzs),
         reviewed_by = p_reviewed_by, reviewed_at = now()
   where id = v.id;
  perform public.ai_credit_wallet(v.telegram_id, coalesce(p_amount, v.amount_uzs), true);
end;
$$;

revoke all on function public.ai_charge_wallet(bigint, integer, text, text, text) from public, anon, authenticated;
revoke all on function public.ai_charge_result(text) from public, anon, authenticated;
revoke all on function public.ai_refund_wallet(bigint, integer, text) from public, anon, authenticated;
revoke all on function public.ai_credit_wallet(bigint, integer, boolean) from public, anon, authenticated;
revoke all on function public.ai_set_wallet_allowed(bigint, boolean) from public, anon, authenticated;
revoke all on function public.ai_set_wallet_balance(bigint, integer, boolean) from public, anon, authenticated;
revoke all on function public.ai_approve_topup(uuid, bigint, integer) from public, anon, authenticated;
grant execute on function public.ai_charge_wallet(bigint, integer, text, text, text) to service_role;
grant execute on function public.ai_charge_result(text) to service_role;
grant execute on function public.ai_refund_wallet(bigint, integer, text) to service_role;
grant execute on function public.ai_credit_wallet(bigint, integer, boolean) to service_role;
grant execute on function public.ai_set_wallet_allowed(bigint, boolean) to service_role;
grant execute on function public.ai_set_wallet_balance(bigint, integer, boolean) to service_role;
grant execute on function public.ai_approve_topup(uuid, bigint, integer) to service_role;

insert into public.app_settings (key, value) values
  ('ai_auto', '{"enabled":false}'::jsonb),
  ('ai_keys', '{}'::jsonb),
  ('ai_card', '{"text":""}'::jsonb),
  ('ai_default_model', '"gemini-flash"'::jsonb),
  ('ai_pro_model', '"gemini-pro"'::jsonb),
  ('ai_models_custom', '[]'::jsonb)
on conflict (key) do nothing;

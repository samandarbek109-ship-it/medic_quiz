-- 0008: v27 — ustoz ish maydoni (tenant) izolyatsiyasi, yordamchilar, tarif narxlari
-- Idempotent: qayta ishga tushirish xavfsiz (add column if not exists).
--
-- Kod ushbu ustunlarni ishlatadi:
--   profiles.assistant_of      — yordamchi qaysi ustoz ish maydoniga tegishli (NULL = emas)
--   profiles.student_price_uzs — ustoz o'z o'quvchilari uchun narx (NULL = kurs narxi)
--   profiles.student_price_days— shu narx muddati (kun)
--   modules.teacher_id         — bo'lim qaysi ustoz ish maydoniki (NULL = umumiy)
--   tests.teacher_id           — test qaysi ustoz ish maydoniki (NULL = umumiy bank)
--   plan_prices                — ustoz obuna tariflari narxi (start / pro / business)
--   app_settings.default_look  — butun ilova uchun standart ko'rinish (fon/uslub/o'lcham)
--   bot_events.update_id       — Telegram update_id takrorlarini filtrla (unique)

alter table public.profiles add column if not exists assistant_of uuid references public.profiles(id) on delete set null;
alter table public.profiles add column if not exists student_price_uzs integer;
alter table public.profiles add column if not exists student_price_days integer;

alter table public.modules add column if not exists teacher_id uuid references public.profiles(id) on delete set null;
alter table public.tests add column if not exists teacher_id uuid references public.profiles(id) on delete set null;

create index if not exists profiles_assistant_of_idx on public.profiles (assistant_of);
create index if not exists modules_teacher_idx on public.modules (teacher_id);
create index if not exists tests_teacher_idx on public.tests (teacher_id);

-- ============ USTOZ OBUNA TARIFLARI NARXI ============
create table if not exists public.plan_prices (
  plan       text primary key check (plan in ('start','pro','business')),
  price_uzs  integer not null default 0,
  days       integer not null default 30,
  updated_at timestamptz not null default now()
);

insert into public.plan_prices (plan, price_uzs, days) values
  ('start', 49000, 30),
  ('pro', 99000, 30),
  ('business', 199000, 30)
on conflict (plan) do nothing;

alter table public.plan_prices enable row level security;

-- ============ STANDART KO'RINISH ============
insert into public.app_settings (key, value)
values ('default_look', '{"theme":"aura-night","bg":"madina","density":"normal"}'::jsonb)
on conflict (key) do nothing;

-- ============ BOT: update_id dedupe ============
alter table public.bot_events add column if not exists update_id bigint;

create unique index if not exists bot_events_update_id_uniq
  on public.bot_events (update_id) where update_id is not null;

-- ============ BOT: update_id dedupe jadvali ============
create table if not exists public.bot_updates (
  update_id  bigint primary key,
  created_at timestamptz not null default now()
);

alter table public.bot_updates enable row level security;

alter table public.quiz_runs alter column status set default 'active';

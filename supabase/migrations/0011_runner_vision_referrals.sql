-- ============================================================
-- 0011: test yuboruvchi «runner» holati, guruh xabarlari xotirasi,
--       multimodal (rasm/ovoz) javoblar va taklif (referral) tizimi.
-- Idempotent: bir necha marta yuborilsa ham xato bermaydi.
-- ============================================================

-- 1) quiz_runs — navbatdagi savol vaqti va runner jarayoni
alter table if exists public.quiz_runs add column if not exists next_at        timestamptz;
alter table if exists public.quiz_runs add column if not exists runner_at      timestamptz;
alter table if exists public.quiz_runs add column if not exists secs           jsonb default '[]'::jsonb;
alter table if exists public.quiz_runs add column if not exists total          integer;
alter table if exists public.quiz_runs add column if not exists title          text;
alter table if exists public.quiz_runs add column if not exists deadline       timestamptz;

create index if not exists quiz_runs_active_idx on public.quiz_runs (chat_id, status, created_at desc);
create index if not exists quiz_runs_due_idx    on public.quiz_runs (status, next_at);

-- 2) quiz_answers — run bo'yicha javoblar (har test alohida)
create index if not exists quiz_answers_run_created_idx on public.quiz_answers (run_id, created_at desc);

-- 2b) quiz_polls — so'rovnoma qaysi testga (run) tegishli
alter table if exists public.quiz_polls add column if not exists run_id uuid;
create index if not exists quiz_polls_run_idx on public.quiz_polls (run_id);

-- 3) guruh xabarlari xotirasi — bot guruhdagi yozishmalarni «o'qib» turadi
create table if not exists public.bot_group_msgs (
  id          bigserial primary key,
  chat_id     bigint not null,
  user_id     bigint,
  name        text,
  text        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists bot_group_msgs_chat_idx on public.bot_group_msgs (chat_id, created_at desc);
create index if not exists bot_group_msgs_created_idx on public.bot_group_msgs (created_at desc);
alter table public.bot_group_msgs enable row level security;

-- 4) taklif (referral) — natija ustuni va indeks allaqachon bor, faqat ruxsatlar
alter table if exists public.bot_referrals enable row level security;

-- 5) eski (run_id'siz) javoblar uchun yagona indeks — upsert ishlashi shart
--    (qisman indeks ON CONFLICT tomonidan ishlatilmaydi; qo'shimcha to'liq indeks yo'q)
--    Hech narsa qilmaymiz: yangi javoblar har doim run_id bilan yoziladi.

-- 6) tozalash: juda eski faol runlar (osilib qolganlar) yopiladi
update public.quiz_runs
   set status = 'done'
 where status = 'active'
   and coalesce(heartbeat_at, created_at) < now() - interval '2 hours';

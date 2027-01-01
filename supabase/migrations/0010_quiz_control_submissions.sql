-- ============================================================
-- 0010: v28 — testni to'xtatish (heartbeat/stop/report), /davom,
-- o'quvchi topshiriqlari (student_submissions), kanal kontenti (channel_posts).
-- Idempotent — qayta yuborish xavfsiz.
-- ============================================================

-- 1) quiz_runs: yuboruvchi tirikligi (heartbeat), to'xtatish izi, yuborilgan savol soni
alter table public.quiz_runs add column if not exists heartbeat_at timestamptz;
alter table public.quiz_runs add column if not exists stopped_at  timestamptz;
alter table public.quiz_runs add column if not exists stopped_by  bigint;
alter table public.quiz_runs add column if not exists sent_count  integer not null default 0;
create index if not exists quiz_runs_chat_status_idx on public.quiz_runs (chat_id, status);

-- 2) o'quvchi topshiriqlari (botga yuborilgan ovoz/rasm/matn — ustoz tekshiradi)
create table if not exists public.student_submissions (
  id          uuid primary key default gen_random_uuid(),
  chat_id     bigint,
  user_id     bigint,
  profile_id  uuid references public.profiles(id) on delete set null,
  lesson_id   uuid references public.lessons(id) on delete set null,
  kind        text not null default 'text' check (kind in ('voice','photo','video','text','document')),
  file_id     text,
  file_url    text,
  caption     text,
  text        text,
  status      text not null default 'pending' check (status in ('pending','accepted','redo')),
  review_note text,
  score       integer,
  reviewed_by bigint,
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists student_submissions_status_idx  on public.student_submissions (status, created_at desc);
create index if not exists student_submissions_profile_idx on public.student_submissions (profile_id);
alter table public.student_submissions enable row level security;

-- 3) kanal kontenti (egasi kanalidan qayta ishlatish uchun zaxira)
create table if not exists public.channel_posts (
  id         uuid primary key default gen_random_uuid(),
  chat_id    bigint not null,
  message_id integer,
  kind       text not null default 'text' check (kind in ('text','photo','video','voice','audio','document')),
  text       text,
  file_id    text,
  created_at timestamptz not null default now()
);
create index if not exists channel_posts_created_idx on public.channel_posts (created_at desc);
create index if not exists channel_posts_unique_idx  on public.channel_posts (chat_id, message_id);
alter table public.channel_posts enable row level security;

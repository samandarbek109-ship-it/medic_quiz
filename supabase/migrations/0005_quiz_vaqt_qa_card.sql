-- v25 (2026-12-31): bot guruh test vaqti · savol-javob · to'lov kartasi · obuna muddati
-- 1) tests.quiz_sec — Telegram guruhidagi testda har bir savol uchun vaqt (soniya).
--    Admin bot orqali /vaqt buyrug'i bilan har bir test uchun o'zgartiradi.
-- 2) courses.subscription_days — obunaning standart muddati (kun).
-- 3) qa_threads — o'quvchilarning savol-javob yozishmalari (o'quvchi savol yozadi,
--    ustoz javob yozadi; javob bot orqali o'quvchiga yetkaziladi).
-- 4) qa_prompts — botning «savolni reply qilib yozing» xabari ro'yxati
--    (guruh ichida reply orqali savol yuborish uchun).
-- 5) payment_card — admin yuklaydigan to'lov kartasi rasm (app_settings da saqlanadi).

alter table public.tests
  add column if not exists quiz_sec integer not null default 40;

alter table public.courses
  add column if not exists subscription_days integer not null default 30;

-- ============ SaaSLAR (Q&A) ============
create table if not exists public.qa_threads (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid references public.profiles(id) on delete cascade,
  teacher_id  uuid references public.profiles(id) on delete set null,
  lesson_id   uuid references public.lessons(id) on delete set null,
  chat_id     bigint,                                  -- guruhda kelgan chat (reply uchun)
  question    text,
  answer      text,
  status      text not null default 'pending'
              check (status in ('pending','answered')),
  created_at  timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists qa_threads_student_idx on public.qa_threads(student_id, created_at desc);
create index if not exists qa_threads_teacher_idx on public.qa_threads(teacher_id, status, created_at desc);
create index if not exists qa_threads_status_idx on public.qa_threads(status, created_at desc);

create table if not exists public.qa_prompts (
  thread_id  uuid not null references public.qa_threads(id) on delete cascade,
  chat_id    bigint not null,                          -- qancha chatda etgan xabar
  message_id integer not null,                         -- bot xabari id (reply uchun)
  created_at timestamptz not null default now(),
  primary key (thread_id, chat_id, message_id)
);

-- RLS: yangi jadvallarda ham yopiq (faqat edge function service_role orqali)
alter table public.qa_threads enable row level security;
alter table public.qa_prompts enable row level security;

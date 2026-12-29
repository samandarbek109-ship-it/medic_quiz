-- medic-quiz-lms: asosiy sxema
-- Idempotent: qayta ishga tushirish xavfsiz.

create extension if not exists pgcrypto;

-- ============ USERS ============
create table if not exists public.profiles (
  id                uuid primary key default gen_random_uuid(),
  telegram_id       bigint unique not null,
  username          text,
  first_name        text not null default '',
  last_name         text,
  photo_url         text,
  phone             text,
  role              text not null default 'student' check (role in ('student','teacher','admin')),
  is_blocked        boolean not null default false,
  subscription_end  timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- ============ COURSES / MODULES / LESSONS ============
create table if not exists public.courses (
  id           uuid primary key default gen_random_uuid(),
  slug         text unique not null,
  title        text not null,
  description  text,
  category     text not null default 'umumiy',
  cover_url    text,
  price_uzs    integer not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists public.modules (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses(id) on delete cascade,
  title       text not null,
  order_index integer not null default 0
);

create table if not exists public.lessons (
  id           uuid primary key default gen_random_uuid(),
  module_id    uuid not null references public.modules(id) on delete cascade,
  title        text not null,
  description  text,
  video_url    text,
  pdf_url      text,
  order_index  integer not null default 0,
  duration_min integer not null default 0,
  deadline_at  timestamptz,
  is_published boolean not null default true,
  created_at   timestamptz not null default now()
);

-- vazifa / test / yodlash topshirig'i
create table if not exists public.tasks (
  id           uuid primary key default gen_random_uuid(),
  lesson_id    uuid not null references public.lessons(id) on delete cascade,
  kind         text not null default 'task' check (kind in ('task','test','recitation')),
  title        text not null,
  description  text,
  deadline_at  timestamptz,
  max_score    integer not null default 100,
  order_index  integer not null default 0
);

-- ============ GROUPS ============
create table if not exists public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  course_id   uuid references public.courses(id) on delete set null,
  teacher_id  uuid references public.profiles(id) on delete set null,
  schedule    text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id   uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  joined_at  timestamptz not null default now(),
  primary key (group_id, student_id)
);

-- ============ PROGRESS ============
create table if not exists public.lesson_progress (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references public.profiles(id) on delete cascade,
  lesson_id       uuid not null references public.lessons(id) on delete cascade,
  watched_percent integer not null default 0 check (watched_percent between 0 and 100),
  tasks_done      integer not null default 0,
  tests_passed    boolean not null default false,
  completed       boolean not null default false,
  stars           integer not null default 0 check (stars between 0 and 3),
  score           integer not null default 0,
  on_time         boolean not null default true,
  completed_at    timestamptz,
  updated_at      timestamptz not null default now(),
  unique (student_id, lesson_id)
);

-- ============ LIVE / ATTENDANCE ============
create table if not exists public.live_sessions (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid references public.groups(id) on delete cascade,
  lesson_id        uuid references public.lessons(id) on delete set null,
  title            text not null,
  zoom_meeting_id  text,
  zoom_passcode    text,
  starts_at        timestamptz not null,
  duration_min     integer not null default 60,
  present_window   integer not null default 10,  -- 0-10 daq = keldi
  late_window      integer not null default 20,  -- 10-20 daq = kechikdi
  min_attend_min   integer not null default 30,  -- shu vaqtdan kam = kelmadi
  created_at       timestamptz not null default now()
);

create table if not exists public.attendance (
  id               uuid primary key default gen_random_uuid(),
  live_session_id  uuid not null references public.live_sessions(id) on delete cascade,
  student_id       uuid not null references public.profiles(id) on delete cascade,
  joined_at        timestamptz,
  left_at          timestamptz,
  duration_minutes integer not null default 0,
  status           text not null default 'absent' check (status in ('present','late','absent')),
  penalty_points   integer not null default 0,
  waived           boolean not null default false,
  unique (live_session_id, student_id)
);

-- ============ CHAT ============
create table if not exists public.chat_rooms (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null default 'group' check (kind in ('group','dm')),
  group_id    uuid references public.groups(id) on delete cascade,
  title       text not null,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.chat_room_members (
  room_id      uuid not null references public.chat_rooms(id) on delete cascade,
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (room_id, profile_id)
);

create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references public.chat_rooms(id) on delete cascade,
  sender_id   uuid not null references public.profiles(id) on delete cascade,
  kind        text not null default 'text' check (kind in ('text','image','voice','file')),
  body        text,
  file_url    text,
  reply_to    uuid references public.messages(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists messages_room_idx on public.messages(room_id, created_at desc);

-- ============ TESTS ============
create table if not exists public.tests (
  id            uuid primary key default gen_random_uuid(),
  lesson_id     uuid references public.lessons(id) on delete cascade,
  task_id       uuid references public.tasks(id) on delete cascade,
  title         text not null,
  kind          text not null default 'single' check (kind in ('single','listening')),
  duration_sec  integer not null default 900,
  max_plays     integer not null default 2,
  seek_limit_sec integer not null default 10,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

create table if not exists public.questions (
  id            uuid primary key default gen_random_uuid(),
  test_id       uuid not null references public.tests(id) on delete cascade,
  body          text not null,
  options       jsonb not null default '[]'::jsonb,
  correct_index integer not null default 0,
  points        integer not null default 1,
  audio_url     text,
  order_index   integer not null default 0
);

create table if not exists public.test_attempts (
  id          uuid primary key default gen_random_uuid(),
  test_id     uuid not null references public.tests(id) on delete cascade,
  student_id  uuid not null references public.profiles(id) on delete cascade,
  attempt_no  integer not null default 1,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  score       integer not null default 0,
  max_score   integer not null default 0,
  warnings    integer not null default 0,
  status      text not null default 'in_progress'
              check (status in ('in_progress','submitted','auto_finished','reset')),
  answers     jsonb not null default '{}'::jsonb,
  unique (student_id, test_id, attempt_no)
);

-- ============ RECITATIONS ============
create table if not exists public.recitations (
  id           uuid primary key default gen_random_uuid(),
  task_id      uuid references public.tasks(id) on delete set null,
  lesson_id    uuid references public.lessons(id) on delete set null,
  student_id   uuid not null references public.profiles(id) on delete cascade,
  video_url    text not null,
  duration_sec integer not null default 0,
  status       text not null default 'pending' check (status in ('pending','approved','rejected')),
  score        integer,
  stars        integer check (stars between 0 and 3),
  feedback     text,
  reviewed_by  uuid references public.profiles(id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);

-- ============ PENALTIES / PAYMENTS / PROCTORING / AUDIT ============
create table if not exists public.penalties (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.profiles(id) on delete cascade,
  kind        text not null default 'attendance'
              check (kind in ('attendance','proctoring','deadline','other')),
  reason      text not null,
  points      integer not null default 0,
  amount_uzs  integer not null default 0,
  waived      boolean not null default false,
  waived_by   uuid references public.profiles(id) on delete set null,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.payments (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.profiles(id) on delete cascade,
  amount_uzs     integer not null default 0,
  method         text not null default 'manual' check (method in ('click','payme','uzum','manual')),
  receipt_url    text,
  status         text not null default 'pending' check (status in ('pending','approved','rejected')),
  period_days    integer not null default 30,
  external_id    text,
  reviewed_by    uuid references public.profiles(id) on delete set null,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now()
);

create table if not exists public.proctoring_logs (
  id          uuid primary key default gen_random_uuid(),
  attempt_id  uuid references public.test_attempts(id) on delete cascade,
  student_id  uuid references public.profiles(id) on delete cascade,
  event       text not null,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text not null,
  entity     text,
  entity_id  text,
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- foydali indekslar
create index if not exists lesson_progress_student_idx on public.lesson_progress(student_id);
create index if not exists attendance_student_idx on public.attendance(student_id);
create index if not exists attempts_student_idx on public.test_attempts(student_id);
create index if not exists penalties_student_idx on public.penalties(student_id);
create index if not exists payments_student_idx on public.payments(student_id);

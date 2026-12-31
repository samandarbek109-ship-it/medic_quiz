-- 0004: v24 — promo, YouTube avtomatik sinxron, 15 savolli quiz-bank
-- Idempotent: qayta ishga tushirish xavfsiz (add column if not exists).
--
-- Kod ushbu ustunlarni ishlatadi:
--   tests.book_no / section_no / covers — quiz-bank bo'limlari (1..4-kitob × 12)
--   tests.html                          — HTML-quiz testlari (tg-study)
--   lessons.page_url / video_tg         — dars sahifasi / Telegramdagi video
--   bot_groups                          — bot qo'shilgan guruh/kanallar (promo shu yerga)
--   lesson_tests                        — dars ↔ test bog'lanishi

alter table public.tests add column if not exists book_no integer;
alter table public.tests add column if not exists section_no integer;
alter table public.tests add column if not exists covers integer[] not null default '{}';
alter table public.tests add column if not exists html text;

create index if not exists tests_book_section_idx
  on public.tests (book_no, section_no);

alter table public.lessons add column if not exists page_url text;
alter table public.lessons add column if not exists video_tg text;

create table if not exists public.bot_groups (
  chat_id      bigint primary key,
  title        text,
  kind         text not null default 'group',
  added_by     bigint,
  last_seen_at timestamptz,
  created_at   timestamptz not null default now()
);

create table if not exists public.lesson_tests (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  test_id   uuid not null references public.tests(id) on delete cascade,
  primary key (lesson_id, test_id)
);

-- Darsdagi testlar tez topilsin (lesson_id bo'yicha so'rovlar)
create index if not exists tests_lesson_idx on public.tests (lesson_id);

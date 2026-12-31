-- 0006: v26 — ustoz sozlamalari, shaxsiy havola, darslarga ustoz biriktirish
-- Idempotent: qayta ishga tushirish xavfsiz (add column if not exists).
--
-- Kod ushbu ustunlarni ishlatadi:
--   profiles.teacher_token   — ustozning shaxsiy havola tokeni (o'z talabalarini qo'shish)
--   lessons.teacher_id       — darsni qaysi ustoz vaqtni qo'shgan (ustoz faqat o'z darsini boshqaradi)

alter table public.profiles add column if not exists teacher_token text;

alter table public.lessons add column if not exists teacher_id uuid references public.profiles(id) on delete set null;

create index if not exists lessons_teacher_idx on public.lessons (teacher_id);
create index if not exists profiles_teacher_token_idx on public.profiles (teacher_token);

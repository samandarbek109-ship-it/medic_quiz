-- RLS + leaderboard + storage buckets
-- Barcha jadvallarda RLS yoqiladi. Faqat katalog (kurs/dars/vazifa/test sarlavhalari)
-- anonim o'qishga ochiq; shaxsiy ma'lumotlar faqat edge function (service_role) orqali.

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','courses','modules','lessons','tasks','groups','group_members',
    'lesson_progress','live_sessions','attendance','chat_rooms','chat_room_members',
    'messages','tests','questions','test_attempts','recitations','penalties',
    'payments','proctoring_logs','audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- katalog: ochiq o'qish
drop policy if exists catalog_read_courses on public.courses;
create policy catalog_read_courses on public.courses for select using (is_active);
drop policy if exists catalog_read_modules on public.modules;
create policy catalog_read_modules on public.modules for select using (true);
drop policy if exists catalog_read_lessons on public.lessons;
create policy catalog_read_lessons on public.lessons for select using (is_published);
drop policy if exists catalog_read_tasks on public.tasks;
create policy catalog_read_tasks on public.tasks for select using (true);
drop policy if exists catalog_read_tests on public.tests;
create policy catalog_read_tests on public.tests for select using (is_active);

-- qolgan jadvallar uchun policy yo'q => anon/authenticated uchun yopiq.

-- ============ LEADERBOARD ============
create or replace view public.v_leaderboard as
with base as (
  select 'tests'::text as category, student_id, sum(score)::numeric as score
    from public.test_attempts where status in ('submitted','auto_finished') group by student_id
  union all
  select 'recitation', student_id, sum(coalesce(score,0))::numeric
    from public.recitations where status = 'approved' group by student_id
  union all
  select 'attendance', student_id,
         sum(case when status = 'present' then 10 when status = 'late' then 6 else 0 end)::numeric
    from public.attendance where waived = false group by student_id
), pen as (
  select student_id, sum(points)::numeric as p from public.penalties where waived = false group by student_id
)
select category, student_id, score from base
union all
select 'total', b.student_id, sum(b.score) - coalesce(max(pn.p), 0)
  from base b left join pen pn on pn.student_id = b.student_id group by b.student_id;

-- ============ STORAGE ============
insert into storage.buckets (id, name, public)
values ('receipts','receipts', false), ('recitations','recitations', false)
on conflict (id) do nothing;

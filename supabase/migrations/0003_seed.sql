-- Boshlang'ich REAL kontent (kurs, darslar, testlar, guruh, jonli dars jadvali).
-- Hech qanday soxta o'quvchi/ball yo'q — faqat o'quv materiali.

do $$
declare
  v_course uuid;
  v_mod1 uuid;
  v_mod2 uuid;
  v_lesson uuid;
  v_task uuid;
  v_test uuid;
  v_group uuid;
  v_room uuid;
  l record;
begin
  select id into v_course from public.courses where slug = 'klinik-konikmalar';
  if v_course is not null then
    raise notice 'seed allaqachon bajarilgan';
    return;
  end if;

  insert into public.courses (slug, title, description, category, price_uzs)
  values ('klinik-konikmalar',
          'Klinik ko''nikmalar va diagnostika',
          'Bemor bilan muloqotdan tortib EKG tahliligacha — amaliy klinik ko''nikmalar kursi.',
          'klinik', 350000)
  returning id into v_course;

  insert into public.modules (course_id, title, order_index) values (v_course, 'Bemor bilan ishlash asoslari', 1) returning id into v_mod1;
  insert into public.modules (course_id, title, order_index) values (v_course, 'Instrumental tekshiruvlar', 2) returning id into v_mod2;

  -- ---------- 1-modul darslari ----------
  insert into public.lessons (module_id, title, description, order_index, duration_min, deadline_at)
  values (v_mod1, 'Anamnez yig''ish va bemor bilan muloqot',
          'Shikoyat, kasallik tarixi va hayot anamnezini yig''ish algoritmi.',
          1, 32, now() + interval '7 days')
  returning id into v_lesson;
  insert into public.tasks (lesson_id, kind, title, deadline_at, max_score)
  values (v_lesson, 'test', 'Anamnez yig''ish — test', now() + interval '7 days', 100) returning id into v_task;
  insert into public.tests (lesson_id, task_id, title, kind, duration_sec, is_active)
  values (v_lesson, v_task, 'Anamnez yig''ish — test', 'single', 600, true) returning id into v_test;
  insert into public.questions (test_id, body, options, correct_index, order_index) values
    (v_test, 'Bemordan shikoyatlarni so''rashda birinchi navbatda nima aniqlanadi?',
      '["Shikoyatning boshlanish vaqti va rivojlanishi","Faqat laboratoriya natijalari","Bemorning telefon raqami","Qarindoshlarining ish joyi"]', 0, 1),
    (v_test, 'Hayot anamnezi nimani o''z ichiga oladi?',
      '["Faqat hozirgi kasallik belgilarini","O''tgan kasalliklar, operatsiyalar, allergiya va oilaviy tarixni","Faqat qon tahlili natijalarini","Faqat bemorning yoshini"]', 1, 2),
    (v_test, 'Normada katta yoshli odamda yurak urish tezligi daqiqada nechchi?',
      '["40-50","60-90","100-120","120-140"]', 1, 3),
    (v_test, 'Nafas olish tezligi normada (kattalar, nafas/min):',
      '["6-8","12-20","24-30","30-40"]', 1, 4),
    (v_test, 'Arterial gipertenziya tashxisi qanday qiymatlarda qo''yiladi?',
      '["120/80 mm sim. ust.","130/85 mm sim. ust. dan past","140/90 mm sim. ust. va undan yuqori","100/60 mm sim. ust."]', 2, 5),
    (v_test, 'Tana harorati 39.1-41.0 °C qanday baholanadi?',
      '["Subfebril","Febril","Pikretik (yuqori isitma)","Norma"]', 2, 6);

  insert into public.lessons (module_id, title, description, order_index, duration_min, deadline_at)
  values (v_mod1, 'Umumiy ko''rik: inspeksiya va palpatsiya',
          'Terini, shilliq qavatlarni va limfa tugunlarini baholash.', 2, 28, now() + interval '14 days')
  returning id into v_lesson;
  insert into public.tasks (lesson_id, kind, title, deadline_at, max_score)
  values (v_lesson, 'task', 'Ko''rik bayonnomasini yozish', now() + interval '14 days', 100);

  insert into public.lessons (module_id, title, description, order_index, duration_min, deadline_at)
  values (v_mod1, 'Arterial bosim va pulsni baholash',
          'AB o''lchash texnikasi, puls xususiyatlari, ortostatik sinama.', 3, 30, now() + interval '21 days')
  returning id into v_lesson;
  insert into public.tasks (lesson_id, kind, title, deadline_at, max_score)
  values (v_lesson, 'recitation', 'AB o''lchash texnikasini videoga olish', now() + interval '21 days', 100);

  -- ---------- 2-modul darslari ----------
  insert into public.lessons (module_id, title, description, order_index, duration_min, deadline_at)
  values (v_mod2, 'Yurak auskultatsiyasi: asosiy tonlar',
          'I va II tonlar, ularning eshitilish nuqtalari, shovqinlar.', 4, 35, now() + interval '28 days')
  returning id into v_lesson;
  insert into public.tasks (lesson_id, kind, title, deadline_at, max_score)
  values (v_lesson, 'task', 'Tonlarni tavsiflash mashqi', now() + interval '28 days', 100);

  insert into public.lessons (module_id, title, description, order_index, duration_min, deadline_at)
  values (v_mod2, 'O''pka auskultatsiyasi va perkussiya',
          'Vezikulyar va bronxial nafas, xirillashlar, perkussiya tovushlari.', 5, 30, now() + interval '35 days')
  returning id into v_lesson;

  insert into public.lessons (module_id, title, description, order_index, duration_min, deadline_at)
  values (v_mod2, 'EKG asoslari: normal EKG tahlili',
          'P-QRS-T tishchalari, intervallar, yurak o''qi.', 6, 40, now() + interval '42 days')
  returning id into v_lesson;
  insert into public.tasks (lesson_id, kind, title, deadline_at, max_score)
  values (v_lesson, 'test', 'EKG asoslari — test', now() + interval '42 days', 100) returning id into v_task;
  insert into public.tests (lesson_id, task_id, title, kind, duration_sec, is_active)
  values (v_lesson, v_task, 'EKG asoslari — test', 'single', 600, true) returning id into v_test;
  insert into public.questions (test_id, body, options, correct_index, order_index) values
    (v_test, 'EKGda P tishchasi nimani aks ettiradi?',
      '["Qorinchalar repolyarizatsiyasi","Bo''lmachalar depolarizatsiyasi","Yurak o''qi","Qorinchalar gipertrofiyasi"]', 1, 1),
    (v_test, 'Normal EKGda QRS kompleksi kengligi qancha?',
      '["0.06-0.10 s","0.12-0.20 s","0.20-0.30 s","0.30-0.40 s"]', 0, 2),
    (v_test, 'Qorinchalar fibrilyatsiyasining EKG belgisi:',
      '["Tartibsiz to''lqinlar, QRS kompleksi yo''q","Kengaygan QRS, P tishchasi saqlangan","Cho''qqilashgan T tishchasi","PR interval uzayishi"]', 0, 3),
    (v_test, 'ST segmentining 2 mm dan yuqori ko''tarilishi qaysi holatga xos?',
      '["Miokard infarkti","Gipokaliemiya","Surunkali perikardit","Normal variant"]', 0, 4),
    (v_test, 'Yurak o''qining chapga og''ishi belgisi:',
      '["I va aVL da R tishchasi baland","III va aVF da R baland","V1 da R baland","P tishchasi yo''q"]', 0, 5),
    (v_test, '25 mm/s tezlikda 1 mm qancha vaqtga teng?',
      '["0.02 s","0.04 s","0.10 s","0.20 s"]', 1, 6);

  -- tinglash testi (listening): audio keyin yuklanadi
  insert into public.tasks (lesson_id, kind, title, deadline_at, max_score)
  values (v_lesson, 'test', 'Klinik suhbat — tinglash testi', now() + interval '45 days', 100) returning id into v_task;
  insert into public.tests (lesson_id, task_id, title, kind, duration_sec, max_plays, seek_limit_sec, is_active)
  values (v_lesson, v_task, 'Klinik suhbat — tinglash testi', 'listening', 900, 2, 10, true) returning id into v_test;
  insert into public.questions (test_id, body, options, correct_index, order_index) values
    (v_test, 'Bemor qanday shikoyat bilan murojaat qildi?',
      '["Bosh og''rig''i","Ko''krak qafasidagi og''riq","Qorin og''rig''i","Bo''g''im og''rig''i"]', 1, 1),
    (v_test, 'Shifokor qaysi tekshiruvni birinchi tavsiya qildi?',
      '["EKG","Kompyuter tomografiyasi","Umumiy qon tahlili","MRT"]', 0, 2),
    (v_test, 'Og''riq qachon kuchayadi?',
      '["Tinch holatda","Jismoniy zo''riqishda","Ovqatdan keyin","Uyquda"]', 1, 3);

  -- ---------- guruh va jonli darslar ----------
  insert into public.groups (name, course_id, schedule)
  values ('101-guruh', v_course, 'Du/Cho/Ju 18:00') returning id into v_group;

  insert into public.live_sessions (group_id, lesson_id, title, starts_at, duration_min)
  select v_group, l.id, 'Jonli dars: ' || l.title, now() + (l.order_index || ' days')::interval + interval '1 hour', 60
  from public.lessons l
  join public.modules m on m.id = l.module_id
  where m.course_id = v_course and l.order_index in (1, 4);

  insert into public.chat_rooms (kind, group_id, title)
  values ('group', v_group, '101-guruh — umumiy chat') returning id into v_room;

  raise notice 'seed tayyor: % ', v_course;
end $$;

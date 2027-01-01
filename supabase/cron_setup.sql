-- ============================================================
-- tg-bot cron tozalashi (pg_cron)
-- Avtomatik promo/kunlik/guruh savoli ENDPOINTLARI ham DISABLED.
-- Bu skript placeholder URL chaqirmaydi va quiz-bankni qayta yaratmaydi.
-- Quiz runner jobblari (mq-quiztick, mq-quizreap) saqlanadi.
-- ============================================================

-- Eski va joriy avtomatik jobblar. Joq bo'lmasa e'tiborsiz qoldiriladi;
-- qayta yuborish xavfsiz (idempotent).
do $$
declare
  v_job text;
begin
  foreach v_job in array array[
    'tg-dars-ertalab',
    'tg-savol-kechqurun',
    'tg-guruh-savol',
    'tg-promo-kunlik'
  ] loop
    if exists (select 1 from cron.job where jobname = v_job) then
      perform cron.unschedule(v_job);
    end if;
  end loop;
end;
$$;

-- Kontent sinxroni va test navbatini o'zgartirmaymiz.
-- YouTube sinxroni AI/promo jobb emas; mavjud jobbni shu skript o'chirmaydi.
-- Manual istasangiz:
--   /promo, /kunlik, /test, /ovoz
-- YouTube sinxroni yoki quiz runner'ni yangidan schedule qilish kerak bo'lsa,
-- Supabase projekt ref va anonymous key bilan separately konfigur qiling.

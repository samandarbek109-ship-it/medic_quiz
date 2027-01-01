-- ============================================================
-- tg-bot avtomatik ishlari (pg_cron + pg_net)
-- Loyiha: Supabase SQL Editor'da BIR MARTA yuboring.
-- YOUR_PROJECT_REF va YOUR_ANON_KEY o'rniga SUPABASE_URL / ANON_KEY
-- qiymatlarini yozing (Project Settings → API).
-- Oldindan shu nomli ishlar bo'lsa, avval pastdagi unschedule qatorlarini
-- ochib (radiusdan chiqarib) yuboring, keyin schedule'ni yuboring.
-- ============================================================

-- select cron.unschedule('tg-yt-sync');
-- select cron.unschedule('tg-promo-kunlik');

-- 1) YouTube sinxron: har 30 daqiqada yangi darslar bazaga tushadi (2-kitob ham)
select cron.schedule(
  'tg-yt-sync',
  '*/30 * * * *',
  $$
  select net.http_get(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/tg-bot?cron=syncyt',
    headers := '{"apikey":"YOUR_ANON_KEY","Authorization":"Bearer YOUR_ANON_KEY"}'::jsonb
  );
  $$
);

-- 2) Promo: har kuni 12:00 (Toshkent) — bot turgan barcha guruh/kanallarga
--    (UTC: 07:00). Kuniga bir martadan himoya botning o'zida ham bor.
select cron.schedule(
  'tg-promo-kunlik',
  '0 7 * * *',
  $$
  select net.http_get(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/tg-bot?cron=promo',
    headers := '{"apikey":"YOUR_ANON_KEY","Authorization":"Bearer YOUR_ANON_KEY"}'::jsonb
  );
  $$
);

-- 3) Quiz-bank (720 savol): scheduling kerak emas — bir marta qo'lda chaqiring.
--    Idempotent: qayta chaqirsangiz ham takror savol/test yaratmaydi.
--    (Yoki brauzerdan: https://YOUR_PROJECT_REF.supabase.co/functions/v1/tg-bot?cron=quizbank)
select net.http_get(
  url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/tg-bot?cron=quizbank',
  headers := '{"apikey":"YOUR_ANON_KEY","Authorization":"Bearer YOUR_ANON_KEY"}'::jsonb
);

-- 4) Guruh kunlik savoli (multimodal v29): har kuni 17:00 UTC = 22:00 Toshkent —
--    bot turgan GURUHLARGA Telegram quiz poll tashlaydi (darhol javob + izoh).
--    Kunlik bir marta himoya botning o'zida ham bor (postedToday('guruh')).
select cron.schedule(
  'tg-guruh-savol',
  '0 17 * * *',
  $$
  select net.http_get(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/tg-bot?cron=guruh',
    headers := '{"apikey":"YOUR_ANON_KEY","Authorization":"Bearer YOUR_ANON_KEY"}'::jsonb
  );
  $$
);

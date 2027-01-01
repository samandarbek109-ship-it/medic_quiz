-- ============================================================
-- 0012: Ikkinchi (multimodal) AI bot xotirasini asosiy botdan ajratish.
-- Idempotent — qayta yuborish xavfsiz.
-- ============================================================
alter table if exists public.ai_messages
  add column if not exists bot text not null default 'main';

create index if not exists ai_messages_bot_tg_idx
  on public.ai_messages (bot, telegram_id, created_at desc);

-- ============================================================
-- 0011: v29 — multimodal (rasm/ovoz) va o'sish (taklif/referral, guruh savoli).
-- Idempotent — qayta yuborish xavfsiz.
-- ============================================================

-- 1) taklif (referral): kim kimni taklif qilgani — har do'st uchun +3 ball
create table if not exists public.bot_referrals (
  id          uuid primary key default gen_random_uuid(),
  referrer_id bigint not null,
  friend_id   bigint not null unique,
  rewarded    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists bot_referrals_referrer_idx on public.bot_referrals (referrer_id, created_at desc);
alter table public.bot_referrals enable row level security;

-- 2) botga kelgan rasm — «🧾 Bu chek» tugmasi uchun vaqtincha eslab qolinadi
create table if not exists public.bot_media (
  id         text primary key,
  chat_id    bigint not null,
  message_id integer,
  user_id    bigint,
  kind       text not null default 'photo',
  file_id    text not null,
  caption    text,
  created_at timestamptz not null default now()
);
create index if not exists bot_media_chat_idx on public.bot_media (chat_id, created_at desc);
alter table public.bot_media enable row level security;

-- 3) kunlik guruh savoli: question_id bo'sh bo'lishi mumkin (BANK_TESTS dan poll)
--    (quiz_polls.question_id allaqachon nullable, faqat hujjat uchun izoh)
comment on column public.quiz_polls.question_id is
  'Savol id (questions.id) — bank savoli bo‘lsa NULL (kunlik guruh savoli)';

-- 4) study_points.kind: 'invite' (taklif bonusi) — cheklov yo'q, faqat indeks
create index if not exists study_points_kind_ref_idx on public.study_points (kind, ref_id);

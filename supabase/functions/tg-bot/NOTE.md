# tg-bot — deploy holati

Joriy **deployed** versiya: **v18** (Supabase: eskydtbogeafushwwhtm).

v18 da: haqiqiy Telegram quiz (`sendPoll`, `type: 'quiz'`, `correct_option_id`,
`is_anonymous: false`, `quiz_polls` jadvali orqali `poll_answer` → `quiz_answers`),
`/reyting` (ilovadagi reyting guruhga), `/video N <url>` va `tg:<file_id>` bilan video,
`/dars N` (YouTube / mp4 / file_id / video yo'q holati), `/natija`, `/javoblar`,
`/tuz`, owner buyruqlari, tabiiy til (`test ber`, `reyting qani`, `3-darsni tashla`).

Diqqat: `index.ts` dagi matn v18 bilan 1:1 mos bo'lmasligi mumkin (funksiya panelida
ixchamlashtirilgan). Keyingi tahrirdan oldin Supabase Dashboard → Edge Functions → tg-bot
dan kodni olib, shu faylga qo'yish tavsiya etiladi.

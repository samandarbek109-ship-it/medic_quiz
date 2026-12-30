# tg-bot — deploy holati

**Deployed: v19** (Supabase: eskydtbogeafushwwhtm)

v19 da qo'shilgan:
- **Kanal/guruhdan avtomatik video import:** botni kanalga admin qilib qo'shsangiz,
  kanalga video tashlab izohiga `3-dars` (yoki `/video 3`, yoki faqat `3`) yozsangiz —
  `lessons.video_url = 'tg:<file_id>'` bo'lib saqlanadi va `/dars 3` shu videoni yuboradi.
- `attachFromClip()` — shu mantiq, uch joyda ishlatiladi: channel_post, guruh, shaxsiy chat.
- v18 dan: haqiqiy Telegram quiz (`sendPoll` + `quiz_polls` + `poll_answer`), `/reyting`
  (ilovadagi reyting guruhga), `/video N <url>`, `/dars N`, tabiiy til.

Diqqat: `index.ts` matni deployed v19 bilan 1:1 mos bo'lmasligi mumkin (funksiya panelida
ixchamlashtirilgan). Keyingi tahrirdan oldin Supabase Dashboard → Edge Functions → tg-bot
dan kodni olib, shu faylga qo'yish tavsiya etiladi.

# tg-bot — tuzilishi (v20)

```
index.ts    — LOADER (deploy qilinadigan yagona fayl, deyarli o'zgarmaydi)
main.ts     — botning butun mantig'i (shu faylda ishlaymiz)
runtime.js  — main.ts dan yig'ilgan bundle (index.ts shuni yuklaydi)
```

**Nega bunday?** Supabase funksiyasini har safar qo'lda deploy qilish o'rniga,
`index.ts` ishga tushganda `raw.githubusercontent.com/.../runtime.js` ni yuklab,
`data:` moduli sifatida ishga tushiradi. Ya'ni kod yangilash = **push qilish**.

Ish tartibi:
1. `main.ts` ni tahrirlash
2. `./scripts/build-bot.sh` (runtime.js ni qayta yig'adi)
3. `main.ts` + `runtime.js` ni commit/push (main branchga tushishi kerak)
4. Bot keyingi sovuq startda yangi kodni oladi. Majburan yangilash:
   `GET /functions/v1/tg-bot?reload=1`

v20 da qo'shilgan:
- **kanal/guruh/chatdan material saqlash**: video / sahifa rasmi / PDF kitob / `N-dars qoida …` matni
- **`/dars N` — to'liq paket**: video + sahifa + qoida + kitob + ilova tugmasi
- **`/holat N`** — darsda nima bor, nima yo'q
- guruhda tabiiy savol («3-darsni tashla») → shu paket
- bot profil: nomi, tavsifi, buyruqlar menyusi, menu tugmasi, profil rasmi (`setMyProfilePhoto`)

## Hodisa (2026-12-30): bot jim qoldi — sabab va tuzatish

**Sabab:** vaqtinchalik sinov funksiyasi (maxfiy kalitni neytrallash uchun patch qilingan runtime)
`setWebhook` ni **secret_token'siz** qayta o'rnatgan. Telegram update'larni yubora boshlagan,
funksiya esa `x-telegram-bot-api-secret-token` ni kutib **403** qaytargan →
`getWebhookInfo.last_error_message = "Wrong response from the webhook: 403 Forbidden"`.

**Tuzatish:**
- `registerWebhook()` endi `SECRET` bo'lmasa **umuman tegilmaydi** (log: `webhook · secret yo'q`).
- Tiklash/diagnostika: `GET /functions/v1/tg-hook` (holat) yoki `?set=1` (secret bilan qayta o'rnatish).
- `tg-bot?hook=1` ham xuddi shu ishni qiladi.

**Qo'shimcha mustahkamlash:**
- Loader endi runtime'ni bazadagi zaxira nusxadan ham oladi (`app_settings.bot_runtime`) —
  GitHub uzilsa ham bot ishlaydi.
- Brend sozlamalari (setMyName/Description) 6 soatda bir marta uriniladi — Telegram 429 limiti to'planmaydi.

# Medic Quiz — Telegram Mini App LMS

> ### 🌐 Jonli: **https://samandarbek109-ship-it.github.io/medic_quiz/**
> Ma'lumotlar bazasi: **Supabase (PostgreSQL)** — `medic-quiz-lms` loyihasi.
> Telegram: @BotFather → `/setmenubutton` → yuqoridagi URL.

Barcha soxta (mock) ma'lumotlar olib tashlangan. Ilova faqat **haqiqiy bazadan** o'qiydi va yozadi.

## Arxitektura

```
Telegram WebApp (React + Vite + TS + Tailwind)
        │  initData (HMAC-SHA256 imzo)
        ▼
Supabase Edge Function  `tg-api`   ← yagona API qatlami (RBAC, validatsiya)
        │  service_role
        ▼
PostgreSQL (RLS bilan) + Storage (receipts, recitations)
```

- **Frontend** — `frontend/`: barcha sahifalar `tg-api` chaqiradi (`src/lib/api.ts`).
- **API** —
  - `supabase/functions/tg-api/index.ts` — o'quvchi oqimi: katalog, davomat, chat, testlar, yodlash, moliya (33 action)
  - `supabase/functions/tg-admin/index.ts` — boshqaruv: a'zolar/rollar/blok, guruhlar, dars CRUD,
    obuna, to'lovlar, analitika, DM ochish (18 action)
  - `supabase/functions/tg-manage/index.ts` — kontent boshqaruvi: jonli dars (`live_save`,
    `live_delete`) va bo'lim/modul (`module_save`, `module_delete`) — 4 action
  - `supabase/functions/tg-bot/index.ts` — bot webhooki (`/start` → Mini App tugmasi)
- **Baza** — `supabase/migrations/`: sxema, RLS, leaderboard view, real o'quv kontenti.

## Baza sxemasi (22 jadval)

`profiles, courses, modules, lessons, tasks, groups, group_members, lesson_progress,
live_sessions, attendance, chat_rooms, chat_room_members, messages, tests, questions,
test_attempts, recitations, penalties, payments, proctoring_logs, audit_logs` + `v_leaderboard`

| Migration | Mazmuni |
|---|---|
| `0001_schema.sql` | Barcha jadvallar, FK, indekslar, CHECK cheklovlari |
| `0002_rls_views.sql` | RLS (faqat katalog ochiq), leaderboard view, storage bucketlar |
| `0003_seed.sql` | Real kurs: 6 dars, 3 test (15 savol), guruh, jonli dars jadvali |

## Xavfsizlik

- `initData` **HMAC-SHA256** tekshiruvi + `auth_date` 24 soatlik muddat.
  Telegram algoritmi: `secret = HMAC_SHA256(key="WebAppData", msg=bot_token)` →
  `hash = HMAC_SHA256(key=secret, msg=data_check_string)`; `signature` maydoni ikkala variantda ham qabul qilinadi.
- RLS yoqilgan: shaxsiy jadvallar anon kalit uchun **yopiq**; faqat `tg-api` (service_role) kiradi.
- Rol asosida ruxsat: `student` / `teacher` / `admin` (`requireStaff`, `requireAdmin`).
- Savollar javoblari (`correct_index`) mijozga **hech qachon** yuborilmaydi — baholash serverda.
- Bloklangan foydalanuvchi faqat moliya va admin chatiga kira oladi.
- Barcha admin/o'qituvchi amallari `audit_logs` ga yoziladi.

## Bot va sozlamalar (allaqachon ulangan ✅)

**Bot:** [@Medic_edupoint_bot](https://t.me/Medic_edupoint_bot) — `has_main_web_app` yoqilgan,
menyu tugmasi va webhook avtomatik sozlangan (`/start` → "📚 Ilovani ochish" tugmasi).

Supabase secrets (Project Settings → Edge Functions → Secrets):

| Secret | Vazifasi |
|---|---|
| `BOT_TOKEN` | initData **HMAC-SHA256** tekshiruvi + bot xabarlari (majburiy) |
| `WEBAPP_URL` | Mini App manzili (bot tugmasi uchun) |
| `TG_WEBHOOK_SECRET` | `tg-bot` webhook so'rovlarini tekshirish |
| `TRIAL_DAYS` | yangi o'quvchiga sinov muddati (7 kun) |

Webhook: `https://eskydtbogeafushwwhtm.supabase.co/functions/v1/tg-bot`

**Birinchi kirgan foydalanuvchi avtomatik `admin` bo'ladi**, keyingilar `student`.
Token hech qachon repo'ga yozilmaydi — faqat Supabase secret sifatida saqlanadi.

## Lokal ishlatish

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```
Telegram ichida ochilmagani uchun "Telegram orqali oching" ekrani chiqadi — bu normal.
Tekshirish uchun botga ulang yoki `npm run build` bilan deploy qiling.

```bash
# deploy (GitHub Pages, avtomatik)
git push origin main   # .github/workflows/deploy-pages.yml
```

## Rollar va imkoniyatlar

**O'quvchi:** ketma-ket ochiluvchi darslar (oldingi dars yakunlanmasa keyingisi yopiq), yulduzlar
(ball + muddat), video pleer (tezlik/ko'rish %), jonli dars davomati (0–10 daq keldi, 10–20 kechikdi
→ jarima, 30 daqdan kam → kelmadi), chat (guruh/DM, reply, o'qilgan belgisi, fayl/ovoz), natijalar
(progress, Top-10, jarimalar), moliya (countdown, status ranglari, chek yuklash).

**Testlar:** bitta urinish, qat'iy taymer, savol/variantlar aralashtiriladi, kamera tekshiruvi,
copy/paste/contextmenu blok, oyna almashinuvi qayd etiladi → 3 ogohlantirish = avtomatik yakunlash
+ o'qituvchiga Telegram xabar.

**Yodlash:** faqat ilova ichida `MediaRecorder` bilan yozish (galereyadan yuklash yo'q), 2 daqiqa
limit, `recitations` bucketiga yuklanadi, o'qituvchi navbatiga tushadi.

**O'qituvchi:** tekshiruv navbati (ball/yulduz/izoh), dars qo'shish, davomat + jarimani bekor qilish,
proktoring jurnali.

**Admin panel (5 bo'lim):**
- **A'zolar** — kim ro'yxatdan o'tgani, izlash/filtrlash, rol berish, bloklash, obunani +30 kun uzaytirish, DM ochish
- **Guruhlar** — guruh yaratish, o'qituvchi biriktirish, a'zolarni checkbox bilan boshqarish (chat avtomatik sinxron)
- **Darslar** — to'liq CRUD: modul, video/PDF havola, davomiylik, muddat, vazifa (task/test/yodlash)
- **Moliya** — cheklarni ko'rish/tasdiqlash, obuna avtomatik uzayadi + bot xabari
- **Analitika** — statistika, tushum, qarzdorlar, audit jurnali
- Adminlar `Ustoz` tabidan o'qituvchi panelining barcha imkoniyatlariga ham ega.

**Chat:** guruh va shaxsiy (DM) xonalar, matn/rasm/fayl/**ovozli** va **video xabar** (ilova ichida yozib olish),
reply, o'qilgan belgisi, xabarni o'chirish (o'zi yoki o'qituvchi/admin), realtime yangilanish,
**1:1 audio/video qo'ng'iroq** (WebRTC + Supabase Realtime signaling).

## Dizayn va tezlik (Telegram uslubi)

- **Dizayn tizimi** — `frontend/src/index.css`: Telegram `themeParams` dan keladigan ranglar
  (`--tg-bg`, `--tg-sec`, `--tg-text`, `--tg-hint`, `--tg-btn` ...), light **va** dark palitra,
  Telegram'dagi kabi `.list`/`.list-row`, `.card`, `.bubble`, `.tg-tabbar`, `.chat-bg`.
  Shrift — tizim shrifti (Facebook/Telegram uslubi), veb-shrift yuklanmaydi.
- **Mavzu** — `applyTelegramTheme()` `themeChanged` hodisasini tinglaydi: foydalanuvchi Telegram'da
  tungi rejimni almashtirsa, ilova darhol o'sha palitraga o'tadi (`setHeaderColor`, `setBottomBarColor`).
- **Chat** — Telegram'dagi kabi chatlar ro'yxati (avatar, oxirgi xabar, vaqt, o'qilmagan badge) →
  chat oynasi (pufakchalar, sana ajratgichlari, `✓✓`, javob, ovozli xabar pleeri).
- **Tezlik**:
  - sahifalar `React.lazy` bilan bo'lingan — birinchi yuklashda faqat kerakli chunk;
  - `@supabase/supabase-js` (230 KB) faqat chat/mehmon/testlarda dinamik yuklanadi;
  - vendor chunk'lar (`react`, `supabase`) alohida — yangilanishda kesh saqlanadi;
  - polling faqat oyna ko'rinib turganda (`visibilitychange`), xabar o'zgarmasa state yangilanmaydi;
  - imzolangan media URL'lari qayta ishlatiladi — ovoz/rasm qayta yuklanmaydi va **qotmaydi**;
  - bitta umumiy `<audio>` elementi (ustma-ust pleerlar yo'q), davomiylik bir marta aniqlanib keshlanadi;
  - skeletons + optimistik yuborish (xabar darhol ko'rinadi).

**Realtime:** xabar saqlangach `tg-api` Supabase Realtime'ga `room:<id>` kanaliga broadcast yuboradi —
qabul qiluvchining chat oynasi darhol yangilanadi; zaxira sifatida har 6 sekundda polling va
panellarda (admin/ustoz) 15–30 sekundlik avtomatik yangilanish ishlaydi.

**Fayl/ovoz muammosi (hal qilindi):** `chat_messages` ichida `reply:messages!messages_reply_to_fkey(...)`
self-embed PostgREST'da `PGRST200` xatosini berib, butun ro'yxat bo'sh (`[]`) qaytardi — shu sababli
yuborilgan matn/rasm/ovoz ko'rinmasdi. Endi javoblar alohida so'rovda olinadi va xato yashirilmaydi.
Ovoz yozishda qurilma qo'llaydigan format tanlanadi (`audio/webm` → `audio/mp4`, iOS/Telegram WebView uchun).


### Guruh qo'ng'irog'i, ovozli va video xabarlar

- **Guruh (mesh) qo'ng'iroq**: chatdagi 📞/🎥 tugma bosilganda foydalanuvchi qo'ng'iroqqa **qo'shiladi**
  (Telegram'dagi guruh suhbatidek, jiringlashsiz). Har bir ishtirokchi bilan alohida `RTCPeerConnection`
  quriladi (`call:<roomId>` kanalida signaling: `join`/`here`/`offer`/`answer`/`ice`/`leave`).
  Offer'ni id'si katta tomon yuboradi — "glare" (ikki tomon ham offer) bo'lmaydi.
  Boshqalar chatda "X qo'ng'iroqqa kirdi — qo'shilasizmi?" ko'rsatmasini oladi.
  Mikrofon/kamera tugmalari, ishtirokchilar plitalari (grid), chiqish tugmasi.
- **Ovozli xabar**: mikrofon tugmasi → jonli to'lqin (Web Audio AnalyserNode) + taymer + ✕/➤;
  Telegram uslubidagi pleer (yakka `<audio>`, waveform bo'yicha seek, davomiylik keshi).
- **Dumaloq video xabar (video note)**: biriktirish paneli → *Video xabar*; yozuv dumaloq
  ko'rinishda, chatda ham dumaloq pleyer sifatida chiqadi (Telegram'dagidek).
- **Biriktirish paneli**: Rasm / Video xabar / Ovozli / Fayl (bottom sheet).
- **Service worker**: hashed asset'lar cache-first (takroriy ochilishda deyarli bir zumda),
  HTML network-first (yangi versiya darhol), preconnect Supabase'ga, chat chunk bo'sh vaqtda oldindan yuklanadi.

## API actionlar

`tg-api`: `me, catalog, lesson_complete, live_list, live_join, live_leave, chat_rooms, chat_messages,
chat_send, chat_read, chat_delete, results, finance, payment_receipt, test_get, test_start, test_submit,
test_reset, proctoring_log, recitation_tasks, recitation_submit, teacher_queue, teacher_review,
teacher_sessions, teacher_attendance, teacher_waive, teacher_lessons, lesson_save, admin_users,
admin_set_role, admin_block, admin_payments, admin_payment_review, admin_analytics`

`tg-manage`: `live_save, live_delete, module_save, module_delete`

So'rov formati:
```json
POST /functions/v1/tg-api
{ "action": "catalog", "initData": "<Telegram initData>" }
```

## Boshqa hostinglar

`firebase.json`, `netlify.toml`, `vercel.json` tayyor — SPA rewrite sozlangan.

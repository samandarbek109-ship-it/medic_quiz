# Arab tili — Telegram Mini App o'quv platformasi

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

### Ikkinchi bot — multimodal AI yordamchi (`tg-me`)

@Vazifa_tashlaymanbot (`BOT_TOKEN_2`) to‘liq multimodal AI yordamchiga ulangan:

- **Matn** — suhbat xotirasi bilan (o‘zbek/arab tili);
- **Rasm / stiker / image document** — `image_url` orqali tahlil;
- **Ovozli xabar / audio / video-note** — avval transkripsiya, keyin javob;
- **Hujjat** — TXT/MD/JSON/CSV/kod va PDF.

AI provayderi: OpenAI-mos `https://freemodel.in/v1/chat/completions`, model
`deepseek-v4.1-flash-1017`. FreeModel hisobi tasdiqlanmaguncha yoki xatolik
bersa, mavjud `AI_API_KEY` (Gemini) zaxira sifatida avtomatik ishlaydi.

| Secret | Vazifasi |
|---|---|
| `BOT_TOKEN_2` | Ikkinchi bot tokeni |
| `FREEMODEL_IN_API_KEY` | FreeModel API kaliti |
| `BOT2_AI_BASE_URL` | `https://freemodel.in/v1` |
| `BOT2_AI_MODEL` | `deepseek-v4.1-flash-1017` |
| `BOT2_VISION_MODEL` | Rasm tahlili modeli (ixtiyoriy) |
| `BOT2_WEBHOOK_SECRET` | `tg-me` webhook imzosi (asosiy botdan alohida) |

Webhook: `https://eskydtbogeafushwwhtm.supabase.co/functions/v1/tg-me`
(`GET .../tg-me?boot=1` — webhook va bot profilini qayta o‘rnatish).
Suhbatlar `ai_messages` da `bot='tg-me'` bilan asosiy botdan ajratilgan
(`supabase/migrations/0012_bot2_multimodal_ai.sql`).

**v24 (2026-12-31):**

- Bot matnlari tozalandi — xom `<b>`/`\n`/`**` belgilar endi chiqmaydi
  (`supabase/functions/tg-bot/tgtext.ts`, barcha chiqishlar markaziy tozalanadi).
- `/promo` — bugungi so‘z+savol bilan mini-dars; bot qo‘shilgan barcha
  guruh/kanallarga (qo‘shilganda va kunlik cron bilan, `?cron=promo`).
- Darslar avtomatik sinxronlanadi: ustoz YouTube’ga yangi video yuklasa,
  `?cron=syncyt` uni bazaga (2-kitob ham) qo‘shadi; ilovada ↻ yangilash bor.
- Har kitob bo‘limiga 15 tadan test: ustoz HTML-quiz banki (720 savol)
  `?cron=quizbank` / `?cron=fullsync` bilan bazaga yoziladi.
- Dars videosi ostida yonma-yon 4 bo‘lim: **Qoida · Test · Fleshkard · Reyting**;
  testda yozuvlar katta, javobdan keyin savol o‘zi almashadi.
- Profil rasmi hamma joyda to‘liq yumaloq (tepadagi tugma ham profilni ochadi).
- Bir martalik sozlash: `supabase/migrations/0004_promo_sync_quizbank.sql` +
  `supabase/cron_setup.sql` (SQL Editor’da, YOUR_* to‘ldirib).
- **Oson boshqaruv:** `./scripts/refresh-bot.sh` — bitta buyruq bilan botni
  yangilash (reload+boot) va test/dars sinxroni (fullsync). Cloudflare Workers
  Builds ham shu ildiz `package.json`/`wrangler.toml` orqali yashil bo‘ladi.

**v26 (2026-12-31):**

- **«📄 Sahifa» tugmasi guruhda ham ilovani ochadi.** Ilgari sahifasi yo‘q darslarda
  (masalan, 2-kitob darslari) tugma GitHub Pages havolasini ochardi — brauzerga chiqib
  «githubga o‘tib ketdi, ochilmadi» holati yuzaga kelardi. Endi:
  - guruh/kanalda: `https://t.me/<bot>?startapp=lesson_<id>` — Mini App **shu chatning
    ichida** ochiladi (Telegram guruhlarda `web_app` tugmasini rad etadi);
  - shaxsiy chatda: `web_app` orqali `<WEBAPP_URL>/lessons?lesson=<id>`;
  - ilova `startapp=lesson_<id>` (start_param) ni o‘qib, kerakli darsni darhol ochadi.
- **Barcha bot tugmalari chat turiga moslashdi** (`kb(chatId)`): guruh/kanalda
  `t.me/<bot>?startapp`, shaxsiy chatda `web_app`. `sendPromo` ham GitHub havolasi
  o‘rniga `?startapp` beradi.
- **Guruhda dars so‘rovi kitob raqamini saqlaydi:** «2-kitob 5-dars» yozilsa endi
  aynan `2-kitob · 5-dars` yuboriladi (avval kitob raqami yo‘qolib, 1-kitob darsi
  chiqardi).
- **Loader `main`ga qaraydi:** `tg-bot`/`tg-admin` loaderlari runtime’ni
  `main` branchdan yuklaydi (avval eski arena branchiga qotib qolgan edi).

**v25 (2026-12-31):**

- **Ustoz paneli — boshqaruvga o'tkazildi.** O'quvchilar bajarganlari chiqib turmaydigan
   antiguo ko‘rinish o‘rnida faqat boshqaruv bo‘limlari: **Darslar · Testlar · Jonli ·
   So'rovnoma · O'quvchilar** (ichida: Savol-javob / Ro'yxat / Reyting).
- **Dars ostidagi 3 tugma (botda):** `📄 Sahifa` (bitta bosa ochiladi) ·
  `📝 Test` (bosilgan zahoti boshlanadi) · `❓ Savol` (savol-javob yozish boshlanadi).
  Ortiqcha va takroriy tugmalar yo'q.
- **Vaqtli guruh testlari:** savollar ketma-ket, har biri test vaqti (default 40 soniya)
  dan keyin avtomatik o'tib ketadi. Vaqtni **bot orqali** o'zgartirasiz:
  `/vaqt` (ro'yxat) · `/vaqt 3 40` (3-testga 40 soniya).
- **Savol-javob:** o'quvchi `❓ Savol` tugmasidan savol yozadi → ustoz paneli
  (Savol-javob) yoki `/javob <id> matn` orqali javob yozadi → javob o'quvchiga Telegram
  bilan yetib boradi. O'quvchi javoblarni `/qa` (Savol-javob) bo‘limidan ko'radi.
- **Admin — obuna narxi va karta:** Obunalar → Tariflar bo‘limida obuna narxi va
  muddati o'zgartiriladi, to'lov karta rasm yuklanadi — o'quvchilar to'lov sahifasida
  ko'radi. O'quvchilar to'lov qilib **chek rasmini** yuklashda davom etadi (admin
  To'lovlar bo‘limida tasdiqlaydi).
- **Meet 503 tuzatildi:** Google Meet sessiyasiga kirish endi **ilova ichida xona
  (Jitsi)** orqali avtomatik — Telegram ichida meet.google.com 503/blocked bo'lsa ham
  darsga vaqtida kirish mumkin.
- **Migration:** `supabase/migrations/0005_quiz_vaqt_qa_card.sql` (SQL Editor'da bir
  marta yuboring) + `supabase/config.toml` (tg-bot maxDuration 900s — vaqtli test
  butunlay o'tishi uchun).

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

# GitHub Actions qoidalari (muhim):
#  - deploy-pages.yml / deploy-firebase.yml FAQAT main'dan ishlaydi
#    (github-pages muhiti boshqa branch'ga ruxsat bermaydi -> qizil run bo'lardi)
#  - ci.yml har PR'da: tsc --noEmit + vite build + bot main.ts sintaksisi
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

**O'qituvchi (boshqaruv panel):** Darslar (qo'shish/tahrirlash), Testlar, Jonli dars
(rejalashtirish/efir), So'rovnoma, O'quvchilar (Savol-javob javob yozish, ro'yxat, reyting),
davomat + jarimani bekor qilish, proktoring jurnali.

**Admin panel (5 bo'lim):**
- **A'zolar** — kim ro'yxatdan o'tgani, izlash/filtrlash, rol berish, bloklash, obunani +30 kun uzaytirish, DM ochish
- **Guruhlar** — guruh yaratish, o'qituvchi biriktirish, a'zolarni checkbox bilan boshqarish (chat avtomatik sinxron)
- **Darslar** — to'liq CRUD: modul, video/PDF havola, davomiylik, muddat, vazifa (task/test/yodlash)
- **Moliya** — cheklarni ko'rish/tasdiqlash, obuna avtomatik uzayadi + bot xabari;
  **Tariflar** sub-tabi — obuna narxi/muddatini o'zgartirish + to'lov karta yuklash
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


### Guruh ovozli/video chati (Telegram uslubi)

- Guruh chatida `📞` — ovozli chatga qo'shilish, `🎥` — kamera bilan. Jiringlash yo'q: kim qo'shilsa, shu kiradi.
- Ekranda: o'rtada katta avatar / video plitalar, **o'ng chetda ustun bo'ylab barcha a'zolar** (gapirgan a'zoda yashil halqa, mikrofon o'chiq bo'lsa 🔇).
- Pastda: 🎙 mikrofon, 🎥 kamera (qo'ng'iroq davomida yoqish/o'chirish mumkin), 🖥 ekran ulashish, ⏺ **darsni yozib olish**, 📴 chiqish.
- Yozib olingan dars (ekran/kamera + aralashgan ovoz) chatga video xabar bo'lib yuboriladi (5 daqiqagacha).
- WebRTC: STUN (Google, Cloudflare) + TURN (openrelay) — mobil operator NAT'ida ham ulanadi; echo cancellation, noise suppression, 32 kbps audio.
- Mesh (P2P) — 2–10 ishtirokchi uchun barqaror. Kattaroq guruh uchun media server (SFU) kerak.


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

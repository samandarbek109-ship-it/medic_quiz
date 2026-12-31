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

## Kanal dasturi (2026-12-30): diniy mazmunsiz, arab tili darsligi

Ustoz so‘rovi: «kanalimni diniy so‘zlarsiz zo‘r qilib yuritsin».
Shu sabab kunlik kontent butunlay qayta yozildi — endi faqat TIL:

| Blok | Mazmun | Soni |
|---|---|---|
| `BANK_WORDS` | so‘z + transkripsiya + tarjima + misol gap | 71 |
| `BANK_PHRASES` | kundalik iboralar (salomlashish, bozor, yo‘l, shifokor) | 28 |
| `BANK_GRAMMAR` | micro-qoidalar (ال، izofa, zamonlar, predloglar…) | 14 |
| `BANK_TESTS` | 4 variantli savollar + izoh | 15 |

Kontent **bazada** (main.ts) — internet/AI shart emas, post bir zumda tayyor bo‘ladi.

**Jadval (pg_cron):**
- `tg-dars-ertalab` (jobid 2) — `0 5 * * *` UTC = 10:00 Toshkent → `?cron=kunlik`
- `tg-savol-kechqurun` (jobid 3) — `0 15 * * *` UTC = 20:00 Toshkent → `?cron=kunlik&slot=savol`

**Qo‘lda:**
- `/kunlik` — dars posti (so‘z + 2 ibora + grammatika + vazifa)
- `/kunlik savol` — test posti (javob `tg-spoiler` bilan yopilgan)
- `/kunlik soz | ibora | grammatika` — faqat shu blok
- `/post 1 | matn` — o‘z matni; `/yoz mavzu` — AI yozadi (diniy mazmun yozish taqiqlangan)

**Ko‘rish (kanalga yubormasdan):** `GET /functions/v1/tg-bot?preview=kunlik` (yoki `savol|soz|ibora|grammatika`).

**Muhim:** loader FAQAT oddiy GET'ni ushlaydi; `cron`, `boot`, `reload`, `hook`, `preview` — runtime'ga o‘tadi.

## Dars paketi (2026-12-30): video + sahifa birga

- `/dars N` (yoki guruhda «N-dars»): avval **video** — Telegram ichida ijro etiladi;
  izohida `🎬 Video · 📄 Sahifa`; ostida 2 URL tugma (`🎬 Videoni ochish`, `📄 Sahifani ochish`).
  Keyin **sahifa** rasm (yoki PDF) bo‘lib keladi + «kattalashtirib ochish ↗» havolasi.
- Havolalar: `${FN}/tg-file?lesson=<id>&kind=video|page` (tg: file_id ni ham ochadi).
- `tg-push` v3 (`lesson_push`): guruhga ham video + sahifa + PDF, tugmalar URL bilan.
- Testni darsga bog‘lash: `/tuz 3-dars 5` → mavzu dars sarlavhasi + `lesson_notes` dan,
  test `lesson_id` bilan saqlanadi va `lesson_tests` ga yoziladi.
- Ilovada (StudentLessons.tsx) video ostida **faqat 3 tugma**: Test · Fleşkard · Natija.
  Qoida — videoning tagida matn; PDF/vazifa/yakunlash Natija tabida.

## Nosozliklar tekshiruvi (2026-12-30, kechqurun)

Topilgan va tuzatilgan:

1. **`lesson_notes` sxemasi** — jadvalda faqat `lesson_id, body, updated_at` bor, kod esa `id`/`title` ishlatardi →
   kanaldan «N-dars qoida …» jimgina saqlanmasdi. Endi `lesson_id` bo‘yicha update → bo‘lmasa insert,
   xato `note_fail` sifatida jurnalga yoziladi.
2. **Material saqlanmasa jim qolish** — `lessons` update endi `.select('id')` bilan tekshiriladi;
   0 qator yoki xato bo‘lsa `cap_fail` + ustozga aniq xabar.
3. **Guruhda @mention** — «@bot 6-dars havolalari» e'tiborsiz qolardi (niyat faqat mention’siz gaplar uchun
   hisoblanardi). Endi @mention va botga reply ham tushuniladi; niyat aniqlanmasa qisqa yo‘l ko‘rsatiladi.
4. **Mehmon rejimi (brauzer/preview) bo‘sh** — RLS’da `courses`, `modules`, `tasks`, `audio_books` uchun
   SELECT siyosati yo‘q edi. Qo‘shildi (`catalog_read_*`); `guestCatalog()` modul bo‘lmasa ham darslarni oladi.
5. **`test_attempts.created_at`** — ustun yo‘q edi (tg-agent `agent_brief`). Ustun qo‘shildi + kod `finished_at` ga o‘tdi.

Ma’lumot darajasidagi tekshiruv (toza): bo‘sh testlar 0, uzilgan `lesson_tests` 0, testsiz darslar 0,
dublikat foydalanuvchilar 0, `v_leaderboard` 8 qator.

**Qolgan ish:** `tg-agent` funksiyasi qayta deploy qilinishi kerak (repo’da `finished_at` tuzatildi,
deploy hali emas — hozir `created_at` ustuni qo‘shilgani uchun eski kod ham ishlaydi).

## GitHub tomoni tuzatildi (2026-12-29)

Muammo: `Deploy to GitHub Pages` har branch push'ida qizil bo'lardi —
`Branch "arena/…" is not allowed to deploy to github-pages due to environment protection rules`
(github-pages muhiti faqat `main`ga ruxsat beradi). `Deploy to Firebase` esa branch kodini
jonli saytga chiqarardi.

Nima qilindi:
- `deploy-pages.yml` va `deploy-firebase.yml` — faqat `main` push'ida (yoki qo'lda
  `workflow_dispatch`) ishlaydi; job ichida `if: github.ref == 'refs/heads/main'` qo'riqchisi
  va `concurrency` bor.
- Action versiyalari yangilandi: `checkout@v7`, `setup-node@v7`, `configure-pages@v6`,
  `upload-pages-artifact@v5`, `deploy-pages@v5` → Node 20 deprecation ogohlantirishi yo'q.
- Node 22 da build.
- Yangi `ci.yml`: har PR va `main` push'ida `tsc --noEmit`, `vite build` va
  `tg-bot/main.ts` sintaksis tekshiruvi (esbuild).

Natija: `main`da Pages deploy ✓, Firebase ✓ (secret yo'q → skip), CI ✓; branch push'lari
endi hech qanday deploy ishga tushirmaydi.

## Kitobcha + havolalar + jamoa (2026-12-30, v50 / bot v23)

- `supabase/data/book_pages.json` — 1-kitobning 23 sahifasi (qoida, misollar, mashq).
  `frontend/public/book/` — sahifa rasmlari + `pages.json` (ilova o‘qiydi),
  `tg-bot/book.ts` — bot uchun nusxa (avtomatik yaratilgan).
- `lessons.page_url` — 11 dars kitob betiga bog‘landi (avval hammasi null edi, bot
  «sahifa yuklanmagan» derdi). Endi `/dars N` — video + sahifa + qoida + test havolasi.
- `/havolalar` — barcha darslarning video/sahifa havolasi bazadan (bir zumda).
- Dars testlari: 4 lug‘at savoli + 2 qoida savoli. Qoida savollari
  `supabase/data/rule_questions.json` → `tg-bot/seed.ts` → `?cron=rules` bilan yoziladi
  (takrorlanmaydi: `body` bo‘yicha tekshiriladi).
- Jamoaviy bellashuv: `battles`, `battle_polls`, `battle_answers`;
  `/bellashuv N` (5 so‘rovnoma, A/B jamoa avtomatik), `/bellashuv natija`.
- build-bot.sh endi `book.ts` va `seed.ts` ni ham vaqtincha nusxalab bundle qiladi.

## v24 (2026-12-31): toza matn · promo · avtomatik sinxron · har darsga 15 test

**1) Xom belgilar yo‘qoldi (`tgtext.ts`).** Foydalanuvchi botdan `<b>`, `"\n"`, `**`
kabi belgilarni ko‘rayotgan edi. Endi `api()` orqali chiqadigan har bir matn
`cleanPayload()` dan o‘tadi: parse_mode bo‘lmasa-yu matnda teg bo‘lsa — HTML
qo‘shiladi; ruxsatsiz teglar tashlanadi, `&`/`<` escape qilinadi, teglar
balanslanadi; oddiy rejim/boshqaruv maydonlari (profil tavsifi, so‘rovnoma
savoli/variantlari, tugma yozuvlari) dan teglar umuman olib tashlanadi.
Tuzatishlar: `battleFinish` dagi takroriy `const rows` (bundle yig‘ilmasdi).

**2) Promo — «qo‘shiling» demay, qiymat beradi (`/promo`, `promoBroadcast`).**
Bot guruh/kanalga qo‘shilganda, guruhda `/start` va `/promo` yozilganda hamda
`?cron=promo` bilan bot turgan BARCHA chatlarga (`bot_groups`) bugungi so‘z +
mini-savol (javob spoilerda) + qoida bor xabar yuboriladi. Tugmalar:
1-dars shu chatda (`dars|1`), mini-test (`ptest|1`), ilova.
`/promo hammasi` — faqat ustoz/admin; kunlik cron’da kuniga bir marta himoyasi bor.

**3) Darslarning avtomatik sinxroni (`syncYouTubeLessons`, `?cron=syncyt`).**
Ustoz YouTube’ga yangi video yuklasa, sinxron uni `lessons`ga qo‘shadi
(2-kitob ham: sarlavhadan kitob/dars raqami), mavjud video/dars takrorlanmaydi.
Yangi dars 1–3 ta bo‘lsa — kanallarga «Yangi dars chiqdi» xabari ham boradi.
Ilovada: YouTube ro‘yxatida ↻ tugmasi (majburiy yangilash) + 5 daqiqalik yengil
avto-tekshuv; dars video ostida 4 bo‘lim (Qoida/Test/Fleshkard/Reyting).

**4) Har bo‘limga 15 test (`seedQuizBank`, `?cron=quizbank`).**
Ustoz bergan HTML-quiz (`frontend/public/seed/quiz-bank.json`): 4 kitob × 12
bo‘lim × 15 savol. Bot GitHub’dan o‘qib, `tests(book_no, section_no, covers)` +
savollarga idempotent yozadi; 1-kitob bo‘limlari tegishli darslarga ulanadi,
2-kitob bo‘limlari — sinxronda yaratilgan darslarga. `?cron=fullsync` = ikkalasi.
Dars testi: katta yozuv + javobdan keyin avtomatik keyingi savol (HTML-quiz uslubi).
`/dars 2-5` — 2-kitob 5-darsi; `/test 2-5 5` avvalgidek ishlaydi.

**Ishga tushirish (bir marta):**
1. `supabase/migrations/0004_promo_sync_quizbank.sql` ni SQL Editor’da yuboring
   (ustunlar bazada allaqachon bo‘lsa — no-op).
2. `supabase/cron_setup.sql` dagi YOUR_* ni to‘ldirib yuboring (har 30 daq sinxron,
   har kuni 12:00 promo). Quiz-bank ham shu fayldagi bir martalik chaqiriq bilan tushadi.
3. Kod `main`ga merge bo‘lgach bot yangi runtime’ni GitHub’dan oladi
   (`?reload=1` bilan darhol). Qo‘lda ham: `?cron=fullsync`.

## v25 (2026-12-31): boshqaruv panel · 3 tugma · vaqtli test · savol-javob · karta

**1) Dars ostidagi 3 tugma (exact, ortiqchasi yo‘q).** Har bir darsning birinchi
xabari ostida faqat 3 ta inline tugma:

| Tugma | Ishtirish |
|---|---|
| 📄 Sahifa | Bir bosa — sahifa ochiladi (Telegram ichida) |
| 📝 Test | Bir bosa — shu darsdan test **darhol boshlanadi** |
| ❓ Savol | Bir bosa — **savol-javob yozish sessiyasi boshlanadi** |

Eski `🎬 Dars` / `🏆 Natijalar` tugmalari olib tashlandi (takrorlanish yo‘q).
Natijalar hali ham `/natija`, `/javoblar` buyruqlar orqali mavjud.

**2) Vaqtli ketma-ket test.** `📝 Test` yoki `/test` bosilganda savollar ketma-ket
yo‘llanadi: 1-savol → kut → 2-savol → … Har bir savolning vaqti testning
`quiz_sec` ustunidan o‘qiladi (default 40 soniya). Vaqtni **bot orqali** o‘zgartirasiz:

```
/vaqt            → barcha testlar ro‘yxati + ularning vaqti
/vaqt 3 40       → 3-testning har bir savol vaqtini 40 soniyaga o‘rnatish
```

Runtime‘ning ishlash muddati `supabase/config.toml` da `maxDuration = 900`
(15 daqiqa) qilib o‘rnatildi — vaqtli test butunlay o‘tishi uchun.

**3) Savol-javob yozish.** O‘quvchi `❓ Savol` tugmasi bosa → shaxsiy chatda
«N-dars bo‘yicha savol yozing» xabari keladi. Savolni shu chatda yozib (guruhda
bo‘lsa — xabarga reply qilib) yuboradi → ustoz/adminga Telegram xabari boradi,
ilova → Ustoz → Savol-javob tabidan javob yoziladi → javob o‘quvchiga Telegram
bilan yetkaziladi. `/savollar` (ro‘yxat) va `/javob <id> matn` (javob) — ustoz uchun.

**4) Meet 503 tuzatildi.** Google Meet sessiyasiga qo‘shilganda endi **ilova ichida
xona (Jitsi) avtomatik ochiladi** — Telegram ichida meet.google.com 503/blocked
bo‘lsa ham darsga vaqtida kirish mumkin. «Xonani ochish» va 🎧 tinglash tugmalari
ham Meet uchun in-app xonaga ishlaydi.

**5) Migration.** `supabase/migrations/0005_quiz_vaqt_qa_card.sql`:
`tests.quiz_sec`, `courses.subscription_days`, `qa_threads`, `qa_prompts`
(RLS yopiq — faqat service_role). SQL Editor‘da bir marta yuboring.

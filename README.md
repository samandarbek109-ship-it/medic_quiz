# Edupoint Maktabi — sayt + Telegram Mini App

Arab tili ta’lim markazi uchun sayt va Telegram Mini App. Hozirgi holat:
**Cloudflare Workers** orqali ishlaydigan statik+ dinamik SPA; ma’lumotlar bazasi **Supabase**.

## Hozirgi bosqich (1-bosqich — bajarildi)
- ✅ Landing sahifa (to‘q/qora fon, yashil aksent, mobilga mos)
- ✅ Email orqali **ro‘yxatdan o‘tish** va **kirish** (Supabase Auth)
- ✅ **O‘quvchi kabineti**: profil (ismni tahrirlash), kurslarim, guruhlarim, test natijalarim, to‘lovlarim
- ✅ Ochiq kurslar katalogi ( landing sahifada, kirmagan foydalanuvchiga ham ko‘rinadi)
- ✅ Supabase RLS siyosatlari tekshirildi va bitta xato tuzatildi

## Fayllar
- `index.html` — ilovaning asosiy manbasi (HTML + CSS + JS, Supabase JS cdn orqali)
- `build.mjs` — `index.html` ni bitta `worker.js` (Cloudflare Worker) ga o‘rab chiqaradi
- `worker.js` — Cloudflare’ga qo‘yiladigan tayyor fayl (avtomatik generatsiya)

`worker.js` ni qo‘lda tahrirlamang — u `index.html` dan generatsiya qilinadi:
```
node build.mjs
```

## Deploy qilish (Cloudflare dashboard, telefondan)
1. Eski kodning **zaxira nusxasini oling** (hozirgi Worker kodini nusxalab saqlang).
2. Cloudflare dashboard → Workers & Pages → **Edupoint** Worker → **Edit code**.
3. Mavjud kodni barchasini o‘chirib, repo dagi `worker.js` tarkibini joylang.
4. **Save and deploy** bosing.
5. `https://still-mouse-0dad.samandarbek109.workers.dev` yangilangan sahifani ko‘rsatadi.

> Eslatma: frontendda faqat **publishable** kalit ishlatiladi (`sb_publishable_...`).
> Hech qachon `service_role` / maxfiy kalitni frontendga qo‘ymang.

## Test qilish (har birini alohida tasdiqlang)
1. Sayt ochiladi, landing ko‘rinadi, pastda 2 ta namuna kurs chiqadi.
2. **Ro‘yxatdan o‘tish**: email + parol + ism → "Emailingizga tasdiqlash havolasi yuborildi" xabari.
3. Pochtadagi havolani oching → tasdiqlang → **Kirish** orqali tizimga kiring.
4. Kabinetda ism ko‘rinadi, "Saqlash" orqali tahrirlanadi.
5. **Chiqish** ishlaydi, sessiya tozalanadi.

## Keyingi bosqichlar (hali qilinmagan)
- Kurslarga yozilish va enrollments (admin/xodim tomonidan qo‘shiladi).
- Video darslar va PDF kutubxonasi (Supabase Storage).
- Arabcha fleshkartalar va test topshirish (test_results yozish).
- O‘qituvchi va administrator kabinetlari (RLS cheklovlari kuchaytiriladi).
- **Telegram Mini App login** — faqat server-tomondagi `initData` HMAC tekshiruvidan so‘ng
  (bot tokeni bilan, Edge Function ichida; brauzerda emas).

## Xavfsizlik
- `study_groups` jadvalidagi `groups_read_own_or_staff` RLS siyosatidagi
  `e.group_id = e.id` xatosi `e.group_id = study_groups.id` ga tuzatildi.
- `courses` ochiq katalogi uchun siyosat `anon` roliga ham ruxsat beradi (faqat `is_published`).
- ⚠️ Agar `service_role` kalit chat/AI muhitida ko‘rinib qolgan bo‘lsa, uni Supabase
  dashboardda almashtiring (rotate/revoke).

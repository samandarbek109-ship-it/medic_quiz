# 📖 Arab tili 1-kitob — Telegram Mini App (pullik obunali)

Saxiyya Abdurahmon ma'ruza qilmagan 😄 — Bu loyiha **«Arab tili 1-kitob»** (1–23 darslar, rasimli qo'llanma) asosida tayyorlangan **Telegram Mini App + bot** bo'lib, **pullik obuna** mexanizmi bilan ishlaydi.

## ⚡ Nimasi bor

| Imkoniyat | Tavsif |
|---|---|
| 📚 23 ta dars | Kitobdagi sahifa (rasm), qoida, 3 misol + izoh, mashq |
| 📝 115 ta test | Har darsdan 5 ta savol, izohli, aralashtirilgan variantlar |
| 🎁 Bepul qism | 1–3 darslar (kontent + test) bepul |
| 💳 Pullik obuna | Karta raqamiga o'tkazish → chek rasm botga → admin tasdiqlaydi → obuna faollashadi |
| 🛠 Admin panel | `/admin` sahifada to'lovlar va foydalanuvchilar; botda ham tugmalar bor |
| 📊 Profil | Obuna holati, natijalar, progress |
| 🔐 Xavfsizlik | Telegram `initData` HMAC tekshiruvi, admin secret |

## 📁 Struktura

```
webapp/
├── server.py        # Flask API + Mini App
├── bot.py           # Telegram bot (Mini App tugmasi, chek qabul, admin tasdiqlash)
├── store.py         # JSON fayl-baza (server + bot umumiy ishlatadi)
├── lessons.json     # 23 dars kontenti
├── quizzes.json     # 115 savol
├── static/          # Mini App frontend (SPA)
│   ├── index.html, app.js, style.css, admin.html
│   └── pages/lesson_01.jpg … lesson_23.jpg   # kitob sahifalari
├── data/            # runtime: users.json, payments.json (gitignored)
└── requirements.txt
```

## 🚀 Lokal ishga tushirish

```bash
pip install -r webapp/requirements.txt
cd webapp && python server.py        # http://localhost:8000
```

`BOT_TOKEN` yo'q bo'lsa avtomatik **demo rejim** yoqiladi — Telegram'siz brauzerda hamma oqimni sinab ko'rish mumkin (obunani "🧪 Demo rejim" tugmasi orqali faollashtirish).

## 🤖 Botni ulash (botim bor degan holat uchun)

1. **@BotFather** → `/newbot` → bot yarating → token olgan bo'lsangiz `.env` ga yozing:
   ```bash
   cp .env.example .env
   # .env ni to'ldiring: BOT_TOKEN, BOT_USERNAME, ADMIN_ID, WEBAPP_URL, CARD_*, ADMIN_SECRET
   ```
2. O'z Telegram ID'ingiz: [@userinfobot](https://t.me/userinfobot) → `ADMIN_ID` ga yozing.
3. BotFather → bot tanlang → `/setmenubutton` → URL: sizning `https://domen` → nom: "Darslar".
4. Mini App shaklda ham ulash: `/newapp` yoki `/menu` → shu URL.
5. Serverni VPS'da ko'taring (HTTPS shart — Telegram Mini App faqat https):

   ```bash
   # systemd xizmatlari
   gunicorn -w 2 -b 0.0.0.0:8000 webapp.server:app
   python webapp/bot.py
   ```
6. Nginx + certbot bilan HTTPS (yoki caddy — avtomatik SSL):

   ```bash
   caddy reverse-proxy --from arabtili.example.com --to 127.0.0.1:8000
   ```

## 💵 Obuna oqimi (karta + chek)

```
Foydalanuvchi Mini App'da 🔒 darsni ochadi
   → Paywall: karta raqami, narx, bosqichlar
   → Karta orqali to'laydi → "🧾 Chek yubordim"
   → Bot chatiga tashlanadi → chek rasmini yuboradi
   → Bot chekni ADMINGA yuboradi (+ ✅/❌ tugmalar)
   → Admin ✅ → 30 kun obuna faollashadi, foydalanuvchiga xabar boradi
   → Mini App /api/me → "PREMIUM" — barcha darslar ochiladi
```

Narx, muddat, karta ma'lumotlari `.env` orqali (`PRICE_MONTH`, `SUB_DAYS`, `CARD_*`).
Admin bot tugmalari bilan ham, `/admin` web-panel bilan ham tasdiqlashi mumkin.

## 🔧 API qisqacha

| Endpoint | Tavsif |
|---|---|
| `GET /api/me` | Foydalanuvchi, obuna, natijalar (initData bilan) |
| `GET /api/lesson/<n>` | Dars kontenti (premium tekshiriladi) |
| `GET /api/quiz/<n>` | Test savollari |
| `POST /api/submit_result` | Test natijasini saqlash |
| `POST /api/payment/create` | To'lov arizasi |
| `POST /api/payment/demo_activate` | Demo rejim faollash (faqat DEMO=on) |
| `GET /api/admin/payments` + `POST /api/admin/payment/<id>/approved\|rejected` | Admin (X-Admin-Secret) |

## 🧪 Sandbox preview

Ushbu sandboxda server allaqachon 8000-portda ko'tarilgan bo'ladi — preview havolada Mini App'ni ko'rib, demo obuna oqimini tekshirishingiz mumkin.

---

Arabcha matnlar kitobdan (rasmli qo'llanma) olingan; sahifa rasmlari `webapp/static/pages/` ichida.

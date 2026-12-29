# Telegram Mini App (TWA) Ta'lim Platformasi — LMS

To'liq funksional: React + TypeScript + Tailwind (frontend), Node.js/Express + Socket.io (backend), PostgreSQL + Prisma + Redis.

## Ishga tushirish (demo, DB siz)
```bash
cd frontend && npm install && npm run dev
# http://localhost:5173 — rolni yuqoridagi selectdan almashtiring (student/teacher/admin)
```

## Ishga tushirish (to'liq stack)
```bash
cp backend/.env.example backend/.env  # BOT_TOKEN, JWT_SECRET, DATABASE_URL to'ldiring
docker compose up --build
# frontend: 5173, backend: 4000, postgres: 5432, redis: 6379
cd backend && npx prisma migrate dev && npm run dev
```

## Arxitektura
```
frontend/src/
  lib/telegram.ts   — WebApp.ready/expand, themeParams, BackButton/MainButton, HapticFeedback, Popup
  lib/api.ts        — axios + initData header, JWT
  pages/StudentLessons.tsx — ketma-ket ochilish, yulduzlar, video pleer (foiz, tezlik, konspekt, fayl)
  pages/StudentLive.tsx    — Zoom SDK stub, davomat (keldi/kechikdi/kelmadi), jarima
  pages/StudentChat.tsx    — Socket.io, guruh/DM, reply, read receipts
  pages/StudentResults.tsx — progress checklist, Top-10 leaderboard, jarimalar
  pages/StudentFinance.tsx — countdown, status (faol/ogohlantirish/kritik/bloklangan), chek
  pages/Tests.tsx          — kamera tekshiruvi, single-attempt, shuffle, taymer, anti-cheat, proktoring log
  pages/Recitation.tsx     — MediaRecorder, galereya blok, 2 daq limit, S3/R2 yuborish
  pages/TeacherPanel.tsx   — tekshiruv navbati, dars CRUD, davomat, proktoring
  pages/AdminPanel.tsx     — rollar/blok, moliya tasdiqlash, analitika
backend/
  prisma/schema.prisma — 13+ jadvallar: roles, users, groups, group_members, courses, modules, lessons, tasks, user_progress, live_sessions, attendance, chat_rooms, messages, tests, questions, test_attempts, recitations, penalties, payments, proctoring_logs
  src/lib/telegramAuth.ts — HMAC-SHA256 initData tekshiruvi + auth_date (24h)
  src/middleware/auth.ts  — JWT + RBAC
  src/index.ts            — REST + Socket.io + webhook stublar
```

## API endpointlar
- `POST /api/auth/telegram` — initData → JWT access/refresh
- `GET /api/lessons`, `POST /api/lessons/:id/complete` — ketma-ket ochilish
- `POST /api/live/:id/join|leave`, `POST /api/webhooks/zoom` — davomat
- `GET /api/tests/:id`, `POST /api/tests/:id/submit` — single-attempt
- `POST /api/recitations` — presigned upload
- `POST /api/proctoring/log` — anti-cheat log (3 ogohlantirish = auto-finish)
- `POST /api/payments/receipt`, `POST /api/webhooks/payments` — Click/Payme/Uzum
- `GET /api/teacher/review-queue`, `GET /api/admin/analytics`, `PATCH /api/admin/users/:id`
- Socket.io: `join`, `message`, `read`

## Xavfsizlik
RBAC, rate limiting (15 daq/300), Zod validatsiya, fayl turi/hajm tekshiruvi, HMAC-SHA256 auth.

## Telegram Bot sozlamasi
1. @BotFather → /newbot → token oling → `BOT_TOKEN` ga yozing
2. /setmenubutton → Mini App URL (frontend) ni kiriting
3. Frontend `index.html` da `telegram-web-app.js` allaqachon ulangan

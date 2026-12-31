#!/usr/bin/env bash
# Botni bitta buyruq bilan yangilash (repo ildizidan: ./scripts/refresh-bot.sh)
# 1) reload+boot — yangi runtime (main'dagi tg-bot/runtime.js) yuklanadi, profil/buyruqlar yangilanadi
# 2) fullsync    — 720 savolli quiz-bank + YouTube darslari sinxroni
# SUPABASE_URL / SUPABASE_ANON_KEY muhitda bo'lsa — o'shalar ishlatiladi,
# aks holda frontend/.env.production dan olinadi.
set -euo pipefail
cd "$(dirname "$0")/.."

BASE="${SUPABASE_URL:-}"
KEY="${SUPABASE_ANON_KEY:-}"
if [ -f frontend/.env.production ]; then
  [ -z "$BASE" ] && BASE="$(grep '^VITE_SUPABASE_URL=' frontend/.env.production | tail -1 | cut -d= -f2- | tr -d '\r')"
  [ -z "$KEY" ] && KEY="$(grep '^VITE_SUPABASE_ANON_KEY=' frontend/.env.production | tail -1 | cut -d= -f2- | tr -d '\r')"
fi
BASE="${BASE:-https://eskydtbogeafushwwhtm.supabase.co}"

hdr=()
if [ -n "$KEY" ]; then
  hdr=(-H "apikey: $KEY" -H "Authorization: Bearer $KEY")
fi

echo "1/2 Bot yangilanmoqda (reload+boot)..."
curl -s "${hdr[@]}" "$BASE/functions/v1/tg-bot?reload=1&boot=1"
echo
echo "2/2 Testlar banki + darslar sinxroni (fullsync)..."
curl -s "${hdr[@]}" "$BASE/functions/v1/tg-bot?cron=fullsync"
echo
echo "Tayyor. Tekshirish: botga /start, keyin /dars 1 (yoki /promo) yozing."

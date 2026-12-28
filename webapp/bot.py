#!/usr/bin/env python3
"""Arab tili 1-kitob — Telegram bot (Mini App + pullik obuna: chek → admin tasdiqlaydi)."""
import os, sys, time
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE))
from store import Store  # noqa: E402

try:
    import telebot
    from telebot.types import InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo
except ImportError:
    print("pip install pyTelegramBotAPI")
    raise SystemExit(1)

BOT_TOKEN = os.environ.get("BOT_TOKEN", "")
BOT_USERNAME = os.environ.get("BOT_USERNAME", "YourArabicBot")
ADMIN_ID = os.environ.get("ADMIN_ID", "")
WEBAPP_URL = os.environ.get("WEBAPP_URL", "")
PRICE = os.environ.get("PRICE_MONTH", "49 000")
SUB_DAYS = int(os.environ.get("SUB_DAYS", "30"))
CARD_NUMBER = os.environ.get("CARD_NUMBER", "8600 0000 0000 0000")
CARD_HOLDER = os.environ.get("CARD_HOLDER", "")
BANK = os.environ.get("BANK", "")

store = Store()
bot = telebot.TeleBot(BOT_TOKEN, parse_mode="HTML")


def webapp_kb():
    kb = InlineKeyboardMarkup()
    if WEBAPP_URL:
        kb.row(InlineKeyboardButton("📚 Ilovani ochish", web_app=WebAppInfo(url=WEBAPP_URL)))
    else:
        kb.row(InlineKeyboardButton("📚 Ilovani ochish", url=f"https://t.me/{BOT_USERNAME}"))
    kb.row(InlineKeyboardButton("💳 Obuna / To'lov", callback_data="pay_info"))
    kb.row(InlineKeyboardButton("📊 Obuna holati", callback_data="status"))
    return kb


def pay_text():
    return (
        "💳 <b>Premium obuna</b>\n"
        f"⏳ Muddat: {SUB_DAYS} kun\n"
        f"💰 Narx: {PRICE} so'm\n\n"
        "Karta raqamiga o'tkazib, <b>chek (skrinshot) rasmini</b> shu chatga yuboring:\n"
        f"💳 <code>{CARD_NUMBER}</code>\n"
        f"👤 {CARD_HOLDER}\n"
        f"🏦 {BANK}\n\n"
        "✅ Admin chekni tasdiqlagach, obuna darhol faollashadi."
    )


@bot.message_handler(commands=["start"])
def start(m):
    payload = (m.text or "").split(maxsplit=1)
    payload = payload[1].strip() if len(payload) > 1 else ""
    name = m.from_user.first_name or ""
    if payload.startswith("pay_"):
        bot.reply_to(m, pay_text() + "\n\n👇 Endi chek rasmini yuboring.")
        return
    if m.from_user.id != ADMIN_ID and m.chat.type == "private":
        store.update_user(m.from_user.id, name=name)
    bot.reply_to(
        m,
        f"Assalomu alaykum, {name}! 👋\n\n"
        "📖 <b>Arab tili 1-kitob</b> — rasimli qo'llanma va testlar:\n"
        "• 23 ta dars — qoida, misollar va mashqlar\n"
        "• Har darsda 5 tadan — jami 115 ta test\n"
        "• Nfgallik: 3 ta dars bepul, qolganlari premium 🎓\n\n"
        "Pastdagi tugma orqali ilovani oching 👇",
        reply_markup=webapp_kb(),
    )


@bot.message_handler(commands=["id"])
def get_id(m):
    bot.reply_to(m, f"Sizning Telegram ID: <code>{m.from_user.id}</code>")


@bot.message_handler(commands=["pay", "obuna", "subscription"])
def pay(m):
    kb = InlineKeyboardMarkup()
    if WEBAPP_URL:
        kb.row(InlineKeyboardButton("💳 Ilovada to'lash", web_app=WebAppInfo(url=WEBAPP_URL)))
    kb.row(InlineKeyboardButton("📊 Obuna holati", callback_data="status"))
    bot.reply_to(m, pay_text(), reply_markup=kb)


@bot.message_handler(commands=["status"])
def status(m):
    u = store.get_user(m.from_user.id) or {}
    until = float(u.get("sub_until", 0))
    if until > time.time():
        days = int((until - time.time()) // 86400) + 1
        txt = f"✅ Premium obuna faol. Qoldi: <b>{days} kun</b>."
    else:
        txt = "❌ Obuna yo'q. Faqat 1–3 darslar ochiq.\n💳 To'lash: /pay"
    bot.reply_to(m, txt)


@bot.callback_query_handler(func=lambda c: c.data in ("pay_info", "status"))
def callbacks(c):
    if c.data == "pay_info":
        kb = InlineKeyboardMarkup()
        if WEBAPP_URL:
            kb.row(InlineKeyboardButton("💳 Ilovada to'lash", web_app=WebAppInfo(url=WEBAPP_URL)))
        bot.answer_callback_query(c.id)
        bot.send_message(c.message.chat.id, pay_text(), reply_markup=kb)
    else:
        u = store.get_user(c.from_user.id) or {}
        until = float(u.get("sub_until", 0))
        if until > time.time():
            days = int((until - time.time()) // 86400) + 1
            txt = f"✅ Premium obuna faol. Qoldi: <b>{days} kun</b>."
        else:
            txt = "❌ Obuna yo'q. Faqat 1–3 darslar ochiq."
        bot.answer_callback_query(c.id)
        bot.send_message(c.message.chat.id, txt)


@bot.message_handler(content_types=["photo"], func=lambda m: m.chat.type == "private")
def receipt(m):
    if not ADMIN_ID:
        bot.reply_to(m, "Admin sozlanmagan (ADMIN_ID .env). Admin bilan bog'laning.")
        return
    name = m.from_user.first_name or ""
    username = ("@" + m.from_user.username) if m.from_user.username else ""
    p = store.create_payment(m.from_user.id, name, SUB_DAYS, PRICE)
    kb = InlineKeyboardMarkup()
    kb.row(
        InlineKeyboardButton("✅ Tasdiqlash", callback_data=f"appr:{p['id']}"),
        InlineKeyboardButton("❌ Bekor", callback_data=f"rej:{p['id']}"),
    )
    bot.send_photo(
        ADMIN_ID, m.photo[-1].file_id,
        caption=(
            f"🧾 <b>To'lov cheki</b> #{p['id']}\n"
            f"👤 {name} {username} — <code>{m.from_user.id}</code>\n"
            f"💰 {PRICE} so'm · {SUB_DAYS} kun"
        ),
        reply_markup=kb,
    )
    bot.reply_to(m, "✅ Chek qabul qilindi! Admin tekshirgach, obunangiz faollashadi. (Odatda bir necha daqiqa)")


@bot.callback_query_handler(func=lambda c: c.data.startswith(("appr:", "rej:")))
def admin_decide(c):
    if str(c.from_user.id) != ADMIN_ID:
        bot.answer_callback_query(c.id, "Faqat admin uchun!", show_alert=True)
        return
    action, pid = ("approved" if c.data.startswith("appr:") else "rejected"), c.data.split(":", 1)[1]
    p = store.set_payment_status(pid, action)
    if not p:
        bot.answer_callback_query(c.id, "To'lov topilmadi", show_alert=True)
        return
    if action == "approved":
        store.grant_subscription(p["user_id"], p.get("days", SUB_DAYS))
        bot.send_message(p["user_id"], f"🎉 <b>To'lovingiz tasdiqlandi!</b>\n✅ Premium obuna {p.get('days', SUB_DAYS)} kun faollashtirildi.\n📚 Ilovada barcha 23 dars va 115 test ochildi!")
        bot.edit_message_caption(caption=c.message.caption + "\n\n✅ TASDIQLANDI", chat_id=c.message.chat.id, message_id=c.message.message_id)
    else:
        bot.send_message(p["user_id"], "❌ Chekingiz bekor qilindi. Admin bilan bog'laning.")
        bot.edit_message_caption(caption=c.message.caption + "\n\n❌ BEKOR QILINDI", chat_id=c.message.chat.id, message_id=c.message.message_id)
    bot.answer_callback_query(c.id, "OK")


if __name__ == "__main__":
    if not BOT_TOKEN:
        print("BOT_TOKEN yo'q — bot ishga tushmadi (.env ga qo'shing)")
        raise SystemExit(1)
    print("Bot polling started...")
    bot.infinity_polling(skip_pending=True, timeout=30)

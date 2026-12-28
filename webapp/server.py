#!/usr/bin/env python3
"""Arab tili 1-kitob — Telegram Mini App backend (Flask)."""
import hmac, hashlib, json, os, time
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

BASE = Path(__file__).resolve().parent
import sys
sys.path.insert(0, str(BASE))
from store import Store  # noqa: E402

def env(key, default=""):
    return os.environ.get(key, default)

BOT_TOKEN = env("BOT_TOKEN")
BOT_USERNAME = env("BOT_USERNAME", "YourArabicBot")
ADMIN_SECRET = env("ADMIN_SECRET", "changeme-admin-secret")
SUB_DAYS = int(env("SUB_DAYS", "30"))
PRICE = env("PRICE_MONTH", "49 000")
DEMO = env("DEMO", "auto")  # auto | on | off
if DEMO == "auto":
    DEMO = "on" if not BOT_TOKEN else "off"

app = Flask(__name__, static_folder=str(BASE / "static"), static_url_path="/static")
store = Store()

LESSONS = json.load(open(BASE / "lessons.json", encoding="utf-8"))
QUIZZES = json.load(open(BASE / "quizzes.json", encoding="utf-8"))
FREE_LESSONS = set(LESSONS.get("free_lessons", [1, 2, 3]))
LESSONS_BY_N = {l["n"]: l for l in LESSONS["lessons"]}


def validate_init_data(init_data: str):
    """Telegram WebApp initData HMAC tekshiruvi (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)."""
    try:
        parsed = dict(p.split("=", 1) for p in init_data.split("&"))
    except Exception:
        return None
    received_hash = parsed.pop("hash", None)
    if not received_hash:
        return None
    from urllib.parse import unquote
    parsed = {k: unquote(v) for k, v in parsed.items()}
    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(parsed.items()))
    secret = hmac.new(b"WebAppData", BOT_TOKEN.encode(), hashlib.sha256).digest()
    calc = hmac.new(secret, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calc, received_hash):
        return None
    try:
        return json.loads(parsed.get("user", "{}"))
    except Exception:
        return None


def current_user():
    """Authorization: tma <initData> → telegram user. Demo rejimda guest."""
    auth = request.headers.get("Authorization", "")
    if auth.startswith("tma ") and BOT_TOKEN:
        u = validate_init_data(auth[4:])
        if u:
            return {"id": str(u.get("id")), "name": u.get("first_name", "")}, "telegram"
        return None, "invalid"
    if DEMO == "on":
        uid = request.headers.get("X-Demo-User", "demo")
        return {"id": uid, "name": "Demo foydalanuvchi"}, "demo"
    return None, "missing"


def sub_until(uid):
    u = store.get_user(uid) or {}
    return float(u.get("sub_until", 0))


def is_subscribed(uid):
    return sub_until(uid) > time.time()


def public_user(uid):
    u = store.get_user(uid) or {"id": str(uid), "name": "", "sub_until": 0, "results": {}}
    until = float(u.get("sub_until", 0))
    return {
        "id": u.get("id", str(uid)),
        "name": u.get("name", ""),
        "sub_until": until,
        "subscribed": until > time.time(),
        "sub_days_left": max(0, int((until - time.time()) / 86400) + (1 if until > time.time() else 0)),
        "results": u.get("results", {}),
        "demo": DEMO == "on",
        "free_lessons": sorted(FREE_LESSONS),
        "total_lessons": len(LESSONS["lessons"]),
        "total_quizzes": sum(len(v) for v in QUIZZES.values()),
        "price": PRICE,
        "sub_days": SUB_DAYS,
        "bot_username": BOT_USERNAME,
        "card": {
            "number": env("CARD_NUMBER", "8600 0000 0000 0000"),
            "holder": env("CARD_HOLDER", "ABDULLAYEV SANJAR"),
            "bank": env("BANK", "X Bank"),
        },
    }


@app.route("/")
def index():
    return send_from_directory(str(BASE / "static"), "index.html")


@app.route("/lessons-meta.json")
def lessons_meta():
    return jsonify({"lessons": [{"n": l["n"], "title": l["title"]} for l in LESSONS["lessons"]]})


@app.route("/api/me")
def api_me():
    user, mode = current_user()
    if not user:
        return jsonify({"error": "auth"}), 401
    store.update_user(user["id"], name=user.get("name", ""))
    return jsonify({"user": public_user(user["id"]), "mode": mode})


@app.route("/api/lesson/<int:n>")
def api_lesson(n):
    user, _ = current_user()
    if not user:
        return jsonify({"error": "auth"}), 401
    lesson = LESSONS_BY_N.get(n)
    if not lesson:
        return jsonify({"error": "not_found"}), 404
    if n not in FREE_LESSONS and not is_subscribed(user["id"]):
        return jsonify({"error": "paywall"}), 403
    lesson = dict(lesson)
    lesson["image"] = f"/static/pages/lesson_{n:02d}.jpg"
    return jsonify({"lesson": lesson, "subscribed": is_subscribed(user["id"])})


@app.route("/api/quiz/<int:n>")
def api_quiz(n):
    user, _ = current_user()
    if not user:
        return jsonify({"error": "auth"}), 401
    if n not in FREE_LESSONS and not is_subscribed(user["id"]):
        return jsonify({"error": "paywall"}), 403
    questions = QUIZZES.get(str(n))
    if not questions:
        return jsonify({"error": "not_found"}), 404
    return jsonify({"lesson": n, "questions": questions})


@app.route("/api/submit_result", methods=["POST"])
def api_submit():
    user, _ = current_user()
    if not user:
        return jsonify({"error": "auth"}), 401
    d = request.get_json(force=True, silent=True) or {}
    n, score, total = int(d.get("lesson", 0)), int(d.get("score", 0)), int(d.get("total", 0))
    if n not in LESSONS_BY_N or total <= 0 or score < 0 or score > total:
        return jsonify({"error": "bad_request"}), 400
    if n not in FREE_LESSONS and not is_subscribed(user["id"]):
        return jsonify({"error": "paywall"}), 403
    store.save_result(user["id"], n, score, total)
    return jsonify({"ok": True, "user": public_user(user["id"])})


@app.route("/api/payment/create", methods=["POST"])
def api_payment_create():
    user, _ = current_user()
    if not user:
        return jsonify({"error": "auth"}), 401
    p = store.create_payment(user["id"], user.get("name", ""), SUB_DAYS, PRICE)
    return jsonify({
        "payment": {"id": p["id"], "days": p["days"], "amount": p["amount"]},
        "demo": DEMO == "on",
    })


@app.route("/api/payment/demo_activate", methods=["POST"])
def api_payment_demo():
    if DEMO != "on":
        return jsonify({"error": "demo_disabled"}), 403
    user, _ = current_user()
    if not user:
        return jsonify({"error": "auth"}), 401
    p = store.create_payment(user["id"], user.get("name", ""), SUB_DAYS, PRICE)
    store.set_payment_status(p["id"], "approved")
    store.grant_subscription(user["id"], SUB_DAYS)
    return jsonify({"ok": True, "user": public_user(user["id"])})


# ---------- Admin API (bot ham, admin.html panel ham shuni ishlatadi) ----------
def admin_ok():
    return request.headers.get("X-Admin-Secret", "") == ADMIN_SECRET


@app.route("/api/admin/payments")
def api_admin_payments():
    if not admin_ok():
        return jsonify({"error": "forbidden"}), 403
    return jsonify({"payments": store.list_payments()})


@app.route("/api/admin/payment/<pid>/<action>", methods=["POST"])
def api_admin_decide(pid, action):
    if not admin_ok():
        return jsonify({"error": "forbidden"}), 403
    if action not in ("approved", "rejected"):
        return jsonify({"error": "bad_action"}), 400
    p = store.set_payment_status(pid, action)
    if not p:
        return jsonify({"error": "not_found"}), 404
    if action == "approved":
        store.grant_subscription(p["user_id"], p.get("days", SUB_DAYS))
    return jsonify({"ok": True, "payment": p})


@app.route("/api/admin/users")
def api_admin_users():
    if not admin_ok():
        return jsonify({"error": "forbidden"}), 403
    return jsonify({"users": sorted(store.all_users().values(), key=lambda u: u.get("created", 0))})


@app.route("/healthz")
def healthz():
    return jsonify({"ok": True, "demo": DEMO == "on"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(env("PORT", "8000")), debug=False)

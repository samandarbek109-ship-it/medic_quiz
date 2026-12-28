"""Oddiy fayl bazasi: users.json, payments.json — fcntl lock bilan (server + bot birgalikda ishlaydi)."""
import json, os, fcntl, time

DATA_DIR = os.environ.get("DATA_DIR", os.path.join(os.path.dirname(__file__), "data"))
USERS = os.path.join(DATA_DIR, "users.json")
PAYMENTS = os.path.join(DATA_DIR, "payments.json")
LOCK = os.path.join(DATA_DIR, ".lock")

os.makedirs(DATA_DIR, exist_ok=True)


class Store:
    def _lock(self):
        self._lf = open(LOCK, "a+")
        fcntl.flock(self._lf, fcntl.LOCK_EX)

    def _unlock(self):
        fcntl.flock(self._lf, fcntl.LOCK_UN)
        self._lf.close()

    def _read(self, path, default):
        if not os.path.exists(path):
            return default
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return default

    def _write(self, path, obj):
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, indent=1)
        os.replace(tmp, path)

    # ---- users ----
    def get_user(self, uid):
        with open(LOCK, "a+") as lf:
            fcntl.flock(lf, fcntl.LOCK_SH)
            users = self._read(USERS, {})
            return users.get(str(uid))

    def update_user(self, uid, **fields):
        self._lock()
        try:
            users = self._read(USERS, {})
            u = users.setdefault(str(uid), {"id": str(uid), "created": time.time(),
                                            "name": "", "sub_until": 0, "results": {}})
            for k, v in fields.items():
                if k == "results" and isinstance(v, dict) and isinstance(u.get("results"), dict):
                    u["results"].update(v)
                else:
                    u[k] = v
            u["updated"] = time.time()
            self._write(USERS, users)
            return u
        finally:
            self._unlock()

    def save_result(self, uid, lesson, score, total):
        self._lock()
        try:
            users = self._read(USERS, {})
            u = users.setdefault(str(uid), {"id": str(uid), "created": time.time(),
                                            "name": "", "sub_until": 0, "results": {}})
            res = u.setdefault("results", {})
            prev = res.get(str(lesson))
            best = max(score, prev["score"]) if prev else score
            res[str(lesson)] = {"score": best, "total": total, "last": score, "ts": time.time()}
            self._write(USERS, users)
            return u
        finally:
            self._unlock()

    def all_users(self):
        with open(LOCK, "a+") as lf:
            fcntl.flock(lf, fcntl.LOCK_SH)
            return self._read(USERS, {})

    # ---- payments ----
    def create_payment(self, uid, name, days, amount):
        self._lock()
        try:
            pays = self._read(PAYMENTS, {})
            pid = f"p{int(time.time())}{os.urandom(2).hex()}"
            pays[pid] = {"id": pid, "user_id": str(uid), "name": name, "days": days,
                         "amount": amount, "status": "pending", "created": time.time()}
            self._write(PAYMENTS, pays)
            return pays[pid]
        finally:
            self._unlock()

    def set_payment_status(self, pid, status):
        self._lock()
        try:
            pays = self._read(PAYMENTS, {})
            p = pays.get(pid)
            if not p:
                return None
            p["status"] = status
            p["decided"] = time.time()
            self._write(PAYMENTS, pays)
            return p
        finally:
            self._unlock()

    def list_payments(self, status=None):
        with open(LOCK, "a+") as lf:
            fcntl.flock(lf, fcntl.LOCK_SH)
            pays = self._read(PAYMENTS, {})
        items = sorted(pays.values(), key=lambda p: p.get("created", 0), reverse=True)
        if status:
            items = [p for p in items if p.get("status") == status]
        return items

    def grant_subscription(self, uid, days):
        u = self.get_user(uid) or {}
        now = time.time()
        base = max(now, u.get("sub_until", 0))
        return self.update_user(uid, sub_until=base + days * 86400)

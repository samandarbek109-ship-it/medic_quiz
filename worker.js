const HTML = `<!DOCTYPE html>
<html lang="uz">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Edupoint Maktabi — Bilim sari ishonchli qadam</title>
  <style>
    :root{
      --bg:#0a0e0a; --bg2:#0e140e; --card:#121a12; --card2:#0f160f;
      --border:#223023; --text:#e9f0e9; --muted:#94a394;
      --green:#22c55e; --green-700:#15803d; --green-soft:rgba(34,197,94,.12);
      --danger:#f87171; --radius:16px;
    }
    *{box-sizing:border-box}
    html,body{margin:0;padding:0}
    body{background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,"Noto Sans",sans-serif;line-height:1.6;-webkit-text-size-adjust:100%}
    a{color:inherit;text-decoration:none}
    .container{max-width:1040px;margin:0 auto;padding:0 18px}
    header.nav{position:sticky;top:0;z-index:20;background:rgba(10,14,10,.85);backdrop-filter:blur(8px);border-bottom:1px solid var(--border)}
    .nav-inner{display:flex;align-items:center;justify-content:space-between;height:62px}
    .brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:.3px}
    .brand .dot{width:12px;height:12px;border-radius:50%;background:var(--green);box-shadow:0 0 14px rgba(34,197,94,.7)}
    .nav-actions{display:flex;align-items:center;gap:10px}
    .nav-user{color:var(--muted);font-size:14px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:11px 18px;border-radius:12px;font-weight:600;font-size:15px;border:1px solid transparent;cursor:pointer;transition:.15s;white-space:nowrap}
    .btn-primary{background:var(--green);color:#04130a}
    .btn-primary:hover{background:#1eb557}
    .btn-ghost{background:transparent;color:var(--text);border-color:var(--border)}
    .btn-ghost:hover{border-color:var(--green);color:var(--green)}
    .btn-block{width:100%}
    section{padding:54px 0}
    .hero{background:radial-gradient(1200px 500px at 70% -10%,rgba(34,197,94,.16),transparent),var(--bg2);padding:72px 0 60px}
    .hero h1{font-size:clamp(28px,6vw,46px);line-height:1.15;margin:0 0 14px;font-weight:800}
    .hero .sub{font-size:18px;color:var(--muted);margin:0 0 26px}
    .hero .cta{display:flex;gap:12px;flex-wrap:wrap}
    .tag{display:inline-block;color:var(--green);font-weight:600;letter-spacing:.5px;text-transform:uppercase;font-size:13px;margin-bottom:10px}
    .section-title{font-size:clamp(22px,4vw,30px);font-weight:800;margin:0 0 8px}
    .section-sub{color:var(--muted);margin:0 0 26px}
    .grid{display:grid;gap:16px}
    .grid-3{grid-template-columns:repeat(3,1fr)}
    .grid-2{grid-template-columns:repeat(2,1fr)}
    @media(max-width:760px){.grid-3,.grid-2{grid-template-columns:1fr}}
    .card{background:var(--card);border:1px solid var(--border);border-radius:var(--radius);padding:22px}
    .card .ico{width:44px;height:44px;border-radius:12px;background:var(--green-soft);color:var(--green);display:flex;align-items:center;justify-content:center;font-size:22px;margin-bottom:14px}
    .card h3{margin:0 0 8px;font-size:18px}
    .card p{margin:0;color:var(--muted);font-size:15px}
    .steps{display:grid;gap:16px;grid-template-columns:repeat(3,1fr)}
    @media(max-width:760px){.steps{grid-template-columns:1fr}}
    .step{background:var(--card2);border:1px solid var(--border);border-radius:var(--radius);padding:22px}
    .step .num{width:34px;height:34px;border-radius:50%;background:var(--green);color:#04130a;display:flex;align-items:center;justify-content:center;font-weight:700;margin-bottom:12px}
    .muted{color:var(--muted)}
    .course{display:flex;flex-direction:column;gap:6px}
    .badge{display:inline-block;padding:3px 10px;border-radius:999px;background:var(--green-soft);color:var(--green);font-size:12px;font-weight:600}
    .badge-muted{background:rgba(148,163,148,.14);color:var(--muted)}
    form .field{margin-bottom:14px}
    label{display:block;font-size:14px;color:var(--muted);margin-bottom:6px}
    input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-size:15px;outline:none}
    input:focus{border-color:var(--green)}
    .auth-wrap{max-width:420px;margin:0 auto}
    .auth-wrap h2{margin:0 0 6px;font-size:24px}
    .link{color:var(--green);cursor:pointer;font-size:14px}
    .msg{padding:10px 12px;border-radius:10px;font-size:14px;margin-top:10px}
    .msg.info{background:rgba(56,189,248,.12);color:#7dd3fc}
    .msg.success{background:var(--green-soft);color:var(--green)}
    .msg.error{background:rgba(248,113,113,.12);color:var(--danger)}
    .cab-grid{display:grid;gap:16px;grid-template-columns:1fr 1fr}
    @media(max-width:760px){.cab-grid{grid-template-columns:1fr}}
    .panel{background:var(--card);border:1px solid var(--border);border-radius:var(--radius);padding:20px}
    .panel h3{margin:0 0 14px;font-size:18px;display:flex;align-items:center;gap:8px}
    .kv{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);font-size:14px}
    .kv:last-child{border-bottom:0}
    .kv span:first-child{color:var(--muted)}
    .row-item{background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:14px;margin-bottom:10px}
    .row-item h4{margin:0 0 4px;font-size:15px}
    .row-item p{margin:0;color:var(--muted);font-size:13px}
    footer{border-top:1px solid var(--border);padding:30px 0;color:var(--muted);font-size:14px;text-align:center}
    .center{text-align:center}
    .spinner{color:var(--muted);font-size:14px;padding:8px 0}
    .chat-box{max-height:420px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-bottom:12px}
    .chat-msg{background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:10px 12px;max-width:85%}
    .chat-msg.mine{align-self:flex-end;background:var(--green-soft)}
    .chat-msg .who{font-size:12px;color:var(--green);font-weight:700}
    .chat-msg .when{font-size:11px;color:var(--muted)}
    .chat-row{display:flex;gap:8px}
    .chat-row input{flex:1}
    .stars{letter-spacing:2px}
    .star-btn{background:none;border:0;color:#5b6b5b;font-size:28px;cursor:pointer;padding:2px;line-height:1}
    .star-btn.on{color:#facc15}
    .live-frame{width:100%;height:520px;border:1px solid var(--border);border-radius:16px;background:#000}
    @media(max-width:760px){.live-frame{height:380px}}
    @media(max-width:560px){.nav-user{display:none}.btn{padding:9px 12px;font-size:14px}}
  </style>
</head>
<body>
  <header class="nav">
    <div class="container nav-inner">
      <a class="brand" href="#/"><span class="dot"></span> Edupoint Maktabi</a>
      <div class="nav-actions" id="navAuth"></div>
    </div>
  </header>

  <main class="container" id="view"></main>

  <footer>
    <div class="container">
      Edupoint Maktabi — bilim olish, mashq qilish va o‘z ustida ishlash uchun qulay muhit.<br>
      <a class="link" href="https://t.me/Medic_edupoint_bot">Telegram bot</a> · <a class="link" href="#/login">Kabinet</a> · <a class="link" href="Edupoint-Maktabi-tayyor.html" download>Faylni yuklab olish</a>
    </div>
  </footer>

  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
  <script>
  (function(){
    "use strict";
    var SUPABASE_URL = "https://kpgpfifmxtnelbywmuul.supabase.co";
    var SUPABASE_ANON_KEY = "sb_publishable_7JTEfhHodMyAPkLbNQJWXg_WOiy7j8F";

    if(!window.supabase){
      document.getElementById("view").innerHTML = '<div class="msg error">Supabase kutubxonasi yuklanmadi. Internet aloqasini tekshiring va sahifani yangilang.</div>';
      return;
    }
    var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    // Sayt qaysi manzilda ochilgan bo'lsa, xatlar ham o'sha manzilga qaytadi
    function baseUrl(){
      if(location.origin && location.origin.indexOf("http") === 0){
        return location.origin + location.pathname;
      }
      return "https://still-mouse-0dad.samandarbek109.workers.dev/";
    }

    var view = document.getElementById("view");
    var navAuth = document.getElementById("navAuth");

    function esc(s){
      if(s === null || s === undefined) return "";
      return String(s).replace(/[&<>"']/g, function(c){
        if(c === "&") return "&amp;";
        if(c === "<") return "&lt;";
        if(c === ">") return "&gt;";
        if(c === '"') return "&quot;";
        return "&#39;";
      });
    }
    function $(id){ return document.getElementById(id); }
    function setMsg(id, text, type){
      var el = $(id); if(!el) return;
      el.className = "msg " + (type || "info");
      el.textContent = text;
      el.style.display = text ? "block" : "none";
    }
    function fmtDate(d){
      if(!d) return "-";
      try { return new Date(d).toLocaleDateString("uz-UZ"); } catch(e){ return String(d); }
    }

    // ---------- NAV ----------
    function setNav(user, profile){
      if(user){
        var name = (profile && profile.full_name) ? profile.full_name : (user.email || "Foydalanuvchi");
        navAuth.innerHTML =
          '<span class="nav-user">' + esc(name) + '</span>' +
          '<a class="btn btn-ghost" href="#/live">Jonli dars</a>' +
          '<a class="btn btn-ghost" href="#/chat">Yozishma</a>' +
          '<a class="btn btn-ghost" href="#/cabinet">Kabinet</a>' +
          '<button class="btn btn-ghost" id="logoutBtn">Chiqish</button>';
        var lb = $("logoutBtn");
        if(lb) lb.addEventListener("click", function(){ sb.auth.signOut(); location.hash = "#/"; });
      } else {
        navAuth.innerHTML =
          '<a class="btn btn-ghost" href="#/login">Kirish</a>' +
          '<a class="btn btn-primary" href="#/register">Ro\'yxatdan o\'tish</a>';
      }
    }

    // ---------- LANDING ----------
    function card(ico, title, text){
      return '<div class="card"><div class="ico">' + esc(ico) + '</div><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p></div>';
    }
    function step(num, title, text){
      return '<div class="step"><div class="num">' + esc(num) + '</div><h3 style="margin:0 0 6px;font-size:17px">' + esc(title) + '</h3><p class="muted" style="margin:0;font-size:14px">' + esc(text) + '</p></div>';
    }
    function viewLanding(){
      return '' +
      '<section class="hero"><div class="container">' +
        '<div class="tag">Ta\'lim markazi</div>' +
        '<h1>Edupoint Maktabi — Bilim sari ishonchli qadam</h1>' +
        '<p class="sub">O\'rganing. Rivojlaning. Natijaga intiling.</p>' +
        '<div class="cta">' +
          '<a class="btn btn-primary" href="https://t.me/Medic_edupoint_bot">Telegram botga o\'tish ↗</a>' +
          '<a class="btn btn-ghost" href="#/register">Ro\'yxatdan o\'tish</a>' +
        '</div>' +
      '</div></section>' +

      '<section><div class="container">' +
        '<h2 class="section-title">Ta\'lim yo\'nalishlari</h2>' +
        '<p class="section-sub">Edupoint platformasida ta\'lim jarayonini bosqichma-bosqich tashkil qilish ko\'zda tutilgan.</p>' +
        '<div class="grid grid-3">' +
          card("ا", "Arab tili", "Alifbo, o\'qish, lug\'at va grammatika bo\'yicha bosqichli mashg\'ulotlar.") +
          card("▤", "Video darslar", "Mavzularni qulay vaqtda ko\'rib, kerakli joylarini qayta takrorlash.") +
          card("✦", "Test va fleshkartalar", "Yangi so\'zlarni eslab qolish va o\'zlashtirilgan bilimni sinab ko\'rish.") +
        '</div>' +
      '</div></section>' +

      '<section style="background:var(--bg2)"><div class="container">' +
        '<h2 class="section-title">Qanday boshlanadi?</h2>' +
        '<p class="section-sub">O\'quvchi uchun qulay yo\'l xaritasi.</p>' +
        '<div class="steps">' +
          step("01", "Ro\'yxatdan o\'tish", "Email orqali Edupoint kabinetingizni yarating.") +
          step("02", "Kursni tanlash", "Maqsadingizga mos ta\'lim yo\'nalishini aniqlang.") +
          step("03", "O\'rganish va mashq", "Darslarni bajaring, savollar bering va bilimni mustahkamlang.") +
        '</div>' +
      '</div></section>' +

      '<section><div class="container">' +
        '<h2 class="section-title">Kurslar</h2>' +
        '<p class="section-sub">Hozirda mavjud va e\'lon qilingan kurslar.</p>' +
        '<div class="grid grid-2" id="coursesList"><div class="spinner">Yuklanmoqda...</div></div>' +
      '</div></section>' +

      '<section><div class="container">' +
        '<h2 class="section-title">Yangi imkoniyatlar</h2>' +
        '<p class="section-sub">Saytda endi jonli dars, yozishma va reyting bor.</p>' +
        '<div class="grid grid-3">' +
          card("▶", "Jonli dars", "O‘qituvchi bilan kamera orqali jonli uchrashuv. Dars vaqtida kabinetingizdan kiriladi.") +
          card("✉", "Yozishmalar", "Guruhdoshlar va o‘qituvchi bilan yozishib turasiz. Yozishmalarni faqat kirgan odamlar ko‘radi.") +
          card("★", "Reyting", "Kurslarni yulduzcha bilan baholaysiz. Testlaringizning o‘rtacha natijasini ham ko‘rasiz.") +
        '</div>' +
      '</div></section>' +

      '<section style="background:var(--bg2)"><div class="container center">' +
        '<h2 class="section-title">Edupoint bilan o\'rganishni boshlang</h2>' +
        '<p class="section-sub">Ro\'yxatdan o\'tish yoki Telegram botimiz orqali bizga murojaat qiling.</p>' +
        '<div class="cta" style="justify-content:center">' +
          '<a class="btn btn-primary" href="#/register">Ro\'yxatdan o\'tish</a>' +
          '<a class="btn btn-ghost" href="https://t.me/Medic_edupoint_bot">Telegram ↗</a>' +
        '</div>' +
      '</div></section>';
    }
    async function loadPublicCourses(){
      var box = $("coursesList"); if(!box) return;
      var res = await sb.from("courses").select("id, title, description, is_published").eq("is_published", true).order("created_at", { ascending: false }).limit(6);
      if(res.error){ box.innerHTML = '<div class="msg error">' + esc(res.error.message) + '</div>'; return; }
      var rows = res.data || [];
      if(rows.length === 0){ box.innerHTML = '<div class="muted">Hozircha e\'lon qilingan kurslar yo\'q.</div>'; return; }
      box.className = "grid grid-2";
      var ratings = {};
      var rr = await sb.from("course_ratings").select("course_id, stars").limit(1000);
      if(!rr.error){ (rr.data || []).forEach(function(r){ var a = ratings[r.course_id] || { sum: 0, n: 0 }; a.sum += Number(r.stars || 0); a.n++; ratings[r.course_id] = a; }); }
      box.innerHTML = rows.map(function(c){
        var a = ratings[c.id]; var stars = "";
        if(a && a.n > 0){ stars = "<p>★ " + (Math.round(a.sum / a.n * 10) / 10) + " (" + a.n + " ta baho)</p>"; }
        return '<div class="card course"><span class="badge">Kurs</span><h3>' + esc(c.title) + '</h3><p>' + esc(c.description || "") + '</p>' + stars + '</div>';
      }).join("");
    }

    // ---------- AUTH VIEWS ----------
    function field(label, control){
      return '<div class="field"><label>' + esc(label) + '</label>' + control + '</div>';
    }
    function viewLogin(){
      return '' +
      '<section><div class="container"><div class="auth-wrap">' +
        '<h2>Kirish</h2>' +
        '<p class="muted" style="margin-top:0">Kabinetingizga kirish uchun ma\'lumotlaringizni kiriting.</p>' +
        '<form id="loginForm">' +
          field("Email", '<input id="loginEmail" type="email" required placeholder="siz@example.com">') +
          field("Parol", '<input id="loginPass" type="password" required placeholder="••••••••" minlength="6">') +
          '<button class="btn btn-primary btn-block" type="submit">Kirish</button>' +
          '<div class="msg" id="loginMsg" style="display:none"></div>' +
          '<div style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;gap:10px">' +
            '<a class="link" id="resetLink">Parol esdan chiqdimi?</a>' +
            '<a class="link" href="#/register">Ro\'yxatdan o\'tish</a>' +
          '</div>' +
        '</form>' +
      '</div></div></section>';
    }
    function viewRegister(){
      return '' +
      '<section><div class="container"><div class="auth-wrap">' +
        '<h2>Ro\'yxatdan o\'tish</h2>' +
        '<p class="muted" style="margin-top:0">Yangi hisob yaratish uchun ma\'lumotlaringizni kiriting.</p>' +
        '<form id="regForm">' +
          field("Ism familiya", '<input id="regName" type="text" required placeholder="Ismingiz">') +
          field("Email", '<input id="regEmail" type="email" required placeholder="siz@example.com">') +
          field("Parol", '<input id="regPass" type="password" required placeholder="kamida 6 belgi" minlength="6">') +
          '<button class="btn btn-primary btn-block" type="submit">Ro\'yxatdan o\'tish</button>' +
          '<div class="msg" id="regMsg" style="display:none"></div>' +
          '<p class="muted" style="font-size:13px;margin-top:10px">Ro\'yxatdan o\'tgandan so\'ng emailingizga tasdiqlash havolasi yuboriladi.</p>' +
        '</form>' +
      '</div></div></section>';
    }

    // ---------- CABINET ----------
    function viewCabinet(){
      return '' +
      '<section><div class="container">' +
        '<h2 class="section-title" style="margin-bottom:18px">Mening kabinetim</h2>' +
        '<div class="cab-grid">' +
          '<div class="panel">' +
            '<h3>Profil</h3>' +
            '<div class="field"><label>Ism familiya</label><input id="cabName" type="text" placeholder="Ismingiz"></div>' +
            '<div class="kv"><span>Email</span><span id="cabEmail">-</span></div>' +
            '<div class="kv"><span>Rol</span><span id="cabRole">-</span></div>' +
            '<button class="btn btn-primary" id="cabSave" style="margin-top:12px">Saqlash</button>' +
            '<div class="msg" id="cabMsg" style="display:none"></div>' +
          '</div>' +
          '<div class="panel">' +
            '<h3>Tez statistika</h3>' +
            '<div class="kv"><span>Kurslarim</span><span id="statCourses">-</span></div>' +
            '<div class="kv"><span>Guruhlarim</span><span id="statGroups">-</span></div>' +
            '<div class="kv"><span>Test natijalari</span><span id="statTests">-</span></div>' +
            '<div class="kv"><span>To\'lovlar</span><span id="statPay">-</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="panel" style="margin-top:16px"><h3>Kurslarim</h3><div id="listCourses"><div class="spinner">Yuklanmoqda...</div></div></div>' +
        '<div class="panel" style="margin-top:16px"><h3>Guruhlarim</h3><div id="listGroups"><div class="spinner">Yuklanmoqda...</div></div></div>' +
        '<div class="panel" style="margin-top:16px"><h3>Test natijalarim</h3><div id="listTests"><div class="spinner">Yuklanmoqda...</div></div></div>' +
        '<div class="panel" style="margin-top:16px"><h3>To\'lovlarim</h3><div id="listPay"><div class="spinner">Yuklanmoqda...</div></div></div>' +
        '<div class="panel" style="margin-top:16px"><h3>Jonli dars</h3><p class="muted" style="font-size:14px">Dars vaqtida kamera orqali qatnashing.</p><a class="btn btn-primary" href="#/live" style="margin-top:8px">Jonli darsga o‘tish</a></div>' +
        '<div class="panel" style="margin-top:16px"><h3>Yozishmalar</h3><p class="muted" style="font-size:14px">Guruh bilan yozishish uchun.</p><a class="btn btn-ghost" href="#/chat" style="margin-top:8px">Chatni ochish</a></div>' +
        '<div class="panel" style="margin-top:16px"><h3>Reytingim</h3><div id="myRating"><div class="spinner">Yuklanmoqda...</div></div></div>' +
      '</div></section>';
    }

    // ---------- CHAT ----------
    var chatChannel = null;
    function chatAppend(m, myId){
      var box = $("chatBox"); if(!box) return;
      var spin = box.querySelector(".spinner");
      if(spin) box.innerHTML = "";
      if(m.id && box.querySelector('[data-mid="' + m.id + '"]')) return;
      var d = document.createElement("div");
      d.className = "chat-msg" + (m.sender_id === myId ? " mine" : "");
      if(m.id) d.setAttribute("data-mid", m.id);
      var who = document.createElement("div"); who.className = "who"; who.textContent = m.sender_name || "Foydalanuvchi";
      var body = document.createElement("div"); body.textContent = m.body || "";
      var when = document.createElement("div"); when.className = "when"; when.textContent = fmtDate(m.created_at);
      d.appendChild(who); d.appendChild(body); d.appendChild(when);
      box.appendChild(d);
      box.scrollTop = box.scrollHeight;
    }
    function viewChat(){
      return '' +
      '<section><div class="container"><div class="auth-wrap" style="max-width:640px">' +
        '<h2 class="section-title" style="margin-bottom:6px">Yozishmalar</h2>' +
        '<p class="muted" style="margin-top:0">Bu yerda faqat tizimga kirgan foydalanuvchilar yozadi.</p>' +
        '<div class="panel">' +
          '<div class="chat-box" id="chatBox"><div class="spinner">Yuklanmoqda...</div></div>' +
          '<form id="chatForm" class="chat-row">' +
            '<input id="chatText" type="text" maxlength="500" placeholder="Xabar yozing..." autocomplete="off">' +
            '<button class="btn btn-primary" type="submit">Yuborish</button>' +
          '</form>' +
          '<div class="msg" id="chatMsg" style="display:none"></div>' +
        '</div>' +
      '</div></div></section>';
    }
    async function bindChat(user, profile){
      var name = (profile && profile.full_name) ? profile.full_name : (user.email || "Foydalanuvchi");
      var box = $("chatBox");
      var res = await sb.from("chat_messages").select("id, sender_id, sender_name, body, created_at").order("created_at", { ascending: true }).limit(100);
      if(res.error){
        if(box){ box.innerHTML = ""; var em = document.createElement("div"); em.className = "msg error"; em.textContent = res.error.message; box.appendChild(em); }
        return;
      }
      if(box) box.innerHTML = "";
      (res.data || []).forEach(function(m){ chatAppend(m, user.id); });
      if(chatChannel){ try{ sb.removeChannel(chatChannel); }catch(e){} chatChannel = null; }
      try{
        chatChannel = sb.channel("chat-live")
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, function(payload){ chatAppend(payload.new, user.id); })
          .subscribe();
      }catch(e){}
      var form = $("chatForm");
      if(form) form.addEventListener("submit", async function(e){
        e.preventDefault();
        var inp = $("chatText"); var text = inp.value.trim(); if(!text) return;
        var ins = await sb.from("chat_messages").insert({ sender_id: user.id, sender_name: name, body: text }).select("id, sender_id, sender_name, body, created_at").single();
        if(ins.error){ setMsg("chatMsg", ins.error.message, "error"); return; }
        inp.value = "";
        chatAppend(ins.data, user.id);
      });
    }

    // ---------- LIVE ----------
    function viewLive(){
      return '' +
      '<section><div class="container">' +
        '<h2 class="section-title" style="margin-bottom:6px">Jonli dars</h2>' +
        '<p class="muted" style="margin-top:0">Dars vaqtida shu yerga kirib, kamera va mikrofon orqali qatnashasiz.</p>' +
        '<div class="panel">' +
          '<div id="liveBox"><p class="muted">Tugma bosilgandan keyin jonli dars shu yerda ochiladi.</p></div>' +
          '<button class="btn btn-primary" id="liveStart" style="margin-top:12px">Jonli darsga kirish</button>' +
          '<div class="msg info">Xona havolasini begona odamlarga bermang.</div>' +
        '</div>' +
      '</div></section>';
    }
    function bindLive(){
      var b = $("liveStart"); if(!b) return;
      b.addEventListener("click", function(){
        var box = $("liveBox"); if(!box) return;
        box.innerHTML = "";
        var f = document.createElement("iframe");
        f.className = "live-frame";
        f.src = "https://meet.jit.si/EdupointMaktabiJonliDars";
        f.setAttribute("allow", "camera; microphone; fullscreen; display-capture");
        f.setAttribute("allowfullscreen", "");
        box.appendChild(f);
        b.textContent = "Jonli dars ochildi";
        b.disabled = true;
      });
    }

    // ---------- RATING ----------
    async function loadMyRatings(user){
      var box = $("myRating"); if(!box) return;
      box.innerHTML = '<div class="kv"><span>Testlarim o‘rtachasi</span><span id="myAvg">-</span></div><div id="rateList"><div class="spinner">Yuklanmoqda...</div></div>';
      var t = await sb.from("test_results").select("score, max_score").limit(200);
      if(!t.error && t.data && t.data.length){
        var sum = 0, mx = 0;
        t.data.forEach(function(r){ sum += Number(r.score || 0); mx += Number(r.max_score || 0); });
        var el = $("myAvg");
        if(el) el.textContent = mx > 0 ? (Math.round(sum / mx * 100) + " (" + sum + "/" + mx + ")") : "-";
      }
      var en = await sb.from("enrollments").select("course:courses(id, title)").eq("student_id", user.id);
      var list = $("rateList"); if(!list) return;
      if(en.error){
        list.innerHTML = "";
        var em = document.createElement("div"); em.className = "msg error"; em.textContent = en.error.message; list.appendChild(em);
        return;
      }
      var courses = [];
      (en.data || []).forEach(function(r){ if(r.course) courses.push(r.course); });
      if(courses.length === 0){
        list.innerHTML = '<div class="muted" style="margin-top:10px">Hozircha kursga yozilmagansiz. Kursga yozilgach, shu yerda yulduzcha bilan baholaysiz.</div>';
        return;
      }
      var myMap = {};
      var mine = await sb.from("course_ratings").select("course_id, stars").eq("user_id", user.id);
      if(!mine.error){ (mine.data || []).forEach(function(r){ myMap[r.course_id] = r.stars; }); }
      list.innerHTML = "";
      courses.forEach(function(c){
        var row = document.createElement("div"); row.className = "row-item"; row.style.marginTop = "10px";
        var h = document.createElement("h4"); h.textContent = c.title || "Kurs"; row.appendChild(h);
        var pp = document.createElement("p"); pp.textContent = "Kursni baholang:"; row.appendChild(pp);
        var wrap = document.createElement("div"); wrap.className = "stars";
        for(var si = 1; si <= 5; si++){
          (function(star){
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "star-btn" + (myMap[c.id] >= star ? " on" : "");
            btn.textContent = "★";
            btn.title = star + " yulduz";
            btn.addEventListener("click", async function(){
              var up = await sb.from("course_ratings").upsert({ user_id: user.id, course_id: c.id, stars: star }, { onConflict: "user_id,course_id" });
              if(up.error){ alert(up.error.message); return; }
              var btns = wrap.querySelectorAll(".star-btn");
              btns.forEach(function(bb, i){ bb.className = "star-btn" + (i < star ? " on" : ""); });
            });
            wrap.appendChild(btn);
          })(si);
        }
        row.appendChild(wrap);
        list.appendChild(row);
      });
    }

    // ---------- RENDER ----------
    async function render(){
      var hash = location.hash || "#/";
      var route = (hash.replace(/^#\/?/, "") || "/");
      if(chatChannel){ try{ sb.removeChannel(chatChannel); }catch(e){} chatChannel = null; }
      var sessionRes = await sb.auth.getSession();
      var user = (sessionRes.data && sessionRes.data.session) ? sessionRes.data.session.user : null;
      var profile = null;
      if(user){
        var p = await sb.from("profiles").select("id, full_name, role, created_at").eq("id", user.id).single();
        profile = p.data;
      }
      setNav(user, profile);

      if(user && (route === "login" || route === "register")){ location.hash = "#/cabinet"; return; }

      if(route === "login"){
        view.innerHTML = viewLogin();
        bindLogin();
      } else if(route === "register"){
        view.innerHTML = viewRegister();
        bindRegister();
      } else if(route === "chat"){
        if(!user){ location.hash = "#/login"; return; }
        view.innerHTML = viewChat();
        bindChat(user, profile);
      } else if(route === "live"){
        if(!user){ location.hash = "#/login"; return; }
        view.innerHTML = viewLive();
        bindLive();
      } else if(route === "cabinet"){
        if(!user){ location.hash = "#/login"; return; }
        view.innerHTML = viewCabinet();
        bindCabinet(user, profile);
      } else {
        view.innerHTML = viewLanding();
        loadPublicCourses();
      }
      window.scrollTo(0, 0);
    }

    // ---------- LOGIN / REGISTER ----------
    function bindLogin(){
      var form = $("loginForm");
      if(form) form.addEventListener("submit", onLogin);
      var reset = $("resetLink");
      if(reset) reset.addEventListener("click", onReset);
    }
    async function onLogin(e){
      e.preventDefault();
      var email = $("loginEmail").value.trim();
      var password = $("loginPass").value;
      setMsg("loginMsg", "Tekshirilmoqda...", "info");
      var res = await sb.auth.signInWithPassword({ email: email, password: password });
      if(res.error){ setMsg("loginMsg", res.error.message, "error"); return; }
      setMsg("loginMsg", "", "info");
      location.hash = "#/cabinet";
    }
    async function onReset(e){
      e.preventDefault();
      var email = ($("loginEmail") ? $("loginEmail").value.trim() : "");
      if(!email){ setMsg("loginMsg", "Avval email kiriting.", "error"); return; }
      setMsg("loginMsg", "Yuborilmoqda...", "info");
      var res = await sb.auth.resetPasswordForEmail(email, { redirectTo: baseUrl() + "#/login" });
      if(res.error){ setMsg("loginMsg", res.error.message, "error"); return; }
      setMsg("loginMsg", "Parol tiklash havolasi emailingizga yuborildi.", "success");
    }
    function bindRegister(){
      var form = $("regForm");
      if(form) form.addEventListener("submit", onRegister);
    }
    async function onRegister(e){
      e.preventDefault();
      var full_name = $("regName").value.trim();
      var email = $("regEmail").value.trim();
      var password = $("regPass").value;
      setMsg("regMsg", "Yaratilmoqda...", "info");
      var res = await sb.auth.signUp({
        email: email,
        password: password,
        options: { data: { full_name: full_name }, emailRedirectTo: baseUrl() + "#/login" }
      });
      if(res.error){ setMsg("regMsg", res.error.message, "error"); return; }
      if(res.data && res.data.session){
        setMsg("regMsg", "", "info");
        location.hash = "#/cabinet";
      } else if(res.data && res.data.user){
        setMsg("regMsg", "Emailingizga tasdiqlash havolasi yuborildi. Iltimos, pochtangizni tekshiring va tasdiqlang, so\'ng yana kiring.", "success");
      } else {
        setMsg("regMsg", "Ro\'yxatdan o\'tish so\'raldi. Emailingizni tasdiqlang.", "success");
      }
    }

    // ---------- CABINET DATA ----------
    function setStat(id, n){ var el = $(id); if(el) el.textContent = String(n); }

    async function bindCabinet(user, profile){
      if($("cabName")) $("cabName").value = (profile && profile.full_name) ? profile.full_name : "";
      if($("cabEmail")) $("cabEmail").textContent = user.email || "-";
      if($("cabRole")) $("cabRole").textContent = (profile && profile.role) ? profile.role : "student";
      var save = $("cabSave");
      if(save) save.addEventListener("click", function(){ onSaveProfile(user); });

      await Promise.all([
        loadCourses(user),
        loadGroups(user),
        loadTests(user),
        loadPayments(user),
        loadMyRatings(user)
      ]);
    }
    async function onSaveProfile(user){
      var nm = ($("cabName") ? $("cabName").value.trim() : "");
      setMsg("cabMsg", "Saqlanmoqda...", "info");
      var res = await sb.from("profiles").update({ full_name: nm }).eq("id", user.id);
      if(res.error){ setMsg("cabMsg", res.error.message, "error"); return; }
      setMsg("cabMsg", "Ismingiz saqlandi.", "success");
      setNav(user, { full_name: nm });
    }
    async function loadCourses(user){
      var box = $("listCourses"); if(!box) return;
      var res = await sb.from("enrollments").select("status, enrolled_at, course:courses(title, description)").eq("student_id", user.id);
      if(res.error){ box.innerHTML = '<div class="msg error">' + esc(res.error.message) + '</div>'; return; }
      var rows = res.data || [];
      setStat("statCourses", rows.length);
      if(rows.length === 0){ box.innerHTML = '<div class="muted">Hozircha hech qanday kursga yozilmagansiz. Administrator sizni guruhga qo\'shgandan so\'ng bu yerda ko\'rinadi.</div>'; return; }
      box.innerHTML = rows.map(function(r){
        var c = r.course;
        var title = (c && c.title) ? c.title : "(kurs hozircha yopiq)";
        var desc = (c && c.description) ? c.description : "";
        return '<div class="row-item"><h4>' + esc(title) + '</h4><p>' + esc(desc) + '</p></div>';
      }).join("");
    }
    async function loadGroups(user){
      var box = $("listGroups"); if(!box) return;
      var res = await sb.from("study_groups").select("name").order("created_at", { ascending: false });
      if(res.error){ box.innerHTML = '<div class="msg error">' + esc(res.error.message) + '</div>'; return; }
      var rows = res.data || [];
      setStat("statGroups", rows.length);
      if(rows.length === 0){ box.innerHTML = '<div class="muted">Hozircha birorta guruhga yozilmagansiz.</div>'; return; }
      box.innerHTML = rows.map(function(g){
        return '<div class="row-item"><h4>' + esc(g.name || "Guruh") + '</h4></div>';
      }).join("");
    }
    async function loadTests(user){
      var box = $("listTests"); if(!box) return;
      var res = await sb.from("test_results").select("test_title, score, max_score, taken_at").order("taken_at", { ascending: false }).limit(20);
      if(res.error){ box.innerHTML = '<div class="msg error">' + esc(res.error.message) + '</div>'; return; }
      var rows = res.data || [];
      setStat("statTests", rows.length);
      if(rows.length === 0){ box.innerHTML = '<div class="muted">Hozircha test natijalari yo\'q.</div>'; return; }
      box.innerHTML = rows.map(function(t){
        return '<div class="row-item"><h4>' + esc(t.test_title || "Test") + '</h4><p>Natija: ' + esc(t.score) + ' / ' + esc(t.max_score) + ' · ' + esc(fmtDate(t.taken_at)) + '</p></div>';
      }).join("");
    }
    async function loadPayments(user){
      var box = $("listPay"); if(!box) return;
      var res = await sb.from("payments").select("period_label, amount, currency, status, payment_date").order("payment_date", { ascending: false }).limit(20);
      if(res.error){ box.innerHTML = '<div class="msg error">' + esc(res.error.message) + '</div>'; return; }
      var rows = res.data || [];
      setStat("statPay", rows.length);
      if(rows.length === 0){ box.innerHTML = '<div class="muted">Hozircha to\'lovlar bo\'yicha ma\'lumot yo\'q.</div>'; return; }
      box.innerHTML = rows.map(function(p){
        var st = p.status || "pending";
        var cls = (st === "paid") ? "badge" : "badge-muted";
        return '<div class="row-item"><h4>' + esc(p.period_label || "To\'lov") + '</h4><p>' + esc(p.amount) + ' ' + esc(p.currency || "") + ' · <span class="' + cls + '">' + esc(st) + '</span> · ' + esc(fmtDate(p.payment_date)) + '</p></div>';
      }).join("");
    }

    // ---------- INIT ----------
    sb.auth.onAuthStateChange(function(event){
      if(event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED"){ render(); }
    });
    window.addEventListener("hashchange", render);
    render();
  })();
  </script>
</body>
</html>
`;

export default {
  async fetch(request, env, ctx) {
    return new Response(HTML, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-cache"
      }
    });
  }
};

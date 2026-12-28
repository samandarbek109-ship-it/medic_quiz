/* Arab tili 1-kitob — Telegram Mini App SPA */
(function () {
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) { tg.ready(); tg.expand(); if (tg.setHeaderColor) { try { tg.setHeaderColor('#2f8f83'); tg.setBackgroundColor('#faf6f0'); } catch (e) {} } }

  const $ = (id) => document.getElementById(id);
  const view = $('view');
  let USER = null;      // /api/me javobi
  let MODE = 'demo';
  let lessonsCache = [];

  function authHeaders() {
    const h = { 'Content-Type': 'application/json' };
    if (tg && tg.initData) h['Authorization'] = 'tma ' + tg.initData;
    else h['X-Demo-User'] = localStorage.getItem('demo_uid') || ('demo' + Math.floor(Math.random() * 9000 + 1000));
    if (!tg || !tg.initData) localStorage.setItem('demo_uid', h['X-Demo-User']);
    return h;
  }
  function haptic(type) { if (tg && tg.HapticFeedback) { try { tg.HapticFeedback.impactOccurred(type || 'light'); } catch (e) {} } }

  function toast(msg, ms) {
    const t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._tm); t._tm = setTimeout(() => { t.hidden = true; }, ms || 2200);
  }

  async function api(path, opts) {
    const res = await fetch(path, Object.assign({ headers: authHeaders() }, opts || {}));
    let data = null;
    try { data = await res.json(); } catch (e) {}
    return { ok: res.ok, status: res.status, data: data || {} };
  }

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  /* ---------- topbar/hero ---------- */
  function renderChrome() {
    const u = USER;
    $('profileName').textContent = u.name || 'Foydalanuvchi';
    const badge = $('profileBadge');
    if (u.subscribed) { badge.textContent = 'PREMIUM'; badge.classList.remove('locked'); }
    else { badge.textContent = 'BEPUL'; badge.classList.add('locked'); }
    $('statLessons').textContent = u.total_lessons;
    $('statQuizzes').textContent = u.total_quizzes;
    $('statFree').textContent = (u.free_lessons || []).length;
    // demo tugma
    document.querySelectorAll('.demo-only').forEach(el => { el.hidden = !u.demo; });
    // paywall malumotlari
    $('payPrice').textContent = u.price;
    $('payDays').textContent = u.sub_days;
    $('payCard').textContent = u.card.number;
    $('payHolder').textContent = u.card.holder;
    $('payBank').textContent = u.card.bank;
  }

  /* ---------- Home: darslar ro'yxati ---------- */
  function home() {
    const u = USER;
    const results = u.results || {};
    let cards = '';
    lessonsCache.forEach(l => {
      const free = (u.free_lessons || []).includes(l.n);
      const r = results[l.n];
      const doneCls = r ? ' done' : (free ? ' free' : '');
      let scoreHtml = '';
      if (r) scoreHtml = `<span class="score-pill">✓ ${r.score}/${r.total}</span>`;
      const lockHtml = free ? '' : '<span class="lesson-lock">🔒</span>';
      const m = l.title.match(/^(.*?)\s*—\s*(.*)$/);
      const arPart = m ? m[1] : '';
      const uzPart = m ? m[2] : l.title;
      cards += `
        <button class="lesson-card" data-lesson="${l.n}">
          <div class="lesson-num${doneCls}">${l.n}</div>
          <div class="lesson-info">
            <div class="lesson-name"><span class="ar" dir="rtl">${esc(arPart)}</span></div>
            <div class="lesson-name" style="font-weight:600">${esc(uzPart)} ${scoreHtml}</div>
            <div class="lesson-meta">${free ? 'Bepul dars' : 'Premium'} · 5 ta test</div>
          </div>
          ${lockHtml}
        </button>`;
    });
    const doneCount = Object.keys(results).length;
    view.innerHTML = `
      <div class="section-title">Darslar</div>
      <div class="progress-bar"><div class="progress-fill" style="width:${Math.round(doneCount / lessonsCache.length * 100)}%"></div></div>
      <div style="font-size:11.5px;color:var(--muted);margin:2px 2px 12px">${doneCount}/${lessonsCache.length} dars testi bajarilgan</div>
      <div class="lesson-grid">${cards}</div>
    `;
    view.querySelectorAll('[data-lesson]').forEach(btn =>
      btn.addEventListener('click', () => { haptic('light'); openLesson(+btn.dataset.lesson); })
    );
    $('profileBtn').onclick = profile;
    window.scrollTo(0, 0);
  }

  /* ---------- Lesson detail ---------- */
  async function openLesson(n) {
    view.innerHTML = '<div style="text-align:center;color:var(--muted);padding:40px 0">Yuklanmoqda…</div>';
    const { ok, data } = await api('/api/lesson/' + n);
    if (!ok) {
      if (data.error === 'paywall') { showPaywall(); }
      else toast('Xatolik: ' + (data.error || 'not_found'));
      home();
      return;
    }
    const l = data.lesson;
    const exHtml = l.examples.map(e => `
      <div class="example-card">
        <div class="ex-ar">${esc(e.ar)}</div>
        <div class="ex-uz">${esc(e.uz)}</div>
        <div class="ex-note">${esc(e.note)}</div>
      </div>`).join('');
    view.innerHTML = `
      <button class="back-btn" id="backBtn">← Darslar</button>
      <div class="lesson-head">
        <span class="lesson-tag">${l.n}-dars</span>
        <h1>${esc(l.title)}</h1>
      </div>
      <img class="page-img" src="${l.image}" alt="${l.n}-dars sahifasi" loading="lazy">
      <div class="img-caption">Kitobdagi ${l.n}-dars sahifasi</div>
      <div class="rule-box">
        <div class="label">📘 Qoida · ${l.n}-dars</div>
        <p>${esc(l.rule)}</p>
      </div>
      ${exHtml}
      <div class="drill-box">
        <div class="label">✏️ Birga mashq qilamiz</div>
        ${esc(l.drill)}
      </div>
      <div class="quiz-footer">
        <button class="btn btn-primary" id="startQuiz">📝 Testni boshlash (${l.n}-dars)</button>
      </div>
    `;
    $('backBtn').onclick = home;
    $('startQuiz').onclick = () => { haptic('light'); startQuiz(n); };
    window.scrollTo(0, 0);
  }

  /* ---------- Quiz ---------- */
  let quizState = null;

  async function startQuiz(n) {
    const { ok, data } = await api('/api/quiz/' + n);
    if (!ok) {
      if (data.error === 'paywall') showPaywall();
      else toast('Test yuklanmadi');
      return;
    }
    const questions = data.questions.map(q => {
      const idx = q.opts.map((_, i) => i);
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[idx[i], idx[j]] = [idx[j], idx[i]]; }
      return { q: q.q, ex: q.ex, opts: idx.map(i => q.opts[i]), correct: idx.indexOf(q.a) };
    });
    quizState = { n, questions, i: 0, correct: 0, answered: [] };
    renderQuestion();
  }

  function renderQuestion() {
    const s = quizState;
    const q = s.questions[s.i];
    const dots = s.questions.map((_, j) =>
      `<span class="dot${j < s.answered.length ? (s.answered[j] ? ' ok' : ' bad') : (j === s.i ? ' cur' : '')}"></span>`).join('');
    view.innerHTML = `
      <button class="back-btn" id="backBtn">← ${s.n}-dars</button>
      <div class="quiz-top">
        <span class="quiz-count">${s.i + 1} / ${s.questions.length}</span>
        <div class="dots">${dots}</div>
      </div>
      <div class="question-card">
        <div class="q">${esc(q.q)}</div>
        <div class="options">
          ${q.opts.map((o, i) => `<button class="option" data-i="${i}"><span>${/[؀-ۿ]/.test(o) ? `<span class="ar" dir="rtl">${esc(o)}</span>` : esc(o)}</span></button>`).join('')}
        </div>
        <div class="explain" id="explain"></div>
      </div>
      <div class="quiz-footer">
        <button class="btn btn-primary" id="nextBtn" hidden>${s.i + 1 === s.questions.length ? 'Yakunlash 🎉' : 'Keyingi →'}</button>
      </div>
    `;
    $('backBtn').onclick = () => openLesson(s.n);
    view.querySelectorAll('.option').forEach(btn =>
      btn.addEventListener('click', () => answer(+btn.dataset.i))
    );
    $('nextBtn').onclick = () => { s.i++; s.i < s.questions.length ? renderQuestion() : finishQuiz(); };
    window.scrollTo(0, 0);
  }

  async function answer(i) {
    const s = quizState;
    const q = s.questions[s.i];
    const good = i === q.correct;
    s.answered.push(good);
    if (good) { s.correct++; haptic('medium'); } else haptic('heavy');
    view.querySelectorAll('.option').forEach((btn, j) => {
      btn.disabled = true;
      if (j === q.correct) btn.classList.add('correct');
      else if (j === i) btn.classList.add('wrong');
    });
    const ex = $('explain');
    ex.innerHTML = (good ? '<b>✅ To‘g‘ri!</b> ' : '<b>❌ Xato.</b> To‘g‘ri javob: <b>' + esc(q.opts[q.correct]) + '</b><br>') + esc(q.ex);
    ex.classList.add('show');
    $('nextBtn').hidden = false;
  }

  async function finishQuiz() {
    const s = quizState;
    const { ok, data } = await api('/api/submit_result', {
      method: 'POST', body: JSON.stringify({ lesson: s.n, score: s.correct, total: s.questions.length })
    });
    if (ok) USER = data.user;
    const pct = Math.round(s.correct / s.questions.length * 100);
    const emoji = pct === 100 ? '🏆' : pct >= 80 ? '🎉' : pct >= 60 ? '💪' : '📚';
    const msg = pct === 100 ? 'Ajoyib! Hammasi to‘g‘ri!' : pct >= 80 ? 'Zo‘r natija!' : pct >= 60 ? 'Yaxshi, yana takrorlang.' : 'Darsni qayta o‘qing va qaytadan urinib ko‘ring.';
    view.innerHTML = `
      <div class="result-card">
        <div class="result-emoji">${emoji}</div>
        <div class="result-score">${s.correct} / ${s.questions.length}</div>
        <div class="result-msg">${msg}</div>
        <div class="result-actions">
          <button class="btn btn-ghost" id="againBtn">🔄 Qaytadan</button>
          <button class="btn btn-primary" id="toHomeBtn">Darslar →</button>
        </div>
      </div>`;
    $('againBtn').onclick = () => startQuiz(s.n);
    $('toHomeBtn').onclick = () => { renderChrome(); home(); };
    if (pct === 100 && tg && tg.showAlert) { try { tg.showAlert('🏆 Barcha savollar to‘g‘ri javoblandi!'); } catch (e) {} }
    window.scrollTo(0, 0);
  }

  /* ---------- Profile ---------- */
  function profile() {
    const u = USER;
    const rows = Object.keys(u.results || {}).sort((a, b) => a - b).map(n => {
      const r = u.results[n];
      const l = lessonsCache.find(x => x.n === +n);
      return `<div class="sub-line"><span>${n}-dars ${l ? '· ' + esc(l.title.split('—').pop().trim().slice(0, 24)) + '…' : ''}</span><b>${r.score}/${r.total}</b></div>`;
    }).join('') || '<div class="sub-line"><span>Hali test yechilmagan</span><b>—</b></div>';
    let subHtml;
    if (u.subscribed) {
      const d = new Date(u.sub_until * 1000);
      subHtml = `<div class="sub-line"><span>Obuna holati</span><b style="color:var(--ok)">✅ PREMIUM</b></div>
                 <div class="sub-line"><span>Tugash sanasi</span><b>${d.toLocaleDateString('uz-UZ')}</b></div>
                 <div class="sub-line"><span>Qolgan kunlar</span><b>${u.sub_days_left}</b></div>`;
    } else {
      subHtml = `<div class="sub-line"><span>Obuna holati</span><b style="color:var(--danger)">❌ Faol emas</b></div>
                 <div class="sub-line"><span>Ochiq darslar</span><b>${(u.free_lessons || []).length} / ${u.total_lessons}</b></div>`;
    }
    view.innerHTML = `
      <button class="back-btn" id="backBtn">← Darslar</button>
      <div class="section-title">Profil</div>
      <div class="profile-card">
        <h3>👤 ${esc(u.name || 'Foydalanuvchi')}</h3>
        ${subHtml}
      </div>
      <div class="profile-card">
        <h3>📊 Natijalar</h3>
        ${rows}
      </div>
      ${u.subscribed ? '' : '<div style="margin-top:14px"><button class="btn btn-brown" id="buyBtn">🎓 Premium obunani yoqish</button></div>'}
      ${u.demo ? '<p style="text-align:center;font-size:11.5px;color:var(--muted);margin-top:14px">🧪 Demo rejim — Telegram ichida ochilsa, haqiqiy obuna ishlaydi.</p>' : ''}
    `;
    $('backBtn').onclick = home;
    const buy = $('buyBtn');
    if (buy) buy.onclick = showPaywall;
    window.scrollTo(0, 0);
  }

  /* ---------- Paywall ---------- */
  function showPaywall() {
    $('paywall').hidden = false;
    haptic('light');
  }
  function hidePaywall() { $('paywall').hidden = true; }

  async function sendReceiptFlow() {
    const { ok, data } = await api('/api/payment/create', { method: 'POST' });
    if (!ok) { toast('Xatolik, qayta urinib ko‘ring'); return; }
    if (tg && tg.openTelegramLink) {
      tg.openTelegramLink('https://t.me/' + USER.bot_username + '?start=pay_' + data.payment.id);
    } else {
      toast('Telegram ichida: https://t.me/' + USER.bot_username + ' → chek rasmini yuboring', 4000);
    }
    hidePaywall();
  }

  async function demoActivate() {
    const { ok, data } = await api('/api/payment/demo_activate', { method: 'POST' });
    if (ok) {
      USER = data.user; renderChrome(); hidePaywall();
      toast('🎉 Premium obuna faollashtirildi (demo ' + USER.sub_days + ' kun)!');
      home();
    } else toast('Demo faollashtirib bo‘lmadi');
  }

  document.querySelectorAll('.copy-btn').forEach(btn =>
    btn.addEventListener('click', () => {
      const txt = $(btn.dataset.copy).textContent.trim();
      const done = () => toast('📋 Nusxalandi: ' + txt);
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, done);
      else done();
    })
  );
  $('paywallX').onclick = hidePaywall;
  $('paywall').addEventListener('click', e => { if (e.target === $('paywall')) hidePaywall(); });
  $('btnSendReceipt').onclick = sendReceiptFlow;
  $('btnDemoActivate').onclick = demoActivate;
  $('profileBtn').onclick = profile;

  /* ---------- Init ---------- */
  (async function init() {
    const { ok, data, status } = await api('/api/me');
    if (!ok && status === 401) {
      view.innerHTML = '<div class="result-card"><div class="result-emoji">🔒</div><div class="result-msg">Ilova Telegram ichida ochilishi kerak.<br>Botingizga qayting va «Ilovani ochish» tugmasini bosing.</div></div>';
      return;
    }
    if (!ok) { view.innerHTML = '<div style="text-align:center;padding:40px;color:var(--danger)">Server xatosi, sahifani yangilang.</div>'; return; }
    USER = data.user; MODE = data.mode;
    lessonsCache = (await fetch('/lessons-meta.json').then(r => r.json()).catch(() => ({ lessons: [] }))).lessons || [];
    if (!lessonsCache.length) {
      // fallback: server API orqali bepul darslar
      for (const n of (USER.free_lessons || [])) {
        const r = await api('/api/lesson/' + n);
        if (r.ok) lessonsCache.push(r.data.lesson);
      }
    }
    renderChrome();
    home();
  })();
})();

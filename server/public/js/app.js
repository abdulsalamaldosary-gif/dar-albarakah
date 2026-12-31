/* ═══════════════════════════════════════════════════════
   دار البركة — منطق التطبيق المتكامل (SPA)
   تأسيس • تعليمٌ • إتقان
   يدعم: iPhone 14 Pro (iOS Safari) + Android (Chrome/Edge) + Web
   إعداد وتطوير: عبد السلام الدوسري
   ═══════════════════════════════════════════════════════ */
(function () {
  'use strict';

  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const banner = document.getElementById('android-install-btn');
    if (banner) banner.style.display = 'inline-flex';
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    toast('تم تثبيت تطبيق دار البركة على جهازك بنجاح!');
  });

  const urlTab = new URLSearchParams(window.location.search).get('tab');
  const state = {
    user: null,
    settings: {},
    tab: ['home', 'circles', 'recite', 'plans', 'more'].includes(urlTab) ? urlTab : 'home',
    subTab: {},
    dark: (() => { try { return localStorage.getItem('dar_dark') === '1'; } catch { return false; } })(),
    selectedCircleId: '',
    selectedDate: new Date().toISOString().slice(0, 10),
    selectedStudentId: '',
    dashboard: null,
    circles: [],
    users: [],
    plans: [],
    assignments: [],
    recitations: [],
    attendance: { records: [], history: [] },
    wird: null,
    mastery: [],
    mistakes: [],
    exams: [],
    announcements: [],
    messages: [],
    certificates: [],
    repCount: 0,
    repTarget: 10,
    isAndroid: /Android/i.test(navigator.userAgent),
    isIOS: /iPhone|iPad|iPod/i.test(navigator.userAgent)
  };

  if (state.dark) document.body.classList.add('dark');

  const $app = document.getElementById('app');
  const $modal = document.getElementById('modal-root');
  const $toast = document.getElementById('toast-root');

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isStaff = () => state.user && (state.user.role === 'admin' || state.user.role === 'teacher');
  const isAdmin = () => state.user && state.user.role === 'admin';
  const todayISO = () => new Date().toISOString().slice(0, 10);
  const logoSrc = () => state.settings.custom_logo || '/assets/icon-192.png';

  function toast(msg, type = 'ok') {
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' error' : '');
    el.textContent = msg;
    $toast.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function closeModal() {
    $modal.innerHTML = '';
  }

  function openSheet(title, bodyHtml) {
    $modal.innerHTML = `
      <div class="modal-backdrop" onclick="if(event.target===this)window.__closeModal()">
        <div class="modal-sheet">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <h3>${esc(title)}</h3>
            <button class="icon-btn light" onclick="window.__closeModal()" aria-label="إغلاق">✕</button>
          </div>
          ${bodyHtml}
        </div>
      </div>
    `;
  }
  window.__closeModal = closeModal;

  function confirmAction(message, onYes) {
    openSheet('تأكيد الإجراء', `
      <p style="font-size:14px;margin:6px 0 16px;">${esc(message)}</p>
      <div class="row-2">
        <button class="btn btn-outline" onclick="window.__closeModal()">إلغاء</button>
        <button class="btn btn-danger" id="btn-confirm-yes">نعم، تأكيد</button>
      </div>
    `);
    document.getElementById('btn-confirm-yes').onclick = async () => {
      await onYes();
      closeModal();
    };
  }

  function toggleTheme() {
    state.dark = !state.dark;
    document.body.classList.toggle('dark', state.dark);
    try { localStorage.setItem('dar_dark', state.dark ? '1' : '0'); } catch {}
    render();
  }

  async function triggerAndroidInstall() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') deferredInstallPrompt = null;
    } else if (state.isIOS) {
      openSheet('تثبيت على iPhone 14 Pro', `
        <div class="item-sub" style="line-height:1.8;">
          1. افتح التطبيق في متصفح <strong>Safari</strong>.<br/>
          2. اضغط زر المشاركة (<strong>Share</strong> ⬆️) في الأسفل.<br/>
          3. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.<br/>
          4. سيظهر التطبيق بشعار <strong>دار البركة</strong> كأي تطبيق أصلي.
        </div>
      `);
    } else {
      openSheet('تثبيت على Android', `
        <div class="item-sub" style="line-height:1.8;">
          1. افتح التطبيق في متصفح <strong>Chrome</strong> أو <strong>Samsung Internet</strong>.<br/>
          2. اضغط القائمة (⋮) في أعلى الشاشة.<br/>
          3. اختر <strong>تثبيت التطبيق</strong> أو <strong>إضافة إلى الشاشة الرئيسية</strong>.<br/>
          4. يدعم التطبيق اختصارات الشاشة الرئيسية والعمل السريع!
        </div>
      `);
    }
  }

  const ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 10v10h14V10"/></svg>',
    circles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/><circle cx="17" cy="9" r="2.5"/><path d="M19 20v-1.5a3.5 3.5 0 0 0-2-3.1"/></svg>',
    recite: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    plans: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18M8 14h4M8 18h7"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>'
  };

  async function bootstrap() {
    try {
      const pub = await API.get('/api/public-info');
      state.settings = pub;
    } catch {}
    if (API.getToken()) {
      try {
        const me = await API.get('/api/auth/me');
        state.user = me.user;
        state.settings = me.settings || state.settings;
        await loadAllData();
        render();
        return;
      } catch {
        API.setToken('');
      }
    }
    renderAuth('login');
  }

  async function loadAllData() {
    const [dash, circles, plans, users, recs, ann, exams, certs, msgs, mis] = await Promise.all([
      API.get('/api/dashboard'),
      API.get('/api/circles'),
      API.get('/api/plans'),
      API.get('/api/users'),
      API.get('/api/recitations'),
      API.get('/api/announcements'),
      API.get('/api/exams'),
      API.get('/api/certificates'),
      API.get('/api/messages'),
      API.get('/api/mistakes')
    ]);
    state.dashboard = dash;
    state.settings = dash.settings || state.settings;
    state.circles = circles.circles || [];
    state.plans = plans.plans || [];
    state.assignments = plans.assignments || [];
    state.users = users.users || [];
    state.recitations = recs.recitations || [];
    state.announcements = ann.announcements || [];
    state.exams = exams.exams || [];
    state.certificates = certs.certificates || [];
    state.messages = msgs.messages || [];
    state.mistakes = mis.mistakes || [];

    if (!state.selectedCircleId && state.circles.length) {
      state.selectedCircleId = String(state.user.circle_id || state.circles[0].id);
    }
    const students = state.users.filter((u) => u.role === 'student');
    if (!state.selectedStudentId && students.length) {
      state.selectedStudentId = String(state.user.role === 'student' ? state.user.id : (state.user.child_id || students[0].id));
    }

    state.attendance = await API.get(`/api/attendance?date=${encodeURIComponent(state.selectedDate)}`);

    const mastTarget = state.user.role === 'student' ? state.user.id : (state.user.role === 'parent' ? state.user.child_id : state.selectedStudentId);
    if (mastTarget) {
      const mast = await API.get(`/api/mastery?studentId=${mastTarget}`);
      state.mastery = mast.mastery || [];
      if (state.user.role === 'student' || state.user.role === 'parent') {
        state.wird = await API.get(`/api/wird/today?studentId=${mastTarget}`);
        state.repCount = state.wird?.wird?.rep_count || 0;
      }
    }
  }

  // ───────────────────── AUTH VIEW ─────────────────────
  function renderAuth(mode = 'login') {
    $app.innerHTML = `
      <div class="auth-screen">
        <div class="auth-wrap">
          <div class="auth-brand">
            <img src="${logoSrc()}" alt="دار البركة" />
            <h1>${esc(state.settings.center_name || 'دار البركة')}</h1>
            <p>${esc(state.settings.center_motto || 'تأسيس • تعليمٌ • إتقان')}</p>
            <div class="auth-verse">﴿ خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ ﴾</div>
          </div>
          <div class="auth-card">
          <div class="seg-tabs" style="margin-bottom:14px;">
            <button class="seg-tab ${mode === 'login' ? 'active' : ''}" id="tab-login">تسجيل الدخول</button>
            <button class="seg-tab ${mode === 'register' ? 'active' : ''}" id="tab-register">حساب جديد</button>
          </div>
          ${mode === 'login' ? `
            <form id="login-form">
              <div class="field">
                <label>اسم المستخدم أو البريد</label>
                <input class="input" name="username" placeholder="مثال: admin أو teacher1 أو student1" required autocomplete="username" />
              </div>
              <div class="field">
                <label>كلمة المرور</label>
                <input class="input" name="password" type="password" placeholder="••••••" required autocomplete="current-password" />
              </div>
              <button class="btn btn-primary btn-block" type="submit">دخول إلى ${esc(state.settings.center_name || 'دار البركة')}</button>
            </form>
            <div class="divider"></div>
            <div style="font-size:12px;color:var(--text-muted);font-weight:700;text-align:center;">دخول سريع للتجربة (كلمة المرور: 123456)</div>
            <div class="demo-grid">
              <button class="demo-btn" data-u="admin">👑 المدير العام<span>عبد السلام الدوسري</span></button>
              <button class="demo-btn" data-u="teacher1">📖 معلم الحلقة<span>أ. يوسف العتيبي</span></button>
              <button class="demo-btn" data-u="student1">🌟 حساب طالب<span>محمد السالم</span></button>
              <button class="demo-btn" data-u="parent1">👨‍👦 ولي الأمر<span>أبو محمد السالم</span></button>
            </div>
            <div style="text-align:center;margin-top:12px;">
              <button class="btn btn-soft btn-sm" id="android-install-btn" style="display:${deferredInstallPrompt ? 'inline-flex' : 'none'};">
                📲 اختصار الموقع على الشاشة الرئيسية
              </button>
            </div>
          ` : `
            <form id="reg-form">
              <div class="field"><label>الاسم الكامل</label><input class="input" name="full_name" placeholder="مثال: أحمد بن سالم" required /></div>
              <div class="row-2">
                <div class="field"><label>اسم المستخدم (إنجليزي)</label><input class="input" name="username" placeholder="ahmed2026" required /></div>
                <div class="field"><label>نوع الحساب</label>
                  <select name="role">
                    <option value="student">طالب</option>
                    <option value="parent">ولي أمر</option>
                    <option value="teacher">معلم (يحتاج رمز المركز)</option>
                  </select>
                </div>
              </div>
              <div class="row-2">
                <div class="field"><label>رقم الجوال</label><input class="input" name="phone" placeholder="05xxxxxxxx" /></div>
                <div class="field"><label>كلمة المرور</label><input class="input" name="password" type="password" placeholder="6 أحرف فأكثر" required /></div>
              </div>
              <div class="field"><label>رمز دعوة المركز (للمعلمين: ${esc(state.settings.invite_code || 'BARAKA2026')})</label><input class="input" name="invite_code" placeholder="اختياري للطلاب" /></div>
              <button class="btn btn-gold btn-block" type="submit">إنشاء الحساب والدخول</button>
            </form>
          `}
          </div>
        </div>
        <div class="credit-footer" style="margin-top:auto;">
          موقع <strong>${esc(state.settings.center_name || 'دار البركة')}</strong> — يعمل مباشرة من أي متصفح (<strong>iPhone و Android والكمبيوتر</strong>)<br/>
          إعداد وتطوير: <strong>${esc(state.settings.creator_name || 'عبد السلام الدوسري')}</strong>
        </div>
      </div>
    `;
    document.getElementById('tab-login').onclick = () => renderAuth('login');
    document.getElementById('tab-register').onclick = () => renderAuth('register');

    const instBtn = document.getElementById('android-install-btn');
    if (instBtn) instBtn.onclick = triggerAndroidInstall;

    const lf = document.getElementById('login-form');
    if (lf) {
      lf.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(lf);
        await doLogin(fd.get('username'), fd.get('password'));
      };
      document.querySelectorAll('.demo-btn').forEach((btn) => {
        btn.onclick = () => doLogin(btn.dataset.u, '123456');
      });
    }
    const rf = document.getElementById('reg-form');
    if (rf) {
      rf.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(rf);
        try {
          const data = await API.post('/api/auth/register', Object.fromEntries(fd.entries()));
          API.setToken(data.token);
          state.user = data.user;
          await loadAllData();
          toast('أهلاً بك في دار البركة!');
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    }
  }

  async function doLogin(username, password) {
    try {
      const data = await API.post('/api/auth/login', { username, password });
      API.setToken(data.token);
      state.user = data.user;
      state.tab = 'home';
      await loadAllData();
      toast(`مرحباً ${state.user.full_name}`);
      render();
    } catch (err) { toast(err.message, 'error'); }
  }

  function logout() {
    API.setToken('');
    state.user = null;
    renderAuth('login');
  }

  // ───────────────────── MAIN SHELL ─────────────────────
  function render() {
    if (!state.user) return renderAuth('login');
    const roleLabel = ROLE_LABELS[state.user.role] || state.user.role;
    let content = '';
    if (state.tab === 'home') content = renderHome();
    else if (state.tab === 'circles') content = renderCircles();
    else if (state.tab === 'recite') content = renderRecite();
    else if (state.tab === 'plans') content = renderPlans();
    else if (state.tab === 'more') content = renderMore();

    $app.innerHTML = `
      <div class="app-shell">
        <aside class="desktop-sidebar">
          <div class="sidebar-brand">
            <img src="${logoSrc()}" alt="دار البركة" />
            <h2>${esc(state.settings.center_name || 'دار البركة')}</h2>
            <p>${esc(state.settings.center_motto || 'تأسيس • تعليمٌ • إتقان')}</p>
          </div>
          <nav class="sidebar-nav">
            <button class="side-btn ${state.tab === 'home' ? 'active' : ''}" data-tab="home">${ICONS.home}<span>الرئيسية</span></button>
            <button class="side-btn ${state.tab === 'circles' ? 'active' : ''}" data-tab="circles">${ICONS.circles}<span>${isStaff() ? 'الحلقات والتحضير' : 'حلقتي'}</span></button>
            <button class="side-btn ${state.tab === 'recite' ? 'active' : ''}" data-tab="recite">${ICONS.recite}<span>التسميع والأخطاء</span></button>
            <button class="side-btn ${state.tab === 'plans' ? 'active' : ''}" data-tab="plans">${ICONS.plans}<span>الخطط والحاسبة</span></button>
            <button class="side-btn ${state.tab === 'more' ? 'active' : ''}" data-tab="more">${ICONS.more}<span>الخريطة والمزيد</span></button>
          </nav>
          <div class="sidebar-footer">
            إعداد وتطوير<br/>
            <strong>${esc(state.settings.creator_name || 'عبد السلام الدوسري')}</strong>
          </div>
        </aside>
        <div class="web-body">
          <header class="top-header">
            <div class="header-row">
              <div class="brand-inline">
                <img src="${logoSrc()}" alt="دار البركة" />
                <div class="brand-text">
                  <h2>${esc(state.settings.center_name || 'دار البركة')}</h2>
                  <small>${esc(state.user.full_name)} • ${esc(roleLabel)}</small>
                </div>
              </div>
              <div class="header-actions">
                <button class="icon-btn" id="btn-theme" title="تبديل المظهر">${state.dark ? '☀️' : '🌙'}</button>
                <button class="icon-btn" id="btn-notif" title="الإعلانات">🔔</button>
              </div>
            </div>
          </header>
          <main class="main-content">
            ${content}
            <div class="credit-footer">
              موقع <strong>${esc(state.settings.center_name || 'دار البركة')}</strong> (${esc(state.settings.center_motto || 'تأسيس • تعليمٌ • إتقان')})<br/>
              إعداد وتطوير: <strong>${esc(state.settings.creator_name || 'عبد السلام الدوسري')}</strong>
            </div>
          </main>
        </div>
      </div>
      <nav class="tab-bar" role="tablist">
        <button class="tab-item ${state.tab === 'home' ? 'active' : ''}" data-tab="home">${ICONS.home}<span>الرئيسية</span></button>
        <button class="tab-item ${state.tab === 'circles' ? 'active' : ''}" data-tab="circles">${ICONS.circles}<span>${isStaff() ? 'الحلقات' : 'حلقتي'}</span></button>
        <button class="tab-item ${state.tab === 'recite' ? 'active' : ''}" data-tab="recite">${ICONS.recite}<span>التسميع</span></button>
        <button class="tab-item ${state.tab === 'plans' ? 'active' : ''}" data-tab="plans">${ICONS.plans}<span>الخطط</span></button>
        <button class="tab-item ${state.tab === 'more' ? 'active' : ''}" data-tab="more">${ICONS.more}<span>المزيد</span></button>
      </nav>
    `;

    document.getElementById('btn-theme').onclick = toggleTheme;
    document.getElementById('btn-notif').onclick = () => { state.tab = 'more'; state.subTab.more = 'ann'; render(); };
    document.querySelectorAll('.tab-item, .side-btn').forEach((b) => {
      b.onclick = () => { state.tab = b.dataset.tab; render(); window.scrollTo({ top: 0, behavior: 'instant' }); };
    });
    bindEvents();
  }

  // ───────────────────── HOME ─────────────────────
  function renderHome() {
    const s = state.dashboard?.stats || {};
    const p = state.dashboard?.personal;
    const lb = state.dashboard?.leaderboard || [];
    const anns = state.dashboard?.announcements || [];

    const personalCard = (p && p.student) ? `
      <div class="card card-hero">
        <div class="hero-greeting">${state.user.role === 'parent' ? 'متابعة الابن' : esc(state.settings.center_motto || 'تأسيس • تعليمٌ • إتقان')}</div>
        <div class="hero-name">${esc(p.student.full_name)}</div>
        <div class="hero-meta">متوسط الإتقان ${p.avg_score}% • إجمالي الصفحات المسجلة ${p.total_pages}</div>
        <div class="hero-badges">
          <span class="hero-pill">⭐ ${p.student.points} نقطة</span>
          <span class="hero-pill">🔥 ${p.student.streak} يوم التزام</span>
          <span class="hero-pill">📖 ${p.mastered_juz}/30 جزء متقن</span>
        </div>
        <div style="margin-top:12px;">
          <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px;opacity:0.9;">
            <span>تقدم المصحف الشريف</span><span>${Math.round((p.mastered_juz / 30) * 100)}%</span>
          </div>
          <div class="progress-track" style="background:rgba(255,255,255,0.2);"><div class="progress-fill" style="width:${Math.round((p.mastered_juz / 30) * 100)}%"></div></div>
        </div>
      </div>
    ` : `
      <div class="card card-hero">
        <div class="hero-greeting">${esc(state.settings.center_motto || 'تأسيس • تعليمٌ • إتقان')}</div>
        <div class="hero-name">${esc(state.user.full_name)}</div>
        <div class="hero-meta">${esc(state.settings.academic_term || 'إدارة الحلقات الحضورية والإلكترونية')}</div>
        <div class="hero-badges">
          <span class="hero-pill">🕌 ${s.circles || 0} حلقات</span>
          <span class="hero-pill">👥 ${s.students || 0} طالب</span>
          <span class="hero-pill">📋 ${s.plans || 0} خطط حفظ ومراجعة</span>
        </div>
      </div>
    `;

    let wirdWidget = '';
    if (state.wird && state.wird.plan) {
      const pl = state.wird.plan;
      const w = state.wird.wird;
      const items = [
        { k: 'new_done', label: 'الحفظ الجديد', sub: `${pl.custom_new_pages ?? pl.new_pages} صفحة`, val: w.new_done },
        { k: 'near_done', label: 'المراجعة القريبة', sub: `${pl.custom_near_pages ?? pl.near_rev_pages} صفحة`, val: w.near_done },
        { k: 'far_done', label: 'المراجعة البعيدة', sub: `${pl.custom_far_pages ?? pl.far_rev_pages} صفحة`, val: w.far_done },
        { k: 'tilawah_done', label: 'التلاوة والتحضير', sub: `${pl.tilawah_pages} صفحة • ${pl.prep_minutes} دقيقة`, val: w.tilawah_done }
      ];
      wirdWidget = `
        <div class="card">
          <div class="card-title"><span>✅ ورد اليوم (${esc(pl.plan_name)})</span><span class="badge badge-gold">${items.filter(i => i.val).length}/4</span></div>
          <div class="list-stack">
            ${items.map((it) => `
              <div class="wird-row ${it.val ? 'done' : ''}" data-wird-key="${it.k}" data-wird-val="${it.val ? 0 : 1}">
                <div class="wird-check">${it.val ? '✓' : ''}</div>
                <div class="item-main"><div class="item-title">${it.label}</div><div class="item-sub">${it.sub}</div></div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    return `
      ${personalCard}
      <div class="quick-grid">
        ${isStaff() ? `
          <button class="quick-tile" data-jump="circles:att"><div class="qt-ico">📝</div>تحضير</button>
          <button class="quick-tile" data-jump="recite:add"><div class="qt-ico">🎙️</div>رصد تسميع</button>
          <button class="quick-tile" data-jump="plans:list"><div class="qt-ico">📋</div>الخطط</button>
          <button class="quick-tile" data-jump="more:settings"><div class="qt-ico">⚙️</div>تعديل الدار</button>
        ` : `
          <button class="quick-tile" data-jump="plans:counter"><div class="qt-ico">🔄</div>التكرار</button>
          <button class="quick-tile" data-jump="more:map"><div class="qt-ico">📖</div>خريطة الحفظ</button>
          <button class="quick-tile" data-jump="more:exams"><div class="qt-ico">🧪</div>اختباراتي</button>
          <button class="quick-tile" data-jump="more:certs"><div class="qt-ico">🏅</div>شهاداتي</button>
        `}
      </div>
      ${wirdWidget}
      ${isStaff() ? `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">حضور اليوم</div><div class="kpi-value">${s.attendance_rate || 0}%</div><div class="kpi-sub">${s.present_today || 0} من ${s.att_today_total || 0}</div></div>
          <div class="kpi-card"><div class="kpi-label">تسميع اليوم</div><div class="kpi-value">${s.recitations_today || 0}</div><div class="kpi-sub">${s.pages_today || 0} صفحة مسموعة</div></div>
          <div class="kpi-card"><div class="kpi-label">الطلاب النشطون</div><div class="kpi-value">${s.students || 0}</div><div class="kpi-sub">${s.teachers || 0} معلمون</div></div>
          <div class="kpi-card"><div class="kpi-label">الخطط المعتمدة</div><div class="kpi-value">${s.plans || 0}</div><div class="kpi-sub">حفظ ومراجعة</div></div>
        </div>
      ` : ''}
      <div class="card">
        <div class="card-title"><span>🏆 لوحة الشرف والأعلى التزاماً</span><span class="badge badge-emerald">أفضل الطلاب</span></div>
        <div class="list-stack">
          ${lb.slice(0, 5).map((u, i) => `
            <div class="list-item">
              <div class="avatar ${i < 3 ? 'gold' : ''}">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</div>
              <div class="item-main">
                <div class="item-title">${esc(u.full_name)}</div>
                <div class="item-sub">${esc(u.circle_name || 'غير محدد')} • 🔥 ${u.streak} يوم</div>
              </div>
              <span class="badge badge-gold">${u.points} نقطة</span>
            </div>
          `).join('') || '<div class="empty-state">لا توجد بيانات بعد</div>'}
        </div>
      </div>
      <div class="card">
        <div class="card-title"><span>📢 أحدث التعميمات</span><button class="btn btn-soft btn-sm" data-jump="more:ann">إدارة</button></div>
        <div class="list-stack">
          ${anns.map((a) => `
            <div class="list-item col">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong style="font-size:13px;">${esc(a.title)}</strong>
                ${a.priority === 'important' ? '<span class="badge badge-danger">هام</span>' : '<span class="badge badge-emerald">إعلان</span>'}
              </div>
              <div class="item-sub">${esc(a.body)}</div>
              <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">بقلم: ${esc(a.author_name)}</div>
            </div>
          `).join('') || '<div class="empty-state">لا توجد تعميمات حالياً</div>'}
        </div>
      </div>
    `;
  }

  // ───────────────────── CIRCLES, ATTENDANCE & USERS ─────────────────────
  function renderCircles() {
    const sub = state.subTab.circles || (isStaff() ? 'att' : 'list');
    const students = state.users.filter((u) => u.role === 'student');
    const allUsers = state.users;
    const circleStudents = students.filter((s) => !state.selectedCircleId || String(s.circle_id) === String(state.selectedCircleId));
    const attMap = {};
    const attNoteMap = {};
    (state.attendance.records || []).forEach((r) => { attMap[r.student_id] = r.status; attNoteMap[r.student_id] = r.note || ''; });

    let body = '';
    if (sub === 'att' && isStaff()) {
      body = `
        <div class="card">
          <div class="row-2">
            <div class="field"><label>الحلقة</label>
              <select id="att-circle">
                ${state.circles.map((c) => `<option value="${c.id}" ${String(c.id) === String(state.selectedCircleId) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>التاريخ</label><input id="att-date" type="date" class="input" value="${esc(state.selectedDate)}" /></div>
          </div>
          <div class="row-2">
            <button class="btn btn-soft btn-sm" id="btn-all-present">✓ تحضير الجميع حاضر</button>
            <button class="btn btn-primary btn-sm" id="btn-save-att">حفظ التحضير</button>
          </div>
        </div>
        <div class="list-stack" id="att-list">
          ${circleStudents.map((st) => {
            const cur = attMap[st.id] || 'present';
            return `
              <div class="list-item col" data-att-student="${st.id}" data-att-circle="${st.circle_id || ''}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <div>
                    <div class="item-title">${esc(st.full_name)}</div>
                    <div class="item-sub">${esc(st.plan_name || 'بدون خطة')} • ⭐ ${st.points}</div>
                  </div>
                  <button class="btn btn-soft btn-xs" data-wa="${st.id}">واتساب</button>
                </div>
                <div class="att-group">
                  ${['present', 'late', 'absent', 'excused'].map((k) => `<button type="button" class="att-btn ${k} ${cur === k ? 'active' : ''}" data-status="${k}">${ATT_LABELS[k]}</button>`).join('')}
                </div>
                <input class="input" style="margin-top:6px;padding:7px 10px;font-size:12px;" data-att-note value="${esc(attNoteMap[st.id] || '')}" placeholder="ملاحظة اختيارية (مثال: عذر طبي، تأخر 10 دقائق)..." />
              </div>
            `;
          }).join('') || '<div class="empty-state">لا يوجد طلاب في هذه الحلقة</div>'}
        </div>
      `;
    } else if (sub === 'students' && isStaff()) {
      const listToShow = isAdmin() ? allUsers : students;
      body = `
        <div style="display:flex;gap:8px;align-items:center;">
          <input id="student-search" class="input" placeholder="ابحث بالاسم أو الدور..." />
          <button class="btn btn-primary btn-sm" id="btn-add-user" style="white-space:nowrap;">+ إضافة</button>
        </div>
        <div class="list-stack" id="students-list">
          ${listToShow.map((st) => `
            <div class="list-item col" data-search="${esc(st.full_name + ' ' + (ROLE_LABELS[st.role] || ''))}">
              <div style="display:flex;align-items:center;gap:10px;width:100%;">
                <div class="avatar ${st.role !== 'student' ? 'gold' : ''}">${esc(st.full_name.slice(0, 1))}</div>
                <div class="item-main">
                  <div class="item-title">${esc(st.full_name)} <span class="badge badge-emerald">${esc(ROLE_LABELS[st.role] || st.role)}</span></div>
                  <div class="item-sub">${esc(st.circle_name || 'بدون حلقة')}${st.plan_name ? ' • ' + esc(st.plan_name) : ''}</div>
                  ${st.role === 'student' ? `<div style="display:flex;gap:5px;margin-top:4px;flex-wrap:wrap;"><span class="badge badge-gold">⭐ ${st.points}</span><span class="badge badge-info">🔥 ${st.streak} يوم</span><span class="badge badge-emerald">${esc(st.sponsorship || 'وقفي')}</span></div>` : ''}
                </div>
              </div>
              <div class="action-row">
                <button class="btn btn-soft btn-xs" data-edit-user="${st.id}">✏️ تعديل</button>
                ${st.role === 'student' ? `<button class="btn btn-soft btn-xs" data-wa="${st.id}">📲 واتساب</button>` : ''}
                ${isAdmin() && st.id !== state.user.id ? `<button class="btn btn-danger btn-xs" data-del-user="${st.id}">🗑️ حذف</button>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else {
      body = `
        ${isAdmin() ? `<button class="btn btn-primary btn-block" id="btn-add-circle">+ إنشاء حلقة قرآنية جديدة</button>` : ''}
        <div class="list-stack">
          ${state.circles.map((c) => `
            <div class="list-item col">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <div class="item-title">🕌 ${esc(c.name)}</div>
                <span class="badge badge-emerald">${esc(c.period)}</span>
              </div>
              <div class="item-sub">المعلم: <strong>${esc(c.teacher_name || 'غير معين')}</strong> • المستوى: ${esc(c.level)}</div>
              <div class="item-sub">🕒 ${esc(c.schedule_time)} • ${esc(c.days)}</div>
              <div class="item-sub">📍 ${esc(c.location)} • الطلاب: ${c.student_count}/${c.capacity}</div>
              <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
                <span class="badge badge-gold">الخطة: ${esc(c.default_plan_name || 'مرنة')}</span>
                ${c.online_link ? `<a href="${esc(c.online_link)}" target="_blank" class="badge badge-info" style="text-decoration:none;">رابط عن بُعد ↗</a>` : ''}
              </div>
              ${isAdmin() ? `
                <div class="action-row">
                  <button class="btn btn-soft btn-xs" data-edit-circle="${c.id}">✏️ تعديل الحلقة</button>
                  <button class="btn btn-danger btn-xs" data-del-circle="${c.id}">🗑️ حذف</button>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
      `;
    }

    return `
      <div class="seg-tabs">
        ${isStaff() ? `<button class="seg-tab ${sub === 'att' ? 'active' : ''}" data-sub="circles:att">التحضير اليومي</button>` : ''}
        <button class="seg-tab ${sub === 'list' ? 'active' : ''}" data-sub="circles:list">الحلقات والجدول</button>
        ${isStaff() ? `<button class="seg-tab ${sub === 'students' ? 'active' : ''}" data-sub="circles:students">${isAdmin() ? 'المستخدمون' : 'الطلاب'} (${isAdmin() ? allUsers.length : students.length})</button>` : ''}
      </div>
      ${body}
    `;
  }

  // ───────────────────── RECITATIONS & MISTAKES ─────────────────────
  function renderRecite() {
    const sub = state.subTab.recite || (isStaff() ? 'add' : 'log');
    const students = state.users.filter((u) => u.role === 'student');

    let body = '';
    if (sub === 'add' && isStaff()) {
      body = `
        <form id="rec-form" class="card">
          <div class="card-title"><span>🎙️ رصد تسميع وتقييم جديد</span><span class="badge badge-emerald" id="live-score-badge">100% ممتاز</span></div>
          <div class="row-2">
            <div class="field"><label>الطالب</label>
              <select name="student_id" required>${students.map((st) => `<option value="${st.id}" ${String(st.id) === String(state.selectedStudentId) ? 'selected' : ''}>${esc(st.full_name)}</option>`).join('')}</select>
            </div>
            <div class="field"><label>نوع التسميع</label>
              <select name="rec_type"><option value="new">حفظ جديد</option><option value="near">مراجعة قريبة</option><option value="far">مراجعة بعيدة</option><option value="tajweed">تلاوة وتجويد</option></select>
            </div>
          </div>
          <div class="row-2">
            <div class="field"><label>السورة</label><select name="surah_num">${QURAN_SURAHS.map((s) => `<option value="${s.num}" ${s.num === 67 ? 'selected' : ''}>${s.num}. ${s.name} (${s.ayahs} آية)</option>`).join('')}</select></div>
            <div class="field"><label>عدد الصفحات</label><input class="input" name="pages" type="number" step="0.25" min="0.25" max="40" value="0.5" /></div>
          </div>
          <div class="row-3">
            <div class="field"><label>من آية</label><input class="input" name="from_ayah" type="number" min="1" value="1" /></div>
            <div class="field"><label>إلى آية</label><input class="input" name="to_ayah" type="number" min="1" value="10" /></div>
            <div class="field"><label>التاريخ</label><input class="input" name="rec_date" type="date" value="${todayISO()}" /></div>
          </div>
          <div class="field">
            <label>عداد الأخطاء والتنبيهات (يحسب الدرجة تلقائياً)</label>
            <div class="row-2">
              <div class="counter-box"><div class="c-label">نسيان / فتح (-5)</div><div class="c-ctrl"><button type="button" data-cnt="err_forget" data-d="-1">−</button><strong id="v_err_forget">0</strong><button type="button" data-cnt="err_forget" data-d="1">+</button></div></div>
              <div class="counter-box"><div class="c-label">تردد (-2)</div><div class="c-ctrl"><button type="button" data-cnt="err_hesitate" data-d="-1">−</button><strong id="v_err_hesitate">0</strong><button type="button" data-cnt="err_hesitate" data-d="1">+</button></div></div>
              <div class="counter-box"><div class="c-label">لحن جلي (-6)</div><div class="c-ctrl"><button type="button" data-cnt="err_major" data-d="-1">−</button><strong id="v_err_major">0</strong><button type="button" data-cnt="err_major" data-d="1">+</button></div></div>
              <div class="counter-box"><div class="c-label">تجويد (-3)</div><div class="c-ctrl"><button type="button" data-cnt="err_tajweed" data-d="-1">−</button><strong id="v_err_tajweed">0</strong><button type="button" data-cnt="err_tajweed" data-d="1">+</button></div></div>
            </div>
          </div>
          <div class="field">
            <label>عبارات تشجيعية سريعة</label>
            <div class="chip-row">${PRAISE_CHIPS.map((c) => `<button type="button" class="chip" data-praise="${esc(c)}">${esc(c)}</button>`).join('')}</div>
            <textarea name="note" id="rec-note" rows="2" placeholder="ملاحظة المعلم للطالب وولي الأمر..."></textarea>
          </div>
          <button class="btn btn-primary btn-block" type="submit">اعتماد التسميع وإضافة النقاط</button>
        </form>
      `;
    } else if (sub === 'mistakes') {
      body = `
        ${isStaff() ? `<button class="btn btn-primary btn-block" id="btn-add-mistake">+ تسجيل ملاحظة أو موضع مراجعة</button>` : ''}
        <div class="list-stack">
          ${state.mistakes.map((m) => `
            <div class="list-item col">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <div class="item-title">سورة ${esc(m.surah_name)} <span class="badge ${m.resolved ? 'badge-success' : 'badge-warning'}">${esc(m.mistake_type)}</span></div>
                ${m.resolved ? '<span class="badge badge-success">تم التثبيت ✓</span>' : ''}
              </div>
              <div class="item-sub">${esc(m.student_name)} • ${esc(m.ayah_ref)} • ${esc(m.note)}</div>
              <div class="action-row">
                <button class="btn btn-soft btn-xs" data-resolve="${m.id}">${m.resolved ? '↩ إعادة للمراجعة' : '✓ تم التثبيت'}</button>
                ${isStaff() ? `<button class="btn btn-soft btn-xs" data-edit-mistake="${m.id}">✏️ تعديل</button>` : ''}
                ${isStaff() ? `<button class="btn btn-danger btn-xs" data-del-mistake="${m.id}">🗑️ حذف</button>` : ''}
              </div>
            </div>
          `).join('') || '<div class="empty-state">لا توجد ملاحظات أو أخطاء مسجلة ✨</div>'}
        </div>
      `;
    } else {
      body = `
        <div class="list-stack">
          ${state.recitations.map((r) => {
            const meta = REC_TYPES[r.rec_type] || REC_TYPES.new;
            const gBadge = r.score >= 90 ? 'badge-success' : r.score >= 80 ? 'badge-gold' : 'badge-warning';
            return `
              <div class="list-item col">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <div class="item-title">${esc(r.student_name)} — سورة ${esc(r.surah_name)}</div>
                  <span class="badge ${gBadge}">${r.score}% ${esc(r.grade)}</span>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">
                  <span class="badge ${meta.badge}">${meta.label}</span>
                  <span class="badge badge-emerald">الآيات ${r.from_ayah}-${r.to_ayah}</span>
                  <span class="badge badge-info">${r.pages} ص</span>
                </div>
                <div class="item-sub" style="margin-top:4px;">📅 ${esc(r.rec_date)} • نسيان: ${r.err_forget} • تردد: ${r.err_hesitate} • تجويد: ${r.err_tajweed}</div>
                ${r.note ? `<div style="font-size:12px;margin-top:4px;">💬 ${esc(r.note)}</div>` : ''}
                ${isStaff() ? `
                  <div class="action-row">
                    <button class="btn btn-soft btn-xs" data-edit-rec="${r.id}">✏️ تعديل التسميع</button>
                    <button class="btn btn-danger btn-xs" data-del-rec="${r.id}">🗑️ حذف</button>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('') || '<div class="empty-state">لا توجد سجلات تسميع بعد</div>'}
        </div>
      `;
    }

    return `
      <div class="seg-tabs">
        ${isStaff() ? `<button class="seg-tab ${sub === 'add' ? 'active' : ''}" data-sub="recite:add">رصد تسميع</button>` : ''}
        <button class="seg-tab ${sub === 'log' ? 'active' : ''}" data-sub="recite:log">سجل التسميع</button>
        <button class="seg-tab ${sub === 'mistakes' ? 'active' : ''}" data-sub="recite:mistakes">بنك الأخطاء (${state.mistakes.filter(m => !m.resolved).length})</button>
      </div>
      ${body}
    `;
  }

  // ───────────────────── PLANS & TOOLS ─────────────────────
  function renderPlans() {
    const sub = state.subTab.plans || 'list';
    let body = '';
    if (sub === 'calc') {
      body = `
        <div class="card">
          <div class="card-title"><span>🧮 حاسبة خطة الختم الذكية</span><span class="badge badge-gold">تخطيط</span></div>
          <div class="field"><label>عدد الصفحات المطلوب حفظها (المصحف كاملاً 604 ص)</label><input id="calc-total" class="input" type="number" value="604" min="1" max="604" /></div>
          <div class="row-2">
            <div class="field"><label>الحفظ اليومي (صفحة)</label><input id="calc-daily" class="input" type="number" step="0.25" value="1" min="0.25" max="20" /></div>
            <div class="field"><label>أيام الدراسة بالأسبوع</label><input id="calc-days" class="input" type="number" value="5" min="1" max="7" /></div>
          </div>
          <div class="card" style="background:var(--emerald-soft);border-color:var(--emerald);text-align:center;">
            <div style="font-size:12px;color:var(--text-muted);">المدة المتوقعة للختم</div>
            <div style="font-size:22px;font-weight:800;color:var(--emerald);" id="calc-out-days">—</div>
            <div style="font-size:12px;margin-top:4px;" id="calc-out-date">—</div>
          </div>
        </div>
      `;
    } else if (sub === 'counter') {
      const pct = Math.min(100, Math.round((state.repCount / state.repTarget) * 100));
      body = `
        <div class="card" style="text-align:center;">
          <div class="card-title" style="justify-content:center;"><span>🔄 عداد التكرار والتثبيت (سبحة الحفظ)</span></div>
          <div class="seg-tabs" style="margin-bottom:10px;">
            ${[5, 7, 10, 20, 40].map((t) => `<button class="seg-tab ${state.repTarget === t ? 'active' : ''}" data-rep-target="${t}">${t} مرة</button>`).join('')}
          </div>
          <div class="rep-circle" id="btn-rep-tap">
            <div class="num">${state.repCount}</div>
            <div class="lbl">من ${state.repTarget} • اضغط</div>
          </div>
          <div class="progress-track" style="margin:10px 0;"><div class="progress-fill" style="width:${pct}%"></div></div>
          <div class="row-2">
            <button class="btn btn-soft btn-sm" id="btn-rep-reset">إعادة تصفير</button>
            <button class="btn btn-primary btn-sm" id="btn-rep-save">حفظ التقدم اليومي</button>
          </div>
        </div>
      `;
    } else {
      body = `
        ${isStaff() ? `
          <div class="row-2">
            <button class="btn btn-primary btn-sm" id="btn-new-plan">+ خطة مخصصة جديدة</button>
            <button class="btn btn-gold btn-sm" id="btn-assign-plan">تعيين خطة لطالب / حلقة</button>
          </div>
        ` : ''}
        <div class="list-stack">
          ${state.plans.map((pl) => `
            <div class="list-item col">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <div class="item-title">📋 ${esc(pl.name)}</div>
                <span class="badge ${pl.is_builtin ? 'badge-emerald' : 'badge-gold'}">${esc(pl.category)}</span>
              </div>
              <div class="item-sub">${esc(pl.description)}</div>
              <div class="row-3" style="margin-top:8px;text-align:center;">
                <div style="background:var(--surface-2);padding:6px;border-radius:10px;"><div style="font-size:10px;color:var(--text-muted);">حفظ جديد</div><strong style="font-size:13px;">${pl.new_pages} ص</strong></div>
                <div style="background:var(--surface-2);padding:6px;border-radius:10px;"><div style="font-size:10px;color:var(--text-muted);">مراجعة قريبة</div><strong style="font-size:13px;">${pl.near_rev_pages} ص</strong></div>
                <div style="background:var(--surface-2);padding:6px;border-radius:10px;"><div style="font-size:10px;color:var(--text-muted);">مراجعة بعيدة</div><strong style="font-size:13px;">${pl.far_rev_pages} ص</strong></div>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:11px;color:var(--text-muted);">
                <span>📅 ${pl.days_per_week} أيام/أسبوع • تحضير ${pl.prep_minutes} د • تلاوة ${pl.tilawah_pages} ص</span>
                <span class="badge badge-info">${pl.assigned_count || 0} طالب</span>
              </div>
              ${isStaff() ? `
                <div class="action-row">
                  <button class="btn btn-soft btn-xs" data-edit-plan="${pl.id}">✏️ تعديل الخطة</button>
                  ${isAdmin() ? `<button class="btn btn-danger btn-xs" data-del-plan="${pl.id}">🗑️ حذف</button>` : ''}
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
        ${state.assignments.length && isStaff() ? `
          <div class="card">
            <div class="card-title"><span>👥 خطط الطلاب الحالية</span></div>
            <div class="list-stack">
              ${state.assignments.map((a) => `
                <div class="list-item">
                  <div class="item-main">
                    <div class="item-title">${esc(a.student_name)}</div>
                    <div class="item-sub">${esc(a.plan_name)} • جزء ${a.current_juz}${a.custom_new_pages ? ` • مخصص: ${a.custom_new_pages}ص` : ''}</div>
                  </div>
                  <button class="btn btn-soft btn-xs" data-edit-assign="${a.student_id}">تخصيص</button>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      `;
    }

    return `
      <div class="seg-tabs">
        <button class="seg-tab ${sub === 'list' ? 'active' : ''}" data-sub="plans:list">الخطط (${state.plans.length})</button>
        <button class="seg-tab ${sub === 'calc' ? 'active' : ''}" data-sub="plans:calc">حاسبة الختم</button>
        <button class="seg-tab ${sub === 'counter' ? 'active' : ''}" data-sub="plans:counter">عداد التكرار</button>
      </div>
      ${body}
    `;
  }

  // ───────────────────── MORE ─────────────────────
  function renderMore() {
    const sub = state.subTab.more || 'map';
    const students = state.users.filter((u) => u.role === 'student');
    const mastMap = {};
    state.mastery.forEach((m) => { mastMap[m.juz_num] = m; });

    let body = '';
    if (sub === 'map') {
      const statusText = { mastered: 'متقن', in_progress: 'قيد الحفظ', needs_review: 'مراجعة', none: 'لم يبدأ' };
      body = `
        <div class="card">
          <div class="card-title"><span>🗺️ خريطة إتقان الأجزاء الثلاثين</span><span class="badge badge-success">${state.mastery.filter(m => m.status === 'mastered').length}/30 متقن</span></div>
          ${isStaff() ? `
            <div class="field"><label>عرض وتعديل خريطة الطالب</label>
              <select id="map-student">${students.map((st) => `<option value="${st.id}" ${String(st.id) === String(state.selectedStudentId) ? 'selected' : ''}>${esc(st.full_name)}</option>`).join('')}</select>
            </div>
          ` : ''}
          <div class="juz-grid">
            ${Array.from({ length: 30 }, (_, i) => i + 1).map((j) => {
              const m = mastMap[j];
              const st = m ? m.status : 'none';
              return `<div class="juz-cell ${st}" data-juz="${j}"><strong>${j}</strong><span>${statusText[st]}</span></div>`;
            }).join('')}
          </div>
          <div style="font-size:11px;color:var(--text-muted);text-align:center;margin-top:8px;">
            ${isStaff() ? 'اضغط على أي جزء لتعديل حالته ودرجته وملاحظة المعلم' : 'خريطة توضح حالة إتقانك لكل جزء من المصحف الشريف'}
          </div>
        </div>
        <div class="card">
          <div class="card-title"><span>🏅 الأوسمة التحفيزية</span></div>
          <div class="kpi-grid">${BADGES.map((b) => `<div class="kpi-card" style="text-align:center;"><div style="font-size:24px;">${b.icon}</div><div style="font-size:12px;font-weight:800;margin-top:2px;">${b.title}</div><div class="kpi-sub">${b.desc}</div></div>`).join('')}</div>
        </div>
      `;
    } else if (sub === 'exams') {
      body = `
        ${isStaff() ? `<button class="btn btn-primary btn-block" id="btn-add-exam">+ جدولة أو رصد اختبار</button>` : ''}
        <div class="list-stack">
          ${state.exams.map((ex) => {
            const bClass = ex.status === 'passed' ? 'badge-success' : ex.status === 'retake' ? 'badge-danger' : 'badge-info';
            const sLabel = ex.status === 'passed' ? 'ناجح' : ex.status === 'retake' ? 'إعادة' : 'مجدول';
            return `
              <div class="list-item col">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <div class="item-title">${esc(ex.title)}</div>
                  <span class="badge ${bClass}">${sLabel}${ex.score !== null ? ` (${ex.score}%)` : ''}</span>
                </div>
                <div class="item-sub">${esc(ex.student_name)} • النطاق: ${esc(ex.scope)}</div>
                <div class="item-sub">📅 ${esc(ex.exam_date)} • الممتحن: ${esc(ex.examiner)}</div>
                ${ex.notes ? `<div style="font-size:12px;margin-top:4px;">${esc(ex.notes)}</div>` : ''}
                ${isStaff() ? `
                  <div class="action-row">
                    <button class="btn btn-soft btn-xs" data-edit-exam="${ex.id}">✏️ تعديل / رصد درجة</button>
                    <button class="btn btn-danger btn-xs" data-del-exam="${ex.id}">🗑️ حذف</button>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('') || '<div class="empty-state">لا توجد اختبارات مسجلة</div>'}
        </div>
      `;
    } else if (sub === 'certs') {
      body = `
        ${isStaff() ? `<button class="btn btn-gold btn-block" id="btn-add-cert">+ إصدار شهادة تقدير جديدة</button>` : ''}
        <div class="list-stack">
          ${state.certificates.map((c) => `
            <div class="cert-frame">
              <img src="${logoSrc()}" alt="دار البركة" style="width:52px;height:52px;object-fit:contain;margin-bottom:4px;border-radius:10px;background:#fff;padding:3px;" />
              <div style="font-size:12px;color:#8A6F32;font-weight:700;">${esc(state.settings.center_name || 'دار البركة')} — ${esc(state.settings.center_motto || 'تأسيس • تعليمٌ • إتقان')}</div>
              <h3>${esc(c.title)}</h3>
              <div style="font-size:12px;">تشهد إدارة الدار بأن الطالب المتميز</div>
              <div class="cert-student">${esc(c.student_name)}</div>
              <div style="font-size:13px;font-weight:600;">${esc(c.achievement)}</div>
              <div class="cert-meta">التاريخ: ${esc(c.issue_date)} • رقم: ${esc(c.serial)}<br/>اعتماد: <strong>${esc(c.issued_by)}</strong></div>
              <div class="action-row no-print" style="justify-content:center;">
                <button class="btn btn-soft btn-xs" onclick="window.print()">🖨️ طباعة / PDF</button>
                ${isStaff() ? `<button class="btn btn-soft btn-xs" data-edit-cert="${c.id}">✏️ تعديل</button>` : ''}
                ${isStaff() ? `<button class="btn btn-danger btn-xs" data-del-cert="${c.id}">🗑️ حذف</button>` : ''}
              </div>
            </div>
          `).join('') || '<div class="empty-state">لا توجد شهادات مصدرة بعد</div>'}
        </div>
      `;
    } else if (sub === 'ann') {
      body = `
        ${isStaff() ? `<button class="btn btn-primary btn-block" id="btn-add-ann">+ نشر تعميم جديد</button>` : ''}
        <div class="list-stack">
          ${state.announcements.map((a) => `
            <div class="list-item col">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${esc(a.title)}</strong>
                <span class="badge ${a.priority === 'important' ? 'badge-danger' : 'badge-emerald'}">${a.priority === 'important' ? 'هام' : 'عام'}</span>
              </div>
              <div class="item-sub">${esc(a.body)}</div>
              <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">${esc(a.author_name)} • ${esc((a.created_at || '').slice(0, 10))}</div>
              ${isStaff() ? `
                <div class="action-row">
                  <button class="btn btn-soft btn-xs" data-edit-ann="${a.id}">✏️ تعديل</button>
                  <button class="btn btn-danger btn-xs" data-del-ann="${a.id}">🗑️ حذف</button>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
        <div class="card">
          <div class="card-title"><span>💬 الرسائل المباشرة</span><button class="btn btn-soft btn-sm" id="btn-send-msg">رسالة جديدة</button></div>
          <div class="list-stack">
            ${state.messages.map((m) => `
              <div class="list-item col" style="background:var(--surface-2);">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <div style="font-size:12px;font-weight:800;">${esc(m.from_name)} ← ${esc(m.to_name)}</div>
                  ${(isAdmin() || m.from_user_id === state.user.id) ? `<button class="btn btn-danger btn-xs" data-del-msg="${m.id}">حذف</button>` : ''}
                </div>
                <div style="font-size:13px;margin-top:2px;">${esc(m.body)}</div>
              </div>
            `).join('') || '<div class="empty-state">لا توجد رسائل بعد</div>'}
          </div>
        </div>
      `;
    } else if (sub === 'settings') {
      body = `
        <div class="card">
          <div class="card-title"><span>📲 تثبيت التطبيق على Android و iPhone</span></div>
          <div class="item-sub" style="line-height:1.75;margin-bottom:8px;">
            <strong>🤖 هواتف Android (أغلب الطلاب):</strong><br/>
            افتح الرابط عبر متصفح <strong>Chrome</strong> ← اضغط القائمة (⋮) ← <strong>تثبيت التطبيق / إضافة للشاشة الرئيسية</strong> (يدعم الاختصارات والعمل الكامل كالتطبيقات!).<br/><br/>
            <strong>🍎 iPhone 14 Pro (iOS):</strong><br/>
            افتح الرابط عبر <strong>Safari</strong> ← اضغط المشاركة (⬆️) ← <strong>إضافة إلى الشاشة الرئيسية</strong>.
          </div>
          <button class="btn btn-gold btn-block btn-sm" id="btn-install-app">📲 تثبيت التطبيق على هذا الجهاز</button>
        </div>
        ${isAdmin() ? `
          <form id="settings-form" class="card">
            <div class="card-title"><span>🏛️ تعديل هوية وشعار دار البركة</span></div>
            <div class="field"><label>اسم المركز</label><input class="input" name="center_name" value="${esc(state.settings.center_name || 'دار البركة')}" /></div>
            <div class="field"><label>الشعار اللفظي (Motto)</label><input class="input" name="center_motto" value="${esc(state.settings.center_motto || 'تأسيس • تعليمٌ • إتقان')}" /></div>
            <div class="field"><label>الوصف الفرعي</label><input class="input" name="center_subtitle" value="${esc(state.settings.center_subtitle || '')}" /></div>
            <div class="field"><label>اسم المنشئ / المشرف العام</label><input class="input" name="creator_name" value="${esc(state.settings.creator_name || 'عبد السلام الدوسري')}" /></div>
            <div class="row-2">
              <div class="field"><label>رمز دعوة المعلمين</label><input class="input" name="invite_code" value="${esc(state.settings.invite_code || 'BARAKA2026')}" /></div>
              <div class="field"><label>الفصل الدراسي</label><input class="input" name="academic_term" value="${esc(state.settings.academic_term || '')}" /></div>
            </div>
            <div class="row-2">
              <div class="field"><label>المدينة / الفرع</label><input class="input" name="city" value="${esc(state.settings.city || '')}" /></div>
              <div class="field"><label>هاتف التواصل</label><input class="input" name="contact_phone" value="${esc(state.settings.contact_phone || '')}" /></div>
            </div>
            <div class="field">
              <label>تغيير صورة شعار التطبيق (اختياري)</label>
              <input class="input" type="file" id="logo-upload" accept="image/*" />
            </div>
            <button class="btn btn-primary btn-block" type="submit">حفظ جميع الإعدادات</button>
          </form>
        ` : ''}
        <div class="card">
          <div class="card-title"><span>⚙️ الحساب والتصدير والنسخ الاحتياطي</span></div>
          <div class="list-stack">
            <button class="btn btn-soft btn-block" id="btn-toggle-dark-2">${state.dark ? '☀️ التبديل للوضع النهاري' : '🌙 التبديل للوضع الليلي'}</button>
            ${isStaff() ? `<button class="btn btn-soft btn-block" id="btn-export-csv">📊 تصدير سجل التسميع (Excel/CSV)</button>` : ''}
            ${isAdmin() ? `<button class="btn btn-soft btn-block" id="btn-backup-json">💾 تحميل نسخة احتياطية (JSON)</button>` : ''}
            <button class="btn btn-outline btn-block" id="btn-change-pw">🔐 تغيير كلمة المرور</button>
            <button class="btn btn-danger btn-block" id="btn-logout">تسجيل الخروج</button>
          </div>
        </div>
        <div class="card" style="text-align:center;">
          <img src="${logoSrc()}" alt="دار البركة" style="width:76px;height:76px;object-fit:contain;background:#fff;padding:4px;border-radius:18px;border:1.5px solid var(--gold);margin-bottom:8px;" />
          <div style="font-size:18px;font-weight:800;color:var(--emerald);">${esc(state.settings.center_name || 'دار البركة')}</div>
          <div class="item-sub">${esc(state.settings.center_motto || 'تأسيس • تعليمٌ • إتقان')}</div>
          <div style="margin-top:8px;font-size:13px;font-weight:800;color:var(--gold);">إعداد وتطوير: ${esc(state.settings.creator_name || 'عبد السلام الدوسري')}</div>
        </div>
      `;
    }

    return `
      <div class="seg-tabs">
        <button class="seg-tab ${sub === 'map' ? 'active' : ''}" data-sub="more:map">خريطة الإتقان</button>
        <button class="seg-tab ${sub === 'exams' ? 'active' : ''}" data-sub="more:exams">الاختبارات</button>
        <button class="seg-tab ${sub === 'certs' ? 'active' : ''}" data-sub="more:certs">الشهادات</button>
        <button class="seg-tab ${sub === 'ann' ? 'active' : ''}" data-sub="more:ann">التواصل</button>
        <button class="seg-tab ${sub === 'settings' ? 'active' : ''}" data-sub="more:settings">الإعدادات</button>
      </div>
      ${body}
    `;
  }

  // ───────────────────── EVENTS & EDIT MODALS ─────────────────────
  function bindEvents() {
    document.querySelectorAll('[data-jump]').forEach((el) => {
      el.onclick = () => { const [t, s] = el.dataset.jump.split(':'); state.tab = t; if (s) state.subTab[t] = s; render(); };
    });
    document.querySelectorAll('[data-sub]').forEach((el) => {
      el.onclick = () => { const [t, s] = el.dataset.sub.split(':'); state.subTab[t] = s; render(); };
    });
    document.querySelectorAll('[data-wird-key]').forEach((el) => {
      el.onclick = async () => {
        try {
          const res = await API.post('/api/wird/toggle', { [el.dataset.wirdKey]: Number(el.dataset.wirdVal) });
          state.wird.wird = res.wird;
          toast(Number(el.dataset.wirdVal) ? 'أحسنت! تمت إضافة +5 نقاط' : 'تم تحديث الورد');
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    });

    // Attendance
    const attCircle = document.getElementById('att-circle');
    if (attCircle) attCircle.onchange = () => { state.selectedCircleId = attCircle.value; render(); };
    const attDate = document.getElementById('att-date');
    if (attDate) attDate.onchange = async () => {
      state.selectedDate = attDate.value;
      state.attendance = await API.get(`/api/attendance?date=${encodeURIComponent(state.selectedDate)}`);
      render();
    };
    document.querySelectorAll('[data-att-student] .att-btn').forEach((btn) => {
      btn.onclick = () => {
        const wrap = btn.closest('[data-att-student]');
        wrap.querySelectorAll('.att-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      };
    });
    const allPres = document.getElementById('btn-all-present');
    if (allPres) allPres.onclick = () => {
      document.querySelectorAll('[data-att-student]').forEach((w) => {
        w.querySelectorAll('.att-btn').forEach((b) => b.classList.toggle('active', b.dataset.status === 'present'));
      });
      toast('تم تحديد الجميع كحاضرين — اضغط حفظ التحضير');
    };
    const saveAtt = document.getElementById('btn-save-att');
    if (saveAtt) saveAtt.onclick = async () => {
      const entries = [];
      document.querySelectorAll('[data-att-student]').forEach((w) => {
        const active = w.querySelector('.att-btn.active');
        const note = w.querySelector('[data-att-note]')?.value || '';
        entries.push({ student_id: Number(w.dataset.attStudent), circle_id: Number(w.dataset.attCircle) || null, status: active ? active.dataset.status : 'present', note });
      });
      try {
        await API.post('/api/attendance/bulk', { date: state.selectedDate, entries });
        state.attendance = await API.get(`/api/attendance?date=${encodeURIComponent(state.selectedDate)}`);
        state.dashboard = await API.get('/api/dashboard');
        toast(`تم حفظ تحضير ${entries.length} طالب بنجاح`);
      } catch (err) { toast(err.message, 'error'); }
    };

    // Search
    const search = document.getElementById('student-search');
    if (search) search.oninput = () => {
      const q = search.value.trim().toLowerCase();
      document.querySelectorAll('#students-list [data-search]').forEach((row) => {
        row.style.display = row.dataset.search.toLowerCase().includes(q) ? '' : 'none';
      });
    };

    // WhatsApp report
    document.querySelectorAll('[data-wa]').forEach((btn) => {
      btn.onclick = () => {
        const st = state.users.find((u) => String(u.id) === String(btn.dataset.wa));
        if (!st) return;
        const lastRec = state.recitations.find((r) => String(r.student_id) === String(st.id));
        const txt = `السلام عليكم ورحمة الله وبركاته\n*تقرير متابعة من مركز ${state.settings.center_name || 'دار البركة'}*\n\nالطالب: ${st.full_name}\nالحلقة: ${st.circle_name || '—'}\nالخطة: ${st.plan_name || '—'}\nالنقاط: ${st.points} | الالتزام: ${st.streak} يوم\n${lastRec ? `آخر تسميع: سورة ${lastRec.surah_name} (${lastRec.from_ayah}-${lastRec.to_ayah}) - التقدير: ${lastRec.grade} (${lastRec.score}%)\nملاحظة المعلم: ${lastRec.note || 'ممتاز'}` : ''}\n\n${state.settings.center_motto || 'تأسيس • تعليمٌ • إتقان'}\nإعداد: ${state.settings.creator_name || 'عبد السلام الدوسري'}`;
        openSheet('تقرير ولي الأمر عبر واتساب', `
          <div class="field"><textarea id="wa-text" rows="8" class="input">${esc(txt)}</textarea></div>
          <div class="row-2">
            <button class="btn btn-soft" id="btn-copy-wa">نسخ الرسالة</button>
            <a class="btn btn-primary" style="text-decoration:none;" target="_blank" href="https://wa.me/?text=${encodeURIComponent(txt)}">فتح واتساب ↗</a>
          </div>
        `);
        document.getElementById('btn-copy-wa').onclick = () => { navigator.clipboard?.writeText(document.getElementById('wa-text').value); toast('تم نسخ التقرير'); };
      };
    });

    // Add / Edit / Delete User
    const addUserBtn = document.getElementById('btn-add-user');
    if (addUserBtn) addUserBtn.onclick = () => openUserModal(null);
    document.querySelectorAll('[data-edit-user]').forEach((b) => {
      b.onclick = () => openUserModal(state.users.find((u) => String(u.id) === b.dataset.editUser));
    });
    document.querySelectorAll('[data-del-user]').forEach((b) => {
      b.onclick = () => confirmAction('هل تريد حذف/أرشفة هذا الحساب؟', async () => {
        await API.del(`/api/users/${b.dataset.delUser}`);
        await loadAllData();
        toast('تم حذف الحساب');
        render();
      });
    });

    // Add / Edit / Delete Circle
    const addCircleBtn = document.getElementById('btn-add-circle');
    if (addCircleBtn) addCircleBtn.onclick = () => openCircleModal(null);
    document.querySelectorAll('[data-edit-circle]').forEach((b) => {
      b.onclick = () => openCircleModal(state.circles.find((c) => String(c.id) === b.dataset.editCircle));
    });
    document.querySelectorAll('[data-del-circle]').forEach((b) => {
      b.onclick = () => confirmAction('هل تريد حذف هذه الحلقة؟', async () => {
        await API.del(`/api/circles/${b.dataset.delCircle}`);
        await loadAllData();
        toast('تم حذف الحلقة');
        render();
      });
    });

    // Recitation Add / Edit / Delete
    const recForm = document.getElementById('rec-form');
    if (recForm) {
      const errs = { err_forget: 0, err_hesitate: 0, err_major: 0, err_tajweed: 0 };
      const updateScore = () => {
        const s = Math.max(40, 100 - (errs.err_forget * 5 + errs.err_hesitate * 2 + errs.err_major * 6 + errs.err_tajweed * 3));
        const g = s >= 90 ? 'ممتاز' : s >= 80 ? 'جيد جداً' : s >= 70 ? 'جيد' : 'إعادة';
        document.getElementById('live-score-badge').textContent = `${s}% ${g}`;
      };
      recForm.querySelectorAll('[data-cnt]').forEach((b) => {
        b.onclick = () => { const k = b.dataset.cnt; errs[k] = Math.max(0, errs[k] + Number(b.dataset.d)); document.getElementById('v_' + k).textContent = errs[k]; updateScore(); };
      });
      recForm.querySelectorAll('[data-praise]').forEach((c) => {
        c.onclick = () => { const ta = document.getElementById('rec-note'); ta.value = ta.value ? ta.value + ' • ' + c.dataset.praise : c.dataset.praise; };
      });
      recForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(recForm).entries());
        const surah = QURAN_SURAHS.find((x) => x.num === Number(fd.surah_num));
        try {
          const res = await API.post('/api/recitations', { ...fd, surah_name: surah ? surah.name : '', ...errs });
          await loadAllData();
          state.subTab.recite = 'log';
          toast(`تم اعتماد التسميع (+${res.points_awarded} نقطة)`);
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    }
    document.querySelectorAll('[data-edit-rec]').forEach((b) => {
      b.onclick = () => openRecModal(state.recitations.find((r) => String(r.id) === b.dataset.editRec));
    });
    document.querySelectorAll('[data-del-rec]').forEach((b) => {
      b.onclick = () => confirmAction('هل تريد حذف سجل التسميع؟', async () => {
        await API.del(`/api/recitations/${b.dataset.delRec}`);
        await loadAllData();
        toast('تم حذف السجل');
        render();
      });
    });

    // Mistakes Add / Toggle / Edit / Delete
    const addMisBtn = document.getElementById('btn-add-mistake');
    if (addMisBtn) addMisBtn.onclick = () => openMistakeModal(null);
    document.querySelectorAll('[data-resolve]').forEach((btn) => {
      btn.onclick = async () => { await API.post(`/api/mistakes/${btn.dataset.resolve}/resolve`, {}); await loadAllData(); toast('تم تحديث حالة الملاحظة'); render(); };
    });
    document.querySelectorAll('[data-edit-mistake]').forEach((b) => {
      b.onclick = () => openMistakeModal(state.mistakes.find((m) => String(m.id) === b.dataset.editMistake));
    });
    document.querySelectorAll('[data-del-mistake]').forEach((b) => {
      b.onclick = () => confirmAction('هل تريد حذف هذه الملاحظة؟', async () => {
        await API.del(`/api/mistakes/${b.dataset.delMistake}`);
        await loadAllData();
        toast('تم حذف الملاحظة');
        render();
      });
    });

    // Plans Add / Edit / Delete / Assign
    const newPlanBtn = document.getElementById('btn-new-plan');
    if (newPlanBtn) newPlanBtn.onclick = () => openPlanModal(null);
    document.querySelectorAll('[data-edit-plan]').forEach((b) => {
      b.onclick = () => openPlanModal(state.plans.find((p) => String(p.id) === b.dataset.editPlan));
    });
    document.querySelectorAll('[data-del-plan]').forEach((b) => {
      b.onclick = () => confirmAction('هل تريد حذف هذه الخطة؟', async () => {
        await API.del(`/api/plans/${b.dataset.delPlan}`);
        await loadAllData();
        toast('تم حذف الخطة');
        render();
      });
    });
    const assignBtn = document.getElementById('btn-assign-plan');
    if (assignBtn) assignBtn.onclick = () => openAssignModal(null);
    document.querySelectorAll('[data-edit-assign]').forEach((b) => {
      b.onclick = () => openAssignModal(state.assignments.find((a) => String(a.student_id) === b.dataset.editAssign));
    });

    // Calculator
    const cTotal = document.getElementById('calc-total');
    if (cTotal) {
      const recalc = () => {
        const total = Math.max(1, Number(cTotal.value) || 604);
        const daily = Math.max(0.25, Number(document.getElementById('calc-daily').value) || 1);
        const dpw = Math.min(7, Math.max(1, Number(document.getElementById('calc-days').value) || 5));
        const studyDays = Math.ceil(total / daily);
        const calDays = Math.ceil((studyDays / dpw) * 7);
        const finish = new Date(Date.now() + calDays * 86400000);
        document.getElementById('calc-out-days').textContent = `${studyDays} يوم دراسة (${Math.round(calDays / 30 * 10) / 10} شهر تقريباً)`;
        document.getElementById('calc-out-date').textContent = `التاريخ المتوقع للختم: ${finish.toISOString().slice(0, 10)}`;
      };
      ['calc-total', 'calc-daily', 'calc-days'].forEach((id) => document.getElementById(id).oninput = recalc);
      recalc();
    }

    // Repetition counter
    document.querySelectorAll('[data-rep-target]').forEach((b) => { b.onclick = () => { state.repTarget = Number(b.dataset.repTarget); render(); }; });
    const repTap = document.getElementById('btn-rep-tap');
    if (repTap) repTap.onclick = () => { state.repCount += 1; if (state.repCount === state.repTarget) toast('ما شاء الله! أتممت عدد التكرار المطلوب'); render(); };
    const repReset = document.getElementById('btn-rep-reset');
    if (repReset) repReset.onclick = () => { state.repCount = 0; render(); };
    const repSave = document.getElementById('btn-rep-save');
    if (repSave) repSave.onclick = async () => { await API.post('/api/wird/toggle', { rep_count: state.repCount }); toast('تم حفظ عداد التكرار اليومي'); };

    // Juz map edit sheet
    const mapSel = document.getElementById('map-student');
    if (mapSel) mapSel.onchange = async () => {
      state.selectedStudentId = mapSel.value;
      const m = await API.get(`/api/mastery?studentId=${state.selectedStudentId}`);
      state.mastery = m.mastery || [];
      render();
    };
    document.querySelectorAll('[data-juz]').forEach((cell) => {
      if (!isStaff()) return;
      cell.onclick = () => {
        const j = Number(cell.dataset.juz);
        const cur = state.mastery.find((x) => x.juz_num === j) || { status: 'none', score: 0, note: '' };
        openSheet(`تعديل حالة الجزء ${j}`, `
          <form id="juz-edit-form">
            <div class="field"><label>حالة الإتقان</label>
              <select name="status">
                <option value="none" ${cur.status === 'none' ? 'selected' : ''}>لم يبدأ</option>
                <option value="in_progress" ${cur.status === 'in_progress' ? 'selected' : ''}>قيد الحفظ</option>
                <option value="needs_review" ${cur.status === 'needs_review' ? 'selected' : ''}>يحتاج مراجعة</option>
                <option value="mastered" ${cur.status === 'mastered' ? 'selected' : ''}>متقن</option>
              </select>
            </div>
            <div class="field"><label>الدرجة (0 - 100)</label><input class="input" name="score" type="number" min="0" max="100" value="${cur.score || 95}" /></div>
            <div class="field"><label>ملاحظة المعلم</label><textarea class="input" name="note" rows="2">${esc(cur.note || '')}</textarea></div>
            <button class="btn btn-primary btn-block" type="submit">حفظ التعديل</button>
          </form>
        `);
        document.getElementById('juz-edit-form').onsubmit = async (e) => {
          e.preventDefault();
          const fd = Object.fromEntries(new FormData(e.target).entries());
          await API.post('/api/mastery', { student_id: Number(state.selectedStudentId), juz_num: j, ...fd });
          const m = await API.get(`/api/mastery?studentId=${state.selectedStudentId}`);
          state.mastery = m.mastery || [];
          closeModal();
          toast(`تم تحديث الجزء ${j}`);
          render();
        };
      };
    });

    // Exams Add / Edit / Delete
    const addExam = document.getElementById('btn-add-exam');
    if (addExam) addExam.onclick = () => openExamModal(null);
    document.querySelectorAll('[data-edit-exam]').forEach((b) => { b.onclick = () => openExamModal(state.exams.find((x) => String(x.id) === b.dataset.editExam)); });
    document.querySelectorAll('[data-del-exam]').forEach((b) => { b.onclick = () => confirmAction('هل تريد حذف هذا الاختبار؟', async () => { await API.del(`/api/exams/${b.dataset.delExam}`); await loadAllData(); toast('تم حذف الاختبار'); render(); }); });

    // Certificates Add / Edit / Delete
    const addCert = document.getElementById('btn-add-cert');
    if (addCert) addCert.onclick = () => openCertModal(null);
    document.querySelectorAll('[data-edit-cert]').forEach((b) => { b.onclick = () => openCertModal(state.certificates.find((x) => String(x.id) === b.dataset.editCert)); });
    document.querySelectorAll('[data-del-cert]').forEach((b) => { b.onclick = () => confirmAction('هل تريد حذف هذه الشهادة؟', async () => { await API.del(`/api/certificates/${b.dataset.delCert}`); await loadAllData(); toast('تم حذف الشهادة'); render(); }); });

    // Announcements Add / Edit / Delete
    const addAnn = document.getElementById('btn-add-ann');
    if (addAnn) addAnn.onclick = () => openAnnModal(null);
    document.querySelectorAll('[data-edit-ann]').forEach((b) => { b.onclick = () => openAnnModal(state.announcements.find((x) => String(x.id) === b.dataset.editAnn)); });
    document.querySelectorAll('[data-del-ann]').forEach((b) => { b.onclick = () => confirmAction('هل تريد حذف هذا التعميم؟', async () => { await API.del(`/api/announcements/${b.dataset.delAnn}`); await loadAllData(); toast('تم حذف التعميم'); render(); }); });

    // Messages
    const sendMsg = document.getElementById('btn-send-msg');
    if (sendMsg) sendMsg.onclick = () => {
      const others = state.users.filter((u) => u.id !== state.user.id);
      openSheet('إرسال رسالة مباشرة', `
        <form id="msg-form">
          <div class="field"><label>المستلم</label><select name="to_user_id">${others.map(u => `<option value="${u.id}">${esc(u.full_name)} (${ROLE_LABELS[u.role]})</option>`).join('')}</select></div>
          <div class="field"><label>نص الرسالة</label><textarea class="input" name="body" rows="3" required></textarea></div>
          <button class="btn btn-primary btn-block" type="submit">إرسال</button>
        </form>
      `);
      document.getElementById('msg-form').onsubmit = async (e) => {
        e.preventDefault();
        await API.post('/api/messages', Object.fromEntries(new FormData(e.target).entries()));
        await loadAllData(); closeModal(); toast('تم إرسال الرسالة'); render();
      };
    };
    document.querySelectorAll('[data-del-msg]').forEach((b) => {
      b.onclick = () => confirmAction('هل تريد حذف هذه الرسالة؟', async () => { await API.del(`/api/messages/${b.dataset.delMsg}`); await loadAllData(); toast('تم حذف الرسالة'); render(); });
    });

    // Settings
    const inst = document.getElementById('btn-install-app');
    if (inst) inst.onclick = triggerAndroidInstall;
    const t2 = document.getElementById('btn-toggle-dark-2');
    if (t2) t2.onclick = toggleTheme;
    const csv = document.getElementById('btn-export-csv');
    if (csv) csv.onclick = () => API.downloadCsv().then(() => toast('تم تنزيل التقرير')).catch((e) => toast(e.message, 'error'));
    const bkp = document.getElementById('btn-backup-json');
    if (bkp) bkp.onclick = async () => {
      const data = await API.get('/api/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `dar-albarakah-backup-${todayISO()}.json`; a.click();
      URL.revokeObjectURL(url); toast('تم تحميل النسخة الاحتياطية');
    };
    const cpw = document.getElementById('btn-change-pw');
    if (cpw) cpw.onclick = () => {
      openSheet('تغيير كلمة المرور', `
        <form id="pw-form">
          <div class="field"><label>كلمة المرور الحالية</label><input class="input" name="current_password" type="password" required /></div>
          <div class="field"><label>كلمة المرور الجديدة</label><input class="input" name="new_password" type="password" minlength="6" required /></div>
          <button class="btn btn-primary btn-block" type="submit">تحديث</button>
        </form>
      `);
      document.getElementById('pw-form').onsubmit = async (e) => {
        e.preventDefault();
        try { await API.post('/api/auth/change-password', Object.fromEntries(new FormData(e.target).entries())); closeModal(); toast('تم تغيير كلمة المرور'); }
        catch (err) { toast(err.message, 'error'); }
      };
    };
    const logoUp = document.getElementById('logo-upload');
    if (logoUp) logoUp.onchange = () => {
      const file = logoUp.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const res = await API.put('/api/settings', { custom_logo: reader.result });
          state.settings = res.settings;
          toast('تم تحديث شعار التطبيق بنجاح!');
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
      reader.readAsDataURL(file);
    };
    const sf = document.getElementById('settings-form');
    if (sf) sf.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const res = await API.put('/api/settings', Object.fromEntries(new FormData(sf).entries()));
        state.settings = res.settings;
        toast('تم حفظ إعدادات دار البركة');
        render();
      } catch (err) { toast(err.message, 'error'); }
    };
    const lo = document.getElementById('btn-logout');
    if (lo) lo.onclick = logout;
  }

  // ───────────────────── REUSABLE EDIT/CREATE MODALS ─────────────────────
  function openUserModal(u) {
    const isEdit = !!u;
    openSheet(isEdit ? `تعديل بيانات: ${u.full_name}` : 'إضافة مستخدم جديد', `
      <form id="user-modal-form">
        <div class="field"><label>الاسم الكامل</label><input class="input" name="full_name" value="${esc(u?.full_name || '')}" required /></div>
        <div class="row-2">
          ${isEdit ? `<div class="field"><label>الدور</label><select name="role" ${isAdmin() ? '' : 'disabled'}><option value="student" ${u.role === 'student' ? 'selected' : ''}>طالب</option><option value="teacher" ${u.role === 'teacher' ? 'selected' : ''}>معلم</option><option value="parent" ${u.role === 'parent' ? 'selected' : ''}>ولي أمر</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>مدير</option></select></div>` : `<div class="field"><label>اسم المستخدم</label><input class="input" name="username" required /></div>`}
          <div class="field"><label>${isEdit ? 'كلمة مرور جديدة (اختياري)' : 'نوع الحساب'}</label>${isEdit ? `<input class="input" name="password" placeholder="اتركه فارغاً للإبقاء" />` : `<select name="role"><option value="student">طالب</option>${isAdmin() ? '<option value="teacher">معلم</option><option value="parent">ولي أمر</option><option value="admin">مدير</option>' : ''}</select>`}</div>
        </div>
        <div class="row-2">
          <div class="field"><label>الحلقة</label><select name="circle_id"><option value="">بدون حلقة</option>${state.circles.map(c => `<option value="${c.id}" ${String(u?.circle_id) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label>الكفالة / الحالة</label><input class="input" name="sponsorship" value="${esc(u?.sponsorship || 'وقفي / مجاني')}" /></div>
        </div>
        <div class="row-2">
          <div class="field"><label>الجوال</label><input class="input" name="phone" value="${esc(u?.phone || '')}" /></div>
          <div class="field"><label>${isEdit ? 'النقاط' : 'كلمة المرور'}</label>${isEdit ? `<input class="input" name="points" type="number" value="${u.points || 0}" />` : `<input class="input" name="password" value="123456" />`}</div>
        </div>
        ${isEdit ? `<div class="field"><label>أيام الالتزام المتتالية (Streak)</label><input class="input" name="streak" type="number" value="${u.streak || 0}" /></div>` : `<div class="field"><label>الخطة الأولية (للطلاب)</label><select name="plan_id">${state.plans.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>`}
        <button class="btn btn-primary btn-block" type="submit">${isEdit ? 'حفظ التعديلات' : 'إضافة الآن'}</button>
      </form>
    `);
    document.getElementById('user-modal-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      try {
        if (isEdit) await API.put(`/api/users/${u.id}`, fd);
        else await API.post('/api/users', fd);
        await loadAllData(); closeModal(); toast(isEdit ? 'تم تحديث البيانات' : 'تمت الإضافة بنجاح'); render();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function openCircleModal(c) {
    const isEdit = !!c;
    const teachers = state.users.filter((u) => u.role === 'teacher' || u.role === 'admin');
    openSheet(isEdit ? `تعديل حلقة: ${c.name}` : 'إنشاء حلقة جديدة', `
      <form id="circle-modal-form">
        <div class="field"><label>اسم الحلقة</label><input class="input" name="name" value="${esc(c?.name || '')}" required /></div>
        <div class="row-2">
          <div class="field"><label>الفترة</label><select name="period">${['الفجر','الظهر','العصر','المغرب','العشاء'].map(p => `<option ${c?.period === p ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
          <div class="field"><label>المستوى</label><input class="input" name="level" value="${esc(c?.level || 'متوسط')}" /></div>
        </div>
        <div class="row-2">
          <div class="field"><label>المعلم</label><select name="teacher_id">${teachers.map(t => `<option value="${t.id}" ${String(c?.teacher_id) === String(t.id) ? 'selected' : ''}>${esc(t.full_name)}</option>`).join('')}</select></div>
          <div class="field"><label>السعة القصوى</label><input class="input" name="capacity" type="number" value="${c?.capacity || 20}" /></div>
        </div>
        <div class="row-2">
          <div class="field"><label>الأوقات</label><input class="input" name="schedule_time" value="${esc(c?.schedule_time || '04:00 م - 05:30 م')}" /></div>
          <div class="field"><label>الأيام</label><input class="input" name="days" value="${esc(c?.days || 'الأحد - الخميس')}" /></div>
        </div>
        <div class="field"><label>المكان / القاعة</label><input class="input" name="location" value="${esc(c?.location || 'المسجد الرئيسي')}" /></div>
        <div class="field"><label>الخطة الافتراضية</label><select name="default_plan_id">${state.plans.map(p => `<option value="${p.id}" ${String(c?.default_plan_id) === String(p.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
        <div class="field"><label>رابط البث عن بُعد (اختياري)</label><input class="input" name="online_link" value="${esc(c?.online_link || '')}" placeholder="https://meet.google.com/..." /></div>
        <button class="btn btn-primary btn-block" type="submit">${isEdit ? 'حفظ التعديلات' : 'إنشاء الحلقة'}</button>
      </form>
    `);
    document.getElementById('circle-modal-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      try {
        if (isEdit) await API.put(`/api/circles/${c.id}`, fd);
        else await API.post('/api/circles', fd);
        await loadAllData(); closeModal(); toast(isEdit ? 'تم تعديل الحلقة' : 'تم إنشاء الحلقة'); render();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function openPlanModal(pl) {
    const isEdit = !!pl;
    openSheet(isEdit ? `تعديل خطة: ${pl.name}` : 'إنشاء خطة حفظ ومراجعة مخصصة', `
      <form id="plan-modal-form">
        <div class="field"><label>اسم الخطة</label><input class="input" name="name" value="${esc(pl?.name || '')}" required /></div>
        <div class="row-2">
          <div class="field"><label>التصنيف</label><input class="input" name="category" value="${esc(pl?.category || 'مخصصة')}" /></div>
          <div class="field"><label>أيام الأسبوع</label><input class="input" name="days_per_week" type="number" min="1" max="7" value="${pl?.days_per_week || 5}" /></div>
        </div>
        <div class="row-3">
          <div class="field"><label>حفظ (ص)</label><input class="input" name="new_pages" type="number" step="0.25" value="${pl?.new_pages ?? 1}" /></div>
          <div class="field"><label>قريبة (ص)</label><input class="input" name="near_rev_pages" type="number" step="0.5" value="${pl?.near_rev_pages ?? 3}" /></div>
          <div class="field"><label>بعيدة (ص)</label><input class="input" name="far_rev_pages" type="number" step="0.5" value="${pl?.far_rev_pages ?? 7}" /></div>
        </div>
        <div class="row-2">
          <div class="field"><label>تلاوة (ص)</label><input class="input" name="tilawah_pages" type="number" step="0.5" value="${pl?.tilawah_pages ?? 2}" /></div>
          <div class="field"><label>تحضير (دقيقة)</label><input class="input" name="prep_minutes" type="number" value="${pl?.prep_minutes ?? 15}" /></div>
        </div>
        <div class="field"><label>وصف الخطة</label><textarea class="input" name="description" rows="2">${esc(pl?.description || '')}</textarea></div>
        <button class="btn btn-primary btn-block" type="submit">${isEdit ? 'حفظ تعديلات الخطة' : 'حفظ الخطة الجديدة'}</button>
      </form>
    `);
    document.getElementById('plan-modal-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      try {
        if (isEdit) await API.put(`/api/plans/${pl.id}`, fd);
        else await API.post('/api/plans', fd);
        await loadAllData(); closeModal(); toast(isEdit ? 'تم تعديل الخطة' : 'تمت إضافة الخطة'); render();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function openAssignModal(existing) {
    const students = state.users.filter((u) => u.role === 'student');
    openSheet(existing ? `تخصيص خطة الطالب: ${existing.student_name}` : 'تعيين خطة لطالب أو حلقة كاملة', `
      <form id="assign-plan-form">
        <div class="field"><label>الخطة</label><select name="plan_id">${state.plans.map(p => `<option value="${p.id}" ${String(existing?.plan_id) === String(p.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
        ${existing ? `<input type="hidden" name="student_id" value="${existing.student_id}" />` : `
          <div class="field"><label>نطاق التعيين</label><select id="assign-mode"><option value="student">طالب محدد</option><option value="circle">حلقة كاملة</option></select></div>
          <div class="field" id="aw-student"><label>الطالب</label><select name="student_id">${students.map(s => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}</select></div>
          <div class="field" id="aw-circle" style="display:none;"><label>الحلقة</label><select name="circle_id">${state.circles.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
        `}
        <div class="row-2">
          <div class="field"><label>الجزء الحالي</label><input class="input" name="current_juz" type="number" min="1" max="30" value="${existing?.current_juz || 30}" /></div>
          <div class="field"><label>تخصيص حفظ (ص)</label><input class="input" name="custom_new_pages" type="number" step="0.25" value="${existing?.custom_new_pages ?? ''}" placeholder="تلقائي" /></div>
        </div>
        <div class="row-2">
          <div class="field"><label>تخصيص قريبة (ص)</label><input class="input" name="custom_near_pages" type="number" step="0.5" value="${existing?.custom_near_pages ?? ''}" placeholder="تلقائي" /></div>
          <div class="field"><label>تخصيص بعيدة (ص)</label><input class="input" name="custom_far_pages" type="number" step="0.5" value="${existing?.custom_far_pages ?? ''}" placeholder="تلقائي" /></div>
        </div>
        <div class="field"><label>ملاحظة</label><input class="input" name="notes" value="${esc(existing?.notes || '')}" /></div>
        <button class="btn btn-gold btn-block" type="submit">حفظ وتعيين الخطة</button>
      </form>
    `);
    const mode = document.getElementById('assign-mode');
    if (mode) mode.onchange = (e) => {
      document.getElementById('aw-student').style.display = e.target.value === 'circle' ? 'none' : '';
      document.getElementById('aw-circle').style.display = e.target.value === 'circle' ? '' : 'none';
    };
    document.getElementById('assign-plan-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      const payload = { plan_id: fd.plan_id, current_juz: fd.current_juz, notes: fd.notes };
      if (fd.custom_new_pages !== '') payload.custom_new_pages = Number(fd.custom_new_pages);
      if (fd.custom_near_pages !== '') payload.custom_near_pages = Number(fd.custom_near_pages);
      if (fd.custom_far_pages !== '') payload.custom_far_pages = Number(fd.custom_far_pages);
      if (mode && mode.value === 'circle') payload.circle_id = fd.circle_id; else payload.student_id = fd.student_id;
      const res = await API.post('/api/plans/assign', payload);
      await loadAllData(); closeModal(); toast(`تم تحديث خطة ${res.count} طالب`); render();
    };
  }

  function openRecModal(r) {
    if (!r) return;
    openSheet(`تعديل تسميع: ${r.student_name}`, `
      <form id="rec-edit-form">
        <div class="row-2">
          <div class="field"><label>النوع</label><select name="rec_type">${Object.entries(REC_TYPES).map(([k, v]) => `<option value="${k}" ${r.rec_type === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
          <div class="field"><label>السورة</label><select name="surah_num">${QURAN_SURAHS.map(s => `<option value="${s.num}" ${s.num === r.surah_num ? 'selected' : ''}>${s.name}</option>`).join('')}</select></div>
        </div>
        <div class="row-3">
          <div class="field"><label>من آية</label><input class="input" name="from_ayah" type="number" value="${r.from_ayah}" /></div>
          <div class="field"><label>إلى آية</label><input class="input" name="to_ayah" type="number" value="${r.to_ayah}" /></div>
          <div class="field"><label>صفحات</label><input class="input" name="pages" type="number" step="0.25" value="${r.pages}" /></div>
        </div>
        <div class="row-2">
          <div class="field"><label>الدرجة %</label><input class="input" name="score" type="number" min="0" max="100" value="${r.score}" /></div>
          <div class="field"><label>التاريخ</label><input class="input" name="rec_date" type="date" value="${r.rec_date}" /></div>
        </div>
        <div class="field"><label>ملاحظة المعلم</label><textarea class="input" name="note" rows="2">${esc(r.note || '')}</textarea></div>
        <button class="btn btn-primary btn-block" type="submit">حفظ التعديلات</button>
      </form>
    `);
    document.getElementById('rec-edit-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      const s = QURAN_SURAHS.find(x => x.num === Number(fd.surah_num));
      await API.put(`/api/recitations/${r.id}`, { ...fd, surah_name: s ? s.name : r.surah_name });
      await loadAllData(); closeModal(); toast('تم تعديل سجل التسميع'); render();
    };
  }

  function openMistakeModal(m) {
    const isEdit = !!m;
    const students = state.users.filter((u) => u.role === 'student');
    openSheet(isEdit ? 'تعديل ملاحظة / خطأ' : 'تسجيل ملاحظة مراجعة', `
      <form id="mis-form">
        ${isEdit ? '' : `<div class="field"><label>الطالب</label><select name="student_id">${students.map(s => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}</select></div>`}
        <div class="row-2">
          <div class="field"><label>السورة</label><select name="surah_num">${QURAN_SURAHS.map(s => `<option value="${s.num}" ${m && m.surah_num === s.num ? 'selected' : ''}>${s.name}</option>`).join('')}</select></div>
          <div class="field"><label>موضع الآية</label><input class="input" name="ayah_ref" value="${esc(m?.ayah_ref || '')}" placeholder="الآية 12" /></div>
        </div>
        <div class="field"><label>نوع الملاحظة</label><select name="mistake_type">${['نسيان / فتح','تردد','لحن جلي','لحن خفي / تجويد','تنبيه مراجعة'].map(t => `<option ${m?.mistake_type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="field"><label>الوصف</label><textarea class="input" name="note" rows="2">${esc(m?.note || '')}</textarea></div>
        <button class="btn btn-primary btn-block" type="submit">حفظ</button>
      </form>
    `);
    document.getElementById('mis-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      const s = QURAN_SURAHS.find(x => x.num === Number(fd.surah_num));
      if (isEdit) await API.put(`/api/mistakes/${m.id}`, { ...fd, surah_name: s ? s.name : m.surah_name });
      else await API.post('/api/mistakes', { ...fd, surah_name: s ? s.name : '' });
      await loadAllData(); closeModal(); toast('تم الحفظ'); render();
    };
  }

  function openExamModal(ex) {
    const isEdit = !!ex;
    const students = state.users.filter((u) => u.role === 'student');
    openSheet(isEdit ? 'تعديل الاختبار' : 'جدولة أو رصد اختبار', `
      <form id="exam-form">
        ${isEdit ? '' : `<div class="field"><label>الطالب</label><select name="student_id">${students.map(s => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}</select></div>`}
        <div class="field"><label>عنوان الاختبار</label><input class="input" name="title" value="${esc(ex?.title || '')}" placeholder="اختبار جزء عمّ" required /></div>
        <div class="row-2">
          <div class="field"><label>النطاق</label><input class="input" name="scope" value="${esc(ex?.scope || '')}" required /></div>
          <div class="field"><label>التاريخ</label><input class="input" name="exam_date" type="date" value="${ex?.exam_date || todayISO()}" /></div>
        </div>
        <div class="row-2">
          <div class="field"><label>الدرجة (اختياري)</label><input class="input" name="score" type="number" min="0" max="100" value="${ex?.score ?? ''}" /></div>
          <div class="field"><label>الحالة</label><select name="status"><option value="scheduled" ${ex?.status === 'scheduled' ? 'selected' : ''}>مجدول</option><option value="passed" ${ex?.status === 'passed' ? 'selected' : ''}>ناجح</option><option value="retake" ${ex?.status === 'retake' ? 'selected' : ''}>إعادة</option></select></div>
        </div>
        <div class="field"><label>الممتحن</label><input class="input" name="examiner" value="${esc(ex?.examiner || state.user.full_name)}" /></div>
        <div class="field"><label>ملاحظات</label><textarea class="input" name="notes" rows="2">${esc(ex?.notes || '')}</textarea></div>
        <button class="btn btn-primary btn-block" type="submit">حفظ الاختبار</button>
      </form>
    `);
    document.getElementById('exam-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (isEdit) await API.put(`/api/exams/${ex.id}`, fd);
      else await API.post('/api/exams', fd);
      await loadAllData(); closeModal(); toast('تم حفظ الاختبار'); render();
    };
  }

  function openCertModal(c) {
    const isEdit = !!c;
    const students = state.users.filter((u) => u.role === 'student');
    openSheet(isEdit ? 'تعديل الشهادة' : 'إصدار شهادة تقدير جديدة', `
      <form id="cert-form">
        ${isEdit ? `<div class="field"><label>اسم الطالب</label><input class="input" name="student_name" value="${esc(c.student_name)}" required /></div>` : `<div class="field"><label>الطالب</label><select name="student_id">${students.map(s => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}</select></div>`}
        <div class="field"><label>عنوان الشهادة</label><input class="input" name="title" value="${esc(c?.title || 'شهادة تفوق وإتقان')}" required /></div>
        <div class="field"><label>نص الإنجاز</label><textarea class="input" name="achievement" rows="2" required>${esc(c?.achievement || '')}</textarea></div>
        <div class="row-2">
          <div class="field"><label>توقيع / اعتماد</label><input class="input" name="issued_by" value="${esc(c?.issued_by || state.settings.creator_name || 'عبد السلام الدوسري')}" /></div>
          <div class="field"><label>التاريخ</label><input class="input" name="issue_date" type="date" value="${c?.issue_date || todayISO()}" /></div>
        </div>
        <button class="btn btn-gold btn-block" type="submit">حفظ الشهادة</button>
      </form>
    `);
    document.getElementById('cert-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (isEdit) await API.put(`/api/certificates/${c.id}`, fd);
      else await API.post('/api/certificates', fd);
      await loadAllData(); closeModal(); toast('تم حفظ الشهادة'); render();
    };
  }

  function openAnnModal(a) {
    const isEdit = !!a;
    openSheet(isEdit ? 'تعديل التعميم' : 'نشر تعميم جديد', `
      <form id="ann-form">
        <div class="field"><label>العنوان</label><input class="input" name="title" value="${esc(a?.title || '')}" required /></div>
        <div class="row-2">
          <div class="field"><label>موجه إلى</label><select name="target"><option value="all" ${a?.target === 'all' ? 'selected' : ''}>الجميع</option><option value="students" ${a?.target === 'students' ? 'selected' : ''}>الطلاب</option><option value="teachers" ${a?.target === 'teachers' ? 'selected' : ''}>المعلمون</option><option value="parents" ${a?.target === 'parents' ? 'selected' : ''}>أولياء الأمور</option></select></div>
          <div class="field"><label>الأهمية</label><select name="priority"><option value="normal" ${a?.priority === 'normal' ? 'selected' : ''}>عادي</option><option value="important" ${a?.priority === 'important' ? 'selected' : ''}>هام</option></select></div>
        </div>
        <div class="field"><label>نص التعميم</label><textarea class="input" name="body" rows="3" required>${esc(a?.body || '')}</textarea></div>
        <button class="btn btn-primary btn-block" type="submit">حفظ ونشر</button>
      </form>
    `);
    document.getElementById('ann-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (isEdit) await API.put(`/api/announcements/${a.id}`, fd);
      else await API.post('/api/announcements', fd);
      await loadAllData(); closeModal(); toast('تم حفظ التعميم'); render();
    };
  }

  bootstrap();
})();

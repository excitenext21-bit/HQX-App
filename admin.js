let db = {
  goals: [],
  levels: [],
  bodyparts: [],
  equipments: [],
  workouts: [],
  exercises: [],
  quotes: [],
  recipes: [],
  posts: [],
  users: [],
  stats: { completedWorkouts: 0, totalMinutes: 28, totalCalories: 340, streakDays: 7 }
};
let availableImages = [];
let modalState = { collection: null, id: null };
const syncChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('hqx_sync') : null;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function showAdminToast(msg) {
  const el = document.getElementById('adminToast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2400);
}

function notifyMobileApp() {
  if (syncChannel) syncChannel.postMessage({ type: 'db_updated', at: Date.now() });
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const username = document.getElementById('adminUser').value.trim();
  const password = document.getElementById('adminPass').value;

  try {
    const res = await fetch('api.php?route=admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      showAdminToast('❌ ' + (data.error || 'Login failed'));
      return;
    }

    localStorage.setItem('hqx_admin_user', JSON.stringify(data.user));
    enterAdmin(data.user);
  } catch (_) {
    showAdminToast('❌ Could not connect to Admin API');
  }
}

function handleAdminLogout() {
  localStorage.removeItem('hqx_admin_user');
  document.getElementById('adminShell').style.display = 'none';
  document.getElementById('adminLoginGate').style.display = 'flex';
}

function enterAdmin(user) {
  document.getElementById('adminLoginGate').style.display = 'none';
  document.getElementById('adminShell').style.display = 'flex';
  if (user?.name) document.getElementById('adminDisplayName').textContent = user.name;
  loadAllData();
}

async function loadAllData() {
  try {
    const [dataRes, imgRes] = await Promise.all([
      fetch(`api.php?route=data&_=${Date.now()}`, { cache: 'no-store' }),
      fetch(`api.php?route=images&_=${Date.now()}`, { cache: 'no-store' })
    ]);
    if (!dataRes.ok) throw new Error('Failed to load database');
    const loaded = await dataRes.json();
    db = {
      goals: [],
      levels: [],
      bodyparts: [],
      equipments: [],
      workouts: [],
      exercises: [],
      quotes: [],
      recipes: [],
      posts: [],
      users: [],
      ...loaded
    };
    if (imgRes.ok) {
      const imgJson = await imgRes.json();
      availableImages = Array.isArray(imgJson.images) ? imgJson.images : [];
    }
    renderAll();
  } catch (_) {
    showAdminToast('❌ Failed to sync data from server');
  }
}

function renderAll() {
  renderDashboard();
  renderWorkoutsTable();
  renderExercisesTable();
  renderRecipesTable();
  renderQuotesTable();
  renderPostsTable();
  renderUsersTable();
  renderTaxonomy();
}

function switchSection(section) {
  document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(b => b.classList.remove('active'));
  document.getElementById(`sec-${section}`)?.classList.add('active');
  document.querySelector(`.nav-link[data-section="${section}"]`)?.classList.add('active');

  const titles = {
    dashboard: 'Dashboard Overview',
    workouts: 'Workouts Manager',
    exercises: 'Exercises Manager',
    recipes: 'Nutrition & Recipes Manager',
    quotes: 'Samurai Wisdom & Quotes',
    posts: 'Blog & Articles Manager',
    users: 'Registered Users & Profiles',
    taxonomy: 'Goals, Levels, Body Parts & Equipment'
  };
  document.getElementById('sectionTitle').textContent = titles[section] || 'Admin';
}

function renderDashboard() {
  const stats = db.stats || {};
  const kpis = [
    { label: 'Total Workouts', val: db.workouts.length },
    { label: 'Total Exercises', val: db.exercises.length },
    { label: 'Samurai Recipes', val: db.recipes.length },
    { label: 'Wisdom Quotes', val: db.quotes.length },
    { label: 'Blog Articles', val: db.posts.length },
    { label: 'Registered Users', val: (db.users || []).length },
    { label: 'App Sessions Completed', val: stats.completedWorkouts || 0 },
    { label: 'Current Streak', val: `${stats.streakDays || 0}d` },
    { label: 'Best Streak', val: `${Math.max(stats.longestStreak || 0, stats.streakDays || 0)}d` }
  ];
  document.getElementById('kpiGrid').innerHTML = kpis.map(k => `
    <div class="kpi-card">
      <div class="kpi-label">${k.label}</div>
      <div class="kpi-val">${k.val}</div>
    </div>
  `).join('');

  document.getElementById('dashboardRecentWorkouts').innerHTML = db.workouts.slice(0, 4).map(w => `
    <div class="item-cell" style="padding:8px 0;border-bottom:1px solid var(--border);">
      <img class="item-thumb" src="images/${escapeAttr(w.image)}" alt="">
      <div style="flex:1;">
        <div class="item-title">${escapeHtml(w.title)}</div>
        <div class="item-sub">${escapeHtml(w.goal)} • ${escapeHtml(w.level)} • ${escapeHtml(w.duration)}</div>
      </div>
      <button class="btn-sm" onclick="openModal('workouts', ${Number(w.id)})">Edit</button>
    </div>
  `).join('');
}

function renderWorkoutsTable() {
  const q = (document.getElementById('search-workouts')?.value || '').toLowerCase();
  const rows = db.workouts.filter(w =>
    String(w.title || '').toLowerCase().includes(q) || String(w.goal || '').toLowerCase().includes(q)
  );
  document.getElementById('tbody-workouts').innerHTML = rows.map(w => `
    <tr>
      <td>
        <div class="item-cell">
          <img class="item-thumb" src="images/${escapeAttr(w.image)}" alt="">
          <div>
            <div class="item-title">${escapeHtml(w.title)}</div>
            <div class="item-sub">${escapeHtml(w.description || '')}</div>
          </div>
        </div>
      </td>
      <td><span class="badge">${escapeHtml(w.goal)}</span></td>
      <td>${escapeHtml(w.level)}</td>
      <td>${escapeHtml(w.duration)} • ${escapeHtml(w.calories)}</td>
      <td>${(w.exerciseIds || []).length} exercises</td>
      <td>
        <div class="action-btns">
          <button class="btn-sm" onclick="openModal('workouts', ${Number(w.id)})">Edit</button>
          <button class="btn-sm danger" onclick="deleteItem('workouts', ${Number(w.id)})">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function renderExercisesTable() {
  const q = (document.getElementById('search-exercises')?.value || '').toLowerCase();
  const rows = db.exercises.filter(e =>
    String(e.title || '').toLowerCase().includes(q) ||
    String(e.bodypart || '').toLowerCase().includes(q) ||
    String(e.equipment || '').toLowerCase().includes(q)
  );
  document.getElementById('tbody-exercises').innerHTML = rows.map(e => `
    <tr>
      <td>
        <div class="item-cell">
          <img class="item-thumb" src="images/${escapeAttr(e.image)}" alt="">
          <div>
            <div class="item-title">${escapeHtml(e.title)}</div>
            <div class="item-sub">${escapeHtml(e.instructions || '')}</div>
          </div>
        </div>
      </td>
      <td><span class="badge">${escapeHtml(e.bodypart)}</span></td>
      <td>${escapeHtml(e.equipment)}</td>
      <td>${escapeHtml(e.level)}</td>
      <td>${escapeHtml(e.sets)} sets × ${escapeHtml(e.reps)} (${escapeHtml(e.rest)}s)</td>
      <td>
        <div class="action-btns">
          <button class="btn-sm" onclick="openModal('exercises', ${Number(e.id)})">Edit</button>
          <button class="btn-sm danger" onclick="deleteItem('exercises', ${Number(e.id)})">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function renderRecipesTable() {
  const q = (document.getElementById('search-recipes')?.value || '').toLowerCase();
  const rows = db.recipes.filter(r =>
    String(r.title || '').toLowerCase().includes(q) || String(r.category || '').toLowerCase().includes(q)
  );
  document.getElementById('tbody-recipes').innerHTML = rows.map(r => `
    <tr>
      <td>
        <div class="item-cell">
          <img class="item-thumb" src="images/${escapeAttr(r.image)}" alt="">
          <div class="item-title">${escapeHtml(r.title)}</div>
        </div>
      </td>
      <td><span class="badge">${escapeHtml(r.category)}</span></td>
      <td>${escapeHtml(r.calories)}</td>
      <td>${escapeHtml(r.time)} • ${escapeHtml(r.servings)} serv</td>
      <td>${(r.ingredients || []).length} items</td>
      <td>
        <div class="action-btns">
          <button class="btn-sm" onclick="openModal('recipes', ${Number(r.id)})">Edit</button>
          <button class="btn-sm danger" onclick="deleteItem('recipes', ${Number(r.id)})">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function renderQuotesTable() {
  const q = (document.getElementById('search-quotes')?.value || '').toLowerCase();
  const rows = db.quotes.filter(item =>
    String(item.quote || '').toLowerCase().includes(q) || String(item.author || '').toLowerCase().includes(q)
  );
  document.getElementById('tbody-quotes').innerHTML = rows.map(item => `
    <tr>
      <td style="max-width:420px;">"${escapeHtml(item.quote)}"</td>
      <td>${escapeHtml(item.author)}</td>
      <td><span class="badge">${escapeHtml(item.book)}</span></td>
      <td>
        <div class="action-btns">
          <button class="btn-sm" onclick="openModal('quotes', ${Number(item.id)})">Edit</button>
          <button class="btn-sm danger" onclick="deleteItem('quotes', ${Number(item.id)})">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function renderPostsTable() {
  const q = (document.getElementById('search-posts')?.value || '').toLowerCase();
  const rows = db.posts.filter(p =>
    String(p.title || '').toLowerCase().includes(q) || String(p.tag || '').toLowerCase().includes(q)
  );
  document.getElementById('tbody-posts').innerHTML = rows.map(p => `
    <tr>
      <td>
        <div class="item-cell">
          <img class="item-thumb" src="images/${escapeAttr(p.image)}" alt="">
          <div class="item-title">${escapeHtml(p.title)}</div>
        </div>
      </td>
      <td><span class="badge">${escapeHtml(p.tag)}</span></td>
      <td>${escapeHtml(p.date)}</td>
      <td style="max-width:300px;">${escapeHtml(p.summary)}</td>
      <td>
        <div class="action-btns">
          <button class="btn-sm" onclick="openModal('posts', ${Number(p.id)})">Edit</button>
          <button class="btn-sm danger" onclick="deleteItem('posts', ${Number(p.id)})">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function renderUsersTable() {
  const tbody = document.getElementById('tbody-users');
  if (!tbody) return;
  const q = (document.getElementById('search-users')?.value || '').toLowerCase();
  const users = Array.isArray(db.users) ? db.users : [];
  const rows = users.filter(u =>
    (u.name || '').toLowerCase().includes(q) ||
    (u.email || '').toLowerCase().includes(q) ||
    (u.phone || '').toLowerCase().includes(q) ||
    (u.profession || '').toLowerCase().includes(q)
  );
  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;color:#888;padding:24px;">No registered users yet.</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(u => {
    const fields = ['name', 'email', 'phone', 'gender', 'dob', 'profession'];
    const filled = fields.filter(f => String(u[f] || '').trim().length > 0).length;
    const pct = Math.round((filled / fields.length) * 100);
    const st = u.stats || {};
    const streak = Number(st.streakDays) || 0;
    const workouts = Number(st.completedWorkouts) || 0;
    const mins = Number(st.totalMinutes) || 0;
    return `
      <tr>
        <td><strong>${escapeHtml(u.name || '—')}</strong></td>
        <td>${escapeHtml(u.email || '—')}</td>
        <td>${escapeHtml(u.phone || '—')}</td>
        <td>${escapeHtml(u.gender || '—')}</td>
        <td>${escapeHtml(u.dob || '—')}</td>
        <td>${escapeHtml(u.profession || '—')}</td>
        <td><span class="badge">${escapeHtml(u.goal || '—')}</span></td>
        <td><span class="badge">${escapeHtml(u.provider || 'Email')}</span></td>
        <td><span class="badge">${pct}%</span></td>
        <td><span class="badge">${streak}d · ${workouts}w · ${mins}m</span></td>
        <td>
          <div class="action-btns">
            <button class="btn-sm" onclick="openUserReportModal(${Number(u.id)})">Report</button>
            <button class="btn-sm danger" onclick="deleteItem('users', ${Number(u.id)})">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

let activeAdminReportUserId = null;
let activeAdminReportPeriod = 'daily';

function adminDateKey(dt = new Date()) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function openUserReportModal(userId) {
  activeAdminReportUserId = userId;
  activeAdminReportPeriod = 'daily';
  document.querySelectorAll('#adminReportTabs .admin-report-tab').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-period') === 'daily');
  });
  const calWrap = document.getElementById('adminReportCalendarWrap');
  const fromInput = document.getElementById('adminReportFrom');
  const toInput = document.getElementById('adminReportTo');
  if (calWrap) calWrap.style.display = 'none';
  const d7 = new Date();
  d7.setDate(d7.getDate() - 6);
  if (fromInput) fromInput.value = adminDateKey(d7);
  if (toInput) toInput.value = adminDateKey(new Date());
  renderAdminUserReport();
  document.getElementById('userReportModal')?.classList.add('open');
}

function closeUserReportModal() {
  document.getElementById('userReportModal')?.classList.remove('open');
}

function setAdminReportPeriod(period) {
  activeAdminReportPeriod = period || 'daily';
  document.querySelectorAll('#adminReportTabs .admin-report-tab').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-period') === activeAdminReportPeriod);
  });
  const calWrap = document.getElementById('adminReportCalendarWrap');
  if (calWrap) calWrap.style.display = activeAdminReportPeriod === 'calendar' ? 'flex' : 'none';
  renderAdminUserReport();
}

function renderAdminUserReport() {
  const user = (db.users || []).find(u => u.id === activeAdminReportUserId);
  if (!user) return;
  const st = user.stats || {};
  document.getElementById('userReportTitle').textContent = `${user.name || user.email} — Activity Report`;
  document.getElementById('userReportSub').textContent = `${user.email || ''} · Goal: ${user.goal || '—'} · Current Streak: ${st.streakDays || 0}d (Best: ${st.longestStreak || 0}d)`;

  const dailyLogs = (st.dailyLogs && typeof st.dailyLogs === 'object') ? st.dailyLogs : {};
  const activityDates = new Set(Array.isArray(st.activityDates) ? st.activityDates : []);
  const today = new Date();
  const todayKey = adminDateKey(today);

  let keys = [];
  let label = '';
  if (activeAdminReportPeriod === 'daily') {
    keys = [todayKey];
    label = `Today (${todayKey})`;
  } else if (activeAdminReportPeriod === 'weekly') {
    for (let i = 0; i < 7; i++) { const d = new Date(today); d.setDate(d.getDate() - i); keys.push(adminDateKey(d)); }
    label = 'Last 7 Days';
  } else if (activeAdminReportPeriod === 'monthly') {
    for (let i = 0; i < 30; i++) { const d = new Date(today); d.setDate(d.getDate() - i); keys.push(adminDateKey(d)); }
    label = 'Last 30 Days';
  } else if (activeAdminReportPeriod === 'quarterly') {
    for (let i = 0; i < 90; i++) { const d = new Date(today); d.setDate(d.getDate() - i); keys.push(adminDateKey(d)); }
    label = 'Last 90 Days (Quarter)';
  } else {
    const fromVal = document.getElementById('adminReportFrom')?.value || todayKey;
    const toVal = document.getElementById('adminReportTo')?.value || fromVal;
    let startDt = new Date(fromVal + 'T00:00:00');
    let endDt = new Date(toVal + 'T00:00:00');
    if (isNaN(startDt.getTime())) startDt = new Date(todayKey + 'T00:00:00');
    if (isNaN(endDt.getTime())) endDt = new Date(startDt);
    if (startDt > endDt) [startDt, endDt] = [endDt, startDt];
    const fromKey = adminDateKey(startDt);
    const toKey = adminDateKey(endDt);
    for (let dt = new Date(endDt), guard = 0; dt >= startDt && guard < 366; dt.setDate(dt.getDate() - 1), guard++) {
      keys.push(adminDateKey(dt));
    }
    label = `${fromKey} → ${toKey}`;
  }

  let totalW = 0, totalM = 0, totalC = 0, activeD = 0;
  const rows = [];
  keys.forEach(k => {
    const entry = dailyLogs[k];
    const marked = activityDates.has(k);
    if (entry || marked) {
      const w = Number(entry?.workouts) || 0;
      const m = Number(entry?.minutes) || 0;
      const c = Number(entry?.calories) || 0;
      const sessions = Array.isArray(entry?.sessions) ? entry.sessions : [];
      totalW += w; totalM += m; totalC += c; activeD += 1;
      rows.push({ date: k, workouts: w, minutes: m, calories: c, sessions });
    }
  });

  document.getElementById('adminReportRangeLabel').textContent = label;
  document.getElementById('admRepWorkouts').textContent = String(totalW);
  document.getElementById('admRepMinutes').textContent = `${totalM}m`;
  document.getElementById('admRepCalories').textContent = String(totalC);
  document.getElementById('admRepDays').textContent = String(activeD);

  const listEl = document.getElementById('adminReportList');
  if (rows.length === 0) {
    listEl.innerHTML = '<div class="admin-report-row"><span style="color:#888;">No activity recorded for this period.</span></div>';
    return;
  }
  listEl.innerHTML = rows.map(r => {
    const desc = r.sessions.length > 0
      ? r.sessions.map(s => s.type === 'workout' ? `${escapeHtml(s.title)} (${Number(s.minutes) || 0}m, ${Number(s.calories) || 0} kcal)` : escapeHtml(s.title)).join(' • ')
      : `${r.workouts} workout(s) · Daily Check-in`;
    return `
      <div class="admin-report-row">
        <div>
          <strong>${escapeHtml(r.date)}</strong>
          <div style="font-size:12px;color:#aaa;margin-top:2px;">${desc}</div>
        </div>
        <span class="badge">${r.minutes}m · ${r.calories} kcal</span>
      </div>
    `;
  }).join('');
}

function renderTaxonomy() {
  const groups = [
    { key: 'goals', title: 'Fitness Goals', defaultImg: 'goal_1516827131.jpg' },
    { key: 'levels', title: 'Difficulty Levels', defaultImg: 'level_1516827206.jpg' },
    { key: 'bodyparts', title: 'Body Parts', defaultImg: 'bodypart_1517097822.png' },
    { key: 'equipments', title: 'Equipments', defaultImg: 'equipment_1516827061.png' }
  ];

  document.getElementById('taxonomyGrid').innerHTML = groups.map(g => `
    <div class="panel">
      <div class="panel-header"><h3>${g.title}</h3></div>
      <div class="tax-list">
        ${(db[g.key] || []).map(item => `
          <div class="tax-item">
            <span>${escapeHtml(item.title)}</span>
            <button class="btn-sm danger" onclick="deleteItem('${g.key}', ${Number(item.id)})">✕</button>
          </div>
        `).join('')}
      </div>
      <div class="tax-add-row">
        <input type="text" id="tax-input-${g.key}" placeholder="New ${g.title.slice(0, -1)}...">
        <button class="btn-primary" onclick="addTaxonomy('${g.key}', '${g.defaultImg}')">Add</button>
      </div>
    </div>
  `).join('');
}

async function addTaxonomy(collection, defaultImg) {
  const input = document.getElementById(`tax-input-${collection}`);
  const title = input?.value.trim();
  if (!title) return;
  try {
    const res = await fetch(`api.php?route=${collection}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, image: defaultImg })
    });
    if (!res.ok) {
      showAdminToast('❌ Failed to add taxonomy item');
      return;
    }
    input.value = '';
    await loadAllData();
    notifyMobileApp();
    showAdminToast('✅ Added & synced to Mobile App');
  } catch (_) {
    showAdminToast('❌ Network error adding taxonomy item');
  }
}

function imageSelectHtml(selected) {
  const current = selected || availableImages[0] || 'workout_1519944619.jpg';
  const options = availableImages.includes(current)
    ? availableImages
    : (current ? [current, ...availableImages] : availableImages);
  return `
    <div class="form-group">
      <label>Image Asset</label>
      <div class="img-preview-row">
        <img id="modalImgPreview" src="images/${escapeAttr(current)}" alt="">
        <select name="image" onchange="document.getElementById('modalImgPreview').src='images/'+this.value">
          ${options.map(img => `<option value="${escapeAttr(img)}" ${img === current ? 'selected' : ''}>${escapeHtml(img)}</option>`).join('')}
        </select>
      </div>
    </div>
  `;
}

function taxonomyOptionsHtml(list, currentValue) {
  const items = Array.isArray(list) ? [...list] : [];
  const val = String(currentValue || '').trim();
  if (val && !items.some(x => String(x.title || '') === val)) {
    items.unshift({ title: val });
  }
  return items.map(x => {
    const title = String(x.title || '');
    return `<option value="${escapeAttr(title)}" ${val === title ? 'selected' : ''}>${escapeHtml(title)}</option>`;
  }).join('');
}

function openModal(collection, id = null) {
  modalState = { collection, id };
  const item = id ? ((db[collection] || []).find(x => x.id === id) || {}) : {};
  const isEdit = Boolean(id);
  document.getElementById('modalTitle').textContent = `${isEdit ? 'Edit' : 'Add'} ${collection.slice(0, -1).toUpperCase()}`;

  let html = '';
  if (collection === 'workouts') {
    const selectedEx = new Set(item.exerciseIds || []);
    html = `
      <div class="form-group"><label>Workout Title</label><input name="title" required value="${escapeAttr(item.title || '')}"></div>
      <div class="form-group"><label>Description</label><textarea name="description" rows="3">${escapeHtml(item.description || '')}</textarea></div>
      <div class="form-row">
        <div class="form-group"><label>Goal</label>
          <select name="goal">${taxonomyOptionsHtml(db.goals, item.goal)}</select>
        </div>
        <div class="form-group"><label>Level</label>
          <select name="level">${taxonomyOptionsHtml(db.levels, item.level)}</select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Duration</label><input name="duration" value="${escapeAttr(item.duration || '25 Min')}"></div>
        <div class="form-group"><label>Calories</label><input name="calories" value="${escapeAttr(item.calories || '220 kcal')}"></div>
      </div>
      ${imageSelectHtml(item.image)}
      <div class="form-group">
        <label>Included Exercises</label>
        <div class="checkbox-grid">
          ${(db.exercises || []).map(ex => `
            <label class="checkbox-item">
              <input type="checkbox" name="exerciseIds" value="${Number(ex.id)}" ${selectedEx.has(ex.id) ? 'checked' : ''}>
              <span>${escapeHtml(ex.title)}</span>
            </label>
          `).join('')}
        </div>
      </div>
    `;
  } else if (collection === 'exercises') {
    html = `
      <div class="form-group"><label>Exercise Title</label><input name="title" required value="${escapeAttr(item.title || '')}"></div>
      <div class="form-row">
        <div class="form-group"><label>Body Part</label>
          <select name="bodypart">${taxonomyOptionsHtml(db.bodyparts, item.bodypart)}</select>
        </div>
        <div class="form-group"><label>Equipment</label>
          <select name="equipment">${taxonomyOptionsHtml(db.equipments, item.equipment)}</select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Level</label>
          <select name="level">${taxonomyOptionsHtml(db.levels, item.level)}</select>
        </div>
        <div class="form-group"><label>Sets</label><input type="number" name="sets" value="${escapeAttr(item.sets || 3)}"></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Reps</label><input name="reps" value="${escapeAttr(item.reps || '12')}"></div>
        <div class="form-group"><label>Rest (seconds)</label><input type="number" name="rest" value="${escapeAttr(item.rest || 45)}"></div>
      </div>
      ${imageSelectHtml(item.image)}
      <div class="form-group"><label>Demo Video Path (optional)</label><input name="video" value="${escapeAttr(item.video || '')}" placeholder="videos/ex-1.mp4"></div>
      <div class="form-group"><label>Execution Instructions</label><textarea name="instructions" rows="3">${escapeHtml(item.instructions || '')}</textarea></div>
      <div class="form-group"><label>Samurai Form Tip</label><textarea name="tips" rows="2">${escapeHtml(item.tips || '')}</textarea></div>
    `;
  } else if (collection === 'recipes') {
    html = `
      <div class="form-group"><label>Recipe Title</label><input name="title" required value="${escapeAttr(item.title || '')}"></div>
      <div class="form-row">
        <div class="form-group"><label>Category</label><input name="category" value="${escapeAttr(item.category || 'Breakfast')}"></div>
        <div class="form-group"><label>Calories</label><input name="calories" value="${escapeAttr(item.calories || '350 kcal')}"></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Prep Time</label><input name="time" value="${escapeAttr(item.time || '15 Min')}"></div>
        <div class="form-group"><label>Servings</label><input type="number" name="servings" value="${escapeAttr(item.servings || 1)}"></div>
      </div>
      ${imageSelectHtml(item.image)}
      <div class="form-group"><label>Ingredients (one per line)</label><textarea name="ingredients" rows="4">${escapeHtml((item.ingredients || []).join('\n'))}</textarea></div>
      <div class="form-group"><label>Instructions</label><textarea name="instructions" rows="3">${escapeHtml(item.instructions || '')}</textarea></div>
    `;
  } else if (collection === 'quotes') {
    html = `
      <div class="form-group"><label>Quote Text</label><textarea name="quote" rows="3" required>${escapeHtml(item.quote || '')}</textarea></div>
      <div class="form-row">
        <div class="form-group"><label>Author</label><input name="author" value="${escapeAttr(item.author || 'Manny Anchan')}"></div>
        <div class="form-group"><label>Book / Source</label><input name="book" value="${escapeAttr(item.book || 'Happiness Samurai')}"></div>
      </div>
    `;
  } else if (collection === 'posts') {
    html = `
      <div class="form-group"><label>Article Title</label><input name="title" required value="${escapeAttr(item.title || '')}"></div>
      <div class="form-row">
        <div class="form-group"><label>Tag</label><input name="tag" value="${escapeAttr(item.tag || 'Mindset')}"></div>
        <div class="form-group"><label>Date</label><input name="date" value="${escapeAttr(item.date || 'Dec 01, 2026')}"></div>
      </div>
      ${imageSelectHtml(item.image)}
      <div class="form-group"><label>Summary</label><textarea name="summary" rows="3">${escapeHtml(item.summary || '')}</textarea></div>
    `;
  }

  document.getElementById('modalBody').innerHTML = html;
  document.getElementById('crudModal').classList.add('open');
}

function closeModal() {
  document.getElementById('crudModal').classList.remove('open');
}

async function saveModalForm(e) {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const { collection, id } = modalState;
  const payload = {};

  for (const [key, val] of fd.entries()) {
    if (key === 'exerciseIds') continue;
    payload[key] = val;
  }

  if (collection === 'workouts') {
    payload.exerciseIds = fd.getAll('exerciseIds').map(Number);
  } else if (collection === 'exercises') {
    payload.sets = Number(payload.sets) || 3;
    payload.rest = Number(payload.rest) || 45;
    if (!String(payload.video || '').trim()) {
      delete payload.video;
    } else {
      payload.video = String(payload.video).trim();
    }
  } else if (collection === 'recipes') {
    payload.servings = Number(payload.servings) || 1;
    payload.ingredients = String(payload.ingredients || '')
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);
  }

  const url = id ? `api.php?route=${collection}/${id}` : `api.php?route=${collection}`;
  const method = id ? 'PUT' : 'POST';
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      showAdminToast('❌ Failed to save');
      return;
    }

    closeModal();
    await loadAllData();
    notifyMobileApp();
    showAdminToast('✅ Saved & synced to Mobile App!');
  } catch (_) {
    showAdminToast('❌ Network error saving changes');
  }
}

async function deleteItem(collection, id) {
  if (!confirm('Delete this item? This will also update the Mobile App.')) return;
  try {
    const res = await fetch(`api.php?route=${collection}/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      showAdminToast('❌ Failed to delete item');
      return;
    }
    if (collection === 'users' && activeAdminReportUserId === id) {
      activeAdminReportUserId = null;
      closeUserReportModal();
    }
    await loadAllData();
    notifyMobileApp();
    showAdminToast('🗑️ Deleted & synced to Mobile App');
  } catch (_) {
    showAdminToast('❌ Network error deleting item');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (syncChannel) {
    syncChannel.onmessage = () => {
      if (document.getElementById('adminShell')?.style.display !== 'none') {
        loadAllData();
      }
    };
  }
  const saved = localStorage.getItem('hqx_admin_user');
  if (saved) {
    try {
      enterAdmin(JSON.parse(saved));
    } catch (_) {}
  }
});

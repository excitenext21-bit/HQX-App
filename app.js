// Happiness Samurai Mobile App & Simulator Controller

let currentTab = 'home';
let currentWorkout = null;
let currentExerciseIndex = 0;
let timerSeconds = 45;
let timerInitial = 45;
let timerInterval = null;
let isTimerRunning = false;
let soundEnabled = true;
let audioCtx = null;

// Safe storage helpers (prevents Safari Private Mode / WebKit quota errors)
function safeStorageGet(store, key) {
  try { return store.getItem(key); } catch (_) { return null; }
}
function safeStorageSet(store, key, val) {
  try { store.setItem(key, val); } catch (_) { }
}
function safeStorageRemove(store, key) {
  try { store.removeItem(key); } catch (_) { }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/`/g, '&#96;');
}

function persistCurrentUserSession(user) {
  if (!user) return;
  const serialized = JSON.stringify(user);
  if (safeStorageGet(localStorage, 'samurai_user') !== null) {
    safeStorageSet(localStorage, 'samurai_user', serialized);
  } else if (safeStorageGet(sessionStorage, 'samurai_user') !== null) {
    safeStorageSet(sessionStorage, 'samurai_user', serialized);
  } else {
    safeStorageSet(localStorage, 'samurai_user', serialized);
  }
}

function notifyAdminSync() {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('hqx_sync');
      ch.postMessage({ type: 'db_updated', at: Date.now() });
      ch.close();
    }
  } catch (_) { }
}

function getWorkoutValidExercises(workout) {
  const exercises = Array.isArray(APP_DATA.exercises) ? APP_DATA.exercises : [];
  const ids = Array.isArray(workout?.exerciseIds) ? workout.exerciseIds : [];
  return ids.map(id => exercises.find(e => e.id === id)).filter(Boolean);
}

function unlockSafariMedia() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!audioCtx) audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    }
  } catch (_) { }
}

// Audio Beep Generator using Web Audio API
function playBeep(freq = 600, duration = 0.15) {
  if (!soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (_) { }
}

// Show In-App Toast
let toastTimer = null;

function showToast(msg) {
  const toast = document.getElementById('appToast');
  if (!toast) return;
  // Safari-safe leading symbol/emoji trim (avoids ES Unicode property escapes unsupported on older WebKit)
  const cleanMsg = String(msg || '')
    .replace(/^([\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]|\uFE0F|\u200D|\s)+/, '')
    .trim();
  toast.innerHTML = `<span class="app-toast-icon" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg></span><span class="app-toast-msg"></span>`;
  const msgEl = toast.querySelector('.app-toast-msg');
  if (msgEl) msgEl.textContent = cleanMsg || msg;
  toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
}

let meshWaveRaf = null;
let meshWavePhase = 0;
let meshVoiceEnergy = 0;
let meshTargetEnergy = 0;
let meshIsSpeaking = false;

let meshToneCenter = 22;
let meshTargetTone = 22;

const DOT_WAVE_COLS = 44;
const DOT_WAVE_ROWS = 11;
const DOT_BASE_PROFILE = [
  1, 1, 2, 3, 2, 1, 1, 2, 4, 5, 3,
  2, 1, 2, 3, 2, 1, 2, 4, 6, 7, 5,
  3, 2, 1, 2, 3, 5, 4, 2, 1, 1, 2,
  4, 3, 2, 1, 2, 3, 2, 1, 1, 2, 1
];

function updateDotMatrix(phase, energy, toneCenter = 22) {
  const matrix = document.getElementById('quoteDotMatrix');
  if (!matrix) return;
  const cols = matrix.children;
  const isPlayingActive = energy > 0.02;
  for (let c = 0; c < cols.length; c++) {
    const base = DOT_BASE_PROFILE[c] || 1;
    const distFromTone = Math.abs(c - toneCenter);
    const toneBand = Math.exp(-(distFromTone * distFromTone) / 52);
    const waveOffset = isPlayingActive
      ? Math.round(
        Math.abs(Math.sin(phase * 1.45 + c * 0.38)) * (1.5 + energy * 3.5) +
        energy * toneBand * 6.2
      )
      : 0;
    const activeRows = Math.max(1, Math.min(DOT_WAVE_ROWS, base + waveOffset));
    const isYellowCol = isPlayingActive && (distFromTone <= 7.5 || activeRows >= 4);
    const dots = cols[c].children;
    for (let r = 0; r < dots.length; r++) {
      const dot = dots[r];
      if (r < activeRows) {
        dot.className = isYellowCol ? 'dot-cell peak' : 'dot-cell lit';
      } else {
        dot.className = 'dot-cell';
      }
    }
  }
}

function startMeshWaveAnimation() {
  if (meshWaveRaf) cancelAnimationFrame(meshWaveRaf);
  const tick = () => {
    const matrix = document.getElementById('quoteDotMatrix');
    if (!matrix) {
      meshWaveRaf = null;
      return;
    }

    if (meshIsSpeaking) {
      const cadence = 0.25 + 0.16 * Math.sin(meshWavePhase * 2.3) + 0.09 * Math.cos(meshWavePhase * 4.3);
      meshTargetEnergy = Math.max(cadence, meshTargetEnergy * 0.91);
      meshTargetTone += Math.sin(meshWavePhase * 0.6) * 0.35;
      meshTargetTone = Math.max(8, Math.min(DOT_WAVE_COLS - 9, meshTargetTone));
    } else {
      meshTargetEnergy *= 0.88;
      meshTargetTone += (22 - meshTargetTone) * 0.12;
    }

    meshVoiceEnergy += (meshTargetEnergy - meshVoiceEnergy) * 0.25;
    meshToneCenter += (meshTargetTone - meshToneCenter) * 0.2;
    meshWavePhase += 0.08 + meshVoiceEnergy * 0.11;

    updateDotMatrix(meshWavePhase, meshVoiceEnergy, meshToneCenter);

    if (!meshIsSpeaking && meshVoiceEnergy < 0.015) {
      meshVoiceEnergy = 0;
      meshToneCenter = 22;
      updateDotMatrix(0, 0, 22);
      meshWaveRaf = null;
      return;
    }
    meshWaveRaf = requestAnimationFrame(tick);
  };
  meshWaveRaf = requestAnimationFrame(tick);
}

let activeSpeechText = '';
let activeSpeechQuoteId = null;
let isSpeechPaused = false;

function setQuotePlayButtonState(isPlaying, targetText = activeSpeechText) {
  const PLAY_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 19 12 7 20 7 4"/></svg>';
  const PAUSE_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>';

  const card = document.getElementById('homeQuoteCard');
  const homeBtn = card?.querySelector('.quote-play-circle');
  const homeMatch = isPlaying && (!targetText || (APP_DATA.quotes?.[0]?.quote || '') === targetText);
  if (card) card.classList.toggle('is-playing', homeMatch);
  if (homeBtn) {
    homeBtn.setAttribute('aria-label', homeMatch ? 'Pause quote audio' : 'Play quote audio');
    homeBtn.setAttribute('title', homeMatch ? 'Pause' : 'Listen');
    homeBtn.innerHTML = homeMatch
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><line x1="9" x2="9" y1="5" y2="19"/><line x1="15" x2="15" y1="5" y2="19"/></svg>'
      : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"><polygon points="7 4 19 12 7 20 7 4"/></svg>';
  }

  // Wisdom Hero Wave Player
  const waveBars = document.querySelector('.wisdom-wave-bars');
  const waveBtn = document.querySelector('.wisdom-wave-play');
  const heroQuote = document.querySelector('.wisdom-hero-quote')?.textContent?.replace(/^"|"$/g, '') || '';
  const wisdomHeroMatch = isPlaying && (!targetText || heroQuote === targetText);
  if (waveBars) waveBars.classList.toggle('is-playing', wisdomHeroMatch);
  if (waveBtn) {
    waveBtn.setAttribute('aria-label', wisdomHeroMatch ? 'Pause audio' : 'Play audio');
    waveBtn.setAttribute('title', wisdomHeroMatch ? 'Pause' : 'Listen');
    waveBtn.innerHTML = wisdomHeroMatch ? PAUSE_SVG : PLAY_SVG;
  }

  // Wisdom Feed Rows
  document.querySelectorAll('.wisdom-feed-row').forEach(row => {
    const rowId = Number(row.dataset.quoteId || 0);
    const qText = (row.querySelector('.wisdom-feed-quote')?.textContent || '').replace(/^"|"$/g, '').trim();
    const rowBtn = row.querySelector('.wisdom-feed-icon');
    const match = isPlaying && ((activeSpeechQuoteId && rowId === activeSpeechQuoteId) || (targetText && qText === String(targetText).trim()));
    if (rowBtn) {
      rowBtn.classList.toggle('is-accent', match);
      rowBtn.setAttribute('title', match ? 'Pause' : 'Listen');
      rowBtn.setAttribute('aria-label', match ? 'Pause' : 'Listen');
      rowBtn.innerHTML = match
        ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>'
        : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="7 4 19 12 7 20 7 4"/></svg>';
    }
  });
}

function speakQuoteById(quoteId) {
  const q = (APP_DATA.quotes || []).find(item => item.id === quoteId);
  if (q && q.quote) {
    speakQuote(q.quote, quoteId);
  }
}

function copyQuoteById(quoteId) {
  const q = (APP_DATA.quotes || []).find(item => item.id === quoteId);
  if (q && q.quote) copyQuote(q.quote);
}

let speechRunId = 0;

let speechSpeakDelayTimer = null;

function stopCoachSpeechQueue() {
  if (speechSpeakDelayTimer) {
    clearTimeout(speechSpeakDelayTimer);
    speechSpeakDelayTimer = null;
  }
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch (_) { }
  }
}

function speakQuote(text, quoteId = null) {
  if (!('speechSynthesis' in window)) {
    showToast('Speech audio not supported on this device');
    return;
  }

  // Same quote already active -> toggle pause/resume
  if (activeSpeechText === text && (window.speechSynthesis.speaking || window.speechSynthesis.paused || isSpeechPaused)) {
    if (meshIsSpeaking && !isSpeechPaused) {
      try { window.speechSynthesis.pause(); } catch (_) { }
      isSpeechPaused = true;
      meshIsSpeaking = false;
      setQuotePlayButtonState(false, text);
      return;
    }
    if (isSpeechPaused) {
      if (window.speechSynthesis.paused) {
        try { window.speechSynthesis.resume(); } catch (_) { }
        isSpeechPaused = false;
        meshIsSpeaking = true;
        meshTargetEnergy = 0.75;
        setQuotePlayButtonState(true, text);
        startMeshWaveAnimation();
        return;
      }
    }
  }

  speechRunId += 1;
  const myRunId = speechRunId;
  stopCoachSpeechQueue();
  activeSpeechText = text;
  activeSpeechQuoteId = quoteId || (APP_DATA.quotes || []).find(q => q.quote === text)?.id || null;
  isSpeechPaused = false;
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 0.95;
  utter.pitch = 1.0;

  meshIsSpeaking = true;
  meshTargetEnergy = 0.75;
  setQuotePlayButtonState(true, text);
  startMeshWaveAnimation();

  utter.onboundary = (e) => {
    if (myRunId !== speechRunId) return;
    const idx = e.charIndex || 0;
    const len = e.charLength || 4;
    const word = text.slice(idx, idx + len).toLowerCase();
    const highToneChars = (word.match(/[eiy]/g) || []).length;
    const lowToneChars = (word.match(/[oau]/g) || []).length;
    const toneRatio = Math.max(0.15, Math.min(0.85, 0.5 + (highToneChars - lowToneChars) * 0.14));
    meshTargetTone = Math.round(toneRatio * (DOT_WAVE_COLS - 1));
    const hasStress = /[!?.]/.test(text.charAt(idx + len)) || len >= 6;
    meshTargetEnergy = Math.min(1.0, 0.45 + len * 0.065 + (hasStress ? 0.2 : 0));
  };

  const stopSpeakingAnim = () => {
    if (myRunId !== speechRunId) return;
    meshIsSpeaking = false;
    isSpeechPaused = false;
    activeSpeechText = '';
    activeSpeechQuoteId = null;
    setQuotePlayButtonState(false, '');
  };
  utter.onend = stopSpeakingAnim;
  utter.onerror = stopSpeakingAnim;

  // 45ms post-cancel delay prevents Safari WebKit from silently dropping the utterance
  speechSpeakDelayTimer = setTimeout(() => {
    speechSpeakDelayTimer = null;
    if (myRunId !== speechRunId) return;
    try { window.speechSynthesis.speak(utter); } catch (_) { stopSpeakingAnim(); }
  }, 45);
}

// Toggle Collapsible Top Header
function toggleHeaderCollapse() {
  const header = document.getElementById('appHeader');
  const btn = document.getElementById('headerCollapseBtn');
  if (!header) return;
  const isCollapsed = header.classList.toggle('collapsed');
  if (btn) btn.setAttribute('aria-expanded', String(!isCollapsed));
}

function updateTimeGreeting() {
  const prefixEl = document.getElementById('homeGreetingPrefix');
  const subEl = document.getElementById('homeWelcomeSub');
  if (!prefixEl && !subEl) return;

  const hour = new Date().getHours();
  let greeting = 'Good evening';
  let sub = 'Unwind and refocus tonight with a 20-min Samurai recharge.';

  if (hour >= 5 && hour < 12) {
    greeting = 'Good morning';
    sub = "Start strong today — let's find your 20-min Samurai recharge.";
  } else if (hour >= 12 && hour < 17) {
    greeting = 'Good afternoon';
    sub = "You've got a busy afternoon. Let's find your 20-min Samurai recharge.";
  }

  if (prefixEl) prefixEl.textContent = greeting;
  if (subEl) subEl.textContent = sub;
}

// Live Status Bar Time
function updateClock() {
  updateTimeGreeting();
  const clockEl = document.getElementById('liveClock');
  if (clockEl) {
    const now = new Date();
    let hours = now.getHours();
    let minutes = now.getMinutes();
    hours = hours % 12 || 12;
    minutes = minutes < 10 ? '0' + minutes : minutes;
    clockEl.textContent = `${hours}:${minutes}`;
  }
}

// Tab Switcher
function isGuestUser() {
  return Boolean(
    currentUser &&
    (currentUser.isGuest === true || currentUser.provider === 'Guest' || currentUser.email === 'guest@happiness.com')
  );
}

function showGuestSignupPrompt(customMsg) {
  const modal = document.getElementById('guestGateModal');
  if (modal) {
    const msgEl = modal.querySelector('.guest-gate-msg');
    if (msgEl) {
      msgEl.textContent = customMsg || 'You are browsing as a Guest. Sign up for a free Samurai account to access Workouts, Exercises, Nutrition, Journal, and the complete app.';
    }
    modal.classList.add('open');
  } else {
    showToast('🔒 Please sign up to access the complete app');
  }
}

function closeGuestGateModal() {
  document.getElementById('guestGateModal')?.classList.remove('open');
}

function goToSignUpFromGuest() {
  closeGuestGateModal();
  const loginScreen = document.getElementById('loginScreen');
  if (loginScreen) loginScreen.classList.remove('hidden');
  switchAuthMode('signup');
}

const ENABLED_TABS = new Set(['home', 'workouts', 'exercises', 'recipes', 'quotes']);

function saveActiveOverlay(payload) {
  try {
    localStorage.setItem('hqx_active_overlay', JSON.stringify(payload));
  } catch (_) { }
}

function clearActiveOverlay() {
  try {
    localStorage.removeItem('hqx_active_overlay');
  } catch (_) { }
}

function restoreActiveOverlay() {
  try {
    const raw = localStorage.getItem('hqx_active_overlay');
    if (!raw) return;
    const ov = JSON.parse(raw);
    if (!ov || !ov.type) return;
    if (ov.type === 'workoutDetail' && ov.id) {
      openWorkout(ov.id);
    } else if (ov.type === 'workoutPlayer' && ov.workoutId) {
      const w = APP_DATA.workouts.find(item => item.id === ov.workoutId);
      if (w) {
        currentWorkout = w;
        currentExerciseIndex = Number(ov.index) || 0;
        startWorkoutFromDetail();
      }
    } else if (ov.type === 'exerciseDetail' && ov.id) {
      openExerciseDetail(ov.id);
    } else if (ov.type === 'recipeDetail' && ov.id) {
      openRecipeDetail(ov.id);
    } else if (ov.type === 'postDetail' && ov.id) {
      openPostDetail(ov.id);
    }
  } catch (_) { }
}

function switchTab(tabName) {
  if (!ENABLED_TABS.has(tabName)) {
    tabName = 'home';
  }
  if (isGuestUser() && tabName !== 'home') {
    showGuestSignupPrompt();
    return;
  }
  currentTab = tabName;
  sessionStorage.setItem('hqx_active_tab', tabName);
  try { localStorage.setItem('hqx_active_tab', tabName); } catch (_) { }
  if (window.history && window.history.replaceState) {
    window.history.replaceState(null, '', `#${tabName}`);
  }
  document.querySelectorAll('.tab-page').forEach(page => page.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(btn => btn.classList.remove('active'));

  const targetPage = document.getElementById(`tab-${tabName}`);
  const targetBtn = document.querySelector(`.nav-item[data-tab="${tabName}"]`);

  if (targetPage) targetPage.classList.add('active');
  if (targetBtn) targetBtn.classList.add('active');

  // Scroll to top of app body
  const appBody = document.querySelector('.app-body');
  if (appBody) appBody.scrollTop = 0;
}

function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getActiveUserStats() {
  if (isGuestUser()) {
    return {
      completedWorkouts: 0,
      totalMinutes: 0,
      totalCalories: 0,
      streakDays: 0,
      streakMinutes: 0,
      streakCalories: 0,
      longestStreak: 0,
      lastCompletedDate: null,
      activityDates: [],
      dailyLogs: {},
      weeklyGoal: 5
    };
  }
  if (currentUser && currentUser.stats) return currentUser.stats;
  return APP_DATA.stats || {};
}

function renderHomeStatsAndStreak() {
  const stats = getActiveUserStats();
  const todayKey = getLocalDateKey(new Date());
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yestKey = getLocalDateKey(yestDate);

  const rawStreak = Number(stats.streakDays) || 0;
  const lastDate = stats.lastCompletedDate || null;
  const streakAlive = rawStreak > 0 && (lastDate === todayKey || lastDate === yestKey);
  const streak = streakAlive ? rawStreak : 0;

  // Compute Active Time & Calories based on active streak days; if streak is incomplete (0), both are 0
  const dailyLogs = (stats.dailyLogs && typeof stats.dailyLogs === 'object') ? stats.dailyLogs : {};
  let mins = 0;
  let cals = 0;
  if (streak > 0) {
    if (typeof stats.streakMinutes === 'number' && typeof stats.streakCalories === 'number') {
      mins = stats.streakMinutes;
      cals = stats.streakCalories;
    } else {
      const anchor = lastDate === todayKey ? new Date() : yestDate;
      for (let i = 0; i < streak; i++) {
        const dt = new Date(anchor);
        dt.setDate(dt.getDate() - i);
        const entry = dailyLogs[getLocalDateKey(dt)];
        if (entry) {
          mins += Number(entry.minutes) || 0;
          cals += Number(entry.calories) || 0;
        }
      }
    }
  }

  const best = Math.max(Number(stats.longestStreak) || 0, streak);
  const weeklyGoal = Number(stats.weeklyGoal) || 5;
  const activitySet = new Set(Array.isArray(stats.activityDates) ? stats.activityDates : []);
  const doneToday = lastDate === todayKey || activitySet.has(todayKey);

  const minEl = document.getElementById('homeStatMinutes');
  const calEl = document.getElementById('homeStatCalories');
  const strEl = document.getElementById('homeStatStreak');
  if (minEl) minEl.textContent = `${mins}m`;
  if (calEl) calEl.textContent = `${cals}`;
  if (strEl) strEl.textContent = `${streak}d`;

  const countEl = document.getElementById('streakCountValue');
  const bestEl = document.getElementById('streakBestValue');
  const weeklyEl = document.getElementById('streakWeeklyText');
  const btnEl = document.getElementById('streakCheckInBtn');
  const stripEl = document.getElementById('streakWeekStrip');

  if (countEl) countEl.textContent = `${streak} ${streak === 1 ? 'Day' : 'Days'} Streak`;
  if (bestEl) bestEl.textContent = `Best ${best}d`;

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let activeThisWeek = 0;
  const pills = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - offset);
    const key = getLocalDateKey(dt);
    const isDone = activitySet.has(key) || (offset === 0 && doneToday);
    if (isDone) activeThisWeek++;
    const isToday = offset === 0;
    pills.push(`
      <div class="streak-day-pill ${isDone ? 'is-done' : ''} ${isToday ? 'is-today' : ''}">
        <span>${dayNames[dt.getDay()].slice(0, 2)}</span>
        <span class="streak-day-dot">${isDone ? '✓' : ''}</span>
      </div>
    `);
  }
  if (stripEl) stripEl.innerHTML = pills.join('');
  if (weeklyEl) weeklyEl.textContent = `${activeThisWeek} / ${weeklyGoal} active days this week`;
  if (btnEl) {
    btnEl.textContent = doneToday ? '✓ Checked In' : 'Check In';
    btnEl.classList.toggle('done', doneToday);
  }
  if (typeof renderNotificationBadge === 'function') {
    renderNotificationBadge();
  }
}

async function checkInDailyStreak() {
  if (isGuestUser()) {
    showGuestSignupPrompt('Sign up for a free Samurai account to track your daily streak.');
    return;
  }
  try {
    const res = await fetch(hqxApi('api.php?route=stats/check-in'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: currentUser?.id || null, email: currentUser?.email || null })
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.stats) {
      if (typeof window.hqxTriggerHaptic === 'function') window.hqxTriggerHaptic('success');
      if (currentUser) {
        currentUser.stats = data.stats;
        persistCurrentUserSession(currentUser);
      } else {
        APP_DATA.stats = data.stats;
      }
      renderHomeStatsAndStreak();
      notifyAdminSync();
      showToast(data.streakIncremented
        ? `🔥 Streak extended to ${data.stats.streakDays} day${data.stats.streakDays === 1 ? '' : 's'}!`
        : '✅ Today is already logged in your Samurai streak!');
    }
  } catch (_) {
    showToast('Could not sync streak right now.');
  }
}

// Render Home Screen
function renderHomeScreen() {
  renderHomeStatsAndStreak();
  // Render Daily Quote
  const quote = Array.isArray(APP_DATA.quotes) ? APP_DATA.quotes[0] : null;
  const quoteContainer = document.getElementById('homeQuote');
  if (quoteContainer && quote) {
    const dotColsHtml = Array.from({ length: DOT_WAVE_COLS }, (_, c) => {
      const activeRows = DOT_BASE_PROFILE[c] || 1;
      const dots = Array.from({ length: DOT_WAVE_ROWS }, (__, r) => {
        const cls = r < activeRows ? 'dot-cell lit' : 'dot-cell';
        return `<span class="${cls}"></span>`;
      }).join('');
      return `<div class="dot-col">${dots}</div>`;
    }).join('');

    quoteContainer.innerHTML = `
      <div class="quote-card quote-player-card" id="homeQuoteCard">
        <div class="quote-player-content">
          <div class="quote-badge">⚡ Daily Samurai Ikigai</div>
          <p class="quote-player-title">"${escapeHtml(quote.quote)}"</p>

          <div class="quote-dot-matrix" id="quoteDotMatrix" onclick="speakQuoteById(${Number(quote.id)})" title="Tap to play audio">
            ${dotColsHtml}
          </div>

          <div class="quote-player-mid">
            <div class="quote-author-badge">
              <img src="assets/author.jpg" alt="${escapeAttr(quote.author)}" class="quote-author-avatar" onerror="this.src='assets/manny.jpg'">
              <div class="quote-author-line">— ${escapeHtml(quote.author)}</div>
            </div>

            <div class="quote-player-actions">
              <button type="button" class="quote-copy-mini" onclick="copyQuoteById(${Number(quote.id)})" title="Copy Quote" aria-label="Copy Quote">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              </button>
              <button type="button" class="quote-play-circle" onclick="speakQuoteById(${Number(quote.id)})" title="Listen" aria-label="Play quote audio">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"><polygon points="7 4 19 12 7 20 7 4"/></svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (quoteContainer) {
    quoteContainer.innerHTML = '';
  }

  // Render Featured Workouts (duplicated for seamless right-to-left auto-scroll)
  const featuredContainer = document.getElementById('featuredWorkoutsList');
  if (featuredContainer) {
    const items = (Array.isArray(APP_DATA.workouts) ? APP_DATA.workouts : []).slice(0, 5);
    const cardsHtml = [...items, ...items].map(workout => {
      const exCount = getWorkoutValidExercises(workout).length;
      return `
      <div class="routine-hero-card" onclick="if(!this.closest('#featuredWorkoutsList')?.dataset.dragged) openWorkout(${Number(workout.id)})">
        <img class="routine-hero-bg" src="${escapeAttr(getWorkoutHeroImage(workout))}" alt="${escapeAttr(workout.title)}" draggable="false" style="object-position: ${getWorkoutCardFocus(workout)};" onerror="this.src='images/${escapeAttr(workout.image)}'">
        <div class="routine-hero-scrim" aria-hidden="true"></div>
        <div class="routine-hero-top">
          <span class="routine-goal-pill">${escapeHtml(workout.goal)}</span>
        </div>
        <div class="routine-hero-meta">
          <span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fde047" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            ${escapeHtml(workout.duration)}
          </span>
          <span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fde047" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>
            ${escapeHtml(workout.calories)}
          </span>
          <span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fde047" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5v11"/><path d="M17.5 6.5v11"/><path d="M3.5 9v6"/><path d="M20.5 9v6"/><path d="M6.5 12h11"/></svg>
            ${exCount} Exercises
          </span>
        </div>
        <div class="routine-hero-bottom">
          <h3 class="routine-hero-title">${escapeHtml(workout.title)}</h3>
          <span class="routine-arrow-btn" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
          </span>
        </div>
      </div>
    `;
    }).join('');
    featuredContainer.innerHTML = cardsHtml;
    enableHorizontalDrag(featuredContainer);
  }
}

function enableHorizontalDrag(el) {
  if (!el || el.dataset.dragInit) return;
  el.dataset.dragInit = '1';
  let isDown = false;
  let isPaused = false;
  let startX = 0;
  let scrollLeft = 0;
  let resumeTimer = null;

  const pauseAuto = () => {
    isPaused = true;
    if (resumeTimer) clearTimeout(resumeTimer);
  };

  const scheduleResume = (delay = 900) => {
    if (resumeTimer) clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => { isPaused = false; }, delay);
  };

  el.addEventListener('mousedown', (e) => {
    isDown = true;
    pauseAuto();
    el.dataset.dragged = '';
    el.classList.add('is-dragging');
    startX = e.pageX - el.offsetLeft;
    scrollLeft = el.scrollLeft;
  });

  const stopDrag = () => {
    if (!isDown) return;
    isDown = false;
    el.classList.remove('is-dragging');
    setTimeout(() => { el.dataset.dragged = ''; }, 40);
    scheduleResume(900);
  };

  el.addEventListener('mouseenter', pauseAuto);
  el.addEventListener('mouseleave', () => {
    stopDrag();
    scheduleResume(300);
  });
  el.addEventListener('mouseup', stopDrag);
  el.addEventListener('touchstart', pauseAuto, { passive: true });
  el.addEventListener('touchend', () => scheduleResume(1100), { passive: true });

  el.addEventListener('mousemove', (e) => {
    if (!isDown) return;
    e.preventDefault();
    const x = e.pageX - el.offsetLeft;
    const walk = x - startX;
    if (Math.abs(walk) > 6) el.dataset.dragged = '1';
    el.scrollLeft = scrollLeft - walk;
  });

  const autoStep = () => {
    if (!isPaused && !isDown && el.offsetParent !== null) {
      const half = el.scrollWidth / 2;
      if (half > 0) {
        el.scrollLeft += 0.55;
        if (el.scrollLeft >= half) {
          el.scrollLeft -= half;
        }
      }
    }
    requestAnimationFrame(autoStep);
  };
  requestAnimationFrame(autoStep);
}

// Render Workouts Screen
let workoutsViewMode = 'grid';
let lastWorkoutGoal = 'all';

function setWorkoutsViewMode(mode) {
  workoutsViewMode = mode === 'list' ? 'list' : 'grid';
  document.querySelectorAll('#workoutsViewToggle .nutrition-view-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === workoutsViewMode);
  });
  renderWorkoutsScreen();
}

function renderWorkoutsScreen(filterGoal = lastWorkoutGoal) {
  const container = document.getElementById('workoutsList');
  if (!container) return;

  lastWorkoutGoal = filterGoal;

  const filtered = filterGoal === 'all'
    ? APP_DATA.workouts
    : APP_DATA.workouts.filter(w => w.goal === filterGoal);

  if (filtered.length === 0) {
    container.innerHTML = `<div class="exercise-empty-state">No routines found for "${escapeHtml(filterGoal)}"</div>`;
    return;
  }

  if (workoutsViewMode === 'list') {
    container.innerHTML = `<div class="recipes-list-view">${filtered.map(workout => `
      <div class="recipe-row-card" onclick="openWorkout(${Number(workout.id)})">
        <img class="recipe-row-thumb" src="${escapeAttr(getWorkoutHeroImage(workout))}" alt="${escapeAttr(workout.title)}" style="object-position: ${getWorkoutCardFocus(workout)};" onerror="this.src='images/${escapeAttr(workout.image)}'">
        <div class="recipe-row-body">
          <span class="recipe-row-cat">${escapeHtml(workout.goal)}</span>
          <div class="recipe-row-title">${escapeHtml(workout.title)}</div>
          <div class="recipe-row-meta">${escapeHtml(workout.duration)} &bull; ${escapeHtml(workout.calories)} &bull; ${getWorkoutValidExercises(workout).length} Exercises</div>
        </div>
        <span class="recipe-row-arrow" aria-hidden="true">&#8250;</span>
      </div>
    `).join('')}</div>`;
    return;
  }

  container.innerHTML = `<div class="recipes-grid-view">${filtered.map(workout => `
    <div class="recipe-thumb-card" onclick="openWorkout(${Number(workout.id)})">
      <div class="recipe-thumb-media">
        <img src="${escapeAttr(getWorkoutHeroImage(workout))}" alt="${escapeAttr(workout.title)}" style="object-position: ${getWorkoutCardFocus(workout)};" onerror="this.src='images/${escapeAttr(workout.image)}'">
        <span class="recipe-thumb-badge">${escapeHtml(workout.goal)}</span>
      </div>
      <div class="recipe-thumb-info">
        <div class="recipe-thumb-title">${escapeHtml(workout.title)}</div>
        <div class="recipe-thumb-meta">${escapeHtml(workout.duration)} &bull; ${escapeHtml(workout.calories)}</div>
      </div>
    </div>
  `).join('')}</div>`;
}

let exercisesViewMode = 'grid';
let lastExerciseBodypart = 'all';
let lastExerciseSearch = '';

function setExercisesViewMode(mode) {
  exercisesViewMode = mode === 'list' ? 'list' : 'grid';
  document.querySelectorAll('#exercisesViewToggle .nutrition-view-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === exercisesViewMode);
  });
  renderExercisesScreen();
}

// Render Exercises Screen (Thumbnail Grid & List View)
function renderExercisesScreen(filterBodypart = lastExerciseBodypart, searchQuery = lastExerciseSearch) {
  const container = document.getElementById('exercisesGrid');
  if (!container) return;

  lastExerciseBodypart = filterBodypart;
  lastExerciseSearch = searchQuery;

  let list = APP_DATA.exercises;
  if (filterBodypart !== 'all') {
    list = list.filter(ex => ex.bodypart.toLowerCase().includes(filterBodypart.toLowerCase()));
  }
  if (searchQuery.trim() !== '') {
    list = list.filter(ex => ex.title.toLowerCase().includes(searchQuery.toLowerCase()) || ex.bodypart.toLowerCase().includes(searchQuery.toLowerCase()));
  }

  if (list.length === 0) {
    container.innerHTML = `<div class="exercise-empty-state">No exercises found matching "${escapeHtml(searchQuery)}"</div>`;
    return;
  }

  if (exercisesViewMode === 'list') {
    container.innerHTML = `<div class="recipes-list-view">${list.map(exercise => `
      <div class="recipe-row-card" onclick="openExerciseDetail(${Number(exercise.id)})">
        <img class="recipe-row-thumb exercise-thumb-img" src="${escapeAttr(getExerciseHeroImage(exercise))}" alt="${escapeAttr(exercise.title)}" style="object-position:${getExerciseImageFocus(exercise)};" onerror="this.src='images/${escapeAttr(exercise.image)}'">
        <div class="recipe-row-body">
          <span class="recipe-row-cat">${escapeHtml(exercise.bodypart)}</span>
          <div class="recipe-row-title">${escapeHtml(exercise.title)}</div>
          <div class="recipe-row-meta">${Number(exercise.sets) || 3} sets &bull; ${escapeHtml(exercise.reps)} reps &bull; ${Number(exercise.rest) || 45}s rest</div>
        </div>
        <span class="recipe-row-arrow" aria-hidden="true">&#8250;</span>
      </div>
    `).join('')}</div>`;
    return;
  }

  container.innerHTML = `<div class="recipes-grid-view">${list.map(exercise => `
    <div class="recipe-thumb-card" onclick="openExerciseDetail(${Number(exercise.id)})">
      <div class="recipe-thumb-media">
        <img class="exercise-thumb-img" src="${escapeAttr(getExerciseHeroImage(exercise))}" alt="${escapeAttr(exercise.title)}" style="object-position:${getExerciseImageFocus(exercise)};" onerror="this.src='images/${escapeAttr(exercise.image)}'">
        <span class="recipe-thumb-badge">${escapeHtml(exercise.bodypart)}</span>
      </div>
      <div class="recipe-thumb-info">
        <div class="recipe-thumb-title">${escapeHtml(exercise.title)}</div>
        <div class="recipe-thumb-meta">${Number(exercise.sets) || 3} sets &bull; ${escapeHtml(exercise.reps)} reps</div>
      </div>
    </div>
  `).join('')}</div>`;
}

let recipesViewMode = 'grid';

function setRecipesViewMode(mode) {
  recipesViewMode = mode === 'list' ? 'list' : 'grid';
  document.querySelectorAll('#recipesViewToggle .nutrition-view-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === recipesViewMode);
  });
  renderRecipesScreen();
}

// Render Recipes Screen (Thumbnail Grid & List View)
function renderRecipesScreen() {
  const container = document.getElementById('recipesList');
  if (!container) return;
  const recipes = Array.isArray(APP_DATA.recipes) ? APP_DATA.recipes : [];

  if (recipesViewMode === 'list') {
    container.innerHTML = `
      <div class="recipes-list-view">
        ${recipes.map(recipe => `
          <div class="recipe-row-card" onclick="openRecipeDetail(${Number(recipe.id)})">
            <img class="recipe-row-thumb" src="images/${escapeAttr(recipe.image)}" alt="${escapeAttr(recipe.title)}" onerror="this.src='images/hero-1.jpg'">
            <div class="recipe-row-body">
              <span class="recipe-row-cat">${escapeHtml(recipe.category)}</span>
              <div class="recipe-row-title">${escapeHtml(recipe.title)}</div>
              <div class="recipe-row-meta">${escapeHtml(recipe.calories)} · ${escapeHtml(recipe.time)} · ${Number(recipe.servings) || 1} Servings</div>
            </div>
            <span class="recipe-row-arrow" aria-hidden="true">›</span>
          </div>
        `).join('')}
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="recipes-grid-view">
      ${recipes.map(recipe => `
        <div class="recipe-thumb-card" onclick="openRecipeDetail(${Number(recipe.id)})">
          <div class="recipe-thumb-media">
            <img src="images/${escapeAttr(recipe.image)}" alt="${escapeAttr(recipe.title)}" onerror="this.src='images/hero-1.jpg'">
            <span class="recipe-thumb-badge">${escapeHtml(recipe.category)}</span>
          </div>
          <div class="recipe-thumb-info">
            <div class="recipe-thumb-title">${escapeHtml(recipe.title)}</div>
            <div class="recipe-thumb-meta">
              <span>${escapeHtml(recipe.calories)}</span>
              <span>·</span>
              <span>${escapeHtml(recipe.time)}</span>
            </div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

let selectedWisdomQuoteId = null;

function selectWisdomQuote(quoteId) {
  selectedWisdomQuoteId = quoteId;
  renderQuotesScreen();
  const appBody = document.querySelector('.app-body');
  if (appBody) appBody.scrollTo({ top: 0, behavior: 'smooth' });
}

// Render Quotes Screen (Yellow Hero Quote Card + Waveform + Feed)
function renderQuotesScreen() {
  const container = document.getElementById('quotesList');
  if (!container) return;
  const quotes = Array.isArray(APP_DATA.quotes) ? APP_DATA.quotes : [];
  if (quotes.length === 0) {
    container.innerHTML = `<p style="font-size:12px;color:var(--text-secondary);">No teachings added yet.</p>`;
    return;
  }

  const featured = quotes.find(q => q.id === selectedWisdomQuoteId) || quotes[0];
  const rest = quotes.filter(q => q.id !== featured.id);
  const waveHeights = [6, 12, 18, 9, 22, 15, 10, 20, 24, 14, 8, 19, 13, 21, 16, 9, 17, 11, 20, 14, 8, 12];
  const waveBarsHtml = waveHeights.map(h => `<span class="wisdom-wave-bar" style="height:${h}px"></span>`).join('');

  const restHtml = rest.map((q, idx) => {
    const qId = Number(q.id);
    return `
      <div class="wisdom-feed-row" data-quote-id="${qId}" onclick="selectWisdomQuote(${qId})" style="cursor:pointer;">
        <button type="button" class="wisdom-feed-icon ${idx === 0 ? 'is-accent' : ''}" onclick="event.stopPropagation(); speakQuoteById(${qId})" title="Listen" aria-label="Listen">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="7 4 19 12 7 20 7 4"/></svg>
        </button>
        <div class="wisdom-feed-body">
          <div class="wisdom-feed-quote">"${escapeHtml(q.quote)}"</div>
          <div class="wisdom-feed-meta">${escapeHtml(q.book || 'Happiness Samurai')}</div>
        </div>
        <button type="button" class="wisdom-feed-copy" onclick="event.stopPropagation(); copyQuoteById(${qId})" title="Copy" aria-label="Copy">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
        </button>
      </div>
    `;
  }).join('');

  const featuredId = Number(featured.id);
  container.innerHTML = `
    <div class="wisdom-hero-yellow">
      <div class="wisdom-hero-top">
        <div class="wisdom-hero-author">
          <img src="assets/author.jpg" alt="${escapeAttr(featured.author)}" onerror="this.src='assets/manny.jpg'">
          <div>
            <strong>${escapeHtml(featured.author || 'Manny Anchan')}</strong>
            <span>${escapeHtml(featured.book || 'Happiness Samurai')}</span>
          </div>
        </div>
        <span class="wisdom-hero-pill">⚡ Daily Ikigai</span>
      </div>

      <p class="wisdom-hero-quote">"${escapeHtml(featured.quote)}"</p>

      <div class="wisdom-wave-pill">
        <button type="button" class="wisdom-wave-play" onclick="speakQuoteById(${featuredId})" title="Listen" aria-label="Play audio">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 19 12 7 20 7 4"/></svg>
        </button>
        <div class="wisdom-wave-bars" onclick="speakQuoteById(${featuredId})">${waveBarsHtml}</div>
        <button type="button" class="wisdom-wave-copy" onclick="copyQuoteById(${featuredId})" title="Copy Quote" aria-label="Copy Quote">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
        </button>
      </div>
    </div>

    <div class="wisdom-feed-section">
      <div class="wisdom-feed-heading">Teachings Feed</div>
      ${restHtml}
    </div>
  `;

  setQuotePlayButtonState(meshIsSpeaking, activeSpeechText);
}

function enableGrabScroll(el) {
  if (!el || el.dataset.grabInit) return;
  el.dataset.grabInit = '1';
  let isDown = false;
  let startX = 0;
  let startScroll = 0;

  el.addEventListener('mousedown', e => {
    isDown = true;
    delete el.dataset.dragged;
    startX = e.pageX;
    startScroll = el.scrollLeft;
    el.classList.add('is-grabbing');
  });

  window.addEventListener('mousemove', e => {
    if (!isDown) return;
    const dx = e.pageX - startX;
    if (Math.abs(dx) > 5) el.dataset.dragged = '1';
    el.scrollLeft = startScroll - dx;
  });

  window.addEventListener('mouseup', () => {
    if (!isDown) return;
    isDown = false;
    el.classList.remove('is-grabbing');
    setTimeout(() => { delete el.dataset.dragged; }, 60);
  });
}

// Render Samurai Journal / Blog Posts Screen (Distinct Horizontal Editorial Story Cards)
function renderPostsScreen() {
  const container = document.getElementById('postsList');
  if (!container) return;
  const posts = Array.isArray(APP_DATA.posts) ? APP_DATA.posts : [];
  if (posts.length === 0) {
    container.innerHTML = `<p style="font-size:12px;color:var(--text-secondary);">No articles published yet.</p>`;
    return;
  }
  container.innerHTML = `
    <div class="journal-carousel" id="journalCarousel">
      ${posts.map(post => `
        <article class="journal-story-card" onclick="if(!this.closest('.journal-carousel')?.dataset.dragged) openPostDetail(${Number(post.id)})">
          <img class="journal-story-bg" src="images/${escapeAttr(post.image)}" alt="${escapeAttr(post.title)}" draggable="false" onerror="this.src='images/hero-1.jpg'">
          <div class="journal-story-scrim" aria-hidden="true"></div>
          <div class="journal-story-top">
            <span class="journal-story-tag">${escapeHtml(post.tag || 'Mindset')}</span>
            <span class="journal-story-date">${escapeHtml(post.date || '')}</span>
          </div>
          <div class="journal-story-bottom">
            <h3 class="journal-story-title">${escapeHtml(post.title)}</h3>
            <span class="journal-story-cta">Read Article ›</span>
          </div>
        </article>
      `).join('')}
    </div>
  `;
  enableGrabScroll(document.getElementById('journalCarousel'));
}

function openPostDetail(id) {
  const post = (APP_DATA.posts || []).find(p => p.id === id);
  if (!post) return;
  const modal = document.getElementById('postDetailModal');
  if (!modal) return;
  document.getElementById('postDetailImg').src = `images/${post.image}`;
  document.getElementById('postDetailTag').textContent = post.tag || 'Mindset';
  document.getElementById('postDetailTitle').textContent = post.title;
  document.getElementById('postDetailDate').textContent = post.date || '';
  document.getElementById('postDetailSummary').textContent = post.summary || '';
  modal.classList.add('active');
  saveActiveOverlay({ type: 'postDetail', id });
}

function closePostDetail() {
  document.getElementById('postDetailModal')?.classList.remove('active');
  clearActiveOverlay();
}

function getExerciseHeroImage(exercise) {
  if (exercise?.image) return `images/${exercise.image}`;
  const idMap = {
    1: 'images/ex-1.jpg',
    2: 'images/ex-2.jpg',
    3: 'images/ex-3.jpg',
    4: 'images/ex-4.jpg',
    5: 'images/ex-5.jpg',
    6: 'images/ex-6.jpg',
    7: 'images/ex-7.jpg',
    8: 'images/ex-8.jpg'
  };
  return idMap[exercise?.id] || 'images/ex-1.jpg';
}

function getWorkoutCardFocus(workout) {
  const hero = getWorkoutHeroImage(workout);
  if (hero.includes('hero-1.jpg')) return 'center 34%';
  if (hero.includes('hero-2.jpg')) return 'center 14%';
  if (hero.includes('hero-3.jpg')) return 'center 34%';
  if (hero.includes('hero-4.jpg')) return 'center 26%';
  if (hero.includes('hero-5.jpg')) return 'center 28%';
  if (hero.includes('hero-6.jpg')) return 'center 38%';
  return 'center 20%';
}

function getExerciseImageFocus(exercise) {
  const img = getExerciseHeroImage(exercise);
  if (img.includes('ex-6.jpg')) return 'center 56%';
  if (img.includes('hero-')) return getWorkoutCardFocus({ image: img.replace(/^images\//, '') });
  return 'center 20%';
}

const EXERCISE_VIDEO_FOCUS = {
  'ex-3':  ['center 38%', 'center 32%'],
  'ex-4':  ['center 20%', 'center 18%'],
  'ex-6':  ['center 92%', 'center 88%'],
  'ex-7':  ['center 22%', 'center 22%'],
  'ex-8':  ['center 36%', 'center 32%'],
  'ex-9':  ['center 10%', 'center 8%'],
  'ex-10': ['center 16%', 'center 14%'],
  'ex-11': ['center 74%', 'center 66%'],
  'ex-12': ['center 30%', 'center 26%']
};

function getExerciseVideoFocus(exercise, isDetailView) {
  const src = String(exercise?.video || exercise?.image || '');
  const key = Object.keys(EXERCISE_VIDEO_FOCUS).find(k => src.includes(k));
  if (key) {
    return EXERCISE_VIDEO_FOCUS[key][isDetailView ? 1 : 0];
  }
  return isDetailView ? 'center 12%' : 'center 18%';
}

function getWorkoutHeroImage(workout) {
  if (workout?.image) return `images/${workout.image}`;
  const idMap = {
    1: 'images/hero-1.jpg',
    2: 'images/hero-2.jpg',
    3: 'images/hero-3.jpg',
    4: 'images/hero-4.jpg',
    5: 'images/hero-5.jpg',
    6: 'images/hero-6.jpg'
  };
  return idMap[workout?.id] || 'images/hero-1.jpg';
}

// Open Full-Bleed Workout Detail Hero Sheet
function openWorkout(workoutId) {
  if (isGuestUser()) {
    showGuestSignupPrompt('Sign up to unlock full Samurai workouts, guided sessions, and the complete app.');
    return;
  }
  const workout = APP_DATA.workouts.find(w => w.id === workoutId);
  if (!workout) return;
  currentWorkout = workout;
  currentExerciseIndex = 0;

  const detailOverlay = document.getElementById('workoutDetailOverlay');
  if (!detailOverlay) {
    startWorkoutFromDetail();
    return;
  }

  const heroBg = document.getElementById('wdHeroBg');
  if (heroBg) {
    heroBg.src = getWorkoutHeroImage(workout);
    heroBg.onerror = () => { heroBg.src = `images/${workout.image}`; };
  }

  const exercises = getWorkoutValidExercises(workout);

  document.getElementById('wdTotalBadge').textContent = `${exercises.length} EXERCISES`;
  document.getElementById('wdTitle').textContent = workout.title;
  document.getElementById('wdSub').textContent = `With Manny Anchan · ${workout.level || 'All Levels'}`;
  document.getElementById('wdTime').textContent = workout.duration || '30 Min';
  document.getElementById('wdCalorie').textContent = String(workout.calories || '250').replace(/\s*kcal/i, '');
  document.getElementById('wdSets').textContent = exercises[0] ? `${exercises[0].sets}×${exercises.length}` : '0×0';

  const listEl = document.getElementById('wdExerciseList');
  if (listEl) {
    listEl.innerHTML = exercises.length > 0
      ? exercises.map(ex => `
      <button type="button" class="wd-ex-row" onclick="openExerciseDetail(${Number(ex.id)})">
        <div class="wd-ex-thumb-wrap">
          <img class="wd-ex-thumb" src="${escapeAttr(getExerciseHeroImage(ex))}" alt="${escapeAttr(ex.title)}" style="object-position:${getExerciseImageFocus(ex)};" onerror="this.src='images/${escapeAttr(ex.image)}'">
        </div>
        <div class="wd-ex-info">
          <div class="wd-ex-name">${escapeHtml(ex.title)}</div>
          <div class="wd-ex-meta">${escapeHtml(ex.bodypart)} · ${Number(ex.rest) || 45}s rest</div>
        </div>
        <span class="wd-ex-pill">${Number(ex.sets) || 3}×${escapeHtml(ex.reps)}</span>
      </button>
    `).join('')
      : '<div style="padding:14px 4px;font-size:13px;color:rgba(255,244,234,0.65);">No exercises assigned to this workout yet.</div>';
  }

  document.getElementById('wdDetailsDrawer')?.classList.remove('open');
  detailOverlay.classList.add('active');
  saveActiveOverlay({ type: 'workoutDetail', id: workoutId });
}

function closeWorkoutDetail() {
  document.getElementById('workoutDetailOverlay')?.classList.remove('active');
  clearActiveOverlay();
}

function toggleWorkoutDetailsDrawer() {
  document.getElementById('wdDetailsDrawer')?.classList.toggle('open');
}

let currentSetIndex = 1;
let totalSetsForExercise = 4;
let playerPhase = 'work'; // 'work' | 'rest' | 'complete'
let restTimerSeconds = 45;
let restTimerInitial = 45;
let restTimerInterval = null;
let sessionStartTimestamp = null;
let sessionLogsByExercise = {};
let sessionNewPrs = [];
let sessionTotalSetsCompleted = 0;
let sessionTotalVolumeKg = 0;
let lastCelebrationSummary = null;
let celebrationConfettiRaf = null;
let lastLoggedSetBanner = '';

function getPrStorageKey() {
  const idPart = currentUser?.id ? `u_${currentUser.id}` : (currentUser?.email ? `e_${String(currentUser.email).toLowerCase()}` : 'guest');
  return `hqx_prs_${idPart}`;
}

function getExercisePrMap() {
  const stats = getActiveUserStats();
  const remoteMap = (stats?.exercisePRs && typeof stats.exercisePRs === 'object') ? stats.exercisePRs : {};
  let localMap = {};
  try {
    const raw = localStorage.getItem(getPrStorageKey());
    if (raw) localMap = JSON.parse(raw) || {};
  } catch (_) { }
  return { ...localMap, ...remoteMap };
}

function getExercisePrRecord(exerciseId) {
  const map = getExercisePrMap();
  return map[String(exerciseId)] || null;
}

function persistLocalExercisePrMap(map) {
  try {
    localStorage.setItem(getPrStorageKey(), JSON.stringify(map));
  } catch (_) { }
}

function parseExerciseDefaultReps(exercise) {
  const raw = String(exercise?.reps || '12').trim();
  const isTimed = /sec|s\b|breath|min/i.test(raw);
  const nums = raw.match(/\d+/g);
  const firstNum = nums ? parseInt(nums[0], 10) : 12;
  const secondNum = nums && nums[1] ? parseInt(nums[1], 10) : firstNum;
  if (isTimed && /breath/i.test(raw)) {
    return { target: firstNum || 10, isTimed: false, workSeconds: 45, unitLabel: 'breaths' };
  }
  if (isTimed) {
    const sec = /min/i.test(raw) ? (firstNum || 1) * 60 : (firstNum || 45);
    return { target: sec, isTimed: true, workSeconds: Math.max(15, Math.min(180, sec)), unitLabel: 'sec' };
  }
  return { target: secondNum || firstNum || 12, isTimed: false, workSeconds: 45, unitLabel: 'reps' };
}

function playCountdownTone(level = 1) {
  const freqMap = { 3: 523.25, 2: 659.25, 1: 783.99, 0: 1046.5 };
  playBeep(freqMap[level] || 660, level === 0 ? 0.35 : 0.14);
  if (typeof window.hqxTriggerHaptic === 'function') {
    window.hqxTriggerHaptic(level === 0 ? 'medium' : 'light');
  }
}

function playVictoryChord() {
  if (!soundEnabled) return;
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
    setTimeout(() => playBeep(freq, 0.34), idx * 120);
  });
}

let activeCoachUtter = null;
let coachSpeakDelayTimer = null;

function stopCoachSpeech() {
  if (coachSpeakDelayTimer) {
    clearTimeout(coachSpeakDelayTimer);
    coachSpeakDelayTimer = null;
  }
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch (_) { }
  }
  activeCoachUtter = null;
}

function speakCoachCue(text, opts = {}) {
  if (!soundEnabled || !text || !('speechSynthesis' in window)) return;
  try {
    if (opts.interrupt !== false) {
      stopCoachSpeech();
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = opts.rate || 1.05;
    utter.pitch = opts.pitch || 1.0;
    utter.volume = 0.95;
    activeCoachUtter = utter;
    // Slight delay after cancel prevents Safari WebKit from swallowing queued cues
    coachSpeakDelayTimer = setTimeout(() => {
      coachSpeakDelayTimer = null;
      if (!soundEnabled || activeCoachUtter !== utter) return;
      try { window.speechSynthesis.speak(utter); } catch (_) { }
    }, 45);
  } catch (_) { }
}

function syncPlayerSoundButtons() {
  const activeSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  const mutedSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
  document.querySelectorAll('.player-sound-btn').forEach(btn => {
    btn.classList.toggle('is-muted', !soundEnabled);
    btn.innerHTML = soundEnabled ? activeSvg : mutedSvg;
  });
}

function startWorkoutFromDetail() {
  if (!currentWorkout) return;
  const validExercises = getWorkoutValidExercises(currentWorkout);
  if (validExercises.length === 0) {
    showToast('⚠️ No exercises assigned to this workout yet');
    return;
  }
  closeWorkoutDetail();
  const player = document.getElementById('workoutPlayer');
  if (!player) return;
  currentSetIndex = 1;
  playerPhase = 'work';
  sessionStartTimestamp = null;
  sessionLogsByExercise = {};
  sessionNewPrs = [];
  sessionTotalSetsCompleted = 0;
  sessionTotalVolumeKg = 0;
  lastLoggedSetBanner = '';
  hidePlayerPhaseOverlays();
  syncPlayerSoundButtons();
  loadCurrentPlayerExercise();
  player.classList.add('active');
}

function hidePlayerPhaseOverlays() {
  clearInterval(restTimerInterval);
  restTimerInterval = null;
  document.getElementById('playerRestView')?.classList.remove('active');
  document.getElementById('playerCelebrationView')?.classList.remove('active');
  const phone = document.getElementById('phoneDevice');
  const screen = document.querySelector('.app-screen');
  if (phone) phone.scrollLeft = 0;
  if (screen) screen.scrollLeft = 0;
  if (celebrationConfettiRaf) {
    cancelAnimationFrame(celebrationConfettiRaf);
    celebrationConfettiRaf = null;
  }
}

function renderPlayerSetDots(exercise) {
  const dotsWrap = document.getElementById('playerSetDots');
  if (!dotsWrap) return;
  const completedCount = (sessionLogsByExercise[exercise.id] || []).length;
  const html = [];
  for (let s = 1; s <= totalSetsForExercise; s++) {
    const isDone = s < currentSetIndex || s <= completedCount;
    const isActive = s === currentSetIndex;
    const cls = isDone ? 'is-done' : (isActive ? 'is-active' : '');
    html.push(`<span class="player-set-dot ${cls}">${isDone ? '✓' : `S${s}`}</span>`);
  }
  dotsWrap.innerHTML = html.join('');

  const prHint = document.getElementById('playerPrHint');
  if (prHint) {
    const pr = getExercisePrRecord(exercise.id);
    if (pr && pr.bestWeight > 0) {
      prHint.textContent = `Set ${currentSetIndex}/${totalSetsForExercise} · PR ${pr.bestWeight}${pr.unit || 'kg'}`;
    } else if (pr && pr.bestReps > 0) {
      prHint.textContent = `Set ${currentSetIndex}/${totalSetsForExercise} · PR ${pr.bestReps}${parseExerciseDefaultReps(exercise).unitLabel === 'sec' ? 's' : ''}`;
    } else {
      prHint.textContent = `Set ${currentSetIndex} of ${totalSetsForExercise}`;
    }
  }

  const doneLabel = document.getElementById('playerCompleteSetLabel');
  if (doneLabel) {
    const validCount = Math.max(1, getWorkoutValidExercises(currentWorkout).length);
    const isFinalSet = currentSetIndex >= totalSetsForExercise && currentExerciseIndex >= validCount - 1;
    doneLabel.textContent = isFinalSet ? 'Finish' : 'Done';
  }

  const repsPillEl = document.getElementById('playerRepsInfo');
  if (repsPillEl) {
    repsPillEl.textContent = `${totalSetsForExercise} × ${exercise.reps}`;
  }
}

function stepPlayerLog(field, delta) {
  const input = document.getElementById(field === 'weight' ? 'playerWeightInput' : 'playerRepsInput');
  if (!input) return;
  const currentVal = parseFloat(input.value) || 0;
  const nextVal = Math.max(field === 'weight' ? 0 : 1, +(currentVal + delta).toFixed(1));
  input.value = String(nextVal);
}

function hydratePlayerLogInputs(exercise) {
  const weightGroup = document.getElementById('playerWeightGroup');
  const weightInput = document.getElementById('playerWeightInput');
  const repsInput = document.getElementById('playerRepsInput');
  const repsUnit = document.getElementById('playerRepsUnit');
  const parsed = parseExerciseDefaultReps(exercise);
  const pr = getExercisePrRecord(exercise.id);
  const sessionList = sessionLogsByExercise[exercise.id] || [];
  const lastInSession = sessionList.length > 0 ? sessionList[sessionList.length - 1] : null;
  const isBodyweight = String(exercise.equipment || '').toLowerCase().includes('bodyweight');

  if (weightGroup) {
    const hideWeight = isBodyweight && !lastInSession?.weight && !(pr?.lastWeight > 0);
    weightGroup.style.display = hideWeight ? 'none' : 'inline-flex';
    document.getElementById('playerRepsGroup')?.classList.toggle('has-weight-divider', !hideWeight);
  }
  if (weightInput) {
    const w = lastInSession ? lastInSession.weight : (pr?.lastWeight ?? (isBodyweight ? 0 : 10));
    weightInput.value = String(w);
  }
  if (repsInput) {
    const r = lastInSession ? lastInSession.reps : (pr?.lastReps || parsed.target);
    repsInput.value = String(r);
  }
  if (repsUnit) {
    repsUnit.textContent = parsed.unitLabel;
  }
}

function formatConciseStepBullets(text) {
  const raw = String(text || '').trim();
  if (!raw) return ['Follow controlled form and steady breathing.'];
  const chunks = raw
    .split(/(?:\.\s+|;\s+)/)
    .map(s => s.replace(/\.+$/, '').trim())
    .filter(Boolean);
  if (chunks.length >= 2) return chunks.slice(0, 4);
  const clauses = raw
    .split(/,\s+(?:then|and|while)\s+|,\s+/)
    .map(s => s.replace(/\.+$/, '').trim())
    .filter(Boolean);
  return clauses.slice(0, 4);
}

function startLoopingVideo(videoEl, src, shouldAutoplay = true, posterUrl = '') {
  if (!videoEl || !src) return;
  videoEl.muted = true;
  videoEl.defaultMuted = true;
  videoEl.loop = true;
  videoEl.autoplay = Boolean(shouldAutoplay);
  videoEl.playsInline = true;
  videoEl.setAttribute('muted', '');
  videoEl.setAttribute('loop', '');
  videoEl.setAttribute('playsinline', '');
  videoEl.setAttribute('webkit-playsinline', '');
  if (posterUrl) {
    videoEl.setAttribute('poster', posterUrl);
  } else {
    videoEl.removeAttribute('poster');
  }
  if (shouldAutoplay) videoEl.setAttribute('autoplay', '');
  else videoEl.removeAttribute('autoplay');
  videoEl.dataset.allowAutoplay = shouldAutoplay ? '1' : '0';

  if (!videoEl.dataset.loopBound) {
    videoEl.dataset.loopBound = '1';
    videoEl.addEventListener('ended', () => {
      if (videoEl.getAttribute('src') && videoEl.style.display !== 'none') {
        const shouldContinue = videoEl.dataset.allowAutoplay === '1' || window.hqxIsTimerRunning;
        if (!shouldContinue) return;
        try { videoEl.currentTime = 0; } catch (_) {}
        videoEl.play().catch(() => {});
      }
    });
    videoEl.addEventListener('loadeddata', () => {
      if (!videoEl.getAttribute('src') || videoEl.style.display === 'none') return;
      const shouldPlay = videoEl.dataset.allowAutoplay === '1' || window.hqxIsTimerRunning;
      if (!shouldPlay && videoEl.currentTime < 0.01) {
        try { videoEl.currentTime = 0.01; } catch (_) {}
      }
    });
    videoEl.addEventListener('canplay', () => {
      if (videoEl.getAttribute('src') && videoEl.style.display !== 'none') {
        const shouldPlay = videoEl.dataset.allowAutoplay === '1' || window.hqxIsTimerRunning;
        if (shouldPlay && videoEl.paused) {
          videoEl.play().catch(() => {});
        } else if (!shouldPlay && !videoEl.paused) {
          videoEl.pause();
        }
      }
    });
  }

  const resolvedSrc = typeof window.hqxResolveMediaUrl === 'function' ? window.hqxResolveMediaUrl(src) : src;
  videoEl.pause();
  videoEl.src = resolvedSrc;
  videoEl.load();
  videoEl.style.display = 'block';
  if (shouldAutoplay) {
    videoEl.play().catch(() => {});
  }
}

function stopLoopingVideo(videoEl) {
  if (!videoEl) return;
  videoEl.pause();
  videoEl.removeAttribute('src');
  videoEl.load();
  videoEl.style.display = 'none';
}

function loadCurrentPlayerExercise(preserveSetIndex = false) {
  if (!currentWorkout) return;
  const validExercises = getWorkoutValidExercises(currentWorkout);
  if (validExercises.length === 0) {
    closeWorkoutPlayer();
    showToast('⚠️ No exercises available for this workout');
    return;
  }
  currentExerciseIndex = Math.max(0, Math.min(validExercises.length - 1, currentExerciseIndex));
  saveActiveOverlay({ type: 'workoutPlayer', workoutId: currentWorkout.id, index: currentExerciseIndex });
  const exercise = validExercises[currentExerciseIndex];

  if (!preserveSetIndex) {
    currentSetIndex = 1;
  }
  totalSetsForExercise = Math.max(1, parseInt(exercise.sets, 10) || 3);
  currentSetIndex = Math.max(1, Math.min(totalSetsForExercise, currentSetIndex));
  playerPhase = 'work';
  hidePlayerPhaseOverlays();

  const parsedRep = parseExerciseDefaultReps(exercise);
  const restSecs = Math.max(10, parseInt(exercise.rest, 10) || 45);

  document.getElementById('playerTitle').textContent = currentWorkout.title;
  document.getElementById('playerExerciseTitle').textContent = exercise.title;
  document.getElementById('playerExerciseSub').textContent = `Exercise ${currentExerciseIndex + 1} of ${validExercises.length} · ${exercise.bodypart}`;

  const playerImg = document.getElementById('playerImg');
  const playerVideo = document.getElementById('playerHeroVideo');
  const demoCanvas = document.getElementById('playerDemoCanvas');
  const badgeEl = document.getElementById('playerDemoBadge');
  const badgeTextEl = document.getElementById('playerDemoBadgeText');
  if (demoCanvas) demoCanvas.style.display = 'none';
  stopPlayerDemo();

  if (playerVideo && exercise.video) {
    // Stay paused at frame 0 until user starts the Samurai Routine timer; provide poster for Safari
    startLoopingVideo(playerVideo, exercise.video, false, getExerciseHeroImage(exercise));
    playerVideo.style.setProperty('object-position', getExerciseVideoFocus(exercise, false), 'important');
    if (playerImg) playerImg.style.display = 'none';
    if (badgeEl && badgeTextEl) {
      badgeTextEl.textContent = 'READY · TAP PLAY';
      badgeEl.style.display = 'inline-flex';
    }
  } else {
    stopLoopingVideo(playerVideo);
    if (playerImg) {
      playerImg.src = getExerciseHeroImage(exercise);
      playerImg.onerror = () => { playerImg.src = `images/${exercise.image}`; };
      playerImg.style.setProperty('object-position', getExerciseImageFocus(exercise), 'important');
      playerImg.style.opacity = '0.90';
      playerImg.style.display = 'block';
    }
    if (badgeEl && badgeTextEl) {
      badgeTextEl.textContent = 'READY · TAP PLAY';
      badgeEl.style.display = 'inline-flex';
    }
  }

  const instEl = document.getElementById('playerInstructions');
  const tipEl = document.getElementById('playerTips');
  const timeEl = document.getElementById('playerWorkoutTime');
  const conciseBullets = formatConciseStepBullets(exercise.instructions);
  if (instEl) instEl.textContent = conciseBullets.slice(0, 2).join(' · ') + '.';
  if (tipEl) tipEl.textContent = exercise.tips ? `Tip: ${exercise.tips.replace(/\.+$/, '')}.` : '';
  if (timeEl) timeEl.textContent = `${parseInt(currentWorkout.duration, 10) || 30}m · ${restSecs}s Rest`;

  hydratePlayerLogInputs(exercise);
  renderPlayerSetDots(exercise);
  resetTimer(parsedRep.workSeconds);
}

function togglePlayerGuide(forceOpen) {
  const drawer = document.getElementById('playerGuideDrawer');
  const chevBtn = document.querySelector('.player-chevron-btn');
  if (!drawer) return;
  const open = typeof forceOpen === 'boolean' ? forceOpen : !drawer.classList.contains('open');
  drawer.classList.toggle('open', open);
  if (chevBtn) chevBtn.classList.toggle('rotated', open);
}

function closeWorkoutPlayer() {
  pauseTimer();
  hidePlayerPhaseOverlays();
  stopCoachSpeech();
  stopPlayerDemo();
  stopLoopingVideo(document.getElementById('playerHeroVideo'));
  const player = document.getElementById('workoutPlayer');
  if (player) player.classList.remove('active');
  clearActiveOverlay();
}

window.hqxIsTimerRunning = false;

window.isExerciseTimerActive = function () {
  return Boolean(isTimerRunning);
};

function syncPlayerVideoWithTimer(state) {
  const playerVideo = document.getElementById('playerHeroVideo');
  const badgeEl = document.getElementById('playerDemoBadge');
  const badgeTextEl = document.getElementById('playerDemoBadgeText');
  const hasVideo = Boolean(playerVideo && playerVideo.getAttribute('src'));

  if (hasVideo) {
    if (state === 'start') {
      playerVideo.play().catch(() => {});
    } else if (state === 'pause') {
      playerVideo.pause();
    } else if (state === 'reset') {
      playerVideo.pause();
      try { playerVideo.currentTime = 0; } catch (_) {}
    }
  }

  if (badgeEl && badgeTextEl) {
    badgeEl.style.display = 'inline-flex';
    if (state === 'start') {
      badgeTextEl.textContent = hasVideo ? 'LIVE DEMO · ACTIVE' : 'ACTIVE';
    } else if (state === 'reset') {
      badgeTextEl.textContent = 'READY · TAP PLAY';
    } else {
      badgeTextEl.textContent = 'PAUSED';
    }
  }
}

// Timer Controls
function resetTimer(seconds = 45) {
  pauseTimer();
  timerSeconds = seconds;
  timerInitial = seconds;
  syncPlayerVideoWithTimer('reset');
  updateTimerDisplay();
}

function toggleTimer() {
  unlockSafariMedia();
  if (isTimerRunning) {
    pauseTimer();
  } else {
    startTimer();
  }
}

function setPlayerIconState(running) {
  const player = document.getElementById('workoutPlayer');
  const playBtnIcon = document.getElementById('playBtnIcon');
  if (player) player.classList.toggle('is-running', running);
  window.hqxIsTimerRunning = Boolean(running);
  if (!playBtnIcon) return;
  playBtnIcon.innerHTML = running
    ? '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>'
    : '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 20 12 7 20 7 4"/></svg>';
}

function startTimer(opts = {}) {
  if (isTimerRunning) return;
  if (!sessionStartTimestamp) sessionStartTimestamp = Date.now();
  playerPhase = 'work';
  isTimerRunning = true;
  setPlayerIconState(true);
  syncPlayerVideoWithTimer('start');
  updateTimerDisplay();
  playBeep(880, 0.18);

  const exerciseId = currentWorkout?.exerciseIds?.[currentExerciseIndex];
  const exercise = APP_DATA.exercises.find(e => e.id === exerciseId) || APP_DATA.exercises[0];
  if (!opts.silentCue && exercise) {
    const startCue = currentSetIndex === 1
      ? `Begin ${exercise.title}. Set 1 of ${totalSetsForExercise}.`
      : `Set ${currentSetIndex} of ${totalSetsForExercise}. Stay sharp.`;
    speakCoachCue(startCue);
  }

  const halfwayPoint = Math.floor(timerInitial / 2);

  timerInterval = setInterval(() => {
    timerSeconds--;
    updateTimerDisplay();

    if (timerInitial >= 20 && timerSeconds === halfwayPoint) {
      playBeep(700, 0.12);
      speakCoachCue('Halfway there. Keep your form disciplined.');
    }

    if (timerSeconds <= 3 && timerSeconds > 0) {
      playCountdownTone(timerSeconds);
      speakCoachCue(String(timerSeconds), { rate: 1.25 });
    }

    if (timerSeconds <= 0) {
      completeCurrentSet({ fromTimer: true });
    }
  }, 1000);
}

function pauseTimer() {
  isTimerRunning = false;
  clearInterval(timerInterval);
  setPlayerIconState(false);
  syncPlayerVideoWithTimer('pause');
}

function updateTimerDisplay() {
  const numberEl = document.getElementById('timerNumber');
  if (numberEl) {
    const mins = Math.floor(timerSeconds / 60);
    const secs = timerSeconds % 60;
    numberEl.textContent = `${String(mins).padStart(2, '0')} : ${String(secs).padStart(2, '0')}`;
  }
  const fillEl = document.getElementById('playerProgressFill');
  if (fillEl) {
    const total = timerInitial > 0 ? timerInitial : 45;
    const elapsedPct = Math.max(0, Math.min(100, ((total - timerSeconds) / total) * 100));
    const displayPct = isTimerRunning ? Math.max(3, elapsedPct) : elapsedPct;
    fillEl.style.width = `${displayPct}%`;
  }
}

function recordCurrentSetPerformance(exercise) {
  const weight = Math.max(0, parseFloat(document.getElementById('playerWeightInput')?.value) || 0);
  const parsedDef = parseExerciseDefaultReps(exercise);
  const reps = Math.max(1, parseInt(document.getElementById('playerRepsInput')?.value, 10) || parsedDef.target || 10);
  const vol = weight > 0 ? +(weight * reps).toFixed(1) : 0;

  const prMap = getExercisePrMap();
  const prevPr = prMap[String(exercise.id)] || null;
  const beatWeight = prevPr ? (weight > (Number(prevPr.bestWeight) || 0)) : (weight > 0);
  const beatRepsWithoutWeight = prevPr ? (weight === 0 && (Number(prevPr.bestWeight) || 0) === 0 && reps > (Number(prevPr.bestReps) || 0)) : false;
  const beatVol = prevPr ? (weight > 0 && vol > (Number(prevPr.bestVolume) || 0)) : false;
  const isNewPr = Boolean(prevPr && (beatWeight || beatVol || beatRepsWithoutWeight));

  const nextRecord = {
    exerciseId: exercise.id,
    title: exercise.title,
    bestWeight: Math.max(Number(prevPr?.bestWeight) || 0, weight),
    bestReps: Math.max(Number(prevPr?.bestReps) || 0, reps),
    bestVolume: Math.max(Number(prevPr?.bestVolume) || 0, vol || reps),
    est1RM: weight > 0 ? +(Math.max(Number(prevPr?.est1RM) || 0, weight * (1 + reps / 30))).toFixed(1) : 0,
    lastWeight: weight,
    lastReps: reps,
    unit: 'kg',
    updatedAt: new Date().toISOString()
  };

  prMap[String(exercise.id)] = nextRecord;
  persistLocalExercisePrMap(prMap);
  if (currentUser) {
    if (!currentUser.stats) currentUser.stats = getActiveUserStats();
    currentUser.stats.exercisePRs = prMap;
    if (localStorage.getItem('samurai_user') !== null) {
      localStorage.setItem('samurai_user', JSON.stringify(currentUser));
    } else if (sessionStorage.getItem('samurai_user') !== null) {
      sessionStorage.setItem('samurai_user', JSON.stringify(currentUser));
    }
  } else {
    if (!APP_DATA.stats) APP_DATA.stats = {};
    APP_DATA.stats.exercisePRs = prMap;
  }

  if (!sessionLogsByExercise[exercise.id]) sessionLogsByExercise[exercise.id] = [];
  sessionLogsByExercise[exercise.id].push({
    set: currentSetIndex,
    weight,
    reps,
    volume: vol,
    isNewPr
  });
  sessionTotalSetsCompleted += 1;
  sessionTotalVolumeKg += vol;

  if (isNewPr) {
    const label = weight > 0 ? `${exercise.title}: ${weight}kg × ${reps}` : `${exercise.title}: ${reps} ${parsedDef.unitLabel}`;
    const existingIdx = sessionNewPrs.findIndex(p => p.exerciseId === exercise.id);
    const entry = { exerciseId: exercise.id, title: exercise.title, label };
    if (existingIdx >= 0) sessionNewPrs[existingIdx] = entry;
    else sessionNewPrs.push(entry);
  }

  lastLoggedSetBanner = weight > 0
    ? `Logged Set ${currentSetIndex}: ${weight} kg × ${reps} reps`
    : `Logged Set ${currentSetIndex}: ${reps} ${parsedDef.unitLabel}`;

  // Background best-effort set sync for signed-in users
  if (!isGuestUser()) {
    fetch(hqxApi('api.php?route=stats/log-set'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: currentUser?.id || null,
        email: currentUser?.email || null,
        exerciseId: exercise.id,
        title: exercise.title,
        weight,
        reps,
        unit: 'kg'
      })
    }).catch(() => { });
  }

  return { weight, reps, isNewPr, parsedDef };
}

function completeCurrentSet(opts = {}) {
  if (!currentWorkout) return;
  const validExercises = getWorkoutValidExercises(currentWorkout);
  if (validExercises.length === 0) {
    closeWorkoutPlayer();
    return;
  }
  if (!sessionStartTimestamp) sessionStartTimestamp = Date.now();
  pauseTimer();

  currentExerciseIndex = Math.max(0, Math.min(validExercises.length - 1, currentExerciseIndex));
  const exercise = validExercises[currentExerciseIndex];
  const { isNewPr } = recordCurrentSetPerformance(exercise);

  playCountdownTone(0);
  if (typeof window.hqxTriggerHaptic === 'function') {
    window.hqxTriggerHaptic(isNewPr ? 'success' : 'medium');
  }
  if (isNewPr) {
    showToast('🏆 New Personal Best Logged!');
  } else if (!opts.fromTimer) {
    showToast(`✓ Set ${currentSetIndex} of ${totalSetsForExercise} Complete`);
  }

  const hasMoreSets = currentSetIndex < totalSetsForExercise;
  const hasMoreExercises = currentExerciseIndex < validExercises.length - 1;

  if (!hasMoreSets && !hasMoreExercises) {
    completeWorkoutSession();
    return;
  }

  const restSecs = Math.max(10, parseInt(exercise.rest, 10) || 45);
  startRestPhase({
    seconds: restSecs,
    isExerciseSwitch: !hasMoreSets,
    isNewPr,
    currentExercise: exercise
  });
}

function getNextTargetInfo(isExerciseSwitch) {
  const validExercises = getWorkoutValidExercises(currentWorkout);
  if (isExerciseSwitch) {
    const nextIdx = Math.min(validExercises.length - 1, currentExerciseIndex + 1);
    const nextEx = validExercises[nextIdx] || APP_DATA.exercises[0];
    const pr = getExercisePrRecord(nextEx.id);
    const meta = pr && pr.bestWeight > 0
      ? `${nextEx.sets}×${nextEx.reps} · PR: ${pr.bestWeight}kg`
      : `${nextEx.sets} Sets · ${nextEx.reps} Reps`;
    return {
      kicker: 'NEXT EXERCISE',
      title: nextEx.title,
      meta,
      image: getExerciseHeroImage(nextEx),
      fallbackImg: `images/${nextEx.image}`,
      voiceTarget: nextEx.title
    };
  }
  const ex = validExercises[currentExerciseIndex] || APP_DATA.exercises[0];
  const nextSetNum = currentSetIndex + 1;
  return {
    kicker: 'NEXT SET',
    title: `Set ${nextSetNum} of ${totalSetsForExercise} · ${ex.title}`,
    meta: `${ex.reps} Reps · Focus on controlled tempo`,
    image: getExerciseHeroImage(ex),
    fallbackImg: `images/${ex.image}`,
    voiceTarget: `Set ${nextSetNum} of ${ex.title}`
  };
}

let pendingRestSwitchExercise = false;

function startRestPhase({ seconds, isExerciseSwitch, isNewPr, currentExercise }) {
  playerPhase = 'rest';
  pendingRestSwitchExercise = Boolean(isExerciseSwitch);
  restTimerInitial = Math.max(5, Number(seconds) || 45);
  restTimerSeconds = restTimerInitial;

  const restView = document.getElementById('playerRestView');
  const nextInfo = getNextTargetInfo(isExerciseSwitch);

  document.getElementById('playerRestBadge').textContent = isExerciseSwitch ? 'NEXT EXERCISE PREP' : 'SAMURAI RECOVERY · REST';
  const prBanner = document.getElementById('playerRestPrBanner');
  if (prBanner) prBanner.style.display = isNewPr ? 'inline-flex' : 'none';
  document.getElementById('playerRestLoggedChip').textContent = lastLoggedSetBanner || `Set ${currentSetIndex} Completed`;

  const imgEl = document.getElementById('playerRestNextImg');
  if (imgEl) {
    imgEl.src = nextInfo.image;
    imgEl.onerror = () => { imgEl.src = nextInfo.fallbackImg; };
  }
  document.getElementById('playerRestNextKicker').textContent = nextInfo.kicker;
  document.getElementById('playerRestNextTitle').textContent = nextInfo.title;
  document.getElementById('playerRestNextMeta').textContent = nextInfo.meta;

  updateRestTimerDisplay();
  restView?.classList.add('active');
  syncPlayerSoundButtons();

  const speechText = isNewPr
    ? `New personal best! Rest ${restTimerSeconds} seconds. Up next: ${nextInfo.voiceTarget}.`
    : `Rest ${restTimerSeconds} seconds. Up next: ${nextInfo.voiceTarget}.`;
  speakCoachCue(speechText);

  clearInterval(restTimerInterval);
  restTimerInterval = setInterval(() => {
    restTimerSeconds--;
    updateRestTimerDisplay();

    if (restTimerSeconds === 4) {
      speakCoachCue(`3, 2, 1. Switch to ${nextInfo.voiceTarget}`, { rate: 1.15 });
    } else if (restTimerSeconds <= 3 && restTimerSeconds > 0) {
      playCountdownTone(restTimerSeconds);
    }

    if (restTimerSeconds <= 0) {
      skipRestPhase(true);
    }
  }, 1000);
}

function updateRestTimerDisplay() {
  const numEl = document.getElementById('playerRestTimer');
  if (numEl) {
    const mins = Math.floor(Math.max(0, restTimerSeconds) / 60);
    const secs = Math.max(0, restTimerSeconds) % 60;
    numEl.textContent = `${String(mins).padStart(2, '0')} : ${String(secs).padStart(2, '0')}`;
  }
  const ring = document.getElementById('playerRestRingCircle');
  if (ring) {
    const circumference = 439.82;
    const total = Math.max(1, restTimerInitial);
    const remainingRatio = Math.max(0, Math.min(1, restTimerSeconds / total));
    ring.style.strokeDashoffset = String((circumference * (1 - remainingRatio)).toFixed(2));
  }
}

function addRestSeconds(extra = 15) {
  if (playerPhase !== 'rest') return;
  restTimerSeconds += extra;
  restTimerInitial = Math.max(restTimerInitial, restTimerSeconds);
  updateRestTimerDisplay();
  playBeep(680, 0.12);
  showToast(`+${extra}s Rest Added`);
}

function skipRestPhase(autoFromZero = false) {
  if (playerPhase !== 'rest') return;
  if (!autoFromZero) unlockSafariMedia();
  clearInterval(restTimerInterval);
  restTimerInterval = null;
  document.getElementById('playerRestView')?.classList.remove('active');

  const validCount = Math.max(1, getWorkoutValidExercises(currentWorkout).length);
  if (pendingRestSwitchExercise) {
    currentExerciseIndex = Math.min(validCount - 1, currentExerciseIndex + 1);
    currentSetIndex = 1;
    loadCurrentPlayerExercise(false);
  } else {
    currentSetIndex = Math.min(totalSetsForExercise, currentSetIndex + 1);
    loadCurrentPlayerExercise(true);
  }

  startTimer({ silentCue: Boolean(autoFromZero) });
}

function nextExercise() {
  if (!currentWorkout) return;
  hidePlayerPhaseOverlays();
  const validCount = getWorkoutValidExercises(currentWorkout).length;
  if (currentExerciseIndex < validCount - 1) {
    currentExerciseIndex++;
    currentSetIndex = 1;
    loadCurrentPlayerExercise(false);
    showToast(`Next: ${document.getElementById('playerExerciseTitle').textContent}`);
  } else {
    completeWorkoutSession();
  }
}

function prevExercise() {
  if (!currentWorkout) return;
  hidePlayerPhaseOverlays();
  if (currentSetIndex > 1) {
    currentSetIndex--;
    loadCurrentPlayerExercise(true);
  } else if (currentExerciseIndex > 0) {
    currentExerciseIndex--;
    currentSetIndex = 1;
    loadCurrentPlayerExercise(false);
  }
}

async function completeWorkoutSession() {
  if (!currentWorkout) return;
  pauseTimer();
  hidePlayerPhaseOverlays();
  playerPhase = 'complete';
  clearActiveOverlay();

  const mins = parseInt(currentWorkout.duration, 10) || 20;
  const cals = parseInt(currentWorkout.calories, 10) || 150;
  const actualElapsedSec = sessionStartTimestamp ? Math.max(1, Math.round((Date.now() - sessionStartTimestamp) / 1000)) : mins * 60;

  const exerciseLogs = Object.keys(sessionLogsByExercise).map(exIdStr => {
    const setsArr = sessionLogsByExercise[exIdStr] || [];
    const exObj = APP_DATA.exercises.find(e => String(e.id) === String(exIdStr));
    const maxVolEntry = setsArr.reduce((best, cur) => ((cur.weight * cur.reps) >= (best.weight * best.reps) ? cur : best), setsArr[0] || { weight: 0, reps: 10 });
    return {
      exerciseId: Number(exIdStr) || exIdStr,
      title: exObj?.title || 'Exercise',
      weight: maxVolEntry.weight || 0,
      reps: maxVolEntry.reps || 10,
      setsCompleted: setsArr.length,
      unit: 'kg'
    };
  });

  if (!isGuestUser()) {
    try {
      const res = await fetch(hqxApi('api.php?route=stats/complete-workout'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          minutes: mins,
          calories: cals,
          workoutId: currentWorkout.id,
          workoutTitle: currentWorkout.title,
          setsCompleted: sessionTotalSetsCompleted,
          totalVolume: Math.round(sessionTotalVolumeKg),
          prsCount: sessionNewPrs.length,
          exerciseLogs,
          userId: currentUser?.id || null,
          email: currentUser?.email || null
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.stats) {
          if (currentUser) {
            currentUser.stats = data.stats;
            persistCurrentUserSession(currentUser);
          } else {
            APP_DATA.stats = data.stats;
          }
        }
      }
    } catch (_) { }
  }

  renderHomeStatsAndStreak();
  if (typeof renderNotificationBadge === 'function') renderNotificationBadge();
  notifyAdminSync();

  showWorkoutCelebrationScreen({
    workoutTitle: currentWorkout.title,
    minutes: mins,
    calories: cals,
    actualElapsedSec
  });
}

function showWorkoutCelebrationScreen({ workoutTitle, minutes, calories, actualElapsedSec }) {
  const celView = document.getElementById('playerCelebrationView');
  if (!celView) {
    closeWorkoutPlayer();
    return;
  }
  const stats = getActiveUserStats();
  const streak = Math.max(1, Number(stats?.streakDays) || (isGuestUser() ? 1 : 0));
  const bestStreak = Math.max(streak, Number(stats?.longestStreak) || streak);
  const totalSets = Math.max(sessionTotalSetsCompleted, currentWorkout?.exerciseIds?.length || 1);
  const elapsedMin = Math.floor(actualElapsedSec / 60);
  const elapsedRemSec = actualElapsedSec % 60;
  const elapsedLabel = elapsedMin > 0 ? `${elapsedMin}m ${elapsedRemSec}s timer` : `${elapsedRemSec}s active timer`;
  const volText = sessionTotalVolumeKg > 0
    ? `${Math.round(sessionTotalVolumeKg).toLocaleString()} kg lifted`
    : `${currentWorkout?.exerciseIds?.length || 1} Exercises Completed`;

  document.getElementById('celWorkoutTitle').textContent = workoutTitle;
  document.getElementById('celSubtitle').textContent = sessionNewPrs.length > 0
    ? `Forged ${sessionNewPrs.length} new Personal Best${sessionNewPrs.length > 1 ? 's' : ''} today!`
    : 'Disciplined movement strengthens mind, body & Ikigai.';
  document.getElementById('celMinutes').textContent = `${minutes} Min`;
  document.getElementById('celElapsedSub').textContent = elapsedLabel;
  document.getElementById('celCalories').textContent = `${calories} kcal`;
  document.getElementById('celStreak').textContent = `🔥 ${streak} ${streak === 1 ? 'Day' : 'Days'}`;
  document.getElementById('celStreakBest').textContent = `Best ${bestStreak}d`;
  document.getElementById('celSets').textContent = `${totalSets} Set${totalSets === 1 ? '' : 's'}`;
  document.getElementById('celVolume').textContent = volText;

  const prBox = document.getElementById('celPrBox');
  const prList = document.getElementById('celPrList');
  if (prBox && prList) {
    if (sessionNewPrs.length > 0) {
      prBox.style.display = 'block';
      prList.innerHTML = sessionNewPrs.map(p => `<div>• ${p.label}</div>`).join('');
    } else {
      prBox.style.display = 'none';
    }
  }

  lastCelebrationSummary = {
    workoutTitle,
    minutes,
    calories,
    streak,
    bestStreak,
    totalSets,
    volText,
    userName: currentUser?.name || 'Samurai Athlete'
  };

  celView.classList.add('active');
  startCelebrationConfetti();
  playVictoryChord();
  speakCoachCue(`Workout complete! ${minutes} minutes, ${calories} calories, ${streak} day streak. Outstanding discipline!`);
}

function startCelebrationConfetti() {
  const canvas = document.getElementById('celebrationConfettiCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rect = canvas.parentElement?.getBoundingClientRect() || { width: 375, height: 812 };
  canvas.width = Math.max(300, Math.round(rect.width));
  canvas.height = Math.max(400, Math.round(rect.height));

  const colors = ['#fde047', '#facc15', '#fef08a', '#fb923c', '#ffffff'];
  const particles = Array.from({ length: 48 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * -canvas.height,
    vx: (Math.random() - 0.5) * 1.4,
    vy: 1.4 + Math.random() * 2.2,
    size: 3 + Math.random() * 4.5,
    rot: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 0.12,
    color: colors[Math.floor(Math.random() * colors.length)],
    alpha: 0.65 + Math.random() * 0.35
  }));

  const tick = () => {
    const view = document.getElementById('playerCelebrationView');
    if (!view || !view.classList.contains('active')) {
      celebrationConfettiRaf = null;
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vRot;
      if (p.y > canvas.height + 12) {
        p.y = -10;
        p.x = Math.random() * canvas.width;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    });
    celebrationConfettiRaf = requestAnimationFrame(tick);
  };
  if (celebrationConfettiRaf) cancelAnimationFrame(celebrationConfettiRaf);
  celebrationConfettiRaf = requestAnimationFrame(tick);
}

function buildAchievementCanvasBlob() {
  return new Promise(resolve => {
    const info = lastCelebrationSummary || {
      workoutTitle: 'Samurai Training Session',
      minutes: 30,
      calories: 250,
      streak: 1,
      bestStreak: 1,
      totalSets: 9,
      volText: 'Workout Completed',
      userName: currentUser?.name || 'Samurai Athlete'
    };
    const c = document.createElement('canvas');
    c.width = 720;
    c.height = 900;
    const ctx = c.getContext('2d');
    if (!ctx) return resolve(null);

    const grad = ctx.createLinearGradient(0, 0, 0, 900);
    grad.addColorStop(0, '#22170e');
    grad.addColorStop(0.5, '#110c09');
    grad.addColorStop(1, '#070504');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 900);

    // Gold border frame
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 28, 664, 844);

    // Header
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 22px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HAPPYU · HAPPINESS SAMURAI', 360, 108);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px Outfit, sans-serif';
    ctx.fillText('SESSION COMPLETE', 360, 178);

    ctx.fillStyle = 'rgba(255,244,234,0.85)';
    ctx.font = '26px Outfit, sans-serif';
    ctx.fillText(info.workoutTitle.slice(0, 34), 360, 232);

    // Streak Hero
    ctx.fillStyle = 'rgba(253, 224, 71, 0.14)';
    ctx.fillRect(90, 290, 540, 128);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(90, 290, 540, 128);

    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 46px Outfit, sans-serif';
    ctx.fillText(`🔥 ${info.streak} Day Streak`, 360, 355);
    ctx.fillStyle = 'rgba(255,244,234,0.75)';
    ctx.font = '20px Outfit, sans-serif';
    ctx.fillText(`Best Streak: ${info.bestStreak}d · ${info.userName}`, 360, 395);

    // KPI boxes
    const boxes = [
      { label: 'TOTAL TIME', val: `${info.minutes} Min`, x: 90, y: 455 },
      { label: 'CALORIES BURNT', val: `${info.calories} kcal`, x: 380, y: 455 },
      { label: 'SETS LOGGED', val: `${info.totalSets} Sets`, x: 90, y: 615 },
      { label: 'PROGRESS', val: info.volText.slice(0, 20), x: 380, y: 615 }
    ];
    boxes.forEach(b => {
      ctx.fillStyle = 'rgba(255,238,222,0.08)';
      ctx.fillRect(b.x, b.y, 250, 130);
      ctx.strokeStyle = 'rgba(255,228,204,0.22)';
      ctx.strokeRect(b.x, b.y, 250, 130);
      ctx.fillStyle = 'rgba(255,244,234,0.68)';
      ctx.font = '16px Outfit, sans-serif';
      ctx.fillText(b.label, b.x + 125, b.y + 42);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px Outfit, sans-serif';
      ctx.fillText(b.val, b.x + 125, b.y + 92);
    });

    ctx.fillStyle = 'rgba(253, 224, 71, 0.9)';
    ctx.font = '20px Outfit, sans-serif';
    ctx.fillText('Train Body · Quiet Mind · Unlock Your Ikigai', 360, 825);

    c.toBlob(blob => resolve(blob), 'image/png');
  });
}

async function downloadAchievementCard() {
  const blob = await buildAchievementCanvasBlob();
  if (!blob) {
    showToast('Could not generate Victory Card right now.');
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `happyu-samurai-victory-${getLocalDateKey()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast('Victory Card PNG downloaded!');
}

async function shareWorkoutAchievement() {
  const info = lastCelebrationSummary;
  if (!info) return;
  const shareText = `🔥 Completed "${info.workoutTitle}" on HappyU · Happiness Samurai!\n⏱ ${info.minutes} Min · ⚡ ${info.calories} kcal · 🔥 ${info.streak}-Day Streak · 💪 ${info.totalSets} Sets (${info.volText})`;

  if (navigator.share) {
    try {
      const blob = await buildAchievementCanvasBlob();
      if (blob && typeof File !== 'undefined') {
        const file = new File([blob], 'samurai-victory.png', { type: 'image/png' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ title: 'Samurai Workout Complete!', text: shareText, files: [file] });
          showToast('Achievement Shared!');
          return;
        }
      }
      await navigator.share({ title: 'Samurai Workout Complete!', text: shareText, url: window.location.origin });
      showToast('Achievement Shared!');
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  try {
    await navigator.clipboard.writeText(shareText);
    showToast('Achievement summary copied to clipboard!');
  } catch (_) {
    await downloadAchievementCard();
  }
}

function finishCelebrationAndClose() {
  closeWorkoutPlayer();
}

// Exercise Detail Modal
function openExerciseDetail(id) {
  const exercise = APP_DATA.exercises.find(e => e.id === id);
  if (!exercise) return;

  const detailModal = document.getElementById('exerciseDetailModal');
  if (!detailModal) return;

  const detailImg = document.getElementById('detailImg');
  const detailVideo = document.getElementById('detailHeroVideo');
  const detailCanvas = document.getElementById('detailDemoCanvas');
  const detailCue = document.getElementById('detailDemoCue');
  const detailCueText = document.getElementById('detailDemoCueText');
  if (detailCanvas) detailCanvas.style.display = 'none';
  stopDetailDemo();

  if (detailVideo && exercise.video) {
    startLoopingVideo(detailVideo, exercise.video, true, getExerciseHeroImage(exercise));
    detailVideo.style.setProperty('object-position', getExerciseVideoFocus(exercise, true), 'important');
    if (detailImg) detailImg.style.display = 'none';
    if (detailCue && detailCueText) {
      detailCueText.textContent = 'LIVE HD DEMO';
      detailCue.style.display = 'inline-flex';
    }
  } else {
    stopLoopingVideo(detailVideo);
    if (detailImg) {
      detailImg.src = getExerciseHeroImage(exercise);
      detailImg.onerror = () => { detailImg.src = `images/${exercise.image}`; };
      detailImg.style.setProperty('object-position', getExerciseImageFocus(exercise), 'important');
      detailImg.style.opacity = '0.92';
      detailImg.style.display = 'block';
    }
    if (detailCue) detailCue.style.display = 'none';
  }
  document.getElementById('detailTitle').textContent = exercise.title;
  document.getElementById('detailMeta').textContent = `${exercise.bodypart} · ${exercise.equipment} · ${exercise.level}`;
  document.getElementById('detailSets').textContent = `${exercise.sets} Sets`;
  document.getElementById('detailReps').textContent = `${exercise.reps} Reps`;
  document.getElementById('detailRest').textContent = `${exercise.rest}s Rest`;
  const instWrap = document.getElementById('detailInstructions');
  if (instWrap) {
    const steps = formatConciseStepBullets(exercise.instructions);
    instWrap.innerHTML = steps.map(s => `<div class="detail-bullet-item"><span class="detail-bullet-dot" aria-hidden="true"></span><span>${escapeHtml(s)}</span></div>`).join('');
  }
  document.getElementById('detailTips').textContent = exercise.tips;

  const prBanner = document.getElementById('detailPrBanner');
  if (prBanner) {
    const pr = getExercisePrRecord(exercise.id);
    if (pr && pr.bestWeight > 0) {
      prBanner.textContent = `🏆 PR: ${pr.bestWeight}${pr.unit || 'kg'} × ${pr.bestReps} · Est. 1RM ${pr.est1RM || pr.bestWeight}${pr.unit || 'kg'}`;
      prBanner.style.display = 'inline-flex';
    } else if (pr && pr.bestReps > 0) {
      prBanner.textContent = `🏆 Personal Best: ${pr.bestReps} ${parseExerciseDefaultReps(exercise).unitLabel}`;
      prBanner.style.display = 'inline-flex';
    } else {
      prBanner.style.display = 'none';
    }
  }

  detailModal.classList.add('active');
  saveActiveOverlay({ type: 'exerciseDetail', id });
}

function closeExerciseDetail() {
  stopDetailDemo();
  stopLoopingVideo(document.getElementById('detailHeroVideo'));
  const detailModal = document.getElementById('exerciseDetailModal');
  if (detailModal) detailModal.classList.remove('active');
  clearActiveOverlay();
}

// Recipe Detail Modal
function openRecipeDetail(id) {
  const recipe = APP_DATA.recipes.find(r => r.id === id);
  if (!recipe) return;

  const modal = document.getElementById('recipeDetailModal');
  if (!modal) return;

  document.getElementById('recipeDetailImg').src = `images/${recipe.image}`;
  document.getElementById('recipeDetailTitle').textContent = recipe.title;
  document.getElementById('recipeDetailCategory').textContent = recipe.category;
  document.getElementById('recipeDetailCalories').textContent = recipe.calories;
  document.getElementById('recipeDetailTime').textContent = recipe.time;
  document.getElementById('recipeDetailServings').textContent = `${recipe.servings} Servings`;

  const ingList = document.getElementById('recipeDetailIngredients');
  const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  ingList.innerHTML = ingredients.map(ing => `<li>${escapeHtml(ing)}</li>`).join('');
  document.getElementById('recipeDetailInstructions').textContent = recipe.instructions;

  modal.classList.add('active');
  saveActiveOverlay({ type: 'recipeDetail', id });
}

function closeRecipeDetail() {
  const modal = document.getElementById('recipeDetailModal');
  if (modal) modal.classList.remove('active');
  clearActiveOverlay();
}

// Copy Quote to Clipboard
function showCopiedOverlay() {
  const el = document.getElementById('copiedOverlayText');
  if (!el) return;
  el.classList.remove('animate');
  void el.offsetWidth;
  el.classList.add('animate');
}

function copyQuote(text) {
  const payload = `"${text}" — Manny Anchan`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(payload)
      .then(() => showCopiedOverlay())
      .catch(() => fallbackCopyText(payload));
  } else {
    fallbackCopyText(payload);
  }
}

function fallbackCopyText(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showCopiedOverlay();
  } catch (_) {
    showToast('Failed to copy');
  }
}

// Simulator Controls
function setSimulatorDevice(deviceName) {
  const phone = document.getElementById('phoneDevice');
  document.querySelectorAll('.control-btn[data-device]').forEach(btn => btn.classList.remove('active'));
  document.querySelector(`.control-btn[data-device="${deviceName}"]`)?.classList.add('active');

  if (deviceName === 'iphone') {
    phone.style.setProperty('--phone-width', '390px');
    phone.style.setProperty('--phone-height', '844px');
    phone.style.borderRadius = '54px';
    document.getElementById('dynamicIsland').style.display = 'flex';
  } else if (deviceName === 'pixel') {
    phone.style.setProperty('--phone-width', '412px');
    phone.style.setProperty('--phone-height', '880px');
    phone.style.borderRadius = '38px';
    document.getElementById('dynamicIsland').style.display = 'none';
  } else if (deviceName === 'tablet') {
    phone.style.setProperty('--phone-width', '520px');
    phone.style.setProperty('--phone-height', '760px');
    phone.style.borderRadius = '30px';
    document.getElementById('dynamicIsland').style.display = 'flex';
  }
}

function toggleOrientation() {
  const phone = document.getElementById('phoneDevice');
  phone.classList.toggle('landscape');
  showToast(phone.classList.contains('landscape') ? '🔄 Landscape Mode' : '📱 Portrait Mode');
}

function setZoom(scale) {
  const phone = document.getElementById('phoneDevice');
  phone.style.transform = `scale(${scale})`;
  document.querySelectorAll('.control-btn[data-zoom]').forEach(b => b.classList.remove('active'));
  document.querySelector(`.control-btn[data-zoom="${scale}"]`)?.classList.add('active');
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  if (!soundEnabled) {
    stopCoachSpeech();
  }
  const btn = document.getElementById('soundToggleBtn');
  if (btn) btn.textContent = soundEnabled ? '🔊 Sound On' : '🔇 Muted';
  syncPlayerSoundButtons();
  showToast(soundEnabled ? '🔊 Voice Coach & Sound Enabled' : '🔇 Muted');
}

// ==================== AUTHENTICATION & LOGIN FLOW ====================
let currentUser = null;

function checkAuthStatus() {
  const savedUser = safeStorageGet(localStorage, 'samurai_user') || safeStorageGet(sessionStorage, 'samurai_user');
  const loginScreen = document.getElementById('loginScreen');

  if (savedUser) {
    try {
      currentUser = JSON.parse(savedUser);
      updateUserUI(currentUser);
      if (loginScreen) loginScreen.classList.add('hidden');
      return true;
    } catch (_) { }
  }

  // Not logged in -> Start with the Login Screen!
  if (loginScreen) {
    loginScreen.classList.remove('hidden');
  }
  return false;
}

function completeAuthSession(user, remember = true) {
  currentUser = user;
  if (user && !user.isGuest && user.email) {
    try {
      localStorage.setItem('samurai_biometric_user', JSON.stringify({ email: user.email, name: user.name || '' }));
    } catch (_) { }
  }
  if (remember) {
    localStorage.setItem('samurai_user', JSON.stringify(user));
    sessionStorage.removeItem('samurai_user');
  } else {
    sessionStorage.setItem('samurai_user', JSON.stringify(user));
    localStorage.removeItem('samurai_user');
  }
  updateUserUI(user);
  renderHomeStatsAndStreak();
  loadNotifPrefs();
  const loginScreen = document.getElementById('loginScreen');
  if (loginScreen) loginScreen.classList.add('hidden');
  switchTab('home');
  notifyAdminSync();
}

async function handleMobileLogin(event) {
  if (event) event.preventDefault();

  const usernameInput = document.getElementById('loginUsername');
  const passwordInput = document.getElementById('loginPassword');
  const rememberMe = document.getElementById('rememberMe');

  const email = usernameInput ? usernameInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value : '';

  if (!email || !password) {
    showToast('⚠️ Please enter both email and password');
    return;
  }

  const submitBtn = document.getElementById('loginSubmitBtn');
  if (submitBtn) {
    submitBtn.innerHTML = '<span>Signing In...</span>';
    submitBtn.disabled = true;
  }

  try {
    const res = await fetch(hqxApi('api.php?route=auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      showToast(`⚠️ ${data.error || 'Invalid email or password'}`);
      return;
    }

    playBeep(920, 0.2);
    completeAuthSession(data.user, rememberMe ? rememberMe.checked : true);
    showToast(`🥋 Welcome back, ${data.user.name || 'Samurai'}!`);
  } catch (_) {
    showToast('⚠️ Network error while signing in');
  } finally {
    if (submitBtn) {
      submitBtn.innerHTML = '<span>Login</span>';
      submitBtn.disabled = false;
    }
  }
}

async function handleBiometricLogin() {
  playBeep(1046, 0.15);
  let targetEmail = '';
  let targetName = '';
  try {
    const bioRaw = localStorage.getItem('samurai_biometric_user') || localStorage.getItem('samurai_user');
    const parsed = bioRaw ? JSON.parse(bioRaw) : null;
    if (parsed?.email && parsed.email !== 'guest@happiness.com') {
      targetEmail = parsed.email;
      targetName = parsed.name || '';
    }
  } catch (_) { }

  if (!targetEmail) {
    showToast('🔐 Sign in with your account once to enable Face ID');
    return;
  }

  try {
    const res = await fetch(hqxApi('api.php?route=auth/social'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'Email', email: targetEmail, name: targetName })
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      completeAuthSession(data.user, true);
      showToast(`⚡ Face ID Verified — Welcome, ${data.user.name || 'Samurai'}!`);
      return;
    }
  } catch (_) { }
  showToast('⚠️ Biometric sign-in unavailable');
}

function continueAsGuest() {
  playBeep(659, 0.15);
  const user = {
    email: 'guest@happiness.com',
    name: 'Guest Samurai',
    avatar: '',
    provider: 'Guest',
    isGuest: true,
    streak: 0
  };
  currentUser = user;
  localStorage.removeItem('samurai_user');
  sessionStorage.setItem('samurai_user', JSON.stringify(user));
  updateUserUI(user);
  renderHomeStatsAndStreak();
  loadNotifPrefs();
  const loginScreen = document.getElementById('loginScreen');
  if (loginScreen) loginScreen.classList.add('hidden');
  showToast('🥋 Guest Mode: Home page only. Sign up to unlock full app.');
  switchTab('home');
}

function getProfileCompletion(user) {
  const fields = ['name', 'email', 'phone', 'gender', 'dob', 'profession'];
  const filled = fields.filter(f => String(user?.[f] || '').trim().length > 0).length;
  return {
    filled,
    total: fields.length,
    percent: Math.round((filled / fields.length) * 100)
  };
}

async function syncUserToBackend(user) {
  if (!user || isGuestUser()) return null;
  try {
    const method = user.id ? 'PUT' : 'POST';
    const url = user.id ? `api.php?route=users/${user.id}` : 'api.php?route=users';
    const payload = {
      name: user.name || '',
      email: user.email || '',
      phone: user.phone || '',
      gender: user.gender || '',
      dob: user.dob || '',
      profession: user.profession || '',
      goal: user.goal || 'Samurai Mind & Body',
      provider: user.provider || 'Email',
      avatar: user.avatar || '',
      notifPrefs: user.notifPrefs || getNotifPrefs(),
      updatedAt: new Date().toISOString()
    };
    const res = await fetch(hqxApi(url), {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      const saved = await res.json();
      const merged = { ...user, ...saved };
      currentUser = merged;
      persistCurrentUserSession(merged);
      notifyAdminSync();
      return merged;
    }
  } catch (_) { }
  return null;
}

function updateProfileProgressLive() {
  const draft = {
    name: document.getElementById('profName')?.value || '',
    email: document.getElementById('profEmail')?.value || '',
    phone: document.getElementById('profPhone')?.value || '',
    gender: document.getElementById('profGender')?.value || '',
    dob: document.getElementById('profDob')?.value || '',
    profession: document.getElementById('profProfession')?.value || ''
  };
  const { percent } = getProfileCompletion(draft);
  const pctEl = document.getElementById('profileProgressPct');
  const fillEl = document.getElementById('profileProgressFill');
  if (pctEl) pctEl.textContent = `${percent}%`;
  if (fillEl) fillEl.style.width = `${percent}%`;
}

function renderAvatarSlot(wrapId, imgId, avatarSrc) {
  const wrap = document.getElementById(wrapId);
  const img = document.getElementById(imgId);
  const hasPhoto = Boolean(avatarSrc && String(avatarSrc).trim());
  if (wrap) wrap.classList.toggle('is-blank', !hasPhoto);
  if (img) {
    if (hasPhoto) {
      img.src = avatarSrc;
      img.style.display = 'block';
    } else {
      img.removeAttribute('src');
      img.style.display = 'none';
    }
  }
}

function updateProfilePhotoControls(avatarSrc) {
  const hasPhoto = Boolean(avatarSrc && String(avatarSrc).trim());
  const actionBtn = document.getElementById('profilePhotoActionBtn');
  const removeBtn = document.getElementById('profilePhotoRemoveBtn');
  if (actionBtn) actionBtn.textContent = hasPhoto ? 'Change Photo' : 'Upload Photo';
  if (removeBtn) removeBtn.style.display = hasPhoto ? 'inline-flex' : 'none';
}

function triggerProfilePhotoUpload() {
  document.getElementById('profAvatarInput')?.click();
}

function compressImageFile(file, maxSize = 240) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleProfilePhotoUpload(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast('Please select an image file');
    return;
  }
  try {
    const dataUrl = await compressImageFile(file, 240);
    const updated = { ...(currentUser || {}), avatar: dataUrl };
    currentUser = updated;
    persistCurrentUserSession(updated);
    updateUserUI(updated);
    renderAvatarSlot('profileAvatarWrap', 'profileModalAvatar', dataUrl);
    updateProfilePhotoControls(dataUrl);
    const synced = await syncUserToBackend(updated);
    showToast(synced ? 'Profile photo updated!' : 'Photo saved locally (server offline)');
  } catch (_) {
    showToast('Could not process image');
  } finally {
    if (event?.target) event.target.value = '';
  }
}

async function removeProfilePhoto() {
  const updated = { ...(currentUser || {}), avatar: '' };
  currentUser = updated;
  persistCurrentUserSession(updated);
  updateUserUI(updated);
  renderAvatarSlot('profileAvatarWrap', 'profileModalAvatar', '');
  updateProfilePhotoControls('');
  const synced = await syncUserToBackend(updated);
  showToast(synced ? 'Profile photo removed' : 'Photo removed locally (server offline)');
}

function openProfileModal(isIncompletePrompt = false) {
  if (isGuestUser()) {
    showGuestSignupPrompt('Sign up for a free Samurai account to create your profile and access the complete app.');
    return;
  }
  const modal = document.getElementById('profileModal');
  if (!modal) return;
  const user = currentUser || {};
  const titleEl = document.getElementById('profileModalTitle');
  const chipEl = document.getElementById('profileProviderChip');
  const promptEl = document.getElementById('profilePromptBanner');
  const skipBtn = document.getElementById('profileSkipBtn');
  const streakEl = document.getElementById('profileStreakVal');
  const goalPrevEl = document.getElementById('profileGoalPreview');

  if (titleEl) titleEl.textContent = user.name || (isIncompletePrompt ? 'Complete Your Profile' : 'Samurai Member');
  if (chipEl) chipEl.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fde047" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg><span>Samurai Member</span>`;
  renderAvatarSlot('profileAvatarWrap', 'profileModalAvatar', user.avatar || '');
  updateProfilePhotoControls(user.avatar || '');
  if (streakEl) streakEl.textContent = `${APP_DATA?.stats?.streakDays ?? user.streak ?? 7} Days`;
  if (goalPrevEl) goalPrevEl.textContent = user.goal || 'Samurai Mind & Body';

  document.getElementById('profName').value = user.name || '';
  document.getElementById('profEmail').value = user.email || '';
  document.getElementById('profPhone').value = user.phone || '';
  document.getElementById('profGender').value = user.gender || '';
  document.getElementById('profDob').value = user.dob || '';
  document.getElementById('profProfession').value = user.profession || '';
  document.getElementById('profGoal').value = user.goal || 'Samurai Mind & Body';

  updateProfileProgressLive();
  const { percent } = getProfileCompletion(user);
  const showPrompt = isIncompletePrompt || percent < 100;
  if (promptEl) promptEl.style.display = showPrompt ? 'block' : 'none';
  if (skipBtn) skipBtn.style.display = isIncompletePrompt ? 'block' : 'none';

  loadNotifPrefs();
  toggleNotifSection(false);
  togglePrimaryGoalSection(false);
  togglePersonalInfoSection(Boolean(isIncompletePrompt));
  modal.classList.add('open');
}

function togglePersonalInfoSection(forceOpen) {
  const drawer = document.getElementById('profilePersonalDrawer');
  const chev = document.getElementById('personalInfoChevron');
  if (!drawer) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !drawer.classList.contains('open');
  drawer.classList.toggle('open', shouldOpen);
  if (chev) chev.classList.toggle('rotated', shouldOpen);
  if (shouldOpen) {
    togglePrimaryGoalSection(false);
    toggleNotifSection(false);
  }
}

function togglePrimaryGoalSection(forceOpen) {
  const drawer = document.getElementById('profileGoalDrawer');
  const chev = document.getElementById('primaryGoalChevron');
  if (!drawer) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !drawer.classList.contains('open');
  drawer.classList.toggle('open', shouldOpen);
  if (chev) chev.classList.toggle('rotated', shouldOpen);
  if (shouldOpen) {
    togglePersonalInfoSection(false);
    toggleNotifSection(false);
    toggleReportingSection(false);
  }
}

let activeReportPeriod = 'daily';

function toggleReportingSection(forceOpen) {
  const drawer = document.getElementById('profileReportingDrawer');
  const chev = document.getElementById('reportingChevron');
  if (!drawer) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !drawer.classList.contains('open');
  drawer.classList.toggle('open', shouldOpen);
  if (chev) chev.classList.toggle('rotated', shouldOpen);
  if (shouldOpen) {
    togglePersonalInfoSection(false);
    togglePrimaryGoalSection(false);
    toggleNotifSection(false);
    renderProfileReport();
    setTimeout(() => {
      try { drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) { drawer.scrollIntoView(); }
    }, 140);
  }
}

function setProfileReportPeriod(period) {
  activeReportPeriod = period || 'daily';
  document.querySelectorAll('#reportPeriodTabs .report-tab').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-period') === activeReportPeriod);
  });
  const calBar = document.getElementById('reportCalendarBar');
  const fromInput = document.getElementById('reportCalendarFrom');
  const toInput = document.getElementById('reportCalendarTo');
  if (calBar) calBar.style.display = activeReportPeriod === 'calendar' ? 'grid' : 'none';
  if (fromInput && !fromInput.value) {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    fromInput.value = getLocalDateKey(d);
  }
  if (toInput && !toInput.value) toInput.value = getLocalDateKey(new Date());
  renderProfileReport();
}

function renderProfileReport() {
  const stats = getActiveUserStats();
  const dailyLogs = (stats.dailyLogs && typeof stats.dailyLogs === 'object') ? stats.dailyLogs : {};
  const activityDates = new Set(Array.isArray(stats.activityDates) ? stats.activityDates : []);
  const today = new Date();
  const todayKey = getLocalDateKey(today);

  let keysToCheck = [];
  let rangeTitle = '';

  if (activeReportPeriod === 'daily') {
    keysToCheck = [todayKey];
    rangeTitle = `Today (${todayKey})`;
  } else if (activeReportPeriod === 'weekly') {
    for (let i = 0; i < 7; i++) {
      const dt = new Date(today);
      dt.setDate(dt.getDate() - i);
      keysToCheck.push(getLocalDateKey(dt));
    }
    rangeTitle = 'Last 7 Days';
  } else if (activeReportPeriod === 'monthly') {
    for (let i = 0; i < 30; i++) {
      const dt = new Date(today);
      dt.setDate(dt.getDate() - i);
      keysToCheck.push(getLocalDateKey(dt));
    }
    rangeTitle = 'Last 30 Days';
  } else if (activeReportPeriod === 'quarterly') {
    for (let i = 0; i < 90; i++) {
      const dt = new Date(today);
      dt.setDate(dt.getDate() - i);
      keysToCheck.push(getLocalDateKey(dt));
    }
    rangeTitle = 'Last 90 Days (Quarter)';
  } else {
    const fromVal = document.getElementById('reportCalendarFrom')?.value || todayKey;
    const toVal = document.getElementById('reportCalendarTo')?.value || fromVal;
    let startDt = new Date(fromVal + 'T00:00:00');
    let endDt = new Date(toVal + 'T00:00:00');
    if (isNaN(startDt.getTime())) startDt = new Date(todayKey + 'T00:00:00');
    if (isNaN(endDt.getTime())) endDt = new Date(startDt);
    if (startDt > endDt) [startDt, endDt] = [endDt, startDt];
    const fromKey = getLocalDateKey(startDt);
    const toKey = getLocalDateKey(endDt);
    for (let dt = new Date(endDt), guard = 0; dt >= startDt && guard < 366; dt.setDate(dt.getDate() - 1), guard++) {
      keysToCheck.push(getLocalDateKey(dt));
    }
    rangeTitle = `${fromKey} → ${toKey}`;
  }

  let totalWorkouts = 0;
  let totalMinutes = 0;
  let totalCalories = 0;
  let activeDays = 0;
  const rows = [];

  keysToCheck.forEach(key => {
    const entry = dailyLogs[key];
    const isMarked = activityDates.has(key);
    if (entry || isMarked) {
      const w = Number(entry?.workouts) || 0;
      const m = Number(entry?.minutes) || 0;
      const c = Number(entry?.calories) || 0;
      const sessions = Array.isArray(entry?.sessions) ? entry.sessions : [];
      totalWorkouts += w;
      totalMinutes += m;
      totalCalories += c;
      activeDays += 1;
      rows.push({ date: key, workouts: w, minutes: m, calories: c, sessions });
    }
  });

  const lbl = document.getElementById('reportRangeLabel');
  if (lbl) lbl.textContent = rangeTitle;
  const wEl = document.getElementById('repWorkouts');
  const mEl = document.getElementById('repMinutes');
  const cEl = document.getElementById('repCalories');
  const dEl = document.getElementById('repDays');
  if (wEl) wEl.textContent = totalWorkouts.toLocaleString();
  if (mEl) mEl.textContent = `${totalMinutes.toLocaleString()}m`;
  if (cEl) cEl.textContent = totalCalories.toLocaleString();
  if (dEl) dEl.textContent = activeDays.toLocaleString();

  const listEl = document.getElementById('reportBreakdownList');
  if (!listEl) return;
  if (rows.length === 0) {
    listEl.innerHTML = `<div class="report-day-row"><span class="report-day-detail">No activity recorded for this period.</span></div>`;
    return;
  }

  listEl.innerHTML = rows.map(r => {
    const grouped = new Map();
    let hasCheckin = false;
    r.sessions.forEach(s => {
      if (s.type === 'workout') {
        const key = String(s.title || 'Samurai Workout').trim();
        const prev = grouped.get(key) || { title: key, count: 0, minutes: 0 };
        prev.count += 1;
        prev.minutes += Number(s.minutes) || 0;
        grouped.set(key, prev);
      } else {
        hasCheckin = true;
      }
    });

    const items = Array.from(grouped.values()).sort((a, b) => b.count - a.count || b.minutes - a.minutes);
    let breakdownHtml = '';
    if (items.length > 0) {
      breakdownHtml = items.map(it => `
        <div class="report-session-item">
          <span class="report-session-name">${it.title}</span>
          <span class="report-session-meta">${it.count > 1 ? `×${it.count} · ` : ''}${it.minutes}m</span>
        </div>
      `).join('');
      if (hasCheckin) {
        breakdownHtml += `<div class="report-session-item is-checkin"><span class="report-session-name">Daily Check-In</span><span class="report-session-meta">✓</span></div>`;
      }
    } else if (r.workouts > 0) {
      breakdownHtml = `<div class="report-session-item"><span class="report-session-name">${r.workouts} workout${r.workouts === 1 ? '' : 's'} completed</span><span class="report-session-meta">${r.minutes}m</span></div>`;
    } else {
      breakdownHtml = `<div class="report-session-item is-checkin"><span class="report-session-name">Daily Samurai Check-In</span><span class="report-session-meta">✓</span></div>`;
    }

    const displayDate = r.date === todayKey ? `Today · ${r.date}` : r.date;
    return `
      <div class="report-day-row">
        <div class="report-day-head">
          <span class="report-day-date">${displayDate}</span>
          <span class="report-day-metrics">${r.workouts}w · ${r.minutes.toLocaleString()}m · ${r.calories.toLocaleString()} kcal</span>
        </div>
        <div class="report-session-list">
          ${breakdownHtml}
        </div>
      </div>
    `;
  }).join('');
}

function toggleNotifSection(forceOpen) {
  const drawer = document.getElementById('profileNotifDrawer');
  const chev = document.getElementById('notifChevron');
  if (!drawer) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !drawer.classList.contains('open');
  drawer.classList.toggle('open', shouldOpen);
  if (chev) chev.classList.toggle('rotated', shouldOpen);
  if (shouldOpen) {
    togglePersonalInfoSection(false);
    togglePrimaryGoalSection(false);
  }
}

const DEFAULT_NOTIF_PREFS = {
  enabled: true,
  workout: true,
  streak: true,
  updates: true,
  quote: true,
  nutrition: false,
  reminderTime: '07:00',
  readIds: [],
  lastReminderDate: ''
};

let activeNotifFilter = 'all';

function formatReminderTime12h(hhmm = '07:00') {
  const parts = String(hhmm || '07:00').split(':');
  let h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) || 0;
  if (isNaN(h)) h = 7;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function getNotifPrefs() {
  let prefs = { ...DEFAULT_NOTIF_PREFS };
  try {
    const raw = localStorage.getItem('hqx_notif_prefs');
    if (raw) prefs = { ...prefs, ...JSON.parse(raw) };
  } catch (_) { }
  if (currentUser?.notifPrefs && typeof currentUser.notifPrefs === 'object') {
    prefs = { ...prefs, ...currentUser.notifPrefs };
  }
  if (!Array.isArray(prefs.readIds)) prefs.readIds = [];
  if (!prefs.reminderTime) prefs.reminderTime = '07:00';
  return prefs;
}

function writeNotifPrefsLocal(prefs, syncRemote = false) {
  try {
    localStorage.setItem('hqx_notif_prefs', JSON.stringify(prefs));
  } catch (_) { }
  if (currentUser && !isGuestUser()) {
    currentUser.notifPrefs = prefs;
    persistCurrentUserSession(currentUser);
    if (syncRemote) {
      syncUserToBackend(currentUser);
    }
  }
}

function updateNotifUIHelpers(prefs) {
  document.getElementById('notifTypesGroup')?.classList.toggle('disabled', !prefs.enabled);
  const formatted = formatReminderTime12h(prefs.reminderTime);
  const statusEl = document.getElementById('profileNotifStatus');
  if (statusEl) statusEl.textContent = prefs.enabled ? `On · ${formatted}` : 'Off';
  const remLbl = document.getElementById('notifReminderFormatted');
  if (remLbl) remLbl.textContent = formatted;
  const footerTxt = document.getElementById('notifCenterScheduleText');
  if (footerTxt) {
    footerTxt.textContent = prefs.enabled && prefs.workout
      ? `Daily reminder: ${formatted}`
      : 'Daily reminders paused';
  }
  document.querySelectorAll('.notif-preset-chip').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-time') === prefs.reminderTime);
  });
  updateBrowserNotifButtonState();
}

function updateBrowserNotifButtonState() {
  const txt = document.getElementById('notifPushStatusText');
  const btn = document.getElementById('notifPushBtn');
  if (!txt || !btn) return;
  if (!('Notification' in window)) {
    txt.textContent = 'Device Alerts: In-App Active';
    btn.style.display = 'none';
    return;
  }
  const perm = Notification.permission;
  if (perm === 'granted') {
    txt.textContent = 'Device Push: Enabled';
    btn.textContent = 'Push Active ✓';
  } else if (perm === 'denied') {
    txt.textContent = 'Browser Push Blocked';
    btn.textContent = 'Check Settings';
  } else {
    txt.textContent = 'Device Push: Off';
    btn.textContent = 'Enable Browser Alerts';
  }
}

async function requestBrowserNotifPermission() {
  if (!('Notification' in window)) {
    showToast('In-app reminders are active');
    return;
  }
  if (Notification.permission === 'granted') {
    showToast('Browser push notifications are already active ✓');
    return;
  }
  try {
    const perm = await Notification.requestPermission();
    updateBrowserNotifButtonState();
    if (perm === 'granted') {
      playBeep(880, 0.16);
      showToast('🔔 Daily Samurai browser reminders enabled!');
      new Notification('HappyU · Happiness Samurai', {
        body: `Reminders armed for ${formatReminderTime12h(getNotifPrefs().reminderTime)} daily.`,
        icon: 'assets/logo.jpg'
      });
    } else {
      showToast('In-app alert bell remains active whenever you open HappyU.');
    }
  } catch (_) {
    showToast('In-app reminders enabled');
  }
}

function loadNotifPrefs() {
  const prefs = getNotifPrefs();
  const m = document.getElementById('notifMasterToggle');
  const w = document.getElementById('notifTypeWorkout');
  const s = document.getElementById('notifTypeStreak');
  const u = document.getElementById('notifTypeUpdates');
  const q = document.getElementById('notifTypeQuote');
  const n = document.getElementById('notifTypeNutrition');
  const t = document.getElementById('notifReminderTime');
  if (m) m.checked = prefs.enabled !== false;
  if (w) w.checked = prefs.workout !== false;
  if (s) s.checked = prefs.streak !== false;
  if (u) u.checked = prefs.updates !== false;
  if (q) q.checked = prefs.quote !== false;
  if (n) n.checked = Boolean(prefs.nutrition);
  if (t) t.value = prefs.reminderTime || '07:00';
  updateNotifUIHelpers(prefs);
  renderNotificationBadge();
}

function setReminderPreset(timeStr) {
  const input = document.getElementById('notifReminderTime');
  if (input) input.value = timeStr;
  saveNotifPrefs();
}

function saveNotifPrefs() {
  const existing = getNotifPrefs();
  const enabled = document.getElementById('notifMasterToggle')?.checked ?? existing.enabled;
  const prefs = {
    ...existing,
    enabled,
    workout: document.getElementById('notifTypeWorkout')?.checked ?? existing.workout,
    streak: document.getElementById('notifTypeStreak')?.checked ?? existing.streak,
    updates: document.getElementById('notifTypeUpdates')?.checked ?? existing.updates,
    quote: document.getElementById('notifTypeQuote')?.checked ?? existing.quote,
    nutrition: document.getElementById('notifTypeNutrition')?.checked ?? existing.nutrition,
    reminderTime: document.getElementById('notifReminderTime')?.value || existing.reminderTime || '07:00'
  };
  writeNotifPrefsLocal(prefs, true);
  updateNotifUIHelpers(prefs);
  renderNotificationBadge();
  if (document.getElementById('notifCenterModal')?.classList.contains('active')) {
    renderNotificationCenterList();
  }
  showToast(enabled ? `Reminders saved (${formatReminderTime12h(prefs.reminderTime)})` : 'Notifications disabled');
}

function detectAdminContentAdditions(liveData) {
  if (!liveData || typeof liveData !== 'object') return;
  const trackedCollections = [
    { key: 'workouts', label: 'New Workout Routine', actionType: 'workout' },
    { key: 'exercises', label: 'New Exercise Technique', actionType: 'exercise' },
    { key: 'recipes', label: 'New Samurai Recipe', actionType: 'recipe' },
    { key: 'posts', label: 'New Samurai Journal Article', actionType: 'post' },
    { key: 'quotes', label: 'New Daily Wisdom', actionType: 'quote' }
  ];
  try {
    const rawSeen = localStorage.getItem('hqx_seen_catalog_v1');
    if (!rawSeen) {
      const baseline = {};
      trackedCollections.forEach(c => {
        baseline[c.key] = (Array.isArray(liveData[c.key]) ? liveData[c.key] : []).map(x => Number(x.id) || x.id);
      });
      localStorage.setItem('hqx_seen_catalog_v1', JSON.stringify(baseline));
      return;
    }

    const seen = JSON.parse(rawSeen) || {};
    let existingAlerts = [];
    try {
      existingAlerts = JSON.parse(localStorage.getItem('hqx_studio_alerts_v1') || '[]') || [];
    } catch (_) { existingAlerts = []; }

    let addedAny = false;
    trackedCollections.forEach(c => {
      const items = Array.isArray(liveData[c.key]) ? liveData[c.key] : [];
      const seenIds = new Set(Array.isArray(seen[c.key]) ? seen[c.key] : []);
      items.forEach(item => {
        const itemId = Number(item.id) || item.id;
        if (!seenIds.has(itemId)) {
          seenIds.add(itemId);
          addedAny = true;
          const alertId = `studio_${c.key}_${itemId}`;
          if (!existingAlerts.some(a => a.id === alertId)) {
            existingAlerts.unshift({
              id: alertId,
              category: 'studio',
              tag: 'NEW FROM ADMIN',
              timeLabel: 'Just Added',
              title: `${c.label}: ${item.title || (item.quote ? item.quote.slice(0, 42) + '...' : 'New Item')}`,
              body: item.description || item.summary || item.instructions || 'Fresh content synced live from the Happiness Samurai studio.',
              actionType: c.actionType,
              targetId: itemId,
              ctaLabel: c.actionType === 'workout' ? 'Start Routine →' : c.actionType === 'recipe' ? 'View Recipe →' : c.actionType === 'post' ? 'Read Article →' : c.actionType === 'quote' ? 'Listen Now' : 'View Demo →'
            });
          }
        }
      });
      seen[c.key] = Array.from(seenIds);
    });

    if (addedAny) {
      localStorage.setItem('hqx_seen_catalog_v1', JSON.stringify(seen));
      localStorage.setItem('hqx_studio_alerts_v1', JSON.stringify(existingAlerts.slice(0, 20)));
    }
  } catch (_) { }
}

function buildNotificationsList() {
  const prefs = getNotifPrefs();
  if (!prefs.enabled) return [];

  const readSet = new Set(prefs.readIds || []);
  const alerts = [];
  const stats = getActiveUserStats();
  const todayKey = getLocalDateKey(new Date());
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yestKey = getLocalDateKey(yestDate);
  const activitySet = new Set(Array.isArray(stats.activityDates) ? stats.activityDates : []);
  const doneToday = stats.lastCompletedDate === todayKey || activitySet.has(todayKey);
  const doneYesterday = activitySet.has(yestKey);

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const [rH, rM] = String(prefs.reminderTime || '07:00').split(':').map(n => parseInt(n, 10) || 0);
  const reminderMinutes = rH * 60 + rM;
  const formattedTime = formatReminderTime12h(prefs.reminderTime);

  const userGoal = String(currentUser?.goal || 'Samurai Mind & Body').toLowerCase();
  const workouts = Array.isArray(APP_DATA.workouts) ? APP_DATA.workouts : [];
  const suggestedWorkout = workouts.find(w => String(w.goal || '').toLowerCase() === userGoal) || workouts[0];

  // 1. Workout & Missed Session Nudges
  if (prefs.workout) {
    if (!doneToday && nowMinutes >= reminderMinutes) {
      alerts.push({
        id: `nudge_today_${todayKey}`,
        category: 'workout',
        tag: 'MISSED REMINDER NUDGE',
        timeLabel: `Scheduled ${formattedTime}`,
        title: `Time for Your Daily Session`,
        body: suggestedWorkout
          ? `Your ${formattedTime} window passed without a workout log. Complete "${suggestedWorkout.title}" (${suggestedWorkout.duration}) to keep your streak unbroken.`
          : `Take 15 mindful minutes today to protect your Samurai streak.`,
        actionType: suggestedWorkout ? 'workout' : 'tab',
        targetId: suggestedWorkout?.id || 'workouts',
        ctaLabel: 'Start Workout →'
      });
    } else if (!doneToday) {
      alerts.push({
        id: `sched_today_${todayKey}`,
        category: 'workout',
        tag: 'DAILY REMINDER',
        timeLabel: `Today · ${formattedTime}`,
        title: `Upcoming Workout at ${formattedTime}`,
        body: suggestedWorkout
          ? `Recommended for your goal: ${suggestedWorkout.title} (${suggestedWorkout.duration} · ${suggestedWorkout.calories}).`
          : `Stay ready for today's training session.`,
        actionType: suggestedWorkout ? 'workout' : 'tab',
        targetId: suggestedWorkout?.id || 'workouts',
        ctaLabel: 'Preview Session →'
      });
    } else {
      alerts.push({
        id: `done_today_${todayKey}`,
        category: 'workout',
        tag: 'GOAL COMPLETE',
        timeLabel: 'Today',
        title: `Daily Training Logged ✓`,
        body: `Great discipline today! Next automatic reminder is queued for ${formattedTime} tomorrow.`,
        actionType: 'tab',
        targetId: 'workouts',
        ctaLabel: 'Browse Routines →'
      });
    }

    if (!doneToday && !doneYesterday && Number(stats.completedWorkouts) > 0 && Number(stats.streakDays) === 0) {
      const quickWorkout = workouts.find(w => (parseInt(w.duration, 10) || 30) <= 20) || workouts[0];
      alerts.push({
        id: `missed_recovery_${todayKey}`,
        category: 'workout',
        tag: 'MISSED WORKOUT NUDGE',
        timeLabel: 'Streak Recovery',
        title: `Reignite Your Samurai Flame`,
        body: `You missed yesterday's session — bounce back with a short 15–20 min reset today to rebuild momentum.`,
        actionType: quickWorkout ? 'workout' : 'tab',
        targetId: quickWorkout?.id || 'workouts',
        ctaLabel: 'Quick 20m Reset →'
      });
    }
  }

  // 2. Streak & Milestone Badges
  if (prefs.streak) {
    const best = Number(stats.longestStreak) || Number(stats.streakDays) || 0;
    const completed = Number(stats.completedWorkouts) || 0;
    const prCount = Object.keys(getExercisePrMap()).length;

    if (prCount > 0) {
      alerts.push({
        id: `milestone_prs_${prCount}`,
        category: 'milestone',
        tag: 'PERSONAL BEST BADGE',
        timeLabel: 'Progressive Overload',
        title: `🏆 ${prCount} Exercise PR${prCount === 1 ? '' : 's'} Recorded`,
        body: `Your logged weights & reps automatically track progressive overload inside Exercise Directory & Routines.`,
        actionType: 'tab',
        targetId: 'exercises',
        ctaLabel: 'View Exercises →'
      });
    }

    if (best >= 7) {
      alerts.push({
        id: 'milestone_streak_7',
        category: 'milestone',
        tag: 'MILESTONE BADGE UNLOCKED',
        timeLabel: 'Bushido Tier',
        title: `🔥 7-Day Bushido Streak Master`,
        body: `You hit a ${best}-day best streak! Keep sharpening focus daily.`,
        actionType: 'profile',
        targetId: 'report',
        ctaLabel: 'View Report →'
      });
    } else if (best >= 3) {
      alerts.push({
        id: 'milestone_streak_3',
        category: 'milestone',
        tag: 'MILESTONE BADGE',
        timeLabel: `${best} Days Best`,
        title: `🔥 3-Day Warrior Rhythm Unlocked`,
        body: `${7 - best > 0 ? `${7 - best} more consecutive day${7 - best === 1 ? '' : 's'} to earn the 7-Day Bushido Badge.` : 'Elite consistency!'}`,
        actionType: 'profile',
        targetId: 'report',
        ctaLabel: 'View Progress →'
      });
    } else {
      alerts.push({
        id: `milestone_next_badge_${completed}`,
        category: 'milestone',
        tag: 'NEXT MILESTONE',
        timeLabel: 'Badge Progress',
        title: completed > 0 ? `🏅 ${completed} Workout${completed === 1 ? '' : 's'} Completed` : `🎯 Unlock Your 3-Day Streak Badge`,
        body: `Complete sessions on 3 consecutive days or log exercise sets to unlock your first Samurai Honor Badge.`,
        actionType: 'tab',
        targetId: 'workouts',
        ctaLabel: 'Earn Badge →'
      });
    }
  }

  // 3. New Content from Admin CMS + Daily Highlights
  if (prefs.updates) {
    let dynamicStudioAlerts = [];
    try {
      dynamicStudioAlerts = JSON.parse(localStorage.getItem('hqx_studio_alerts_v1') || '[]') || [];
    } catch (_) { dynamicStudioAlerts = []; }
    dynamicStudioAlerts.forEach(item => alerts.push(item));

    const latestPost = Array.isArray(APP_DATA.posts) && APP_DATA.posts[0];
    if (latestPost) {
      alerts.push({
        id: `studio_featured_post_${latestPost.id}`,
        category: 'studio',
        tag: 'SAMURAI JOURNAL',
        timeLabel: latestPost.date || 'Featured',
        title: latestPost.title,
        body: latestPost.summary,
        actionType: 'post',
        targetId: latestPost.id,
        ctaLabel: 'Read Article →'
      });
    }
  }

  if (prefs.quote && Array.isArray(APP_DATA.quotes) && APP_DATA.quotes[0]) {
    const q = APP_DATA.quotes[0];
    alerts.push({
      id: `daily_quote_${todayKey}_${q.id}`,
      category: 'studio',
      tag: 'IKIGAI AUDIO',
      timeLabel: 'Daily Wisdom',
      title: 'Today’s Samurai Audio Wisdom',
      body: `"${q.quote}"`,
      actionType: 'quote',
      targetId: q.id,
      ctaLabel: 'Listen Now ▶'
    });
  }

  if (prefs.nutrition && Array.isArray(APP_DATA.recipes) && APP_DATA.recipes[0]) {
    const rec = APP_DATA.recipes[0];
    alerts.push({
      id: `nutrition_tip_${todayKey}`,
      category: 'studio',
      tag: 'NUTRITION & RECOVERY',
      timeLabel: 'Fuel Tip',
      title: `Post-Workout Fuel: ${rec.title}`,
      body: `${rec.calories} · Prep in ${rec.time}. Tap to inspect ingredients and preparation steps.`,
      actionType: 'recipe',
      targetId: rec.id,
      ctaLabel: 'Open Recipe →'
    });
  }

  return alerts.map(a => ({ ...a, isRead: readSet.has(a.id) }));
}

function renderNotificationBadge() {
  const alerts = buildNotificationsList();
  const unread = alerts.filter(a => !a.isRead).length;
  const dot = document.getElementById('headerBellDot');
  if (dot) {
    dot.classList.toggle('is-hidden', unread === 0);
  }
  const unreadLbl = document.getElementById('notifCenterUnreadLabel');
  if (unreadLbl) {
    const prefs = getNotifPrefs();
    unreadLbl.textContent = !prefs.enabled
      ? 'Notifications Disabled'
      : (unread > 0 ? `${unread} Unread Alert${unread === 1 ? '' : 's'}` : 'All Caught Up ✓');
  }
}

function openNotificationCenter() {
  if (isGuestUser()) {
    renderNotificationCenterList();
  } else {
    renderNotificationCenterList();
  }
  const modal = document.getElementById('notifCenterModal');
  if (modal) modal.classList.add('active');
}

function closeNotificationCenter() {
  document.getElementById('notifCenterModal')?.classList.remove('active');
}

function openNotificationSettingsFromCenter() {
  closeNotificationCenter();
  openProfileModal(false);
  toggleNotifSection(true);
}

function setNotifCenterFilter(filter) {
  activeNotifFilter = filter || 'all';
  document.querySelectorAll('#notifFilterChips .notif-filter-chip').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-filter') === activeNotifFilter);
  });
  renderNotificationCenterList();
}

function markNotificationRead(id, skipRerender = false) {
  const prefs = getNotifPrefs();
  const set = new Set(prefs.readIds || []);
  set.add(id);
  prefs.readIds = Array.from(set).slice(-120);
  writeNotifPrefsLocal(prefs, false);
  renderNotificationBadge();
  if (!skipRerender) renderNotificationCenterList();
}

function markAllNotificationsRead() {
  const alerts = buildNotificationsList();
  const prefs = getNotifPrefs();
  const set = new Set(prefs.readIds || []);
  alerts.forEach(a => set.add(a.id));
  prefs.readIds = Array.from(set).slice(-120);
  writeNotifPrefsLocal(prefs, true);
  renderNotificationBadge();
  renderNotificationCenterList();
  showToast('All alerts marked as read');
}

function handleNotificationAction(alertId, actionType, targetId) {
  markNotificationRead(alertId, true);
  closeNotificationCenter();
  if (actionType === 'workout' && targetId) {
    openWorkout(Number(targetId));
  } else if (actionType === 'exercise' && targetId) {
    openExerciseDetail(Number(targetId));
  } else if (actionType === 'recipe' && targetId) {
    openRecipeDetail(Number(targetId));
  } else if (actionType === 'post' && targetId) {
    openPostDetail(Number(targetId));
  } else if (actionType === 'quote' && targetId) {
    switchTab('quotes');
    speakQuoteById(Number(targetId));
  } else if (actionType === 'profile') {
    openProfileModal(false);
    if (typeof toggleReportingSection === 'function') toggleReportingSection(true);
  } else if (actionType === 'tab' && targetId) {
    switchTab(String(targetId));
  }
}

function renderNotificationCenterList() {
  const listEl = document.getElementById('notifCenterList');
  if (!listEl) return;
  const prefs = getNotifPrefs();
  updateNotifUIHelpers(prefs);
  renderNotificationBadge();

  if (!prefs.enabled) {
    listEl.innerHTML = `
      <div class="notif-center-empty">
        <p style="margin-bottom:10px;">Samurai Notifications are currently turned off.</p>
        <button type="button" class="notif-cta-btn" onclick="openNotificationSettingsFromCenter()">Enable Reminders →</button>
      </div>
    `;
    return;
  }

  const allAlerts = buildNotificationsList();
  const filtered = activeNotifFilter === 'all'
    ? allAlerts
    : allAlerts.filter(a => a.category === activeNotifFilter);

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="notif-center-empty">No alerts in this category yet. Complete a workout to unlock badges!</div>`;
    return;
  }

  listEl.innerHTML = filtered.map(a => {
    const safeId = String(a.id).replace(/'/g, "\\'");
    const safeTarget = String(a.targetId ?? '').replace(/'/g, "\\'");
    return `
      <div class="notif-alert-card ${a.isRead ? '' : 'is-unread'}">
        <div class="notif-alert-top">
          <span class="notif-alert-tag">${a.tag}</span>
          <span class="notif-alert-time">${a.timeLabel}</span>
        </div>
        <h4 class="notif-alert-title">${a.title}</h4>
        <p class="notif-alert-body">${a.body}</p>
        <div class="notif-alert-actions">
          <button type="button" class="notif-cta-btn" onclick="handleNotificationAction('${safeId}', '${a.actionType}', '${safeTarget}')">${a.ctaLabel || 'Open →'}</button>
          ${!a.isRead ? `<button type="button" class="notif-mark-read-link" onclick="markNotificationRead('${safeId}')">Dismiss</button>` : `<span class="notif-alert-time">Read</span>`}
        </div>
      </div>
    `;
  }).join('');
}

function checkDailyReminderSchedule() {
  if (isGuestUser()) return;
  const prefs = getNotifPrefs();
  if (!prefs.enabled || !prefs.workout) return;
  const stats = getActiveUserStats();
  const todayKey = getLocalDateKey(new Date());
  const activitySet = new Set(Array.isArray(stats.activityDates) ? stats.activityDates : []);
  const doneToday = stats.lastCompletedDate === todayKey || activitySet.has(todayKey);
  if (doneToday || prefs.lastReminderDate === todayKey) return;

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const [rH, rM] = String(prefs.reminderTime || '07:00').split(':').map(n => parseInt(n, 10) || 0);
  const targetMins = rH * 60 + rM;

  if (nowMins >= targetMins) {
    prefs.lastReminderDate = todayKey;
    writeNotifPrefsLocal(prefs, false);
    renderNotificationBadge();
    const msg = `Time for your ${formatReminderTime12h(prefs.reminderTime)} Samurai session!`;
    showToast(`🔔 ${msg}`);
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('HappyU · Daily Samurai Reminder', {
          body: msg,
          icon: 'assets/logo.jpg'
        });
      } catch (_) { }
    }
  }
}

async function savePrimaryGoalOnly() {
  const goal = document.getElementById('profGoal')?.value || 'Samurai Mind & Body';
  const prevEl = document.getElementById('profileGoalPreview');
  if (prevEl) prevEl.textContent = goal;
  if (!currentUser) return;
  currentUser.goal = goal;
  persistCurrentUserSession(currentUser);
  const synced = await syncUserToBackend(currentUser);
  showToast(synced ? `Primary Goal updated: ${goal}` : `Goal updated locally (${goal})`);
}

function closeProfileModal() {
  document.getElementById('profileModal')?.classList.remove('open');
}

async function saveUserProfile(event) {
  if (event) event.preventDefault();
  const updated = {
    ...(currentUser || {}),
    name: document.getElementById('profName')?.value.trim() || 'Samurai Member',
    email: document.getElementById('profEmail')?.value.trim() || '',
    phone: document.getElementById('profPhone')?.value.trim() || '',
    gender: document.getElementById('profGender')?.value || '',
    dob: document.getElementById('profDob')?.value || '',
    profession: document.getElementById('profProfession')?.value.trim() || '',
    goal: document.getElementById('profGoal')?.value || 'Samurai Mind & Body',
    avatar: currentUser?.avatar || '',
    provider: currentUser?.provider || 'Email'
  };

  currentUser = updated;
  persistCurrentUserSession(updated);
  updateUserUI(updated);
  const synced = await syncUserToBackend(updated);
  closeProfileModal();
  const { percent } = getProfileCompletion(updated);
  showToast(synced ? `Profile saved (${percent}% complete)` : `Profile saved locally (${percent}% complete)`);
}

let activeSocialProvider = 'Google';

async function handleSocialLogin(provider) {
  playBeep(880, 0.14);
  activeSocialProvider = provider === 'Apple' ? 'Apple' : 'Google';
  const modal = document.getElementById('socialAuthModal');
  const titleEl = document.getElementById('socialModalTitle');
  const savedWrap = document.getElementById('socialSavedAccounts');
  const nameInput = document.getElementById('socialAuthName');
  const emailInput = document.getElementById('socialAuthEmail');

  if (titleEl) titleEl.textContent = `Continue with ${activeSocialProvider}`;
  if (nameInput) nameInput.value = '';
  if (emailInput) {
    emailInput.value = '';
    emailInput.placeholder = activeSocialProvider === 'Apple' ? 'Apple ID email' : 'Google email address';
  }

  if (savedWrap) {
    let users = Array.isArray(APP_DATA.users) ? APP_DATA.users : [];
    try {
      const r = await fetch(hqxApi('api.php?route=users'), { cache: 'no-store' });
      if (r.ok) users = await r.json();
    } catch (_) { }
    const matched = users.filter(u => u.provider === activeSocialProvider && u.email);
    savedWrap.innerHTML = matched.map(u => `
      <button type="button" class="social-saved-account" data-provider="${escapeAttr(activeSocialProvider)}" data-email="${escapeAttr(u.email)}" data-name="${escapeAttr(u.name || '')}" onclick="authenticateSocialAccount(this.dataset.provider, this.dataset.email, this.dataset.name)">
        <div>
          <strong>${escapeHtml(u.name || u.email)}</strong>
          <span>${escapeHtml(u.email)}</span>
        </div>
        <span style="color:#fde047;">Continue ›</span>
      </button>
    `).join('');
  }

  if (modal) modal.classList.add('open');
}

function closeSocialAuthModal() {
  document.getElementById('socialAuthModal')?.classList.remove('open');
}

async function submitSocialAuth(event) {
  if (event) event.preventDefault();
  const name = document.getElementById('socialAuthName')?.value.trim() || '';
  const email = document.getElementById('socialAuthEmail')?.value.trim() || '';
  await authenticateSocialAccount(activeSocialProvider, email, name);
}

async function authenticateSocialAccount(provider, email, name) {
  try {
    const res = await fetch(hqxApi('api.php?route=auth/social'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, email, name })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      showToast(`⚠️ ${data.error || `${provider} sign-in failed`}`);
      return;
    }
    closeSocialAuthModal();
    completeAuthSession(data.user, true);
    showToast(`🥋 Signed in with ${provider} as ${data.user.name || data.user.email}`);
    const { percent } = getProfileCompletion(data.user);
    if (data.isNew && percent < 100) {
      openProfileModal(true);
    }
  } catch (_) {
    showToast(`⚠️ Could not connect to ${provider} sign-in`);
  }
}

function hqxApi(urlOrPath) {
  return typeof window.hqxResolveApiUrl === 'function' ? window.hqxResolveApiUrl(urlOrPath) : urlOrPath;
}

function openPrivacyPolicy() {
  window.location.href = 'privacy.html';
}

function openDeleteAccountConfirm() {
  closeProfileModal();
  document.getElementById('deleteAccountModal')?.classList.add('open');
}

function closeDeleteAccountModal() {
  document.getElementById('deleteAccountModal')?.classList.remove('open');
}

async function confirmDeleteAccount() {
  const btn = document.getElementById('confirmDeleteAccountBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Deleting...';
  }
  try {
    if (currentUser && !isGuestUser()) {
      const res = await fetch(hqxApi('api.php?route=auth/delete-account'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser.id || null,
          email: currentUser.email || ''
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(`⚠️ ${err.error || 'Could not delete account right now'}`);
        return;
      }
    }
    closeDeleteAccountModal();
    notifyAdminSync();
    clearCurrentSessionState();
    if (typeof window.hqxTriggerHaptic === 'function') window.hqxTriggerHaptic('warning');
    const loginScreen = document.getElementById('loginScreen');
    if (loginScreen) loginScreen.classList.remove('hidden');
    showToast('Account permanently deleted');
  } catch (_) {
    showToast('⚠️ Network error while deleting account');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Delete Permanently';
    }
  }
}

function clearCurrentSessionState() {
  closeDeleteAccountModal();
  closeAiCoach();
  closeSocialAuthModal();
  closeProfileModal();
  closeNotificationCenter();
  closeGuestGateModal();
  closeWorkoutPlayer();
  closeWorkoutDetail();
  closeExerciseDetail();
  closeRecipeDetail();
  closePostDetail();

  safeStorageRemove(localStorage, 'samurai_user');
  safeStorageRemove(localStorage, 'samurai_biometric_user');
  safeStorageRemove(sessionStorage, 'samurai_user');
  safeStorageRemove(localStorage, 'hqx_active_tab');
  safeStorageRemove(sessionStorage, 'hqx_active_tab');
  safeStorageRemove(localStorage, 'hqx_active_overlay');
  safeStorageRemove(sessionStorage, 'hqx_active_overlay');

  const userInput = document.getElementById('loginUsername');
  const passInput = document.getElementById('loginPassword');
  if (userInput) userInput.value = '';
  if (passInput) passInput.value = '';
  currentUser = null;

  if (window.location.hash) {
    try { history.replaceState(null, '', `${window.location.pathname}${window.location.search}`); } catch (_) {}
  }
}

function handleNativeBackButton() {
  if (document.getElementById('deleteAccountModal')?.classList.contains('open')) {
    closeDeleteAccountModal();
    return true;
  }
  if (document.getElementById('aiCoachModal')?.classList.contains('open')) {
    closeAiCoach();
    return true;
  }
  if (document.getElementById('socialAuthModal')?.classList.contains('open')) {
    closeSocialAuthModal();
    return true;
  }
  if (document.getElementById('profileModal')?.classList.contains('open')) {
    closeProfileModal();
    return true;
  }
  if (document.getElementById('notifCenterModal')?.classList.contains('active')) {
    closeNotificationCenter();
    return true;
  }
  if (document.getElementById('guestGateModal')?.classList.contains('open')) {
    closeGuestGateModal();
    return true;
  }
  if (document.getElementById('workoutPlayer')?.classList.contains('active')) {
    closeWorkoutPlayer();
    return true;
  }
  if (document.getElementById('workoutDetailOverlay')?.classList.contains('active')) {
    closeWorkoutDetail();
    return true;
  }
  if (document.getElementById('exerciseDetailModal')?.classList.contains('active')) {
    closeExerciseDetail();
    return true;
  }
  if (document.getElementById('recipeDetailModal')?.classList.contains('active')) {
    closeRecipeDetail();
    return true;
  }
  if (document.getElementById('postDetailModal')?.classList.contains('active')) {
    closePostDetail();
    return true;
  }
  const activeTab = document.querySelector('.tab-page.active')?.id || '';
  if (activeTab && activeTab !== 'tab-home') {
    switchTab('home');
    return true;
  }
  return false;
}

function handleLogout() {
  playBeep(440, 0.15);
  const savedBiometric = safeStorageGet(localStorage, 'samurai_biometric_user');
  clearCurrentSessionState();
  if (savedBiometric) {
    safeStorageSet(localStorage, 'samurai_biometric_user', savedBiometric);
  }

  const loginScreen = document.getElementById('loginScreen');
  if (loginScreen) {
    loginScreen.classList.remove('hidden');
  }
  showToast('🔒 Logged Out Successfully');
}

function handleForgotPassword() {
  switchAuthMode('forgot');
}

async function handleForgotSubmit(event) {
  if (event) event.preventDefault();
  const email = document.getElementById('forgotEmail')?.value.trim();
  const newPassword = document.getElementById('forgotNewPassword')?.value || '';
  if (!email || !newPassword) {
    showToast('⚠️ Enter your email and new password');
    return;
  }
  try {
    const res = await fetch(hqxApi('api.php?route=auth/forgot'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, newPassword })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      showToast(`⚠️ ${data.error || 'Could not reset password'}`);
      return;
    }
    playBeep(880, 0.12);
    const loginEmail = document.getElementById('loginUsername');
    const loginPw = document.getElementById('loginPassword');
    if (loginEmail) loginEmail.value = email;
    if (loginPw) loginPw.value = newPassword;
    showToast('✅ Password reset! Sign in with your new password.');
    switchAuthMode('signin');
  } catch (_) {
    showToast('⚠️ Network error resetting password');
  }
}

let authHeightTimer = null;

function switchAuthMode(mode) {
  const viewport = document.getElementById('authFormsViewport');
  const signInBox = document.getElementById('authSignInBox');
  const signUpBox = document.getElementById('authSignUpBox');
  const forgotBox = document.getElementById('authForgotBox');
  const tabsWrap = document.getElementById('authModeTabs');
  const subtitle = document.getElementById('authSubtitle');

  sessionStorage.setItem('hqx_auth_mode', mode);

  const boxes = [
    { key: 'signin', el: signInBox, idx: 0 },
    { key: 'signup', el: signUpBox, idx: 1 },
    { key: 'forgot', el: forgotBox, idx: 2 }
  ];
  const targetIdx = boxes.find(b => b.key === mode)?.idx ?? 0;
  const targetEl = boxes[targetIdx]?.el;

  if (viewport && targetEl) {
    const startH = viewport.offsetHeight;
    if (startH > 0) viewport.style.height = `${startH}px`;
  }

  boxes.forEach(({ key, el, idx }) => {
    if (!el) return;
    el.style.display = '';
    el.classList.remove('is-active', 'slide-left', 'slide-right');
    if (key === mode) {
      el.classList.add('is-active');
    } else if (idx < targetIdx) {
      el.classList.add('slide-left');
    } else {
      el.classList.add('slide-right');
    }
  });

  if (viewport && targetEl) {
    void viewport.offsetHeight;
    const endH = targetEl.scrollHeight;
    if (endH > 0) {
      viewport.style.height = `${endH}px`;
      if (authHeightTimer) clearTimeout(authHeightTimer);
      authHeightTimer = setTimeout(() => {
        viewport.style.height = 'auto';
      }, 360);
    }
  }

  if (tabsWrap) tabsWrap.style.display = mode === 'forgot' ? 'none' : 'grid';

  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.classList.toggle('active', tab.getAttribute('data-mode') === mode);
  });

  const titleEl = document.getElementById('authPageTitle');
  if (titleEl) {
    if (mode === 'signup') titleEl.textContent = 'Sign up';
    else if (mode === 'forgot') titleEl.textContent = 'Reset Password';
    else titleEl.textContent = 'Login';
  }

  if (subtitle) {
    if (mode === 'signup') {
      subtitle.innerHTML = `Already have an account? <button type="button" class="login-inline-link" onclick="switchAuthMode('signin')">Login</button>`;
    } else if (mode === 'forgot') {
      subtitle.textContent = 'Enter your registered email and new password.';
    } else {
      subtitle.innerHTML = `Don't have an account? <button type="button" class="login-inline-link" onclick="switchAuthMode('signup')">Sign up</button>`;
    }
  }
}

async function handleMobileSignUp(event) {
  if (event) event.preventDefault();
  const name = document.getElementById('signupName')?.value.trim();
  const email = document.getElementById('signupEmail')?.value.trim();
  const goal = document.getElementById('signupGoal')?.value || 'Samurai Mind & Body';
  const password = document.getElementById('signupPassword')?.value || '';

  if (!name || !email) {
    showToast('⚠️ Please fill in your name and email');
    return;
  }
  if (password.length < 4) {
    showToast('⚠️ Password must be at least 4 characters');
    return;
  }

  try {
    const res = await fetch(hqxApi('api.php?route=auth/signup'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, goal, password })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      showToast(`⚠️ ${data.error || 'Could not create account'}`);
      return;
    }

    playBeep(920, 0.2);
    completeAuthSession(data.user, true);
    showToast(`🥋 Welcome to the Dojo, ${data.user.name}!`);
  } catch (_) {
    showToast('⚠️ Network error during sign up');
  }
}

function togglePasswordVisibility(inputId = 'loginPassword') {
  const pw = document.getElementById(inputId);
  if (pw) {
    pw.type = pw.type === 'password' ? 'text' : 'password';
  }
}

let splashStage = 'idle';
let splashParticleRaf = null;

function startSplashParticles() {
  stopSplashParticles();
  const canvas = document.getElementById('splashParticleCanvas');
  const stage = document.getElementById('splashHeroStage');
  if (!canvas || !stage) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let particles = [];
  let imgAspect = 16 / 9;

  let seed = 777;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Ambient starry dust motes
  const motes = Array.from({ length: 180 }, () => ({
    u: rand(),
    v: rand(),
    vx: 0.004 + rand() * 0.008,
    vy: -(0.001 + rand() * 0.004),
    r: 0.6 + rand() * 1.0,
    phase: rand() * Math.PI * 2
  }));

  // 3D particles swirling around the two humans & their connection bridge
  const humanAuraMotes = Array.from({ length: 300 }, (_, idx) => {
    const zone = idx % 3;
    const baseLx = zone === 0 ? -0.15 : zone === 1 ? 0.02 : 0.16;
    const baseLy = zone === 0 ? -0.02 : zone === 1 ? -0.19 : 0.0;
    const baseLz = (rand() - 0.5) * 0.14;
    const spreadX = zone === 0 ? 0.16 : zone === 1 ? 0.09 : 0.12;
    const spreadY = zone === 0 ? 0.26 : zone === 1 ? 0.12 : 0.34;
    return {
      lx: baseLx + (rand() - 0.5) * spreadX,
      ly: baseLy + (rand() - 0.5) * spreadY,
      lz: baseLz,
      orbitRx: 0.012 + rand() * 0.032,
      orbitRy: 0.014 + rand() * 0.038,
      orbitRz: 0.015 + rand() * 0.035,
      speed: (0.3 + rand() * 0.55) * (rand() < 0.5 ? 1 : -1),
      driftY: -(0.008 + rand() * 0.016),
      r: 0.65 + rand() * 1.15,
      phase: rand() * Math.PI * 2,
      maxAlpha: 0.45 + rand() * 0.5
    };
  });

  const img = new Image();
  img.src = 'images/contact-pointcloud-humans.jpg';
  img.onload = () => {
    const sampleW = 300;
    const sampleH = Math.round((img.height / img.width) * sampleW) || 168;
    imgAspect = img.width / img.height;

    const off = document.createElement('canvas');
    off.width = sampleW;
    off.height = sampleH;
    const octx = off.getContext('2d');
    octx.drawImage(img, 0, 0, sampleW, sampleH);
    const data = octx.getImageData(0, 0, sampleW, sampleH).data;

    const pivotU = 0.67;
    const pivotV = 0.50;

    const sampled = [];
    for (let y = 0; y < sampleH; y++) {
      for (let x = 0; x < sampleW; x++) {
        const i = (y * sampleW + x) * 4;
        const lum = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
        if (lum < 0.12) continue;
        if (lum < 0.25 && rand() < 0.48) continue;

        const u = x / sampleW;
        const v = y / sampleH;
        const lx = (u - pivotU) * imgAspect;
        const ly = v - pivotV;

        const isDune = v > 0.64 || u < 0.38;
        const lz = isDune
          ? Math.sin(u * 7.5 + v * 5.0) * 0.12 + (rand() - 0.5) * 0.06
          : (lum - 0.45) * 0.12 + (rand() - 0.5) * 0.05;

        const isTrailOrDune = u < 0.36 || v > 0.72;
        sampled.push({
          lx,
          ly,
          lz,
          lum,
          r: 0.7 + lum * 0.85,
          phase: rand() * Math.PI * 2,
          speed: 0.45 + rand() * 0.55,
          ampX: isTrailOrDune ? 0.003 + rand() * 0.004 : 0.001 + rand() * 0.0016,
          ampY: isTrailOrDune ? 0.003 + rand() * 0.004 : 0.001 + rand() * 0.0016
        });
      }
    }
    particles = sampled;
  };

  const resize = () => {
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width || 390;
    height = rect.height || 520;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  resize();
  const startTime = performance.now();

  const render = (now) => {
    if (splashStage === 'done') return;
    const t = (now - startTime) * 0.001;
    ctx.clearRect(0, 0, width, height);

    const sceneScale = Math.min(width, height) * 0.92;
    const centerX = width * 0.50;
    const centerY = height * 0.58;

    // Cinematic 180-degree camera orbit between 0° and 180°
    const rawPhase = (1 - Math.cos(t * 0.32)) * 0.5;
    const theta = rawPhase * Math.PI;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const pitch = sinT * 0.08;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const fov = 1.65;
    const camDist = 1.55 + sinT * 0.18;

    // 1. 3D rotated point-cloud dots
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const dx = Math.sin(t * p.speed + p.phase) * p.ampX;
      const dy = Math.cos(t * p.speed * 0.85 + p.phase) * p.ampY;
      const x0 = p.lx + dx;
      const y0 = p.ly + dy;
      const z0 = p.lz;

      const x1 = x0 * cosT - z0 * sinT;
      const z1 = x0 * sinT + z0 * cosT;
      const y2 = y0 * cosP - z1 * sinP;
      const z2 = y0 * sinP + z1 * cosP;

      const persp = fov / Math.max(0.35, camDist + z2);
      const sx = centerX + x1 * sceneScale * persp;
      const sy = centerY + y2 * sceneScale * persp;

      if (sx < -4 || sx > width + 4 || sy < -4 || sy > height + 4) continue;

      const depthFade = Math.max(0.32, Math.min(1.15, 0.92 - z2 * 0.75));
      const twinkle = 0.78 + 0.22 * Math.sin(t * 1.15 + p.phase);
      const alpha = Math.min(1, p.lum * twinkle * depthFade * 1.08);
      const dotSize = Math.max(0.55, p.r * persp * 0.95);

      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.fillRect(sx, sy, dotSize, dotSize);
    }

    // 2. Ambient background dust motes
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      const life = (t * 0.08 + m.phase) % 1;
      const mx = ((m.u + life * m.vx * 8) % 1) * width;
      const my = (((m.v + life * m.vy * 8) % 1) + 1) % 1 * height;
      const fade = Math.sin(life * Math.PI) * 0.55;
      ctx.fillStyle = `rgba(255, 255, 255, ${fade})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. 3D swirling aura particles around the two humans
    for (let i = 0; i < humanAuraMotes.length; i++) {
      const h = humanAuraMotes[i];
      const life = (t * 0.14 + h.phase) % 1;
      const angle = t * h.speed + h.phase * 6.28;

      const x0 = h.lx + Math.cos(angle) * h.orbitRx;
      const y0 = h.ly + Math.sin(angle) * h.orbitRy + life * h.driftY;
      const z0 = h.lz + Math.sin(angle * 0.7) * h.orbitRz;

      const x1 = x0 * cosT - z0 * sinT;
      const z1 = x0 * sinT + z0 * cosT;
      const y2 = y0 * cosP - z1 * sinP;
      const z2 = y0 * sinP + z1 * cosP;

      const persp = fov / Math.max(0.35, camDist + z2);
      const hx = centerX + x1 * sceneScale * persp;
      const hy = centerY + y2 * sceneScale * persp;

      if (hx < -4 || hx > width + 4 || hy < -4 || hy > height + 4) continue;

      const fade = Math.sin(life * Math.PI) * h.maxAlpha;
      ctx.fillStyle = `rgba(255, 255, 255, ${fade})`;
      ctx.beginPath();
      ctx.arc(hx, hy, h.r * persp, 0, Math.PI * 2);
      ctx.fill();
    }

    splashParticleRaf = requestAnimationFrame(render);
  };

  splashParticleRaf = requestAnimationFrame(render);
}

function stopSplashParticles() {
  if (splashParticleRaf) cancelAnimationFrame(splashParticleRaf);
  splashParticleRaf = null;
}

const SPLASH_SLIDES = [
  {
    title: 'Your Ikigai<br>Journey Starts<br>Here.',
    copy: 'Workout smarter, build mindful habits, and track your wellness in one powerful app.'
  },
  {
    title: 'Build Streaks.<br>Master<br>Discipline.',
    copy: 'Complete Samurai routines, maintain your daily streak, and track active time & calories.'
  },
  {
    title: 'Meet Your<br>Guided<br>Coach.',
    copy: 'Follow structured sessions with live timer, step-by-step instructions, and Samurai form tips.'
  }
];
let currentSplashSlide = 0;

function renderSplashSlide(index = 0) {
  currentSplashSlide = Math.max(0, Math.min(SPLASH_SLIDES.length - 1, index));
  const slide = SPLASH_SLIDES[currentSplashSlide];
  const headline = document.getElementById('splashHeadline');
  const subcopy = document.getElementById('splashSubcopy');
  const prevBtn = document.getElementById('splashPrevBtn');
  const nextBtn = document.getElementById('splashNextBtn');
  const swipeTrack = document.getElementById('swipeToBeginTrack');
  const knob = document.getElementById('swipeToBeginKnob');

  if (headline) headline.innerHTML = slide.title;
  if (subcopy) subcopy.textContent = slide.copy;
  if (prevBtn) prevBtn.style.visibility = currentSplashSlide > 0 ? 'visible' : 'hidden';

  document.querySelectorAll('.splash-bg-slide').forEach((img, idx) => {
    img.classList.toggle('active', idx === currentSplashSlide);
  });
  document.querySelectorAll('#splashDots .splash-dot').forEach((dot, idx) => {
    dot.classList.toggle('active', idx === currentSplashSlide);
  });

  const isLast = currentSplashSlide === SPLASH_SLIDES.length - 1;
  if (nextBtn) nextBtn.style.display = isLast ? 'none' : 'block';
  if (swipeTrack) swipeTrack.style.display = isLast ? 'flex' : 'none';
  if (knob) knob.style.transform = 'translateX(0px)';
}

function nextSplashSlide() {
  if (currentSplashSlide < SPLASH_SLIDES.length - 1) {
    renderSplashSlide(currentSplashSlide + 1);
  }
}

function prevSplashSlide() {
  if (currentSplashSlide > 0) {
    renderSplashSlide(currentSplashSlide - 1);
  }
}

function initSwipeToBegin() {
  const track = document.getElementById('swipeToBeginTrack');
  const knob = document.getElementById('swipeToBeginKnob');
  if (!track || !knob || track.dataset.swipeInit) return;
  track.dataset.swipeInit = '1';

  let dragging = false;
  let startX = 0;
  let currentX = 0;

  const getMaxX = () => Math.max(1, track.clientWidth - knob.offsetWidth - 10);

  const onMove = clientX => {
    if (!dragging) return;
    const dx = Math.max(0, Math.min(getMaxX(), clientX - startX));
    currentX = dx;
    knob.style.transform = `translateX(${dx}px)`;
  };

  const onEnd = () => {
    if (!dragging) return;
    dragging = false;
    track.classList.remove('is-dragging');
    const maxX = getMaxX();
    if (currentX >= maxX * 0.65) {
      knob.style.transform = `translateX(${maxX}px)`;
      setTimeout(() => openAuthFromSplash('signin'), 140);
    } else {
      knob.style.transform = 'translateX(0px)';
    }
    currentX = 0;
  };

  knob.addEventListener('mousedown', e => {
    dragging = true;
    startX = e.clientX;
    track.classList.add('is-dragging');
  });
  window.addEventListener('mousemove', e => onMove(e.clientX));
  window.addEventListener('mouseup', onEnd);

  knob.addEventListener('touchstart', e => {
    if (!e.touches[0]) return;
    dragging = true;
    startX = e.touches[0].clientX;
    track.classList.add('is-dragging');
  }, { passive: true });
  window.addEventListener('touchmove', e => {
    if (dragging && e.touches[0]) onMove(e.touches[0].clientX);
  }, { passive: true });
  window.addEventListener('touchend', onEnd);

  track.addEventListener('click', e => {
    if (e.target === track || e.target.classList.contains('swipe-begin-label') || e.target.closest('.swipe-begin-arrows')) {
      const maxX = getMaxX();
      knob.style.transform = `translateX(${maxX}px)`;
      setTimeout(() => openAuthFromSplash('signin'), 180);
    }
  });
}

function runSplashScreen() {
  const splash = document.getElementById('splashScreen');
  if (!splash) {
    checkAuthStatus();
    return;
  }

  splashStage = 'idle';
  sessionStorage.setItem('hqx_screen', 'splash');
  splash.classList.remove('hidden');
  renderSplashSlide(0);
  initSwipeToBegin();
}

function openAuthFromSplash(mode = 'signin') {
  splashStage = 'done';
  sessionStorage.setItem('hqx_screen', 'login');
  sessionStorage.setItem('hqx_auth_mode', mode);
  stopSplashParticles();
  playBeep(920, 0.1);
  const splash = document.getElementById('splashScreen');
  if (splash) splash.classList.add('hidden');

  const loginScreen = document.getElementById('loginScreen');
  if (loginScreen) loginScreen.classList.remove('hidden');
  switchAuthMode(mode);
}

function finishSplashEarly() {
  openAuthFromSplash('signin');
}

function replaySplashAndLogin() {
  clearCurrentSessionState();
  runSplashScreen(true);
}

function updateUserUI(user) {
  const nameEl = document.getElementById('headerUserName');
  const welcomeNameEl = document.getElementById('homeWelcomeName');
  if (nameEl && user?.name) nameEl.textContent = user.name;
  if (welcomeNameEl && user?.name) welcomeNameEl.textContent = user.name.split(' ')[0];
  renderAvatarSlot('headerAvatarWrap', 'headerAvatar', user?.avatar || '');
}

// Sync live data from Web Admin API (always bypass Safari/proxy cache)
async function syncFromBackend() {
  try {
    const res = await fetch(hqxApi(`api.php?route=data&_=${Date.now()}`), {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
    });
    if (!res.ok) return;
    const liveData = await res.json();
    detectAdminContentAdditions(liveData);
    Object.assign(APP_DATA, liveData);

    if (currentUser && !isGuestUser() && Array.isArray(liveData.users)) {
      const curEmail = String(currentUser.email || '').trim().toLowerCase();
      const matchedUser = liveData.users.find(u =>
        (currentUser.id && Number(u.id) === Number(currentUser.id)) ||
        (curEmail && String(u.email || '').trim().toLowerCase() === curEmail)
      );
      if (matchedUser) {
        currentUser = { ...currentUser, ...matchedUser };
        persistCurrentUserSession(currentUser);
        updateUserUI(currentUser);
      } else if (currentUser.id) {
        clearCurrentSessionState();
        const loginScreen = document.getElementById('loginScreen');
        if (loginScreen) loginScreen.classList.remove('hidden');
        showToast('⚠️ Account was removed by administrator');
      }
    }

    renderAllAppViews();
    if (typeof renderNotificationBadge === 'function') {
      renderNotificationBadge();
    }
  } catch (_) { }
}

const WORKOUT_GOAL_CHIP_LABELS = {
  'Build Muscle': 'Muscle',
  'Lose Weight': 'Cardio',
  'Samurai Mind & Body': 'Mind',
  'Stay Fit & Agile': 'Agility'
};

function syncDynamicTaxonomyUI() {
  const wfContainer = document.getElementById('workoutFilterChips');
  if (wfContainer && Array.isArray(APP_DATA.goals) && APP_DATA.goals.length > 0) {
    const validGoalSet = new Set(APP_DATA.goals.map(g => String(g.title || '')));
    if (lastWorkoutGoal !== 'all' && !validGoalSet.has(lastWorkoutGoal)) {
      lastWorkoutGoal = 'all';
    }
    const activeGoal = lastWorkoutGoal;
    const chips = [
      `<button class="chip ${activeGoal === 'all' ? 'active' : ''}" data-goal="all">All</button>`,
      ...APP_DATA.goals.map(g => {
        const title = String(g.title || '');
        const label = WORKOUT_GOAL_CHIP_LABELS[title] || title;
        const isActive = activeGoal === title;
        return `<button class="chip ${isActive ? 'active' : ''}" data-goal="${escapeAttr(title)}">${escapeHtml(label)}</button>`;
      })
    ];
    wfContainer.innerHTML = chips.join('');
    enableGrabScroll(wfContainer);
    wfContainer.querySelectorAll('.chip').forEach(chip => {
      chip.addEventListener('click', function () {
        if (wfContainer.dataset.dragged) return;
        wfContainer.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
        this.classList.add('active');
        try { this.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); } catch (_) { }
        renderWorkoutsScreen(this.getAttribute('data-goal'));
      });
    });
  }

  const bpContainer = document.getElementById('exerciseFilterChips');
  if (bpContainer && Array.isArray(APP_DATA.bodyparts) && APP_DATA.bodyparts.length > 0) {
    const validBpSet = new Set(APP_DATA.bodyparts.map(b => String(b.title || '').toLowerCase()));
    if (lastExerciseBodypart !== 'all' && !validBpSet.has(String(lastExerciseBodypart).toLowerCase())) {
      lastExerciseBodypart = 'all';
    }
    const activeBp = lastExerciseBodypart;
    const chips = [
      `<button class="chip ${activeBp === 'all' ? 'active' : ''}" data-bodypart="all">All</button>`,
      ...APP_DATA.bodyparts.map(b => {
        const title = String(b.title || '');
        const isActive = String(activeBp).toLowerCase() === title.toLowerCase();
        return `<button class="chip ${isActive ? 'active' : ''}" data-bodypart="${escapeAttr(title)}">${escapeHtml(title)}</button>`;
      })
    ];
    bpContainer.innerHTML = chips.join('');
    enableGrabScroll(bpContainer);
    bpContainer.querySelectorAll('.chip').forEach(chip => {
      chip.addEventListener('click', function () {
        if (bpContainer.dataset.dragged) return;
        bpContainer.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
        this.classList.add('active');
        try { this.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); } catch (_) { }
        const searchVal = document.getElementById('exerciseSearchInput')?.value || '';
        renderExercisesScreen(this.getAttribute('data-bodypart'), searchVal);
      });
    });
  }

  const goalOptionsHtml = Array.isArray(APP_DATA.goals) && APP_DATA.goals.length > 0
    ? APP_DATA.goals.map(g => `<option value="${escapeAttr(g.title)}">${escapeHtml(g.title)}</option>`).join('')
    : '';

  const profGoal = document.getElementById('profGoal');
  if (profGoal && goalOptionsHtml) {
    const prev = profGoal.value;
    profGoal.innerHTML = goalOptionsHtml;
    if (prev && APP_DATA.goals.some(g => g.title === prev)) profGoal.value = prev;
  }

  const signupGoal = document.getElementById('signupGoal');
  if (signupGoal && goalOptionsHtml) {
    const prevSignup = signupGoal.value;
    signupGoal.innerHTML = goalOptionsHtml;
    if (prevSignup && APP_DATA.goals.some(g => g.title === prevSignup)) signupGoal.value = prevSignup;
  }
}

function renderAllAppViews() {
  syncDynamicTaxonomyUI();
  renderHomeScreen();
  const activeGoal = document.querySelector('#workoutFilterChips .chip.active')?.getAttribute('data-goal') || 'all';
  renderWorkoutsScreen(activeGoal);
  const activeBp = document.querySelector('#exerciseFilterChips .chip.active')?.getAttribute('data-bodypart') || 'all';
  const searchVal = document.getElementById('exerciseSearchInput')?.value || '';
  renderExercisesScreen(activeBp, searchVal);
  renderRecipesScreen();
  renderQuotesScreen();
  renderPostsScreen();
}

function applyFreshSessionCacheSweep() {
  try {
    const curVer = window.__HQX_APP_VERSION || '20261210.2';
    const prevVer = safeStorageGet(localStorage, 'hqx_app_version');
    if (prevVer !== curVer) {
      safeStorageRemove(localStorage, 'hqx_seen_catalog_v1');
      safeStorageSet(localStorage, 'hqx_app_version', curVer);
    }
  } catch (_) { }
}

// Initialize on DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  applyFreshSessionCacheSweep();
  if (typeof window.hqxInitNativeShell === 'function') {
    window.hqxInitNativeShell({ onBackPressed: handleNativeBackButton });
  }
  updateClock();
  setInterval(updateClock, 1000);

  // Lock horizontal scroll on Safari & older WebKit browsers (where overflow: clip may not block focus scrolling)
  ['phoneDevice', 'workoutPlayer'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('scroll', () => { if (el.scrollLeft !== 0) el.scrollLeft = 0; }, { passive: true });
  });
  const appScreenEl = document.querySelector('.app-screen');
  if (appScreenEl) {
    appScreenEl.addEventListener('scroll', () => { if (appScreenEl.scrollLeft !== 0) appScreenEl.scrollLeft = 0; }, { passive: true });
  }

  renderAllAppViews();

  // Restore current screen/session on refresh instead of resetting to splash/home
  const splash = document.getElementById('splashScreen');
  if (checkAuthStatus()) {
    if (splash) splash.classList.add('hidden');
    const hashTab = (window.location.hash || '').replace('#', '').trim();
    const savedTab = localStorage.getItem('hqx_active_tab')
      || sessionStorage.getItem('hqx_active_tab')
      || (ENABLED_TABS.has(hashTab) ? hashTab : '')
      || 'home';
    switchTab(savedTab);
    restoreActiveOverlay();
  } else if (sessionStorage.getItem('hqx_screen') === 'login') {
    if (splash) splash.classList.add('hidden');
    const loginScreen = document.getElementById('loginScreen');
    if (loginScreen) loginScreen.classList.remove('hidden');
    switchAuthMode(sessionStorage.getItem('hqx_auth_mode') || 'signin');
  } else {
    runSplashScreen();
  }

  syncFromBackend();
  loadNotifPrefs();
  checkDailyReminderSchedule();
  setInterval(checkDailyReminderSchedule, 30000);

  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel('hqx_sync');
    ch.onmessage = () => syncFromBackend();
  }
  window.addEventListener('focus', syncFromBackend);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncFromBackend();
  });

  // Bottom Navigation tabs click handlers
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-tab');
      switchTab(tab);
    });
  });

  // Workout Filter Chips
  document.querySelectorAll('#workoutFilterChips .chip').forEach(chip => {
    chip.addEventListener('click', function () {
      document.querySelectorAll('#workoutFilterChips .chip').forEach(c => c.classList.remove('active'));
      this.classList.add('active');
      renderWorkoutsScreen(this.getAttribute('data-goal'));
    });
  });

  // Exercise Filter Chips
  document.querySelectorAll('#exerciseFilterChips .chip').forEach(chip => {
    chip.addEventListener('click', function () {
      document.querySelectorAll('#exerciseFilterChips .chip').forEach(c => c.classList.remove('active'));
      this.classList.add('active');
      const searchVal = document.getElementById('exerciseSearchInput')?.value || '';
      renderExercisesScreen(this.getAttribute('data-bodypart'), searchVal);
    });
  });

  // Exercise Search Input
  const searchInput = document.getElementById('exerciseSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', function () {
      const activeChip = document.querySelector('#exerciseFilterChips .chip.active');
      const bodypart = activeChip ? activeChip.getAttribute('data-bodypart') : 'all';
      renderExercisesScreen(bodypart, this.value);
    });
  }
});

// =========================================================
// 24/7 AI Samurai Coach
// =========================================================
let aiCoachHistory = [];
let guestAiQuestions = 0;

function renderAiCoachMessages() {
  const container = document.getElementById('aiCoachMessages');
  if (!container) return;
  if (aiCoachHistory.length === 0) {
    const name = currentUser?.name ? currentUser.name.split(' ')[0] : 'Samurai';
    aiCoachHistory.push({
      role: 'assistant',
      text: `Oss, ${name}! I'm your 24/7 AI Samurai Coach. Ask me for workout recommendations, exercise form tips, streak guidance, or Ikigai mindset coaching anytime.`
    });
  }
  container.innerHTML = aiCoachHistory.map(m => {
    const formatted = String(m.text || '').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    const recHtml = m.recommendedWorkout
      ? `<div class="ai-workout-rec" onclick="openWorkoutFromCoach(${m.recommendedWorkout.id})">
          <div>
            <strong>${m.recommendedWorkout.title}</strong>
            <span>${m.recommendedWorkout.duration} · ${m.recommendedWorkout.calories}</span>
          </div>
          <span style="font-size:15px;">›</span>
        </div>`
      : '';
    return `<div class="ai-msg ${m.role}">${formatted}${recHtml}</div>`;
  }).join('');
  container.scrollTop = container.scrollHeight;
}

function openAiCoach() {
  const modal = document.getElementById('aiCoachModal');
  if (!modal) return;
  renderAiCoachMessages();
  modal.classList.add('open');
  setTimeout(() => document.getElementById('aiCoachInput')?.focus(), 120);
}

function closeAiCoach() {
  document.getElementById('aiCoachModal')?.classList.remove('open');
}

function openWorkoutFromCoach(workoutId) {
  closeAiCoach();
  openWorkout(workoutId);
}

function askAiQuickPrompt(text) {
  const input = document.getElementById('aiCoachInput');
  if (input) input.value = text;
  sendAiCoachMessage();
}

async function sendAiCoachMessage(event) {
  if (event) event.preventDefault();
  const input = document.getElementById('aiCoachInput');
  const sendBtn = document.getElementById('aiCoachSendBtn');
  const message = input ? input.value.trim() : '';
  if (!message) return;

  if (isGuestUser()) {
    guestAiQuestions += 1;
    if (guestAiQuestions > 3) {
      closeAiCoach();
      showGuestSignupPrompt('You used your 3 free Guest AI Coach questions. Sign up for unlimited 24/7 AI coaching!');
      return;
    }
  }

  aiCoachHistory.push({ role: 'user', text: message });
  if (input) input.value = '';
  renderAiCoachMessages();

  if (sendBtn) sendBtn.disabled = true;
  try {
    const res = await fetch(hqxApi('api.php?route=ai/chat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        history: aiCoachHistory.slice(-8).map(m => ({ role: m.role, text: m.text })),
        user: currentUser || null
      })
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      aiCoachHistory.push({
        role: 'assistant',
        text: data.reply,
        recommendedWorkout: data.recommendedWorkout || null
      });
    } else {
      aiCoachHistory.push({
        role: 'assistant',
        text: data.error || 'I had a brief hiccup—please ask again!'
      });
    }
  } catch (_) {
    aiCoachHistory.push({
      role: 'assistant',
      text: 'Could not reach the coach right now. Please try again in a moment.'
    });
  } finally {
    if (sendBtn) sendBtn.disabled = false;
    renderAiCoachMessages();
  }
}

// =========================================================
// Full-View Exercise Demo Video Animator (60fps Canvas)
// =========================================================
let playerDemoRaf = null;
let detailDemoRaf = null;

function stopPlayerDemo() {
  if (playerDemoRaf) {
    cancelAnimationFrame(playerDemoRaf);
    playerDemoRaf = null;
  }
  const canvas = document.getElementById('playerDemoCanvas');
  if (canvas && typeof window.stopExercise3D === 'function') {
    window.stopExercise3D(canvas);
  }
}

function stopDetailDemo() {
  if (detailDemoRaf) {
    cancelAnimationFrame(detailDemoRaf);
    detailDemoRaf = null;
  }
  const canvas = document.getElementById('detailDemoCanvas');
  if (canvas && typeof window.stopExercise3D === 'function') {
    window.stopExercise3D(canvas);
  }
}

function getExerciseDemoKind(exercise) {
  const t = String(exercise?.title || '').toLowerCase();
  const body = String(exercise?.bodypart || '').toLowerCase();
  const inst = String(exercise?.instructions || '').toLowerCase();
  const all = `${t} ${body} ${inst}`;
  if (t.includes('sun reach') || t.includes('breath') || (all.includes('overhead') && all.includes('inhale'))) return 'sun_reach';
  if (t.includes('jumping jack') || all.includes('jumping jack') || all.includes('cardio')) return 'jumping_jack';
  if (t.includes('twist') || t.includes('oblique') || all.includes('v-sit') || all.includes('rotate torso')) return 'russian_twist';
  if (t.includes('fold') || t.includes('stretch') || all.includes('mobility fold') || all.includes('lengthening hamstrings')) return 'hamstring_fold';
  if (t.includes('chest') || t.includes('press')) return 'incline_press';
  if (t.includes('bicep') || t.includes('curl')) return 'bicep_curl';
  if (t.includes('lat row') || t.includes('row')) return 'lat_row';
  if (t.includes('lateral') || t.includes('raise')) return 'lateral_raise';
  if (t.includes('plank')) return 'plank';
  if (t.includes('tricep') || t.includes('pushdown')) return 'tricep_pushdown';
  if (t.includes('deadlift')) return 'deadlift';
  if (t.includes('squat')) return 'squat';
  if (body.includes('core') || body.includes('abs')) return 'russian_twist';
  if (body.includes('back')) return 'lat_row';
  if (body.includes('shoulder')) return 'lateral_raise';
  if (body.includes('chest')) return 'incline_press';
  if (body.includes('arm')) return 'bicep_curl';
  return 'squat';
}

function runCharacterDemoLoop(canvas, exercise, isDetailView = false) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const kind = getExerciseDemoKind(exercise);
  const startTime = performance.now();
  let rafId = null;

  // Matte-gray 3D sculpted anatomical mannequin palette (matching reference)
  const PALETTE = {
    clayLight: '#d2d6dc',
    clayMid: '#949aa4',
    clayShadow: '#454a52',
    shortsTop: '#24272e',
    shortsDark: '#0e1014',
    rimLight: 'rgba(226, 236, 255, 0.42)',
    muscleHot: '#ff5722',
    muscleCore: '#ff8a3d',
    muscleDeep: '#9a1b0c',
    matTop: '#272a30',
    matEdge: '#15171c'
  };

  const drawVectorSegment = (x1, y1, x2, y2, r1, rMid, r2, role = 'clay', glow = false) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const mx = (x1 + x2) * 0.5;
    const my = (y1 + y2) * 0.5;

    ctx.save();
    if (glow) {
      ctx.shadowColor = 'rgba(255, 87, 34, 0.72)';
      ctx.shadowBlur = 18;
    } else {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
      ctx.shadowBlur = 7;
    }

    const grad = ctx.createLinearGradient(x1 - nx * rMid, y1 - ny * rMid, x2 + nx * rMid, y2 + ny * rMid);
    if (glow) {
      grad.addColorStop(0, PALETTE.muscleHot);
      grad.addColorStop(0.55, PALETTE.muscleCore);
      grad.addColorStop(1, PALETTE.muscleDeep);
    } else if (role === 'shorts') {
      grad.addColorStop(0, PALETTE.shortsTop);
      grad.addColorStop(1, PALETTE.shortsDark);
    } else {
      grad.addColorStop(0, PALETTE.clayLight);
      grad.addColorStop(0.58, PALETTE.clayMid);
      grad.addColorStop(1, PALETTE.clayShadow);
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
    ctx.quadraticCurveTo(mx + nx * rMid, my + ny * rMid, x2 + nx * r2, y2 + ny * r2);
    ctx.arc(x2, y2, r2, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
    ctx.quadraticCurveTo(mx - nx * rMid, my - ny * rMid, x1 - nx * r1, y1 - ny * r1);
    ctx.arc(x1, y1, r1, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
    ctx.closePath();
    ctx.fill();

    // Subtle 3D rim light on left/front contour
    ctx.strokeStyle = glow ? 'rgba(255, 190, 140, 0.8)' : PALETTE.rimLight;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Fitted black gym shorts waist/pelvis overlay on torso base
    if (role === 'torso') {
      const sx1 = x1;
      const sy1 = y1;
      const sx2 = x1 + dx * 0.28;
      const sy2 = y1 + dy * 0.28;
      const sr = r1 * 1.06;
      ctx.fillStyle = PALETTE.shortsDark;
      ctx.beginPath();
      ctx.moveTo(sx1 + nx * sr, sy1 + ny * sr);
      ctx.lineTo(sx2 + nx * sr, sy2 + ny * sr);
      ctx.lineTo(sx2 - nx * sr, sy2 - ny * sr);
      ctx.lineTo(sx1 - nx * sr, sy1 - ny * sr);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  // Backward-compatible wrapper mapping limb widths to matte-gray mannequin anatomy
  const drawLimb = (x1, y1, x2, y2, width = 10, color = 'rgba(255,250,245,0.9)', glow = false) => {
    const isTorso = width >= 14.5;
    const isThigh = !isTorso && width >= 12.5;
    const role = isTorso ? 'torso' : isThigh ? 'shorts' : 'clay';
    const r1 = isTorso ? width * 0.56 : width * 0.52;
    const rMid = isTorso ? width * 0.96 : width * 0.68;
    const r2 = isTorso ? width * 0.90 : width * 0.42;
    drawVectorSegment(x1, y1, x2, y2, r1, rMid, r2, role, glow || String(color).includes('fde047'));
  };

  // Barefoot sculpted clay foot planted on the exercise mat
  const drawSneaker = (x, y, dir = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    const footGrad = ctx.createLinearGradient(-6, -8, 16, 2);
    footGrad.addColorStop(0, PALETTE.clayLight);
    footGrad.addColorStop(1, PALETTE.clayShadow);
    ctx.fillStyle = footGrad;
    ctx.beginPath();
    ctx.moveTo(-6, -5);
    ctx.quadraticCurveTo(4, -6, 17, -1);
    ctx.quadraticCurveTo(18, 2, 13, 2);
    ctx.lineTo(-6, 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  // Faceless sculpted 3D gray clay head & neck (no hair/face)
  const drawJoint = (x, y, r = 5) => {
    ctx.save();
    if (r >= 11) {
      // Sculpted neck
      const neckGrad = ctx.createLinearGradient(x - r * 0.35, y, x + r * 0.35, y);
      neckGrad.addColorStop(0, PALETTE.clayLight);
      neckGrad.addColorStop(1, PALETTE.clayShadow);
      ctx.fillStyle = neckGrad;
      ctx.beginPath();
      ctx.roundRect(x - r * 0.34, y + r * 0.45, r * 0.68, r * 0.78, 3);
      ctx.fill();

      // Faceless mannequin head
      const headGrad = ctx.createRadialGradient(x - r * 0.32, y - r * 0.28, r * 0.12, x, y, r * 1.15);
      headGrad.addColorStop(0, PALETTE.clayLight);
      headGrad.addColorStop(0.65, PALETTE.clayMid);
      headGrad.addColorStop(1, PALETTE.clayShadow);
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 0.80, r * 0.98, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = PALETTE.rimLight;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 0.80, r * 0.98, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(210, 214, 220, 0.38)';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  // Realistic stacked-plate matte steel dumbbell
  const drawDumbbell = (x, y, angle = 0, scale = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = '#a1a1aa';
    ctx.fillRect(-17 * scale, -2.5 * scale, 34 * scale, 5 * scale);
    ctx.fillStyle = '#272a30';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 0.8;
    [-15, -11, 8, 12].forEach(px => {
      ctx.beginPath();
      ctx.roundRect(px * scale, -10.5 * scale, 3.8 * scale, 21 * scale, 1.5);
      ctx.fill();
      ctx.stroke();
    });
    ctx.restore();
  };

  const renderFrame = now => {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width || 390));
    const h = Math.max(isDetailView ? 320 : 500, Math.round(rect.height || (isDetailView ? 420 : 844)));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const elapsed = (now - startTime) / 1000;
    const phase = 0.5 - 0.5 * Math.cos(elapsed * 2.1);
    const isPeak = phase > 0.72;

    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = isDetailView ? h * 0.44 : h * 0.30;
    const spot = ctx.createRadialGradient(cx, cy, 18, cx, cy, w * 0.65);
    spot.addColorStop(0, isPeak ? 'rgba(255, 87, 34, 0.14)' : 'rgba(148, 163, 184, 0.12)');
    spot.addColorStop(0.58, 'rgba(20, 22, 27, 0.55)');
    spot.addColorStop(1, 'rgba(10, 11, 14, 0.88)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);

    // Perspective dark exercise mat on studio floor
    const floorY = isDetailView ? h * 0.78 : h * 0.48;
    ctx.save();
    ctx.fillStyle = PALETTE.matTop;
    ctx.beginPath();
    ctx.moveTo(cx - 96, floorY - 12);
    ctx.lineTo(cx + 96, floorY - 12);
    ctx.lineTo(cx + 126, floorY + 20);
    ctx.lineTo(cx - 126, floorY + 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.matEdge;
    ctx.fillRect(cx - 126, floorY + 20, 252, 4);
    ctx.restore();

    let phaseText = 'CONTROLLED TEMPO';

    if (kind === 'incline_press') {
      ctx.strokeStyle = 'rgba(255, 228, 204, 0.38)';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 58, floorY - 38);
      ctx.lineTo(cx + 12, floorY - 38);
      ctx.lineTo(cx + 72, floorY - 96);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx - 42, floorY - 38);
      ctx.lineTo(cx - 42, floorY);
      ctx.moveTo(cx + 38, floorY - 62);
      ctx.lineTo(cx + 38, floorY);
      ctx.stroke();

      const hipX = cx - 4;
      const hipY = floorY - 48;
      const shX = cx + 44;
      const shY = floorY - 94;
      const headX = shX + 16;
      const headY = shY - 22;

      drawLimb(hipX, hipY, hipX - 44, floorY - 40, 13);
      drawLimb(hipX - 44, floorY - 40, hipX - 52, floorY - 4, 10);
      drawSneaker(hipX - 52, floorY - 2, -1);
      drawLimb(hipX, hipY, shX, shY, 16, isPeak ? '#fde047' : 'rgba(255,250,245,0.92)', isPeak);
      drawJoint(headX, headY, 14);

      const elbowX = shX - 18 - phase * 6;
      const elbowY = shY + 24 - phase * 42;
      const handX = shX - 4;
      const handY = shY - 12 - phase * 66;
      drawLimb(shX, shY, elbowX, elbowY, 10);
      drawLimb(elbowX, elbowY, handX, handY, 9);
      drawJoint(shX, shY, 4.5);
      drawJoint(elbowX, elbowY, 4);
      drawDumbbell(handX, handY, 0, 1.05);

      phaseText = phase > 0.6 ? 'PRESS UP & SQUEEZE CHEST' : 'LOWER SLOWLY · 45° ELBOWS';
    } else if (kind === 'squat') {
      const dip = phase * 58;
      const footX = cx;
      const kneeX = cx - 26 * phase;
      const kneeY = floorY - 46 + dip * 0.25;
      const hipX = cx + 28 * phase;
      const hipY = floorY - 96 + dip;
      const shX = hipX - 12 * phase;
      const shY = hipY - 64;
      const headX = shX - 4;
      const headY = shY - 22;

      drawLimb(footX, floorY - 4, kneeX, kneeY, 11, isPeak ? '#fde047' : 'rgba(255,250,245,0.92)', isPeak);
      drawLimb(kneeX, kneeY, hipX, hipY, 13.5, isPeak ? '#fde047' : 'rgba(255,250,245,0.92)', isPeak);
      drawSneaker(footX, floorY - 2, -1);
      drawLimb(hipX, hipY, shX, shY, 15.5);
      drawLimb(shX, shY, shX - 30 * phase - 12, shY + 18, 9.5);
      drawJoint(headX, headY, 14);
      drawJoint(hipX, hipY, 4.5);
      drawJoint(kneeX, kneeY, 4.5);

      phaseText = phase > 0.65 ? 'PARALLEL DEPTH · DRIVE UP' : 'HIPS BACK · TORSO UPRIGHT';
    } else if (kind === 'bicep_curl') {
      const hipX = cx;
      const hipY = floorY - 92;
      const shX = cx;
      const shY = hipY - 64;
      const elbowX = shX + 6;
      const elbowY = shY + 38;
      const ang = (1 - phase) * 1.35 - 0.85;
      const handX = elbowX + Math.cos(ang) * 38;
      const handY = elbowY + Math.sin(ang) * 38;

      drawLimb(cx - 10, floorY - 4, cx - 6, floorY - 48, 11);
      drawLimb(cx - 6, floorY - 48, hipX, hipY, 13);
      drawSneaker(cx - 10, floorY - 2, 1);
      drawLimb(hipX, hipY, shX, shY, 15.5);
      drawLimb(shX, shY, elbowX, elbowY, 10.5, isPeak ? '#fde047' : 'rgba(255,250,245,0.92)', isPeak);
      drawLimb(elbowX, elbowY, handX, handY, 9);
      drawJoint(shX, shY - 22, 14);
      drawJoint(elbowX, elbowY, 4.5);
      drawDumbbell(handX, handY, ang + 1.57, 0.95);

      phaseText = phase > 0.65 ? 'SQUEEZE BICEPS AT TOP' : 'ELBOWS PINNED · LOWER SLOW';
    } else if (kind === 'lateral_raise') {
      const hipX = cx;
      const hipY = floorY - 92;
      const shY = hipY - 64;
      const spread = 16 + phase * 64;
      const handY = shY + 52 - phase * 52;

      drawLimb(cx - 14, floorY - 4, hipX - 6, hipY, 13);
      drawLimb(cx + 14, floorY - 4, hipX + 6, hipY, 13);
      drawSneaker(cx - 14, floorY - 2, -1);
      drawSneaker(cx + 14, floorY - 2, 1);
      drawLimb(hipX, hipY, cx, shY, 16);
      drawLimb(cx - 16, shY, cx - spread, handY, 9.5, isPeak ? '#fde047' : 'rgba(255,250,245,0.92)', isPeak);
      drawLimb(cx + 16, shY, cx + spread, handY, 9.5, isPeak ? '#fde047' : 'rgba(255,250,245,0.92)', isPeak);
      drawJoint(cx, shY - 22, 14);
      drawDumbbell(cx - spread, handY, 0, 0.85);
      drawDumbbell(cx + spread, handY, 0, 0.85);

      phaseText = phase > 0.65 ? 'HOLD AT SHOULDER HEIGHT' : 'LEAD WITH ELBOWS';
    } else if (kind === 'plank') {
      const breathe = Math.sin(elapsed * 2.2) * 3;
      const ankleX = cx - 86;
      const ankleY = floorY - 6;
      const hipX = cx - 8;
      const hipY = floorY - 48 + breathe;
      const shX = cx + 64;
      const shY = floorY - 52 + breathe;

      drawLimb(ankleX, ankleY, hipX, hipY, 13);
      drawSneaker(ankleX, floorY - 2, -1);
      drawLimb(hipX, hipY, shX, shY, 15.5, '#fde047', true);
      drawLimb(shX, shY, shX + 4, floorY - 6, 10);
      drawLimb(shX + 4, floorY - 6, shX + 30, floorY - 6, 9);
      drawJoint(shX + 20, shY - 12, 13);

      phaseText = 'CORE BRACED · STRAIGHT SPINE';
    } else if (kind === 'lat_row') {
      const hipX = cx + 18;
      const hipY = floorY - 38;
      const shX = hipX + 12 * (1 - phase);
      const shY = hipY - 62;
      const handX = cx - 44 + phase * 48;
      const handY = shY + 26;

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 105, shY + 26);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      drawLimb(cx - 52, floorY - 24, hipX, hipY, 13);
      drawSneaker(cx - 52, floorY - 20, -1);
      drawLimb(hipX, hipY, shX, shY, 15.5, isPeak ? '#fde047' : 'rgba(255,250,245,0.92)', isPeak);
      drawLimb(shX, shY, shX - 18 + phase * 30, shY + 28, 9.5);
      drawLimb(shX - 18 + phase * 30, shY + 28, handX, handY, 9);
      drawJoint(shX, shY - 22, 13);

      phaseText = phase > 0.65 ? 'SQUEEZE SHOULDER BLADES' : 'EXTEND WITH CONTROL';
    } else if (kind === 'tricep_pushdown') {
      const hipY = floorY - 90;
      const shY = hipY - 62;
      const elbowX = cx - 8;
      const elbowY = shY + 34;
      const handX = elbowX - 14 + phase * 6;
      const handY = elbowY - 12 + phase * 48;

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(handX - 10, shY - 56);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      drawLimb(cx + 8, floorY - 4, cx + 2, hipY, 13);
      drawSneaker(cx + 8, floorY - 2, -1);
      drawLimb(cx + 2, hipY, cx, shY, 15.5);
      drawLimb(cx, shY, elbowX, elbowY, 10);
      drawLimb(elbowX, elbowY, handX, handY, 9.5, isPeak ? '#fde047' : 'rgba(255,250,245,0.92)', isPeak);
      drawJoint(cx, shY - 22, 13);

      phaseText = phase > 0.65 ? 'LOCK OUT & FLARE ROPE' : 'KEEP ELBOWS PINNED';
    } else {
      const hinge = phase;
      const hipX = cx + hinge * 28;
      const hipY = floorY - 92 + hinge * 10;
      const shX = hipX - hinge * 56;
      const shY = hipY - 62 + hinge * 42;
      const barY = shY + 56 - hinge * 8;

      drawLimb(cx, floorY - 4, cx - 6, floorY - 46, 11);
      drawLimb(cx - 6, floorY - 46, hipX, hipY, 13.5, isPeak ? '#fde047' : 'rgba(255,250,245,0.92)', isPeak);
      drawSneaker(cx, floorY - 2, -1);
      drawLimb(hipX, hipY, shX, shY, 15.5);
      drawLimb(shX, shY, shX - 6, barY, 9.5);
      drawJoint(shX - 12, shY - 18, 13);
      drawDumbbell(shX - 6, barY, 0, 1.15);

      phaseText = phase > 0.65 ? 'HINGE HIPS BACK · FLAT BACK' : 'DRIVE HIPS FORWARD';
    }

    if (!isDetailView) {
      ctx.save();
      ctx.font = '500 11px Outfit, sans-serif';
      ctx.textAlign = 'center';
      const badgeW = Math.min(w - 48, ctx.measureText(phaseText).width + 44);
      const badgeX = cx - badgeW / 2;
      const badgeY = floorY + 14;
      ctx.fillStyle = 'rgba(18, 12, 8, 0.78)';
      ctx.beginPath();
      ctx.roundRect(badgeX, badgeY, badgeW, 24, 12);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(badgeX + 14, badgeY + 12, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 250, 245, 0.92)';
      ctx.fillText(phaseText, cx + 6, badgeY + 16);
      ctx.restore();
    }

    rafId = requestAnimationFrame(renderFrame);
    if (isDetailView) detailDemoRaf = rafId;
    else playerDemoRaf = rafId;
  };

  rafId = requestAnimationFrame(renderFrame);
  return rafId;
}

function startPlayerDemo() {
  stopPlayerDemo();
}

function startDetailDemo() {
  stopDetailDemo();
}

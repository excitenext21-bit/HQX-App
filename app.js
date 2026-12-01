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

// Audio Beep Generator using Web Audio API
function playBeep(freq = 600, duration = 0.15) {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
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
  } catch (_) {}
}

// Show In-App Toast
function showToast(msg) {
  const toast = document.getElementById('appToast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
}

// Speak text using SpeechSynthesis
function speakQuote(text) {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.95;
    utter.pitch = 1.0;
    window.speechSynthesis.speak(utter);
    showToast('🔊 Playing Quote Audio...');
  } else {
    showToast('Speech audio not supported on this device');
  }
}

// Live Status Bar Time
function updateClock() {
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
function switchTab(tabName) {
  currentTab = tabName;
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

// Render Home Screen
function renderHomeScreen() {
  // Render Daily Quote
  const quote = APP_DATA.quotes[0];
  const quoteContainer = document.getElementById('homeQuote');
  if (quoteContainer && quote) {
    quoteContainer.innerHTML = `
      <div class="quote-card">
        <div class="quote-badge">⚡ Daily Samurai Ikigai</div>
        <p class="quote-text">"${quote.quote}"</p>
        <div class="quote-author">
          <span>— ${quote.author} (${quote.book})</span>
          <div class="quote-actions">
            <button class="quote-action-btn" onclick="speakQuote('${quote.quote.replace(/'/g, "\\'")}')" title="Listen">🔊</button>
            <button class="quote-action-btn" onclick="copyQuote('${quote.quote.replace(/'/g, "\\'")}')" title="Share">📋</button>
          </div>
        </div>
      </div>
    `;
  }

  // Render Featured Workouts
  const featuredContainer = document.getElementById('featuredWorkoutsList');
  if (featuredContainer) {
    featuredContainer.innerHTML = APP_DATA.workouts.slice(0, 3).map(workout => `
      <div class="workout-card" onclick="openWorkout(${workout.id})">
        <div class="workout-card-img-wrap">
          <img class="workout-card-img" src="images/${workout.image}" alt="${workout.title}">
          <div class="workout-badges">
            <span class="badge badge-goal">${workout.goal}</span>
            <span class="badge badge-level">${workout.level}</span>
          </div>
        </div>
        <div class="workout-info">
          <div class="workout-title">${workout.title}</div>
          <div class="workout-meta">
            <span>⏱️ ${workout.duration}</span>
            <span>🔥 ${workout.calories}</span>
            <span>💪 ${workout.exerciseIds.length} Exercises</span>
          </div>
        </div>
      </div>
    `).join('');
  }
}

// Render Workouts Screen
function renderWorkoutsScreen(filterGoal = 'all') {
  const container = document.getElementById('workoutsList');
  if (!container) return;

  const filtered = filterGoal === 'all' 
    ? APP_DATA.workouts 
    : APP_DATA.workouts.filter(w => w.goal === filterGoal);

  container.innerHTML = filtered.map(workout => `
    <div class="workout-card" onclick="openWorkout(${workout.id})">
      <div class="workout-card-img-wrap">
        <img class="workout-card-img" src="images/${workout.image}" alt="${workout.title}">
        <div class="workout-badges">
          <span class="badge badge-goal">${workout.goal}</span>
          <span class="badge badge-level">${workout.level}</span>
        </div>
      </div>
      <div class="workout-info">
        <div class="workout-title">${workout.title}</div>
        <div class="workout-meta">
          <span>⏱️ ${workout.duration}</span>
          <span>🔥 ${workout.calories}</span>
          <span>🎯 ${workout.level}</span>
        </div>
      </div>
    </div>
  `).join('');
}

// Render Exercises Screen
function renderExercisesScreen(filterBodypart = 'all', searchQuery = '') {
  const container = document.getElementById('exercisesGrid');
  if (!container) return;

  let list = APP_DATA.exercises;
  if (filterBodypart !== 'all') {
    list = list.filter(ex => ex.bodypart.toLowerCase().includes(filterBodypart.toLowerCase()));
  }
  if (searchQuery.trim() !== '') {
    list = list.filter(ex => ex.title.toLowerCase().includes(searchQuery.toLowerCase()) || ex.bodypart.toLowerCase().includes(searchQuery.toLowerCase()));
  }

  if (list.length === 0) {
    container.innerHTML = `<div style="grid-column: span 2; text-align: center; color: var(--text-muted); padding: 30px;">No exercises found matching "${searchQuery}"</div>`;
    return;
  }

  container.innerHTML = list.map(exercise => `
    <div class="exercise-card" onclick="openExerciseDetail(${exercise.id})">
      <img src="images/${exercise.image}" alt="${exercise.title}">
      <div class="exercise-card-info">
        <div class="exercise-card-title">${exercise.title}</div>
        <div class="exercise-card-sub">${exercise.bodypart} • ${exercise.sets} sets</div>
      </div>
    </div>
  `).join('');
}

// Render Recipes Screen
function renderRecipesScreen() {
  const container = document.getElementById('recipesList');
  if (!container) return;

  container.innerHTML = APP_DATA.recipes.map(recipe => `
    <div class="recipe-card" onclick="openRecipeDetail(${recipe.id})">
      <div class="recipe-img-wrap">
        <img class="recipe-img" src="images/${recipe.image}" alt="${recipe.title}">
        <span class="badge badge-goal" style="position: absolute; top: 10px; left: 10px;">${recipe.category}</span>
      </div>
      <div class="recipe-info">
        <div class="recipe-title">${recipe.title}</div>
        <div class="recipe-meta">
          <span>🔥 ${recipe.calories}</span>
          <span>⏱️ ${recipe.time}</span>
          <span>🥣 ${recipe.servings} Servings</span>
        </div>
      </div>
    </div>
  `).join('');
}

// Render Quotes Screen
function renderQuotesScreen() {
  const container = document.getElementById('quotesList');
  if (!container) return;

  container.innerHTML = APP_DATA.quotes.map(quote => `
    <div class="quote-card" style="margin-bottom: 14px;">
      <div class="quote-badge">🥋 Manny Anchan Quotes</div>
      <p class="quote-text">"${quote.quote}"</p>
      <div class="quote-author">
        <span>From: ${quote.book}</span>
        <div class="quote-actions">
          <button class="quote-action-btn" onclick="speakQuote('${quote.quote.replace(/'/g, "\\'")}')">🔊</button>
          <button class="quote-action-btn" onclick="copyQuote('${quote.quote.replace(/'/g, "\\'")}')">📋</button>
        </div>
      </div>
    </div>
  `).join('');
}

// Open Workout Session
function openWorkout(workoutId) {
  const workout = APP_DATA.workouts.find(w => w.id === workoutId);
  if (!workout) return;
  currentWorkout = workout;
  currentExerciseIndex = 0;

  const player = document.getElementById('workoutPlayer');
  if (!player) return;

  loadCurrentPlayerExercise();
  player.classList.add('active');
}

function loadCurrentPlayerExercise() {
  if (!currentWorkout) return;
  const exerciseId = currentWorkout.exerciseIds[currentExerciseIndex];
  const exercise = APP_DATA.exercises.find(e => e.id === exerciseId) || APP_DATA.exercises[0];

  document.getElementById('playerTitle').textContent = currentWorkout.title;
  document.getElementById('playerExerciseTitle').textContent = exercise.title;
  document.getElementById('playerExerciseSub').textContent = `Exercise ${currentExerciseIndex + 1} of ${currentWorkout.exerciseIds.length} • ${exercise.bodypart} (${exercise.sets} Sets × ${exercise.reps})`;
  document.getElementById('playerImg').src = `images/${exercise.image}`;

  resetTimer(45);
}

function closeWorkoutPlayer() {
  pauseTimer();
  const player = document.getElementById('workoutPlayer');
  if (player) player.classList.remove('active');
}

// Timer Controls
function resetTimer(seconds = 45) {
  pauseTimer();
  timerSeconds = seconds;
  timerInitial = seconds;
  updateTimerDisplay();
}

function toggleTimer() {
  if (isTimerRunning) {
    pauseTimer();
  } else {
    startTimer();
  }
}

function startTimer() {
  if (isTimerRunning) return;
  isTimerRunning = true;
  document.getElementById('playBtnIcon').textContent = '⏸️';
  playBeep(880, 0.2);

  timerInterval = setInterval(() => {
    timerSeconds--;
    updateTimerDisplay();

    if (timerSeconds <= 3 && timerSeconds > 0) {
      playBeep(440, 0.1);
    }

    if (timerSeconds <= 0) {
      pauseTimer();
      playBeep(1200, 0.5);
      showToast('🎉 Exercise Set Complete!');
      setTimeout(nextExercise, 1200);
    }
  }, 1000);
}

function pauseTimer() {
  isTimerRunning = false;
  clearInterval(timerInterval);
  const playBtnIcon = document.getElementById('playBtnIcon');
  if (playBtnIcon) playBtnIcon.textContent = '▶️';
}

function updateTimerDisplay() {
  const numberEl = document.getElementById('timerNumber');
  const progressCircle = document.getElementById('timerProgress');
  if (numberEl) numberEl.textContent = timerSeconds;

  if (progressCircle) {
    const totalLength = 440;
    const progress = (timerInitial - timerSeconds) / timerInitial;
    progressCircle.style.strokeDashoffset = totalLength * (1 - progress);
  }
}

function nextExercise() {
  if (!currentWorkout) return;
  if (currentExerciseIndex < currentWorkout.exerciseIds.length - 1) {
    currentExerciseIndex++;
    loadCurrentPlayerExercise();
    showToast(`Next: ${document.getElementById('playerExerciseTitle').textContent}`);
  } else {
    showToast('🏆 Full Workout Finished! Outstanding discipline!');
    closeWorkoutPlayer();
  }
}

function prevExercise() {
  if (currentExerciseIndex > 0) {
    currentExerciseIndex--;
    loadCurrentPlayerExercise();
  }
}

// Exercise Detail Modal
function openExerciseDetail(id) {
  const exercise = APP_DATA.exercises.find(e => e.id === id);
  if (!exercise) return;

  const detailModal = document.getElementById('exerciseDetailModal');
  if (!detailModal) return;

  document.getElementById('detailImg').src = `images/${exercise.image}`;
  document.getElementById('detailTitle').textContent = exercise.title;
  document.getElementById('detailMeta').textContent = `${exercise.bodypart} • ${exercise.equipment} • ${exercise.level}`;
  document.getElementById('detailSets').textContent = `${exercise.sets} Sets`;
  document.getElementById('detailReps').textContent = `${exercise.reps} Reps`;
  document.getElementById('detailRest').textContent = `${exercise.rest}s Rest`;
  document.getElementById('detailInstructions').textContent = exercise.instructions;
  document.getElementById('detailTips').textContent = exercise.tips;

  detailModal.classList.add('active');
}

function closeExerciseDetail() {
  const detailModal = document.getElementById('exerciseDetailModal');
  if (detailModal) detailModal.classList.remove('active');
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
  ingList.innerHTML = recipe.ingredients.map(ing => `<li>${ing}</li>`).join('');
  document.getElementById('recipeDetailInstructions').textContent = recipe.instructions;

  modal.classList.add('active');
}

function closeRecipeDetail() {
  const modal = document.getElementById('recipeDetailModal');
  if (modal) modal.classList.remove('active');
}

// Copy Quote to Clipboard
function copyQuote(text) {
  navigator.clipboard.writeText(`"${text}" — Manny Anchan (Happiness Samurai)`)
    .then(() => showToast('📋 Quote copied to clipboard!'))
    .catch(() => showToast('Failed to copy'));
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
  const btn = document.getElementById('soundToggleBtn');
  if (btn) btn.textContent = soundEnabled ? '🔊 Sound On' : '🔇 Muted';
  showToast(soundEnabled ? '🔊 Audio Effects Enabled' : '🔇 Muted');
}

// ==================== AUTHENTICATION & LOGIN FLOW ====================
let currentUser = null;

function checkAuthStatus() {
  const savedUser = localStorage.getItem('samurai_user') || sessionStorage.getItem('samurai_user');
  const loginScreen = document.getElementById('loginScreen');

  if (savedUser) {
    try {
      currentUser = JSON.parse(savedUser);
      updateUserUI(currentUser);
      if (loginScreen) loginScreen.classList.add('hidden');
      return true;
    } catch (_) {}
  }

  // Not logged in -> Start with the Login Screen!
  if (loginScreen) {
    loginScreen.classList.remove('hidden');
  }
  return false;
}

function handleMobileLogin(event) {
  if (event) event.preventDefault();

  const usernameInput = document.getElementById('loginUsername');
  const passwordInput = document.getElementById('loginPassword');
  const rememberMe = document.getElementById('rememberMe');

  const username = usernameInput ? usernameInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value.trim() : '';

  if (!username || !password) {
    showToast('⚠️ Please enter both email and password');
    return;
  }

  const submitBtn = document.getElementById('loginSubmitBtn');
  if (submitBtn) {
    submitBtn.innerHTML = '<span>Verifying Samurai Credentials...</span>';
    submitBtn.disabled = true;
  }

  // Simulate network verification against data_login.php
  setTimeout(() => {
    playBeep(920, 0.2);
    const user = {
      email: username,
      name: username.includes('@') ? username.split('@')[0] : username,
      avatar: 'assets/author.jpg',
      streak: 7
    };

    currentUser = user;
    if (rememberMe && rememberMe.checked) {
      localStorage.setItem('samurai_user', JSON.stringify(user));
    } else {
      sessionStorage.setItem('samurai_user', JSON.stringify(user));
    }

    updateUserUI(user);

    const loginScreen = document.getElementById('loginScreen');
    if (loginScreen) {
      loginScreen.classList.add('hidden');
    }

    if (submitBtn) {
      submitBtn.innerHTML = '<span>Sign In as Samurai</span><span>➔</span>';
      submitBtn.disabled = false;
    }

    showToast(`🥋 Welcome, Samurai ${user.name}!`);
    switchTab('home');
  }, 500);
}

function handleBiometricLogin() {
  playBeep(1046, 0.15);
  showToast('⚡ Face ID Verified!');

  const user = {
    email: 'manny@happinesssamurai.com',
    name: 'Manny Anchan',
    avatar: 'assets/author.jpg',
    streak: 8
  };

  currentUser = user;
  localStorage.setItem('samurai_user', JSON.stringify(user));
  updateUserUI(user);

  setTimeout(() => {
    const loginScreen = document.getElementById('loginScreen');
    if (loginScreen) loginScreen.classList.add('hidden');
    showToast('🥋 Biometric Login Successful!');
    switchTab('home');
  }, 400);
}

function continueAsGuest() {
  playBeep(659, 0.15);
  const user = {
    email: 'guest@happiness.com',
    name: 'Guest Samurai',
    avatar: 'assets/logo.jpg',
    streak: 1
  };
  currentUser = user;
  updateUserUI(user);
  const loginScreen = document.getElementById('loginScreen');
  if (loginScreen) loginScreen.classList.add('hidden');
  showToast('🥋 Entered as Guest Samurai');
  switchTab('home');
}

function handleLogout() {
  playBeep(440, 0.15);
  localStorage.removeItem('samurai_user');
  sessionStorage.removeItem('samurai_user');
  currentUser = null;

  const loginScreen = document.getElementById('loginScreen');
  if (loginScreen) {
    loginScreen.classList.remove('hidden');
  }
  showToast('🔒 Logged Out Successfully');
}

function handleForgotPassword() {
  const email = prompt('Enter your registered email for password recovery:', 'samurai@happiness.com');
  if (email) {
    showToast(`📩 Recovery dispatch sent to ${email}`);
  }
}

function togglePasswordVisibility() {
  const pw = document.getElementById('loginPassword');
  if (pw) {
    pw.type = pw.type === 'password' ? 'text' : 'password';
  }
}

function updateUserUI(user) {
  const nameEl = document.getElementById('headerUserName');
  const avatarEl = document.getElementById('headerAvatar');
  if (nameEl && user?.name) nameEl.textContent = user.name;
  if (avatarEl && user?.avatar) avatarEl.src = user.avatar;
}

// Initialize on DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  updateClock();
  setInterval(updateClock, 1000);

  // Check login state first (shows login model if unauthenticated)
  checkAuthStatus();

  renderHomeScreen();
  renderWorkoutsScreen();
  renderExercisesScreen();
  renderRecipesScreen();
  renderQuotesScreen();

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

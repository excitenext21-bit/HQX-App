const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '5000', 10);
const PUBLIC_DIR = __dirname;
const DB_PATH = path.join(__dirname, 'db.json');

const ALLOWED_COLLECTIONS = new Set([
  'goals',
  'levels',
  'bodyparts',
  'equipments',
  'workouts',
  'exercises',
  'quotes',
  'recipes',
  'posts',
  'users'
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4'
};

function getLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeStats(stats) {
  const s = stats || {};
  const today = getLocalDateStr(new Date());
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yesterday = getLocalDateStr(yestDate);

  const rawStreak = Number(s.streakDays) || 0;
  const lastDate = s.lastCompletedDate || null;
  const streakActive = rawStreak > 0 && (lastDate === today || lastDate === yesterday);
  const effectiveStreakDays = streakActive ? rawStreak : 0;

  const dailyLogs = (s.dailyLogs && typeof s.dailyLogs === 'object' && !Array.isArray(s.dailyLogs))
    ? { ...s.dailyLogs }
    : {};

  // Calculate Active Time & Calories strictly based on active streak days
  let streakMinutes = 0;
  let streakCalories = 0;
  if (effectiveStreakDays > 0) {
    const anchor = lastDate === today ? new Date() : yestDate;
    for (let i = 0; i < effectiveStreakDays; i++) {
      const dt = new Date(anchor);
      dt.setDate(dt.getDate() - i);
      const key = getLocalDateStr(dt);
      const entry = dailyLogs[key];
      if (entry) {
        streakMinutes += Number(entry.minutes) || 0;
        streakCalories += Number(entry.calories) || 0;
      }
    }
  }

  const exercisePRs = (s.exercisePRs && typeof s.exercisePRs === 'object' && !Array.isArray(s.exercisePRs))
    ? { ...s.exercisePRs }
    : {};

  return {
    completedWorkouts: Number(s.completedWorkouts) || 0,
    totalMinutes: Number(s.totalMinutes) || 0,
    totalCalories: Number(s.totalCalories) || 0,
    streakDays: effectiveStreakDays,
    streakMinutes,
    streakCalories,
    longestStreak: Math.max(Number(s.longestStreak) || 0, effectiveStreakDays),
    lastCompletedDate: lastDate,
    activityDates: Array.isArray(s.activityDates) ? s.activityDates : [],
    dailyLogs,
    exercisePRs,
    weeklyGoal: Number(s.weeklyGoal) || 5
  };
}

function mergeExercisePRs(existingPRs, logs) {
  const prs = (existingPRs && typeof existingPRs === 'object' && !Array.isArray(existingPRs))
    ? { ...existingPRs }
    : {};
  if (!Array.isArray(logs)) return prs;
  const now = new Date().toISOString();
  logs.forEach(entry => {
    const idKey = String(entry?.exerciseId || '').trim();
    if (!idKey) return;
    const w = Math.max(0, Number(entry.weight) || 0);
    const r = Math.max(0, Number(entry.reps) || 0);
    const vol = w > 0 ? +(w * r).toFixed(1) : r;
    const est1RM = w > 0 && r > 0 ? +(w * (1 + r / 30)).toFixed(1) : 0;
    const prev = prs[idKey] || {};
    prs[idKey] = {
      exerciseId: Number(idKey) || entry.exerciseId,
      title: String(entry.title || prev.title || '').trim(),
      bestWeight: Math.max(Number(prev.bestWeight) || 0, w),
      bestReps: Math.max(Number(prev.bestReps) || 0, r),
      bestVolume: Math.max(Number(prev.bestVolume) || 0, vol),
      est1RM: Math.max(Number(prev.est1RM) || 0, est1RM),
      lastWeight: w,
      lastReps: r,
      unit: String(entry.unit || prev.unit || 'kg'),
      updatedAt: now
    };
  });
  return prs;
}

function applyStreakForToday(stats, addMinutes = 0, addCalories = 0, sessionInfo = null) {
  const s = normalizeStats(stats);
  const today = getLocalDateStr(new Date());
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yesterday = getLocalDateStr(yestDate);

  const alreadyLoggedToday = s.lastCompletedDate === today || s.activityDates.includes(today);
  if (!alreadyLoggedToday) {
    if (s.lastCompletedDate === yesterday) {
      s.streakDays = (s.streakDays || 0) + 1;
    } else {
      s.streakDays = 1;
    }
    s.activityDates = [...new Set([...s.activityDates, today])].slice(-90);
  }
  s.lastCompletedDate = today;

  if (!s.dailyLogs[today]) {
    s.dailyLogs[today] = { minutes: 0, calories: 0, workouts: 0, sessions: [] };
  }
  if (!Array.isArray(s.dailyLogs[today].sessions)) {
    s.dailyLogs[today].sessions = [];
  }

  if (addMinutes > 0 || addCalories > 0) {
    s.dailyLogs[today].minutes += addMinutes;
    s.dailyLogs[today].calories += addCalories;
    s.dailyLogs[today].workouts += 1;
    s.dailyLogs[today].sessions.unshift({
      type: 'workout',
      title: sessionInfo?.title || 'Samurai Workout',
      minutes: addMinutes,
      calories: addCalories,
      at: new Date().toISOString()
    });
  } else if (!alreadyLoggedToday || (sessionInfo && sessionInfo.type === 'checkin')) {
    const hasCheckinToday = s.dailyLogs[today].sessions.some(item => item.type === 'checkin');
    if (!hasCheckinToday) {
      s.dailyLogs[today].sessions.unshift({
        type: 'checkin',
        title: 'Daily Samurai Check-In',
        minutes: 0,
        calories: 0,
        at: new Date().toISOString()
      });
    }
  }
  s.dailyLogs[today].sessions = s.dailyLogs[today].sessions.slice(0, 30);

  s.longestStreak = Math.max(s.longestStreak || 0, s.streakDays);
  return { stats: normalizeStats(s), incremented: !alreadyLoggedToday };
}

function ensureDb() {
  if (!fs.existsSync(DB_PATH)) {
    const seed = require('./data.js');
    const initialDb = {
      ...seed,
      stats: normalizeStats({
        completedWorkouts: 0,
        totalMinutes: 28,
        totalCalories: 340,
        streakDays: 0,
        longestStreak: 0,
        lastCompletedDate: null,
        activityDates: [],
        weeklyGoal: 5
      })
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initialDb, null, 2), 'utf8');
  }
}

function readDb() {
  ensureDb();
  const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  db.stats = normalizeStats(db.stats);
  if (!Array.isArray(db.users)) db.users = [];
  return db;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function createEmptyStats() {
  return normalizeStats({
    completedWorkouts: 0,
    totalMinutes: 0,
    totalCalories: 0,
    streakDays: 0,
    longestStreak: 0,
    lastCompletedDate: null,
    activityDates: [],
    dailyLogs: {},
    weeklyGoal: 5
  });
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, passwordSalt, ...safe } = user;
  safe.stats = normalizeStats(user.stats || createEmptyStats());
  return safe;
}

function writeDb(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function getNetworkIps() {
  const ips = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const net of ifaces[name]) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

async function handleApi(req, res, pathname) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  // GET /api/data - Full database for Mobile App & Admin
  if (pathname === '/api/data' && req.method === 'GET') {
    const db = readDb();
    db.users = (db.users || []).map(sanitizeUser);
    return sendJson(res, 200, db);
  }

  // GET /api/images - List available images in /images
  if (pathname === '/api/images' && req.method === 'GET') {
    const imgDir = path.join(PUBLIC_DIR, 'images');
    const files = fs.existsSync(imgDir)
      ? fs.readdirSync(imgDir).filter(f => /\.(png|jpe?g|webp|gif)$/i.test(f)).sort()
      : [];
    return sendJson(res, 200, { images: files });
  }

  // POST /api/auth/signup
  if (pathname === '/api/auth/signup' && req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const goal = String(body.goal || 'Samurai Mind & Body').trim() || 'Samurai Mind & Body';

      if (!name || !email || !email.includes('@')) {
        return sendJson(res, 400, { ok: false, error: 'Please enter a valid name and email address.' });
      }
      if (password.length < 4) {
        return sendJson(res, 400, { ok: false, error: 'Password must be at least 4 characters.' });
      }

      const db = readDb();
      const existing = db.users.find(u => String(u.email || '').trim().toLowerCase() === email);
      if (existing) {
        return sendJson(res, 409, { ok: false, error: 'An account with this email already exists. Please Sign In.' });
      }

      const { salt, hash } = hashPassword(password);
      const nextId = db.users.reduce((max, u) => Math.max(max, Number(u.id) || 0), 0) + 1;
      const now = new Date().toISOString();
      const newUser = {
        id: nextId,
        name,
        email,
        phone: '',
        gender: '',
        dob: '',
        profession: '',
        goal,
        provider: 'Email',
        avatar: '',
        passwordSalt: salt,
        passwordHash: hash,
        stats: createEmptyStats(),
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now
      };
      db.users.push(newUser);
      writeDb(db);
      return sendJson(res, 201, { ok: true, isFirstLogin: true, user: sanitizeUser(newUser) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // POST /api/auth/login
  if (pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const identifier = String(body.email || body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!identifier || !password) {
        return sendJson(res, 400, { ok: false, error: 'Please enter your email and password.' });
      }

      const db = readDb();
      const user = db.users.find(u =>
        String(u.email || '').trim().toLowerCase() === identifier ||
        String(u.name || '').trim().toLowerCase() === identifier
      );
      if (!user) {
        return sendJson(res, 401, { ok: false, error: 'No account found for that email. Please Sign Up first.' });
      }

      if (user.provider && user.provider !== 'Email' && !user.passwordHash) {
        return sendJson(res, 401, {
          ok: false,
          error: `This account is linked with ${user.provider}. Please continue with ${user.provider}.`
        });
      }

      if (!verifyPassword(password, user.passwordSalt, user.passwordHash)) {
        return sendJson(res, 401, { ok: false, error: 'Incorrect password. Please try again.' });
      }

      if (!user.stats) {
        user.stats = createEmptyStats();
      } else {
        user.stats = normalizeStats(user.stats);
      }
      const isFirstLogin = !user.lastLoginAt;
      user.lastLoginAt = new Date().toISOString();
      user.updatedAt = user.lastLoginAt;
      writeDb(db);
      return sendJson(res, 200, { ok: true, isFirstLogin, user: sanitizeUser(user) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // POST /api/auth/social (Google / Apple)
  if (pathname === '/api/auth/social' && req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const provider = body.provider === 'Apple' ? 'Apple' : 'Google';
      const email = String(body.email || '').trim().toLowerCase();
      const name = String(body.name || '').trim();

      if (!email || !email.includes('@')) {
        return sendJson(res, 400, { ok: false, error: `Please enter a valid ${provider} email address.` });
      }

      const db = readDb();
      let user = db.users.find(u => String(u.email || '').trim().toLowerCase() === email);
      const now = new Date().toISOString();

      if (user) {
        if (!user.name && name) user.name = name;
        if (!user.provider) user.provider = provider;
        user.stats = normalizeStats(user.stats || createEmptyStats());
        user.lastLoginAt = now;
        user.updatedAt = now;
        writeDb(db);
        return sendJson(res, 200, { ok: true, isNew: false, user: sanitizeUser(user) });
      }

      const nextId = db.users.reduce((max, u) => Math.max(max, Number(u.id) || 0), 0) + 1;
      const derivedName = name || email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      user = {
        id: nextId,
        name: derivedName,
        email,
        phone: '',
        gender: '',
        dob: '',
        profession: '',
        goal: 'Samurai Mind & Body',
        provider,
        avatar: '',
        stats: createEmptyStats(),
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now
      };
      db.users.push(user);
      writeDb(db);
      return sendJson(res, 201, { ok: true, isNew: true, user: sanitizeUser(user) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // POST /api/auth/forgot
  if (pathname === '/api/auth/forgot' && req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const newPassword = String(body.newPassword || '');
      if (!email || !email.includes('@')) {
        return sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
      }
      const db = readDb();
      const user = db.users.find(u => String(u.email || '').trim().toLowerCase() === email);
      if (!user) {
        return sendJson(res, 404, { ok: false, error: 'No account found with that email address.' });
      }
      if (newPassword) {
        if (newPassword.length < 4) {
          return sendJson(res, 400, { ok: false, error: 'New password must be at least 4 characters.' });
        }
        const { salt, hash } = hashPassword(newPassword);
        user.passwordSalt = salt;
        user.passwordHash = hash;
        user.updatedAt = new Date().toISOString();
        writeDb(db);
        return sendJson(res, 200, { ok: true, reset: true, message: 'Password updated! You can now Sign In.' });
      }
      return sendJson(res, 200, { ok: true, reset: false, message: `Recovery verified for ${email}.` });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // POST /api/auth/delete-account
  if (pathname === '/api/auth/delete-account' && req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const userId = body.userId !== undefined && body.userId !== null && String(body.userId).trim() !== ''
        ? String(body.userId).trim()
        : '';
      const email = String(body.email || '').trim().toLowerCase();
      if (!userId && !email) {
        return sendJson(res, 400, { ok: false, error: 'Missing account identifier.' });
      }
      const db = readDb();
      const idx = (db.users || []).findIndex(u => {
        if (userId && String(u.id) === userId) {
          const uEmail = String(u.email || '').trim().toLowerCase();
          return !email || !uEmail || uEmail === email;
        }
        return Boolean(email && String(u.email || '').trim().toLowerCase() === email);
      });
      if (idx === -1) {
        return sendJson(res, 200, { ok: true, deleted: false, localOnly: true, message: 'Account cleared from device.' });
      }
      const [removed] = db.users.splice(idx, 1);
      writeDb(db);
      return sendJson(res, 200, {
        ok: true,
        deleted: true,
        deletedUserId: removed ? removed.id : userId,
        message: 'Account and associated stats permanently deleted.'
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // POST /api/admin/login
  if (pathname === '/api/admin/login' && req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const user = String(body.username || '').trim().toLowerCase();
      const pass = String(body.password || '');
      if ((user === 'admin' || user === 'manny@happinesssamurai.com') && pass === 'samurai123') {
        return sendJson(res, 200, {
          ok: true,
          user: { username: user, name: 'Manny Anchan', role: 'Super Admin' }
        });
      }
      return sendJson(res, 401, { ok: false, error: 'Invalid admin credentials' });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // POST /api/stats/complete-workout
  if (pathname === '/api/stats/complete-workout' && req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const db = readDb();
      const mins = parseInt(body.minutes, 10) || 15;
      const cals = parseInt(body.calories, 10) || 120;
      const sessionInfo = {
        type: 'workout',
        title: String(body.workoutTitle || body.title || 'Samurai Workout').trim(),
        setsCompleted: Number(body.setsCompleted) || 0,
        totalVolume: Number(body.totalVolume) || 0,
        prsCount: Number(body.prsCount) || 0
      };
      const exerciseLogs = Array.isArray(body.exerciseLogs) ? body.exerciseLogs : [];
      const { stats, incremented } = applyStreakForToday(db.stats, mins, cals, sessionInfo);
      stats.completedWorkouts += 1;
      stats.totalMinutes += mins;
      stats.totalCalories += cals;
      stats.exercisePRs = mergeExercisePRs(stats.exercisePRs, exerciseLogs);
      db.stats = stats;

      let userStats = stats;
      const userId = body.userId ? Number(body.userId) : null;
      const userEmail = body.email ? String(body.email).trim().toLowerCase() : null;
      const user = db.users.find(u => (userId && u.id === userId) || (userEmail && String(u.email || '').toLowerCase() === userEmail));
      if (user) {
        const resUser = applyStreakForToday(user.stats || createEmptyStats(), mins, cals, sessionInfo);
        resUser.stats.completedWorkouts += 1;
        resUser.stats.totalMinutes += mins;
        resUser.stats.totalCalories += cals;
        resUser.stats.exercisePRs = mergeExercisePRs(resUser.stats.exercisePRs, exerciseLogs);
        user.stats = resUser.stats;
        userStats = resUser.stats;
      }

      writeDb(db);
      return sendJson(res, 200, { ok: true, stats: userStats, streakIncremented: incremented });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // POST /api/stats/log-set (persist PRs mid-session without waiting for final workout finish)
  if (pathname === '/api/stats/log-set' && req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const db = readDb();
      const exerciseLogs = Array.isArray(body.exerciseLogs) ? body.exerciseLogs : (body.exerciseId ? [body] : []);
      db.stats.exercisePRs = mergeExercisePRs(db.stats.exercisePRs, exerciseLogs);
      let userStats = db.stats;
      const userId = body.userId ? Number(body.userId) : null;
      const userEmail = body.email ? String(body.email).trim().toLowerCase() : null;
      const user = db.users.find(u => (userId && u.id === userId) || (userEmail && String(u.email || '').toLowerCase() === userEmail));
      if (user) {
        user.stats = normalizeStats(user.stats || createEmptyStats());
        user.stats.exercisePRs = mergeExercisePRs(user.stats.exercisePRs, exerciseLogs);
        userStats = user.stats;
      }
      writeDb(db);
      return sendJson(res, 200, { ok: true, stats: userStats });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // POST /api/stats/check-in (daily Samurai streak check-in)
  if (pathname === '/api/stats/check-in' && req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const db = readDb();
      const { stats, incremented } = applyStreakForToday(db.stats);
      db.stats = stats;

      let userStats = stats;
      let userIncremented = incremented;
      const userId = body.userId ? Number(body.userId) : null;
      const userEmail = body.email ? String(body.email).trim().toLowerCase() : null;
      const user = db.users.find(u => (userId && u.id === userId) || (userEmail && String(u.email || '').toLowerCase() === userEmail));
      if (user) {
        const resUser = applyStreakForToday(user.stats || createEmptyStats());
        user.stats = resUser.stats;
        userStats = resUser.stats;
        userIncremented = resUser.incremented;
      }

      writeDb(db);
      return sendJson(res, 200, { ok: true, stats: userStats, streakIncremented: userIncremented });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // POST /api/ai/chat (24/7 AI Samurai Coach: Gemini 2.5 Flash + Built-in Live Context Engine)
  if (pathname === '/api/ai/chat' && req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const message = String(body.message || '').trim();
      if (!message) {
        return sendJson(res, 400, { ok: false, error: 'Please enter a message.' });
      }
      const db = readDb();
      const reqUser = body.user || {};
      const matchedUser = db.users.find(u =>
        (reqUser.id && u.id === Number(reqUser.id)) ||
        (reqUser.email && String(u.email || '').toLowerCase() === String(reqUser.email).trim().toLowerCase())
      );
      const userStats = matchedUser ? normalizeStats(matchedUser.stats || createEmptyStats()) : normalizeStats(reqUser.stats || createEmptyStats());
      const userName = matchedUser?.name || reqUser.name || 'Samurai';
      const userGoal = matchedUser?.goal || reqUser.goal || 'Samurai Mind & Body';

      const apiKey = process.env.GEMINI_API_KEY || db.aiConfig?.geminiApiKey || '';
      const workouts = Array.isArray(db.workouts) ? db.workouts : [];
      const exercises = Array.isArray(db.exercises) ? db.exercises : [];
      const quotes = Array.isArray(db.quotes) ? db.quotes : [];

      const findRecommendedWorkout = text => {
        const q = text.toLowerCase();
        if (q.includes('muscle') || q.includes('strength') || q.includes('hypertrophy') || q.includes('bulk')) {
          return workouts.find(w => String(w.goal).toLowerCase().includes('muscle')) || workouts[1] || workouts[0];
        }
        if (q.includes('cardio') || q.includes('fat') || q.includes('weight') || q.includes('burn') || q.includes('hiit')) {
          return workouts.find(w => String(w.goal).toLowerCase().includes('lose weight')) || workouts[2] || workouts[0];
        }
        if (q.includes('agil') || q.includes('core') || q.includes('balance') || q.includes('fast')) {
          return workouts.find(w => String(w.goal).toLowerCase().includes('agile')) || workouts[3] || workouts[0];
        }
        if (q.includes('morning') || q.includes('zen') || q.includes('mind') || q.includes('stretch') || q.includes('mobility') || q.includes('stress')) {
          return workouts.find(w => String(w.goal).toLowerCase().includes('mind')) || workouts[0];
        }
        return (userGoal && workouts.find(w => String(w.goal).toLowerCase() === userGoal.toLowerCase())) || workouts[0] || null;
      };

      if (apiKey) {
        try {
          const catalogSummary = {
            workouts: workouts.map(w => ({ id: w.id, title: w.title, goal: w.goal, level: w.level, duration: w.duration, calories: w.calories })),
            exercises: exercises.map(e => ({ title: e.title, bodypart: e.bodypart, sets: e.sets, reps: e.reps, rest: e.rest, tips: e.tips })),
            quotes: quotes.slice(0, 3).map(q => q.quote)
          };
          const systemText =
            `You are the 24/7 AI Samurai Coach inside the HappyU (Happiness Samurai) fitness & Ikigai app. ` +
            `Be encouraging, concise (2-4 short sentences), and practical. ` +
            `User: ${userName} | Goal: ${userGoal} | Active Streak: ${userStats.streakDays} days (${userStats.streakMinutes} mins, ${userStats.streakCalories} kcal). ` +
            `App catalog: ${JSON.stringify(catalogSummary)}. ` +
            `Recommend specific HappyU workouts or exercises when helpful. Never invent medical diagnoses.`;

          const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
          const contents = history.map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(m.text || '') }]
          }));
          contents.push({ role: 'user', parts: [{ text: message }] });

          const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemText }] },
              contents,
              generationConfig: { temperature: 0.7, maxOutputTokens: 320 }
            })
          });
          if (geminiRes.ok) {
            const gJson = await geminiRes.json();
            const replyText = gJson?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (replyText) {
              const lower = (message + ' ' + replyText).toLowerCase();
              const rec = /(workout|routine|train|session|suggest|plan)/.test(lower) ? findRecommendedWorkout(lower) : null;
              return sendJson(res, 200, {
                ok: true,
                mode: 'gemini',
                reply: replyText,
                recommendedWorkout: rec ? { id: rec.id, title: rec.title, goal: rec.goal, duration: rec.duration, calories: rec.calories } : null
              });
            }
          }
        } catch (_) {}
      }

      // Built-in 24/7 Context-Aware Samurai Coach Engine
      const q = message.toLowerCase();
      let reply = '';
      let recWorkout = null;

      const matchedEx = exercises.find(e => {
        const words = String(e.title || '').toLowerCase().split(/\s+/).filter(w => w.length > 3);
        return words.some(w => q.includes(w)) || q.includes(String(e.bodypart || '').toLowerCase());
      });

      if (q.includes('streak') || q.includes('progress') || q.includes('score') || q.includes('stat')) {
        if (userStats.streakDays > 0) {
          reply = `${userName}, you're on a ${userStats.streakDays}-day Samurai streak with ${userStats.streakMinutes} active minutes and ${userStats.streakCalories} kcal logged in this streak! Complete one short session or tap Check In daily to protect it.`;
        } else {
          reply = `${userName}, your current streak is at 0 days—today is the perfect moment to begin! Complete any HappyU routine or tap "Check In" on Home to ignite Day 1.`;
        }
        recWorkout = findRecommendedWorkout(userGoal);
      } else if (matchedEx && (q.includes('form') || q.includes('how') || q.includes('tip') || q.includes('do ') || q.includes('pain') || q.includes('technique'))) {
        reply = `For **${matchedEx.title}** (${matchedEx.sets}×${matchedEx.reps}, ${matchedEx.rest}s rest): ${matchedEx.instructions} Samurai Form Tip: ${matchedEx.tips}`;
      } else if (q.includes('workout') || q.includes('routine') || q.includes('suggest') || q.includes('plan') || q.includes('muscle') || q.includes('weight') || q.includes('cardio') || q.includes('train')) {
        recWorkout = findRecommendedWorkout(q);
        reply = recWorkout
          ? `Based on your focus, I recommend **${recWorkout.title}** (${recWorkout.duration} · ${recWorkout.calories} · ${recWorkout.level}). Tap below to preview the exercises and start your guided timer!`
          : `Head to the Workouts tab and pick a routine aligned with ${userGoal}.`;
      } else if (q.includes('ikigai') || q.includes('mind') || q.includes('stress') || q.includes('motivat') || q.includes('quote') || q.includes('sleep') || q.includes('focus')) {
        const quote = quotes[Math.floor(Math.random() * Math.max(1, quotes.length))];
        reply = quote
          ? `"${quote.quote}" — ${quote.author}. Take 3 slow nasal breaths (4s in, 6s out) and pair it with a light mobility session to reset your mind.`
          : `Consistency beats intensity. Take 3 slow breaths and commit to 10 mindful minutes today.`;
        recWorkout = findRecommendedWorkout('mind');
      } else if (q.includes('diet') || q.includes('food') || q.includes('eat') || q.includes('protein') || q.includes('water') || q.includes('nutrition') || q.includes('meal')) {
        reply = `Fuel your training with whole proteins, colorful greens, and 2.5–3L of water daily. Pair balanced meals ~60–90 minutes before your session for steady Samurai energy.`;
      } else if (q.includes('hi') || q.includes('hello') || q.includes('hey')) {
        recWorkout = findRecommendedWorkout(userGoal);
        reply = `Oss, ${userName}! I'm your 24/7 AI Samurai Coach. You're focused on **${userGoal}** (${userStats.streakDays}d streak). Ask me for a workout recommendation, exercise form tips, streak advice, or mindset coaching anytime!`;
      } else {
        recWorkout = findRecommendedWorkout(q + ' ' + userGoal);
        reply = `Great question, ${userName}. Stay consistent with your **${userGoal}** path—even 15–20 focused minutes today keeps your momentum alive. Want to jump into **${recWorkout?.title || 'a Samurai routine'}** or ask about a specific exercise form?`;
      }

      return sendJson(res, 200, {
        ok: true,
        mode: 'samurai-engine',
        reply,
        recommendedWorkout: recWorkout ? { id: recWorkout.id, title: recWorkout.title, goal: recWorkout.goal, duration: recWorkout.duration, calories: recWorkout.calories } : null
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // CRUD for /api/:collection and /api/:collection/:id
  const parts = pathname.replace(/^\/api\//, '').split('/').filter(Boolean);
  const collection = parts[0];
  const itemId = parts[1] ? parseInt(parts[1], 10) : null;

  if (!ALLOWED_COLLECTIONS.has(collection)) {
    return sendJson(res, 404, { error: 'Unknown API endpoint' });
  }

  const db = readDb();
  const list = Array.isArray(db[collection]) ? db[collection] : [];

  if (req.method === 'GET') {
    if (itemId !== null) {
      const found = list.find(item => item.id === itemId);
      if (!found) return sendJson(res, 404, { error: 'Not found' });
      return sendJson(res, 200, collection === 'users' ? sanitizeUser(found) : found);
    }
    return sendJson(res, 200, collection === 'users' ? list.map(sanitizeUser) : list);
  }

  if (req.method === 'POST') {
    try {
      const body = await readRequestBody(req);
      const nextId = list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
      const newItem = { ...body, id: nextId };
      if (collection === 'users') {
        delete newItem.passwordHash;
        delete newItem.passwordSalt;
        delete newItem.phpPasswordHash;
      }
      list.push(newItem);
      db[collection] = list;
      writeDb(db);
      return sendJson(res, 201, collection === 'users' ? sanitizeUser(newItem) : newItem);
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === 'PUT' && itemId !== null) {
    try {
      const body = await readRequestBody(req);
      const idx = list.findIndex(item => item.id === itemId);
      if (idx === -1) return sendJson(res, 404, { error: 'Not found' });
      const safePatch = { ...body };
      if (collection === 'users') {
        delete safePatch.passwordHash;
        delete safePatch.passwordSalt;
        delete safePatch.phpPasswordHash;
      }
      list[idx] = { ...list[idx], ...safePatch, id: itemId };
      db[collection] = list;
      writeDb(db);
      return sendJson(res, 200, collection === 'users' ? sanitizeUser(list[idx]) : list[idx]);
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === 'DELETE' && itemId !== null) {
    const idx = list.findIndex(item => item.id === itemId);
    if (idx === -1) return sendJson(res, 404, { error: 'Not found' });
    const [removed] = list.splice(idx, 1);
    db[collection] = list;
    writeDb(db);
    return sendJson(res, 200, { ok: true, removed: collection === 'users' ? sanitizeUser(removed) : removed });
  }

  return sendJson(res, 405, { error: 'Method not allowed' });
}

ensureDb();

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let pathname = decodeURIComponent(parsedUrl.pathname);

  if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname);
    return;
  }

  if (pathname === '/api.php') {
    const routeParam = parsedUrl.searchParams.get('route') || '';
    handleApi(req, res, '/api/' + routeParam.replace(/^\/+/, ''));
    return;
  }

  // Default to index.html or admin.html
  if (pathname === '/' || pathname === '/app' || pathname === '/app/') {
    pathname = '/index.html';
  } else if (pathname === '/admin' || pathname === '/admin/') {
    pathname = '/admin.html';
  }

  const safePath = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!safePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('403 Forbidden');
    return;
  }

  let targetPath = safePath;
  try {
    const stat = fs.statSync(targetPath);
    if (stat.isDirectory()) targetPath = path.join(targetPath, 'index.html');
  } catch (_) {
    if (fs.existsSync(safePath + '.html')) targetPath = safePath + '.html';
  }

  if (!fs.existsSync(targetPath)) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h1>404 Not Found - Happiness App</h1>');
    return;
  }

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const isNoStoreAsset = ext === '.html' || ext === '.css' || ext === '.js' || ext === '.json';
  const cacheHeader = isNoStoreAsset ? 'no-store, no-cache, must-revalidate' : 'no-cache';

  try {
    const stat = fs.statSync(targetPath);
    const total = stat.size;
    const range = req.headers.range;
    if (range && /^bytes=/i.test(range)) {
      const parts = range.replace(/bytes=/i, '').split('-');
      const start = Math.max(0, parseInt(parts[0], 10) || 0);
      const end = parts[1] ? Math.min(total - 1, parseInt(parts[1], 10)) : total - 1;
      if (start <= end && start < total) {
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': (end - start) + 1,
          'Content-Type': contentType,
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': cacheHeader
        });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(targetPath, { start, end }).pipe(res);
        return;
      }
    }
    const headers = {
      'Accept-Ranges': 'bytes',
      'Content-Length': total,
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': cacheHeader
    };
    if (isNoStoreAsset) {
      headers['Pragma'] = 'no-cache';
      headers['Expires'] = '0';
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(targetPath).pipe(res);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('500 Server Error: ' + err.message);
  }
});

server.listen(PORT, () => {
  const ips = getNetworkIps();
  console.log('\n======================================================');
  console.log('  Happiness Samurai Mobile App & Web Admin Running!');
  console.log('======================================================');
  console.log(`  Mobile App:   http://localhost:${PORT}`);
  console.log(`  Web Admin:    http://localhost:${PORT}/admin`);
  if (ips.length > 0) console.log(`  Network URL:  http://${ips[0]}:${PORT}`);
  console.log(`  Directory:    ${PUBLIC_DIR}`);
  console.log('  Mode:         Mobile Simulator + Live API + Web Admin');
  console.log('======================================================\n');
});

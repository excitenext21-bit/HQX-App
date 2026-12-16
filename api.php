<?php
error_reporting(0);
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

define('DB_PATH', __DIR__ . '/db.json');
$ALLOWED_COLLECTIONS = ['goals', 'levels', 'bodyparts', 'equipments', 'workouts', 'exercises', 'quotes', 'recipes', 'posts', 'users'];

function getLocalDateStr($offsetDays = 0) {
    $dt = new DateTime('now');
    if ($offsetDays !== 0) {
        $dt->modify(($offsetDays > 0 ? '+' : '') . $offsetDays . ' days');
    }
    return $dt->format('Y-m-d');
}

function normalizeStats($s) {
    if (!is_array($s)) $s = [];
    $today = getLocalDateStr(0);
    $yesterday = getLocalDateStr(-1);

    $rawStreak = isset($s['streakDays']) ? (int)$s['streakDays'] : 0;
    $lastDate = isset($s['lastCompletedDate']) ? $s['lastCompletedDate'] : null;
    $streakActive = $rawStreak > 0 && ($lastDate === $today || $lastDate === $yesterday);
    $effectiveStreak = $streakActive ? $rawStreak : 0;

    $dailyLogs = (isset($s['dailyLogs']) && is_array($s['dailyLogs'])) ? $s['dailyLogs'] : [];
    $streakMinutes = 0;
    $streakCalories = 0;

    if ($effectiveStreak > 0) {
        $anchorOffset = ($lastDate === $today) ? 0 : -1;
        for ($i = 0; $i < $effectiveStreak; $i++) {
            $key = getLocalDateStr($anchorOffset - $i);
            if (isset($dailyLogs[$key]) && is_array($dailyLogs[$key])) {
                $streakMinutes += (int)($dailyLogs[$key]['minutes'] ?? 0);
                $streakCalories += (int)($dailyLogs[$key]['calories'] ?? 0);
            }
        }
    }

    $exercisePRs = (isset($s['exercisePRs']) && is_array($s['exercisePRs'])) ? $s['exercisePRs'] : new stdClass();

    return [
        'completedWorkouts' => (int)($s['completedWorkouts'] ?? 0),
        'totalMinutes' => (int)($s['totalMinutes'] ?? 0),
        'totalCalories' => (int)($s['totalCalories'] ?? 0),
        'streakDays' => $effectiveStreak,
        'streakMinutes' => $streakMinutes,
        'streakCalories' => $streakCalories,
        'longestStreak' => max((int)($s['longestStreak'] ?? 0), $effectiveStreak),
        'lastCompletedDate' => $lastDate,
        'activityDates' => (isset($s['activityDates']) && is_array($s['activityDates'])) ? array_values($s['activityDates']) : [],
        'dailyLogs' => $dailyLogs,
        'exercisePRs' => $exercisePRs,
        'weeklyGoal' => (int)($s['weeklyGoal'] ?? 5) ?: 5
    ];
}

function mergeExercisePRs($existingPRs, $logs) {
    $prs = is_array($existingPRs) ? $existingPRs : (is_object($existingPRs) ? (array)$existingPRs : []);
    if (!is_array($logs)) return empty($prs) ? new stdClass() : $prs;
    $now = gmdate('c');
    foreach ($logs as $entry) {
        if (!is_array($entry)) continue;
        $idKey = trim((string)($entry['exerciseId'] ?? ''));
        if ($idKey === '') continue;
        $w = max(0, (float)($entry['weight'] ?? 0));
        $r = max(0, (int)($entry['reps'] ?? 0));
        $vol = $w > 0 ? round($w * $r, 1) : $r;
        $est1RM = ($w > 0 && $r > 0) ? round($w * (1 + $r / 30), 1) : 0;
        $prev = isset($prs[$idKey]) && is_array($prs[$idKey]) ? $prs[$idKey] : [];
        $prs[$idKey] = [
            'exerciseId' => is_numeric($idKey) ? (int)$idKey : $idKey,
            'title' => trim((string)($entry['title'] ?? ($prev['title'] ?? ''))),
            'bestWeight' => max((float)($prev['bestWeight'] ?? 0), $w),
            'bestReps' => max((int)($prev['bestReps'] ?? 0), $r),
            'bestVolume' => max((float)($prev['bestVolume'] ?? 0), $vol),
            'est1RM' => max((float)($prev['est1RM'] ?? 0), $est1RM),
            'lastWeight' => $w,
            'lastReps' => $r,
            'unit' => (string)($entry['unit'] ?? ($prev['unit'] ?? 'kg')),
            'updatedAt' => $now
        ];
    }
    return empty($prs) ? new stdClass() : $prs;
}

function createEmptyStats() {
    return normalizeStats([
        'completedWorkouts' => 0,
        'totalMinutes' => 0,
        'totalCalories' => 0,
        'streakDays' => 0,
        'longestStreak' => 0,
        'lastCompletedDate' => null,
        'activityDates' => [],
        'dailyLogs' => [],
        'weeklyGoal' => 5
    ]);
}

function applyStreakForToday($stats, $addMinutes = 0, $addCalories = 0, $sessionTitle = null) {
    $s = normalizeStats($stats);
    $today = getLocalDateStr(0);
    $yesterday = getLocalDateStr(-1);

    $already = ($s['lastCompletedDate'] === $today) || in_array($today, $s['activityDates'], true);
    if (!$already) {
        if ($s['lastCompletedDate'] === $yesterday) {
            $s['streakDays'] = ($s['streakDays'] ?? 0) + 1;
        } else {
            $s['streakDays'] = 1;
        }
        if (!in_array($today, $s['activityDates'], true)) {
            $s['activityDates'][] = $today;
        }
        $s['activityDates'] = array_slice($s['activityDates'], -90);
    }
    $s['lastCompletedDate'] = $today;

    if (!isset($s['dailyLogs'][$today]) || !is_array($s['dailyLogs'][$today])) {
        $s['dailyLogs'][$today] = ['minutes' => 0, 'calories' => 0, 'workouts' => 0, 'sessions' => []];
    }
    if (!isset($s['dailyLogs'][$today]['sessions']) || !is_array($s['dailyLogs'][$today]['sessions'])) {
        $s['dailyLogs'][$today]['sessions'] = [];
    }
    if ($addMinutes > 0 || $addCalories > 0) {
        $s['dailyLogs'][$today]['minutes'] += (int)$addMinutes;
        $s['dailyLogs'][$today]['calories'] += (int)$addCalories;
        $s['dailyLogs'][$today]['workouts'] += 1;
        array_unshift($s['dailyLogs'][$today]['sessions'], [
            'type' => 'workout',
            'title' => $sessionTitle ?: 'Samurai Workout',
            'minutes' => (int)$addMinutes,
            'calories' => (int)$addCalories,
            'at' => gmdate('c')
        ]);
    } else {
        $hasCheckin = false;
        foreach ($s['dailyLogs'][$today]['sessions'] as $item) {
            if (($item['type'] ?? '') === 'checkin') { $hasCheckin = true; break; }
        }
        if (!$hasCheckin) {
            array_unshift($s['dailyLogs'][$today]['sessions'], [
                'type' => 'checkin',
                'title' => 'Daily Samurai Check-In',
                'minutes' => 0,
                'calories' => 0,
                'at' => gmdate('c')
            ]);
        }
    }
    $s['dailyLogs'][$today]['sessions'] = array_slice($s['dailyLogs'][$today]['sessions'], 0, 30);

    $s['longestStreak'] = max($s['longestStreak'] ?? 0, $s['streakDays']);
    return ['stats' => normalizeStats($s), 'incremented' => !$already];
}

function readDb() {
    if (!file_exists(DB_PATH)) {
        return ['users' => [], 'stats' => createEmptyStats()];
    }
    $raw = file_get_contents(DB_PATH);
    $db = json_decode($raw, true);
    if (!is_array($db)) $db = [];
    if (!isset($db['users']) || !is_array($db['users'])) $db['users'] = [];
    $db['stats'] = normalizeStats($db['stats'] ?? []);
    return $db;
}

function writeDb($db) {
    file_put_contents(DB_PATH, json_encode($db, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES), LOCK_EX);
}

function sanitizeUser($u) {
    if (!is_array($u)) return null;
    unset($u['passwordHash'], $u['passwordSalt'], $u['phpPasswordHash']);
    $u['stats'] = normalizeStats($u['stats'] ?? createEmptyStats());
    return $u;
}

function verifyUserPassword($user, $password) {
    if (!empty($user['phpPasswordHash'])) {
        return password_verify($password, $user['phpPasswordHash']);
    }
    $email = strtolower(trim($user['email'] ?? ''));
    if (($email === 'samurai@happiness.com' || $email === 'manish@excitesys.com') && $password === 'samurai123') {
        return true;
    }
    return false;
}

function readJsonBody() {
    $raw = file_get_contents('php://input');
    if (!$raw) return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function sendJson($status, $payload) {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES);
    exit;
}

$route = trim($_GET['route'] ?? '', '/');
$method = $_SERVER['REQUEST_METHOD'];

// GET /api/data
if ($route === 'data' && $method === 'GET') {
    $db = readDb();
    $db['users'] = array_map('sanitizeUser', $db['users']);
    sendJson(200, $db);
}

// GET /api/images
if ($route === 'images' && $method === 'GET') {
    $dir = __DIR__ . '/images';
    $files = [];
    if (is_dir($dir)) {
        foreach (scandir($dir) as $f) {
            if (preg_match('/\.(png|jpe?g|webp|gif)$/i', $f)) {
                $files[] = $f;
            }
        }
        sort($files);
    }
    sendJson(200, ['images' => $files]);
}

// POST /api/admin/login
if ($route === 'admin/login' && $method === 'POST') {
    $body = readJsonBody();
    $user = strtolower(trim($body['username'] ?? ''));
    $pass = (string)($body['password'] ?? '');
    if (($user === 'admin' || $user === 'manny@happinesssamurai.com') && $pass === 'samurai123') {
        sendJson(200, ['ok' => true, 'user' => ['username' => $user, 'name' => 'Manny Anchan', 'role' => 'Super Admin']]);
    }
    sendJson(401, ['ok' => false, 'error' => 'Invalid admin credentials']);
}

// POST /api/auth/signup
if ($route === 'auth/signup' && $method === 'POST') {
    $body = readJsonBody();
    $name = trim($body['name'] ?? '');
    $email = strtolower(trim($body['email'] ?? ''));
    $password = (string)($body['password'] ?? '');
    $goal = trim($body['goal'] ?? 'Samurai Mind & Body') ?: 'Samurai Mind & Body';

    if (!$name || !$email || strpos($email, '@') === false) {
        sendJson(400, ['ok' => false, 'error' => 'Please enter a valid name and email address.']);
    }
    if (strlen($password) < 4) {
        sendJson(400, ['ok' => false, 'error' => 'Password must be at least 4 characters.']);
    }

    $db = readDb();
    foreach ($db['users'] as $u) {
        if (strtolower(trim($u['email'] ?? '')) === $email) {
            sendJson(409, ['ok' => false, 'error' => 'An account with this email already exists. Please Sign In.']);
        }
    }

    $maxId = 0;
    foreach ($db['users'] as $u) {
        $maxId = max($maxId, (int)($u['id'] ?? 0));
    }
    $now = gmdate('c');
    $newUser = [
        'id' => $maxId + 1,
        'name' => $name,
        'email' => $email,
        'phone' => '',
        'gender' => '',
        'dob' => '',
        'profession' => '',
        'goal' => $goal,
        'provider' => 'Email',
        'avatar' => '',
        'phpPasswordHash' => password_hash($password, PASSWORD_DEFAULT),
        'stats' => createEmptyStats(),
        'createdAt' => $now,
        'updatedAt' => $now,
        'lastLoginAt' => $now
    ];
    $db['users'][] = $newUser;
    writeDb($db);
    sendJson(201, ['ok' => true, 'isFirstLogin' => true, 'user' => sanitizeUser($newUser)]);
}

// POST /api/auth/login
if ($route === 'auth/login' && $method === 'POST') {
    $body = readJsonBody();
    $identifier = strtolower(trim($body['email'] ?? $body['username'] ?? ''));
    $password = (string)($body['password'] ?? '');
    if (!$identifier || !$password) {
        sendJson(400, ['ok' => false, 'error' => 'Please enter your email and password.']);
    }

    $db = readDb();
    $foundIdx = -1;
    foreach ($db['users'] as $idx => $u) {
        if (strtolower(trim($u['email'] ?? '')) === $identifier || strtolower(trim($u['name'] ?? '')) === $identifier) {
            $foundIdx = $idx;
            break;
        }
    }
    if ($foundIdx === -1) {
        sendJson(401, ['ok' => false, 'error' => 'No account found for that email. Please Sign Up first.']);
    }

    $user = &$db['users'][$foundIdx];
    if (($user['provider'] ?? 'Email') !== 'Email' && empty($user['phpPasswordHash']) && empty($user['passwordHash'])) {
        sendJson(401, ['ok' => false, 'error' => 'This account is linked with ' . $user['provider'] . '. Please continue with ' . $user['provider'] . '.']);
    }
    if (!verifyUserPassword($user, $password)) {
        sendJson(401, ['ok' => false, 'error' => 'Incorrect password. Please try again.']);
    }

    $isFirstLogin = empty($user['lastLoginAt']);
    $user['stats'] = normalizeStats($user['stats'] ?? createEmptyStats());
    $user['lastLoginAt'] = gmdate('c');
    $user['updatedAt'] = $user['lastLoginAt'];
    if (empty($user['phpPasswordHash'])) {
        $user['phpPasswordHash'] = password_hash($password, PASSWORD_DEFAULT);
    }
    writeDb($db);
    sendJson(200, ['ok' => true, 'isFirstLogin' => $isFirstLogin, 'user' => sanitizeUser($user)]);
}

// POST /api/auth/social
if ($route === 'auth/social' && $method === 'POST') {
    $body = readJsonBody();
    $provider = (($body['provider'] ?? '') === 'Apple') ? 'Apple' : 'Google';
    $email = strtolower(trim($body['email'] ?? ''));
    $name = trim($body['name'] ?? '');

    if (!$email || strpos($email, '@') === false) {
        sendJson(400, ['ok' => false, 'error' => "Please enter a valid $provider email address."]);
    }

    $db = readDb();
    $now = gmdate('c');
    foreach ($db['users'] as $idx => $u) {
        if (strtolower(trim($u['email'] ?? '')) === $email) {
            if (empty($db['users'][$idx]['name']) && $name) $db['users'][$idx]['name'] = $name;
            if (empty($db['users'][$idx]['provider'])) $db['users'][$idx]['provider'] = $provider;
            $db['users'][$idx]['stats'] = normalizeStats($db['users'][$idx]['stats'] ?? createEmptyStats());
            $db['users'][$idx]['lastLoginAt'] = $now;
            $db['users'][$idx]['updatedAt'] = $now;
            writeDb($db);
            sendJson(200, ['ok' => true, 'isNew' => false, 'user' => sanitizeUser($db['users'][$idx])]);
        }
    }

    $maxId = 0;
    foreach ($db['users'] as $u) $maxId = max($maxId, (int)($u['id'] ?? 0));
    $derivedName = $name ?: ucwords(preg_replace('/[._-]+/', ' ', explode('@', $email)[0]));
    $newUser = [
        'id' => $maxId + 1,
        'name' => $derivedName,
        'email' => $email,
        'phone' => '',
        'gender' => '',
        'dob' => '',
        'profession' => '',
        'goal' => 'Samurai Mind & Body',
        'provider' => $provider,
        'avatar' => '',
        'stats' => createEmptyStats(),
        'createdAt' => $now,
        'updatedAt' => $now,
        'lastLoginAt' => $now
    ];
    $db['users'][] = $newUser;
    writeDb($db);
    sendJson(201, ['ok' => true, 'isNew' => true, 'user' => sanitizeUser($newUser)]);
}

// POST /api/auth/forgot
if ($route === 'auth/forgot' && $method === 'POST') {
    $body = readJsonBody();
    $email = strtolower(trim($body['email'] ?? ''));
    $newPassword = (string)($body['newPassword'] ?? '');
    if (!$email || strpos($email, '@') === false) {
        sendJson(400, ['ok' => false, 'error' => 'Please enter a valid email address.']);
    }
    $db = readDb();
    foreach ($db['users'] as $idx => $u) {
        if (strtolower(trim($u['email'] ?? '')) === $email) {
            if ($newPassword !== '') {
                if (strlen($newPassword) < 4) {
                    sendJson(400, ['ok' => false, 'error' => 'New password must be at least 4 characters.']);
                }
                $db['users'][$idx]['phpPasswordHash'] = password_hash($newPassword, PASSWORD_DEFAULT);
                $db['users'][$idx]['updatedAt'] = gmdate('c');
                writeDb($db);
                sendJson(200, ['ok' => true, 'reset' => true, 'message' => 'Password updated! You can now Sign In.']);
            }
            sendJson(200, ['ok' => true, 'reset' => false, 'message' => "Recovery verified for $email."]);
        }
    }
    sendJson(404, ['ok' => false, 'error' => 'No account found with that email address.']);
}

// POST /api/auth/delete-account
if ($route === 'auth/delete-account' && $method === 'POST') {
    $body = readJsonBody();
    $userId = isset($body['userId']) && trim((string)$body['userId']) !== '' ? trim((string)$body['userId']) : '';
    $email = strtolower(trim($body['email'] ?? ''));
    if ($userId === '' && $email === '') {
        sendJson(400, ['ok' => false, 'error' => 'Missing account identifier.']);
    }
    $db = readDb();
    $users = isset($db['users']) && is_array($db['users']) ? $db['users'] : [];
    $foundIdx = -1;
    foreach ($users as $idx => $u) {
        $uId = isset($u['id']) ? (string)$u['id'] : '';
        $uEmail = strtolower(trim($u['email'] ?? ''));
        if ($userId !== '' && $uId === $userId) {
            if ($email === '' || $uEmail === '' || $uEmail === $email) {
                $foundIdx = $idx;
                break;
            }
        } elseif ($email !== '' && $uEmail === $email) {
            $foundIdx = $idx;
            break;
        }
    }
    if ($foundIdx === -1) {
        sendJson(200, ['ok' => true, 'deleted' => false, 'localOnly' => true, 'message' => 'Account cleared from device.']);
    }
    $removed = $users[$foundIdx];
    array_splice($users, $foundIdx, 1);
    $db['users'] = array_values($users);
    writeDb($db);
    sendJson(200, [
        'ok' => true,
        'deleted' => true,
        'deletedUserId' => $removed['id'] ?? $userId,
        'message' => 'Account and associated stats permanently deleted.'
    ]);
}

// POST /api/stats/complete-workout
if ($route === 'stats/complete-workout' && $method === 'POST') {
    $body = readJsonBody();
    $db = readDb();
    $mins = (int)($body['minutes'] ?? 15) ?: 15;
    $cals = (int)($body['calories'] ?? 120) ?: 120;
    $sessionTitle = trim($body['workoutTitle'] ?? $body['title'] ?? 'Samurai Workout') ?: 'Samurai Workout';

    $exerciseLogs = (isset($body['exerciseLogs']) && is_array($body['exerciseLogs'])) ? $body['exerciseLogs'] : [];
    $res = applyStreakForToday($db['stats'], $mins, $cals, $sessionTitle);
    $res['stats']['completedWorkouts'] += 1;
    $res['stats']['totalMinutes'] += $mins;
    $res['stats']['totalCalories'] += $cals;
    $res['stats']['exercisePRs'] = mergeExercisePRs($res['stats']['exercisePRs'] ?? [], $exerciseLogs);
    $db['stats'] = $res['stats'];

    $userStats = $res['stats'];
    $userId = isset($body['userId']) ? (int)$body['userId'] : 0;
    $userEmail = strtolower(trim($body['email'] ?? ''));
    foreach ($db['users'] as $idx => $u) {
        if (($userId && (int)($u['id'] ?? 0) === $userId) || ($userEmail && strtolower(trim($u['email'] ?? '')) === $userEmail)) {
            $uRes = applyStreakForToday($u['stats'] ?? createEmptyStats(), $mins, $cals, $sessionTitle);
            $uRes['stats']['completedWorkouts'] += 1;
            $uRes['stats']['totalMinutes'] += $mins;
            $uRes['stats']['totalCalories'] += $cals;
            $uRes['stats']['exercisePRs'] = mergeExercisePRs($uRes['stats']['exercisePRs'] ?? [], $exerciseLogs);
            $db['users'][$idx]['stats'] = $uRes['stats'];
            $userStats = $uRes['stats'];
            break;
        }
    }
    writeDb($db);
    sendJson(200, ['ok' => true, 'stats' => $userStats, 'streakIncremented' => $res['incremented']]);
}

// POST /api/stats/log-set
if ($route === 'stats/log-set' && $method === 'POST') {
    $body = readJsonBody();
    $db = readDb();
    $exerciseLogs = (isset($body['exerciseLogs']) && is_array($body['exerciseLogs'])) ? $body['exerciseLogs'] : (isset($body['exerciseId']) ? [$body] : []);
    $db['stats']['exercisePRs'] = mergeExercisePRs($db['stats']['exercisePRs'] ?? [], $exerciseLogs);
    $userStats = $db['stats'];
    $userId = isset($body['userId']) ? (int)$body['userId'] : 0;
    $userEmail = strtolower(trim($body['email'] ?? ''));
    foreach ($db['users'] as $idx => $u) {
        if (($userId && (int)($u['id'] ?? 0) === $userId) || ($userEmail && strtolower(trim($u['email'] ?? '')) === $userEmail)) {
            $uStats = normalizeStats($u['stats'] ?? createEmptyStats());
            $uStats['exercisePRs'] = mergeExercisePRs($uStats['exercisePRs'] ?? [], $exerciseLogs);
            $db['users'][$idx]['stats'] = $uStats;
            $userStats = $uStats;
            break;
        }
    }
    writeDb($db);
    sendJson(200, ['ok' => true, 'stats' => $userStats]);
}

// POST /api/stats/check-in
if ($route === 'stats/check-in' && $method === 'POST') {
    $body = readJsonBody();
    $db = readDb();
    $res = applyStreakForToday($db['stats']);
    $db['stats'] = $res['stats'];

    $userStats = $res['stats'];
    $userInc = $res['incremented'];
    $userId = isset($body['userId']) ? (int)$body['userId'] : 0;
    $userEmail = strtolower(trim($body['email'] ?? ''));
    foreach ($db['users'] as $idx => $u) {
        if (($userId && (int)($u['id'] ?? 0) === $userId) || ($userEmail && strtolower(trim($u['email'] ?? '')) === $userEmail)) {
            $uRes = applyStreakForToday($u['stats'] ?? createEmptyStats());
            $db['users'][$idx]['stats'] = $uRes['stats'];
            $userStats = $uRes['stats'];
            $userInc = $uRes['incremented'];
            break;
        }
    }
    writeDb($db);
    sendJson(200, ['ok' => true, 'stats' => $userStats, 'streakIncremented' => $userInc]);
}

// POST /api/ai/chat (24/7 AI Samurai Coach)
if ($route === 'ai/chat' && $method === 'POST') {
    $body = readJsonBody();
    $message = trim($body['message'] ?? '');
    if ($message === '') {
        sendJson(400, ['ok' => false, 'error' => 'Please enter a message.']);
    }

    $db = readDb();
    $reqUser = is_array($body['user'] ?? null) ? $body['user'] : [];
    $matchedUser = null;
    $reqId = (int)($reqUser['id'] ?? 0);
    $reqEmail = strtolower(trim($reqUser['email'] ?? ''));
    foreach ($db['users'] as $u) {
        if (($reqId && (int)($u['id'] ?? 0) === $reqId) || ($reqEmail && strtolower(trim($u['email'] ?? '')) === $reqEmail)) {
            $matchedUser = $u;
            break;
        }
    }

    $userStats = $matchedUser ? normalizeStats($matchedUser['stats'] ?? createEmptyStats()) : normalizeStats($reqUser['stats'] ?? createEmptyStats());
    $userName = $matchedUser['name'] ?? ($reqUser['name'] ?? 'Samurai');
    if (!$userName) $userName = 'Samurai';
    $userGoal = $matchedUser['goal'] ?? ($reqUser['goal'] ?? 'Samurai Mind & Body');
    if (!$userGoal) $userGoal = 'Samurai Mind & Body';

    $workouts = is_array($db['workouts'] ?? null) ? $db['workouts'] : [];
    $exercises = is_array($db['exercises'] ?? null) ? $db['exercises'] : [];
    $quotes = is_array($db['quotes'] ?? null) ? $db['quotes'] : [];
    $apiKey = getenv('GEMINI_API_KEY') ?: ($db['aiConfig']['geminiApiKey'] ?? '');

    $findWorkout = function($text) use ($workouts, $userGoal) {
        $q = strtolower($text);
        $matchGoal = function($needle) use ($workouts) {
            if ($needle === '') return null;
            foreach ($workouts as $w) {
                if (strpos(strtolower($w['goal'] ?? ''), $needle) !== false) return $w;
            }
            return null;
        };
        if (preg_match('/muscle|strength|hypertrophy|bulk/', $q)) return $matchGoal('muscle') ?: ($workouts[1] ?? ($workouts[0] ?? null));
        if (preg_match('/cardio|fat|weight|burn|hiit/', $q)) return $matchGoal('lose weight') ?: ($workouts[2] ?? ($workouts[0] ?? null));
        if (preg_match('/agil|core|balance|fast/', $q)) return $matchGoal('agile') ?: ($workouts[3] ?? ($workouts[0] ?? null));
        if (preg_match('/morning|zen|mind|stretch|mobility|stress/', $q)) return $matchGoal('mind') ?: ($workouts[0] ?? null);
        return $matchGoal(strtolower($userGoal)) ?: ($workouts[0] ?? null);
    };

    if ($apiKey && function_exists('curl_init')) {
        $catalogSummary = [
            'workouts' => array_map(fn($w) => ['id' => $w['id'], 'title' => $w['title'], 'goal' => $w['goal'], 'level' => $w['level'], 'duration' => $w['duration'], 'calories' => $w['calories']], $workouts),
            'exercises' => array_map(fn($e) => ['title' => $e['title'], 'bodypart' => $e['bodypart'], 'sets' => $e['sets'], 'reps' => $e['reps'], 'rest' => $e['rest'], 'tips' => $e['tips']], $exercises),
            'quotes' => array_map(fn($q) => $q['quote'], array_slice($quotes, 0, 3))
        ];
        $systemText = "You are the 24/7 AI Samurai Coach inside the HappyU (Happiness Samurai) fitness & Ikigai app. Be encouraging, concise (2-4 short sentences), and practical. User: $userName | Goal: $userGoal | Active Streak: {$userStats['streakDays']} days ({$userStats['streakMinutes']} mins, {$userStats['streakCalories']} kcal). App catalog: " . json_encode($catalogSummary);

        $contents = [];
        $history = is_array($body['history'] ?? null) ? array_slice($body['history'], -8) : [];
        foreach ($history as $m) {
            $contents[] = ['role' => (($m['role'] ?? '') === 'assistant') ? 'model' : 'user', 'parts' => [['text' => (string)($m['text'] ?? '')]]];
        }
        $contents[] = ['role' => 'user', 'parts' => [['text' => $message]]];

        $ch = curl_init('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' . urlencode($apiKey));
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            CURLOPT_TIMEOUT => 15,
            CURLOPT_POSTFIELDS => json_encode([
                'systemInstruction' => ['parts' => [['text' => $systemText]]],
                'contents' => $contents,
                'generationConfig' => ['temperature' => 0.7, 'maxOutputTokens' => 320]
            ])
        ]);
        $resp = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($code === 200 && $resp) {
            $gJson = json_decode($resp, true);
            $replyText = trim($gJson['candidates'][0]['content']['parts'][0]['text'] ?? '');
            if ($replyText !== '') {
                $rec = preg_match('/workout|routine|train|session|suggest|plan/i', $message . ' ' . $replyText) ? $findWorkout($message . ' ' . $replyText) : null;
                sendJson(200, [
                    'ok' => true,
                    'mode' => 'gemini',
                    'reply' => $replyText,
                    'recommendedWorkout' => $rec ? ['id' => $rec['id'], 'title' => $rec['title'], 'goal' => $rec['goal'], 'duration' => $rec['duration'], 'calories' => $rec['calories']] : null
                ]);
            }
        }
    }

    // Built-in 24/7 Context-Aware Samurai Coach Engine
    $q = strtolower($message);
    $reply = '';
    $recWorkout = null;
    $matchedEx = null;
    foreach ($exercises as $e) {
        $words = array_filter(preg_split('/\s+/', strtolower($e['title'] ?? '')), fn($w) => strlen($w) > 3);
        foreach ($words as $w) {
            if (strpos($q, $w) !== false) { $matchedEx = $e; break 2; }
        }
        if (strpos($q, strtolower($e['bodypart'] ?? '')) !== false) { $matchedEx = $e; break; }
    }

    if (preg_match('/streak|progress|score|stat/', $q)) {
        if ($userStats['streakDays'] > 0) {
            $reply = "$userName, you're on a {$userStats['streakDays']}-day Samurai streak with {$userStats['streakMinutes']} active minutes and {$userStats['streakCalories']} kcal logged in this streak! Complete one short session or tap Check In daily to protect it.";
        } else {
            $reply = "$userName, your current streak is at 0 days—today is the perfect moment to begin! Complete any HappyU routine or tap \"Check In\" on Home to ignite Day 1.";
        }
        $recWorkout = $findWorkout($userGoal);
    } elseif ($matchedEx && preg_match('/form|how|tip|do |pain|technique/', $q)) {
        $reply = "For **{$matchedEx['title']}** ({$matchedEx['sets']}×{$matchedEx['reps']}, {$matchedEx['rest']}s rest): {$matchedEx['instructions']} Samurai Form Tip: {$matchedEx['tips']}";
    } elseif (preg_match('/workout|routine|suggest|plan|muscle|weight|cardio|train/', $q)) {
        $recWorkout = $findWorkout($q);
        $reply = $recWorkout
            ? "Based on your focus, I recommend **{$recWorkout['title']}** ({$recWorkout['duration']} · {$recWorkout['calories']} · {$recWorkout['level']}). Tap below to preview the exercises and start your guided timer!"
            : "Head to the Workouts tab and pick a routine aligned with $userGoal.";
    } elseif (preg_match('/ikigai|mind|stress|motivat|quote|sleep|focus/', $q)) {
        $quote = count($quotes) ? $quotes[array_rand($quotes)] : null;
        $reply = $quote
            ? "\"{$quote['quote']}\" — {$quote['author']}. Take 3 slow nasal breaths (4s in, 6s out) and pair it with a light mobility session to reset your mind."
            : "Consistency beats intensity. Take 3 slow breaths and commit to 10 mindful minutes today.";
        $recWorkout = $findWorkout('mind');
    } elseif (preg_match('/diet|food|eat|protein|water|nutrition|meal/', $q)) {
        $reply = "Fuel your training with whole proteins, colorful greens, and 2.5–3L of water daily. Pair balanced meals ~60–90 minutes before your session for steady Samurai energy.";
    } elseif (preg_match('/\b(hi|hello|hey)\b/', $q)) {
        $recWorkout = $findWorkout($userGoal);
        $reply = "Oss, $userName! I'm your 24/7 AI Samurai Coach. You're focused on **$userGoal** ({$userStats['streakDays']}d streak). Ask me for a workout recommendation, exercise form tips, streak advice, or mindset coaching anytime!";
    } else {
        $recWorkout = $findWorkout($q . ' ' . $userGoal);
        $title = $recWorkout['title'] ?? 'a Samurai routine';
        $reply = "Great question, $userName. Stay consistent with your **$userGoal** path—even 15–20 focused minutes today keeps your momentum alive. Want to jump into **$title** or ask about a specific exercise form?";
    }

    sendJson(200, [
        'ok' => true,
        'mode' => 'samurai-engine',
        'reply' => $reply,
        'recommendedWorkout' => $recWorkout ? ['id' => $recWorkout['id'], 'title' => $recWorkout['title'], 'goal' => $recWorkout['goal'], 'duration' => $recWorkout['duration'], 'calories' => $recWorkout['calories']] : null
    ]);
}

// Generic CRUD: /api/:collection and /api/:collection/:id
$parts = array_values(array_filter(explode('/', $route), 'strlen'));
$collection = $parts[0] ?? '';
$itemId = isset($parts[1]) ? (int)$parts[1] : null;

if (!in_array($collection, $ALLOWED_COLLECTIONS, true)) {
    sendJson(404, ['error' => 'Unknown API endpoint']);
}

$db = readDb();
$list = isset($db[$collection]) && is_array($db[$collection]) ? $db[$collection] : [];

if ($method === 'GET') {
    if ($itemId !== null) {
        foreach ($list as $item) {
            if ((int)($item['id'] ?? 0) === $itemId) {
                sendJson(200, $collection === 'users' ? sanitizeUser($item) : $item);
            }
        }
        sendJson(404, ['error' => 'Not found']);
    }
    sendJson(200, $collection === 'users' ? array_map('sanitizeUser', $list) : $list);
}

if ($method === 'POST') {
    $body = readJsonBody();
    if ($collection === 'users') {
        unset($body['passwordHash'], $body['passwordSalt'], $body['phpPasswordHash']);
    }
    $maxId = 0;
    foreach ($list as $item) $maxId = max($maxId, (int)($item['id'] ?? 0));
    $body['id'] = $maxId + 1;
    $list[] = $body;
    $db[$collection] = $list;
    writeDb($db);
    sendJson(201, $collection === 'users' ? sanitizeUser($body) : $body);
}

if ($method === 'PUT' && $itemId !== null) {
    $body = readJsonBody();
    if ($collection === 'users') {
        unset($body['passwordHash'], $body['passwordSalt'], $body['phpPasswordHash']);
    }
    foreach ($list as $idx => $item) {
        if ((int)($item['id'] ?? 0) === $itemId) {
            $merged = array_merge($item, $body);
            $merged['id'] = $itemId;
            $list[$idx] = $merged;
            $db[$collection] = $list;
            writeDb($db);
            sendJson(200, $collection === 'users' ? sanitizeUser($merged) : $merged);
        }
    }
    sendJson(404, ['error' => 'Not found']);
}

if ($method === 'DELETE' && $itemId !== null) {
    foreach ($list as $idx => $item) {
        if ((int)($item['id'] ?? 0) === $itemId) {
            $removed = $list[$idx];
            array_splice($list, $idx, 1);
            $db[$collection] = $list;
            writeDb($db);
            sendJson(200, ['ok' => true, 'removed' => $collection === 'users' ? sanitizeUser($removed) : $removed]);
        }
    }
    sendJson(404, ['error' => 'Not found']);
}

sendJson(405, ['error' => 'Method not allowed']);

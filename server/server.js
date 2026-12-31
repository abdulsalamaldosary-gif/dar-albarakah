/**
 * نظام دار البركة لإدارة حلقات القرآن الكريم
 * الخادم الخلفي المتكامل (Node.js 22 + SQLite مدمج بدون مكتبات خارجية)
 * إعداد وتطوير: عبد السلام الدوسري
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'dar_albarakah.db');
const TOKEN_SECRET = process.env.JWT_SECRET || process.env.TOKEN_SECRET || 'dar-albarakah-dev-secret-change-in-production-' + crypto.createHash('sha256').update(__dirname).digest('hex').slice(0, 24);

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

// ───────────────────── Security Helpers ─────────────────────
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function base64UrlEncode(str) {
  return Buffer.from(str).toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

function signToken(payload) {
  const data = {
    uid: payload.id,
    role: payload.role,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30 // 30 days
  };
  const body = base64UrlEncode(JSON.stringify(data));
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(body));
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

// ───────────────────── Database Schema ─────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','teacher','student','parent')),
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    circle_id INTEGER,
    parent_id INTEGER,
    child_id INTEGER,
    points INTEGER DEFAULT 0,
    streak INTEGER DEFAULT 0,
    sponsorship TEXT DEFAULT 'وقفي / مجاني',
    joined_at TEXT NOT NULL,
    active INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS circles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    level TEXT DEFAULT 'متوسط',
    period TEXT DEFAULT 'العصر',
    schedule_time TEXT DEFAULT '04:00 م - 05:30 م',
    days TEXT DEFAULT 'الأحد، الاثنين، الثلاثاء، الأربعاء، الخميس',
    location TEXT DEFAULT 'المسجد الرئيسي - الجناح الشرقي',
    online_link TEXT DEFAULT '',
    teacher_id INTEGER,
    capacity INTEGER DEFAULT 20,
    default_plan_id INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'متوازن',
    description TEXT DEFAULT '',
    new_pages REAL DEFAULT 0.5,
    near_rev_pages REAL DEFAULT 2,
    far_rev_pages REAL DEFAULT 5,
    tilawah_pages REAL DEFAULT 1,
    prep_minutes INTEGER DEFAULT 15,
    days_per_week INTEGER DEFAULT 5,
    target_months INTEGER DEFAULT 24,
    is_builtin INTEGER DEFAULT 0,
    created_by INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS student_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER UNIQUE NOT NULL,
    plan_id INTEGER NOT NULL,
    start_surah INTEGER DEFAULT 1,
    current_juz INTEGER DEFAULT 30,
    start_date TEXT NOT NULL,
    custom_new_pages REAL,
    custom_near_pages REAL,
    custom_far_pages REAL,
    notes TEXT DEFAULT '',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS daily_wird (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    wird_date TEXT NOT NULL,
    new_done INTEGER DEFAULT 0,
    near_done INTEGER DEFAULT 0,
    far_done INTEGER DEFAULT 0,
    tilawah_done INTEGER DEFAULT 0,
    rep_count INTEGER DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE(student_id, wird_date),
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    circle_id INTEGER,
    att_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('present','late','absent','excused')),
    in_time TEXT DEFAULT '',
    out_time TEXT DEFAULT '',
    excuse_reason TEXT DEFAULT '',
    excuse_by TEXT DEFAULT '',
    excuse_at TEXT DEFAULT '',
    note TEXT DEFAULT '',
    recorded_by INTEGER,
    UNIQUE(student_id, att_date),
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS recitations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    circle_id INTEGER,
    teacher_id INTEGER,
    rec_date TEXT NOT NULL,
    rec_type TEXT NOT NULL CHECK (rec_type IN ('new','near','far','tajweed')),
    surah_num INTEGER NOT NULL,
    surah_name TEXT NOT NULL,
    from_ayah INTEGER DEFAULT 1,
    to_ayah INTEGER DEFAULT 10,
    pages REAL DEFAULT 0.5,
    score INTEGER DEFAULT 95,
    grade TEXT DEFAULT 'ممتاز',
    err_forget INTEGER DEFAULT 0,
    err_hesitate INTEGER DEFAULT 0,
    err_major INTEGER DEFAULT 0,
    err_tajweed INTEGER DEFAULT 0,
    note TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS juz_mastery (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    juz_num INTEGER NOT NULL CHECK (juz_num >= 1 AND juz_num <= 30),
    status TEXT NOT NULL CHECK (status IN ('none','in_progress','needs_review','mastered')),
    score INTEGER DEFAULT 0,
    note TEXT DEFAULT '',
    updated_at TEXT NOT NULL,
    UNIQUE(student_id, juz_num),
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS mistakes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    surah_num INTEGER NOT NULL,
    surah_name TEXT NOT NULL,
    ayah_ref TEXT DEFAULT '',
    mistake_type TEXT NOT NULL,
    note TEXT DEFAULT '',
    resolved INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS exams (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    scope TEXT NOT NULL,
    exam_date TEXT NOT NULL,
    examiner TEXT DEFAULT '',
    score INTEGER,
    status TEXT DEFAULT 'scheduled' CHECK (status IN ('scheduled','passed','retake')),
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    target TEXT DEFAULT 'all',
    circle_id INTEGER,
    priority TEXT DEFAULT 'normal',
    author_id INTEGER,
    author_name TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_user_id INTEGER NOT NULL,
    from_name TEXT NOT NULL,
    to_user_id INTEGER NOT NULL,
    to_name TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS certificates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    student_name TEXT NOT NULL,
    title TEXT NOT NULL,
    achievement TEXT NOT NULL,
    issued_by TEXT NOT NULL,
    issue_date TEXT NOT NULL,
    serial TEXT UNIQUE NOT NULL
  );
`);

// ───────────────────── Seed Initial Data ─────────────────────
const TALQEEN_NAMES = [
  'إبراهيم محمد صباح', 'إبراهيم أسعد عليوي', 'أحمد محمد الصالح', 'أنس علي منصور',
  'بكر عباس سلام', 'حارث صالح شلال', 'جواد محمد أحمد', 'صالح علي خلف',
  'طه عدنان رشيد', 'راضي ياسر أحمد', 'عبد الكريم ذياب', 'عبد الله ياسين رمضان',
  'عبيدة محمود خلف', 'عثمان أحمد', 'عمر محمد أحمد', 'علي تحسين صباح',
  'قدوري محمد قدوري', 'مصطفى وضاح عماش', 'محمد أسامة موحي', 'محمد عامر عبد',
  'محمد ماهر أحمد', 'محمد علي جمعة', 'مجد مصطفى عبد الوهاب', 'همام مهند حسام',
  'يعقوب محمد عواد', 'يوسف حسن'
];

const TAHFEEZ_NAMES = [
  'إبراهيم مجيد علي', 'أحمد محمد أحمد', 'أنس بهاء خليل', 'أنس علي محمد',
  'أنس ميكائيل', 'باسل سعد محمد', 'تيم محمد الصالح', 'حارث عباس عدنان',
  'حسان ماهر أحمد', 'حمزة محمد سعيد', 'حمزة مصطفى', 'صفاء حافظ عبدالستار',
  'عبد الحي عدنان', 'عبد اللطيف أكرم حميد', 'عبد الله ذياب حسين', 'عبد الله مصطفى',
  'عبد الملك محمود خلف', 'عمار ياسر أحمد', 'كويدر عمر فاروق', 'قتيبة عبد الرحمن',
  'مانع محمد المانع', 'محمد علي محمد', 'محمد حافظ', 'ميار قتيبة',
  'نعيم عثمان نعيم', 'يوسف محمد صباح', 'يزن علي الحاج'
];

function seedIfEmpty() {
  const count = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (count > 0) return;

  const now = new Date().toISOString();
  const today = todayISO();
  const defaultPwHash = hashPassword('123456');

  // Settings
  const setSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  setSetting.run('center_name', 'دار البركة');
  setSetting.run('center_subtitle', 'مركز دار البركة لتلقي القرآن الكريم — قسم التلقين وقسم التحفيظ');
  setSetting.run('center_motto', 'تأسيس • تعليمٌ • إتقان');
  setSetting.run('creator_name', 'عبد السلام الدوسري');
  setSetting.run('invite_code', 'BARAKA2026');
  setSetting.run('city', 'مركز دار البركة');
  setSetting.run('contact_phone', '');
  setSetting.run('academic_term', '1448هـ');
  setSetting.run('shift_start', '16:00');
  setSetting.run('shift_end', '19:00');
  setSetting.run('grace_minutes', '10');

  // 7 Rich Quranic Memorization & Revision Plans
  const insertPlan = db.prepare(`
    INSERT INTO plans (name, category, description, new_pages, near_rev_pages, far_rev_pages, tilawah_pages, prep_minutes, days_per_week, target_months, is_builtin, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  const p1 = Number(insertPlan.run('خطة التثبيت الكلاسيكية', 'متوازن', 'نصف صفحة حفظ جديد مع صفحتين مراجعة قريبة و5 صفحات مراجعة بعيدة وتلاوة صفحة يومياً.', 0.5, 2, 5, 1, 15, 5, 48, now).lastInsertRowid);
  insertPlan.run('خطة الفجر السريعة', 'مكثف', 'صفحتان حفظ جديد مع 10 صفحات مراجعة قريبة وجزء مراجعة بعيدة يومياً.', 2, 10, 20, 2, 25, 6, 10, now);
  insertPlan.run('خطة التمكين الهادئة', 'تأسيسي', 'ربع صفحة حفظ يومياً مع مراجعة صفحتين قريبة وصفحتين بعيدة.', 0.25, 2, 2, 1, 15, 5, 60, now);
  insertPlan.run('خطة الحصون الخمسة', 'منهجي', 'التحضير والاستماع (20 دقيقة)، القراءة المستمرة، الحفظ (صفحة)، المراجعة القريبة (4 ص)، والبعيدة (10 ص).', 1, 4, 10, 4, 20, 5, 24, now);
  insertPlan.run('خطة الخاتم المتقن', 'مراجعة فقط', 'مخصصة للحفّاظ بختمة مراجعة شهرية كاملة (جزء يومياً).', 0, 10, 10, 2, 10, 6, 1, now);
  const p6 = Number(insertPlan.run('خطة براعم التلقين', 'قسم التلقين', 'تلقين يومي متدرج مع تكرار ممتع ومراجعة قريبة لجزء عمّ وتبارك.', 0.25, 0.5, 1, 0.5, 10, 5, 12, now).lastInsertRowid);
  insertPlan.run('خطة الموظفين والجامعيين', 'مرن', 'ثلث صفحة حفظ جديد و3 صفحات مراجعة قريبة و3 صفحات بعيدة، 4 أيام أسبوعياً.', 0.35, 3, 3, 1, 12, 4, 36, now);

  // Admin & Teachers
  const insertUser = db.prepare(`
    INSERT INTO users (username, password_hash, full_name, role, phone, email, circle_id, parent_id, child_id, points, streak, sponsorship, joined_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const adminId = Number(insertUser.run('admin', defaultPwHash, 'الشيخ عبد السلام الدوسري', 'admin', '', '', null, null, null, 0, 0, 'الإدارة العامة ومعلم التحفيظ', now).lastInsertRowid);
  const rawiId = Number(insertUser.run('rawi', defaultPwHash, 'الشيخ محمد الراوي', 'teacher', '', '', null, null, null, 0, 0, 'معلم قسم التلقين', now).lastInsertRowid);

  // 2 Official Sections
  const insertCircle = db.prepare(`
    INSERT INTO circles (name, level, period, schedule_time, days, location, online_link, teacher_id, capacity, default_plan_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const cTalqeen = Number(insertCircle.run('قسم التلقين — الشيخ محمد الراوي', 'تلقين وتأسيس', 'العصر - المغرب', '04:00 م - 07:00 م', 'الأحد - الخميس', 'مركز دار البركة', '', rawiId, 35, p6, now).lastInsertRowid);
  const cTahfeez = Number(insertCircle.run('قسم التحفيظ — الشيخ عبد السلام الدوسري', 'تحفيظ وإتقان', 'العصر - المغرب', '04:00 م - 07:00 م', 'الأحد - الخميس', 'مركز دار البركة', '', adminId, 35, p1, now).lastInsertRowid);

  db.prepare('UPDATE users SET circle_id = ? WHERE id = ?').run(cTalqeen, rawiId);
  db.prepare('UPDATE users SET circle_id = ? WHERE id = ?').run(cTahfeez, adminId);

  const assignSP = db.prepare(`
    INSERT INTO student_plans (student_id, plan_id, start_surah, current_juz, start_date, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const linkParent = db.prepare('UPDATE users SET parent_id = ? WHERE id = ?');

  // Seed 26 Talqeen students + linked parents
  TALQEEN_NAMES.forEach((name, idx) => {
    const n = idx + 1;
    const sid = Number(insertUser.run(`t${n}`, defaultPwHash, name, 'student', '', '', cTalqeen, null, null, 0, 0, 'قسم التلقين', now).lastInsertRowid);
    const pid = Number(insertUser.run(`pt${n}`, defaultPwHash, `ولي أمر ${name}`, 'parent', '', '', cTalqeen, null, sid, 0, 0, 'ولي أمر', now).lastInsertRowid);
    linkParent.run(pid, sid);
    assignSP.run(sid, p6, 78, 30, today, 'قسم التلقين', now);
  });

  // Seed 27 Tahfeez students + linked parents
  TAHFEEZ_NAMES.forEach((name, idx) => {
    const n = idx + 1;
    const sid = Number(insertUser.run(`h${n}`, defaultPwHash, name, 'student', '', '', cTahfeez, null, null, 0, 0, 'قسم التحفيظ', now).lastInsertRowid);
    const pid = Number(insertUser.run(`ph${n}`, defaultPwHash, `ولي أمر ${name}`, 'parent', '', '', cTahfeez, null, sid, 0, 0, 'ولي أمر', now).lastInsertRowid);
    linkParent.run(pid, sid);
    assignSP.run(sid, p1, 78, 30, today, 'قسم التحفيظ', now);
  });

  // Official Welcome Announcement
  db.prepare(`
    INSERT INTO announcements (title, body, target, priority, author_id, author_name, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    'أهلاً بكم في بوابة دار البركة الرسمية',
    'تم اعتماد قوائم طلاب قسم التلقين (الشيخ محمد الراوي) وقسم التحفيظ (الشيخ عبد السلام الدوسري) — الدوام اليومي من 4:00 عصراً إلى 7:00 مساءً.',
    'all', 'important', adminId, 'الشيخ عبد السلام الدوسري', now
  );
}

seedIfEmpty();

// ───────────────────── HTTP Helpers ─────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
};

function sendJSON(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getSafeUser(row) {
  if (!row) return null;
  const { password_hash, ...safe } = row;
  return safe;
}

function getAuthUser(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const payload = verifyToken(token);
  if (!payload) return null;
  const user = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(payload.uid);
  return user || null;
}

function getSettingsMap() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}

function gradeFromScore(score) {
  const s = Number(score);
  if (s >= 90) return 'ممتاز';
  if (s >= 80) return 'جيد جداً';
  if (s >= 70) return 'جيد';
  return 'إعادة';
}

function requireRole(user, roles, res) {
  if (!user) {
    sendJSON(res, 401, { error: 'يرجى تسجيل الدخول أولاً' });
    return false;
  }
  if (roles && !roles.includes(user.role)) {
    sendJSON(res, 403, { error: 'لا تملك صلاحية تنفيذ هذا الإجراء' });
    return false;
  }
  return true;
}

function csvCell(val) {
  const str = String(val ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

// ───────────────────── API Router ─────────────────────
async function handleAPI(req, res, url) {
  const method = req.method;
  const p = url.pathname;

  try {
    // Public health & basic branding info
    if (method === 'GET' && p === '/api/health') {
      return sendJSON(res, 200, { ok: true, time: new Date().toISOString(), app: 'دار البركة' });
    }
    if (method === 'GET' && p === '/api/public-info') {
      const s = getSettingsMap();
      return sendJSON(res, 200, {
        center_name: s.center_name || 'دار البركة',
        center_subtitle: s.center_subtitle || '',
        center_motto: s.center_motto || 'تأسيس • تعليمٌ • إتقان',
        creator_name: s.creator_name || 'عبد السلام الدوسري',
        academic_term: s.academic_term || '',
        custom_logo: s.custom_logo || ''
      });
    }

    // AUTH: Login
    if (method === 'POST' && p === '/api/auth/login') {
      const body = await readBody(req);
      const username = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!username || !password) return sendJSON(res, 400, { error: 'أدخل اسم المستخدم وكلمة المرور' });

      const user = db.prepare('SELECT * FROM users WHERE (LOWER(username) = ? OR LOWER(email) = ?) AND active = 1').get(username, username);
      if (!user || !verifyPassword(password, user.password_hash)) {
        return sendJSON(res, 401, { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
      }
      const token = signToken(user);
      return sendJSON(res, 200, { token, user: getSafeUser(user) });
    }

    // AUTH: Register
    if (method === 'POST' && p === '/api/auth/register') {
      const body = await readBody(req);
      const username = String(body.username || '').trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
      const fullName = String(body.full_name || '').trim();
      const password = String(body.password || '');
      const role = ['student', 'parent', 'teacher'].includes(body.role) ? body.role : 'student';
      const phone = String(body.phone || '').trim();
      const invite = String(body.invite_code || '').trim().toUpperCase();
      const expectedInvite = (getSettingsMap().invite_code || 'BARAKA2026').toUpperCase();

      if (!username || username.length < 3) return sendJSON(res, 400, { error: 'اسم المستخدم يجب أن يكون 3 أحرف إنجليزية على الأقل' });
      if (!fullName) return sendJSON(res, 400, { error: 'يرجى إدخال الاسم الكامل' });
      if (password.length < 6) return sendJSON(res, 400, { error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
      if (role === 'teacher' && invite !== expectedInvite) {
        return sendJSON(res, 403, { error: 'رمز دعوة المركز مطلوب لتسجيل حساب معلم' });
      }
      if (invite && invite !== expectedInvite && role !== 'teacher') {
        return sendJSON(res, 403, { error: 'رمز الدعوة غير صحيح' });
      }

      const exists = db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(username);
      if (exists) return sendJSON(res, 409, { error: 'اسم المستخدم مسجل مسبقاً' });

      const firstCircle = db.prepare('SELECT id, default_plan_id FROM circles ORDER BY id LIMIT 1').get();
      const now = new Date().toISOString();
      const result = db.prepare(`
        INSERT INTO users (username, password_hash, full_name, role, phone, email, circle_id, joined_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(username, hashPassword(password), fullName, role, phone, String(body.email || '').trim(), firstCircle ? firstCircle.id : null, now);

      const newUserId = Number(result.lastInsertRowid);
      if (role === 'student' && firstCircle && firstCircle.default_plan_id) {
        db.prepare(`
          INSERT OR IGNORE INTO student_plans (student_id, plan_id, start_surah, current_juz, start_date, updated_at)
          VALUES (?, ?, 78, 30, ?, ?)
        `).run(newUserId, firstCircle.default_plan_id, todayISO(), now);
      }

      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(newUserId);
      const token = signToken(user);
      return sendJSON(res, 201, { token, user: getSafeUser(user) });
    }

    // Require authentication for everything below
    const user = getAuthUser(req);
    if (!user) return sendJSON(res, 401, { error: 'انتهت الجلسة، يرجى تسجيل الدخول' });

    if (method === 'GET' && p === '/api/auth/me') {
      return sendJSON(res, 200, { user: getSafeUser(user), settings: getSettingsMap() });
    }

    if (method === 'POST' && p === '/api/auth/change-password') {
      const body = await readBody(req);
      if (!verifyPassword(body.current_password || '', user.password_hash)) {
        return sendJSON(res, 400, { error: 'كلمة المرور الحالية غير صحيحة' });
      }
      if (String(body.new_password || '').length < 6) {
        return sendJSON(res, 400, { error: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل' });
      }
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(body.new_password), user.id);
      return sendJSON(res, 200, { ok: true, message: 'تم تحديث كلمة المرور بنجاح' });
    }

    // DASHBOARD SUMMARY
    if (method === 'GET' && p === '/api/dashboard') {
      const today = todayISO();
      const totalStudents = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student' AND active = 1").get().c;
      const totalTeachers = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'teacher' AND active = 1").get().c;
      const totalCircles = db.prepare('SELECT COUNT(*) as c FROM circles').get().c;
      const totalPlans = db.prepare('SELECT COUNT(*) as c FROM plans').get().c;
      const presentToday = db.prepare("SELECT COUNT(*) as c FROM attendance WHERE att_date = ? AND status IN ('present','late')").get(today).c;
      const attTodayTotal = db.prepare('SELECT COUNT(*) as c FROM attendance WHERE att_date = ?').get(today).c;
      const recToday = db.prepare('SELECT COUNT(*) as c, COALESCE(SUM(pages),0) as pages FROM recitations WHERE rec_date = ?').get(today);
      const leaderboard = db.prepare(`
        SELECT u.id, u.full_name, u.points, u.streak, c.name as circle_name
        FROM users u LEFT JOIN circles c ON u.circle_id = c.id
        WHERE u.role = 'student' AND u.active = 1
        ORDER BY u.points DESC, u.streak DESC LIMIT 8
      `).all();

      const announcements = db.prepare(`
        SELECT * FROM announcements
        WHERE target = 'all' OR target = ? OR ? = 'admin'
        ORDER BY id DESC LIMIT 4
      `).all(user.role + 's', user.role);

      // Personal stats if student or parent
      const targetStudentId = user.role === 'student' ? user.id : (user.role === 'parent' ? user.child_id : null);
      let personal = null;
      if (targetStudentId) {
        const st = db.prepare('SELECT id, full_name, points, streak, circle_id FROM users WHERE id = ?').get(targetStudentId);
        const mastered = db.prepare("SELECT COUNT(*) as c FROM juz_mastery WHERE student_id = ? AND status = 'mastered'").get(targetStudentId).c;
        const avgRow = db.prepare('SELECT COALESCE(AVG(score),0) as avg, COALESCE(SUM(pages),0) as pages, COUNT(*) as cnt FROM recitations WHERE student_id = ?').get(targetStudentId);
        const openMistakes = db.prepare('SELECT COUNT(*) as c FROM mistakes WHERE student_id = ? AND resolved = 0').get(targetStudentId).c;
        const nextExam = db.prepare("SELECT * FROM exams WHERE student_id = ? AND status = 'scheduled' ORDER BY exam_date ASC LIMIT 1").get(targetStudentId);
        personal = {
          student: st,
          mastered_juz: mastered,
          avg_score: Math.round(avgRow.avg || 0),
          total_pages: Number((avgRow.pages || 0).toFixed(1)),
          recitation_count: avgRow.cnt,
          open_mistakes: openMistakes,
          next_exam: nextExam || null
        };
      }

      return sendJSON(res, 200, {
        stats: {
          students: totalStudents,
          teachers: totalTeachers,
          circles: totalCircles,
          plans: totalPlans,
          present_today: presentToday,
          att_today_total: attTodayTotal,
          attendance_rate: attTodayTotal ? Math.round((presentToday / attTodayTotal) * 100) : 0,
          recitations_today: recToday.c,
          pages_today: Number((recToday.pages || 0).toFixed(1))
        },
        leaderboard,
        announcements,
        personal,
        settings: getSettingsMap()
      });
    }

    // USERS
    if (method === 'GET' && p === '/api/users') {
      const role = url.searchParams.get('role');
      const circleId = url.searchParams.get('circleId');
      let sql = `
        SELECT u.id, u.username, u.full_name, u.role, u.phone, u.email, u.circle_id, u.parent_id, u.child_id,
               u.points, u.streak, u.sponsorship, u.joined_at, u.active,
               c.name as circle_name,
               sp.plan_id, pl.name as plan_name, sp.current_juz
        FROM users u
        LEFT JOIN circles c ON u.circle_id = c.id
        LEFT JOIN student_plans sp ON u.id = sp.student_id
        LEFT JOIN plans pl ON sp.plan_id = pl.id
        WHERE u.active = 1
      `;
      const params = [];
      if (role) { sql += ' AND u.role = ?'; params.push(role); }
      if (circleId) { sql += ' AND u.circle_id = ?'; params.push(Number(circleId)); }
      sql += ' ORDER BY u.role, u.full_name';
      const rows = db.prepare(sql).all(...params);
      return sendJSON(res, 200, { users: rows });
    }

    if (method === 'POST' && p === '/api/users') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const body = await readBody(req);
      const role = ['student', 'parent', 'teacher', 'admin'].includes(body.role) ? body.role : 'student';
      if (user.role === 'teacher' && role !== 'student') {
        return sendJSON(res, 403, { error: 'المعلم يمكنه إضافة طلاب فقط' });
      }
      const username = String(body.username || '').trim().toLowerCase();
      if (!username || !body.full_name) return sendJSON(res, 400, { error: 'الاسم الكامل واسم المستخدم مطلوبان' });
      const exists = db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(username);
      if (exists) return sendJSON(res, 409, { error: 'اسم المستخدم مستخدم مسبقاً' });

      const now = new Date().toISOString();
      const cid = body.circle_id ? Number(body.circle_id) : null;
      const r = db.prepare(`
        INSERT INTO users (username, password_hash, full_name, role, phone, email, circle_id, child_id, sponsorship, joined_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        username,
        hashPassword(body.password || '123456'),
        String(body.full_name).trim(),
        role,
        String(body.phone || '').trim(),
        String(body.email || '').trim(),
        cid,
        body.child_id ? Number(body.child_id) : null,
        String(body.sponsorship || 'وقفي / مجاني'),
        now
      );
      const newId = Number(r.lastInsertRowid);
      if (role === 'student' && body.plan_id) {
        db.prepare(`
          INSERT OR REPLACE INTO student_plans (student_id, plan_id, start_surah, current_juz, start_date, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(newId, Number(body.plan_id), Number(body.start_surah || 78), Number(body.current_juz || 30), todayISO(), now);
      }
      return sendJSON(res, 201, { user: getSafeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(newId)) });
    }

    const userMatch = p.match(/^\/api\/users\/(\d+)$/);
    if (userMatch && method === 'PUT') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const id = Number(userMatch[1]);
      const body = await readBody(req);
      const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
      if (!existing) return sendJSON(res, 404, { error: 'المستخدم غير موجود' });
      if (user.role === 'teacher' && existing.role !== 'student') {
        return sendJSON(res, 403, { error: 'المعلم يمكنه تعديل بيانات الطلاب فقط' });
      }
      const nextRole = user.role === 'admin' && ['student','parent','teacher','admin'].includes(body.role) ? body.role : existing.role;
      db.prepare(`
        UPDATE users SET full_name = ?, phone = ?, email = ?, role = ?, circle_id = ?, child_id = ?, points = ?, streak = ?, sponsorship = ?, active = ?
        WHERE id = ?
      `).run(
        body.full_name ?? existing.full_name,
        body.phone ?? existing.phone,
        body.email ?? existing.email,
        nextRole,
        body.circle_id !== undefined ? (body.circle_id ? Number(body.circle_id) : null) : existing.circle_id,
        body.child_id !== undefined ? (body.child_id ? Number(body.child_id) : null) : existing.child_id,
        body.points !== undefined && body.points !== '' ? Number(body.points) : existing.points,
        body.streak !== undefined && body.streak !== '' ? Number(body.streak) : existing.streak,
        body.sponsorship ?? existing.sponsorship,
        body.active !== undefined ? (body.active ? 1 : 0) : existing.active,
        id
      );
      if (body.password && String(body.password).length >= 6) {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(body.password), id);
      }
      return sendJSON(res, 200, { user: getSafeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)) });
    }
    if (userMatch && method === 'DELETE') {
      if (!requireRole(user, ['admin'], res)) return;
      const id = Number(userMatch[1]);
      if (id === user.id) return sendJSON(res, 400, { error: 'لا يمكنك حذف حسابك الحالي' });
      db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(id);
      return sendJSON(res, 200, { ok: true });
    }

    // CIRCLES
    if (method === 'GET' && p === '/api/circles') {
      const rows = db.prepare(`
        SELECT c.*, u.full_name as teacher_name, pl.name as default_plan_name,
               (SELECT COUNT(*) FROM users s WHERE s.circle_id = c.id AND s.role = 'student' AND s.active = 1) as student_count
        FROM circles c
        LEFT JOIN users u ON c.teacher_id = u.id
        LEFT JOIN plans pl ON c.default_plan_id = pl.id
        ORDER BY c.id
      `).all();
      return sendJSON(res, 200, { circles: rows });
    }

    if (method === 'POST' && p === '/api/circles') {
      if (!requireRole(user, ['admin'], res)) return;
      const b = await readBody(req);
      if (!b.name) return sendJSON(res, 400, { error: 'اسم الحلقة مطلوب' });
      const r = db.prepare(`
        INSERT INTO circles (name, level, period, schedule_time, days, location, online_link, teacher_id, capacity, default_plan_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        String(b.name).trim(), b.level || 'متوسط', b.period || 'العصر', b.schedule_time || '04:00 م - 05:30 م',
        b.days || 'الأحد - الخميس', b.location || 'المسجد الرئيسي', b.online_link || '',
        b.teacher_id ? Number(b.teacher_id) : null, Number(b.capacity || 20),
        b.default_plan_id ? Number(b.default_plan_id) : null, new Date().toISOString()
      );
      return sendJSON(res, 201, { circle: db.prepare('SELECT * FROM circles WHERE id = ?').get(Number(r.lastInsertRowid)) });
    }

    const circleMatch = p.match(/^\/api\/circles\/(\d+)$/);
    if (circleMatch && method === 'PUT') {
      if (!requireRole(user, ['admin'], res)) return;
      const id = Number(circleMatch[1]);
      const ex = db.prepare('SELECT * FROM circles WHERE id = ?').get(id);
      if (!ex) return sendJSON(res, 404, { error: 'الحلقة غير موجودة' });
      const b = await readBody(req);
      db.prepare(`
        UPDATE circles SET name=?, level=?, period=?, schedule_time=?, days=?, location=?, online_link=?, teacher_id=?, capacity=?, default_plan_id=?
        WHERE id=?
      `).run(
        b.name ?? ex.name, b.level ?? ex.level, b.period ?? ex.period, b.schedule_time ?? ex.schedule_time,
        b.days ?? ex.days, b.location ?? ex.location, b.online_link ?? ex.online_link,
        b.teacher_id !== undefined ? (b.teacher_id ? Number(b.teacher_id) : null) : ex.teacher_id,
        b.capacity ?? ex.capacity,
        b.default_plan_id !== undefined ? (b.default_plan_id ? Number(b.default_plan_id) : null) : ex.default_plan_id,
        id
      );
      return sendJSON(res, 200, { circle: db.prepare('SELECT * FROM circles WHERE id = ?').get(id) });
    }
    if (circleMatch && method === 'DELETE') {
      if (!requireRole(user, ['admin'], res)) return;
      db.prepare('DELETE FROM circles WHERE id = ?').run(Number(circleMatch[1]));
      return sendJSON(res, 200, { ok: true });
    }

    // PLANS
    if (method === 'GET' && p === '/api/plans') {
      const plans = db.prepare(`
        SELECT pl.*, (SELECT COUNT(*) FROM student_plans sp WHERE sp.plan_id = pl.id) as assigned_count
        FROM plans pl ORDER BY pl.is_builtin DESC, pl.id ASC
      `).all();
      const assignments = db.prepare(`
        SELECT sp.*, pl.name as plan_name, pl.category, pl.new_pages, pl.near_rev_pages, pl.far_rev_pages, pl.tilawah_pages, pl.prep_minutes, pl.days_per_week, u.full_name as student_name
        FROM student_plans sp
        JOIN plans pl ON sp.plan_id = pl.id
        JOIN users u ON sp.student_id = u.id
      `).all();
      return sendJSON(res, 200, { plans, assignments });
    }

    if (method === 'POST' && p === '/api/plans') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      if (!b.name) return sendJSON(res, 400, { error: 'اسم الخطة مطلوب' });
      const r = db.prepare(`
        INSERT INTO plans (name, category, description, new_pages, near_rev_pages, far_rev_pages, tilawah_pages, prep_minutes, days_per_week, target_months, is_builtin, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(
        String(b.name).trim(), b.category || 'مخصصة', b.description || '',
        Number(b.new_pages ?? 0.5), Number(b.near_rev_pages ?? 2), Number(b.far_rev_pages ?? 5),
        Number(b.tilawah_pages ?? 1), Number(b.prep_minutes ?? 15), Number(b.days_per_week ?? 5),
        Number(b.target_months ?? 24), user.id, new Date().toISOString()
      );
      return sendJSON(res, 201, { plan: db.prepare('SELECT * FROM plans WHERE id = ?').get(Number(r.lastInsertRowid)) });
    }

    if (method === 'POST' && p === '/api/plans/assign') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      const planId = Number(b.plan_id);
      if (!planId) return sendJSON(res, 400, { error: 'اختر الخطة أولاً' });
      const now = new Date().toISOString();
      const upsert = db.prepare(`
        INSERT INTO student_plans (student_id, plan_id, start_surah, current_juz, start_date, custom_new_pages, custom_near_pages, custom_far_pages, notes, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(student_id) DO UPDATE SET
          plan_id=excluded.plan_id, start_surah=excluded.start_surah, current_juz=excluded.current_juz,
          custom_new_pages=excluded.custom_new_pages, custom_near_pages=excluded.custom_near_pages,
          custom_far_pages=excluded.custom_far_pages, notes=excluded.notes, updated_at=excluded.updated_at
      `);
      if (b.circle_id) {
        const students = db.prepare("SELECT id FROM users WHERE circle_id = ? AND role = 'student' AND active = 1").all(Number(b.circle_id));
        for (const s of students) {
          upsert.run(s.id, planId, Number(b.start_surah || 78), Number(b.current_juz || 30), b.start_date || todayISO(), b.custom_new_pages ?? null, b.custom_near_pages ?? null, b.custom_far_pages ?? null, b.notes || '', now);
        }
        return sendJSON(res, 200, { ok: true, count: students.length });
      }
      if (!b.student_id) return sendJSON(res, 400, { error: 'حدد الطالب أو الحلقة' });
      upsert.run(Number(b.student_id), planId, Number(b.start_surah || 78), Number(b.current_juz || 30), b.start_date || todayISO(), b.custom_new_pages ?? null, b.custom_near_pages ?? null, b.custom_far_pages ?? null, b.notes || '', now);
      return sendJSON(res, 200, { ok: true, count: 1 });
    }

    const planMatch = p.match(/^\/api\/plans\/(\d+)$/);
    if (planMatch && method === 'PUT') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const id = Number(planMatch[1]);
      const ex = db.prepare('SELECT * FROM plans WHERE id = ?').get(id);
      if (!ex) return sendJSON(res, 404, { error: 'الخطة غير موجودة' });
      const b = await readBody(req);
      db.prepare(`
        UPDATE plans SET name=?, category=?, description=?, new_pages=?, near_rev_pages=?, far_rev_pages=?, tilawah_pages=?, prep_minutes=?, days_per_week=?, target_months=?
        WHERE id=?
      `).run(
        b.name ?? ex.name, b.category ?? ex.category, b.description ?? ex.description,
        b.new_pages !== undefined ? Number(b.new_pages) : ex.new_pages,
        b.near_rev_pages !== undefined ? Number(b.near_rev_pages) : ex.near_rev_pages,
        b.far_rev_pages !== undefined ? Number(b.far_rev_pages) : ex.far_rev_pages,
        b.tilawah_pages !== undefined ? Number(b.tilawah_pages) : ex.tilawah_pages,
        b.prep_minutes !== undefined ? Number(b.prep_minutes) : ex.prep_minutes,
        b.days_per_week !== undefined ? Number(b.days_per_week) : ex.days_per_week,
        b.target_months !== undefined ? Number(b.target_months) : ex.target_months,
        id
      );
      return sendJSON(res, 200, { plan: db.prepare('SELECT * FROM plans WHERE id = ?').get(id) });
    }
    if (planMatch && method === 'DELETE') {
      if (!requireRole(user, ['admin'], res)) return;
      const id = Number(planMatch[1]);
      const ex = db.prepare('SELECT is_builtin FROM plans WHERE id = ?').get(id);
      if (!ex) return sendJSON(res, 404, { error: 'الخطة غير موجودة' });
      db.prepare('DELETE FROM plans WHERE id = ?').run(id);
      return sendJSON(res, 200, { ok: true });
    }

    // DAILY WIRD
    if (method === 'GET' && p === '/api/wird/today') {
      const targetId = Number(url.searchParams.get('studentId') || (user.role === 'parent' ? user.child_id : user.id));
      const date = url.searchParams.get('date') || todayISO();
      const sp = db.prepare(`
        SELECT sp.*, pl.name as plan_name, pl.category, pl.description, pl.new_pages, pl.near_rev_pages, pl.far_rev_pages, pl.tilawah_pages, pl.prep_minutes, pl.days_per_week
        FROM student_plans sp JOIN plans pl ON sp.plan_id = pl.id
        WHERE sp.student_id = ?
      `).get(targetId);
      let wird = db.prepare('SELECT * FROM daily_wird WHERE student_id = ? AND wird_date = ?').get(targetId, date);
      if (!wird) wird = { student_id: targetId, wird_date: date, new_done: 0, near_done: 0, far_done: 0, tilawah_done: 0, rep_count: 0 };
      return sendJSON(res, 200, { plan: sp || null, wird });
    }

    if (method === 'POST' && p === '/api/wird/toggle') {
      const b = await readBody(req);
      const targetId = user.role === 'student' ? user.id : Number(b.student_id || user.id);
      const date = b.date || todayISO();
      const cur = db.prepare('SELECT * FROM daily_wird WHERE student_id = ? AND wird_date = ?').get(targetId, date) || {
        new_done: 0, near_done: 0, far_done: 0, tilawah_done: 0, rep_count: 0
      };
      const newDone = b.new_done !== undefined ? (b.new_done ? 1 : 0) : cur.new_done;
      const nearDone = b.near_done !== undefined ? (b.near_done ? 1 : 0) : cur.near_done;
      const farDone = b.far_done !== undefined ? (b.far_done ? 1 : 0) : cur.far_done;
      const tilawahDone = b.tilawah_done !== undefined ? (b.tilawah_done ? 1 : 0) : cur.tilawah_done;
      const repCount = b.rep_count !== undefined ? Number(b.rep_count) : cur.rep_count;

      db.prepare(`
        INSERT INTO daily_wird (student_id, wird_date, new_done, near_done, far_done, tilawah_done, rep_count, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(student_id, wird_date) DO UPDATE SET
          new_done=excluded.new_done, near_done=excluded.near_done, far_done=excluded.far_done,
          tilawah_done=excluded.tilawah_done, rep_count=excluded.rep_count, updated_at=excluded.updated_at
      `).run(targetId, date, newDone, nearDone, farDone, tilawahDone, repCount, new Date().toISOString());

      // Award small bonus points on newly checked item
      const before = cur.new_done + cur.near_done + cur.far_done + cur.tilawah_done;
      const after = newDone + nearDone + farDone + tilawahDone;
      if (after > before) {
        db.prepare('UPDATE users SET points = points + ? WHERE id = ?').run((after - before) * 5, targetId);
      }
      return sendJSON(res, 200, { wird: db.prepare('SELECT * FROM daily_wird WHERE student_id = ? AND wird_date = ?').get(targetId, date) });
    }

    // ATTENDANCE
    if (method === 'GET' && p === '/api/attendance') {
      const date = url.searchParams.get('date') || todayISO();
      const circleId = url.searchParams.get('circleId');
      let sql = `
        SELECT a.*, u.full_name as student_name, c.name as circle_name
        FROM attendance a
        JOIN users u ON a.student_id = u.id
        LEFT JOIN circles c ON u.circle_id = c.id
        WHERE a.att_date = ?
      `;
      const params = [date];
      if (circleId) { sql += ' AND u.circle_id = ?'; params.push(Number(circleId)); }
      if (user.role === 'student') { sql += ' AND a.student_id = ?'; params.push(user.id); }
      if (user.role === 'parent') { sql += ' AND a.student_id = ?'; params.push(user.child_id || -1); }
      const records = db.prepare(sql).all(...params);
      const history = db.prepare(`
        SELECT att_date,
          SUM(CASE WHEN status='present' THEN 1 ELSE 0 END) as present,
          SUM(CASE WHEN status='late' THEN 1 ELSE 0 END) as late,
          SUM(CASE WHEN status='absent' THEN 1 ELSE 0 END) as absent,
          SUM(CASE WHEN status='excused' THEN 1 ELSE 0 END) as excused
        FROM attendance GROUP BY att_date ORDER BY att_date DESC LIMIT 14
      `).all();
      return sendJSON(res, 200, { date, records, history });
    }

    if (method === 'POST' && p === '/api/attendance/bulk') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      const date = b.date || todayISO();
      const entries = Array.isArray(b.entries) ? b.entries : [];
      const upsert = db.prepare(`
        INSERT INTO attendance (student_id, circle_id, att_date, status, note, recorded_by)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(student_id, att_date) DO UPDATE SET status=excluded.status, note=excluded.note, recorded_by=excluded.recorded_by
      `);
      for (const e of entries) {
        if (!['present', 'late', 'absent', 'excused'].includes(e.status)) continue;
        upsert.run(Number(e.student_id), e.circle_id ? Number(e.circle_id) : null, date, e.status, String(e.note || ''), user.id);
        if (e.status === 'present') {
          db.prepare('UPDATE users SET points = points + 5 WHERE id = ?').run(Number(e.student_id));
        }
      }
      return sendJSON(res, 200, { ok: true, count: entries.length });
    }

    // SMART GATE: Check-in / Check-out (exact HH:MM:SS) & Parent Excuse
    if (method === 'POST' && p === '/api/gate/checkin') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      const sid = Number(b.student_id);
      if (!sid) return sendJSON(res, 400, { error: 'يرجى تحديد الطالب' });
      const date = b.date || todayISO();
      const now = new Date();
      const t = b.in_time || `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;
      const shiftStart = (getSettingsMap().shift_start || '16:00').split(':').map(Number);
      const grace = Number(getSettingsMap().grace_minutes || 10) * 60;
      const [h, m, s] = t.split(':').map(Number);
      const diff = (h * 3600 + (m || 0) * 60 + (s || 0)) - (shiftStart[0] * 3600 + (shiftStart[1] || 0) * 60);
      const status = b.status || (diff > grace ? 'late' : 'present');
      const note = b.note ?? (diff > grace ? `تأخر ${Math.ceil(diff / 60)} دقيقة تلقائياً` : 'حضور في الموعد');
      const st = db.prepare('SELECT circle_id FROM users WHERE id = ?').get(sid);
      db.prepare(`
        INSERT INTO attendance (student_id, circle_id, att_date, status, in_time, note, recorded_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(student_id, att_date) DO UPDATE SET status=excluded.status, in_time=excluded.in_time, note=excluded.note, excuse_reason='', recorded_by=excluded.recorded_by
      `).run(sid, st?.circle_id || null, date, status, t, note, user.id);
      return sendJSON(res, 200, { ok: true, record: db.prepare('SELECT * FROM attendance WHERE student_id = ? AND att_date = ?').get(sid, date) });
    }

    if (method === 'POST' && p === '/api/gate/checkout') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      const sid = Number(b.student_id);
      if (!sid) return sendJSON(res, 400, { error: 'يرجى تحديد الطالب' });
      const date = b.date || todayISO();
      const now = new Date();
      const t = b.out_time || `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;
      const cur = db.prepare('SELECT * FROM attendance WHERE student_id = ? AND att_date = ?').get(sid, date);
      if (!cur) {
        const st = db.prepare('SELECT circle_id FROM users WHERE id = ?').get(sid);
        db.prepare('INSERT INTO attendance (student_id, circle_id, att_date, status, in_time, out_time, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?)').run(sid, st?.circle_id || null, date, 'present', '16:00:00', t, user.id);
      } else {
        db.prepare('UPDATE attendance SET out_time = ?, recorded_by = ? WHERE student_id = ? AND att_date = ?').run(t, user.id, sid, date);
      }
      return sendJSON(res, 200, { ok: true, record: db.prepare('SELECT * FROM attendance WHERE student_id = ? AND att_date = ?').get(sid, date) });
    }

    if (method === 'POST' && p === '/api/gate/excuse') {
      const b = await readBody(req);
      const sid = user.role === 'parent' ? Number(user.child_id) : Number(b.student_id);
      if (!sid) return sendJSON(res, 400, { error: 'لم يتم ربط حساب طالب بولي الأمر' });
      if (user.role === 'student') return sendJSON(res, 403, { error: 'الاستئذان متاح لولي الأمر أو إدارة المركز فقط' });
      const date = b.date || todayISO();
      const reason = String(b.reason || '').trim();
      if (!reason) return sendJSON(res, 400, { error: 'يرجى كتابة سبب الاستئذان' });
      const now = new Date();
      const t = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;
      const st = db.prepare('SELECT circle_id FROM users WHERE id = ?').get(sid);
      db.prepare(`
        INSERT INTO attendance (student_id, circle_id, att_date, status, excuse_reason, excuse_by, excuse_at, recorded_by)
        VALUES (?, ?, ?, 'excused', ?, ?, ?, ?)
        ON CONFLICT(student_id, att_date) DO UPDATE SET status='excused', excuse_reason=excluded.excuse_reason, excuse_by=excluded.excuse_by, excuse_at=excluded.excuse_at
      `).run(sid, st?.circle_id || null, date, reason, user.full_name, t, user.id);
      return sendJSON(res, 200, { ok: true, record: db.prepare('SELECT * FROM attendance WHERE student_id = ? AND att_date = ?').get(sid, date) });
    }

    // RECITATIONS
    if (method === 'GET' && p === '/api/recitations') {
      const studentId = url.searchParams.get('studentId');
      const circleId = url.searchParams.get('circleId');
      const recType = url.searchParams.get('type');
      let sql = `
        SELECT r.*, u.full_name as student_name, t.full_name as teacher_name, c.name as circle_name
        FROM recitations r
        JOIN users u ON r.student_id = u.id
        LEFT JOIN users t ON r.teacher_id = t.id
        LEFT JOIN circles c ON r.circle_id = c.id
        WHERE 1=1
      `;
      const params = [];
      if (user.role === 'student') { sql += ' AND r.student_id = ?'; params.push(user.id); }
      else if (user.role === 'parent') { sql += ' AND r.student_id = ?'; params.push(user.child_id || -1); }
      else if (studentId) { sql += ' AND r.student_id = ?'; params.push(Number(studentId)); }
      if (circleId) { sql += ' AND r.circle_id = ?'; params.push(Number(circleId)); }
      if (recType) { sql += ' AND r.rec_type = ?'; params.push(recType); }
      sql += ' ORDER BY r.rec_date DESC, r.id DESC LIMIT 120';
      return sendJSON(res, 200, { recitations: db.prepare(sql).all(...params) });
    }

    if (method === 'POST' && p === '/api/recitations') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      const studentId = Number(b.student_id);
      if (!studentId || !b.surah_num || !b.surah_name) {
        return sendJSON(res, 400, { error: 'يرجى تحديد الطالب والسورة' });
      }
      const errF = Number(b.err_forget || 0);
      const errH = Number(b.err_hesitate || 0);
      const errM = Number(b.err_major || 0);
      const errT = Number(b.err_tajweed || 0);
      const calcScore = b.score !== undefined ? Number(b.score) : Math.max(40, 100 - (errF * 5 + errH * 2 + errM * 6 + errT * 3));
      const grade = b.grade || gradeFromScore(calcScore);
      const pages = Number(b.pages || 0.5);
      const now = new Date().toISOString();
      const student = db.prepare('SELECT circle_id FROM users WHERE id = ?').get(studentId);
      const recType = ['new', 'near', 'far', 'tajweed'].includes(b.rec_type) ? b.rec_type : 'new';

      const r = db.prepare(`
        INSERT INTO recitations (student_id, circle_id, teacher_id, rec_date, rec_type, surah_num, surah_name, from_ayah, to_ayah, pages, score, grade, err_forget, err_hesitate, err_major, err_tajweed, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        studentId, student?.circle_id || null, user.id, b.rec_date || todayISO(), recType,
        Number(b.surah_num), String(b.surah_name), Number(b.from_ayah || 1), Number(b.to_ayah || 10),
        pages, calcScore, grade, errF, errH, errM, errT, String(b.note || ''), now
      );

      // Award points & increment streak
      const pts = Math.max(10, Math.round(pages * 15) + (calcScore >= 90 ? 15 : calcScore >= 80 ? 8 : 2));
      db.prepare('UPDATE users SET points = points + ?, streak = streak + 1 WHERE id = ?').run(pts, studentId);

      // Auto log mistake bank if errors present
      if (errF + errM + errT > 0 || errH >= 2) {
        const mType = errM > 0 ? 'لحن جلي' : errF > 0 ? 'نسيان / فتح' : errT > 0 ? 'لحن خفي / تجويد' : 'تردد';
        db.prepare(`
          INSERT INTO mistakes (student_id, surah_num, surah_name, ayah_ref, mistake_type, note, resolved, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        `).run(studentId, Number(b.surah_num), String(b.surah_name), `الآيات ${b.from_ayah || 1}-${b.to_ayah || 10}`, mType, String(b.note || 'يحتاج مراجعة وتثبيت'), now);
      }

      return sendJSON(res, 201, { recitation: db.prepare('SELECT * FROM recitations WHERE id = ?').get(Number(r.lastInsertRowid)), points_awarded: pts });
    }

    const recMatch = p.match(/^\/api\/recitations\/(\d+)$/);
    if (recMatch && method === 'PUT') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const id = Number(recMatch[1]);
      const ex = db.prepare('SELECT * FROM recitations WHERE id = ?').get(id);
      if (!ex) return sendJSON(res, 404, { error: 'سجل التسميع غير موجود' });
      const b = await readBody(req);
      const errF = b.err_forget !== undefined ? Number(b.err_forget) : ex.err_forget;
      const errH = b.err_hesitate !== undefined ? Number(b.err_hesitate) : ex.err_hesitate;
      const errM = b.err_major !== undefined ? Number(b.err_major) : ex.err_major;
      const errT = b.err_tajweed !== undefined ? Number(b.err_tajweed) : ex.err_tajweed;
      const calcScore = b.score !== undefined && b.score !== '' ? Number(b.score) : Math.max(40, 100 - (errF * 5 + errH * 2 + errM * 6 + errT * 3));
      const grade = b.grade || gradeFromScore(calcScore);
      db.prepare(`
        UPDATE recitations SET rec_date=?, rec_type=?, surah_num=?, surah_name=?, from_ayah=?, to_ayah=?, pages=?, score=?, grade=?, err_forget=?, err_hesitate=?, err_major=?, err_tajweed=?, note=?
        WHERE id=?
      `).run(
        b.rec_date ?? ex.rec_date, b.rec_type ?? ex.rec_type,
        b.surah_num !== undefined ? Number(b.surah_num) : ex.surah_num,
        b.surah_name ?? ex.surah_name,
        b.from_ayah !== undefined ? Number(b.from_ayah) : ex.from_ayah,
        b.to_ayah !== undefined ? Number(b.to_ayah) : ex.to_ayah,
        b.pages !== undefined ? Number(b.pages) : ex.pages,
        calcScore, grade, errF, errH, errM, errT, b.note ?? ex.note, id
      );
      return sendJSON(res, 200, { recitation: db.prepare('SELECT * FROM recitations WHERE id = ?').get(id) });
    }
    if (recMatch && method === 'DELETE') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      db.prepare('DELETE FROM recitations WHERE id = ?').run(Number(recMatch[1]));
      return sendJSON(res, 200, { ok: true });
    }

    // JUZ MASTERY
    if (method === 'GET' && p === '/api/mastery') {
      const targetId = user.role === 'student' ? user.id : user.role === 'parent' ? (user.child_id || -1) : Number(url.searchParams.get('studentId') || 0);
      if (!targetId) return sendJSON(res, 200, { mastery: [] });
      return sendJSON(res, 200, { mastery: db.prepare('SELECT * FROM juz_mastery WHERE student_id = ? ORDER BY juz_num').all(targetId) });
    }

    if (method === 'POST' && p === '/api/mastery') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      const status = ['none', 'in_progress', 'needs_review', 'mastered'].includes(b.status) ? b.status : 'in_progress';
      db.prepare(`
        INSERT INTO juz_mastery (student_id, juz_num, status, score, note, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(student_id, juz_num) DO UPDATE SET status=excluded.status, score=excluded.score, note=excluded.note, updated_at=excluded.updated_at
      `).run(Number(b.student_id), Number(b.juz_num), status, Number(b.score || 0), String(b.note || ''), new Date().toISOString());
      return sendJSON(res, 200, { ok: true });
    }

    // MISTAKE BANK
    if (method === 'GET' && p === '/api/mistakes') {
      let sql = 'SELECT m.*, u.full_name as student_name FROM mistakes m JOIN users u ON m.student_id = u.id WHERE 1=1';
      const params = [];
      if (user.role === 'student') { sql += ' AND m.student_id = ?'; params.push(user.id); }
      else if (user.role === 'parent') { sql += ' AND m.student_id = ?'; params.push(user.child_id || -1); }
      else if (url.searchParams.get('studentId')) { sql += ' AND m.student_id = ?'; params.push(Number(url.searchParams.get('studentId'))); }
      sql += ' ORDER BY m.resolved ASC, m.id DESC LIMIT 100';
      return sendJSON(res, 200, { mistakes: db.prepare(sql).all(...params) });
    }

    if (method === 'POST' && p === '/api/mistakes') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      if (!b.student_id || !b.surah_name) return sendJSON(res, 400, { error: 'الطالب والسورة مطلوبان' });
      const r = db.prepare(`
        INSERT INTO mistakes (student_id, surah_num, surah_name, ayah_ref, mistake_type, note, resolved, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
      `).run(Number(b.student_id), Number(b.surah_num || 1), String(b.surah_name), String(b.ayah_ref || ''), String(b.mistake_type || 'تنبيه'), String(b.note || ''), new Date().toISOString());
      return sendJSON(res, 201, { mistake: db.prepare('SELECT * FROM mistakes WHERE id = ?').get(Number(r.lastInsertRowid)) });
    }

    const misResolve = p.match(/^\/api\/mistakes\/(\d+)\/resolve$/);
    if (misResolve && method === 'POST') {
      const id = Number(misResolve[1]);
      const ex = db.prepare('SELECT resolved FROM mistakes WHERE id = ?').get(id);
      if (!ex) return sendJSON(res, 404, { error: 'غير موجود' });
      db.prepare('UPDATE mistakes SET resolved = ? WHERE id = ?').run(ex.resolved ? 0 : 1, id);
      return sendJSON(res, 200, { ok: true });
    }

    const misId = p.match(/^\/api\/mistakes\/(\d+)$/);
    if (misId && method === 'PUT') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const id = Number(misId[1]);
      const ex = db.prepare('SELECT * FROM mistakes WHERE id = ?').get(id);
      if (!ex) return sendJSON(res, 404, { error: 'غير موجود' });
      const b = await readBody(req);
      db.prepare('UPDATE mistakes SET surah_num=?, surah_name=?, ayah_ref=?, mistake_type=?, note=?, resolved=? WHERE id=?').run(
        b.surah_num !== undefined ? Number(b.surah_num) : ex.surah_num,
        b.surah_name ?? ex.surah_name, b.ayah_ref ?? ex.ayah_ref,
        b.mistake_type ?? ex.mistake_type, b.note ?? ex.note,
        b.resolved !== undefined ? (b.resolved ? 1 : 0) : ex.resolved, id
      );
      return sendJSON(res, 200, { ok: true });
    }
    if (misId && method === 'DELETE') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      db.prepare('DELETE FROM mistakes WHERE id = ?').run(Number(misId[1]));
      return sendJSON(res, 200, { ok: true });
    }

    // EXAMS
    if (method === 'GET' && p === '/api/exams') {
      let sql = 'SELECT e.*, u.full_name as student_name FROM exams e JOIN users u ON e.student_id = u.id WHERE 1=1';
      const params = [];
      if (user.role === 'student') { sql += ' AND e.student_id = ?'; params.push(user.id); }
      else if (user.role === 'parent') { sql += ' AND e.student_id = ?'; params.push(user.child_id || -1); }
      sql += ' ORDER BY e.exam_date DESC';
      return sendJSON(res, 200, { exams: db.prepare(sql).all(...params) });
    }

    if (method === 'POST' && p === '/api/exams') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      const r = db.prepare(`
        INSERT INTO exams (student_id, title, scope, exam_date, examiner, score, status, notes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        Number(b.student_id), String(b.title || 'اختبار مراجعة'), String(b.scope || ''),
        b.exam_date || todayISO(), b.examiner || user.full_name,
        b.score !== undefined && b.score !== '' ? Number(b.score) : null,
        b.status || 'scheduled', String(b.notes || ''), new Date().toISOString()
      );
      return sendJSON(res, 201, { exam: db.prepare('SELECT * FROM exams WHERE id = ?').get(Number(r.lastInsertRowid)) });
    }

    const examMatch = p.match(/^\/api\/exams\/(\d+)$/);
    if (examMatch && method === 'PUT') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const id = Number(examMatch[1]);
      const b = await readBody(req);
      const ex = db.prepare('SELECT * FROM exams WHERE id = ?').get(id);
      if (!ex) return sendJSON(res, 404, { error: 'الاختبار غير موجود' });
      const score = b.score !== undefined ? (b.score === '' || b.score === null ? null : Number(b.score)) : ex.score;
      const status = b.status || (score !== null ? (score >= 70 ? 'passed' : 'retake') : ex.status);
      db.prepare('UPDATE exams SET title=?, scope=?, exam_date=?, score=?, status=?, notes=?, examiner=? WHERE id=?').run(
        b.title ?? ex.title, b.scope ?? ex.scope, b.exam_date ?? ex.exam_date,
        score, status, b.notes ?? ex.notes, b.examiner ?? ex.examiner, id
      );
      return sendJSON(res, 200, { ok: true });
    }
    if (examMatch && method === 'DELETE') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      db.prepare('DELETE FROM exams WHERE id = ?').run(Number(examMatch[1]));
      return sendJSON(res, 200, { ok: true });
    }

    // ANNOUNCEMENTS
    if (method === 'GET' && p === '/api/announcements') {
      const rows = db.prepare(`
        SELECT * FROM announcements
        WHERE target = 'all' OR target = ? OR ? = 'admin'
        ORDER BY id DESC LIMIT 40
      `).all(user.role + 's', user.role);
      return sendJSON(res, 200, { announcements: rows });
    }

    if (method === 'POST' && p === '/api/announcements') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      if (!b.title || !b.body) return sendJSON(res, 400, { error: 'العنوان ونص التعميم مطلوبان' });
      const r = db.prepare(`
        INSERT INTO announcements (title, body, target, circle_id, priority, author_id, author_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(String(b.title).trim(), String(b.body).trim(), b.target || 'all', b.circle_id ? Number(b.circle_id) : null, b.priority || 'normal', user.id, user.full_name, new Date().toISOString());
      return sendJSON(res, 201, { announcement: db.prepare('SELECT * FROM announcements WHERE id = ?').get(Number(r.lastInsertRowid)) });
    }

    const annMatch = p.match(/^\/api\/announcements\/(\d+)$/);
    if (annMatch && method === 'PUT') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const id = Number(annMatch[1]);
      const ex = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
      if (!ex) return sendJSON(res, 404, { error: 'التعميم غير موجود' });
      const b = await readBody(req);
      db.prepare('UPDATE announcements SET title=?, body=?, target=?, priority=? WHERE id=?').run(
        b.title ?? ex.title, b.body ?? ex.body, b.target ?? ex.target, b.priority ?? ex.priority, id
      );
      return sendJSON(res, 200, { ok: true });
    }
    if (annMatch && method === 'DELETE') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      db.prepare('DELETE FROM announcements WHERE id = ?').run(Number(annMatch[1]));
      return sendJSON(res, 200, { ok: true });
    }

    // MESSAGES
    if (method === 'GET' && p === '/api/messages') {
      const rows = db.prepare(`
        SELECT * FROM messages
        WHERE from_user_id = ? OR to_user_id = ? OR ? = 'admin'
        ORDER BY id DESC LIMIT 60
      `).all(user.id, user.id, user.role);
      return sendJSON(res, 200, { messages: rows });
    }

    if (method === 'POST' && p === '/api/messages') {
      const b = await readBody(req);
      const toUser = db.prepare('SELECT id, full_name FROM users WHERE id = ?').get(Number(b.to_user_id));
      if (!toUser || !b.body) return sendJSON(res, 400, { error: 'يرجى تحديد المستلم ونص الرسالة' });
      const r = db.prepare(`
        INSERT INTO messages (from_user_id, from_name, to_user_id, to_name, body, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(user.id, user.full_name, toUser.id, toUser.full_name, String(b.body).trim(), new Date().toISOString());
      return sendJSON(res, 201, { message: db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(r.lastInsertRowid)) });
    }

    const msgMatch = p.match(/^\/api\/messages\/(\d+)$/);
    if (msgMatch && method === 'DELETE') {
      const id = Number(msgMatch[1]);
      const ex = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
      if (!ex) return sendJSON(res, 404, { error: 'غير موجود' });
      if (user.role !== 'admin' && ex.from_user_id !== user.id) return sendJSON(res, 403, { error: 'لا تملك صلاحية الحذف' });
      db.prepare('DELETE FROM messages WHERE id = ?').run(id);
      return sendJSON(res, 200, { ok: true });
    }

    // CERTIFICATES
    if (method === 'GET' && p === '/api/certificates') {
      let sql = 'SELECT * FROM certificates WHERE 1=1';
      const params = [];
      if (user.role === 'student') { sql += ' AND student_id = ?'; params.push(user.id); }
      else if (user.role === 'parent') { sql += ' AND student_id = ?'; params.push(user.child_id || -1); }
      sql += ' ORDER BY id DESC';
      return sendJSON(res, 200, { certificates: db.prepare(sql).all(...params) });
    }

    if (method === 'POST' && p === '/api/certificates') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const b = await readBody(req);
      const st = db.prepare('SELECT id, full_name FROM users WHERE id = ?').get(Number(b.student_id));
      if (!st || !b.achievement) return sendJSON(res, 400, { error: 'الطالب ونص الإنجاز مطلوبان' });
      const serial = `DB-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
      const r = db.prepare(`
        INSERT INTO certificates (student_id, student_name, title, achievement, issued_by, issue_date, serial)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(st.id, st.full_name, String(b.title || 'شهادة شكر وتقدير'), String(b.achievement).trim(), String(b.issued_by || getSettingsMap().creator_name || 'عبد السلام الدوسري'), b.issue_date || todayISO(), serial);
      return sendJSON(res, 201, { certificate: db.prepare('SELECT * FROM certificates WHERE id = ?').get(Number(r.lastInsertRowid)) });
    }

    const certMatch = p.match(/^\/api\/certificates\/(\d+)$/);
    if (certMatch && method === 'PUT') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const id = Number(certMatch[1]);
      const ex = db.prepare('SELECT * FROM certificates WHERE id = ?').get(id);
      if (!ex) return sendJSON(res, 404, { error: 'الشهادة غير موجودة' });
      const b = await readBody(req);
      db.prepare('UPDATE certificates SET student_name=?, title=?, achievement=?, issued_by=?, issue_date=? WHERE id=?').run(
        b.student_name ?? ex.student_name, b.title ?? ex.title, b.achievement ?? ex.achievement,
        b.issued_by ?? ex.issued_by, b.issue_date ?? ex.issue_date, id
      );
      return sendJSON(res, 200, { ok: true });
    }
    if (certMatch && method === 'DELETE') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      db.prepare('DELETE FROM certificates WHERE id = ?').run(Number(certMatch[1]));
      return sendJSON(res, 200, { ok: true });
    }

    // SETTINGS
    if (method === 'GET' && p === '/api/settings') {
      return sendJSON(res, 200, { settings: getSettingsMap() });
    }
    if (method === 'PUT' && p === '/api/settings') {
      if (!requireRole(user, ['admin'], res)) return;
      const b = await readBody(req);
      const allowed = ['center_name', 'center_subtitle', 'center_motto', 'creator_name', 'invite_code', 'city', 'contact_phone', 'academic_term', 'custom_logo'];
      const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
      for (const k of allowed) {
        if (b[k] !== undefined) stmt.run(k, String(b[k]).trim());
      }
      return sendJSON(res, 200, { settings: getSettingsMap() });
    }

    // CSV EXPORT
    if (method === 'GET' && p === '/api/export/csv') {
      if (!requireRole(user, ['admin', 'teacher'], res)) return;
      const rows = db.prepare(`
        SELECT r.rec_date, u.full_name, c.name as circle_name, r.rec_type, r.surah_name, r.from_ayah, r.to_ayah, r.pages, r.score, r.grade, r.note
        FROM recitations r
        JOIN users u ON r.student_id = u.id
        LEFT JOIN circles c ON r.circle_id = c.id
        ORDER BY r.rec_date DESC
      `).all();
      const header = ['التاريخ', 'الطالب', 'الحلقة', 'النوع', 'السورة', 'من آية', 'إلى آية', 'الصفحات', 'الدرجة', 'التقدير', 'الملاحظات'].map(csvCell).join(',');
      const lines = rows.map(r => [r.rec_date, r.full_name, r.circle_name, r.rec_type, r.surah_name, r.from_ayah, r.to_ayah, r.pages, r.score, r.grade, r.note].map(csvCell).join(','));
      const csv = '\uFEFF' + [header, ...lines].join('\n');
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="dar-albarakah-report.csv"'
      });
      return res.end(csv);
    }

    // JSON BACKUP (Admin)
    if (method === 'GET' && p === '/api/backup') {
      if (!requireRole(user, ['admin'], res)) return;
      const backup = {
        exported_at: new Date().toISOString(),
        settings: getSettingsMap(),
        users: db.prepare('SELECT id, username, full_name, role, phone, email, circle_id, child_id, points, streak, sponsorship, joined_at, active FROM users').all(),
        circles: db.prepare('SELECT * FROM circles').all(),
        plans: db.prepare('SELECT * FROM plans').all(),
        student_plans: db.prepare('SELECT * FROM student_plans').all(),
        attendance: db.prepare('SELECT * FROM attendance').all(),
        recitations: db.prepare('SELECT * FROM recitations').all(),
        juz_mastery: db.prepare('SELECT * FROM juz_mastery').all(),
        mistakes: db.prepare('SELECT * FROM mistakes').all(),
        exams: db.prepare('SELECT * FROM exams').all(),
        announcements: db.prepare('SELECT * FROM announcements').all(),
        certificates: db.prepare('SELECT * FROM certificates').all()
      };
      return sendJSON(res, 200, backup);
    }

    return sendJSON(res, 404, { error: 'المسار غير موجود' });
  } catch (err) {
    console.error('[API ERROR]', method, p, err);
    return sendJSON(res, 500, { error: 'حدث خطأ في الخادم: ' + err.message });
  }
}

// ───────────────────── Static File Server ─────────────────────
function serveStatic(req, res, url) {
  let reqPath = decodeURIComponent(url.pathname);
  if (reqPath === '/') reqPath = '/index.html';
  const safePath = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, '');
  let filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(PUBLIC_DIR, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) {
    return handleAPI(req, res, url);
  }
  return serveStatic(req, res, url);
});

server.listen(PORT, HOST, () => {
  console.log(`\n🌙 نظام دار البركة لإدارة حلقات القرآن الكريم`);
  console.log(`👤 إعداد وتطوير: عبد السلام الدوسري`);
  console.log(`✅ الخادم يعمل على: http://localhost:${PORT}\n`);
});

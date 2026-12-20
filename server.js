'use strict';

const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const express = require('express');
// Databaze zabudovana v Node: na telefonu se nic nepreklada.
const { DatabaseSync } = require('node:sqlite');
const multer = require('multer');
const { decodeStyle, extractToken } = require('./lib/sharecode');
const SEEDS = require('./seed/styles.json');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const SESSION_COOKIE = 'tg_session';
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000; // 30 days
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const PAGE_SIZE = 20;

// Homedroid pri kazdem Redeploy vycisti slozku nasazeni /srv/<id> (git clean -fdx), proto tam data byt nesmi.
const APP_PARENT = path.dirname(__dirname);
const DATA_DIR = process.env.GALLERY_DATA_DIR ||
  (APP_PARENT.replace(/\\/g, '/') === '/srv' ? path.join(APP_PARENT, 'tominice-galerie-data') : path.join(__dirname, 'data'));
const MAX_UPLOAD_TOTAL = 500 * 1024 * 1024;
const MAX_IMAGES_PER_USER = 20;
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'gallery.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

// Abecedni razeni bez ohledu na velikost pismen a diakritiku.
db.function('sort_key', { deterministic: true }, function (text) {
  return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
});

const SORTS = {
  new: 'k.created_at DESC, k.id DESC',
  az: 'sort_key(k.title), k.created_at DESC',
  stars: 'k.star_count DESC, k.created_at DESC'
};

/** Obali funkci transakci: chyba vsechny zmeny vrati. */
function transaction(fn) {
  return function () {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn.apply(this, arguments);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
}

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nickname TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    recovery_code_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_nickname ON users(lower(nickname));

  CREATE TABLE IF NOT EXISTS keyboards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    code TEXT NOT NULL,
    image_path TEXT,
    created_at INTEGER NOT NULL,
    star_count INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_keyboards_created ON keyboards(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_keyboards_stars ON keyboards(star_count DESC);

  CREATE TABLE IF NOT EXISTS stars (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    keyboard_id INTEGER NOT NULL REFERENCES keyboards(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ip_hash TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_stars_unique ON stars(keyboard_id, user_id);

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

  CREATE TABLE IF NOT EXISTS reg_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip_hash TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS star_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip_hash TEXT,
    created_at INTEGER NOT NULL
  );
`);

// Starsi databaze: doplnit sloupce pro vzhled z kodu a poradi pripravenych stylu.
const columns = db.prepare('PRAGMA table_info(keyboards)').all().map(function (c) { return c.name; });
if (!columns.includes('style_json')) db.exec('ALTER TABLE keyboards ADD COLUMN style_json TEXT');
if (!columns.includes('featured_rank')) db.exec('ALTER TABLE keyboards ADD COLUMN featured_rank INTEGER');

/* ---------------------------------------------------------------- helpers */

function loadSalt() {
  if (process.env.GALLERY_IP_SALT) return process.env.GALLERY_IP_SALT;
  const file = path.join(DATA_DIR, 'secret.txt');
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    const salt = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(file, salt, { mode: 0o600 });
    return salt;
  }
}
const IP_SALT = loadSalt();
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const NICKNAME_RE = /^[A-Za-z0-9._-]{4,20}$/;

// scrypt bezi asynchronne, aby hadani hesel nezastavilo cely server.
const scrypt = require('util').promisify(crypto.scrypt);

const PASSWORD_RULE = 'Heslo musí mít 8–50 znaků, aspoň jedno malé a jedno velké písmeno, jednu číslici a jeden speciální znak.';
function passwordProblem(pw) {
  if (pw.length < 8 || pw.length > 50 || !/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) {
    return PASSWORD_RULE;
  }
  return '';
}

async function hashSecret(secret) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = (await scrypt(secret, salt, 64)).toString('hex');
  return 's2$' + salt + '$' + key;
}

async function verifySecret(secret, stored) {
  try {
    const parts = String(stored).split('$');
    if (parts.length !== 3 || parts[0] !== 's2') return false;
    const expected = Buffer.from(parts[2], 'hex');
    const actual = await scrypt(String(secret).slice(0, 200), parts[1], 64);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch (err) {
    return false;
  }
}

function randomString(length, alphabet) {
  const chars = alphabet || ALNUM;
  const limit = 256 - (256 % chars.length);
  let out = '';
  while (out.length < length) {
    const bytes = crypto.randomBytes(length + 8);
    for (let i = 0; i < bytes.length && out.length < length; i++) {
      if (bytes[i] < limit) out += chars[bytes[i] % chars.length];
    }
  }
  return out;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hashIp(ip) {
  return sha256(IP_SALT + '|' + (ip || ''));
}

function isLoopback(address) {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

// Za tunelem Cloudflare prichazi vse z mistni adresy; skutecnou adresu nese hlavicka (verime ji jen odtud).
function clientIp(req) {
  const direct = req.socket.remoteAddress || '';
  const forwarded = req.headers['cf-connecting-ip'];
  if (isLoopback(direct) && typeof forwarded === 'string' && net.isIP(forwarded)) return forwarded;
  return direct;
}

// Jednoduchy limit pokusu v pameti: nejvys `max` za `windowMs` pro dany klic.
const attempts = new Map();
function tooMany(key, max, windowMs) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter(function (t) { return t > now - windowMs; });
  if (list.length >= max) {
    attempts.set(key, list);
    return true;
  }
  list.push(now);
  attempts.set(key, list);
  return false;
}
const TOO_MANY = 'Příliš mnoho pokusů. Zkus to za chvíli.';

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    let value = part.slice(idx + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      out[key] = decodeURIComponent(value);
    } catch (err) {
      out[key] = value;
    }
  }
  return out;
}

function sessionCookie(token, maxAgeMs) {
  const parts = [SESSION_COOKIE + '=' + token, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (maxAgeMs) parts.push('Max-Age=' + Math.floor(maxAgeMs / 1000));
  return parts.join('; ');
}

function clearSessionCookie() {
  return SESSION_COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
}

function createSession(userId, persistent) {
  const token = randomString(64, ALNUM);
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), userId, Date.now(), Date.now() + (persistent ? SESSION_TTL : 12 * HOUR));
  return { token, maxAge: persistent ? SESSION_TTL : 0 };
}

function recentIpCount(table, ipHash, windowMs) {
  return db.prepare('SELECT COUNT(*) AS c FROM ' + table + ' WHERE ip_hash = ? AND created_at > ?')
    .get(ipHash, Date.now() - windowMs).c;
}

function fail(res, status, message) {
  return res.status(status).json({ error: message });
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  // Bez ridicich znaku a znaku obracejicich smer textu.
  return value.replace(/[\u0000-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim().slice(0, max);
}

/** Pripona podle prvnich bajtu souboru; null = neni to PNG ani JPG. */
function imageExt(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(8);
    fs.readSync(fd, buf, 0, 8, 0);
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
    return null;
  } catch (err) {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function uploadsSize() {
  return fs.readdirSync(UPLOAD_DIR).reduce(function (sum, name) {
    try { return sum + fs.statSync(path.join(UPLOAD_DIR, name)).size; } catch (err) { return sum; }
  }, 0);
}

function removeUpload(imagePath) {
  if (!imagePath) return;
  const file = path.join(UPLOAD_DIR, path.basename(imagePath));
  fs.unlink(file, function () {});
}

/* ------------------------------------------------------------ seed data */

// Pripravene styly z aplikace patri uctu "tomovnice"; prihlasit se do nej neda.
const OFFICIAL = 'tomovnice';
// Autori drivejsich ukazek (s vymyslenymi kody), jejichz radky nahradime skutecnymi.
const OLD_DEMO_USERS = ['tomovnice', 'cute_lea', 'kubik', 'nightowl', 'mono', 'paperka'];

async function officialUserId() {
  const row = db.prepare('SELECT id FROM users WHERE lower(nickname) = ?').get(OFFICIAL);
  if (row) return row.id;
  const password = await hashSecret(crypto.randomBytes(24).toString('hex'));
  const recovery = await hashSecret(crypto.randomBytes(24).toString('hex'));
  return db.prepare('INSERT INTO users (nickname, password_hash, recovery_code_hash, created_at) VALUES (?, ?, ?, ?)')
    .run(OFFICIAL, password, recovery, Date.now()).lastInsertRowid;
}

/** Vlozi nebo opravi pripravene styly. Opakovane spusteni nic nezmeni. */
async function syncSeeds() {
  const userId = await officialUserId();
  const marks = OLD_DEMO_USERS.map(function () { return '?'; }).join(',');
  transaction(function () {
    SEEDS.forEach(function (seed, index) {
      const style = decodeStyle(seed.code);
      if (!style) throw new Error('Seed nejde precist: ' + seed.title);
      const json = JSON.stringify(style);
      const row = db.prepare(
        'SELECT k.id, k.code, k.featured_rank FROM keyboards k JOIN users u ON u.id = k.user_id ' +
        "WHERE replace(k.title, ' ', '') = replace(?, ' ', '') AND u.nickname IN (" + marks + ')'
      ).get(seed.title, ...OLD_DEMO_USERS);
      if (!row) {
        db.prepare('INSERT INTO keyboards (user_id, title, code, image_path, created_at, star_count, style_json, featured_rank) ' +
          'VALUES (?, ?, ?, NULL, ?, 0, ?, ?)').run(userId, seed.title, seed.code, Date.now() - index * 60000, json, index + 1);
      } else if (row.featured_rank === null) {
        // Stara ukazka s vymyslenym kodem a hvezdickami.
        db.prepare('DELETE FROM stars WHERE keyboard_id = ?').run(row.id);
        db.prepare('UPDATE keyboards SET user_id = ?, title = ?, code = ?, style_json = ?, featured_rank = ?, star_count = 0 WHERE id = ?')
          .run(userId, seed.title, seed.code, json, index + 1, row.id);
      } else if (row.code !== seed.code) {
        db.prepare('UPDATE keyboards SET code = ?, style_json = ?, featured_rank = ? WHERE id = ?')
          .run(seed.code, json, index + 1, row.id);
      }
    });
  })();
}

/* ---------------------------------------------------------------- express */

const app = express();
app.set('trust proxy', false);
app.disable('x-powered-by');

app.use(function (req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; " +
    "form-action 'self'; object-src 'none'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Zmeny jen z vlastnich stranek; pres https dostane cookie priznak Secure.
app.use('/api', function (req, res, next) {
  const origin = req.headers.origin;
  if (req.method !== 'GET' && req.method !== 'HEAD' && origin) {
    let host = '';
    try { host = new URL(origin).host; } catch (err) { host = ''; }
    // Proxy pred serverem muze Host prepsat, proto plati i X-Forwarded-Host a GALLERY_HOST.
    const own = [req.headers.host, req.headers['x-forwarded-host'], process.env.GALLERY_HOST];
    if (!host || !own.includes(host)) return fail(res, 403, 'Požadavek z cizí stránky.');
  }
  if (isLoopback(req.socket.remoteAddress) && req.headers['x-forwarded-proto'] === 'https') {
    const setHeader = res.setHeader.bind(res);
    res.setHeader = function (name, value) {
      return setHeader(name, name === 'Set-Cookie' ? value + '; Secure' : value);
    };
  }
  next();
});

app.use(express.json({ limit: '32kb' }));

app.use(function (req, res, next) {
  req.user = null;
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (token && /^[A-Za-z0-9]{16,128}$/.test(token)) {
    const row = db.prepare(
      'SELECT s.user_id, s.expires_at, u.nickname FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'
    ).get(sha256(token));
    if (row) {
      if (row.expires_at > Date.now()) {
        req.user = { id: row.user_id, nickname: row.nickname };
      } else {
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
      }
    }
  }
  next();
});

function requireUser(req, res, next) {
  if (!req.user) return fail(res, 401, 'Pro tuto akci se musíš přihlásit.');
  next();
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) { cb(null, UPLOAD_DIR); },
  filename: function (req, file, cb) {
    const ext = file.mimetype === 'image/png' ? '.png' : '.jpg';
    cb(null, crypto.randomBytes(16).toString('hex') + ext);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 5, fieldSize: 16 * 1024, parts: 8 },
  fileFilter: function (req, file, cb) {
    if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/png') return cb(null, true);
    cb(new Error('Obrázek musí být JPG nebo PNG.'));
  }
});

/* ------------------------------------------------------------------- auth */

app.post('/api/register', async function (req, res, next) {
  try {
  const body = req.body || {};
  const nickname = cleanText(body.nickname, 40);
  const password = typeof body.password === 'string' ? body.password : '';
  const password2 = typeof body.password2 === 'string' ? body.password2 : '';

  if (!NICKNAME_RE.test(nickname)) {
    return fail(res, 400, 'Přezdívka musí mít 4-20 znaků. Povolená jsou písmena, čísla, tečka, podtržítko a pomlčka.');
  }
  if (passwordProblem(password)) return fail(res, 400, PASSWORD_RULE);
  if (password !== password2) return fail(res, 400, 'Hesla se neshodují.');

  const ipHash = hashIp(clientIp(req));
  if (recentIpCount('reg_attempts', ipHash, HOUR) >= 10) {
    return fail(res, 429, 'Příliš mnoho registrací z této adresy. Zkus to později.');
  }

  const exists = db.prepare('SELECT id FROM users WHERE lower(nickname) = lower(?)').get(nickname);
  if (exists) return fail(res, 409, 'Tato přezdívka je už obsazená.');

  const recoveryCode = randomString(23);
  let userId;
  try {
    userId = db.prepare(
      'INSERT INTO users (nickname, password_hash, recovery_code_hash, created_at) VALUES (?, ?, ?, ?)'
    ).run(nickname, await hashSecret(password), await hashSecret(recoveryCode), Date.now()).lastInsertRowid;
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return fail(res, 409, 'Tato přezdívka je už obsazená.');
    throw err;
  }

  db.prepare('INSERT INTO reg_attempts (ip_hash, created_at) VALUES (?, ?)').run(ipHash, Date.now());
  const session = createSession(userId, true);
  res.setHeader('Set-Cookie', sessionCookie(session.token, session.maxAge));
  res.status(201).json({ user: { id: userId, nickname: nickname }, recoveryCode: recoveryCode });
  } catch (err) {
    next(err);
  }
});

app.get('/api/nickname-available', function (req, res) {
  if (tooMany('nick|' + clientIp(req), 60, 60000)) return fail(res, 429, TOO_MANY);
  const name = cleanText(req.query.name, 40);
  if (!NICKNAME_RE.test(name)) return res.json({ valid: false, available: false });
  const exists = db.prepare('SELECT 1 FROM users WHERE lower(nickname) = lower(?)').get(name);
  res.set('Cache-Control', 'no-store');
  res.json({ valid: true, available: !exists });
});

app.post('/api/login', async function (req, res, next) {
  try {
  const body = req.body || {};
  const nickname = cleanText(body.nickname, 40);
  const password = typeof body.password === 'string' ? body.password : '';
  const remember = body.remember !== false;

  if (!nickname || !password) return fail(res, 400, 'Zadej přezdívku a heslo.');
  if (tooMany('login-ip|' + clientIp(req), 10, 15 * 60000) || tooMany('login-nick|' + nickname.toLowerCase(), 10, 15 * 60000)) {
    return fail(res, 429, TOO_MANY);
  }

  const user = db.prepare(
    'SELECT id, nickname, password_hash FROM users WHERE lower(nickname) = lower(?)'
  ).get(nickname);

  if (!user || !(await verifySecret(password, user.password_hash))) {
    return fail(res, 401, 'Špatná přezdívka nebo heslo.');
  }

  const session = createSession(user.id, remember);
  res.setHeader('Set-Cookie', sessionCookie(session.token, session.maxAge));
  res.json({ user: { id: user.id, nickname: user.nickname } });
  } catch (err) {
    next(err);
  }
});

app.post('/api/logout', function (req, res) {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE]) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(cookies[SESSION_COOKIE]));
  }
  res.setHeader('Set-Cookie', clearSessionCookie());
  res.json({ ok: true });
});

app.get('/api/me', function (req, res) {
  res.json({ user: req.user ? { id: req.user.id, nickname: req.user.nickname } : null });
});

app.post('/api/recover', async function (req, res, next) {
  try {
  const body = req.body || {};
  const nickname = cleanText(body.nickname, 40);
  const recoveryCode = cleanText(body.recoveryCode, 64).replace(/[^A-Za-z0-9]/g, '');
  const password = typeof body.password === 'string' ? body.password : '';
  const password2 = typeof body.password2 === 'string' ? body.password2 : '';

  if (!nickname || !recoveryCode) return fail(res, 400, 'Zadej přezdívku a obnovovací kód.');
  if (tooMany('recover|' + clientIp(req), 5, HOUR)) return fail(res, 429, TOO_MANY);
  if (passwordProblem(password)) return fail(res, 400, PASSWORD_RULE);
  if (password !== password2) return fail(res, 400, 'Hesla se neshodují.');

  const user = db.prepare(
    'SELECT id, recovery_code_hash FROM users WHERE lower(nickname) = lower(?)'
  ).get(nickname);

  if (!user || !(await verifySecret(recoveryCode, user.recovery_code_hash))) {
    return fail(res, 401, 'Přezdívka nebo obnovovací kód nesedí.');
  }

  const newRecovery = randomString(23);
  const newPasswordHash = await hashSecret(password);
  const newRecoveryHash = await hashSecret(newRecovery);
  transaction(function () {
    db.prepare('UPDATE users SET password_hash = ?, recovery_code_hash = ? WHERE id = ?')
      .run(newPasswordHash, newRecoveryHash, user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  })();

  res.json({
    ok: true,
    recoveryCode: newRecovery,
    message: 'Heslo je změněné. Přihlas se novým heslem.'
  });
  } catch (err) {
    next(err);
  }
});

app.post('/api/change-password', requireUser, async function (req, res, next) {
  try {
  const body = req.body || {};
  const oldPassword = typeof body.oldPassword === 'string' ? body.oldPassword : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const password2 = typeof body.password2 === 'string' ? body.password2 : '';

  if (passwordProblem(password)) return fail(res, 400, PASSWORD_RULE);
  if (password !== password2) return fail(res, 400, 'Hesla se neshodují.');
  if (tooMany('change|' + req.user.id, 10, HOUR)) return fail(res, 429, TOO_MANY);

  const user = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!user || !(await verifySecret(oldPassword, user.password_hash))) {
    return fail(res, 400, 'Současné heslo nesedí.');
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashSecret(password), req.user.id);
  res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/* -------------------------------------------------------------- keyboards */

function mapKeyboard(row) {
  return {
    id: row.id,
    title: row.title,
    code: row.code,
    image_path: row.image_path,
    created_at: row.created_at,
    star_count: row.star_count,
    user_id: row.user_id,
    nickname: row.nickname,
    starred: !!row.starred,
    style: row.style_json ? JSON.parse(row.style_json) : null,
    official: row.featured_rank !== null && row.featured_rank !== undefined
  };
}

function listKeyboards(req, options) {
  const userId = req.user ? req.user.id : -1;
  const params = [userId];
  let where = '';

  if (options.mine && req.user) {
    where = 'WHERE k.user_id = ?';
    params.push(req.user.id);
  } else if (options.autor) {
    where = 'WHERE lower(u.nickname) = lower(?)';
    params.push(options.autor);
  }

  const countSql = 'SELECT COUNT(*) AS c FROM keyboards k JOIN users u ON u.id = k.user_id ' + where;
  const total = db.prepare(countSql).get.apply(db.prepare(countSql), params.slice(1)).c;

  const order = SORTS[options.sort] || SORTS.new;
  const sql = 'SELECT k.*, u.nickname, ' +
    'EXISTS(SELECT 1 FROM stars s WHERE s.keyboard_id = k.id AND s.user_id = ?) AS starred ' +
    'FROM keyboards k JOIN users u ON u.id = k.user_id ' + where + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?';

  const rows = db.prepare(sql).all.apply(db.prepare(sql), params.concat([options.limit, options.offset]));
  return { total: Number(total), rows: rows };
}

// Zasoba pro protaceni nahore: nahodny vyber ze vsech klavesnic s nahledem.
app.get('/api/keyboards/random', function (req, res) {
  const userId = req.user ? req.user.id : -1;
  const rows = db.prepare(
    'SELECT k.*, u.nickname, EXISTS(SELECT 1 FROM stars s WHERE s.keyboard_id = k.id AND s.user_id = ?) AS starred ' +
    'FROM keyboards k JOIN users u ON u.id = k.user_id WHERE k.style_json IS NOT NULL ORDER BY RANDOM() LIMIT 60'
  ).all(userId);
  res.set('Cache-Control', 'no-store');
  res.json({ items: rows.map(mapKeyboard) });
});

// Verejny profil: prezdivka, pocet klavesnic a soucet diamantu (v databazi "stars").
app.get('/api/users/:nickname', function (req, res) {
  const user = db.prepare('SELECT id, nickname FROM users WHERE lower(nickname) = lower(?)')
    .get(cleanText(req.params.nickname, 20));
  if (!user) return fail(res, 404, 'Takový uživatel tu není.');
  const sum = db.prepare('SELECT COUNT(*) AS c, COALESCE(SUM(star_count), 0) AS total FROM keyboards WHERE user_id = ?')
    .get(user.id);
  res.json({ nickname: user.nickname, keyboardCount: Number(sum.c), totalStars: Number(sum.total) });
});

app.get('/api/keyboards', function (req, res) {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const sort = Object.prototype.hasOwnProperty.call(SORTS, req.query.sort) ? req.query.sort : 'new';
  const autor = cleanText(req.query.autor, 20);
  const data = listKeyboards(req, {
    autor: autor,
    mine: req.query.mine === '1',
    sort: sort,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE
  });
  res.json({
    items: data.rows.map(mapKeyboard),
    total: data.total,
    page: page,
    pageSize: PAGE_SIZE,
    totalPages: Math.max(1, Math.ceil(data.total / PAGE_SIZE)),
    autor: autor,
    sort: sort
  });
});

app.post('/api/keyboards', requireUser, function (req, res, next) {
  upload.single('image')(req, res, function (err) {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return fail(res, 400, 'Obrázek je větší než 2 MB.');
      return fail(res, 400, err.message || 'Obrázek se nepodařilo nahrát.');
    }
    next();
  });
}, function (req, res) {
  let imageFile = req.file ? req.file.path : null;
  const cleanup = function () { if (imageFile) fs.unlink(imageFile, function () {}); };
  const reject = function (status, message) { cleanup(); return fail(res, status, message); };

  const body = req.body || {};
  const title = cleanText(body.title, 120);
  const code = extractToken(body.code);

  if (title.length < 1 || title.length > 40) return reject(400, 'Název klávesnice musí mít 1-40 znaků.');
  const style = code && code.length <= 10000 ? decodeStyle(code) : null;
  if (!style) return reject(400, 'Tohle není platný kód z Tomovnice (začíná FAZT1-).');

  const recent = db.prepare('SELECT COUNT(*) AS c FROM keyboards WHERE user_id = ? AND created_at > ?')
    .get(req.user.id, Date.now() - DAY).c;
  if (recent >= 30) return reject(429, 'Dnes už jsi přidal 30 klávesnic. Zkus to zítra.');

  let imagePath = null;
  if (req.file) {
    const ext = imageExt(imageFile);
    if (!ext) return reject(400, 'Obrázek musí být platné JPG nebo PNG.');
    const images = db.prepare('SELECT COUNT(*) AS c FROM keyboards WHERE user_id = ? AND image_path IS NOT NULL')
      .get(req.user.id).c;
    if (images >= MAX_IMAGES_PER_USER) return reject(429, 'Máš nahraných moc obrázků, některý nejdřív smaž.');
    if (uploadsSize() > MAX_UPLOAD_TOTAL) return reject(507, 'Na serveru už není místo na obrázky.');
    const name = path.basename(imageFile, path.extname(imageFile)) + ext;
    const target = path.join(UPLOAD_DIR, name);
    fs.renameSync(imageFile, target);
    imageFile = target;
    imagePath = '/uploads/' + name;
  }

  const info = db.prepare(
    'INSERT INTO keyboards (user_id, title, code, image_path, created_at, star_count, style_json) VALUES (?, ?, ?, ?, ?, 0, ?)'
  ).run(req.user.id, title, code, imagePath, Date.now(), JSON.stringify(style));

  res.status(201).json({ id: info.lastInsertRowid, message: 'Klávesnice přidána!' });
});

app.delete('/api/keyboards/:id', requireUser, function (req, res) {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT id, user_id, image_path FROM keyboards WHERE id = ?').get(id);
  if (!row) return fail(res, 404, 'Klávesnice neexistuje.');
  if (row.user_id !== req.user.id) return fail(res, 403, 'Tuto klávesnici nemůžeš smazat.');

  db.prepare('DELETE FROM keyboards WHERE id = ?').run(id);
  removeUpload(row.image_path);
  res.json({ ok: true });
});

app.post('/api/keyboards/:id/star', requireUser, function (req, res) {
  const id = Number(req.params.id);
  const keyboard = db.prepare('SELECT id, user_id, star_count FROM keyboards WHERE id = ?').get(id);
  if (!keyboard) return fail(res, 404, 'Klávesnice neexistuje.');
  if (keyboard.user_id === req.user.id) return fail(res, 400, 'Vlastní klávesnici nemůžeš hodnotit.');

  const ipHash = hashIp(clientIp(req));

  const toggle = transaction(function () {
    const existing = db.prepare('SELECT id FROM stars WHERE keyboard_id = ? AND user_id = ?')
      .get(id, req.user.id);

    if (existing) {
      db.prepare('DELETE FROM stars WHERE id = ?').run(existing.id);
      db.prepare('UPDATE keyboards SET star_count = MAX(star_count - 1, 0) WHERE id = ?').run(id);
      return { starred: false };
    }

    if (recentIpCount('star_events', ipHash, DAY) >= 20) {
      const err = new Error('Dnes už jsi dal 20 diamantů. Zkus to zítra.');
      err.status = 429;
      throw err;
    }

    db.prepare('INSERT INTO stars (keyboard_id, user_id, ip_hash, created_at) VALUES (?, ?, ?, ?)')
      .run(id, req.user.id, ipHash, Date.now());
    db.prepare('UPDATE keyboards SET star_count = star_count + 1 WHERE id = ?').run(id);
    db.prepare('INSERT INTO star_events (ip_hash, created_at) VALUES (?, ?)').run(ipHash, Date.now());
    return { starred: true };
  });

  let result;
  try {
    result = toggle();
  } catch (err) {
    if (err.status) return fail(res, err.status, err.message);
    throw err;
  }

  const fresh = db.prepare('SELECT star_count FROM keyboards WHERE id = ?').get(id);
  res.json({ starred: result.starred, star_count: fresh.star_count });
});

/* ----------------------------------------------------------------- profile */

app.get('/api/profile', requireUser, function (req, res) {
  const totalStars = db.prepare('SELECT COALESCE(SUM(star_count), 0) AS total FROM keyboards WHERE user_id = ?')
    .get(req.user.id).total;

  const keyboards = db.prepare(
    'SELECT k.*, u.nickname, 0 AS starred FROM keyboards k JOIN users u ON u.id = k.user_id ' +
    'WHERE k.user_id = ? ORDER BY k.created_at DESC'
  ).all(req.user.id);

  res.json({
    user: { id: req.user.id, nickname: req.user.nickname },
    totalStars: totalStars,
    keyboards: keyboards.map(mapKeyboard)
  });
});

/* ------------------------------------------------------------------ pages */

app.get('/api/health', function (req, res) {
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});

app.get('/', function (req, res) {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.get('/profil', function (req, res) {
  if (!req.user) return res.redirect('/?prihlasit=1');
  res.sendFile(path.join(__dirname, 'public', 'profil.html'));
});
app.get('/pridat', function (req, res) {
  if (!req.user) return res.redirect('/?prihlasit=1');
  res.sendFile(path.join(__dirname, 'public', 'pridat.html'));
});

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', immutable: true }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

app.use('/api', function (req, res) {
  fail(res, 404, 'Neznámá API cesta.');
});

app.use(function (err, req, res, next) {
  console.error('[error]', err && err.message ? err.message : err);
  if (res.headersSent) return next(err);
  if (err && err.type === 'entity.too.large') return fail(res, 413, 'Data jsou příliš velká.');
  fail(res, 500, 'Chyba serveru. Zkus to znovu.');
});

/* ------------------------------------------------------------------- start */

function housekeeping() {
  const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  db.prepare('DELETE FROM reg_attempts WHERE created_at < ?').run(now - 7 * DAY);
  db.prepare('DELETE FROM star_events WHERE created_at < ?').run(now - 7 * DAY);
  attempts.forEach(function (list, key) {
    if (!list.some(function (t) { return t > now - HOUR; })) attempts.delete(key);
  });
}

let server = null;
syncSeeds().then(function () {
  housekeeping();
  setInterval(housekeeping, HOUR).unref();
  server = app.listen(PORT, HOST, function () {
    console.log('TOMOVNICE GALLERY running on http://' + HOST + ':' + PORT);
    console.log('SQLite: ' + path.join(DATA_DIR, 'gallery.db'));
  });
}).catch(function (err) {
  console.error('[start]', err.message);
  process.exit(1);
});

function shutdown() {
  if (!server) process.exit(0);
  server.close(function () {
    try { db.close(); } catch (err) {}
    process.exit(0);
  });
  setTimeout(function () { process.exit(0); }, 5000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

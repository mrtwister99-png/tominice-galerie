'use strict';

// Tydenni zaloha dat galerie do jednoho souboru tar.gz. Nic z toho se neposila pres HTTP.

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { pipeline } = require('stream/promises');
const run = require('util').promisify(execFile);

const fsp = fs.promises;
const APP_PARENT = path.dirname(path.dirname(__dirname));
const SHARED_ROOT = '/storage/emulated/0';
const SHARED_DIR = SHARED_ROOT + '/Homedroid/Galerie-zalohy';
const LOCAL_DIR = '/srv/tominice-galerie-zalohy';
// Slozka uvnitr archivu; obnova ji rozbali primo do /srv.
const ROOT_NAME = 'tominice-galerie-data';
const FILE_RE = /^galerie-(\d{4})-(\d{2})-(\d{2})\.tar\.gz$/;
const PART_RE = /^\.galerie-\d{4}-\d{2}-\d{2}\.tar\.gz\.part$/;
const EVERY_DAYS = 7;
const KEEP = 5;

/** Kam zalohovat; null = zalohy vypnute (vyvoj na pocitaci). Zjistuje se pokazde znovu, opravneni muze prijit pozdeji. */
function resolveBackupDir() {
  if (process.env.GALLERY_BACKUP_DIR) return path.resolve(process.env.GALLERY_BACKUP_DIR);
  if (APP_PARENT.replace(/\\/g, '/') !== '/srv') return null;
  // Bez slozky Android to neni uloziste telefonu, nic se tam nevytvari.
  if (fs.existsSync(SHARED_ROOT + '/Android')) {
    try {
      fs.mkdirSync(SHARED_DIR, { recursive: true });
      const probe = SHARED_DIR + '/.zkouska-zapisu';
      fs.writeFileSync(probe, '');
      fs.unlinkSync(probe);
      return SHARED_DIR;
    } catch (err) {
      // Chybi "Pristup ke vsem souborum".
    }
  }
  return LOCAL_DIR;
}

function fileName(now) {
  const two = function (n) { return String(n).padStart(2, '0'); };
  return 'galerie-' + now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate()) + '.tar.gz';
}

/** Je potreba nova zaloha? Porovnavaji se kalendarni dny, datum z budoucnosti nic neblokuje. */
function backupDue(dir, now) {
  const date = now || new Date();
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch (err) {
    if (err.code === 'ENOENT') return true;
    throw err;
  }
  return !names.some(function (name) {
    const m = FILE_RE.exec(name);
    if (!m) return false;
    const age = (today - Date.UTC(Number(m[1]), m[2] - 1, Number(m[3]))) / (24 * 60 * 60 * 1000);
    return age >= 0 && age < EVERY_DAYS;
  });
}

// Kopie slozky po souborech, at server mezitim obsluhuje dal. Smazany soubor se preskoci.
async function copyTree(from, to) {
  await fsp.mkdir(to, { recursive: true });
  let entries;
  try {
    entries = await fsp.readdir(from, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  for (const entry of entries) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) await copyTree(source, target);
    else if (entry.isFile()) {
      try {
        await fsp.copyFile(source, target);
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
    }
  }
}

async function removeMatching(dir, pattern) {
  for (const name of await fsp.readdir(dir)) {
    if (pattern.test(name)) await fsp.rm(path.join(dir, name), { force: true });
  }
}

async function build(options) {
  const dataDir = options.dataDir;
  const dir = options.dir || resolveBackupDir();
  if (!dir) throw new Error('Zalohy jsou vypnute.');
  const name = fileName(options.now || new Date());
  const final = path.join(dir, name);
  const part = path.join(dir, '.' + name + '.part');
  const staging = path.join(dataDir, '.zaloha-tmp');
  const clean = function () { return fsp.rm(staging, { recursive: true, force: true, maxRetries: 3 }); };

  await clean();
  try {
    await fsp.mkdir(dir, { recursive: true });
    // Zbytky po prerusene zaloze.
    await removeMatching(dir, PART_RE);
    const content = path.join(staging, ROOT_NAME);
    await fsp.mkdir(content, { recursive: true });
    // Konzistentni kopie bezici databaze vcetne toho, co je zatim jen ve WAL.
    options.db.prepare('VACUUM INTO ?').run(path.resolve(content, 'gallery.db'));
    try {
      await fsp.copyFile(path.join(dataDir, 'secret.txt'), path.join(content, 'secret.txt'));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    await copyTree(path.join(dataDir, 'uploads'), path.join(content, 'uploads'));

    // Jen relativni jmena: GNU tar by "C:" povazoval za vzdaleny pocitac.
    const tar = { cwd: staging, maxBuffer: 64 * 1024 * 1024 };
    await run('tar', ['-czf', name, ROOT_NAME], tar);
    const listed = (await run('tar', ['-tzf', name], tar)).stdout.split(/\r?\n/);
    if (!listed.includes(ROOT_NAME + '/gallery.db')) throw new Error('V archivu chybi databaze.');

    // Proudem, ne copyFile: sdilene uloziste Androidu neumi nastavit prava souboru.
    const packed = path.join(staging, name);
    await pipeline(fs.createReadStream(packed), fs.createWriteStream(part, { mode: 0o600 }));
    if ((await fsp.stat(part)).size !== (await fsp.stat(packed)).size) throw new Error('Kopie archivu neni cela.');
    await fsp.rename(part, final);
  } catch (err) {
    await fsp.rm(part, { force: true }).catch(function () {});
    throw err;
  } finally {
    await clean().catch(function () {});
  }

  // Uklid starych zaloh; jeho chyba hotovou zalohu nekazi.
  try {
    const older = (await fsp.readdir(dir)).filter(function (n) { return n !== name && FILE_RE.test(n); }).sort().reverse();
    for (const old of older.slice(KEEP - 1)) await fsp.rm(path.join(dir, old), { force: true });
  } catch (err) {
    console.error('[zaloha] stare zalohy nejdou smazat:', err.message);
  }
  return final;
}

let running = null;

/** Vytvori zalohu a vrati cestu k souboru. Dve naraz nikdy nebezi, druhe volani dostane tu rozdelanou. */
function createBackup(options) {
  if (!running) running = build(options).finally(function () { running = null; });
  return running;
}

module.exports = { createBackup: createBackup, backupDue: backupDue, resolveBackupDir: resolveBackupDir };

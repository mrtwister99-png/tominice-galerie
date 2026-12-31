'use strict';

// Kontrola ctecky kodu, prednastavenych vzhledu a tras serveru: npm test

const assert = require('assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const zlib = require('zlib');
const { decodeStyle, extractToken } = require('../lib/sharecode');
const { createBackup, backupDue } = require('../lib/backup');
const { execFileSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const seeds = require('../seed/styles.json');

assert.deepStrictEqual(seeds.map(function (s) { return s.title; }),
  ['Black&white', 'No way!', 'We cute', 'Go for it!', 'Night', 'Easy']);
for (const seed of seeds) {
  const style = decodeStyle(seed.code);
  assert.ok(style, seed.title + ': kod nejde precist');
  assert.strictEqual(style.layout, 'qwertz', seed.title);
}
assert.strictEqual(decodeStyle(seeds[1].code).key_font, 'Oxanium');
assert.strictEqual(decodeStyle('FAZT1-abc'), null);
assert.strictEqual(decodeStyle('A'.repeat(10000)), null);
const bomb = zlib.deflateRawSync(Buffer.alloc(5 * 1024 * 1024)).toString('base64url');
assert.strictEqual(decodeStyle('FAZT1-' + bomb), null);
assert.strictEqual(extractToken('Muj design: FAZT1-xyz_1 zkus ho'), 'NICE1-xyz_1');
assert.strictEqual(extractToken('Muj design: NICE1-xyz_1 zkus ho'), 'NICE1-xyz_1');
assert.strictEqual(extractToken('TOMO1-xyz_1'), 'NICE1-xyz_1');
assert.ok(seeds.every(function (s) { return s.code.startsWith('NICE1-'); }));
assert.strictEqual(decodeStyle('NICE1-' + seeds[0].code.slice(6)).layout, 'qwertz');
assert.strictEqual(decodeStyle('NICE1-abc'), null);
console.log('OK: ' + seeds.length + ' vzhledu, ctecka kodu v poradku.');

function freePort() {
  return new Promise(function (resolve, reject) {
    const probe = net.createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', function () {
      const port = probe.address().port;
      probe.close(function () { resolve(port); });
    });
  });
}

// Registrace, klavesnice s vlastnim pismem, uprava a zmena hesla.
async function checkAccount(base) {
  const call = async function (method, route, cookie, body, headers) {
    const opts = { method: method, headers: Object.assign({}, headers), redirect: 'manual', signal: AbortSignal.timeout(15000) };
    if (cookie) opts.headers.cookie = cookie;
    if (body instanceof FormData) opts.body = body;
    else if (body) {
      opts.headers['content-type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(base + route, opts);
    const set = res.headers.get('set-cookie');
    return { status: res.status, cookie: set ? set.split(';')[0] : '', data: await res.json() };
  };
  const form = function (fields) {
    const body = new FormData();
    Object.keys(fields).forEach(function (key) { body.append(key, fields[key]); });
    return body;
  };

  const oldPass = 'Heslo-123a', newPass = 'Nove-heslo-456';
  const reg = await call('POST', '/api/register', '', { nickname: 'zkouska', password: oldPass, password2: oldPass });
  assert.strictEqual(reg.status, 201, 'registrace');
  const mine = reg.cookie;

  const fields = {
    title: 'S pismem', code: 'FAZT1-' + seeds[0].code.slice(6), description: 'popis', tags: 'retro',
    font_name: 'Moje pismo', font_url: ' https://example.com/pismo '
  };
  const full = form(fields);
  full.append('image', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10])], { type: 'image/png' }), 's.png');
  const added = await call('POST', '/api/keyboards', mine, full);
  assert.strictEqual(added.status, 201, 'pridani: ' + added.data.error);

  const bad = ['http://example.com/a', 'javascript:alert(1)', 'https://127.0.0.1/a', 'https://2130706433/', 'https://[::1]/a',
    'https://localhost/a', 'https://intranet/a', 'https://jmeno:heslo@example.com/', 'https:example.com', 'ftp://example.com/',
    'https://example.com/' + 'a'.repeat(300)];
  for (const url of bad) {
    const res = await call('POST', '/api/keyboards', mine, form(Object.assign({}, fields, { font_url: url })));
    assert.strictEqual(res.status, 400, url);
    assert.ok(/Odkaz na písmo/.test(res.data.error), url);
    const put = await call('PUT', '/api/keyboards/' + added.data.id, mine, form({ title: 'S pismem', font_url: url }));
    assert.strictEqual(put.status, 400, 'uprava ' + url);
  }

  let item = (await call('GET', '/api/profile', mine)).data.keyboards[0];
  assert.strictEqual(item.code, seeds[0].code, 'stary kod se ulozi jako NICE1-');
  assert.strictEqual(item.font_name, 'Moje pismo');
  assert.strictEqual(item.font_url, 'https://example.com/pismo');
  assert.ok(item.image_path, 'snimek');

  const edit = await call('PUT', '/api/keyboards/' + item.id, mine,
    form({ title: 'Upraveno', description: '', tags: '', removeImage: '1', font_name: '', font_url: 'https://fonts.example.org/x' }));
  assert.strictEqual(edit.status, 200, 'uprava');
  item = (await call('GET', '/api/profile', mine)).data.keyboards[0];
  assert.deepStrictEqual([item.title, item.font_name, item.font_url, item.image_path],
    ['Upraveno', '', 'https://fonts.example.org/x', null]);
  // Bez poli o pismu se pismo nemeni.
  await call('PUT', '/api/keyboards/' + item.id, mine, form({ title: 'Znovu' }));
  item = (await call('GET', '/api/profile', mine)).data.keyboards[0];
  assert.strictEqual(item.font_url, 'https://fonts.example.org/x');

  // Nahlaseni bez uctu; cizi klavesnici smaze jen spravce.
  const second = await call('POST', '/api/register', '', { nickname: 'spravce', password: oldPass, password2: oldPass });
  const third = await call('POST', '/api/register', '', { nickname: 'cizinec', password: oldPass, password2: oldPass });
  const target = '/api/keyboards/' + item.id;
  assert.strictEqual((await call('GET', '/api/me', mine)).data.user.admin, false);
  assert.strictEqual((await call('GET', '/api/me', second.cookie)).data.user.admin, true);
  assert.strictEqual((await call('POST', target + '/report', '', { reason: 'nesmysl' })).status, 400);
  assert.strictEqual((await call('POST', target + '/report', '', { reason: 'other', note: '  ' })).status, 400);
  assert.strictEqual((await call('POST', '/api/keyboards/999999/report', '', { reason: 'font' })).status, 404);
  assert.strictEqual((await call('POST', target + '/report', '', { reason: 'font', note: 'bez licence' })).status, 201, 'nahlaseni');
  assert.strictEqual((await call('GET', '/api/reports', '')).status, 401);
  assert.strictEqual((await call('GET', '/api/reports', third.cookie)).status, 403);
  const reported = (await call('GET', '/api/reports', second.cookie)).data.items;
  assert.deepStrictEqual([reported.length, reported[0].keyboard.id, reported[0].reports[0].reason, reported[0].reports[0].note],
    [1, item.id, 'font', 'bez licence']);
  assert.strictEqual((await call('DELETE', target + '/reports', third.cookie)).status, 403);
  assert.strictEqual((await call('DELETE', target + '/reports', second.cookie)).status, 200);
  assert.strictEqual((await call('GET', '/api/reports', second.cookie)).data.items.length, 0, 'vyrizeno');
  for (let i = 0; i < 4; i++) await call('POST', target + '/report', '', { reason: 'spam' });
  assert.strictEqual((await call('POST', target + '/report', '', { reason: 'spam' })).status, 429, 'hromadne nahlasovani');
  assert.strictEqual((await call('DELETE', target, third.cookie)).status, 403, 'cizi mazani');
  assert.strictEqual((await call('DELETE', target, second.cookie)).status, 200, 'mazani spravcem');
  assert.strictEqual((await call('GET', '/api/reports', second.cookie)).data.items.length, 0, 'nahlaseni zmizi s klavesnici');

  const other = (await call('POST', '/api/login', '', { nickname: 'zkouska', password: oldPass })).cookie;
  assert.strictEqual((await call('GET', '/api/profile', other)).status, 200);
  const change = { password: newPass, password2: newPass };
  assert.strictEqual((await call('POST', '/api/change-password', '', change)).status, 401);
  assert.strictEqual((await call('POST', '/api/change-password', mine, change, { origin: 'https://cizi.example' })).status, 403);
  assert.strictEqual((await call('POST', '/api/change-password', mine, { password: 'kratke', password2: 'kratke' })).status, 400);
  assert.strictEqual((await call('POST', '/api/change-password', mine, change, { origin: base })).status, 200, 'zmena hesla');
  assert.strictEqual((await call('GET', '/api/profile', other)).status, 401, 'jina relace');
  assert.strictEqual((await call('GET', '/api/me', other)).data.user, null);
  assert.strictEqual((await call('GET', '/api/profile', mine)).status, 200, 'tahle relace');
  assert.strictEqual((await call('POST', '/api/login', '', { nickname: 'zkouska', password: oldPass })).status, 401);
  assert.strictEqual((await call('POST', '/api/login', '', { nickname: 'zkouska', password: newPass })).status, 200);
}

// Zaloha a obnova nad docasnymi slozkami.
async function checkBackup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-zaloha-'));
  const dataDir = path.join(tmp, 'data');
  const dir = path.join(tmp, 'zalohy');
  const out = path.join(tmp, 'obnova');
  [path.join(dataDir, 'uploads'), dir, out].forEach(function (d) { fs.mkdirSync(d, { recursive: true }); });
  const db = new DatabaseSync(path.join(dataDir, 'gallery.db'));
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE t (v TEXT)');
    db.exec("INSERT INTO t VALUES ('prvni'); PRAGMA wal_checkpoint(TRUNCATE); INSERT INTO t VALUES ('jen ve WAL')");
    assert.ok(fs.statSync(path.join(dataDir, 'gallery.db-wal')).size > 0, 'WAL');
    const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 255]);
    fs.writeFileSync(path.join(dataDir, 'uploads', 'a.png'), image);
    fs.writeFileSync(path.join(dataDir, 'secret.txt'), 'tajne');

    // Peti starsim zalohum se nejstarsi smaze, cizi soubor zustane.
    const old = [1, 2, 3, 4, 5].map(function (n) { return 'galerie-2020-01-0' + n + '.tar.gz'; });
    old.concat('jine.tar.gz').forEach(function (n) { fs.writeFileSync(path.join(dir, n), 'x'); });
    const now = new Date(2026, 2, 25, 23, 30);
    assert.strictEqual(backupDue(dir, now), true, 'jen stare zalohy');
    const file = await createBackup({ db: db, dataDir: dataDir, dir: dir, now: now });
    assert.strictEqual(file, path.join(dir, 'galerie-2026-03-25.tar.gz'));
    const kept = old.slice(1).concat('galerie-2026-03-25.tar.gz', 'jine.tar.gz').sort();
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), kept);
    assert.ok(!fs.existsSync(path.join(dataDir, '.zaloha-tmp')), 'pracovni slozka');

    fs.copyFileSync(file, path.join(out, 'z.tar.gz'));
    execFileSync('tar', ['-xzf', 'z.tar.gz'], { cwd: out });
    const restored = path.join(out, 'tominice-galerie-data');
    const copy = new DatabaseSync(path.join(restored, 'gallery.db'));
    try {
      assert.deepStrictEqual(copy.prepare('SELECT v FROM t ORDER BY rowid').all().map(function (r) { return r.v; }),
        ['prvni', 'jen ve WAL']);
      assert.strictEqual(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    } finally {
      copy.close();
    }
    assert.ok(fs.readFileSync(path.join(restored, 'uploads', 'a.png')).equals(image), 'obrazek');
    assert.strictEqual(fs.readFileSync(path.join(restored, 'secret.txt'), 'utf8'), 'tajne');

    assert.strictEqual(backupDue(dir, new Date(2026, 2, 25, 23, 59)), false, 'tentyz den');
    assert.strictEqual(backupDue(dir, new Date(2026, 2, 31, 23, 59)), false, 'po 6 dnech');
    assert.strictEqual(backupDue(dir, new Date(2026, 3, 1, 0, 1)), true, 'po 7 dnech');
    assert.strictEqual(backupDue(dir, new Date(2025, 0, 1)), true, 'datum z budoucnosti neblokuje');

    // Chyba az pri prejmenovani: v ceste stoji slozka, rozdelany soubor se uklidi.
    const blocked = path.join(dir, 'galerie-2026-04-01.tar.gz');
    fs.mkdirSync(path.join(blocked, 'x'), { recursive: true });
    await assert.rejects(createBackup({ db: db, dataDir: dataDir, dir: dir, now: new Date(2026, 3, 1) }));
    fs.rmSync(blocked, { recursive: true });
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), kept);
    // Chyba databaze: stare zalohy zustanou.
    db.close();
    await assert.rejects(createBackup({ db: db, dataDir: dataDir, dir: dir, now: new Date(2026, 3, 1) }));
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), kept);
    assert.ok(!fs.existsSync(path.join(dataDir, '.zaloha-tmp')), 'pracovni slozka po chybe');
  } finally {
    try { db.close(); } catch (err) {}
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  console.log('OK: zaloha a obnova v poradku.');
}

// Tah po stredech klaves musi najit napsane slovo.
function checkWords(text) {
  const words = require('../public/js/kb-words.js');
  words.setWords(text);
  const keys = new Map();
  ['qwertzuiop', 'asdfghjkl', 'yxcvbnm'].forEach(function (row, r) {
    row.split('').forEach(function (c, i) { keys.set(c, { x: (i + [0.5, 1, 2][r]) * 39, y: 55 * r }); });
  });
  ['ahoj', 'klávesnice', 'tomovnice', 'děkuji'].forEach(function (word) {
    const path = words.plain(word).split('').map(function (c) { return keys.get(c); });
    assert.strictEqual(words.decode(path, keys, 39, 3)[0], word, 'tah: ' + word);
  });
  assert.deepStrictEqual(words.decode([keys.get('a')], keys, 39, 3), []);
  assert.ok(words.complete('klav', 3).includes('klávesnice'), 'dokonceni slova');
}

// Spusti server nad docasnou slozkou dat, zkusi trasy a vse uklidi. Ziva data se nedotkne.
async function checkServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-check-'));
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: Object.assign({}, process.env, { GALLERY_DATA_DIR: dir, GALLERY_ADMINS: ' Spravce ,', PORT: String(port), HOST: '127.0.0.1',
      GALLERY_APP_CERTS: ' ' + Array(32).fill('ab').join(':') + ',spatny' }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const closed = new Promise(function (resolve) { child.once('close', resolve); });
  let log = '';
  try {
    await new Promise(function (resolve, reject) {
      const timer = setTimeout(function () { reject(new Error('Server nenastartoval.\n' + log)); }, 15000);
      const read = function (chunk) {
        log += chunk;
        if (log.includes('running on')) { clearTimeout(timer); resolve(); }
      };
      child.stdout.on('data', read);
      child.stderr.on('data', read);
      child.once('exit', function () { clearTimeout(timer); reject(new Error('Server skoncil.\n' + log)); });
    });

    const get = async function (route) {
      const res = await fetch('http://127.0.0.1:' + port + route, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
      return { status: res.status, type: res.headers.get('content-type'), cache: res.headers.get('cache-control'), text: await res.text() };
    };
    const api = async function (route) {
      const res = await get(route);
      assert.strictEqual(res.status, 200, route);
      assert.strictEqual(res.cache, 'no-store', route);
      return JSON.parse(res.text);
    };

    assert.deepStrictEqual(await api('/api/stats'), { keyboards: seeds.length, authors: 1, copies: 0 });
    const creators = await api('/api/creators');
    assert.deepStrictEqual(creators.items, [{ nickname: 'tomovnice', keyboardCount: seeds.length, copies: 0, stars: 0 }]);
    const day = await api('/api/keyboards/day');
    assert.ok(day.item && day.item.style, 'design dne');
    assert.strictEqual((await api('/api/keyboards/day')).item.id, day.item.id, 'design dne se behem dne nemeni');
    // Velikost dlazdic: bez zkopirovani jsou vsechny male, pak je velka ta zkopirovana.
    const list = JSON.parse((await get('/api/keyboards')).text);
    assert.deepStrictEqual(list.sizes, { big: [], mid: [] }, 'velikosti dlazdic');
    const copied = list.items[2].id;
    await fetch('http://127.0.0.1:' + port + '/api/keyboards/' + copied + '/copied', { method: 'POST' });
    assert.deepStrictEqual(JSON.parse((await get('/api/keyboards')).text).sizes, { big: [copied], mid: [] }, 'nejkopirovanejsi je velka');
    // Pouzit se pricita taky a ma vlastni strop, i kdyz uz je ten pro kopirovani vycerpany.
    const count = async function (use) {
      const res = await fetch('http://127.0.0.1:' + port + '/api/keyboards/' + copied + '/copied',
        { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ use: use }) });
      return (await res.json()).copy_count;
    };
    assert.deepStrictEqual([await count(false), await count(false), await count(true), await count(true), await count(true)], [2, 2, 3, 4, 5]);
    for (let i = 0; i < 9; i++) await count(true);
    assert.strictEqual(await count(true), 12, 'strop pro Pouzit');
    // Slova pro zkousku psani a slovo z tahu.
    const file = await get('/slova/cs.txt');
    assert.strictEqual(file.status, 200, 'slova');
    checkWords(file.text);

    const home = await get('/');
    assert.strictEqual(home.status, 200);
    assert.ok(!/dia[m]/i.test(home.text), 'titulni stranka');
    const rules = await get('/pravidla');
    assert.strictEqual(rules.status, 200, '/pravidla');
    assert.ok(rules.text.includes('id="pisma"'), 'pravidla k pismum');
    assert.ok(home.text.includes('href="/pravidla"'), 'odkaz na pravidla');
    // Adresa je zapsana v Play Console, nesmi zmizet.
    const removal = await get('/smazani-uctu');
    assert.strictEqual(removal.status, 200, '/smazani-uctu');
    assert.ok(removal.text.includes('id="english"') && removal.text.includes('mailto:'), 'smazani uctu: anglicky a kontakt');
    assert.ok((await get('/soukromi')).text.includes('href="/smazani-uctu"'), 'odkaz na smazani uctu');
    assert.strictEqual((await get('/api/keyboards?tap=shape')).status, 200, 'filtr efektu');
    // Neprihlaseneho posle /pridat na prihlaseni.
    assert.strictEqual((await get('/pridat')).status, 302);
    assert.strictEqual((await get('/img/ikona.png')).status, 200, 'ikona');
    // Sdileny vzhled a overeni odkazu pro aplikaci.
    const shared = await get('/k');
    assert.strictEqual(shared.status, 200, '/k');
    assert.ok(shared.text.includes('/js/k.js'), '/k');
    const links = await get('/.well-known/assetlinks.json');
    assert.strictEqual(links.status, 200, 'assetlinks');
    assert.ok(/^application\/json/.test(links.type), 'assetlinks typ');
    const link = JSON.parse(links.text)[0];
    assert.deepStrictEqual(link.relation, ['delegate_permission/common.handle_all_urls']);
    assert.strictEqual(link.target.package_name, 'cz.reallyfast');
    assert.deepStrictEqual(link.target.sha256_cert_fingerprints.map(function (c) { return c.slice(0, 5); }), ['16:63', 'AB:AB']);

    await checkAccount('http://127.0.0.1:' + port);
  } finally {
    if (child.exitCode === null) child.kill();
    await closed;
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  console.log('OK: trasy serveru v poradku.');
}

checkBackup().then(checkServer).catch(function (err) {
  console.error(err);
  process.exitCode = 1;
});

'use strict';

// Kontrola ctecky kodu a prednastavenych vzhledu: npm test

const assert = require('assert');
const zlib = require('zlib');
const { decodeStyle, extractToken } = require('../lib/sharecode');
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
assert.strictEqual(extractToken('Muj design: FAZT1-xyz_1 zkus ho'), 'FAZT1-xyz_1');
assert.strictEqual(extractToken('Muj design: NICE1-xyz_1 zkus ho'), 'NICE1-xyz_1');
assert.strictEqual(extractToken('TOMO1-xyz_1'), 'TOMO1-xyz_1');
assert.strictEqual(decodeStyle('NICE1-' + seeds[0].code.slice(6)).layout, 'qwertz');
assert.strictEqual(decodeStyle('NICE1-abc'), null);
console.log('OK: ' + seeds.length + ' vzhledu, ctecka kodu v poradku.');

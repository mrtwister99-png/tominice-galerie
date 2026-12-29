'use strict';

/*
 * Vykresleni klavesnice Tomovnice z dekodovaneho vzhledu (canvas).
 * Predlohy v aplikaci: Settings.kt (Theme), KeyboardDrawKey.kt, KeyboardHints.kt, layout.rs.
 * Rozmery se pocitaji v dp na sirce telefonu 393 dp a teprve pak se zvetsi na platno.
 */

(function () {
  const TK = window.TK = {};
  const W = 393;
  // Stejne odstiny jako Theme.RAINBOW_COLORS v aplikaci.
  const RAINBOW = ['#FF3B30', '#FF9500', '#FFCC00', '#FFF700', '#D1FF03', '#00FF77', '#34C759', '#74B8A0',
    '#00FFF2', '#32ADE6', '#007AFF', '#AF52DE', '#E0C3C3', '#FCFCFC', '#787878', '#2B2B2B'];
  // Druha barva "duha" mimo prechod: aplikace bere zastupnou zelenou.
  const RAINBOW_GREEN = '#34C759';
  // Prvni barvy, ktere pri hodnote "rainbow" dostanou odstin podle vodorovne polohy klavesy (readRainbow).
  const RAINBOW_KEYS = ['accent_color', 'outline_color', 'digit_key_color', 'digit_text_color', 'digit_outline_color',
    'neon_color', 'tap_key_color', 'tap_text_color', 'outline_tap_color', 'trace_key_color', 'trace_outline_color',
    'trace_text_color', 'outline_passed_color', 'passed_text_color', 'hint_color', 'tap_hint_color', 'trace_hint_color',
    'passed_hint_color', 'char_outline_color', 'digit_char_outline_color', 'popup_color'];
  const SYSTEM_FONT = 'Roboto, "Segoe UI", system-ui, sans-serif';

  const DEFAULTS = {
    theme: 'custom', accent_color: '#1C70FF', custom_background: '#111113', custom_key: '', custom_text: '#F4F4F5',
    key_height_dp: 53, bar_height_dp: 44, key_width_dp: 38, key_radius_dp: 10, key_text_percent: 123, key_gap_dp: 5,
    row_gap_dp: 10, key_font: 'system', trail_width_dp: 5, trail_length_percent: 100,
    tap_time_percent: 100, trace_time_percent: 100, done_time_percent: 100, key_label_x: 0.5,
    key_label_y: 0.5, key_hint_x: 1, key_hint_y: 0, hint_percent: 120, hint_color: '', label_weight: 600,
    digit_weight: 500, key_hints: true, key_shadow: false, swipe_trail: true, glow_color: '#4D8FFF',
    glow_color2: '', glow_style: 'neon', trail_style: 'line', trail_color: '', trail_color2: '', trail_extra: 'none',
    trail_lift: false, number_divider: true, show_number_row: true, language: 'cs+en', layout: 'qwertz',
    macro_key: 'right', label_locks: {}, hint_locks: {}, row_offsets: [], row_locks: []
  };

  /* ----------------------------------------------------------------- barvy */

  function rgb(hex) {
    const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex || '');
    if (!m) return null;
    // Android zapisuje pruhlednost na zacatek (#AARRGGBB).
    const body = m[2] ? hex.slice(3) : m[1];
    const n = parseInt(body, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function css(c, a) {
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (a === undefined ? 1 : a) + ')';
  }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function lum(c) { return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
  function col(value, fallback) { return rgb(value === 'rainbow' ? RAINBOW[0] : value) || fallback || null; }
  // Barva duhy v miste f (0..1): prechod mezi sousednimi odstiny.
  function rainbow(f) {
    const x = Math.min(1, Math.max(0, f)) * (RAINBOW.length - 1);
    const i = Math.min(RAINBOW.length - 2, Math.floor(x));
    return mix(rgb(RAINBOW[i]), rgb(RAINBOW[i + 1]), x - i);
  }
  function hex(c) {
    return '#' + c.map(function (v) { return Math.round(v).toString(16).padStart(2, '0'); }).join('');
  }
  // Druha barva casti klavesy (key, text, outline) ve stavu rest / tap / swipe / done: 'grad', 'next' nebo 'rand'.
  // Prazdna volba casti = spolecna volba stavu (Settings.color2Mode).
  function mode2(s, state, part) { return s['color2_' + state + '_' + part] || s['color2_' + state] || 'grad'; }
  // Ma `i`-ta klavesa druhou barvu? Nahodna volba je dana poradim a casti, takze se mezi snimky nemeni.
  function isSecond(s, state, part, i) {
    const mode = mode2(s, state, part);
    if (mode === 'next') return i % 2 === 1;
    if (mode !== 'rand') return false;
    let h = Math.imul((i + 1) ^ (state.charCodeAt(0) * 131 + part.charCodeAt(0) * 7919), 0x9E3779B1);
    h = Math.imul(h ^ (h >>> 15), 0x85EBCA6B);
    return ((h ^ (h >>> 13)) & 64) !== 0;
  }
  function second(value) { return value === 'rainbow' ? rgb(RAINBOW_GREEN) : rgb(value); }
  function contrast(a, b) {
    function rel(c) {
      const l = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
      return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
    }
    const x = rel(a), y = rel(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  const WHITE = [255, 255, 255], BLACK = [0, 0, 0], INK = [17, 17, 19];

  function theme(s) {
    let bg = rgb(s.custom_background) || INK, text = col(s.custom_text, [244, 244, 245]), key = null, special = null;
    if (s.theme === 'light') { bg = rgb('#E6E8EC'); key = WHITE; text = rgb('#15151A'); special = rgb('#CBCFD8'); }
    else if (s.theme === 'oled_black') { bg = BLACK; key = rgb('#17171A'); text = rgb('#F5F5F7'); special = rgb('#0D0D0F'); }
    else if (s.theme === 'dark') { bg = rgb('#101012'); key = rgb('#2A2A30'); text = rgb('#F5F5F7'); special = rgb('#1C1C21'); }
    else key = col(s.custom_key, mix(bg, text, 0.11));
    const accent = col(s.accent_color, [0, 128, 255]);
    const light = lum(bg) > 0.5;
    const barText = contrast(INK, bg) > contrast([245, 245, 247], bg) ? INK : [245, 245, 247];
    return {
      bg: bg, key: key, text: text, accent: accent, light: light,
      keySpecial: special || mix(key, bg, 0.55),
      keyShadow: mix(bg, BLACK, light ? 0.16 : 0.55),
      textDim: mix(text, bg, 0.45),
      hint: mix(text, key, 0.62),
      divider: mix(bg, text, 0.12),
      onAccent: lum(accent) > 0.55 ? INK : WHITE,
      barText: barText,
      barAccent: contrast(accent, bg) >= 3 ? accent : barText
    };
  }

  function normalize(raw) {
    const s = Object.assign({}, DEFAULTS, raw || {});
    function range(key, lo, hi) {
      const v = Number(s[key]);
      s[key] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : DEFAULTS[key];
    }
    range('key_height_dp', 40, 72); range('bar_height_dp', 36, 64); range('key_radius_dp', 2, 22);
    range('key_gap_dp', 0, 10); range('row_gap_dp', 0, 16); range('key_text_percent', 70, 200);
    range('hint_percent', 60, 180); range('trail_width_dp', 1, 12); range('trail_length_percent', 30, 200);
    range('tap_time_percent', 50, 400); range('trace_time_percent', 50, 400); range('done_time_percent', 50, 400);
    range('label_weight', 100, 900); range('digit_weight', 100, 900); range('key_width_dp', 0, 48);
    return s;
  }

  /* ----------------------------------------------------------------- pisma */

  const OXANIUM = { 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold' };
  const SINGLE = { 'Chango.ttf': 'Chango', 'youregone.ttf': 'youregone', 'vectroid.ttf': 'vectroid', 'Gameplay.ttf': 'Gameplay', 'Black Ops One.ttf': 'BlackOpsOne', 'Bungee.ttf': 'Bungee',
    'Pixel12x10.ttf': 'Pixel12x10', 'Pixel12x10 Mono.ttf': 'Pixel12x10Mono' };
  const CIKUTRA = { 200: 'UltraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'UltraBold', 900: 'Black' };
  // Znaky, ktere v pismu chybi (hacky, carky), se v aplikaci kresli Oxaniem (KeyFonts.withFallback).
  const FALLBACK = 'Oxanium-Regular';
  const fontCache = new Map();

  function fontFile(name, weight) {
    if (name === 'Oxanium') {
      const w = Math.min(800, Math.max(200, Math.round(weight / 100) * 100));
      return 'Oxanium-' + OXANIUM[w];
    }
    if (name === 'GLF Cikutra') return 'GLFCikutra-' + CIKUTRA[Math.min(900, Math.max(200, Math.round(weight / 100) * 100))];
    return SINGLE[name] || null;
  }

  function fontCss(s, weight, px) {
    const file = fontFile(s.key_font, weight);
    if (!file) return weight + ' ' + px + 'px ' + SYSTEM_FONT;
    return px + 'px "TK-' + file + '", "TK-' + FALLBACK + '", ' + SYSTEM_FONT;
  }

  function loadFont(file) {
    if (!file || !window.FontFace) return Promise.resolve();
    if (!fontCache.has(file)) {
      const face = new FontFace('TK-' + file, 'url(/fonts/' + file + (file.indexOf('GLFCikutra') === 0 ? '.otf)' : '.ttf)'));
      document.fonts.add(face);
      fontCache.set(file, face.load().catch(function () {}));
    }
    return fontCache.get(file);
  }

  TK.fontName = function (s) {
    if (!s.key_font || s.key_font === 'system') return 'Systémové';
    return s.key_font.replace(/\.ttf$/i, '');
  };
  TK.fontAvailable = function (s) { return s.key_font === 'system' || !!fontFile(s.key_font, 400); };

  /* -------------------------------------------------------------- rozlozeni */

  function clampRows(requested, rows, locked, squeeze) {
    const o = [];
    for (let j = 0; j < rows; j++) {
      const v = Number(requested[j]);
      o.push(Number.isFinite(v) ? Math.min(1, Math.max(-1, v)) : 0);
    }
    let anyLock = false;
    for (let j = 0; j < rows; j++) if (locked[j]) anyLock = true;
    if (anyLock) {
      const low = function (j) { return -0.3 - squeeze * (rows - 1 - j); };
      const high = o.map(function (_, j) { return 0.2 + squeeze * j; });
      for (let j = 0; j < rows; j++) {
        if (j > 0) high[j] = Math.min(high[j], high[j - 1] + squeeze);
        if (locked[j]) { o[j] = Math.max(Math.min(o[j], high[j]), low(j)); high[j] = o[j]; }
      }
      let floor = -0.3;
      for (let j = rows - 1; j >= 0; j--) {
        if (locked[j]) floor = o[j];
        else o[j] = Math.max(Math.min(o[j], high[j]), floor);
        floor -= squeeze;
      }
    }
    o[rows - 1] = Math.max(o[rows - 1], -0.3);
    for (let j = rows - 2; j >= 0; j--) o[j] = Math.max(o[j], o[j + 1] - squeeze);
    o[0] = Math.min(o[0], 0.2);
    for (let j = 1; j < rows; j++) o[j] = Math.min(o[j], o[j - 1] + squeeze);
    return o;
  }

  const ALTS = { a: 'á', c: 'č', d: 'ď', e: 'é', i: 'í', l: 'ľ', n: 'ň', o: 'ó', r: 'ř', s: 'š', t: 'ť', u: 'ú', y: 'ý', z: 'ž', ',': '-', '.': '?' };

  function layout(s) {
    const unit = W / 10;
    const rowH = s.key_height_dp + s.row_gap_dp - 8;
    const bar = s.bar_height_dp;
    const qwerty = s.layout === 'qwerty';
    const rows = [];
    function chars(text) { return text.split('').map(function (c) { return { c: c, u: 1 }; }); }
    if (s.show_number_row) rows.push(chars('1234567890'));
    rows.push(chars(qwerty ? 'qwertyuiop' : 'qwertzuiop'));
    rows.push(chars('asdfghjkl'));
    rows.push([{ kind: 'shift', u: 1.5 }].concat(chars(qwerty ? 'zxcvbnm' : 'yxcvbnm'), [{ kind: 'back', u: 1.5 }]));
    const bottom = [{ kind: 'mode', u: 1.4 }, { c: ',', u: 1 }];
    if (s.macro_key === 'left') bottom.push({ kind: 'macro', u: 1 });
    bottom.push({ kind: 'space', u: s.macro_key === 'hidden' ? 5.2 : 4.2 });
    if (s.macro_key !== 'left' && s.macro_key !== 'hidden') bottom.push({ kind: 'macro', u: 1 });
    bottom.push({ c: '.', u: 1 }, { kind: 'enter', u: 1.4 });
    rows.push(bottom);

    const squeeze = Math.min(Math.max(s.row_gap_dp, 0) / Math.max(rowH, 1), 0.1);
    const shift = clampRows(s.row_offsets || [], rows.length, s.row_locks || [], squeeze);
    const keys = [];
    const rowTops = [];
    rows.forEach(function (row, r) {
      const total = row.reduce(function (sum, k) { return sum + k.u; }, 0);
      let x = (10 - total) * 0.5 * unit;
      const y = bar + r * rowH + shift[rows.length - 1 - r] * rowH;
      rowTops.push(y);
      row.forEach(function (k, i) {
        const w = k.u * unit;
        const vw = s.key_width_dp > 0 ? Math.min(s.key_width_dp, unit) * k.u : w;
        const code = k.c ? k.c.codePointAt(0) : 0;
        keys.push({
          kind: k.kind || 'char', c: k.c || '', x: x, y: y, w: w, h: rowH, vx: x + (w - vw) / 2, vw: vw,
          digit: !!(s.show_number_row && r === 0), odd: i % 2 === 1, code: code,
          hint: k.c ? (ALTS[k.c] || (!s.show_number_row && r === 0 ? String((i + 1) % 10) : '')) : ''
        });
        x += w;
      });
    });
    return {
      keys: keys, rowH: rowH, unit: unit, bar: bar, height: bar + rows.length * rowH + 6, rowTops: rowTops,
      padX: s.key_gap_dp / 2, padY: Math.min(s.row_gap_dp / 2, rowH * 0.3)
    };
  }

  TK.model = function (raw) {
    const s = normalize(raw);
    const rb = RAINBOW_KEYS.concat(s.theme === 'custom' ? ['custom_key', 'custom_text'] : [])
      .filter(function (key) { return s[key] === 'rainbow'; });
    return { s: s, th: theme(s), L: layout(s), rb: rb };
  };

  // Model pro klavesu se stredem cx: "duha" se nahradi odstinem podle polohy.
  function local(m, cx) {
    if (!m.rb || !m.rb.length) return m;
    const c = hex(rainbow(cx / (m.W || W)));
    const s = Object.assign({}, m.s);
    m.rb.forEach(function (key) { s[key] = c; });
    return { s: s, th: theme(s), L: m.L, W: m.W, word: m.word };
  }

  TK.load = function (m) {
    return Promise.all([loadFont(fontFile(m.s.key_font, m.s.label_weight)), loadFont(fontFile(m.s.key_font, m.s.digit_weight)),
      loadFont(fontFile(m.s.key_font, 400) && FALLBACK)]);
  };

  /* ------------------------------------------------------------- kresleni */

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Prechod pres obdelnik se stredem (cx, cy): `dir` urcuje, na ktere strane je prvni barva.
  function grad(ctx, cx, cy, hw, hh, dir, first, second) {
    const d = { top: [0, -hh, 0, hh], bottom: [0, hh, 0, -hh], left: [-hw, 0, hw, 0], right: [hw, 0, -hw, 0] }[dir] || [0, -hh, 0, hh];
    const g = ctx.createLinearGradient(cx + d[0], cy + d[1], cx + d[2], cy + d[3]);
    if (second === 'rainbow') {
      g.addColorStop(0, css(first));
      RAINBOW.forEach(function (c, i) { g.addColorStop((i + 1) / RAINBOW.length, c); });
    } else {
      g.addColorStop(0, css(first));
      g.addColorStop(1, css(col(second, first)));
    }
    return g;
  }

  function drawIcon(ctx, kind, cx, cy, size, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    const z = size;
    if (kind === 'shift') {
      ctx.moveTo(0, -z); ctx.lineTo(z, 0); ctx.lineTo(z * 0.45, 0); ctx.lineTo(z * 0.45, z * 0.8);
      ctx.lineTo(-z * 0.45, z * 0.8); ctx.lineTo(-z * 0.45, 0); ctx.lineTo(-z, 0); ctx.closePath(); ctx.stroke();
    } else if (kind === 'back') {
      ctx.moveTo(-z * 1.2, 0); ctx.lineTo(-z * 0.5, -z * 0.7); ctx.lineTo(z, -z * 0.7); ctx.lineTo(z, z * 0.7);
      ctx.lineTo(-z * 0.5, z * 0.7); ctx.closePath();
      ctx.moveTo(-z * 0.1, -z * 0.3); ctx.lineTo(z * 0.5, z * 0.3);
      ctx.moveTo(z * 0.5, -z * 0.3); ctx.lineTo(-z * 0.1, z * 0.3); ctx.stroke();
    } else if (kind === 'enter') {
      ctx.moveTo(z, -z * 0.6); ctx.lineTo(z, z * 0.2); ctx.lineTo(-z, z * 0.2);
      ctx.moveTo(-z * 0.45, -z * 0.35); ctx.lineTo(-z, z * 0.2); ctx.lineTo(-z * 0.45, z * 0.75); ctx.stroke();
    } else {
      ctx.moveTo(z * 0.2, -z); ctx.lineTo(-z * 0.55, z * 0.15); ctx.lineTo(0, z * 0.15);
      ctx.lineTo(-z * 0.2, z); ctx.lineTo(z * 0.55, -z * 0.15); ctx.lineTo(0, -z * 0.15); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function baseline(ctx, y) {
    const t = ctx.measureText('Hg');
    const a = t.fontBoundingBoxAscent, d = t.fontBoundingBoxDescent;
    return a === undefined ? y + parseFloat(/([\d.]+)px/.exec(ctx.font)[1]) * 0.34 : y + (a - d) / 2;
  }

  function lockOf(locks, code, fx, fy) {
    const v = locks && locks[String(code)];
    return v ? v : [fx, fy];
  }

  // Jedna klavesa; `e` jsou docasne efekty: trace/done/press (0..1), rot, lift.
  // Pseudonahodne cislo 0..1; stejne vstupy = stejna hodnota.
  function rnd(a, b) {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }

  // Vybarveni po tahu (FillFx): barva se rozleje z jedne strany, na cele je jemny lesk.
  function sideFill(ctx, x, y, w, h, f, c1, c2) {
    const side = f.side;
    // 0 zleva, 1 zprava, 2 zdola, 3 shora.
    const g = ctx.createLinearGradient(side === 1 ? x + w : x, side === 2 ? y + h : y,
      side === 0 ? x + w : x, side === 3 ? y + h : y);
    const front = f.p * 1.12;
    const stop = function (at) { return Math.min(1, Math.max(0, at)); };
    const color = mix(c1, c2, 0.5);
    g.addColorStop(0, css(color, f.a));
    g.addColorStop(stop(front - 0.12), css(mix(color, WHITE, 0.5 * (1 - f.p)), f.a));
    g.addColorStop(stop(front), css(color, front >= 1.12 ? f.a : 0));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  // Pixelious (PixelFx): ctverecky se rodi v nahodnem poradi s presahem a na konci se jeden po druhem zmensi.
  function pixelFill(ctx, x, y, w, h, f, c1, c2) {
    const cell = w / f.cols;
    for (let row = 0; row * cell < h; row++) {
      for (let c = 0; c < f.cols; c++) {
        const id = f.key * 97 + row * f.cols + c;
        const born = Math.min(1, Math.max(0, (f.p - rnd(id, 1) * 0.78) / 0.22));
        const back = born - 1;
        let size = born <= 0 ? 0 : 1 + 2.7 * back * back * back + 1.7 * back * back;
        size *= Math.min(1, Math.max(0, (f.a - rnd(id, 2) * 0.7) / 0.3));
        if (size <= 0) continue;
        let color = c2 && (c % 2 === 0) !== (rnd(Math.floor(c / 2) + row * 31, 3) < 0.5) ? c2 : c1;
        const tone = rnd(id, 4) - 0.5 + 0.12 * Math.sin(f.t * 18 + rnd(id, 5) * 6.28);
        color = tone < 0 ? mix(color, [0, 0, 0], -tone * 0.5) : mix(color, WHITE, tone * 0.5);
        color = mix(color, WHITE, (1 - born) * 0.85);
        const side = cell * size;
        ctx.fillStyle = css(color, 0.4 + 0.6 * f.a);
        ctx.fillRect(x + c * cell + (cell - side) / 2, y + row * cell + (cell - side) / 2, side + 0.4, side + 0.4);
      }
    }
  }

  // Barvy po klepnuti (PaintFx): vlna barvy od nahodneho mista na okraji.
  function paintFill(ctx, x, y, w, h, f) {
    const angle = f.seed * Math.PI * 2;
    const ox = x + w / 2 + Math.cos(angle) * w * 0.45, oy = y + h / 2 + Math.sin(angle) * h * 0.45;
    const reach = Math.hypot(w, h) * 1.05;
    const e = f.flood * f.flood * (3 - 2 * f.flood);
    const front = Math.max(0.01, e * reach * 1.15);
    const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, front);
    g.addColorStop(0, css(f.c1, f.a));
    g.addColorStop(0.85, css(mix(mix(f.c1, f.c2, 0.45), WHITE, 0.5 * (1 - f.flood)), f.a));
    g.addColorStop(1, css(f.c2, f.flood >= 1 ? f.a : 0));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  // Tvary efektu po klepnuti (TapShape.kt): 72 bodu kolem nuly, velikost priblizne 1.
  const SHAPES = (function () {
    const out = [], turn = Math.PI * 2;
    function polygon(a, sides) {
      const part = turn / sides;
      const x = (((a + Math.PI / 2) % part) + part) % part;
      return Math.cos(part / 2) / Math.cos(x - part / 2);
    }
    // Kapka a srdicko jsou krivky: t = 0 je nahore uprostred (spicka, zarez).
    function curve(kind, t) {
      const s = Math.sin(t), half = Math.abs(Math.sin(t / 2));
      if (kind === 6) return [1.15 * s * half * Math.sqrt(half), -1.15 * Math.cos(t)];
      return [1.12 * s * s * s, (-13 * Math.cos(t) + 5 * Math.cos(2 * t) + 2 * Math.cos(3 * t) + Math.cos(4 * t) - 2.5) / 14.5 * 1.08];
    }
    for (let kind = 0; kind < 8; kind++) {
      const list = [];
      for (let i = 0; i < 72; i++) {
        const a = turn * i / 72, c = Math.cos(a), s = Math.sin(a);
        if (kind >= 6) { list.push(curve(kind, a + Math.PI / 2)); continue; }
        const r = kind === 0 ? 1.25 * polygon(a, 3) : kind === 1 ? 1 : kind === 2 ? 0.92 / Math.max(Math.abs(c), Math.abs(s)) :
          kind === 3 ? 1.1 * polygon(a, 6) : kind === 5 ? 1 / (Math.abs(c) / 0.88 + Math.abs(s) / 1.2) : Math.min(1.2 / Math.max(Math.abs(c), 0.001), 0.69 / Math.max(Math.abs(s), 0.001));
        list.push([r * c, r * s + (kind === 0 ? 0.2 : 0)]);
      }
      out.push(list);
    }
    // Hvezda (8): deset vrcholu na nejblizsich bodech, mezi nimi rovne hrany. Jen pro uspesne slovo All Stars.
    const star = [], corner = function (n) { return Math.floor((n * 72 + 5) / 10); };
    for (let i = 0; i < 72; i++) {
      const at = (i + 18) % 72;
      let n = 0;
      while (n < 9 && corner(n + 1) <= at) n++;
      const f = (at - corner(n)) / (corner(n + 1) - corner(n)), a = Math.PI * n / 5, b = Math.PI * (n + 1) / 5;
      const ra = (n % 2 ? 0.64 : 1.25) * (1 - f), rb = (n % 2 ? 1.25 : 0.64) * f;
      star.push([ra * Math.sin(a) + rb * Math.sin(b), -ra * Math.cos(a) - rb * Math.cos(b)]);
    }
    out.push(star);
    return out;
  })();

  // Klavesa x, y, w, h promenena do tvaru; shape = { kind: 0..8, a: 0..1, wide: mezernik }.
  function shapePath(ctx, x, y, w, h, radius, shape) {
    const hw = w / 2, hh = h / 2, cx = x + hw, cy = y + hh;
    if (hw <= 0 || hh <= 0) return;
    const r = Math.max(0, Math.min(radius, hw, hh));
    const ry = Math.min(hh * 0.95, shape.wide ? hh : hw * 1.12), rx = shape.wide ? hw * 0.8 : ry;
    const to = SHAPES[shape.kind], square = SHAPES[2];
    ctx.beginPath();
    for (let i = 0; i < 72; i++) {
      let px = square[i][0] / 0.92 * hw, py = square[i][1] / 0.92 * hh;
      if (r > 0 && Math.abs(px) > hw - r && Math.abs(py) > hh - r) {
        const dx = Math.abs(px) - hw + r, dy = Math.abs(py) - hh + r, d = Math.max(Math.hypot(dx, dy), 0.0001);
        px = (px < 0 ? -1 : 1) * (hw - r + dx / d * r);
        py = (py < 0 ? -1 : 1) * (hh - r + dy / d * r);
      }
      px += (to[i][0] * rx - px) * shape.a;
      py += (to[i][1] * ry - py) * shape.a;
      if (i) ctx.lineTo(cx + px, cy + py);
      else ctx.moveTo(cx + px, cy + py);
    }
    ctx.closePath();
  }

  // `overlay` kresli pres plochu klavesy, ale pod znak (cara "Kresleni"). Se seznamem `late` se znak jen odlozi:
  // nakresli se az po vsech klavesach (nad kourem).
  function drawKey(ctx, base_, k, e, overlay, late) {
    const m = local(base_, k.vx + k.vw / 2);
    const s = m.s, th = m.th, L = m.L;
    const cx = k.vx + k.vw / 2;
    const cy = k.y + k.h / 2;
    const scale = e.scale !== undefined ? e.scale : 1 - 0.06 * (e.press || 0);
    const hw = Math.max(0.01, (k.vw / 2 - L.padX) * scale);
    const hh = Math.max(0.01, (k.h / 2 - L.padY) * scale);
    const r = s.key_radius_dp;
    const isChar = k.kind === 'char';
    // Efekt Tvary: misto zaobleneho obdelniku se kresli promenena klavesa.
    const plate = e.shape ? function (c, x, y, w, h, radius) { shapePath(c, x, y, w, h, radius, e.shape); } : roundRect;
    const special = !isChar && k.kind !== 'space';
    const digitOwn = k.digit && (s.digit_key_color || s.digit_key_color2);
    const restKeyNext = mode2(s, 'rest', 'key') !== 'grad', restTextNext = mode2(s, 'rest', 'text') !== 'grad', restOutNext = mode2(s, 'rest', 'outline') !== 'grad';
    function restSecond(part) { return mode2(s, 'rest', part) === 'rand' ? isSecond(s, 'rest', part, k.code || Math.round(k.vx)) : k.odd; }
    const filled = !!(s.custom_key || s.theme !== 'custom' || digitOwn ||
      (s.key_color2 && (isChar || k.kind === 'space')) || k.kind === 'enter');
    const lift = -(e.shift || 0) * k.h;
    // Rozrezana klavesa: nez se narodi nova, nekresli se nic.
    if (e.scale === 0) return;
    const area = { x: cx - hw, y: cy - hh, w: hw * 2, h: hh * 2, r: Math.max(0, Math.min(r, hw, hh)), filled: filled };

    if (lift !== 0) {
      plate(ctx, cx - hw, cy - hh, hw * 2, hh * 2, r);
      ctx.fillStyle = css(th.keyShadow, 0.6);
      ctx.fill();
    }
    function move() {
      ctx.save();
      ctx.translate(0, lift);
      if (e.sx !== undefined) { ctx.translate(cx, cy); ctx.scale(e.sx, e.sy); ctx.translate(-cx, -cy); }
    }
    move();

    if (filled) {
      let base = k.kind === 'enter' ? th.accent : digitOwn ? col(s.digit_key_color, th.key) :
        (isChar || k.kind === 'space') ? th.key : th.keySpecial;
      let second = '';
      if (k.kind !== 'enter') {
        if (digitOwn) second = s.digit_key_color2;
        else if (!special) second = s.key_color2;
      }
      const alternate = restKeyNext;
      if (second && alternate && restSecond('key') && second !== 'rainbow') base = col(second, base);
      if (s.key_shadow) {
        plate(ctx, cx - hw, cy - hh + 1.5, hw * 2, hh * 2, r);
        ctx.fillStyle = css(th.keyShadow);
        ctx.fill();
      }
      plate(ctx, cx - hw, cy - hh, hw * 2, hh * 2, r);
      ctx.fillStyle = second && !alternate ?
        grad(ctx, cx, cy, hw, hh, digitOwn ? s.digit_key_grad_dir : s.key_grad_dir, base, second) : css(base);
      ctx.fill();
    }

    // Projeta klavesa a zvyrazneni po tahu.
    const doneColor = e.doneColor || col(s.glow_color, th.accent);
    const trace = e.trace || 0;
    // Kolik je klavesa prave v animaci uspesneho slova.
    const success = Math.min(1, Math.max(e.done || 0, e.fill ? e.fill.p * e.fill.a : 0, e.pixels ? e.pixels.p * e.pixels.a : 0));
    const doneGrad = mode2(s, 'done', 'key') === 'grad';
    const glow2 = s.glow_color === 'rainbow' || !s.glow_color2 ? null :
      s.glow_color2 === 'rainbow' ? rainbow(cx / (m.W || W)) : col(s.glow_color2, null);
    // Dve barvy stavu: bez prechodu se stridaji po klavesach (passAlt / succPick).
    const swipeGrad = mode2(s, 'swipe', 'key') === 'grad';
    function pick(first, other, odd) { return odd && other ? second(other) : first; }
    const drawing = s.trail_extra === 'draw' || s.trail_extra === 'smoke' || s.trail_extra === 'lines';
    if (trace > 0 && !drawing) {
      const own = col(s.trace_key_color, s.trace_key_color2 ? mix(th.key, th.accent, 0.55) : null);
      const other = own && swipeGrad ? s.trace_key_color2 : '';
      const solid = own ? pick(own, s.trace_key_color2, isSecond(s, 'swipe', 'key', e.passSeq || 0)) : th.accent;
      plate(ctx, cx - hw, cy - hh, hw * 2, hh * 2, r);
      ctx.save();
      ctx.globalAlpha = (own ? 1 : 0.55) * trace;
      ctx.fillStyle = other ? grad(ctx, cx, cy, hw, hh, s.trace_key_grad_dir, own, other) : css(solid);
      ctx.fill();
      ctx.restore();
    }
    if (e.done > 0) {
      plate(ctx, cx - hw, cy - hh, hw * 2, hh * 2, r);
      ctx.save();
      ctx.globalAlpha = (e.doneFill === undefined ? 0.5 : e.doneFill) * e.done;
      ctx.fillStyle = doneGrad && glow2 ? grad(ctx, cx, cy, hw, hh, s.done_key_grad_dir, doneColor, hex(glow2)) : css(doneColor);
      ctx.fill();
      ctx.restore();
    }
    if (e.fill || e.pixels || e.paint) {
      ctx.save();
      plate(ctx, cx - hw, cy - hh, hw * 2, hh * 2, r);
      ctx.clip();
      if (e.fill) sideFill(ctx, cx - hw, cy - hh, hw * 2, hh * 2, e.fill, doneColor, doneGrad && glow2 ? glow2 : doneColor);
      if (e.pixels) pixelFill(ctx, cx - hw, cy - hh, hw * 2, hh * 2, e.pixels, doneColor, glow2);
      if (e.paint) paintFill(ctx, cx - hw, cy - hh, hw * 2, hh * 2, e.paint);
      ctx.restore();
    }

    if (e.under) e.under(ctx, area);

    // Obrys.
    let oc = null, oc2 = '';
    if (special) {
      if (s.special_outline) oc = th.accent;
    } else if (k.digit && s.digit_outline_color) {
      oc = col(s.digit_outline_color);
      oc2 = s.digit_outline_color2;
    } else {
      oc = col(s.outline_color, s.outline_color2 ? mix(th.bg, th.text, 0.2) : null);
      oc2 = s.outline_color2;
    }
    if (restOutNext && oc && oc2 && restSecond('outline')) oc = second(k.digit && s.digit_outline_color2 ? s.digit_outline_color2 : oc2) || oc;
    if (restOutNext) oc2 = '';
    // Stavy obrysu v poradi aplikace: stopa, klepnuti, uspesne slovo. Kresli se pres zaklad podle sily, aby se jeho
    // prechod pri doznivani vracel plynule, ne skokem.
    const outs = [];
    const soft = mix(th.bg, th.text, 0.2);
    function state(first, other, amount, name, i, dir) {
      const grads = mode2(s, name, 'outline') === 'grad', odd = isSecond(s, name, 'outline', i);
      const one = col(first, other ? soft : null);
      if (special || amount <= 0 || !one) return;
      outs.push({ c: pick(one, grads ? '' : other, odd), other: grads ? other : '', dir: dir, a: Math.min(1, amount) });
    }
    state(s.trace_outline_color, s.trace_outline_color2, trace, 'swipe', e.passSeq || 0, s.trace_outline_grad_dir);
    state(s.outline_tap_color, s.outline_tap_color2, e.tap || 0, 'tap', e.seq || 0, s.tap_outline_grad_dir);
    state(s.outline_passed_color, s.outline_passed_color2, success, 'done', e.odd || 0, s.done_outline_grad_dir);
    if (oc || outs.length) {
      const w = Math.min(6, Math.max(1, Number(s.outline_width_dp) || 2));
      plate(ctx, cx - hw + w / 2, cy - hh + w / 2, hw * 2 - w, hh * 2 - w, r - w / 2);
      ctx.lineWidth = w;
      const rest = oc ? [{ c: oc, other: oc2, dir: s.outline_grad_dir, a: 1 }] : [];
      rest.concat(outs).forEach(function (one) {
        ctx.save();
        ctx.globalAlpha *= one.a;
        ctx.strokeStyle = one.other ? grad(ctx, cx, cy, hw, hh, one.dir, one.c, one.other) : css(one.c);
        ctx.stroke();
        ctx.restore();
      });
      // Obrys znaku bez vlastni barvy bere tuhle.
      oc = outs.reduce(function (sum, one) { return mix(sum, one.c, one.a); }, oc || th.accent);
    }

    let fg = k.digit && s.digit_text_color ? col(s.digit_text_color, th.text) : th.text;
    if (k.kind === 'enter') fg = th.onAccent;
    if (restTextNext && isChar && restSecond('text')) {
      const other = k.digit ? s.digit_text_color2 : s.text_color2;
      if (other && other !== 'rainbow') fg = col(other, fg);
    }
    // Druha barva znaku jako prechod (zaklad, stopa, klepnuti, uspesne slovo).
    let textGrad = '', textDir = k.digit ? s.digit_text_grad_dir : s.text_grad_dir;
    if (!restTextNext) textGrad = k.digit ? s.digit_text_color2 : s.text_color2;
    // Barvy stavu jdou pres zaklad podle sily; `fg` je jejich jednobarevny soucet.
    const texts = [{ c: fg, other: '', dir: 'top', a: 1 }];
    function tint(color, amount, other, dir) {
      if (!color || amount <= 0) return;
      amount = Math.min(1, amount);
      fg = mix(fg, color, amount);
      texts.push({ c: color, other: other || '', dir: dir, a: amount });
    }
    function textState(first, other, amount, name, i, dir) {
      const grads = mode2(s, name, 'text') === 'grad', odd = isSecond(s, name, 'text', i);
      const one = col(first, other ? th.text : null);
      if (one) tint(pick(one, grads ? '' : other, odd), amount, grads ? other : '', dir);
    }
    if (trace > 0) {
      if (!drawing) tint(th.onAccent, 0.55 * trace);
      textState(s.trace_text_color, s.trace_text_color2, trace, 'swipe', e.passSeq || 0, s.trace_text_grad_dir);
    }
    if (success > 0) {
      tint(lum(doneColor) > 0.6 ? INK : WHITE, success);
      textState(s.passed_text_color, s.passed_text_color2, success, 'done', e.odd || 0, s.done_text_grad_dir);
    }
    if (e.textColor) tint(e.textColor, e.textA === undefined ? 1 : e.textA);
    if (e.tap > 0) textState(s.tap_text_color, s.tap_text_color2, e.tap, 'tap', e.seq || 0, s.tap_text_grad_dir);

    if (e.over) e.over(ctx, area);

    if (overlay) {
      ctx.save();
      plate(ctx, cx - hw, cy - hh, hw * 2, hh * 2, r);
      ctx.clip();
      overlay();
      ctx.restore();
    }

    if (late) {
      ctx.restore();
      late.push(function () { move(); face(); ctx.restore(); });
      return;
    }
    face();
    ctx.restore();

    function face() {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      if (isChar) {
        const size = 19 * s.key_text_percent / 100;
        const weight = k.digit ? s.digit_weight : s.label_weight;
        ctx.font = fontCss(s, weight, size);
        const at = lockOf(s.label_locks, k.code, s.key_label_x, s.key_label_y);
        const tx = cx + (at[0] - 0.5) * 2 * Math.max(0, hw - size * 0.3 - 2);
        const ty = cy + (at[1] - 0.5) * 2 * Math.max(0, hh - size * 0.36 - 2);
        ctx.save();
        if (e.labelAlpha !== undefined) ctx.globalAlpha *= e.labelAlpha;
        if (e.labelScale !== undefined) { ctx.translate(tx, ty); ctx.scale(e.labelScale, e.labelScale); ctx.translate(-tx, -ty); }
        if (e.turn) { ctx.translate(tx, ty); ctx.scale(Math.cos(e.turn) || 0.001, 1); ctx.translate(-tx, -ty); }
        if (e.rot) { ctx.translate(tx, ty); ctx.rotate(e.rot); ctx.translate(-tx, -ty); }
        const y = baseline(ctx, ty);
        // Obrys znaku: zaklad a barvy stavu (CharOutline.color), posledni vyhrava.
        const own = k.digit && s.digit_char_outline;
        let edge = own || s.char_outline ? col(own ? s.digit_char_outline_color || s.char_outline_color : s.char_outline_color, oc || th.accent) : null;
        [[k.digit && s.tap_digit_char_outline_color || s.tap_char_outline_color, e.tap || 0],
          [s.trace_char_outline_color, trace], [s.passed_char_outline_color, success]].forEach(function (state) {
          const color = col(state[0], null);
          if (color && state[1] > 0) edge = edge ? mix(edge, color, Math.min(1, state[1])) : color;
        });
        if (edge) {
          ctx.strokeStyle = css(edge);
          ctx.lineWidth = 2.5;
          ctx.lineJoin = 'round';
          ctx.strokeText(k.c, tx, y);
        }
        texts[0].other = textGrad;
        texts[0].dir = textDir;
        const layers = texts.some(function (one) { return one.other; }) ? texts : [{ c: fg, other: '', a: 1 }];
        layers.forEach(function (one) {
          ctx.save();
          ctx.globalAlpha *= one.a;
          ctx.fillStyle = one.other ? grad(ctx, tx, ty, size * 0.45, size * 0.4, one.dir, one.c, one.other) : css(one.c);
          ctx.fillText(k.c, tx, y);
          ctx.restore();
        });
        ctx.restore();
      } else if (k.kind === 'space') {
        ctx.font = Math.min(L.rowH * 0.24, 13) + 'px ' + SYSTEM_FONT;
        ctx.fillStyle = css(th.textDim);
        const label = s.language === 'cs' ? 'Čeština' : s.language === 'en' ? 'English' : 'Čeština · English';
        ctx.fillText(label, cx, baseline(ctx, cy));
      } else if (k.kind === 'mode') {
        ctx.font = '600 ' + Math.min(L.rowH * 0.27, L.unit * 0.36) + 'px ' + SYSTEM_FONT;
        ctx.fillStyle = css(fg);
        ctx.fillText(k.label || '?123', cx, baseline(ctx, cy));
      } else {
        drawIcon(ctx, k.kind, cx, cy, Math.min(k.vw, k.h) * 0.2, css(fg));
      }
    }
  }

  function drawHint(ctx, base_, k, e) {
    const m = local(base_, k.vx + k.vw / 2);
    const s = m.s, th = m.th, L = m.L;
    const cx = k.vx + k.vw / 2, cy = k.y + k.h / 2 - (e.shift || 0) * k.h;
    const hw = k.vw / 2 - L.padX, hh = k.h / 2 - L.padY;
    const at = lockOf(s.hint_locks, k.code, s.key_hint_x, s.key_hint_y);
    const fx = Math.min(1, Math.abs(2 * at[0] - 1)), fy = Math.min(1, Math.abs(2 * at[1] - 1));
    const d = Math.min(s.key_radius_dp, hw, hh) * 0.2929 * fx * fy;
    const pb = 19;
    const xL = cx - (hw - pb * 0.34 - d), xR = cx + (hw - pb * 0.34 - d);
    const yT = cy - hh + pb * 0.52 + d, yB = cy + hh - pb * 0.22 - d;
    const x = Math.min(k.vx + k.vw + L.padX, Math.max(k.vx - L.padX, xL + (xR - xL) * at[0]));
    const y = Math.min(k.y + k.h + L.padY, Math.max(k.y - L.padY, yT + (yB - yT) * at[1]));
    ctx.font = fontCss(s, s.label_weight, 8.7 * s.hint_percent / 100);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    let color = col(s.hint_color, th.hint);
    const success = Math.max(e.done || 0, e.fill ? e.fill.p * e.fill.a : 0, e.pixels ? e.pixels.p * e.pixels.a : 0);
    [[s.tap_hint_color, e.tap || 0], [s.trace_hint_color, e.trace || 0], [s.passed_hint_color, success]].forEach(function (state) {
      const own = col(state[0], null);
      if (own && state[1] > 0) color = mix(color, own, Math.min(1, state[1]));
    });
    ctx.fillStyle = css(color);
    ctx.fillText(k.hint, x, y);
  }

  const NONE = {};

  // `smoke` kresli mezi klavesy a znaky (stopa Kour).
  TK.draw = function (ctx, m, fx, overlay, smoke) {
    const late = smoke ? [] : null;
    const s = m.s, th = m.th, L = m.L, width = m.W || W;
    const second = s.background_color2 || (s.theme === 'custom' && s.custom_background === 'rainbow' ? 'rainbow' : '');
    ctx.fillStyle = second ? grad(ctx, width / 2, L.height / 2, width / 2, L.height / 2, s.bg_grad_dir, th.bg, second) : css(th.bg);
    ctx.fillRect(0, 0, width, L.height);
    if (s.show_number_row && s.number_divider) {
      ctx.fillStyle = css(th.divider);
      ctx.fillRect(6, (L.rowTops[0] + L.rowTops[1] + L.rowH) / 2, W - 12, 1);
    }
    L.keys.forEach(function (k, i) {
      const e = (fx && fx.get(i)) || NONE;
      if (!e.star) drawKey(ctx, m, k, e, overlay, late);
    });
    // Hvezdy presahuji sve klavesy, proto az po ostatnich.
    if (fx) L.keys.forEach(function (k, i) {
      const e = fx.get(i);
      if (e && e.star) drawKey(ctx, m, k, e, overlay, late);
    });
    if (smoke) {
      smoke();
      late.forEach(function (face) { face(); });
    }
    if (s.key_hints) {
      L.keys.forEach(function (k, i) {
        if (k.hint) drawHint(ctx, m, k, (fx && fx.get(i)) || NONE);
      });
    }
  };

  /** Navrhovy radek nad klavesami; `words` = [vlevo, uprostred, vpravo]. */
  TK.drawBar = function (ctx, m, words) {
    const th = m.th, bar = m.L.bar;
    const size = Math.min(bar * 0.42, 16);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    if (!words) {
      ctx.font = size + 'px ' + SYSTEM_FONT;
      ctx.fillStyle = css(th.textDim, 0.7);
      ctx.fillText('Tomovnice', W / 2, baseline(ctx, bar / 2));
      return;
    }
    words.forEach(function (word, i) {
      ctx.font = (i === 1 ? '600 ' : '') + size + 'px ' + SYSTEM_FONT;
      ctx.fillStyle = css(i === 1 ? th.barAccent : th.barText);
      ctx.fillText(word, W * (i * 2 + 1) / 6, baseline(ctx, bar / 2), W / 3 - 10);
    });
    ctx.fillStyle = css(th.textDim, 0.5);
    ctx.fillRect(W / 3, bar * 0.25, 1, bar * 0.5);
    ctx.fillRect(W * 2 / 3, bar * 0.25, 1, bar * 0.5);
  };

  TK.css = css;
  TK.shapePath = shapePath;
  /** Mala hvezdicka kolem (x, y) o velikosti `size`, natocena o `turn`. */
  TK.star = function (ctx, x, y, size, turn) {
    const c = Math.cos(turn) * size, s = Math.sin(turn) * size;
    ctx.beginPath();
    SHAPES[8].forEach(function (p) { ctx.lineTo(x + p[0] * c - p[1] * s, y + p[0] * s + p[1] * c); });
    ctx.closePath();
  };
  TK.mix = mix;
  TK.luminance = lum;
  TK.contrast = contrast;
  TK.hex = hex;
  TK.col = col;
  TK.rainbow = rainbow;
  TK.local = local;
  TK.fontCss = fontCss;
  TK.mode2 = mode2;
  TK.isSecond = isSecond;
  TK.WIDTH = W;

  /** Nastavi platno podle jeho sirky na strance; vraci kontext v dp, nebo null kdyz neni videt. */
  TK.fit = function (canvas, m) {
    const width = canvas.clientWidth;
    if (!width) return null;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const dp = m.W || W;
    const pw = Math.round(width * dpr), ph = Math.round(width * dpr * m.L.height / dp);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(pw / dp, 0, 0, pw / dp, 0, 0);
    return ctx;
  };

  /** Nehybny nahled do karty; kresli se, az kdyz ma platno rozmer, a znovu pri zmene sirky. */
  TK.card = function (raw, label) {
    const m = TK.model(raw);
    const canvas = document.createElement('canvas');
    canvas.className = 'kb-canvas';
    canvas.style.aspectRatio = W + ' / ' + m.L.height;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Náhled klávesnice ' + (label || ''));
    function paint() {
      const ctx = TK.fit(canvas, m);
      if (!ctx) return;
      TK.draw(ctx, m);
      TK.drawBar(ctx, m, null);
    }
    TK.load(m).then(paint);
    if (window.ResizeObserver) {
      canvas._resize = new ResizeObserver(paint);
      canvas._resize.observe(canvas);
    } else requestAnimationFrame(paint);
    return canvas;
  };
})();

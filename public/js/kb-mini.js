'use strict';

/*
 * Dva male ctverecky vedle klavesnice: nahore klepani (efekt po klepnuti), dole tah (stopa a uspesne slovo).
 * Klavesy T O M / O V N / I C E se prochazeji porad dokola.
 */

(function () {
  const TK = window.TK;
  if (!TK || !TK.anim) return;

  const WORD = 'TOMOVNICE';
  const SIDE = 140;            // strana ctverecku v dp
  const BAR = 26;
  const KEY_W = 42, KEY_H = 36;
  const TAP_STEP = 430, TAP_CYCLE = TAP_STEP * 9 + 1600;
  const START = 400, SWIPE = 2100, END = START + SWIPE, SWIPE_CYCLE = 6400;

  function clamp(t) { return Math.min(1, Math.max(0, t)); }
  function ease(t) { return 0.5 - Math.cos(Math.PI * clamp(t)) / 2; }

  function miniModel(raw) {
    const m = TK.model(raw);
    const s = Object.assign({}, m.s, { show_number_row: false, key_hints: false });
    const keys = WORD.split('').map(function (c, i) {
      const x = 7 + (i % 3) * KEY_W, y = BAR + Math.floor(i / 3) * KEY_H;
      return { kind: 'char', c: c, x: x, y: y, w: KEY_W, h: KEY_H, vx: x, vw: KEY_W, digit: false, odd: i % 2 === 1, code: c.toLowerCase().codePointAt(0), hint: '' };
    });
    return {
      s: s, th: m.th, W: SIDE, word: WORD, trailScale: 0.6,
      L: { keys: keys, rowH: KEY_H, unit: KEY_W, bar: BAR, height: SIDE, rowTops: [BAR], padX: s.key_gap_dp / 2, padY: Math.min(s.row_gap_dp / 2, 4) }
    };
  }

  function wordBar(ctx, m, text, done) {
    if (!text) return;
    ctx.font = (done ? '700 ' : '500 ') + '14px Roboto, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = TK.css(done ? m.th.barAccent : m.th.barText);
    ctx.fillText(text, SIDE / 2, BAR / 2 + 1);
  }

  /* ----------------------------------------------------------------- klepani */

  function neonOf(m, i) {
    const first = TK.col(m.s.neon_color, m.th.accent);
    return i % 2 ? TK.col(m.s.neon_color2, first) : first;
  }

  function drawTap(ctx, m, now) {
    const s = m.s, effect = s.tap_effect || 'neon';
    const t = now % TAP_CYCLE;
    const fx = new Map();
    const count = Math.min(9, Math.floor(t / TAP_STEP) + 1);
    for (let i = 0; i < count; i++) {
      const age = t - i * TAP_STEP;
      if (age > 1100) continue;
      const fade = clamp(1 - (age - 450) / 650);
      const e = { tap: fade, press: clamp(1 - age / 160), tapColor: neonOf(m, i), tapFill: 0 };
      if (effect === 'neon' || effect === 'paint' || effect === 'colors') e.tapFill = 0.85;
      else if (effect === 'none') e.tap = 0;
      fx.set(i, e);
    }
    TK.draw(ctx, m, fx);
    wordBar(ctx, m, WORD.slice(0, count), t > TAP_STEP * 9);

    fx.forEach(function (e, i) {
      const age = t - i * TAP_STEP;
      const k = m.L.keys[i];
      const x = k.x + m.L.padX, y = k.y + m.L.padY, w = k.w - m.L.padX * 2, h = k.h - m.L.padY * 2;
      if (effect === 'glitch' && age < 300 && age % 100 < 55) {
        // Dva posunute obrysy klavesy, kazdy zablesk jinak.
        const n = Math.floor(age / 100) + i;
        [0, 1].forEach(function (j) {
          ctx.strokeStyle = TK.css(neonOf(m, j), 0.95);
          ctx.lineWidth = 2;
          ctx.strokeRect(x + Math.sin(n * 7 + j * 3) * w * 0.18, y + Math.cos(n * 5 + j * 4) * h * 0.14, w, h);
        });
      }
      if (effect !== 'neon' && effect !== 'glitch' && effect !== 'none' && age < 650) {
        // Vlna od stredu klavesy (Plazma a ostatni efekty zjednodusene).
        const q = age / 650;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        ctx.strokeStyle = TK.css(neonOf(m, i), 1 - q);
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, q * w, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      // Bublina s pismenem nad prave stisknutou klavesou.
      if (s.key_popup && age < 220) {
        const bx = k.x + k.w / 2, by = k.y - 10;
        const bg = TK.col(s.popup_color, TK.mix(m.th.key, [128, 128, 128], 0.35));
        ctx.fillStyle = TK.css(bg);
        ctx.beginPath();
        ctx.arc(bx, Math.max(13, by), 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = TK.fontCss(s, s.label_weight, 17);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = TK.luminance(bg) > 0.55 ? '#111113' : '#fff';
        ctx.fillText(k.c, bx, Math.max(13, by) + 1);
      }
    });
  }

  /* --------------------------------------------------------------------- tah */

  function drawSwipe(ctx, m, path, now) {
    const t = now % SWIPE_CYCLE;
    const after = t - END;
    const timing = { start: START, swipe: SWIPE, end: END };
    const head = ease((t - START) / SWIPE) * path.length;
    TK.draw(ctx, m, TK.anim.effects(m, path, t, timing));
    let text = '';
    if (after >= 0) text = WORD.toLowerCase();
    else if (t > START) text = WORD.slice(0, path.stops.filter(function (p) { return p.d <= head + 0.5; }).length);
    wordBar(ctx, m, text, after >= 0);
    TK.anim.drawDrawn(ctx, m, path, after);
    if (m.s.glow_style === 'pixel') TK.anim.drawPixels(ctx, m, path, after);
    if (t >= START && after < 750) {
      TK.anim.drawTrail(ctx, m, path, head, after < 0 ? 1 : clamp(1 - after / 750), t);
      if (after < 0) TK.anim.drawFinger(ctx, TK.anim.pointAt(path, head), 8);
    }
    if (m.s.glow_style === 'ghost') TK.anim.drawGhost(ctx, m, path, after);
  }

  /* ------------------------------------------------------------ smycka */

  const items = new Set();
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let running = false;

  function paint(item, now) {
    const canvas = item.canvas;
    const ctx = TK.fit(canvas, item.m);
    if (!ctx) return;
    if (item.path) drawSwipe(ctx, item.m, item.path, still ? END + 800 : now);
    else drawTap(ctx, item.m, still ? TAP_STEP * 9 + 200 : now);
  }

  function loop(now) {
    items.forEach(function (item) {
      if (item.canvas.isConnected) item.seen = true;
      else if (item.seen) { items.delete(item); return; }
      // Kresli se jen to, co je na obrazovce.
      const box = item.canvas.getBoundingClientRect();
      if (box.width && box.bottom > 0 && box.top < window.innerHeight) paint(item, now);
    });
    running = items.size > 0 && !still;
    if (running) requestAnimationFrame(loop);
  }

  function square(raw, swipe) {
    const m = miniModel(raw);
    const canvas = document.createElement('canvas');
    canvas.className = 'kb-mini';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', swipe ? 'Ukázka psaní tahem' : 'Ukázka klepnutí na klávesy');
    const item = { canvas: canvas, m: m, path: swipe ? TK.anim.buildPath(m, m.L.keys.map(function (_, i) { return i; })) : null, seen: false };
    items.add(item);
    TK.load(m).then(function () {
      if (still) requestAnimationFrame(function () { paint(item, 0); });
      else if (!running) { running = true; requestAnimationFrame(loop); }
    });
    return canvas;
  }

  /** Sloupec se dvema ctverecky: klepani a tah. */
  TK.side = function (raw) {
    const box = document.createElement('div');
    box.className = 'kb-side';
    box.appendChild(square(raw, false));
    box.appendChild(square(raw, true));
    return box;
  };

  /** Klavesnice vlevo, ctverecky vpravo. */
  TK.combo = function (main, raw) {
    const box = document.createElement('div');
    box.className = 'kb-combo';
    const left = document.createElement('div');
    left.className = 'kb-main';
    left.appendChild(main);
    box.appendChild(left);
    box.appendChild(TK.side(raw));
    return box;
  };
})();

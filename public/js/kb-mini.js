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
  const TAP_STEP = 430, TAP_CYCLE = TAP_STEP * 9 + 2400;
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
      s: s, th: m.th, W: SIDE, word: WORD,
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

  function rnd(a, b) {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }

  function smooth(q) { q = clamp(q); return q * q * (3 - 2 * q); }

  function overshoot(q) { const x = clamp(q) - 1; return 1 + 2.70158 * x * x * x + 1.70158 * x * x; }

  function box(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  const PAINTS = ['#0080FF', '#FF5100', '#6A02E8', '#22C55E', '#FFD60A', '#EC4899'];

  function paintColor(m, i) {
    const n = m.s.paint_more ? 6 : 3;
    const j = i % n;
    return TK.col(m.s['paint_color' + (j + 1)], TK.col(PAINTS[j]));
  }

  // Zmeny samotne klavesy (vypln, znak, meritko) podle efektu; `age` = cas od klepnuti.
  function tapKey(m, i, age, effect) {
    const e = { press: clamp(1 - age / 160) };
    const contrast = function (c) { return TK.luminance(c) > 0.55 ? [17, 17, 19] : [255, 255, 255]; };
    if (effect === 'neon') {
      const a = clamp(1 - age / 1000);
      if (a > 0) {
        e.tap = a;
        e.tapColor = neonOf(m, i);
        e.tapFill = 1;
        e.textColor = TK.mix(m.th.text, contrast(e.tapColor), a);
      }
    } else if (effect === 'paint') {
      const hold = 3000 + rnd(i, 3) * 4500;
      const a = age < hold ? 1 : 1 - smooth((age - hold) / 1500);
      if (a > 0) e.paint = { flood: clamp(age / 420), a: a, seed: rnd(i, 1), c1: paintColor(m, i), c2: paintColor(m, i + 1) };
    } else if (effect === 'pop') {
      if (age < 170) {
        e.labelScale = 1 + 0.45 * age / 170;
        e.labelAlpha = 1 - age / 170;
      } else if (age < 280) {
        e.labelAlpha = 0;
      } else if (age < 610) {
        const q = (age - 280) / 330;
        e.labelScale = overshoot(q);
        e.labelAlpha = Math.min(1, q * 2);
      }
    } else if (effect === 'cut' && age < 920) {
      const born = age < 560 ? 0 : overshoot((age - 560) / 360);
      e.scale = born;
      e.labelScale = born;
      e.labelAlpha = clamp(born);
    }
    return e;
  }

  // Co se kresli pres klavesy: Glitch, Duch, Obvod, Vybuch, Rez a Plazma.
  function tapOver(ctx, m, k, i, age, effect) {
    const s = m.s;
    const x = k.x + m.L.padX, y = k.y + m.L.padY, w = k.w - m.L.padX * 2, h = k.h - m.L.padY * 2;
    const cx = x + w / 2, cy = y + h / 2;
    const r = s.key_radius_dp;
    const color = neonOf(m, i);
    const color2 = TK.col(s.neon_color2, TK.mix(color, [255, 255, 255], 0.5));
    ctx.save();
    if (effect === 'glitch') {
      const count = 2 + Math.floor(rnd(i, 1) * 3);
      const flash = Math.floor(age / 100);
      if (flash < count && age - flash * 100 < 55) {
        const angle = (30 + rnd(i, flash + 2) * 147) * (rnd(i, flash + 9) < 0.5 ? 1 : -1) * Math.PI / 180;
        const shift = 0.04 + rnd(i, flash + 17) * 0.18, dir = rnd(i, flash + 23) * Math.PI * 2;
        const width = Math.max(1, Number(s.outline_width_dp) || 2);
        ctx.lineWidth = width;
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        box(ctx, -w / 2 + width / 2, -h / 2 + width / 2, w - width, h - width, r - width / 2);
        ctx.strokeStyle = TK.css(TK.mix([255, 255, 255], m.th.key, 1).map(function (v) { return 255 - v; }));
        ctx.stroke();
        ctx.rotate(-angle);
        ctx.translate(-cx, -cy);
        box(ctx, x + Math.cos(dir) * shift * w, y + Math.sin(dir) * shift * h, w, h, r);
        ctx.strokeStyle = TK.css(neonOf(m, flash));
        ctx.stroke();
      }
    } else if (effect === 'ghost') {
      // Dva pulzy po sobe: druhy vyrazi, az prvni dojede a zmizi.
      const second = age >= 540;
      const q = (second ? age - 540 : age) / 500;
      if (q < 1) {
        const grow = 16 * (1 - (1 - q) * (1 - q));
        const pulse = second ? color2 : color;
        const alpha = (1 - q) * 0.85 * smooth(q / 0.15);
        box(ctx, x - grow, y - grow, w + grow * 2, h + grow * 2, r + grow);
        ctx.strokeStyle = TK.css(pulse, alpha * 0.3);
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.strokeStyle = TK.css(pulse, alpha);
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else if (effect === 'orbit' && age < 1850) {
      const run = clamp(age / 1000), back = smooth((age - 1250) / 600);
      const prog = (1 - (1 - run) * (1 - run)) * (1 - back);
      const sw = Math.max(Number(s.outline_width_dp) || 2, 1) + 2;
      const length = 2 * (w + h);
      if (prog > 0.005) {
        box(ctx, x + sw / 2, y + sw / 2, w - sw, h - sw, r - sw / 2);
        ctx.setLineDash([length * prog, length]);
        ctx.lineDashOffset = -rnd(i, 5) * length;
        ctx.lineWidth = sw;
        ctx.lineCap = 'round';
        ctx.shadowColor = TK.css(color);
        ctx.shadowBlur = sw * 3;
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, TK.css(color));
        g.addColorStop(1, TK.css(color2));
        ctx.strokeStyle = g;
        ctx.stroke();
      }
    } else if (effect === 'pop' && age < 830) {
      for (let j = 0; j < 18; j++) {
        const life = 260 + rnd(j, i) * 480, t = age - rnd(j, i + 7) * 90;
        if (t <= 0 || t >= life) continue;
        const q = t / life, angle = rnd(j, i + 13) * Math.PI * 2, reach = (0.6 + rnd(j, i + 19)) * w * (1 - (1 - q) * (1 - q));
        ctx.fillStyle = TK.css(j % 3 ? color : TK.mix(color, [255, 255, 255], 0.6), 1 - q);
        ctx.beginPath();
        ctx.arc(cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach + q * q * h * 0.5, 1 + 1.8 * (1 - q), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (effect === 'cut' && age < 420) {
      const q = age / 420, ease = q * q;
      const tilt = (rnd(i, 4) - 0.5) * 50 * Math.PI / 180;
      const nx = Math.sin(tilt), ny = -Math.cos(tilt);
      ctx.globalAlpha = 1 - ease;
      [-1, 1].forEach(function (dir) {
        ctx.save();
        ctx.translate(cx - nx * dir * w / 2 * 0.9 * q, cy - ny * dir * w / 2 * 0.9 * q + h * 1.1 * ease);
        ctx.rotate(dir * q * 0.6);
        ctx.beginPath();
        const far = w + h;
        ctx.moveTo(-far * Math.cos(tilt), -far * Math.sin(tilt));
        ctx.lineTo(far * Math.cos(tilt), far * Math.sin(tilt));
        ctx.lineTo(far * Math.cos(tilt) - nx * dir * far, far * Math.sin(tilt) - ny * dir * far);
        ctx.lineTo(-far * Math.cos(tilt) - nx * dir * far, -far * Math.sin(tilt) - ny * dir * far);
        ctx.clip();
        box(ctx, -w / 2, -h / 2, w, h, r);
        ctx.fillStyle = TK.css(m.th.key);
        ctx.fill();
        ctx.font = TK.fontCss(s, s.label_weight, 19 * s.key_text_percent / 100);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = TK.css(m.th.text);
        ctx.fillText(k.c, 0, 0);
        ctx.restore();
      });
    } else if (effect === 'plasma' && age < 650) {
      const t = age / 650;
      const sx = x + (0.15 + rnd(i, 1) * 0.7) * w, sy = y + (0.15 + rnd(i, 2) * 0.7) * h;
      const radius = Math.max(1, t * 1.7 * h), band = h / 6;
      const g = ctx.createRadialGradient(sx, sy, Math.max(0, radius - band * 1.8), sx, sy, radius + band * 1.8);
      const alpha = clamp((1 - t) * 1.4);
      g.addColorStop(0, TK.css(color, 0));
      g.addColorStop(0.35, TK.css(color, alpha * 0.7));
      g.addColorStop(0.5, TK.css(TK.mix(color, color2, 0.5), alpha));
      g.addColorStop(0.65, TK.css(color2, alpha * 0.7));
      g.addColorStop(1, TK.css(color2, 0));
      box(ctx, x, y, w, h, r);
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTap(ctx, m, now) {
    const s = m.s;
    const effect = s.key_glow === false ? 'none' : s.tap_effect || 'neon';
    const t = now % TAP_CYCLE;
    const fx = new Map();
    const count = Math.min(9, Math.floor(t / TAP_STEP) + 1);
    for (let i = 0; i < count; i++) fx.set(i, tapKey(m, i, t - i * TAP_STEP, effect));
    TK.draw(ctx, m, fx);
    wordBar(ctx, m, WORD.slice(0, count), t > TAP_STEP * 9);

    for (let i = 0; i < count; i++) {
      const age = t - i * TAP_STEP;
      const k = m.L.keys[i];
      tapOver(ctx, m, k, i, age, effect);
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
    }
  }

  /* --------------------------------------------------------------------- tah */

  function drawSwipe(ctx, m, path, now) {
    const t = now % SWIPE_CYCLE;
    const after = t - END;
    TK.anim.scene(ctx, m, path, t, { start: START, swipe: SWIPE }, function () {
      let text = '';
      const head = ease((t - START) / SWIPE) * path.length;
      if (after >= 0) text = WORD.toLowerCase();
      else if (t > START) text = WORD.slice(0, path.stops.filter(function (p) { return p.d <= head + 0.5; }).length);
      wordBar(ctx, m, text, after >= 0);
    });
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

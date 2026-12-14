'use strict';

/* Ukazka psani tahem: prst prejede slovo, zustane stopa, probehne zvyrazneni a navrhovy radek. */

(function () {
  const TK = window.TK;
  if (!TK) return;

  const WORD = 'klavesnice';
  const SUGGEST = ['klávesnici', 'klávesnice', 'klávesnicí'];
  const START = 500;       // klid pred tahem
  const SWIPE = 1900;      // doba tahu
  const END = START + SWIPE;
  const CYCLE = 8200;

  function ease(t) { return 0.5 - Math.cos(Math.PI * Math.min(1, Math.max(0, t))) / 2; }
  function clamp(t) { return Math.min(1, Math.max(0, t)); }
  // Nabeh, vydrz, zhasnuti (0..1).
  function pulse(t, up, hold, down) {
    if (t < 0) return 0;
    if (t < up) return t / up;
    if (t < up + hold) return 1;
    return clamp(1 - (t - up - hold) / down);
  }

  // Draha prstu: Catmull-Rom pres stredy klaves, predpocitana na body s ujetou delkou.
  function buildPath(m, indexes) {
    const order = indexes || WORD.split('').map(function (c) {
      return m.L.keys.findIndex(function (k) { return k.c === c; });
    });
    const stops = order.map(function (i) {
      const k = m.L.keys[i];
      return { i: i, x: k.x + k.w / 2, y: k.y + k.h / 2 };
    });
    const points = [];
    for (let n = 0; n < stops.length - 1; n++) {
      const a = stops[Math.max(0, n - 1)], b = stops[n], c = stops[n + 1], d = stops[Math.min(stops.length - 1, n + 2)];
      for (let j = 0; j < 24; j++) {
        const t = j / 24, t2 = t * t, t3 = t2 * t;
        const at = function (p) {
          return 0.5 * (2 * b[p] + (c[p] - a[p]) * t + (2 * a[p] - 5 * b[p] + 4 * c[p] - d[p]) * t2 + (3 * b[p] - a[p] - 3 * c[p] + d[p]) * t3);
        };
        points.push({ x: at('x'), y: at('y') });
      }
    }
    const last = stops[stops.length - 1];
    points.push({ x: last.x, y: last.y });
    let len = 0;
    points.forEach(function (p, i) {
      if (i) len += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
      p.d = len;
    });
    stops.forEach(function (stop, n) { stop.d = points[Math.min(points.length - 1, n * 24)].d; });
    return { points: points, stops: stops, length: len };
  }

  function pointAt(path, d) {
    const p = path.points;
    if (d <= 0) return p[0];
    for (let i = 1; i < p.length; i++) {
      if (p[i].d >= d) {
        const t = (d - p[i - 1].d) / Math.max(0.001, p[i].d - p[i - 1].d);
        return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * t, y: p[i - 1].y + (p[i].y - p[i - 1].y) * t };
      }
    }
    return p[p.length - 1];
  }

  // Ocas za prstem ve stylu z nastaveni. `fade` = dobeh po zvednuti prstu.
  function drawTrail(ctx, m, path, head, fade, now) {
    const s = m.s;
    if (!s.swipe_trail || fade <= 0) return;
    const first = TK.col(s.trail_color, m.th.accent);
    const second = TK.col(s.trail_color2, first);
    const length = Math.min(293 * (m.trailScale || 1) * s.trail_length_percent / 100, head);
    const width = s.trail_width_dp * 1.6;
    const style = s.trail_style;
    const step = style === 'pixel' ? Math.max(4, width * 0.8) : style === 'fire' ? 4 : style === 'dashed' ? 3 : 2.5;
    let prev = null;
    for (let d = head - length; d <= head; d += step) {
      const q = clamp((d - (head - length)) / Math.max(1, length)); // 0 konec, 1 u prstu
      let p = pointAt(path, d);
      const color = [0, 1, 2].map(function (i) { return second[i] + (first[i] - second[i]) * q; });
      const size = width * (0.25 + 0.75 * q) * fade;
      if (style === 'wavy') {
        const n = pointAt(path, d + 2);
        const len = Math.hypot(n.x - p.x, n.y - p.y) || 1;
        const off = Math.sin(d / 7 - now / 90) * width * Math.sin(Math.PI * q);
        p = { x: p.x - (n.y - p.y) / len * off, y: p.y + (n.x - p.x) / len * off };
      }
      if (style === 'pixel') {
        const grid = Math.max(3, width * 0.7);
        ctx.fillStyle = TK.css(color, (0.25 + 0.75 * q) * fade);
        ctx.fillRect(Math.round(p.x / grid) * grid - size / 2, Math.round(p.y / grid) * grid - size / 2, size, size);
      } else if (style === 'fire') {
        const noise = Math.sin(d * 12.9898 + Math.floor(now / 60) * 4.1) * 43758.5453;
        const r = noise - Math.floor(noise);
        const flame = q > 0.82 ? [255, 236, 120] : q > 0.5 ? [255, 150, 30] : [225, 55, 20];
        ctx.fillStyle = TK.css(flame, (0.2 + 0.7 * q) * fade);
        ctx.beginPath();
        ctx.arc(p.x + (r - 0.5) * width * 1.6, p.y - r * width * (1 - q) * 1.8, size * (0.35 + r * 0.45), 0, Math.PI * 2);
        ctx.fill();
      } else if (prev && !(style === 'dashed' && Math.floor(d / 9) % 2)) {
        ctx.strokeStyle = TK.css(color, (0.2 + 0.8 * q) * fade);
        ctx.lineWidth = size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      prev = p;
    }
  }

  // Efekty po zvednuti prstu (glow_style) a doplnky stopy (trail_extra).
  function effects(m, path, t, timing) {
    const s = m.s, fx = new Map();
    const begin = timing ? timing.start : START, length = timing ? timing.swipe : SWIPE, end = begin + length;
    function at(i) {
      if (!fx.has(i)) fx.set(i, {});
      return fx.get(i);
    }
    const head = ease((t - begin) / length) * path.length;
    if (t >= begin) {
      path.stops.forEach(function (stop, n) {
        if (stop.d > head + 0.5) return;
        const a = t < end ? 1 : clamp(1 - (t - end) / 750);
        const e = at(stop.i);
        e.trace = Math.max(e.trace || 0, a);
        if (s.trail_lift) e.lift = Math.max(e.lift || 0, a * 0.4);
        const reach = begin + length * (n / (path.stops.length - 1));
        if (s.trail_extra === 'press') e.press = Math.max(e.press || 0, pulse(t - reach, 80, 40, 200));
        if (s.trail_extra === 'wave') e.press = Math.max(e.press || 0, pulse(t - end - n * 60, 100, 40, 200));
        if (s.trail_extra === 'domino') e.lift = Math.max(e.lift || 0, pulse(t - end - 100 - n * 80, 110, 20, 180));
      });
    }
    const after = t - end;
    if (after < 0) return fx;
    const glow = TK.col(s.glow_color, m.th.accent);
    path.stops.forEach(function (stop, n) {
      const e = at(stop.i);
      if (s.glow_style === 'neon') {
        e.done = Math.max(e.done || 0, pulse(after - 150 - n * 280, 520, 400, 300));
      } else if (s.glow_style === 'paint') {
        e.done = Math.max(e.done || 0, pulse(after - 150 - n * 110, 450, 150, 300));
        e.doneFill = 0.85;
      } else if (s.glow_style === 'flip') {
        const q = clamp((after - 150 - n * 140) / 450);
        if (q > 0 && q < 1) { e.rot = q * Math.PI * 2; e.textColor = glow; }
      }
    });
    return fx;
  }

  function drawPixels(ctx, m, path, after) {
    const glow = TK.col(m.s.glow_color, m.th.accent);
    path.stops.forEach(function (stop, n) {
      const a = pulse(after - 150 - n * 160, 350, 250, 300);
      if (a <= 0) return;
      const k = m.L.keys[stop.i];
      const w = k.vw - m.L.padX * 2, h = k.h - m.L.padY * 2;
      for (let c = 0; c < 30; c++) {
        if (((c * 17 + stop.i * 7) % 30) / 30 > a) continue;
        ctx.fillStyle = TK.css(glow, 0.8);
        ctx.fillRect(k.vx + m.L.padX + (c % 5) * w / 5, k.y + m.L.padY + Math.floor(c / 5) * h / 6, w / 5, h / 6);
      }
    });
  }

  // Styl "Text": pismena vyleti z klaves, slozi slovo, vyskoci a vrati se.
  function drawGhost(ctx, m, path, after) {
    if (after < 0 || after > 1700) return;
    const s = m.s;
    const color = TK.col(s.glow_color, m.th.accent);
    const color2 = TK.col(s.glow_color2, color);
    const size = 19 * s.key_text_percent / 100;
    ctx.font = TK.fontCss(s, s.label_weight, size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const word = (m.word || SUGGEST[1]).split('');
    const width = m.W || TK.WIDTH;
    const widths = word.map(function (c) { return ctx.measureText(c).width; });
    const total = widths.reduce(function (a, b) { return a + b; }, 0);
    const shrink = Math.min(1, (width - (m.W ? 8 : 40)) / (total * 1.5));
    const pop = 1 + 0.5 * pulse(after - 450, 130, 100, 300);
    const wy = Math.max(m.L.bar / 2, (Number(s.word_y) || 0) * m.L.height);
    const wx = (s.word_x === undefined ? 0.5 : Number(s.word_x)) * width;
    const scale = shrink * pop;
    let x = Math.min(width - total * scale / 2, Math.max(total * scale / 2, wx)) - total * scale / 2;
    word.forEach(function (c, i) {
      const k = m.L.keys[path.stops[i].i];
      const from = { x: k.x + k.w / 2, y: k.y + k.h / 2 };
      const to = { x: x + widths[i] * scale / 2, y: wy };
      x += widths[i] * scale;
      const out = ease(after / 450);
      const back = ease((after - 700) / 650);
      const q = out * (1 - back);
      const alpha = 1 - clamp((after - 1350) / 300);
      const mixed = [0, 1, 2].map(function (j) { return color[j] + (color2[j] - color[j]) * (i / word.length); });
      ctx.save();
      ctx.translate(from.x + (to.x - from.x) * q, from.y + (to.y - from.y) * q);
      ctx.scale(1 + (scale - 1) * q, 1 + (scale - 1) * q);
      ctx.fillStyle = TK.css(mixed, alpha);
      ctx.shadowColor = TK.css(m.th.bg, alpha);
      ctx.shadowBlur = 6;
      ctx.fillText(c, 0, 0);
      ctx.restore();
    });
  }

  // Nakreslena draha vydrzi a pak odjede do klavesy Smazat a za okraj.
  function drawDrawn(ctx, m, path, after) {
    if (m.s.trail_extra !== 'draw' || after < 0) return;
    const back = m.L.keys.find(function (k) { return k.kind === 'back'; }) || m.L.keys[m.L.keys.length - 1];
    const ride = ease((after - 2500) / 800);
    if (ride >= 1) return;
    const target = { x: (m.W || TK.WIDTH) + 60, y: back.y + back.h / 2 };
    ctx.strokeStyle = TK.css(TK.col(m.s.trace_key_color, m.th.accent), 0.9);
    ctx.lineWidth = 1.5 + m.s.trail_width_dp * 1.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    path.points.forEach(function (p, i) {
      // Zacatek cary se za koncem tahne postupne.
      const q = ease(ride * 1.8 - 0.8 * (1 - p.d / path.length));
      const x = p.x + (target.x - p.x) * q, y = p.y + (target.y - p.y) * q;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.stroke();
  }

  function drawFinger(ctx, p, r) {
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  TK.anim = {
    buildPath: buildPath, pointAt: pointAt, effects: effects, drawTrail: drawTrail, drawPixels: drawPixels,
    drawGhost: drawGhost, drawDrawn: drawDrawn, drawFinger: drawFinger
  };

  function frame(ctx, m, path, t) {
    const after = t - END;
    TK.draw(ctx, m, effects(m, path, t));
    let words = null;
    if (after >= 0) words = SUGGEST;
    else if (t > START + SWIPE * 0.55) words = ['', 'kláves…', ''];
    else if (t > START + SWIPE * 0.2) words = ['', 'kl…', ''];
    TK.drawBar(ctx, m, words);
    drawDrawn(ctx, m, path, after);
    if (m.s.glow_style === 'pixel') drawPixels(ctx, m, path, after);
    if (t >= START && after < 750) {
      const head = ease((t - START) / SWIPE) * path.length;
      drawTrail(ctx, m, path, head, after < 0 ? 1 : clamp(1 - after / 750), t);
      if (after < 0) {
        drawFinger(ctx, pointAt(path, head), 11);
      }
    }
    if (m.s.glow_style === 'ghost') drawGhost(ctx, m, path, after);
  }

  /** Spusti smycku ukazky na platne; vraci { replay, stop }. */
  TK.play = function (canvas, raw) {
    const m = TK.model(raw);
    const path = buildPath(m);
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let start = null, id = 0, running = true, manual = false;
    canvas.style.aspectRatio = TK.WIDTH + ' / ' + m.L.height;

    function tick(now) {
      if (!running) return;
      if (start === null) start = now;
      let t = (now - start) % CYCLE;
      // Bez animaci: jeden nehybny snimek, prehraje se jen na tlacitko.
      if (still && !manual) t = END + 800;
      const ctx = TK.fit(canvas, m);
      if (ctx) frame(ctx, m, path, t);
      if (still && manual && now - start >= CYCLE - 50) manual = false;
      id = requestAnimationFrame(tick);
    }
    TK.load(m).then(function () { if (running) id = requestAnimationFrame(tick); });

    return {
      replay: function () { start = null; manual = true; },
      stop: function () { running = false; cancelAnimationFrame(id); },
      // Pro kontrolu jednoho okamziku.
      seek: function (t) {
        const ctx = TK.fit(canvas, m);
        cancelAnimationFrame(id);
        if (ctx) frame(ctx, m, path, t);
      }
    };
  };
})();

'use strict';

/*
 * Ukazka psani tahem. Ocas za prstem, stopa na klavesach, cara "Kresleni" a pohyb klaves
 * se ridi aplikaci: KeyboardTrail.kt, KeyboardDrawKey.kt, KeyboardFrame.kt, KeyboardMotion.kt, TrailMesh.kt, TraceSmoke.kt,
 * TailChase.kt, TraceLines.kt, StarWord.kt.
 */

(function () {
  const TK = window.TK;
  if (!TK) return;

  const WORD = 'klavesnice';
  const SUGGEST = ['klávesnici', 'klávesnice', 'klávesnicí'];
  const START = 700;           // klid pred tahem
  const SWIPE = 1900;          // doba tahu
  const CYCLE = 9300;          // po efektech (nejdelsi konci asi v 7950 ms) kratka pauza a znovu
  const SAMPLE_MS = 8;         // telefon posila polohu prstu asi 120x za sekundu
  const TAIL_DELAY = 850, LINE_LENGTH = 293, FIRE_LENGTH = 220, TRAIL_POINTS = 320, FIRE_POINTS = 140;
  const FIRE_OUT = 1150, FIRE_FLICKER = 70, PASSED_FADE = 1200, DRAWN_HOLD = 2500, DRAWN_RIDE = 800;
  const FLY_MS = 600, FLY_POP = 180, FLY_HOLD = 1280, FLY_FADE = 600;
  const CHASE_MS = 260, CHASE_MIN = 60, CHASE_KEEP = 480;                        // navazani ocasu (TailChase)
  const LINE_GROW = 150, LINE_HOLD = 420, LINE_OUT = 260;                        // Random linka (LineTime)
  const STAR_STEP = 120, STAR_IN = 340, STAR_HOLD = 1000, STAR_OUT = 650, SPARKS = 8;   // All Stars (StarWord)
  let seeds = 0;
  const FIRE_HOT = [255, 224, 112], FIRE_MID = [255, 122, 0], FIRE_COLD = [179, 32, 10];

  // Doba barev stopy a uspesneho slova jako nasobek vychozi (Waiting -> Cas efektu).
  function traceTime(s) { return s.trace_time_percent / 100; }
  function doneTime(s) { return s.done_time_percent / 100; }
  // O kolik se kvuli delsi dobe barev protahne cela ukazka.
  function longer(s) {
    return Math.max(0, (s.trail_extra === 'draw' ? DRAWN_HOLD : 1800) * (traceTime(s) - 1), 1900 * (doneTime(s) - 1));
  }
  function starMs(by) { return STAR_IN + (STAR_HOLD + STAR_OUT) * by; }

  function clamp(t) { return Math.min(1, Math.max(0, t)); }
  function ease(t) { return 0.5 - Math.cos(Math.PI * clamp(t)) / 2; }
  // Nabeh, vydrz, zhasnuti (0..1).
  function pulse(t, up, hold, down) {
    if (t < 0) return 0;
    if (t < up) return t / up;
    if (t < up + hold) return 1;
    return clamp(1 - (t - up - hold) / down);
  }

  /* ------------------------------------------------------------- draha */

  // Catmull-Rom pres stredy klaves, predpocitana na body s ujetou delkou.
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

  // Zapise klavesu s pismenem, na ktere prst v case `t` je.
  function markPassed(m, passed, p, t) {
    for (let i = 0; i < m.L.keys.length; i++) {
      const k = m.L.keys[i];
      if (k.kind !== 'char' || p.x < k.x || p.x >= k.x + k.w || p.y < k.y || p.y >= k.y + k.h) continue;
      const hit = passed.get(i);
      if (hit) hit.last = t;
      else passed.set(i, { first: t, last: t });
      // Poradi navstivenych pismen i s navraty (Random linka).
      const visits = passed.visits || (passed.visits = []);
      if (isLetter(k) && (!visits.length || visits[visits.length - 1].i !== i)) visits.push({ i: i, t: t });
      break;
    }
  }

  // Vzorky polohy prstu v case a klavesy, pres ktere prst opravdu prejel.
  function samplesFor(m, path, swipe) {
    const key = swipe + '';
    if (path.cache && path.cache.key === key) return path.cache;
    const list = [], passed = new Map();
    for (let t = 0; t <= swipe; t += SAMPLE_MS) {
      const p = pointAt(path, ease(t / swipe) * path.length);
      list.push({ x: p.x, y: p.y, t: t });
      markPassed(m, passed, p, t);
    }
    path.cache = { key: key, list: list, passed: passed };
    return path.cache;
  }

  /* -------------------------------------------------------- tah prstem */

  function isLetter(k) { return k.kind === 'char' && /\p{L}/u.test(k.c); }

  function segmentDistance(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    const q = len ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len) : 0;
    return Math.hypot(p.x - a.x - dx * q, p.y - a.y - dy * q);
  }

  // Zjednodusena draha (Douglas-Peucker): zustanou body, ktere od usecky uhybaji vic nez `eps`.
  function simplify(list, eps) {
    const keep = new Set([0, list.length - 1]);
    const todo = [[0, list.length - 1]];
    while (todo.length) {
      const range = todo.pop();
      let far = eps, at = -1;
      for (let i = range[0] + 1; i < range[1]; i++) {
        const d = segmentDistance(list[i], list[range[0]], list[range[1]]);
        if (d > far) { far = d; at = i; }
      }
      if (at >= 0) {
        keep.add(at);
        todo.push([range[0], at], [at, range[1]]);
      }
    }
    return Array.from(keep).sort(function (a, b) { return a - b; }).map(function (i) { return list[i]; });
  }

  // Zacatek, ohyby (zmena smeru pres 35 stupnu) a konec drahy.
  function corners(m, list) {
    const v = simplify(list, m.L.unit * 0.35);
    const out = [v[0]];
    let turn = 0;
    for (let i = 1; i < v.length - 1; i++) {
      let a = Math.atan2(v[i + 1].y - v[i].y, v[i + 1].x - v[i].x) - Math.atan2(v[i].y - v[i - 1].y, v[i].x - v[i - 1].x);
      a = Math.atan2(Math.sin(a), Math.cos(a));
      turn += a;
      if (Math.abs(turn) > 35 * Math.PI / 180) { out.push(v[i]); turn = 0; }
    }
    out.push(v[v.length - 1]);
    return out;
  }

  // Klavesy "slova": nejblizsi pismena k rohum drahy, bez opakovani za sebou, nejvys 12.
  function stopsFor(m, list) {
    const keys = m.L.keys;
    function dedupe(order) { return order.filter(function (i, n) { return i >= 0 && i !== order[n - 1]; }); }
    let order = dedupe(corners(m, list).map(function (p) {
      let best = -1, near = Infinity;
      keys.forEach(function (k, i) {
        if (!isLetter(k)) return;
        const d = Math.hypot(k.x + k.w / 2 - p.x, k.y + k.h / 2 - p.y);
        if (d < near) { near = d; best = i; }
      });
      return best;
    }));
    if (order.length > 12) {
      const all = order;
      order = [];
      for (let j = 0; j < 12; j++) order.push(all[Math.round(j * (all.length - 1) / 11)]);
      order = dedupe(order);
    }
    return order.map(function (i) { return { i: i, x: keys[i].x + keys[i].w / 2, y: keys[i].y + keys[i].h / 2 }; });
  }

  /**
   * Zivy tah z prstu: stejny tvar dat jako u ukazky (vzorky po SAMPLE_MS od dotyku).
   * add(x, y, t) pridava polohu (i kdyz prst stoji), finish() urci pismena slova, settle() = jak dlouho dobihaji efekty.
   */
  function livePath(m) {
    const data = { key: '0', list: [], passed: new Map() };
    const path = { cache: data, points: [], stops: [], word: '', length: 0, quiet: false, swipe: 0, seed: ++seeds % 997, chase: null };
    let last = null;
    function push(x, y) {
      const p = { x: x, y: y, t: data.list.length * SAMPLE_MS };
      data.list.push(p);
      markPassed(m, data.passed, p, p.t);
      path.swipe = p.t + 1;
      data.key = path.swipe + '';
    }
    path.add = function (x, y, t) {
      if (!last) push(x, y);
      else {
        for (let next = data.list.length * SAMPLE_MS; next <= t; next = data.list.length * SAMPLE_MS) {
          const q = t > last.t ? clamp((next - last.t) / (t - last.t)) : 1;
          push(last.x + (x - last.x) * q, last.y + (y - last.y) * q);
        }
      }
      last = { x: x, y: y, t: t };
    };
    path.finish = function () {
      if (!last) return;
      push(last.x, last.y);
      const stops = stopsFor(m, data.list);
      // Z jednoho pismene slovo neni: zustane jen ocas.
      path.quiet = stops.length < 2;
      path.stops = path.quiet ? [] : stops;
      path.word = path.stops.map(function (p) { return m.L.keys[p.i].c; }).join('');
    };
    path.settle = function () {
      const s = m.s, n = path.stops.length;
      let ms = 1950;   // ocas (i nejdelsi), jiskry a vlnky
      if (s.trail_extra === 'draw') ms = DRAWN_HOLD + DRAWN_RIDE + 100;
      else if (s.trail_extra === 'domino') ms = Math.max(ms, data.passed.size * 80 + 700);
      if (s.swipe_glow !== false && n) {
        if (s.glow_style === 'neon') ms = Math.max(ms, (n - 1) * 320 + 2500);
        else if (s.glow_style === 'paint') ms = Math.max(ms, 2300);
        else if (s.glow_style === 'pixel') ms = Math.max(ms, 2900);
        else if (s.glow_style === 'ghost') ms = Math.max(ms, FLY_MS + FLY_HOLD + FLY_FADE);
        else if (s.glow_style === 'flip') ms = Math.max(ms, n * 110 + 2150);
        else if (s.glow_style === 'turn') ms = Math.max(ms, n * 130 + 2650);
        else if (s.glow_style === 'stars') ms = Math.max(ms, (n - 1) * STAR_STEP + starMs(1));
      }
      return Math.min(9000, ms) + longer(s);
    };
    return path;
  }

  /* ---------------------------------------------------------- klavesy */

  // Prubeh pohybu 0..1 po `t` ms (envelope z KeyboardMotion.kt).
  function envelope(t, up, stay, down) {
    if (t < 0) return 0;
    if (t < up) { const q = t / up; return 1 - (1 - q) * (1 - q); }
    if (t < up + stay) return 1;
    const q = (t - up - stay) / down;
    return q >= 1 ? 0 : 1 - q * q * (3 - 2 * q);
  }

  // Pohyb klaves pri tahu: zdvih, zamacknuti, vlna, domino.
  function motion(m, data, tNow, swipe, at) {
    const s = m.s, extra = s.trail_extra;
    let index = 0;
    data.passed.forEach(function (hit, i) {
      if (extra === 'domino') {
        const v = envelope(tNow - swipe - index * 80, 150, 90, 330);
        if (v > 0) at(i).shift = 0.35 * v;
      } else if (extra === 'press' || (s.trail_lift && extra !== 'wave')) {
        const up = extra === 'press' ? 90 : 120;
        const stay = extra === 'press' ? 500 : 700;
        const down = extra === 'press' ? 350 : 450;
        if (tNow >= hit.first) {
          // Dokud je prst na klavese, zustava v krajni poloze.
          const age = tNow <= hit.last ? Math.min(tNow - hit.first, up) : tNow - hit.last + up;
          const v = envelope(age, up, stay, down);
          if (v > 0 && extra === 'press') { at(i).shift = -0.08 * v; at(i).scale = 1 - 0.18 * v; }
          else if (v > 0) at(i).shift = 0.3 * v;
        }
      }
      index++;
    });
    if (extra !== 'wave') return;
    const reach = 2.2 * m.L.unit;
    const from = Math.max(0, Math.floor((tNow - 480) / SAMPLE_MS));
    const to = Math.min(data.list.length - 1, Math.floor(tNow / SAMPLE_MS));
    for (let n = from; n <= to; n++) {
      const p = data.list[n];
      const env = envelope(tNow - p.t, 0.001, 200, 280);
      m.L.keys.forEach(function (k, i) {
        if (k.kind !== 'char') return;
        const near = 1 - Math.hypot(k.vx + k.vw / 2 - p.x, k.y + k.h / 2 - p.y) / reach;
        if (near <= 0) return;
        const v = 0.38 * near * near * (3 - 2 * near) * env;
        if (v > (at(i).shift || 0)) at(i).shift = v;
      });
    }
  }

  // Promena klavesy 0 (klavesa) .. 1 (hvezda, s malym presahem) po `t` ms.
  function starShape(t, by) {
    if (t <= 0 || t >= starMs(by)) return 0;
    if (t >= STAR_IN + STAR_HOLD * by) {
      const q = (t - STAR_IN - STAR_HOLD * by) / (STAR_OUT * by);
      return 1 - q * q * (3 - 2 * q);
    }
    const x = Math.min(1, t / STAR_IN) - 1;
    return 1 + 2.70158 * x * x * x + 1.70158 * x * x;
  }

  // Stopa na klavesach a efekty po zvednuti prstu (glow_style).
  function effects(m, path, t, timing) {
    const s = m.s, fx = new Map();
    const begin = timing ? timing.start : START, swipe = timing ? timing.swipe : SWIPE, end = begin + swipe;
    function at(i) {
      if (!fx.has(i)) fx.set(i, {});
      return fx.get(i);
    }
    if (t < begin) return fx;
    const tNow = t - begin;
    const data = samplesFor(m, path, swipe);
    if (s.trail_extra !== 'off') {
      const fade = t < end ? 1 : clamp(1 - (t - end) / (PASSED_FADE * traceTime(s)));
      let seq = 0;
      if (fade > 0) data.passed.forEach(function (hit, i) {
        if (hit.first <= tNow) { at(i).trace = fade; at(i).passSeq = seq; }
        seq++;
      });
    }
    motion(m, data, tNow, swipe, at);
    const after = t - end;
    if (after < 0 || s.swipe_glow === false) return fx;
    const stops = path.stops, by = doneTime(s);
    // Barva a poradi klaves po tahu (swipeGlowCol): duha, nebo dve barvy stridane po pismenech / sloupcich.
    const byOrder = s.glow_style === 'neon' || s.glow_style === 'flip' || s.glow_style === 'turn' || s.glow_style === 'stars';
    stops.forEach(function (stop, n) {
      const k = m.L.keys[stop.i], width = m.W || TK.WIDTH, x = (k.vx + k.vw / 2) / width;
      const odd = byOrder ? n : Math.floor(x * 10);
      at(stop.i).odd = odd;
      if (s.glow_color === 'rainbow') at(stop.i).doneColor = TK.rainbow(byOrder ? n / Math.max(1, stops.length - 1) : x);
      else if (TK.isSecond(s, 'done', 'key', odd) && TK.col(s.glow_color2, null)) at(stop.i).doneColor = TK.col(s.glow_color2);
    });
    // Casovani jako v aplikaci: Postupne (BLINK_*), Vyplneni (FILL_*), Pixelious, Otoceni a Text.
    if (s.glow_style === 'neon') {
      const hold = (stops.length - 1) * 320 + 650 + 900 * by;
      const fade = after > hold ? 1 - (after - hold) / (900 * by) : 1;
      const seen = new Set();
      stops.forEach(function (stop, n) {
        if (seen.has(stop.i)) return;
        seen.add(stop.i);
        const x = clamp((after - n * 320) / 650);
        if (x > 0 && fade > 0) {
          at(stop.i).done = (1 - (1 - x) * (1 - x)) * fade;
          at(stop.i).doneFill = 1;
        }
      });
    } else if (s.glow_style === 'paint' || s.glow_style === 'pixel') {
      const pixel = s.glow_style === 'pixel';
      const fillIn = pixel ? 1200 : 950, fillHold = (pixel ? 550 : 450) * by, fillOut = 1100 * by;
      const f = clamp(after / fillIn);
      const p = 1 - (1 - f) * (1 - f);
      const a = after < fillIn + fillHold ? 1 : 1 - (after - fillIn - fillHold) / fillOut;
      if (a > 0) stops.forEach(function (stop, n) {
        if (pixel) at(stop.i).pixels = { p: p, a: a, cols: [3, 4, 6, 8][n % 4], key: stop.i, t: after / (fillIn + fillHold + fillOut) };
        else at(stop.i).fill = { p: p, a: a, side: (stop.i * 7 + 1) % 4 };
      });
    } else if (s.glow_style === 'flip' || s.glow_style === 'turn') {
      stops.forEach(function (stop, n) {
        const f = n / Math.max(1, stops.length - 1);
        let glow = at(stop.i).doneColor || TK.col(s.glow_color, m.th.accent);
        if (TK.mode2(s, 'done', 'key') === 'grad' && s.glow_color !== 'rainbow' && s.glow_color2) {
          glow = s.glow_color2 === 'rainbow' ? TK.rainbow(f) : TK.mix(glow, TK.col(s.glow_color2, glow), f);
        }
        if (s.glow_style === 'turn') {
          // 3D obrat: dve cele otacky kolem svisle osy (LetterTurn v KeyboardSprings.kt).
          const age = after - n * 130;
          if (age < 0 || age >= 1900 + 750 * by) return;
          const q = clamp(age / 1900);
          at(stop.i).turn = 4 * Math.PI * q * q * (3 - 2 * q);
          at(stop.i).textColor = glow;
          at(stop.i).textA = age <= 1900 ? 1 : 1 - (age - 1900) / (750 * by);
          return;
        }
        const target = (rand(stop.i, n, 1) < 0.5 ? 1 : -1) * (90 + rand(stop.i, n, 2) * 90);
        const up = Math.abs(target) / 10 * 45, dt = after - n * 110, stay = up + 500 * by, back = up * by;
        if (dt < 0 || dt >= stay + back) return;
        const deg = dt < up ? target * dt / up : dt < stay ? target : target * (1 - (dt - stay) / back);
        const strength = dt < stay ? 1 : clamp(1 - (dt - stay) / back);
        at(stop.i).rot = deg * Math.PI / 180;
        at(stop.i).textColor = glow;
        at(stop.i).textA = strength;
      });
    } else if (s.glow_style === 'stars') {
      const seen = new Set();
      stops.forEach(function (stop, n) {
        if (seen.has(stop.i)) return;
        seen.add(stop.i);
        const a = starShape(after - n * STAR_STEP, by);
        if (a <= 0) return;
        const e = at(stop.i);
        e.star = a;
        e.shape = { kind: 8, a: a };
        e.sx = e.sy = 1 + 0.14 * a;
        e.done = Math.min(1, a);
        e.doneFill = 1;
      });
    } else if (s.glow_style === 'ghost' && after + (timing && timing.wordSkip || 0) < FLY_MS + (FLY_HOLD + FLY_FADE) * by) {
      // Pismena na klavesach zmizi, dokud je slovo nahore.
      const up = after + (timing && timing.wordSkip || 0);
      const label = up < FLY_MS + FLY_HOLD * by ? 0 : (up - FLY_MS - FLY_HOLD * by) / (FLY_FADE * by);
      stops.forEach(function (stop) { at(stop.i).labelAlpha = label; });
    }
    return fx;
  }

  /* -------------------------------------------------------------- ocas */

  // Barva useku ocasu (trailSeg): f 0..1 od konce k prstu, x poloha pro duhu.
  function colors(m) {
    const raw = m.s.trail_color2, width = m.W || TK.WIDTH;
    return function (f, x) {
      const first = m.s.trail_color === 'rainbow' ? TK.rainbow((x || 0) / width) : TK.col(m.s.trail_color, m.th.accent);
      const second = raw === 'rainbow' ? TK.rainbow(1 - clamp(f)) : TK.col(raw, null);
      return second ? TK.mix(second, first, clamp(f)) : first;
    };
  }

  // Viditelny kus drahy: od prstu zpet, dokud nejsme starsi nez zpozdeni a delka nepresahne mez.
  function visible(data, tNow, swipe, lag, limit, maxPoints) {
    const list = data.list;
    let count = data.whole ? list.length : Math.min(list.length, Math.floor(Math.min(tNow, swipe) / SAMPLE_MS) + 1);
    if (count < 2) return null;
    const tailT = tNow - lag;
    if (list[count - 1].t <= tailT) return null;
    const lowest = Math.max(0, count - maxPoints);
    let i = count - 1, length = 0;
    while (i > lowest) {
      const a = list[i], b = list[i - 1];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      let f = 1;
      if (b.t < tailT) f = a.t <= tailT ? 0 : (a.t - tailT) / (a.t - b.t);
      if (length + seg * f > limit && seg > 0) f = Math.min(f, Math.max(0, (limit - length) / seg));
      if (f < 1) {
        const tail = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
        return { first: f <= 0 ? i : i - 1, count: count, tail: tail, list: list };
      }
      length += seg;
      i--;
    }
    return { first: i, count: count, tail: list[i], list: list };
  }

  function line(ctx, x0, y0, x1, y1) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  function dot(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
    ctx.fill();
  }

  function rand(a, b, c) {
    const n = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
    return n - Math.floor(n);
  }

  /* Navazani ocasu: hlava predchoziho doleti k prstu a jede dal s nim. Draha = stara cara, most a novy tah. */

  function lengthOf(list) {
    let sum = 0;
    for (let i = 1; i < list.length; i++) sum += Math.hypot(list[i].x - list[i - 1].x, list[i].y - list[i - 1].y);
    return sum;
  }

  // O kolik je hlava pozadu `now` ms od zacatku tahu; 0 = je u prstu.
  function lagNow(chase, now) {
    if (!chase) return 0;
    const q = clamp((now - chase.at) / CHASE_MS);
    return chase.lag * (1 - q * q * (3 - 2 * q));
  }

  function tailList(path, list) { return path.chase ? path.chase.points.concat(list) : list; }

  /**
   * Novy tah `path` prave zacal (uz ma prvni vzorek). `older` = { path, start, timing } predchozich tahu od nejstarsiho,
   * `start` a `now` jsou cas zacatku noveho tahu a ted. Posledni ocas, ktery jeste dojizdi, se k nemu pripoji.
   */
  function joinTail(m, older, path, start, now) {
    const s = m.s, own = path.cache.list, old = older[older.length - 1];
    if (!s.swipe_trail || !own.length || !old || old.timing.noTail) return;
    const list = tailList(old.path, old.path.cache.list), time = now - old.start;
    if (list.length < 2 || list[list.length - 1].t - (time - TAIL_DELAY * s.trail_length_percent / 100) < CHASE_MIN) return;
    const burn = s.trail_style === 'fire' ? clamp((time - old.path.swipe) / FIRE_OUT) : 0;
    if (burn >= 0.9) return;
    const shift = old.start - start;
    const points = list.slice(-CHASE_KEEP).map(function (p) { return { x: p.x, y: p.y, t: Math.min(0, p.t + shift) }; });
    // Most vyjede smerem, kterym stara cara skoncila, a plynule se stoci k prstu.
    const a = points[points.length - 1], b = own[0], back = points[Math.max(0, points.length - 6)];
    const far = Math.hypot(b.x - a.x, b.y - a.y), n = Math.min(48, Math.floor(far / 9)), d = Math.hypot(a.x - back.x, a.y - back.y) || 1;
    const mx = a.x + (a.x - back.x) / d * far * 0.3, my = a.y + (a.y - back.y) / d * far * 0.3, bridge = [a];
    for (let i = 1; i <= n; i++) {
      const q = i / (n + 1), o = 1 - q;
      bridge.push({ x: o * o * a.x + 2 * o * q * mx + q * q * b.x, y: o * o * a.y + 2 * o * q * my + q * q * b.y, t: a.t + (b.t - a.t) * q });
    }
    path.chase = {
      points: points.concat(bridge.slice(1)), at: now - start, burn: burn,
      lag: lagNow(old.path.chase, time) + lengthOf(bridge.concat(own))
    };
    old.timing.noTail = true;
  }

  // Draha zkracena o `lag` od konce: hlava teprve dohani prst.
  function cutHead(list, lag) {
    let i = list.length - 1;
    while (i > 0) {
      const a = list[i], b = list[i - 1], seg = Math.hypot(a.x - b.x, a.y - b.y);
      if (seg >= lag) {
        const f = seg ? lag / seg : 0;
        return list.slice(0, i).concat({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, t: a.t + (b.t - a.t) * f });
      }
      lag -= seg;
      i--;
    }
    return list.slice(0, 1);
  }

  function drawTrail(ctx, m, path, t, timing) {
    const s = m.s;
    if (timing && timing.noTail) return;
    const begin = timing ? timing.start : START, swipe = timing ? timing.swipe : SWIPE;
    if (!s.swipe_trail || t < begin) return;
    const tNow = t - begin;
    let data = samplesFor(m, path, swipe);
    const lag = lagNow(path.chase, tNow);
    if (path.chase) {
      const whole = tailList(path, data.list);
      data = { list: lag > 0 ? cutHead(whole, lag) : whole, whole: true };
    }
    const style = s.trail_style, w = s.trail_width_dp;
    const len = s.trail_length_percent / 100;
    const fire = style === 'fire';
    const burn = !fire ? 0 : Math.max(Math.max(0, tNow - swipe) / FIRE_OUT, lag > 0 ? path.chase.burn * lag / path.chase.lag : 0);
    if (burn >= 1) return;
    const v = visible(data, tNow, swipe, TAIL_DELAY * len, (fire ? FIRE_LENGTH : LINE_LENGTH) * len, fire ? FIRE_POINTS : TRAIL_POINTS);
    if (!v) return;
    const color = colors(m);
    const list = v.list, first = v.first, count = v.count, head = list[count - 1];
    const span = Math.max(1, count - first - 1);
    let px = v.tail.x, py = v.tail.y;
    ctx.save();
    ctx.lineCap = 'round';

    if (style === 'pixel') {
      const size = 3 + w * 0.9;
      for (let i = first; i < count; i++) {
        const f = (i - first + 1) / Math.max(1, count - first);
        const x = i === first ? v.tail.x : list[i].x, y = i === first ? v.tail.y : list[i].y;
        ctx.fillStyle = TK.css(color(f, x), 230 * f / 255);
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
    } else if (style === 'dashed') {
      ctx.lineWidth = 1.5 + w * 0.8;
      for (let i = first + 1; i < count; i++) {
        const f = (i - first) / span, x = list[i].x, y = list[i].y;
        if (i % 3 === 0) {
          ctx.strokeStyle = TK.css(color(f, x), 200 * f / 255);
          line(ctx, px, py, x, y);
        }
        px = x;
        py = y;
      }
    } else if (style === 'wavy') {
      drawWavy(ctx, m, v, color);
    } else if (style === 'neon') {
      drawNeon(ctx, m, v, color, tNow);
    } else if (style === 'ribbon') {
      drawRibbon(ctx, m, v, color, tNow);
    } else if (style === 'bolt') {
      drawBolt(ctx, m, v, color, tNow);
    } else if (fire) {
      drawFire(ctx, m, v, tNow, burn);
    } else {
      for (let i = first + 1; i < count; i++) {
        const f = (i - first) / span, x = list[i].x, y = list[i].y;
        ctx.strokeStyle = TK.css(color(f, x), 200 * f / 255);
        ctx.lineWidth = (1.5 + 5 * f) * (w / 4);
        line(ctx, px, py, x, y);
        px = x;
        py = y;
      }
      ctx.fillStyle = TK.css(color(1, head.x));
      dot(ctx, head.x, head.y, 4.5 * (w / 4));
    }
    ctx.restore();
  }

  // Vlnky kolem drahy; faze od zacatku tahu, takze vlny stoji na miste.
  function drawWavy(ctx, m, v, color) {
    const w = m.s.trail_width_dp, list = v.list;
    let before = 0;
    for (let i = 1; i <= v.first; i++) before += Math.hypot(list[i].x - list[i - 1].x, list[i].y - list[i - 1].y);
    before += Math.hypot(list[v.first].x - v.tail.x, list[v.first].y - v.tail.y);
    let total = 0, px = v.tail.x, py = v.tail.y;
    for (let i = v.first + 1; i < v.count; i++) {
      total += Math.hypot(list[i].x - px, list[i].y - py);
      px = list[i].x;
      py = list[i].y;
    }
    const step = 3, wave = 24 + w * 1.5, amp = 3 + w * 0.7;
    ctx.lineWidth = 1.5 + w * 0.7;
    px = v.tail.x;
    py = v.tail.y;
    let baseX = px, baseY = py, outX = px, outY = py, done = 0, next = step;
    for (let i = v.first + 1; i < v.count; i++) {
      const x = list[i].x, y = list[i].y;
      const seg = Math.hypot(x - px, y - py);
      while (seg > 0 && next <= done + seg) {
        const q = (next - done) / seg;
        const bx = px + (x - px) * q, by = py + (y - py) * q;
        const dx = bx - baseX, dy = by - baseY, length = Math.hypot(dx, dy);
        if (length > 0) {
          const flat = Math.max(0, Math.min(1, (total - next) / wave, 2 * next / wave));
          const off = amp * flat * Math.sin((before + next) / wave * 2 * Math.PI);
          const ox = bx - dy / length * off, oy = by + dx / length * off;
          const f = clamp(next / Math.max(1, total));
          ctx.strokeStyle = TK.css(color(f, ox), (70 + 160 * f) / 255);
          line(ctx, outX, outY, ox, oy);
          outX = ox;
          outY = oy;
        }
        baseX = bx;
        baseY = by;
        next += step;
      }
      done += seg;
      px = x;
      py = y;
    }
    ctx.strokeStyle = TK.css(color(1, px), 230 / 255);
    line(ctx, outX, outY, px, py);
    ctx.fillStyle = TK.css(color(1, px));
    dot(ctx, px, py, (7 + w * 0.8) * 2 / 3);
  }

  // Viditelny ocas po stejnych krocich od konce k prstu (TrailMesh.kt); before = draha pred nim.
  function evenly(v, wanted) {
    const src = [v.tail].concat(v.list.slice(v.first + 1, v.count));
    let before = 0, total = 0;
    for (let i = 1; i <= v.first; i++) before += Math.hypot(v.list[i].x - v.list[i - 1].x, v.list[i].y - v.list[i - 1].y);
    before += Math.hypot(v.list[v.first].x - v.tail.x, v.list[v.first].y - v.tail.y);
    for (let i = 1; i < src.length; i++) total += Math.hypot(src[i].x - src[i - 1].x, src[i].y - src[i - 1].y);
    if (total < wanted) return null;
    const parts = Math.min(164, Math.floor(total / wanted)), step = total / parts;
    const out = [{ x: src[0].x, y: src[0].y }];
    let done = 0;
    for (let i = 1; i < src.length; i++) {
      const a = src[i - 1], b = src[i], seg = Math.hypot(b.x - a.x, b.y - a.y);
      while (seg > 0 && out.length < parts && out.length * step <= done + seg) {
        const q = (out.length * step - done) / seg;
        out.push({ x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q });
      }
      done += seg;
    }
    out.push({ x: src[src.length - 1].x, y: src[src.length - 1].y });
    return { p: out, step: step, before: before };
  }

  function smoothen(p) {
    for (let round = 0; round < 2; round++) {
      let bx = p[0].x, by = p[0].y;
      for (let i = 1; i < p.length - 1; i++) {
        const x = p[i].x, y = p[i].y;
        p[i].x = (bx + 2 * x + p[i + 1].x) / 4;
        p[i].y = (by + 2 * y + p[i + 1].y) / 4;
        bx = x;
        by = y;
      }
    }
  }

  function normals(p) {
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      p[i].nx = len ? -dy / len : i ? p[i - 1].nx : 0;
      p[i].ny = len ? dx / len : i ? p[i - 1].ny : 1;
    }
  }

  // Zarici pas: vrstvy od siroke slabe zare po bile jadro, ke konci se zuzuje.
  function glowBand(ctx, p, half, color, power, core) {
    const last = p.length - 1, head = p[last];
    const layers = [[1, 0.1, 0], [0.78, 0.12, 0], [0.58, 0.18, 0], [0.4, 0.45, 0], [core * 1.7, 0.9, 0.35], [core, 1, 0.9]];
    layers.forEach(function (layer) {
      const g = ctx.createLinearGradient(p[0].x, p[0].y, head.x + 0.01, head.y);
      for (let j = 0; j <= 6; j++) {
        const at = p[Math.round(last * j / 6)];
        g.addColorStop(j / 6, TK.css(TK.mix(color(j / 6, at.x), [255, 255, 255], layer[2]), layer[1] * power));
      }
      const w = half * layer[0];
      ctx.fillStyle = g;
      ctx.beginPath();
      p.forEach(function (q, i) { const o = w * Math.min(1, 0.05 + 0.95 * i / last); ctx.lineTo(q.x + q.nx * o, q.y + q.ny * o); });
      const angle = Math.atan2(head.ny, head.nx);
      ctx.arc(head.x, head.y, w, angle, angle + Math.PI, true);
      for (let i = last; i >= 0; i--) { const o = w * Math.min(1, 0.05 + 0.95 * i / last); ctx.lineTo(p[i].x - p[i].nx * o, p[i].y - p[i].ny * o); }
      ctx.closePath();
      ctx.fill();
    });
  }

  function drawNeon(ctx, m, v, color, now) {
    const e = evenly(v, 4);
    if (!e) return;
    smoothen(e.p);
    normals(e.p);
    glowBand(ctx, e.p, 7 + m.s.trail_width_dp * 1.7, color, 0.94 + 0.06 * Math.sin(now / 700 * 2 * Math.PI), 0.16);
  }

  // Stuha vlaje kolem drahy a preklapi se: stridave svetly lic a tmavsi rub.
  function drawRibbon(ctx, m, v, color, now) {
    const e = evenly(v, 4), w = m.s.trail_width_dp;
    if (!e) return;
    const p = e.p, last = p.length - 1, drift = (now % 2400) / 2400 * 2 * Math.PI;
    const phase = function (i) { return (e.before + i * e.step) / 85 * 2 * Math.PI - drift; };
    smoothen(p);
    normals(p);
    p.forEach(function (q, i) {
      const off = Math.sin(phase(i) * 0.5 + 0.7) * (2 + w * 0.5) * Math.min(1, (last - i) * e.step / 30) * Math.min(1, i / last * 3);
      q.x += q.nx * off;
      q.y += q.ny * off;
    });
    normals(p);
    const wide = p.map(function (q, i) { return (3 + w * 1.5) * (0.16 + 0.84 * Math.abs(Math.cos(phase(i)))) * Math.min(1, 0.15 + i / last * 2); });
    ctx.lineWidth = 0.7;
    ctx.lineJoin = 'round';
    for (let i = 1; i <= last; i++) {
      const a = p[i - 1], b = p[i], ha = wide[i - 1], hb = wide[i], f = i / last, front = Math.cos(phase(i)) >= 0;
      const base = color(f, b.x);
      ctx.fillStyle = ctx.strokeStyle = TK.css(front ? TK.mix(base, [255, 255, 255], 0.12) : TK.mix(base, [0, 0, 0], 0.38), Math.min(1, f * 3));
      ctx.beginPath();
      ctx.moveTo(a.x + a.nx * ha, a.y + a.ny * ha);
      ctx.lineTo(b.x + b.nx * hb, b.y + b.ny * hb);
      ctx.lineTo(b.x - b.nx * hb, b.y - b.ny * hb);
      ctx.lineTo(a.x - a.nx * ha, a.y - a.ny * ha);
      ctx.closePath();
      ctx.fill();
      if (f * 3 >= 1) ctx.stroke();
    }
    // Leskly pruh prejizdi napric podle natoceni.
    ctx.lineCap = 'butt';
    for (let i = 1; i <= last; i++) {
      const oa = Math.sin(phase(i - 1)) * 0.75 * wide[i - 1], ob = Math.sin(phase(i)) * 0.75 * wide[i];
      ctx.strokeStyle = TK.css([255, 255, 255], (Math.cos(phase(i)) >= 0 ? 0.4 : 0.14) * Math.min(1, i / last * 3));
      ctx.lineWidth = Math.max(0.6, wide[i] * 0.35);
      line(ctx, p[i - 1].x + p[i - 1].nx * oa, p[i - 1].y + p[i - 1].ny * oa, p[i].x + p[i].nx * ob, p[i].y + p[i].ny * ob);
    }
  }

  // Blesk: lomena draha, ktera se kazdych 80 ms zlomi jinak, s par vetvemi do stran.
  function drawBolt(ctx, m, v, color, now) {
    const e = evenly(v, 11), w = m.s.trail_width_dp;
    if (!e) return;
    const p = e.p, last = p.length - 1, bucket = Math.floor(now / 80), half = 6 + w * 1.4;
    normals(p);
    for (let i = 1; i < last; i++) {
      const off = (rand(bucket, i, 31) - 0.5) * 2 * (3.5 + w * 0.55);
      p[i].x += p[i].nx * off;
      p[i].y += p[i].ny * off;
    }
    const power = 0.78 + 0.22 * rand(bucket, 0, 32);
    for (let j = 0; j < Math.min(4, Math.floor(p.length / 5)); j++) {
      const i = 1 + Math.floor(rand(bucket, j, 33) * (last - 1)), q = p[i], f = i / last;
      const side = rand(bucket, j, 34) < 0.5 ? -1 : 1, len = 9 + 13 * rand(bucket, j, 35), a = Math.min(1, f * 2) * power;
      const x1 = q.x + (q.nx * side * 0.8 - q.ny * 0.45) * len, y1 = q.y + (q.ny * side * 0.8 + q.nx * 0.45) * len;
      const x2 = x1 + (q.nx * side * 0.35 - q.ny * 0.8) * len * 0.7, y2 = y1 + (q.ny * side * 0.35 + q.nx * 0.8) * len * 0.7;
      const base = color(f, q.x);
      [[0.45, base, 0.24], [0.13, TK.mix(base, [255, 255, 255], 0.55), 0.9]].forEach(function (pen) {
        ctx.lineWidth = half * pen[0];
        ctx.strokeStyle = TK.css(pen[1], pen[2] * a);
        ctx.beginPath();
        ctx.moveTo(q.x, q.y);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      });
    }
    normals(p);
    glowBand(ctx, p, half, color, power, 0.11);
  }

  function drawFire(ctx, m, v, now, burn) {
    const dn = m.s.trail_width_dp / 4;
    const list = v.list;
    const span = Math.max(1, v.count - v.first - 1);
    const bucket = Math.floor(now / FIRE_FLICKER);
    const life = 1 - burn;
    let px = v.tail.x, py = v.tail.y;
    for (let i = v.first + 1; i < v.count; i++) {
      const f = (i - v.first) / span;
      const heat = f * f * life;
      const x = list[i].x, y = list[i].y;
      const flick = 0.75 + 0.5 * rand(bucket, i, 7);
      const col = heat > 0.5 ? TK.mix(FIRE_MID, FIRE_HOT, (heat - 0.5) * 2) : TK.mix(FIRE_COLD, FIRE_MID, heat * 2);
      ctx.strokeStyle = TK.css(col, 230 * heat / 255);
      ctx.lineWidth = (1.2 + 4.5 * heat) * dn * flick;
      line(ctx, px, py, x, y);
      if (heat > 0.12 && i % 2 === 0) {
        const rise = heat * (3 + 11 * rand(bucket, i, 8)) * dn;
        const sway = (rand(bucket, i, 9) - 0.5) * 6 * dn * heat;
        ctx.fillStyle = TK.css(col, 200 * heat / 255);
        dot(ctx, x + sway, y - rise, (1 + 3 * heat) * dn * flick);
      }
      px = x;
      py = y;
    }
    const size = dn * (0.5 + 0.5 * life);
    ctx.fillStyle = TK.css(FIRE_MID, 150 * life / 255);
    dot(ctx, px, py, (8 + 2 * rand(bucket, 0, 10)) * size);
    ctx.fillStyle = TK.css(FIRE_HOT, 230 * life / 255);
    dot(ctx, px, py, 5 * size);
    ctx.fillStyle = TK.css([255, 255, 255], life);
    dot(ctx, px, py, 2.4 * size);
    ctx.fillStyle = TK.css(FIRE_MID, 220 * life / 255);
    for (let j = 0; j < 3; j++) {
      const h = (7 + 10 * rand(bucket, j, 11)) * dn * life;
      const sx = (rand(bucket, j, 12) - 0.5) * 10 * dn;
      dot(ctx, px + sx, py - h, (1.6 + 1.6 * rand(bucket, j, 13)) * dn * life);
    }
  }

  /* ------------------------------------------------------- stopa "Kour" */

  // Chomac koure jedne barvy (tri podoby); drzi se jen par barev, duha by jinak rostla.
  const puffs = new Map();
  function puff(color, kind) {
    const key = TK.hex(color) + kind;
    if (puffs.has(key)) return puffs.get(key);
    if (puffs.size > 90) puffs.clear();
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g2 = c.getContext('2d');
    for (let i = 0; i < 16; i++) {
      const r = 96 * (0.13 + 0.13 * rand(kind, i, 21)), far = (48 - r) * rand(kind, i, 22), turn = 6.2832 * rand(kind, i, 23);
      const x = 48 + far * Math.sin(turn), y = 48 + far * Math.cos(turn);
      const g = g2.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, TK.css(color, 0.47));
      g.addColorStop(1, TK.css(color, 0));
      g2.fillStyle = g;
      g2.fillRect(0, 0, 96, 96);
    }
    puffs.set(key, c);
    return c;
  }

  // Projete klavesy se zahali kourem, ten plapola pod znaky, stoupa a rozplyne se (TraceSmoke.kt).
  function drawSmoke(ctx, m, path, t, timing) {
    const s = m.s;
    if (s.trail_extra !== 'smoke') return;
    const begin = timing ? timing.start : START, swipe = timing ? timing.swipe : SWIPE;
    const tNow = t - begin;
    if (tNow < 0) return;
    const gray = TK.mix(m.th.text, m.th.bg, 0.58), grad = TK.mode2(s, 'swipe', 'key') === 'grad';
    let seq = 0;
    ctx.save();
    samplesFor(m, path, swipe).passed.forEach(function (hit, n) {
      const order = seq++, age = (tNow - hit.first) / traceTime(s);
      if (age <= 0 || age >= 1780) return;
      const k = m.L.keys[n], cx = k.vx + k.vw / 2, cy = k.y + k.h / 2;
      const size = Math.min(k.vw, k.h) * 0.75, rise = k.h * 1.15, seed = n * 13 + 5;
      const first = s.trace_key_color === 'rainbow' ? TK.rainbow(cx / (m.W || TK.WIDTH)) : TK.col(s.trace_key_color, gray);
      const other = TK.col(s.trace_key_color2, null);
      for (let i = 0; i < 9; i++) {
        const born = i < 3 ? i * 40 : (i - 2) * 80;
        const q = (age - born) / (1300 * (1 - 0.33 * rand(seed, i, 1)));
        if (q <= 0 || q >= 1) continue;
        const f = (q - 0.14) / 0.86, a = q < 0.14 ? q / 0.14 : (1 - f) * (1 - f) * (1 + 0.6 * f);
        const x = cx + (rand(seed, i, 2) - 0.5) * size * 0.9 + Math.sin(q * 9 + i * 1.7) * size * 0.3 * q;
        const y = cy + (rand(seed, i, 3) - 0.35) * size * 0.6 - q * q * (0.55 + 0.45 * q) * rise * (0.75 + 0.5 * rand(seed, i, 4));
        const r = size * (0.5 + 0.75 * q) * (0.8 + 0.4 * rand(seed, i, 5)) * (1 + 0.1 * Math.sin(q * 15 + i * 2.3));
        const color = other && (grad ? i % 2 : TK.isSecond(s, 'swipe', 'key', order)) ? other : first;
        ctx.save();
        ctx.globalAlpha = 0.62 * a;
        ctx.translate(x, y);
        ctx.rotate(6.2832 * rand(seed, i, 7) + 1.2 * q * (i % 2 ? -1 : 1));
        ctx.drawImage(puff(TK.mix(color, [255, 255, 255], i % 3 * 0.12), i % 3), -r, -r, r * 2, r * 2);
        ctx.restore();
      }
    });
    ctx.restore();
  }

  /* ----------------------------------------------- stopa "Random linka" */

  // Dvojice projetych pismen spoji kratka carka z nahodneho mista na nahodne misto klavesy (TraceLines.kt).
  function drawLines(ctx, m, path, t, timing) {
    const s = m.s;
    if (s.trail_extra !== 'lines') return;
    const begin = timing ? timing.start : START, swipe = timing ? timing.swipe : SWIPE;
    const tNow = t - begin, visits = samplesFor(m, path, swipe).passed.visits || [], n = visits.length - 1;
    if (tNow < 0) return;
    const seed = path.seed || 0, width = m.W || TK.WIDTH, wide = 1.4 + s.trail_width_dp * 0.55, step = Math.min(60, 700 / Math.max(1, n));
    // Konec carky v jedne ose (LineTime.end): vedle sebe okraj klavesy, v prekryvu nahodne misto se sklonem.
    const edge = function (lo, size, otherLo, otherSize, inset, place, shift) {
      const from = Math.max(lo, otherLo) + inset, to = Math.min(lo + size, otherLo + otherSize) - inset;
      if (to > from) return Math.min(to, Math.max(from, from + (to - from) * place + shift));
      return lo + size / 2 < otherLo + otherSize / 2 ? lo + size - inset : lo + inset;
    };
    const own = function (value, x) { return value === 'rainbow' ? TK.rainbow(x / width) : TK.col(value, null); };
    // Mezi dvema klavesami je nejvys jedna carka, i kdyz se prst vrati.
    const joined = new Set();
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const one = visits[i].i, two = visits[i + 1].i, pair = Math.min(one, two) * 100 + Math.max(one, two);
      if (joined.has(pair)) continue;
      joined.add(pair);
      const born = tNow - visits[i + 1].t, out = (tNow - swipe) / traceTime(s) - LINE_HOLD - i * step;
      if (born < 0 || out >= LINE_OUT) continue;
      const a = m.L.keys[visits[i].i], b = m.L.keys[visits[i + 1].i];
      const px = rand(seed, i, 51), py = rand(seed, i, 52), tilt = Math.pow(2 * rand(seed, i, 53) - 1, 3) * 0.3 * b.h;
      const ix = m.L.padX + b.vw * 0.05, iy = m.L.padY + b.h * 0.05;
      const x0 = edge(a.vx, a.vw, b.vx, b.vw, ix, px, -tilt), y0 = edge(a.y, a.h, b.y, b.h, iy, py, -tilt);
      const dx = edge(b.vx, b.vw, a.vx, a.vw, ix, px, tilt) - x0, dy = edge(b.y, b.h, a.y, a.h, iy, py, tilt) - y0;
      const grown = 1 - Math.pow(1 - clamp(born / LINE_GROW), 2), gone = Math.pow(clamp(out / LINE_OUT), 2);
      const first = own(s.trace_key_color, x0 + dx / 2) || m.th.accent, other = own(s.trace_key_color2, x0 + dx / 2);
      const color = !other ? first : TK.mode2(s, 'swipe', 'key') === 'grad' ? TK.mix(first, other, rand(seed, i, 55)) : TK.isSecond(s, 'swipe', 'key', i) ? other : first;
      [[1.6, 70 / 255], [1, 1]].forEach(function (pen) {
        ctx.lineWidth = wide * pen[0];
        ctx.strokeStyle = TK.css(color, pen[1]);
        line(ctx, x0 + dx * gone, y0 + dy * gone, x0 + dx * grown, y0 + dy * grown);
      });
    }
    ctx.restore();
  }

  /* ----------------------------------------------------- cara "Kresleni" */

  function drawnStroke(ctx, m, points) {
    if (m.s.trace_key_color === 'rainbow') {
      const g = ctx.createLinearGradient(0, 0, m.W || TK.WIDTH, 0);
      for (let i = 0; i <= 15; i++) g.addColorStop(i / 15, TK.css(TK.rainbow(i / 15)));
      ctx.strokeStyle = g;
    } else {
      ctx.strokeStyle = TK.css(TK.col(m.s.trace_key_color, m.th.accent));
    }
    ctx.lineWidth = 1.5 + m.s.trail_width_dp * 1.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(function (p, i) {
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    });
    ctx.stroke();
  }

  // Dokud cara stoji, lezi na klavesach pod znaky (vraci body), jinak null.
  function drawnPoints(m, path, t, timing) {
    if (m.s.trail_extra !== 'draw') return null;
    const begin = timing ? timing.start : START, swipe = timing ? timing.swipe : SWIPE;
    const tNow = t - begin;
    if (tNow < 0 || tNow >= swipe + DRAWN_HOLD * traceTime(m.s)) return null;
    const data = samplesFor(m, path, swipe);
    return data.list.slice(0, Math.floor(Math.min(tNow, swipe) / SAMPLE_MS) + 1);
  }

  // Pak cela odjede po sve draze do klavesy Smazat a za okraj.
  function drawDrawnRide(ctx, m, path, t, timing) {
    if (m.s.trail_extra !== 'draw') return;
    const begin = timing ? timing.start : START, swipe = timing ? timing.swipe : SWIPE;
    const ride = (t - begin - swipe - DRAWN_HOLD * traceTime(m.s)) / DRAWN_RIDE;
    if (ride < 0 || ride >= 1) return;
    const list = samplesFor(m, path, swipe).list;
    const key = m.L.keys.find(function (k) { return k.kind === 'back'; }) || m.L.keys[m.L.keys.length - 1];
    const x = key.vx + key.vw / 2, y = key.y + key.h / 2, width = m.W || TK.WIDTH;
    const beyond = 1.5 + m.s.trail_width_dp * 1.1 + 8;
    const route = list.concat([{ x: x, y: y }, { x: x > width / 2 ? width + beyond : -beyond, y: y }]);
    let own = 0, total = 0;
    for (let i = 1; i < route.length; i++) {
      const seg = Math.hypot(route[i].x - route[i - 1].x, route[i].y - route[i - 1].y);
      total += seg;
      if (i < list.length) own += seg;
    }
    ctx.save();
    ctx.setLineDash([own, total + own]);
    ctx.lineDashOffset = -ease(ride) * total;
    drawnStroke(ctx, m, route);
    ctx.restore();
  }

  /* --------------------------------------------------- po uspesnem slove */

  // Styl "Text" (drawFly): pismena vyleti z klaves, slozi slovo, to vyskoci, problikne, vrati velikost a zmizi.
  function drawGhost(ctx, m, path, after) {
    const s = m.s, by = doneTime(s);
    if (after < 0 || after >= FLY_MS + (FLY_HOLD + FLY_FADE) * by) return;
    const color = TK.col(s.glow_color, m.th.accent);
    const color2 = TK.col(s.glow_color2, color);
    const width = m.W || TK.WIDTH;
    const word = (path.word !== undefined ? path.word : m.word || SUGGEST[1]).split('');
    const startSize = 19 * s.key_text_percent / 100;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Slovo plynule meni velikost, tak at se pismena nezaokrouhluji na cele body.
    ctx.textRendering = 'geometricPrecision';
    let endSize = startSize * 1.6;
    ctx.font = TK.fontCss(s, s.label_weight, endSize);
    let widths = word.map(function (c) { return ctx.measureText(c).width; });
    let total = widths.reduce(function (a, b) { return a + b; }, 0);
    if (total > width * 0.92) {
      const shrink = width * 0.92 / total;
      endSize *= shrink;
      widths = widths.map(function (w) { return w * shrink; });
      total = width * 0.92;
    }
    const popScale = Math.min(1.5, Math.max(1, width * 0.98 / total));
    const e = 1 - Math.pow(1 - clamp(after / FLY_MS), 2);
    let pop = 0;
    if (after > FLY_MS) {
      const pt = after - FLY_MS;
      pop = pt < FLY_POP ? pt / FLY_POP : Math.pow(1 - clamp((pt - FLY_POP) / (FLY_HOLD - FLY_POP)), 2);
    }
    const scale = 1 + (popScale - 1) * pop;
    const size = (startSize + (endSize - startSize) * e) * scale;
    const alpha = after < FLY_MS + FLY_HOLD * by ? 1 : clamp(1 - (after - FLY_MS - FLY_HOLD * by) / (FLY_FADE * by));
    const half = total * popScale / 2;
    const at = s.word_x === undefined ? 0.5 : Number(s.word_x);
    const center = half * 2 >= width ? width / 2 : Math.min(width - half, Math.max(half, width * at));
    const landY = Math.max(m.L.bar / 2, (Number(s.word_y) || 0) * m.L.height);
    const flash = TK.luminance(color) > 0.6 ? [255, 45, 85] : [255, 230, 0];
    const own = TK.col(s.passed_char_outline_color, null) || (s.char_outline ? TK.col(s.char_outline_color, m.th.accent) : null);
    const rainbowOwn = !s.passed_char_outline_color && s.char_outline && s.char_outline_color === 'rainbow';
    ctx.font = TK.fontCss(s, s.label_weight, size);
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.14;
    let x = center - total / 2;
    word.forEach(function (c, i) {
      const k = m.L.keys[path.stops[i].i];
      const to = x + widths[i] / 2;
      x += widths[i];
      const tx = center + (to - center) * scale;
      const px = k.vx + k.vw / 2 + (tx - k.vx - k.vw / 2) * e;
      const py = k.y + k.h / 2 + (landY - k.y - k.h / 2) * e;
      const f = word.length > 1 ? i / (word.length - 1) : 0;
      let body = color;
      if (s.glow_color === 'rainbow') body = TK.rainbow(f);
      else if (s.glow_color2) {
        const other = s.glow_color2 === 'rainbow' ? TK.rainbow(f) : color2;
        body = TK.mode2(s, 'done', 'key') === 'grad' ? TK.mix(color, other, f) : TK.isSecond(s, 'done', 'key', i) ? other : color;
      }
      ctx.strokeStyle = own ? TK.css(rainbowOwn ? TK.rainbow(f) : own, alpha) : TK.css([0, 0, 0], 0.6 * alpha);
      ctx.fillStyle = TK.css(TK.mix(body, flash, pop), alpha);
      // Nepatrne natoceni vypne zarovnani ucari na cele body displeje, jinak letici pismena cukaji nahoru a dolu.
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(0.001);
      ctx.strokeText(c, 0, 0);
      ctx.fillText(c, 0, 0);
      ctx.restore();
    });
    ctx.restore();
  }

  // All Stars: kolem kazde hvezdy obleti kus klavesy par malych hvezdicek, vzdaluji se a hasnou.
  function drawSparks(ctx, m, path, after) {
    const s = m.s, width = m.W || TK.WIDTH;
    if (s.glow_style !== 'stars' || s.swipe_glow === false || after < 0) return;
    path.stops.forEach(function (stop, n) {
      const t = (after - n * STAR_STEP) / Math.min(1, doneTime(s));
      if (t <= 0 || t >= starMs(1)) return;
      const k = m.L.keys[stop.i], cx = k.vx + k.vw / 2, cy = k.y + k.h / 2, size = Math.min(k.vw, k.h) / 2, seed = (path.seed || 0) + n * 31;
      const second = TK.isSecond(s, 'done', 'key', n) ? TK.col(s.glow_color2, null) : null;
      const base = s.glow_color === 'rainbow' ? TK.rainbow(n / Math.max(1, path.stops.length - 1)) : second || TK.col(s.glow_color, m.th.accent);
      for (let i = 0; i < SPARKS; i++) {
        const q = (t - 90 - i * 22) / (1400 - SPARKS * 22);
        if (q <= 0 || q >= 1) continue;
        const turn = i % 2 ? -1 : 1, angle = 2 * Math.PI * (i + rand(seed, i, 41)) / SPARKS + turn * 1.1 * q;
        const far = size * (0.9 + (0.8 + 0.7 * rand(seed, i, 42)) * (1 - (1 - q) * (1 - q)));
        const big = size * (0.13 + 0.11 * rand(seed, i, 43)) * Math.min(1, q * 6) * (1 - q * q * 0.6);
        ctx.fillStyle = TK.css(TK.mix(base, [255, 255, 255], 0.25 + 0.55 * rand(seed, i, 44)), Math.min(1, 2.2 * (1 - q)));
        TK.star(ctx, cx + far * Math.cos(angle), cy + far * Math.sin(angle), big, turn * 3.49 * q);
        ctx.fill();
      }
    });
  }

  // Vlnka na klavese, pres kterou prst prave projel (startRipple, 450 ms).
  function drawRipples(ctx, m, path, t, timing) {
    const s = m.s;
    if (s.trail_extra === 'off' || s.trail_extra === 'draw' || s.trail_extra === 'smoke' || s.trail_extra === 'lines') return;
    const begin = timing ? timing.start : START, swipe = timing ? timing.swipe : SWIPE;
    const tNow = t - begin;
    if (tNow < 0) return;
    const solid = (s.trail_style !== 'fire' && TK.col(s.trail_color, null)) || m.th.accent;
    samplesFor(m, path, swipe).passed.forEach(function (hit, i) {
      const q = (tNow - hit.first) / 450;
      const tl = q / 0.6;
      if (q < 0 || tl <= 0 || tl >= 1) return;
      const k = m.L.keys[i];
      const x = k.vx + m.L.padX, y = k.y + m.L.padY, w = k.vw - m.L.padX * 2, h = k.h - m.L.padY * 2;
      const color = s.trail_color === 'rainbow' && s.trail_style !== 'fire' ? TK.rainbow((x + w / 2) / (m.W || TK.WIDTH)) : solid;
      const max = Math.hypot(w, h) * 0.8, radius = tl * max, band = 0.2 * max;
      const alpha = Math.min(1, (1 - tl) * (1 - tl) * 1.4);
      const g = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.max(0, radius - band), x + w / 2, y + h / 2, radius + band);
      g.addColorStop(0, TK.css(color, 0));
      g.addColorStop(0.5, TK.css(color, alpha));
      g.addColorStop(1, TK.css(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
    });
  }

  // Po uznanem slove se z cary rozletí jiskry (BurstFx: 32 bodu, 800 ms).
  function drawBurst(ctx, m, path, after, timing) {
    const s = m.s;
    if (!s.swipe_trail || path.quiet || after < 0 || after >= 800) return;
    const list = samplesFor(m, path, timing ? timing.swipe : SWIPE).list;
    const first = Math.max(0, list.length - 56), n = list.length - first;
    if (n < 2) return;
    const c1 = (s.trail_style !== 'fire' && TK.col(s.trail_color, null)) || m.th.accent;
    const c2 = TK.col(s.trail_color2, null) || TK.mix(c1, [255, 255, 255], 0.6);
    for (let i = 0; i < 32; i++) {
      const p = list[first + Math.floor(i * (n - 1) / 31)];
      const delay = rand(i, 1, 0) * 70, life = 320 + rand(i, 2, 1) * 420;
      const q = (after - delay) / life;
      if (q <= 0 || q >= 1) continue;
      const angle = rand(i, 3, 2) * Math.PI * 2, reach = 14 + 40 * rand(i, 4, 3);
      const e = 1 - (1 - q) * (1 - q);
      const x = p.x + Math.cos(angle) * reach * e, y = p.y + Math.sin(angle) * reach * e + 26 * q * q;
      const r = (1 + 2.4 * rand(i, 5, 4)) * (1 - 0.7 * q);
      const from = s.trail_color === 'rainbow' && s.trail_style !== 'fire' ? TK.rainbow(p.x / (m.W || TK.WIDTH)) : c1;
      let color = TK.mix(from, c2, (i * 0.37) % 1);
      if (i % 4 === 0) color = TK.mix(color, [255, 255, 255], 0.6);
      const alpha = 1 - q * q;
      ctx.fillStyle = TK.css(color, alpha / 2);
      dot(ctx, x, y, r);
      ctx.fillStyle = TK.css(color, alpha);
      dot(ctx, x, y, r * 0.72);
    }
  }

  /** Jeden snimek tahu: klavesnice, radek nahore (`bar`), ocas a efekty; `extra` = dalsi efekty klaves (zkouska psani). */
  // Stav klavesy ze starsiho a novejsiho tahu: novejsi ma prednost, ale rozjeta animace slova dobehne.
  function blend(old, e) {
    if (!e) return old;
    const out = Object.assign({}, old, e);
    if ((old.done || 0) > (e.done || 0)) { out.done = old.done; out.doneFill = old.doneFill; out.doneColor = old.doneColor; out.odd = old.odd; }
    if (old.star && old.star > (e.star || 0)) { out.star = old.star; out.shape = old.shape; out.sx = old.sx; out.sy = old.sy; }
    if (old.turn !== undefined) { out.turn = old.turn; out.textColor = old.textColor; out.textA = old.textA; }
    if (old.rot !== undefined) { out.rot = old.rot; out.textColor = old.textColor; out.textA = old.textA; }
    if (old.fill && (!e.fill || old.fill.p * old.fill.a > e.fill.p * e.fill.a)) out.fill = old.fill;
    if (old.pixels && (!e.pixels || old.pixels.p * old.pixels.a > e.pixels.p * e.pixels.a)) out.pixels = old.pixels;
    if (old.shift !== undefined || e.shift !== undefined) out.shift = Math.abs(old.shift || 0) > Math.abs(e.shift || 0) ? old.shift : e.shift;
    return out;
  }

  /**
   * Jeden snimek tahu. `older` = drivejsi tahy, ktere jeste dobihaji: { path, t, timing } od nejstarsiho.
   * timing.lineSkip: o kolik driv odjede cara Kresleni, timing.wordSkip: o kolik driv zmizi letici slovo.
   */
  function scene(ctx, m, path, t, timing, bar, extra, older) {
    const runs = (older || []).concat({ path: path, t: t, timing: timing });
    const lines = [];
    let fx = new Map();
    runs.forEach(function (run) {
      const line = drawnPoints(m, run.path, run.t + (run.timing && run.timing.lineSkip || 0), run.timing);
      if (line) lines.push(line);
      const next = effects(m, run.path, run.t, run.timing);
      fx.forEach(function (e, i) { next.set(i, blend(e, next.get(i))); });
      fx = next;
    });
    if (extra) extra.forEach(function (e, i) { fx.set(i, Object.assign({}, e, fx.get(i))); });
    TK.draw(ctx, m, fx, lines.length > 0 && function () { lines.forEach(function (line) { drawnStroke(ctx, m, line); }); },
      m.s.trail_extra === 'smoke' && function () { runs.forEach(function (run) { drawSmoke(ctx, m, run.path, run.t, run.timing); }); });
    runs.forEach(function (run) { drawRipples(ctx, m, run.path, run.t, run.timing); });
    bar();
    runs.forEach(function (run) {
      const time = run.timing, after = run.t - (time ? time.start + time.swipe : START + SWIPE);
      drawSparks(ctx, m, run.path, after);
      drawLines(ctx, m, run.path, run.t, time);
      drawDrawnRide(ctx, m, run.path, run.t + (time && time.lineSkip || 0), time);
      drawTrail(ctx, m, run.path, run.t, time);
      drawBurst(ctx, m, run.path, after, time);
      if (m.s.glow_style === 'ghost') drawGhost(ctx, m, run.path, after + (time && time.wordSkip || 0));
    });
  }

  // Zacal dalsi tah: stojici cara se hned rozjede pryc. Vraci lineSkip pro tah s casem `t`.
  function leaveLine(t, swipe, s) { return Math.max(0, swipe + DRAWN_HOLD * traceTime(s) - t); }
  // Doletelo dalsi slovo: predchozi doleti, problikne a zacne mizet. Vraci wordSkip.
  function leaveWord(after, s) { return Math.max(0, FLY_MS + FLY_HOLD * doneTime(s) - Math.max(after, FLY_MS + FLY_POP)); }

  TK.anim = { buildPath: buildPath, pointAt: pointAt, scene: scene, livePath: livePath, isLetter: isLetter, joinTail: joinTail, leaveLine: leaveLine, leaveWord: leaveWord, longer: longer };

  function frame(ctx, m, path, t) {
    scene(ctx, m, path, t, null, function () {
      let words = null;
      if (t >= START + SWIPE) words = SUGGEST;
      else if (t > START + SWIPE * 0.55) words = ['', 'kláves…', ''];
      else if (t > START + SWIPE * 0.2) words = ['', 'kl…', ''];
      TK.drawBar(ctx, m, words);
    });
  }

  /* ------------------------------------------------------- ziva karta */

  // Karta hraje jen kdyz je videt a neprekryva ji otevrene okno; po odstraneni ze stranky se vse uvolni.
  const cards = new Set();
  let onScreen = null, changes = null;

  function syncCard(card) {
    const open = document.querySelectorAll('dialog[open]');
    const covered = open.length > 0 && !Array.prototype.some.call(open, function (d) { return d.contains(card.canvas); });
    const run = card.visible && !covered;
    if (run && !card.player) card.player = TK.play(card.canvas, card.raw);
    else if (!run && card.player) {
      card.player.stop();
      card.player = null;
    }
  }

  function dropCard(card) {
    if (card.player) card.player.stop();
    card.player = null;
    onScreen.unobserve(card.canvas);
    if (card.canvas._resize) card.canvas._resize.disconnect();
    card.canvas._card = null;
    cards.delete(card);
    if (cards.size) return;
    onScreen.disconnect();
    changes.disconnect();
    onScreen = changes = null;
  }

  function checkCard(card) {
    if (card.canvas.isConnected) {
      card.seen = true;
      syncCard(card);
    } else if (card.seen) {
      dropCard(card);
    }
  }

  function watchCards() {
    onScreen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        const card = entry.target._card;
        if (!card) return;
        card.visible = entry.isIntersecting && entry.intersectionRatio >= 0.24;
        checkCard(card);
      });
    }, { threshold: [0, 0.25] });
    changes = new MutationObserver(function () { cards.forEach(checkCard); });
    changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
  }

  /** Nahled do karty, ktery hraje ukazku tahu; bez animaci zustane nehybny. */
  TK.liveCard = function (raw, label) {
    const canvas = TK.card(raw, label);
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || !window.IntersectionObserver || !window.MutationObserver) return canvas;
    if (!onScreen) watchCards();
    const card = { canvas: canvas, raw: raw, visible: false, seen: false, player: null };
    canvas._card = card;
    cards.add(card);
    onScreen.observe(canvas);
    return canvas;
  };

  /** Spusti smycku ukazky na platne; vraci { replay, stop, seek }. */
  TK.play = function (canvas, raw, offset) {
    const m = TK.model(raw);
    const path = buildPath(m), cycle = CYCLE + longer(m.s);
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let start = null, id = 0, running = true, manual = false;
    canvas.style.aspectRatio = TK.WIDTH + ' / ' + m.L.height;

    function tick(now) {
      if (!running) return;
      if (start === null) start = now - (offset || 0);
      let t = (now - start) % cycle;
      // Bez animaci: jeden nehybny snimek, prehraje se jen na tlacitko.
      if (still && !manual) t = START + SWIPE + 800;
      const ctx = TK.fit(canvas, m);
      if (ctx) frame(ctx, m, path, t);
      if (still && manual && now - start >= cycle - 50) manual = false;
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

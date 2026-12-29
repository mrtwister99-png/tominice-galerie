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
  const TAP_STEP = 430, TAP_REST = 3600;
  const START = 400, SWIPE = 2100, END = START + SWIPE, SWIPE_CYCLE = 8200;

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
      s: s, th: m.th, W: SIDE, word: WORD, rb: m.rb,
      L: { keys: keys, rowH: KEY_H, unit: KEY_W, bar: BAR, height: SIDE, rowTops: [BAR], padX: s.key_gap_dp / 2, padY: Math.min(s.row_gap_dp / 2, 4) }
    };
  }

  // Barva i-teho pismene uspesneho slova: stejne barvy jako po tahu v aplikaci.
  function successColor(s, i, n) {
    const f = n > 1 ? i / (n - 1) : 0;
    const text = s.glow_style !== 'ghost' && s.passed_text_color;
    const first = text ? s.passed_text_color : s.glow_color;
    const other = text ? s.passed_text_color2 : s.glow_color2;
    if (first === 'rainbow') return TK.rainbow(f);
    const one = TK.col(first, TK.col(s.accent_color, [0, 128, 255]));
    const two = other === 'rainbow' ? TK.rainbow(f) : TK.col(other, null);
    if (!two) return one;
    const part = text ? 'text' : 'key';
    return TK.mode2(s, 'done', part) === 'grad' ? TK.mix(one, two, f) : TK.isSecond(s, 'done', part, i) ? two : one;
  }

  function wordBar(ctx, m, text, done, success) {
    if (!text) return;
    ctx.font = (done ? '700 ' : '500 ') + '14px Roboto, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (success && m.s.swipe_glow !== false) {
      let x = SIDE / 2 - ctx.measureText(text).width / 2;
      ctx.textAlign = 'left';
      text.split('').forEach(function (c, i) {
        ctx.fillStyle = TK.css(successColor(m.s, i, text.length));
        ctx.fillText(c, x, BAR / 2 + 1);
        x += ctx.measureText(c).width;
      });
      return;
    }
    ctx.fillStyle = TK.css(done ? m.th.barAccent : m.th.barText);
    ctx.fillText(text, SIDE / 2, BAR / 2 + 1);
  }

  /* ----------------------------------------------------------------- klepani */

  // Casy a vzorce odpovidaji aplikaci: TapEffects.kt, KeyboardDrawKey.kt, TapGlitch.kt, TapCut.kt, TapPaint.kt, KeyboardSprings.kt, TapShape.kt.
  const WHITE = [255, 255, 255];
  const PAINTS = ['#0080FF', '#FF5100', '#6A02E8', '#22C55E', '#FFD60A', '#EC4899'];
  const PRESS_HOLD = 170;

  function rnd(a, b) {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function smooth(q) { q = clamp(q); return q * q * (3 - 2 * q); }
  function overshoot(q) { const x = clamp(q) - 1; return 1 + 2.70158 * x * x * x + 1.70158 * x * x; }
  function textOn(c) { return TK.luminance(c) > 0.6 ? [21, 21, 26] : WHITE; }
  function unit(c) { return [c[0] / 255, c[1] / 255, c[2] / 255]; }
  function rainbow(t) { return TK.rainbow(t); }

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

  // Barva efektu a druha barva pro klepnuti `i` (nextNeon / secondNeon).
  function mainColor(m, value, i) {
    return value === 'rainbow' ? rainbow(rnd(i, 31)) : TK.col(value, TK.col('#0080FF'));
  }
  function secondColor(m, i) {
    const v = m.s.neon_color2;
    return v === 'rainbow' ? rainbow(rnd(i, 37)) : TK.col(v, null);
  }
  // Dve barvy uvnitr jedne klavesy (prechod shora dolu) jen u Neonu, Gumy a Tvaru bez volby "dalsi klavesa".
  function isGradient(m, effect) {
    return (effect === 'neon' || effect === 'rubber' || effect === 'shape') && TK.mode2(m.s, 'tap', 'key') === 'grad' && !!TK.col(m.s.neon_color2, null);
  }
  function tapColor(m, i, effect) {
    const first = mainColor(m, effect === 'none' ? m.s.tap_key_color : m.s.neon_color, i);
    const second = secondColor(m, i);
    if (!second || effect === 'orbit' || isGradient(m, effect)) return first;
    const useSecond = effect === 'glitch' ? rnd(i, 41) < 0.5 : TK.mode2(m.s, 'tap', 'key') === 'rand' ? TK.isSecond(m.s, 'tap', 'key', i) : i % 2 === 0;
    return useSecond ? second : first;
  }

  function paintColor(m, j, seed) {
    const value = m.s['paint_color' + (j + 1)];
    return value === 'rainbow' ? rainbow((seed + j * 0.17) % 1) : TK.col(value, TK.col(PAINTS[j]));
  }

  // Sila barev znaku a obrysu po klepnuti (tapEnvelope): drzi 55 % delky efektu a mizi spolecne s nim.
  function timeline(t, total) { return 1 - smooth((t / total - 0.55) / 0.45); }
  const TAP_LENGTH = { glitch: 355 * 1.8, ghost: 1870, pop: 830 * 1.8, cut: 920 * 1.8, plasma: 1700 };

  // Zmeny samotne klavesy (vypln, znak, meritko) podle efektu; `age` = cas od klepnuti.
  // `seq` = seminko nahody a stridani barev (vychozi cislo klavesy), `hold` = jak dlouho drzel prst (Infinity = porad).
  function tapKey(base, i, age, effect, seq, hold) {
    const n = seq === undefined ? i : seq;
    const k0 = base.L.keys[i];
    const m = TK.local(base, k0.x + k0.w / 2);
    const s = m.s;
    const down = Math.max(PRESS_HOLD, hold || 0);
    const press = age < down ? Math.min(1, age / 80) : Math.pow(1 - Math.min(1, (age - down) / 140), 2);
    const e = { scale: 1 - 0.04 * press, seq: n };
    // Cas s nastavenou dobou barev; bez efektu drzi barvy znaku a obrysu 2,5 s a zhasnou.
    const by = s.tap_time_percent / 100, clock = age / by;
    const colored = !!(s.tap_text_color || s.outline_tap_color || s.tap_text_color2 || s.outline_tap_color2 ||
      s.tap_char_outline_color || s.tap_digit_char_outline_color || s.tap_hint_color);
    if (colored) e.tap = effect === 'orbit' ? 1 - smooth((clock - 2825) / 325) : TAP_LENGTH[effect] ? timeline(clock, TAP_LENGTH[effect]) : clamp(1 - (clock - 2500) / 400);

    let neon = 0, color = null, paint = null;
    if (effect === 'neon' || effect === 'rubber' || effect === 'shape' || (effect === 'none' && s.tap_key_color)) {
      neon = clamp(1 - clock / 1800);
      if (colored) e.tap = neon;
      color = tapColor(m, n, effect);
      if (neon > 0) { e.textColor = textOn(color); e.textA = neon; }
      if (effect === 'rubber') {
        // Guma: zmacknuti pod prstem a po pusteni tlumeny kmit (KeyboardSprings.kt).
        const t = age - Math.max(70, hold === undefined ? 130 : hold);
        const q = 1 - Math.min(1, age / 70);
        const v = t < 0 ? 1 - q * q : t < 1300 ? Math.exp(-t / 260) * Math.cos(2 * Math.PI * t / 380) * (1 - t / 1300) : 0;
        e.scale = 1;
        e.sx = 1 + 0.13 * v;
        e.sy = 1 - 0.3 * v;
      } else if (effect === 'shape') {
        // Tvary: promena, vydrz a navrat (TapShape.kt); sousedni klepnuti maji vzdy jiny tvar.
        const t = age - Math.max(760, hold === undefined ? 260 : hold);
        const v = t < 0 ? overshoot(age / 260) : 1 - smooth(t / 700);
        if (v !== 0) e.shape = { kind: (n % 8 + 8) * 3 % 8, a: v, wide: k0.kind === 'space' };
      }
    } else if (effect === 'paint') {
      const stay = (3000 + rnd(n, 3) * 4500) * by;
      const a = age < stay ? 1 : 1 - smooth((age - stay) / (1500 * by));
      if (colored) e.tap = a;
      const count = s.paint_more ? 6 : 3, seed = rnd(n, 1);
      if (a > 0) {
        paint = { p: clamp(age / 420), a: a, seed: seed, c1: paintColor(m, n % count, seed), c2: paintColor(m, (n + 1) % count, seed) };
        e.textColor = textOn(paint.c1);
        e.textA = a;
      }
    } else if (effect === 'pop') {
      age /= 1.8;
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
    } else if (effect === 'cut' && age < 920 * 1.8) {
      age /= 1.8;
      const born = age < 560 ? 0 : overshoot((age - 560) / 360);
      e.scale *= born;
      e.labelScale = born;
      e.labelAlpha = clamp(born);
    }

    // Vypln klavesy: stisk, Neon a Barvy (pod obrysem a znakem).
    e.under = function (ctx, k) {
      e.area = k;
      if (e.shape) TK.shapePath(ctx, k.x, k.y, k.w, k.h, k.r, e.shape);
      else box(ctx, k.x, k.y, k.w, k.h, k.r);
      if (press > 0) {
        ctx.fillStyle = TK.css(TK.mix(m.th.key, m.th.text, m.th.light ? 0.16 : 0.22), press);
        ctx.fill();
      }
      if (neon > 0) {
        if (isGradient(m, effect)) {
          const dir = s.tap_key_grad_dir, flat = dir === 'left' || dir === 'right', back = dir === 'bottom' || dir === 'right';
          const x0 = flat && back ? k.x + k.w : k.x, y0 = !flat && back ? k.y + k.h : k.y;
          const g = ctx.createLinearGradient(x0, y0, flat ? 2 * k.x + k.w - x0 : k.x, flat ? k.y : 2 * k.y + k.h - y0);
          g.addColorStop(0, TK.css(color, neon));
          g.addColorStop(1, TK.css(TK.col(s.neon_color2, color), neon));
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = TK.css(color, neon);
        }
        ctx.fill();
      }
      if (paint) {
        const d = ctx.getTransform().a, w = k.w * d, h = k.h * d;
        TK.shader(ctx, 'paint', k.x, k.y, k.w, k.h, 0, 0, {
          size: [w, h], rad: k.r * d, p: paint.p, a: paint.a, seed: paint.seed, c1: unit(paint.c1), c2: unit(paint.c2)
        });
      }
    };

    // Obvod a Plazma: pres obrys, pod znakem.
    if (effect === 'orbit' && clock < 3150) {
      const prog = smooth((clock - 325) / 1250) * (1 - smooth((clock - 1825) / 1000));
      e.over = function (ctx, k) {
        if (prog <= 0.005) return;
        const d = ctx.getTransform().a, c1 = tapColor(m, n, effect);
        const sw = Math.max(Number(s.outline_width_dp) || 2, 1) + 2;
        TK.shader(ctx, 'orbit', k.x, k.y, k.w, k.h, 0, 0, {
          size: [k.w * d, k.h * d], pad: 0, rad: k.r * d, sw: sw * d, a: 1, start: rnd(n, 5), prog: prog,
          c1: unit(c1), c2: unit(secondColor(m, n) || TK.mix(c1, WHITE, 0.5))
        });
      };
    } else if (effect === 'plasma' && clock < 1700) {
      e.over = function (ctx, k) {
        const d = ctx.getTransform().a, c1 = tapColor(m, n, effect);
        let c2 = secondColor(m, n);
        if (!c2) c2 = TK.mix(c1, WHITE, 0.55);
        else if (c1.join() === c2.join()) c2 = mainColor(m, s.neon_color, n);
        ctx.save();
        box(ctx, k.x, k.y, k.w, k.h, k.r);
        ctx.clip();
        TK.shader(ctx, 'plasma', k.x, k.y, k.w, k.h, 0, 0, {
          size: [k.w * d, k.h * d], t: clock / 1700, seed: [0.15 + rnd(n, 1) * 0.7, 0.15 + rnd(n, 2) * 0.7],
          c1: unit(c1), c2: unit(c2)
        });
        ctx.restore();
      };
    }
    return e;
  }

  // Jiskry a kusy klavesy efektu Vybuch: polohy castic jako PopFx v aplikaci, kresli je jeho shader.
  function popSparks(ctx, m, i, age, cx, cy, hw, hh, color) {
    const d = ctx.getTransform().a, seed = rnd(i, 7) * Math.PI * 2 * 1000, turn = Math.PI * 2;
    const H = hh * d, W2 = hw * d;
    const hash = function (n) {
      const v = Math.sin(n * 12.9898 + seed * 0.731) * 43758.5453;
      return v - Math.floor(v);
    };
    const sp = new Float32Array(72), ch = new Float32Array(28), cb = new Float32Array(28);
    for (let j = 0; j < 18; j++) {
      const delay = hash(j * 1.7 + 0.1) * 90, life = 260 + hash(j * 2.3 + 1) * 480, q = (age - delay) / life;
      if (q <= 0 || q >= 1) continue;
      const angle = hash(j * 3.1 + 2) * turn + (hash(j * 5.3 + 4) - 0.5) * 1.6 * q;
      const reach = H * (0.9 + 2.4 * hash(j * 7.9 + 3)), ease = 1 - (1 - q) * (1 - q);
      sp.set([Math.cos(angle) * reach * ease, Math.sin(angle) * reach * ease + H * 0.9 * q * q,
        (1 + 3.2 * hash(j * 9.7 + 5)) * d * (1 - 0.7 * q), 1 - q * q], j * 4);
    }
    const cq = age / 460, chunkAlpha = cq < 1 ? 1 - cq : 0;
    if (chunkAlpha > 0) {
      const ease = 1 - (1 - cq) * (1 - cq);
      for (let j = 0; j < 7; j++) {
        const angle = (j + hash(j * 2.9 + 6)) * (turn / 7), reach = H * (1.4 + 1.6 * hash(j * 4.1 + 7));
        const rot = 2 * turn * (hash(j * 6.7 + 9) - 0.5) * cq;
        const bw = W2 * (0.22 + 0.2 * hash(j * 8.3 + 8)), bh = H * (0.3 + 0.25 * hash(j * 3.3 + 10));
        const out = Math.sqrt(bw * bw + bh * bh) + d;
        ch.set([Math.cos(angle) * reach * ease, Math.sin(angle) * reach * ease + H * 0.8 * cq * cq, Math.cos(rot), Math.sin(rot)], j * 4);
        cb.set([bw, bh, out * out, 0], j * 4);
      }
    }
    const side = hh * 4.3;
    TK.shader(ctx, 'pop', cx - side, cy - side, side * 2, side * 2, -side * d, -side * d, {
      'sp[0]': sp, 'ch[0]': ch, 'cb[0]': cb, ca: chunkAlpha, dens: d, rad: Math.max(0, Math.min(m.s.key_radius_dp, hw, hh)) * d,
      c1: unit(color), c2: unit(m.th.key)
    });
  }

  // Dve pulky klavesy se znakem se rozleti, padaji a miznou (drawCutHalves). `q` = 0..1.
  function cutHalves(ctx, m, k, i, q, cx, cy, hw, hh, filled) {
    const s = m.s;
    const ease = q * q, reach = hw * 0.9 * q, fall = hh * 2.2 * ease;
    const tilt = rnd(i, 4) * Math.PI * 2;
    const big = (hw + hh) * 2;
    const outlined = !!s.char_outline;
    [-1, 1].forEach(function (dir) {
      ctx.save();
      ctx.globalAlpha = 1 - ease;
      ctx.translate(cx + Math.cos(tilt) * reach * dir, cy + Math.sin(tilt) * reach * dir + fall);
      ctx.rotate(dir * 18 * q * Math.PI / 180);
      ctx.rotate(tilt);
      ctx.beginPath();
      ctx.rect(dir < 0 ? -big : 0, -big, big, big * 2);
      ctx.clip();
      ctx.rotate(-tilt);
      if (filled) {
        box(ctx, -hw, -hh, hw * 2, hh * 2, s.key_radius_dp);
        ctx.fillStyle = TK.css(m.th.key);
        ctx.fill();
      }
      ctx.font = TK.fontCss(s, s.label_weight, 19 * s.key_text_percent / 100);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (outlined) {
        ctx.strokeStyle = TK.css(TK.col(s.char_outline_color, m.th.accent));
        ctx.lineWidth = 2.5;
        ctx.lineJoin = 'round';
        ctx.strokeText(k.c || '', 0, 0);
      }
      ctx.fillStyle = TK.css(m.th.text);
      ctx.fillText(k.c || '', 0, 0);
      ctx.restore();
    });
  }

  // Co se kresli pres klavesy: Glitch, Duch, Vybuch a pulky Rezu.
  function tapOver(ctx, base, k, i, age, effect, e, seq) {
    const n = seq === undefined ? i : seq;
    // Glitch, Vybuch a Rez bezi zpomalene stejne jako v aplikaci (slowed).
    if (effect === 'glitch' || effect === 'pop' || effect === 'cut') age /= 1.8;
    const m = TK.local(base, k.x + k.w / 2);
    const s = m.s;
    const hw = k.w / 2 - m.L.padX, hh = k.h / 2 - m.L.padY;
    const cx = k.x + k.w / 2, cy = k.y + k.h / 2;
    const r = s.key_radius_dp;
    ctx.save();
    if (effect === 'glitch') {
      const count = 2 + Math.floor(rnd(n, 1) * 3);
      const flash = Math.floor(age / 100);
      if (flash < count && age - flash * 100 < 55) {
        const angle = (30 + rnd(n, flash + 2) * 147) * (rnd(n, flash + 9) < 0.5 ? 1 : -1) * Math.PI / 180;
        const shift = 0.04 + rnd(n, flash + 17) * 0.18, dir = rnd(n, flash + 23) * Math.PI * 2;
        const width = Math.max(1, Number(s.outline_width_dp) || 2), ins = width / 2;
        const radius = Math.max(0, Math.min(r, hw, hh) - ins), iw = Math.max(0, hw - ins), ih = Math.max(0, hh - ins);
        ctx.lineWidth = width;
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        box(ctx, -iw, -ih, iw * 2, ih * 2, radius);
        ctx.strokeStyle = TK.css(m.th.key.map(function (v) { return 255 - v; }));
        ctx.stroke();
        ctx.rotate(-angle);
        box(ctx, Math.cos(dir) * shift * hw * 2 - iw, Math.sin(dir) * shift * hh * 2 - ih, iw * 2, ih * 2, radius);
        ctx.strokeStyle = TK.css(tapColor(m, n * 5 + flash, effect));
        ctx.stroke();
      }
    } else if (effect === 'ghost') {
      // Dva pulzy po sobe, kazdy nahodne v jedne z obou barev.
      const clock = age / (s.tap_time_percent / 100), second = clock >= 970;
      const q = (second ? clock - 970 : clock) / 900;
      if (q < 1 && age >= 0) {
        const main = mainColor(m, s.neon_color, n), other = secondColor(m, n) || main;
        const colored = rnd(n, second ? 53 : 47) < 0.5;
        const d = ctx.getTransform().a, pad = 18;
        const w = (hw + pad) * 2, h = (hh + pad) * 2;
        TK.shader(ctx, 'ghost', cx - hw - pad, cy - hh - pad, w, h, 0, 0, {
          size: [w * d, h * d], pad: pad * d, rad: Math.max(0, Math.min(r, hw, hh)) * d, q: q, dens: d,
          c: unit(colored ? other : main)
        });
      }
    } else if (effect === 'pop' && age < 830) {
      popSparks(ctx, m, n, age, cx, cy, hw, hh, tapColor(m, n, effect));
    } else if (effect === 'cut' && age < 420) {
      const filled = !!(s.custom_key || s.theme !== 'custom' || s.key_color2);
      cutHalves(ctx, m, k, n, age / 420, cx, cy, hw, hh, filled);
    }
    ctx.restore();
  }

  function effectOf(s) { return s.key_glow === false ? 'none' : s.tap_effect || 'neon'; }

  // Bublina s pismenem nad stisknutou klavesou; `radius` = velikost (ctverecky 13).
  function bubble(ctx, m, k, radius) {
    const s = m.s, size = radius || 13;
    const bx = k.x + k.w / 2, by = Math.max(size, k.y - size + 3);
    const bg = TK.col(TK.local(m, bx).s.popup_color, TK.mix(m.th.key, [128, 128, 128], 0.35));
    ctx.fillStyle = TK.css(bg);
    ctx.beginPath();
    ctx.arc(bx, by, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = TK.fontCss(s, s.label_weight, 17 * size / 13);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = TK.luminance(bg) > 0.55 ? '#111113' : '#fff';
    ctx.fillText(k.c, bx, by + 1);
  }

  TK.tap = { key: tapKey, over: tapOver, bubble: bubble, effect: effectOf };

  function drawTap(ctx, m, now) {
    const s = m.s;
    const effect = effectOf(s);
    const t = now % (TAP_STEP * 9 + 500 + (TAP_REST - 500) * Math.max(1, s.tap_time_percent / 100));
    const fx = new Map();
    const count = Math.min(9, Math.floor(t / TAP_STEP) + 1);
    for (let i = 0; i < count; i++) fx.set(i, tapKey(m, i, t - i * TAP_STEP, effect));
    TK.draw(ctx, m, fx);
    wordBar(ctx, m, WORD.slice(0, count), t > TAP_STEP * 9);

    for (let i = 0; i < count; i++) {
      const age = t - i * TAP_STEP;
      const k = m.L.keys[i];
      tapOver(ctx, m, k, i, age, effect, fx.get(i));
      // Bublina s pismenem nad prave stisknutou klavesou.
      if (s.key_popup && age < 220) bubble(ctx, m, k);
    }
  }

  /* --------------------------------------------------------------------- tah */

  function drawSwipe(ctx, m, path, now) {
    const t = now % (SWIPE_CYCLE + TK.anim.longer(m.s));
    const after = t - END;
    TK.anim.scene(ctx, m, path, t, { start: START, swipe: SWIPE }, function () {
      let text = '';
      const head = ease((t - START) / SWIPE) * path.length;
      if (after >= 0) text = WORD.toLowerCase();
      else if (t > START) text = WORD.slice(0, path.stops.filter(function (p) { return p.d <= head + 0.5; }).length);
      // U stylu Text leti slovo pres radek; dokud tam je, maly napis se neukazuje.
      if (m.s.glow_style === 'ghost' && m.s.swipe_glow !== false && after >= 0 && after < 600 + 1880 * m.s.done_time_percent / 100) text = '';
      wordBar(ctx, m, text, after >= 0, after >= 0);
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

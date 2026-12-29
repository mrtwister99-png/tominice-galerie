'use strict';

/*
 * Klavesnice, na ktere se opravdu pise: klepani, tah pres pismena, podrzeni, velka pismena a znaky pod ?123.
 * Sama nic neuklada, jen hlasi, co se napsalo (onKey, onSwipe, onPick). Smycka bezi, jen dokud neco dobiha.
 */

(function () {
  const TK = window.TK;
  if (!TK || !TK.draw) return;

  const HOLD_MS = 120;
  const BUBBLE_MS = 220;
  const BUBBLE_RADIUS = 19;
  const SWIPE_FROM = 0.6;     // o kolik sirky klavesy se musi prst posunout, aby to byl tah
  const LONG_MS = 380;        // podrzeni: znak z rohu klavesy, mazani se opakuje
  const REPEAT_MS = 70;
  const TRACES = 4;           // kolik tahu nejvys dobiha najednou
  const PRESS_MS = 90;        // jak dlouho "drzi" klavesa stisknuta z programu
  // Znaky pod ?123 po radach 10 + 9 + 7; bez rady cislic je prvni rada z cislic.
  const SIGNS = '@#€_&-+()/*"\':;!?%=~<>{}[]';
  const SIGNS_NUM = '1234567890@#€&-+()/*"\':;!?';

  /**
   * on.key(znak), on.swipe(draha prstu), on.pick(cislo navrhu), on.touch() pri kazdem dotyku.
   * bar() vraci tri navrhy do radku nad klavesami, nebo null.
   */
  TK.tryout = function (canvas, style, on) {
    const m = TK.model(style);
    const keys = m.L.keys;
    const letters = keys.map(function (k) { return k.c; });
    const hints = keys.map(function (k) { return k.hint; });
    const signs = [];
    let at = 0;
    keys.forEach(function (k, i) {
      if (k.kind === 'char' && /\p{L}/u.test(k.c)) signs[i] = (m.s.show_number_row ? SIGNS : SIGNS_NUM)[at++];
    });
    // Stredy pismen pro slovo z tahu.
    const centers = new Map();
    keys.forEach(function (k, i) { if (signs[i]) centers.set(k.c, { x: k.x + k.w / 2, y: k.y + k.h / 2, i: i }); });

    const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const moving = !still && !!(TK.tap && TK.anim && TK.anim.livePath);
    let taps = [];         // zive klepnuti: { index, seq, time, hold, label }
    let gesture = null;    // prst na klavesnici, nebo tah z programu (auto)
    let traces = [];       // dobihajici tahy od nejstarsiho: { path, start, end, timing }
    let seq = 0;
    let frame = 0;
    let shift = false, sym = false;
    let running = true;
    let timer = 0;

    canvas.style.aspectRatio = TK.WIDTH + ' / ' + m.L.height;

    function highlight(amount) {
      return function (ctx, k) {
        ctx.save();
        ctx.globalAlpha = amount;
        ctx.fillStyle = TK.css(m.th.text);
        ctx.beginPath();
        ctx.rect(k.x, k.y, k.w, k.h);
        ctx.fill();
        ctx.restore();
      };
    }

    function charAt(i, big) {
      if (sym && signs[i]) return signs[i];
      return big ? letters[i].toLocaleUpperCase('cs-CZ') : letters[i];
    }

    // Efekt po klepnuti maji jako v aplikaci jen znaky a mezernik; ostatni klavesy se jen promacknou.
    function hasEffect(index) {
      const kind = keys[index].kind;
      return moving && (kind === 'char' || kind === 'space');
    }

    // Jak dlouho se klepnuti jeste hybe.
    function life(tap) {
      const held = tap.hold === Infinity ? 0 : tap.hold;
      if (!hasEffect(tap.index)) return Math.max(HOLD_MS, held);
      return Math.max((TK.tap.effect(m.s) === 'paint' ? 9200 : 2950) * Math.max(1, m.s.tap_time_percent / 100), held + 140);
    }

    function look(tap, now) {
      const age = now - tap.time;
      if (hasEffect(tap.index)) return TK.tap.key(m, tap.index, age, TK.tap.effect(m.s), tap.seq, tap.hold);
      return age < Math.max(HOLD_MS, tap.hold) ? { press: 1, under: highlight(0.18) } : {};
    }

    function drawBar(ctx) { TK.drawBar(ctx, m, on.bar ? on.bar() : null); }

    // Tah z programu: prst jede po stredech klaves.
    function ride(now) {
      const g = gesture, q = Math.min(1, (now - g.start) / g.time);
      const d = g.length * (0.5 - Math.cos(Math.PI * q) / 2);
      let i = 1;
      while (i < g.stops.length - 1 && g.stops[i].d < d) i++;
      const a = g.stops[i - 1], b = g.stops[i], part = b.d - a.d;
      const f = part > 0 ? Math.min(1, (d - a.d) / part) : 1;
      g.x = a.x + (b.x - a.x) * f;
      g.y = a.y + (b.y - a.y) * f;
      if (q < 1) return;
      g.path.add(g.x, g.y, g.time);
      endPath(g);
      gesture = null;
      g.done();
    }

    // Zacal tah: predchozi v klidu dobehnou, jen stojici cara hned odjede.
    function leaveLines() {
      const now = performance.now();
      traces.forEach(function (one) {
        if (one.timing.lineSkip === undefined) one.timing.lineSkip = TK.anim.leaveLine(now - one.start, one.path.swipe, m.s);
      });
    }

    function endPath(g) {
      const now = performance.now();
      g.path.finish();
      if (!g.path.quiet) traces.forEach(function (one) {
        if (one.timing.wordSkip === undefined) one.timing.wordSkip = TK.anim.leaveWord(now - one.start - one.path.swipe, m.s);
      });
      traces = traces.slice(1 - TRACES);
      traces.push({ path: g.path, start: g.start, end: g.path.swipe + g.path.settle(), timing: { start: 0, swipe: g.path.swipe } });
    }

    function paint(now) {
      if (!running) return;
      if (gesture && gesture.auto) ride(now);
      traces = traces.filter(function (one) { return now - one.start < one.end; });
      taps = taps.filter(function (tap) { return tap.hold === Infinity || now - tap.time < life(tap); });
      // I kdyz prst stoji, draha pokracuje v case (ocas dojizdi).
      if (gesture && gesture.path) gesture.path.add(gesture.x, gesture.y, now - gesture.start);

      const ctx = TK.fit(canvas, m);
      if (!ctx) return;
      const fx = new Map();
      keys.forEach(function (k, i) {
        if (k.kind === 'char') {
          k.c = charAt(i, shift);
          k.hint = sym && signs[i] ? '' : hints[i];
        } else if (k.kind === 'mode') k.label = sym ? 'ABC' : '?123';
        if (shift && !sym && k.kind === 'shift') fx.set(i, { under: highlight(0.3) });
      });
      taps.forEach(function (tap) { fx.set(tap.index, Object.assign({}, fx.get(tap.index), look(tap, now))); });

      // Dokud je prst dole, cas konci tesne pred koncem tahu, takze efekt slova jeste nebezi.
      const runs = traces.map(function (one) { return { path: one.path, t: now - one.start, timing: one.timing }; });
      if (gesture && gesture.path) runs.push({ path: gesture.path, t: gesture.path.swipe - 1, timing: { start: 0, swipe: gesture.path.swipe } });
      const last = runs.pop();
      if (last) {
        TK.anim.scene(ctx, m, last.path, last.t, last.timing, function () { drawBar(ctx); }, fx, runs);
      } else {
        TK.draw(ctx, m, fx);
        drawBar(ctx);
      }

      if (!moving) return;
      const effect = TK.tap.effect(m.s);
      taps.forEach(function (tap) {
        if (!hasEffect(tap.index)) return;
        const k = keys[tap.index];
        const age = now - tap.time;
        TK.tap.over(ctx, m, k, tap.index, age, effect, fx.get(tap.index), tap.seq);
        if (m.s.key_popup && k.kind === 'char' && age < Math.max(BUBBLE_MS, tap.hold)) {
          TK.tap.bubble(ctx, m, Object.assign({}, k, { c: tap.label }), BUBBLE_RADIUS);
        }
      });
    }

    function busy(now) {
      if (traces.length || (gesture && gesture.path)) return true;
      return taps.some(function (tap) { return now - tap.time < life(tap); });
    }
    function tick() {
      frame = 0;
      if (!running) return;
      const now = performance.now();
      paint(now);
      if (busy(now)) request();
    }
    function request() {
      if (!frame && running) frame = requestAnimationFrame(tick);
    }
    function refresh() {
      paint(performance.now());
      request();
    }

    // Poloha ukazatele v souradnicich klavesnice.
    function point(event) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return null;
      const scale = TK.WIDTH / rect.width;
      return { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * scale };
    }

    // Klavesa pod prstem; pri prekryvu rad vyhrava ta s blizsim stredem.
    function keyAt(p) {
      let best = -1, near = Infinity;
      keys.forEach(function (k, i) {
        if (p.x < k.x || p.x >= k.x + k.w || p.y < k.y || p.y >= k.y + k.h) return;
        const d = Math.abs(p.y - (k.y + k.h / 2));
        if (d < near) { near = d; best = i; }
      });
      return best;
    }

    function type(index, held) {
      const key = keys[index];
      if (key.kind === 'shift') shift = !shift;
      else if (key.kind === 'mode') { sym = !sym; shift = false; }
      else if (key.kind === 'back') on.key('\b');
      else if (key.kind === 'space') on.key(' ');
      else if (key.kind === 'enter') on.key('\n');
      else if (key.kind === 'char') {
        const c = held || charAt(index, shift);
        shift = false;
        on.key(c);
      }
      // Klavesa makra tady nic nepise.
    }

    function push(index, hold, label) {
      const tap = { index: index, seq: seq++, time: performance.now(), hold: hold, label: label };
      taps = taps.filter(function (other) { return other.index !== index; });
      taps.push(tap);
      return tap;
    }
    function letGo(tap) {
      if (tap) tap.hold = performance.now() - tap.time;
    }
    function drop() {
      clearTimeout(timer);
      if (gesture) letGo(gesture.tap);
      gesture = null;
    }

    // Podrzena klavesa: znak z rohu, u mazani opakovani.
    function held() {
      if (!gesture || gesture.path || gesture.auto) return;
      const key = keys[gesture.index];
      if (key.kind === 'back') {
        gesture.repeated = true;
        on.key('\b');
        timer = setTimeout(held, REPEAT_MS);
        refresh();
      } else if (key.kind === 'char' && key.hint) {
        gesture.held = shift ? key.hint.toLocaleUpperCase('cs-CZ') : key.hint;
        gesture.tap.label = gesture.held;
        refresh();
      }
    }

    function down(event) {
      if (event.button !== 0) return;
      const p = point(event);
      if (!p) return;
      if (on.touch) on.touch();
      const index = keyAt(p);
      if (index < 0) {
        const words = p.y < m.L.bar && on.bar && on.bar();
        const n = Math.min(2, Math.floor(p.x / (TK.WIDTH / 3)));
        if (words && words[n]) { on.pick(n); refresh(); }
        return;
      }
      // Predchozi nepusteny prst se pusti bez napsani; dobihajici tahy bezi dal.
      drop();
      const tap = push(index, Infinity, charAt(index, shift));
      gesture = { pointer: event.pointerId, tap: tap, index: index, start: tap.time, x: p.x, y: p.y, moves: [{ x: p.x, y: p.y, t: 0 }], path: null };
      timer = setTimeout(held, LONG_MS);
      try { canvas.setPointerCapture(event.pointerId); } catch (err) { /* prst uz je pryc */ }
      refresh();
    }

    function move(event) {
      if (!gesture || event.pointerId !== gesture.pointer) return;
      const p = point(event);
      if (!p) return;
      const t = performance.now() - gesture.start;
      gesture.x = p.x;
      gesture.y = p.y;
      gesture.moves.push({ x: p.x, y: p.y, t: t });
      if (gesture.path) {
        gesture.path.add(p.x, p.y, t);
        return;
      }
      const k = keys[gesture.index];
      // Tah zacina jen na pismenu.
      if (!TK.anim.isLetter(k) || gesture.held) return;
      const from = gesture.moves[0];
      if (keyAt(p) === gesture.index || Math.hypot(p.x - from.x, p.y - from.y) <= SWIPE_FROM * k.w) return;
      clearTimeout(timer);
      if (!moving) { gesture.slid = true; return; }   // bez animaci slovo vznikne taky, jen se nic nekresli
      const path = TK.anim.livePath(m);
      gesture.moves.forEach(function (one) { path.add(one.x, one.y, one.t); });
      gesture.path = path;
      TK.anim.joinTail(m, traces, path, gesture.start, performance.now());
      leaveLines();
      const mine = gesture.tap;
      taps = taps.filter(function (tap) { return tap !== mine; });
      request();
    }

    // Znak se napise az pri pusteni.
    function up(event) {
      if (!gesture || event.pointerId !== gesture.pointer) return;
      clearTimeout(timer);
      const done = gesture;
      gesture = null;
      const p = point(event);
      if (p) done.moves.push({ x: p.x, y: p.y, t: 0 });
      if (done.path) {
        if (p) done.path.add(p.x, p.y, performance.now() - done.start);
        endPath(done);
      } else letGo(done.tap);
      if (done.path || done.slid) {
        const big = shift;
        shift = false;
        on.swipe(done.moves, big);
      } else if (!done.repeated) type(done.index, done.held);
      refresh();
    }
    function cancel(event) {
      if (!gesture || event.pointerId !== gesture.pointer) return;
      drop();
      refresh();
    }

    const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: cancel, lostpointercapture: cancel };
    if (on.key) {
      // Tah prstem nesmi posouvat stranku.
      canvas.style.touchAction = 'none';
      Object.keys(events).forEach(function (name) { canvas.addEventListener(name, events[name]); });
    }

    const watcher = window.ResizeObserver ? new ResizeObserver(function () { paint(performance.now()); }) : null;
    if (watcher) watcher.observe(canvas);
    TK.load(m).then(function () { paint(performance.now()); });

    return {
      model: m,
      centers: centers,
      refresh: refresh,
      setShift: function (value) { shift = value; },
      /** Promackne klavesu se znakem (i z pocitacove klavesnice); nic nepise. */
      press: function (c) {
        const kind = { '\b': 'back', '\n': 'enter', ' ': 'space' }[c];
        const low = c.toLocaleLowerCase('cs-CZ');
        let index = keys.findIndex(function (k, i) { return kind ? k.kind === kind : k.kind === 'char' && (letters[i] === low || (sym && signs[i] === c)); });
        if (index < 0 && !kind) {
          const p = TK.words.plain(c);
          index = keys.findIndex(function (k, i) { return k.kind === 'char' && (letters[i] === p || hints[i] === c); });
        }
        if (index >= 0) push(index, PRESS_MS, kind ? '' : c);
        refresh();
      },
      /** Prejede slovo sam jako prstem; po dojeti zavola done(). */
      glide: function (word, done) {
        const stops = [];
        TK.words.plain(word).replace(/(.)\1+/g, '$1').split('').forEach(function (c) {
          const k = centers.get(c), before = stops[stops.length - 1];
          if (k) stops.push({ x: k.x, y: k.y, d: before ? before.d + Math.hypot(k.x - before.x, k.y - before.y) : 0 });
        });
        if (!moving || stops.length < 2) { done(); refresh(); return; }
        drop();
        leaveLines();
        shift = false;
        const length = stops[stops.length - 1].d;
        gesture = {
          auto: true, tap: null, start: performance.now(), time: 350 + length * 1.5, length: length, stops: stops,
          x: stops[0].x, y: stops[0].y, path: TK.anim.livePath(m), done: done
        };
        gesture.path.add(stops[0].x, stops[0].y, 0);
        TK.anim.joinTail(m, traces, gesture.path, gesture.start, gesture.start);
        request();
      },
      /** Zrusi rozjety tah z programu. */
      halt: function () { if (gesture && gesture.auto) drop(); },
      stop: function () {
        running = false;
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        if (watcher) watcher.disconnect();
        Object.keys(events).forEach(function (name) { canvas.removeEventListener(name, events[name]); });
      }
    };
  };
})();

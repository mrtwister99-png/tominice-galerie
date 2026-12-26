'use strict';

/*
 * Zkouseni psani v detailu: klikaci klavesnice na platne s efekty vzhledu po klepnuti a tahu.
 * Tah slovo nepise, jen ukazuje stopu a animaci. Smycka bezi, jen dokud neco dobiha.
 */

(function () {
  const TK = window.TK;
  if (!TK || !TK.draw) return;

  const HOLD_MS = 120;
  const BUBBLE_MS = 220;
  const BUBBLE_RADIUS = 19;
  const SWIPE_FROM = 0.6;     // o kolik sirky klavesy se musi prst posunout, aby to byl tah

  TK.tryout = function (canvas, style, onKey) {
    const m = TK.model(style);
    const letters = m.L.keys.map(function (k) { return k.c; });
    const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const moving = !still && !!(TK.tap && TK.anim && TK.anim.livePath);
    let taps = [];         // zive klepnuti: { index, seq, time, hold, label }
    let gesture = null;    // prst na klavesnici
    let trace = null;      // dobihajici tah: { path, start, end }
    let seq = 0;
    let frame = 0;
    let shift = false;
    let running = true;

    canvas.style.aspectRatio = TK.WIDTH + ' / ' + m.L.height;
    // Tah prstem nesmi posouvat stranku.
    canvas.style.touchAction = 'none';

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

    // Efekt po klepnuti maji jako v aplikaci jen znaky a mezernik; ostatni klavesy se jen promacknou.
    function hasEffect(index) {
      const kind = m.L.keys[index].kind;
      return moving && (kind === 'char' || kind === 'space');
    }

    // Jak dlouho se klepnuti jeste hybe.
    function life(tap) {
      const held = tap.hold === Infinity ? 0 : tap.hold;
      if (!hasEffect(tap.index)) return Math.max(HOLD_MS, held);
      return Math.max(TK.tap.effect(m.s) === 'paint' ? 9200 : 2950, held + 140);
    }

    function look(tap, now) {
      const age = now - tap.time;
      if (hasEffect(tap.index)) return TK.tap.key(m, tap.index, age, TK.tap.effect(m.s), tap.seq, tap.hold);
      return age < Math.max(HOLD_MS, tap.hold) ? { press: 1, under: highlight(0.18) } : {};
    }

    function paint(now) {
      if (!running) return;
      if (trace && now - trace.start >= trace.end) trace = null;
      taps = taps.filter(function (tap) { return tap.hold === Infinity || now - tap.time < life(tap); });
      // I kdyz prst stoji, draha pokracuje v case (ocas dojizdi).
      if (gesture && gesture.path) gesture.path.add(gesture.x, gesture.y, now - gesture.start);

      const ctx = TK.fit(canvas, m);
      if (!ctx) return;
      const fx = new Map();
      m.L.keys.forEach(function (k, i) {
        if (k.kind === 'char') k.c = shift ? letters[i].toLocaleUpperCase('cs-CZ') : letters[i];
        if (shift && k.kind === 'shift') fx.set(i, { under: highlight(0.3) });
      });
      taps.forEach(function (tap) { fx.set(tap.index, Object.assign({}, fx.get(tap.index), look(tap, now))); });

      // Dokud je prst dole, cas konci tesne pred koncem tahu, takze efekt slova jeste nebezi.
      const path = gesture && gesture.path ? gesture.path : trace && trace.path;
      if (path) {
        const t = gesture && gesture.path ? path.swipe - 1 : now - trace.start;
        TK.anim.scene(ctx, m, path, t, { start: 0, swipe: path.swipe }, function () { TK.drawBar(ctx, m, null); }, fx);
      } else {
        TK.draw(ctx, m, fx);
        TK.drawBar(ctx, m, null);
      }

      if (!moving) return;
      const effect = TK.tap.effect(m.s);
      taps.forEach(function (tap) {
        if (!hasEffect(tap.index)) return;
        const k = m.L.keys[tap.index];
        const age = now - tap.time;
        TK.tap.over(ctx, m, k, tap.index, age, effect, fx.get(tap.index), tap.seq);
        if (m.s.key_popup && k.kind === 'char' && age < Math.max(BUBBLE_MS, tap.hold)) {
          TK.tap.bubble(ctx, m, Object.assign({}, k, { c: tap.label }), BUBBLE_RADIUS);
        }
      });
    }

    function busy(now) {
      if (trace || (gesture && gesture.path)) return true;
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
      m.L.keys.forEach(function (k, i) {
        if (p.x < k.x || p.x >= k.x + k.w || p.y < k.y || p.y >= k.y + k.h) return;
        const d = Math.abs(p.y - (k.y + k.h / 2));
        if (d < near) { near = d; best = i; }
      });
      return best;
    }

    function type(index) {
      const key = m.L.keys[index];
      if (key.kind === 'shift') {
        shift = !shift;
      } else if (key.kind === 'back') {
        onKey('\b');
      } else if (key.kind === 'space') {
        onKey(' ');
      } else if (key.kind === 'enter') {
        onKey('\n');
      } else if (key.kind === 'char') {
        onKey(shift ? letters[index].toLocaleUpperCase('cs-CZ') : letters[index]);
        shift = false;
      }
      // Klavesy ?123 a makro tady nic nepisou.
    }

    function letGo(tap) {
      tap.hold = performance.now() - tap.time;
    }

    function down(event) {
      if (event.button !== 0) return;
      const p = point(event);
      const index = p ? keyAt(p) : -1;
      if (index < 0) return;
      // Predchozi nepusteny prst se pusti bez napsani.
      if (gesture) letGo(gesture.tap);
      // Dalsi dotyk ukonci dobihajici tah.
      trace = null;
      const now = performance.now();
      const k = m.L.keys[index];
      const tap = { index: index, seq: seq++, time: now, hold: Infinity, label: k.c };
      taps = taps.filter(function (other) { return other.index !== index; });
      taps.push(tap);
      gesture = { pointer: event.pointerId, tap: tap, index: index, start: now, x: p.x, y: p.y, moves: [{ x: p.x, y: p.y, t: 0 }], path: null };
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
      if (gesture.path) {
        gesture.path.add(p.x, p.y, t);
        return;
      }
      const k = m.L.keys[gesture.index];
      // Tah zacina jen na pismenu.
      if (!moving || !TK.anim.isLetter(k)) return;
      gesture.moves.push({ x: p.x, y: p.y, t: t });
      const from = gesture.moves[0];
      if (keyAt(p) === gesture.index || Math.hypot(p.x - from.x, p.y - from.y) <= SWIPE_FROM * k.w) return;
      const path = TK.anim.livePath(m);
      gesture.moves.forEach(function (move) { path.add(move.x, move.y, move.t); });
      gesture.path = path;
      taps = taps.filter(function (tap) { return tap !== gesture.tap; });
      request();
    }

    // Znak se napise az pri pusteni.
    function up(event) {
      if (!gesture || event.pointerId !== gesture.pointer) return;
      const done = gesture;
      gesture = null;
      if (done.path) {
        const p = point(event);
        if (p) done.path.add(p.x, p.y, performance.now() - done.start);
        done.path.finish();
        trace = { path: done.path, start: done.start, end: done.path.swipe + done.path.settle() };
      } else {
        type(done.index);
        letGo(done.tap);
      }
      refresh();
    }
    function cancel(event) {
      if (!gesture || event.pointerId !== gesture.pointer) return;
      letGo(gesture.tap);
      gesture = null;
      refresh();
    }

    const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: cancel, lostpointercapture: cancel };
    Object.keys(events).forEach(function (name) { canvas.addEventListener(name, events[name]); });

    const watcher = window.ResizeObserver ? new ResizeObserver(function () { paint(performance.now()); }) : null;
    if (watcher) watcher.observe(canvas);
    TK.load(m).then(function () { paint(performance.now()); });

    return {
      stop: function () {
        running = false;
        cancelAnimationFrame(frame);
        if (watcher) watcher.disconnect();
        Object.keys(events).forEach(function (name) { canvas.removeEventListener(name, events[name]); });
      }
    };
  };
})();

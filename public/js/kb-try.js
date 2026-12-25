'use strict';

/*
 * Zkouseni klepani v detailu: klikaci klavesnice na platne. Kresli se jen pri zmene,
 * zadne animace ani efekty aplikace, jen barvy vzhledu a promacknuti klavesy.
 */

(function () {
  const TK = window.TK;
  if (!TK || !TK.draw) return;

  const HOLD_MS = 120;

  TK.tryout = function (canvas, style, onKey) {
    const m = TK.model(style);
    const letters = m.L.keys.map(function (k) { return k.c; });
    let pressed = -1;
    let pointer = null;
    let since = 0;
    let timer = 0;
    let shift = false;
    let running = true;

    canvas.style.aspectRatio = TK.WIDTH + ' / ' + m.L.height;
    canvas.style.touchAction = 'manipulation';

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

    function paint() {
      if (!running) return;
      const ctx = TK.fit(canvas, m);
      if (!ctx) return;
      const fx = new Map();
      m.L.keys.forEach(function (k, i) {
        if (k.kind === 'char') k.c = shift ? letters[i].toLocaleUpperCase('cs-CZ') : letters[i];
        if (shift && k.kind === 'shift') fx.set(i, { under: highlight(0.3) });
      });
      if (pressed >= 0) fx.set(pressed, { press: 1, tap: 1, under: highlight(0.18) });
      TK.draw(ctx, m, fx);
      TK.drawBar(ctx, m, null);
    }

    // Klavesa pod prstem; pri prekryvu rad vyhrava ta s blizsim stredem.
    function keyAt(event) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return -1;
      const scale = TK.WIDTH / rect.width;
      const x = (event.clientX - rect.left) * scale, y = (event.clientY - rect.top) * scale;
      let best = -1, near = Infinity;
      m.L.keys.forEach(function (k, i) {
        if (x < k.x || x >= k.x + k.w || y < k.y || y >= k.y + k.h) return;
        const d = Math.abs(y - (k.y + k.h / 2));
        if (d < near) { near = d; best = i; }
      });
      return best;
    }

    function release() {
      clearTimeout(timer);
      timer = setTimeout(function () {
        pressed = -1;
        paint();
      }, Math.max(0, HOLD_MS - (Date.now() - since)));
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
      // Klavesy ?123 a makro tady nic nedelaji.
    }

    function down(event) {
      if (event.button !== 0) return;
      const index = keyAt(event);
      if (index < 0) return;
      clearTimeout(timer);
      pointer = event.pointerId;
      pressed = index;
      since = Date.now();
      paint();
    }
    // Znak se napise az pri pusteni; kdyz prst zacne posouvat stranku, prijde pointercancel.
    function up(event) {
      if (event.pointerId !== pointer) return;
      pointer = null;
      if (pressed >= 0) type(pressed);
      paint();
      release();
    }
    function cancel(event) {
      if (event.pointerId !== pointer) return;
      pointer = null;
      release();
    }

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('pointerleave', cancel);

    const watcher = window.ResizeObserver ? new ResizeObserver(paint) : null;
    if (watcher) watcher.observe(canvas);
    TK.load(m).then(paint);

    return {
      stop: function () {
        running = false;
        clearTimeout(timer);
        if (watcher) watcher.disconnect();
        canvas.removeEventListener('pointerdown', down);
        canvas.removeEventListener('pointerup', up);
        canvas.removeEventListener('pointercancel', cancel);
        canvas.removeEventListener('pointerleave', cancel);
      }
    };
  };
})();

'use strict';

/*
 * Ziva klavesnice na strance:
 *  - TK.alive(vzhled, popis, poradi) = platno do dlazdice, klavesnice na nem sama pise a taha,
 *  - TK.stage(vzhled, volby) = textove pole v barvach vzhledu a pod nim klavesnice, na ktere pise clovek.
 */

(function () {
  const TK = window.TK;
  if (!TK || !TK.tryout || !TK.words) return;

  const MAX = 280;
  const TAP_MS = 190, GAP_MS = 420, END_MS = 3800, IDLE_MS = 500;
  // Ukazka: slova za ~ se pisou tahem, ostatni klepanim.
  const SCRIPTS = [
    'Ahoj, ~jak ~se ~máš?', 'Tohle ~umí ~tomovnice.', 'Krásná ~klávesnice!', 'Zkus ~si ~něco ~napsat', 'Dneska ~večer ~kafe?', 'Super ~barvy, ~díky.'
  ];
  let serial = 0;

  // Rozlozi ukazku na kroky: { tap: znak } nebo { glide: slovo }.
  function steps(script) {
    const out = [];
    script.split(' ').forEach(function (part, i) {
      if (i) out.push({ tap: ' ' });
      const slide = part[0] === '~' && /^\p{L}+/u.exec(part.slice(1));
      if (slide) out.push({ glide: slide[0] });
      Array.from(slide ? part.slice(1 + slide[0].length) : part).forEach(function (c) { out.push({ tap: c }); });
    });
    return out;
  }

  function lastWord(text) { return (/[\p{L}]+$/u.exec(text) || [''])[0]; }

  /** Samo pise na klavesnici `pad`; `write(text)` dostava napsany text. Neviditelna klavesnice stoji. */
  function autoplay(canvas, pad, write, offset) {
    let script = offset % SCRIPTS.length, list = steps(SCRIPTS[script]), i = 0, text = '', timer = 0, seen = false, on = true;

    function visible() {
      if (document.hidden) return false;
      const open = document.querySelectorAll('dialog[open]');
      if (open.length && !Array.prototype.some.call(open, function (d) { return d.contains(canvas); })) return false;
      const box = canvas.getBoundingClientRect();
      return box.width > 0 && box.bottom > box.height * 0.3 && box.top < window.innerHeight - box.height * 0.3;
    }
    function next(ms) { timer = setTimeout(step, ms); }
    function add(part) { text += part; write(text); }
    function step() {
      if (!on) return;
      if (canvas.isConnected) seen = true;
      else if (seen) { pad.stop(); return; }
      if (!visible()) { next(IDLE_MS); return; }
      if (i >= list.length) {
        i = 0;
        text = '';
        script = (script + 1) % SCRIPTS.length;
        list = steps(SCRIPTS[script]);
        write('');
        pad.refresh();
        next(GAP_MS);
        return;
      }
      const one = list[i++], pause = i >= list.length ? END_MS : TAP_MS;
      if (one.glide) {
        pad.glide(one.glide, function () { if (on) { add(one.glide); next(pause === END_MS ? END_MS : GAP_MS); } });
      } else {
        add(one.tap);
        pad.press(one.tap);
        next(pause);
      }
    }
    next(400 + (offset % 7) * 260);
    return function () {
      on = false;
      clearTimeout(timer);
      pad.halt();
    };
  }

  function calm() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

  function makeCanvas(label) {
    const canvas = document.createElement('canvas');
    canvas.className = 'kb-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    return canvas;
  }

  /** Dlazdice: klavesnice pise sama, na klepnuti nereaguje. */
  TK.alive = function (style, title) {
    const canvas = makeCanvas('Živá ukázka klávesnice ' + title);
    let words = null;
    const pad = TK.tryout(canvas, style, { bar: function () { return words; } });
    if (!calm()) {
      autoplay(canvas, pad, function (text) {
        const word = lastWord(text);
        words = word ? ['', word, ''] : null;
      }, serial++);
    }
    return canvas;
  };

  /**
   * Klavesnice k psani. Volby: title, script (poradi ukazky).
   * Vraci { field, canvas, key(event), stop() }; key() bere stisky z pocitacove klavesnice.
   */
  TK.stage = function (style, options) {
    const field = document.createElement('div');
    field.className = 'stage-field';
    field.tabIndex = 0;
    field.setAttribute('role', 'textbox');
    field.setAttribute('aria-multiline', 'true');
    field.setAttribute('aria-label', 'Zkušební text');
    const shown = document.createElement('span');
    const caret = document.createElement('span');
    caret.className = 'stage-caret';
    const empty = document.createElement('span');
    empty.className = 'stage-empty';
    empty.textContent = 'Piš přímo na klávesnici…';
    field.append(shown, caret, empty);

    const canvas = makeCanvas('Klávesnice ' + options.title + ', dá se na ní psát');
    canvas.classList.add('stage-kb');

    let text = '', words = null;
    let swiped = null;      // slovo z tahu: { from } = kde v textu zacina
    let stopDemo = null;

    function show() {
      shown.textContent = text;
      empty.hidden = !!text;
      field.scrollTop = field.scrollHeight;
    }
    function fits(add) { return text.length + add.length <= MAX; }
    // Na zacatku vety velke pismeno, pod radkem klaves navrhy k rozepsanemu slovu.
    function after() {
      if (/^$|[.!?]\s+$|\n$/.test(text)) pad.setShift(true);
      if (!swiped) {
        const part = lastWord(text);
        const list = part ? TK.words.complete(part, 3) : [];
        words = list.length ? [list[1] || '', list[0], list[2] || ''] : null;
        if (words && /^\p{Lu}/u.test(part)) words = words.map(capital);
      }
      show();
    }
    function capital(word) { return word.charAt(0).toLocaleUpperCase('cs-CZ') + word.slice(1); }

    function type(c) {
      endDemo();
      if (c === '\b') text = Array.from(text).slice(0, -1).join('');
      else {
        // Po slove z tahu se pred dalsim pismenem dopise mezera.
        const add = (swiped && /\p{L}/u.test(c) ? ' ' : '') + c;
        if (fits(add)) text += add;
      }
      swiped = null;
      after();
    }

    function swipe(points, big) {
      TK.words.load().then(function () {
        const list = TK.words.decode(points, pad.centers, pad.model.L.unit, 3).map(function (w) { return big ? capital(w) : w; });
        if (!list.length) return;
        const space = text && !/\s$/.test(text) ? ' ' : '';
        if (!fits(space + list[0])) return;
        swiped = { from: text.length + space.length };
        text += space + list[0];
        words = [list[1] || '', list[0], list[2] || ''];
        after();
        pad.refresh();
      });
    }

    function pick(n) {
      const word = words[n];
      const from = swiped ? swiped.from : text.length - lastWord(text).length;
      const next = text.slice(0, from) + word + ' ';
      if (next.length > MAX) return;
      text = next;
      swiped = null;
      words = null;
      show();
    }

    function endDemo() {
      if (!stopDemo) return;
      stopDemo();
      stopDemo = null;
      text = '';
      words = null;
      TK.words.load().then(function () { if (text) { after(); pad.refresh(); } });
    }

    const pad = TK.tryout(canvas, style, {
      key: type, swipe: swipe, pick: pick, bar: function () { return words; },
      touch: function () { if (stopDemo) { endDemo(); pad.setShift(true); show(); } }
    });

    canvas.style.setProperty('--kb-ratio', TK.WIDTH / pad.model.L.height);
    // Pismo vzhledu, kdyz ho mame; jinak systemove.
    field.style.fontFamily = TK.fontCss(pad.model.s, 400, 16).replace(/^.*?px /, '');
    show();
    if (calm()) { stopDemo = function () {}; pad.setShift(true); }
    else {
      stopDemo = autoplay(canvas, pad, function (value) {
        text = value;
        const word = lastWord(value);
        words = word ? ['', word, ''] : null;
        show();
      }, options.script || 0);
    }

    return {
      field: field,
      canvas: canvas,
      /** Stisk z pocitacove klavesnice; true = zpracovany. */
      key: function (event) {
        if (event.altKey && !event.ctrlKey || event.metaKey || event.isComposing) return false;
        const c = event.key === 'Backspace' ? '\b' : event.key === 'Enter' ? '\n' : event.key;
        // AltGr hlasi i Ctrl; samotny Ctrl jsou zkratky prohlizece.
        if (event.ctrlKey && !event.getModifierState('AltGraph')) return false;
        if (Array.from(c).length !== 1) return false;
        pad.setShift(false);
        type(c);
        pad.press(c);
        return true;
      },
      stop: function () {
        if (stopDemo) stopDemo();
        stopDemo = null;
        pad.stop();
      }
    };
  };
})();

'use strict';

/*
 * Slova pro zkousku psani: dokonceni slova podle zacatku a slovo z tahu prstem.
 * Jednoduche priblizeni (porovnava tvar drahy), neni to dekoder z aplikace. Slovnik se stahne, az kdyz nekdo pise.
 */

(function (root) {
  const POINTS = 24;          // na kolik bodu se draha a slovo rozdeli
  const NEAR = 1.5;           // jak daleko od prvniho a posledniho pismene (v sirkach klavesy) se slova hledaji

  let words = [];             // { w: slovo, p: bez diakritiky, d: bez zdvojenych pismen, r: poradi podle cetnosti }
  let ends = new Map();       // prvni a posledni pismeno -> slova
  let loading = null;

  function plain(text) { return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

  function setWords(text) {
    words = text.split('\n').filter(Boolean).map(function (w, i) {
      const p = plain(w);
      return { w: w, p: p, d: p.replace(/(.)\1+/g, '$1'), r: i };
    });
    ends = new Map();
    words.forEach(function (it) {
      const key = it.p[0] + it.p[it.p.length - 1];
      if (!ends.has(key)) ends.set(key, []);
      ends.get(key).push(it);
    });
  }

  function load() {
    if (!loading) {
      loading = fetch('/slova/cs.txt?v=1').then(function (res) {
        if (!res.ok) throw new Error('slova');
        return res.text();
      }).then(setWords).catch(function () { loading = null; });
    }
    return loading;
  }

  function unique(list, count) {
    const out = [];
    for (let i = 0; i < list.length && out.length < count; i++) if (out.indexOf(list[i]) < 0) out.push(list[i]);
    return out;
  }

  /** Nejcastejsi slova, ktera zacinaji stejne; diakritika nemusi sedet. */
  function complete(prefix, count) {
    const p = plain(prefix);
    if (!p) return [];
    const out = [];
    for (let i = 0; i < words.length && out.length < count; i++) {
      if (words[i].p.startsWith(p)) out.push(words[i].w);
    }
    return out;
  }

  // Rozdeli lomenou caru na POINTS stejne vzdalenych bodu.
  function spread(points) {
    const at = [0];
    for (let i = 1; i < points.length; i++) {
      at.push(at[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    }
    const total = at[at.length - 1], out = [];
    let i = 1;
    for (let n = 0; n < POINTS; n++) {
      const d = total * n / (POINTS - 1);
      while (i < points.length - 1 && at[i] < d) i++;
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i)];
      const part = at[i] - at[i - 1], q = part > 0 ? Math.min(1, (d - at[i - 1]) / part) : 0;
      out.push({ x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q });
    }
    return { points: out, length: total };
  }

  /** Slova podobna tahu od nejlepsiho. `points` = draha prstu, `keys` = Map pismeno -> stred klavesy, `unit` = sirka klavesy. */
  function decode(points, keys, unit, count) {
    if (points.length < 2) return [];
    const drawn = spread(points);
    const first = points[0], last = points[points.length - 1];
    function near(p) {
      const list = [];
      keys.forEach(function (k, c) { if (Math.hypot(k.x - p.x, k.y - p.y) <= NEAR * unit) list.push(c); });
      return list;
    }
    const starts = near(first), stops = near(last), found = [];
    starts.forEach(function (a) {
      stops.forEach(function (b) {
        (ends.get(a + b) || []).forEach(function (it) {
          if (it.d.length < 2) return;
          const shape = [];
          for (let i = 0; i < it.d.length; i++) {
            const k = keys.get(it.d[i]);
            if (!k) return;
            shape.push(k);
          }
          const ideal = spread(shape);
          if (Math.abs(ideal.length - drawn.length) > unit * 1.6 + 0.35 * ideal.length) return;
          let sum = 0;
          for (let i = 0; i < POINTS; i++) {
            sum += Math.hypot(ideal.points[i].x - drawn.points[i].x, ideal.points[i].y - drawn.points[i].y);
          }
          found.push({ w: it.w, score: sum / POINTS / unit + 0.045 * Math.log2(it.r + 2) });
        });
      });
    });
    found.sort(function (a, b) { return a.score - b.score; });
    return unique(found.map(function (it) { return it.w; }), count);
  }

  const api = { load: load, setWords: setWords, complete: complete, decode: decode, plain: plain };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root.TK) root.TK.words = api;
})(typeof window === 'undefined' ? {} : window);

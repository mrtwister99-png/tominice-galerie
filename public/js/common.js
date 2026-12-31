'use strict';

/* TOMOVNICE GALLERY – shared client helpers, header, auth dialogs, previews */

(function () {
  const TG = window.TG = {};

  /* ------------------------------------------------------------- helpers */

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  TG.esc = esc;

  TG.api = function (path, options) {
    const opts = Object.assign({ credentials: 'same-origin' }, options || {});
    opts.headers = Object.assign({}, opts.headers || {});
    if (opts.body && !(opts.body instanceof FormData)) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    return fetch(path, opts).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) {
          const err = new Error((data && data.error) || 'Chyba serveru. Zkus to znovu.');
          err.status = res.status;
          throw err;
        }
        return data || {};
      });
    });
  };

  TG.formatDate = function (timestamp) {
    try {
      return new Date(Number(timestamp)).toLocaleDateString('cs-CZ', {
        day: 'numeric', month: 'numeric', year: 'numeric'
      });
    } catch (err) {
      return '';
    }
  };

  TG.plural = function (n, one, few, many) {
    if (n === 1) return one;
    if (n >= 2 && n <= 4) return few;
    return many;
  };

  const SVG = 'http://www.w3.org/2000/svg';

  function starIcon() {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'star');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z');
    svg.appendChild(p);
    return svg;
  }

  /** Vyplni prvek hvezdickou a textem (pocet nebo popisek). */
  TG.setStars = function (el, text) {
    el.textContent = '';
    el.appendChild(starIcon());
    if (typeof text === 'number') {
      const label = document.createElement('span');
      label.className = 'sr-only';
      label.textContent = 'Hvězdičky:';
      el.appendChild(label);
    }
    el.appendChild(document.createTextNode(' ' + text));
  };

  /* ----------------------------------------------------- autor a karta */

  /** Kolecko s pocatecnim pismenem; barva je z prezdivky, bily text zustane citelny. */
  TG.paintAvatar = function (el, nickname) {
    const name = String(nickname || '?');
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.toLowerCase().charCodeAt(i)) % 360;
    el.textContent = name.slice(0, 1).toUpperCase();
    el.style.background = 'hsl(' + hash + ', 55%, 32%)';
  };
  TG.avatar = function (nickname, extra) {
    const el = document.createElement('span');
    el.className = 'avatar' + (extra ? ' ' + extra : '');
    el.setAttribute('aria-hidden', 'true');
    TG.paintAvatar(el, nickname);
    return el;
  };

  // dnes / vcera / pred N dny, po 30 dnech datum.
  TG.relativeDate = function (timestamp) {
    const then = new Date(Number(timestamp));
    const now = new Date();
    const day = function (d) { return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
    const days = Math.round((day(now) - day(then)) / 86400000);
    if (days <= 0) return 'dnes';
    if (days === 1) return 'včera';
    if (days <= 30) return 'před ' + days + ' dny';
    return TG.formatDate(timestamp);
  };

  // Musi odpovidat TAP_EFFECTS v server.js.
  TG.EFFECTS = {
    neon: 'Neon', glitch: 'Glitch', paint: 'Barvy', ghost: 'Duch', orbit: 'Obvod', pop: 'Výbuch', cut: 'Řez',
    plasma: 'Plazma', rubber: 'Guma', shape: 'Tvary', none: 'Bez efektu'
  };
  TG.effectName = function (style) {
    if (!style) return '';
    if (style.key_glow === false) return TG.EFFECTS.none;
    return TG.EFFECTS[style.tap_effect || 'neon'] || TG.EFFECTS.neon;
  };

  /** Hlavicka karty: avatar, nazev, autor s datem a stitek efektu. `authorHref` udela z autora odkaz. */
  TG.cardHead = function (item, authorHref) {
    const make = function (tag, className, text) {
      const el = document.createElement(tag);
      el.className = className;
      if (text !== undefined) el.textContent = text;
      return el;
    };
    const head = make('div', 'card-head');
    head.appendChild(TG.avatar(item.nickname));
    const main = make('div', 'card-who');
    main.appendChild(make('h3', 'card-title', item.title));
    const by = make('p', 'card-author');
    const author = make(authorHref ? 'a' : 'span', 'author-link', '@' + item.nickname);
    if (authorHref) {
      author.href = authorHref;
      author.addEventListener('click', function (event) { event.stopPropagation(); });
    }
    by.appendChild(author);
    by.appendChild(document.createTextNode(' · ' + TG.relativeDate(item.created_at)));
    main.appendChild(by);
    head.appendChild(main);
    const pills = make('div', 'card-pills');
    const effect = TG.effectName(item.style);
    if (effect) {
      const pill = make('span', 'effect-pill', effect);
      pill.title = 'Efekt po klepnutí';
      pills.appendChild(pill);
    }
    const font = TG.fontPill(item);
    if (font) pills.appendChild(font);
    if (pills.firstChild) head.appendChild(pills);
    return head;
  };

  /* -------------------------------------------------------- vlastni pismo */

  TG.hasOwnFont = function (item) { return !!(item && (item.font_name || item.font_url)); };

  TG.fontPill = function (item) {
    if (!TG.hasOwnFont(item)) return null;
    const pill = document.createElement('span');
    pill.className = 'effect-pill';
    pill.textContent = 'Vlastní písmo';
    return pill;
  };

  TG.FONT_URL_ERROR = 'Odkaz na písmo musí být celá adresa začínající https://.';

  // Stejna pravidla jako fontLink() v server.js; prazdny odkaz je v poradku.
  TG.fontUrlOk = function (value) {
    const text = String(value || '').trim();
    if (!text) return true;
    if (text.length > 300 || !/^https:\/\//i.test(text)) return false;
    let url;
    try { url = new URL(text); } catch (err) { return false; }
    const host = url.hostname.replace(/\.$/, '');
    return !url.username && !url.password && url.href.length <= 300 && host.indexOf('.') > 0 &&
      !/^[\d.]+$/.test(host) && host.charAt(0) !== '[' && !/(^|\.)localhost$/.test(host);
  };

  /* --------------------------------------------------------- barvy designu */

  // Posune barvu k bile nebo cerne, dokud neni proti podkladu dost videt.
  function visible(color, back, min) {
    const TK = window.TK;
    const goal = TK.luminance(back) > 0.5 ? [0, 0, 0] : [255, 255, 255];
    let c = color;
    for (let t = 0.1; TK.contrast(c, back) < min && t <= 1.01; t += 0.1) c = TK.mix(color, goal, Math.min(1, t));
    return c;
  }
  // Ztmavi barvu, aby na ni sel cist bily text.
  function deep(color, min) {
    const TK = window.TK;
    let c = color;
    for (let t = 0.08; TK.contrast(c, [255, 255, 255]) < min && t < 1; t += 0.04) c = TK.mix(color, [0, 0, 0], t);
    return c;
  }
  function vivid(c) {
    const hi = Math.max.apply(null, c), lo = Math.min.apply(null, c);
    return hi ? (hi - lo) / hi * Math.sqrt(hi / 255) : 0;
  }
  function onColor(c) {
    const TK = window.TK;
    return TK.contrast(c, [255, 255, 255]) >= TK.contrast(c, [17, 17, 19]) ? [255, 255, 255] : [17, 17, 19];
  }
  function setVars(el, vars) {
    Object.keys(vars).forEach(function (key) { el.style.setProperty(key, vars[key]); });
  }

  /** Oblece prvek do barev vzhledu: podklad, pole, text i tlacitka. */
  TG.skin = function (el, style) {
    if (!style || !window.TK) return;
    const TK = window.TK, m = TK.model(style), th = m.th;
    const card = th.bg, field = TK.mix(card, th.barText, 0.1);
    const text = visible(m.rb.indexOf('custom_text') >= 0 ? th.barText : th.text, field, 6);
    const accent = visible(th.accent, card, 2.6);
    const dim = TK.hex(visible(TK.mix(text, card, 0.4), field, 4.6));
    el.classList.add('skin');
    setVars(el, {
      '--card': TK.hex(card), '--field': TK.hex(field), '--text': TK.hex(text), '--dim': dim, '--dim-bg': dim,
      '--soft': TK.hex(visible(TK.mix(text, card, 0.12), field, 5)), '--line': TK.css(th.barText, 0.18),
      '--accent': TK.hex(accent), '--on-accent': TK.hex(onColor(accent)), '--link': TK.hex(visible(accent, field, 4.6)),
      '--star': TK.hex(visible([255, 214, 10], field, 3)), '--fav': TK.hex(visible([255, 138, 181], field, 4.5))
    });
  };

  const TINT = 'tg_tint';

  /** Preleje celou stranku do barev vzhledu; dalsi stranky si je vezmou s sebou. */
  TG.tint = function (style) {
    if (!style || !window.TK) return;
    const TK = window.TK, m = TK.model(style), th = m.th;
    const rank = [th.accent, TK.col(m.s.glow_color, th.accent), TK.col(m.s.neon_color, th.accent), TK.col(m.s.outline_color, th.accent), th.key, th.text]
      .sort(function (a, b) { return vivid(b) - vivid(a); });
    // Akcent ma prednost, ostatni barvy jen kdyz je sedy.
    if (vivid(th.accent) > 0.35) rank.unshift(th.accent);
    // Stranku plni podklad nebo klavesy designu, zari na ni jeho nejsytejsi barva.
    const base = [th.bg, th.key].find(function (c) { return vivid(c) > 0.2; }) || rank[0];
    const accent = visible(th.accent, [27, 27, 31], 3);
    const vars = {
      '--accent': TK.hex(accent), '--on-accent': TK.hex(onColor(accent)), '--link': TK.hex(visible(accent, [38, 38, 43], 5)),
      '--page-a': TK.hex(deep(base, 11)), '--page-b': TK.hex(deep(TK.mix(base, [90, 90, 96], 0.5), 7.5)), '--glow': TK.hex(deep(rank[0], 5))
    };
    setVars(document.documentElement, vars);
    paintBar(vars);
    try { sessionStorage.setItem(TINT, JSON.stringify(vars)); } catch (err) { /* ignore */ }
  };
  function paintBar(vars) {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && vars['--page-a']) meta.content = vars['--page-a'];
  }
  (function () {
    try {
      const saved = JSON.parse(sessionStorage.getItem(TINT)) || {}, vars = {};
      Object.keys(saved).forEach(function (key) {
        if (/^--[a-z-]+$/.test(key) && /^#[0-9a-f]{6}$/i.test(saved[key])) vars[key] = saved[key];
      });
      setVars(document.documentElement, vars);
      paintBar(vars);
    } catch (err) { /* prvni navsteva */ }
  })();

  /* -------------------------------------------------------- fotka k nahrani */

  const PHOTO_SIDE = 1600, PHOTO_BYTES = 2 * 1024 * 1024 - 4096;

  // Zmensi fotku primo v prohlizeci a ulozi ji jako JPG. Tim zmizi i poloha a dalsi udaje o fotce.
  function shrinkPhoto(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file), img = new Image();
      const bad = function (text) { URL.revokeObjectURL(url); reject(new Error(text)); };
      img.onerror = function () { bad('Tenhle obrázek prohlížeč neumí otevřít. Zkus JPG, PNG nebo snímek obrazovky.'); };
      img.onload = function () {
        const k = Math.min(1, PHOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight, 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
        const ctx = canvas.getContext('2d');
        if (!ctx) { bad('Obrázek se nepodařilo zpracovat.'); return; }
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const attempt = function (quality) {
          canvas.toBlob(function (blob) {
            if (blob && blob.size <= PHOTO_BYTES) { URL.revokeObjectURL(url); resolve(blob); }
            else if (blob && quality > 0.4) attempt(quality - 0.15);
            else bad('Obrázek se nepodařilo zpracovat.');
          }, 'image/jpeg', quality);
        };
        attempt(0.92);
      };
      img.src = url;
    });
  }

  /**
   * Pole pro fotku: vezme jakykoli obrazek a pripravi ho k odeslani; chyba se ukaze primo pod polem.
   * onReady(adresa) dostane adresu nahledu, nebo '' kdyz fotka neni. Vraci { get(), clear() }, get() pocka na zpracovani.
   */
  TG.photoInput = function (input, onReady) {
    const note = document.createElement('p');
    note.className = 'photo-note';
    note.setAttribute('role', 'status');
    input.insertAdjacentElement('afterend', note);
    let job = Promise.resolve(null), turn = 0, url = '', waiting = 0;

    function say(text, bad) {
      note.textContent = text;
      note.classList.toggle('bad', !!bad);
    }
    function preview(blob) {
      if (url) URL.revokeObjectURL(url);
      url = blob ? URL.createObjectURL(blob) : '';
      onReady(url);
    }
    function clear() {
      turn++;
      job = Promise.resolve(null);
      say('');
      preview(null);
    }

    input.addEventListener('change', function () {
      clearTimeout(waiting);
      const file = input.files && input.files[0];
      clear();
      if (!file) return;
      const mine = turn;
      say('Připravuju obrázek…');
      job = shrinkPhoto(file).then(function (blob) {
        if (mine !== turn) return null;
        say('Obrázek je připravený.');
        preview(blob);
        return blob;
      }, function (err) {
        if (mine !== turn) return null;
        input.value = '';
        say(err.message, true);
        return null;
      });
    });

    // Nektere prohlizece postavene na WebView vyber souboru vubec neotevrou a nic nereknou.
    if (/; wv\)/.test(navigator.userAgent)) {
      input.addEventListener('click', function () {
        clearTimeout(waiting);
        waiting = setTimeout(function () {
          if (document.hasFocus() && document.visibilityState === 'visible' && !(input.files && input.files[0])) {
            say('Tenhle prohlížeč nenabídl výběr obrázku. Aktualizuj ho, nebo galerii otevři v Chromu.', true);
          }
        }, 2500);
      });
      input.addEventListener('cancel', function () { clearTimeout(waiting); });
      window.addEventListener('blur', function () { clearTimeout(waiting); });
      document.addEventListener('visibilitychange', function () { clearTimeout(waiting); });
    }
    return { get: function () { return job; }, clear: clear };
  };

  /* -------------------------------------------------------- kod z adresy */

  // Aplikace muze otevrit /pridat#NICE1-...; kod se drzi v teto karte, dokud se neodesle.
  const CODE_RE = /^(?:NICE1|TOMO1|FAZT1)-[A-Za-z0-9_-]+$/;
  const PENDING = 'tg_pending_code';
  let memoryCode = '';

  // Starsi kod ma jen jiny zacatek; prevede se na dnesni NICE1-.
  TG.modernCode = function (text) { return text.replace(/(?:TOMO1|FAZT1)-(?=[A-Za-z0-9_-])/g, 'NICE1-'); };
  TG.validCode = function (code) {
    return typeof code === 'string' && code.length <= 10000 && CODE_RE.test(code);
  };
  TG.pendingCode = function () {
    let code = memoryCode;
    try { code = sessionStorage.getItem(PENDING) || code; } catch (err) { /* ignore */ }
    return TG.validCode(code) ? TG.modernCode(code) : '';
  };
  TG.clearPendingCode = function () {
    memoryCode = '';
    try { sessionStorage.removeItem(PENDING); } catch (err) { /* ignore */ }
  };

  function takeCodeFromHash() {
    // Na /k kod v adrese zustava a nikam se nepresmeruje.
    if (SHARED) return false;
    let raw = location.hash.slice(1);
    try { raw = decodeURIComponent(raw); } catch (err) { /* zustane, jak je */ }
    if (!/^(?:NICE1|TOMO1|FAZT1)-/.test(raw)) return false;
    history.replaceState(history.state, '', location.pathname + location.search);
    if (!TG.validCode(raw)) return false;
    raw = TG.modernCode(raw);
    memoryCode = raw;
    try { sessionStorage.setItem(PENDING, raw); } catch (err) { /* ignore */ }
    return true;
  }
  const PATH = location.pathname.replace(/\/+$/, '') || '/';
  const SHARED = PATH === '/k' || PATH === '/k.html';
  const codeArrived = takeCodeFromHash();
  const HOME = PATH === '/' || PATH === '/index.html';

  /* --------------------------------------------------------------- toasts */

  let toastBox = null;
  TG.toast = function (message, kind) {
    if (!toastBox) {
      toastBox = document.createElement('div');
      toastBox.className = 'toasts';
      toastBox.setAttribute('role', 'status');
      toastBox.setAttribute('aria-live', 'polite');
    }
    // Nad otevrenym oknem musi byt hlaska uvnitr nej, jinak ji okno prekryje.
    (document.querySelector('dialog[open]') || document.body).appendChild(toastBox);
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = message;
    toastBox.appendChild(el);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 300);
    }, 3600);
  };

  /* ----------------------------------------------------------- clipboard */

  TG.PASSWORD_RULE = 'Heslo musí mít 8–50 znaků, aspoň jedno malé a jedno velké písmeno, jednu číslici a jeden speciální znak.';
  TG.passwordOk = function (pw) {
    return pw.length >= 8 && pw.length <= 50 && /[a-z]/.test(pw) && /[A-Z]/.test(pw) && /[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw);
  };

  TG.copy = async function (text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) { /* fall through */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-2000px';
    ta.style.opacity = '0';
    (document.querySelector('dialog[open]') || document.body).appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    ta.remove();
    return ok;
  };

  // Zapocita zkopirovani nebo Pouzit (`use`) a prepise pocty na strance; keepalive prezije i odchod do aplikace.
  function countCopy(item, use) {
    if (!item || !item.id) return;
    TG.api('/api/keyboards/' + item.id + '/copied', { method: 'POST', keepalive: true, body: { use: !!use } }).then(function (res) {
      item.copy_count = res.copy_count;
      document.querySelectorAll('[data-copies-for="' + item.id + '"]').forEach(function (el) {
        el.textContent = TG.copiesText(res.copy_count);
      });
      document.querySelectorAll('[data-copies-badge="' + item.id + '"]').forEach(function (el) {
        el.textContent = TG.copiesBadge(res.copy_count);
        el.title = TG.copiesText(res.copy_count) || 'Zatím nikdo nezkopíroval';
      });
    }).catch(function () { /* pocitadlo neni dulezite */ });
  }

  // Prijme klavesnici (pak se zapocita i pocet zkopirovani) nebo jen text kodu.
  TG.copyCode = async function (target) {
    const item = target && typeof target === 'object' ? target : null;
    const code = item ? item.code : target;
    const ok = await TG.copy(code);
    if (ok) countCopy(item);
    TG.toast(
      ok
        ? 'Zkopírováno. V Tomovnici: Vzhled a rozložení → Vložit kód.'
        : 'Kopírování se nepovedlo. Označ kód a zkopíruj ho ručně.',
      ok ? 'success' : 'error'
    );
    return ok;
  };

  /* ------------------------------------------------------- pouzit v aplikaci */

  TG.USE_TITLE = 'Otevře Tomovnici a vybereš profil, který se nahradí';

  // Na Androidu otevre aplikaci, jinde kod jen zkopiruje. Volat primo z klepnuti.
  TG.useCode = function (target) {
    const item = target && typeof target === 'object' ? target : null;
    const code = item ? item.code : target;
    if (!/Android/i.test(navigator.userAgent)) {
      return TG.copy(code).then(function (ok) {
        if (ok) countCopy(item, true);
        TG.toast('Použít jde jen na telefonu s Androidem. ' +
          (ok ? 'Kód je zkopírovaný.' : 'Kopírování se nepovedlo, zkopíruj kód ručně.'), ok ? 'success' : 'error');
      });
    }
    if (!TG.validCode(code)) {
      TG.toast('Tenhle kód aplikace neotevře.', 'error');
      return;
    }
    const fallback = location.origin + '/k?bez=1#' + code;
    const url = 'intent://k/' + code + '#Intent;scheme=tomovnice;package=cz.reallyfast;' +
      'S.browser_fallback_url=' + encodeURIComponent(fallback) + ';end';
    // Prohlizec ve WebView intent: neumi a ukazal by chybovou stranku, proto se stranka neopousti.
    if (/; wv\)/.test(navigator.userAgent)) return useInFrame(item, code, url);
    countCopy(item, true);
    location.href = url;
  };

  // Nejdriv zkopiruje kod, pak zkusi aplikaci otevrit ve skrytem ramu; kdyz stranka nezmizi, poradi.
  async function useInFrame(item, code, url) {
    const copied = await TG.copy(code);
    countCopy(item, true);
    let left = false;
    const onHide = function () {
      if (document.visibilityState === 'hidden') left = true;
    };
    const onLeave = function () { left = true; };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onLeave);
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.src = url;
    document.body.appendChild(frame);
    setTimeout(function () {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onLeave);
      frame.remove();
      if (left || document.visibilityState === 'hidden') return;
      TG.toast('Tenhle prohlížeč aplikaci neotevřel. ' + (copied
        ? 'Kód je zkopírovaný: v Tomovnici dej Sdílet → Vložit klávesnici.'
        : 'Zkopíruj kód ručně nebo otevři galerii v Chromu.'), copied ? '' : 'error');
    }, 1500);
  }

  /** Radek s tlacitky Pouzit a Kopirovat kod. */
  TG.useButtons = function (target) {
    const row = document.createElement('div');
    row.className = 'use-row';
    const add = function (className, text, run) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = className;
      btn.textContent = text;
      btn.addEventListener('click', function (event) {
        event.stopPropagation();
        run(target);
      });
      row.appendChild(btn);
      return btn;
    };
    add('btn btn-primary btn-use', 'Použít', TG.useCode).title = TG.USE_TITLE;
    add('btn btn-copy', 'Kopírovat kód', TG.copyCode);
    return row;
  };

  // Viditelny odznak s poctem zkopirovani (karty, dlazdice nahore).
  TG.copiesBadge = function (n) { return '↓ ' + n; };
  TG.makeCopiesBadge = function (item) {
    const el = document.createElement('span');
    el.className = 'copies-badge';
    el.dataset.copiesBadge = String(item.id);
    el.textContent = TG.copiesBadge(item.copy_count || 0);
    el.title = TG.copiesText(item.copy_count || 0) || 'Zatím nikdo nezkopíroval';
    return el;
  };

  TG.copiesText = function (n) {
    return n > 0 ? 'Zkopírováno ' + n + '×' : '';
  };

  /* ------------------------------------------------------------------ stitky */

  // Musi odpovidat TAGS v server.js.
  TG.TAGS = {
    minimal: 'Minimalistické', colorful: 'Barevné', retro: 'Retro', neon: 'Neonové', pastel: 'Pastelové',
    mono: 'Černobílé', cute: 'Roztomilé', game: 'Herní', elegant: 'Elegantní', pixel: 'Pixelové'
  };
  TG.MAX_TAGS = 3;

  /** Volba az 3 stitku tlacitky. Vrati objekt s get() a set(). */
  TG.tagPicker = function (box, selected) {
    let chosen = (selected || []).slice(0, TG.MAX_TAGS);
    const buttons = {};
    function paint() {
      Object.keys(buttons).forEach(function (key) {
        buttons[key].setAttribute('aria-pressed', String(chosen.indexOf(key) >= 0));
      });
    }
    box.innerHTML = '';
    box.classList.add('tag-picker');
    Object.keys(TG.TAGS).forEach(function (key) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tag-chip';
      btn.textContent = TG.TAGS[key];
      btn.addEventListener('click', function () {
        const at = chosen.indexOf(key);
        if (at >= 0) chosen.splice(at, 1);
        else if (chosen.length >= TG.MAX_TAGS) { TG.toast('Vyber nejvýš ' + TG.MAX_TAGS + ' štítky.', 'error'); return; }
        else chosen.push(key);
        paint();
      });
      buttons[key] = btn;
      box.appendChild(btn);
    });
    paint();
    return {
      get: function () { return chosen.slice(); },
      set: function (list) { chosen = (list || []).slice(0, TG.MAX_TAGS); paint(); }
    };
  };

  /** Vrati prihlaseneho, jinak vyzve k prihlaseni a vrati null. */
  TG.needLogin = async function (message) {
    const me = TG.current() || await TG.me();
    if (!me) {
      TG.toast(message || 'Nejdřív se přihlas.', 'error');
      TG.openAuth('login');
    }
    return me;
  };

  /* ------------------------------------------------------ keyboard preview */

  const TOKEN = /(?:NICE1|TOMO1|FAZT1)-([A-Za-z0-9_-]+)/;

  // Rozbali kod primo v prohlizeci (stejny format jako ShareCode v aplikaci).
  TG.decodeCode = async function (text) {
    const match = TOKEN.exec(text);
    if (!match || typeof DecompressionStream === 'undefined') return null;
    try {
      const b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(atob(b64 + '==='.slice((b64.length + 3) % 4)), function (c) { return c.charCodeAt(0); });
      const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const parts = [];
      let size = 0;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > 65536) return null;
        parts.push(chunk.value);
      }
      const style = JSON.parse(await new Blob(parts).text());
      return style && typeof style === 'object' && style.theme ? style : null;
    } catch (err) {
      return null;
    }
  };

  // Nahled se kresli primo z kodu; bez nej radeji nic nevymyslime.
  TG.keyboardPreview = function (item) {
    if (item && item.style && window.TK) {
      const card = window.TK.liveCard || window.TK.card;
      return window.TK.combo(card(item.style, item.title), item.style);
    }
    const box = document.createElement('div');
    box.className = 'no-preview';
    box.textContent = 'Náhled z kódu není k dispozici';
    return box;
  };

  /* ---------------------------------------------------- current user state */

  const state = { user: null, loaded: false };
  let mePromise = null;
  let lastKey = 'null';

  TG.current = function () { return state.user; };

  TG.me = function (force) {
    if (!mePromise || force) {
      mePromise = fetch('/api/me', { credentials: 'same-origin' })
        .then(function (res) { return res.json(); })
        .then(function (data) {
          state.user = (data && data.user) || null;
          state.loaded = true;
          applyAuth();
          return state.user;
        })
        .catch(function () {
          state.user = null;
          applyAuth();
          return null;
        });
    }
    return mePromise;
  };

  /* --------------------------------------------------------------- header */

  const NAV = {
    explore: { text: 'Prozkoumat', href: '/', icon: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>' },
    trend: { text: 'Trendy', href: '/?sort=copies#galerie', icon: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>' },
    new: { text: 'Nové', href: '/?sort=new#galerie' },
    creators: { text: 'Tvůrci', href: '/#tvurci' },
    add: { text: 'Přidat', href: '/pridat', icon: '<path d="M12 5v14M5 12h14"/>' },
    try: { text: 'Zkus', href: '/?zkus=1', icon: '<path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z"/>' },
    fav: { text: 'Moje sbírka', short: 'Sbírka', href: '/?scope=fav#galerie', icon: '<path d="M6 3h12v18l-6-4-6 4z"/>' },
    profile: { text: 'Profil', href: '/profil', icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>' }
  };

  function navLink(key) {
    return '<a href="' + NAV[key].href + '" data-go="' + key + '">' + NAV[key].text + '</a>';
  }

  function tabLink(key) {
    const item = NAV[key];
    return '<a href="' + item.href + '" data-go="' + key + '" class="tab-item tab-' + key + '">' +
      '<span class="tab-icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + item.icon + '</svg></span>' +
      '<span>' + (item.short || item.text) + '</span></a>';
  }

  /** Zvyrazni polozku navigace podle toho, co je prave videt. */
  TG.setNav = function (key) {
    document.querySelectorAll('[data-go]').forEach(function (link) {
      if (link.dataset.go === key) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  };

  let wantFav = false;

  async function onNavClick(event) {
    const link = event.target.closest('a[data-go]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    const go = link.dataset.go;
    if (go === 'add') return;
    if (go === 'fav' || go === 'profile') {
      event.preventDefault();
      const me = await TG.needLogin(go === 'fav' ? 'Sbírku uvidíš po přihlášení.' : 'Profil uvidíš po přihlášení.');
      if (!me) {
        wantFav = go === 'fav';
        return;
      }
      if (go === 'profile') { location.href = NAV.profile.href; return; }
    }
    if (!HOME) {
      if (go === 'fav') location.href = NAV.fav.href;
      return;
    }
    event.preventDefault();
    document.dispatchEvent(new CustomEvent('tg:nav', { detail: { go: go, from: link } }));
  }

  function buildHeader() {
    const host = document.getElementById('site-header');
    if (!host) return;
    host.className = 'site-header';
    host.innerHTML =
      '<div class="container header-row">' +
        '<a class="brand" href="/">' +
          '<img class="logo" src="/img/ikona.png" width="36" height="36" alt="">' +
          '<span class="brand-name">Tomovnice</span><span class="brand-badge">Galerie</span></a>' +
        '<nav class="head-nav" aria-label="Hlavní navigace">' +
          ['explore', 'trend', 'new', 'creators', 'fav'].map(navLink).join('') +
        '</nav>' +
        '<span id="nav-auth"></span>' +
        '<a class="btn btn-primary head-add" href="/pridat" aria-label="Přidat klávesnici">+<span class="head-add-text">&nbsp;Přidat klávesnici</span></a>' +
      '</div>';

    const bar = document.createElement('nav');
    bar.className = 'tabbar';
    bar.setAttribute('aria-label', 'Spodní navigace');
    bar.innerHTML = ['explore', 'trend', 'try', 'fav', 'profile'].map(tabLink).join('');
    document.body.appendChild(bar);
    document.body.classList.add('has-tabbar');

    host.addEventListener('click', onNavClick);
    bar.addEventListener('click', onNavClick);
    TG.setNav(HOME ? 'explore' : PATH === '/pridat' ? 'add' : PATH === '/profil' ? 'profile' : '');

    // Lista filtru a kotvy se ridi skutecnou vyskou hlavicky.
    const measure = function () { fitNick(); document.documentElement.style.setProperty('--head-h', host.offsetHeight + 'px'); };
    if (window.ResizeObserver) new ResizeObserver(measure).observe(host);
    measure();
  }

  // Prezdivka je vzdy cela: kdyz se na telefonu nevejde vedle nazvu, ustoupi ji nazev (zustane logo).
  function fitNick() {
    const head = document.getElementById('site-header');
    const nick = head && head.querySelector('.nav-nick');
    if (!nick) return;
    head.classList.remove('tight');   // jeden radek ma i s odsazenim 40 px, dva 58 px
    if (nick.offsetHeight > 48) head.classList.add('tight');
  }

  function applyAuth() {
    const box = document.getElementById('nav-auth');
    if (!box) return;
    const user = state.user;
    const key = user ? 'u' + user.id : 'guest';
    if (key === lastKey) return;
    lastKey = key;
    const head = document.getElementById('site-header').classList;
    head.toggle('long-nick', !!user && user.nickname.length > 8);

    if (user) {
      box.innerHTML =
        '<a class="nav-nick" href="/profil" title="Můj profil">@' + esc(user.nickname) + '</a>' +
        '<button type="button" class="nav-link" id="nav-logout">Odhlásit</button>';
      const btn = document.getElementById('nav-logout');
      if (btn) btn.addEventListener('click', logout);
      fitNick();
      if (document.fonts) document.fonts.ready.then(fitNick);
    } else {
      box.innerHTML =
        '<button type="button" class="nav-link" data-open-auth="login">Přihlásit</button>';
      const btn = box.querySelector('[data-open-auth]');
      if (btn) btn.addEventListener('click', function () { TG.openAuth('login'); });
    }
  }

  function logout() {
    TG.api('/api/logout', { method: 'POST' })
      .catch(function () { return {}; })
      .then(function () {
        TG.clearPendingCode();
        location.href = '/';
      });
  }
  TG.logout = logout;

  /* ------------------------------------------------- auth / recovery modal */

  function buildDialogs() {
    const holder = document.createElement('div');

    holder.innerHTML =
      '<dialog id="auth-dialog" class="modal" aria-labelledby="auth-title">' +
        '<div class="modal-card">' +
          '<button type="button" class="modal-close" data-close aria-label="Zavřít">×</button>' +
          '<h2 id="auth-title">Přihlášení</h2>' +
          '<div class="tabs" role="tablist">' +
            '<button type="button" class="tab" role="tab" data-tab="login" aria-selected="true">Přihlásit</button>' +
            '<button type="button" class="tab" role="tab" data-tab="register" aria-selected="false">Registrovat</button>' +
            '<button type="button" class="tab" role="tab" data-tab="recover" aria-selected="false">Obnovit heslo</button>' +
          '</div>' +

          '<form id="form-login" class="form auth-form active" novalidate>' +
            '<div class="field">' +
              '<label for="login-nick">Přezdívka</label>' +
              '<input type="text" id="login-nick" name="nickname" autocomplete="username" maxlength="20" autocapitalize="off" autocorrect="off" spellcheck="false" required>' +
            '</div>' +
            '<div class="field">' +
              '<label for="login-pass">Heslo</label>' +
              '<input type="password" id="login-pass" name="password" autocomplete="current-password" required>' +
            '</div>' +
            '<label class="check"><input type="checkbox" id="login-remember" checked> Zapamatovat si mě</label>' +
            '<p class="form-error" role="alert"></p>' +
            '<button class="btn btn-primary" type="submit">Přihlásit</button>' +
          '</form>' +

          '<form id="form-register" class="form auth-form" novalidate>' +
            '<div class="field">' +
              '<label for="reg-nick">Přezdívka</label>' +
              '<input type="text" id="reg-nick" name="nickname" autocomplete="username" maxlength="20" autocapitalize="off" autocorrect="off" spellcheck="false" required>' +
              '<p class="hint">4–20 znaků: písmena, čísla, tečka, podtržítko, pomlčka.</p>' +
              '<p class="nick-status" id="reg-nick-status" aria-live="polite"></p>' +
            '</div>' +
            '<div class="field">' +
              '<label for="reg-pass">Heslo</label>' +
              '<input type="password" id="reg-pass" name="password" autocomplete="new-password" maxlength="50" required>' +
            '</div>' +
            '<div class="field">' +
              '<label for="reg-pass2">Heslo znovu</label>' +
              '<input type="password" id="reg-pass2" name="password2" autocomplete="new-password" maxlength="50" required>' +
            '</div>' +
            '<p class="hint">Po registraci ti ukážu obnovovací kód. Ulož si ho, e-mail tu nemáme. <a href="/soukromi" target="_blank" rel="noopener">Co o tobě ukládáme</a></p>' +
            '<p class="form-error" role="alert"></p>' +
            '<button class="btn btn-primary" type="submit">Registrovat</button>' +
          '</form>' +

          '<form id="form-recover" class="form auth-form" novalidate>' +
            '<p class="form-note">Zadej přezdívku, obnovovací kód a nové heslo (8–50 znaků, malé + velké písmeno, číslice, speciální znak).</p>' +
            '<div class="field">' +
              '<label for="rec-nick">Přezdívka</label>' +
              '<input type="text" id="rec-nick" name="nickname" autocomplete="username" maxlength="20" autocapitalize="off" autocorrect="off" spellcheck="false" required>' +
            '</div>' +
            '<div class="field">' +
              '<label for="rec-code">Obnovovací kód</label>' +
              '<div class="code-row">' +
                '<input type="text" id="rec-code" name="recoveryCode" autocomplete="off" maxlength="32" autocapitalize="off" autocorrect="off" required spellcheck="false" placeholder="ABCD-EFGH-IJKL-…">' +
                '<button type="button" class="btn btn-small" id="rec-paste" hidden>Vložit</button>' +
              '</div>' +
            '</div>' +
            '<div class="field">' +
              '<label for="rec-pass">Nové heslo</label>' +
              '<input type="password" id="rec-pass" name="password" autocomplete="new-password" maxlength="50" required>' +
            '</div>' +
            '<div class="field">' +
              '<label for="rec-pass2">Nové heslo znovu</label>' +
              '<input type="password" id="rec-pass2" name="password2" autocomplete="new-password" maxlength="50" required>' +
            '</div>' +
            '<p class="form-error" role="alert"></p>' +
            '<button class="btn btn-primary" type="submit">Změnit heslo</button>' +
          '</form>' +
        '</div>' +
      '</dialog>' +

      '<dialog id="recovery-dialog" class="modal" aria-labelledby="recovery-title">' +
        '<div class="modal-card">' +
          '<h2 id="recovery-title">Ulož si obnovovací kód</h2>' +
          '<p id="recovery-text">Ulož si tento kód. Bez něj nejde obnovit heslo, e-mail tu nemáme.</p>' +
          '<div class="recovery-code" id="recovery-code"></div>' +
          '<div class="code-actions">' +
            '<button type="button" class="btn btn-primary" id="recovery-copy">Kopírovat kód</button>' +
            '<button type="button" class="btn" id="recovery-download">Stáhnout .txt</button>' +
          '</div>' +
          '<label class="check"><input type="checkbox" id="recovery-confirm"> Rozumím – kód si opíšu na papír.</label>' +
          '<button type="button" class="btn btn-primary" id="recovery-continue" disabled>Pokračovat</button>' +
        '</div>' +
      '</dialog>' +

      '<dialog id="detail-dialog" class="modal room" aria-label="Showroom klávesnic">' +
        '<div class="modal-card">' +
          '<button type="button" class="modal-close" data-close aria-label="Zavřít">×</button>' +
          '<button type="button" class="modal-close kb-toggle" id="kb-toggle" aria-label="Schovat klávesnici">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4v16M5 13l7 7 7-7"/></svg></button>' +
          '<div id="detail-content"></div>' +
        '</div>' +
      '</dialog>';

    while (holder.firstChild) document.body.appendChild(holder.firstChild);
  }

  const authDialog = function () { return document.getElementById('auth-dialog'); };
  const recoveryDialog = function () { return document.getElementById('recovery-dialog'); };

  function showTab(name) {
    const dialog = authDialog();
    if (!dialog) return;
    dialog.querySelectorAll('.tab').forEach(function (tab) {
      tab.setAttribute('aria-selected', String(tab.dataset.tab === name));
    });
    dialog.querySelectorAll('.auth-form').forEach(function (form) {
      form.classList.toggle('active', form.id === 'form-' + name);
    });
    const title = dialog.querySelector('#auth-title');
    if (title) {
      title.textContent = name === 'register' ? 'Registrace' : name === 'recover' ? 'Obnovení hesla' : 'Přihlášení';
    }
    const form = dialog.querySelector('#form-' + name);
    if (form) {
      form.querySelectorAll('.form-error').forEach(function (el) { el.textContent = ''; });
    }
  }

  TG.openAuth = function (tab) {
    const dialog = authDialog();
    if (!dialog) return;
    const name = tab || 'login';
    showTab(name);
    if (!dialog.open) dialog.showModal();
    // Kurzor rovnou do prvniho prazdneho pole.
    setTimeout(function () {
      const form = dialog.querySelector('#form-' + name);
      if (!form) return;
      const inputs = Array.prototype.slice.call(form.querySelectorAll('input:not([type="checkbox"])'));
      const target = inputs.find(function (i) { return !i.value; }) || inputs[0];
      if (target) target.focus();
    }, 30);
  };

  /* ----------------------------------------------------- chyby u poli */

  function clearFieldError(input) {
    const field = input.closest('.field');
    if (!field) return;
    field.classList.remove('invalid');
    input.removeAttribute('aria-invalid');
    field.querySelectorAll('.field-error').forEach(function (el) { el.remove(); });
  }

  TG.fieldError = function (input, message) {
    clearFieldError(input);
    const field = input.closest('.field');
    if (!field) return;
    field.classList.add('invalid');
    input.setAttribute('aria-invalid', 'true');
    const p = document.createElement('p');
    p.className = 'field-error';
    p.setAttribute('role', 'alert');
    p.textContent = message;
    field.appendChild(p);
  };

  TG.clearFieldErrors = function (form) {
    form.querySelectorAll('.field input').forEach(clearFieldError);
    form.querySelectorAll('.form-error').forEach(function (el) { el.textContent = ''; });
  };

  // Vypise chyby u vsech spatnych poli a presune kurzor na prvni z nich.
  TG.failFields = function (form, list) {
    TG.clearFieldErrors(form);
    list.forEach(function (pair) { TG.fieldError(pair[0], pair[1]); });
    if (list.length) list[0][0].focus();
    return list.length > 0;
  };

  document.addEventListener('input', function (event) {
    if (event.target.matches && event.target.matches('.field input')) clearFieldError(event.target);
  });

  /* ------------------------------------------------------ obnovovaci kod */

  function groupCode(code) {
    return String(code).replace(/[^A-Za-z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1-');
  }

  function downloadCode(code, nickname) {
    const text = 'Galerie Tomovnice – obnovovací kód\r\n' +
      (nickname ? 'Přezdívka: ' + nickname + '\r\n' : '') +
      'Kód: ' + code + '\r\n\r\n' +
      'S kódem a přezdívkou si nastavíš nové heslo. Nikomu ho nedávej.\r\n';
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tomovnice-obnovovaci-kod.txt';
    (document.querySelector('dialog[open]') || document.body).appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ------------------------------------------------- nahlasit a smazat */

  TG.REPORT_REASONS = {
    font: 'Písmo bez licence', image: 'Obrázek nebo jiná cizí práva', content: 'Nevhodný obsah',
    spam: 'Reklama nebo podvodný odkaz', other: 'Něco jiného'
  };

  // Okno s duvodem; stavi se az pri prvnim nahlaseni.
  TG.report = function (item) {
    let dialog = document.getElementById('report-dialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'report-dialog';
      dialog.className = 'modal';
      dialog.setAttribute('aria-labelledby', 'report-title');
      dialog.innerHTML = '<div class="modal-card"><button type="button" class="modal-close" data-close aria-label="Zavřít">×</button>' +
        '<h2 id="report-title">Nahlásit klávesnici</h2><p class="form-note" id="report-name"></p>' +
        '<form class="form" novalidate><div class="field"><label for="report-reason">Důvod</label><select id="report-reason">' +
        Object.keys(TG.REPORT_REASONS).map(function (key) { return '<option value="' + key + '">' + esc(TG.REPORT_REASONS[key]) + '</option>'; }).join('') +
        '</select></div><div class="field"><label for="report-note">Co je špatně</label>' +
        '<textarea id="report-note" class="short" maxlength="500"></textarea>' +
        '<p class="hint">Nahlášení je bez jména. Když chceš odpověď nebo hájíš svoje práva, napiš e-mail podle <a href="/pravidla#nahlaseni" target="_blank" rel="noopener">pravidel</a>.</p></div>' +
        '<p class="form-error" role="alert"></p><button type="submit" class="btn btn-primary btn-block">Nahlásit</button></form></div>';
      document.body.appendChild(dialog);
      dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
      dialog.querySelector('form').addEventListener('submit', async function (event) {
        event.preventDefault();
        const error = dialog.querySelector('.form-error');
        const btn = dialog.querySelector('button[type="submit"]');
        error.textContent = '';
        btn.disabled = true;
        try {
          await TG.api('/api/keyboards/' + dialog._item.id + '/report', { method: 'POST',
            body: { reason: dialog.querySelector('select').value, note: dialog.querySelector('textarea').value.trim() } });
          dialog.close();
          TG.toast('Díky, nahlášení se podíváme.', 'success');
        } catch (err) {
          error.textContent = err.message;
        } finally {
          btn.disabled = false;
        }
      });
    }
    dialog._item = item;
    dialog.querySelector('form').reset();
    dialog.querySelector('.form-error').textContent = '';
    dialog.querySelector('#report-name').textContent = '„' + item.title + '“ od @' + item.nickname;
    dialog.showModal();
  };

  /** Smaze klavesnici po potvrzeni; true = smazana. */
  TG.removeKeyboard = async function (item, btn) {
    const me = TG.current();
    const own = me && me.id === item.user_id;
    if (!confirm('Smazat klávesnici „' + item.title + '“' + (own ? '' : ' od @' + item.nickname) + '? Nejde to vrátit, hvězdičky zmizí taky.')) return false;
    btn.disabled = true;
    try {
      await TG.api('/api/keyboards/' + item.id, { method: 'DELETE' });
      TG.toast('Klávesnice smazána.', 'success');
      return true;
    } catch (err) {
      TG.toast(err.message, 'error');
      btn.disabled = false;
      return false;
    }
  };

  TG.showRecovery = function (code, options) {
    const opts = options || {};
    const dialog = recoveryDialog();
    if (!dialog) return;
    dialog.querySelector('#recovery-code').textContent = groupCode(code);
    dialog._nickname = opts.nickname || '';
    dialog.querySelector('#recovery-title').textContent = opts.title || 'Ulož si obnovovací kód';
    dialog.querySelector('#recovery-text').textContent =
      opts.text || 'Ulož si tento kód. Bez něj nejde obnovit heslo, e-mail tu nemáme.';
    const check = dialog.querySelector('#recovery-confirm');
    const cont = dialog.querySelector('#recovery-continue');
    check.checked = false;
    cont.disabled = true;
    cont.textContent = opts.continueLabel || 'Pokračovat';
    dialog._onDone = typeof opts.onDone === 'function' ? opts.onDone : null;
    dialog.showModal();
  };

  // V showroomu se krizek vtoci do sveho stredu a okno se stahne do tlacitka, ze ktereho se otevrelo (dialog._leave).
  function closeBySpin(dialog, cross) {
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (dialog.id !== 'detail-dialog' || calm || !cross.animate) { dialog.close(); return; }
    if (cross._spin) return;
    cross._spin = cross.animate([{ transform: 'none' }, { transform: 'rotate(540deg) scale(0)' }], { duration: 380, easing: 'cubic-bezier(.5, 0, .8, .4)', fill: 'forwards' });
    // Zavreni jinak (Esc, Smazat) animaci zrusi, at je krizek priste zase cely.
    const reset = function () {
      dialog.removeEventListener('close', reset);
      cross._spin.onfinish = null;
      cross._spin.cancel();
      cross._spin = null;
    };
    dialog.addEventListener('close', reset);
    if (dialog._leave) dialog._leave();
    else cross._spin.onfinish = function () { dialog.close(); };
  }

  function wireDialogs() {
    document.querySelectorAll('dialog.modal').forEach(function (dialog) {
      dialog.addEventListener('click', function (event) {
        if (event.target === dialog && dialog.id !== 'recovery-dialog') dialog.close();
      });
    });
    // Obnovovaci kod nejde zavrit omylem (Esc, klepnuti vedle), dokud ho uzivatel nepotvrdi.
    const recGuard = document.getElementById('recovery-dialog');
    if (recGuard) recGuard.addEventListener('cancel', function (event) {
      event.preventDefault();
      TG.toast('Nejdřív si ulož kód a potvrď to přepínačem.', 'error');
    });

    document.addEventListener('click', function (event) {
      const close = event.target.closest('[data-close]');
      if (close) {
        const dialog = close.closest('dialog');
        if (dialog) closeBySpin(dialog, close);
      }
    });

    const dialog = authDialog();
    if (!dialog) return;

    dialog.querySelectorAll('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () { showTab(tab.dataset.tab); });
    });

    /* login */
    const loginForm = dialog.querySelector('#form-login');
    loginForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const errorEl = loginForm.querySelector('.form-error');
      const nickname = loginForm.nickname.value.trim();
      const password = loginForm.password.value;
      const remember = dialog.querySelector('#login-remember').checked;
      const bad = [];
      if (!nickname) bad.push([loginForm.nickname, 'Zadej přezdívku.']);
      if (!password) bad.push([loginForm.password, 'Zadej heslo.']);
      if (TG.failFields(loginForm, bad)) return;
      const btn = loginForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const data = await TG.api('/api/login', { method: 'POST', body: { nickname: nickname, password: password, remember: remember } });
        dialog.close();
        loginForm.reset();
        dialog.querySelector('#login-remember').checked = true;
        state.user = data.user;
        lastKey = '';
        applyAuth();
        TG.toast('Přihlášen jako @' + data.user.nickname + '.', 'success');
        document.dispatchEvent(new CustomEvent('tg:auth', { detail: { user: data.user } }));
      } catch (err) {
        errorEl.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    /* register */
    const regForm = dialog.querySelector('#form-register');
    const nickStatus = dialog.querySelector('#reg-nick-status');
    let nickTimer = 0;
    let nickSeq = 0;
    function setNickStatus(kind, text) {
      nickStatus.className = 'nick-status' + (kind ? ' ' + kind : '');
      nickStatus.textContent = text;
    }
    regForm.nickname.addEventListener('input', function () {
      clearTimeout(nickTimer);
      const seq = ++nickSeq;
      const value = regForm.nickname.value.trim();
      setNickStatus('', '');
      if (!value) return;
      if (/[^A-Za-z0-9._-]/.test(value)) {
        setNickStatus('bad', '✗ Jen písmena bez diakritiky, čísla, tečka, podtržítko a pomlčka.');
        return;
      }
      if (value.length < 4) return;
      setNickStatus('wait', 'Kontroluju…');
      nickTimer = setTimeout(async function () {
        try {
          const res = await TG.api('/api/nickname-available?name=' + encodeURIComponent(value));
          if (seq !== nickSeq) return;
          if (res.available) setNickStatus('ok', '✓ Přezdívka je volná.');
          else setNickStatus('bad', '✗ Tato přezdívka je už obsazená.');
        } catch (err) {
          if (seq === nickSeq) setNickStatus('', '');
        }
      }, 400);
    });

    regForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const errorEl = regForm.querySelector('.form-error');
      const nickname = regForm.nickname.value.trim();
      const password = regForm.password.value;
      const password2 = regForm.password2.value;

      const bad = [];
      if (!/^[A-Za-z0-9._-]{4,20}$/.test(nickname)) {
        bad.push([regForm.nickname, 'Přezdívka musí mít 4–20 znaků: písmena bez diakritiky, čísla, tečku, podtržítko nebo pomlčku.']);
      }
      if (!TG.passwordOk(password)) bad.push([regForm.password, TG.PASSWORD_RULE]);
      if (password !== password2) bad.push([regForm.password2, 'Hesla se neshodují.']);
      if (TG.failFields(regForm, bad)) return;

      const btn = regForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const data = await TG.api('/api/register', {
          method: 'POST',
          body: { nickname: nickname, password: password, password2: password2 }
        });
        dialog.close();
        regForm.reset();
        setNickStatus('', '');
        state.user = data.user;
        lastKey = '';
        applyAuth();
        TG.showRecovery(data.recoveryCode, {
          title: 'Účet je hotový – ulož si kód',
          text: 'Tohle je tvůj obnovovací kód. Bez něj nejde obnovit heslo, e-mail tu nemáme. Zkopíruj ho nebo stáhni.',
          nickname: data.user.nickname,
          onDone: function () {
            TG.toast('Vítej, @' + data.user.nickname + '!', 'success');
            document.dispatchEvent(new CustomEvent('tg:auth', { detail: { user: data.user } }));
          }
        });
      } catch (err) {
        if (err.status === 409) TG.fieldError(regForm.nickname, err.message);
        else errorEl.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    /* recover */
    const recForm = dialog.querySelector('#form-recover');
    const pasteBtn = dialog.querySelector('#rec-paste');
    if (navigator.clipboard && navigator.clipboard.readText && window.isSecureContext) pasteBtn.hidden = false;
    pasteBtn.addEventListener('click', async function () {
      try {
        const text = await navigator.clipboard.readText();
        recForm.recoveryCode.value = text.trim().slice(0, 32);
        recForm.recoveryCode.dispatchEvent(new Event('input', { bubbles: true }));
        if (!recForm.password.value) recForm.password.focus();
      } catch (err) {
        TG.toast('Schránku nejde přečíst. Vlož kód ručně (podržení prstu → Vložit).', 'error');
      }
    });
    recForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const errorEl = recForm.querySelector('.form-error');
      const nickname = recForm.nickname.value.trim();
      const code = recForm.recoveryCode.value.trim();
      const password = recForm.password.value;
      const password2 = recForm.password2.value;

      const bad = [];
      if (!nickname) bad.push([recForm.nickname, 'Zadej přezdívku.']);
      if (!code) bad.push([recForm.recoveryCode, 'Zadej obnovovací kód.']);
      if (!TG.passwordOk(password)) bad.push([recForm.password, TG.PASSWORD_RULE]);
      if (password !== password2) bad.push([recForm.password2, 'Hesla se neshodují.']);
      if (TG.failFields(recForm, bad)) return;

      const btn = recForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const data = await TG.api('/api/recover', {
          method: 'POST',
          body: { nickname: nickname, recoveryCode: code, password: password, password2: password2 }
        });
        dialog.close();
        recForm.reset();
        TG.showRecovery(data.recoveryCode, {
          title: 'Nový obnovovací kód',
          text: 'Heslo je změněné. Ulož si nový obnovovací kód, starý už neplatí.',
          nickname: nickname,
          continueLabel: 'Přihlásit se',
          onDone: function () {
            TG.openAuth('login');
            const loginNick = document.getElementById('login-nick');
            if (loginNick) loginNick.value = nickname;
          }
        });
      } catch (err) {
        if (err.status === 401) TG.fieldError(recForm.recoveryCode, err.message);
        else errorEl.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    /* recovery dialog buttons */
    const recDialog = recoveryDialog();
    recDialog.querySelector('#recovery-confirm').addEventListener('change', function (event) {
      recDialog.querySelector('#recovery-continue').disabled = !event.target.checked;
    });
    recDialog.querySelector('#recovery-copy').addEventListener('click', async function () {
      const box = recDialog.querySelector('#recovery-code');
      const ok = await TG.copy(box.textContent);
      if (ok) {
        TG.toast('Kód zkopírován do schránky.', 'success');
      } else {
        const range = document.createRange();
        range.selectNodeContents(box);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        TG.toast('Kód je označený – zkopíruj ho přes Ctrl+C / podržení prstu.', 'error');
      }
    });
    recDialog.querySelector('#recovery-download').addEventListener('click', function () {
      downloadCode(recDialog.querySelector('#recovery-code').textContent, recDialog._nickname);
    });
    recDialog.querySelector('#recovery-continue').addEventListener('click', function () {
      const done = recDialog._onDone;
      recDialog.close();
      recDialog._onDone = null;
      if (done) done();
    });
  }

  /* ------------------------------------------------------- zobrazeni hesla */

  function wirePasswords() {
    document.querySelectorAll('input[type="password"]').forEach(function (input) {
      const wrap = document.createElement('div');
      wrap.className = 'pw-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pw-toggle';
      function show(visible) {
        input.type = visible ? 'text' : 'password';
        btn.textContent = visible ? 'Skrýt' : 'Zobrazit';
        btn.setAttribute('aria-pressed', String(visible));
      }
      btn.addEventListener('click', function () { show(input.type === 'password'); });
      // Po odeslani nebo zavreni okna se heslo zase schova.
      if (input.form) input.form.addEventListener('reset', function () { show(false); });
      const dialog = input.closest('dialog');
      if (dialog) dialog.addEventListener('close', function () { show(false); });
      show(false);
      wrap.appendChild(btn);
      input._showPw = show;

      if (input.name === 'password' && input.autocomplete === 'new-password') {
        // Pri zmene hesla v profilu jen pravidla, bez vymysleni hesla.
        addPasswordHelpers(input, wrap, !input.form || input.form.id !== 'form-password');
      }
    });
  }

  const PW_RULES = [
    ['8–50 znaků', function (pw) { return pw.length >= 8 && pw.length <= 50; }],
    ['malé písmeno', function (pw) { return /[a-z]/.test(pw); }],
    ['velké písmeno', function (pw) { return /[A-Z]/.test(pw); }],
    ['číslice', function (pw) { return /[0-9]/.test(pw); }],
    ['speciální znak (např. ! ? . - _ @ #)', function (pw) { return /[^A-Za-z0-9]/.test(pw); }]
  ];

  function generatePassword() {
    const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!?.-_@#$%'];
    const all = sets.join('');
    const rnd = function (n) {
      const buf = new Uint32Array(1);
      const limit = 4294967296 - (4294967296 % n);
      do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
      return buf[0] % n;
    };
    const out = sets.map(function (set) { return set[rnd(set.length)]; });
    while (out.length < 16) out.push(all[rnd(all.length)]);
    for (let i = out.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      const t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out.join('');
  }

  // Zivy seznam pravidel pod polem, volitelne i tlacitko "Vymyslet heslo".
  function addPasswordHelpers(input, wrap, withGenerator) {
    const list = document.createElement('ul');
    list.className = 'pw-rules';
    list.setAttribute('aria-label', 'Pravidla hesla');
    const items = PW_RULES.map(function (rule) {
      const li = document.createElement('li');
      li.textContent = rule[0];
      list.appendChild(li);
      return li;
    });
    function update() {
      items.forEach(function (li, i) { li.classList.toggle('ok', PW_RULES[i][1](input.value)); });
    }
    input.addEventListener('input', update);
    input.form && input.form.addEventListener('reset', function () { setTimeout(update, 0); });
    wrap.insertAdjacentElement('afterend', list);
    update();
    if (!withGenerator) return;

    const gen = document.createElement('button');
    gen.type = 'button';
    gen.className = 'btn btn-small pw-gen';
    gen.textContent = 'Vymyslet heslo za mě';
    gen.addEventListener('click', function () {
      const pw = generatePassword();
      [input, input.form && input.form.elements.password2].forEach(function (el) {
        if (!el) return;
        el.value = pw;
        if (el._showPw) el._showPw(true);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      TG.toast('Heslo je vyplněné. Ulož si ho (nebo ho nech uložit prohlížeč).', 'success');
    });
    list.insertAdjacentElement('afterend', gen);
  }

  /* --------------------------------------------------------------- startup */

  function goToAdd() {
    TG.me().then(function (user) {
      if (user) { location.replace('/pridat'); return; }
      TG.openAuth('login');
      TG.toast('Přihlas se a kód z klávesnice vložíme za tebe.', 'success');
    });
  }

  // Po prihlaseni (u registrace az po ulozeni kodu) zpet tam, kam clovek mel namireno.
  document.addEventListener('tg:auth', function () {
    if (PATH !== '/pridat' && !SHARED && TG.pendingCode()) location.assign('/pridat');
    else if (wantFav && !HOME) location.assign('/?scope=fav#galerie');
    else if (wantFav) document.dispatchEvent(new CustomEvent('tg:nav', { detail: { go: 'fav' } }));
    wantFav = false;
  });
  window.addEventListener('hashchange', function () {
    if (!takeCodeFromHash()) return;
    if (PATH === '/pridat') document.dispatchEvent(new CustomEvent('tg:code'));
    else goToAdd();
  });

  function startup() {
    buildHeader();
    buildDialogs();
    applyAuth();
    wireDialogs();
    wirePasswords();
    TG.me();
    if (codeArrived && HOME) goToAdd();

    const params = new URLSearchParams(location.search);
    if (params.get('prihlasit')) {
      TG.openAuth('login');
    }
    if (params.get('registrovat')) {
      TG.openAuth('register');
    }

    try {
      const pending = sessionStorage.getItem('tg_toast');
      if (pending) {
        sessionStorage.removeItem('tg_toast');
        TG.toast(pending, sessionStorage.getItem('tg_toast_kind') || 'success');
        sessionStorage.removeItem('tg_toast_kind');
      }
    } catch (err) { /* ignore */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startup);
  } else {
    startup();
  }
})();

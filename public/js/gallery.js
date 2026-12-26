'use strict';

/* TOMOVNICE GALLERY – homepage and user page: hero, random tiles, grid, stars, pagination, detail */

(function () {
  const TG = window.TG;
  if (!TG) return;

  const state = {
    sort: 'new',
    page: 1,
    autor: '',
    scope: '',
    q: '',
    tone: '', layout: '', numrow: '', tap: '', tag: '',
    navNew: false,
    navCreators: false,
    pageList: [],
    items: new Map(),
    totalPages: 1,
    total: 0
  };

  const showcase = document.getElementById('showcase');
  const grid = document.getElementById('gallery-grid');
  const emptyBox = document.getElementById('empty-state');
  const pagination = document.getElementById('pagination');
  const sortSelect = document.getElementById('sort');
  const scopeBox = document.getElementById('scope');
  const searchInput = document.getElementById('search');
  const filtersToggle = document.getElementById('filters-toggle');
  const filtersPanel = document.getElementById('filters-panel');
  const filterBadge = document.getElementById('filter-badge');
  const filtersReset = document.getElementById('filters-reset');
  const FILTERS = ['tone', 'layout', 'numrow', 'tap', 'tag'];
  // Jen tyhle jsou schovane v panelu "Filtry"; efekt a stitek maji vlastni pilulky.
  const PANEL = ['tone', 'layout', 'numrow'];
  const tagPills = document.getElementById('tag-pills');
  const tapPills = document.getElementById('tap-pills');
  const countEl = document.getElementById('gallery-count');
  const userPage = document.getElementById('user-page');
  const detailDialog = document.getElementById('detail-dialog');
  const detailContent = document.getElementById('detail-content');

  if (!grid) return;

  /* ------------------------------------------------- right after page load */

  const params = new URLSearchParams(location.search);
  state.sort = ['az', 'stars', 'copies'].indexOf(params.get('sort')) >= 0 ? params.get('sort') : 'new';
  state.page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  if (!userPage) {
    const scope = params.get('mine') === '1' ? 'mine' : params.get('scope');
    state.scope = ['mine', 'fav', 'follow'].indexOf(scope) >= 0 ? scope : '';
    state.q = (params.get('q') || '').trim().slice(0, 40);
  }
  state.navNew = params.get('sort') === 'new';
  // Kotva se po nacteni obsahu zopakuje, sekce se mezitim posunou.
  const startHash = location.hash;
  const startTry = !userPage && new URLSearchParams(location.search).has('zkus');   // ?zkus=1 otevre Zkus; adresu pak prepise filtr
  // Sbirka z adresy pocka na prihlaseni.
  let wantedScope = state.scope;
  FILTERS.forEach(function (key) { state[key] = params.get(key) || ''; });
  if (userPage) {
    state.autor = (params.get('jmeno') || '').trim().slice(0, 20);
  } else if (params.get('autor')) {
    // Stare odkazy na filtr autora vedou na jeho profil.
    location.replace(userUrl(params.get('autor').trim().slice(0, 20)));
    return;
  }
  function markSort() {
    if (sortSelect) sortSelect.value = state.sort;
  }

  function markNav() {
    if (userPage) return;
    TG.setNav(state.navCreators ? 'creators' : state.scope === 'fav' ? 'fav' :
      state.sort === 'copies' ? 'trend' : state.sort === 'new' && state.navNew ? 'new' : 'explore');
  }

  // Hodnoty z adresy, ktere nezname, se zahodi.
  function markPills(box, value) {
    if (!box) return;
    box.querySelectorAll('button').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.value === value));
    });
  }
  markSort();

  // Hodnoty filtru do ovladacich prvku; neplatna hodnota z adresy se zahodi.
  function syncControls() {
    if (!TG.TAGS[state.tag]) state.tag = '';
    if (!TG.EFFECTS[state.tap]) state.tap = '';
    markPills(tagPills, state.tag);
    markPills(tapPills, state.tap);
    PANEL.forEach(function (key) {
      const select = document.getElementById('f-' + key);
      if (!select) return;
      select.value = state[key];
      if (select.value !== state[key]) { state[key] = ''; select.value = ''; }
    });
    if (searchInput && searchInput.value !== state.q) searchInput.value = state.q;
    const count = PANEL.filter(function (key) { return state[key] !== ''; }).length;
    if (filterBadge) {
      filterBadge.hidden = !count;
      filterBadge.textContent = String(count);
    }
    if (filtersPanel && count && filtersPanel.hidden) setPanel(true);
  }

  function setPanel(open) {
    if (!filtersPanel) return;
    filtersPanel.hidden = !open;
    filtersToggle.setAttribute('aria-expanded', String(open));
  }

  // Oblibene, Moje a Sledovani autori se ukazou jen prihlasenemu.
  function syncScope() {
    if (!scopeBox) return;
    const me = TG.current();
    scopeBox.hidden = !me;
    if (!me && state.scope) state.scope = '';
    scopeBox.querySelectorAll('button').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.scope === state.scope));
    });
  }

  function syncUrl() {
    const next = new URLSearchParams();
    if (state.sort !== 'new') next.set('sort', state.sort);
    if (state.scope) next.set('scope', state.scope);
    if (state.q) next.set('q', state.q);
    FILTERS.forEach(function (key) { if (state[key] !== '') next.set(key, state[key]); });
    if (state.page > 1) next.set('page', String(state.page));
    if (userPage) next.set('jmeno', state.autor);
    const query = next.toString();
    history.replaceState(null, '', query ? location.pathname + '?' + query : location.pathname);
  }

  function userUrl(nickname) {
    return '/uzivatel?jmeno=' + encodeURIComponent(nickname);
  }

  /* --------------------------------------------------------------- helpers */

  // Stejna klavesnice ze vsech seznamu je jeden objekt, aby hvezdicka a srdicko sedely vsude.
  function canon(item) {
    const old = state.items.get(item.id);
    if (old) return Object.assign(old, item);
    state.items.set(item.id, item);
    return item;
  }

  function isMine(item) {
    const me = TG.current();
    return !!(me && me.id === item.user_id);
  }

  function starLabel(item) {
    return item.starred ? 'Hvězdička dána' : 'Dát hvězdičku';
  }

  // Na karte je v tlacitku jen pocet, popis je pro ctecky a napovedu.
  function paintStarButton(btn, item) {
    btn.classList.toggle('is-starred', !!item.starred);
    if (btn.dataset.compact) {
      TG.setStars(btn, item.star_count);
      btn.setAttribute('aria-label', starLabel(item) + ' (hvězdiček: ' + item.star_count + ')');
      btn.setAttribute('aria-pressed', String(!!item.starred));
    } else {
      TG.setStars(btn, starLabel(item));
    }
  }

  function makeStarButton(item, compact) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-star' + (compact ? ' btn-compact' : '');
    btn.dataset.starBtn = String(item.id);
    if (compact) btn.dataset.compact = '1';
    paintStarButton(btn, item);
    btn.title = isMine(item) ? 'Vlastní klávesnici nemůžeš hodnotit.' : 'Kliknutím přidáš nebo odebereš hvězdičku.';
    btn.disabled = isMine(item);
    btn.addEventListener('click', function (event) {
      event.stopPropagation();
      toggleStar(item, btn);
    });
    return btn;
  }

  function favLabel(item) {
    return item.favorited ? '♥ Uloženo' : '♡ Uložit';
  }

  function paintFavButton(btn, favorited) {
    btn.classList.toggle('is-fav', favorited);
    if (btn.dataset.compact) {
      btn.textContent = favorited ? '♥' : '♡';
      btn.setAttribute('aria-label', favorited ? 'Uloženo v oblíbených' : 'Uložit do oblíbených');
      btn.setAttribute('aria-pressed', String(favorited));
    } else {
      btn.textContent = favLabel({ favorited: favorited });
    }
  }

  function makeFavButton(item, compact) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-fav' + (compact ? ' btn-compact' : '');
    btn.dataset.favBtn = String(item.id);
    if (compact) btn.dataset.compact = '1';
    paintFavButton(btn, !!item.favorited);
    btn.title = 'Uložit do oblíbených (vidíš je jen ty)';
    btn.addEventListener('click', function (event) {
      event.stopPropagation();
      toggleFav(item);
    });
    return btn;
  }

  // Stitky jdou proklikat: nastavi filtr.
  function makeTags(item) {
    const list = element('div', 'card-tags');
    (item.tags || []).forEach(function (key) {
      if (!TG.TAGS[key]) return;
      const chip = button('tag-chip small', '#' + TG.TAGS[key], function (event) {
        event.stopPropagation();
        setTag(key);
      });
      list.appendChild(chip);
    });
    return list;
  }

  function makeCopies(item) {
    const p = element('p', 'copies', TG.copiesText(item.copy_count || 0));
    p.dataset.copiesFor = String(item.id);
    return p;
  }

  function makeMedia(item) {
    const media = document.createElement('div');
    media.className = 'card-media';
    media.appendChild(TG.keyboardPreview(item));
    return media;
  }

  function buildCard(item) {
    const card = document.createElement('article');
    card.className = 'card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.dataset.id = String(item.id);
    card.setAttribute('aria-label', item.title + ' od @' + item.nickname + ', otevřít detail');

    card.appendChild(makeMedia(item));

    const body = element('div', 'card-body');
    body.appendChild(TG.cardHead(item, userUrl(item.nickname)));
    if ((item.tags || []).length) body.appendChild(makeTags(item));

    const foot = element('div', 'card-foot');
    foot.appendChild(makeStarButton(item, true));
    foot.appendChild(makeFavButton(item, true));
    const copies = TG.makeCopiesBadge(item);
    foot.appendChild(copies);
    foot.appendChild(TG.useButtons(item));
    body.appendChild(foot);
    card.appendChild(body);

    function open() { openDetail(item, state.pageList); }
    card.addEventListener('click', open);
    card.addEventListener('keydown', function (event) {
      if (event.target !== card) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    });

    return card;
  }

  function renderInto(container, items) {
    container.innerHTML = '';
    state.pageList = items.map(canon);
    state.pageList.forEach(function (item) {
      container.appendChild(buildCard(item));
    });
  }

  /* --------------------------------------------------------------- starring */

  const starBusy = new Set();

  // Hvezdicka se zmeni hned; kdyz server odmitne, vrati se zpet.
  async function toggleStar(item, btn) {
    const me = await TG.needLogin('Pro hodnocení se přihlas.');
    if (!me) return;
    if (me.id === item.user_id) {
      TG.toast('Vlastní klávesnici nemůžeš hodnotit.', 'error');
      return;
    }
    if (starBusy.has(item.id)) return;
    starBusy.add(item.id);

    const before = { count: item.star_count, starred: !!item.starred };
    const now = !before.starred;
    applyStar(item.id, Math.max(0, before.count + (now ? 1 : -1)), now, true);
    try {
      const res = await TG.api('/api/keyboards/' + item.id + '/star', { method: 'POST' });
      applyStar(item.id, res.star_count, !!res.starred);
      if (userPage) loadUser();
    } catch (err) {
      applyStar(item.id, before.count, before.starred);
      TG.toast(err.message, 'error');
    } finally {
      starBusy.delete(item.id);
    }
  }

  const favBusy = new Set();

  async function toggleFav(item) {
    const me = await TG.needLogin('Oblíbené si můžeš ukládat po přihlášení.');
    if (!me || favBusy.has(item.id)) return;
    favBusy.add(item.id);
    const before = !!item.favorited;
    applyFav(item.id, !before);
    try {
      const res = await TG.api('/api/keyboards/' + item.id + '/favorite', { method: 'POST' });
      applyFav(item.id, !!res.favorited);
      TG.toast(res.favorited ? 'Uloženo do oblíbených.' : 'Odebráno z oblíbených.', 'success');
    } catch (err) {
      applyFav(item.id, before);
      TG.toast(err.message, 'error');
    } finally {
      favBusy.delete(item.id);
    }
  }

  function applyFav(id, favorited) {
    const item = state.items.get(id);
    if (item) item.favorited = favorited;
    if (detailDialog && detailDialog._item && detailDialog._item.id === id) detailDialog._item.favorited = favorited;
    document.querySelectorAll('[data-fav-btn="' + id + '"]').forEach(function (btn) {
      paintFavButton(btn, favorited);
    });
  }

  function followLabel(following) {
    return following ? '✓ Sleduješ' : '＋ Sledovat';
  }

  async function toggleFollow(nickname) {
    const me = await TG.needLogin('Autory můžeš sledovat po přihlášení.');
    if (!me) return;
    if (me.nickname.toLowerCase() === nickname.toLowerCase()) return;
    const key = nickname.toLowerCase();
    const before = followState(key);
    applyFollow(key, !before);
    try {
      const res = await TG.api('/api/users/' + encodeURIComponent(nickname) + '/follow', { method: 'POST' });
      applyFollow(key, !!res.following, res.followers);
      TG.toast(res.following ? 'Sleduješ @' + nickname + '.' : 'Už nesleduješ @' + nickname + '.', 'success');
    } catch (err) {
      applyFollow(key, before);
      TG.toast(err.message, 'error');
    }
  }

  function followState(key) {
    let value = false;
    state.items.forEach(function (item) { if (item.nickname.toLowerCase() === key) value = !!item.author_followed; });
    const btn = document.querySelector('[data-follow-btn="' + key + '"]');
    if (btn) value = btn.getAttribute('aria-pressed') === 'true';
    return value;
  }

  function applyFollow(key, following, followers) {
    state.items.forEach(function (item) { if (item.nickname.toLowerCase() === key) item.author_followed = following; });
    document.querySelectorAll('[data-follow-btn="' + key + '"]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(following));
      btn.classList.toggle('is-fav', following);
      btn.textContent = followLabel(following);
    });
    if (followers !== undefined && userPage) {
      const el = document.getElementById('user-followers');
      if (el) el.textContent = followers;
    }
  }

  function makeFollowButton(nickname, following) {
    const btn = button('btn btn-fav' + (following ? ' is-fav' : ''), followLabel(following), function () { toggleFollow(nickname); });
    btn.dataset.followBtn = nickname.toLowerCase();
    btn.setAttribute('aria-pressed', String(!!following));
    return btn;
  }

  function setTag(key) {
    if (detailDialog && detailDialog.open) detailDialog.close();
    state.tag = state.tag === key ? '' : key;
    state.page = 1;
    syncControls();
    syncUrl();
    loadGallery();
    scrollToSection('galerie');
  }

  function applyStar(id, count, starred, pop) {
    const item = state.items.get(id);
    if (item) {
      item.star_count = count;
      item.starred = starred;
    }
    document.querySelectorAll('[data-stars-for="' + id + '"]').forEach(function (el) {
      TG.setStars(el, count);
    });
    document.querySelectorAll('[data-star-btn="' + id + '"]').forEach(function (btn) {
      paintStarButton(btn, { starred: starred, star_count: count });
      if (pop && starred) {
        btn.classList.remove('pop');
        void btn.offsetWidth;
        btn.classList.add('pop');
      }
    });
    if (detailDialog && detailDialog.open && detailDialog._item && detailDialog._item.id === id) {
      detailDialog._item.star_count = count;
      detailDialog._item.starred = starred;
    }
  }

  /* ------------------------------------------------------------- detail */

  const TRAILS = { line: 'Čára', dashed: 'Čárkovaná', fire: 'Oheň', pixel: 'Pixelová', wavy: 'Vlnitá' };
  const ANIMS = { neon: 'Neon', paint: 'Výplň', ghost: 'Text', flip: 'Otočení písmen', pixel: 'Pixelious' };
  let detailPlayer = null;
  let tryout = null;

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function button(className, text, onClick) {
    const btn = element('button', className, text);
    btn.type = 'button';
    btn.addEventListener('click', onClick);
    return btn;
  }

  // Odkaz na vlastni pismo od autora; cil se nastavi jen pro https.
  function fontLink(item) {
    const url = String(item.font_url || '');
    if (url.indexOf('https://') !== 0) return null;
    let host = '';
    try { host = new URL(url).host; } catch (err) { return null; }
    const box = element('div', 'font-link');
    const link = element('a', 'btn btn-secondary btn-small', 'Stáhnout písmo ↗');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer nofollow ugc';
    box.appendChild(link);
    box.appendChild(element('p', 'form-note', 'Odkaz přidal autor a vede na ' + host + '. V ukázce je systémové písmo.'));
    return box;
  }

  // "Co design obsahuje": dvojice nazev a hodnota.
  function contents(item) {
    const style = item.style;
    const s = window.TK.model(style).s;
    const list = element('dl', 'facts');
    [
      ['Písmo', TG.hasOwnFont(item) ? item.font_name || 'Vlastní' : window.TK.fontName(s)],
      ['Efekt po kliknutí', s.key_glow === false ? 'vypnutý' : TG.effectName(style)],
      ['Stopa', s.swipe_trail ? TRAILS[s.trail_style] || s.trail_style : 'vypnutá'],
      ['Úspěšné slovo', s.swipe_glow === false ? 'bez animace' : ANIMS[s.glow_style] || s.glow_style],
      ['Řada číslic', s.show_number_row ? 'ano' : 'ne'],
      ['Rozložení', String(s.layout || 'qwertz').toUpperCase()]
    ].forEach(function (pair) {
      const row = element('div', 'fact');
      row.appendChild(element('dt', '', pair[0]));
      row.appendChild(element('dd', '', String(pair[1])));
      list.appendChild(row);
    });
    return list;
  }

  function toHex(c) {
    return '#' + c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('').toUpperCase();
  }

  // "Paleta barev": vzorek a hex; duha ma vlastni vzorek.
  function palette(style) {
    const model = window.TK.model(style);
    const s = model.s, th = model.th;
    const custom = s.theme === 'custom';
    const list = element('ul', 'palette');
    function add(name, color, isRainbow) {
      const li = element('li', '');
      const sample = element('span', 'swatch' + (isRainbow ? ' rainbow' : ''));
      sample.setAttribute('aria-hidden', 'true');
      if (!isRainbow) sample.style.background = toHex(color);
      li.appendChild(sample);
      li.appendChild(element('span', 'swatch-name', name));
      li.appendChild(element('span', 'swatch-hex', isRainbow ? 'Duha' : toHex(color)));
      list.appendChild(li);
    }
    add('Pozadí', th.bg, custom && s.custom_background === 'rainbow');
    add('Klávesy', th.key, custom && s.custom_key === 'rainbow');
    add('Text', th.text, custom && s.custom_text === 'rainbow');
    add('Akcent', th.accent, s.accent_color === 'rainbow');
    if (s.swipe_trail && s.trail_style !== 'fire') {
      add('Stopa', window.TK.col(s.trail_color, th.accent), s.trail_color === 'rainbow');
    }
    if (s.swipe_glow !== false) {
      add('Úspěšné slovo', window.TK.col(s.glow_color, th.accent), s.glow_color === 'rainbow');
    }
    return list;
  }

  // Textove pole a klikaci klavesnice pod nim.
  function makeTryout(style) {
    const box = element('div', 'try');
    box.appendChild(element('h3', 'label', 'Vyzkoušej si psaní'));
    const field = element('textarea', 'short');
    field.maxLength = 280;
    field.placeholder = 'Klepej na klávesy níže…';
    field.setAttribute('aria-label', 'Zkušební text');
    box.appendChild(field);
    const canvas = element('canvas', 'kb-canvas try-canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Klávesnice na zkoušku klepání');
    box.appendChild(canvas);
    box.appendChild(element('p', 'form-note', 'Klepni na klávesu nebo přejeď prstem přes písmena a uvidíš efekty vzhledu. Tah tu slovo nepíše, jen ukazuje stopu a animaci.'));
    tryout = window.TK.tryout(canvas, style, function (key) {
      if (key === '\b') field.value = Array.from(field.value).slice(0, -1).join('');
      else if (field.value.length + key.length <= 280) field.value += key;
      field.scrollTop = field.scrollHeight;
    });
    // Kdo zkousi psat, tomu ukazka neodskoci jinam.
    box.addEventListener('focusin', stopAuto);
    return box;
  }

  function stopTryout() {
    if (tryout) tryout.stop();
    tryout = null;
  }

  let detailList = [];

  // Nahodny rezim (z dlazdic nahore): dalsi klavesnice se losuje ze vsech a ukazka sama strida klepani a tah.
  let detailRandom = null;
  let autoTimer = 0;
  const TAP_PHASE_MS = 6300, SWIPE_PHASE_MS = 6400;

  function openDetail(item, list) {
    detailRandom = null;
    detailList = list && list.indexOf(item) >= 0 ? list : [item];
    showDetail(item);
  }

  function openRandom(item) {
    detailRandom = { history: [], auto: true };
    detailList = allRandom.length ? allRandom : [item];
    showDetail(item);
  }

  // Zkus: velky nahled, ve kterem se listuje vsemi klavesnicemi.
  function openTry() {
    const list = allRandom.length ? allRandom : state.pageList;
    if (list.length) openDetail(list[0], list);
    else TG.toast('Zatím tu není žádná klávesnice.');
  }

  function makeArrow(side, label, path, delta) {
    const arrow = button('detail-arrow ' + side, '', function () { stepDetail(delta); });
    arrow.setAttribute('aria-label', label);
    arrow.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + path + '</svg>';
    return arrow;
  }

  function pickRandom() {
    const current = detailDialog._item;
    const seen = detailRandom.history.concat(current);
    let fresh = detailList.filter(function (it) { return seen.indexOf(it) < 0; });
    if (!fresh.length) {
      detailRandom.history = [];
      fresh = detailList.filter(function (it) { return it !== current; });
    }
    return fresh.length ? fresh[Math.floor(Math.random() * fresh.length)] : null;
  }

  function setPhase(phase) {
    const squares = detailContent.querySelectorAll('.kb-side canvas');
    squares.forEach(function (c, i) {
      c.classList.toggle('is-live', phase === (i === 0 ? 'tap' : 'swipe'));
      c.classList.toggle('is-idle', phase !== (i === 0 ? 'tap' : 'swipe'));
    });
  }

  function clearAuto() {
    clearTimeout(autoTimer);
    autoTimer = 0;
  }

  function runAuto() {
    clearAuto();
    if (!detailRandom || !detailRandom.auto || !detailDialog.open) return;
    setPhase('tap');
    autoTimer = setTimeout(function () {
      setPhase('swipe');
      autoTimer = setTimeout(function () { stepDetail(1); }, SWIPE_PHASE_MS);
    }, TAP_PHASE_MS);
  }

  function showDetail(item) {
    if (!detailDialog || !detailContent) return;
    clearAuto();
    detailDialog._item = item;
    detailContent.innerHTML = '';
    if (detailPlayer) detailPlayer.stop();
    detailPlayer = null;
    stopTryout();
    stopShowcase();

    const accent = item.style && /^#[0-9a-f]{6}$/i.test(item.style.accent_color || '') ? item.style.accent_color : '';
    detailDialog.style.borderColor = accent || 'transparent';

    const media = element('div', 'detail-media');
    const stage = element('div', 'detail-stage');
    media.appendChild(stage);
    let canvas = null;
    if (item.style) {
      canvas = element('canvas', 'kb-canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Ukázka psaní tahem na klávesnici ' + item.title);
      stage.appendChild(window.TK.combo(canvas, item.style));
    } else {
      stage.appendChild(TG.keyboardPreview(item));
    }

    const body = element('div', 'detail-body');

    const head = element('div', 'detail-head');
    head.appendChild(TG.avatar(item.nickname, 'avatar-big'));
    const who = element('div', 'card-who');
    who.appendChild(element('h2', '', item.title));
    const meta = element('p', 'card-author', 'od ');
    const author = element('a', 'author-link', '@' + item.nickname);
    author.href = userUrl(item.nickname);
    meta.appendChild(author);
    meta.appendChild(document.createTextNode(' · ' + TG.relativeDate(item.created_at)));
    meta.title = 'Přidáno ' + TG.formatDate(item.created_at);
    who.appendChild(meta);
    head.appendChild(who);
    body.appendChild(head);

    if (item.description) body.appendChild(element('p', 'detail-desc', item.description));
    if ((item.tags || []).length) body.appendChild(makeTags(item));

    const stats = element('div', 'detail-stats');
    const stars = element('span', 'card-stars');
    TG.setStars(stars, item.star_count);
    stars.dataset.starsFor = String(item.id);
    stats.appendChild(stars);
    stats.appendChild(makeCopies(item));
    body.appendChild(stats);

    const use = TG.useButtons(item);
    use.classList.add('use-wide');
    media.appendChild(use);

    const actions = element('div', 'detail-actions');
    actions.appendChild(makeStarButton(item));
    actions.appendChild(makeFavButton(item));
    const me = TG.current();
    if (!me || me.id !== item.user_id) actions.appendChild(makeFollowButton(item.nickname, item.author_followed));
    body.appendChild(actions);

    // Snimek hned za akcemi: u vlastniho pisma je to jedine misto, kde je videt.
    if (item.image_path) {
      body.appendChild(element('h3', 'label', TG.hasOwnFont(item) ? 'Takhle vypadá s vlastním písmem' : 'Snímek od autora'));
      const img = element('img', 'shot');
      img.src = item.image_path;
      img.alt = 'Snímek klávesnice ' + item.title;
      body.appendChild(img);
    }

    if (item.style) {
      const columns = element('div', 'detail-columns');
      const left = element('div', '');
      left.appendChild(element('h3', 'label', 'Co design obsahuje'));
      left.appendChild(contents(item));
      const right = element('div', '');
      right.appendChild(element('h3', 'label', 'Paleta barev'));
      right.appendChild(palette(item.style));
      columns.appendChild(left);
      columns.appendChild(right);
      body.appendChild(columns);
      if (!TG.hasOwnFont(item) && !window.TK.fontAvailable(window.TK.model(item.style).s)) {
        body.appendChild(element('p', 'form-note', 'Písmo tohoto vzhledu je v náhledu nahrazené systémovým.'));
      }
    } else if (TG.hasOwnFont(item)) {
      body.appendChild(element('p', 'form-note', 'Vlastní písmo: ' + (item.font_name || 'bez názvu')));
    }
    const link = fontLink(item);
    if (link) body.appendChild(link);

    body.appendChild(element('h3', 'label', 'Jak použít'));
    body.appendChild(element('p', 'form-note', 
      'Klepni na Použít, otevře se Tomovnice a vybereš profil. Nebo kód zkopíruj: Vzhled a rozložení → Vložit kód → Použít kód.'));
    body.appendChild(element('div', 'code-box', item.code));

    if (item.style && window.TK.tryout) body.appendChild(makeTryout(item.style));

    const at = detailList.indexOf(item);
    if (detailList.length > 1) {
      stage.appendChild(makeArrow('prev', 'Předchozí klávesnice', '<path d="M15 5l-7 7 7 7"/>', -1));
      stage.appendChild(makeArrow('next', detailRandom ? 'Další náhodná klávesnice' : 'Další klávesnice', '<path d="M9 5l7 7-7 7"/>', 1));
      const nav = element('div', 'detail-nav');
      if (detailRandom) {
        const auto = button('btn btn-small', detailRandom.auto ? '⏸ Automaticky' : '▶ Automaticky', function () {
          detailRandom.auto = !detailRandom.auto;
          auto.textContent = detailRandom.auto ? '⏸ Automaticky' : '▶ Automaticky';
          auto.setAttribute('aria-pressed', String(detailRandom.auto));
          if (detailRandom.auto) runAuto();
          else { clearAuto(); setPhase(''); }
        });
        auto.setAttribute('aria-pressed', String(detailRandom.auto));
        nav.appendChild(auto);
      } else {
        nav.appendChild(element('span', 'detail-pos', (at + 1) + ' / ' + detailList.length));
      }
      detailContent.appendChild(nav);
    }
    detailContent.appendChild(media);
    detailContent.appendChild(body);
    if (!detailDialog.open) detailDialog.showModal();
    detailDialog.scrollTop = 0;
    if (canvas) detailPlayer = window.TK.play(canvas, item.style);
    runAuto();
  }

  function stepDetail(delta) {
    const before = detailDialog._item;
    const arrow = document.activeElement && document.activeElement.closest('.detail-arrow');
    const side = arrow ? (arrow.classList.contains('prev') ? '.prev' : '.next') : '';
    moveDetail(delta);
    if (detailDialog._item === before) return;
    detailContent.querySelector('.detail-stage').classList.add(delta < 0 ? 'from-left' : 'from-right');
    const again = side && detailContent.querySelector('.detail-arrow' + side);
    if (again) again.focus({ preventScroll: true });
  }

  function moveDetail(delta) {
    if (detailRandom) {
      let target;
      if (delta < 0) {
        target = detailRandom.history.pop() || pickRandom();
      } else {
        target = pickRandom();
        if (target) detailRandom.history.push(detailDialog._item);
      }
      if (target) showDetail(target);
      return;
    }
    if (detailList.length < 2) return;
    const at = (detailList.indexOf(detailDialog._item) + delta + detailList.length) % detailList.length;   // dokola
    openDetail(detailList[at], detailList);
  }

  // Sipky na klavesnici a tah prstem do stran listuji detailem.
  document.addEventListener('keydown', function (event) {
    if (!detailDialog || !detailDialog.open || event.altKey || event.ctrlKey || event.metaKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); stepDetail(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); stepDetail(1); }
  });
  function stopAuto() {
    if (!detailRandom || !detailRandom.auto) return;
    detailRandom.auto = false;
    clearAuto();
    setPhase('');
    const toggle = detailContent.querySelector('.detail-nav .btn[aria-pressed]');
    if (toggle) { toggle.textContent = '▶ Automaticky'; toggle.setAttribute('aria-pressed', 'false'); }
  }
  // Kdyz si ctenar neco prohlizi, zkousi psat nebo kopiruje, automaticke prepinani se zastavi.
  if (detailContent) detailContent.addEventListener('pointerdown', function (event) {
    if (event.target.closest('.detail-body, .detail-media > .use-row')) stopAuto();
  });
  if (detailContent) {
    let touch = null;
    detailContent.addEventListener('touchstart', function (event) {
      // Ve zkousce psani se tahne po klavesach, tam nelistujeme.
      if (event.touches.length !== 1 || event.target.closest('.try')) { touch = null; return; }
      touch = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    detailContent.addEventListener('touchend', function (event) {
      if (!touch) return;
      const dx = event.changedTouches[0].clientX - touch.x;
      const dy = event.changedTouches[0].clientY - touch.y;
      touch = null;
      if (Math.abs(dx) > 50 && Math.abs(dy) < Math.abs(dx) * 0.6) stepDetail(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  if (detailDialog) detailDialog.addEventListener('close', function () {
    clearAuto();
    if (detailPlayer) detailPlayer.stop();
    detailPlayer = null;
    stopTryout();
    startShowcase();
  });

  /* ------------------------------------------------ vic klavesnic najednou */

  // Kazda dlazdice prehrava psani tahem; bezi jen ty, ktere jsou na obrazovce.
  let tiles = [];
  let week = null;   // ukazka "Klavesnice tydne" nahore; stejna pravidla jako u dlazdic
  const watcher = window.IntersectionObserver ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      const tile = week && week.canvas === entry.target ? week :
        tiles.find(function (t) { return t.canvas === entry.target; });
      if (!tile) return;
      tile.visible = entry.isIntersecting;
      syncTile(tile);
    });
  }) : null;

  function syncTile(tile) {
    const run = tile.visible && !(detailDialog && detailDialog.open);
    if (run && !tile.player) tile.player = window.TK.play(tile.canvas, tile.item.style, tile.offset);
    if (!run && tile.player) {
      tile.player.stop();
      tile.player = null;
    }
  }

  function stopShowcase() {
    tiles.concat(week ? [week] : []).forEach(function (tile) {
      if (tile.player) tile.player.stop();
      tile.player = null;
    });
  }

  function startShowcase() {
    tiles.forEach(syncTile);
    if (week) syncTile(week);
  }

  const TILES = 6;
  const ROTATE_MS = 4000;
  const MOVE_MS = 800;
  let allRandom = [];   // vsechny klavesnice z nahodne zasoby, mezi nimi se losuje v detailu
  let pool = [];        // fronta klavesnic, ktere cekaji na navrat nahoru
  let rotateTimer = 0;
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function makeTile(source, offset) {
    const item = canon(source);
    const figure = element('figure', 'tile');
    const open = button('tile-open', '', function () { openRandom(item); });
    open.setAttribute('aria-label', item.title + ', otevřít detail');
    const canvas = element('canvas', 'kb-canvas');
    open.appendChild(canvas);
    const caption = element('figcaption', 'tile-caption');
    caption.appendChild(element('span', 'tile-title', item.title));
    caption.appendChild(TG.makeCopiesBadge(item));
    const btns = element('span', 'tile-btns');
    const use = button('tile-copy tile-use', 'Použít', function () { TG.useCode(item); });
    use.title = TG.USE_TITLE;
    btns.appendChild(use);
    btns.appendChild(button('tile-copy', 'Kopírovat', function () { TG.copyCode(item); }));
    caption.appendChild(btns);
    figure.appendChild(open);
    figure.appendChild(caption);
    return { item: item, figure: figure, canvas: canvas, offset: offset, visible: !watcher, player: null };
  }

  function watchTile(tile) {
    if (watcher) watcher.observe(tile.canvas);
    else syncTile(tile);
  }

  function setupShowcase(items) {
    stopShowcase();
    if (watcher) {
      watcher.disconnect();
      if (week) watcher.observe(week.canvas);
    }
    clearInterval(rotateTimer);
    showcase.innerHTML = '';
    tiles = items.slice(0, TILES).map(function (item, index) { return makeTile(item, index * 1400); });
    pool = items.slice(TILES);
    allRandom = items.map(canon);
    pool = allRandom.slice(TILES);
    tiles.forEach(function (tile) {
      showcase.appendChild(tile.figure);
      watchTile(tile);
    });
    document.getElementById('showcase-section').hidden = !tiles.length;
    rotateTimer = setInterval(rotate, ROTATE_MS);
  }

  function slide(el, x, y, leaving, delay) {
    const away = 'translate(' + x + 'px, ' + y + 'px)';
    return el.animate(
      [{ transform: leaving ? 'none' : away }, { transform: leaving ? away : 'none' }],
      { duration: MOVE_MS, delay: delay || 0, easing: 'ease-in-out', fill: leaving ? 'forwards' : 'backwards' });
  }

  // Posuv po radach, jedna rada po druhe: spodni rada odjede doprava, az je pryc, sjede o radu niz
  // rada nad ni, pak dalsi, a nakonec nahoru prijede zleva nova rada.
  function rotate() {
    if (document.hidden || (detailDialog && detailDialog.open)) return;
    // Pod mysi nebo pri ovladani klavesnici se nehybe.
    if ((window.matchMedia('(hover: hover)').matches && showcase.matches(':hover')) || showcase.querySelector(':focus-visible')) return;
    const columns = getComputedStyle(showcase).gridTemplateColumns.split(' ').length;
    if (tiles.length <= columns) return;

    const before = tiles.map(function (t) { return t.figure.getBoundingClientRect(); });
    const stay = tiles.slice(0, tiles.length - columns);
    const leaving = tiles.slice(tiles.length - columns);
    leaving.forEach(function (tile) { pool.push(tile.item); });
    const coming = pool.splice(0, columns).map(function (item, i) { return makeTile(item, leaving[i].offset); });

    // Odjizdejici dlazdice zustanou na miste mimo mrizku, dokud nezmizi za okrajem.
    const base = showcase.getBoundingClientRect();
    leaving.forEach(function (tile, i) {
      const at = before[stay.length + i], style = tile.figure.style;
      if (watcher) watcher.unobserve(tile.canvas);
      if (tile.player) tile.player.stop();
      tile.player = null;
      tile.figure.inert = true;
      style.position = 'absolute';
      style.left = (at.left - base.left) + 'px';
      style.top = (at.top - base.top) + 'px';
      style.width = at.width + 'px';
      style.height = at.height + 'px';
    });
    tiles = coming.concat(stay);
    showcase.prepend.apply(showcase, coming.map(function (t) { return t.figure; }));
    coming.forEach(watchTile);

    if (calm) {
      leaving.forEach(function (tile) { tile.figure.remove(); });
      return;
    }
    const screen = document.documentElement.clientWidth;
    leaving.forEach(function (tile, i) {
      const done = function () { tile.figure.remove(); };
      slide(tile.figure, screen - before[stay.length + i].left, 0, true).finished.then(done, done);
    });
    const rows = Math.ceil(stay.length / columns);
    stay.forEach(function (tile, i) {
      const now = tile.figure.getBoundingClientRect();
      const row = Math.floor(i / columns);
      slide(tile.figure, before[i].left - now.left, before[i].top - now.top, false, (rows - row) * MOVE_MS);
    });
    coming.forEach(function (tile) {
      slide(tile.figure, -tile.figure.getBoundingClientRect().right, 0, false, rows * MOVE_MS);
    });
  }

  /* --------------------------------------------------------- pagination */

  function renderPagination() {
    if (!pagination) return;
    pagination.innerHTML = '';
    const total = state.totalPages;
    if (total <= 1) return;

    function pageButton(page, label, opts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      if (page === state.page) btn.setAttribute('aria-current', 'page');
      if (opts && opts.disabled) btn.disabled = true;
      else btn.addEventListener('click', function () {
        state.page = page;
        loadGallery();
        scrollToSection('galerie');
      });
      return btn;
    }

    pagination.appendChild(pageButton(state.page - 1, '‹ Předchozí', { disabled: state.page <= 1 }));

    const pages = [];
    for (let p = 1; p <= total; p++) {
      if (p === 1 || p === total || Math.abs(p - state.page) <= 1) pages.push(p);
    }
    let previous = 0;
    pages.forEach(function (p) {
      if (previous && p - previous > 1) {
        const dots = document.createElement('span');
        dots.className = 'dots';
        dots.textContent = '…';
        pagination.appendChild(dots);
      }
      pagination.appendChild(pageButton(p, String(p)));
      previous = p;
    });

    pagination.appendChild(pageButton(state.page + 1, 'Další ›', { disabled: state.page >= total }));
  }

  /* ------------------------------------------------------------- loading */

  async function loadUser() {
    const title = document.getElementById('user-nick');
    try {
      const data = await TG.api('/api/users/' + encodeURIComponent(state.autor || '-'));
      title.textContent = '@' + data.nickname;
      TG.paintAvatar(document.getElementById('user-avatar'), data.nickname);
      TG.setStars(document.getElementById('user-stars'), data.totalStars);
      document.getElementById('user-count').textContent = data.keyboardCount;
      document.getElementById('user-followers').textContent = data.followers;
      const follow = document.getElementById('follow-btn');
      if (follow) {
        follow.hidden = data.isSelf;
        if (!data.isSelf) {
          follow.dataset.followBtn = data.nickname.toLowerCase();
          follow.setAttribute('aria-pressed', String(data.following));
          follow.classList.toggle('is-fav', data.following);
          follow.textContent = followLabel(data.following);
          if (!follow._wired) {
            follow._wired = true;
            follow.addEventListener('click', function () { toggleFollow(data.nickname); });
          }
        }
      }
      document.title = '@' + data.nickname + ' – Galerie Tomovnice';
    } catch (err) {
      title.textContent = err.message;
    }
  }

  function skeletonCard() {
    const card = element('div', 'card skeleton-card');
    card.setAttribute('aria-hidden', 'true');
    card.appendChild(element('div', 'skeleton sk-media'));
    card.appendChild(element('div', 'skeleton sk-line'));
    card.appendChild(element('div', 'skeleton sk-line short'));
    return card;
  }

  function showSkeletons() {
    grid.innerHTML = '';
    grid.setAttribute('aria-busy', 'true');
    for (let i = 0; i < 6; i++) grid.appendChild(skeletonCard());
  }

  async function loadFeatured() {
    if (!showcase) return;
    // Hned ukaz prazdne dlazdice, ať stranka neskace.
    if (!tiles.length) {
      const section = document.getElementById('showcase-section');
      showcase.innerHTML = '';
      for (let i = 0; i < TILES; i++) {
        const sk = element('figure', 'tile skeleton-tile');
        sk.setAttribute('aria-hidden', 'true');
        sk.appendChild(element('div', 'skeleton sk-media'));
        showcase.appendChild(sk);
      }
      section.hidden = false;
    }
    try {
      const data = await TG.api('/api/keyboards/random');
      setupShowcase(data.items || []);
    } catch (err) {
      if (!tiles.length) {
        showcase.innerHTML = '';
        document.getElementById('showcase-section').hidden = true;
      }
    }
  }

  // Prazdny stav podle toho, kdo se dival a co.
  function renderEmpty() {
    if (!emptyBox) return;
    const title = document.getElementById('empty-title');
    const add = document.getElementById('empty-add');
    const reset = document.getElementById('empty-reset');
    const me = TG.current();
    const own = userPage
      ? !!(me && me.nickname.toLowerCase() === state.autor.toLowerCase())
      : state.scope === 'mine';
    if (add) add.hidden = true;
    if (reset) reset.hidden = true;
    if (state.q || FILTERS.some(function (key) { return state[key] !== ''; })) {
      title.textContent = 'Nic takového jsme nenašli.';
      if (reset) reset.hidden = false;
    } else if (state.scope === 'fav') {
      title.textContent = 'Zatím nemáš nic v oblíbených. U klávesnice klepni na srdíčko ♡.';
    } else if (state.scope === 'follow') {
      title.textContent = 'Zatím nikoho nesleduješ nebo sledovaní autoři nic nepřidali. Klepni na „＋ Sledovat“ u autora.';
    } else if (own) {
      title.textContent = 'Zatím jsi nepřidal žádnou klávesnici.';
      if (add) { add.textContent = 'Přidej první klávesnici'; add.hidden = false; }
    } else if (userPage) {
      title.textContent = 'Tenhle uživatel zatím nic nepřidal.';
    } else {
      title.textContent = 'Zatím tu nejsou žádné klávesnice.';
      if (add) { add.textContent = 'Přidat klávesnici'; add.hidden = false; }
    }
  }

  async function loadGallery() {
    const query = new URLSearchParams();
    query.set('page', String(state.page));
    query.set('sort', state.sort);
    if (userPage) query.set('autor', state.autor || '-');

    showSkeletons();
    if (emptyBox) emptyBox.hidden = true;
    syncScope();
    if (state.scope) query.set('scope', state.scope);
    if (state.q) query.set('q', state.q);
    FILTERS.forEach(function (key) { if (state[key] !== '') query.set(key, state[key]); });

    try {
      const data = await TG.api('/api/keyboards?' + query.toString());
      state.total = data.total;
      state.totalPages = data.totalPages;
      if (state.page > data.totalPages) {
        state.page = data.totalPages;
        return loadGallery();
      }
      grid.removeAttribute('aria-busy');
      grid.innerHTML = '';
      renderInto(grid, data.items || []);

      renderEmpty();
      if (emptyBox) emptyBox.hidden = state.total !== 0;
      if (countEl) countEl.textContent = state.total + ' ' + TG.plural(state.total, 'klávesnice', 'klávesnice', 'klávesnic');
      renderPagination();
      syncUrl();
      markNav();
    } catch (err) {
      grid.removeAttribute('aria-busy');
      grid.innerHTML = '';
      const box = document.createElement('div');
      box.className = 'empty';
      box.textContent = 'Klávesnice se nepodařilo načíst. ' + err.message + ' ';
      box.appendChild(button('btn btn-small', 'Zkusit znovu', loadGallery));
      grid.appendChild(box);
    }
  }

  if (sortSelect) {
    sortSelect.addEventListener('change', function () {
      state.sort = sortSelect.value;
      state.navNew = state.sort === 'new';
      state.navCreators = false;
      state.page = 1;
      syncUrl();
      loadGallery();
    });
  }

  function reload() {
    state.page = 1;
    state.navCreators = false;
    syncControls();
    syncUrl();
    loadGallery();
  }

  function scrollToSection(id) {
    const target = document.getElementById(id);
    if (target && !target.hidden) target.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }

  if (scopeBox) {
    scopeBox.addEventListener('click', function (event) {
      const btn = event.target.closest('button[data-scope]');
      if (!btn) return;
      state.scope = state.scope === btn.dataset.scope ? '' : btn.dataset.scope;
      reload();
    });
  }

  if (searchInput) {
    let searchTimer = 0;
    searchInput.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        const value = searchInput.value.trim().slice(0, 40);
        if (value === state.q) return;
        state.q = value;
        reload();
      }, 300);
    });
  }

  if (filtersToggle) filtersToggle.addEventListener('click', function () { setPanel(filtersPanel.hidden); });

  FILTERS.forEach(function (key) {
    const select = document.getElementById('f-' + key);
    if (select) select.addEventListener('change', function () { state[key] = select.value; reload(); });
  });

  // Rolovaci pilulky: stitky a efekt po klepnuti.
  function buildPills(box, key, all, values) {
    if (!box) return;
    [['', all]].concat(Object.keys(values).map(function (value) { return [value, values[value]]; })).forEach(function (pair) {
      const pill = button('pill', pair[1], function () {
        state[key] = pair[0];
        reload();
      });
      pill.dataset.value = pair[0];
      pill.setAttribute('aria-pressed', String(pair[0] === ''));
      box.appendChild(pill);
    });
  }
  buildPills(tagPills, 'tag', 'Vše', TG.TAGS);
  buildPills(tapPills, 'tap', 'Všechny efekty', TG.EFFECTS);

  function resetFilters() {
    state.q = '';
    FILTERS.forEach(function (key) { state[key] = ''; });
    if (searchInput) searchInput.value = '';
    reload();
  }
  if (filtersReset) filtersReset.addEventListener('click', resetFilters);
  const emptyReset = document.getElementById('empty-reset');
  if (emptyReset) emptyReset.addEventListener('click', resetFilters);

  /* ------------------------------------------------- hero, tyden a tvurci */

  function setStat(id, value, one, few, many) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = value.toLocaleString('cs-CZ');
    document.getElementById(id + '-label').textContent = TG.plural(value, one, few, many);
  }

  async function loadStats() {
    const box = document.getElementById('hero-stats');
    if (!box) return;
    try {
      const data = await TG.api('/api/stats');
      setStat('stat-keyboards', data.keyboards, 'klávesnice', 'klávesnice', 'klávesnic');
      setStat('stat-authors', data.authors, 'autor', 'autoři', 'autorů');
      setStat('stat-copies', data.copies, 'zkopírování', 'zkopírování', 'zkopírování');
      box.hidden = false;
    } catch (err) {
      box.hidden = true;
    }
  }

  function dropWeek() {
    if (!week) return;
    if (watcher) watcher.unobserve(week.canvas);
    if (week.player) week.player.stop();
    week = null;
  }

  async function loadWeek() {
    const card = document.getElementById('week-card');
    if (!card) return;
    let item = null;
    try {
      item = (await TG.api('/api/keyboards/week')).item;
    } catch (err) { /* bez dat se karta schova */ }
    dropWeek();
    card.innerHTML = '';
    card.hidden = !item || !item.style;
    card.closest('.hero').classList.toggle('solo', card.hidden);
    if (card.hidden) return;
    item = canon(item);

    const top = element('div', 'week-top');
    top.appendChild(element('span', 'week-badge', 'Klávesnice týdne'));
    const stars = element('span', 'card-stars');
    TG.setStars(stars, item.star_count);
    stars.dataset.starsFor = String(item.id);
    top.appendChild(stars);
    card.appendChild(top);

    const canvas = element('canvas', 'kb-canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Živá ukázka klávesnice ' + item.title);
    canvas.style.aspectRatio = window.TK.WIDTH + ' / ' + window.TK.model(item.style).L.height;
    card.appendChild(canvas);

    const who = element('div', 'card-head');
    who.appendChild(TG.avatar(item.nickname));
    const main = element('div', 'card-who');
    main.appendChild(element('h2', 'week-title', item.title));
    const by = element('p', 'card-author', 'od ');
    const author = element('a', 'author-link', '@' + item.nickname);
    author.href = userUrl(item.nickname);
    by.appendChild(author);
    main.appendChild(by);
    main.appendChild(makeCopies(item));
    who.appendChild(main);
    card.appendChild(who);

    const actions = element('div', 'card-actions');
    actions.appendChild(button('btn', 'Otevřít náhled', function () {
      openDetail(item, [item].concat(allRandom.filter(function (it) { return it !== item; })));
    }));
    actions.appendChild(TG.useButtons(item));
    card.appendChild(actions);

    week = { item: item, canvas: canvas, offset: 0, visible: !watcher, player: null };
    watchTile(week);
  }

  async function loadCreators() {
    const section = document.getElementById('tvurci');
    if (!section) return;
    const box = document.getElementById('creators');
    let items = [];
    try {
      items = (await TG.api('/api/creators')).items || [];
    } catch (err) { /* sekce zustane schovana */ }
    box.innerHTML = '';
    items.forEach(function (creator, index) {
      const link = element('a', 'creator');
      link.href = userUrl(creator.nickname);
      const top = element('span', 'creator-top');
      top.appendChild(TG.avatar(creator.nickname, 'avatar-big'));
      if (index < 3) top.appendChild(element('span', 'creator-rank', '#' + (index + 1)));
      link.appendChild(top);
      link.appendChild(element('strong', 'creator-name', '@' + creator.nickname));
      link.appendChild(element('span', 'meta', creator.keyboardCount + ' ' +
        TG.plural(creator.keyboardCount, 'klávesnice', 'klávesnice', 'klávesnic') + ' · ' + creator.copies + ' zkopírování'));
      box.appendChild(link);
    });
    section.hidden = !items.length;
  }

  /* ------------------------------------------------- navigace na titulni */

  document.addEventListener('tg:nav', function (event) {
    if (userPage) return;
    const go = event.detail.go;
    if (go === 'try') { openTry(); return; }
    if (go === 'creators') {
      state.navCreators = true;
      markNav();
      scrollToSection('tvurci');
      return;
    }
    state.scope = go === 'fav' ? 'fav' : '';
    if (go === 'trend') state.sort = 'copies';
    else if (go !== 'fav') state.sort = 'new';
    state.navNew = go === 'new';
    markSort();
    reload();
    markNav();
    scrollToSection('galerie');
  });

  // Enter v hledani rovnou posune na vysledky.
  if (searchInput) searchInput.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const value = searchInput.value.trim().slice(0, 40);
    if (value !== state.q) { state.q = value; reload(); }
    searchInput.blur();
    scrollToSection('galerie');
  });

  document.addEventListener('tg:auth', function () {
    if (wantedScope && TG.current()) {
      state.scope = wantedScope;
      wantedScope = '';
      state.page = 1;
    }
    loadFeatured();
    loadWeek();
    loadGallery();
  });

  if (userPage) loadUser();
  // Nejdriv zjistime, kdo je prihlaseny (kvuli "Moje" a prazdnemu stavu), pak nacteme galerii.
  showSkeletons();
  TG.me().then(function (user) {
    if (user) wantedScope = '';
    else if (wantedScope) TG.openAuth('login');
    syncScope();
    syncControls();
    markNav();
    loadStats();
    Promise.all([loadFeatured(), loadWeek(), loadGallery(), loadCreators()]).then(function () {
      if (startTry) openTry();
      if (startHash === '#galerie' || startHash === '#tvurci') {
        if (startHash === '#tvurci') { state.navCreators = true; markNav(); }
        scrollToSection(startHash.slice(1));
      }
    });
  });
})();

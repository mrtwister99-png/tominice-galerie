'use strict';

/* TOMOVNICE GALLERY – homepage and user page: design of the day, wall of live keyboards, stars, pagination, showroom */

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
    total: 0,
    sizes: { big: [], mid: [] }
  };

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

  const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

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

  // Ziva klavesnice do dlazdice; bez rozbaleneho vzhledu jen hlaska.
  function makeMedia(item) {
    const media = element('div', 'card-media');
    media.appendChild(item.style && window.TK.alive ? window.TK.alive(item.style, item.title) : TG.keyboardPreview(item));
    return media;
  }

  // Dlazdice zdi: velikost urcuje, kolikrat se klavesnice zkopirovala.
  function buildCard(item) {
    const size = state.sizes.big.indexOf(item.id) >= 0 ? 'big' : state.sizes.mid.indexOf(item.id) >= 0 ? 'mid' : 'small';
    const card = element('article', 'card wall-card size-' + size);
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.dataset.id = String(item.id);
    card.setAttribute('aria-label', item.title + ' od @' + item.nickname + ', otevřít v showroomu');
    TG.skin(card, item.style);
    card.appendChild(makeMedia(item));

    const body = element('div', 'card-body');
    body.appendChild(TG.cardHead(item, userUrl(item.nickname)));
    if (size !== 'small') {
      if (size === 'mid' && item.description) body.appendChild(element('p', 'wall-desc', item.description));
      if ((item.tags || []).length) body.appendChild(makeTags(item));
    }
    const foot = element('div', 'card-foot');
    foot.appendChild(makeStarButton(item, true));
    if (size !== 'small') foot.appendChild(makeFavButton(item, true));
    foot.appendChild(TG.makeCopiesBadge(item));
    foot.appendChild(TG.useButtons(item));
    body.appendChild(foot);
    card.appendChild(body);

    function open() { openDetail(item, state.pageList, card); }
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

  /* ----------------------------------------------------------- showroom */

  const TRAILS = { line: 'Čára', dashed: 'Čárkovaná', fire: 'Oheň', pixel: 'Pixelová', wavy: 'Vlnitá', neon: 'Neonový', ribbon: 'Stuha', bolt: 'Blesk' };
  const TRACES = { off: 'bez stopy', none: 'Klasická', press: 'Zamáčknutí', wave: 'Vlna', domino: 'Domino', draw: 'Kreslení', smoke: 'Kouř', lines: 'Random linka' };
  const ANIMS = { neon: 'Neon', paint: 'Výplň', ghost: 'Text', flip: 'Otočení písmen', pixel: 'Pixelious', turn: '3D obrat', stars: 'All Stars' };
  let stage = null;   // klavesnice k psani v showroomu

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
    const link = element('a', 'btn btn-secondary btn-small', 'Stránka písma ↗');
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
      ['Ocas', s.swipe_trail ? TRAILS[s.trail_style] || s.trail_style : 'vypnutý'],
      ['Stopa', s.trail_lift && s.trail_extra === 'none' ? 'Zdvih' : TRACES[s.trail_extra] || s.trail_extra],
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
      add('Ocas', window.TK.col(s.trail_color, th.accent), s.trail_color === 'rainbow');
    }
    if (s.swipe_glow !== false) {
      add('Úspěšné slovo', window.TK.col(s.glow_color, th.accent), s.glow_color === 'rainbow');
    }
    return list;
  }

  let detailList = [];

  // `from` = tlacitko nebo dlazdice, ze ktere okno vyroste a do ktere se zase zavre.
  function openDetail(item, list, from) {
    detailList = list && list.indexOf(item) >= 0 ? list : [item];
    const fresh = detailDialog && !detailDialog.open;
    showDetail(item);
    if (fresh) growFrom(from);
  }

  let opener = null, windowMoves = [];

  function stopWindow() {
    windowMoves.forEach(function (move) { move.onfinish = null; move.cancel(); });
    windowMoves = [];
  }

  // Tvar okna jako tlacitko `opener`; kdyz uz neni videt, bod dole uprostred.
  function openerShape() {
    const W = window.innerWidth, H = window.innerHeight;
    let box = opener && opener.isConnected ? opener.getBoundingClientRect() : null;
    if (!box || !box.width || box.bottom <= 0 || box.top >= H || box.right <= 0 || box.left >= W) box = { left: W / 2, right: W / 2, top: H, bottom: H, width: 0, height: 0 };
    const round = opener && box.width ? Math.min(parseFloat(getComputedStyle(opener).borderTopLeftRadius) || 0, box.width / 2, box.height / 2) : 0;
    const edge = function (v) { return Math.max(0, v) + 'px'; };
    return {
      clip: 'inset(' + [box.top, W - box.right, H - box.bottom, box.left].map(edge).join(' ') + ' round ' + round + 'px)',
      center: (box.left + box.width / 2) + 'px ' + (box.top + box.height / 2) + 'px'
    };
  }

  // Okno vyroste z tlacitka (open), nebo se do nej stahne.
  function morphWindow(open, done) {
    stopWindow();
    const shape = openerShape(), card = detailDialog.querySelector('.modal-card');
    const timing = { duration: open ? 420 : 380, easing: open ? 'cubic-bezier(.2, .8, .2, 1)' : 'cubic-bezier(.6, 0, .8, .3)', fill: open ? 'none' : 'forwards' };
    const run = function (el, small, full, extra) {
      windowMoves.push(el.animate(open ? [small, full] : [full, small], Object.assign({}, timing, extra)));
    };
    run(detailDialog, { clipPath: shape.clip }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' });
    run(card, { transform: 'scale(.55)', transformOrigin: shape.center }, { transform: 'scale(1)', transformOrigin: shape.center });
    try { run(detailDialog, { opacity: 0 }, { opacity: 1 }, { pseudoElement: '::backdrop' }); } catch (err) { /* starsi prohlizec: pozadi ztmavne hned */ }
    windowMoves[0].onfinish = function () {
      if (done) done();
      stopWindow();
    };
  }

  function growFrom(from) {
    stopWindow();
    opener = from && from.getBoundingClientRect ? from : null;
    // Odkaz ve spodni liste: okno roste z kulateho tlacitka, ne z cele polozky.
    if (opener) opener = opener.querySelector('.tab-icon') || opener;
    if (opener && !calm && detailDialog.animate) morphWindow(true);
  }

  if (detailDialog) {
    detailDialog._leave = function () { morphWindow(false, function () { detailDialog.close(); }); };
    // Esc nebo tlacitko Zpet: stejna cesta jako krizek.
    detailDialog.addEventListener('cancel', function (event) {
      if (event.target !== detailDialog || calm || !detailDialog.animate) return;
      event.preventDefault();
      detailDialog.querySelector('[data-close]').click();
    });
  }

  // Zkus: showroom vsech klavesnic, zacina designem dne.
  async function openTry(from) {
    let list = [];
    try {
      list = ((await TG.api('/api/keyboards/random')).items || []).map(canon);
    } catch (err) { list = state.pageList.slice(); }
    if (day) list = [day.item].concat(list.filter(function (it) { return it.id !== day.item.id; }));
    if (list.length) openDetail(list[0], list, from);
    else TG.toast('Zatím tu není žádná klávesnice.');
  }

  function makeArrow(side, label, path, delta) {
    const arrow = button('detail-arrow ' + side, '', function () { stepDetail(delta); });
    arrow.setAttribute('aria-label', label);
    arrow.innerHTML = '<span class="arrow-ball"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + path + '</svg></span>';
    return arrow;
  }

  function stopStage() {
    if (stage) stage.stop();
    stage = null;
  }

  /* Tlacitko vedle krizku: klavesnice sjede dolu a zase vyjede; pri listovani zustane, jak je. */
  const kbToggle = document.getElementById('kb-toggle');
  let kbOff = false, kbMove = null, arrowMove = null;

  // Klavesnice hned do cilove polohy, bez dojezdu.
  function settleKeyboard() {
    if (kbMove) {
      kbMove.onfinish = null;
      kbMove.cancel();
      kbMove = null;
    }
    detailDialog.classList.toggle('kb-off', kbOff);
    kbToggle.setAttribute('aria-label', kbOff ? 'Vysunout klávesnici' : 'Schovat klávesnici');
  }

  function moveKeyboard(hide, delay) {
    const canvas = stage.canvas, desk = canvas.parentNode;
    const ghost = detailContent.querySelector('.kb-ghost');
    if (ghost) ghost.remove();
    detailDialog.classList.remove('kb-off');
    const box = canvas.getBoundingClientRect();
    const timing = { duration: hide ? 380 : 620, delay: delay, easing: hide ? 'cubic-bezier(.5, 0, .9, .5)' : 'cubic-bezier(.2, .8, .3, 1)' };
    let target = canvas, up = { transform: 'none' }, down = { transform: 'translateY(' + (window.innerHeight - box.top) + 'px)' };
    // Na vysku sjizdi cely spodni pruh a informace nad nim dostanou jeho misto.
    if (getComputedStyle(desk.parentNode).display !== 'grid') {
      target = desk;
      up = { marginBottom: '0px' };
      down = { marginBottom: -(box.height + parseFloat(getComputedStyle(desk).rowGap)) + 'px' };
    }
    kbMove = target.animate(hide ? [up, down] : [down, up], timing);
    kbMove.onfinish = settleKeyboard;
  }

  // Dolu: sipka se natahne, proleti obrazovkou, shora se vrati a otoci se nahoru.
  function arrowDown(toEnd, toTop) {
    return [
      { offset: 0, transform: 'translateY(0) rotate(0deg) scale(1, 1)', easing: 'ease-out' },
      { offset: 0.1, transform: 'translateY(-5px) rotate(0deg) scale(1.15, .75)', easing: 'ease-in' },
      { offset: 0.2, transform: 'translateY(16px) rotate(0deg) scale(.8, 2.4)', easing: 'cubic-bezier(.4, 0, .9, .7)' },
      { offset: 0.46, transform: 'translateY(' + toEnd + 'px) rotate(0deg) scale(.7, 4)', easing: 'steps(1, end)' },
      { offset: 0.56, transform: 'translateY(' + -toTop + 'px) rotate(0deg) scale(.8, 1.8)', easing: 'ease-out' },
      { offset: 0.7, transform: 'translateY(4px) rotate(0deg) scale(1.1, .8)', easing: 'ease-in-out' },
      { offset: 0.92, transform: 'translateY(0) rotate(200deg) scale(1, 1)', easing: 'ease-in-out' },
      { offset: 1, transform: 'translateY(0) rotate(180deg) scale(1, 1)' }
    ];
  }

  // Nahoru: sipka pomalu dojede k hornimu okraji, odrazi se, otoci a miri zase dolu.
  function arrowUp(toEdge) {
    return [
      { offset: 0, transform: 'translateY(0) rotate(180deg) scale(1, 1)', easing: 'ease-in-out' },
      { offset: 0.5, transform: 'translateY(' + -toEdge + 'px) rotate(180deg) scale(1, 1)', easing: 'ease-out' },
      { offset: 0.58, transform: 'translateY(' + -(toEdge + 3) + 'px) rotate(180deg) scale(1.25, .6)', easing: 'ease-out' },
      { offset: 0.86, transform: 'translateY(4px) rotate(375deg) scale(1, 1)', easing: 'ease-in-out' },
      { offset: 1, transform: 'translateY(0) rotate(360deg) scale(1, 1)' }
    ];
  }

  function toggleKeyboard() {
    if (!stage || arrowMove) return;
    kbOff = !kbOff;
    const arrow = kbToggle.querySelector('svg');
    if (calm || !arrow.animate) { settleKeyboard(); return; }
    const box = arrow.getBoundingClientRect();
    const middle = box.top + box.height / 2;
    // Natazena sipka je 4x vyssi, za okraj proto musi o kus dal.
    arrowMove = kbOff
      ? arrow.animate(arrowDown(window.innerHeight - middle + box.height * 2, middle + box.height), { duration: 1300 })
      : arrow.animate(arrowUp(Math.max(0, box.top)), { duration: 1050 });
    arrowMove.onfinish = arrowMove.oncancel = function () { arrowMove = null; };
    moveKeyboard(kbOff, kbOff ? 480 : 0);
    kbToggle.setAttribute('aria-label', kbOff ? 'Vysunout klávesnici' : 'Schovat klávesnici');
  }

  if (kbToggle) kbToggle.addEventListener('click', toggleKeyboard);

  // Nazev, autor, popis a vse, co design obsahuje.
  function makeInfo(item) {
    const info = element('div', 'room-info');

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
    info.appendChild(head);

    if (item.description) info.appendChild(element('p', 'detail-desc', item.description));
    if ((item.tags || []).length) info.appendChild(makeTags(item));

    const stats = element('div', 'detail-stats');
    const stars = element('span', 'card-stars');
    TG.setStars(stars, item.star_count);
    stars.dataset.starsFor = String(item.id);
    stats.appendChild(stars);
    stats.appendChild(makeCopies(item));
    info.appendChild(stats);

    const actions = element('div', 'detail-actions');
    actions.appendChild(makeStarButton(item));
    actions.appendChild(makeFavButton(item));
    const me = TG.current();
    if (!me || me.id !== item.user_id) actions.appendChild(makeFollowButton(item.nickname, item.author_followed));
    info.appendChild(actions);

    // Snimek hned za akcemi: u vlastniho pisma je to jedine misto, kde je videt.
    if (item.image_path) {
      info.appendChild(element('h3', 'label', TG.hasOwnFont(item) ? 'Takhle vypadá s vlastním písmem' : 'Snímek od autora'));
      const img = element('img', 'shot');
      img.src = item.image_path;
      img.alt = 'Snímek klávesnice ' + item.title;
      info.appendChild(img);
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
      info.appendChild(columns);
      if (!TG.hasOwnFont(item) && !window.TK.fontAvailable(window.TK.model(item.style).s)) {
        info.appendChild(element('p', 'form-note', 'Písmo tohoto vzhledu tu nemáme, klávesnice má systémové.'));
      }
    } else if (TG.hasOwnFont(item)) {
      info.appendChild(element('p', 'form-note', 'Vlastní písmo: ' + (item.font_name || 'bez názvu')));
    }
    const link = fontLink(item);
    if (link) info.appendChild(link);

    info.appendChild(element('h3', 'label', 'Jak použít'));
    info.appendChild(element('p', 'form-note',
      'Klepni na Použít, otevře se Tomovnice a vybereš profil. Nebo kód zkopíruj: Vzhled a rozložení → Vložit kód → Použít kód.'));
    info.appendChild(element('div', 'code-box', item.code));

    // Dole: nahlasit cizi klavesnici, smazat vlastni (spravce kteroukoli).
    const manage = element('div', 'detail-actions');
    if (!me || me.id !== item.user_id) manage.appendChild(button('btn btn-small', 'Nahlásit', function () { TG.report(item); }));
    if (me && (me.id === item.user_id || me.admin)) {
      const remove = button('btn btn-danger btn-small', 'Smazat', async function () {
        if (!(await TG.removeKeyboard(item, remove))) return;
        detailDialog.close();
        loadGallery();
      });
      manage.appendChild(remove);
    }
    info.appendChild(manage);
    return info;
  }

  function showDetail(item) {
    if (!detailDialog || !detailContent) return;
    detailDialog._item = item;
    stopStage();
    detailContent.innerHTML = '';
    TG.tint(item.style);
    // Bez vzhledu zustanou vychozi barvy okna.
    detailDialog.removeAttribute('style');
    detailDialog.classList.remove('skin');
    TG.skin(detailDialog, item.style);

    const room = element('div', 'room-in');
    room.appendChild(makeInfo(item));

    const desk = element('div', 'room-desk');
    const row = element('div', 'room-row');
    const many = detailList.length > 1;
    if (many) row.appendChild(makeArrow('prev', 'Předchozí klávesnice', '<path d="M15 5l-7 7 7 7"/>', -1));
    if (item.style && window.TK.stage) {
      stage = window.TK.stage(item.style, { title: item.title, script: detailList.indexOf(item) });
      row.appendChild(stage.field);
    } else {
      row.appendChild(TG.keyboardPreview(item));
    }
    if (many) row.appendChild(makeArrow('next', 'Další klávesnice', '<path d="M9 5l7 7-7 7"/>', 1));
    desk.appendChild(row);
    desk.appendChild(TG.useButtons(item));
    if (stage) desk.appendChild(stage.canvas);
    room.appendChild(desk);

    if (many) {
      const nav = element('div', 'detail-nav');
      nav.appendChild(element('span', 'detail-pos', (detailList.indexOf(item) + 1) + ' / ' + detailList.length));
      detailContent.appendChild(nav);
    }
    detailContent.appendChild(room);
    kbToggle.hidden = !stage;
    settleKeyboard();
    if (!detailDialog.open) detailDialog.showModal();
    if (stage) stage.field.focus({ preventScroll: true });
  }

  function stepDetail(delta) {
    if (detailList.length < 2) return;
    const at = (detailList.indexOf(detailDialog._item) + delta + detailList.length) % detailList.length;   // dokola
    const leaving = detailContent.querySelector(delta < 0 ? '.next .arrow-ball' : '.prev .arrow-ball');
    const box = leaving && leaving.getBoundingClientRect();
    const old = stage && !kbOff ? stage.canvas : null;
    const place = old && old.getBoundingClientRect(), round = old && getComputedStyle(old).borderRadius;
    showDetail(detailList[at]);
    detailContent.querySelector('.room-in').classList.add(delta < 0 ? 'from-left' : 'from-right');
    if (!calm && leaving && leaving.animate) rollArrows(delta < 0 ? 1 : -1, leaving, box);
    if (!calm && old && stage && old.animate) swingKeyboard(old, place, round);
  }

  // Klavesnice se zhoupne dolu a zpatky; predchozi pritom lezi pres novou a rozplyne se, takze se jen prebarvi.
  function swingKeyboard(old, place, round) {
    old.classList.add('kb-ghost');
    old.style.left = place.left + 'px';
    old.style.top = place.top + 'px';
    old.style.width = place.width + 'px';
    old.style.borderRadius = round;
    detailContent.appendChild(old);
    const dip = place.height * 0.2, timing = { duration: 640 };
    const swing = [
      { offset: 0, transform: 'translateY(0)', easing: 'cubic-bezier(.4, 0, .4, 1)' },
      { offset: 0.42, transform: 'translateY(' + dip + 'px)', easing: 'cubic-bezier(.4, 0, .3, 1)' },
      { offset: 0.84, transform: 'translateY(' + -dip * 0.08 + 'px)', easing: 'ease-in-out' },
      { offset: 1, transform: 'translateY(0)' }
    ];
    stage.canvas.animate(swing, timing);
    old.animate(swing, timing);
    old.animate([{ opacity: 1 }, { offset: 0.12, opacity: 1 }, { offset: 0.8, opacity: 0 }, { opacity: 0 }], timing).onfinish = function () { old.remove(); };
  }

  // Kulicka se sipkou se prikutali na druhou stranu (otocena o pul otacky je to sipka opacna), jeji misto zaujme
  // nova z okraje a ta, co tam stala, se odkutali ven. `way` = -1 doleva, 1 doprava.
  function rollArrows(way, leaving, box) {
    const arrived = detailContent.querySelector(way < 0 ? '.prev .arrow-ball' : '.next .arrow-ball');
    const fresh = detailContent.querySelector(way < 0 ? '.next .arrow-ball' : '.prev .arrow-ball');
    const a = arrived.getBoundingClientRect(), b = fresh.getBoundingClientRect(), turn = Math.PI * a.width;
    const timing = { duration: 560, easing: 'cubic-bezier(.4, 0, .25, 1)' };
    const at = function (x, deg) { return { transform: 'translateX(' + x + 'px) rotate(' + deg + 'deg)' }; };

    const far = Math.abs(b.left - a.left);
    arrived.animate([at(-way * far, -way * 360 * (Math.max(0, Math.round(far / turn - 0.5)) + 0.5)), at(0, 0)], timing);

    const enter = way < 0 ? window.innerWidth - b.left : b.right;
    fresh.animate([at(-way * enter, -way * 360 * enter / turn), at(0, 0)], timing);

    const exit = way < 0 ? box.right : window.innerWidth - box.left;
    leaving.classList.add('arrow-ghost');
    leaving.style.left = box.left + 'px';
    leaving.style.top = box.top + 'px';
    detailContent.appendChild(leaving);
    leaving.animate([at(0, 0), at(way * exit, way * 360 * exit / turn)], Object.assign({ fill: 'forwards' }, timing)).onfinish = function () { leaving.remove(); };
  }

  // Pocitacova klavesnice: sipky listuji, ostatni pise na klavesnici v showroomu nebo na designu dne.
  document.addEventListener('keydown', function (event) {
    const target = event.target;
    if (detailDialog && detailDialog.open) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const over = target.closest && target.closest('dialog');
      if (over && over !== detailDialog) return;
      const plain = !event.altKey && !event.ctrlKey && !event.metaKey;
      if (plain && event.key === 'ArrowLeft') { event.preventDefault(); stepDetail(-1); return; }
      if (plain && event.key === 'ArrowRight') { event.preventDefault(); stepDetail(1); return; }
      if (target.closest && target.closest('button, a') && (event.key === 'Enter' || event.key === ' ')) return;
      if (stage && stage.key(event)) event.preventDefault();
    } else if (day && target === day.stage.field && day.stage.key(event)) event.preventDefault();
  });

  if (detailContent) {
    let touch = null;
    detailContent.addEventListener('touchstart', function (event) {
      // Na klavesnici se pise tahem, tam nelistujeme.
      if (event.touches.length !== 1 || event.target.closest('.stage-kb')) { touch = null; return; }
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
    if (detailDialog.open) return;   // udalost prisla az po novem otevreni
    stopWindow();
    stopStage();
    detailContent.innerHTML = '';
    // Priste zase s klavesnici.
    kbOff = false;
    settleKeyboard();
    if (arrowMove) arrowMove.cancel();
  });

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
    const card = element('div', 'card wall-card skeleton-card size-small');
    card.setAttribute('aria-hidden', 'true');
    card.appendChild(element('div', 'skeleton sk-media'));
    card.appendChild(element('div', 'skeleton sk-line'));
    card.appendChild(element('div', 'skeleton sk-line short'));
    return card;
  }

  function showSkeletons() {
    grid.innerHTML = '';
    grid.setAttribute('aria-busy', 'true');
    for (let i = 0; i < 8; i++) grid.appendChild(skeletonCard());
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
      state.sizes = data.sizes || { big: [], mid: [] };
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

  /* ------------------------------------------------- design dne a tvurci */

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

  let day = null;   // design dne: { item, stage }

  async function loadDay() {
    const card = document.getElementById('day-card');
    if (!card) return;
    let item = null;
    try {
      item = (await TG.api('/api/keyboards/day')).item;
    } catch (err) { /* bez dat se karta schova */ }
    if (day) day.stage.stop();
    day = null;
    card.innerHTML = '';
    card.hidden = !item || !item.style;
    card.closest('.hero').classList.toggle('solo', card.hidden);
    if (card.hidden) return;
    item = canon(item);
    TG.skin(card, item.style);
    // Vybrany design (showroom otevreny driv, nez se nacetl den) ma prednost.
    if (!(detailDialog && detailDialog.open)) TG.tint(item.style);

    const top = element('div', 'day-top');
    top.appendChild(element('span', 'day-badge', 'Design dne'));
    const stars = element('span', 'card-stars');
    TG.setStars(stars, item.star_count);
    stars.dataset.starsFor = String(item.id);
    top.appendChild(stars);
    card.appendChild(top);

    const who = element('div', 'day-who');
    who.appendChild(element('h2', 'day-title', item.title));
    const by = element('p', 'card-author', 'od ');
    const author = element('a', 'author-link', '@' + item.nickname);
    author.href = userUrl(item.nickname);
    by.appendChild(author);
    who.appendChild(by);
    card.appendChild(who);

    const live = window.TK.stage(item.style, { title: item.title, script: 0 });
    card.appendChild(live.field);
    card.appendChild(live.canvas);

    const actions = element('div', 'day-actions');
    actions.appendChild(TG.useButtons(item));
    actions.appendChild(button('btn', 'Showroom', function (event) { openTry(event.currentTarget); }));
    card.appendChild(actions);
    day = { item: item, stage: live };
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
    if (go === 'try') { openTry(event.detail.from); return; }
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
    loadDay();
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
    Promise.all([loadDay(), loadGallery(), loadCreators()]).then(function () {
      if (startTry) openTry();
      if (startHash === '#galerie' || startHash === '#tvurci') {
        if (startHash === '#tvurci') { state.navCreators = true; markNav(); }
        scrollToSection(startHash.slice(1));
      }
    });
  });
})();

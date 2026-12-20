'use strict';

/* TOMOVNICE GALLERY – homepage and user page: random tiles, grid, diamonds, pagination, detail */

(function () {
  const TG = window.TG;
  if (!TG) return;

  const state = {
    sort: 'new',
    page: 1,
    autor: '',
    mine: false,
    items: new Map(),
    totalPages: 1,
    total: 0
  };

  const showcase = document.getElementById('showcase');
  const grid = document.getElementById('gallery-grid');
  const emptyBox = document.getElementById('empty-state');
  const pagination = document.getElementById('pagination');
  const sortSelect = document.getElementById('sort');
  const mineBtn = document.getElementById('filter-mine');
  const countEl = document.getElementById('gallery-count');
  const userPage = document.getElementById('user-page');
  const detailDialog = document.getElementById('detail-dialog');
  const detailContent = document.getElementById('detail-content');

  if (!grid) return;

  /* ------------------------------------------------- right after page load */

  const params = new URLSearchParams(location.search);
  state.sort = ['az', 'stars'].indexOf(params.get('sort')) >= 0 ? params.get('sort') : 'new';
  state.page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  state.mine = !userPage && params.get('mine') === '1';
  if (userPage) {
    state.autor = (params.get('jmeno') || '').trim().slice(0, 20);
  } else if (params.get('autor')) {
    // Stare odkazy na filtr autora vedou na jeho profil.
    location.replace(userUrl(params.get('autor').trim().slice(0, 20)));
    return;
  }
  function markSort() {
    if (!sortSelect) return;
    sortSelect.querySelectorAll('button').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.sort === state.sort));
    });
  }
  markSort();

  // Filtr "Moje" se ukaze jen prihlasenemu.
  function syncMineButton() {
    if (!mineBtn) return;
    const me = TG.current();
    mineBtn.hidden = !me;
    if (!me && state.mine) state.mine = false;
    mineBtn.setAttribute('aria-pressed', String(state.mine));
  }

  function syncUrl() {
    const next = new URLSearchParams();
    if (state.sort !== 'new') next.set('sort', state.sort);
    if (state.mine) next.set('mine', '1');
    if (state.page > 1) next.set('page', String(state.page));
    if (userPage) next.set('jmeno', state.autor);
    const query = next.toString();
    history.replaceState(null, '', query ? location.pathname + '?' + query : location.pathname);
  }

  function userUrl(nickname) {
    return '/uzivatel?jmeno=' + encodeURIComponent(nickname);
  }

  /* --------------------------------------------------------------- helpers */

  function isMine(item) {
    const me = TG.current();
    return !!(me && me.id === item.user_id);
  }

  function starLabel(item) {
    return item.starred ? 'Diamant dán' : 'Dát diamant';
  }

  function makeStarButton(item) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-star' + (item.starred ? ' is-starred' : '');
    btn.dataset.starBtn = String(item.id);
    TG.setDiamonds(btn, starLabel(item));
    btn.title = isMine(item) ? 'Vlastní klávesnici nemůžeš hodnotit.' : 'Kliknutím přidáš nebo odebereš diamant.';
    btn.disabled = isMine(item);
    btn.addEventListener('click', function (event) {
      event.stopPropagation();
      toggleStar(item, btn);
    });
    return btn;
  }

  function makeCopyButton(item) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-primary btn-copy';
    btn.textContent = 'Zkopírovat kód';
    btn.addEventListener('click', function (event) {
      event.stopPropagation();
      TG.copyCode(item.code);
    });
    return btn;
  }

  function makeMedia(item) {
    const media = document.createElement('div');
    media.className = 'card-media';
    media.appendChild(TG.keyboardPreview(item));
    return media;
  }

  function makeAuthor(item) {
    const p = document.createElement('p');
    p.className = 'card-author';
    p.textContent = 'Autor: ';
    const link = document.createElement('a');
    link.href = userUrl(item.nickname);
    link.className = 'author-link';
    link.textContent = '@' + item.nickname;
    link.addEventListener('click', function (event) {
      event.stopPropagation();
    });
    const b = document.createElement('b');
    b.appendChild(link);
    p.appendChild(b);
    return p;
  }

  function buildCard(item) {
    const card = document.createElement('article');
    card.className = 'card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.dataset.id = String(item.id);
    card.setAttribute('aria-label', item.title + ' od @' + item.nickname + ', otevřít detail');

    card.appendChild(makeMedia(item));
    const copy = makeCopyButton(item);
    copy.classList.add('btn-wide');
    card.appendChild(copy);

    const body = document.createElement('div');
    body.className = 'card-body';

    const titleRow = document.createElement('div');
    titleRow.className = 'card-title-row';
    const title = document.createElement('h3');
    title.className = 'card-title';
    title.textContent = item.title;
    const stars = document.createElement('span');
    stars.className = 'card-stars';
    stars.dataset.starsFor = String(item.id);
    TG.setDiamonds(stars, item.star_count);
    titleRow.appendChild(title);
    titleRow.appendChild(stars);

    const actions = document.createElement('div');
    actions.className = 'card-actions';
    actions.appendChild(makeStarButton(item));

    body.appendChild(titleRow);
    body.appendChild(makeAuthor(item));
    body.appendChild(actions);
    card.appendChild(body);

    function open() { openDetail(item); }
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
    items.forEach(function (item) {
      state.items.set(item.id, item);
      container.appendChild(buildCard(item));
    });
  }

  /* --------------------------------------------------------------- starring */

  const starBusy = new Set();

  // Diamant se zmeni hned; kdyz server odmitne, vrati se zpet.
  async function toggleStar(item, btn) {
    const me = TG.current() || await TG.me();
    if (!me) {
      TG.toast('Pro hodnocení se přihlas.', 'error');
      TG.openAuth('login');
      return;
    }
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

  function applyStar(id, count, starred, pop) {
    const item = state.items.get(id);
    if (item) {
      item.star_count = count;
      item.starred = starred;
    }
    document.querySelectorAll('[data-stars-for="' + id + '"]').forEach(function (el) {
      TG.setDiamonds(el, count);
    });
    document.querySelectorAll('[data-star-btn="' + id + '"]').forEach(function (btn) {
      btn.classList.toggle('is-starred', !!starred);
      TG.setDiamonds(btn, starLabel({ starred: starred }));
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
  const TAPS = { neon: 'Neon', glitch: 'Glitch', paint: 'Barvy', ghost: 'Duch', orbit: 'Obvod', pop: 'Výbuch', cut: 'Řez', plasma: 'Plazma' };
  const ANIMS = { neon: 'Neon', paint: 'Výplň', ghost: 'Text', flip: 'Otočení písmen', pixel: 'Pixelious' };
  let detailPlayer = null;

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

  function chips(style) {
    const s = window.TK.model(style).s;
    const list = element('ul', 'chips');
    [
      'Písmo: ' + window.TK.fontName(s),
      'Efekt po kliknutí: ' + (s.key_glow === false ? 'vypnutý' : TAPS[s.tap_effect || 'neon'] || 'Neon'),
      'Stopa: ' + (s.swipe_trail ? TRAILS[s.trail_style] || s.trail_style : 'vypnutá'),
      'Úspěšné slovo: ' + (s.swipe_glow === false ? 'bez animace' : ANIMS[s.glow_style] || s.glow_style),
      'Řada číslic: ' + (s.show_number_row ? 'ano' : 'ne')
    ].forEach(function (text) { list.appendChild(element('li', '', text)); });
    return list;
  }

  function openDetail(item) {
    if (!detailDialog || !detailContent) return;
    detailDialog._item = item;
    detailContent.innerHTML = '';
    stopShowcase();

    const accent = item.style && /^#[0-9a-f]{6}$/i.test(item.style.accent_color || '') ? item.style.accent_color : '';
    detailDialog.style.borderColor = accent || 'transparent';

    const media = element('div', 'detail-media');
    let canvas = null;
    if (item.style) {
      canvas = element('canvas', 'kb-canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Ukázka psaní tahem na klávesnici ' + item.title);
      media.appendChild(window.TK.combo(canvas, item.style));
    } else {
      media.appendChild(TG.keyboardPreview(item));
    }

    const body = element('div', 'detail-body');
    body.appendChild(element('h2', '', item.title));

    const meta = element('p', 'meta', 'od ');
    const author = element('a', '', '@' + item.nickname);
    author.href = userUrl(item.nickname);
    author.className = 'author-link';
    meta.appendChild(author);
    meta.appendChild(document.createTextNode(' · přidáno ' + TG.formatDate(item.created_at) + ' · '));
    const stars = element('span', 'card-stars');
    TG.setDiamonds(stars, item.star_count);
    stars.dataset.starsFor = String(item.id);
    meta.appendChild(stars);
    body.appendChild(meta);

    const copy = makeCopyButton(item);
    copy.classList.add('btn-wide');
    media.appendChild(copy);

    const actions = element('div', 'detail-actions');
    actions.appendChild(makeStarButton(item));
    body.appendChild(actions);

    if (item.style) {
      body.appendChild(chips(item.style));
      if (!window.TK.fontAvailable(window.TK.model(item.style).s)) {
        body.appendChild(element('p', 'form-note', 'Písmo tohoto vzhledu je v náhledu nahrazené systémovým.'));
      }
    }

    body.appendChild(element('h3', 'label', 'Jak použít'));
    body.appendChild(element('p', 'form-note', 'V Tomovnici: Záloha a obnovení → Zadat kód → vlož → Použít kód.'));
    body.appendChild(element('div', 'code-box', item.code));

    if (item.image_path) {
      body.appendChild(element('h3', 'label', 'Snímek od autora'));
      const img = element('img', 'shot');
      img.src = item.image_path;
      img.alt = 'Snímek klávesnice ' + item.title;
      body.appendChild(img);
    }

    detailContent.appendChild(media);
    detailContent.appendChild(body);
    detailDialog.showModal();
    detailDialog.scrollTop = 0;
    if (canvas) detailPlayer = window.TK.play(canvas, item.style);
  }

  if (detailDialog) detailDialog.addEventListener('close', function () {
    if (detailPlayer) detailPlayer.stop();
    detailPlayer = null;
    startShowcase();
  });

  /* ------------------------------------------------ vic klavesnic najednou */

  // Kazda dlazdice prehrava psani tahem; bezi jen ty, ktere jsou na obrazovce.
  let tiles = [];
  const watcher = window.IntersectionObserver ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      const tile = tiles.find(function (t) { return t.canvas === entry.target; });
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
    tiles.forEach(function (tile) {
      if (tile.player) tile.player.stop();
      tile.player = null;
    });
  }

  function startShowcase() {
    tiles.forEach(syncTile);
  }

  const TILES = 6;
  const ROTATE_MS = 4000;
  const MOVE_MS = 800;
  let pool = [];        // fronta klavesnic, ktere cekaji na navrat nahoru
  let rotateTimer = 0;
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function makeTile(item, offset) {
    state.items.set(item.id, item);
    const figure = element('figure', 'tile');
    const open = button('tile-open', '', function () { openDetail(item); });
    open.setAttribute('aria-label', item.title + ', otevřít detail');
    const canvas = element('canvas', 'kb-canvas');
    open.appendChild(canvas);
    const caption = element('figcaption', 'tile-caption');
    caption.appendChild(element('span', 'tile-title', item.title));
    caption.appendChild(button('tile-copy', 'Kopírovat', function () { TG.copyCode(item.code); }));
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
    if (watcher) watcher.disconnect();
    clearInterval(rotateTimer);
    showcase.innerHTML = '';
    tiles = items.slice(0, TILES).map(function (item, index) { return makeTile(item, index * 1400); });
    pool = items.slice(TILES);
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
        const target = document.getElementById('galerie');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      document.getElementById('user-avatar').textContent = data.nickname.slice(0, 1).toUpperCase();
      TG.setDiamonds(document.getElementById('user-diamonds'), data.totalStars);
      document.getElementById('user-count').textContent = data.keyboardCount;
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
    const me = TG.current();
    const own = userPage
      ? !!(me && me.nickname.toLowerCase() === state.autor.toLowerCase())
      : state.mine;
    if (own) {
      title.textContent = 'Zatím jsi nepřidal žádnou klávesnici.';
      if (add) { add.textContent = 'Přidej první klávesnici'; add.hidden = false; }
    } else if (userPage) {
      title.textContent = 'Tenhle uživatel zatím nic nepřidal.';
      if (add) add.hidden = true;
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
    syncMineButton();
    if (state.mine) query.set('mine', '1');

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
    sortSelect.addEventListener('click', function (event) {
      const btn = event.target.closest('button[data-sort]');
      if (!btn) return;
      state.sort = btn.dataset.sort;
      state.page = 1;
      markSort();
      syncUrl();
      loadGallery();
    });
  }

  if (mineBtn) {
    mineBtn.addEventListener('click', function () {
      state.mine = !state.mine;
      state.page = 1;
      syncMineButton();
      syncUrl();
      loadGallery();
    });
  }

  document.addEventListener('tg:auth', function () {
    loadFeatured();
    loadGallery();
  });

  if (userPage) loadUser();
  // Nejdriv zjistime, kdo je prihlaseny (kvuli "Moje" a prazdnemu stavu), pak nacteme galerii.
  showSkeletons();
  TG.me().then(function () {
    loadFeatured();
    loadGallery();
  });
})();

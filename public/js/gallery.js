'use strict';

/* TOMOVNICE GALLERY – homepage: featured, grid, stars, pagination, detail */

(function () {
  const TG = window.TG;
  if (!TG) return;

  const state = {
    sort: 'new',
    page: 1,
    autor: '',
    items: new Map(),
    totalPages: 1,
    total: 0
  };

  const showcase = document.getElementById('showcase');
  const grid = document.getElementById('gallery-grid');
  const emptyBox = document.getElementById('empty-state');
  const pagination = document.getElementById('pagination');
  const sortSelect = document.getElementById('sort');
  const countEl = document.getElementById('gallery-count');
  const filterBox = document.getElementById('author-filter');
  const authorNameEl = document.getElementById('author-name');
  const detailDialog = document.getElementById('detail-dialog');
  const detailContent = document.getElementById('detail-content');

  if (!grid) return;

  /* ------------------------------------------------- right after page load */

  const params = new URLSearchParams(location.search);
  state.sort = ['az', 'stars'].indexOf(params.get('sort')) >= 0 ? params.get('sort') : 'new';
  state.page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  state.autor = (params.get('autor') || '').trim().slice(0, 20);
  function markSort() {
    if (!sortSelect) return;
    sortSelect.querySelectorAll('button').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.sort === state.sort));
    });
  }
  markSort();

  function syncUrl() {
    const next = new URLSearchParams();
    if (state.sort !== 'new') next.set('sort', state.sort);
    if (state.page > 1) next.set('page', String(state.page));
    if (state.autor) next.set('autor', state.autor);
    const query = next.toString();
    history.replaceState(null, '', query ? '/?' + query : '/');
  }

  /* --------------------------------------------------------------- helpers */

  function isMine(item) {
    const me = TG.current();
    return !!(me && me.id === item.user_id);
  }

  function starLabel(item) {
    return item.starred ? '★ Hvězdička dána' : '★ Hvězdička';
  }

  function makeStarButton(item) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-star' + (item.starred ? ' is-starred' : '');
    btn.dataset.starBtn = String(item.id);
    btn.textContent = starLabel(item);
    btn.title = isMine(item) ? 'Vlastní klávesnici nemůžeš hodnotit.' : 'Kliknutím přidáš nebo odebereš hvězdičku.';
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
    link.href = '/?autor=' + encodeURIComponent(item.nickname);
    link.className = 'author-link';
    link.textContent = '@' + item.nickname;
    link.addEventListener('click', function (event) {
      event.stopPropagation();
      event.preventDefault();
      state.autor = item.nickname;
      state.page = 1;
      applyAuthorFilter();
      loadGallery();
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
    stars.textContent = '★ ' + item.star_count;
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

  async function toggleStar(item, btn) {
    const me = await TG.me();
    if (!me) {
      TG.toast('Pro hodnocení se přihlas.', 'error');
      TG.openAuth('login');
      return;
    }
    if (me.id === item.user_id) {
      TG.toast('Vlastní klávesnici nemůžeš hodnotit.', 'error');
      return;
    }
    btn.disabled = true;
    try {
      const res = await TG.api('/api/keyboards/' + item.id + '/star', { method: 'POST' });
      applyStar(item.id, res.star_count, !!res.starred);
      TG.toast(res.starred ? 'Hvězdička přidána!' : 'Hvězdička odebrána.', 'success');
    } catch (err) {
      TG.toast(err.message, 'error');
    } finally {
      btn.disabled = isMine(item);
    }
  }

  function applyStar(id, count, starred) {
    const item = state.items.get(id);
    if (item) {
      item.star_count = count;
      item.starred = starred;
    }
    document.querySelectorAll('[data-stars-for="' + id + '"]').forEach(function (el) {
      el.textContent = '★ ' + count;
    });
    document.querySelectorAll('[data-star-btn="' + id + '"]').forEach(function (btn) {
      btn.classList.toggle('is-starred', !!starred);
      btn.textContent = starred ? '★ Hvězdička dána' : '★ Hvězdička';
    });
    if (detailDialog && detailDialog.open && detailDialog._item && detailDialog._item.id === id) {
      detailDialog._item.star_count = count;
      detailDialog._item.starred = starred;
      const live = detailContent.querySelector('[data-stars-for="' + id + '"]');
      if (live) live.textContent = '★ ' + count;
    }
  }

  /* ------------------------------------------------------------- detail */

  const TRAILS = { line: 'Čára', dashed: 'Čárkovaná', fire: 'Oheň', pixel: 'Pixelová', wavy: 'Vlnitá' };
  const ANIMS = { neon: 'Postupné rozsvícení', paint: 'Výplň', ghost: 'Text', flip: 'Otočení písmen', pixel: 'Pixelious' };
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
      'Stopa: ' + (s.swipe_trail ? TRAILS[s.trail_style] || s.trail_style : 'vypnutá'),
      'Po tahu: ' + (ANIMS[s.glow_style] || s.glow_style),
      s.layout === 'qwerty' ? 'QWERTY' : 'QWERTZ',
      s.show_number_row ? 'S řadou číslic' : 'Bez řady číslic'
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
    author.href = '/?autor=' + encodeURIComponent(item.nickname);
    author.addEventListener('click', function (event) {
      event.preventDefault();
      detailDialog.close();
      state.autor = item.nickname;
      state.page = 1;
      applyAuthorFilter();
      loadGallery();
    });
    meta.appendChild(author);
    meta.appendChild(document.createTextNode(' · přidáno ' + TG.formatDate(item.created_at) + ' · '));
    const stars = element('span', 'card-stars', '★ ' + item.star_count);
    stars.dataset.starsFor = String(item.id);
    meta.appendChild(stars);
    body.appendChild(meta);

    const copy = makeCopyButton(item);
    copy.classList.add('btn-wide');
    media.appendChild(copy);

    const actions = element('div', 'detail-actions');
    actions.appendChild(makeStarButton(item));
    if (canvas) actions.appendChild(button('btn', 'Přehrát znovu', function () { if (detailPlayer) detailPlayer.replay(); }));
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

  function setupShowcase(items) {
    stopShowcase();
    if (watcher) watcher.disconnect();
    showcase.innerHTML = '';
    tiles = items.filter(function (item) { return item.style; }).slice(0, 6).map(function (item, index) {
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
      showcase.appendChild(figure);
      return { item: item, canvas: canvas, offset: index * 1400, visible: !watcher, player: null };
    });
    document.getElementById('showcase-section').hidden = !tiles.length;
    tiles.forEach(function (tile) {
      if (watcher) watcher.observe(tile.canvas);
      else syncTile(tile);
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

  function applyAuthorFilter() {
    if (!filterBox) return;
    if (state.autor) {
      filterBox.hidden = false;
      if (authorNameEl) authorNameEl.textContent = '@' + state.autor;
    } else {
      filterBox.hidden = true;
    }
    syncUrl();
  }

  async function loadFeatured() {
    if (!showcase) return;
    try {
      const data = await TG.api('/api/keyboards/featured');
      setupShowcase(data.items || []);
    } catch (err) {
      /* the featured block is optional decoration */
    }
  }

  async function loadGallery() {
    const query = new URLSearchParams();
    query.set('page', String(state.page));
    query.set('sort', state.sort);
    if (state.autor) query.set('autor', state.autor);

    grid.innerHTML = '';
    const loading = document.createElement('div');
    loading.className = 'empty';
    loading.textContent = 'Načítám klávesnice…';
    grid.appendChild(loading);

    try {
      const data = await TG.api('/api/keyboards?' + query.toString());
      state.total = data.total;
      state.totalPages = data.totalPages;
      if (state.page > data.totalPages) {
        state.page = data.totalPages;
        return loadGallery();
      }
      grid.innerHTML = '';
      renderInto(grid, data.items || []);

      if (emptyBox) emptyBox.hidden = state.total !== 0;
      if (countEl) {
        countEl.textContent = state.autor
          ? state.total + ' ' + TG.plural(state.total, 'klávesnice', 'klávesnice', 'klávesnic') + ' od @' + state.autor
          : state.total + ' ' + TG.plural(state.total, 'klávesnice', 'klávesnice', 'klávesnic');
      }
      renderPagination();
      applyAuthorFilter();
    } catch (err) {
      grid.innerHTML = '';
      const box = document.createElement('div');
      box.className = 'empty';
      box.textContent = 'Klávesnice se nepodařilo načíst. ' + err.message;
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

  document.addEventListener('tg:auth', function () {
    loadFeatured();
    loadGallery();
  });

  applyAuthorFilter();
  loadFeatured();
  loadGallery();
})();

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

  /** Vyplni prvek obrazkem diamantu a textem (pocet nebo popisek). */
  TG.setDiamonds = function (el, text) {
    const img = document.createElement('img');
    img.src = '/img/diamant.png';
    img.alt = typeof text === 'number' ? 'Diamanty:' : '';
    img.className = 'diamond';
    el.textContent = '';
    el.appendChild(img);
    el.appendChild(document.createTextNode(' ' + text));
  };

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

  TG.copyCode = async function (code) {
    const ok = await TG.copy(code);
    TG.toast(
      ok
        ? 'Zkopírováno. V Tomovnici: Záloha a obnovení → Zadat kód.'
        : 'Kopírování se nepovedlo. Označ kód a zkopíruj ho ručně.',
      ok ? 'success' : 'error'
    );
    return ok;
  };

  /* ------------------------------------------------------ keyboard preview */

  // Nahled se kresli primo z kodu; bez nej radeji nic nevymyslime.
  TG.keyboardPreview = function (item) {
    if (item && item.style && window.TK) return window.TK.combo(window.TK.card(item.style, item.title), item.style);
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

  function buildHeader() {
    const host = document.getElementById('site-header');
    if (!host) return;
    host.className = 'site-header';
    host.innerHTML =
      '<div class="container">' +
        '<div class="header-top">' +
          '<a class="brand" href="/"><span class="brand-name">Tomovnice</span>' +
            '<span class="brand-sub">Galerie vzhledů klávesnice</span></a>' +
          '<span id="nav-auth"></span>' +
        '</div>' +
        '<nav class="pills" aria-label="Hlavní navigace">' +
          '<a class="pill" href="/" data-nav="gallery">Galerie</a>' +
          '<a class="pill" href="/pridat" data-nav="add">Přidat</a>' +
          '<a class="pill" href="/profil" data-nav="profile">Můj profil</a>' +
        '</nav>' +
      '</div>';

    const path = location.pathname.replace(/\/+$/, '') || '/';
    const active = path === '/' ? 'gallery' : path === '/pridat' ? 'add' : path === '/profil' ? 'profile' : '';
    if (active) {
      const link = host.querySelector('[data-nav="' + active + '"]');
      if (link) link.classList.add('active');
    }
  }

  function applyAuth() {
    const box = document.getElementById('nav-auth');
    if (!box) return;
    const user = state.user;
    const key = user ? 'u' + user.id : 'guest';
    if (key === lastKey) return;
    lastKey = key;

    if (user) {
      box.innerHTML =
        '<a class="nav-nick" href="/profil" title="Můj profil">@' + esc(user.nickname) + '</a>' +
        '<button type="button" class="nav-link" id="nav-logout">Odhlásit</button>';
      const btn = document.getElementById('nav-logout');
      if (btn) btn.addEventListener('click', logout);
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
      .then(function () { location.href = '/'; });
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
              '<input type="text" id="login-nick" name="nickname" autocomplete="username" maxlength="20" required>' +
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
              '<input type="text" id="reg-nick" name="nickname" autocomplete="username" maxlength="20" required>' +
              '<p class="hint">4–20 znaků: písmena, čísla, tečka, podtržítko, pomlčka.</p>' +
            '</div>' +
            '<div class="field">' +
              '<label for="reg-pass">Heslo</label>' +
              '<input type="password" id="reg-pass" name="password" autocomplete="new-password" maxlength="50" required>' +
              '<p class="hint">8–50 znaků: malé a velké písmeno, číslice a speciální znak (např. ! ? . - _ @ #).</p>' +
            '</div>' +
            '<div class="field">' +
              '<label for="reg-pass2">Heslo znovu</label>' +
              '<input type="password" id="reg-pass2" name="password2" autocomplete="new-password" maxlength="50" required>' +
            '</div>' +
            '<label class="check"><input type="checkbox" id="reg-saved"> Rozumím – kód si opíšu na papír.</label>' +
            '<p class="hint" style="margin-top:-10px">Kód se zobrazí po dokončení registrace. E-mail tu nemáme. <a href="/soukromi" target="_blank" rel="noopener">Co o tobě ukládáme</a></p>' +
            '<p class="form-error" role="alert"></p>' +
            '<button class="btn btn-primary" type="submit">Registrovat</button>' +
          '</form>' +

          '<form id="form-recover" class="form auth-form" novalidate>' +
            '<p class="form-note">Zadej přezdívku, 23znakový obnovovací kód a nové heslo (8–50 znaků, malé + velké písmeno, číslice, speciální znak).</p>' +
            '<div class="field">' +
              '<label for="rec-nick">Přezdívka</label>' +
              '<input type="text" id="rec-nick" name="nickname" autocomplete="username" maxlength="20" required>' +
            '</div>' +
            '<div class="field">' +
              '<label for="rec-code">Obnovovací kód</label>' +
              '<input type="text" id="rec-code" name="recoveryCode" autocomplete="off" maxlength="23" required spellcheck="false">' +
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
          '<button type="button" class="btn btn-primary" id="recovery-copy">Kopírovat kód</button>' +
          '<label class="check"><input type="checkbox" id="recovery-confirm"> Rozumím – kód si opíšu na papír.</label>' +
          '<button type="button" class="btn btn-primary" id="recovery-continue" disabled>Pokračovat</button>' +
        '</div>' +
      '</dialog>' +

      '<dialog id="detail-dialog" class="modal" aria-label="Detail klávesnice">' +
        '<div class="modal-card">' +
          '<button type="button" class="modal-close" data-close aria-label="Zavřít">×</button>' +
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
    showTab(tab || 'login');
    if (!dialog.open) dialog.showModal();
  };

  TG.showRecovery = function (code, options) {
    const opts = options || {};
    const dialog = recoveryDialog();
    if (!dialog) return;
    dialog.querySelector('#recovery-code').textContent = code;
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

  function wireDialogs() {
    document.querySelectorAll('dialog.modal').forEach(function (dialog) {
      dialog.addEventListener('click', function (event) {
        if (event.target === dialog) dialog.close();
      });
    });

    document.addEventListener('click', function (event) {
      const close = event.target.closest('[data-close]');
      if (close) {
        const dialog = close.closest('dialog');
        if (dialog) dialog.close();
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
      errorEl.textContent = '';
      const nickname = loginForm.nickname.value.trim();
      const password = loginForm.password.value;
      const remember = dialog.querySelector('#login-remember').checked;
      if (!nickname || !password) {
        errorEl.textContent = 'Zadej přezdívku a heslo.';
        return;
      }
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
    regForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const errorEl = regForm.querySelector('.form-error');
      errorEl.textContent = '';
      const nickname = regForm.nickname.value.trim();
      const password = regForm.password.value;
      const password2 = regForm.password2.value;
      const savedCode = dialog.querySelector('#reg-saved').checked;

      if (!/^[A-Za-z0-9._-]{4,20}$/.test(nickname)) {
        errorEl.textContent = 'Přezdívka musí mít 4–20 znaků. Povolená jsou písmena, čísla, tečka, podtržítko a pomlčka.';
        return;
      }
      if (!TG.passwordOk(password)) {
        errorEl.textContent = TG.PASSWORD_RULE;
        return;
      }
      if (password !== password2) {
        errorEl.textContent = 'Hesla se neshodují.';
        return;
      }
      if (!savedCode) {
        errorEl.textContent = 'Potvrď, že si kód opíšeš na papír.';
        return;
      }

      const btn = regForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const data = await TG.api('/api/register', {
          method: 'POST',
          body: { nickname: nickname, password: password, password2: password2, savedCode: true }
        });
        dialog.close();
        regForm.reset();
        state.user = data.user;
        lastKey = '';
        applyAuth();
        TG.showRecovery(data.recoveryCode, {
          title: 'Ulož si obnovovací kód',
          text: 'Ulož si tento kód. Bez něj nejde obnovit heslo, e-mail tu nemáme.',
          onDone: function () {
            TG.toast('Vítej, @' + data.user.nickname + '!', 'success');
            document.dispatchEvent(new CustomEvent('tg:auth', { detail: { user: data.user } }));
          }
        });
      } catch (err) {
        errorEl.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    /* recover */
    const recForm = dialog.querySelector('#form-recover');
    recForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const errorEl = recForm.querySelector('.form-error');
      errorEl.textContent = '';
      const nickname = recForm.nickname.value.trim();
      const code = recForm.recoveryCode.value.trim();
      const password = recForm.password.value;
      const password2 = recForm.password2.value;

      if (!nickname || !code) {
        errorEl.textContent = 'Zadej přezdívku a obnovovací kód.';
        return;
      }
      if (!TG.passwordOk(password)) {
        errorEl.textContent = TG.PASSWORD_RULE;
        return;
      }
      if (password !== password2) {
        errorEl.textContent = 'Hesla se neshodují.';
        return;
      }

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
          continueLabel: 'Přihlásit se',
          onDone: function () {
            TG.openAuth('login');
            const loginNick = document.getElementById('login-nick');
            if (loginNick) {
              loginNick.value = nickname;
              const pass = document.getElementById('login-pass');
              if (pass) pass.focus();
            }
          }
        });
      } catch (err) {
        errorEl.textContent = err.message;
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
    });
  }

  /* --------------------------------------------------------------- startup */

  function startup() {
    buildHeader();
    buildDialogs();
    applyAuth();
    wireDialogs();
    wirePasswords();
    TG.me();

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

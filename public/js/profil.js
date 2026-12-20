'use strict';

/* TOMOVNICE GALLERY – profile page */

(function () {
  const TG = window.TG;
  if (!TG) return;

  const loadingEl = document.getElementById('profile-loading');
  const contentEl = document.getElementById('profile-content');
  const nickEl = document.getElementById('profile-nick');
  const avatarEl = document.getElementById('profile-avatar');
  const starsEl = document.getElementById('total-stars');
  const countEl = document.getElementById('keyboard-count');
  const listEl = document.getElementById('my-keyboards');
  const emptyEl = document.getElementById('no-keyboards');
  const passwordDialog = document.getElementById('password-dialog');
  const passwordForm = document.getElementById('form-password');

  if (!contentEl) return;

  function avatarLetter(nick) {
    return (nick || '?').slice(0, 1).toUpperCase();
  }

  function makeMedia(item) {
    const media = document.createElement('div');
    media.className = 'card-media';
    media.appendChild(TG.keyboardPreview(item));
    return media;
  }

  function makeCard(item) {
    const card = document.createElement('article');
    card.className = 'card manage-card';
    card.appendChild(makeMedia(item));

    const body = document.createElement('div');
    body.className = 'card-body';

    const row = document.createElement('div');
    row.className = 'card-title-row';
    const title = document.createElement('h3');
    title.className = 'card-title';
    title.textContent = item.title;
    const stars = document.createElement('span');
    stars.className = 'card-stars';
    TG.setDiamonds(stars, item.star_count);
    row.appendChild(title);
    row.appendChild(stars);

    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = 'Přidáno ' + TG.formatDate(item.created_at);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-secondary btn-small';
    copyBtn.textContent = 'Kopírovat kód';
    copyBtn.addEventListener('click', function () { TG.copyCode(item.code); });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-danger btn-small';
    deleteBtn.textContent = 'Smazat';
    deleteBtn.addEventListener('click', async function () {
      if (!confirm('Smazat klávesnici „' + item.title + '“? Diamanty zmizí taky.')) return;
      deleteBtn.disabled = true;
      try {
        await TG.api('/api/keyboards/' + item.id, { method: 'DELETE' });
        TG.toast('Klávesnice smazána.', 'success');
        loadProfile();
      } catch (err) {
        TG.toast(err.message, 'error');
        deleteBtn.disabled = false;
      }
    });

    actions.appendChild(copyBtn);
    actions.appendChild(deleteBtn);

    body.appendChild(row);
    body.appendChild(meta);
    body.appendChild(actions);
    card.appendChild(body);
    return card;
  }

  function render(profile) {
    const nick = profile.user.nickname;
    nickEl.textContent = '@' + nick;
    avatarEl.textContent = avatarLetter(nick);
    starsEl.textContent = profile.totalStars;
    countEl.textContent = profile.keyboards.length;
    document.title = '@' + nick + ' – Můj profil – Galerie Tomovnice';

    listEl.innerHTML = '';
    profile.keyboards.forEach(function (item) {
      listEl.appendChild(makeCard(item));
    });
    emptyEl.hidden = profile.keyboards.length !== 0;

    loadingEl.hidden = true;
    contentEl.hidden = false;
  }

  async function loadProfile() {
    try {
      const profile = await TG.api('/api/profile');
      render(profile);
    } catch (err) {
      if (err.status === 401) {
        location.replace('/?prihlasit=1');
        return;
      }
      loadingEl.textContent = 'Profil se nepodařilo načíst. ' + err.message;
    }
  }

  /* ------------------------------------------------------------ password */

  const openPassword = document.getElementById('btn-change-password');
  if (openPassword && passwordDialog) {
    openPassword.addEventListener('click', function () {
      const err = passwordForm.querySelector('.form-error');
      if (err) err.textContent = '';
      passwordDialog.showModal();
    });
  }

  if (passwordForm) {
    passwordForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const errEl = passwordForm.querySelector('.form-error');

      const oldPassword = passwordForm.oldPassword.value;
      const password = passwordForm.password.value;
      const password2 = passwordForm.password2.value;

      const bad = [];
      if (!oldPassword) bad.push([passwordForm.oldPassword, 'Zadej současné heslo.']);
      if (!TG.passwordOk(password)) bad.push([passwordForm.password, TG.PASSWORD_RULE]);
      if (password !== password2) bad.push([passwordForm.password2, 'Hesla se neshodují.']);
      if (TG.failFields(passwordForm, bad)) return;

      const btn = passwordForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await TG.api('/api/change-password', {
          method: 'POST',
          body: { oldPassword: oldPassword, password: password, password2: password2 }
        });
        passwordForm.reset();
        if (passwordDialog) passwordDialog.close();
        TG.toast('Heslo změněno.', 'success');
      } catch (err) {
        if (/Současné heslo/.test(err.message)) TG.fieldError(passwordForm.oldPassword, err.message);
        else errEl.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
  }

  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) logoutBtn.addEventListener('click', TG.logout);

  if (loadingEl) loadingEl.textContent = 'Načítám profil…';
  loadProfile();
})();

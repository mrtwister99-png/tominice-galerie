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
  const favListEl = document.getElementById('fav-keyboards');
  const favEmptyEl = document.getElementById('no-favs');
  const followListEl = document.getElementById('following-list');
  const followEmptyEl = document.getElementById('no-following');
  const followersEl = document.getElementById('followers-count');
  const editDialog = document.getElementById('edit-dialog');
  const editForm = document.getElementById('form-edit');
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

  // Popis a stitky pod nazvem.
  function describe(item) {
    if (!item.description && !(item.tags || []).length) return null;
    const box = document.createElement('div');
    if (item.description) {
      const p = document.createElement('p');
      p.className = 'detail-desc';
      p.textContent = item.description;
      box.appendChild(p);
    }
    const tags = (item.tags || []).filter(function (t) { return TG.TAGS[t]; });
    if (tags.length) {
      const list = document.createElement('div');
      list.className = 'card-tags';
      tags.forEach(function (t) {
        const chip = document.createElement('a');
        chip.className = 'tag-chip small';
        chip.href = '/?tag=' + encodeURIComponent(t);
        chip.textContent = TG.TAGS[t];
        list.appendChild(chip);
      });
      box.appendChild(list);
    }
    return box;
  }

  function makeFavCard(item) {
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

    const author = document.createElement('p');
    author.className = 'card-author';
    author.textContent = 'Autor: ';
    const link = document.createElement('a');
    link.className = 'author-link';
    link.href = '/uzivatel?jmeno=' + encodeURIComponent(item.nickname);
    link.textContent = '@' + item.nickname;
    author.appendChild(link);

    const actions = document.createElement('div');
    actions.className = 'actions';
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-secondary btn-small';
    copyBtn.textContent = 'Kopírovat kód';
    copyBtn.addEventListener('click', function () { TG.copyCode(item); });
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-small';
    removeBtn.textContent = 'Odebrat z oblíbených';
    removeBtn.addEventListener('click', async function () {
      removeBtn.disabled = true;
      try {
        await TG.api('/api/keyboards/' + item.id + '/favorite', { method: 'POST' });
        loadProfile();
      } catch (err) {
        TG.toast(err.message, 'error');
        removeBtn.disabled = false;
      }
    });
    actions.appendChild(copyBtn);
    actions.appendChild(removeBtn);

    body.appendChild(row);
    body.appendChild(author);
    const extra = describe(item);
    if (extra) body.appendChild(extra);
    body.appendChild(actions);
    card.appendChild(body);
    return card;
  }

  function makeFollowRow(entry) {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'author-link';
    link.href = '/uzivatel?jmeno=' + encodeURIComponent(entry.nickname);
    link.textContent = '@' + entry.nickname;
    const count = document.createElement('span');
    count.className = 'meta';
    count.textContent = entry.keyboard_count + ' ' + TG.plural(entry.keyboard_count, 'klávesnice', 'klávesnice', 'klávesnic');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-small';
    btn.textContent = 'Přestat sledovat';
    btn.addEventListener('click', async function () {
      btn.disabled = true;
      try {
        await TG.api('/api/users/' + encodeURIComponent(entry.nickname) + '/follow', { method: 'POST' });
        loadProfile();
      } catch (err) {
        TG.toast(err.message, 'error');
        btn.disabled = false;
      }
    });
    li.appendChild(link);
    li.appendChild(count);
    li.appendChild(btn);
    return li;
  }

  /* ---------------------------------------------------------------- edit */

  const editName = document.getElementById('edit-name');
  const editDesc = document.getElementById('edit-desc');
  const editDescCount = document.getElementById('edit-desc-count');
  const editFile = document.getElementById('edit-image');
  const editRemove = document.getElementById('edit-remove');
  const editRemoveWrap = document.getElementById('edit-remove-wrap');
  const editImgBox = document.getElementById('edit-image-current');
  const editImg = document.getElementById('edit-image-img');
  const editTags = editForm ? TG.tagPicker(document.getElementById('edit-tags'), []) : null;
  let editing = null;

  function openEdit(item) {
    editing = item;
    editForm.reset();
    TG.clearFieldErrors(editForm);
    editName.value = item.title;
    editDesc.value = item.description || '';
    editDescCount.textContent = editDesc.value.length + ' / 300';
    editTags.set(item.tags || []);
    editImgBox.hidden = !item.image_path;
    editRemoveWrap.hidden = !item.image_path;
    if (item.image_path) editImg.src = item.image_path;
    editDialog.showModal();
  }

  if (editForm) {
    editDesc.addEventListener('input', function () { editDescCount.textContent = editDesc.value.length + ' / 300'; });
    editFile.addEventListener('change', function () {
      const file = editFile.files && editFile.files[0];
      if (!file) return;
      if ((file.type !== 'image/jpeg' && file.type !== 'image/png') || file.size > 2 * 1024 * 1024) {
        TG.fieldError(editFile, 'Obrázek musí být JPG nebo PNG do 2 MB.');
        editFile.value = '';
        return;
      }
      TG.clearFieldErrors(editForm);
      editImg.src = URL.createObjectURL(file);
      editImgBox.hidden = false;
      editRemove.checked = false;
    });
    editForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const errEl = editForm.querySelector('.form-error');
      const title = editName.value.trim();
      if (TG.failFields(editForm, title ? [] : [[editName, 'Zadej název klávesnice.']])) return;
      const btn = editForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const body = new FormData();
        body.append('title', title);
        body.append('description', editDesc.value.trim());
        body.append('tags', editTags.get().join(','));
        if (editRemove.checked) body.append('removeImage', '1');
        const file = editFile.files && editFile.files[0];
        if (file) body.append('image', file);
        await TG.api('/api/keyboards/' + editing.id, { method: 'PUT', body: body });
        editDialog.close();
        TG.toast('Změny uloženy.', 'success');
        loadProfile();
      } catch (err) {
        errEl.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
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
    const copies = TG.copiesText(item.copy_count || 0);
    if (copies) meta.textContent += ' · ' + copies;
    const extra = describe(item);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-secondary btn-small';
    copyBtn.textContent = 'Kopírovat kód';
    copyBtn.addEventListener('click', function () { TG.copyCode(item); });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-secondary btn-small';
    editBtn.textContent = 'Upravit';
    editBtn.addEventListener('click', function () { openEdit(item); });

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
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);

    body.appendChild(row);
    body.appendChild(meta);
    if (extra) body.appendChild(extra);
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

    followersEl.textContent = profile.followers;
    favListEl.innerHTML = '';
    profile.favorites.forEach(function (item) { favListEl.appendChild(makeFavCard(item)); });
    favEmptyEl.hidden = profile.favorites.length !== 0;
    followListEl.innerHTML = '';
    profile.following.forEach(function (entry) { followListEl.appendChild(makeFollowRow(entry)); });
    followEmptyEl.hidden = profile.following.length !== 0;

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

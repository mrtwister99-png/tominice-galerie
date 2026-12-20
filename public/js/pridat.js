'use strict';

/* TOMOVNICE GALLERY – add keyboard page */

(function () {
  const TG = window.TG;
  if (!TG) return;

  const form = document.getElementById('form-keyboard');
  if (!form) return;

  const nickInput = document.getElementById('kb-nick');
  const titleInput = document.getElementById('kb-title');
  const codeInput = document.getElementById('kb-code');
  const fileInput = document.getElementById('kb-image');
  const titleCount = document.getElementById('title-count');
  const codeCount = document.getElementById('code-count');
  const codeMeta = document.getElementById('code-meta');
  const submitBtn = document.getElementById('submit-btn');
  const errorEl = document.getElementById('form-error');
  const accountBadge = document.getElementById('account-badge');
  const accountNick = document.getElementById('account-nick');
  const previewBox = document.getElementById('live-preview');
  const previewFile = document.getElementById('file-preview');
  const previewImg = document.getElementById('file-preview-img');

  let imageUrl = null;
  const descInput = document.getElementById('kb-desc');
  const descCount = document.getElementById('desc-count');
  const tagPicker = TG.tagPicker(document.getElementById('kb-tags'), []);
  descInput.addEventListener('input', function () { descCount.textContent = descInput.value.length + ' / 300'; });

  function validate() {
    const title = titleInput.value.trim();
    const code = codeInput.value.trim();
    const titleOk = title.length >= 1 && title.length <= 40;
    const codeOk = code.length >= 100 && code.length <= 10000;
    submitBtn.disabled = !(titleOk && codeOk);

    titleCount.textContent = title.length + ' / 40';
    codeCount.textContent = code.length + ' znaků';
    codeMeta.classList.toggle('bad', code.length > 0 && !codeOk);
    return { title: title, code: code, titleOk: titleOk, codeOk: codeOk };
  }

  const TOKEN = /(?:NICE1|TOMO1|FAZT1)-([A-Za-z0-9_-]+)/;
  const codeState = document.getElementById('code-state');
  let timer = 0;
  let turn = 0;

  // Rozbali kod primo v prohlizeci (stejny format jako ShareCode v aplikaci).
  async function decode(text) {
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
  }

  async function renderPreview() {
    const mine = ++turn;
    const text = codeInput.value.trim();
    const style = await decode(text);
    if (mine !== turn) return;
    previewBox.innerHTML = '';
    codeState.className = 'code-state';
    if (!text) {
      codeState.textContent = '';
    } else if (style) {
      codeState.textContent = 'Kód je v pořádku.';
      codeState.classList.add('ok');
      previewBox.appendChild(TG.keyboardPreview({ title: titleInput.value.trim(), style: style }));
    } else if (typeof DecompressionStream !== 'undefined') {
      codeState.textContent = 'Tohle nevypadá jako kód z Tomovnice.';
      codeState.classList.add('bad');
    }
  }

  titleInput.addEventListener('input', validate);
  codeInput.addEventListener('input', function () {
    validate();
    clearTimeout(timer);
    timer = setTimeout(renderPreview, 250);
  });

  fileInput.addEventListener('change', function () {
    errorEl.textContent = '';
    const file = fileInput.files && fileInput.files[0];
    if (imageUrl) {
      URL.revokeObjectURL(imageUrl);
      imageUrl = null;
    }
    if (!file) {
      if (previewFile) previewFile.hidden = true;
      return;
    }
    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      errorEl.textContent = 'Obrázek musí být JPG nebo PNG.';
      fileInput.value = '';
      if (previewFile) previewFile.hidden = true;
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      errorEl.textContent = 'Obrázek je větší než 2 MB.';
      fileInput.value = '';
      if (previewFile) previewFile.hidden = true;
      return;
    }
    imageUrl = URL.createObjectURL(file);
    if (previewImg) previewImg.src = imageUrl;
    if (previewFile) previewFile.hidden = false;
  });

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    errorEl.textContent = '';

    const data = validate();
    if (!data.title) {
      errorEl.textContent = 'Zadej název klávesnice.';
      titleInput.focus();
      return;
    }
    if (data.title.length > 40) {
      errorEl.textContent = 'Název může mít nejvýš 40 znaků.';
      titleInput.focus();
      return;
    }
    if (!data.code) {
      errorEl.textContent = 'Vlož kód klávesnice z Tomovnice.';
      codeInput.focus();
      return;
    }
    if (data.code.length < 100) {
      errorEl.textContent = 'Kód je moc krátký. Musí mít aspoň 100 znaků.';
      codeInput.focus();
      return;
    }

    submitBtn.disabled = true;
    const original = submitBtn.textContent;
    submitBtn.textContent = 'Odesílám…';

    try {
      const body = new FormData();
      body.append('title', data.title);
      body.append('code', data.code);
      body.append('description', descInput.value.trim());
      body.append('tags', tagPicker.get().join(','));
      const file = fileInput.files && fileInput.files[0];
      if (file) body.append('image', file);

      await TG.api('/api/keyboards', { method: 'POST', body: body });
      try {
        sessionStorage.setItem('tg_toast', 'Klávesnice přidána!');
        sessionStorage.setItem('tg_toast_kind', 'success');
      } catch (err) { /* ignore */ }
      location.href = '/';
    } catch (err) {
      errorEl.textContent = err.message;
      submitBtn.textContent = original;
      submitBtn.disabled = false;
    }
  });

  (async function init() {
    try {
      const me = await TG.me();
      if (!me) {
        location.replace('/?prihlasit=1');
        return;
      }
      if (accountBadge) accountBadge.hidden = false;
      if (accountNick) accountNick.textContent = '@' + me.nickname;
      nickInput.value = '@' + me.nickname;
      validate();
    } catch (err) {
      location.replace('/?prihlasit=1');
    }
  })();
})();

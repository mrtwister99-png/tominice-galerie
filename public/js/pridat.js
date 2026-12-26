'use strict';

/* TOMOVNICE GALLERY – add keyboard page, three steps on one page */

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
  const nextBtn = document.getElementById('next-btn');
  const backBtn = document.getElementById('back-btn');
  const pasteBtn = document.getElementById('kb-paste');
  const errorEl = document.getElementById('form-error');
  const accountBadge = document.getElementById('account-badge');
  const accountNick = document.getElementById('account-nick');
  const previewBox = document.getElementById('live-preview');
  const cardBox = document.getElementById('card-preview');
  const previewFile = document.getElementById('file-preview');
  const previewImg = document.getElementById('file-preview-img');

  let imageUrl = null;
  let step = 1;
  let user = null;
  let fromApp = '';   // kod, ktery prisel z adresy
  const descInput = document.getElementById('kb-desc');
  const descCount = document.getElementById('desc-count');
  const fontBox = document.getElementById('font-box');
  const fontName = document.getElementById('kb-font-name');
  const fontUrl = document.getElementById('kb-font-url');
  const fontNote = document.getElementById('font-note');
  const tagPicker = TG.tagPicker(document.getElementById('kb-tags'), []);
  descInput.addEventListener('input', function () { descCount.textContent = descInput.value.length + ' / 300'; });

  function validate() {
    const title = titleInput.value.trim();
    const code = codeInput.value.trim();
    const titleOk = title.length >= 1 && title.length <= 40;
    const codeOk = code.length >= 100 && code.length <= 10000;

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
      codeState.textContent = text === fromApp ? 'Kód z klávesnice je vložený.' : 'Kód je v pořádku.';
      codeState.classList.add('ok');
      previewBox.appendChild(TG.keyboardPreview({ title: titleInput.value.trim(), style: style }));
    } else if (typeof DecompressionStream !== 'undefined') {
      codeState.textContent = 'Tohle nevypadá jako kód z Tomovnice.';
      codeState.classList.add('bad');
    }
  }

  // Karta tak, jak bude v galerii.
  async function renderCard() {
    const data = validate();
    const style = await decode(data.code);
    const item = {
      title: data.title, nickname: user ? user.nickname : '', created_at: Date.now(), style: style,
      font_name: fontName.value.trim(), font_url: fontUrl.value.trim()
    };
    fontNote.hidden = !TG.hasOwnFont(item) || !!(fileInput.files && fileInput.files[0]);
    const card = document.createElement('article');
    card.className = 'card manage-card';
    const media = document.createElement('div');
    media.className = 'card-media';
    media.appendChild(TG.keyboardPreview(item));
    card.appendChild(media);
    const body = document.createElement('div');
    body.className = 'card-body';
    body.appendChild(TG.cardHead(item));
    const tags = tagPicker.get();
    if (tags.length) {
      const list = document.createElement('div');
      list.className = 'card-tags';
      tags.forEach(function (key) {
        const chip = document.createElement('span');
        chip.className = 'tag-chip small';
        chip.textContent = '#' + TG.TAGS[key];
        list.appendChild(chip);
      });
      body.appendChild(list);
    }
    const foot = document.createElement('p');
    foot.className = 'card-stars';
    TG.setStars(foot, 0);
    body.appendChild(foot);
    card.appendChild(body);
    cardBox.innerHTML = '';
    cardBox.appendChild(card);
  }

  function showStep(next) {
    step = next;
    form.querySelectorAll('.step').forEach(function (el) { el.hidden = Number(el.dataset.step) !== step; });
    document.querySelectorAll('#stepper li').forEach(function (li) {
      const at = Number(li.dataset.step);
      if (at === step) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
      li.classList.toggle('done', at < step);
    });
    backBtn.hidden = step === 1;
    nextBtn.hidden = step === 3;
    submitBtn.hidden = step !== 3;
    if (step === 3) renderCard();
  }

  // Prvni chyba ve vyplnenych datech: [krok, hlaska, pole] nebo null.
  function problem(upTo) {
    const data = validate();
    if (!data.code) return [1, 'Vlož kód klávesnice z Tomovnice.', codeInput];
    if (data.code.length < 100) return [1, 'Kód je moc krátký. Musí mít aspoň 100 znaků.', codeInput];
    if (upTo < 2) return null;
    if (!data.title) return [2, 'Zadej název klávesnice.', titleInput];
    if (data.title.length > 40) return [2, 'Název může mít nejvýš 40 znaků.', titleInput];
    if (!TG.fontUrlOk(fontUrl.value)) return [2, TG.FONT_URL_ERROR, fontUrl];
    return null;
  }

  function fail(found) {
    showStep(found[0]);
    if (found[2] === fontUrl) fontBox.open = true;
    errorEl.textContent = found[1];
    if (found[2]) found[2].focus();
  }

  function goTo(next) {
    errorEl.textContent = '';
    const found = problem(next - 1);
    if (found) { fail(found); return; }
    showStep(next);
    document.getElementById('stepper').scrollIntoView({ block: 'nearest' });
  }

  nextBtn.addEventListener('click', function () { goTo(step + 1); });
  backBtn.addEventListener('click', function () { errorEl.textContent = ''; showStep(step - 1); });
  document.getElementById('cancel-link').addEventListener('click', TG.clearPendingCode);

  titleInput.addEventListener('input', validate);
  codeInput.addEventListener('input', function () {
    validate();
    if (!codeInput.value.trim()) TG.clearPendingCode();
    clearTimeout(timer);
    timer = setTimeout(renderPreview, 250);
  });

  if (navigator.clipboard && navigator.clipboard.readText && window.isSecureContext) pasteBtn.hidden = false;
  pasteBtn.addEventListener('click', async function () {
    try {
      const text = await navigator.clipboard.readText();
      codeInput.value = text.trim().slice(0, 10000);
      codeInput.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (err) {
      TG.toast('Schránku nejde přečíst. Vlož kód ručně (podržení prstu → Vložit).', 'error');
    }
  });

  // Kod z adresy (/pridat#NICE1-...) se vyplni, odeslat ho musi clovek sam.
  function fillPending() {
    const code = TG.pendingCode();
    if (!code) return;
    fromApp = code;
    codeInput.value = code;
    validate();
    showStep(1);
    renderPreview();
  }
  document.addEventListener('tg:code', fillPending);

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
    // Enter v poli na drivejsim kroku jen posune dal.
    if (step < 3) { goTo(step + 1); return; }
    errorEl.textContent = '';

    const found = problem(2);
    if (found) { fail(found); return; }
    const data = validate();

    submitBtn.disabled = true;
    const original = submitBtn.textContent;
    submitBtn.textContent = 'Odesílám…';

    try {
      const body = new FormData();
      body.append('title', data.title);
      body.append('code', data.code);
      body.append('description', descInput.value.trim());
      body.append('tags', tagPicker.get().join(','));
      body.append('font_name', fontName.value.trim());
      body.append('font_url', fontUrl.value.trim());
      const file = fileInput.files && fileInput.files[0];
      if (file) body.append('image', file);

      await TG.api('/api/keyboards', { method: 'POST', body: body });
      TG.clearPendingCode();
      try {
        sessionStorage.setItem('tg_toast', 'Klávesnice přidána!');
        sessionStorage.setItem('tg_toast_kind', 'success');
      } catch (err) { /* ignore */ }
      location.href = '/';
    } catch (err) {
      // Zpatky na krok, ktereho se chyba serveru tyka.
      if (/kód/i.test(err.message)) showStep(1);
      else if (/název|obráz|písm/i.test(err.message)) showStep(2);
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
      user = me;
      if (accountBadge) accountBadge.hidden = false;
      if (accountNick) accountNick.textContent = '@' + me.nickname;
      nickInput.value = '@' + me.nickname;
      validate();
      fillPending();
    } catch (err) {
      location.replace('/?prihlasit=1');
    }
  })();
})();

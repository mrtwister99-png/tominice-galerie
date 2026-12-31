'use strict';

/* TOMOVNICE GALLERY – sdileny vzhled /k#KOD (kod je jen za #, na server se neposila) */

(function () {
  const TG = window.TG;
  if (!TG) return;

  const note = document.getElementById('shared-note');
  const design = document.getElementById('shared-design');
  const preview = document.getElementById('shared-preview');
  const actions = document.getElementById('shared-actions');
  const codeBox = document.getElementById('shared-code');
  const failed = new URLSearchParams(location.search).get('bez') === '1';
  let turn = 0;

  async function render() {
    const mine = ++turn;
    let code = location.hash.slice(1);
    try { code = decodeURIComponent(code); } catch (err) { /* zustane, jak je */ }
    code = TG.modernCode(code);
    const valid = TG.validCode(code);
    const style = valid ? await TG.decodeCode(code) : null;
    if (mine !== turn) return;

    preview.textContent = '';
    actions.textContent = '';
    codeBox.textContent = '';
    // Bez rozbalovani v prohlizeci nejde kod overit, pouzit se da i tak.
    const ok = valid && (!!style || typeof DecompressionStream === 'undefined');
    design.hidden = !ok;
    if (!ok) {
      note.textContent = code
        ? 'Tenhle odkaz neobsahuje platný kód klávesnice. Požádej o nový.'
        : 'V odkazu chybí kód klávesnice.';
      return;
    }
    note.textContent = failed
      ? 'Aplikaci se nepodařilo otevřít. Potřebuješ Tomovnici 1.251 nebo novější.'
      : 'Někdo ti posílá vzhled klávesnice. Klepni na Použít, otevře se Tomovnice a vybereš profil.';
    preview.appendChild(TG.keyboardPreview({ title: '', style: style }));
    actions.appendChild(TG.useButtons(code));
    codeBox.textContent = code;
  }

  window.addEventListener('hashchange', render);
  render();
})();

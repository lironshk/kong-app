// Self-declaration sheet: an experienced athlete signs for themselves to open advanced work.
// Opens its own <dialog> so it can stack above the shared #modal (the coach editor lives there).
import {SELF_DECLARATION_TEXT, signSelfDeclaration, revokeSelfDeclaration, selfDeclared} from './self-declaration.js?v=37';
import {escapeHTML as esc} from './ui.js?v=37';

/** Replaces the live profile's fields in place so every holder of the object sees the change. */
function replaceProfile(target, next) {
  for (const key of Object.keys(target)) if (!(key in next)) delete target[key];
  Object.assign(target, next);
}

/** Applies a profile change and persists it with the app's save(); rolls back if storage fails. */
async function commit(profile, next) {
  const previous = structuredClone(profile);
  replaceProfile(profile, next);
  const {save} = await import('./state.js?v=37');
  if (save()) return true;
  replaceProfile(profile, previous);
  return false;
}

export function selfDeclarationDate(profile) {
  const at = profile?.selfDeclaration?.signedAt;
  return at ? new Date(at).toLocaleDateString('he-IL', {day: 'numeric', month: 'long', year: 'numeric'}) : '';
}

export async function revokeProfileDeclaration(profile) {
  return commit(profile, revokeSelfDeclaration(profile));
}

export function openSelfDeclaration({profile, onSigned, onCancel} = {}) {
  const trigger = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'self-declaration-sheet';
  dialog.setAttribute('aria-labelledby', 'sd-title');
  dialog.innerHTML =
    `<form method="dialog" class="self-declaration-form" novalidate>` +
    `<h2 id="sd-title">פתיחת רמה מתקדמת</h2>` +
    `<p class="muted">תרגילים מתקדמים ורמות קושי גבוהות נפתחים לפי הצהרה שלך, בלי אישור מאמן.</p>` +
    `<ul class="self-declaration-text">${SELF_DECLARATION_TEXT.map(line => `<li>${esc(line)}</li>`).join('')}</ul>` +
    `<label class="check-label"><input type="checkbox" id="sd-accept" required>קראתי ואישרתי</label>` +
    `<label for="sd-name">שם מלא לחתימה<input id="sd-name" type="text" autocomplete="name" required minlength="2" maxlength="80"></label>` +
    `<p class="self-declaration-error" id="sd-error" role="alert" hidden></p>` +
    `<div class="row self-declaration-actions">` +
    `<button type="submit" id="sd-sign" disabled>חתימה ופתיחת רמה מתקדמת</button>` +
    `<button type="button" class="secondary" id="sd-cancel">ביטול</button></div></form>`;
  document.body.append(dialog);
  const $ = s => dialog.querySelector(s);
  const ready = () => $('#sd-accept').checked && $('#sd-name').value.trim().length >= 2;
  const sync = () => { $('#sd-sign').disabled = !ready(); };
  $('#sd-accept').onchange = sync;
  $('#sd-name').oninput = sync;
  let signed = false;
  $('#sd-cancel').onclick = () => dialog.close();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  $('form').onsubmit = async e => {
    e.preventDefault();
    if (!ready()) return;
    const next = signSelfDeclaration(profile);
    next.selfDeclaration = {...next.selfDeclaration, name: $('#sd-name').value.trim()};
    if (!await commit(profile, next) || !selfDeclared(profile)) {
      $('#sd-error').textContent = 'החתימה לא נשמרה במכשיר. לנסות שוב.';
      $('#sd-error').hidden = false;
      return;
    }
    signed = true;
    dialog.close();
  };
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (trigger?.isConnected) trigger.focus({preventScroll: true});
    if (signed) onSigned?.(profile);
    else onCancel?.();
  }, {once: true});
  dialog.showModal();
  $('#sd-accept').focus();
  return dialog;
}

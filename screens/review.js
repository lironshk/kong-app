import {exercises} from '../data/exercises.js?v=37';
import {movementAtlas} from '../data/movement-atlas.js?v=37';
import {xrayPlates} from '../data/xray.js?v=37';
import {prescription, muscleIndexHTML} from '../library-view.js?v=37';
import {
  PRIORITY, SAFETY_RULES, STATUSES, clearDecision, decide, decisions, reviewExport, reviewText, reviewer, saveReviewer
} from '../coach-review.js?v=37';
import {exportFile} from '../store.js?v=37';
import {escapeHTML as esc} from '../ui.js?v=37';
import {go} from '../router.js?v=37';
import {$, $$, on} from '../shared.js?v=37';
import {modal, shell, toast} from '../shell.js?v=37';
import {state} from '../state.js?v=37';

const GROUPS = {push: 'דחיקה', pull: 'משיכה', legs: 'רגליים', core: 'ליבה', skill: 'סקיל', mobility: 'תנועתיות'};
const FILTERS = [['todo', 'לבדיקה'], ['approved', 'מאושרים'], ['changes', 'עם תיקונים'], ['rejected', 'לא מאושרים'], ['all', 'הכול']];
const TABS = [['priority', 'עדיפות להשקה'], ['rules', 'כללי בטיחות'], ['all', 'כל התרגילים']];
const byId = id => exercises.find(e => e.id === id);
const chip = x => x ? `<span class="rv-chip is-${x.status}">${STATUSES[x.status][0]}</span>` : '<span class="rv-chip">לבדיקה</span>';
const meta = e => `${GROUPS[e.group] || ''} · רמה ${e.level}`;

function setupHTML() {
  const r = reviewer() || {};
  return `<div class="rv-page"><header class="rv-hero"><h1>שלום שובל</h1><p>כאן בודקים ומאשרים את התוכן המקצועי של KONG: ` +
    `כל תרגיל, הוראות הביצוע, המינונים וכללי הבטיחות. ההחלטות שלך נשמרות במכשיר הזה עד שתשלחי אותן.</p></header>` +
    `<form class="card rv-setup" id="rv-setup"><h2>כניסה כמאמנת</h2>` +
    `<label>שם מלא<input name="name" required maxlength="60" value="${esc(r.name || 'שובל')}" autocomplete="name"></label>` +
    `<label>הסמכה<input name="qualification" required maxlength="120" value="${esc(r.qualification || 'מאמנת כושר מוסמכת')}"></label>` +
    `<label>הגוף המסמיך<input name="body" maxlength="120" value="${esc(r.body || '')}" placeholder="למשל: מכון וינגייט"></label>` +
    `<label>מספר תעודה (לא חובה)<input name="certificate" maxlength="60" value="${esc(r.certificate || '')}" dir="ltr"></label>` +
    `<label class="rv-check"><input type="checkbox" name="consent" ${r.consent ? 'checked' : ''}>` +
    `<span>אני מסכימה ששמי והסמכתי יופיעו באפליקציה ליד תרגילים וכללים שאישרתי.</span></label>` +
    `<button class="primary" type="submit">כניסה למצב מאמנת</button></form></div>`;
}
function progressHTML(d) {
  const total = exercises.length + SAFETY_RULES.length, done = Object.keys(d.exercises).length + Object.keys(d.rules).length;
  const pri = PRIORITY.filter(id => d.exercises[id]).length;
  return `<section class="rv-progress" aria-label="התקדמות הבדיקה"><div><b>${done}</b> מתוך ${total} נבדקו</div>` +
    `<div class="rv-bar"><span style="width:${Math.round(done / total * 100)}%"></span></div>` +
    `<p>עדיפות להשקה: ${pri} מתוך ${PRIORITY.length} · כללי בטיחות: ${Object.keys(d.rules).length} מתוך ${SAFETY_RULES.length}</p></section>`;
}
function rowHTML(e, d) {
  const src = movementAtlas[e.id]?.src;
  return `<li><button class="rv-row" data-review="${esc(e.id)}">${src ? `<img src="${src}" alt="" loading="lazy">` : '<i></i>'}` +
    `<span><b>${esc(e.he)}</b><small>${esc(meta(e))}</small></span>${chip(d.exercises[e.id])}</button></li>`;
}
function listFor(d) {
  const tab = state.reviewTab || 'priority', f = state.reviewFilter || 'todo', q = (state.reviewQuery || '').trim();
  let list = tab === 'priority' ? PRIORITY.map(byId).filter(Boolean) : exercises;
  if (tab === 'all' && q) list = list.filter(e => e.he.includes(q) || e.en.toLowerCase().includes(q.toLowerCase()));
  if (tab === 'all' && f !== 'all') list = list.filter(e => f === 'todo' ? !d.exercises[e.id] : d.exercises[e.id]?.status === f);
  return list;
}
function decisionHTML(kind, id, current) {
  return `<fieldset class="rv-decide" data-kind="${kind}" data-id="${esc(id)}"><legend>ההחלטה שלך</legend><div class="rv-choices">` +
    Object.entries(STATUSES).map(([k, [label]]) => `<label class="rv-choice is-${k}"><input type="radio" name="st-${esc(id)}" value="${k}" ` +
      `${current?.status === k ? 'checked' : ''}><span>${label}</span></label>`).join('') + `</div>` +
    `<label class="rv-note">הערה${current?.status === 'approved' || !current ? ' (לא חובה באישור)' : ''}` +
    `<textarea rows="3" maxlength="600" placeholder="מה צריך לתקן או להוסיף?">${esc(current?.note || '')}</textarea></label></fieldset>`;
}
function rulesHTML(d) {
  return `<ul class="rv-rules">${SAFETY_RULES.map(r => `<li class="card"><p>${esc(r.he)}</p>${chip(d.rules[r.id])}` +
    `${decisionHTML('rules', r.id, d.rules[r.id])}<button class="secondary rv-save-rule" data-rule="${r.id}">שמירה</button></li>`).join('')}</ul>`;
}
function readDecision(box) {
  return {status: box.querySelector('input:checked')?.value, note: box.querySelector('textarea').value};
}
function exerciseReview(id) {
  const e = byId(id);
  if (!e) return;
  const d = decisions(), atlas = movementAtlas[id], x = xrayPlates[id];
  const img = x || atlas, steps = new Set(e.instructions || []);
  const cues = [...new Set([...(e.keyCues || []), e.cue].filter(c => c && !steps.has(c)))];
  const list = (title, items) => items?.length ? `<section><h3>${title}</h3><ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>` : '';
  modal(`<article class="rv-detail"><header><h2>${esc(e.he)}</h2><p class="muted">${esc(e.en)} · ${esc(meta(e))}</p>${chip(d.exercises[id])}</header>` +
    `${img ? `<figure class="rv-figure"><img src="${img.src}" width="${img.width}" height="${img.height}" alt="${esc(e.he)}"></figure>` : ''}` +
    `${muscleIndexHTML(e)}${list('איך מבצעים', e.instructions)}${list('דגשים', cues)}${list('טעויות נפוצות', e.mistakes)}` +
    `${e.easy ? `<section><h3>גרסה קלה יותר</h3><p>${esc(e.easy)}</p></section>` : ''}` +
    `<section><h3>מינון מומלץ</h3>${prescription(e)}</section>` +
    `<section class="rv-population"><h3>קהל יעד</h3><p>מבוגרים בריאים, בלי פציעה חריפה. לא שיקום ולא הריון.</p></section>` +
    `${decisionHTML('exercises', id, d.exercises[id])}<div class="rv-actions"><button class="primary" id="rv-save-next">שמירה ולתרגיל הבא</button>` +
    `<button class="secondary" id="rv-save">שמירה</button>` +
    `${d.exercises[id] ? '<button class="text-button" id="rv-undo">ביטול ההחלטה</button>' : ''}</div></article>`,
  {wide: true});
  const box = $('#modal .rv-decide'), save = () => {
    const {status, note} = readDecision(box);
    if (!status) return toast('צריך לבחור החלטה', 'error'), false;
    if (!decide('exercises', id, status, note)) return toast('בתיקון או בדחייה צריך לכתוב הערה', 'error'), false;
    return true;
  };
  on('#rv-save', () => save() && ($('#modal').close(), toast('נשמר'), review()));
  on('#rv-save-next', () => {
    if (!save()) return;
    const order = listFor(decisions()), next = order.find(n => n.id !== id && !decisions().exercises[n.id]);
    review();
    next ? exerciseReview(next.id) : ($('#modal').close(), toast('סיימת את הרשימה הזו'));
  });
  on('#rv-undo', () => (clearDecision('exercises', id), $('#modal').close(), review()));
}
async function send() {
  const labels = Object.fromEntries([...exercises.map(e => [e.id, e.he]), ...SAFETY_RULES.map(r => [r.id, r.he.slice(0, 40) + '…'])]);
  const text = reviewText(labels), file = new File([JSON.stringify(reviewExport(), null, 2)], 'kong-coach-review.json', {type: 'application/json'});
  try {
    if (navigator.canShare?.({files: [file]})) return await navigator.share({title: 'בדיקה מקצועית ל־KONG', text: text.split('\nJSON:')[0], files: [file]});
    if (navigator.share) return await navigator.share({title: 'בדיקה מקצועית ל־KONG', text});
  } catch (err) {
    if (err?.name === 'AbortError') return;
  }
  exportFile(reviewExport(), 'kong-coach-review.json');
  toast('הקובץ ירד למכשיר. אפשר לשלוח אותו בוואטסאפ או במייל.');
}
export function review() {
  if (!reviewer()) {
    shell(setupHTML());
    $('#rv-setup').onsubmit = ev => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      if (!saveReviewer(Object.fromEntries([...f.entries()].map(([k, v]) => [k, k === 'consent' ? true : v])))) return toast('חסר שם או הסמכה', 'error');
      toast('ברוכה הבאה למצב מאמנת');
      review();
    };
    return;
  }
  const r = reviewer(), d = decisions(), tab = state.reviewTab || 'priority';
  shell(`<div class="rv-page"><header class="rv-hero"><h1>מצב מאמנת</h1><p>${esc(r.name)} · ${esc(r.qualification)}</p>` +
    `<div class="rv-hero-actions"><button class="primary" id="rv-send">שליחת האישורים</button>` +
    `<button class="secondary" id="rv-trainee">מעבר למצב מתאמנת</button><button class="text-button" id="rv-edit">פרטי ההסמכה</button></div></header>` +
    `${progressHTML(d)}<div class="rv-tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" data-tab="${k}" ` +
      `aria-selected="${tab === k}">${l}</button>`).join('')}</div>` +
    (tab === 'rules' ? rulesHTML(d) : `${tab === 'all' ? `<div class="rv-filters"><input id="rv-q" type="search" placeholder="חיפוש תרגיל" ` +
      `value="${esc(state.reviewQuery || '')}"><div>${FILTERS.map(([k, l]) => `<button data-filter="${k}" ` +
      `aria-pressed="${(state.reviewFilter || 'todo') === k}">` +
      `${l}</button>`).join('')}</div></div>` : '<p class="muted rv-lead">התרגילים שמתחילים משבצים הכי הרבה. כדאי להתחיל מהם.</p>'}` +
      `<ul class="rv-list">${listFor(d).slice(0, 400).map(e => rowHTML(e, d)).join('') || '<li class="muted">אין תרגילים ברשימה הזו.</li>'}</ul>`) + `</div>`);
  $$('[data-tab]').forEach(b => b.onclick = () => (state.reviewTab = b.dataset.tab, review()));
  $$('[data-filter]').forEach(b => b.onclick = () => (state.reviewFilter = b.dataset.filter, review()));
  $$('[data-review]').forEach(b => b.onclick = () => exerciseReview(b.dataset.review));
  $$('.rv-save-rule').forEach(b => b.onclick = () => {
    const {status, note} = readDecision(b.previousElementSibling);
    if (!status) return toast('צריך לבחור החלטה', 'error');
    if (!decide('rules', b.dataset.rule, status, note)) return toast('בתיקון או בדחייה צריך לכתוב הערה', 'error');
    toast('נשמר');
    review();
  });
  const q = $('#rv-q');
  if (q) q.onchange = () => (state.reviewQuery = q.value, review());
  on('#rv-send', send);
  on('#rv-trainee', () => go('home'));
  on('#rv-edit', () => (shell(setupHTML()), $('#rv-setup').onsubmit = ev => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    saveReviewer({...Object.fromEntries(f.entries()), consent: f.has('consent')});
    review();
  }));
}

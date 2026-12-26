// First-run tabs: before a profile exists, each tab shows its own subject instead of repeating the landing page.
import {todayWorkout} from '../coach-insights.js?v=40';
import {exercises} from '../data/exercises.js?v=40';
import {skills} from '../data/skills.js?v=40';
import {movementThumb} from '../exercise-visuals.js?v=40';
import {TARGET_SKILLS} from '../journey-view.js?v=40';
import {extraTimeText} from '../session-extras.js?v=40';
import {SESSION_DURATIONS} from '../session-settings.js?v=40';
import {escapeHTML as esc} from '../ui.js?v=40';
import {go} from '../router.js?v=40';
import {startOnboarding} from './onboarding.js?v=40';
import {$, $$, he, nameOf, on, t} from '../shared.js?v=40';
import {shell} from '../shell.js?v=40';

const PLACES = {
  home: {he: 'בבית, בלי ציוד', en: 'Home, no equipment', equipment: ['wall']},
  park: {he: 'בפארק, עם מתח', en: 'Park with a bar', equipment: ['bar', 'lowbar', 'parallel', 'wall']}
};
const SKILLS = ['front-lever', 'handstand', 'muscle-up', 'first-pull', 'planche'];
const choice = {minutes: 45, place: 'park', skill: 'front-lever'};

// A visibly labelled example athlete, run through the same planner every profile uses. Nothing is saved.
export function sampleSession(minutes, place, now = new Date()) {
  const {equipment} = PLACES[place];
  const plan = todayWorkout({
    adult: true, limits: false, minutes, experience: 'consistent', goal: 'strength', days: [0, 1, 2, 3, 4, 5, 6],
    push: 20, pull: place === 'park' ? 8 : 0, legs: 30, core: 60, equipment, logs: [], locations: [], skillSelections: {}
  }, {minutes, now});
  const moves = new Map();
  for (const block of plan.blocks || []) {
    if (!['work', 'skill'].includes(block.phase)) continue;
    const move = moves.get(block.id) || {block, sets: 0};
    move.sets++;
    moves.set(block.id, move);
  }
  return {plan, moves: [...moves.values()]};
}
function doseText({block, sets}) {
  if (!block.target) return sets === 1 ? t('סט תרגול אחד', 'One practice set') : t(`${sets} סטים`, `${sets} sets`);
  const unit = block.unit === 'seconds' ? t('שניות', 'seconds') : t('חזרות', 'reps');
  const amount = block.perSide ? block.target / 2 : block.target, side = block.perSide ? t(' לכל צד', ' each side') : '';
  return t(`${sets} סטים, ${amount} ${unit}${side}`, `${sets} sets, ${amount} ${unit}${side}`);
}
const segment = (name, value, label) => `<button type="button" class="guest-segment" data-guest-${name}="${value}"
  aria-pressed="${String(choice[name]) === String(value)}">${label}</button>`;
const row = (id, title, detail) => `<button type="button" class="guest-row" data-guest-exercise="${esc(id)}">
  ${movementThumb(exercises.find(e => e.id === id), {lang: he() ? 'he' : 'en'})}
  <span><strong>${esc(title)}</strong><small>${detail}</small></span></button>`;

function bindRows() {
  $$('[data-guest-exercise]').forEach(b => b.onclick = () => go('library/exercise/' + encodeURIComponent(b.dataset.guestExercise)));
}
function bindChoice(name, update) {
  $$(`[data-guest-${name}]`).forEach(b => b.onclick = () => {
    const value = b.getAttribute(`data-guest-${name}`);
    choice[name] = name === 'minutes' ? Number(value) : value;
    $$(`[data-guest-${name}]`).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    update();
  });
}
function sessionHTML() {
  const {plan, moves} = sampleSession(choice.minutes, choice.place);
  if (plan.blocked || !moves.length) return `<p>${t('אין דוגמה לשילוב הזה. אפשר לבחור זמן או מקום אחר.',
    'No example for this combination. Choose another time or place.')}</p>`;
  return `<h2>${esc(extraTimeText(plan))}</h2><div class="guest-list">
    ${moves.map(m => row(m.block.id, he() ? m.block.he : m.block.en || m.block.he, doseText(m))).join('')}</div>`;
}
export function guestCoach() {
  shell(`<div class="guest-page"><header><h1>${t('אימון לדוגמה', 'A sample session')}</h1>
    <p>${t('בוחרים כמה זמן יש ואיפה מתאמנים, והמאמן בונה את האימון.',
    'Choose your time and place, and the coach builds the session.')}</p></header>
    <div class="guest-controls"><div class="guest-segments" role="group" aria-label="${t('זמן בדקות', 'Minutes')}">
    ${SESSION_DURATIONS.map(m => segment('minutes', m, t(`${m} דק׳`, `${m} min`))).join('')}</div>
    <div class="guest-segments" role="group" aria-label="${t('מקום האימון', 'Place')}">
    ${Object.entries(PLACES).map(([id, p]) => segment('place', id, t(p.he, p.en))).join('')}</div></div>
    <section id="guest-session" aria-live="polite">${sessionHTML()}</section>
    <div class="guest-next"><button type="button" id="guest-start" class="full-width">
    ${t('לבנות אימון לפי היכולת שלי', 'Build a session for my level')}</button>
    <p>${t('הדוגמה מחושבת לפי 20 שכיבות סמיכה, 30 סקוואטים, ובפארק גם 8 עליות מתח. אחרי כמה שאלות המספרים יהיו שלך.',
    'This example assumes 20 push-ups, 30 squats and, at the park, 8 pull-ups. A few questions make the numbers yours.')}</p>
    </div></div>`);
  const update = () => {
    $('#guest-session').innerHTML = sessionHTML();
    bindRows();
  };
  bindChoice('minutes', update);
  bindChoice('place', update);
  bindRows();
  on('#guest-start', () => startOnboarding());
}
function pathHTML() {
  const skill = skills.find(s => s.id === choice.skill), goal = exercises.find(e => e.id === TARGET_SKILLS[skill.id]);
  return `<div class="guest-goal">${movementThumb(goal, {lang: he() ? 'he' : 'en', eager: true})}
    <div><h2>${esc(nameOf(skill))}</h2><p>${t(`${skill.stages.length} שלבים מההכנה ועד היעד`,
    `${skill.stages.length} steps from preparation to the goal`)}</p></div></div>
    <ol class="guest-list guest-path">${skill.stages.map(({exerciseId, exit}) => {
      const e = exercises.find(x => x.id === exerciseId), unit = exit.unit === 'seconds' ? t('שניות', 'seconds') : t('חזרות', 'reps');
      const side = exit.perSide ? t(' לכל צד', ' each side') : '';
      return `<li>${row(exerciseId, nameOf(e), t(`כדי לעבור: ${exit.sets} סטים, ${exit.value} ${unit}${side}, ב־${exit.sessions} אימונים`,
        `To advance: ${exit.sets} sets, ${exit.value} ${unit}${side}, in ${exit.sessions} sessions`))}</li>`;
    }).join('')}</ol>`;
}
export function guestProgress() {
  shell(`<div class="guest-page"><header><h1>${t('הדרך לסקיל הבא', 'The path to your next skill')}</h1>
    <p>${t('לכל סקיל יש שלבים ברורים. בוחרים יעד ורואים מה צריך כדי לעבור כל שלב.',
    'Every skill has clear steps. Pick a goal and see what each step requires.')}</p></header>
    <div class="guest-segments guest-skills" role="group" aria-label="${t('בחירת סקיל', 'Choose a skill')}">
    ${SKILLS.map(id => segment('skill', id, esc(nameOf(skills.find(s => s.id === id))))).join('')}</div>
    <section id="guest-path" aria-live="polite">${pathHTML()}</section>
    <div class="guest-next"><button type="button" id="guest-start" class="full-width">
    ${t('לקבוע את נקודת ההתחלה שלי', 'Set my starting point')}</button>
    <p>${t('אחרי ההיכרות יופיעו כאן השלב שלך, האימונים שתועדו והשיאים.',
    'After setup, your step, logged sessions and records appear here.')}</p></div></div>`);
  bindChoice('skill', () => {
    $('#guest-path').innerHTML = pathHTML();
    bindRows();
  });
  bindRows();
  on('#guest-start', () => startOnboarding());
}

// Training styles: the same authorized doses, arranged the way a coach would vary a week.
// Main lifts stay comparable; order, density, tempo and the finish change from session to session.
// Every candidate is rebuilt, re-validated and dose-checked. A style that does not fit is never offered.
import {exercises} from './data/exercises.js?v=40';
import {applyExtras, mainSeconds} from './session-extras.js?v=40';
import {buildRounds, circuitCompatible, sessionHeader} from './session-structure.js?v=40';
import {doseAuthorized, emomPrescription, hasEquipment, lighterActive, workSeconds} from './training-evidence.js?v=40';
import {returnDecision} from './training-safety.js?v=40';
import {volumeBudget, volumeFamily} from './training-volume.js?v=40';
import {escapeHTML as esc} from './ui.js?v=40';

const by = id => exercises.find(e => e.id === id);
const active = b => ['work', 'skill'].includes(b.phase);
const hash = s => [...String(s)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0);
const round5 = n => Math.ceil(n / 5) * 5;

export const STYLES = {
  intro: {he: 'אימון היכרות', how: 'סטים רגילים עם מנוחה מלאה. מתעדים כמה היה קל או קשה, ומכאן האימונים נבנים לפיך.'},
  pairs: {he: 'סופר־סטים', how: 'שני תרגילים שלא מפריעים זה לזה, אחד אחרי השני. שריר אחד עובד בזמן שהשני נח.'},
  pyramid: {he: 'פירמידה', how: 'כל סט עולה מדרגה, והסט המלא מגיע כשהגוף כבר מוכן.'},
  emom: {he: 'כוח לפי הדקה', how: 'בתחילת כל דקה סט קצר, ומה שנשאר מהדקה הוא המנוחה. שלוש תחנות שמתחלפות.'},
  rounds: {he: 'סבבים', how: 'עוברים בין התחנות לפי הסדר, ונחים מנוחה ארוכה בסוף כל סבב.'},
  tempo: {he: 'קצב איטי', how: 'ירידה של ארבע שניות ועצירה למטה. פחות חזרות, הרבה יותר שליטה.'},
  density: {he: 'בלוק צפוף', how: 'יותר סטים קצרים עם מנוחה קצרה. כל סט נשאר רחוק מהקצה.'},
  focused: {he: 'קצר וממוקד', how: 'מעט תרגילים וסטים מדויקים, כי חלק מהשרירים עדיין מתאוששים.'},
  flow: {he: 'יום תנועה', how: 'רצף תנועה קל שפותח מפרקים ומשחרר, בלי עומס. השעון מעביר בין התרגילים.'},
  heavy: {he: 'כוח כבד', how: 'הגרסאות הקשות שלך בזוגות, עם מנוחות ארוכות ומעט חזרות.'},
  volume: {he: 'נפח ושליטה', how: 'דרגה אחת קלה יותר ויותר חזרות, כדי לצבור עבודה נקייה.'},
  angles: {he: 'זוויות חדשות', how: 'אותם שרירים בסדר אחר: מתחילים מעל הראש ומהרגליים.'}
};
export const VETERAN_DAYS = ['heavy', 'volume', 'angles'];
// Editorial preference per goal, not a physiological claim. Missing styles are not used for that goal.
const PREFERENCE = {
  strength: {pairs: 3, pyramid: 3, emom: 3, tempo: 2},
  endurance: {rounds: 3, density: 3, emom: 2, pairs: 2},
  core: {rounds: 3, tempo: 3, pairs: 2, emom: 2},
  skills: {tempo: 3, pairs: 3, pyramid: 2, emom: 2}
};
const REASON = {
  strength: {pairs: 'נחים מספיק בין סטים של אותו תרגיל ומספיקים יותר כוח באותו זמן', pyramid: 'הסט הכבד מגיע אחרי הכנה טובה',
    emom: 'סטים קצרים ונקיים, בלי להגיע לעייפות', tempo: 'שליטה בירידה בונה בסיס לגרסה הקשה הבאה'},
  endurance: {rounds: 'הדופק נשאר גבוה לאורך כל הסבב', density: 'יותר עבודה באותו זמן', emom: 'השעון מלמד לשמור על קצב אחיד',
    pairs: 'פחות זמן עמידה ויותר תנועה'},
  core: {rounds: 'הליבה עובדת גם במעברים בין התחנות', tempo: 'בירידה איטית הליבה מחזיקה את הגוף',
    pairs: 'הליבה עובדת בזמן ששאר הגוף נח', emom: 'סטים קצרים שומרים על גוף יציב'},
  skills: {tempo: 'שליטה איטית היא מה שסקילים דורשים', pairs: 'נשאר יותר כוח וזמן לתרגול הסקיל', pyramid: 'עולים בהדרגה ונשארים מדויקים',
    emom: 'הרבה חזרות נקיות בלי עייפות'}
};
const goalName = {strength: 'כוח', endurance: 'סיבולת', core: 'ליבה חזקה', skills: 'סקילים'};

const styleOf = log => log.plan?.style?.id;
const dated = (logs, now) => logs.filter(l => Date.parse(l.completed_at) <= +now && !l.plan?.capability).slice()
  .sort((a, b) => Date.parse(a.completed_at) - Date.parse(b.completed_at));
/** A manual pick belongs to one upcoming session only; it expires once another session is logged. */
export const styleToken = (id, logs = []) => `${id}@${logs.length}`;
export function pickedStyle(token, logs = []) {
  const [id, at] = String(token || '').split('@');
  return STYLES[id] && at === String(logs.length) ? id : null;
}

/** Ranked by goal, then by what was done lately and how it felt. Deterministic until the next log. */
export function rankStyles(profile, logs) {
  const preference = PREFERENCE[profile.goal] || PREFERENCE.strength, recent = logs.slice(-3).reverse();
  return Object.entries(preference).map(([id, base]) => {
    let score = base;
    recent.forEach((log, i) => {if (styleOf(log) === id) score -= [6, 2, 1][i];});
    const last = logs.findLast(l => styleOf(l) === id);
    if (last?.effort === 'hard' || last?.completed === false) score -= 1;
    return {id, score, tie: hash(`${profile.id}:${logs.length}:${id}`)};
  }).sort((a, b) => b.score - a.score || a.tie - b.tie).map(x => x.id);
}

const eligible = b => b.phase === 'work' && b.target > 0 && !b.assessment && !b.familiarization && !b.reviewedExecution && !b.advancedOnly &&
  !b.novelEccentric && !b.demandingStraightArm && !(b.added_load > 0) && ['compound', 'accessory'].includes(b.executionRole);
const groupsOf = blocks => [...new Set(blocks.filter(eligible).map(b => b.id))].map(id => blocks.filter(b => eligible(b) && b.id === id));
const rest = (id, he, seconds, cue, extra = {}) => ({id, he, en: 'Rest', phase: 'rest', section: 'strength', seconds, target: null, cue, ...extra});
const recoveryOf = b => Math.min(180, Math.max(b.group === 'core' ? 90 : 150, b.requiredRecoverySeconds || 0, b.restSeconds || 0));
const clean = b => {
  const next = {...b};
  for (const key of ['pairId', 'station', 'circuitId', 'pairLabel', 'actualRestSeconds']) delete next[key];
  return next;
};
/** Lighter on purpose: logged, but never read as evidence of a lower ability. */
const lighter = (b, target) => target < b.target ? {...b, target, seconds: workSeconds(b, target), submaximal: true, calibration: false} : b;
const isNew = (b, p) => p.experience === 'new' || b.source === 'conservative-default';

/** Swap the styled exercises for one segment, in place of the first strength work and before accessories. */
function replace(blocks, ids, segment) {
  const removed = blocks.map(b => eligible(b) && ids.has(b.id));
  const kept = blocks.filter((b, i) => !removed[i] && !(b.phase === 'rest' &&
    (removed[i - 1] || removed[i + 1] || blocks[i - 1]?.phase === 'rest' && removed[i - 2])));
  const end = kept.findIndex(b => ['cool', 'recovery'].includes(b.phase) || b.phase === 'work' && b.executionRole === 'accessory');
  const at = end < 0 ? kept.length : end;
  return [...kept.slice(0, at), rest('style-setup', 'מכינים את התחנות', 60, 'לסדר את הציוד לכל התרגילים במקטע.'), ...segment, ...kept.slice(at)];
}
function pairUp(groups) {
  const pending = groups.slice(), pairs = [];
  while (pending.length) {
    const a = pending.shift(), partners = pending.filter(g => circuitCompatible(a[0], g[0]));
    const opposite = {push: 'pull', pull: 'push', legs: 'core', core: 'legs'}[a[0].group];
    const b = partners.find(g => g[0].group === opposite) || partners[0];
    if (b) pending.splice(pending.indexOf(b), 1);
    pairs.push(b ? [a, b] : [a]);
  }
  return pairs;
}
/** Alternate each pair with a short change-over, while the same exercise keeps its full recovery. */
function layPairs(groups, note) {
  const out = [], pairs = pairUp(groups);
  pairs.forEach((pair, pi) => {
    const letter = 'אבגדה'[pi] || String(pi + 1), sets = Math.max(...pair.map(g => g.length));
    const need = Math.max(...pair.map(g => recoveryOf(g[0])));
    const gap = pair.length < 2 ? need : Math.max(45, round5((need - Math.min(...pair.map(g => Math.min(...g.map(b => b.seconds))))) / 2));
    for (let r = 0; r < sets; r++) pair.forEach((group, gi) => {
      const b = group[r];
      if (!b) return;
      const label = pair.length > 1 ? `זוג ${letter}, תרגיל ${gi + 1} מתוך 2` : '';
      out.push({...clean(b), round: r + 1, set: r + 1, restSeconds: need, requiredRecoverySeconds: need,
        ...(pair.length > 1 ? {pairId: 'style-' + pi} : {}), styleCue: [label, note?.(b)].filter(Boolean).join(' · ')});
      out.push(rest(b.id + '-rest', pair.length > 1 && !gi ? 'מעבר לתרגיל השני' : 'מנוחה והכנה', gap, 'לנשום ולהתכונן לתרגיל הבא. אפשר להאריך.'));
    });
  });
  out.pop();
  return out;
}

// Each builder returns new blocks, or null when the session does not suit the style.
const BUILD = {
  pairs({blocks, room, extra, profile}) {
    const groups = groupsOf(blocks).map(g => g.slice());
    if (!pairUp(groups).some(p => p.length > 1 && p.some(g => g[0].executionRole === 'compound'))) return null;
    if (extra) for (const g of groups) if (g[0].executionRole === 'compound' && !g[0].provisional && !isNew(g[0], profile) &&
      g.length < 4 && room(g[0])) g.push({...g.at(-1)});
    return replace(blocks, new Set(groups.map(g => g[0].id)), layPairs(groups));
  },
  pyramid({blocks, room, extra}) {
    let climbed = 0;
    const groups = groupsOf(blocks).map(group => {
      const g = group.slice(), b = g[0], step = b.perSide ? 2 : 1;
      if (b.executionRole !== 'compound' || b.unit !== 'reps' || b.target < 5 * step || climbed === 2) return g;
      if (extra && g.length === 2 && !b.provisional && room(b)) g.push({...b});
      if (g.length < 3) return g;
      climbed++;
      const top = g.length - 1;
      return g.map((x, i) => ({...lighter(x, Math.max(step, Math.round(x.target * (1 - .2 * Math.min(2, top - i)) / step) * step)),
        ladder: `מדרגה ${i + 1} מתוך ${g.length}`}));
    });
    return climbed ? replace(blocks, new Set(groups.map(g => g[0].id)), layPairs(groups, b => b.ladder)) : null;
  },
  tempo({blocks}) {
    let slowed = 0;
    const groups = groupsOf(blocks).map(g => {
      const b = g[0], step = b.perSide ? 2 : 1, target = Math.floor(b.target * .6 / step) * step;
      if (b.executionRole !== 'compound' || b.unit !== 'reps' || target < 3 * step || slowed === 2) return g;
      slowed++;
      const tempo = {eccentric: 4, concentric: 1, pause: 1};
      return g.map(x => ({...x, tempo, target, seconds: workSeconds({...x, tempo}, target), submaximal: true, calibration: false, slow: true,
        cue: 'לרדת בארבע שניות, לעצור שנייה ולעלות בשליטה. ' + (x.cue || '')}));
    });
    return slowed ? replace(blocks, new Set(groups.map(g => g[0].id)), layPairs(groups, b => b.slow ? 'ירידה 4 שניות, עצירה שנייה' : '')) : null;
  },
  density({blocks, room, extra, profile}) {
    const pair = pairUp(groupsOf(blocks).filter(g => g[0].executionRole === 'compound')).find(p => p.length > 1 &&
      p.every(g => g[0].unit === 'reps' && g[0].target >= 4 * (g[0].perSide ? 2 : 1) && !g[0].provisional && !isNew(g[0], profile)));
    if (!pair) return null;
    const segment = [], sets = Math.min(5, Math.max(...pair.map(g => g.length)) + (extra ? 2 : 1));
    for (const g of pair) for (let i = g.length; i < sets; i++) if (!room(g[0])) return null;
    for (let r = 0; r < sets; r++) pair.forEach((g, gi) => {
      const b = clean(g[0]), step = b.perSide ? 2 : 1;
      segment.push({...lighter(b, Math.max(step, Math.floor(b.target * .75 / step) * step)), round: r + 1, set: r + 1, pairId: 'style-0',
        restSeconds: 90, requiredRecoverySeconds: 90, styleCue: `סבב ${r + 1} מתוך ${sets}, תרגיל ${gi + 1} מתוך 2`});
      segment.push(rest(b.id + '-rest', 'מנוחה קצרה', 40, 'לנשום ולעבור לתרגיל השני. אם השליטה יורדת, להאריך.'));
    });
    segment.pop();
    return replace(blocks, new Set(pair.map(g => g[0].id)), segment);
  },
  emom({blocks, room, extra, profile}) {
    const groups = groupsOf(blocks).filter(g => g[0].unit === 'reps')
      .map(g => ({g, b: g[0], dose: emomPrescription(clean(g[0]))})).filter(x => x.dose);
    let best = null;
    for (const a of groups) for (const b of groups) for (const c of groups) {
      if (!circuitCompatible(a.b, b.b) || !circuitCompatible(b.b, c.b) || !circuitCompatible(c.b, a.b)) continue;
      const set = [a, b, c], score = set.filter(x => x.b.executionRole === 'compound').length * 2 +
        set.filter(x => ['push', 'pull'].includes(x.b.group)).length;
      if (score > (best?.score || 2)) best = {set, score};
    }
    if (!best) return null;
    const cautious = best.set.some(x => isNew(x.b, profile));
    const rounds = Math.min(5, Math.max(2, Math.min(...best.set.map(x => x.g.length))) + (extra && !cautious ? 1 : 0));
    for (const x of best.set) for (let i = x.g.length; i < rounds; i++) if (!room(x.b)) return null;
    const segment = [], minutes = rounds * 3;
    for (let r = 0; r < rounds; r++) best.set.forEach((x, i) => {
      const minute = r * 3 + i + 1, light = x.dose.target < x.b.target;
      segment.push({...x.dose, round: r + 1, set: r + 1, requiredRecoverySeconds: x.dose.restSeconds, submaximal: light || !!x.b.submaximal,
        calibration: !light && !!x.b.provisional && r === rounds - 1, styleCue: `דקה ${minute} מתוך ${minutes}`});
      if (minute < minutes) segment.push(rest(x.dose.id + '-rest', 'מה שנשאר מהדקה', x.dose.restSeconds,
        'הדקה הבאה מתחילה לבד. צריך יותר זמן? אפשר להוסיף מנוחה.', {guided: true}));
    });
    return replace(blocks, new Set(best.set.map(x => x.b.id)), segment);
  },
  rounds({blocks, profile}) {
    const circuit = buildRounds(blocks.map(b => active(b) ? clean(b) : b), profile);
    return circuit.structure === 'rounds' ? circuit : null;
  }
};

const FINISHERS = {
  tabata: {he: 'טבטה', rounds: 8, work: 20, rest: 10},
  intervals: {he: 'אינטרוולים', rounds: 6, work: 30, rest: 30},
  easy: {he: 'אינטרוולים קלים', rounds: 4, work: 30, rest: 30}
};
const MOVES = {easy: ['step-jack', 'march', 'low-butt-kick'], strong: ['jumping-jack', 'high-knees', 'mountain-climber', 'butt-kick', 'half-burpee']};
/** A short conditioning finish on simple moves. It runs on the clock and is never credited as strength work. */
export function finisherBlocks(profile, logs) {
  const count = logs.length, gentle = profile.experience === 'new';
  if (count < (gentle ? 3 : 1)) return null;
  if (profile.goal === 'core' ? count % 3 === 0 : profile.goal !== 'endurance' && count % 2 === 0) return null;
  const format = gentle ? 'easy' : count % 4 < 2 ? 'tabata' : 'intervals', f = FINISHERS[format];
  const pool = (gentle ? MOVES.easy : MOVES.strong).map(by).filter(e => e && !e.advancedOnly && hasEquipment(e, profile.equipment));
  if (pool.length < 2) return null;
  const at = hash(`${profile.id}:${count}`) % pool.length, moves = [pool[at], pool[(at + 1) % pool.length]];
  const blocks = [rest('finisher-setup', 'מתכוננים לסיום', 45, `${f.he}: ${f.work} שניות תנועה, ${f.rest} שניות מנוחה. השעון רץ לבד.`,
    {section: 'conditioning', guided: true})];
  for (let i = 0; i < f.rounds; i++) {
    const e = moves[i % 2], next = moves[(i + 1) % 2], shared = {phase: 'recovery', section: 'conditioning', target: null, guided: true, round: i + 1};
    blocks.push({...shared, id: e.id, he: e.he, en: e.en, seconds: f.work, finisher: {kind: 'work', index: i + 1, total: f.rounds, format},
      cue: e.cue || 'קצב מהיר שאפשר לשלוט בו.'});
    if (i < f.rounds - 1) blocks.push({...shared, id: next.id, he: `מנוחה, ואז ${next.he}`, en: `Rest, then ${next.en}`, seconds: f.rest,
      finisher: {kind: 'rest', index: i + 1, total: f.rounds, format}, cue: `התרגיל הבא: ${next.he}.`});
  }
  return {blocks, summary: {format, he: f.he, rounds: f.rounds, work: f.work, rest: f.rest, moves: moves.map(e => e.he),
    seconds: blocks.reduce((n, b) => n + b.seconds, 0)}};
}
const FLOW = ['cat-cow', 'thoracic-rotation', 'ankle-rock', 'wall-slide', 'march'];
/** Easy movement for a day that recovery rules left almost empty. Unlogged, unloaded and optional. */
function flowBlocks(profile, seconds) {
  const moves = FLOW.map(by).filter(e => e && hasEquipment(e, profile.equipment)), rounds = Math.min(3, Math.floor(seconds / (moves.length * 50)));
  return Array.from({length: Math.max(0, rounds)}, (_, r) => moves.map((e, i) => ({id: e.id, he: e.he, en: e.en, phase: 'recovery',
    section: 'conditioning', seconds: 50, target: null, guided: r + i > 0, round: r + 1, cue: `${e.cue || ''} לנוע לאט ובטווח נוח.`,
    finisher: {kind: 'work', index: r * moves.length + i + 1, total: rounds * moves.length, format: 'flow'}}))).flat();
}

/** Re-run every gate the original plan passed. Returns null instead of a weakened plan. */
function finalize(plan, blocks, {profile, logs, now, limit, patch = {}, checked = new Map()}) {
  const emom = b => b.emomMinute, next = applyExtras({...plan, blocks}, plan.sessionExtras);
  if (next.blocked || mainSeconds(next.blocks) > limit) return null;
  // The clock is the point of an EMOM: reject the arrangement when recovery rules had to stretch a minute.
  if (next.blocks.some((b, i, all) => emom(b) && all[i + 1]?.guided && b.seconds + all[i + 1].seconds !== 60)) return null;
  const budget = volumeBudget(profile, logs, now), planned = {};
  // Identical doses repeat across sets and candidate styles; each distinct one is checked once.
  const authorized = b => {
    const key = JSON.stringify([b.id, b.unit, b.target, b.attemptTarget, b.assessment, b.restSeconds, b.rir, b.technicalReserve, b.tempo, b.setup,
      b.assistance, b.range_of_motion, b.execution_standard, b.added_load, b.side_allocation, b.reviewedExecution, b.reportedCapacity]);
    if (!checked.has(key)) checked.set(key, doseAuthorized({...profile, logs}, b, now));
    return checked.get(key);
  };
  for (const b of next.blocks.filter(active)) {
    if (!authorized(b) || !budget.room(b)) return null;
    budget.count(b);
    planned[volumeFamily(b)] = (planned[volumeFamily(b)] || 0) + 1;
  }
  const done = {...next, ...patch, sets: next.blocks.filter(active).length, volume: {...plan.volume, planned}};
  return {...done, sessionHeader: sessionHeader(done)};
}

function whyText(plan, profile, logs, id) {
  const lines = [], reason = REASON[profile.goal]?.[id], previous = STYLES[styleOf(logs.at(-1) || {})];
  if (reason) lines.push(`המטרה שלך היא ${goalName[profile.goal]}: ${reason}.`);
  if (previous && styleOf(logs.at(-1)) !== id) lines.push(`בפעם הקודמת עבדנו ב${previous.he}, אז היום משנים.`);
  const main = plan.blocks.filter(b => active(b) && b.target > 0 && !b.submaximal && b.executionRole === 'compound');
  // One concrete number from the trainee's own log: progress first, otherwise the level being held.
  let held = '';
  for (const b of main) {
    const mine = s => s.performed_exercise_id === b.id && s.unit === b.unit && s.actual > 0 && !s.submaximal;
    const last = logs.findLast(l => l.sets?.some(mine));
    if (!last) continue;
    const best = Math.max(...last.sets.filter(mine).map(s => s.actual));
    const unit = `${b.unit === 'seconds' ? 'שניות' : 'חזרות'}${b.perSide ? ' בשני הצדדים יחד' : ''}`;
    if (b.target > best && best > 1) {
      lines.push(`${b.he}: עולים מ־${best} ל־${b.target} ${unit}.`);
      return lines.join(' ');
    }
    if (b.target === best && best > 1) held ||= `${b.he}: נשארים על ${best} ${unit}, כמו באימון האחרון.`;
  }
  if (held) lines.push(held);
  if (plan.ceilingHe) lines.push(plan.ceilingHe);
  return lines.join(' ');
}

/** Dress a finished strength plan in one style, add a finish when there is time, and explain the choice. */
export function styleSession(plan, profile, {logs = profile.logs || [], now = new Date(), readiness = 'normal', structure, styleChoice} = {}) {
  now = new Date(now);
  if (plan.blocked || !plan.blocks?.length || plan.templateId) return plan;
  if (plan.planner && !plan.veteran && (plan.recovery || plan.focus === 'skill' || plan.remainingDoses?.length || plan.sessionVolumeReduction ||
    returnDecision(profile, logs, now).returnAfterBreak) &&
    mainSeconds(plan.blocks) < Math.max(600, (plan.requested_minutes ?? plan.minutes) * 36)) {
    const room = Math.min(900, (plan.requested_minutes ?? plan.minutes) * 60 - mainSeconds(plan.blocks)), flow = flowBlocks(profile, room);
    const cool = plan.blocks.findIndex(b => b.phase === 'cool'), blocks = plan.blocks.slice();
    blocks.splice(cool < 0 ? blocks.length : cool, 0, ...flow);
    const result = flow.length && finalize(plan, blocks, {profile, logs: dated(logs, now), now, limit: (plan.requested_minutes ?? plan.minutes) * 60});
    return result ? {...result, style: {id: 'flow', he: STYLES.flow.he, how: STYLES.flow.how, alternatives: [],
      whyHe: returnDecision(profile, logs, now).returnAfterBreak ? 'חוזרים אחרי הפסקה: מעט סטים, והשאר תנועה קלה שמחזירה את הגוף לקצב.' :
        plan.remainingDoses?.length ? 'משלימים את מה שנשאר מהאימון הקודם, ומוסיפים תנועה קלה.' :
        'הגוף עוד מתאושש מהאימונים האחרונים, והתנועה הקלה מכינה אותך לאימון הבא.'}} : plan;
  }
  if (plan.recovery || plan.easyPractice || plan.deload || plan.sessionVolumeReduction || plan.origin === 'coach' ||
    plan.focus === 'skill' || plan.remainingDoses?.length || readiness !== 'normal' || lighterActive(profile, now) ||
    returnDecision(profile, logs, now).returnAfterBreak || plan.difficulty?.applied < 0) return plan;
  logs = dated(logs, now);
  const requested = (plan.requested_minutes ?? plan.minutes) * 60;
  // Veteran sessions promise that warm-up and cool-down fit inside the chosen minutes as well.
  const limit = plan.veteran ? requested - (plan.extra_seconds || 0) : requested, context = {profile, logs, now, limit, checked: new Map()};
  const label = (result, id, alternatives) => ({...result, style: {id, he: STYLES[id].he, how: STYLES[id].how,
    whyHe: whyText(result, profile, logs, id), alternatives, ...(result.finisher ? {finisher: result.finisher} : {})}});
  const withFinish = result => {
    const finish = finisherBlocks(profile, logs);
    if (!finish) return result;
    const blocks = result.blocks.slice(), cool = blocks.findIndex(b => b.phase === 'cool');
    blocks.splice(cool < 0 ? blocks.length : cool, 0, ...finish.blocks);
    const phases = result.phases?.some(p => p.id === 'conditioning') ? result.phases :
      result.phases && [...result.phases.slice(0, -1), {id: 'conditioning', labelHe: 'גמר', seconds: 0, minutes: 0}, result.phases.at(-1)];
    return finalize({...result, ...(phases ? {phases} : {})}, blocks, {...context, patch: {finisher: finish.summary}}) || result;
  };
  if (plan.veteran) return label(withFinish(plan), plan.veteranDay || 'heavy', VETERAN_DAYS);
  if (!logs.some(l => l.sets?.some(s => s.actual > 0))) return label(plan, 'intro', []);
  const base = volumeBudget(profile, logs, now);
  plan.blocks.filter(active).forEach(base.count);
  const build = id => {
    for (const extra of [true, false]) {
      const budget = {left: {}, room: b => base.room(b) - (budget.left[volumeFamily(b)] || 0),
        count: b => {const k = volumeFamily(b); budget.left[k] = (budget.left[k] || 0) + 1;}};
      const room = b => budget.room(b) > 0 && (budget.count(b), true);
      const made = BUILD[id]({blocks: plan.blocks, room, extra, profile});
      if (!made) continue;
      const patch = made.blocks ? {structure: 'rounds', circuits: made.circuits} : {structure: 'sets', circuits: []};
      const result = finalize(plan, made.blocks || made, {...context, patch});
      if (result) return result;
    }
    return null;
  };
  if (structure === 'rounds' && plan.structure === 'rounds') return label(withFinish(plan), 'rounds', []);
  const ranked = rankStyles(profile, logs).filter(id => structure !== 'sets' || id !== 'rounds');
  const built = new Map(ranked.map(id => [id, build(id)]).filter(([, result]) => result));
  if (!built.size) return label(withFinish(plan), 'focused', []);
  const picked = pickedStyle(styleChoice, logs), id = built.has(picked) ? picked : built.keys().next().value;
  return label(withFinish(built.get(id)), id, [...built.keys()]);
}

/** Targets as performed: "3, 4, 5" for a pyramid, one number when every set is the same. */
export function setTargetsText(blocks, doseText) {
  const values = blocks.map(b => b.target / (b.perSide ? 2 : 1));
  if (blocks.length < 2 || blocks.some(b => !(b.target > 0)) || new Set(values).size < 2) return `${blocks.length} × ${doseText(blocks[0])}`;
  return `${values.join(', ')} ${blocks[0].unit === 'seconds' ? 'שניות' : 'חזרות'}${blocks[0].perSide ? ' לכל צד' : ''}`;
}
export function styleCardHTML(plan, {choose = false} = {}) {
  const s = plan.style;
  if (!s) return '';
  const f = s.finisher, options = choose ? (s.alternatives || []).filter(id => STYLES[id]) : [];
  return `<section class="session-style" aria-label="סגנון האימון"><h3>${esc(s.he)}</h3><p>${esc(s.how)}</p>` +
    (s.whyHe ? `<p class="session-style-why">${esc(s.whyHe)}</p>` : '') +
    (f ? `<p class="session-style-finish"><b>בסיום: ${esc(f.he)}.</b> ${f.rounds} מקטעים של ${f.work} שניות, ${esc(f.moves.join(' ו'))}.</p>` : '') +
    (options.length > 1 ? `<div class="session-style-options" role="group" aria-label="להחליף סגנון לאימון הזה">${options.map(id =>
      `<button type="button" class="secondary" data-session-style="${id}" ` +
      `aria-pressed="${id === s.id}">${esc(STYLES[id].he)}</button>`).join('')}</div>` : '') +
    '</section>';
}

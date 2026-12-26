// High-level session builder for self-declared experienced athletes (product decision 2026-12).
// Spec: per-slot tiers from reported maxes, variation ladders of catalogue ids, ~2 RIR dosing,
// antagonist supersets, a straight-arm skill block first, and a difficulty control -2..+2.
// Safety still applies: pain gate, tired readiness, fatigue and return after a break lower difficulty.
import { exercises } from './data/exercises.js?v=40';
import { skills } from './data/skills.js?v=40';
import { skillState } from './skill-progress.js?v=40';
import { hasEquipment, recoveryState, isBlocked, workSeconds } from './training-evidence.js?v=40';
import { volumeBudget, fatigueDecision } from './training-volume.js?v=40';
import { returnDecision } from './training-safety.js?v=40';
import { plan as safetyPlan } from './engine.js?v=40';
import { finishExecution } from './session-execution.js?v=40';
import { VETERAN_DAYS, finisherBlocks, pickedStyle } from './session-styles.js?v=40';
import { applySelfDeclaration, selfConditions, clampDifficulty, difficultyLabel } from './self-declaration.js?v=40';

export const VETERAN_PLANNER = 'veteran-1';
const byId = id => exercises.find(e => e.id === id);
const DAY = 864e5;

// Ladders (easiest → hardest) and the start rung (0-based) for tiers T1..T5; -1 = slot not used.
export const LADDERS = {
  hpush: {he: 'דחיקה אופקית', metric: 'push', ref: 'push', starts: [0, 1, 3, 5, 7], ids: ['incline-push', 'push', 'decline-push',
    'ring-push', 'deficit-push', 'archer-push', 'pseudo-planche-push', 'deep-lean-pseudo-planche-push', 'assisted-one-arm-push', 'one-arm-push']},
  dips: {he: 'מקבילים', metric: 'push', starts: [-1, 0, 1, 2, 3], ids: ['band-assisted-dip', 'dip', 'straight-bar-dip', 'ring-neutral-dip']},
  overhead: {he: 'דחיקה מעל הראש', metric: 'push', starts: [0, 1, 2, 3, 4], ids: ['short-pike-push', 'pike-push', 'elevated-pike-push',
    'wall-hspu-negative', 'partial-wall-hspu', 'wall-hspu']},
  vpull: {he: 'משיכה אנכית', metric: 'pull', ref: 'pull', starts: [0, 2, 3, 5, 7], ids: ['feet-assisted-pull', 'band-assisted-pull',
    'pull-negative', 'pull', 'explosive-pull', 'lsit-pull', 'arch-pull', 'archer-pull', 'high-explosive-pull', 'one-arm-band-pull',
    'one-arm-pull-negative', 'one-arm-pull']},
  hpull: {he: 'משיכה אופקית', metric: 'pull', starts: [0, 1, 3, 4, 6], ids: ['row', 'row-horizontal', 'ring-row', 'row-feet-elevated',
    'horizontal-ring-row', 'elevated-wide-row', 'one-arm-row']},
  knee: {he: 'רגליים – ברך', metric: 'legs', ref: 'squat', starts: [0, 1, 2, 4, 6], ids: ['squat', 'split', 'rear-foot-elevated-split',
    'single-squat', 'pistol-box', 'ring-assisted-pistol', 'pistol', 'shrimp-squat', 'elevated-pistol', 'elevated-shrimp']},
  hip: {he: 'רגליים – ירך', metric: 'legs', starts: [0, 1, 2, 4, 6], ids: ['hinge', 'single-bridge', 'single-hinge',
    'long-lever-bridge-march', 'far-heel-dig-hold', 'band-nordic-negative', 'nordic-negative']},
  antiext: {he: 'ליבה – אנטי־אקסטנציה', metric: 'core', ref: 'plank', starts: [0, 1, 3, 5, 6], ids: ['plank', 'hollow', 'long-lever-plank',
    'long-hollow', 'long-lever-deadbug', 'tuck-dragon-negative', 'dragon-negative']},
  compression: {he: 'ליבה – כיווץ', metric: 'core', starts: [0, 0, 1, 3, 5], ids: ['hanging-knee', 'tuck-lsit', 'hanging-leg-raise',
    'one-leg-lsit', 'toes-to-bar', 'long-lever-compression-lift', 'lsit']},
  lateral: {he: 'ליבה – צד', metric: 'core', starts: [0, 1, 2, 3, 4], ids: ['side-plank-knee', 'side-plank', 'star-side-plank',
    'assisted-copenhagen', 'copenhagen-plank', 'long-copenhagen']},
  calf: {he: 'שוקיים', metric: 'legs', starts: [0, 0, 1, 1, 1], ids: ['calf', 'single-calf']}
};
const COMPOUND = new Set(['hpush', 'dips', 'overhead', 'vpull', 'hpull', 'knee']);

export const SKILL_LADDERS = {
  'front-lever': {ids: ['lever-supported', 'lever-assisted-tuck', 'tuck-front-lever', 'advanced-tuck-front-lever', 'straddle-front-lever',
    'front-lever'], dynamic: ['band-front-lever-negative', 'front-lever-negative'], dynamicFrom: 3, metric: 'pull', entry: [10, 2], family: 'pull'},
  'back-lever': {ids: ['extension-supported', 'german-hang', 'assisted-tuck-back-lever', 'tuck-back-lever', 'straddle-back-lever',
    'band-full-back-lever', 'back-lever'], dynamic: ['band-skin-the-cat', 'skin-the-cat'], dynamicFrom: 2, metric: 'pull', entry: [10, 3], family: 'pull'},
  planche: {ids: ['planche-lean', 'tuck-assisted-planche', 'frog-stand', 'band-tuck-planche', 'tuck-planche', 'straddle-planche', 'full-planche'],
    dynamic: ['pseudo-planche-push'], dynamicFrom: 2, metric: 'push', entry: [25, 2], family: 'push'},
  handstand: {ids: ['wall-handstand', 'chest-wall-handstand', 'handstand-shift', 'handstand-free', 'handstand-free-hold'],
    dynamic: ['wall-hspu-negative', 'partial-wall-hspu'], dynamicFrom: 1, metric: 'push', entry: [20, 1], family: 'push', balance: true}
};

const CUTS = {push: [10, 20, 35, 50], pull: [1, 5, 12, 20], legs: [20, 35, 60, 90], core: [30, 60, 120, 180]};
export function athleteTiers(p) {
  const bonus = ['advanced', 'intermediate'].includes(p.experience) ? 1 : p.experience === 'new' ? -1 : 0;
  return Object.fromEntries(Object.entries(CUTS).map(([k, cuts]) => {
    const v = Number(p[k]) || 0;
    return [k, Math.max(1, Math.min(5, 1 + cuts.filter(c => v >= c).length + bonus))];
  }));
}

/** Effective difficulty after safety: tired/fatigue −1, return after 14/28 days −1/−2. Floor −2, never raised. */
export function effectiveDifficulty(p, logs, now, readiness, requested) {
  const notes = [];
  let level = clampDifficulty(requested);
  const cap = (value, note) => {if (value < level) {level = value; notes.push(note);}};
  if (readiness === 'tired') cap(Math.min(0, clampDifficulty(requested)) - 1, 'דיווחת על עייפות, ולכן הרמה הורדה בדרגה.');
  if (fatigueDecision(logs, now)) cap(Math.min(0, clampDifficulty(requested)) - 1, 'שני האימונים האחרונים היו קשים או מתחת ליעד; הרמה הורדה.');
  const back = returnDecision(p, logs, now);
  if (back.returnAfterBreak) {
    const away = back.last ? (+now - back.last) / DAY : 0;
    cap(away >= 28 ? -2 : -1, away >= 28 ? 'חזרה אחרי יותר מארבעה שבועות: מתחילים שתי דרגות מתחת.' : 'חזרה אחרי הפסקה: מתחילים דרגה מתחת.');
  }
  return {level: Math.max(-2, level), notes};
}

// Estimated max on a rung: reported max × 0.7 per rung above the reported exercise (0.6 for holds).
function estimateMax(p, ladder, index, e) {
  const refIndex = ladder.ref ? ladder.ids.indexOf(ladder.ref) : -1, report = Number(p[ladder.metric]) || 0;
  const refUnit = byId(ladder.ref)?.unit || 'reps';
  if (refIndex >= 0 && report > 0 && refUnit === (e.unit || 'reps')) return report * Math.pow(e.unit === 'seconds' ? 0.6 : 0.7, index - refIndex);
  return null;
}

function doseFor(p, ladder, index, e, start, volumeDay = false) {
  const est = estimateMax(p, ladder, index, e), above = index - Math.max(0, start);
  if (e.unit === 'seconds') {
    const raw = est != null ? est * 0.65 : 30 - 5 * above;
    const target = Math.round(Math.max(10, Math.min(45, raw)) / (e.perSide ? 2 : 1)) * (e.perSide ? 2 : 1);
    return {target, tooHard: est != null && est < 15};
  }
  // A volume day may go to 12 on non-advanced variations; advanced ones keep the declared ceiling of 8.
  const top = volumeDay && !e.advancedOnly && !e.novelEccentric ? 12 : 8;
  let perSide = est != null ? Math.min(top, Math.round(est * 0.75), Math.floor(est) - 1) : Math.max(3, Math.min(10, 6 - above + (volumeDay ? 2 : 0)));
  if (e.novelEccentric) perSide = Math.min(5, perSide);
  return {target: Math.max(3, perSide) * (e.perSide ? 2 : 1), tooHard: est != null && perSide < 3};
}

/** What the log says about one veteran dose: the level already earned, and a raise to offer. The athlete decides. */
export function veteranProgress(logs, e, base, {volumeDay = false, cap}) {
  const step = e.unit === 'seconds' ? 5 : e.perSide ? 2 : 1;
  const rows = logs.filter(l => l.plan?.veteran && (l.plan.veteranDay === 'volume') === volumeDay && !(l.plan.difficulty?.applied < 0))
    .map(l => ({l, sets: (l.sets || []).filter(s => s.performed_exercise_id === e.id && s.phase === 'work' && !s.submaximal)}))
    .filter(r => r.sets.length);
  const met = r => !r.l.pain && r.l.effort !== 'hard' && r.sets.every(s => s.quality === 'good' && !s.pain && s.actual >= s.target);
  const last = rows.at(-1);
  let target = base;
  if (last) {
    const done = Math.max(...last.sets.map(s => s.target));
    target = Math.min(cap, Math.max(base, met(last) ? done : done - step));
  }
  const spare = s => (e.unit === 'seconds' ? s.technical_reserve_seconds : s.rir) >= 3;
  const recent = rows.slice(-3), ready = recent.length === 3 && recent.every(r => met(r) && r.sets.every(s => s.target === target && spare(s)));
  return {target, atCeiling: ready && target + step > cap,
    proposal: ready && target + step <= cap ? {key: 'veteran', from: target, target: target + step} : null};
}

function pickRung(p, key, tier, shift, available, declared, volumeDay) {
  const ladder = LADDERS[key];
  const start = ladder.starts[tier - 1];
  if (start < 0) return null;
  const declaredIndex = ladder.ids.indexOf(declared?.[key]);
  const base = Math.max(start, declaredIndex);
  let index = Math.max(0, Math.min(ladder.ids.length - 1, base + shift));
  // Fall back down the ladder when equipment, recovery or the estimate rules a rung out.
  for (let i = index; i >= 0; i--) {
    const e = byId(ladder.ids[i]);
    if (!e || !available(e)) continue;
    const dose = doseFor(p, ladder, i, e, start, volumeDay);
    if (dose.tooHard && i > 0) continue;
    return {e, index: i, dose, ladder, key, start, moved: i - base};
  }
  return null;
}

function skillPlan(p, trackId, shift, available) {
  const ladder = SKILL_LADDERS[trackId];
  if (!ladder) return null;
  const stageId = skills.find(s => s.id === trackId)?.stages?.[skillState(p, trackId).stage]?.exerciseId;
  let index = ladder.ids.indexOf(stageId);
  if (index < 0) index = (Number(p[ladder.metric]) || 0) >= ladder.entry[0] ? ladder.entry[1] : 0;
  index = Math.max(0, Math.min(ladder.ids.length - 1, index + shift));
  for (let i = index; i >= 0; i--) {
    const e = byId(ladder.ids[i]);
    if (e && available(e)) {
      const dynamicId = i >= ladder.dynamicFrom ? [...ladder.dynamic].reverse().find(id => available(byId(id))) : null;
      return {e, index, trackId, ladder, dynamic: dynamicId ? byId(dynamicId) : null};
    }
  }
  return null;
}

const SLOT_PLANS = {
  full: [['vpull', 'dips'], ['hpush', 'hpull'], ['knee', 'antiext'], ['hip', 'lateral']],
  fullShort: [['vpull', 'hpush'], ['knee', 'antiext'], ['dips', 'hpull']],
  upper: [['vpull', 'dips'], ['hpush', 'hpull'], ['overhead', 'compression'], ['hpull', 'antiext']],
  push: [['dips', 'compression'], ['hpush', 'antiext'], ['overhead', 'lateral']],
  pull: [['vpull', 'compression'], ['hpull', 'antiext'], ['knee', 'lateral']],
  lower: [['knee', 'antiext'], ['hip', 'lateral'], ['calf', 'compression']],
  core: [['antiext', 'compression'], ['lateral', 'knee']]
};
// Three rotating days: heavy (the base plan), volume (one rung down, more reps) and new angles (another order).
const DAY_PLANS = {
  volume: {full: [['hpush', 'vpull'], ['hpull', 'dips'], ['hip', 'compression'], ['knee', 'lateral']],
    upper: [['hpush', 'hpull'], ['vpull', 'overhead'], ['dips', 'antiext']]},
  angles: {full: [['overhead', 'hpull'], ['knee', 'compression'], ['vpull', 'hpush'], ['hip', 'antiext']],
    upper: [['overhead', 'vpull'], ['hpull', 'dips'], ['hpush', 'compression']]}
};
const focusKey = f => ['upper', 'push', 'pull', 'lower', 'core'].includes(f) ? f : 'full';

export function buildVeteranSession({profile, logs = profile?.logs || [], minutes = 60, focus = 'auto', equipment = profile?.equipment || [],
  skillTrack, readiness = 'normal', difficulty = 0, date = new Date(), structure, styleChoice} = {}) {
  const now = new Date(date);
  logs = logs.filter(l => Date.parse(l.completed_at) <= +now).slice().sort((a, b) => Date.parse(a.completed_at) - Date.parse(b.completed_at));
  const p = applySelfDeclaration({...profile, equipment: [...equipment], logs}, now);
  const gate = safetyPlan(p, minutes, readiness, {now, history: logs});
  if (gate.blocked) return {...gate, reasonHe: gate.reason, why: gate.reason};
  const recovery = recoveryState(logs, now);
  const available = e => !!e && hasEquipment(e, equipment) && !isBlocked(e, recovery);
  const tiers = athleteTiers(p);
  const {level, notes} = effectiveDifficulty(p, logs, now, readiness, difficulty);
  const volume = volumeBudget(p, logs, now);
  const past = logs.filter(l => l.plan?.veteran && l.sets?.some(s => s.actual > 0)), picked = pickedStyle(styleChoice, logs);
  // Easier levels keep the base plan; the rotation is for full training days.
  const day = level < 0 ? 'heavy' : VETERAN_DAYS.includes(picked) ? picked : VETERAN_DAYS[past.length % VETERAN_DAYS.length];
  const volumeDay = day === 'volume';
  const reserve = level >= 0 && minutes >= 45 && finisherBlocks(p, logs) ? finisherBlocks(p, logs).summary.seconds : 0;
  const budget = minutes * 60 - reserve;
  const warmSeconds = minutes >= 60 ? 360 : minutes >= 45 ? 300 : 180, coolSeconds = minutes >= 45 ? 180 : 120;
  const rir = {'-2': '4', '-1': '3', 0: '2', 1: '2', 2: '1–2'}[level];
  const repScale = level < 0 ? 0.75 : 1, restShift = {'-2': 30, '-1': 15, 0: 0, 1: 0, 2: -15}[level];
  const fk = focusKey(focus === 'auto' ? 'full' : focus);

  // Skill block first (straight-arm work while fresh).
  const requestedSkill = skillTrack || (fk === 'push' ? p.skillSelections?.push : fk === 'pull' ? p.skillSelections?.pull :
    p.skillSelections?.pull || p.skillSelections?.push);
  const skill = fk !== 'lower' && fk !== 'core' && requestedSkill && !skillState(p, requestedSkill).achieved ?
    skillPlan(p, requestedSkill, level >= 2 ? 1 : level <= -2 ? -1 : 0, available) : null;

  // Strength pairs.
  const declared = p.declaredRungs || {};
  const used = new Set(skill ? [skill.e.id, skill.dynamic?.id] : []);
  const pairs = (minutes > 30 && DAY_PLANS[day]?.[fk] || SLOT_PLANS[fk === 'full' && minutes <= 30 ? 'fullShort' : fk]).map(keys => keys.map(key => {
    const tier = tiers[LADDERS[key].metric];
    const shift = (COMPOUND.has(key) ? (level >= 1 ? 1 : level <= -2 ? -1 : 0) : (level <= -2 ? -1 : 0)) - (volumeDay && COMPOUND.has(key) ? 1 : 0);
    let slot = pickRung(p, key, tier, shift, e => available(e) && !used.has(e.id), declared, volumeDay);
    // Pull/push interaction with the skill: heavy grip-dominant variants are swapped out.
    if (slot && skill?.ladder.family === 'pull' && key === 'vpull' && ['lsit-pull', 'arch-pull'].includes(slot.e.id)) {
      const alt = byId('explosive-pull');
      if (available(alt)) slot = {...slot, e: alt, index: LADDERS.vpull.ids.indexOf(alt.id), dose: doseFor(p, LADDERS.vpull, 4, alt, slot.start)};
    }
    if (slot && skill?.ladder.family === 'push' && key === 'hpush' && slot.e.id === skill.dynamic?.id) {
      const alt = byId('archer-push');
      if (available(alt)) slot = {...slot, e: alt, index: 5, dose: doseFor(p, LADDERS.hpush, 5, alt, slot.start)};
    }
    if (slot) used.add(slot.e.id);
    return slot && {...slot, tier, compound: COMPOUND.has(key)};
  }).filter(Boolean)).filter(pair => pair.length);

  const ceilings = [];
  // Sets per slot; difficulty and the skill's family interaction adjust them.
  for (const pair of pairs) for (const s of pair) {
    let sets = s.compound ? (s.tier >= 4 ? 5 : 4) : 3;
    if (minutes <= 30) sets = Math.min(sets, s.compound ? 3 : 2);
    if (level >= 2 && s.compound) sets++;
    if (level < 0) sets--;
    if (skill?.ladder.family === 'pull' && s.key === 'vpull') sets--;
    if (skill?.ladder.family === 'push' && s.key === 'hpush') sets--;
    s.wanted = s.sets = Math.max(2, Math.min(5, sets));
    const step = s.e.perSide ? 2 : 1, advanced = s.e.advancedOnly || s.e.novelEccentric;
    s.target = Math.max(step, Math.round(s.dose.target * repScale / step) * step);
    if (s.e.unit !== 'seconds') s.target = Math.min(s.target, (volumeDay && !advanced ? 12 : 8) * step);
    if (level >= 0) {
      const cap = p.exerciseClearances?.[s.e.id]?.target ?? (s.e.unit === 'seconds' ? 60 : (volumeDay ? 15 : 12) * step);
      const progress = veteranProgress(logs, s.e, s.target, {volumeDay, cap: Math.max(cap, s.target)});
      const approved = p.variationApprovals?.[s.e.id];
      s.target = progress.proposal && approved?.key === 'veteran' && approved.target === progress.proposal.target ? approved.target : progress.target;
      s.proposal = progress.proposal;
      if (progress.atCeiling && s.compound) ceilings.push(s.e.he);
    }
    const baseRest = s.compound ? 150 : 75;
    s.rest = Math.max(advanced ? 180 : 45, baseRest + restShift);
    s.pairRest = s.compound ? Math.max(60, 75 + restShift) : Math.max(30, 30 + restShift);
  }
  // Reviewed-dose recovery (180 s between sets of one advanced exercise) must hold across the superset.
  for (const pair of pairs) if (pair.length > 1 && pair.some(s => s.e.advancedOnly || s.e.novelEccentric)) {
    const others = s => pair.filter(x => x !== s).reduce((n, x) => n + workSeconds(x.e, x.target), 0);
    for (const s of pair) s.pairRest = Math.max(s.pairRest, Math.ceil((180 - others(s)) / 2 / 5) * 5);
  }
  let skillSets = skill ? (minutes >= 45 ? 5 : 4) - (level < 0 ? 1 : 0) - (level <= -2 ? 1 : 0) : 0;
  const wantedSkillSets = skillSets;
  const skillHold = skill ? (() => {
    const declaredHold = Number(p.skillProgress?.[skill.trackId]?.maxHold);
    const base = Number.isFinite(declaredHold) && declaredHold > 0 ? Math.round(declaredHold * (level >= 2 ? 0.7 : 0.65)) : 8;
    return Math.max(5, Math.min(15, Math.round(base * repScale) - (level >= 2 ? 2 : 0)));
  })() : 0;
  let dynamicSets = skill?.dynamic && minutes >= 45 && level > -2 ? 3 : 0;

  const blocks = [];
  const add = (b) => blocks.push({target: null, ...b});
  const cost = () => {
    let total = warmSeconds + coolSeconds;
    if (skillSets) total += 30 + skillSets * (workSeconds(skill.e, skillHold) + 150);
    if (dynamicSets) total += 30 + dynamicSets * (workSeconds(skill.dynamic, 3 * (skill.dynamic.perSide ? 2 : 1)) + 150);
    for (const pair of pairs) {
      const rounds = Math.max(...pair.map(s => s.sets));
      total += 30 + rounds * pair.reduce((n, s) => n + workSeconds(s.e, s.target) + (pair.length > 1 ? s.pairRest : s.rest), 0);
    }
    return total;
  };
  // Fit the session to the requested minutes: trim accessories, then late pairs, then the skill block.
  const trimStep = () => {
    const flexible = [...pairs].reverse().flat().find(s => !s.compound && s.sets > 2) ||
      [...pairs].reverse().flat().find(s => s.compound && s.sets > 3);
    if (flexible) {flexible.sets--; return true;}
    if (dynamicSets) {dynamicSets = 0; return true;}
    if (pairs.length > 3) {pairs.pop(); return true;}
    if (skillSets > 3) {skillSets--; return true;}
    // Legs are kept: drop the last pair without a leg slot before cutting deeper.
    const legs = pair => pair.some(s => ['knee', 'hip'].includes(s.key));
    const spare = pairs.length > 2 && pairs.findLastIndex(pair => !legs(pair));
    if (spare !== false && spare >= 0) {pairs.splice(spare, 1); return true;}
    const last = [...pairs].reverse().flat().find(s => s.sets > 2);
    if (last) {last.sets--; return true;}
    if (pairs.length > 1) {pairs.splice(Math.max(0, pairs.findLastIndex(pair => !legs(pair))), 1); return true;}
    return false;
  };
  while (cost() > budget * 1.1 && trimStep());
  let result = assemble();
  // The estimate can miss validation geometry; measure the real session and trim again if needed.
  const seconds = r => (r.blocks || []).reduce((n, b) => n + b.seconds, 0);
  const tooLong = r => r.blocked ? /אין די זמן/.test(r.reason || '') : seconds(r) > budget;
  while (tooLong(result) && trimStep()) result = assemble();
  if (result.blocked) return result;
  // Trimming works in coarse steps; hand spare minutes back as extra sets while the measured session still fits.
  const workSets = r => (r.blocks || []).filter(b => ['work', 'skill'].includes(b.phase)).length;
  const extra = level >= 0 ? 1 : 0;
  const tryGrow = (grow, undo) => {
    grow();
    const next = assemble();
    if (!next.blocked && seconds(next) <= budget && workSets(next) > workSets(result)) {result = next; return true;}
    undo();
    return false;
  };
  const growStep = () => (skillSets < wantedSkillSets && tryGrow(() => skillSets++, () => skillSets--)) ||
    [...pairs.flat().filter(s => s.compound), ...pairs.flat().filter(s => !s.compound)]
      .sort((a, b) => (a.sets - a.wanted) - (b.sets - b.wanted))
      .some(s => s.sets < Math.min(5, s.wanted + extra) && tryGrow(() => s.sets++, () => s.sets--));
  while (budget - seconds(result) > 90 && growStep());
  const total = seconds(result);
  return {...result, total_seconds: total, minutes: total / 60, unused_seconds: budget - total,
    sets: result.blocks.filter(b => ['work', 'skill'].includes(b.phase)).length};

  function assemble() {
  blocks.length = 0;
  const volume = volumeBudget(p, logs, now);

  const warmCue = [
    'חתול־גמל ורוטציות בית חזה, גומייה לסיבוב חיצוני בכתף.',
    'משיכות שכמות בתלייה ודחיקות שכמות, 6–8 חזרות.',
    'נדנוד קרסול וסקוואטים קלים.',
    skill ? `שתי החזקות קצרות של 5 שניות בשלב קל מ${skill.e.he}, וסט קל אחד של התרגיל הראשון.` : 'סט קל אחד של התרגיל הראשון, שתי דרגות מתחת.'
  ];
  add({id: 'ramp-mobilize', he: 'חימום: מפרקים ושכמות', en: 'Warm-up: joints and scapulae', phase: 'warm', section: 'warmup',
    seconds: Math.round(warmSeconds * 0.5), cue: warmCue.slice(0, 2).join(' ')});
  add({id: 'ramp-rehearse', he: 'חימום: רגליים וחזרה לסקיל', en: 'Warm-up: legs and rehearsal', phase: 'warm', section: 'warmup',
    seconds: warmSeconds - Math.round(warmSeconds * 0.5), cue: warmCue.slice(2).join(' ')});

  const block = (e, extra) => {
    const advanced = e.advancedOnly || e.novelEccentric;
    return {...e, ...selfConditions(e), unit: e.unit || 'reps', side_allocation: e.perSide ? 'total_both_sides' : null,
      seconds: workSeconds(e, extra.target), rir: e.unit === 'seconds' ? null : rir,
      technicalReserve: e.unit === 'seconds' ? (level >= 2 ? '2 שניות לפחות' : '3 שניות לפחות') : null,
      reviewedExecution: !!advanced, selfDeclaredExecution: !!advanced, veteran: true, ...extra};
  };
  const skillTracks = [];
  if (skillSets) {
    const track = skills.find(s => s.id === skill.trackId);
    skillTracks.push({id: skill.trackId, he: track?.he, exerciseId: skill.e.id, preparationOnly: false, stage: skill.index});
    add({id: 'setup-skill', he: 'הכנה לסקיל', en: 'Skill setup', phase: 'rest', section: 'skill', seconds: 30,
      cue: 'לגיר ידיים, לבדוק אחיזה ולוודא מרפקים ישרים.'});
    for (let r = 1; r <= skillSets; r++) {
      if (!volume.room(skill.e)) break;
      add(block(skill.e, {phase: 'skill', section: 'skill', target: skillHold, round: r, set: r, restSeconds: 180,
        skill: skill.trackId, skillStage: skill.index, essential: true,
        cue: `${track?.he || ''}: החזקה של ${skillHold} שניות בזרועות ישרות, גב ואגן בקו אחד. לעצור כשהקו נשבר.`}));
      volume.count(skill.e);
      if (r < skillSets) add({id: 'skill-rest', he: 'מנוחה והכנה', en: 'Rest', phase: 'rest', section: 'skill', seconds: 150,
        cue: 'מנוחה מלאה בין החזקות; האיכות חשובה יותר מהזמן.'});
    }
    if (dynamicSets) {
      const d = skill.dynamic, target = 3 * (d.perSide ? 2 : 1);
      add({id: 'setup-skill-dynamic', he: 'הכנה לתרגיל הדינמי', en: 'Setup', phase: 'rest', section: 'skill', seconds: 30,
        cue: 'הכנת מתקן וגומייה לפי הצורך.'});
      for (let r = 1; r <= dynamicSets; r++) {
        if (!volume.room(d)) break;
        add(block(d, {phase: 'work', section: 'skill', target, round: r, set: r, restSeconds: 180, essential: true,
          cue: 'הורדה איטית ונשלטת של 3–5 שניות בכל חזרה.'}));
        volume.count(d);
        if (r < dynamicSets) add({id: d.id + '-rest', he: 'מנוחה והכנה', en: 'Rest', phase: 'rest', section: 'skill', seconds: 150, cue: 'מנוחה מלאה.'});
      }
    }
  }

  const essentialIds = [], accessoryIds = [];
  pairs.forEach((pair, pi) => {
    const label = String.fromCharCode(65 + pi);
    add({id: 'setup-pair-' + label, he: `הכנה לזוג ${label}`, en: `Setup pair ${label}`, phase: 'rest', section: 'strength', seconds: 30,
      cue: `זוג ${label}: ${pair.map(s => s.e.he).join(' + ')}. לסדר את התחנות מראש.`});
    const rounds = Math.max(...pair.map(s => s.sets));
    for (let r = 1; r <= rounds; r++) pair.forEach((s, si) => {
      if (r > s.sets || !volume.room(s.e)) return;
      const hold = s.e.unit === 'seconds', reviewedRest = (s.e.advancedOnly || s.e.novelEccentric) ? 180 : 0;
      const dose = hold ? `החזקה של ${s.target} שניות, לסיים עם שליטה מלאה` :
        `${s.target}${s.e.perSide ? ' (סה״כ לשני הצדדים)' : ''} חזרות, להשאיר ${rir} חזרות ביד`;
      add(block(s.e, {phase: 'work', section: 'strength', target: s.target, round: r, set: r, restSeconds: Math.max(s.rest, reviewedRest),
        essential: s.compound, accessory: !s.compound, ...(s.proposal ? {progressionProposal: s.proposal} : {}), pairId: label, pairLabel: label + (si + 1),
        cue: `${label}${si + 1} · ${s.ladder.he}. ${dose}.`}));
      volume.count(s.e);
      const last = r === rounds && si === pair.length - 1;
      if (!last) add({id: s.e.id + '-rest', he: pair.length > 1 && si === 0 ? 'מעבר לתרגיל השני בזוג' : 'מנוחה והכנה', en: 'Rest',
        phase: 'rest', section: 'strength', seconds: pair.length > 1 ? s.pairRest : s.rest, cue: 'לנשום, לנער ידיים ולהתכונן לסט הבא.'});
    });
    for (const s of pair) (s.compound ? essentialIds : accessoryIds).push(s.e.id);
  });
  add({id: 'cool', he: 'שחרור ונשימה', en: 'Cool down', phase: 'cool', section: 'cooldown', seconds: coolSeconds,
    cue: 'תלייה רפויה קצרה, מתיחת חזה וכתפיים ונשימה איטית.'});

  const totalSeconds = blocks.reduce((n, b) => n + b.seconds, 0);
  const workBlocks = blocks.filter(b => ['work', 'skill'].includes(b.phase));
  const tierText = Object.entries(tiers).map(([k, t]) => `${({push: 'דחיקה', pull: 'משיכה', legs: 'רגליים', core: 'ליבה'})[k]} ${t}`).join(', ');
  const exerciseList = [...new Set(workBlocks.map(b => b.he))].join(', ');
  const rationaleHe = `אימון ברמה גבוהה למתאמן ותיק (הצהרה עצמית). דרגות לפי היכולת שדיווחת: ${tierText} מתוך 5. ` +
    `רמת קושי: ${difficultyLabel(level)}. ${skill ? `סקיל ראשון בזמן שהגוף רענן: ${skill.e.he}. ` : ''}` +
    `אחר כך זוגות מנוגדים (דחיקה/משיכה, רגליים/ליבה), כל סט עם כ־${rir} חזרות ביד. תרגילי היום: ${exerciseList}. ` +
    `${notes.join(' ')} לעצור בכאב או בירידת שליטה; אפשר להוריד רמה בכל רגע.`;
  return finishExecution({
    ...gate, planner: VETERAN_PLANNER, veteran: true, veteranDay: day, focus: fk, requestedFocus: focus, queueItem: null, essentialIds, accessoryIds,
    ...(ceilings.length && level < 2 ? {ceilingHe: `${ceilings.join(', ')}: שלושה אימונים בראש הטווח. "קשה יותר" ברמת הקושי מעלה גרסה.`} : {}),
    skillTracks, easyPractice: false, deload: false, sessionVolumeReduction: false, remainingDoses: [], unpackedDoses: [],
    tiers, difficulty: {requested: clampDifficulty(difficulty), applied: level, notes},
    volume: {range: volume.range, previous: volume.previous, planned: volume.planned}, blocks, requested_minutes: minutes,
    minutes: totalSeconds / 60, total_seconds: totalSeconds, unused_seconds: budget - totalSeconds, calibration: false,
    phases: ['warmup', 'skill', 'strength', 'cooldown'].map(id => {
      const seconds = blocks.filter(b => b.section === id).reduce((s, b) => s + b.seconds, 0);
      return {id, labelHe: ({warmup: 'חימום', skill: 'סקיל', strength: 'כוח', cooldown: 'שחרור'})[id], seconds, minutes: seconds / 60};
    }),
    title: 'אימון ותיקים', titleHe: skill ? `סקיל ${skillTracks[0]?.he || ''} + כוח` : 'כוח ברמה גבוהה', titleEn: 'Veteran session',
    sets: workBlocks.length, rounds: Math.max(0, ...pairs.map(pair => Math.max(...pair.map(s => s.sets)))),
    exerciseIds: essentialIds, omissions: [], missing_pull: !workBlocks.some(b => b.group === 'pull'), recovery: false,
    summaryHe: `היום ${skill ? 'סקיל וכוח' : 'כוח'} ברמה גבוהה · ${difficultyLabel(level)}.`, rationaleHe, rationaleEn: 'Veteran session.',
    reason: rationaleHe, reasonHe: rationaleHe, why: rationaleHe,
    adaptation: {status: 'veteran', approvedProgressions: [], automaticProgression: false, reasonHe: rationaleHe}, date: now.toISOString()
  }, {profile: p, logs, now, structure, order: false});
  }
}

// A finished workout is kept forever, so its log holds what planning, progress and export read, not a copy of the library.
import {exercises} from './data/exercises.js?v=40';
import {unresolvedDoses} from './training-evidence.js?v=40';

const library = new Map(exercises.map(e => [e.id, e]));
const BLOCK = ['id', 'he', 'en', 'phase', 'section', 'seconds', 'unit', 'target', 'attemptTarget', 'assessment', 'provisional', 'calibration',
  'capability', 'skill', 'skillStage', 'round', 'circuitId', 'exerciseInRound', 'perSide', 'setup', 'assistance', 'range_of_motion',
  'execution_standard', 'tempo', 'added_load', 'side_allocation', 'countsAsStrength', 'substitutionIntent', 'movementPattern', 'submaximal',
  'finisher', 'emomMinute', 'guided', 'restSeconds', 'rir', 'technicalReserve', 'reviewedExecution', 'pairId', 'group', 'source', 'rampUp',
  'extra'];
const PAUSE = ['id', 'he', 'en', 'phase', 'section', 'seconds', 'finisher', 'rampUp', 'extra'];
const PLAN_TEXT = ['sources', 'rationaleHe', 'rationaleEn', 'why', 'reason', 'reasonHe', 'today', 'extrasAvailable', 'warnings', 'sessionHeader',
  'phases', 'posteriorAssessmentOptions'];
const pick = (value, keys) => Object.fromEntries(keys.filter(k => value[k] != null || k === 'target' && value[k] === null).map(k => [k, value[k]]));

/** An unfinished dose may be offered again, so it keeps every field that differs from the library. */
export function compactDose(block) {
  const e = library.get(block.id);
  if (!e) return block;
  return Object.fromEntries(Object.entries(block).filter(([k, v]) => BLOCK.includes(k) || JSON.stringify(v) !== JSON.stringify(e[k])));
}
export const restoreDose = block => ({...library.get(block.id), ...block});

export function archivePlan(plan, sets = []) {
  if (!plan?.blocks || plan.capability) return plan;
  const open = new Set(unresolvedDoses(plan, sets));
  const next = Object.fromEntries(Object.entries(plan).filter(([k]) => !PLAN_TEXT.includes(k)));
  if (next.style) next.style = pick(next.style, ['id', 'he']);
  if (next.unpackedDoses?.length) next.unpackedDoses = next.unpackedDoses.map(compactDose);
  if (next.remainingDoses?.length) next.remainingDoses = next.remainingDoses.map(b => b?.id ? pick(b, BLOCK) : b);
  next.blocks = plan.blocks.map(b => open.has(b) ? compactDose(b) : pick(b, ['work', 'skill'].includes(b.phase) ? BLOCK : PAUSE));
  return next;
}

/** Empty answers are the same as missing ones to every reader; a null target is not, it marks a trial without a goal. */
export const compactSet = s => Object.fromEntries(Object.entries(s).filter(([k, v]) => k === 'target' || v != null && v !== false && v !== ''));
const OLD_BLOCK = ['id', 'phase', 'seconds', 'assessment', 'target', 'unit', 'round', 'perSide', 'countsAsStrength',
  'substitutionIntent', 'movementPattern', 'submaximal'];
const OLD_PLAN = ['remainingDoses', 'unpackedDoses', 'weeklyWork', 'exposureTotals', 'strengthPatterns', 'volume', 'circuits', 'sessionExtras'];
/** Twelve weeks on, a log keeps every performed set and what was planned for it. Planning notes of that day go,
 *  so years of training fit in the browser. A result that could not be loaded again is never used. */
export function ageLogs(logs, now = Date.now(), loadable = () => true) {
  return logs.map(l => {
    if (l.aged || !l.plan?.blocks || l.plan.capability || !(now - Date.parse(l.completed_at) > 84 * 864e5)) return l;
    const {planningOptions, unresolvedDoses: open, skipped, draft, timer, ...log} = l;
    const plan = Object.fromEntries(Object.entries(l.plan).filter(([k]) => !OLD_PLAN.includes(k)));
    const approved = plan.adaptation?.approvedProgressions;
    delete plan.adaptation;
    if (approved?.length) plan.adaptation = {approvedProgressions: approved};
    plan.closed = !unresolvedDoses(l.plan, l.sets).length;
    plan.blocks = l.plan.blocks.filter(b => ['work', 'skill'].includes(b.phase)).map(b => pick(b, OLD_BLOCK));
    const sets = (l.sets || []).map(({reserve_estimate_source, prescribed_reserve, ...s}) => compactSet(s));
    const aged = {...log, aged: true, plan, sets};
    return loadable(aged) ? aged : l;
  });
}

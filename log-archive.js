// A finished workout is kept forever, so its log holds what planning, progress and export read, not a copy of the library.
import {exercises} from './data/exercises.js?v=39';
import {unresolvedDoses} from './training-evidence.js?v=39';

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

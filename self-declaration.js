// Athlete self-declaration (product decision 2026-12): an experienced athlete signs for
// themselves instead of a coach sign-off. Signing writes per-exercise clearances marked
// selfDeclared, so every existing gate (doseAuthorized, player, execution) stays one model.
import { exercises } from './data/exercises.js?v=37';

export const SELF_DECLARATION_VERSION = 1;
export const SELF_REVIEWER = 'הצהרה עצמית';
export const SELF_DECLARATION_TEXT = [
  'יש לי ניסיון של שנתיים ומעלה באימון עקבי, והתרגילים המתקדמים מוכרים לי.',
  'האחריות לבחירת רמה שמתאימה ליכולת שלי היא שלי. בכאב או בירידת שליטה עוצרים ומורידים רמה.',
  'ידוע לי שהאפליקציה אינה מחליפה בדיקה רפואית או מאמן אישי.'
];

const advanced = e => e.advancedOnly || e.novelEccentric;

/** The standard conditions the veteran builder prescribes and logs against. */
export const selfConditions = e => ({
  setup: 'מתקן יציב לפי ההוראות', assistance: 'ללא סיוע', range_of_motion: 'טווח מלא בשליטה',
  execution_standard: 'ביצוע נקי ללא כאב', tempo: {...(e.tempo || {eccentric: 2, concentric: 1, pause: 0})}, added_load: 0
});

/** Dose ceilings, not doses: the veteran builder prescribes at or below them. */
export function selfClearance(e, signedAt) {
  const target = e.unit === 'seconds' ? (e.demandingStraightArm ? 15 : 45) : (e.perSide ? 16 : 8);
  return {...selfConditions(e), reviewer: SELF_REVIEWER, qualification: 'אחריות אישית של המתאמן',
    reviewedAt: signedAt, target, sets: 5, restSeconds: 180, selfDeclared: true};
}

export function selfDeclared(profile, now = new Date()) {
  const d = profile?.selfDeclaration, signed = Date.parse(d?.signedAt);
  return !!(d?.accepted === true && d.version === SELF_DECLARATION_VERSION && Number.isFinite(signed) && signed <= +new Date(now));
}

/** Idempotent: fills self-declared clearances for every advanced catalogue entry, never
 *  overwriting a coach-reviewed clearance. Without a valid declaration it removes them. */
export function applySelfDeclaration(profile, now = new Date()) {
  if (!profile) return profile;
  const current = profile.exerciseClearances || {};
  const kept = Object.fromEntries(Object.entries(current).filter(([, c]) => !c?.selfDeclared));
  if (!selfDeclared(profile, now)) {
    return Object.keys(kept).length === Object.keys(current).length ? profile : {...profile, exerciseClearances: kept};
  }
  const clearances = {...kept};
  for (const e of exercises.filter(advanced)) if (!clearances[e.id]) clearances[e.id] = selfClearance(e, profile.selfDeclaration.signedAt);
  return {...profile, exerciseClearances: clearances};
}

export function signSelfDeclaration(profile, now = new Date()) {
  const signedAt = new Date(now).toISOString();
  return applySelfDeclaration({...profile, selfDeclaration: {accepted: true, version: SELF_DECLARATION_VERSION, signedAt}}, now);
}

export function revokeSelfDeclaration(profile) {
  const {selfDeclaration, ...rest} = profile || {};
  return applySelfDeclaration(rest);
}

export const DIFFICULTY_LEVELS = [-2, -1, 0, 1, 2];
export const difficultyLabel = d => ({'-2': 'קל מאוד', '-1': 'קל יותר', 0: 'רגיל', 1: 'קשה יותר', 2: 'קשה מאוד'})[d] ?? 'רגיל';
export const clampDifficulty = d => Number.isInteger(d) ? Math.max(-2, Math.min(2, d)) : 0;

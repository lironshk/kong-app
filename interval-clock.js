import {workClockSeconds} from './training-safety.js?v=39';
/** Segments that start by themselves: guided intervals, and the working part of an EMOM minute. */
export const autoStarts = b => !!(b?.guided || b?.emomMinute);
/** What is left of the current minute once an EMOM set is done; a long pause falls back to the planned rest. */
export function minuteRest(startedAt, planned, now = Date.now()) {
  const elapsed = (now - startedAt) / 1000;
  return Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 120 ? Math.max(10, Math.round(60 - elapsed)) : planned;
}
/** Advance elapsed guided intervals without asserting any physical performance. */
export function advanceIntervalClock(session, now = Date.now()) {
  const blocks = session.plan?.blocks || [], initial = session.index;
  if (!(session.continuous || blocks[initial]?.guided) || !session.timer?.running || !Number.isFinite(now)) return {
    changed: false, index: initial, timer: session.timer, candidates: []
  };
  let index = initial, left = session.timer.left, started = session.timer.started;
  if (!Number.isFinite(started) || !Number.isFinite(left) || now < started) return {
    changed: false, index, timer: session.timer, candidates: []
  };
  let elapsed = Math.max(0,(now - started) / 1000), candidates = [];
  while (index < blocks.length && elapsed >= left && (session.continuous || blocks[index].guided)) {
    elapsed -= left;
    started += left * 1000;
    if (session.continuous && ['work', 'skill'].includes(blocks[index].phase)) candidates.push(index);
    index++;
    left = workClockSeconds(blocks[index]);
  }
  return {
    changed: index !== initial, index, timer: {
      left, running: index < blocks.length && !!(session.continuous || autoStarts(blocks[index])), started
    }, candidates
  };
}

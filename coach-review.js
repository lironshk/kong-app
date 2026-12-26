// Coach review workspace: a certified coach on this device reviews exercises and safety rules.
// Decisions stay on this device until the coach sends them; approved ones are merged into
// data/coach-reviews.js in a Claude session and then shown to every trainee.
const IDENTITY = 'kong-reviewer-v1', DECISIONS = 'kong-reviews-v1';
export const STATUSES = {
  approved: ['מאושר', 'Approved'],
  changes: ['מאושר עם תיקונים', 'Approved with changes'],
  rejected: ['לא מאושר', 'Not approved']
};
// The launch priority: the movements the coach plans most often for beginners.
export const PRIORITY = ['push', 'incline-push', 'knee-push', 'wall-push', 'squat', 'plank', 'band-row', 'bridge', 'hinge',
  'deadbug', 'bird-dog', 'calf', 'active-hang', 'pull', 'chin', 'dip'];
// The rules the training engine applies to every trainee, in plain words.
export const SAFETY_RULES = [
  {id: 'population', he: 'התוכן מיועד למבוגרים בריאים. הוא לא מיועד לשיקום, להריון או לפציעה חריפה.'},
  {id: 'calibration', he: 'מתאמן חדש מתחיל באימון כיול קצר, שבודק מה הוא מסוגל לבצע לפני שהמאמן קובע עומסים.'},
  {id: 'effort', he: 'ברירת המחדל היא 2–3 סטים, וסיום כל סט כשנשארות עוד 2–3 חזרות ברזרבה, בלי להגיע לכשל.'},
  {id: 'overperformance', he: 'מתאמן שביצע הרבה מעל היעד לא קופץ ישר למספר שביצע: היעד הבא עולה בצעד אחד או ב־20% לכל היותר.'},
  {id: 'return-after-break', he: 'אחרי הפסקה באימונים, העומס הראשון יורד ב־20% או בצעד אחד, גם אם היעד אושר בעבר.'},
  {id: 'pain-return', he: 'אחרי כאב, חוזרים לגרסה המלאה רק אחרי סט נשלט וללא כאב. סט שהיה בו כאב לא נחשב.'},
  {id: 'lighter-period', he: 'בתקופה קלה, המאמן ממליץ על הדרגה הקלה של כל תרגיל, גם אם המתאמן בחר בעבר בדרגה קשה.'},
  {id: 'advanced-lock', he: 'תרגילים מתקדמים, כמו נגטיבים חדשים ותרגילי זרוע ישרה תובעניים, נעולים עד הצהרה עצמית של המתאמן על ניסיון, או אישור מאמן.'}
];
function read(key, fallback) {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
const clean = (value, max) => String(value ?? '').trim().slice(0, max);
export function reviewer() {
  const r = read(IDENTITY, null);
  return r && r.name ? r : null;
}
export function saveReviewer({name, qualification, body = '', certificate = '', consent = false}, now = new Date()) {
  const r = {name: clean(name, 60), qualification: clean(qualification, 120), body: clean(body, 120),
    certificate: clean(certificate, 60), consent: !!consent, since: reviewer()?.since || now.toISOString().slice(0, 10)};
  if (!r.name || !r.qualification) return false;
  return write(IDENTITY, r) && r;
}
export function decisions() {
  const d = read(DECISIONS, {});
  return {exercises: d.exercises || {}, rules: d.rules || {}};
}
/** Records one decision. kind is 'exercises' or 'rules'. A note is required unless approved. */
export function decide(kind, id, status, note = '', now = new Date()) {
  if (!STATUSES[status] || !['exercises', 'rules'].includes(kind)) return false;
  const text = clean(note, 600);
  if (status !== 'approved' && !text) return false;
  const d = decisions();
  d[kind][id] = {status, note: text, at: now.toISOString().slice(0, 10)};
  return write(DECISIONS, d);
}
export function clearDecision(kind, id) {
  const d = decisions();
  delete d[kind]?.[id];
  return write(DECISIONS, d);
}
export function reviewExport(now = new Date()) {
  return {kind: 'kong-coach-review', version: 1, exportedAt: now.toISOString(), reviewer: reviewer(), ...decisions()};
}
export function reviewText(labels = {}, now = new Date()) {
  const d = decisions(), r = reviewer(), line = ([id, x]) => `- ${labels[id] || id}: ${STATUSES[x.status][0]}${x.note ? ` — ${x.note}` : ''}`;
  return `בדיקה מקצועית ל־KONG\nבודקת: ${r?.name || ''}, ${r?.qualification || ''}${r?.body ? `, ${r.body}` : ''}\n\n` +
    `תרגילים (${Object.keys(d.exercises).length}):\n${Object.entries(d.exercises).map(line).join('\n')}\n\n` +
    `כללי בטיחות (${Object.keys(d.rules).length}):\n${Object.entries(d.rules).map(line).join('\n')}\n\n` +
    `JSON:\n${JSON.stringify(reviewExport(now))}`;
}

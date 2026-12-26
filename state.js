import {isTourActive} from './tour.js?v=40';
import {trainingStyle, trainingDays} from './session-structure.js?v=40';
import {
  emptyFilters
}
from './library-view.js?v=40';
import {
  load, persist
}
from './store.js?v=40';
import {
  t
}
from './shared.js?v=40';
import {
  toast
}
from './shell.js?v=40';
const state = {
  db: null, page: 'home', selectedDay: null, weekOffset: 0, libraryTab: 'exercises', libraryQuery: '',
  archive: null, onboard: null, onboardStep: 0,
  editing: false, installPrompt: null, finishMode: false, sourceCache: null, workoutLevel: 'all', librarySort: 'relevant',
  libraryArea: 'exercises', libraryFilterSet: emptyFilters(), librarySaved: false, libraryDraft: null,
  journeyProfile: false, pendingRecipe: null, coachDraft: null, boardUrl: null,
  skillPickerType: ''
};
function initializeState() {
  state.db = load();
  return state;
}
/** What was just changed in settings beats what the last workout happened to use. */
function settingsWin(profile) {
  for (const key of ['minutes', 'locationId', 'equipment']) delete profile.coachPreferences?.[key];
  state.coachDraft = null;
}
function save() {
  if (isTourActive()) return true;
  for (const profile of state.db?.users || []) {
    profile.trainingStyle = trainingStyle(profile);
    profile.dedicatedLegDay = profile.dedicatedLegDay === true && trainingDays(profile) >= 3;
    profile.sessionStructure ||= 'mixed';
    profile.sessionExtras = {warmup: true, cooldown: true, ...profile.sessionExtras};
  }
  if (!persist(state.db)) {
    toast(t('לא ניתן לשמור בדפדפן. לייצא את הנתונים לפני סגירה.', 'Storage unavailable. Export your data before closing.'),
    'error');
    return false
  }
  return true
}
export {
  state, initializeState, save, settingsWin
};

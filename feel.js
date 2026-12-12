// Touch answer: a short tick on Android when a choice is made. iOS has no web vibration; the visual press carries it there.
export function installFeel(doc = globalThis.document, nav = globalThis.navigator) {
  if (!doc || !nav?.vibrate) return;
  const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  doc.addEventListener('click', event => {
    if (reduce) return;
    const el = event.target.closest?.('button[aria-pressed],[role=tab],.lib-mtile,[data-mbar-toggle],button.primary');
    if (el && !el.disabled) try { nav.vibrate(6); } catch {}
  }, {passive: true});
}

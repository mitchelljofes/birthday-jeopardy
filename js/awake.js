// Stops a screen dimming or locking while a game is on it. The browser drops the
// lock whenever the page is hidden, so it is asked for again on the way back,
// and on the next tap in case the phone turned the first request down.

let started = false;

export function keepAwake(nav = navigator, doc = document) {
  if (!nav.wakeLock || (started && doc === globalThis.document)) return;
  if (doc === globalThis.document) started = true;
  let lock = null;
  let asking = false;
  const ask = async () => {
    if (asking || (lock && !lock.released) || doc.visibilityState !== 'visible') return;
    asking = true;
    try { lock = await nav.wakeLock.request('screen'); } catch { /* battery saver, or an old phone */ }
    asking = false;
  };
  doc.addEventListener('visibilitychange', ask);
  doc.addEventListener('click', ask, true);
  return ask();
}

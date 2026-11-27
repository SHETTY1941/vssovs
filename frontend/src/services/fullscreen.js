/**
 * Full screen for the voting desk. It hides the address bar, so the people
 * queuing never see the site's address. Browsers always let a person leave
 * full screen with Esc or a swipe; the desk then pauses until the officer
 * enters the desk code again (see DeskGuard). Full screen can only be
 * entered from a click or key press, so enterFullscreen() must be called
 * synchronously inside that handler.
 */
export function fullscreenSupported() {
  const el = document.documentElement;
  return Boolean(document.fullscreenEnabled && (el.requestFullscreen || el.webkitRequestFullscreen));
}

export function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

/** Resolves true when the device is now full screen. */
export function enterFullscreen() {
  if (!fullscreenSupported()) return Promise.resolve(false);
  if (isFullscreen()) return Promise.resolve(true);
  const el = document.documentElement;
  try {
    const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen();
    return Promise.resolve(p).then(() => true, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

export function exitFullscreen() {
  if (!isFullscreen()) return;
  try {
    (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  } catch { /* already out */ }
}

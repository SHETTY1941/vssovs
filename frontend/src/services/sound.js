/**
 * The "vote recorded" chime, synthesised with the Web Audio API: no sound
 * file to load, nothing to download, works offline. It is the same sound
 * whoever the voter chose, so it reveals nothing about the ballot.
 *
 * Browsers only allow sound after the person has interacted with the page,
 * so unlockAudio() is called from the "Cast my vote" press, and the chime
 * plays a moment later on the confirmation screen.
 */
let ctx = null;

export function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume();
  } catch {
    /* no audio on this device — the screen still confirms the vote */
  }
}

function bell(at, freq, length, peak) {
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, at);
  out.gain.exponentialRampToValueAtTime(peak, at + 0.015);
  out.gain.exponentialRampToValueAtTime(0.0001, at + length);
  out.connect(ctx.destination);
  // A bell is a fundamental plus a few quieter, slightly sharp overtones.
  [[1, 1], [2.01, 0.35], [3.02, 0.12]].forEach(([mult, level]) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * mult, at);
    g.gain.value = level;
    osc.connect(g).connect(out);
    osc.start(at);
    osc.stop(at + length + 0.05);
  });
}

/** Three rising notes (G5, C6, E6), then a soft ring-out. */
export function playVoteRecorded() {
  unlockAudio();
  if (!ctx) return;
  const t = ctx.currentTime + 0.05;
  bell(t, 783.99, 0.9, 0.22);
  bell(t + 0.14, 1046.5, 0.9, 0.22);
  bell(t + 0.28, 1318.5, 1.6, 0.26);
}

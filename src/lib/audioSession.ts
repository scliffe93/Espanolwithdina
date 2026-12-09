// How the app's sound behaves on phones, mostly iPhones and iPads.
//
// - iOS treats web sound as "ambient" by default, so the side switch (silent mode) mutes it. Learners tap
//   "Listen" to hear Spanish, so the app asks for "playback" instead: sound plays like a video does.
//   The Sound setting still turns the beeps off.
// - While the microphone is in use (recording or speech recognition), the browser is left to choose,
//   because recording needs a different kind of sound session.
// - Browsers only start sound after a real tap. On touch screens that is the end of the tap (touchend,
//   pointerup, click), not the start of it, so listeners must use those events.

type SessionNavigator = Navigator & { audioSession?: { type: string } };

let capturing = 0;

function setType(type: 'playback' | 'auto') {
  try {
    const s = typeof navigator !== 'undefined' ? (navigator as SessionNavigator).audioSession : undefined;
    if (s && s.type !== type) s.type = type;
  } catch {
    /* not supported */
  }
}

/** Call before the app plays anything: the phone's silent switch should not hide the Spanish voice. */
export function preparePlayback(): void {
  if (!capturing) setType('playback');
}

/** The microphone is starting: give the browser back the choice of sound session. */
export function captureStart(): void {
  capturing++;
  setType('auto');
}

export function captureEnd(): void {
  capturing = Math.max(0, capturing - 1);
}

/** Events that count as a real tap or key press, so sound may start inside them. */
export const GESTURE_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;

/** True when the browser says a tap or key press is in progress (or cannot say). */
export function inGesture(e: Event): boolean {
  if (!e.isTrusted) return false;
  if (e.type === 'click' || e.type === 'touchend') return true;
  const ua = typeof navigator !== 'undefined' ? (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation : undefined;
  if (ua) return ua.isActive;
  return e.type !== 'keydown' || !['Escape', 'Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes((e as KeyboardEvent).key);
}

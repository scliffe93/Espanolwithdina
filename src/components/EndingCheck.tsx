import { useState } from 'react';
import { checkAnswer, endingSlip, endingSlipWord, normalize } from '../lib/answer';
import { useSupport } from '../lib/support';

/**
 * "Check the endings" (learning support): the first time a typed answer is wrong only at the end of a word
 * ("habla" for "hablan"), it is held back once with a nudge to look again, instead of being marked. `key` names the
 * question, so a screen that keeps one component across questions gets one nudge per question.
 * `hold(given, answers)` returns true when the answer was held (the caller then does not mark it).
 */
export function useEndingCheck(key: string | number = 0) {
  const { support } = useSupport();
  const [nudged, setNudged] = useState<string | number | null>(null);
  const looking = nudged === key;
  const hold = (given: string, answers: string[]): boolean => {
    if (!support.endings || looking || !given.trim()) return false;
    if (answers.some((a) => checkAnswer(given, [a]) !== 'wrong')) return false;
    if (!answers.some((a) => endingSlip(given, a))) return false;
    setNudged(key);
    return true;
  };
  return { hold, looking };
}

/** The nudge shown while an answer is held back for a second look. */
export function EndingNudge({ show }: { show: boolean }) {
  if (!show) return null;
  return <p className="mt-2 text-sm font-medium text-terracotta-dark" role="status" data-testid="ending-nudge">Nearly. Look again at the end of the word, then check again.</p>;
}

/**
 * Puts the caret at the end of the word to look at again: the word with the ending slip when `answers` are given
 * ("hemo| comido" for "hemos comido"), otherwise the end of the input.
 */
export function caretToEnd(el: HTMLInputElement | null | undefined, answers?: string[]) {
  if (!el) return;
  el.focus();
  let n = el.value.length;
  const word = answers?.map((a) => endingSlipWord(el.value, a)).find((k) => k >= 0) ?? -1;
  if (word >= 0) {
    // The words as the checker counts them: tokens that are only punctuation ("¿") do not count.
    const tokens = [...el.value.matchAll(/\S+/g)].filter((m) => normalize(m[0]));
    const t = tokens[word];
    if (t && t.index !== undefined) n = t.index + t[0].replace(/[¿?¡!.,;:"“”«»()]+$/, '').length;
  }
  try { el.setSelectionRange(n, n); } catch { /* some input types do not allow it */ }
}

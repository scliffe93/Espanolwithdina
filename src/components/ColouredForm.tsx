import { endingStart } from '../lib/endings';

/**
 * A verb form with the part that changes marked: the stem stays plain and the ending (or, for an irregular form,
 * everything after the shared start) is coloured, so the pattern is easy to see and remember. `mark` styles the
 * ending; the default colour suits a white or pale background.
 */
export function ColouredForm({ inf, form, mark = 'text-terracotta' }: { inf: string; form: string; mark?: string }) {
  const words = form.split(' ');
  const last = words.pop() ?? '';
  const stem = inf.replace(/se$/, '').slice(0, -2);
  let n = 0;
  const low = last.toLowerCase(); // a form that starts a sentence has a capital
  while (n < stem.length && n < low.length && stem[n] === low[n]) n++;
  if (n === 0 || n === last.length) return <>{form}</>;
  return <>{words.length ? words.join(' ') + ' ' : ''}{last.slice(0, n)}<span className={mark} data-testid="form-ending">{last.slice(n)}</span></>;
}

/**
 * A verb form with its ending marked ("Check the endings" learning support): only the last letters, the part that
 * says who and when, so the eye goes to the end of the word. "pierdes" → pierd|es. `tense` picks which endings count
 * (without it the mark can reach into the stem). A form with no regular ending ("soy") is shown plain. Only the last
 * word of a compound form is marked ("he habl|ado").
 */
export function EndingForm({ form, tense, mark = 'text-terracotta' }: { form: string; tense?: string; mark?: string }) {
  const words = form.split(' ');
  const last = words.pop() ?? '';
  const k = endingStart(last, tense);
  if (k < 1) return <>{form}</>;
  return <>{words.length ? words.join(' ') + ' ' : ''}{last.slice(0, k)}<span className={mark} data-testid="form-ending">{last.slice(k)}</span></>;
}

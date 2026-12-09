import { spellingMarks } from '../lib/answer';

/** The right spelling, with the letters that differ from what the learner typed marked in colour. */
export function SpellingDiff({ given, expected }: { given: string; expected: string }) {
  const marks = spellingMarks(given, expected);
  return (
    <b lang="es" data-testid="spelling-diff">
      {[...expected].map((ch, i) => (marks[i] ? <span key={i} className="rounded bg-saffron/40 px-px text-terracotta-dark underline decoration-2 underline-offset-4">{ch}</span> : <span key={i}>{ch}</span>))}
    </b>
  );
}

/** What the learner typed, with letters that should not be there crossed out. */
export function TypedDiff({ given, expected }: { given: string; expected: string }) {
  const extra = spellingMarks(expected, given);
  return (
    <span lang="es" data-testid="typed-diff">
      {[...given].map((ch, i) => (extra[i] ? <s key={i} className="text-terracotta-dark decoration-2">{ch}</s> : <span key={i}>{ch}</span>))}
    </span>
  );
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePlatform } from './platform/context';
import type { TutorInput, TutorResult } from '../../supabase/functions/_shared/tutor';

// ───────────────────────────────────────────────────────────────
// The AI helper on a student's own pages. One provider near the top of
// the app asks the server once whether the helper is on for the person
// signed in; every piece of AI help on any page goes through `ask`, so
// the count against the student's monthly limit is kept in one place.
// It is off unless the administrator has turned it on for that student.
// Whatever the helper writes is the AI's, not Dina's: screens that show
// it say so (see <AiNote />).
// ───────────────────────────────────────────────────────────────

export interface StudentAi {
  /** On for the person signed in, and not yet at this month's limit. */
  available: boolean;
  /** The demo: answers are labelled samples and no AI is called. */
  sample: boolean;
  used: number;
  limit: number;
  /** One piece of help. Rejects with an Error whose message can be shown as it is. */
  ask: <K extends TutorInput['kind']>(input: Extract<TutorInput, { kind: K }>) => Promise<Extract<TutorResult, { kind: K }>>;
}

const OFF: StudentAi = { available: false, sample: false, used: 0, limit: 0, ask: () => Promise.reject(new Error('The AI helper is not switched on for you.')) };
const Ctx = createContext<StudentAi>(OFF);

export function StudentAiProvider({ children }: { children: ReactNode }) {
  const { backend, me } = usePlatform();
  const [st, setSt] = useState<{ on: boolean; sample: boolean; used: number; limit: number }>({ on: false, sample: false, used: 0, limit: 0 });
  const who = me?.role === 'student' ? me.id : null;
  const latest = useRef(backend);
  latest.current = backend;
  useEffect(() => {
    let off = false;
    if (!who || !latest.current) { setSt({ on: false, sample: false, used: 0, limit: 0 }); return; }
    latest.current.aiMe().then((r) => { if (!off) setSt({ on: r.available, sample: !!r.sample, used: r.used, limit: r.limit }); }, () => { if (!off) setSt({ on: false, sample: false, used: 0, limit: 0 }); });
    return () => { off = true; };
  }, [who, backend?.kind]);
  const ask = useCallback(async (input: TutorInput) => {
    const b = latest.current;
    if (!b) throw new Error('The AI helper is not available right now.');
    const r = await b.aiTutor(input);
    setSt((s) => ({ ...s, used: r.used, limit: r.limit }));
    return r;
  }, []);
  const value = useMemo<StudentAi>(() => ({ available: st.on && st.used < st.limit, sample: st.sample, used: st.used, limit: st.limit, ask: ask as StudentAi['ask'] }), [st, ask]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The AI helper for the student signed in. `available` is false for the teacher, for guests and for students it is not on for. */
export const useStudentAi = () => useContext(Ctx);

/** The line that goes with anything the helper wrote, so nobody takes it for the teacher's own words. */
export function AiNote({ sample, className = '' }: { sample?: boolean; className?: string }) {
  return <p className={`text-xs text-ink-mute ${className}`} data-testid="ai-note">{sample ? 'Sample only: the demo does not call the AI.' : 'Written by AI, not checked by Dina. If it seems wrong, ask her.'}</p>;
}

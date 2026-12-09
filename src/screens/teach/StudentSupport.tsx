import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/ui';
import { SupportSwitches, SupportTips, tipLabels } from '../../components/SupportSettings';
import { usePlatform, usePlatformQuery } from '../../lib/platform/context';
import { useStore } from '../../lib/store';
import { SUPPORT_SWITCHES, cleanSupport, cleanTips, supportCount } from '../../lib/supportOptions';
import type { LearningSupport } from '../../types';
import { ErrorText, useAction } from './shared';

/**
 * Learning support for one student, set by the teacher: switches that change the student's app (read aloud,
 * easier reading, kind spelling…) and reminders for herself that show on her lesson notes. The student can
 * still change each switch in their own Settings.
 */
export function StudentSupport({ studentId, name }: { studentId: string; name: string }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const { run, busy, error } = useAction();
  const q = usePlatformQuery((b) => b.studentSettings(studentId), [studentId]);
  const [open, setOpen] = useState(false);
  const [support, setSupport] = useState<LearningSupport>({});
  const [tips, setTips] = useState<string[]>([]);
  // Until the saved settings have loaded (or if they could not be read) there is nothing safe to edit.
  const ready = !q.error && !(q.loading && q.data === null);
  const start = () => { setSupport(q.data?.support ?? {}); setTips(q.data?.supportTips ?? []); setOpen(true); };

  const save = async () => {
    if (!backend) return;
    const saved = await run(async () => {
      // Read the settings again at the moment of saving (past the cache), so the level, unlocks, notes and topics
      // set elsewhere, even on another device, are kept exactly as they are now.
      const s = await backend.studentSettings(studentId, { fresh: true });
      return backend.saveStudentSettings({ studentId, maxLevel: s?.maxLevel ?? null, note: s?.note, stepped: s?.stepped, unlocked: s?.unlocked, verified: s?.verified, notYet: s?.notYet, sentence: s?.sentence, verbs: s?.verbs, topics: s?.topics ?? [], support: cleanSupport(support) ?? {}, supportTips: cleanTips(tips) });
    });
    if (saved) { notify('Learning support saved', `${name}’s app changes the next time it opens.`); setOpen(false); q.reload(); }
  };

  const cur = q.data?.support;
  const on = SUPPORT_SWITCHES.filter(({ key }) => cur?.[key]).map((x) => x.label.toLowerCase());
  const n = supportCount(cur);
  const t = tipLabels(q.data?.supportTips);
  return (
    <div className="mx-4 mb-4 rounded-2xl bg-white p-3 ring-1 ring-ink/5" data-testid="student-support">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">Learning support</p>
          <p className="text-sm text-ink-mute">{n ? `On: ${[...on, ...(cur?.tint ? [`${cur.tint} page`] : [])].join(', ')}.` : 'None switched on.'}</p>
        </div>
        <button type="button" className="ctrl !py-1.5" onClick={start} disabled={!ready} data-testid="student-support-open"><Icon name="settings" size={15} /> {n || t.length ? 'Change' : 'Set up'}</button>
      </div>
      {q.error && <p className="mt-2 text-sm text-terracotta-dark" role="alert">Could not load the learning support: {q.error}</p>}
      <SupportReminders tips={q.data?.supportTips} className="mt-2" />
      <Sheet open={open} onClose={() => setOpen(false)} title={`Learning support for ${name}`}>
        <p className="mb-4 text-sm text-ink-soft">These change {name}’s app. {name} can still switch each one off or on in Settings.</p>
        <SupportSwitches value={support} onChange={(k, v) => setSupport((s) => ({ ...s, [k]: v }))} />
        <div className="mt-5 border-t border-ink/5 pt-4">
          <p className="font-medium">Reminders for you</p>
          <p className="mb-2 text-sm text-ink-mute">Shown on your notes before each lesson with {name}. {name} can see them too, so keep them kind.</p>
          <SupportTips value={tips} onChange={setTips} />
        </div>
        <ErrorText error={error} />
        <div className="mt-5 flex gap-2">
          <button type="button" className="btn-dark" onClick={() => void save()} disabled={busy || !ready} data-testid="student-support-save">{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="ctrl" onClick={() => setOpen(false)}>Cancel</button>
        </div>
      </Sheet>
    </div>
  );
}

/** The reminders for one student, as a short list for lesson notes. */
export function SupportReminders({ tips, className = '' }: { tips: string[] | undefined; className?: string }) {
  const lines = tipLabels(tips);
  if (!lines.length) return null;
  return (
    <ul className={`grid gap-1 rounded-2xl bg-saffron-50 p-3 text-sm text-ink-soft ${className}`} aria-label="How they learn best" data-testid="support-reminders">
      {lines.map((l) => <li key={l} className="flex gap-2"><Icon name="bulb" size={15} className="mt-0.5 shrink-0 text-saffron" /> {l}</li>)}
    </ul>
  );
}

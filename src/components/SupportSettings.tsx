import { useState } from 'react';
import type { LearningSupport } from '../types';
import { SUPPORT_SWITCHES, SUPPORT_TIPS, TINTS, supportCount, type SupportSwitch } from '../lib/supportOptions';
import { ReadAloud, useSupport } from '../lib/support';
import { Sheet } from './ui';
import { Icon } from './Icon';

/** The switches and the tint picker. `teacher` marks the ones the teacher switched on. */
export function SupportSwitches({ value, onChange, teacher, who = 'Dina' }: { value: LearningSupport; onChange: <K extends keyof LearningSupport>(k: K, v: LearningSupport[K]) => void; teacher?: LearningSupport; who?: string }) {
  return (
    <div className="grid gap-3" data-testid="support-switches">
      {SUPPORT_SWITCHES.map(({ key, label, help }) => (
        <label key={key} className="flex items-start justify-between gap-4">
          <span className="min-w-0">
            <span className="font-medium">{label}</span>
            {teacher?.[key] && <span className="ml-2 rounded-full bg-olive-50 px-2 py-0.5 text-xs font-medium text-olive">{who} turned this on</span>}
            <span className="block text-sm text-ink-mute">{help}</span>
          </span>
          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-terracotta" checked={value[key] === true} onChange={(e) => onChange(key as SupportSwitch, e.target.checked)} data-testid={`support-${key}`} />
        </label>
      ))}
      <div>
        <p className="font-medium">Page colour{teacher?.tint && <span className="ml-2 rounded-full bg-olive-50 px-2 py-0.5 text-xs font-medium text-olive">{who} chose {teacher.tint}</span>}</p>
        <p className="text-sm text-ink-mute">A soft colour behind the text. Some people find it easier on the eyes.</p>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Page colour">
          {[{ value: 'none' as const, label: 'White', color: '#FFFFFF' }, ...TINTS].map((t) => {
            const on = (value.tint ?? 'none') === t.value;
            return (
              <button key={t.value} type="button" role="radio" aria-checked={on} onClick={() => onChange('tint', t.value)} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ring-1 ${on ? 'ring-2 ring-ink' : 'ring-ink/15'}`} data-testid={`support-tint-${t.value}`}>
                <span className="h-4 w-4 rounded-full ring-1 ring-ink/15" style={{ background: t.color }} /> {t.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Settings: a one-line card that opens the learner's learning-support choices. */
export function SupportCard() {
  const { support, teacher, setOwn } = useSupport();
  const [open, setOpen] = useState(false);
  const n = supportCount(support);
  const on = SUPPORT_SWITCHES.filter(({ key }) => support[key]).map((s) => s.label.toLowerCase());
  return (
    <section className="card flex flex-wrap items-center justify-between gap-3 p-4" data-testid="support-card">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold">Reading and learning support</h2>
        <p className="text-sm text-ink-mute">{n ? `On: ${[...on, ...(support.tint ? ['page colour'] : [])].join(', ')}.` : 'Read aloud, easier reading, kind spelling, less typing and more.'}</p>
      </div>
      <button type="button" className="ctrl" onClick={() => setOpen(true)} data-testid="support-open"><Icon name="settings" size={16} /> {n ? 'Change' : 'Choose'}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Learning support">
        <p className="mb-4 text-sm text-ink-soft">Switch on whatever helps. It changes how the app reads, marks and times your practice. You can change it any time.</p>
        <SupportSwitches value={support} teacher={teacher} onChange={setOwn} />
        <div className="mt-5 rounded-2xl bg-cream-100 p-4">
          <p className="eyebrow">Try it</p>
          <p className="mt-1"><span lang="es">Hola, me llamo Dina. ¿Cómo estás?</span> Hello, my name is Dina. How are you?</p>
          <ReadAloud always parts={[{ text: 'Hola, me llamo Dina. ¿Cómo estás?', lang: 'es' }, { text: 'Hello, my name is Dina. How are you?', lang: 'en' }]} className="mt-2" />
        </div>
      </Sheet>
    </section>
  );
}

/** The teacher's reminders, ticked for a student. */
export function SupportTips({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="grid gap-2" data-testid="support-tips">
      {SUPPORT_TIPS.map((t) => (
        <label key={t.id} className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-terracotta" checked={value.includes(t.id)} onChange={(e) => onChange(e.target.checked ? [...value, t.id] : value.filter((x) => x !== t.id))} data-testid={`tip-${t.id}`} />
          <span>{t.label}</span>
        </label>
      ))}
    </div>
  );
}

/** The ticked reminders as short lines, for the teacher's lesson notes. */
export function tipLabels(ids: string[] | undefined): string[] {
  return (ids ?? []).map((id) => SUPPORT_TIPS.find((t) => t.id === id)?.label).filter((x): x is string => !!x);
}

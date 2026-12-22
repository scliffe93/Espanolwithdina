import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { Empty, PageHeader } from '../components/ui';
import type { Message, Notice } from '../lib/platform/backend';
import { usePlatform, usePlatformQuery, useRefresh } from '../lib/platform/context';
import { browserZone, fmtDateTime, relative } from '../lib/platform/time';
import { unreadChanged, useUnread, dotLabel } from '../lib/platform/unread';
import { MESSAGE_MAX } from '../../supabase/functions/_shared/messages';
import { navigate } from '../lib/router';
import { ColourText, RichEditor } from '../components/ColourText';
import { unmark } from '../lib/textColour';
import { useStore } from '../lib/store';

// ───────────────────────────────────────────────────────────────
// Messages (route 'inbox'), for the teacher and for students.
//   Updates  → what has changed for you (a lesson moved, new homework, an answer to a change), newest first
//   Messages → the conversation between Dina and a student. Dina can tell a student about a change to a
//              lesson and ask them to accept or decline it; the student answers here and Dina is told.
// Both tabs show a red dot until they are opened.
// ───────────────────────────────────────────────────────────────

type Tab = 'updates' | 'messages';

export function Inbox({ params }: { params: URLSearchParams }) {
  const { me, backend } = usePlatform();
  const unread = useUnread();
  const tab: Tab = params.get('tab') === 'updates' ? 'updates' : params.get('tab') === 'messages' ? 'messages' : unread.notices > 0 && unread.messages === 0 ? 'updates' : 'messages';
  if (!me || !backend) return <Empty icon="mail" title="Messages need an account" body="Sign in, or open the demo, to send and read messages." />;
  const teacher = me.role === 'teacher' || me.role === 'admin';
  const studentId = teacher ? params.get('student') ?? '' : me.id;
  const go = (t: Tab) => navigate(`inbox?tab=${t}${teacher && studentId && t === 'messages' ? `&student=${studentId}` : ''}`);
  return (
    <div data-testid="inbox">
      <PageHeader eyebrow="Mensajes · Messages" title="Messages" subtitle={teacher ? 'Write to your students, and see what they have answered.' : 'Write to Dina, and see what has changed.'} />
      <div className="mb-5 inline-flex rounded-2xl bg-white/70 p-1 ring-1 ring-ink/10" role="tablist" aria-label="Messages and updates">
        {(['messages', 'updates'] as Tab[]).map((t) => {
          const n = t === 'messages' ? unread.messages + (unread.asks ?? 0) : unread.notices;
          return (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => go(t)} className={`relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ${tab === t ? 'bg-terracotta text-white' : 'text-ink-soft'}`} data-testid={`inbox-tab-${t}`}>
              <Icon name={t === 'messages' ? 'chat' : 'bell'} size={16} /> {t === 'messages' ? 'Messages' : 'Updates'}
              {n > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white" data-testid={`inbox-dot-${t}`} aria-label={`${n} new`}>{dotLabel(n)}</span>}
            </button>
          );
        })}
      </div>
      {tab === 'updates' ? <Updates /> : teacher && !studentId ? <Conversations byStudent={unread.byStudent ?? {}} /> : <Thread studentId={studentId} teacher={teacher} />}
    </div>
  );
}

/** What has changed: opening the list marks it seen (the dot goes), while each new one stays highlighted this time. */
function Updates() {
  const { backend } = usePlatform();
  const q = usePlatformQuery((b) => b.notices(), []);
  useRefresh(q.reload, 60_000);
  const seen = useRef(false);
  useEffect(() => {
    if (!backend || !q.data || seen.current || !q.data.some((n) => !n.readAt)) return;
    seen.current = true;
    backend.markRead({ notices: true }).then(unreadChanged, () => { seen.current = false; });
  }, [backend, q.data]);
  if (q.error) return <p className="card p-4 text-terracotta-dark" role="alert">{q.error}</p>;
  if (!q.data) return <p className="text-ink-mute">Loading…</p>;
  if (!q.data.length) return <Empty icon="bell" title="Nothing new" body="When a lesson, homework, an invoice or anything else changes for you, it shows here with a red dot." />;
  return (
    <ul className="grid gap-2" data-testid="updates">
      {q.data.map((n: Notice) => (
        <li key={n.id}>
          <button onClick={() => n.url && navigate(n.url)} className={`flex w-full items-start gap-3 rounded-2xl p-3.5 text-left ring-1 ${n.readAt ? 'bg-white/60 ring-ink/5' : 'bg-white ring-terracotta/40'}`} data-testid="update">
            <span className="relative mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-cream-100 text-terracotta"><Icon name="bell" size={18} />{!n.readAt && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-red-600" aria-label="New" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-snug">{n.title}</span>
              {n.body && <span className="block text-sm text-ink-soft">{unmark(n.body)}</span>}
              <span className="block text-xs text-ink-mute">{relative(n.createdAt)}</span>
            </span>
            {n.url && <Icon name="arrowRight" size={16} className="mt-2 shrink-0 text-ink-mute" />}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The teacher's list of students, with how many unread messages each has sent. */
function Conversations({ byStudent }: { byStudent: Record<string, number> }) {
  const people = usePlatformQuery((b) => b.people(), []);
  const all = usePlatformQuery((b) => b.messages(), []);
  useRefresh(all.reload, 60_000);
  const last = useMemo(() => {
    const m = new Map<string, Message>();
    for (const x of all.data ?? []) m.set(x.studentId, x);
    return m;
  }, [all.data]);
  const students = (people.data ?? []).filter((p) => p.role === 'student').sort((a, b) => (last.get(b.id)?.createdAt ?? '').localeCompare(last.get(a.id)?.createdAt ?? '') || a.firstName.localeCompare(b.firstName));
  if (people.error) return <p className="card p-4 text-terracotta-dark" role="alert">{people.error}</p>;
  if (!people.data) return <p className="text-ink-mute">Loading…</p>;
  if (!students.length) return <Empty icon="user" title="No students yet" body="Once you have students, you can write to each of them here." />;
  return (
    <ul className="grid gap-2" data-testid="conversations">
      {students.map((p) => {
        const m = last.get(p.id), n = byStudent[p.id] ?? 0;
        return (
          <li key={p.id}>
            <button onClick={() => navigate(`inbox?tab=messages&student=${p.id}`)} className={`flex w-full items-center gap-3 rounded-2xl p-3.5 text-left ring-1 ${n ? 'bg-white ring-terracotta/40' : 'bg-white/70 ring-ink/5'}`} data-testid="conversation">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-cream-100 font-semibold text-terracotta">{p.firstName.slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{p.firstName}</span>
                <span className="block truncate text-sm text-ink-soft">{m ? `${m.from === 'teacher' ? 'You: ' : ''}${unmark(m.body)}` : 'No messages yet'}</span>
              </span>
              {n > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-red-600 px-1.5 text-xs font-bold text-white" aria-label={`${n} new`}>{dotLabel(n)}</span>}
              {m && <span className="hidden text-xs text-ink-mute sm:block">{relative(m.createdAt)}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** One conversation: the messages, the answers to changes, and a box to write. */
function Thread({ studentId, teacher }: { studentId: string; teacher: boolean }) {
  const { backend, me } = usePlatform();
  const { notify } = useStore();
  const q = usePlatformQuery((b) => b.messages({ studentId }), [studentId]);
  const people = usePlatformQuery((b) => (teacher ? b.people() : Promise.resolve([])), [teacher]);
  useRefresh(q.reload, 30_000);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const name = teacher ? people.data?.find((p) => p.id === studentId)?.firstName ?? 'your student' : 'Dina';
  const list = q.data ?? [];
  // Opening the conversation marks what was sent to you as read.
  const waiting = list.some((m) => !m.readAt && m.from === (teacher ? 'student' : 'teacher'));
  useEffect(() => {
    if (!backend || !waiting) return;
    backend.markRead({ messages: true, studentId }).then(unreadChanged, () => undefined);
  }, [backend, waiting, studentId]);
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [list.length]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!backend || !text.trim()) return;
    setBusy(true); setError(null);
    try {
      await backend.sendMessage({ studentId, body: text });
      setText('');
      q.reload(); unreadChanged();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };
  const answer = async (m: Message, status: 'accepted' | 'declined', note: string) => {
    if (!backend) return;
    try {
      await backend.answerMessage(m.id, status, note);
      notify(status === 'accepted' ? 'Thanks, Dina has been told' : 'Dina has been told you can’t make it', status === 'accepted' ? 'The new time is in your lessons.' : 'She will be in touch to find another time.');
      q.reload(); unreadChanged();
    } catch (err) { setError((err as Error).message); }
  };

  return (
    <div className="grid gap-3" data-testid="thread">
      {teacher && <button className="ctrl w-fit" onClick={() => navigate('inbox?tab=messages')}><Icon name="arrowLeft" size={14} /> All students</button>}
      <h2 className="text-xl font-semibold">{teacher ? `Messages with ${name}` : 'Messages with Dina'}</h2>
      {q.error && <p className="card p-4 text-terracotta-dark" role="alert">{q.error}</p>}
      {!q.data && !q.error && <p className="text-ink-mute">Loading…</p>}
      {q.data && !list.length && <p className="rounded-2xl bg-white/60 p-4 text-ink-soft ring-1 ring-ink/5">No messages yet. {teacher ? `Write to ${name} below.` : 'Write to Dina below: a question, or to say you will be late.'}</p>}
      <ul className="grid gap-2.5" data-testid="messages">
        {list.map((m) => <Bubble key={m.id} m={m} mine={(m.from === 'teacher') === teacher} teacher={teacher} name={name} me={me?.firstName ?? ''} onAnswer={answer} />)}
      </ul>
      <div ref={end} />
      <form onSubmit={send} className="grid gap-2 rounded-2xl bg-white/70 p-2 ring-1 ring-ink/10">
                <div onKeyDownCapture={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); void send(e as unknown as FormEvent); } }}>
          <RichEditor value={text} onChange={setText} placeholder={`Write to ${name}…`} label={`Message to ${name}`} maxLength={MESSAGE_MAX} minHeight={72} testid="message-text" />
        </div>
        {error && <p className="text-sm text-terracotta-dark" role="alert">{error}</p>}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-ink-mute">{teacher ? `${name} is told on their phone if notifications are on.` : 'Dina is told on her phone.'}</span>
          <button type="submit" className="btn-primary" disabled={busy || !text.trim()} data-testid="message-send"><Icon name="mail" size={16} /> {busy ? 'Sending…' : 'Send'}</button>
        </div>
      </form>
    </div>
  );
}

function Bubble({ m, mine, teacher, name, me, onAnswer }: { m: Message; mine: boolean; teacher: boolean; name: string; me: string; onAnswer: (m: Message, status: 'accepted' | 'declined', note: string) => Promise<void> }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const zone = browserZone();
  const a = m.about;
  const go = async (status: 'accepted' | 'declined') => { setBusy(true); try { await onAnswer(m, status, note); } finally { setBusy(false); } };
  const studentName = teacher ? name : me;
  return (
    <li className={`flex ${mine ? 'justify-end' : 'justify-start'}`} data-testid="message">
      <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${mine ? 'bg-terracotta-50 ring-1 ring-terracotta/20' : 'bg-white ring-1 ring-ink/10'}`}>
        {a && (
          <div className="mb-2 rounded-xl bg-cream-100 px-3 py-2 text-sm" data-testid="lesson-change">
            <p className="font-semibold">{a.change === 'moved' ? 'Lesson moved' : a.change === 'cancelled' ? 'Lesson cancelled' : 'Lesson changed'}{a.topic ? `: ${a.topic}` : ''}</p>
            {a.change === 'moved' && a.fromStartsAt
              ? <p><s className="text-ink-mute">{fmtDateTime(a.fromStartsAt, zone)}</s> → <b>{fmtDateTime(a.startsAt, zone)}</b></p>
              : <p className={a.change === 'cancelled' ? 'text-ink-mute line-through' : ''}>{fmtDateTime(a.startsAt, zone)}</p>}
            {a.tz && a.tz !== zone && <p className="text-xs text-ink-mute">Times in your time zone ({zone.split('/').pop()?.replace(/_/g, ' ')}).</p>}
          </div>
        )}
        <p className="whitespace-pre-wrap break-words leading-relaxed"><ColourText text={m.body} /></p>
        <p className="mt-1 text-[11px] text-ink-mute">{mine ? 'You' : name} · {relative(m.createdAt)}{mine && m.readAt ? ' · Seen' : ''}</p>
        {m.ask && m.answer && (
          <p className={`mt-2 rounded-xl px-3 py-2 text-sm font-semibold ${m.answer.status === 'accepted' ? 'bg-olive-50 text-ink' : 'bg-terracotta-50 text-terracotta-dark'}`} data-testid="change-answer">
            <Icon name={m.answer.status === 'accepted' ? 'check' : 'x'} size={14} className="mr-1 inline" />
            {teacher ? `${studentName} ${m.answer.status === 'accepted' ? 'accepted the change' : 'can’t make the change'}` : `You ${m.answer.status === 'accepted' ? 'accepted the change' : 'said you can’t make it'}`}
            {m.answer.note && <span className="block font-normal">“{m.answer.note}”</span>}
          </p>
        )}
        {m.ask && !m.answer && teacher && <p className="mt-2 text-sm text-ink-mute">Waiting for {studentName} to accept or decline.</p>}
        {m.ask && !m.answer && !teacher && (
          <div className="mt-3 grid gap-2" data-testid="change-ask">
            <p className="text-sm font-semibold">Does this work for you?</p>
            <label htmlFor={`note-${m.id}`} className="sr-only">A note for Dina (optional)</label>
            <input id={`note-${m.id}`} className="input" placeholder="A note for Dina (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" disabled={busy} onClick={() => go('accepted')} data-testid="change-accept"><Icon name="check" size={16} /> Accept</button>
              <button className="btn-ghost" disabled={busy} onClick={() => go('declined')} data-testid="change-decline"><Icon name="x" size={16} /> I can’t make it</button>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

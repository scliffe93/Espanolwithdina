import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import type { Message, Notice } from '../lib/platform/backend';
import { usePlatform } from '../lib/platform/context';
import { browserZone, fmtDateTime, relative } from '../lib/platform/time';
import { dotLabel, unreadChanged, useUnread } from '../lib/platform/unread';
import { navigate } from '../lib/router';
import { ColourText, RichEditor } from './ColourText';
import { unmark } from '../lib/textColour';
import { useStore } from '../lib/store';

// ───────────────────────────────────────────────────────────────
// Notifications in the corner: the bell opens a panel with what has changed, plainly.
//   1. Lesson changes waiting for an answer: what it was, what it is now, and Accept / I can't make it / Write to Dina.
//   2. New messages, each with Reply.
//   3. Everything else that changed (homework, feedback, invoices…), each leading to its page.
// A banner across the top of every page stays until a change has been answered. What was shown is marked seen when
// the panel closes, so it stays highlighted while it is open.
// ───────────────────────────────────────────────────────────────

const OPEN_EVENT = 'lwd-open-notifications';
export const openNotifications = () => { try { window.dispatchEvent(new Event(OPEN_EVENT)); } catch { /* not in a browser */ } };

/** The bell, with the count. `corner` puts it in the top corner of the page on a computer; otherwise it sits in the phone's top bar. */
export function NotificationBell({ corner }: { corner?: boolean }) {
  const unread = useUnread();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // The banner opens whichever bell is showing (the phone's, or the one in the corner on a computer).
  useEffect(() => { const on = () => { if (box.current && getComputedStyle(box.current).display !== 'none') setOpen(true); }; window.addEventListener(OPEN_EVENT, on); return () => window.removeEventListener(OPEN_EVENT, on); }, []);
  const n = unread.total;
  return (
    <div ref={box} className={corner ? 'fixed right-6 top-4 z-40 hidden lg:block' : 'shrink-0 lg:hidden'}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog" className={`relative grid h-10 w-10 place-items-center rounded-full bg-white text-ink-soft shadow-soft ring-1 ring-ink/10 ${n ? 'text-terracotta ring-terracotta/40' : ''} ${(unread.asks ?? 0) > 0 ? 'animate-pulse' : ''}`} aria-label={n ? `Notifications: ${n} new` : 'Notifications'} data-testid={corner ? 'bell-corner' : 'bell'}>
        <Icon name="bell" size={19} />
        {n > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white" data-testid={corner ? 'bell-corner-dot' : 'bell-dot'}>{dotLabel(n)}</span>}
      </button>
      {open && createPortal(<Panel onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}

/** Across the top of every page while a lesson change waits for the student's answer. */
export function ChangeBanner() {
  const { me } = usePlatform();
  const unread = useUnread();
  const asks = unread.asks ?? 0;
  if (!me || me.role !== 'student' || !asks) return null;
  return (
    <button onClick={openNotifications} className="mb-5 flex w-full items-center gap-3 rounded-2xl bg-saffron p-4 text-left text-ink shadow-soft ring-2 ring-ink/10" data-testid="change-banner">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-terracotta"><Icon name="calendar" size={20} /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Dina has changed {asks === 1 ? 'a lesson' : `${asks} lessons`}. Please answer.</span>
        <span className="block text-sm">See what changed, then accept, say you can’t make it, or write to her.</span>
      </span>
      <span className="btn-dark shrink-0 !px-4 !py-2 !text-sm">See the change</span>
    </button>
  );
}

function Panel({ onClose }: { onClose: () => void }) {
  const { backend, me } = usePlatform();
  const teacher = me?.role === 'teacher' || me?.role === 'admin';
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!backend) return;
    Promise.all([backend.messages(), backend.notices()]).then(([m, n]) => { setMessages(m); setNotices(n); setError(null); }, (e) => setError((e as Error).message));
  }, [backend]);
  useEffect(load, [load]);

  const mineToRead = (m: Message) => !m.readAt && m.from === (teacher ? 'student' : 'teacher');
  const asks = teacher ? [] : (messages ?? []).filter((m) => m.from === 'teacher' && m.ask && !m.answer);
  const newMessages = (messages ?? []).filter((m) => mineToRead(m) && !(m.ask && !m.answer)).reverse();
  // A lesson change waiting for an answer is already shown as a card, so its "Lesson moved" line is left out.
  const covered = new Set(asks.map((m) => m.about && `bk-${m.about.bookingId}`).filter(Boolean));
  const unreadNotices = (notices ?? []).filter((n) => !n.readAt);
  const newNotices = unreadNotices.filter((n) => !covered.has(n.tag));
  const earlier = (notices ?? []).filter((n) => n.readAt && !covered.has(n.tag)).slice(0, 4);

  // Closing marks what was shown as seen: every update, and the conversations whose messages were listed.
  const close = useCallback(() => {
    onClose();
    if (!backend) return;
    const jobs: Promise<unknown>[] = [];
    if (unreadNotices.length) jobs.push(backend.markRead({ notices: true }));
    for (const sid of new Set(newMessages.map((m) => m.studentId))) jobs.push(backend.markRead({ messages: true, studentId: sid }));
    if (jobs.length) Promise.allSettled(jobs).then(unreadChanged);
  }, [backend, onClose, unreadNotices.length, newMessages]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [close]);
  const go = (url: string) => { close(); navigate(url); };
  const nothing = messages && notices && !asks.length && !newMessages.length && !newNotices.length;

  return (
    <>
      <div className="fixed inset-0 z-40 bg-ink/20 lg:bg-transparent" onClick={close} aria-hidden />
      <section role="dialog" aria-label="Notifications" className="fixed inset-x-3 top-16 z-50 max-h-[78vh] overflow-y-auto rounded-3xl bg-cream p-4 shadow-lift ring-1 ring-ink/10 sm:left-auto sm:right-4 sm:w-[440px] lg:right-6 lg:top-16" data-testid="notifications">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold">What’s new</h2>
          <button className="grid h-9 w-9 place-items-center rounded-full bg-white ring-1 ring-ink/10" onClick={close} aria-label="Close"><Icon name="x" size={16} /></button>
        </div>
        {error && <p className="rounded-2xl bg-terracotta-50 p-3 text-sm text-terracotta-dark" role="alert">{error}</p>}
        {!error && (!messages || !notices) && <p className="text-sm text-ink-mute">Loading…</p>}
        {asks.length > 0 && (
          <div className="grid gap-3" data-testid="notif-asks">
            <p className="eyebrow !text-terracotta">Needs your answer</p>
            {asks.map((m) => <ChangeCard key={m.id} m={m} onDone={load} />)}
          </div>
        )}
        {newMessages.length > 0 && (
          <div className="mt-4 grid gap-2" data-testid="notif-messages">
            <p className="eyebrow">New messages</p>
            {newMessages.map((m) => <MessageCard key={m.id} m={m} teacher={teacher} onOpen={() => go(teacher ? `inbox?tab=messages&student=${m.studentId}` : 'inbox?tab=messages')} />)}
          </div>
        )}
        {newNotices.length > 0 && (
          <div className="mt-4 grid gap-2" data-testid="notif-changes">
            <p className="eyebrow">What’s changed</p>
            {newNotices.map((n) => <NoticeRow key={n.id} n={n} fresh onOpen={() => n.url && go(n.url.replace(/^#\/?/, ''))} />)}
          </div>
        )}
        {nothing && <p className="rounded-2xl bg-white/70 p-4 text-center text-ink-soft" data-testid="notif-empty"><Icon name="check" size={16} className="mr-1 inline text-olive" />You’re up to date.</p>}
        {earlier.length > 0 && (
          <div className="mt-4 grid gap-1.5">
            <p className="eyebrow">Earlier</p>
            {earlier.map((n) => <NoticeRow key={n.id} n={n} onOpen={() => n.url && go(n.url.replace(/^#\/?/, ''))} />)}
          </div>
        )}
        <button className="ctrl mt-4 w-full justify-center" onClick={() => go('inbox')} data-testid="notif-all"><Icon name="chat" size={14} /> All messages and updates</button>
      </section>
    </>
  );
}

/** A lesson change, as plainly as possible: what it was, what it is now, and the three answers. */
function ChangeCard({ m, onDone }: { m: Message; onDone: () => void }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const [mode, setMode] = useState<'decline' | 'write' | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const a = m.about;
  const zone = browserZone();
  const act = async (fn: () => Promise<unknown>, title: string, body: string) => {
    setBusy(true); setError(null);
    try { await fn(); notify(title, body); setMode(null); setText(''); unreadChanged(); onDone(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const accept = () => backend && act(() => backend.answerMessage(m.id, 'accepted'), 'Thanks, Dina has been told', 'The new time is in your lessons.');
  const decline = () => backend && act(() => backend.answerMessage(m.id, 'declined', text), 'Dina has been told you can’t make it', 'She will be in touch to find another time.');
  const write = () => backend && text.trim() && act(() => backend.sendMessage({ body: text }), 'Message sent to Dina', 'Your answer to the change is still waiting below.');
  return (
    <article className="rounded-2xl bg-white p-4 ring-2 ring-terracotta/50" data-testid="notif-change">
      <p className="flex items-center gap-2 font-semibold text-terracotta-dark"><Icon name="calendar" size={18} /> {a?.change === 'moved' ? 'Dina has moved your lesson' : a?.change === 'cancelled' ? 'Dina has cancelled your lesson' : 'Dina has changed your lesson'}</p>
      {a?.topic && <p className="mt-0.5 text-sm text-ink-soft">{a.topic}</p>}
      {a && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5" data-testid="notif-was-now">
          {a.fromStartsAt && <><dt className="text-xs font-bold uppercase tracking-wider text-ink-mute">Was</dt><dd className="text-ink-mute line-through">{fmtDateTime(a.fromStartsAt, zone)}</dd></>}
          <dt className="text-xs font-bold uppercase tracking-wider text-olive">{a.change === 'cancelled' ? 'Lesson' : 'Now'}</dt>
          <dd className={`rounded-lg px-2 py-1 text-lg font-bold ${a.change === 'cancelled' ? 'bg-terracotta-50 text-terracotta-dark line-through' : 'bg-olive-50 text-ink'}`} data-testid="notif-now">{fmtDateTime(a.startsAt, zone)}</dd>
        </dl>
      )}
      {a?.tz && a.tz !== zone && <p className="mt-1 text-xs text-ink-mute">Times in your time zone ({zone.split('/').pop()?.replace(/_/g, ' ')}).</p>}
      <p className="mt-3 whitespace-pre-wrap rounded-xl bg-cream-100 px-3 py-2 text-sm"><b>Dina:</b> <ColourText text={m.body} /></p>
      {error && <p className="mt-2 text-sm text-terracotta-dark" role="alert">{error}</p>}
      {mode === null && (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <button className="btn-primary justify-center" disabled={busy} onClick={accept} data-testid="notif-accept"><Icon name="check" size={16} /> Accept</button>
          <button className="btn-ghost justify-center" disabled={busy} onClick={() => setMode('decline')} data-testid="notif-decline"><Icon name="x" size={16} /> I can’t make it</button>
          <button className="btn-ghost justify-center" disabled={busy} onClick={() => setMode('write')} data-testid="notif-write"><Icon name="mail" size={16} /> Write to Dina</button>
        </div>
      )}
      {mode && (
        <div className="mt-3 grid gap-2">
          <label htmlFor={`nt-${m.id}`} className="text-sm font-semibold">{mode === 'decline' ? 'A note for Dina (optional)' : 'Your message to Dina'}</label>
          <textarea id={`nt-${m.id}`} className="input min-h-[72px]" value={text} onChange={(e) => setText(e.target.value)} maxLength={mode === 'decline' ? 300 : 2000} placeholder={mode === 'decline' ? 'e.g. I work that day. Could we do Friday?' : 'e.g. Could we make it an hour later?'} data-testid="notif-text" autoFocus />
          <div className="flex flex-wrap gap-2">
            {mode === 'decline'
              ? <button className="btn-primary" disabled={busy} onClick={decline} data-testid="notif-decline-send">Tell Dina I can’t make it</button>
              : <button className="btn-primary" disabled={busy || !text.trim()} onClick={write} data-testid="notif-write-send"><Icon name="mail" size={16} /> Send</button>}
            <button className="btn-ghost" disabled={busy} onClick={() => { setMode(null); setText(''); }}>Back</button>
          </div>
        </div>
      )}
    </article>
  );
}

function MessageCard({ m, teacher, onOpen }: { m: Message; teacher: boolean; onOpen: () => void }) {
  const { backend, me } = usePlatform();
  const { notify } = useStore();
  const [reply, setReply] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => { if (teacher && backend) backend.people().then((ps) => setNames(Object.fromEntries(ps.map((p) => [p.id, p.firstName]))), () => undefined); }, [teacher, backend]);
  const who = teacher ? names[m.studentId] ?? 'Your student' : 'Dina';
  const a = m.about;
  const send = async () => {
    if (!backend || !reply?.trim()) return;
    setBusy(true);
    try { await backend.sendMessage({ studentId: teacher ? m.studentId : me?.id, body: reply }); notify(`Message sent to ${who}`, reply.slice(0, 60)); setReply(null); unreadChanged(); }
    catch (e) { notify('The message didn’t send', (e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <article className="rounded-2xl bg-white p-3 ring-1 ring-terracotta/30" data-testid="notif-message">
      <p className="flex items-center gap-2 text-sm"><span className="h-2 w-2 rounded-full bg-red-600" aria-label="New" /><b>{a ? `${who} changed a lesson` : `Message from ${who}`}</b><span className="ml-auto text-xs text-ink-mute">{relative(m.createdAt)}</span></p>
      {a && <p className="mt-1 text-sm">{a.change === 'cancelled' ? <><b>Cancelled:</b> <s>{fmtDateTime(a.startsAt, browserZone())}</s></> : <>{a.fromStartsAt && <><s className="text-ink-mute">{fmtDateTime(a.fromStartsAt, browserZone())}</s> → </>}<b>{fmtDateTime(a.startsAt, browserZone())}</b></>}</p>}
      <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-sm"><ColourText text={m.body} /></p>
      {reply === null ? (
        <div className="mt-2 flex gap-2">
          <button className="ctrl" onClick={() => setReply('')} data-testid="notif-reply"><Icon name="mail" size={14} /> Reply</button>
          <button className="ctrl" onClick={onOpen}>Open the conversation</button>
        </div>
      ) : (
        <div className="mt-2 grid gap-2">
          <RichEditor value={reply} onChange={setReply} placeholder={`Write to ${who}…`} label={`Reply to ${who}`} maxLength={2000} minHeight={64} testid="notif-reply-text" />
          <div className="flex gap-2"><button className="btn-primary !py-2" disabled={busy || !reply.trim()} onClick={send} data-testid="notif-reply-send">Send</button><button className="btn-ghost !py-2" onClick={() => setReply(null)}>Cancel</button></div>
        </div>
      )}
    </article>
  );
}

function NoticeRow({ n, fresh, onOpen }: { n: Notice; fresh?: boolean; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className={`flex w-full items-start gap-3 rounded-2xl p-3 text-left ring-1 ${fresh ? 'bg-white ring-terracotta/30' : 'bg-white/50 ring-ink/5'}`} data-testid="notif-change-row">
      <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${fresh ? 'bg-red-600' : 'bg-ink/15'}`} aria-label={fresh ? 'New' : undefined} />
      <span className="min-w-0 flex-1">
        <span className={`block leading-snug ${fresh ? 'font-semibold' : 'text-ink-soft'}`}>{n.title}</span>
        {n.body && <span className="block text-sm text-ink-soft">{unmark(n.body)}</span>}
        <span className="block text-xs text-ink-mute">{relative(n.createdAt)}</span>
      </span>
      {n.url && <Icon name="arrowRight" size={16} className="mt-1 shrink-0 text-ink-mute" />}
    </button>
  );
}

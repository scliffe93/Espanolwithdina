import { Pic } from '../components/WordPic';
import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/ui';
import { PICTURE_TOPICS, PICTURE_TOPIC_BY_ID, type PictureTopic } from '../data/wordBank';
import { VOCAB_BY_ID } from '../data/vocab';
import { REQUEST_WHAT_LABEL, type ContentRequest, type RequestWhat } from '../../supabase/functions/_shared/contentRequests';
import { usePlatform, usePlatformQuery } from '../lib/platform/context';
import { relative } from '../lib/platform/time';
import { useStore } from '../lib/store';

// ───────────────────────────────────────────────────────────────
// The teacher's side of the picture word bank: she sees it as her students do, and asks for words or pictures to be
// added or taken out (for everyone, or with particular students in mind). The requests go to the app's owner, who
// makes the change; the administrator marks each one done or declined here, and the teacher is told.
// ───────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<ContentRequest['status'], string> = { open: 'Waiting', done: 'Done', declined: 'Not done', withdrawn: 'Withdrawn' };
const STATUS_TONE: Record<ContentRequest['status'], string> = { open: 'bg-saffron-50 text-ink', done: 'bg-olive-50 text-ink', declined: 'bg-terracotta-50 text-terracotta-dark', withdrawn: 'bg-cream-100 text-ink-mute' };

/** Shown to the teacher at the top of the word bank: what this page is, and her requests. */
export function TeacherWordsBar({ topic }: { topic?: PictureTopic }) {
  const { me, backend, bump } = usePlatform();
  const teacher = me?.role === 'teacher' || me?.role === 'admin';
  const [asking, setAsking] = useState<RequestWhat | null>(null);
  const list = usePlatformQuery((b) => (teacher ? b.contentRequests() : Promise.resolve([] as ContentRequest[])), [teacher]);
  if (!teacher || !backend) return null;
  const mine = (list.data ?? []).filter((r) => !topic || r.topicId === topic.id);
  const open = mine.filter((r) => r.status === 'open');
  return (
    <section className="mb-5 rounded-2xl bg-azul-50 p-4 ring-1 ring-azul/15" data-testid="teacher-words">
      <p className="font-semibold"><Icon name="eye" size={16} className="mr-1 inline" /> You’re seeing {topic ? 'this topic' : 'the picture word bank'} as your students do.</p>
      <p className="mt-1 text-sm text-ink-soft">Missing a word your students need, or one they shouldn’t have? Ask for it. Requests are checked every morning: new words go in with their pictures, and you’re told when it’s done.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-primary !py-2 !text-sm" onClick={() => setAsking('add-words')} data-testid="ask-add"><Icon name="plus" size={16} /> Ask to add words</button>
        {topic && <button className="btn-ghost !py-2 !text-sm" onClick={() => setAsking('remove-words')} data-testid="ask-remove"><Icon name="x" size={16} /> Ask to take words out</button>}
        {!topic && <button className="btn-ghost !py-2 !text-sm" onClick={() => setAsking('new-topic')} data-testid="ask-topic"><Icon name="sparkle" size={16} /> Ask for a new topic</button>}
      </div>
      {mine.length > 0 && (
        <details className="mt-3" open={open.length > 0}>
          <summary className="cursor-pointer text-sm font-semibold">{me?.role === 'admin' ? 'Requests' : 'Your requests'} · {open.length} waiting{mine.length > open.length ? `, ${mine.length - open.length} closed` : ''}</summary>
          <ul className="mt-2 grid gap-2" data-testid="word-requests">
            {mine.map((r) => <RequestItem key={r.id} r={r} admin={me?.role === 'admin'} mine={r.teacherId === me?.id} onChanged={() => { list.reload(); bump(); }} />)}
          </ul>
        </details>
      )}
      <RequestSheet what={asking} topic={topic} onClose={() => setAsking(null)} onSaved={() => { setAsking(null); list.reload(); }} />
    </section>
  );
}

function RequestItem({ r, admin, mine, onChanged }: { r: ContentRequest; admin: boolean; mine: boolean; onChanged: () => void }) {
  const { backend } = usePlatform();
  const people = usePlatformQuery((b) => b.people(), []);
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = async (patch: Partial<ContentRequest>) => {
    if (!backend) return;
    try { setError(null); await backend.saveContentRequest({ ...r, ...patch }); onChanged(); } catch (e) { setError((e as Error).message); }
  };
  const topic = r.topicId ? PICTURE_TOPIC_BY_ID[r.topicId] : undefined;
  const names = (r.forStudentIds ?? []).map((id) => people.data?.find((p) => p.id === id)?.firstName).filter(Boolean);
  return (
    <li className="rounded-xl bg-white p-3 text-sm ring-1 ring-ink/5" data-testid="word-request" data-status={r.status}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
        <b>{REQUEST_WHAT_LABEL[r.what]}</b>
        {topic && <span className="text-ink-soft">· {topic.pic} {topic.title}</span>}
        <span className="ml-auto text-xs text-ink-mute">{relative(r.createdAt)}</span>
      </div>
      {r.wordIds?.length ? <p className="mt-1" lang="es">{r.wordIds.map((id) => VOCAB_BY_ID[id]?.es ?? id).join(', ')}</p> : null}
      {r.words && <p className="mt-1 whitespace-pre-wrap" lang="es">{r.words}</p>}
      {r.note && <p className="mt-1 text-ink-soft">{r.note}</p>}
      {names.length > 0 && <p className="mt-1 text-xs text-ink-mute">For {names.join(', ')}</p>}
      {r.reply && <p className="mt-1 rounded-lg bg-cream-100 px-2 py-1"><b>Reply:</b> {r.reply}</p>}
      {error && <p className="mt-1 text-terracotta-dark" role="alert">{error}</p>}
      {r.status === 'open' && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {admin && <input className="input !py-1.5 text-sm" placeholder="Reply (optional)" value={reply} onChange={(e) => setReply(e.target.value)} aria-label="Reply" />}
          {admin && <button className="ctrl" onClick={() => save({ status: 'done', reply })} data-testid="request-done"><Icon name="check" size={14} /> Mark done</button>}
          {admin && <button className="ctrl" onClick={() => save({ status: 'declined', reply })}>Decline</button>}
          {mine && <button className="ctrl" onClick={() => save({ status: 'withdrawn' })} data-testid="request-withdraw">Withdraw</button>}
        </div>
      )}
    </li>
  );
}

function RequestSheet({ what, topic, onClose, onSaved }: { what: RequestWhat | null; topic?: PictureTopic; onClose: () => void; onSaved: () => void }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const people = usePlatformQuery((b) => b.people(), []);
  const [topicId, setTopicId] = useState(topic?.id ?? '');
  const [words, setWords] = useState('');
  const [wordIds, setWordIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [forIds, setForIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reset = () => { setWords(''); setWordIds([]); setNote(''); setForIds([]); setError(null); };
  const students = (people.data ?? []).filter((p) => p.role === 'student');
  const t = topicId ? PICTURE_TOPIC_BY_ID[topicId] : undefined;
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const send = async () => {
    if (!backend || !what) return;
    setBusy(true); setError(null);
    try {
      await backend.saveContentRequest({ what, topicId: what === 'new-topic' ? undefined : topicId || undefined, words, wordIds, note, forStudentIds: forIds });
      notify('Request sent', 'You’ll be told when it’s done.');
      reset(); onSaved();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Sheet open={!!what} onClose={() => { reset(); onClose(); }} title={what ? REQUEST_WHAT_LABEL[what] : 'Ask for a change'}>
      <div className="grid gap-3" data-testid="request-form">
        {what !== 'new-topic' && (
          <label className="grid gap-1 text-sm font-semibold">Topic
            <select className="input" value={topicId} onChange={(e) => { setTopicId(e.target.value); setWordIds([]); }} data-testid="request-topic">
              <option value="">Any topic, or a new one</option>
              {PICTURE_TOPICS.map((x) => <option key={x.id} value={x.id}>{x.pic} {x.title}</option>)}
            </select>
          </label>
        )}
        {what === 'remove-words' && t && (
          <fieldset className="grid gap-1 text-sm">
            <legend className="mb-1 font-semibold">Which words should come out?</legend>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
              {t.ids.map((id) => { const v = VOCAB_BY_ID[id]; return v ? <label key={id} className="flex items-center gap-2 rounded-lg bg-white px-2 py-1.5 ring-1 ring-ink/10"><input type="checkbox" checked={wordIds.includes(id)} onChange={() => setWordIds(toggle(wordIds, id))} data-testid="request-word" /><Pic pic={v.pic ?? ''} en={v.en} className="text-xl" decorative /> <span lang="es">{v.es}</span></label> : null; })}
            </div>
          </fieldset>
        )}
        {what !== 'remove-words' && (
          <label className="grid gap-1 text-sm font-semibold">{what === 'new-topic' ? 'The topic and its words' : 'The words you would like'}
            <textarea className="input min-h-[110px] font-normal" placeholder={what === 'new-topic' ? 'At the doctor’s\nel médico – the doctor\nla receta – the prescription' : 'One per line, with the English\nel cuchillo – the knife'} value={words} onChange={(e) => setWords(e.target.value)} maxLength={2000} data-testid="request-words" />
            <span className="text-xs font-normal text-ink-mute">Write the article (el, la) if you can. A picture is found for each word.</span>
          </label>
        )}
        <label className="grid gap-1 text-sm font-semibold">Why, or anything else (optional)
          <textarea className="input min-h-[64px] font-normal" placeholder="e.g. Sam is cooking with his host family next week." value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} data-testid="request-note" />
        </label>
        {students.length > 0 && (
          <fieldset className="text-sm">
            <legend className="mb-1 font-semibold">For particular students? (optional)</legend>
            <div className="flex flex-wrap gap-2">
              {students.map((p) => <label key={p.id} className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 ring-1 ring-ink/10"><input type="checkbox" checked={forIds.includes(p.id)} onChange={() => setForIds(toggle(forIds, p.id))} /> {p.firstName}</label>)}
            </div>
          </fieldset>
        )}
        {error && <p className="text-sm text-terracotta-dark" role="alert">{error}</p>}
        <button className="btn-primary" disabled={busy} onClick={send} data-testid="request-send"><Icon name="send" size={16} /> {busy ? 'Sending…' : 'Send the request'}</button>
      </div>
    </Sheet>
  );
}

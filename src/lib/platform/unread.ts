import { useCallback, useEffect, useState } from 'react';
import type { Unread } from './backend';
import { usePlatform, useRefresh } from './context';

// The red dot: how many updates and messages are waiting for the person signed in. Checked every minute while the
// app is open and in view, and straight away when something is marked read on this device.

const EVENT = 'lwd-unread';
/** Tell every red dot on the page to check again (after marking something read or sending). */
export const unreadChanged = () => { try { window.dispatchEvent(new Event(EVENT)); } catch { /* not in a browser */ } };

export function useUnread(): Unread & { total: number } {
  const { backend, version } = usePlatform();
  const [u, setU] = useState<Unread>({ notices: 0, messages: 0 });
  const check = useCallback(() => {
    if (!backend) { setU({ notices: 0, messages: 0 }); return; }
    // An older server without messages answers with an error: no dot rather than a broken page.
    backend.unread().then(setU, () => setU({ notices: 0, messages: 0 }));
  }, [backend]);
  useEffect(() => { check(); }, [check, version]);
  useEffect(() => { window.addEventListener(EVENT, check); return () => window.removeEventListener(EVENT, check); }, [check]);
  useRefresh(check, 60_000);
  return { ...u, total: u.notices + u.messages + (u.asks ?? 0) };
}

/** A small red dot with the count, for a nav item or a button. */
export function dotLabel(n: number) { return n > 9 ? '9+' : String(n); }

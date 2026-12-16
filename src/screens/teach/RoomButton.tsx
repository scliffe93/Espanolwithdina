import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { usePlatform } from '../../lib/platform/context';
import { openRoom } from '../../lib/platform/bookingRoom';
import type { Booking } from '../../lib/platform/types';
import { navigate } from '../../lib/router';

/** Opens the booked lesson's own room: the planned lesson for that day, or a blank one with the whiteboard. */
export function RoomButton({ b, name, className = 'ctrl' }: { b: Booking; name: string; className?: string }) {
  const { backend } = usePlatform();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (b.status === 'cancelled' || !backend) return null;
  const go = async () => {
    setBusy(true); setError(null);
    try { navigate(`teach/room/${await openRoom(backend, b, name)}`); }
    catch (e) { setError(e instanceof Error ? e.message : 'The lesson room could not be opened.'); setBusy(false); }
  };
  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={go} data-testid="booking-room"><Icon name="video" size={14} /> {busy ? 'Opening…' : 'Lesson room'}</button>
      {error && <span className="text-xs text-terracotta-dark" role="alert">{error}</span>}
    </>
  );
}

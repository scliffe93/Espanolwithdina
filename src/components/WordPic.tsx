import { artOf } from '../data/wordArt';

/**
 * A picture word's picture: an emoji, or one of the drawings in data/wordArt.ts ("art:<name>"). A drawing is sized
 * like the emoji would be (1em, set by the text size class), so the two sit side by side.
 */
export function Pic({ pic, en, className = 'text-6xl', decorative = false, testid }: { pic: string; en: string; className?: string; decorative?: boolean; testid?: string }) {
  const art = artOf(pic);
  const label = { ...(decorative ? { 'aria-hidden': true as const } : { role: 'img', 'aria-label': en }), ...(testid ? { 'data-testid': testid } : {}) };
  if (art) return <span {...label} className={`inline-block select-none leading-none ${className}`} data-pic={pic}><svg viewBox="0 0 100 100" width="1em" height="1em" style={{ display: 'block' }} dangerouslySetInnerHTML={{ __html: art }} /></span>;
  return <span {...label} className={`inline-block select-none leading-none ${className}`}>{pic}</span>;
}

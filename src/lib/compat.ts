/**
 * Small stand-ins for browser features older iPhones lack. The guest page runs on whatever phone a guest has,
 * so a missing feature must leave that part plain, never break the page.
 */

/** Listens to a media query; iOS 13 and older only know the old addListener. Returns the way to stop. */
export function onMedia(mq: MediaQueryList, fn: () => void): () => void {
  if (typeof mq.addEventListener === 'function') { mq.addEventListener('change', fn); return () => mq.removeEventListener('change', fn); }
  mq.addListener(fn); return () => mq.removeListener(fn);
}

/** Watches an element's size (iOS 13.4+); without it, follows the window instead. */
export function watchSize(el: Element, fn: () => void): () => void {
  if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => fn()); ro.observe(el); return () => ro.disconnect(); }
  window.addEventListener('resize', fn); return () => window.removeEventListener('resize', fn);
}

/** Tells when an element comes into view (iOS 12.2+); without it, it is treated as in view at once. */
export function whenSeen(el: Element, fn: (seen: boolean) => void, opts?: IntersectionObserverInit): () => void {
  if (typeof IntersectionObserver === 'undefined') { fn(true); return () => {}; }
  const io = new IntersectionObserver(([e]) => fn(e.isIntersecting), opts); io.observe(el); return () => io.disconnect();
}

/** A random id (randomUUID needs iOS 15.4). */
export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = new Uint8Array(16); crypto.getRandomValues(b); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

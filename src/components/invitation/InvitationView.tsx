'use client';
import { watchSize } from '@/lib/compat';
import { shortLink } from '@/lib/templates';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { PublicInvitation, TextStyle, Design } from '@/lib/types';
import { DEFAULT_HERO, isBookLaunch, isDark, resolveDesign } from '@/lib/defaults';
import { Book3D, Embers, Journey } from './BookParts';
import { fontStack, fontsHref } from '@/lib/fonts';
import { dateParts } from '@/lib/hebrew-date';
import { googleCalendarUrl } from '@/lib/calendar';
import { intlPhone } from '@/lib/phone';
import { safeHttpUrl } from '@/lib/validation';
import Particles from './Particles';
import RsvpSheet, { type Answer, type RsvpResult } from './RsvpSheet';
import { useDialogFocus } from '@/lib/dialog';
import { eventStart } from '@/lib/when';
import { ornamentLottie, sparkleLottie } from './lotties';
import { PlaceGallery } from './Galleries';
import { IMG, img } from '@/lib/img';

const Lottie = dynamic(() => import('lottie-react'), { ssr: false });
const VenueMap = dynamic(() => import('./VenueMap'), { ssr: false });

type Props = {
  data: PublicInvitation; token?: string | null;
  /** editor preview: no RSVP submission, no fixed elements */
  preview?: boolean;
  /** bump to replay the celebration (editor) */
  celebrateKey?: number;
  /** test mode: the whole journey works, nothing is saved or counted */
  test?: boolean;
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : 1));
const css = (s: TextStyle): React.CSSProperties => ({
  fontFamily: fontStack(s.font), fontSize: `calc(${s.size}px * var(--inv-scale, 1))`, fontWeight: s.weight, letterSpacing: `${s.spacing}em`,
  lineHeight: s.lineHeight, textAlign: s.align, color: s.color, margin: 0,
});

function Reveal({ on, children, delay = 0 }: { on: boolean; children: React.ReactNode; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!on || !ref.current) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; } // very old phones: everything simply shows
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [on]);
  if (!on) return <div>{children}</div>;
  return <div ref={ref} className={`reveal${seen ? ' in' : ''}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

/** Another site shown inside the invitation. It can take a few seconds to arrive, so the wait is said out loud. */
/**
 * The venue's own site, shown over the invitation. It is kept in the page once it has started loading, hidden until asked for:
 * a site that takes seconds to answer can be fetched ahead of the tap, and opening it a second time costs nothing.
 * The frame is shown from the first moment, so the site appears as it arrives instead of after its last picture.
 */
function SitePanel({ src, title, open, onClose }: { src: string; title: string; open: boolean; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useDialogFocus(box, open);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  return (
    <div className={`sheet-back site-panel${open ? '' : ' is-away'}`} aria-hidden={!open} data-testid="site-panel" data-open={open} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className="sheet" role="dialog" aria-modal="true" aria-label={title} dir="rtl">
        <div className="site-head"><h2 className="sheet-title">{title}</h2><button type="button" className="sheet-x" aria-label="סגירה" tabIndex={open ? 0 : -1} onClick={onClose}>×</button></div>
        <div className="inv-site" data-ready={ready}>
          {!ready && <p className="inv-site-wait" role="status"><span className="inv-site-spin" aria-hidden="true" />טוענים את האתר…</p>}
          <iframe title={title} src={src} tabIndex={open ? 0 : -1} referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" onLoad={() => setReady(true)} />
        </div>
        <a className="inv-btn ghost" style={{ marginTop: 10 }} tabIndex={open ? 0 : -1} href={src} target="_blank" rel="noopener noreferrer">פתיחת האתר בלשונית חדשה</a>
      </div>
    </div>
  );
}

/** The small picture between the photo and the names. Drawn in the invitation's own colour, and it moves a little. */
export const EMBLEMS: { key: Design['emblem']; label: string }[] = [
  { key: 'pacifier', label: 'מוצץ' }, { key: 'stroller', label: 'עגלה' }, { key: 'bottle', label: 'בקבוק' }, { key: 'balloon', label: 'בלון' }, { key: 'crown', label: 'כתר' },
  { key: 'moon', label: 'ירח' }, { key: 'gift', label: 'מתנה' }, { key: 'heart', label: 'לב' }, { key: 'star', label: 'כוכב' }, { key: 'book', label: 'ספר' }, { key: 'quill', label: 'נוצת כתיבה' }, { key: 'none', label: 'בלי' },
];
/** Each drawing fills its square to the same degree, so one size means the same for all of them. */
const EMBLEM_BOX: Partial<Record<Design['emblem'], string>> = { pacifier: '7 5 50 54', stroller: '6 6 52 52', bottle: '5 4 54 54', balloon: '5 5 54 54', gift: '4 5 56 56' };
export function Emblem({ kind }: { kind: Design['emblem'] }) {
  if (kind === 'none') return null;
  const common = { width: 64, height: 64, viewBox: EMBLEM_BOX[kind] ?? '0 0 64 64', fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <span className={`inv-emblem inv-emblem--${kind}`} aria-hidden="true" data-testid="emblem">
      {kind === 'pacifier' && (
        <svg {...common}>
          <g className="em-ring"><circle cx="32" cy="47" r="9" /></g>
          <path d="M14 30c0-5 8-9 18-9s18 4 18 9-8 9-18 9-18-4-18-9Z" fill="currentColor" fillOpacity=".14" />
          <path d="M26 21c-1-8 1-13 6-13s7 5 6 13" fill="currentColor" fillOpacity=".14" />
          <circle cx="32" cy="30" r="2.4" fill="currentColor" stroke="none" />
        </svg>
      )}
      {kind === 'stroller' && (
        <svg {...common}>
          <path d="M12 14h6l6 22h22" /><path d="M24 36a16 16 0 0 0 28-10H21" fill="currentColor" fillOpacity=".14" /><path d="M36 26V10a16 16 0 0 1 16 16" />
          <g className="em-wheel"><circle cx="27" cy="50" r="5" /></g><g className="em-wheel"><circle cx="47" cy="50" r="5" /></g>
        </svg>
      )}
      {kind === 'bottle' && (
        <svg {...common}>
          <path d="M28 14c0-4 2-7 4-7s4 3 4 7" /><path d="M24 14h16v6H24z" fill="currentColor" fillOpacity=".14" />
          <path d="M25 20h14c3 3 4 6 4 10v20a5 5 0 0 1-5 5H26a5 5 0 0 1-5-5V30c0-4 1-7 4-10Z" fill="currentColor" fillOpacity=".14" /><path d="M21 35h7M21 43h7" />
        </svg>
      )}
      {kind === 'balloon' && (
        <svg {...common}>
          <path d="M32 8c9 0 15 7 15 16s-7 18-15 18-15-9-15-18S23 8 32 8Z" fill="currentColor" fillOpacity=".14" /><path d="m29 42 3 4 3-4" /><path d="M32 46c-3 4 3 6 0 11" /><path d="M25 19c1-3 3-5 6-5" />
        </svg>
      )}
      {kind === 'crown' && <svg {...common}><path d="M12 46 9 22l12 10 11-16 11 16 12-10-3 24Z" fill="currentColor" fillOpacity=".16" /><path d="M13 53h38" /></svg>}
      {kind === 'moon' && <svg {...common}><path d="M36 9a23 23 0 1 0 19 33A19 19 0 0 1 36 9Z" fill="currentColor" fillOpacity=".16" /><path d="m48 12 1.8 4.2 4.5.4-3.4 3 1 4.4-3.9-2.3-3.9 2.3 1-4.4-3.4-3 4.5-.4Z" fill="currentColor" fillOpacity=".3" strokeWidth="1.8" /></svg>}
      {kind === 'gift' && (
        <svg {...common}>
          <path d="M12 28h40v26H12z" fill="currentColor" fillOpacity=".14" /><path d="M9 20h46v8H9z" /><path d="M32 20v34" />
          <path d="M32 20c-4-9-15-9-13-2 1 3 8 2 13 2Zm0 0c4-9 15-9 13-2-1 3-8 2-13 2Z" fill="currentColor" fillOpacity=".14" />
        </svg>
      )}
      {kind === 'heart' && <svg {...common}><path d="M32 52S10 39 10 24a11 11 0 0 1 22-3 11 11 0 0 1 22 3c0 15-22 28-22 28Z" fill="currentColor" fillOpacity=".16" /></svg>}
      {kind === 'book' && (
        <svg {...common} strokeWidth={2.2}>
          <path d="M32 17c-6-4-14-5-24-4v34c10-1 18 0 24 4 6-4 14-5 24-4V13c-10-1-18 0-24 4Z" fill="currentColor" fillOpacity=".12" />
          <path d="M32 17v34" />
          <g className="em-page"><path d="M32 17c4-3 10-4.4 17-4.2V46.5c-7-.2-13 1-17 4.5Z" fill="currentColor" fillOpacity=".22" /></g>
          <path d="M14 21c4.5 0 8 .8 11 2.2M14 28c4.5 0 8 .8 11 2.2M14 35c4.5 0 8 .8 11 2.2" strokeWidth="1.6" opacity=".7" />
        </svg>
      )}
      {kind === 'quill' && (
        <svg {...common} strokeWidth={2.2}>
          <g className="em-quill"><path d="M52 8C37 11 25 23 20 41l-4 9 8-5c17-5 27-18 28-37Z" fill="currentColor" fillOpacity=".16" /><path d="m20 41 15-15M27 34h9" /></g>
          <path d="M10 56h22" opacity=".6" />
        </svg>
      )}
      {kind === 'star' && <svg {...common}><path d="m32 8 6.5 15.5L55 25l-12.5 11L46 53l-14-8.5L18 53l3.5-17L9 25l16.5-1.5Z" fill="currentColor" fillOpacity=".16" /></svg>}
    </span>
  );
}

function youtubeId(u: string): string | null {
  const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/.exec(u);
  return m ? m[1] : null;
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useDialogFocus(box);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="sheet-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className="sheet" role="dialog" aria-modal="true" aria-label={title} dir="rtl">
        <h2 className="sheet-title">{title}</h2>
        <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>{children}</div>
        <button type="button" className="inv-btn ghost" style={{ marginTop: 10 }} onClick={onClose}>סגירה</button>
      </div>
    </div>
  );
}

const ICONS: Record<string, React.ReactNode> = {
  phone: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M12 14v4M10 16h4" /></>,
  navigation: <path d="m3 11 19-9-9 19-2-8-8-2z" />,
  pin: <><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" /><circle cx="12" cy="10" r="3" /></>,
  clock: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>,
  down: <path d="m6 9 6 6 6-6" />,
  chat: <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />,
  facebook: <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />,
  copy: <><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
  map: <><path d="M14.1 5.9 9.9 3.8a2 2 0 0 0-1.8 0L3.6 6A1 1 0 0 0 3 6.9v12.5a1 1 0 0 0 1.4.9l3.7-1.9a2 2 0 0 1 1.8 0l4.2 2.1a2 2 0 0 0 1.8 0l4.5-2.2a1 1 0 0 0 .6-.9V4.9a1 1 0 0 0-1.4-.9l-3.7 1.9a2 2 0 0 1-1.8 0z" /><path d="M9 3.8v15M15 5.8v15" /></>,
  compass: <><circle cx="12" cy="12" r="10" /><path d="m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3z" /></>,
  save: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></>,
};
/** Line icons, one family (the Lucide / Feather outline set), drawn in the text colour. */
const Icon = ({ name, size = 22 }: { name: keyof typeof ICONS; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
);
const Ornament = () => (
  <div className="inv-orn" aria-hidden="true"><i /><svg width="9" height="9" viewBox="0 0 9 9"><path d="M4.5 0 9 4.5 4.5 9 0 4.5z" fill="currentColor" /></svg><i /></div>
);
/** Days, hours and minutes left. Renders nothing once the event has begun, or before the clock is known on the client. */
/** The time left, read like a clock: days on the left, seconds on the right, each number stepping as it changes. */
function Countdown({ to }: { to: Date }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    // ticks on the second itself, and stops while the page is in the background
    let id = 0;
    const tick = () => { setNow(Date.now()); id = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5); };
    const vis = () => { window.clearTimeout(id); if (!document.hidden) tick(); };
    tick(); document.addEventListener('visibilitychange', vis);
    return () => { window.clearTimeout(id); document.removeEventListener('visibilitychange', vis); };
  }, []);
  if (now === null) return null;
  const left = to.getTime() - now;
  if (left <= 0) return null;
  const days = Math.floor(left / 86400000), hours = Math.floor((left % 86400000) / 3600000), minutes = Math.floor((left % 3600000) / 60000), seconds = Math.floor((left % 60000) / 1000);
  const cells: [number, string][] = [...(days > 0 ? [[days, 'ימים'] as [number, string]] : []), [hours, 'שעות'], [minutes, 'דקות'], [seconds, 'שניות']];
  return (
    <div className="inv-count" dir="ltr" role="timer" aria-live="off" aria-label={`נותרו ${days} ימים, ${hours} שעות ו-${minutes} דקות`} data-testid="countdown">
      {cells.map(([n, l]) => <div key={l}><b key={n} aria-hidden="true">{String(n).padStart(l === 'ימים' ? 1 : 2, '0')}</b><span dir="rtl" aria-hidden="true">{l}</span></div>)}
    </div>
  );
}
const OPTIONS: { key: Answer; label: string }[] = [
  { key: 'attending', label: 'מגיעים' }, { key: 'maybe', label: 'עדיין לא בטוחים' }, { key: 'declined', label: 'לא מגיעים' },
];
const ANSWERED: Record<Answer, string> = { attending: 'אישרתם הגעה', maybe: 'רשמנו שאתם עדיין לא בטוחים', declined: 'עדכנתם שלא תגיעו' };

export default function InvitationView({ data, token = null, preview = false, celebrateKey = 0, test = false }: Props) {
  const d = useMemo(() => resolveDesign(data.design), [data.design]);
  const book = isBookLaunch(d) ? d.book : null;
  const gala = isBookLaunch(d);
  const dark = isDark(d.colors.bg);
  const [guest, setGuest] = useState(data.guest);
  const [sheet, setSheet] = useState<null | 'rsvp' | 'cal' | 'nav' | 'share' | 'contact' | 'map' | 'site'>(null);
  const [pick, setPick] = useState<Answer | null>(null);
  const [mine, setMine] = useState<RsvpResult | null>(null);
  const [burst, setBurst] = useState(0);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [sticky, setSticky] = useState(false);
  const [note, setNote] = useState('');
  const touch = useRef({ x: 0, y: 0 });
  const swiped = useRef(0);
  const [dir, setDir] = useState(1);
  /** which photos have their full-size version in hand; until then the small one, already on the phone, is shown enlarged */
  const [sharp, setSharp] = useState<Record<string, boolean>>({});
  const [origin, setOrigin] = useState({ top: 0, height: 0 });
  const heroRef = useRef<HTMLDivElement>(null);
  const driftRef = useRef<HTMLDivElement>(null);
  const rsvpRef = useRef<HTMLElement>(null);
  const lightRef = useRef<HTMLDivElement>(null);
  useDialogFocus(lightRef, lightbox !== null);
  /** One photo forward (1) or back (-1), round and round. In a right-to-left page forward is to the left. */
  const turn = (by: 1 | -1) => { const n = data.media.length; if (n < 2) return; setDir(by); setLightbox((i) => (i === null ? i : (i + by + n) % n)); };
  useEffect(() => {
    if (lightbox === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
      else if (e.key === 'ArrowLeft') turn(1);
      else if (e.key === 'ArrowRight') turn(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [lightbox, data.media.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setGuest(data.guest); }, [data.guest]);
  useEffect(() => { if (celebrateKey) setBurst((n) => n + 1); }, [celebrateKey]);
  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;
    const measure = () => setOrigin({ top: el.offsetTop, height: el.offsetHeight });
    measure();
    return watchSize(el, measure);
  }, [data.hero_pos?.ratio, d.heroShape]);
  // The floating button shows as soon as the reader starts down the page, and steps aside while the answer buttons
  // themselves are on screen. It is worked out from plain scroll positions, so it behaves the same in every browser,
  // with or without a photo at the top.
  useEffect(() => {
    if (preview) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      const el = rsvpRef.current; if (!el) return;
      const r = el.getBoundingClientRect(), vh = window.innerHeight || document.documentElement.clientHeight;
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      const atRsvp = r.top < vh - 96 && r.bottom > 96; // a real piece of the answer section is visible
      setSticky(y > 64 && !atRsvp);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on); window.addEventListener('orientationchange', on);
    const late = window.setTimeout(read, 800); // images and fonts settle after the first paint
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); window.removeEventListener('orientationchange', on); window.clearTimeout(late); if (raf) cancelAnimationFrame(raf); };
  }, [preview]);
  // a slow drift of the photograph while it scrolls past
  useEffect(() => {
    if (preview || !d.entrance || !data.hero_url) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const move = () => { raf = 0; const el = driftRef.current; if (el) el.style.transform = `translate3d(0, ${Math.min(window.scrollY, 900) * 0.06}px, 0)`; };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(move); };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [preview, d.entrance, data.hero_url]);

  // tell the dashboard that a person opened the invitation, and later that they began to answer
  const track = useCallback((kind: 'visit' | 'rsvp_start' | 'rsvp_done') => {
    if (preview || test) return;
    try {
      if (localStorage.getItem('kidar:staff') === '1') return; // the hosts' own browser
      const once = `kidar:${kind}:${data.slug}:${token ?? ''}`;
      if (kind === 'rsvp_start' && sessionStorage.getItem(once)) return;
      sessionStorage.setItem(once, '1');
      let visitor = localStorage.getItem('kidar:visitor');
      if (!visitor) { visitor = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('kidar:visitor', visitor); }
      void fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: data.slug, token, kind, visitor }), keepalive: true }).catch(() => {});
    } catch { /* storage is blocked: the visit simply is not counted */ }
  }, [preview, test, data.slug, token]);
  useEffect(() => { track('visit'); }, [track]);
  const closeSheet = useCallback(() => setSheet(null), []);
  // a guest who answered from the general link sees that answer when they come back on the same phone
  const mineKey = `rsvp:${data.slug}:${token ?? ''}:mine`;
  useEffect(() => {
    if (preview || test) return;
    try {
      const r = JSON.parse(localStorage.getItem(mineKey) ?? 'null') as RsvpResult | null;
      if (r && ['attending', 'maybe', 'declined'].includes(r.status)) setMine((cur) => cur ?? r);
    } catch { /* storage unavailable: the page simply asks again */ }
  }, [mineKey, preview, test]);
  /** A second family answering on a phone that already answered: the phone forgets the first answer (the answer itself stays saved), so the form opens empty and a new answer is recorded beside it. */
  const anotherFamily = () => {
    try { const k = `rsvp:${data.slug}:`; localStorage.removeItem(k); localStorage.removeItem(`${k}:own`); localStorage.removeItem(mineKey); } catch { /* ignore */ }
    setMine(null); openRsvp('attending');
  };
  const onSaved = useCallback((r: RsvpResult) => {
    setMine(r);
    track('rsvp_done'); // the click that became an answer: the dashboard's last step
    if (!preview && !test) { try { localStorage.setItem(mineKey, JSON.stringify({ status: r.status, adults: r.adults, children: r.children, babies: r.babies })); } catch { /* ignore */ } }
    setGuest((g) => (g ? { ...g, ...r } : g));
    if (r.status === 'attending' && d.celebrate.enabled) setBurst((n) => n + 1);
  }, [d.celebrate.enabled, mineKey, preview, test, track]);
  const flash = (t: string) => { setNote(t); window.setTimeout(() => setNote(''), 2200); };
  // What a guest passes on is the event's general link, never their own: a personal link lets its holder answer in the guest's name.
  const [shareUrl, setShareUrl] = useState('');
  useEffect(() => { setShareUrl(shortLink(d.shortUrl) || `${window.location.origin}/${data.slug}`); }, [data.slug, d.shortUrl]);
  const shareText = [data.name, data.weekday_label, dateParts(data.event_date)?.numeric, data.reception_time || data.ceremony_time].filter(Boolean).join(' · ');
  async function copyLink() {
    try { await navigator.clipboard.writeText(shareUrl); flash('הקישור הועתק'); } catch { flash('לא הצלחנו להעתיק את הקישור'); }
  }
  async function nativeShare() {
    try { await navigator.share({ title: data.name, text: shareText, url: shareUrl }); } catch { /* the guest closed the share sheet */ }
  }
  const openRsvp = (a: Answer | null) => { if (preview) return; track('rsvp_start'); setPick(a); setSheet('rsvp'); };

  const date = dateParts(data.event_date);
  const bookWhen = [data.weekday_label, date?.numeric].filter(Boolean).join(', ');
  const place = [data.venue_name, data.address].filter(Boolean).join(', ');
  const logo = safeHttpUrl(d.venueLogo);
  const wordmark = safeHttpUrl(d.venueWordmark);
  const site = safeHttpUrl(d.venueUrl);
  // the venue's site starts loading before it is asked for: when a finger lands on its name, or (if the owner chose so) once the name is on screen
  const [siteWarm, setSiteWarm] = useState(false);
  const siteLink = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!site || preview) return;
    // the handshake with the venue's server is done while the guest is still reading
    const link = document.createElement('link'); link.rel = 'preconnect'; link.href = new URL(site).origin; document.head.appendChild(link);
    const el = siteLink.current;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const frugal = !!conn?.saveData || /2g/.test(conn?.effectiveType ?? '');
    if (!d.venuePreload || frugal || !el || typeof IntersectionObserver === 'undefined') return () => link.remove();
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); setSiteWarm(true); } }, { rootMargin: '200px' });
    io.observe(el);
    return () => { io.disconnect(); link.remove(); };
  }, [site, preview, d.venuePreload]);
  useEffect(() => { if (sheet === 'site') setSiteWarm(true); }, [sheet]);
  const waze = safeHttpUrl(data.waze_url) ?? (place ? `https://waze.com/ul?q=${encodeURIComponent(place)}&navigate=yes` : null);
  const gmaps = safeHttpUrl(data.gmaps_url) ?? (place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}` : null);
  const gcal = googleCalendarUrl(data);
  // an interactive map of the address, shown inside the invitation. Built from the written address, so it needs no key.
  const wayRef = useRef<HTMLDivElement>(null);
  const [wayOn, setWayOn] = useState(false);
  const mapSrc = place ? `https://www.google.com/maps?q=${encodeURIComponent(place)}&hl=he&z=16&output=embed` : null;
  useEffect(() => {
    const el = wayRef.current;
    if (!el || wayOn) return;
    if (typeof IntersectionObserver === 'undefined') { setWayOn(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setWayOn(true); io.disconnect(); } }, { rootMargin: '320px' });
    io.observe(el);
    return () => io.disconnect();
  }, [wayOn, mapSrc]);
  const amaps = place ? `https://maps.apple.com/?daddr=${encodeURIComponent(place)}` : null;
  const hostWa = data.contact_phone ? intlPhone(data.contact_phone) : null;
  const tel = data.contact_phone?.replace(/[^\d+]/g, '');
  // the stock baby photograph belongs to a brit only: another event without a photo opens on its own design
  // the main photo is the face of the page: sent sharper than the gallery
  const heroQ = isBookLaunch(resolveDesign(data.design)) ? 92 : 85;
  const hero = safeHttpUrl(data.hero_url) ?? (!d.eventType || d.eventType === 'ברית' ? DEFAULT_HERO : null);
  const pos = Object.assign({ x: 50, y: 50, zoom: 1, ratio: '4/5', brightness: 1, contrast: 1, overlay: 0 }, data.hero_pos);
  const gallery = data.media.filter((m) => m.kind === 'gallery');
  const venue = data.media.filter((m) => m.kind === 'venue');
  const video = safeHttpUrl(data.video_url);
  const yt = video ? youtubeId(video) : null;
  const rsvpOpen = data.rsvp_settings?.open !== false;
  const status: Answer | null = mine?.status ?? (guest && guest.status !== 'pending' ? (guest.status as Answer) : null);
  // a gala sets its names and titles in a classic book serif
  const fonts = fontsHref([d.font]);
  const vars = {
    '--inv-bg': d.colors.bg, '--inv-surface': d.colors.surface, '--inv-soft': d.colors.soft, '--inv-ink': d.colors.ink, '--inv-muted': `color-mix(in srgb, ${d.colors.muted} ${Math.round(100 - clamp(d.contrast, 0, 1) * 100)}%, ${d.colors.ink})`,
    '--sz-date': String(clamp(d.sizes.date, 0.5, 1)), '--sz-count': String(clamp(d.sizes.countdown, 0.5, 2)), '--sz-emblem': String(clamp(d.sizes.emblem, 0.5, 2.5)), '--sz-logo': String(clamp(d.sizes.logo, 0.5, 2.5)),
    '--sz-arrow': String(clamp(d.sizes.arrow, 0.5, 2)), '--sz-btn': String(clamp(d.sizes.buttons, 0.7, 1.5)), '--sz-gal': String(clamp(d.sizes.gallery, 0.6, 1.4)),
    '--inv-scale': String(Math.min(1.5, Math.max(0.8, d.textScale || 1))), '--inv-accent': d.colors.accent, '--inv-button': d.colors.button, '--inv-button-text': d.colors.buttonText,
    '--inv-line': d.colors.line, '--inv-font': fontStack(d.font), '--inv-gap': `${Math.round(30 * d.spacing)}px`,
    '--inv-radius': d.corners === 'sharp' ? '2px' : d.corners === 'pill' ? '999px' : '10px',
  } as React.CSSProperties;
  const burstColors = useMemo(() => [...d.fall.colors.filter((c) => c.toUpperCase() !== '#FFFFFF'), d.colors.accent, d.colors.button], [d.fall.colors, d.colors.accent, d.colors.button]);
  const body = css(d.styles.body);
  const dateStyle = css(d.styles.date);
  const anim = d.entrance;
  // inside the editor the page already has its own main heading
  const Headline = preview ? 'h2' : 'h1';
  /** One line of text that can carry a size of its own (the editor's "גודל לכל שורה"). */
  const lineSize = (k: string) => { const n = d.lines[k]; return n && n !== 1 ? `${n}em` : undefined; };
  const L = (k: string, text: React.ReactNode) => <span key={k} data-line={k} style={{ display: 'block', fontSize: lineSize(k) }}>{text}</span>;
  // a blank line between paragraphs is a short pause, not a whole empty line
  const LL = (k: string, text: string) => text.split('\n').map((row, i) => (row.trim() ? L(`${k}.${i}`, row) : <span key={`${k}.${i}`} className="inv-para" aria-hidden="true" />));
  const times = [
    data.reception_time && { t: data.reception_time, l: 'קבלת פנים' },
    data.ceremony_time && { t: data.ceremony_time, l: 'טקס' },
  ].filter(Boolean) as { t: string; l: string }[];
  // eslint-disable-next-line @next/next/no-img-element
  const venueName = wordmark ? <img className="inv-venue-word" src={img(wordmark, 640)} alt={data.venue_name ?? ''} decoding="async" /> : data.venue_name;
  const shots = [...gallery, ...venue];
  // the open photo's full-size version, and its two neighbours', are fetched as soon as it opens: turning the page never waits
  const shotKey = shots.map((s) => s.id).join();
  useEffect(() => {
    if (lightbox === null || !shots.length) return;
    const n = shots.length;
    for (const i of [...new Set([lightbox, (lightbox + 1) % n, (lightbox + n - 1) % n])]) {
      const s = shots[i];
      if (!s || sharp[s.id]) continue;
      const im = new Image();
      im.onload = () => setSharp((m) => (m[s.id] ? m : { ...m, [s.id]: true }));
      im.src = img(s.url, IMG.full);
    }
  }, [lightbox, shotKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = useMemo(() => eventStart(data), [data]);
  const [calm, setCalm] = useState(true); // until the client says motion is welcome, nothing extra moves
  useEffect(() => { setCalm(window.matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  const lively = anim && d.extras.sparkle && !calm;
  const sparkle = useMemo(() => sparkleLottie(d.colors.accent, d.colors.line), [d.colors.accent, d.colors.line]);
  const ornament = useMemo(() => ornamentLottie(d.colors.accent), [d.colors.accent]);
  const hasPlace = !!(data.venue_name || data.address || venue.length || data.directions || data.parking || data.extra_info);

  const photos = (list: typeof gallery, cls: string) => (
    <div className={cls}>
      {list.map((m) => (
        <button key={m.id} type="button" onClick={() => !preview && setLightbox(shots.findIndex((x) => x.id === m.id))} aria-label={m.caption || 'הגדלת התמונה'}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={m.url} alt={m.caption ?? ''} loading="lazy" decoding="async" />
        </button>
      ))}
    </div>
  );

  return (
    <div className={`inv${dark ? ' inv--dark' : ''}${gala ? ' inv--gala' : ''}`} style={vars} dir="rtl">
      {fonts && <link rel="stylesheet" href={fonts} />}
      {test && <div className="inv-test" role="status">מצב בדיקה · תשובה שתישלח מכאן לא נשמרת ולא נספרת</div>}
      <div className={`inv-col${anim ? ' inv-load' : ''}`}>
        {d.fall.enabled && origin.height > 0 && (
          <Particles mode="fall" kind={d.fall.kind} count={d.fall.count} colors={d.fall.colors} speed={d.fall.speed}
            intensity={d.fall.intensity} size={d.fall.size} thick={d.fall.thick} duration={d.fall.duration} originY={gala && data.hero_url ? origin.top + origin.height * 0.78 : origin.top}
            style={{ position: 'absolute', top: 0, insetInline: 0, width: '100%', height: origin.top + origin.height + 300, zIndex: 5 }} />
        )}

        <div ref={heroRef} className={hero || preview || book ? `inv-hero ${d.heroShape}${gala ? ' inv-hero--gala' : ''}` : 'inv-hero-none'} style={hero || preview || book ? ({ aspectRatio: pos.ratio, '--hero-pt': `${(() => { const [w, h] = String(pos.ratio).split('/').map(Number); return w && h ? (h / w) * 100 : 125; })()}%` } as React.CSSProperties) : undefined}>
          {hero ? (
            <div className={anim ? 'inv-kenburns' : ''} style={{ position: 'absolute', inset: 0 }}>
              <div ref={driftRef} className="inv-drift">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img(hero, 828, heroQ)} srcSet={img(hero, 828, heroQ) === hero ? undefined : `${img(hero, 640, heroQ)} 640w, ${img(hero, 828, heroQ)} 828w, ${img(hero, 1080, heroQ)} 1080w, ${img(hero, 1200, heroQ)} 1200w, ${img(hero, 1920, heroQ)} 1920w`} sizes={gala ? '(max-width: 959px) 100vw, 46vw' : '(max-width: 520px) 100vw, 520px'} alt={data.name} fetchPriority="high" decoding="async"
                  style={{ objectPosition: `${pos.x}% ${pos.y}%`, transform: `scale(${pos.zoom})`, transformOrigin: `${pos.x}% ${pos.y}%`, filter: `brightness(${pos.brightness}) contrast(${pos.contrast})` }} />
              </div>
              {pos.overlay > 0 && <div className="inv-veil" style={{ opacity: pos.overlay }} />}
            </div>
          ) : (
            book ? <div className="inv-stage"><Book3D book={book} when={bookWhen} at={data.reception_time} where={data.venue_name} interactive={!preview} /></div>
              : <div className="inv-hero-empty">{preview ? 'כאן תופיע התמונה הראשית. מעלים אותה בלשונית "תמונות".' : ''}</div>
          )}
          {gala && <><i className="inv-rays" aria-hidden="true" />{!calm && <Embers className="inv-embers" />}</>}
          {(hero || book) && <button type="button" className="inv-scroll" data-testid="to-rsvp" aria-label="מעבר לאישור ההגעה" onClick={() => { if (!preview) rsvpRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }}><i aria-hidden="true" /><svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m6 8 6 6 6-6" /><path d="m6 13 6 6 6-6" opacity=".45" /></svg></button>}
        </div>

        <main className="inv-body">
          <header className="inv-open">
            <Reveal on={anim}>
              <Emblem kind={d.emblem} />
              <div className="inv-crest">
                {lively && <Lottie className="inv-sparkle" animationData={sparkle} loop={3} aria-hidden="true" />}
                {d.latin && <p className="inv-latin" dir="ltr" lang="en">{L('latin', d.latin)}</p>}
                {data.hosts && <p className={`inv-names${gala ? ' inv-gold' : ''}`} style={css(d.styles.hosts)}>{L('names', data.hosts)}</p>}
                {data.name && !gala && <p className="inv-kicker">{L('kicker', data.name)}</p>}
              </div>
              {lively ? <Lottie className="inv-orn-draw" animationData={ornament} loop={false} aria-hidden="true" /> : <Ornament />}
            </Reveal>
          </header>

          <section className="inv-sec inv-first">
            {guest && <Reveal on={anim}><p className="inv-dear">{L('dear', `${guest.family_name} היקרים`)}</p></Reveal>}
            {data.headline && <Reveal on={anim}><Headline style={css(d.styles.headline)}>{LL('headline', data.headline)}</Headline></Reveal>}
            {data.intro_text && <Reveal on={anim} delay={50}><p style={{ ...body, marginTop: 12 }}>{LL('intro', data.intro_text)}</p></Reveal>}
            {(data.closing_text || data.hosts) && (
              <Reveal on={anim} delay={100}>
                {data.closing_text && <p style={{ ...body, marginTop: 24 }}>{LL('closing', data.closing_text)}</p>}
                {data.hosts && <p style={{ ...body, fontWeight: 500 }}>{L('sign', data.hosts)}</p>}
              </Reveal>
            )}
          </section>

          {book && (
            <section className="inv-sec inv-book" data-testid="book">
              <Reveal on={anim}>
                {hero && <Book3D book={book} when={bookWhen} at={data.reception_time} where={data.venue_name} interactive />}
                <span className="inv-eyebrow">הספר</span>
                <h2 className="inv-book__title inv-gold">{book.title}</h2>
                {book.subtitle && <p className="inv-book__sub">{book.subtitle}</p>}
                {book.author && book.author !== data.hosts && <p className="inv-book__by">מאת {book.author}</p>}
                {book.publisher && <p className="inv-book__pub">{book.publisher}</p>}
              </Reveal>
              {book.journey.length > 0 && (
                <Reveal on={anim}>
                  <h3 className="inv-journey-title">{book.journeyTitle || 'מסע של חיים שלמים'}</h3>
                  <Journey book={book} />
                </Reveal>
              )}
            </section>
          )}

          {(date || data.hebrew_date || times.length > 0) && (
            <section className="inv-sec">
              <Reveal on={anim}>
                <div className="inv-when" style={dateStyle}>
                  {date && <div className="inv-datenum" dir="ltr">{date.numeric}</div>}
                  {(data.weekday_label || data.hebrew_date) && <div className="inv-dateline">{L('dateline', [data.weekday_label, data.hebrew_date].filter(Boolean).join(' – '))}</div>}
                  {times.length > 0 && (
                    <div className={`inv-times${times.length === 1 ? ' inv-times--one' : ''}`} data-line="times" style={{ fontSize: lineSize('times') }}>
                      {times.map((x) => <div key={x.l}>{times.length === 1 && <span className="inv-times-l">{x.l}</span>}<b dir="ltr">{x.t}</b><Icon name="clock" size={18} />{times.length > 1 && <small>{x.l}</small>}</div>)}
                    </div>
                  )}
                </div>
                {d.extras.countdown && start && <Countdown to={start} />}
              </Reveal>
            </section>
          )}

          <section className={`inv-sec ${hasPlace ? 'inv-band' : 'inv-plain'}`}>
            <Reveal on={anim}>
              {(data.venue_name || data.address) && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {logo ? <img className="inv-venue-logo" src={img(logo, 384)} alt="" decoding="async" /> : <span className="inv-pin"><Icon name="pin" size={24} /></span>}
                  {data.venue_name && (site
                    ? <p style={css(d.styles.hosts)}><button ref={siteLink} type="button" className="inv-venue-link" data-testid="venue-site" onPointerDown={() => !preview && setSiteWarm(true)} onClick={() => !preview && setSheet('site')} aria-label={`האתר של ${data.venue_name}`}>
                        <span data-line="venue" style={{ fontSize: lineSize('venue') }}>{venueName}</span><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 6-6 6 6 6" /><path d="m19 6-6 6 6 6" /></svg></button></p>
                    : <p style={css(d.styles.hosts)}>{L('venue', venueName)}</p>)}
                  {d.venueNote.trim() && <p className="inv-venue-note" data-testid="venue-note">{L('venueNote', d.venueNote.trim())}</p>}
                  {data.address && !mapSrc && <p style={{ ...body, marginTop: 2 }}>{L('address', data.address)}</p>}
                </>
              )}
              <div className="inv-quick" data-testid="actions">
                {d.buttons.navigate && (waze || gmaps) && <button type="button" onClick={() => !preview && setSheet('nav')}><Icon name="navigation" /><span>{d.labels.navigate}</span></button>}
                {d.buttons.calendar && gcal && <button type="button" onClick={() => !preview && setSheet('cal')}><Icon name="calendar" /><span>{d.labels.calendar}</span></button>}
                {d.buttons.call && tel && <button type="button" onClick={() => !preview && setSheet('contact')}><Icon name="phone" /><span>יצירת קשר</span></button>}
                <button type="button" onClick={() => !preview && setSheet('share')}><Icon name="share" /><span>שיתוף</span></button>
              </div>
              {(venue.length > 0 || mapSrc || data.directions || data.parking || data.extra_info) && <h2 className="inv-more">מידע נוסף</h2>}
              {venue.length > 0 && <PlaceGallery images={venue} onOpen={(i) => !preview && setLightbox(shots.findIndex((x) => x.id === venue[i].id))} />}
              {mapSrc && (
                <div className="way" data-testid="way-card">
                  <div className="way__map" ref={wayRef}>
                    {wayOn
                      ? d.geo
                        ? <VenueMap dark={dark && !gala} cream={gala} interactive={false} lat={d.geo.lat} lng={d.geo.lng} label={data.venue_name || data.name} />
                        : <iframe title={`מפה: ${place}`} src={mapSrc} loading="lazy" referrerPolicy="no-referrer-when-downgrade" tabIndex={-1} />
                      : <span className="way__skeleton" aria-hidden="true" />}
                    <button type="button" className="way__open" data-testid="map-open" onClick={() => !preview && setSheet('map')} aria-label="פתיחת המפה המלאה"><span><Icon name="map" size={16} />מפה מלאה</span></button>
                  </div>
                  <div className="way__info">
                    <span className="way__eyebrow">איך מגיעים</span>
                    <h3 className="sr-only">{data.venue_name || 'מיקום האירוע'}</h3>
                    <ul className="way__facts">
                      {data.address && <li><Icon name="pin" size={17} /><span>{data.address}</span></li>}
                      {(date || times.length > 0) && <li><Icon name="clock" size={17} /><span>{[data.weekday_label, date?.numeric].filter(Boolean).join(', ')}{times[0] ? <> <span className="way__time">· <b dir="ltr">{times[0].t}</b></span></> : null}</span></li>}
                    </ul>
                    <div className="way__actions">
                      <button type="button" className="inv-btn" onClick={() => !preview && setSheet(waze || gmaps ? 'nav' : 'map')}>נווטו אלינו<Icon name="navigation" size={17} /></button>
                      {tel && <a className="inv-btn ghost" href={`tel:${tel}`}><Icon name="phone" size={17} /><span dir="ltr">{data.contact_phone}</span></a>}
                    </div>
                  </div>
                </div>
              )}
              {(data.directions || data.parking || data.extra_info) && (
                <dl className="inv-notes">
                  {data.directions && <div><span className="inv-notes__ico"><Icon name="compass" size={20} /></span><dt>הוראות הגעה</dt><dd>{data.directions}</dd></div>}
                  {data.parking && <div><span className="inv-notes__ico"><Icon name="pin" size={20} /></span><dt>חניה</dt><dd>{data.parking}</dd></div>}
                  {data.extra_info && <div><span className="inv-notes__ico"><Icon name="chat" size={20} /></span><dt>כדאי לדעת</dt><dd>{data.extra_info}</dd></div>}
                </dl>
              )}
            </Reveal>
          </section>

          {(gallery.length > 0 || video) && (
            <section className="inv-sec">
              {gallery.length > 0 && <Reveal on={anim}><h2 className="inv-more inv-more--first">רגעים שלנו</h2><PlaceGallery images={gallery} onOpen={(i) => !preview && setLightbox(shots.findIndex((x) => x.id === gallery[i].id))} /></Reveal>}
              {video && (
                <Reveal on={anim}>
                  <div className="inv-video">
                    {yt ? <iframe title="סרטון" src={`https://www.youtube-nocookie.com/embed/${yt}`} loading="lazy" allowFullScreen />
                      : <video src={video} controls playsInline preload="metadata" />}
                  </div>
                </Reveal>
              )}
            </section>
          )}

          <section ref={rsvpRef} className="inv-sec inv-rsvp" id="rsvp">
            <Reveal on={anim}>
              <Ornament />
              <h2 style={{ ...css(d.styles.headline), fontSize: `calc(${d.styles.headline.size * 0.74}px * var(--inv-scale, 1))` }}>{L('rsvpTitle', d.labels.rsvpTitle)}</h2>
              {!rsvpOpen ? <p style={{ ...body, marginTop: 14 }}>אישורי ההגעה נסגרו</p> : status ? (
                <>
                  <p style={{ ...body, marginTop: 14 }}>{ANSWERED[status]}{status !== 'declined' && mine ? ` · ${mine.adults + mine.children + mine.babies} משתתפים` : ''}</p>
                  <button type="button" className="inv-btn ghost" style={{ marginTop: 20 }} data-testid="rsvp-open" onClick={() => openRsvp(status)}>עדכון התשובה</button>
                  {!token && mine && !preview && <button type="button" className="inv-another" data-testid="rsvp-another" onClick={anotherFamily}>אישור הגעה למשפחה נוספת מהטלפון הזה</button>}
                </>
              ) : (
                <>
                  <p style={{ ...body, marginTop: 10, fontWeight: 700 }}>{L('rsvpHint', 'אנא סמנו את סטטוס ההגעה')}</p>
                  <div className="inv-options">
                    {OPTIONS.map((o, i) => (
                      <button key={o.key} type="button" className={`inv-btn inv-pick${i ? ' ghost' : ''}`} data-testid={i ? undefined : 'rsvp-open'} onClick={() => openRsvp(o.key)}>{o.label}</button>
                    ))}
                  </div>
                </>
              )}
            </Reveal>
          </section>
          <div className="inv-shareline">
            <button type="button" className="inv-btn ghost" data-testid="share-event" onClick={() => !preview && setSheet('share')}><Icon name="share" size={18} />שתפו את האירוע</button>
          </div>
        </main>
        <footer className="inv-credit" data-testid="credit">נוצר ב <span className="inv-heart" role="img" aria-label="אהבה">❤️</span> על ידי יוגב קידר</footer>
      </div>

      {!preview && rsvpOpen && (
        <div className={`inv-sticky${sticky && !sheet ? ' show' : ''}`}>
          <button type="button" className="inv-btn" data-testid="rsvp-float" tabIndex={sticky ? 0 : -1} aria-hidden={!sticky} onClick={() => (rsvpOpen ? openRsvp(status) : rsvpRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))}>{status ? 'עדכון אישור ההגעה' : d.labels.rsvp}</button>
        </div>
      )}
      {sheet === 'rsvp' && (
        <RsvpSheet slug={data.slug} token={token} guest={guest} initial={pick} maxParty={data.rsvp_settings?.max_party ?? 15}
          accent={d.colors.accent} colors={burstColors} test={test} prefs={!gala} onClose={closeSheet} onSaved={onSaved} />
      )}
      {sheet === 'map' && mapSrc && (
        <Sheet title="מפת הגעה" onClose={closeSheet}>
          {place && <p className="sheet-sub">{place}</p>}
          <div className="inv-map">
            {d.geo
              ? <VenueMap dark={dark && !gala} cream={gala} lat={d.geo.lat} lng={d.geo.lng} label={data.venue_name || data.name} sublabel={data.address ?? ''} />
              : <iframe title={`מפה: ${place}`} src={mapSrc} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />}
          </div>
          <div className="inv-choices">
            {waze && <a href={waze} target="_blank" rel="noopener noreferrer"><Icon name="navigation" /><span>Waze</span></a>}
            {gmaps && <a href={gmaps} target="_blank" rel="noopener noreferrer"><Icon name="pin" /><span>Google Maps</span></a>}
            {amaps && <a href={amaps} target="_blank" rel="noopener noreferrer"><Icon name="map" /><span>מפות Apple</span></a>}
          </div>
        </Sheet>
      )}
      {sheet === 'nav' && (
        <Sheet title="ניווט לאירוע" onClose={closeSheet}>
          {place && <p className="sheet-sub">{place}</p>}
          <div className="inv-choices">
            {waze && <a href={waze} target="_blank" rel="noopener noreferrer"><Icon name="navigation" /><span>Waze</span></a>}
            {gmaps && <a href={gmaps} target="_blank" rel="noopener noreferrer"><Icon name="pin" /><span>Google Maps</span></a>}
            {amaps && <a href={amaps} target="_blank" rel="noopener noreferrer"><Icon name="map" /><span>מפות Apple</span></a>}
          </div>
        </Sheet>
      )}
      {sheet === 'cal' && (
        <Sheet title="הוספה ליומן" onClose={closeSheet}>
          <p className="sheet-sub">בחרו את היומן שאליו תרצו להוסיף את האירוע</p>
          <div className="inv-rows">
            <a href={`/api/ics/${data.slug}`}><Icon name="calendar" /><span>Apple Calendar<small>iPhone / iPad / Mac</small></span></a>
            {gcal && <a href={gcal} target="_blank" rel="noopener noreferrer"><Icon name="calendar" /><span>Google Calendar<small>Android / iPhone</small></span></a>}
            <a href={`/api/ics/${data.slug}?download=1`} download><Icon name="save" /><span>הורדת קובץ יומן<small>Outlook ויומנים אחרים (‎.ics)</small></span></a>
          </div>
          <p className="sheet-note">אם היומן לא נפתח מתוך WhatsApp או אפליקציה אחרת, פתחו את ההזמנה ב-Safari באייפון או ב-Chrome באנדרואיד ונסו שוב. אחרי שהאירוע נפתח צריך לאשר את השמירה ביומן.</p>
        </Sheet>
      )}
      {site && siteWarm && <SitePanel src={site} title={data.venue_name || 'האתר של המקום'} open={sheet === 'site'} onClose={closeSheet} />}
      {sheet === 'share' && (
        <Sheet title="שתפו את האירוע" onClose={closeSheet}>
          <div className="inv-choices">
            <a href={`https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`} target="_blank" rel="noopener noreferrer"><Icon name="chat" /><span>WhatsApp</span></a>
            <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noopener noreferrer"><Icon name="facebook" /><span>Facebook</span></a>
            <button type="button" onClick={copyLink}><Icon name="copy" /><span>העתקה</span></button>
            {typeof navigator !== 'undefined' && 'share' in navigator && <button type="button" onClick={nativeShare}><Icon name="share" /><span>עוד</span></button>}
          </div>
          <p className="sheet-note">נשלח הקישור הכללי של האירוע. מי שיקבל אותו ימלא את הפרטים שלו בעצמו.</p>
        </Sheet>
      )}
      {sheet === 'contact' && tel && (
        <Sheet title="יצירת קשר" onClose={closeSheet}>
          <p className="sheet-sub">שאלה על האירוע? אפשר לפנות ישירות</p>
          <div className="inv-rows">
            <a href={`tel:${tel}`}><Icon name="phone" /><span>חיוג<small dir="ltr">{data.contact_phone}</small></span></a>
            {hostWa && <a href={`https://wa.me/${hostWa}`} target="_blank" rel="noopener noreferrer"><Icon name="chat" /><span>הודעת WhatsApp<small>נפתחת שיחה עם המארחים</small></span></a>}
          </div>
        </Sheet>
      )}
      {note && <div className="inv-toast" role="status">{note}</div>}
      {lightbox !== null && shots[lightbox] && (
        <div ref={lightRef} tabIndex={-1} className="inv-light" role="dialog" aria-modal="true" aria-label={`תמונה ${lightbox + 1} מתוך ${shots.length}`} data-testid="lightbox"
          onClick={() => { if (Date.now() - swiped.current > 350) turn(1); }}
          onTouchStart={(e) => { const p = e.touches[0]; touch.current = { x: p.clientX, y: p.clientY }; }}
          onTouchEnd={(e) => {
            const p = e.changedTouches[0], dx = p.clientX - touch.current.x, dy = p.clientY - touch.current.y;
            if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.2) { swiped.current = Date.now(); turn(dx > 0 ? 1 : -1); }
            else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) { swiped.current = Date.now(); setLightbox(null); }
          }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={shots[lightbox].id} className={`inv-light-img ${dir > 0 ? 'from-next' : 'from-prev'}`} draggable={false}
            src={sharp[shots[lightbox].id] ? img(shots[lightbox].url, IMG.full) : img(shots[lightbox].url, IMG.thumb)} alt={shots[lightbox].caption ?? `תמונה ${lightbox + 1}`} />
          {shots.length > 1 && (
            <div className="inv-light-nav" dir="ltr" onClick={(e) => e.stopPropagation()}>
              <button type="button" aria-label="התמונה הבאה" onClick={() => turn(1)}>‹</button>
              <span>{lightbox + 1} / {shots.length}</span>
              <button type="button" aria-label="התמונה הקודמת" onClick={() => turn(-1)}>›</button>
            </div>
          )}
          <button type="button" className="inv-light-x" aria-label="סגירה" onClick={(e) => { e.stopPropagation(); setLightbox(null); }}>×</button>
        </div>
      )}
      {burst > 0 && (
        <Particles key={burst} mode="burst" kind={d.celebrate.kind} count={d.celebrate.count} duration={d.celebrate.duration} size={d.celebrate.size} thick={d.celebrate.thick} speed={d.celebrate.speed}
          colors={burstColors}
          onDone={() => setBurst(0)}
          style={{ position: preview ? 'absolute' : 'fixed', inset: 0, width: '100%', height: '100%', zIndex: 70 }} />
      )}
    </div>
  );
}

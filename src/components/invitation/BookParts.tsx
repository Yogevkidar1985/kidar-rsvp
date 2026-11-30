'use client';
import { useEffect, useRef, useState } from 'react';
import { watchSize, whenSeen } from '@/lib/compat';
import type { BookInfo } from '@/lib/types';
import { img } from '@/lib/img';
import { safeHttpUrl } from '@/lib/validation';

/**
 * Sparks rising from a fire: small glowing points of gold that drift up, flicker and fade.
 * Drawn on a canvas over the photograph; it rests while off screen and is absent for anyone who asked for less motion.
 */
export function Embers({ count = 46, className, style }: { count?: number; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; const ctx = c?.getContext('2d');
    if (!c || !ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const weak = (navigator.hardwareConcurrency ?? 8) <= 4;
    const dpr = Math.min(window.devicePixelRatio || 1, weak ? 1 : 2);
    let w = 0, h = 0, raf = 0, last = 0, visible = true, stop = false;
    const size = () => { w = c.clientWidth; h = c.clientHeight; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const hues = ['255,214,140', '255,190,92', '255,236,190', '232,160,70'];
    type E = { x: number; y: number; vy: number; vx: number; r: number; life: number; max: number; ph: number; c: string };
    const make = (first: boolean): E => {
      // most sparks rise from the sides, where the light falls in the photograph, a few from the middle
      const side = Math.random() < 0.8 ? (Math.random() < 0.5 ? rnd(0, w * 0.3) : rnd(w * 0.7, w)) : rnd(w * 0.3, w * 0.7);
      const max = rnd(3.5, 8);
      return { x: side, y: first ? rnd(h * 0.2, h) : h + rnd(0, 30), vy: -rnd(14, 46), vx: rnd(-8, 8), r: rnd(0.6, 2.1), life: first ? rnd(0, max) : 0, max, ph: rnd(0, 6.3), c: hues[Math.floor(Math.random() * hues.length)] };
    };
    const n = Math.round(count * (weak ? 0.55 : 1));
    const es: E[] = Array.from({ length: n }, () => make(true));
    const unSize = watchSize(c, size);
    const unSeen = whenSeen(c, (v) => { visible = v; if (v && !raf && !stop) raf = requestAnimationFrame(tick); });
    function tick(now: number) {
      raf = 0; if (stop) return;
      const dt = Math.min((now - (last || now)) / 1000, 0.05); last = now;
      ctx!.clearRect(0, 0, w, h);
      ctx!.globalCompositeOperation = 'lighter';
      for (const e of es) {
        e.life += dt; e.ph += dt * 3;
        if (e.life > e.max || e.y < -10) Object.assign(e, make(false));
        e.x += (e.vx + Math.sin(e.ph) * 6) * dt; e.y += e.vy * dt;
        const t = e.life / e.max; const a = Math.sin(Math.PI * t) * (0.55 + 0.45 * Math.sin(e.ph * 2.3));
        if (a <= 0) continue;
        const g = ctx!.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.r * 5);
        g.addColorStop(0, `rgba(${e.c},${a})`); g.addColorStop(0.35, `rgba(${e.c},${a * 0.35})`); g.addColorStop(1, `rgba(${e.c},0)`);
        ctx!.fillStyle = g; ctx!.beginPath(); ctx!.arc(e.x, e.y, e.r * 5, 0, Math.PI * 2); ctx!.fill();
      }
      ctx!.globalCompositeOperation = 'source-over';
      if (visible && !document.hidden) raf = requestAnimationFrame(tick);
    }
    const onVis = () => { if (!document.hidden && visible && !raf && !stop) { last = 0; raf = requestAnimationFrame(tick); } };
    document.addEventListener('visibilitychange', onVis);
    raf = requestAnimationFrame(tick);
    return () => { stop = true; cancelAnimationFrame(raf); unSize(); unSeen(); document.removeEventListener('visibilitychange', onVis); };
  }, [count]);
  return <canvas ref={ref} aria-hidden="true" className={className} style={{ pointerEvents: 'none', ...style }} />;
}

/** The stations of a life, one family of line drawings on a 24 grid: 1.5 stroke, round joins, a soft gold fill. */
export function JourneyIcon({ name, size = 24 }: { name: BookInfo['journey'][number]['icon']; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  const tint = { fill: 'currentColor', fillOpacity: 0.16 };
  switch (name) {
    case 'tent': return <svg {...p}><path d="M3 19.5 12 5l9 14.5Z" {...tint} /><path d="m10 19.5 2-5 2 5M12 5 10.5 2.5M12 5l1.5-2.5M1.5 19.5h21" /></svg>;
    case 'mountain': return <svg {...p}><path d="M2 19 9 7.5l3.6 5.6L15.5 9 22 19Z" {...tint} /><path d="m6.6 11.4 1.6 1.1 1.4-1.3 1.2 1M2 19h20" /></svg>;
    case 'pillars': return <svg {...p}><path d="M3 9 12 4l9 5Z" {...tint} /><path d="M5.5 9v8M10 9v8M14 9v8M18.5 9v8M3.5 17h17M2.5 20h19" /></svg>;
    case 'storm': return <svg {...p}><path d="M7 15.5a4 4 0 0 1-.4-8 5.6 5.6 0 0 1 10.8 1.3A3.4 3.4 0 0 1 17 15.5Z" {...tint} /><path d="m12.5 12.5-2.2 4h3.4l-2.2 4.5" /></svg>;
    case 'book': return <svg {...p}><path d="M12 6.2C9.8 4.7 6.8 4.2 3 4.6v13.6c3.8-.4 6.8.1 9 1.6 2.2-1.5 5.2-2 9-1.6V4.6c-3.8-.4-6.8.1-9 1.6Z" {...tint} /><path d="M12 6.2v13.6M6 8.4c1.6 0 2.9.3 4 .8M6 11.6c1.6 0 2.9.3 4 .8M18 8.4c-1.6 0-2.9.3-4 .8" /></svg>;
    case 'flag': return <svg {...p}><path d="M5.5 4h12l-2.5 4 2.5 4h-12Z" {...tint} /><path d="M5.5 21V3" /></svg>;
    case 'pen': return <svg {...p}><path d="M20 3.5C13.5 4.6 8.6 9.4 6.8 16.6L5 20l3.3-1.9C15.4 16.3 19.6 11 20 3.5Z" {...tint} /><path d="m6.8 16.6 6.4-6.4M10 13.6h3.6" /></svg>;
    default: return <svg {...p}><path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7Z" {...tint} /></svg>;
  }
}

/**
 * The book as an object you can hold: a real volume in 3D (cover, spine, page edges, back) that a finger turns left and right,
 * with momentum. A tap opens the cover and the pages turn one after another down to a dedication; it opens once by itself
 * the first time it is seen. Without motion (reduced motion) it simply stands, turned a little.
 */
export function Book3D({ book, when, at, where, interactive = false }: { book: BookInfo; when?: string | null; at?: string | null; where?: string | null; interactive?: boolean }) {
  const cover = safeHttpUrl(book.cover);
  const box = useRef<HTMLDivElement>(null);
  const vol = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState(interactive);
  const st = useRef({ ry: 24, v: 0, drag: false, x0: 0, ry0: 0, moved: 0, last: 0, idle: 0, t: 0 });
  useEffect(() => {
    const el = box.current, v = vol.current; if (!el || !v) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, alive = true, t0 = performance.now();
    const S = st.current;
    const tick = (now: number) => {
      if (!alive) return;
      const dt = Math.min((now - (S.last || now)) / 1000, 0.05); S.last = now;
      if (!S.drag) {
        if (Math.abs(S.v) > 2) { S.ry += S.v * dt; S.v *= Math.pow(0.04, dt); } // momentum after a flick
        else {
          S.v = 0;
          // after a moment of rest it drifts home: a slow sway around a three-quarter view
          const home = (calm ? 24 : 22 + Math.sin((now - t0) / 1600) * 9);
          const turns = Math.round((S.ry - home) / 360) * 360;
          S.ry += (home + turns - S.ry) * Math.min(1, dt * (now - S.idle > 1800 ? 2.2 : 0));
        }
      }
      v.style.setProperty('--ry', `${S.ry}deg`);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    let first = true, timers: number[] = [];
    const io = typeof IntersectionObserver === 'undefined' || calm || !interactive ? null : new IntersectionObserver(([e]) => {
      if (e.isIntersecting && first) { first = false; timers = [window.setTimeout(() => setOpen(true), 700), window.setTimeout(() => setOpen(false), 4600)]; }
    }, { threshold: 0.55 });
    io?.observe(el);
    return () => { alive = false; cancelAnimationFrame(raf); io?.disconnect(); timers.forEach(clearTimeout); };
  }, [interactive]);
  const down = (e: React.PointerEvent) => {
    if (!interactive) return; const S = st.current;
    S.drag = true; S.x0 = e.clientX; S.ry0 = S.ry; S.moved = 0; S.v = 0; S.t = performance.now();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const S = st.current; if (!S.drag) return;
    const dx = e.clientX - S.x0; const now = performance.now(); const prev = S.ry;
    S.ry = S.ry0 + dx * 0.6; S.moved = Math.max(S.moved, Math.abs(dx));
    const dt = (now - S.t) / 1000; if (dt > 0) S.v = (S.ry - prev) / dt; S.t = now;
    if (S.moved > 6) setHint(false);
  };
  const up = () => {
    const S = st.current; if (!S.drag) return; S.drag = false; S.idle = performance.now();
    S.v = Math.max(-900, Math.min(900, S.v));
    if (S.moved < 6) { setOpen((o) => !o); setHint(false); }
  };
  const pub = book.publisher.replace(/^[^:]*:\s*/, '').split(/[,،]/)[0];
  const leaves = [0, 1, 2, 3, 4];
  return (
    <div className={`bk${open ? ' is-open' : ''}${interactive ? ' is-live' : ''}`} ref={box} aria-hidden={!interactive}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      role={interactive ? 'button' : undefined} tabIndex={interactive ? 0 : undefined} aria-label={interactive ? (open ? 'סגירת הספר' : 'פתיחת הספר') : undefined}
      onKeyDown={(e) => { if (interactive && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setOpen((o) => !o); } }}>
      <div className="bk__glow" />
      <div className="bk__vol" ref={vol}>
        <div className="bk__face bk__back">
          <div className="bk__backset"><span className="bk__rule" /><b>{book.title}</b>{book.subtitle && <span>{book.subtitle}</span>}<span className="bk__rule" /><small>{pub}</small></div>
        </div>
        <div className="bk__face bk__pages" />
        <div className="bk__face bk__spine"><span>{book.author}</span><b>{book.title}</b></div>
        {/* the first page under the cover: the evening itself, like an invitation slipped into the book */}
        <div className="bk__face bk__first">
          <div className="bk__ded">
            <span className="bk__dedk">הנכם מוזמנים</span>
            <b>ערב ההשקה</b>
            <span className="bk__rule" />
            {when && <p>{when}</p>}
            {at && <p className="bk__at" dir="ltr">{at}</p>}
            {where && <small>{where}</small>}
          </div>
        </div>
        {leaves.map((i) => <div key={i} className="bk__leaf" style={{ '--i': i } as React.CSSProperties}><i className="bk__leafa"><PageText n={i * 2} /></i><i className="bk__leafb"><PageText n={i * 2 + 1} /></i></div>)}
        <div className="bk__cover">
          <div className="bk__face bk__front">
            {cover
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={img(cover, 828)} alt="" decoding="async" draggable={false} />
              : (
                <div className="bk__set">
                  <span className="bk__author">{book.author}</span>
                  <span className="bk__rule" />
                  <strong className="bk__title">{book.title}</strong>
                  {book.subtitle && <span className="bk__sub">{book.subtitle}</span>}
                  <span className="bk__mark"><JourneyIcon name="book" size={22} /></span>
                  {pub && <span className="bk__pub">{pub}</span>}
                </div>
              )}
            <i className="bk__shine" />
          </div>
          <div className="bk__face bk__inside"><span className="bk__exlibris">{book.title}</span></div>
        </div>
      </div>
      <div className="bk__shadow" />
      {interactive && <span className={`bk__hint${hint ? '' : ' is-gone'}`} aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11.5v-2a1.5 1.5 0 0 1 3 0V12M14 10.5a1.5 1.5 0 0 1 3 0V12M17 11.5a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-2c-2.2 0-3.6-.9-4.9-2.4L4.5 16.3a1.6 1.6 0 0 1 2.3-2.2L8 15.3" /></svg>
        גררו לסיבוב · הקישו לפתיחה</span>}
    </div>
  );
}

/** A page set in Hebrew, to look like a printed book: a running head, a page number and justified paragraphs. Decorative only. */
const PROSE = [ // the author's own words, from his letter: the pages show text, never invented facts
  'אחרי מסע חיים שלם, מהאוהלים במעברה ושדות המוקשים ברמת הגולן, דרך צמרת העשייה הציבורית ועד ללב הסערה הישראלית של ימינו, הגיע הרגע המרגש שבו ספרי החדש רואה אור.',
  'זהו ערב של היסטוריה, אקטואליה, אמונה ותקווה לעתיד המשותף של כולנו, ואשמח מאוד לראותכם איתי במעמד המיוחד הזה.',
  'ממלכת ישראל ויהודה: קריאת השכמה מלב הסערה.',
]
function PageText({ n }: { n: number }) {
  const a = PROSE[n % PROSE.length], b = PROSE[(n + 1) % PROSE.length];
  return (
    <span className="bk__text" aria-hidden="true">
      <span className="bk__run">{n % 2 ? 'ממלכת ישראל ויהודה' : 'פרק ' + ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי'][Math.floor(n / 2) % 6]}</span>
      {[a, b, PROSE[(n + 2) % PROSE.length], a, b, a].map((t, i) => <span key={i} className="bk__p">{t}</span>)}
      <span className="bk__num">{n + 7}</span>
    </span>
  );
}

const CHAPTER = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ז׳', 'ח׳'];
/**
 * "The road here", told as the chapters of a book: each station is a card on a gold rail that draws itself as the reader
 * reaches it, a light travels down the rail, and the last station, the book itself, opens with rays of gold.
 */
export function Journey({ book }: { book: BookInfo }) {
  const ref = useRef<HTMLOListElement>(null);
  const [seen, setSeen] = useState(-1);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const items = Array.from(el.querySelectorAll<HTMLElement>('[data-st]'));
    if (typeof IntersectionObserver === 'undefined') { setSeen(items.length); return; }
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) { const n = Number((e.target as HTMLElement).dataset.st); setSeen((v) => Math.max(v, n)); io.unobserve(e.target); }
    }, { threshold: 0.35, rootMargin: '0px 0px -8% 0px' });
    items.forEach((x) => io.observe(x)); return () => io.disconnect();
  }, [book.journey.length]);
  const steps = book.journey; if (!steps.length) return null;
  const last = steps.length - 1;
  return (
    <ol ref={ref} className={`jr${seen >= last ? ' is-done' : ''}`} data-testid="journey" style={{ '--n': steps.length } as React.CSSProperties}>
      {steps.map((s, i) => i < last ? (
        <li key={i} data-st={i} className={`jr__st${seen >= i ? ' in' : ''}`}>
          <span className="jr__med"><JourneyIcon name={s.icon} size={24} /></span>
          <div className="jr__card">
            <span className="jr__ch">פרק {CHAPTER[i] ?? i + 1}</span>
            <b>{s.title}</b>
            {s.text && <span className="jr__txt">{s.text}</span>}
          </div>
        </li>
      ) : (
        <li key={i} data-st={i} className={`jr__end${seen >= i ? ' in' : ''}`}>
          <span className="jr__sun" aria-hidden="true" />
          <span className="jr__med jr__med--gold"><JourneyIcon name={s.icon} size={30} /></span>
          <b className="inv-gold">{s.title}</b>
          {s.text && <span className="jr__txt">{s.text}</span>}
        </li>
      ))}
    </ol>
  );
}

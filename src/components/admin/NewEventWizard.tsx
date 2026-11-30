'use client';
import { uid, watchSize } from '@/lib/compat';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { supabaseBrowser } from '@/lib/supabase/client';
import { EVENT_TYPES, SLUG_RE, suggestSlug } from '@/lib/events-meta';
import { BOOK_TYPE, PALETTES, applyPalette, resolveDesign } from '@/lib/defaults';
import { TYPE_HUE, TypeIcon } from './TypeIcon';
import { hebrewDate, weekdayLabel } from '@/lib/hebrew-date';
import { IMPORT_FIELDS, checkRows, guessField, parseCsv, type ImportField } from '@/lib/guest-import';
import type { Design, PublicInvitation } from '@/lib/types';
import { Field } from './ui';

const InvitationView = dynamic(() => import('@/components/invitation/InvitationView'), { ssr: false });
const STEPS = ['פרטי האירוע', 'עיצוב', 'מוזמנים', 'הגדרות', 'סיכום'];
/** Each kind of event starts with words and colours that suit it; everything can be changed. */
const PRESETS: Record<string, { palette: string; headline: string; name: string; hosts: string }> = {
  'ברית': { palette: 'powder', headline: 'נולד לנו בן', name: 'מסיבת הברית של…', hosts: 'שמות ההורים' },
  'חתונה': { palette: 'champagne', headline: 'אנחנו מתחתנים!', name: 'החתונה של…', hosts: 'שמות בני הזוג' },
  'יום הולדת': { palette: 'dusty', headline: 'בואו לחגוג איתנו', name: 'יום ההולדת של…', hosts: 'מי מזמין' },
  'בר/בת מצווה': { palette: 'dusty', headline: 'שמחים להזמינכם', name: 'בר המצווה של…', hosts: 'שמות ההורים' },
  'אירוסין': { palette: 'champagne', headline: 'התארסנו!', name: 'מסיבת האירוסין של…', hosts: 'שמות בני הזוג' },
  'אירוע חברה': { palette: 'silver', headline: 'נשמח לראותכם', name: 'שם האירוע', hosts: 'שם החברה' },
  'אירוע משפחתי': { palette: 'sage', headline: 'נשמח לראותכם', name: 'שם האירוע', hosts: 'מי מזמין' },
  'הוצאת ספר': { palette: 'midnight', headline: 'הזמנה חגיגית להשקת הספר', name: 'השקת הספר…', hosts: 'שם הכותב/ת' },
  'אחר': { palette: 'champagne', headline: 'נשמח לראותכם', name: 'שם האירוע', hosts: 'מי מזמין' },
};
const DRAFT = 'kidar:new-event-draft';
/** Shows a page at the width it was made for (a phone's 390, a laptop's 1280), scaled down to the box it sits in. */
function Scaled({ base, children }: { base: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  useEffect(() => { const el = ref.current; if (!el) return; const fit = () => setK(el.clientWidth / base); fit(); return watchSize(el, fit); }, [base]);
  return (
    <div ref={ref} className="sc">
      {k > 0 && <div className="sc__in" style={{ width: base, height: `${100 / k}%`, transform: `scale(${k})` }}>{children}</div>}
    </div>
  );
}
/** What a kind of event adds to the design beyond its colours: a book launch gets its gala, its book and its gold. */
function typeExtras(type: string, base: Design, f: { bookTitle: string; bookSub: string; hosts: string }): Partial<Design> {
  if (type !== BOOK_TYPE) return {};
  return {
    emblem: 'book', latin: 'SAVE THE DATE',
    fall: { ...base.fall, kind: 'gilded', count: 24, speed: 0.55 }, celebrate: { ...base.celebrate, kind: 'gilded', count: 170 },
    labels: { ...base.labels, rsvpTitle: 'נשמח לראותכם במעמד' },
    book: { title: f.bookTitle.trim() || 'שם הספר', subtitle: f.bookSub.trim(), author: f.hosts.trim(), publisher: '', cover: null, journeyTitle: 'מסע של חיים שלמים', journey: [] },
  };
}
type Copy = { design: boolean; rsvp: boolean; templates: boolean; tables: boolean; media: boolean };
const COPY_LABEL: Record<keyof Copy, string> = { design: 'עיצוב ההזמנה, צבעים, טקסטים ותמונה ראשית', rsvp: 'הגדרות אישור ההגעה', templates: 'תבניות ה-WhatsApp', tables: 'מבנה השולחנות (בלי שיבוצים)', media: 'תמונות הגלריה והמקום' };

/** Shrinks a photo on the phone before it travels: a cover never needs more than 2000 pixels. */
async function shrink(file: File, max = 2000): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)); const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.86));
  } catch { return file; }
}

export default function NewEventWizard({ sources, from }: { sources: { id: string; name: string; type: string }[]; from: string | null }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ name: '', type: '', customType: '', date: '', time: '', hebrew: '', venue: '', address: '', description: '', hosts: '', headline: '', waze: '', gmaps: '', bookTitle: '', bookSub: '', slug: suggestSlug() });
  const [restored, setRestored] = useState(false);
  const [touched, setTouched] = useState(false);
  const [palette, setPalette] = useState(PALETTES[0].id);
  const [cover, setCover] = useState<{ file: File; url: string } | null>(null);
  const [device, setDevice] = useState<'phone' | 'desktop'>('phone');
  const [peek, setPeek] = useState(false);
  useEffect(() => { if (!peek) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setPeek(false); }; window.addEventListener('keydown', k); document.documentElement.style.overflow = 'hidden'; return () => { window.removeEventListener('keydown', k); document.documentElement.style.overflow = ''; }; }, [peek]);
  useEffect(() => { if (step !== 0) setPeek(false); }, [step]);
  const [guestMode, setGuestMode] = useState<'empty' | 'file'>('empty');
  const [sheet, setSheet] = useState<{ name: string; head: string[]; body: string[][]; map: ImportField[] } | null>(null);
  const [start, setStart] = useState<'default' | 'copy'>(from ? 'copy' : 'default');
  const [src, setSrc] = useState(from ?? sources[0]?.id ?? '');
  const [copy, setCopy] = useState<Copy>({ design: true, rsvp: true, templates: true, tables: true, media: !!from });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof f, v: string) => { setTouched(true); setF((o) => ({ ...o, [k]: v })); };
  useEffect(() => {
    if (from) return;
    try { const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null'); if (d?.f?.name) { setF(d.f); if (d.palette) setPalette(d.palette); setRestored(true); } } catch { /* nothing kept */ }
  }, [from]);
  useEffect(() => { if (!touched || from) return; try { localStorage.setItem(DRAFT, JSON.stringify({ f, palette })); } catch { /* full */ } }, [f, palette, touched, from]);
  const pickType = (t: string) => {
    setTouched(true);
    const p = PRESETS[t];
    setF((o) => ({ ...o, type: o.type === t ? '' : t, headline: o.headline && !Object.values(PRESETS).some((x) => x.headline === o.headline) ? o.headline : (o.type === t ? '' : p?.headline ?? '') }));
    if (p && f.type !== t) setPalette(p.palette);
  };
  const startOver = () => { try { localStorage.removeItem(DRAFT); } catch { /* ignore */ } setF({ name: '', type: '', customType: '', date: '', time: '', hebrew: '', venue: '', address: '', description: '', hosts: '', headline: '', waze: '', gmaps: '', bookTitle: '', bookSub: '', slug: suggestSlug() }); setPalette(PALETTES[0].id); setRestored(false); setStep(0); };
  const preset = PRESETS[f.type];
  const [showMore, setShowMore] = useState(false);
  const type = f.type === 'אחר' ? f.customType.trim() : f.type;
  const checked = useMemo(() => (sheet ? checkRows(sheet.body, sheet.map) : null), [sheet]);
  const srcName = sources.find((s) => s.id === src)?.name ?? '';

  const problems = [
    !f.name.trim() || f.name.trim().length < 2 ? 'שם האירוע' : '',
    !SLUG_RE.test(f.slug) ? 'כתובת ההזמנה (אותיות קטנות באנגלית, ספרות ומקף)' : '',
    f.type === 'אחר' && !f.customType.trim() ? 'סוג האירוע' : '',
  ].filter(Boolean);
  const canNext = step !== 0 || !problems.length;

  const design: Design = useMemo(() => { const base = resolveDesign({}); const p = PALETTES.find((x) => x.id === palette) ?? PALETTES[0]; const d0 = { ...base, ...applyPalette(base, p), eventType: type } as Design; return { ...d0, ...typeExtras(type, d0, f) } as Design; }, [palette, type, f]);
  const preview = useMemo(() => ({
    id: 'preview', slug: f.slug, name: f.name || 'שם האירוע', hosts: f.hosts || null, headline: f.headline || f.name || 'שם האירוע', intro_text: f.description || null, closing_text: null,
    event_date: f.date || null, weekday_label: f.date ? weekdayLabel(f.date) : null, hebrew_date: f.hebrew || null, reception_time: f.time || null, ceremony_time: null, end_time: null,
    venue_name: f.venue || null, address: f.address || null, waze_url: f.waze || null, gmaps_url: f.gmaps || null, directions: null, parking: null, contact_phone: null, extra_info: null,
    hero_url: cover?.url ?? null, hero_pos: { x: 50, y: 50, zoom: 1, ratio: '4/5' }, video_url: null, design, rsvp_settings: { open: true, max_party: 15 }, media: [],
  }) as unknown as PublicInvitation, [f, cover, design]);

  async function readFile(fl: File) {
    setErr('');
    try {
      let rows: string[][];
      if (/\.csv$|text\/csv/i.test(fl.name + fl.type)) rows = parseCsv(await fl.text());
      else {
        const ExcelJS = (await import('exceljs')).default; const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await fl.arrayBuffer());
        const ws = wb.worksheets[0]; rows = [];
        ws?.eachRow((r) => { const v = (r.values as unknown[]).slice(1).map((c) => (c && typeof c === 'object' ? String((c as { text?: string; result?: unknown }).text ?? (c as { result?: unknown }).result ?? '') : String(c ?? ''))); if (v.some((x) => x.trim())) rows.push(v); });
      }
      if (rows.length < 2) return setErr('בקובץ אין שורות מעבר לכותרת.');
      const head = rows[0].map((h) => String(h).trim());
      setSheet({ name: fl.name, head, body: rows.slice(1), map: head.map(guessField) });
    } catch { setErr('לא הצלחנו לקרוא את הקובץ. שמרו אותו כ-Excel (xlsx) או CSV ונסו שוב.'); }
  }

  async function create() {
    setErr(''); setBusy('יוצרים את האירוע…');
    const res = await fetch('/api/admin/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      name: f.name.trim(), slug: f.slug, eventType: type, event_date: f.date || null, reception_time: f.time || null,
      hebrew_date: f.hebrew.trim() || (f.date ? hebrewDate(f.date) : null), weekday_label: f.date ? weekdayLabel(f.date) : null,
      venue_name: f.venue.trim() || null, address: f.address.trim() || null, intro_text: f.description.trim() || null, hosts: f.hosts.trim() || null, headline: f.headline.trim() || null,
      waze_url: f.waze.trim() || null, gmaps_url: f.gmaps.trim() || null,
      design: start === 'copy' && copy.design ? { eventType: type } : { palette: design.palette, colors: design.colors, styles: design.styles, fall: design.fall, ...typeExtras(type, design, f) },
      from: start === 'copy' ? src : null, copy: start === 'copy' ? copy : undefined,
      guests: guestMode === 'file' && checked ? checked.rows : undefined,
    }) }).then((r) => r.json()).catch(() => ({ ok: false, message: 'אין חיבור לשרת.' }));
    if (!res.ok) { setBusy(''); setErr(res.message ?? 'לא הצלחנו ליצור את האירוע.'); if (res.message?.includes('כתובת')) setStep(0); return; }
    if (cover) {
      setBusy('מעלים את התמונה…');
      const db = supabaseBrowser(); const blob = await shrink(cover.file); const path = `${res.id}/hero-${uid()}.jpg`;
      const up = await db.storage.from('event-media').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (!up.error) await db.from('events').update({ hero_url: db.storage.from('event-media').getPublicUrl(path).data.publicUrl }).eq('id', res.id);
    }
    try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
    router.push(`/admin/events/${res.id}`);
  }

  return (
    <div className="wiz">
      <header className="wiz__top">
        <Link href="/admin" className="wiz__back">→ האירועים שלי</Link>
        <h1>{from ? 'אירוע חדש מתבנית' : 'יצירת הזמנה חדשה'}</h1>
        <div className="wiz__bar" aria-hidden="true"><i style={{ width: `${(step / (STEPS.length - 1)) * 100}%` }} /></div>
        <ol className="wiz__steps" aria-label="שלבים">
          {STEPS.map((s, i) => <li key={s} aria-current={i === step ? 'step' : undefined} className={i < step ? 'is-done' : i === step ? 'is-now' : ''}><button type="button" disabled={i > step} onClick={() => setStep(i)}><b>{i < step ? '✓' : i + 1}</b><span>{s}</span></button></li>)}
        </ol>
      </header>

      <div className={`wiz__body ${step <= 1 ? 'has-preview' : ''}`}>
        <section className="card wiz__card" data-testid={`wiz-step-${step}`}>
          {step === 0 && <>
            {restored && <div className="wiz__restored"><span>המשכנו מאיפה שעצרתם.</span><button type="button" onClick={startOver}>התחלה מחדש</button></div>}
            <div className="wiz__sec">
              <h2>איזה אירוע חוגגים?</h2>
              <div className="wiz__types wiz__chips" role="group" aria-label="סוג האירוע">{EVENT_TYPES.map((t) => (
                <button key={t} type="button" aria-pressed={f.type === t} onClick={() => pickType(t)} style={{ '--hue': TYPE_HUE[t] } as React.CSSProperties}><span className="wiz__ico"><TypeIcon type={t} size={22} /></span><span className="wiz__tname">{t}</span></button>
              ))}</div>
              {f.type === 'אחר' && <input className="field" aria-label="סוג אחר" data-testid="w-custom-type" maxLength={40} placeholder="איזה אירוע?" value={f.customType} onChange={(e) => set('customType', e.target.value)} />}
            </div>
            <div className="wiz__sec">
              <h3><b>1</b>מה</h3>
              <Field label="שם האירוע"><input className="field" data-testid="w-name" maxLength={120} value={f.name} onChange={(e) => set('name', e.target.value)} placeholder={preset?.name ?? 'למשל: החתונה של נועה ואורי'} /></Field>
              <div className="wiz__two">
                <Field label="מי מזמינים"><input className="field" maxLength={120} value={f.hosts} onChange={(e) => set('hosts', e.target.value)} placeholder={preset?.hosts ?? 'למשל: נועה ואורי'} /></Field>
                <Field label="כותרת ההזמנה"><input className="field" maxLength={160} value={f.headline} onChange={(e) => set('headline', e.target.value)} placeholder={preset?.headline ?? 'נשמח לראותכם'} /></Field>
              </div>
              {f.type === BOOK_TYPE && (
                <div className="wiz__two">
                  <Field label="שם הספר"><input className="field" data-testid="w-book-title" maxLength={120} value={f.bookTitle} onChange={(e) => set('bookTitle', e.target.value)} placeholder="יופיע על כריכה תלת-ממדית" /></Field>
                  <Field label="כותרת משנה"><input className="field" maxLength={160} value={f.bookSub} onChange={(e) => set('bookSub', e.target.value)} placeholder="לא חובה" /></Field>
                </div>
              )}
            </div>
            <div className="wiz__sec">
              <h3><b>2</b>מתי</h3>
              <div className="wiz__two">
                <Field label="תאריך"><input className="field" type="date" data-testid="w-date" value={f.date} onChange={(e) => { setTouched(true); setF((o) => ({ ...o, date: e.target.value, hebrew: e.target.value ? hebrewDate(e.target.value) : o.hebrew })); }} /></Field>
                <Field label="שעת קבלת פנים"><input className="field" type="time" data-testid="w-time" value={f.time} onChange={(e) => set('time', e.target.value)} /></Field>
              </div>
              {f.date && <p className="wiz__auto"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>{weekdayLabel(f.date)}{f.hebrew ? ` · ${f.hebrew}` : ''}<button type="button" onClick={() => setShowMore(true)}>שינוי</button></p>}
            </div>
            <div className="wiz__sec">
              <h3><b>3</b>איפה</h3>
              <div className="wiz__two">
                <Field label="שם המקום"><input className="field" data-testid="w-venue" maxLength={120} value={f.venue} onChange={(e) => set('venue', e.target.value)} placeholder="למשל: גן אירועים" /></Field>
                <Field label="כתובת"><input className="field" maxLength={200} value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="רחוב, עיר" /></Field>
              </div>
            </div>
            <details className="wiz__more" open={showMore || undefined}>
              <summary>עוד פרטים (לא חובה)</summary>
              <Field label="תאריך עברי" hint="מתמלא לבד לפי התאריך, ואפשר לשנות."><input className="field" maxLength={60} value={f.hebrew} onChange={(e) => set('hebrew', e.target.value)} /></Field>
              <Field label="כמה מילים על האירוע"><textarea className="field" rows={3} maxLength={1500} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="בשעה טובה… נשמח לחגוג איתכם" /></Field>
            </details>
            <div className="wiz__link">
              <span className="label !mb-0">הקישור שהאורחים יקבלו</span>
              <div className="link-edit" dir="ltr"><span>kidar-rsvp…/</span><input className="field" data-testid="w-slug" aria-label="כתובת ההזמנה" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={60} value={f.slug} aria-invalid={!SLUG_RE.test(f.slug)} onChange={(e) => set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} /></div>
              <small>{SLUG_RE.test(f.slug) ? 'נבחר לבד, ואפשר לשנות. אותיות קטנות באנגלית, ספרות ומקף.' : 'לפחות 3 תווים: אותיות קטנות באנגלית, ספרות ומקף.'}</small>
            </div>
          </>}

          {step === 1 && <>
            <h2>עיצוב ההזמנה</h2>
            {start === 'copy' && copy.design && <p className="notice">העיצוב יועתק מ״{srcName}״. אפשר לשנות אותו בשלב הבא, או לבטל את ההעתקה בשלב 4.</p>}
            <div><span className="label">פלטת צבעים</span>
              <div className="wiz__pals" role="group" aria-label="פלטת צבעים">{PALETTES.map((p) => <button key={p.id} type="button" aria-pressed={palette === p.id} onClick={() => setPalette(p.id)} title={p.name}><span>{[p.colors.bg, p.colors.soft, p.colors.accent, p.colors.ink].map((c) => <i key={c} style={{ background: c }} />)}</span><small>{p.name}</small></button>)}</div>
            </div>
            <div><span className="label">תמונה ראשית</span>
              <label role="button" className="ph-drop"><b>{cover ? 'החלפת התמונה' : 'העלאת תמונה ראשית'}</b><small>{cover ? cover.file.name : 'אפשר גם בלי: תוצג תמונת ברירת מחדל'}</small>
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const fl = e.target.files?.[0]; if (fl) setCover({ file: fl, url: URL.createObjectURL(fl) }); e.target.value = ''; }} /></label>
            </div>
            <div className="wiz__two">
              <Field label="קישור Waze (לא חובה)"><input className="field" dir="ltr" inputMode="url" value={f.waze} onChange={(e) => set('waze', e.target.value)} placeholder="https://waze.com/ul/..." /></Field>
              <Field label="קישור Google Maps (לא חובה)"><input className="field" dir="ltr" inputMode="url" value={f.gmaps} onChange={(e) => set('gmaps', e.target.value)} placeholder="https://maps.google.com/..." /></Field>
            </div>
            <p className="text-sm text-muted">כל שאר הטקסטים, הגדלים והאנימציות נערכים אחר כך בעורך ההזמנה המלא.</p>
          </>}

          {step === 2 && <>
            <h2>מוזמנים</h2>
            <div className="wiz__opts" role="radiogroup">
              <label className={guestMode === 'empty' ? 'is-on' : ''}><input type="radio" name="gm" checked={guestMode === 'empty'} onChange={() => setGuestMode('empty')} /><b>רשימה ריקה</b><span>מוסיפים מוזמנים אחר כך, או שהם נרשמים בעצמם דרך ההזמנה.</span></label>
              <label className={guestMode === 'file' ? 'is-on' : ''}><input type="radio" name="gm" data-testid="w-import" checked={guestMode === 'file'} onChange={() => setGuestMode('file')} /><b>ייבוא מקובץ Excel או CSV</b><span>בודקים את הקובץ לפני שמשהו נשמר.</span></label>
            </div>
            {guestMode === 'file' && <>
              <label role="button" className="ph-drop"><b>{sheet ? `קובץ: ${sheet.name}` : 'בחירת קובץ'}</b><small>xlsx או csv, שורה ראשונה עם כותרות</small>
                <input ref={file} type="file" data-testid="w-file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => { const fl = e.target.files?.[0]; if (fl) void readFile(fl); e.target.value = ''; }} /></label>
              {sheet && checked && <>
                <div><span className="label">איזו עמודה היא מה</span>
                  <div className="wiz__map">{sheet.head.map((h, i) => (
                    <label key={i}><span>{h || `עמודה ${i + 1}`}</span><select className="field" data-testid={`w-map-${i}`} value={sheet.map[i]} onChange={(e) => setSheet({ ...sheet, map: sheet.map.map((m, j) => (j === i ? e.target.value as ImportField : m)) })}>{IMPORT_FIELDS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>
                  ))}</div>
                </div>
                {!sheet.map.includes('family_name') && <p className="notice notice-bad">בחרו איזו עמודה היא השם.</p>}
                <div className="wiz__check" data-testid="w-check">
                  <span className="is-ok"><b>{checked.rows.length}</b> ייובאו</span>
                  <span className={checked.problems.length ? 'is-warn' : ''}><b>{checked.problems.length}</b> בעיות</span>
                  <span className={checked.duplicates.length ? 'is-warn' : ''}><b>{checked.duplicates.length}</b> כפילויות שיושמטו</span>
                </div>
                {(checked.problems.length > 0 || checked.duplicates.length > 0) && <ul className="wiz__issues">
                  {checked.problems.slice(0, 8).map((p) => <li key={`p${p.line}`}>שורה {p.line}: {p.why}</li>)}
                  {checked.duplicates.slice(0, 8).map((d) => <li key={`d${d.line}`}>שורה {d.line}: {d.why} כמו שורה {d.of}</li>)}
                </ul>}
                {checked.rows.length > 0 && <div className="wiz__table"><table><thead><tr><th>שם</th><th>טלפון</th><th>מבוגרים</th><th>ילדים</th><th>קבוצה</th></tr></thead><tbody>
                  {checked.rows.slice(0, 6).map((r, i) => <tr key={i}><td>{r.family_name}</td><td dir="ltr">{r.phone}</td><td>{r.adults}</td><td>{r.children}</td><td>{r.group_name}</td></tr>)}
                </tbody></table>{checked.rows.length > 6 && <p className="text-xs text-muted">ועוד {checked.rows.length - 6}…</p>}</div>}
                <p className="text-xs text-muted">המוזמנים נכנסים רק לאירוע החדש. שום דבר לא מתמזג עם מוזמנים של אירועים אחרים.</p>
              </>}
            </>}
          </>}

          {step === 3 && <>
            <h2>הגדרות פתיחה</h2>
            <div className="wiz__opts" role="radiogroup">
              <label className={start === 'default' ? 'is-on' : ''}><input type="radio" name="st" checked={start === 'default'} onChange={() => setStart('default')} /><b>הגדרות ברירת מחדל</b><span>הזמנה נקייה עם העיצוב שבחרתם.</span></label>
              <label className={start === 'copy' ? 'is-on' : ''}><input type="radio" name="st" data-testid="w-copy" checked={start === 'copy'} disabled={!sources.length} onChange={() => setStart('copy')} /><b>להתחיל מאירוע קיים</b><span>{sources.length ? 'מעתיקים הגדרות בלבד, אף פעם לא מוזמנים או תשובות.' : 'אין עדיין אירועים להעתיק מהם.'}</span></label>
            </div>
            {start === 'copy' && <>
              <Field label="מאיזה אירוע"><select className="field" data-testid="w-src" value={src} onChange={(e) => setSrc(e.target.value)}>{sources.map((s) => <option key={s.id} value={s.id}>{s.name}{s.type ? ` · ${s.type}` : ''}</option>)}</select></Field>
              <div className="wiz__boxes">{(Object.keys(COPY_LABEL) as (keyof Copy)[]).map((k) => <label key={k}><input type="checkbox" data-testid={`w-copy-${k}`} checked={copy[k]} onChange={(e) => setCopy({ ...copy, [k]: e.target.checked })} />{COPY_LABEL[k]}</label>)}</div>
              <p className="notice">לא מועתקים לעולם: מוזמנים, תשובות, סטטיסטיקה, היסטוריית שליחות, חיבור WhatsApp, קישורים ציבוריים וקישור קצר. האירוע החדש מקבל כתובת משלו.</p>
            </>}
          </>}

          {step === 4 && <>
            <h2>סיכום</h2>
            <dl className="wiz__sum" data-testid="w-summary">
              <div><dt>שם</dt><dd>{f.name}</dd></div>
              {type && <div><dt>סוג</dt><dd>{type}</dd></div>}
              <div><dt>מועד</dt><dd>{f.date ? f.date.split('-').reverse().join('.') : 'יקבע אחר כך'}{f.time ? ` · ${f.time}` : ''}{f.hebrew ? ` · ${f.hebrew}` : ''}</dd></div>
              {(f.venue || f.address) && <div><dt>מקום</dt><dd>{[f.venue, f.address].filter(Boolean).join(', ')}</dd></div>}
              <div><dt>כתובת ההזמנה</dt><dd dir="ltr">/{f.slug}</dd></div>
              <div><dt>עיצוב</dt><dd>{start === 'copy' && copy.design ? `מועתק מ״${srcName}״` : PALETTES.find((p) => p.id === palette)?.name}{cover ? ' · עם תמונה ראשית' : ''}</dd></div>
              <div><dt>מוזמנים</dt><dd>{guestMode === 'file' && checked ? `${checked.rows.length} מקובץ` : 'רשימה ריקה'}</dd></div>
              {start === 'copy' && <div><dt>מועתק מ״{srcName}״</dt><dd>{(Object.keys(COPY_LABEL) as (keyof Copy)[]).filter((k) => copy[k]).map((k) => COPY_LABEL[k]).join(' · ') || 'כלום'}</dd></div>}
            </dl>
            <p className="text-sm text-muted">האירוע ייווצר כטיוטה. אורחים יוכלו לפתוח אותו רק אחרי שתפרסמו אותו בעורך.</p>
          </>}

          {err && <p role="alert" className="notice notice-bad" data-testid="w-error">{err}</p>}
          <div className="wiz__nav">
            {step > 0 && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setStep(step - 1)}>הקודם</button>}
            {step < 4 ? <button type="button" className="btn" data-testid="w-next" disabled={!canNext || (step === 2 && guestMode === 'file' && (!checked || !sheet?.map.includes('family_name')))} onClick={() => setStep(step + 1)}>הבא</button>
              : <button type="button" className="btn" data-testid="w-create" disabled={!!busy || !!problems.length} onClick={create}>{busy || 'יצירת האירוע'}</button>}
            {step === 0 && problems.length > 0 && f.name && <span className="text-xs text-muted">חסר: {problems.join(', ')}</span>}
          </div>
        </section>

        {step === 0 && !peek && (
          <button type="button" className="wiz__peek" data-testid="w-peek" onClick={() => setPeek(true)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>תצוגה מקדימה
          </button>
        )}
        {step <= 1 && (
          <aside className={`wiz__preview ${step === 0 ? 'is-side' : ''}${peek ? ' is-open' : ''}`} aria-label="תצוגה מקדימה" role={peek ? 'dialog' : undefined} aria-modal={peek || undefined}>
            <div className="wiz__pvhead">
              <span className="wiz__live"><i aria-hidden="true" />תצוגה חיה</span>
              <div className="wiz__dev" role="tablist" aria-label="מכשיר">{(['phone', 'desktop'] as const).map((d) => (
                <button key={d} type="button" role="tab" aria-selected={device === d} onClick={() => setDevice(d)} aria-label={d === 'phone' ? 'טלפון' : 'מחשב'}>
                  {d === 'phone'
                    ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>
                    : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2.5" y="4" width="19" height="13" rx="2" /><path d="M8 20.5h8M12 17v3.5" /></svg>}
                  <span>{d === 'phone' ? 'טלפון' : 'מחשב'}</span>
                </button>
              ))}</div>
              {peek && <button type="button" className="wiz__pvclose" aria-label="סגירת התצוגה" onClick={() => setPeek(false)}>×</button>}
            </div>
            <div className="wiz__stage">
              {device === 'phone' ? (
                <div className="pm" data-testid="preview-phone">
                  <div className="pm__screen">
                    <div className="pm__status" aria-hidden="true"><b>9:41</b><i className="pm__island" /><span className="pm__sig"><i /><i /><i /><i /></span></div>
                    <Scaled base={390}><InvitationView data={preview} preview /></Scaled>
                  </div>
                </div>
              ) : (
                <div className="bm" data-testid="preview-desktop">
                  <div className="bm__top" aria-hidden="true"><span className="bm__dots"><i /><i /><i /></span><span className="bm__url" dir="ltr">kidar-rsvp.vercel.app/{f.slug}</span></div>
                  <div className="bm__screen"><Scaled base={1280}><InvitationView data={preview} preview /></Scaled></div>
                </div>
              )}
            </div>
            <p className="wiz__pvlink" dir="ltr" suppressHydrationWarning>/{f.slug}</p>
          </aside>
        )}
      </div>
    </div>
  );
}

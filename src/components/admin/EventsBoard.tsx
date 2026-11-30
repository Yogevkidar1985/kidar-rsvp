'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { EVENT_TYPES, LIFECYCLE_LABEL, lifecycle, typeOf, todayIL, type Lifecycle } from '@/lib/events-meta';
import { img } from '@/lib/img';
import { DEFAULT_HERO } from '@/lib/defaults';
import { computeStats } from '@/lib/stats';
import type { Guest } from '@/lib/types';
import { Icon } from './icons';
import { Modal, ToastProvider, useToast, dbError } from './ui';

export type BoardEvent = { id: string; name: string; slug: string; event_date: string | null; reception_time: string | null; venue_name: string | null; address: string | null; hero_url: string | null; design: Record<string, unknown> & { eventType?: string; archivedAt?: string | null; deletedAt?: string | null }; published: boolean; created_at: string; updated_at: string };
export type GuestLite = Pick<Guest, 'event_id' | 'status' | 'adults' | 'children' | 'babies' | 'allocated_seats' | 'updated_at'>;

const TONE: Record<Lifecycle, string> = { draft: 'is-draft', active: 'is-active', completed: 'is-done', archived: 'is-archived', deleted: 'is-deleted' };
const fmtDate = (d: string | null) => (d ? d.split('-').reverse().join('.') : 'בלי תאריך');
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'עכשיו' : m < 60 ? `לפני ${m} דק׳` : m < 1440 ? `לפני ${Math.round(m / 60)} שע׳` : `לפני ${Math.round(m / 1440)} ימים`;
};

export default function EventsBoard(props: { events: BoardEvent[]; guests: GuestLite[]; roles: Record<string, string>; email: string }) {
  return <ToastProvider><Board {...props} /></ToastProvider>;
}

function Board({ events: initial, guests, roles, email }: { events: BoardEvent[]; guests: GuestLite[]; roles: Record<string, string>; email: string }) {
  const router = useRouter();
  const toast = useToast();
  const db = supabaseBrowser();
  const [events, setEvents] = useState(initial);
  useEffect(() => setEvents(initial), [initial]);
  const [q, setQ] = useState('');
  const [fStatus, setFStatus] = useState<'' | Lifecycle>('');
  const [fType, setFType] = useState('');
  const [sort, setSort] = useState<'date' | 'updated' | 'name'>('date');
  const [menu, setMenu] = useState<string | null>(null);
  const [del, setDel] = useState<{ e: BoardEvent; forever: boolean } | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const today = todayIL();

  // each event's numbers, counted from its own guests only
  const stats = useMemo(() => {
    const by = new Map<string, GuestLite[]>();
    for (const g of guests) { const l = by.get(g.event_id) ?? []; l.push(g); by.set(g.event_id, l); }
    return new Map(events.map((e) => [e.id, computeStats((by.get(e.id) ?? []) as Guest[])]));
  }, [events, guests]);
  const lastTouch = useMemo(() => { const m = new Map<string, string>(); for (const g of guests) if (!m.has(g.event_id) || g.updated_at > m.get(g.event_id)!) m.set(g.event_id, g.updated_at); return m; }, [guests]);
  const touched = (e: BoardEvent) => { const g = lastTouch.get(e.id); return g && g > e.updated_at ? g : e.updated_at; };

  const types = useMemo(() => [...new Set([...EVENT_TYPES, ...events.map((e) => typeOf(e)).filter(Boolean)])], [events]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return events
      .filter((e) => { const lc = lifecycle(e, today); return fStatus ? lc === fStatus : lc !== 'deleted'; })
      .filter((e) => !fType || typeOf(e) === fType)
      .filter((e) => !s || [e.name, typeOf(e), e.venue_name, e.address, e.slug, fmtDate(e.event_date), e.event_date].some((x) => (x ?? '').toLowerCase().includes(s)))
      .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'he')
        : sort === 'updated' ? touched(b).localeCompare(touched(a))
        : (a.event_date ?? '9999').localeCompare(b.event_date ?? '9999'));
  }, [events, q, fStatus, fType, sort, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = events.filter((e) => !['deleted', 'archived'].includes(lifecycle(e, today)));
  const total = live.reduce((a, e) => { const s = stats.get(e.id)!; return { fam: a.fam + s.families, invited: a.invited + s.invitedTotal, coming: a.coming + s.attendingPeople, answered: a.answered + (s.families - s.pendingFamilies) }; }, { fam: 0, invited: 0, coming: 0, answered: 0 });
  const counts = Object.fromEntries((['active', 'draft', 'completed', 'archived', 'deleted'] as Lifecycle[]).map((k) => [k, events.filter((e) => lifecycle(e, today) === k).length]));

  async function setFlag(e: BoardEvent, key: 'archivedAt' | 'deletedAt', on: boolean, done: string) {
    setMenu(null); setBusy(true);
    const { data: cur } = await db.from('events').select('design').eq('id', e.id).maybeSingle();
    const design = { ...((cur?.design as Record<string, unknown>) ?? e.design), [key]: on ? new Date().toISOString() : null };
    const { data, error } = await db.from('events').update({ design }).eq('id', e.id).select('id,name,slug,event_date,reception_time,venue_name,address,hero_url,design,published,created_at,updated_at').single();
    setBusy(false);
    if (error || !data) return toast(dbError(error), true);
    setEvents((l) => l.map((x) => (x.id === e.id ? (data as BoardEvent) : x))); toast(done);
  }
  async function deleteForever(e: BoardEvent) {
    setBusy(true);
    // a full backup file is saved on this device first; without it nothing is deleted
    const r = await fetch(`/api/admin/backup?event=${e.id}`);
    if (!r.ok) { setBusy(false); return toast('לא הצלחנו להוריד גיבוי, ולכן האירוע לא נמחק.', true); }
    const blob = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `backup-${e.slug}-before-delete.json`; a.click(); URL.revokeObjectURL(a.href);
    const { error } = await db.from('events').delete().eq('id', e.id);
    setBusy(false); setDel(null); setTyped('');
    if (error) return toast(dbError(error), true);
    setEvents((l) => l.filter((x) => x.id !== e.id)); toast('האירוע נמחק לצמיתות. קובץ הגיבוי נשמר אצלכם.');
  }

  return (
    <div className="evb" onClick={() => menu && setMenu(null)}>
      <header className="evb__top">
        <div><span className="evb__brand">KIDAR RSVP</span><h1>האירועים שלי</h1><p>{email}</p></div>
        <Link href="/admin/new" className="btn evb__new" data-testid="new-event"><span aria-hidden>+</span> יצירת הזמנה חדשה</Link>
      </header>

      <section className="evb__sum" aria-label="סיכום כל האירועים" data-testid="global-sum">
        <div><b>{live.length}</b><span>אירועים פעילים וטיוטות</span></div>
        <div><b>{total.fam}</b><span>משפחות מוזמנות</span></div>
        <div><b>{total.coming}</b><span>אנשים אישרו הגעה</span></div>
        <div><b>{total.fam ? Math.round((total.answered / total.fam) * 100) : 0}%</b><span>אחוז מענה כולל</span></div>
      </section>

      <div className="evb__tools">
        <input className="field" type="search" placeholder="חיפוש לפי שם, סוג, תאריך או מקום" aria-label="חיפוש אירועים" data-testid="event-search" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="evb__chips" role="group" aria-label="סינון לפי מצב">
          {([['', 'הכול'], ['active', 'פעילים'], ['draft', 'טיוטות'], ['completed', 'הסתיימו'], ['archived', 'ארכיון'], ['deleted', 'סל מחזור']] as const).map(([k, label]) => (
            (k === '' || k === 'active' || k === 'draft' || counts[k] > 0) && <button key={k} type="button" aria-pressed={fStatus === k} data-testid={`f-${k || 'all'}`} onClick={() => setFStatus(k)}>{label}{k && counts[k] ? <i>{counts[k]}</i> : null}</button>
          ))}
        </div>
        <div className="evb__sel">
          <select className="field" aria-label="סינון לפי סוג" data-testid="f-type" value={fType} onChange={(e) => setFType(e.target.value)}><option value="">כל הסוגים</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
          <select className="field" aria-label="מיון" data-testid="sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="date">לפי תאריך האירוע</option><option value="updated">עודכנו לאחרונה</option><option value="name">לפי שם</option></select>
        </div>
      </div>

      {!events.length ? (
        <div className="card evb__empty"><b>עדיין אין אירועים</b><p>יוצרים את האירוע הראשון ומקבלים לו מרחב עבודה משלו: הזמנה, מוזמנים, הושבה ו-WhatsApp.</p><Link href="/admin/new" className="btn">יצירת הזמנה חדשה</Link></div>
      ) : !shown.length ? (
        <div className="card evb__empty"><b>אין אירועים שמתאימים לחיפוש</b><button type="button" className="btn btn-ghost" onClick={() => { setQ(''); setFStatus(''); setFType(''); }}>ניקוי הסינון</button></div>
      ) : (
        <ul className="evb__grid" data-testid="event-cards">
          {shown.map((e) => {
            const s = stats.get(e.id)!; const lc = lifecycle(e, today); const base = `/admin/events/${e.id}`;
            const rate = s.families ? Math.round(((s.families - s.pendingFamilies) / s.families) * 100) : 0;
            const owner = roles[e.id] === 'owner'; const editor = owner || roles[e.id] === 'editor';
            const parts = [[s.attendingFamilies, '#1e9a6c'], [s.maybeFamilies, '#d99a2b'], [s.declinedFamilies, '#d94a4a'], [s.pendingFamilies, '#c5ccd8']] as const;
            return (
              <li key={e.id} className={`card evc ${TONE[lc]}`} data-testid="event-card" data-event={e.id}>
                <Link href={base} className="evc__cover" aria-label={`פתיחת ${e.name}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={e.hero_url ? img(e.hero_url, 640) : DEFAULT_HERO} alt="" loading="lazy" decoding="async" />
                  <span className={`evc__status ${TONE[lc]}`}>{LIFECYCLE_LABEL[lc]}</span>
                </Link>
                <div className="evc__body">
                  <div className="evc__head">
                    <div className="min-w-0">
                      {typeOf(e) && <span className="evc__type">{typeOf(e)}</span>}
                      <Link href={base} className="evc__name">{e.name}</Link>
                      <p className="evc__meta">{fmtDate(e.event_date)}{e.reception_time ? ` · ${e.reception_time}` : ''}{e.venue_name ? ` · ${e.venue_name}` : ''}</p>
                    </div>
                    <div className="evc__menu" onClick={(x) => x.stopPropagation()}>
                      <button type="button" className="btn btn-ghost btn-icon" aria-label={`פעולות על ${e.name}`} aria-expanded={menu === e.id} data-testid="event-menu" onClick={() => setMenu(menu === e.id ? null : e.id)}><Icon name="more" /></button>
                      {menu === e.id && (
                        <div className="evc__pop" role="menu">
                          <Link role="menuitem" href={base}>לוח האירוע</Link>
                          <Link role="menuitem" href={`${base}/editor`}>עריכת ההזמנה</Link>
                          <Link role="menuitem" href={`${base}/guests`}>ניהול מוזמנים</Link>
                          <Link role="menuitem" href={`${base}/whatsapp`}>הזמנות WhatsApp</Link>
                          <Link role="menuitem" href={`${base}/tables`}>סידור הושבה</Link>
                          <Link role="menuitem" href={`${base}#stats`}>סטטיסטיקה</Link>
                          <hr />
                          <Link role="menuitem" href={`/admin/new?from=${e.id}`} data-testid="act-duplicate">שכפול כתבנית לאירוע חדש</Link>
                          {editor && lc !== 'deleted' && (lc === 'archived'
                            ? <button role="menuitem" type="button" data-testid="act-restore" disabled={busy} onClick={() => setFlag(e, 'archivedAt', false, 'האירוע הוחזר מהארכיון')}>החזרה מהארכיון</button>
                            : <button role="menuitem" type="button" data-testid="act-archive" disabled={busy} onClick={() => setFlag(e, 'archivedAt', true, 'האירוע הועבר לארכיון. הוא נשמר במלואו לקריאה.')}>העברה לארכיון</button>)}
                          {editor && lc === 'deleted' && <button role="menuitem" type="button" data-testid="act-undelete" disabled={busy} onClick={() => setFlag(e, 'deletedAt', false, 'האירוע הוחזר מסל המחזור')}>החזרה מסל המחזור</button>}
                          {owner && <button role="menuitem" type="button" className="is-danger" data-testid="act-delete" onClick={() => { setMenu(null); setTyped(''); setDel({ e, forever: lc === 'deleted' }); }}>{lc === 'deleted' ? 'מחיקה לצמיתות' : 'מחיקה'}</button>}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="evc__nums">
                    <div className="is-key"><b>{s.attendingPeople}</b><span>אישרו הגעה</span></div>
                    <div><b>{s.families}</b><span>משפחות</span></div>
                    <div><b>{rate}%</b><span>השיבו</span></div>
                  </div>
                  <div className="evc__bar" role="img" aria-label={`מגיעים ${s.attendingFamilies}, לא בטוחים ${s.maybeFamilies}, לא מגיעים ${s.declinedFamilies}, טרם השיבו ${s.pendingFamilies}`}>
                    {s.families ? parts.filter(([n]) => n > 0).map(([n, c], i) => <i key={i} style={{ width: `${(n / s.families) * 100}%`, background: c }} />) : <i style={{ width: '100%', background: '#eef1f5' }} />}
                  </div>
                  <ul className="evc__legend">
                    <li><i style={{ background: '#1e9a6c' }} />{s.attendingFamilies} מגיעים</li>
                    <li><i style={{ background: '#d99a2b' }} />{s.maybeFamilies} לא בטוחים</li>
                    <li><i style={{ background: '#d94a4a' }} />{s.declinedFamilies} לא מגיעים</li>
                    <li><i style={{ background: '#c5ccd8' }} />{s.pendingFamilies} טרם השיבו</li>
                  </ul>
                  <div className="evc__foot"><span>עודכן {ago(touched(e))}</span><Link href={base} className="btn btn-sm">פתיחה</Link></div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {del && (
        <Modal title={del.forever ? 'מחיקה לצמיתות' : 'העברה לסל המחזור'} onClose={() => setDel(null)}>
          {del.forever ? <>
            <p className="text-sm">האירוע <b>{del.e.name}</b> יימחק לצמיתות, עם כל המוזמנים, התשובות, ההושבה וההיסטוריה שלו. אירועים אחרים לא ייפגעו.</p>
            <p className="mt-2 text-sm text-muted">לפני המחיקה יירד אליכם קובץ גיבוי מלא, וממנו אפשר לשחזר. כדי לאשר, כתבו את שם האירוע:</p>
            <input className="field mt-3" aria-label="שם האירוע לאישור" data-testid="delete-name" value={typed} onChange={(x) => setTyped(x.target.value)} />
            <div className="mt-4 flex gap-2"><button className="btn btn-danger" data-testid="delete-yes" disabled={busy || typed.trim() !== del.e.name.trim()} onClick={() => deleteForever(del.e)}>{busy ? 'מגבים ומוחקים…' : 'הורדת גיבוי ומחיקה'}</button><button className="btn btn-ghost" onClick={() => setDel(null)}>ביטול</button></div>
          </> : <>
            <p className="text-sm">האירוע <b>{del.e.name}</b> יוסתר מהרשימה ויעבור לסל המחזור. שום מידע לא נמחק: אפשר להחזיר אותו בכל רגע מ״סל מחזור״.</p>
            <p className="mt-2 text-sm text-muted">ההזמנה תפסיק להיות זמינה לאורחים עד שתחזירו אותו.</p>
            <div className="mt-4 flex gap-2"><button className="btn btn-danger" data-testid="delete-yes" disabled={busy} onClick={async () => { const e = del.e; setDel(null); await setFlag(e, 'deletedAt', true, 'האירוע הועבר לסל המחזור'); }}>העברה לסל המחזור</button><button className="btn btn-ghost" onClick={() => setDel(null)}>ביטול</button></div>
          </>}
        </Modal>
      )}
    </div>
  );
}

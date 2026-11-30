'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { LIFECYCLE_LABEL, lifecycle, typeOf } from '@/lib/events-meta';

type Lite = { id: string; name: string; event_date: string | null; published: boolean; design: { eventType?: string; archivedAt?: string | null; deletedAt?: string | null } | null };
const RECENT = 'kidar:recent-events';
export const rememberEvent = (id: string) => { try { const l = JSON.parse(localStorage.getItem(RECENT) ?? '[]') as string[]; localStorage.setItem(RECENT, JSON.stringify([id, ...l.filter((x) => x !== id)].slice(0, 6))); } catch { /* ignore */ } };

/**
 * The current event's name, opening a list of the others: recent first, then the active ones, then the rest.
 * Picking one goes straight to the same page in that event; the page loads that event's data afresh, so nothing of the previous one stays on screen.
 */
export default function EventSwitcher({ current, name, sub, compact }: { current: string; name: string; sub?: React.ReactNode; compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Lite[] | null>(null);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { rememberEvent(current); }, [current]);
  useEffect(() => {
    if (!open || list) return;
    supabaseBrowser().from('events').select('id,name,event_date,published,design').order('event_date', { ascending: true, nullsFirst: false })
      .then(({ data }) => setList(((data ?? []) as Lite[]).filter((e) => !e.design?.deletedAt)));
  }, [open, list]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc); };
  }, [open]);
  const sections = useMemo(() => {
    if (!list) return [];
    const s = q.trim().toLowerCase();
    const hit = list.filter((e) => !s || [e.name, typeOf(e), e.event_date].some((x) => (x ?? '').toLowerCase().includes(s)));
    if (s) return [{ title: 'תוצאות', items: hit }];
    let recent: string[] = []; try { recent = JSON.parse(localStorage.getItem(RECENT) ?? '[]'); } catch { /* ignore */ }
    const r = recent.map((id) => hit.find((e) => e.id === id)).filter((e): e is Lite => !!e && e.id !== current).slice(0, 4);
    const act = hit.filter((e) => ['active', 'draft'].includes(lifecycle(e)) && !r.includes(e));
    const rest = hit.filter((e) => !r.includes(e) && !act.includes(e));
    return [{ title: 'לאחרונה', items: r }, { title: 'פעילים', items: act }, { title: 'שאר האירועים', items: rest }].filter((x) => x.items.length);
  }, [list, q, current]);
  const go = (id: string) => {
    setOpen(false);
    const tail = (typeof window !== 'undefined' ? window.location.pathname : '').replace(/^\/admin\/events\/[^/]+/, '');
    router.push(`/admin/events/${id}${tail}`);
  };
  return (
    <div className={`evsw ${compact ? 'is-compact' : ''}`} ref={box}>
      <button type="button" className="evsw__btn" aria-haspopup="listbox" aria-expanded={open} data-testid="event-switcher" onClick={() => setOpen(!open)}>
        <span className="min-w-0"><b>{name}</b>{sub && <span className="evsw__sub">{sub}</span>}</span>
        <i aria-hidden />
      </button>
      {open && (
        <div className="evsw__pop" role="dialog" aria-label="מעבר בין אירועים">
          <input className="field" type="search" autoFocus placeholder="חיפוש אירוע" aria-label="חיפוש אירוע" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="evsw__list" role="listbox">
            {!list ? <p className="evsw__empty">טוענים…</p> : !sections.length ? <p className="evsw__empty">לא נמצא אירוע</p> : sections.map((s) => (
              <div key={s.title}><span className="evsw__title">{s.title}</span>
                {s.items.map((e) => (
                  <button key={e.id} type="button" role="option" aria-selected={e.id === current} data-testid="switch-to" onClick={() => go(e.id)}>
                    <b>{e.name}</b><span>{[typeOf(e), e.event_date?.split('-').reverse().join('.'), LIFECYCLE_LABEL[lifecycle(e)]].filter(Boolean).join(' · ')}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="evsw__foot"><Link href="/admin" onClick={() => setOpen(false)}>כל האירועים</Link><Link href="/admin/new" onClick={() => setOpen(false)}>+ אירוע חדש</Link></div>
        </div>
      )}
    </div>
  );
}

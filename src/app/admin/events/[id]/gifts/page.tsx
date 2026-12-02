'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useEvent } from '@/components/admin/EventContext';
import { PageHead } from '@/components/admin/Shell';
import { Field, Modal, dbError, useToast } from '@/components/admin/ui';
import { Icon } from '@/components/admin/icons';
import { METHODS, SIDES, STATUSES, attendedLabel, giftStats, giftsMessage, giftsWorkbook, ils, methodLabel, sideLabel, statusLabel, type Gift, type GiftMethod, type GiftSide, type GiftStatus } from '@/lib/gifts';

type Draft = { giver_name: string; guest_id: string | null; amount: string; method: GiftMethod; side: GiftSide; status: GiftStatus; attended: '' | 'yes' | 'no'; notes: string };
const EMPTY: Draft = { giver_name: '', guest_id: null, amount: '', method: 'cash', side: 'unknown', status: 'received', attended: '', notes: '' };

/** Gifts: who brought what, how it was paid and from which side, with the counts, an Excel file and a summary to share. */
export default function GiftsPage() {
  const { event, guests, canEdit } = useEvent();
  const db = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'setup'>('loading');
  const [edit, setEdit] = useState<{ id: string | null; d: Draft } | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState(''); const [fSide, setFSide] = useState(''); const [fMethod, setFMethod] = useState(''); const [fStatus, setFStatus] = useState(''); const [fAtt, setFAtt] = useState('');
  const [sort, setSort] = useState<'amount' | 'name' | 'new'>('amount');
  const [share, setShare] = useState(false);
  const [gone, setGone] = useState<Gift | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await db.from('gifts').select('*').eq('event_id', event.id).order('created_at', { ascending: false });
    if (error) { setState(/gifts|relation|schema cache|42P01|PGRST2/.test(`${error.message} ${error.code}`) ? 'setup' : 'ready'); if (!/gifts|relation|schema cache|42P01|PGRST2/.test(`${error.message} ${error.code}`)) toast(dbError(error), true); return; }
    setGifts(((data ?? []) as Gift[]).map((g) => ({ ...g, amount: Number(g.amount) || 0 }))); setState('ready');
  }, [db, event.id, toast]);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const t = q.trim();
    const l = gifts.filter((g) => (!t || g.giver_name.includes(t) || (g.notes ?? '').includes(t))
      && (!fSide || g.side === fSide) && (!fMethod || g.method === fMethod) && (!fStatus || g.status === fStatus)
      && (!fAtt || (fAtt === 'yes' ? g.attended === true : fAtt === 'no' ? g.attended === false : g.attended === null)));
    return [...l].sort((a, b) => sort === 'amount' ? b.amount - a.amount || a.giver_name.localeCompare(b.giver_name, 'he') : sort === 'name' ? a.giver_name.localeCompare(b.giver_name, 'he') : b.created_at.localeCompare(a.created_at));
  }, [gifts, q, fSide, fMethod, fStatus, fAtt, sort]);
  const isFiltered = !!(q.trim() || fSide || fMethod || fStatus || fAtt);
  const all = useMemo(() => giftStats(gifts), [gifts]);
  const view = useMemo(() => giftStats(filtered), [filtered]);
  const maxSide = Math.max(1, ...all.bySide.map((x) => x.sum)); const maxMethod = Math.max(1, ...all.byMethod.map((x) => x.sum));

  const open = (g?: Gift) => setEdit(g ? { id: g.id, d: { giver_name: g.giver_name, guest_id: g.guest_id, amount: String(g.amount), method: g.method, side: g.side, status: g.status, attended: g.attended === true ? 'yes' : g.attended === false ? 'no' : '', notes: g.notes ?? '' } } : { id: null, d: { ...EMPTY } });
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setEdit((e) => (e ? { ...e, d: { ...e.d, [k]: v } } : e));
  // a name typed from the guest list ties the gift to that family and says whether it came
  const pickName = (name: string) => {
    const g = guests.find((x) => x.family_name === name.trim());
    setEdit((e) => e && ({ ...e, d: { ...e.d, giver_name: name, guest_id: g?.id ?? null, attended: g ? (g.arrived || g.status === 'attending' ? 'yes' : g.status === 'declined' ? 'no' : e.d.attended) : e.d.attended } }));
  };
  async function save(ev: React.FormEvent) {
    ev.preventDefault(); if (!edit) return;
    const d = edit.d; const amount = Number(String(d.amount).replace(/[^\d.]/g, ''));
    if (!d.giver_name.trim()) return toast('נא לכתוב שם', true);
    if (!Number.isFinite(amount) || amount < 0) return toast('הסכום לא תקין', true);
    const row = { giver_name: d.giver_name.trim(), guest_id: d.guest_id, amount, method: d.method, side: d.side, status: d.status, attended: d.attended === 'yes' ? true : d.attended === 'no' ? false : null, notes: d.notes.trim() || null };
    setBusy(true);
    const res = edit.id ? await db.from('gifts').update(row).eq('id', edit.id) : await db.from('gifts').insert({ ...row, event_id: event.id });
    setBusy(false);
    if (res.error) return toast(dbError(res.error), true);
    toast(edit.id ? 'המתנה עודכנה' : 'המתנה נוספה'); setEdit(null); await load();
  }
  async function remove(g: Gift) {
    const { error } = await db.from('gifts').delete().eq('id', g.id);
    if (error) return toast(dbError(error), true);
    setGone(g); await load(); window.setTimeout(() => setGone((x) => (x?.id === g.id ? null : x)), 12000);
  }
  async function undo() {
    if (!gone) return; const { id: _id, created_at: _c, updated_at: _u, ...rest } = gone; void _id; void _c; void _u;
    const { error } = await db.from('gifts').insert(rest); setGone(null);
    if (error) return toast(dbError(error), true); toast('המתנה הוחזרה'); await load();
  }

  const fileName = `${event.slug}-gifts${isFiltered ? '-filtered' : ''}.xlsx`;
  async function exportXlsx(onlyFiltered: boolean) {
    const blob = await giftsWorkbook(event.name, onlyFiltered ? filtered : gifts, onlyFiltered);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = onlyFiltered ? fileName : `${event.slug}-gifts.xlsx`;
    document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('קובץ האקסל ירד');
  }
  // sharing happens only from the host's own tap: nothing is sent by itself
  async function shareFile(list: Gift[]) {
    const blob = await giftsWorkbook(event.name, list, list !== gifts);
    const file = new File([blob], list !== gifts ? fileName : `${event.slug}-gifts.xlsx`, { type: blob.type });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] }) && nav.share) {
      try { await nav.share({ files: [file], title: `מתנות · ${event.name}`, text: giftsMessage(event.name, list, false) }); return; } catch (e) { if ((e as Error)?.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    toast('המכשיר לא מאפשר לשתף קובץ ישירות: הקובץ ירד, ואפשר לצרף אותו בוואטסאפ ידנית');
  }
  const waText = (list: Gift[], full: boolean) => `https://wa.me/?text=${encodeURIComponent(giftsMessage(event.name, list, full))}`;

  if (state === 'loading') return <><PageHead title="מתנות" /><div className="skeleton h-56" /></>;
  if (state === 'setup') return (
    <>
      <PageHead title="מתנות" sub="רישום המתנות, סטטיסטיקות, אקסל ושיתוף." />
      <div className="card grid gap-3 p-5" data-testid="gifts-setup">
        <b>נדרש עדכון קטן למסד הנתונים</b>
        <p className="text-sm text-muted">כדי לשמור מתנות צריך להוסיף להן טבלה. מעתיקים את הקוד, פותחים את עורך ה-SQL ב-Supabase, מדביקים ומריצים פעם אחת. שום נתון קיים לא משתנה.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={async () => { try { await navigator.clipboard.writeText(await fetch('/gifts.sql', { cache: 'no-store' }).then((r) => r.text())); toast('הקוד הועתק'); } catch { toast('לא הצלחנו להעתיק', true); } }}>העתקת קוד ה-SQL</button>
          <a className="btn btn-ghost" href="/gifts.sql" target="_blank" rel="noreferrer">צפייה בקוד</a>
          <button type="button" className="btn btn-ghost" onClick={() => void load()}>בדיקה מחדש</button>
        </div>
      </div>
    </>
  );

  return (
    <>
      <PageHead title="מתנות" sub="מי הביא מה, באיזה אמצעי ומאיזה צד. גם מי שלא הגיע לאירוע.">
        <div className="gifts-actions">
          <button type="button" className="btn btn-gold" data-testid="gifts-export" disabled={!gifts.length} onClick={() => exportXlsx(isFiltered)}><Icon name="download" size={16} />ייצוא לאקסל{isFiltered ? ' (לפי הסינון)' : ''}</button>
          <button type="button" className="btn btn-ghost" data-testid="gifts-share" disabled={!gifts.length} onClick={() => setShare(true)}><Icon name="message" size={16} />שיתוף בוואטסאפ</button>
          {canEdit && <button type="button" className="btn" data-testid="gift-add" onClick={() => open()}>הוספת מתנה</button>}
        </div>
      </PageHead>

      <section className="gifts-kpis" data-testid="gifts-kpis">
        <div className="is-key"><span>סך המתנות שהתקבלו</span><b>{ils(all.received)}</b></div>
        <div><span>נותני מתנות</span><b>{all.givers}</b></div>
        <div><span>ממוצע מתנה</span><b>{ils(Math.round(all.average))}</b></div>
        <div><span>חציון</span><b>{ils(Math.round(all.median))}</b></div>
        <div><span>המתנה הגבוהה</span><b>{ils(all.highest)}</b></div>
        <div className={all.pending ? 'is-warn' : ''}><span>ממתין לקבלה</span><b>{ils(all.pending)}</b>{all.pendingCount > 0 && <small>{all.pendingCount} מתנות</small>}</div>
      </section>

      {gifts.length > 0 && (
        <section className="gifts-charts">
          <div className="card p-4">
            <h2 className="gifts-h">לפי צד במשפחה</h2>
            <ul className="gbars">{all.bySide.filter((x) => x.count).map((x) => (
              <li key={x.key}><button type="button" onClick={() => setFSide(fSide === x.key ? '' : x.key)} aria-pressed={fSide === x.key}>
                <span className="gbars__l">{x.label}</span><span className="gbars__t"><i style={{ width: `${(x.sum / maxSide) * 100}%` }} /></span>
                <b>{ils(x.sum)}</b><small>{x.count} · ממוצע {ils(Math.round(x.average))}</small></button></li>
            ))}</ul>
          </div>
          <div className="card p-4">
            <h2 className="gifts-h">לפי אמצעי תשלום</h2>
            <ul className="gbars">{all.byMethod.filter((x) => x.count).map((x) => (
              <li key={x.key}><button type="button" onClick={() => setFMethod(fMethod === x.key ? '' : x.key)} aria-pressed={fMethod === x.key}>
                <span className="gbars__l">{x.label}</span><span className="gbars__t is-alt"><i style={{ width: `${(x.sum / maxMethod) * 100}%` }} /></span>
                <b>{ils(x.sum)}</b><small>{x.count}</small></button></li>
            ))}</ul>
            {(all.attendedAvg !== null || all.absentAvg !== null) && <p className="mt-3 text-sm text-muted">ממוצע מי שהגיע: <b>{all.attendedAvg !== null ? ils(Math.round(all.attendedAvg)) : '—'}</b> · מי שלא הגיע: <b>{all.absentAvg !== null ? ils(Math.round(all.absentAvg)) : '—'}</b></p>}
          </div>
        </section>
      )}

      <div className="card mt-4 grid gap-3 p-4">
        <div className="gifts-filters">
          <input className="field" type="search" placeholder="חיפוש לפי שם או הערה" aria-label="חיפוש" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="field" aria-label="סינון לפי צד" data-testid="gf-side" value={fSide} onChange={(e) => setFSide(e.target.value)}><option value="">כל הצדדים</option>{SIDES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
          <select className="field" aria-label="סינון לפי אמצעי תשלום" data-testid="gf-method" value={fMethod} onChange={(e) => setFMethod(e.target.value)}><option value="">כל אמצעי התשלום</option>{METHODS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
          <select className="field" aria-label="סינון לפי סטטוס" value={fStatus} onChange={(e) => setFStatus(e.target.value)}><option value="">כל הסטטוסים</option>{STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
          <select className="field" aria-label="סינון לפי הגעה" value={fAtt} onChange={(e) => setFAtt(e.target.value)}><option value="">הגיעו ולא הגיעו</option><option value="yes">הגיעו</option><option value="no">לא הגיעו</option><option value="unknown">לא ידוע</option></select>
          <select className="field" aria-label="מיון" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="amount">הסכום הגבוה קודם</option><option value="name">לפי שם</option><option value="new">האחרונות שנוספו</option></select>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span data-testid="gifts-count">{isFiltered ? `מוצגות ${filtered.length} מתוך ${gifts.length} · ${ils(view.received)}` : `${gifts.length} מתנות`}</span>
          {isFiltered && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQ(''); setFSide(''); setFMethod(''); setFStatus(''); setFAtt(''); }}>ניקוי הסינון</button>}
          {isFiltered && <button type="button" className="btn btn-ghost btn-sm" onClick={() => exportXlsx(false)}>ייצוא הרשימה המלאה</button>}
        </div>

        {gone && <div className="notice flex flex-wrap items-center gap-2" role="status">המתנה של {gone.giver_name} נמחקה.<button type="button" className="btn btn-ghost btn-sm" onClick={undo}>ביטול</button></div>}
        {!gifts.length ? (
          <div className="gifts-empty"><Icon name="gift" size={28} /><b>עוד לא נרשמו מתנות</b><p className="text-sm text-muted">מוסיפים כל מתנה עם השם, הסכום, אמצעי התשלום והצד במשפחה. אפשר גם מי שלא הגיע.</p>{canEdit && <button type="button" className="btn" onClick={() => open()}>הוספת המתנה הראשונה</button>}</div>
        ) : (
          <ul className="gifts-list" data-testid="gifts-list">
            {filtered.map((g) => (
              <li key={g.id} className={g.status === 'pending' ? 'is-pending' : ''}>
                <div className="gifts-list__who"><b>{g.giver_name}</b><small>{sideLabel(g.side)} · {attendedLabel(g.attended)}{g.notes ? ` · ${g.notes}` : ''}</small></div>
                <span className="gifts-list__tags"><span className={`gpill gpill--${g.method}`}>{methodLabel(g.method)}</span><span className={`gpill ${g.status === 'pending' ? 'is-warn' : 'is-ok'}`}>{statusLabel(g.status)}</span></span>
                <b className="gifts-list__amt">{ils(g.amount)}</b>
                {canEdit && <span className="gifts-list__act"><button type="button" className="btn btn-ghost btn-sm" onClick={() => open(g)}>עריכה</button><button type="button" className="btn btn-ghost btn-sm text-[#b3312f]" aria-label={`מחיקת המתנה של ${g.giver_name}`} onClick={() => remove(g)}>מחיקה</button></span>}
              </li>
            ))}
          </ul>
        )}
      </div>

      {edit && (
        <Modal title={edit.id ? 'עריכת מתנה' : 'הוספת מתנה'} onClose={() => setEdit(null)} wide>
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2" data-testid="gift-form">
            <Field label="שם" hint="שם פרטי ומשפחה. בחירה מרשימת המוזמנים מסמנת לבד אם הגיעו."><input className="field" required maxLength={160} list="gift-guests" name="giver" value={edit.d.giver_name} onChange={(e) => pickName(e.target.value)} />
              <datalist id="gift-guests">{guests.map((g) => <option key={g.id} value={g.family_name} />)}</datalist></Field>
            <Field label="סכום (₪)"><input className="field" required inputMode="decimal" name="amount" dir="ltr" value={edit.d.amount} onChange={(e) => set('amount', e.target.value.replace(/[^\d.]/g, ''))} placeholder="0" /></Field>
            <div className="sm:col-span-2"><span className="label">אמצעי תשלום</span>
              <div className="gseg" role="group" aria-label="אמצעי תשלום">{METHODS.map((m) => <button key={m.key} type="button" aria-pressed={edit.d.method === m.key} onClick={() => set('method', m.key)}>{m.label}</button>)}</div></div>
            <div className="sm:col-span-2"><span className="label">מאיזה צד</span>
              <div className="gseg" role="group" aria-label="צד במשפחה">{SIDES.map((m) => <button key={m.key} type="button" aria-pressed={edit.d.side === m.key} onClick={() => set('side', m.key)}>{m.label}</button>)}</div></div>
            <Field label="סטטוס תשלום"><select className="field" value={edit.d.status} onChange={(e) => set('status', e.target.value as GiftStatus)}>{STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field>
            <Field label="הגיעו לאירוע?"><select className="field" value={edit.d.attended} onChange={(e) => set('attended', e.target.value as Draft['attended'])}><option value="">לא ידוע</option><option value="yes">הגיעו</option><option value="no">לא הגיעו</option></select></Field>
            <div className="sm:col-span-2"><Field label="הערות"><input className="field" maxLength={500} value={edit.d.notes} onChange={(e) => set('notes', e.target.value)} placeholder="למשל: צ׳ק דחוי ל-1.1" /></Field></div>
            <div className="flex gap-2 sm:col-span-2"><button className="btn" disabled={busy} data-testid="gift-save">{edit.id ? 'שמירת השינויים' : 'הוספת המתנה'}</button><button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>ביטול</button></div>
          </form>
        </Modal>
      )}

      {share && (
        <Modal title="שיתוף המתנות" onClose={() => setShare(false)}>
          <p className="text-sm text-muted">שום דבר לא נשלח בלי שתבחרו. {isFiltered ? `הסינון פעיל: ${filtered.length} מתוך ${gifts.length} מתנות.` : ''}</p>
          <div className="gshare">
            <a className="btn" data-testid="share-summary" href={waText(isFiltered ? filtered : gifts, false)} target="_blank" rel="noopener noreferrer"><Icon name="message" size={16} />סיכום סטטיסטי בלבד</a>
            <a className="btn btn-ghost" data-testid="share-full" href={waText(isFiltered ? filtered : gifts, true)} target="_blank" rel="noopener noreferrer">סיכום והרשימה המלאה</a>
            <button type="button" className="btn btn-ghost" data-testid="share-file" onClick={() => shareFile(isFiltered ? filtered : gifts)}><Icon name="download" size={16} />שיתוף קובץ האקסל</button>
          </div>
          <details className="mt-3"><summary className="cursor-pointer text-sm font-medium">תצוגה מקדימה של ההודעה</summary><pre className="gshare__pre" data-testid="share-preview">{giftsMessage(event.name, isFiltered ? filtered : gifts, false)}</pre></details>
          <p className="mt-2 text-xs text-muted">בטלפון, "שיתוף קובץ האקסל" פותח את חלון השיתוף של המכשיר ומשם בוחרים WhatsApp. מחשב שלא מאפשר לשתף קובץ מוריד אותו, ומצרפים אותו בוואטסאפ ידנית.</p>
        </Modal>
      )}
    </>
  );
}

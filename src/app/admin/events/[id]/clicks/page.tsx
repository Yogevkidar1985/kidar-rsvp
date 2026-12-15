'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useEvent } from '@/components/admin/EventContext';
import { PageHead } from '@/components/admin/Shell';
import { useToast } from '@/components/admin/ui';
import { APP_LABEL, DEVICE_LABEL, clickStats, type ClickRow } from '@/lib/clicks';
import { inviteUrl, shortLink } from '@/lib/templates';
import { intlPhone } from '@/lib/phone';
import { resolveDesign } from '@/lib/defaults';

const pct = (n: number) => `${Math.round(n * 100)}%`;
const ago = (iso: string) => {
  if (!iso) return '—';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'עכשיו'; if (m < 60) return `לפני ${m} דק׳`; const h = Math.round(m / 60); if (h < 24) return `לפני ${h} שע׳`;
  return new Date(iso).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

/** The link's dashboard: clicks, people, and the gap between those who opened and those who answered. */
export default function ClicksPage() {
  const { event, guests } = useEvent();
  const db = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const [rows, setRows] = useState<ClickRow[] | null>(null);
  const [rich, setRich] = useState(true);
  const [sends, setSends] = useState<{ day: string; name: string }[]>([]);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [via, setVia] = useState<Set<string> | undefined>(undefined);
  const [days, setDays] = useState(0); // 0: from the first click to today

  const load = useCallback(async () => {
    // this browser's own ids: its opens are the hosts', not the guests'
    try {
      const visitor = localStorage.getItem('kidar:visitor');
      if (visitor) { const j = await fetch('/api/admin/clicks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId: event.id, visitor }) }).then((r) => r.json()); if (j?.mine) setMine(new Set(j.mine as string[])); }
    } catch { /* nothing to leave out */ }
    // who answered through the invitation itself, from the answers log: families entered by hand are not clicks that became answers
    const resp = await db.from('rsvp_responses').select('guest_id').eq('event_id', event.id).eq('source', 'public').limit(10000);
    if (!resp.error) setVia(new Set(((resp.data ?? []) as { guest_id: string }[]).map((x) => x.guest_id)));
    const all: ClickRow[] = []; let withDevice = true;
    for (let from = 0; from < 20000; from += 1000) {
      let r = await db.from('invitation_events').select('kind,visitor,guest_id,device,app,staff,created_at').eq('event_id', event.id).order('created_at').range(from, from + 999);
      if (r.error && withDevice) { withDevice = false; r = await db.from('invitation_events').select('kind,visitor,guest_id,created_at').eq('event_id', event.id).order('created_at').range(from, from + 999); }
      if (r.error) { toast('לא הצלחנו לטעון את הנתונים', true); break; }
      all.push(...((r.data ?? []) as ClickRow[])); if ((r.data ?? []).length < 1000) break;
    }
    setRich(withDevice); setRows(all);
    const c = await db.from('campaigns').select('name,started_at,kind').eq('event_id', event.id).eq('kind', 'invite').not('started_at', 'is', null);
    setSends(((c.data ?? []) as { name: string; started_at: string }[]).map((x) => { const d = new Date(x.started_at); return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, name: x.name }; }));
  }, [db, event.id, toast]);
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load(); }, 60000); return () => clearInterval(t); }, [load]);

  // "from the start": every day since the first click (at most 120), so the days around the invitation are in view
  const span = useMemo(() => {
    if (days || !rows?.length) return days || 14;
    const first = new Date(rows.reduce((m, r) => (r.created_at < m ? r.created_at : m), rows[0].created_at)); first.setHours(0, 0, 0, 0);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return Math.min(120, Math.max(7, Math.round((today.getTime() - first.getTime()) / 86400000) + 1));
  }, [days, rows]);
  const s = useMemo(() => (rows ? clickStats(rows, guests, span, new Date(), mine, via) : null), [rows, guests, span, mine, via]);
  const site = typeof window === 'undefined' ? '' : window.location.origin;
  const general = shortLink(resolveDesign(event.design).shortUrl) || `${site}/${event.slug}`;

  if (!s) return <><PageHead title="קליקים וכניסות" /><div className="skeleton h-56" /></>;
  const maxDay = Math.max(1, ...s.days.map((d) => d.clicks)); const maxHour = Math.max(1, ...s.byHour);
  const steps = [
    { label: 'פתחו את ההזמנה', n: s.unique, hint: `${s.clicks.toLocaleString('he-IL')} קליקים, ${s.perPerson.toFixed(1)} לאדם בממוצע` },
    { label: 'פתחו את טופס האישור', n: s.started, hint: 'לחצו על "מגיעים" או על כפתור אחר' },
    { label: 'שלחו תשובה', n: s.answered, hint: s.tracksAnswers ? 'נספר מתוך הקליקים' : 'ענו בעצמם דרך ההזמנה' },
  ];
  const top = Math.max(1, s.unique);
  const topClicks = Math.max(1, s.clicks);

  return (
    <>
      <PageHead title="קליקים וכניסות" sub={`כמה פתחו את הקישור, ומה מתוכם ענו. ${s.lastClick ? `הקליק האחרון ${ago(s.lastClick)}.` : 'עוד לא נפתח.'} מתעדכן כל דקה.`}>
        <div className="seg-mini" role="group" aria-label="טווח">{[0, 7, 14, 30].map((n) => <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}>{n ? `${n} ימים` : 'מההתחלה'}</button>)}</div>
      </PageHead>

      <section className="ck-kpis" data-testid="ck-kpis">
        <div className="is-key"><span>אנשים שפתחו את ההזמנה</span><b>{s.unique.toLocaleString('he-IL')}</b><small>כל אדם נספר פעם אחת, כמה שלא יפתח</small></div>
        <div><span>ענו דרך ההזמנה</span><b>{s.answered}</b><small>{s.byHand > 0 ? `ועוד ${s.byHand} שהוזנו ידנית` : 'רק תשובות מהקישור'}</small></div>
        <div><span>קליקים בסך הכול</span><b>{s.clicks.toLocaleString('he-IL')}</b><small>כולל פתיחות חוזרות</small></div>
        <div className="is-good"><span>אחוז המרה</span><b>{pct(s.conversion)}</b><small>מתוך מי שפתח</small></div>
        <div className="is-warn"><span>פתחו ולא ענו</span><b>{s.gap}</b><small>הפער בין הפותחים לעונים</small></div>
      </section>
      <p className="ck-note mt-2" data-testid="ck-clean">המספרים לא כוללים את הפתיחות שלכם{s.hostOpens > 0 ? ` (${s.hostOpens} פתיחות מהדפדפנים שלכם הוצאו)` : ''}, וגם לא תשובות שהזנתם בעצמכם.</p>

      <section className="card ck-funnel" data-testid="ck-funnel">
        <h2 className="ck-h">המשפך: מקליק לתשובה</h2>
        <ol>{steps.map((st, i) => (
          <li key={st.label}>
            <div className="ck-funnel__row"><span className="ck-funnel__l">{st.label}<small>{st.hint}</small></span><b>{st.n.toLocaleString('he-IL')}</b></div>
            <span className="ck-funnel__bar"><i style={{ width: `${Math.max(2, (st.n / top) * 100)}%` }} /></span>
            {i > 0 && steps[i - 1].n > 0 && <small className="ck-funnel__drop">{pct(st.n / steps[i - 1].n)} מהשלב הקודם{steps[i - 1].n - st.n > 0 ? ` · ${(steps[i - 1].n - st.n).toLocaleString('he-IL')} נשרו` : ''}</small>}
          </li>
        ))}</ol>
      </section>

      <section className="card ck-chart" data-testid="ck-chart">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="ck-h">קליקים לפי יום</h2><span className="ck-legend"><i className="is-c" />קליקים<i className="is-p" />אנשים<i className="is-s" />נשלחו הזמנות</span></div>
        <div className="ck-bars" role="img" aria-label={`קליקים ב-${span} הימים האחרונים`}>
          {s.days.map((d) => {
            const send = sends.find((x) => x.day === d.day);
            return (
              <div key={d.day} className="ck-bars__col" title={`${d.day.split('-').reverse().slice(0, 2).join('.')}: ${d.clicks} קליקים, ${d.people} אנשים${send ? ` · נשלח: ${send.name}` : ''}`}>
                <span className="ck-bars__n">{d.clicks || ''}</span>
                <span className="ck-bars__b" style={{ height: `${(d.clicks / maxDay) * 100}%` }}><i style={{ height: d.clicks ? `${(d.people / d.clicks) * 100}%` : 0 }} /></span>
                <span className={`ck-bars__d${send ? ' is-send' : ''}`}>{d.day.slice(8)}</span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="ck-grid">
        <section className="card p-4">
          <h2 className="ck-h">באיזו שעה פותחים</h2>
          <div className="ck-hours" role="img" aria-label="קליקים לפי שעה ביום">{s.byHour.map((n, h) => <span key={h} title={`${h}:00 · ${n} קליקים`}><i style={{ height: `${(n / maxHour) * 100}%` }} />{h % 3 === 0 && <small>{h}</small>}</span>)}</div>
        </section>
        <section className="card p-4">
          <h2 className="ck-h">מאיזה קישור</h2>
          <ul className="ck-split">
            <li><span>קישור אישי לאורח</span><b>{s.personal}</b><i style={{ width: `${(s.personal / topClicks) * 100}%` }} /></li>
            <li><span>הקישור הכללי</span><b>{s.general}</b><i style={{ width: `${(s.general / topClicks) * 100}%` }} /></li>
          </ul>
          {s.hasDevice ? <>
            <h3 className="ck-h ck-h--sub">מכשיר</h3>
            <ul className="ck-split">{s.device.map(([k, n]) => <li key={k}><span>{DEVICE_LABEL[k] ?? k}</span><b>{n}</b><i style={{ width: `${(n / topClicks) * 100}%` }} /></li>)}</ul>
            <h3 className="ck-h ck-h--sub">נפתח מתוך</h3>
            <ul className="ck-split">{s.app.map(([k, n]) => <li key={k}><span>{APP_LABEL[k] ?? k}</span><b>{n}</b><i style={{ width: `${(n / topClicks) * 100}%` }} /></li>)}</ul>
          </> : (
            <p className="ck-note" data-testid="ck-setup">{rich ? 'פילוח לפי מכשיר ואפליקציה יופיע מהקליק הבא.' : <>כדי לראות גם מכשיר, אפליקציה ואת רגע שליחת התשובה, מריצים פעם אחת עדכון קטן ב-Supabase (<a className="underline" href="/clicks.sql" target="_blank" rel="noreferrer">הקוד</a>). הנתונים הקיימים לא משתנים.</>}</p>
          )}
        </section>
      </div>

      <div className="ck-grid">
        <section className="card p-4" data-testid="ck-opened">
          <h2 className="ck-h">פתחו את הקישור האישי ולא ענו <span className="ck-count">{s.openedNoAnswer.length}</span></h2>
          <p className="ck-note">הם ראו את ההזמנה: תזכורת אישית קצרה עובדת עליהם הכי טוב.</p>
          {s.openedNoAnswer.length ? <ul className="ck-people">{s.openedNoAnswer.slice(0, 40).map(({ guest: g, n, last }) => {
            const full = guests.find((x) => x.id === g.id); const p = g.phone && intlPhone(g.phone);
            const text = `היי ${g.family_name}, ראינו שפתחתם את ההזמנה 😊 נשמח לתשובה קצרה אם תגיעו:\n${full ? inviteUrl(site, event.slug, full) : general}`;
            return <li key={g.id}><span><b>{g.family_name}</b><small>{n === 1 ? 'פתחו פעם אחת' : `פתחו ${n} פעמים`} · {ago(last)}</small></span>{p && <a className="btn btn-ghost btn-sm" href={`https://wa.me/${p}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">תזכורת ב-WhatsApp</a>}</li>;
          })}</ul> : <p className="ck-empty">אין כרגע מי שפתח את הקישור האישי ולא ענה.</p>}
          {s.invitedNotOpened.length > 0 && <p className="ck-note mt-3">ועוד <b>{s.invitedNotOpened.length}</b> משפחות קיבלו הזמנה ב-WhatsApp ולא פתחו את הקישור האישי.</p>}
        </section>
        <section className="card p-4" data-testid="ck-recent">
          <h2 className="ck-h">קליקים אחרונים</h2>
          {s.recent.length ? <ul className="ck-feed">{s.recent.map((r, i) => (
            <li key={i}><i className={r.guest ? 'is-g' : ''} /><span>{r.guest ? r.guest.family_name : 'אורח מהקישור הכללי'}{r.device ? <small> · {DEVICE_LABEL[r.device] ?? r.device}{r.app && r.app !== 'browser' ? ` · ${APP_LABEL[r.app] ?? r.app}` : ''}</small> : null}</span><time>{ago(r.created_at)}</time></li>
          ))}</ul> : <p className="ck-empty">עוד אין קליקים.</p>}
        </section>
      </div>
      <p className="ck-note mt-4">נספר רק מי שההזמנה נפתחה אצלו בדפדפן. תצוגה מקדימה של קישור ב-WhatsApp, מצב בדיקה והעורך לא נספרים.</p>
    </>
  );
}

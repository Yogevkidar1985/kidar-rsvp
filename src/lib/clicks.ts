/**
 * What happened to the link, as Bitly would tell it: how many times it was opened, by how many people, and how many of them
 * went on to answer. An "open" is a real browser showing the page: link previews and crawlers never run the page, so they
 * are not counted. Every reload counts as a click, the way a link shortener counts them; people are counted once.
 */
export type ClickRow = { kind: 'visit' | 'rsvp_start' | 'rsvp_done'; visitor: string | null; guest_id: string | null; device?: string | null; app?: string | null; staff?: boolean | null; created_at: string };
export type GuestLite = { id: string; family_name: string; phone: string | null; status: string; responded_at: string | null; source?: string; invited_at?: string | null };

export const DEVICE_LABEL: Record<string, string> = { iphone: 'iPhone', android: 'Android', tablet: 'טאבלט', desktop: 'מחשב' };
export const APP_LABEL: Record<string, string> = { whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', telegram: 'Telegram', google: 'Google', browser: 'דפדפן' };

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * `mine`: the ids of the hosts' own browsers, left out. `viaInvitation`: the guests who answered through the invitation
 * itself (the answers log), so families the hosts entered by hand are not counted as clicks that became answers.
 */
export function clickStats(all: ClickRow[], guests: GuestLite[], days = 30, now = new Date(), mine: Set<string> = new Set(), viaInvitation?: Set<string>) {
  const rows = all.filter((r) => !r.staff && !(r.visitor && mine.has(r.visitor)));
  const hostOpens = all.filter((r) => r.kind === 'visit').length - rows.filter((r) => r.kind === 'visit').length;
  const visits = rows.filter((r) => r.kind === 'visit');
  const who = (r: ClickRow) => r.visitor || `g:${r.guest_id ?? ''}`;
  const people = new Set(visits.map(who));
  const started = new Set(rows.filter((r) => r.kind === 'rsvp_start').map(who));
  const doneRows = rows.filter((r) => r.kind === 'rsvp_done');
  const sentByVisitor = new Set(doneRows.map(who));
  // answers: counted from the tracking once the 0008 update records them, otherwise from the guests who answered themselves
  const answeredGuests = guests.filter((g) => g.status !== 'pending' && g.responded_at);
  const viaCount = viaInvitation ? guests.filter((g) => viaInvitation.has(g.id)).length : answeredGuests.length;
  const answered = doneRows.length ? sentByVisitor.size : viaCount;
  const byHand = Math.max(0, answeredGuests.length - viaCount);
  const attending = guests.filter((g) => g.status === 'attending').length;

  // per day for the chart, the last `days` days ending today
  const byDay = new Map<string, { clicks: number; people: Set<string> }>();
  for (let i = days - 1; i >= 0; i--) { const d = new Date(now); d.setDate(d.getDate() - i); byDay.set(dayKey(d), { clicks: 0, people: new Set() }); }
  const byHour = Array.from({ length: 24 }, () => 0);
  const device = new Map<string, number>(), app = new Map<string, number>();
  let personal = 0, general = 0;
  for (const r of visits) {
    const d = new Date(r.created_at);
    const slot = byDay.get(dayKey(d)); if (slot) { slot.clicks++; slot.people.add(who(r)); }
    byHour[d.getHours()]++;
    if (r.guest_id) personal++; else general++;
    if (r.device) device.set(r.device, (device.get(r.device) ?? 0) + 1);
    if (r.app) app.set(r.app, (app.get(r.app) ?? 0) + 1);
  }

  // guests whose personal link was opened: how often, when last, and whether they answered
  const opened = new Map<string, { n: number; last: string }>();
  for (const r of visits) if (r.guest_id) { const o = opened.get(r.guest_id) ?? { n: 0, last: '' }; o.n++; if (r.created_at > o.last) o.last = r.created_at; opened.set(r.guest_id, o); }
  const byId = new Map(guests.map((g) => [g.id, g]));
  const openedNoAnswer = [...opened].map(([id, o]) => ({ guest: byId.get(id), ...o })).filter((x) => x.guest && x.guest.status === 'pending')
    .sort((a, b) => b.last.localeCompare(a.last)) as { guest: GuestLite; n: number; last: string }[];
  const invitedNotOpened = guests.filter((g) => g.invited_at && g.status === 'pending' && !opened.has(g.id));

  const clicks = visits.length, unique = people.size;
  return {
    clicks, unique, started: started.size, answered, attending, tracksAnswers: doneRows.length > 0, hostOpens, byHand,
    conversion: unique ? Math.min(1, answered / unique) : 0,
    gap: Math.max(0, unique - answered),
    perPerson: unique ? clicks / unique : 0,
    days: [...byDay].map(([day, v]) => ({ day, clicks: v.clicks, people: v.people.size })),
    byHour, personal, general,
    device: [...device].sort((a, b) => b[1] - a[1]), app: [...app].sort((a, b) => b[1] - a[1]), hasDevice: device.size > 0,
    openedNoAnswer, invitedNotOpened,
    recent: [...visits].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 25).map((r) => ({ ...r, guest: r.guest_id ? byId.get(r.guest_id) ?? null : null })),
    lastClick: visits.reduce((m, r) => (r.created_at > m ? r.created_at : m), ''),
  };
}

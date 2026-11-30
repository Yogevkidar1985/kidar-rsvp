/** What kind of event, and where it stands in its life. Kept in the event's own settings, so every event carries its own. */
export const EVENT_TYPES = ['ברית', 'חתונה', 'יום הולדת', 'בר/בת מצווה', 'אירוסין', 'אירוע חברה', 'אירוע משפחתי', 'הוצאת ספר', 'אחר'] as const;

export type Lifecycle = 'draft' | 'active' | 'completed' | 'archived' | 'deleted';
export const LIFECYCLE_LABEL: Record<Lifecycle, string> = { draft: 'טיוטה', active: 'פעיל', completed: 'הסתיים', archived: 'בארכיון', deleted: 'בסל המחזור' };

type Meta = { published: boolean; event_date: string | null; design?: { archivedAt?: string | null; deletedAt?: string | null; eventType?: string } | null };

/** Today in Israel, as YYYY-MM-DD: an event "has passed" by the date its guests live by. */
export const todayIL = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());

export function lifecycle(e: Meta, today = todayIL()): Lifecycle {
  if (e.design?.deletedAt) return 'deleted';
  if (e.design?.archivedAt) return 'archived';
  if (!e.published) return 'draft';
  if (e.event_date && e.event_date < today) return 'completed';
  return 'active';
}
/** An archived or deleted event is kept for reading only. */
export const readOnly = (e: Meta) => !!(e.design?.archivedAt || e.design?.deletedAt);
export const typeOf = (e: Meta) => (e.design?.eventType ?? '').trim();

/** A web address for a new event: Latin letters only, made unique with a short random tail. */
export function suggestSlug(seed = ''): string {
  const base = seed.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const tail = Math.random().toString(36).slice(2, 6);
  return `${base && base.length >= 3 ? base : 'event'}-${tail}`;
}
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,60}$/;

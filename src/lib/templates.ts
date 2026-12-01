import { dateParts } from './hebrew-date';
import { safeHttpUrl } from './validation';

export type TemplateKind = 'invite' | 'reminder';
export type Template = { id: string; kind: TemplateKind; name: string; body: string; is_default?: boolean; builtin?: boolean };

export const VARIABLES: { key: string; label: string }[] = [
  { key: 'guest_name', label: 'שם האורח' }, { key: 'family_name', label: 'שם המשפחה' }, { key: 'event_name', label: 'שם האירוע' },
  { key: 'hosts', label: 'המארחים' }, { key: 'weekday', label: 'יום בשבוע' }, { key: 'event_date', label: 'תאריך' },
  { key: 'event_date_long', label: 'תאריך במילים' }, { key: 'hebrew_date', label: 'תאריך עברי' }, { key: 'event_time', label: 'שעה' },
  { key: 'venue_name', label: 'שם המקום' }, { key: 'venue_address', label: 'כתובת' }, { key: 'invitation_url', label: 'קישור להזמנה' },
  { key: 'event_location', label: 'מקום וכתובת' }, { key: 'waze_url', label: 'קישור Waze' }, { key: 'maps_url', label: 'קישור Google Maps' },
];

/** How the library is laid out: what a text is for, and when it is the right one to send. */
export const TEMPLATE_GROUPS = [
  { key: 'invite', label: 'הזמנות', hint: 'ההודעה הראשונה, עם הקישור להזמנה ולאישור ההגעה.' },
  { key: 'follow', label: 'מעקב למי שלא ענה', hint: 'בשליחה מסננים "טרם ענו" ומסמנים "שליחה חוזרת", כי המשפחות האלה כבר קיבלו הזמנה.' },
  { key: 'update', label: 'עדכונים', hint: 'שינוי בשעה או במקום. מסמנים "שליחה חוזרת" כדי שיגיע גם למי שכבר הוזמן.' },
  { key: 'reminder', label: 'תזכורות לפני האירוע', hint: 'נשלחות רק למי שאישר הגעה, במועד שקובעים במסך התזכורות.' },
] as const;
export type TemplateGroup = (typeof TEMPLATE_GROUPS)[number]['key'];
export const templateGroup = (t: Pick<Template, 'id' | 'kind'>): TemplateGroup =>
  t.kind === 'reminder' ? 'reminder' : /^builtin:(nudge|last-call)$/.test(t.id) ? 'follow' : t.id === 'builtin:update' ? 'update' : 'invite';

const b = (id: string, kind: TemplateKind, name: string, body: string): Template => ({ id: `builtin:${id}`, kind, name, body, builtin: true });
/** Ready-made texts. Dates, time and links come from the event, so they follow any change made in the editor. */
export const BUILTIN: Template[] = [
  b('elegant', 'invite', 'הזמנה אלגנטית', `שלום {{guest_name}},

בשעה טובה, זכינו להרחיב את המשפחה!

נשמח להזמין אתכם לחגוג איתנו את מסיבת הברית של בננו.

{{weekday}}, {{event_date}}
{{hebrew_date}}
קבלת פנים בשעה {{event_time}}

{{hosts}}

להזמנה המלאה ולאישור הגעה:
{{invitation_url}}

מחכים לראותכם!`),
  b('friendly', 'invite', 'קצרה וחברית', `היי {{guest_name}},

אנחנו מתרגשים להזמין אתכם למסיבת הברית של בננו! 🎉

{{event_date}} | {{weekday}}
{{hebrew_date}}
קבלת פנים בשעה {{event_time}}

כל הפרטים ואישור הגעה בקישור:
{{invitation_url}}

מחכים לחגוג איתכם 😊
{{hosts}}`),
  b('family', 'invite', 'אישית למשפחה', `{{guest_name}} היקרים,

בשעה טובה נולד לנו בן ואנחנו מזמינים אתכם להיות חלק מהרגע המשמח שלנו.

נשמח לראותכם במסיבת הברית:

{{weekday}} | {{event_date}}
{{hebrew_date}}
קבלת פנים בשעה {{event_time}}

לפרטים נוספים ולאישור הגעה:
{{invitation_url}}

באהבה ❤️
{{hosts}}`),
  b('formal', 'invite', 'רשמית', `הנכם מוזמנים באהבה למסיבת הברית של בננו.

{{hosts}}

{{weekday}}, {{event_date_long}}
{{hebrew_date}}
קבלת פנים בשעה {{event_time}}

לצפייה בהזמנה ולאישור הגעה:
{{invitation_url}}

נשמח לחגוג יחד אתכם.`),
  b('short', 'invite', 'הודעה קצרה', `{{guest_name}} שלום!

אנחנו מזמינים אתכם לחגוג איתנו את מסיבת הברית של בננו.

{{event_date}}, קבלת פנים בשעה {{event_time}}

כל הפרטים ואישור הגעה:
{{invitation_url}}

מחכים לראותכם,
{{hosts}}`),
  b('day-before', 'reminder', 'יום לפני', `היי {{guest_name}}!

מחר נפגשים! 🎉

אנחנו מתרגשים להזכיר לכם שמחר נחגוג יחד את מסיבת הברית של בננו.

{{weekday}}, {{event_date}}
קבלת פנים בשעה {{event_time}}

לפרטי האירוע והגעה:
{{invitation_url}}

לניווט:
{{waze_url}}

מחכים לראותכם!

{{hosts}}`),
  b('hours-before', 'reminder', 'כמה שעות לפני', `היי {{guest_name}}!

תזכורת קטנה שאנחנו נפגשים היום! ⏰

מסיבת הברית של בננו
היום, קבלת פנים בשעה {{event_time}}

כל הפרטים והניווט:
{{invitation_url}}

Waze:
{{waze_url}}

מחכים לכם,
{{hosts}}`),
  b('brief', 'reminder', 'תזכורת קצרה', `היי {{guest_name}},

רק מזכירים שהיום נפגשים במסיבת הברית שלנו! 😊

קבלת פנים בשעה {{event_time}}.

לניווט ולפרטים:
{{invitation_url}}

מחכים לראותכם,
{{hosts}}`),
  // ---- warmer texts, with a few emojis: enough to sound like a person, never a row of them ----
  b('warm', 'invite', 'חמה עם אימוג׳י', `היי {{guest_name}} 😊

בשעה טובה נולד לנו בן, ואנחנו מתרגשים להזמין אתכם לחגוג איתנו את מסיבת הברית!

📅 {{weekday}}, {{event_date}}
🕒 קבלת פנים בשעה {{event_time}}
📍 {{venue_name}}

נשמח מאוד לראות אתכם ❤️

לפרטים ולאישור הגעה:
{{invitation_url}}

{{hosts}}`),
  b('close-family', 'invite', 'למשפחה הקרובה', `{{guest_name}} היקרים ❤️

אתם חלק מהשמחה שלנו, ואין לנו ספק שנחגוג יחד.

מסיבת הברית של בננו תתקיים ב{{weekday}}, {{event_date}} ({{hebrew_date}}), קבלת פנים בשעה {{event_time}}, ב-{{venue_name}}.

כדי שנדע להיערך, נשמח שתאשרו כאן כמה תגיעו:
{{invitation_url}}

אוהבים,
{{hosts}}`),
  b('friends', 'invite', 'לחברים', `היי {{guest_name}}! 🥳

יש לנו בן, ויש לנו מסיבה.

{{event_date}} · קבלת פנים {{event_time}} · {{venue_name}}

בואו לחגוג איתנו. כל הפרטים ואישור הגעה כאן:
{{invitation_url}}

מחכים לכם,
{{hosts}}`),
  b('colleagues', 'invite', 'לעמיתים לעבודה', `שלום {{guest_name}},

שמחים לשתף שנולד לנו בן, ונשמח לראותך במסיבת הברית.

📅 {{weekday}}, {{event_date}}
🕒 קבלת פנים בשעה {{event_time}}
📍 {{venue_name}}, {{venue_address}}

להזמנה ולאישור הגעה:
{{invitation_url}}

בברכה,
{{hosts}}`),
  b('with-directions', 'invite', 'עם ניווט למקום', `היי {{guest_name}} 😊

מוזמנים למסיבת הברית של בננו!

📅 {{weekday}}, {{event_date}}
🕒 קבלת פנים בשעה {{event_time}}
📍 {{venue_name}}, {{venue_address}}

ניווט ב-Waze:
{{waze_url}}

לאישור הגעה:
{{invitation_url}}

נתראה,
{{hosts}}`),
  b('nudge', 'invite', 'עוד לא ענו: בדיקה עדינה', `היי {{guest_name}} 😊

רצינו לבדוק אם יצא לכם לראות את ההזמנה למסיבת הברית שלנו.

נשמח לדעת אם נזכה לראות אתכם, כדי שנוכל להיערך.

זה לוקח חצי דקה:
{{invitation_url}}

תודה ❤️
{{hosts}}`),
  b('last-call', 'invite', 'עוד לא ענו: תזכורת אחרונה', `היי {{guest_name}},

אנחנו סוגרים בימים הקרובים את רשימת המוזמנים למסיבת הברית ({{event_date}}, קבלת פנים בשעה {{event_time}}).

נשמח לתשובה קצרה, גם אם לא תוכלו להגיע:
{{invitation_url}}

תודה רבה,
{{hosts}}`),
  b('update', 'invite', 'עדכון לפני האירוע', `היי {{guest_name}},

עדכון קצר לקראת מסיבת הברית:

📅 {{weekday}}, {{event_date}}
🕒 קבלת פנים בשעה {{event_time}}
📍 {{venue_name}}, {{venue_address}}

כל הפרטים המעודכנים נמצאים תמיד בהזמנה:
{{invitation_url}}

{{hosts}}`),
  b('tomorrow-emoji', 'reminder', 'מחר נפגשים 🥳', `היי {{guest_name}}!

מחר נפגשים וחוגגים 🥳

📅 {{weekday}}, {{event_date}}
🕒 קבלת פנים בשעה {{event_time}}
📍 {{venue_name}}

ניווט:
{{waze_url}}

מחכים לראותכם ❤️
{{hosts}}`),
  b('today-emoji', 'reminder', 'היום, בעוד כמה שעות', `היי {{guest_name}} ❤️

מחכים לראות אתכם היום!

קבלת פנים בשעה {{event_time}}, ב-{{venue_name}}.

Waze:
{{waze_url}}

Google Maps:
{{maps_url}}

נתראה ממש בקרוב 😊`),
  b('directions', 'reminder', 'איך מגיעים', `היי {{guest_name}},

כדי שיהיה קל להגיע אלינו היום:

📍 {{venue_name}}, {{venue_address}}
🕒 קבלת פנים בשעה {{event_time}}

Waze:
{{waze_url}}

Google Maps:
{{maps_url}}

נתראה 😊`),
];

/**
 * The ready-made texts above were written for a brit. Every other kind of event gets the same texts in its own words, and a
 * book launch, written in the author's own voice, gets a set of its own. Nothing here mentions a son unless the event is a brit.
 */
type Occasion = { the: string; to: string; at: string; opening: string };
const OCCASION: Record<string, Occasion> = {
  'חתונה': { the: 'החתונה שלנו', to: 'לחתונה שלנו', at: 'בחתונה שלנו', opening: 'בשעה טובה, אנחנו מתחתנים!' },
  'אירוסין': { the: 'מסיבת האירוסין שלנו', to: 'למסיבת האירוסין שלנו', at: 'במסיבת האירוסין שלנו', opening: 'בשעה טובה, התארסנו!' },
  'יום הולדת': { the: 'מסיבת יום ההולדת', to: 'למסיבת יום ההולדת', at: 'במסיבת יום ההולדת', opening: 'חוגגים יום הולדת!' },
  'בר/בת מצווה': { the: 'חגיגת המצווה', to: 'לחגיגת המצווה', at: 'בחגיגת המצווה', opening: 'בשעה טובה, אנחנו חוגגים מצווה!' },
  'אירוע משפחתי': { the: 'האירוע המשפחתי שלנו', to: 'לאירוע המשפחתי שלנו', at: 'באירוע המשפחתי שלנו', opening: 'מתכנסים יחד, כל המשפחה.' },
  'אירוע חברה': { the: 'האירוע', to: 'לאירוע', at: 'באירוע', opening: 'נשמח לארח אתכם.' },
  'אחר': { the: 'האירוע שלנו', to: 'לאירוע שלנו', at: 'באירוע שלנו', opening: 'יש לנו סיבה לחגוג!' },
};
/** One brit text, told for another occasion. The whole sentences first, then the names of the party with their prefixes. */
function adapt(body: string, o: Occasion): string {
  const swaps: [string, string][] = [
    ['בשעה טובה, זכינו להרחיב את המשפחה!', o.opening],
    ['בשעה טובה נולד לנו בן, ואנחנו מתרגשים להזמין אתכם לחגוג איתנו את מסיבת הברית!', `${o.opening}\n\nאנחנו מתרגשים להזמין אתכם ${o.to}.`],
    ['בשעה טובה נולד לנו בן ואנחנו מזמינים אתכם להיות חלק מהרגע המשמח שלנו.', `${o.opening}\n\nאנחנו מזמינים אתכם להיות חלק מהרגע המשמח שלנו.`],
    ['יש לנו בן, ויש לנו מסיבה.', o.opening],
    ['שמחים לשתף שנולד לנו בן, ונשמח לראותך במסיבת הברית.', `נשמח לראותך ${o.at}.`],
    ['הנכם מוזמנים באהבה למסיבת הברית של בננו.', `הנכם מוזמנים באהבה ${o.to}.`],
    ['למסיבת הברית של בננו', o.to], ['במסיבת הברית של בננו', o.at], ['מסיבת הברית של בננו', o.the],
    ['למסיבת הברית שלנו', o.to], ['במסיבת הברית שלנו', o.at], ['מסיבת הברית שלנו', o.the],
    ['למסיבת הברית', o.to], ['במסיבת הברית', o.at], ['מסיבת הברית', o.the],
  ];
  let out = body;
  for (const [a, b2] of swaps) out = out.split(a).join(b2);
  return out;
}

/** A book launch: the author invites, in the first person, in the words of his own letter. */
export const BOOK_TEMPLATES: Template[] = [
  b('book-letter', 'invite', 'מכתב אישי מהכותב', `שלום {{guest_name}},

אחרי מסע חיים שלם, הגיע הרגע המרגש שבו ספרי החדש רואה אור.

זהו ערב של היסטוריה, אקטואליה, אמונה ותקווה לעתיד המשותף של כולנו, ואשמח מאוד לראותך איתי במעמד המיוחד הזה.

📅 {{weekday}}, {{event_date}}
🕒 {{event_time}}
📍 {{venue_name}}, {{venue_address}}

להזמנה ולאישור הגעה:
{{invitation_url}}

מחכה לחבק ולהקדיש לך ספר,
{{hosts}}`),
  b('book-formal', 'invite', 'הזמנה רשמית לערב ההשקה', `הנך מוזמן/ת לערב השקת הספר החדש של {{hosts}}.

{{event_name}}

{{weekday}}, {{event_date_long}}
{{hebrew_date}}
בשעה {{event_time}}
{{venue_name}}, {{venue_address}}

לצפייה בהזמנה ולאישור הגעה:
{{invitation_url}}`),
  b('book-short', 'invite', 'קצרה', `{{guest_name}} שלום,

ספרי החדש רואה אור, ואשמח לראותך בערב ההשקה.

{{event_date}} · {{event_time}} · {{venue_name}}

לפרטים ולאישור הגעה:
{{invitation_url}}

{{hosts}}`),
  b('book-colleagues', 'invite', 'לעמיתים ולשותפי דרך', `שלום {{guest_name}},

לאורך הדרך הלכנו יחד בלא מעט צמתים, ולכן חשוב לי במיוחד שתהיה/י שם כשספרי החדש רואה אור.

📅 {{weekday}}, {{event_date}}
🕒 {{event_time}}
📍 {{venue_name}}, {{venue_address}}

להזמנה ולאישור הגעה:
{{invitation_url}}

בברכה,
{{hosts}}`),
  b('book-directions', 'invite', 'עם ניווט למקום', `שלום {{guest_name}},

מוזמנים לערב השקת הספר החדש שלי.

📅 {{weekday}}, {{event_date}}
🕒 {{event_time}}
📍 {{venue_name}}, {{venue_address}}

ניווט ב-Waze:
{{waze_url}}

לאישור הגעה:
{{invitation_url}}

{{hosts}}`),
  b('nudge', 'invite', 'עוד לא ענו: בדיקה עדינה', `שלום {{guest_name}},

רציתי לבדוק אם יצא לך לראות את ההזמנה לערב השקת הספר.

אשמח לדעת אם תגיע/י, כדי שנוכל להיערך.

זה לוקח חצי דקה:
{{invitation_url}}

תודה,
{{hosts}}`),
  b('last-call', 'invite', 'עוד לא ענו: תזכורת אחרונה', `שלום {{guest_name}},

בימים הקרובים נסגרת רשימת המוזמנים לערב השקת הספר ({{event_date}}, בשעה {{event_time}}).

אשמח לתשובה קצרה, גם אם לא תוכל/י להגיע:
{{invitation_url}}

תודה רבה,
{{hosts}}`),
  b('update', 'invite', 'עדכון לפני הערב', `שלום {{guest_name}},

עדכון קצר לקראת ערב השקת הספר:

📅 {{weekday}}, {{event_date}}
🕒 {{event_time}}
📍 {{venue_name}}, {{venue_address}}

כל הפרטים המעודכנים נמצאים תמיד בהזמנה:
{{invitation_url}}

{{hosts}}`),
  b('book-day-before', 'reminder', 'יום לפני', `שלום {{guest_name}},

מחר נפגשים בערב השקת הספר, ואני מחכה לראותך.

📅 {{weekday}}, {{event_date}}
🕒 {{event_time}}
📍 {{venue_name}}, {{venue_address}}

ניווט:
{{waze_url}}

{{hosts}}`),
  b('book-today', 'reminder', 'היום, בעוד כמה שעות', `שלום {{guest_name}},

הערב נפגשים! ערב השקת הספר מתחיל בשעה {{event_time}}, ב-{{venue_name}}.

Waze:
{{waze_url}}

Google Maps:
{{maps_url}}

מחכה לחבק אותך,
{{hosts}}`),
  b('directions', 'reminder', 'איך מגיעים', `שלום {{guest_name}},

כדי שיהיה קל להגיע הערב:

📍 {{venue_name}}, {{venue_address}}
🕒 {{event_time}}

Waze:
{{waze_url}}

Google Maps:
{{maps_url}}

נתראה`),
];

/** The ready-made texts for this kind of event. */
export function builtinFor(eventType?: string | null): Template[] {
  const t = (eventType ?? '').trim();
  if (!t || t === 'ברית') return BUILTIN;
  if (t === 'הוצאת ספר') return BOOK_TEMPLATES;
  const o = OCCASION[t] ?? OCCASION['אחר'];
  return BUILTIN.map((x) => ({ ...x, body: adapt(x.body, o), name: x.name.replace('ברית', '') }));
}

export type EventForMessage = {
  slug: string; name: string; hosts: string | null; event_date: string | null; weekday_label: string | null; hebrew_date: string | null;
  reception_time: string | null; ceremony_time: string | null; venue_name: string | null; address: string | null;
  waze_url: string | null; gmaps_url: string | null;
  design?: { shortUrl?: string } | null;
};
export type GuestForMessage = { family_name: string; contact_name?: string | null; invite_token?: string | null; link_code?: string | null };

/** A short address is used only when it is a plain https link. */
export const shortLink = (u: string | null | undefined): string => { const v = (u ?? '').trim(); return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[\w\-./~%]*)?$/i.test(v) && v.length <= 120 ? v : ''; };

/** The address a guest receives: short when they have a code, the original form otherwise. `test` opens it in test mode. */
export function inviteUrl(siteUrl: string, slug: string, guest?: { invite_token?: string | null; link_code?: string | null } | null, test = false): string {
  const base = siteUrl.replace(/\/+$/, '');
  if (!base) return '';
  const url = guest?.link_code ? `${base}/${slug}/${guest.link_code}` : guest?.invite_token ? `${base}/e/${slug}?g=${guest.invite_token}` : `${base}/${slug}`;
  return test ? url + (url.includes('?') ? '&' : '?') + 'test=1' : url;
}

/** Values for every variable. An empty string means the event or the guest has nothing to put there. */
export function variables(ev: EventForMessage, guest: GuestForMessage, siteUrl: string, test = false): Record<string, string> {
  const d = dateParts(ev.event_date);
  const place = [ev.venue_name, ev.address].filter(Boolean).join(', ');
  const vars: Record<string, string> = {
    guest_name: (guest.contact_name || guest.family_name || '').trim(), family_name: (guest.family_name || '').trim(),
    event_name: ev.name ?? '', hosts: ev.hosts ?? '', weekday: ev.weekday_label ?? '',
    event_date: d?.numeric ?? '', event_date_long: d ? `${d.day} ב${d.month} ${d.year}` : '', hebrew_date: ev.hebrew_date ?? '',
    event_time: ev.reception_time || ev.ceremony_time || '', venue_name: ev.venue_name ?? '', venue_address: ev.address ?? '',
    // the short address goes into every message when one is set, the test message included: the owner sees exactly what guests get
    invitation_url: shortLink(ev.design?.shortUrl) || inviteUrl(siteUrl, ev.slug, guest, test),
    // the same values under the names used in other systems
    event_location: [ev.venue_name, ev.address].filter(Boolean).join(', '),
    waze_url: safeHttpUrl(ev.waze_url) ?? (place ? `https://waze.com/ul?q=${encodeURIComponent(place)}&navigate=yes` : ''),
    maps_url: safeHttpUrl(ev.gmaps_url) ?? (place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}` : ''),
  };
  vars.invitation_link = vars.invitation_url; vars.rsvp_link = vars.invitation_url;
  return vars;
}

/** Fills a template. `missing` lists variables that are unknown or have no value: such a message must not be sent. */
export function render(body: string, vars: Record<string, string>): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const text = body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k: string) => {
    const v = vars[k];
    if (!v) { missing.add(k); return ''; }
    return v;
  }).replace(/\n{3,}/g, '\n\n').trim();
  if (/\{\{|\}\}/.test(text)) missing.add('סוגריים לא סגורים');
  return { text, missing: [...missing] };
}
export const variableLabel = (k: string) => VARIABLES.find((v) => v.key === k)?.label ?? k;

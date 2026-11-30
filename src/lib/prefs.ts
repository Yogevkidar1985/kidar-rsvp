/** The preferences a guest can mark in the invitation, kashrut first. One list for the invitation and for the hosts' screens. */
export const PREFS = ['כשרות (מחפוד)', 'צמחוני', 'כיסא תינוק', 'נגישות'];

/** Compared without brackets, punctuation or spaces, so "כשרות מחפוד" typed by hand is the same choice as "כשרות (מחפוד)". */
const bare = (t: string) => t.replace(/[()\[\]"'׳״.\-\s]/g, '');

/** Splits the stored text into the known choices and whatever else was written. */
export function splitPrefs(text: string | null | undefined): { picked: string[]; other: string } {
  const parts = (text ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const known = (p: string) => PREFS.find((k) => bare(k) === bare(p));
  return { picked: PREFS.filter((k) => parts.some((p) => known(p) === k)), other: parts.filter((p) => !known(p)).join(', ') };
}
/** The one text that is stored: the chosen ones in their fixed order, then anything else. */
export const joinPrefs = (picked: string[], other: string): string => [...PREFS.filter((p) => picked.includes(p)), other.trim()].filter(Boolean).join(', ');

/**
 * What a guest wrote, read as a request the hosts can act on. "כשרות מחפוד", "רק אני צמחונית" and "מנה אחת ללא גלוטן"
 * each count toward the one request they mean; a blessing or a greeting ("בע״ה", "מרגששש", "מזל טוב") is no request, and null.
 */
const KINDS: [label: string, test: RegExp][] = [
  ['כשרות (מחפוד)', /מחפוד|בד["״']?ץ|כשר|גלאט/],
  ['טבעוני', /טבעונ|ויגן|vegan/i],
  ['צמחוני', /צמחונ|vegetarian/i],
  ['ללא גלוטן', /גלוטן|צליאק/],
  ['ללא לקטוז', /לקטוז|ללא חלב|בלי חלב/],
  ['אלרגיה', /אלרג|בוטנ|אגוז|שומשום|רגיש(ות)? ל/],
  ['כיסא תינוק', /כי?סא (תינוק|אוכל)|כיסא לתינוק|עגלה/],
  ['נגישות', /נגיש|כי?סא גלגלים|הליכון|מעלית|קשיי הליכה/],
];
export function prefKind(text: string): string | null {
  const t = text.trim(); if (!t) return null;
  for (const [label, re] of KINDS) if (re.test(t)) return label;
  return null;
}
/** Requests counted once per family, most asked first; what is not a request is counted apart and not listed. */
export function tallyPrefs(texts: (string | null | undefined)[]): { list: [string, number][]; other: number } {
  const m = new Map<string, number>(); let other = 0;
  for (const text of texts) {
    const kinds = new Set<string>();
    for (const part of (text ?? '').split(',').map((x) => x.trim()).filter(Boolean)) { const k = prefKind(part); if (k) kinds.add(k); else other++; }
    for (const k of kinds) m.set(k, (m.get(k) ?? 0) + 1);
  }
  const order = KINDS.map(([l]) => l);
  return { list: [...m].sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0])), other };
}

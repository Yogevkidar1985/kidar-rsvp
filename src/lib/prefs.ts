/** The preferences a guest can mark in the invitation, kashrut first. One list for the invitation and for the hosts' screens. */
export const PREFS = ['כשרות (מחפוד)', 'צמחוני', 'כיסא תינוק', 'נגישות'];

/** Compared without brackets, punctuation or spaces, so "כשרות מחפוד" typed by hand is the same choice as "כשרות (מחפוד)". */
const bare = (t: string) => t.replace(/[()\[\]"'׳״.\-\s]/g, '');

/** A choice may carry how many it is for: "צמחוני ×1" (one vegetarian meal in the family). */
const COUNT = /\s*[×xX*]\s*(\d{1,3})\s*$/;
export const prefCount = (part: string): number | null => { const m = COUNT.exec(part); return m ? Number(m[1]) : null; };
const noCount = (part: string) => part.replace(COUNT, '').trim();

/** Splits the stored text into the known choices (with how many each is for, when given) and whatever else was written. */
export function splitPrefs(text: string | null | undefined): { picked: string[]; other: string; counts: Record<string, number> } {
  const parts = (text ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const known = (p: string) => PREFS.find((k) => bare(k) === bare(noCount(p)));
  const counts: Record<string, number> = {};
  for (const p of parts) { const k = known(p), n = prefCount(p); if (k && n) counts[k] = n; }
  return { picked: PREFS.filter((k) => parts.some((p) => known(p) === k)), other: parts.filter((p) => !known(p)).join(', '), counts };
}
/** The one text that is stored: the chosen ones in their fixed order, each with its number when there is one, then anything else. */
export const joinPrefs = (picked: string[], other: string, counts: Record<string, number> = {}): string =>
  [...PREFS.filter((p) => picked.includes(p)).map((p) => (counts[p] ? `${p} ×${counts[p]}` : p)), other.trim()].filter(Boolean).join(', ');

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
/**
 * Requests counted in meals (or seats): a choice with its number counts that many; an older answer without one counts the whole
 * party for kashrut (a family keeps kosher together) and one for anything else. Most asked first; what is not a request is
 * counted apart and not listed.
 */
export function tallyPrefs(rows: { text: string | null | undefined; party: number }[]): { list: [string, number][]; other: number } {
  const m = new Map<string, number>(); let other = 0;
  for (const { text, party } of rows) {
    const kinds = new Map<string, number>();
    for (const part of (text ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
      const k = prefKind(noCount(part)); if (!k) { other++; continue; }
      const n = prefCount(part) ?? (k === 'כשרות (מחפוד)' ? Math.max(1, party) : 1);
      kinds.set(k, Math.max(kinds.get(k) ?? 0, Math.min(n, Math.max(1, party) || n)));
    }
    for (const [k, n] of kinds) m.set(k, (m.get(k) ?? 0) + n);
  }
  const order = KINDS.map(([l]) => l);
  return { list: [...m].sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0])), other };
}

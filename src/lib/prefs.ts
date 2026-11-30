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

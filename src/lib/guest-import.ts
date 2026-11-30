import { normPhone } from './phone';

/** Reading a guest list from a spreadsheet: which column is which, what is wrong with each row, and what repeats. */
export type ImportField = 'family_name' | 'phone' | 'adults' | 'children' | 'allocated_seats' | 'group_name' | '';
export const IMPORT_FIELDS: { key: ImportField; label: string }[] = [
  { key: 'family_name', label: 'שם' }, { key: 'phone', label: 'טלפון' }, { key: 'adults', label: 'מבוגרים' },
  { key: 'children', label: 'ילדים' }, { key: 'allocated_seats', label: 'מקומות שהוקצו' }, { key: 'group_name', label: 'קבוצה' }, { key: '', label: 'לא לייבא' },
];
const GUESS: [ImportField, RegExp][] = [
  ['phone', /טלפון|נייד|פלאפון|phone|mobile|tel/i], ['adults', /מבוגר|adult/i], ['children', /ילד|child|kid/i],
  ['allocated_seats', /מקומות|הוקצ|seats|guests|כמות|מספר/i], ['group_name', /קבוצ|group|צד|side|קשר/i], ['family_name', /שם|משפח|name|family|guest/i],
];
export const guessField = (header: string): ImportField => GUESS.find(([, re]) => re.test(header))?.[0] ?? '';

/** Splits CSV text into rows, keeping quoted commas and line breaks inside a cell. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true; else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

export type ImportRow = { family_name: string; phone: string; adults: number; children: number; allocated_seats: number | null; group_name: string };
export type Checked = { rows: ImportRow[]; problems: { line: number; why: string }[]; duplicates: { line: number; of: number; why: string }[] };
const num = (v: string) => { const n = parseInt(String(v).replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? Math.min(100, n) : 0; };

/** Turns the mapped columns into guests. A row with no name is skipped; a bad phone is reported and dropped from that row; a repeat of a phone or a name already in the file is reported and left out. */
export function checkRows(data: string[][], map: ImportField[]): Checked {
  const rows: ImportRow[] = []; const problems: Checked['problems'] = []; const duplicates: Checked['duplicates'] = [];
  const byPhone = new Map<string, number>(), byName = new Map<string, number>();
  data.forEach((r, i) => {
    const line = i + 2; // the first line of the file is its header
    const get = (f: ImportField) => { const k = map.indexOf(f); return k < 0 ? '' : String(r[k] ?? '').trim(); };
    const name = get('family_name').slice(0, 120);
    if (!name) { problems.push({ line, why: 'אין שם' }); return; }
    let phone = get('phone');
    if (phone && !normPhone(phone)) { problems.push({ line, why: `טלפון לא תקין (${phone}) – השורה תיובא בלי טלפון` }); phone = ''; }
    const ph = normPhone(phone);
    if (ph && byPhone.has(ph)) { duplicates.push({ line, of: byPhone.get(ph)!, why: 'אותו טלפון' }); return; }
    const nk = name.replace(/\s+/g, ' ').toLowerCase();
    if (!ph && byName.has(nk)) { duplicates.push({ line, of: byName.get(nk)!, why: 'אותו שם' }); return; }
    if (ph) byPhone.set(ph, line); byName.set(nk, line);
    const seats = get('allocated_seats');
    rows.push({ family_name: name, phone: ph ?? '', adults: num(get('adults')), children: num(get('children')), allocated_seats: seats ? num(seats) : null, group_name: get('group_name').slice(0, 80) });
  });
  return { rows, problems, duplicates };
}

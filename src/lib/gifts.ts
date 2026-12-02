/** Gifts: who brought what, how it was paid, from which side. One list of labels for the screen, the counts, the file and the message. */
export type GiftMethod = 'cash' | 'check' | 'bit' | 'paybox' | 'transfer' | 'other';
export type GiftSide = 'mother' | 'father' | 'both' | 'friends' | 'unknown';
export type GiftStatus = 'received' | 'pending';
export type Gift = {
  id: string; event_id: string; guest_id: string | null; giver_name: string; amount: number;
  method: GiftMethod; side: GiftSide; status: GiftStatus; attended: boolean | null; notes: string | null;
  created_at: string; updated_at: string;
};

export const METHODS: { key: GiftMethod; label: string }[] = [
  { key: 'cash', label: 'מזומן' }, { key: 'check', label: 'צ׳ק' }, { key: 'bit', label: 'Bit' },
  { key: 'paybox', label: 'PayBox' }, { key: 'transfer', label: 'העברה בנקאית' }, { key: 'other', label: 'אחר' },
];
export const SIDES: { key: GiftSide; label: string }[] = [
  { key: 'mother', label: 'משפחת האם' }, { key: 'father', label: 'משפחת האב' }, { key: 'both', label: 'משותף' },
  { key: 'friends', label: 'חברים' }, { key: 'unknown', label: 'לא צוין' },
];
export const STATUSES: { key: GiftStatus; label: string }[] = [{ key: 'received', label: 'התקבלה' }, { key: 'pending', label: 'ממתינה לקבלה' }];

export const methodLabel = (m: string) => METHODS.find((x) => x.key === m)?.label ?? 'אחר';
export const sideLabel = (s: string) => SIDES.find((x) => x.key === s)?.label ?? 'לא צוין';
export const statusLabel = (s: string) => STATUSES.find((x) => x.key === s)?.label ?? s;
export const attendedLabel = (a: boolean | null) => (a === true ? 'הגיע' : a === false ? 'לא הגיע' : 'לא ידוע');
/** Whole shekels as Israelis write them: ₪1,250; agorot only when there are some. */
export const ils = (n: number) => `₪${n.toLocaleString('he-IL', { minimumFractionDigits: 0, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`;

export type GiftStats = {
  received: number; givers: number; average: number; median: number; highest: number; pending: number; pendingCount: number;
  bySide: { key: GiftSide; label: string; sum: number; count: number; average: number }[];
  byMethod: { key: GiftMethod; label: string; sum: number; count: number }[];
  attendedAvg: number | null; absentAvg: number | null;
};
/** The counts, from the gifts that were received; what is still pending is counted apart. */
export function giftStats(gifts: Gift[]): GiftStats {
  const got = gifts.filter((g) => g.status === 'received');
  const amounts = got.map((g) => Number(g.amount) || 0).sort((a, b) => a - b);
  const received = amounts.reduce((t, n) => t + n, 0);
  const mid = Math.floor(amounts.length / 2);
  const median = !amounts.length ? 0 : amounts.length % 2 ? amounts[mid] : (amounts[mid - 1] + amounts[mid]) / 2;
  const avgOf = (l: Gift[]) => (l.length ? l.reduce((t, g) => t + (Number(g.amount) || 0), 0) / l.length : null);
  const pendingList = gifts.filter((g) => g.status === 'pending');
  return {
    received, givers: got.length, average: got.length ? received / got.length : 0, median, highest: amounts.at(-1) ?? 0,
    pending: pendingList.reduce((t, g) => t + (Number(g.amount) || 0), 0), pendingCount: pendingList.length,
    bySide: SIDES.map(({ key, label }) => { const l = got.filter((g) => g.side === key); const sum = l.reduce((t, g) => t + (Number(g.amount) || 0), 0); return { key, label, sum, count: l.length, average: l.length ? sum / l.length : 0 }; }),
    byMethod: METHODS.map(({ key, label }) => { const l = got.filter((g) => g.method === key); return { key, label, sum: l.reduce((t, g) => t + (Number(g.amount) || 0), 0), count: l.length }; }),
    attendedAvg: avgOf(got.filter((g) => g.attended === true)), absentAvg: avgOf(got.filter((g) => g.attended === false)),
  };
}

const round = (n: number) => Math.round(n);
/** The message a host shares: the numbers only, or the numbers and every gift. Written only when the host asks to share. */
export function giftsMessage(eventName: string, gifts: Gift[], full: boolean): string {
  const s = giftStats(gifts);
  const side = (k: GiftSide) => s.bySide.find((x) => x.key === k)!;
  const lines = [
    `סיכום מתנות · ${eventName} 🎁`, '',
    `סך המתנות שהתקבלו: ${ils(s.received)}`,
    `מספר נותני המתנות: ${s.givers}`,
    `ממוצע מתנה: ${ils(round(s.average))}`, '',
    `משפחת האם: ${ils(side('mother').sum)}`,
    `משפחת האב: ${ils(side('father').sum)}`,
    ...(side('both').count ? [`משותף: ${ils(side('both').sum)}`] : []),
    ...(side('friends').count ? [`חברים: ${ils(side('friends').sum)}`] : []),
    '', `המתנות שעדיין ממתינות לקבלה: ${ils(s.pending)}`,
  ];
  if (full) {
    lines.push('', 'הרשימה המלאה:');
    for (const g of [...gifts].sort((a, b) => b.amount - a.amount || a.giver_name.localeCompare(b.giver_name, 'he')))
      lines.push(`• ${g.giver_name} · ${ils(Number(g.amount) || 0)} · ${methodLabel(g.method)} · ${sideLabel(g.side)}${g.status === 'pending' ? ' · ממתינה' : ''}`);
  }
  return lines.join('\n');
}

/** A real .xlsx: the gifts, a total under them, and a second sheet with the summary. Right to left, shekel number format. */
export async function giftsWorkbook(eventName: string, gifts: Gift[], filtered: boolean): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); wb.creator = 'KIDAR RSVP'; wb.created = new Date();
  const ILS = '"₪"#,##0.00;[Red]-"₪"#,##0.00';
  const head = (row: import('exceljs').Row) => { row.font = { bold: true, color: { argb: 'FFFFFFFF' } }; row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B2440' } }; row.alignment = { vertical: 'middle', horizontal: 'center' }; row.height = 22; };

  const ws = wb.addWorksheet('מתנות', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }] });
  ws.columns = [{ width: 6 }, { width: 28 }, { width: 16 }, { width: 14 }, { width: 16 }, { width: 16 }, { width: 12 }, { width: 36 }];
  ws.mergeCells('A1:H1'); ws.getCell('A1').value = `מתנות · ${eventName}`; ws.getCell('A1').font = { bold: true, size: 16 }; ws.getCell('A1').alignment = { horizontal: 'right' };
  ws.mergeCells('A2:H2'); ws.getCell('A2').value = `${filtered ? 'לפי הסינון שנבחר · ' : ''}הופק ב-${new Date().toLocaleString('he-IL')}`; ws.getCell('A2').font = { color: { argb: 'FF667085' } };
  head(ws.addRow(['#', 'שם', 'צד משפחה', 'סכום', 'אמצעי תשלום', 'סטטוס תשלום', 'הגעה', 'הערות']));
  const sorted = [...gifts].sort((a, b) => a.giver_name.localeCompare(b.giver_name, 'he'));
  sorted.forEach((g, i) => {
    const r = ws.addRow([i + 1, g.giver_name, sideLabel(g.side), Number(g.amount) || 0, methodLabel(g.method), statusLabel(g.status), attendedLabel(g.attended), g.notes ?? '']);
    r.getCell(4).numFmt = ILS;
    if (g.status === 'pending') r.getCell(6).font = { color: { argb: 'FFB54708' } };
  });
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + sorted.length, column: 8 } };
  const s = giftStats(gifts);
  ws.addRow([]);
  const total = ws.addRow(['', 'סך המתנות שהתקבלו', '', s.received]); total.font = { bold: true }; total.getCell(4).numFmt = ILS;
  total.eachCell((c) => { c.border = { top: { style: 'medium' } }; });
  for (const side of s.bySide.filter((x) => x.count)) { const r = ws.addRow(['', side.label, '', side.sum]); r.getCell(4).numFmt = ILS; }
  const avg = ws.addRow(['', 'ממוצע מתנה', '', Math.round(s.average * 100) / 100]); avg.getCell(4).numFmt = ILS;
  ws.addRow(['', 'מספר נותני מתנות', '', s.givers]);
  if (s.pendingCount) { const r = ws.addRow(['', 'ממתין לקבלה', '', s.pending]); r.getCell(4).numFmt = ILS; }

  const sum = wb.addWorksheet('סיכום', { views: [{ rightToLeft: true }] });
  sum.columns = [{ width: 26 }, { width: 16 }, { width: 14 }, { width: 16 }];
  sum.getCell('A1').value = `סיכום מתנות · ${eventName}`; sum.getCell('A1').font = { bold: true, size: 14 };
  const kv = (k: string, v: number, money = true) => { const r = sum.addRow([k, v]); if (money) r.getCell(2).numFmt = ILS; r.getCell(1).font = { bold: true }; };
  sum.addRow([]);
  kv('סך המתנות שהתקבלו', s.received); kv('מספר נותני מתנות', s.givers, false); kv('ממוצע מתנה', Math.round(s.average * 100) / 100); kv('חציון', s.median); kv('המתנה הגבוהה', s.highest); kv('ממתין לקבלה', s.pending);
  sum.addRow([]);
  head(sum.addRow(['צד משפחה', 'סכום', 'נותנים', 'ממוצע']));
  for (const x of s.bySide) { const r = sum.addRow([x.label, x.sum, x.count, Math.round(x.average * 100) / 100]); r.getCell(2).numFmt = ILS; r.getCell(4).numFmt = ILS; }
  sum.addRow([]);
  head(sum.addRow(['אמצעי תשלום', 'סכום', 'מתנות', '']));
  for (const x of s.byMethod) { const r = sum.addRow([x.label, x.sum, x.count]); r.getCell(2).numFmt = ILS; }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

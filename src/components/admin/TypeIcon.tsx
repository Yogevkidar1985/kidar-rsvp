/**
 * The icon of each kind of event: one family drawn for this product (24 grid, 1.6 stroke, round joins, a light tint fill),
 * shown on a tile in the kind's own colour. Replaces the system emoji, which look different on every phone.
 */
export const TYPE_HUE: Record<string, string> = {
  'ברית': '#3B82C4', 'חתונה': '#B8862E', 'יום הולדת': '#D9603F', 'בר/בת מצווה': '#5162D0', 'אירוסין': '#C8567F',
  'אירוע חברה': '#2F7A8A', 'אירוע משפחתי': '#3F8F5E', 'הוצאת ספר': '#A87A26', 'אחר': '#7A5CC8',
};

export function TypeIcon({ type, size = 24 }: { type: string; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  const t = { fill: 'currentColor', fillOpacity: 0.16 };
  switch (type) {
    case 'ברית': return <svg {...p}><path d="M8.5 3.5h7l3.5 3-2.6 2.6L15 7.8V20.5H9V7.8L7.6 9.1 5 6.5Z" {...t} /><path d="M10 3.5a2 2 0 0 0 4 0M11 16.5h2M12 11.5v.01M12 14v.01" /></svg>;
    case 'חתונה': return <svg {...p}><circle cx="9" cy="14.5" r="5.2" {...t} /><circle cx="15" cy="14.5" r="5.2" /><path d="m13.4 6.4 1.6-2.4 1.6 2.4-1.6 1.9Z" /></svg>;
    case 'יום הולדת': return <svg {...p}><path d="M5 20.5v-6.2a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6.2Z" {...t} /><path d="M3.5 20.5h17M5 15.8c1.2 1 2.3 1 3.5 0s2.3-1 3.5 0 2.3 1 3.5 0 2.3-1 3.5 0M12 12.3V9" /><path d="M12 7.2c-1.1-.9-.8-2.4 0-3.4.8 1 1.1 2.5 0 3.4Z" {...t} /></svg>;
    case 'בר/בת מצווה': return <svg {...p}><path d="M7 6h10v12H7Z" {...t} /><path d="M7 4.5v15M17 4.5v15M5.5 4.5h3M15.5 4.5h3M5.5 19.5h3M15.5 19.5h3M10 9.5h4M10 12h4M10 14.5h2.5" /></svg>;
    case 'אירוסין': return <svg {...p}><circle cx="12" cy="15.2" r="5.3" /><path d="M9.6 7.2 12 4.3l2.4 2.9L12 9.9Z" {...t} /><path d="M9.6 7.2h4.8" /></svg>;
    case 'אירוע חברה': return <svg {...p}><path d="M4 8.5h16v11H4Z" {...t} /><path d="M9 8.5V6.3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2.2M4 13.2h16M11 13.2v1.6h2v-1.6" /></svg>;
    case 'אירוע משפחתי': return <svg {...p}><path d="M4 10.8 12 4l8 6.8v9.7H4Z" {...t} /><path d="M12 17.6s-3-1.8-3-3.7a1.6 1.6 0 0 1 3-.8 1.6 1.6 0 0 1 3 .8c0 1.9-3 3.7-3 3.7Z" /></svg>;
    case 'הוצאת ספר': return <svg {...p}><path d="M12 6.4C9.8 4.9 6.8 4.4 3 4.8v13.6c3.8-.4 6.8.1 9 1.6 2.2-1.5 5.2-2 9-1.6V4.8c-3.8-.4-6.8.1-9 1.6Z" {...t} /><path d="M12 6.4V20M6 8.6c1.6 0 2.9.3 4 .8M6 11.8c1.6 0 2.9.3 4 .8M18 8.6c-1.6 0-2.9.3-4 .8" /></svg>;
    default: return <svg {...p}><path d="m11 3.5 1.9 5.3 5.3 1.9-5.3 1.9L11 17.9l-1.9-5.3-5.3-1.9 5.3-1.9Z" {...t} /><path d="m18.5 15.5.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z" /></svg>;
  }
}

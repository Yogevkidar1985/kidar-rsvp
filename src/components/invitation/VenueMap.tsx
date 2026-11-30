'use client';
import { watchSize } from '@/lib/compat';
import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';

/**
 * The venue on a map, with the layer of the Kurkoos Group site's office map: a pale, quiet base with white roads
 * and every street named, a round pin on a short stem, and a fixed white plate above it with the name and the address.
 * Drawn with Leaflet on OpenStreetMap tiles, toned down in CSS, so it needs no key. With `onPick`, a tap moves the pin (the editor).
 */
type Props = { lat: number; lng: number; label: string; sublabel?: string; zoom?: number; onPick?: (lat: number, lng: number) => void;
  /** false: a still picture of the map inside a scrolling page, so a finger moving down the page never drags the map instead */
  interactive?: boolean;
  /** a dark invitation: a night map (CARTO's dark layer, light roads on black, tinted to the palette) */
  dark?: boolean;
  /** a gala: a warm ivory map (OpenStreetMap toned to cream in CSS) under a gold pin */
  cream?: boolean };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

export default function VenueMap({ lat, lng, label, sublabel = '', zoom = 16, onPick, interactive = true, dark = false, cream = false }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    let dead = false;
    let cleanup = () => {};
    (async () => {
      const L = (await import('leaflet')).default;
      if (dead || !box.current) return;
      const map = L.map(box.current, { center: [lat, lng], zoom, zoomControl: interactive, attributionControl: true, scrollWheelZoom: false,
        dragging: interactive, touchZoom: interactive, doubleClickZoom: interactive, boxZoom: interactive, keyboard: interactive });
      // OpenStreetMap's own tiles need no key. The stylesheet drains their colour to the pale layer the design calls for.
      const osm = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';
      if (dark && !cream) {
        // Esri's dark grey canvas (no key): light roads on a dark ground, names in a second, transparent layer
        const esri = (n: string) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${n}/MapServer/tile/{z}/{y}/{x}`;
        L.tileLayer(esri('World_Dark_Gray_Base'), { maxZoom: 16, maxNativeZoom: 16, attribution: `Esri, HERE, Garmin, ${osm}` }).addTo(map);
        L.tileLayer(esri('World_Dark_Gray_Reference'), { maxZoom: 16, maxNativeZoom: 16 }).addTo(map);
      } else {
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: osm }).addTo(map);
      }
      // the credit to the map library opens beside the invitation, never instead of it
      map.attributionControl?.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>');
      const icon = L.divIcon({
        className: 'pm-pin', iconSize: [0, 0], iconAnchor: [0, 0],
        html: `<div class="pm-pin__label" dir="rtl"><span class="pm-pin__name">${esc(label)}</span>${sublabel ? `<span class="pm-pin__sub">${esc(sublabel)}</span>` : ''}</div><div class="pm-pin__ring"></div><div class="pm-pin__ring pm-pin__ring--late"></div><div class="pm-pin__head"></div><div class="pm-pin__stem"></div><div class="pm-pin__shadow"></div>`,
      });
      const marker = L.marker([lat, lng], { icon, keyboard: false, interactive: false }).addTo(map);
      const timers: number[] = [0, 350, 1200].map((ms) => window.setTimeout(() => { if (!dead) map.invalidateSize(); }, ms));
      // the pin is held above the map until the map is really on screen, then dropped: a guest sees it land
      const pin = marker.getElement();
      pin?.classList.add('pm-wait');
      // after it lands it keeps marking the spot: the pin lifts and stabs again, rings open from the point, and the still map leans in with it
      const drop = () => {
        pin?.classList.remove('pm-wait'); pin?.classList.add('pm-drop');
        timers.push(window.setTimeout(() => { if (dead) return; pin?.classList.remove('pm-drop'); pin?.classList.add('pm-live'); if (!interactive) box.current?.classList.add('is-stabbing'); }, 1100));
      };
      const seen = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { seen?.disconnect(); window.setTimeout(drop, 350); } }, { threshold: 0.45 });
      if (seen) seen.observe(box.current); else drop();
      map.on('click', (e) => { if (pick.current) { marker.setLatLng(e.latlng); pick.current(e.latlng.lat, e.latlng.lng); } });
      // an in-app browser resizes its window in the first seconds, and a sheet slides in: measure again once things settle
      const ro = { disconnect: watchSize(box.current, () => map.invalidateSize()) };
      cleanup = () => { timers.forEach(clearTimeout); ro.disconnect(); seen?.disconnect(); map.remove(); };
    })();
    return () => { dead = true; cleanup(); };
  }, [lat, lng, label, sublabel, zoom, interactive, dark, cream]);

  // the map lays its tiles out left to right; the plate above the pin declares its own direction
  return <div ref={box} className={`venue-map${cream ? ' is-cream' : dark ? ' is-night' : ''}`} role="img" aria-label={`מפה: ${label}${sublabel ? `, ${sublabel}` : ''}`} dir="ltr" data-testid="venue-map" />;
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { watchSize } from '@/lib/compat';

/** Shows a page at the width it was made for (a phone's 390, a laptop's 1280), scaled down to the box it sits in. */
export function Scaled({ base, children }: { base: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  useEffect(() => { const el = ref.current; if (!el) return; const fit = () => setK(el.clientWidth / base); fit(); return watchSize(el, fit); }, [base]);
  return (
    <div ref={ref} className="sc">
      {k > 0 && <div className="sc__in" style={{ width: base, height: `${100 / k}%`, transform: `scale(${k})` }}>{children}</div>}
    </div>
  );
}

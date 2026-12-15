import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { supabaseServer } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{2,60}$/),
  token: z.string().max(40).nullish(),
  kind: z.enum(['visit', 'rsvp_start', 'rsvp_done']),
  visitor: z.string().max(40).nullish(),
});

/**
 * Called by the invitation page once it is on a real screen. A link preview or a crawler fetches the page but
 * never runs this, so an "opened" count means a person's browser. Always answers the same: it tells a caller nothing.
 */
/** What kind of screen, and which app's browser: read from the browser's own description of itself. Nothing else is kept. */
function readAgent(ua: string): { device: string; app: string } {
  const device = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? 'tablet' : /iPhone|iPod/i.test(ua) ? 'iphone' : /Android/i.test(ua) ? 'android' : 'desktop';
  const app = /FBAN|FBAV|FB_IAB/i.test(ua) ? 'facebook' : /Instagram/i.test(ua) ? 'instagram' : /WhatsApp/i.test(ua) ? 'whatsapp' : /Telegram/i.test(ua) ? 'telegram' : /GSA\//.test(ua) ? 'google' : 'browser';
  return { device, app };
}

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  // a browser signed in to the admin belongs to the hosts: their own opens are not the guests' clicks
  const signedIn = /sb-[^=]*auth-token/.test(req.headers.get('cookie') ?? '') && !!(await (await supabaseServer()).auth.getUser().catch(() => null))?.data?.user;
  if (parsed.success && !signedIn) {
    const v = parsed.data;
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
    // a browser is one person whatever network it is on (wifi, then cellular); only a browser without its own id falls back to the address
    const visitor = createHash('sha256').update(v.visitor ? `${process.env.RSVP_HASH_SECRET ?? ''}:v:${v.visitor}` : `${process.env.RSVP_HASH_SECRET ?? ''}:${ip}`).digest('hex').slice(0, 24);
    const { device, app } = readAgent(req.headers.get('user-agent') ?? '');
    try {
      const db = supabaseAdmin();
      // with the 0008 update: the device, the app and the sent answer too; before it, the visit as before
      const r = await db.rpc('track_invitation2', { p_slug: v.slug, p_token: v.token ?? null, p_kind: v.kind, p_visitor: visitor, p_device: device, p_app: app });
      if (r.error && v.kind !== 'rsvp_done') await db.rpc('track_invitation', { p_slug: v.slug, p_token: v.token ?? null, p_kind: v.kind, p_visitor: visitor });
    } catch { /* analytics never breaks the page */ }
  }
  return new NextResponse(null, { status: 204 });
}

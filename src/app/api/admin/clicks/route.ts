import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { roleIn } from '@/lib/admin-auth';

export const runtime = 'nodejs';
const schema = z.object({ eventId: z.string().uuid(), visitor: z.string().max(40).nullish() });

/**
 * The hosts' own browser, told to the click counts: its opens of the invitation, past and future, are not the guests'.
 * Returns the ids it is counted under (now, and before the id stopped depending on the network), and marks those rows.
 */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });
  const { eventId, visitor } = parsed.data;
  if (!(await roleIn(eventId))) return NextResponse.json({ ok: false }, { status: 401 });
  if (!visitor) return NextResponse.json({ ok: true, mine: [] });
  const secret = process.env.RSVP_HASH_SECRET ?? '';
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  const h = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 24);
  const mine = [h(`${secret}:v:${visitor}`), h(`${secret}:${visitor}:${ip}`)];
  // with the 0008 update the rows are marked for good, for every host who opens the dashboard; before it, nothing changes
  await supabaseAdmin().from('invitation_events').update({ staff: true }).eq('event_id', eventId).in('visitor', mine).then(() => null, () => null);
  return NextResponse.json({ ok: true, mine });
}

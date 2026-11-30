import { NextResponse, after } from 'next/server';
import { createHash } from 'node:crypto';
import { rsvpSchema, RSVP_ERRORS } from '@/lib/validation';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { dispatch } from '@/lib/notify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  let json: unknown;
  try { json = await req.json(); } catch { return NextResponse.json({ ok: false, message: 'בקשה לא תקינה' }, { status: 400 }); }
  const parsed = rsvpSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: parsed.error.issues[0]?.message ?? 'נתונים לא תקינים' }, { status: 400 });
  }
  const v = parsed.data;
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  const rlKey = createHash('sha256').update(`${process.env.RSVP_HASH_SECRET ?? ''}:${ip}`).digest('hex').slice(0, 32);

  // an archived event, or one in the bin, takes no answers: checked here on the server, whatever the page showed
  {
    const { data: ev } = await supabaseAdmin().from('events').select('design').eq('slug', v.slug).maybeSingle();
    const d = (ev?.design ?? {}) as { deletedAt?: string | null; archivedAt?: string | null };
    if (d.deletedAt) return NextResponse.json({ ok: false, code: 'NOT_FOUND', message: RSVP_ERRORS.NOT_FOUND }, { status: 422 });
    if (d.archivedAt) return NextResponse.json({ ok: false, code: 'RSVP_CLOSED', message: RSVP_ERRORS.RSVP_CLOSED }, { status: 422 });
  }
  let data: any;
  try {
    const res = await supabaseAdmin().rpc('submit_rsvp', {
      p_slug: v.slug, p_token: v.token ?? null, p_name: v.name, p_phone: v.phone, p_status: v.status,
      p_adults: v.adults, p_children: v.children, p_babies: v.babies,
      p_notes: v.notes, p_preferences: v.preferences, p_rl_key: rlKey,
    });
    if (res.error) throw res.error;
    data = res.data;
  } catch (e) {
    console.error('submit_rsvp failed', e);
    return NextResponse.json({ ok: false, message: 'לא הצלחנו לשמור את האישור. נסו שוב.' }, { status: 500 });
  }
  if (!data?.ok) {
    const code = String(data?.error ?? '');
    let message = RSVP_ERRORS[code] ?? 'לא הצלחנו לשמור את האישור.';
    // a database that has not had the "phone is optional" update yet still asks for a number
    if (code === 'INVALID_PHONE' && !v.phone) message = 'נא למלא מספר טלפון נייד.';
    if (code === 'OVER_ALLOCATION') message = `הוקצו לכם ${data.allocated} מקומות. לתוספת פנו לבעלי האירוע.`;
    return NextResponse.json({ ok: false, code, message }, { status: code === 'RATE_LIMITED' ? 429 : 422 });
  }
  if (data.changed) {
    after(() => dispatch(data.event.id, data.created ? 'rsvp_new' : 'rsvp_update', data.guest, data.previous));
  }
  const g = data.guest;
  return NextResponse.json({
    ok: true, created: data.created,
    // a family that answered from the general link gets its own code back, so a later change from the same phone updates the same answer
    key: data.created && !v.token && typeof g.link_code === 'string' ? g.link_code : undefined,
    guest: { status: g.status, adults: g.adults, children: g.children, babies: g.babies },
  });
}

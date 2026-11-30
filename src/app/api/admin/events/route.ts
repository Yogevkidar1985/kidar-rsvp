import { NextResponse } from 'next/server';
import { z } from 'zod';
import { supabaseServer } from '@/lib/supabase/server';
import { normPhone } from '@/lib/phone';
import { SLUG_RE } from '@/lib/events-meta';
import type { Design } from '@/lib/types';

export const runtime = 'nodejs';

/**
 * Creates an event, empty or starting from another one. Everything runs as the signed-in user, so the database's own
 * rules decide what may be read and written. What can be carried over is configuration only: design, RSVP settings,
 * WhatsApp templates and the shape of the hall. Guests, answers, campaigns, history and public links never travel.
 * If any step fails the new event is removed again, so nothing half-made is left behind.
 */
const guest = z.object({
  family_name: z.string().trim().min(1).max(120), phone: z.string().trim().max(30).optional().default(''),
  adults: z.number().int().min(0).max(100).optional().default(0), children: z.number().int().min(0).max(100).optional().default(0),
  allocated_seats: z.number().int().min(0).max(100).nullable().optional(), group_name: z.string().trim().max(80).optional().default(''),
});
const body = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().regex(SLUG_RE),
  eventType: z.string().trim().max(40).optional().default(''),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  reception_time: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  hebrew_date: z.string().trim().max(60).nullable().optional(),
  weekday_label: z.string().trim().max(30).nullable().optional(),
  venue_name: z.string().trim().max(120).nullable().optional(),
  address: z.string().trim().max(200).nullable().optional(),
  intro_text: z.string().trim().max(1500).nullable().optional(),
  hosts: z.string().trim().max(120).nullable().optional(),
  headline: z.string().trim().max(160).nullable().optional(),
  waze_url: z.string().trim().max(400).nullable().optional(),
  gmaps_url: z.string().trim().max(400).nullable().optional(),
  design: z.record(z.unknown()).optional(),           // palette and colours chosen in the wizard
  from: z.string().uuid().nullable().optional(),
  copy: z.object({ design: z.boolean(), rsvp: z.boolean(), templates: z.boolean(), tables: z.boolean(), media: z.boolean() }).partial().optional(),
  guests: z.array(guest).max(2000).optional(),
});

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, message: parsed.error.issues[0]?.message ?? 'הנתונים אינם תקינים.' }, { status: 400 });
  const v = parsed.data;
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });

  // the source is read under the user's own rights: an event they cannot see cannot be copied
  let src: Record<string, unknown> | null = null;
  if (v.from) {
    const { data } = await db.from('events').select('*').eq('id', v.from).maybeSingle();
    if (!data) return NextResponse.json({ ok: false, message: 'אין גישה לאירוע שממנו מעתיקים.' }, { status: 403 });
    src = data as Record<string, unknown>;
  }
  const copy = v.copy ?? {};
  const srcDesign = (src?.design ?? {}) as Partial<Design>;
  const design: Partial<Design> = {
    ...(src && copy.design ? srcDesign : {}),
    ...(v.design as Partial<Design> | undefined),
    eventType: v.eventType, archivedAt: null, deletedAt: null,
    shortUrl: '',                                      // a short link points at the old event: never carried over
  };
  const row = {
    name: v.name, slug: v.slug, created_by: user.id, published: false, design,
    event_date: v.event_date ?? null, reception_time: v.reception_time ?? null, hebrew_date: v.hebrew_date ?? null, weekday_label: v.weekday_label ?? null,
    venue_name: v.venue_name ?? null, address: v.address ?? null, intro_text: v.intro_text ?? null, hosts: v.hosts ?? null, headline: v.headline || null,
    waze_url: v.waze_url || null, gmaps_url: v.gmaps_url || null,
    ...(src && copy.design ? { headline: src.headline, closing_text: src.closing_text, hero_url: src.hero_url, hero_pos: src.hero_pos, video_url: src.video_url } : {}),
    ...(src && copy.rsvp ? { rsvp_settings: src.rsvp_settings } : {}),
  };
  const ins = await db.from('events').insert(row).select('id,slug').single();
  if (ins.error || !ins.data) {
    return NextResponse.json({ ok: false, message: ins.error?.code === '23505' ? 'הכתובת הזו כבר תפוסה. בחרו כתובת אחרת.' : 'לא הצלחנו ליצור את האירוע.' }, { status: ins.error?.code === '23505' ? 409 : 500 });
  }
  const id = ins.data.id as string;
  const undo = async (why: string) => { await db.from('events').delete().eq('id', id); return NextResponse.json({ ok: false, message: why }, { status: 500 }); };

  try {
    if (src && copy.templates) {
      const { data: t } = await db.from('message_templates').select('kind,name,body,is_default').eq('event_id', v.from!);
      if (t?.length) { const r = await db.from('message_templates').insert(t.map((x) => ({ ...x, event_id: id }))); if (r.error) return undo('העתקת תבניות ה-WhatsApp נכשלה. האירוע לא נוצר.'); }
    }
    if (src && copy.tables) {
      const { data: t } = await db.from('tables').select('name,capacity,pos_x,pos_y,shape').eq('event_id', v.from!).order('created_at');
      if (t?.length) { const r = await db.from('tables').insert(t.map((x) => ({ ...x, event_id: id }))); if (r.error) return undo('העתקת מבנה השולחנות נכשלה. האירוע לא נוצר.'); }
    }
    if (src && copy.media) {
      // the pictures are shared, not copied: path is left empty so removing one here never deletes the other event's file
      const { data: m } = await db.from('media_assets').select('kind,url,caption,sort').eq('event_id', v.from!);
      if (m?.length) { const r = await db.from('media_assets').insert(m.map((x) => ({ ...x, path: null, event_id: id }))); if (r.error) return undo('העתקת התמונות נכשלה. האירוע לא נוצר.'); }
    }
    if (v.guests?.length) {
      // only into the new event, and one family per phone number: nothing is matched against any other event
      const seen = new Set<string>(); const rows = [];
      for (const g of v.guests) {
        const ph = normPhone(g.phone);
        if (ph && seen.has(ph)) continue;
        if (ph) seen.add(ph);
        rows.push({ event_id: id, family_name: g.family_name, contact_name: g.family_name, phone: ph, adults: g.adults, children: g.children,
          allocated_seats: g.allocated_seats ?? null, group_name: g.group_name || null, source: 'admin' });
      }
      for (let i = 0; i < rows.length; i += 500) { const r = await db.from('guests').insert(rows.slice(i, i + 500)); if (r.error) return undo('ייבוא המוזמנים נכשל. האירוע לא נוצר, ואפשר לנסות שוב.'); }
    }
  } catch { return undo('משהו השתבש בדרך. האירוע לא נוצר.'); }
  await db.from('audit_logs').insert({ event_id: id, actor: user.id, action: v.from ? 'created_from' : 'created', entity: 'event', entity_id: id, diff: { from: v.from ?? null, copy } }).then(() => {}, () => {});
  return NextResponse.json({ ok: true, id, slug: ins.data.slug });
}

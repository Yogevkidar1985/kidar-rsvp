import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import EventsBoard, { type BoardEvent, type GuestLite } from '@/components/admin/EventsBoard';

export const dynamic = 'force-dynamic';

/** "My events": every event this account belongs to, with numbers counted from its own guests. The database's rules decide what is listed. */
export default async function AdminHome() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/admin/login');
  const [{ data: events }, { data: mem }] = await Promise.all([
    db.from('events').select('id,name,slug,event_date,reception_time,venue_name,address,hero_url,design,published,created_at,updated_at').order('event_date', { ascending: true, nullsFirst: false }),
    db.from('event_members').select('event_id,role').eq('user_id', user.id),
  ]);
  // the guests of all listed events, a page at a time (the database hands out at most a thousand rows per request)
  const guests: GuestLite[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data } = await db.from('guests').select('event_id,status,adults,children,babies,allocated_seats,updated_at').order('id').range(from, from + 999);
    if (!data?.length) break;
    guests.push(...(data as GuestLite[]));
    if (data.length < 1000) break;
  }
  const roles = Object.fromEntries((mem ?? []).map((m) => [m.event_id as string, m.role as string]));
  return <EventsBoard events={(events ?? []) as BoardEvent[]} guests={guests} roles={roles} email={user.email ?? ''} />;
}

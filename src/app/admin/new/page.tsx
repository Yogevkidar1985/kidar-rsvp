import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import NewEventWizard from '@/components/admin/NewEventWizard';

export const dynamic = 'force-dynamic';

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/admin/login');
  const { data } = await db.from('events').select('id,name,event_date,design').order('created_at', { ascending: false });
  const sources = (data ?? []).filter((e) => !(e.design as { deletedAt?: string } | null)?.deletedAt).map((e) => ({ id: e.id as string, name: e.name as string, type: ((e.design as { eventType?: string } | null)?.eventType ?? '') as string }));
  const from = (await searchParams).from;
  return <NewEventWizard sources={sources} from={sources.some((s) => s.id === from) ? from! : null} />;
}

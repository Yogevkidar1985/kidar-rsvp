-- KIDAR RSVP · many events
-- Safe to run more than once. Adds no column and moves no row: every table already belongs to one event,
-- and the existing event keeps every guest, answer, table, template, campaign and link exactly as it is.
--
-- 1. An archived event, or one in the bin, is read-only in the database itself, not only on the screens.
--    Its guests, tables, pictures, templates and campaigns cannot be added, changed or removed until it is restored.
--    Deleting the whole event for good still works: then the event row is already gone when its rows follow it.
create or replace function public.event_is_frozen(eid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.events e where e.id = eid
                 and (coalesce(e.design ->> 'archivedAt', '') <> '' or coalesce(e.design ->> 'deletedAt', '') <> ''))
$$;
revoke all on function public.event_is_frozen(uuid) from public, anon;
grant execute on function public.event_is_frozen(uuid) to authenticated, service_role;

create or replace function public.refuse_frozen_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.event_is_frozen(coalesce(new.event_id, old.event_id)) then
    raise exception 'EVENT_ARCHIVED' using hint = 'The event is archived or in the bin. Restore it to make changes.';
  end if;
  return coalesce(new, old);
end $$;
revoke all on function public.refuse_frozen_event() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['guests', 'tables', 'media_assets', 'message_templates', 'campaigns'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_frozen', t);
      execute format('create trigger %I before insert or update or delete on public.%I for each row execute function public.refuse_frozen_event()', t || '_frozen', t);
    end if;
  end loop;
end $$;

-- 2. The board lists events by date and by owner quickly, however many there are.
create index if not exists events_created_by on public.events (created_by);
create index if not exists events_event_date on public.events (event_date);

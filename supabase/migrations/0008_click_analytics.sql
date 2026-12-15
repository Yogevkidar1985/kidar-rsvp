-- 0008 · Click analytics: the device and the app a link was opened in, and the moment an answer was sent.
-- Adds columns and a function; changes and deletes nothing. Safe to run more than once. Run after 0003.

alter table public.invitation_events add column if not exists device text;  -- iphone | android | tablet | desktop
alter table public.invitation_events add column if not exists app text;     -- facebook | instagram | browser …
alter table public.invitation_events add column if not exists staff boolean not null default false; -- the hosts' own opens, left out of the counts
alter table public.invitation_events drop constraint if exists invitation_events_kind_check;
alter table public.invitation_events add constraint invitation_events_kind_check check (kind in ('visit', 'rsvp_start', 'rsvp_done'));
create index if not exists invitation_events_time on public.invitation_events (event_id, created_at);

create or replace function public.track_invitation2(p_slug text, p_token text, p_kind text, p_visitor text, p_device text, p_app text) returns void
language plpgsql security definer set search_path = '' as $$
declare e_id uuid; g_id uuid;
begin
  if p_kind not in ('visit', 'rsvp_start', 'rsvp_done') then return; end if;
  select id into e_id from public.events where slug = p_slug and published;
  if e_id is null then return; end if;
  if p_token is not null and p_token <> '' then
    select id into g_id from public.guests where event_id = e_id and (invite_token = p_token or link_code = p_token);
  end if;
  insert into public.invitation_events (event_id, guest_id, kind, visitor, device, app)
  values (e_id, g_id, p_kind, left(coalesce(p_visitor, ''), 40), left(p_device, 12), left(p_app, 12));
end $$;
revoke all on function public.track_invitation2(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.track_invitation2(text, text, text, text, text, text) to service_role;

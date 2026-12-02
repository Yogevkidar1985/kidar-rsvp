-- 0007 · Gifts: who brought what. A gift may belong to a guest on the list or to anyone who sent one without coming.
-- Safe to run more than once. Run in the Supabase SQL editor after 0006.

create table if not exists public.gifts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  guest_id uuid references public.guests on delete set null,
  giver_name text not null check (char_length(giver_name) between 1 and 160),
  amount numeric(12, 2) not null default 0 check (amount >= 0 and amount <= 10000000),
  method text not null default 'cash' check (method in ('cash', 'check', 'bit', 'paybox', 'transfer', 'other')),
  side text not null default 'unknown' check (side in ('mother', 'father', 'both', 'friends', 'unknown')),
  status text not null default 'received' check (status in ('received', 'pending')),
  attended boolean,
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists gifts_event on public.gifts (event_id);
create index if not exists gifts_guest on public.gifts (guest_id);

create or replace function public.gifts_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.event_id := old.event_id; end if; -- a gift never moves to another event
  return new;
end $$;
drop trigger if exists gifts_touch on public.gifts;
create trigger gifts_touch before insert or update on public.gifts for each row execute function public.gifts_touch();

-- an archived event, or one in the bin, is kept for reading only (0006)
drop trigger if exists gifts_frozen on public.gifts;
create trigger gifts_frozen before insert or update or delete on public.gifts for each row execute function public.refuse_frozen_event();

alter table public.gifts enable row level security;
drop policy if exists gifts_sel on public.gifts;
drop policy if exists gifts_ins on public.gifts;
drop policy if exists gifts_upd on public.gifts;
drop policy if exists gifts_del on public.gifts;
create policy gifts_sel on public.gifts for select to authenticated using (public.is_member(event_id));
create policy gifts_ins on public.gifts for insert to authenticated with check (public.is_member(event_id, 'editor'));
create policy gifts_upd on public.gifts for update to authenticated using (public.is_member(event_id, 'editor')) with check (public.is_member(event_id, 'editor'));
create policy gifts_del on public.gifts for delete to authenticated using (public.is_member(event_id, 'editor'));
grant select, insert, update, delete on public.gifts to authenticated;

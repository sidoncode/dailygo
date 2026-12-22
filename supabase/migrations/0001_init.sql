-- Dailygo schema. All timestamps are timestamptz (stored as UTC).
-- Run in the Supabase SQL editor, or with `supabase db push`.

create extension if not exists "pgcrypto";

-- ---------- helpers ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'UTC',
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- notes ----------
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null default '',
  body text not null default '',
  color text not null default 'sun',
  pinned boolean not null default false,
  note_date date not null default current_date,
  tags text[] not null default '{}',
  checklist jsonb not null default '[]'::jsonb,   -- [{id, text, done}]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notes_user_idx on public.notes (user_id, pinned desc, updated_at desc);
create index notes_date_idx on public.notes (user_id, note_date);
create index notes_tags_idx on public.notes using gin (tags);
create trigger notes_updated before update on public.notes
  for each row execute function public.set_updated_at();

-- ---------- calendar items (events, tasks, plans) ----------
create table public.calendar_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  note_id uuid references public.notes(id) on delete set null,
  kind text not null default 'event' check (kind in ('event','task','plan')),
  title text not null default '',
  description text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  rrule text,                                  -- e.g. FREQ=WEEKLY;INTERVAL=1
  is_private boolean not null default false,   -- private items can't be shared
  done boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index items_user_start_idx on public.calendar_items (user_id, starts_at);
create trigger items_updated before update on public.calendar_items
  for each row execute function public.set_updated_at();

-- ---------- attachments (audio / photos; files live in private storage) ----------
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  note_id uuid not null references public.notes(id) on delete cascade,
  kind text not null check (kind in ('audio','photo')),
  storage_path text not null,
  mime text not null,
  created_at timestamptz not null default now()
);
create index attachments_note_idx on public.attachments (note_id);

-- ---------- reminders ----------
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  item_id uuid not null unique references public.calendar_items(id) on delete cascade,
  remind_at timestamptz not null,              -- anchor for repeats
  repeat text not null default 'none' check (repeat in ('none','daily','weekly','monthly')),
  next_fire_at timestamptz,                    -- null once finished
  notified_at timestamptz,                     -- last time a notification was created
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index reminders_due_idx on public.reminders (next_fire_at) where next_fire_at is not null;

-- ---------- notifications ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reminder_id uuid references public.reminders(id) on delete set null,
  item_id uuid references public.calendar_items(id) on delete set null,
  title text not null,
  body text not null default '',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------- web push ----------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- ---------- share links ----------
-- Only a SHA-256 hash of the token is stored. The raw token is shown once at creation.
create table public.shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  scope text not null check (scope in ('item','day')),
  item_id uuid references public.calendar_items(id) on delete cascade,
  day date,
  tz text not null default 'UTC',
  token_hash text not null unique,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check ((scope = 'item' and item_id is not null) or (scope = 'day' and day is not null))
);
create index shares_user_idx on public.shares (user_id, created_at desc);

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.notes enable row level security;
alter table public.calendar_items enable row level security;
alter table public.attachments enable row level security;
alter table public.reminders enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.shares enable row level security;

create policy "own profile" on public.profiles for all
  using (id = auth.uid()) with check (id = auth.uid());

create policy "own notes" on public.notes for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own items" on public.calendar_items for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own attachments" on public.attachments for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own reminders" on public.reminders for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- notifications are created by the server; users can read and mark read / delete
create policy "read own notifications" on public.notifications for select
  using (user_id = auth.uid());
create policy "update own notifications" on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own notifications" on public.notifications for delete
  using (user_id = auth.uid());

create policy "own push subs" on public.push_subscriptions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- shares: users can list and revoke; creation goes through create_share() (token hashing)
create policy "read own shares" on public.shares for select
  using (user_id = auth.uid());
create policy "update own shares" on public.shares for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own shares" on public.shares for delete
  using (user_id = auth.uid());

-- ---------- storage: one private bucket, files under <user_id>/... ----------
insert into storage.buckets (id, name, public)
values ('attachments', 'attachments', false)
on conflict (id) do update set public = false;

create policy "own files read" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files update" on storage.objects for update to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);

-- =====================================================================
-- Server-side logic lives in Postgres so the Vercel app needs no backend for it.
-- =====================================================================

-- ---------- share links: create (owner) ----------
create or replace function public.create_share(
  p_scope text, p_item uuid, p_day date, p_tz text, p_expires timestamptz
) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_token text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_scope not in ('item','day') then raise exception 'bad scope'; end if;
  if p_scope = 'item' then
    if not exists (select 1 from calendar_items
                   where id = p_item and user_id = auth.uid() and not is_private and deleted_at is null) then
      raise exception 'item not found or private';
    end if;
  elsif p_day is null then
    raise exception 'day required';
  end if;
  -- 32 random bytes -> 43 url-safe chars
  v_token := translate(encode(gen_random_bytes(32), 'base64'), '+/=', '-_');
  insert into shares (user_id, scope, item_id, day, tz, token_hash, expires_at)
  values (auth.uid(), p_scope, case when p_scope = 'item' then p_item end,
          case when p_scope = 'day' then p_day end, coalesce(p_tz, 'UTC'),
          encode(digest(v_token, 'sha256'), 'hex'), p_expires);
  return v_token;
end $$;

-- ---------- share links: public read (anyone with the token) ----------
-- Returns only title/description/time of non-private items. Never user ids or other data.
create or replace function public.get_shared(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  s shares;
  v_items jsonb;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then return null; end if;
  select * into s from shares
   where token_hash = encode(digest(p_token, 'sha256'), 'hex')
     and revoked_at is null and (expires_at is null or expires_at > now());
  if not found then return null; end if;

  if s.scope = 'item' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'kind', kind, 'title', title, 'description', description,
             'starts_at', starts_at, 'ends_at', ends_at, 'all_day', all_day, 'rrule', rrule)), '[]')
      into v_items
      from calendar_items
     where id = s.item_id and user_id = s.user_id and not is_private and deleted_at is null;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
             'kind', kind, 'title', title, 'description', description,
             'starts_at', starts_at, 'ends_at', ends_at, 'all_day', all_day, 'rrule', rrule)
             order by starts_at), '[]')
      into v_items
      from calendar_items
     where user_id = s.user_id and not is_private and deleted_at is null
       and rrule is null
       and starts_at >= (s.day::timestamp at time zone s.tz)
       and starts_at <  ((s.day + 1)::timestamp at time zone s.tz);
  end if;

  return jsonb_build_object('scope', s.scope, 'day', s.day, 'tz', s.tz, 'items', v_items);
end $$;

revoke all on function public.create_share(text, uuid, date, text, timestamptz) from public;
grant execute on function public.create_share(text, uuid, date, text, timestamptz) to authenticated;
revoke all on function public.get_shared(text) from public;
grant execute on function public.get_shared(text) to anon, authenticated;

-- ---------- reminders: fire due ones into notifications ----------
create or replace function public._fire_reminders(p_user uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_tz text;
  v_local timestamp;
  v_n int;
  v_step interval;
  v_next timestamptz;
  v_count int := 0;
begin
  for r in
    select rm.*, ci.title as item_title
      from reminders rm join calendar_items ci on ci.id = rm.item_id
     where rm.next_fire_at is not null and rm.next_fire_at <= now()
       and (rm.notified_at is null or rm.notified_at < rm.next_fire_at)
       and ci.deleted_at is null
       and (p_user is null or rm.user_id = p_user)
     for update of rm skip locked
  loop
    insert into notifications (user_id, reminder_id, item_id, title, body)
    values (r.user_id, r.id, r.item_id, r.item_title, 'Reminder');

    v_next := r.next_fire_at;   -- non-repeating: stays due until done/snoozed
    if r.repeat <> 'none' then
      select coalesce(timezone, 'UTC') into v_tz from profiles where id = r.user_id;
      v_tz := coalesce(v_tz, 'UTC');
      v_local := r.remind_at at time zone v_tz;
      v_step := case r.repeat when 'daily' then interval '1 day'
                              when 'weekly' then interval '7 days' else interval '1 month' end;
      v_n := greatest(0, floor(extract(epoch from (now() - r.remind_at)) /
               (case r.repeat when 'daily' then 86400 when 'weekly' then 604800 else 2678400 end)))::int;
      loop
        v_next := (v_local + v_step * v_n) at time zone v_tz;
        exit when v_next > now();
        v_n := v_n + 1;
      end loop;
    end if;

    update reminders set notified_at = now(), next_fire_at = v_next where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- for the signed-in user (called by the app on load and every 30 s)
create or replace function public.process_my_reminders() returns integer
language sql security definer set search_path = public as $$
  select case when auth.uid() is null then 0 else public._fire_reminders(auth.uid()) end;
$$;

-- for all users (called by pg_cron, see 0002_cron.sql)
create or replace function public.process_all_reminders() returns integer
language sql security definer set search_path = public as $$
  select public._fire_reminders(null);
$$;

revoke all on function public._fire_reminders(uuid) from public, anon, authenticated;
revoke all on function public.process_all_reminders() from public, anon, authenticated;
revoke all on function public.process_my_reminders() from public;
grant execute on function public.process_my_reminders() to authenticated;

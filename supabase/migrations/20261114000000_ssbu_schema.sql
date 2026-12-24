-- Description:  Full database schema for Secret Santa Bot Ultimate: tables, row-level security,
--               private helpers and the service-only functions the server calls.
-- Author:       Alex
-- Dependencies: Supabase Auth (auth.users, auth.identities, auth.uid())
-- Usage:        npx supabase db push

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

-- private schema for draw candidates, audit records, rate limits and helper functions
create schema ssbu_private;
revoke all on schema ssbu_private from public, anon, authenticated;
grant usage on schema ssbu_private to authenticated, service_role;

create table public.ssbu_profiles (
  id uuid primary key references auth.users(id),
  discord_id text not null unique check (discord_id ~ '^[1-9][0-9]{16,19}$'),
  display_name text not null check (length(display_name) between 1 and 100),
  created_at timestamptz not null default now(),
  -- only the path on Discord's image server is stored, so a saved value can't point anywhere else
  avatar text check (avatar ~ '^avatars/[0-9]{17,20}/(a_)?[0-9a-f]+$')
);

-- one row at most: the site owner
create table public.ssbu_instance_roles (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references public.ssbu_profiles(id),
  role text not null default 'owner' check (role = 'owner'),
  created_at timestamptz not null default now()
);

-- one group per Discord server
create table public.ssbu_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  guild_id text not null unique check (guild_id ~ '^[1-9][0-9]{16,19}$'),
  created_by uuid not null references public.ssbu_profiles(id),
  revision integer not null default 0,
  created_at timestamptz not null default now(),
  -- only the path on Discord's image server is stored, like avatars
  icon text check (icon ~ '^icons/[0-9]{17,20}/(a_)?[0-9a-f]+$'),
  -- when names and pictures were last read from Discord
  refreshed_at timestamptz
);
create index ssbu_groups_creator_idx on public.ssbu_groups(created_by);

-- past_only people only appear in imported history: no access, no new draws, no DMs
create table public.ssbu_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.ssbu_groups(id),
  discord_id text check (discord_id ~ '^[1-9][0-9]{16,19}$'),
  display_name text not null check (length(display_name) between 1 and 100),
  role text not null default 'member' check (role in ('admin', 'member')),
  active boolean not null default true,
  past_only boolean not null default false,
  created_at timestamptz not null default now(),
  avatar text
    check (avatar ~ '^(avatars/[0-9]{17,20}|guilds/[0-9]{17,20}/users/[0-9]{17,20}/avatars)/(a_)?[0-9a-f]+$'),
  unique (group_id, discord_id),
  unique (id, group_id),
  check (discord_id is not null or past_only),
  check (not (past_only and active))
);
create index ssbu_members_discord_idx on public.ssbu_group_members(discord_id, group_id) where active;

-- sequence orders exchanges within a group, so past years can be placed between others
create table public.ssbu_exchanges (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.ssbu_groups(id),
  name text not null check (length(name) between 1 and 100),
  budget numeric(12, 2) check (budget between 0 and 99999999),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'draft' check (status in ('draft', 'finalized', 'completed')),
  historical boolean not null default false,
  history_complete boolean not null default false,
  mode text not null default 'strict' check (mode in ('strict', 'recent', 'minimize')),
  recent_count integer not null default 1 check (recent_count between 1 and 100),
  revision integer not null default 0,
  sequence numeric not null,
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  -- the date and time are what a wall clock at the party shows, so they have no time zone
  opens_on date,
  opens_at time,
  place text check (length(place) between 1 and 100),
  unique (id, group_id),
  constraint ssbu_exchanges_time_needs_date check (opens_at is null or opens_on is not null)
);
create index ssbu_exchanges_sequence_idx on public.ssbu_exchanges(group_id, sequence);

create table public.ssbu_exchange_participants (
  exchange_id uuid not null,
  group_id uuid not null,
  member_id uuid not null,
  primary key (exchange_id, member_id),
  unique (exchange_id, member_id, group_id),
  foreign key (exchange_id, group_id) references public.ssbu_exchanges(id, group_id),
  foreign key (member_id, group_id) references public.ssbu_group_members(id, group_id)
);
create index ssbu_participants_member_idx on public.ssbu_exchange_participants(member_id, group_id);

-- locked-in matches of live exchanges
create table public.ssbu_assignments (
  exchange_id uuid not null,
  group_id uuid not null,
  giver uuid not null,
  recipient uuid not null,
  primary key (exchange_id, giver),
  unique (exchange_id, recipient),
  check (giver <> recipient),
  foreign key (exchange_id, giver, group_id)
    references public.ssbu_exchange_participants(exchange_id, member_id, group_id),
  foreign key (exchange_id, recipient, group_id)
    references public.ssbu_exchange_participants(exchange_id, member_id, group_id)
);
create index ssbu_assignments_group_idx on public.ssbu_assignments(group_id);

-- known matches of imported past years
create table public.ssbu_historical_assignments (
  exchange_id uuid not null,
  group_id uuid not null,
  giver uuid not null,
  recipient uuid not null,
  primary key (exchange_id, giver),
  unique (exchange_id, recipient),
  check (giver <> recipient),
  foreign key (exchange_id, group_id) references public.ssbu_exchanges(id, group_id),
  foreign key (giver, group_id) references public.ssbu_group_members(id, group_id),
  foreign key (recipient, group_id) references public.ssbu_group_members(id, group_id)
);
create index ssbu_history_group_idx on public.ssbu_historical_assignments(group_id);
create index ssbu_history_giver_idx on public.ssbu_historical_assignments(giver, group_id);
create index ssbu_history_recipient_idx on public.ssbu_historical_assignments(recipient, group_id);

-- wishlists belong to a person's place in a server, so each server has its own
create table public.ssbu_wishlist_items (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.ssbu_group_members(id) on delete cascade,
  title text not null check (length(title) between 1 and 120),
  description text not null default '' check (length(description) <= 2000),
  url text check (length(url) <= 2048 and url ~ '^https?://'),
  price numeric(12, 2) check (price between 0 and 99999999),
  position integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ssbu_wishlist_position_idx on public.ssbu_wishlist_items(member_id, position);

-- the recipient comes from the assignment, so a question can never reach anyone else
create table public.ssbu_questions (
  id uuid primary key default gen_random_uuid(),
  exchange_id uuid not null,
  giver uuid not null,
  question text not null check (length(question) between 1 and 200),
  answer text check (length(answer) between 1 and 500),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  check ((answer is null) = (answered_at is null)),
  foreign key (exchange_id, giver)
    references public.ssbu_assignments(exchange_id, giver) on delete cascade
);
create index ssbu_questions_giver_idx on public.ssbu_questions(exchange_id, giver, created_at);

-- validation summary of the current draft draw, never the matches themselves
create table public.ssbu_draw_reports (
  exchange_id uuid primary key references public.ssbu_exchanges(id),
  report jsonb not null,
  optimal boolean not null,
  created_at timestamptz not null default now()
);

create table ssbu_private.candidates (
  exchange_id uuid primary key references public.ssbu_exchanges(id),
  pairs jsonb not null,
  revision integer not null,
  group_revision integer not null,
  created_at timestamptz not null default now()
);

-- rows with the same set_id are people who never draw each other. only the server reads it, since
-- members have no reason to see who an admin keeps apart
create table ssbu_private.kept_apart (
  set_id uuid not null,
  group_id uuid not null,
  member_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (set_id, member_id),
  foreign key (member_id, group_id) references public.ssbu_group_members(id, group_id) on delete cascade
);
create index kept_apart_group_idx on ssbu_private.kept_apart(group_id);
create index kept_apart_member_idx on ssbu_private.kept_apart(member_id, group_id);

create table ssbu_private.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  attempts integer not null
);

-- the version of a past year from before each correction
create table ssbu_private.history_audit (
  id uuid primary key default gen_random_uuid(),
  exchange_id uuid not null references public.ssbu_exchanges(id),
  changed_by uuid not null references auth.users(id),
  previous_exchange jsonb not null,
  previous_pairs jsonb not null,
  previous_roster jsonb not null,
  created_at timestamptz not null default now()
);
create index ssbu_history_audit_exchange_idx on ssbu_private.history_audit(exchange_id, created_at);
create index ssbu_history_audit_actor_idx on ssbu_private.history_audit(changed_by);

-- one DM per giver per exchange, claimed with a lease while it is being sent
create table public.ssbu_notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  exchange_id uuid not null,
  giver uuid not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0,
  lease_id uuid,
  lease_until timestamptz,
  next_attempt_at timestamptz not null default now(),
  message_id text,
  error_code text,
  channel_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  -- the DM for a new match says that it replaces the old one
  changed boolean not null default false,
  unique (exchange_id, giver),
  foreign key (exchange_id, giver) references public.ssbu_assignments(exchange_id, giver)
);
create index ssbu_delivery_queue_idx on public.ssbu_notification_deliveries(next_attempt_at)
  where status in ('pending', 'sending');

-- the wishlist changes each giver still has to hear about, and the DM that tells them. changes made
-- within ten minutes go in the same DM
create table public.ssbu_wishlist_news (
  exchange_id uuid not null,
  giver uuid not null,
  -- the wishlist from before the first change
  before jsonb not null,
  version integer not null default 1,
  sent_version integer not null default 0,
  started_at timestamptz not null default now(),
  channel_id text,
  message_id text,
  lease_id uuid,
  lease_until timestamptz,
  primary key (exchange_id, giver),
  foreign key (exchange_id, giver)
    references public.ssbu_assignments(exchange_id, giver) on delete cascade
);

-- ---------------------------------------------------------------------------------------------
-- Identity and permission checks
-- ---------------------------------------------------------------------------------------------

-- the Discord ID comes from auth.identities, never from user-editable metadata
create function ssbu_private.discord_id(uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select provider_id from auth.identities where user_id = uid and provider = 'discord' limit 1
$$;

create function ssbu_private.is_owner(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ssbu_instance_roles where user_id = uid)
    and ssbu_private.discord_id(uid) is not null
$$;

create function ssbu_private.is_member(gid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select ssbu_private.is_owner(uid) or exists (
    select 1 from public.ssbu_group_members
    where group_id = gid and discord_id = ssbu_private.discord_id(uid) and active)
$$;

create function ssbu_private.is_admin(gid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select ssbu_private.is_owner(uid) or exists (
    select 1 from public.ssbu_group_members
    where group_id = gid and discord_id = ssbu_private.discord_id(uid) and active and role = 'admin')
$$;

-- people can read their own wishlists, and the wishlist of whoever they are giving to until the
-- exchange is done
create function ssbu_private.can_read_wishlist(mid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
      select 1 from public.ssbu_group_members m
      where m.id = mid and m.discord_id = ssbu_private.discord_id(uid) and m.active)
    or exists (
      select 1 from public.ssbu_assignments a
      join public.ssbu_exchanges e on e.id = a.exchange_id
      join public.ssbu_group_members g on g.id = a.giver
      where a.recipient = mid and g.discord_id = ssbu_private.discord_id(uid) and g.active
        and e.status = 'finalized')
$$;

create function ssbu_private.require_actor(actor uuid) returns text
language plpgsql stable set search_path = '' as $$
declare did text;
begin
  did := ssbu_private.discord_id(actor);
  if did is null then raise exception 'Discord authentication required' using errcode = '42501'; end if;
  return did;
end $$;

create function ssbu_private.require_owner(actor uuid) returns text
language plpgsql stable set search_path = '' as $$
declare did text;
begin
  did := ssbu_private.require_actor(actor);
  if not ssbu_private.is_owner(actor) then
    raise exception 'Instance owner access required' using errcode = '42501';
  end if;
  return did;
end $$;

create function ssbu_private.require_member(gid uuid, actor uuid) returns text
language plpgsql stable set search_path = '' as $$
declare did text;
begin
  did := ssbu_private.require_actor(actor);
  if gid is null or not ssbu_private.is_member(gid, actor) then
    raise exception 'Group access denied' using errcode = '42501';
  end if;
  return did;
end $$;

create function ssbu_private.require_admin(gid uuid, actor uuid) returns text
language plpgsql stable set search_path = '' as $$
declare did text;
begin
  did := ssbu_private.require_actor(actor);
  if gid is null or not ssbu_private.is_admin(gid, actor) then
    raise exception 'Group administrator access required' using errcode = '42501';
  end if;
  return did;
end $$;

-- the group always comes from the stored exchange, never from a second client value
create function ssbu_private.exchange_group(eid uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare gid uuid;
begin
  select group_id into gid from public.ssbu_exchanges where id = eid;
  if gid is null then raise exception 'Exchange unavailable' using errcode = '42501'; end if;
  return gid;
end $$;

-- finds the actor's place in a server. the owner needs one too, since a wishlist is only for people
-- who can be drawn
create function ssbu_private.require_wishlist_owner(gid uuid, actor uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare did text; mid uuid;
begin
  did := ssbu_private.require_member(gid, actor);
  select id into mid from public.ssbu_group_members where group_id = gid and discord_id = did and active;
  if mid is null then raise exception 'You''re not in this server''s people list' using errcode = '42501'; end if;
  return mid;
end $$;

-- finds the match where the actor is the giver, once matches are locked in
create function ssbu_private.own_match(eid uuid, actor uuid) returns public.ssbu_assignments
language plpgsql stable set search_path = '' as $$
declare did text; a public.ssbu_assignments;
begin
  did := ssbu_private.require_member(ssbu_private.exchange_group(eid), actor);
  select s.* into a from public.ssbu_assignments s
    join public.ssbu_group_members m on m.id = s.giver
    join public.ssbu_exchanges e on e.id = s.exchange_id
    where s.exchange_id = eid and m.discord_id = did and m.active and e.status in ('finalized', 'completed');
  if a.giver is null then
    raise exception 'You don''t have a match in this exchange' using errcode = '42501';
  end if;
  return a;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------------------------

-- falls back to the avatar from the person's own sign-in until the member list has been synced
create function ssbu_private.member_avatar(m public.ssbu_group_members) returns text
language sql stable set search_path = '' as $$
  select coalesce(m.avatar, (select p.avatar from public.ssbu_profiles p where p.discord_id = m.discord_id))
$$;

-- returns just enough of a person to show their picture and name, or null when `mid` is null
create function ssbu_private.face(mid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('display_name', m.display_name, 'avatar', ssbu_private.member_avatar(m))
  from public.ssbu_group_members m where m.id = mid
$$;

create function ssbu_private.wishlist_items(mid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(w) - 'member_id' order by w.position, w.created_at, w.id), '[]'::jsonb)
  from public.ssbu_wishlist_items w where w.member_id = mid
$$;

-- returns every match of a done exchange. `years` has only the matches `mid` was part of, from
-- exchanges before this one in the same server
create function ssbu_private.recap(e public.ssbu_exchanges, mid uuid) returns jsonb
language sql stable set search_path = '' as $$
  with matches as (
    select exchange_id, giver, recipient from public.ssbu_assignments where group_id = e.group_id
    union all
    select exchange_id, giver, recipient from public.ssbu_historical_assignments where group_id = e.group_id)
  select jsonb_build_object(
    'matches', coalesce((select jsonb_agg(jsonb_build_object('giver', m.giver, 'recipient', m.recipient))
                         from matches m where m.exchange_id = e.id), '[]'::jsonb),
    'years', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'opens_on', x.opens_on,
          'gave_to', ssbu_private.face(gave.recipient), 'santa', ssbu_private.face(got.giver))
          order by x.sequence desc)
      from public.ssbu_exchanges x
      left join matches gave on gave.exchange_id = x.id and gave.giver = mid
      left join matches got on got.exchange_id = x.id and got.recipient = mid
      where x.group_id = e.group_id and x.status = 'completed' and x.sequence < e.sequence
        and (gave.giver is not null or got.giver is not null)), '[]'::jsonb))
$$;

-- ordering key for a past year placed right after `after_id`, or first when it is null
create function ssbu_private.sequence_after(gid uuid, after_id uuid) returns numeric
language plpgsql stable set search_path = '' as $$
declare a numeric; nxt numeric;
begin
  if after_id is null then
    select min(sequence) into nxt from public.ssbu_exchanges where group_id = gid;
    return coalesce(nxt - 1, 1);
  end if;
  select sequence into a from public.ssbu_exchanges where id = after_id and group_id = gid;
  if a is null then raise exception 'Choose an exchange from this server'; end if;
  select min(sequence) into nxt from public.ssbu_exchanges where group_id = gid and sequence > a;
  return case when nxt is null then a + 1 else (a + nxt) / 2 end;
end $$;

-- counts how a set of matches compares to the exchange's participants, without revealing them
create function ssbu_private.validate_pairs(eid uuid, pairs jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare n int; ac int; dc int; rc int; bad int; self_count int; reached int; repeats int; start_id uuid;
begin
  select count(*), min(member_id::text)::uuid into n, start_id
    from public.ssbu_exchange_participants where exchange_id = eid;
  select count(*), count(distinct x.giver), count(distinct x.recipient),
      count(*) filter (where x.giver = x.recipient),
      count(*) filter (where not exists (select 1 from public.ssbu_exchange_participants p
          where p.exchange_id = eid and p.member_id = x.giver::uuid)
        or not exists (select 1 from public.ssbu_exchange_participants p
          where p.exchange_id = eid and p.member_id = x.recipient::uuid))
    into ac, dc, rc, self_count, bad
    from jsonb_to_recordset(pairs) x(giver text, recipient text);
  -- follow the matches from one person and count how many people the loop reaches
  with recursive chain(id) as (
    select start_id
    union
    select x.recipient::uuid from chain c
    join jsonb_to_recordset(pairs) x(giver text, recipient text) on x.giver::uuid = c.id
  ) select count(*) into reached from chain;
  select count(*) into repeats from jsonb_to_recordset(pairs) x(giver text, recipient text)
  where exists (select 1 from public.ssbu_exchanges e
      join public.ssbu_historical_assignments h on h.group_id = e.group_id
      where e.id = eid and h.exchange_id <> eid and h.giver = x.giver::uuid and h.recipient = x.recipient::uuid)
    or exists (select 1 from public.ssbu_exchanges e
      join public.ssbu_assignments h on h.group_id = e.group_id
      where e.id = eid and h.exchange_id <> eid and h.giver = x.giver::uuid and h.recipient = x.recipient::uuid);
  return jsonb_build_object(
    'participantCount', n,
    'assignmentCount', ac,
    'cycles', case when reached = n and ac = n and dc = n and rc = n then 1 else 0 end,
    'historicalRepeats', repeats,
    'selfAssignments', self_count,
    'missingAssignments', greatest(n - least(dc, rc), 0),
    'duplicateGivers', ac - dc,
    'duplicateRecipients', ac - rc,
    'unknownParticipants', bad,
    'valid', n >= 2 and ac = n and dc = n and rc = n and bad = 0 and self_count = 0 and reached = n);
end $$;

-- counts matches that break the exchange's repeat rule (never repeat, or avoid the last N)
create function ssbu_private.hard_repeats(eid uuid, pairs jsonb) returns integer
language sql stable set search_path = '' as $$
  with target as (select * from public.ssbu_exchanges where id = eid),
  history as (
    select h.exchange_id, h.group_id, h.giver, h.recipient from public.ssbu_historical_assignments h
    union all
    select a.exchange_id, a.group_id, a.giver, a.recipient from public.ssbu_assignments a
  ), previous as (
    select x.id, dense_rank() over (order by x.sequence desc, x.id desc) as recency
    from public.ssbu_exchanges x, target t
    where x.group_id = t.group_id and x.id <> eid and exists (select 1 from history h where h.exchange_id = x.id)
  )
  select count(*)::integer from jsonb_to_recordset(pairs) p(giver text, recipient text), target t
  where t.mode <> 'minimize' and exists (
    select 1 from history h join previous x on x.id = h.exchange_id
    where h.group_id = t.group_id and h.giver = p.giver::uuid and h.recipient = p.recipient::uuid
      and (t.mode = 'strict' or x.recency <= t.recent_count))
$$;

-- returns a server's sets of people kept apart, oldest first
create function ssbu_private.apart_sets(gid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.set_id, 'members', x.members) order by x.created_at, x.set_id), '[]'::jsonb)
  from (select set_id, min(created_at) as created_at, jsonb_agg(member_id order by member_id) as members
        from ssbu_private.kept_apart where group_id = gid group by set_id) x
$$;

-- checks if any match is between two people who are kept apart
create function ssbu_private.matches_apart(gid uuid, pairs jsonb) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from jsonb_to_recordset(pairs) p(giver uuid, recipient uuid)
    join ssbu_private.kept_apart a on a.group_id = gid and a.member_id = p.giver
    join ssbu_private.kept_apart b on b.set_id = a.set_id and b.member_id = p.recipient)
$$;

-- throws away a server's draws that aren't locked in, so names have to be drawn again
create function ssbu_private.reset_drafts(gid uuid) returns void
language plpgsql set search_path = '' as $$
declare drafts uuid[] := array(select id from public.ssbu_exchanges
  where group_id = gid and status = 'draft' and not historical);
begin
  delete from ssbu_private.candidates where exchange_id = any(drafts);
  delete from public.ssbu_draw_reports where exchange_id = any(drafts);
  -- a draw that's being made right now can't be saved either
  update public.ssbu_groups set revision = revision + 1 where id = gid;
end $$;

-- writes a past year's people and known matches, then records whether it is one full circle
create function ssbu_private.write_history(eid uuid, gid uuid, members jsonb, pairs jsonb) returns boolean
language plpgsql set search_path = '' as $$
declare n int; rep jsonb; stored jsonb;
begin
  if jsonb_typeof(members) <> 'array' or jsonb_typeof(pairs) <> 'array' then raise exception 'Invalid past year'; end if;
  n := jsonb_array_length(members);
  if n < 2 then raise exception 'A past year needs at least two people'; end if;
  if (select count(distinct value) from jsonb_array_elements_text(members)) <> n then
    raise exception 'Each person can only be listed once';
  end if;
  if jsonb_array_length(pairs) < 1 then raise exception 'Add at least one known match'; end if;

  insert into public.ssbu_exchange_participants(exchange_id, group_id, member_id)
    select eid, gid, m.id
    from jsonb_array_elements_text(members) ids(id)
    join public.ssbu_group_members m on m.id = ids.id::uuid and m.group_id = gid;
  if (select count(*) from public.ssbu_exchange_participants where exchange_id = eid) <> n then
    raise exception 'Everyone in a past year must be one of this server''s people';
  end if;

  -- check every match before saving any of them
  if exists (select 1 from jsonb_to_recordset(pairs) x(giver uuid, recipient uuid) where x.giver = x.recipient) then
    raise exception 'Nobody can give to themselves';
  end if;
  if exists (select 1 from jsonb_to_recordset(pairs) x(giver uuid, recipient uuid)
             where not (members ? x.giver::text) or not (members ? x.recipient::text)) then
    raise exception 'Every match must be between people in this year';
  end if;
  if exists (select 1 from jsonb_to_recordset(pairs) x(giver uuid, recipient uuid) group by x.giver having count(*) > 1)
     or exists (select 1 from jsonb_to_recordset(pairs) x(giver uuid, recipient uuid) group by x.recipient having count(*) > 1) then
    raise exception 'Each person can give once and receive once';
  end if;

  insert into public.ssbu_historical_assignments(exchange_id, group_id, giver, recipient)
    select eid, gid, x.giver, x.recipient from jsonb_to_recordset(pairs) x(giver uuid, recipient uuid);
  select coalesce(jsonb_agg(jsonb_build_object('giver', giver, 'recipient', recipient)), '[]'::jsonb)
    into stored from public.ssbu_historical_assignments where exchange_id = eid;
  rep := ssbu_private.validate_pairs(eid, stored);
  update public.ssbu_exchanges set history_complete = (rep->>'valid')::boolean where id = eid;
  return (rep->>'valid')::boolean;
end $$;

-- takes removed people out of draws that aren't locked in, for one group or for all when gid is
-- null
create function ssbu_private.drop_inactive_participants(gid uuid) returns void
language plpgsql set search_path = '' as $$
declare changed uuid[];
begin
  with removed as (
    delete from public.ssbu_exchange_participants p
      using public.ssbu_exchanges e, public.ssbu_group_members m
      where e.id = p.exchange_id and m.id = p.member_id and not m.active
        and e.status = 'draft' and not e.historical and (gid is null or e.group_id = gid)
      returning p.exchange_id)
  select array_agg(distinct exchange_id) into changed from removed;
  if changed is null then return; end if;
  -- the old draw still includes the removed person, so names have to be drawn again
  update public.ssbu_exchanges set revision = revision + 1 where id = any(changed);
  delete from ssbu_private.candidates where exchange_id = any(changed);
  delete from public.ssbu_draw_reports where exchange_id = any(changed);
end $$;

-- takes a removed person out of the exchanges they're matched in. whoever had them now gives to the
-- person they had, which keeps everyone else in one circle. returns the exchanges with a new DM to
-- send
create function ssbu_private.close_gaps(mid uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare e record; santa uuid; target uuid; told boolean; pairs jsonb; notify jsonb := '[]'::jsonb;
begin
  for e in select x.id, x.group_id, x.name from public.ssbu_exchanges x
           join public.ssbu_assignments a on a.exchange_id = x.id
           where a.giver = mid and x.status = 'finalized' and not x.historical order by x.id loop
    select giver into santa from public.ssbu_assignments where exchange_id = e.id and recipient = mid;
    select recipient into target from public.ssbu_assignments where exchange_id = e.id and giver = mid;
    if santa = target then
      raise exception '% would only have one person left. Mark it done or delete it first', e.name;
    end if;
    -- lock both DMs, then refuse while one is being sent
    perform 1 from public.ssbu_notification_deliveries
      where exchange_id = e.id and giver in (mid, santa) for update;
    if exists (select 1 from public.ssbu_notification_deliveries where exchange_id = e.id
               and giver in (mid, santa) and status = 'sending' and lease_until > clock_timestamp()) then
      raise exception 'Matches are being sent right now. Try again in a minute';
    end if;
    -- null when matches weren't sent yet. a DM that never went out has no old match to replace
    select d.changed or d.status in ('sent', 'sending') or coalesce(d.error_code = 'uncertain_delivery', false)
      into told from public.ssbu_notification_deliveries d where d.exchange_id = e.id and d.giver = santa;
    delete from public.ssbu_notification_deliveries where exchange_id = e.id and giver in (mid, santa);
    delete from public.ssbu_assignments where exchange_id = e.id and giver in (mid, santa);
    delete from public.ssbu_exchange_participants where exchange_id = e.id and member_id = mid;
    insert into public.ssbu_assignments(exchange_id, group_id, giver, recipient)
      values (e.id, e.group_id, santa, target);
    if told is not null then
      insert into public.ssbu_notification_deliveries(exchange_id, giver, changed) values (e.id, santa, told);
      notify := notify || to_jsonb(e.id);
    end if;
    select jsonb_agg(jsonb_build_object('giver', giver, 'recipient', recipient)) into pairs
      from public.ssbu_assignments where exchange_id = e.id;
    update public.ssbu_draw_reports set report = ssbu_private.validate_pairs(e.id, pairs) where exchange_id = e.id;
    update public.ssbu_exchanges set revision = revision + 1 where id = e.id;
    -- drafts have to be drawn again, since the matches they avoid have changed
    update public.ssbu_groups set revision = revision + 1 where id = e.group_id;
  end loop;
  return notify;
end $$;

create function ssbu_private.reminder_key(eid uuid, mid uuid) returns text
language sql immutable set search_path = '' as $$
  select 'wishlist-reminder:' || eid || ':' || mid
$$;

-- lists the people in an exchange who can get a reminder: active, on Discord, with an empty
-- wishlist
create function ssbu_private.empty_wishlists(eid uuid) returns setof public.ssbu_group_members
language sql stable set search_path = '' as $$
  select m.* from public.ssbu_exchange_participants p
  join public.ssbu_group_members m on m.id = p.member_id
  where p.exchange_id = eid and m.active and m.discord_id is not null
    and not exists (select 1 from public.ssbu_wishlist_items w where w.member_id = m.id)
$$;

-- call this before changing a wishlist, so the list from before the change can be kept. only a
-- Santa whose match was already sent hears about it, and only until the day after gifts are opened
create function ssbu_private.note_wishlist_change(mid uuid) returns void
language sql set search_path = '' as $$
  insert into public.ssbu_wishlist_news as n (exchange_id, giver, before)
    select a.exchange_id, a.giver, ssbu_private.wishlist_items(mid)
    from public.ssbu_assignments a
    join public.ssbu_exchanges e on e.id = a.exchange_id
    join public.ssbu_notification_deliveries d on d.exchange_id = a.exchange_id and d.giver = a.giver
    where a.recipient = mid and e.status = 'finalized' and d.status = 'sent'
      and (e.opens_on is null or e.opens_on >= current_date - 1)
  on conflict (exchange_id, giver) do update set
    version = n.version + 1,
    -- a new DM starts from the list the last one described, unless that one never went out
    before = case when n.started_at < now() - interval '10 minutes' and n.sent_version = n.version
      then excluded.before else n.before end,
    message_id = case when n.started_at < now() - interval '10 minutes' then null else n.message_id end,
    started_at = case when n.started_at < now() - interval '10 minutes' then now() else n.started_at end
$$;

-- ---------------------------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------------------------

-- browsers may read some rows directly, but every write goes through the server functions below
do $$
declare t text;
begin
  foreach t in array array['ssbu_profiles', 'ssbu_instance_roles', 'ssbu_groups', 'ssbu_group_members',
    'ssbu_exchanges', 'ssbu_exchange_participants', 'ssbu_assignments', 'ssbu_historical_assignments',
    'ssbu_wishlist_items', 'ssbu_draw_reports', 'ssbu_notification_deliveries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
-- both tables can give away who has whom, so browsers can't read them, not even their own rows
alter table public.ssbu_questions enable row level security;
alter table public.ssbu_wishlist_news enable row level security;
revoke all on public.ssbu_questions, public.ssbu_wishlist_news from anon, authenticated;
grant all on public.ssbu_questions, public.ssbu_wishlist_news to service_role;

-- draws, limits, old versions of past years and who's kept apart are for the server only
alter table ssbu_private.candidates enable row level security;
alter table ssbu_private.rate_limits enable row level security;
alter table ssbu_private.history_audit enable row level security;
alter table ssbu_private.kept_apart enable row level security;
revoke all on ssbu_private.history_audit, ssbu_private.kept_apart from public, anon, authenticated;

create policy ssbu_profiles_self on public.ssbu_profiles for select to authenticated
  using (id = (select auth.uid()));
create policy ssbu_roles_self on public.ssbu_instance_roles for select to authenticated
  using (user_id = (select auth.uid()));
create policy ssbu_groups_member on public.ssbu_groups for select to authenticated
  using (ssbu_private.is_member(id, (select auth.uid())));
create policy ssbu_members_group on public.ssbu_group_members for select to authenticated
  using (ssbu_private.is_member(group_id, (select auth.uid())));
create policy ssbu_exchanges_group on public.ssbu_exchanges for select to authenticated
  using (ssbu_private.is_member(group_id, (select auth.uid())));
create policy ssbu_participants_group on public.ssbu_exchange_participants for select to authenticated
  using (ssbu_private.is_member(group_id, (select auth.uid())));
-- a person sees only the match where they are the giver, once matches are locked in
create policy ssbu_assignments_own on public.ssbu_assignments for select to authenticated using (
  ssbu_private.is_member(group_id, (select auth.uid()))
  and exists (select 1 from public.ssbu_group_members m
    where m.id = giver and m.discord_id = ssbu_private.discord_id((select auth.uid())) and m.active)
  and exists (select 1 from public.ssbu_exchanges e where e.id = exchange_id and e.status in ('finalized', 'completed'))
);
-- past-year matches and draft candidates have no select policy, even for admins
create policy ssbu_wishlists_recipient on public.ssbu_wishlist_items for select to authenticated
  using (ssbu_private.can_read_wishlist(member_id, (select auth.uid())));
create policy ssbu_reports_admin on public.ssbu_draw_reports for select to authenticated
  using (exists (select 1 from public.ssbu_exchanges e
    where e.id = exchange_id and ssbu_private.is_admin(e.group_id, (select auth.uid()))));
create policy ssbu_notifications_admin on public.ssbu_notification_deliveries for select to authenticated
  using (exists (select 1 from public.ssbu_exchanges e
    where e.id = exchange_id and ssbu_private.is_admin(e.group_id, (select auth.uid()))));

-- ---------------------------------------------------------------------------------------------
-- Operations called by the server as public.ssbu_<operation>(actor, payload)
-- every function checks the actor itself and is callable only by the service role
-- ---------------------------------------------------------------------------------------------

-- saves the cosmetic display name and avatar and returns the actor's groups and exchanges.
-- own_member_id is null for an owner who isn't in the server
create function public.ssbu_context(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare did text; name text; pic text := payload->>'avatar';
begin
  did := ssbu_private.require_actor(actor);
  name := left(coalesce(nullif(payload->>'display_name', ''), 'Discord member'), 100);
  insert into public.ssbu_profiles(id, discord_id, display_name, avatar) values (actor, did, name, pic)
    on conflict (id) do update set display_name = excluded.display_name, avatar = excluded.avatar
    where (public.ssbu_profiles.display_name, public.ssbu_profiles.avatar)
      is distinct from (excluded.display_name, excluded.avatar);
  return jsonb_build_object(
    'user', jsonb_build_object('id', actor, 'discord_id', did, 'display_name', name, 'avatar', pic),
    'owner', ssbu_private.is_owner(actor),
    'setup_available', not exists (select 1 from public.ssbu_instance_roles),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'icon', g.icon, 'guild_id', g.guild_id, 'admin', ssbu_private.is_admin(g.id, actor),
        'own_member_id', (select m.id from public.ssbu_group_members m
                          where m.group_id = g.id and m.discord_id = did and m.active),
        'member_count', (select count(*) from public.ssbu_group_members m where m.group_id = g.id and m.active),
        'wish_count', (select count(*) from public.ssbu_wishlist_items w
                       join public.ssbu_group_members m on m.id = w.member_id
                       where m.group_id = g.id and m.discord_id = did and m.active),
        'exchanges', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('joined', exists (
                                 select 1 from public.ssbu_exchange_participants p
                                 join public.ssbu_group_members m on m.id = p.member_id
                                 where p.exchange_id = x.id and m.discord_id = did and m.active))
                                 order by x.sequence desc)
                               from public.ssbu_exchanges x where x.group_id = g.id), '[]'::jsonb))
        order by g.name)
      from public.ssbu_groups g where ssbu_private.is_member(g.id, actor)), '[]'::jsonb));
end $$;

-- the server calls this only for whoever owns the Discord bot. the unique singleton row makes sure
-- only the first claim succeeds
create function public.ssbu_claim_owner(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare changed int;
begin
  perform ssbu_private.require_actor(actor);
  insert into public.ssbu_instance_roles(user_id) values (actor) on conflict do nothing;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Instance ownership has already been established'; end if;
  return '{"claimed":true}'::jsonb;
end $$;

create function public.ssbu_owner_check(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform ssbu_private.require_owner(actor);
  return '{"owner":true}'::jsonb;
end $$;

-- adds a server with the owner as its first admin, or returns the existing one if it's already here
create function public.ssbu_activate_group(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare did text; gid uuid;
begin
  did := ssbu_private.require_owner(actor);
  insert into public.ssbu_groups(name, icon, guild_id, created_by)
    values (payload->>'name', payload->>'icon', payload->>'guild_id', actor)
    on conflict (guild_id) do nothing returning id into gid;
  if gid is null then
    select id into gid from public.ssbu_groups where guild_id = payload->>'guild_id';
    return jsonb_build_object('id', gid, 'existing', true);
  end if;
  insert into public.ssbu_group_members(group_id, discord_id, display_name, avatar, role)
    values (gid, did, coalesce(nullif(payload->>'member_name', ''),
      (select display_name from public.ssbu_profiles where id = actor)), payload->>'member_avatar', 'admin');
  return jsonb_build_object('id', gid, 'existing', false);
end $$;

-- deletes a server with all its people and exchanges after its exact name is typed
create function public.ssbu_group_delete(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid; g public.ssbu_groups; e record;
begin
  perform ssbu_private.require_owner(actor);
  select * into g from public.ssbu_groups where id = gid for update;
  if g.id is null then raise exception 'Server unavailable' using errcode = '42501'; end if;
  if payload->>'confirm_name' is distinct from g.name then
    raise exception 'Type the exact server name to confirm';
  end if;
  -- this also refuses while any exchange's DMs are being sent, which undoes the whole deletion
  for e in select id, name from public.ssbu_exchanges where group_id = gid loop
    perform public.ssbu_delete_exchange(actor, e.id, e.name);
  end loop;
  delete from public.ssbu_group_members where group_id = gid;
  delete from public.ssbu_groups where id = gid;
  return jsonb_build_object('deleted', true, 'guild_id', g.guild_id);
end $$;

create function public.ssbu_wishlist(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return ssbu_private.wishlist_items(
    ssbu_private.require_wishlist_owner((payload->>'group_id')::uuid, actor));
end $$;

-- updates an item when payload has an id, otherwise adds a new item at the end of the list
create function public.ssbu_wishlist_save(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare mid uuid; changed int;
begin
  mid := ssbu_private.require_wishlist_owner((payload->>'group_id')::uuid, actor);
  perform ssbu_private.note_wishlist_change(mid);
  if payload ? 'id' then
    update public.ssbu_wishlist_items set title = payload->>'title', description = coalesce(payload->>'description', ''),
      url = nullif(payload->>'url', ''), price = (payload->>'price')::numeric, updated_at = now()
      where id = (payload->>'id')::uuid and member_id = mid;
    get diagnostics changed = row_count;
    if changed <> 1 then raise exception 'Wishlist item not found' using errcode = '42501'; end if;
  else
    -- lock the person's place in the server so two adds can't take the same position
    perform 1 from public.ssbu_group_members where id = mid for update;
    if (select count(*) from public.ssbu_wishlist_items where member_id = mid) >= 100 then
      raise exception 'Wishlist limit reached';
    end if;
    insert into public.ssbu_wishlist_items(member_id, title, description, url, price, position)
      values (mid, payload->>'title', coalesce(payload->>'description', ''), nullif(payload->>'url', ''),
        (payload->>'price')::numeric,
        coalesce((select max(position) from public.ssbu_wishlist_items where member_id = mid), 0) + 1);
  end if;
  return ssbu_private.wishlist_items(mid);
end $$;

create function public.ssbu_wishlist_delete(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare mid uuid;
begin
  mid := ssbu_private.require_wishlist_owner((payload->>'group_id')::uuid, actor);
  perform ssbu_private.note_wishlist_change(mid);
  delete from public.ssbu_wishlist_items where id = (payload->>'id')::uuid and member_id = mid;
  return ssbu_private.wishlist_items(mid);
end $$;

-- `ids` must list every one of the person's items exactly once, in the new order
create function public.ssbu_wishlist_reorder(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare mid uuid; n int;
begin
  mid := ssbu_private.require_wishlist_owner((payload->>'group_id')::uuid, actor);
  n := jsonb_array_length(payload->'ids');
  if n <> (select count(*) from public.ssbu_wishlist_items where member_id = mid)
     or n <> (select count(distinct value) from jsonb_array_elements_text(payload->'ids'))
     or exists (select 1 from jsonb_array_elements_text(payload->'ids') ids(id)
                where not exists (select 1 from public.ssbu_wishlist_items w where w.id = ids.id::uuid and w.member_id = mid)) then
    raise exception 'The wishlist changed. Refresh and try again';
  end if;
  perform ssbu_private.note_wishlist_change(mid);
  update public.ssbu_wishlist_items w set position = o.place, updated_at = now()
    from jsonb_array_elements_text(payload->'ids') with ordinality o(id, place)
    where w.id = o.id::uuid and w.member_id = mid;
  return ssbu_private.wishlist_items(mid);
end $$;

-- admins also see which locked-in exchanges each person is in, since removing them changes a match
create function public.ssbu_group(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid;
begin
  perform ssbu_private.require_member(gid, actor);
  return (select jsonb_build_object(
    'group', to_jsonb(g),
    'admin', ssbu_private.is_admin(gid, actor),
    'members', coalesce((select jsonb_agg(to_jsonb(m) || jsonb_build_object(
                             'avatar', ssbu_private.member_avatar(m),
                             'locked_in', case when ssbu_private.is_admin(gid, actor) then coalesce((
                               select jsonb_agg(x.name order by x.sequence)
                               from public.ssbu_assignments a join public.ssbu_exchanges x on x.id = a.exchange_id
                               where a.giver = m.id and x.status = 'finalized'), '[]'::jsonb) else '[]'::jsonb end)
                           order by m.past_only, not m.active, lower(m.display_name))
                         from public.ssbu_group_members m where m.group_id = gid), '[]'::jsonb),
    'apart', case when ssbu_private.is_admin(gid, actor) then ssbu_private.apart_sets(gid) else '[]'::jsonb end,
    'exchanges', coalesce((select jsonb_agg(to_jsonb(x) order by x.sequence desc)
                           from public.ssbu_exchanges x where x.group_id = gid), '[]'::jsonb))
    from public.ssbu_groups g where g.id = gid);
end $$;

-- returns one exchange with only the actor's own match and questions, and draw details for admins.
-- once it's done, everyone gets who gave to whom, and the match's wishlist is private again
create function public.ssbu_exchange(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; did text; e public.ssbu_exchanges;
  isadmin boolean; ownmid uuid; recipient jsonb;
begin
  gid := ssbu_private.exchange_group(eid);
  did := ssbu_private.require_member(gid, actor);
  select * into e from public.ssbu_exchanges where id = eid;
  isadmin := ssbu_private.is_admin(gid, actor);
  select p.member_id into ownmid from public.ssbu_exchange_participants p
    join public.ssbu_group_members m on m.id = p.member_id
    where p.exchange_id = eid and m.discord_id = did and m.active;
  select jsonb_build_object('id', r.id, 'display_name', r.display_name, 'avatar', ssbu_private.member_avatar(r),
      'wishlist', case when e.status = 'finalized' then ssbu_private.wishlist_items(r.id) else '[]'::jsonb end)
    into recipient
    from public.ssbu_assignments a join public.ssbu_group_members r on r.id = a.recipient
    where a.exchange_id = eid and a.giver = ownmid and e.status in ('finalized', 'completed');
  return jsonb_build_object(
    'exchange', to_jsonb(e),
    'group_name', (select name from public.ssbu_groups where id = gid),
    'group_icon', (select icon from public.ssbu_groups where id = gid),
    'admin', isadmin,
    'own_member_id', ownmid,
    'recipient', recipient,
    'recap', case when e.status = 'completed' and not e.historical then ssbu_private.recap(e, ownmid) end,
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'answer', q.answer)
        order by q.created_at, q.id)
      from public.ssbu_questions q where q.exchange_id = eid and q.giver = ownmid), '[]'::jsonb),
    'participants', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'display_name', m.display_name,
        'discord_id', m.discord_id, 'past_only', m.past_only, 'avatar', ssbu_private.member_avatar(m))
        order by lower(m.display_name))
      from public.ssbu_exchange_participants p join public.ssbu_group_members m on m.id = p.member_id
      where p.exchange_id = eid), '[]'::jsonb),
    'validation', case when isadmin then
      (select to_jsonb(r) - 'exchange_id' from public.ssbu_draw_reports r where r.exchange_id = eid) end,
    'candidate_available', isadmin and exists (select 1 from ssbu_private.candidates where exchange_id = eid),
    'deliveries', case when isadmin then coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'giver', d.giver,
        'status', d.status, 'attempts', d.attempts, 'error_code', d.error_code, 'sent_at', d.sent_at)
        order by d.created_at, d.id)
      from public.ssbu_notification_deliveries d where d.exchange_id = eid), '[]'::jsonb) else '[]'::jsonb end);
end $$;

-- saves a question and returns what the server needs to DM the recipient
create function public.ssbu_question_ask(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.ssbu_assignments; e public.ssbu_exchanges; r public.ssbu_group_members; qid uuid; asked int; waiting int;
begin
  a := ssbu_private.own_match((payload->>'exchange_id')::uuid, actor);
  select * into e from public.ssbu_exchanges where id = a.exchange_id;
  if e.status <> 'finalized' then raise exception 'This exchange is over'; end if;
  select * into r from public.ssbu_group_members where id = a.recipient;
  if not r.active then raise exception 'This person isn''t in the server anymore'; end if;
  -- lock the match so two questions at once can't both pass the limit
  perform 1 from public.ssbu_assignments where exchange_id = a.exchange_id and giver = a.giver for update;
  select count(*), count(*) filter (where answer is null) into asked, waiting
    from public.ssbu_questions where exchange_id = a.exchange_id and giver = a.giver;
  if waiting >= 3 then raise exception 'Wait for an answer before asking more'; end if;
  if asked >= 10 then raise exception 'You can ask up to 10 questions in an exchange'; end if;
  insert into public.ssbu_questions(exchange_id, giver, question)
    values (a.exchange_id, a.giver, payload->>'question') returning id into qid;
  return jsonb_build_object('id', qid, 'question', payload->>'question', 'discord_id', r.discord_id,
    'exchange', jsonb_build_object('id', e.id, 'name', e.name, 'group_id', e.group_id));
end $$;

-- lists the open questions waiting for the actor, without anything that points to who asked
create function public.ssbu_questions(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare did text;
begin
  did := ssbu_private.require_actor(actor);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'exchange_name', e.name)
      order by q.created_at, q.id)
    from public.ssbu_questions q
    join public.ssbu_assignments a on a.exchange_id = q.exchange_id and a.giver = q.giver
    join public.ssbu_group_members r on r.id = a.recipient
    join public.ssbu_exchanges e on e.id = q.exchange_id
    where r.discord_id = did and r.active and q.answer is null and e.status = 'finalized'), '[]'::jsonb);
end $$;

-- saves an answer and returns who to tell. the server must never pass that on to the person
-- answering
create function public.ssbu_question_answer(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare did text; reply text := payload->>'answer'; q public.ssbu_questions; e public.ssbu_exchanges; santa text;
begin
  did := ssbu_private.require_actor(actor);
  -- the same message for a wrong id and someone else's question, so ids can't be probed
  select x.* into q from public.ssbu_questions x
    join public.ssbu_assignments a on a.exchange_id = x.exchange_id and a.giver = x.giver
    join public.ssbu_group_members r on r.id = a.recipient
    where x.id = (payload->>'question_id')::uuid and r.discord_id = did and r.active
    for update of x;
  if q.id is null then raise exception 'That question isn''t open anymore'; end if;
  select * into e from public.ssbu_exchanges where id = q.exchange_id;
  if e.status <> 'finalized' then raise exception 'That question isn''t open anymore'; end if;
  if q.answer is not null then raise exception 'You already answered this question'; end if;
  update public.ssbu_questions set answer = reply, answered_at = now() where id = q.id;
  select m.discord_id into santa from public.ssbu_group_members m where m.id = q.giver and m.active;
  return jsonb_build_object('question', q.question, 'answer', reply, 'santa_discord_id', santa,
    'recipient_discord_id', did, 'exchange', jsonb_build_object('id', e.id, 'name', e.name));
end $$;

-- adds, removes or restores a server member, and only the owner can change roles. removing someone
-- also returns the exchanges with a new match to send
create function public.ssbu_member_save(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid; isowner boolean; m public.ssbu_group_members; notify jsonb := '[]'::jsonb;
begin
  perform ssbu_private.require_admin(gid, actor);
  isowner := ssbu_private.is_owner(actor);
  if payload ? 'role' and not isowner then
    raise exception 'Only the owner can appoint administrators' using errcode = '42501';
  end if;
  perform 1 from public.ssbu_groups where id = gid for update;
  insert into public.ssbu_group_members(group_id, discord_id, display_name, avatar, role, active)
    values (gid, payload->>'discord_id', payload->>'display_name', payload->>'avatar',
      coalesce(payload->>'role', 'member'), coalesce((payload->>'active')::boolean, true))
    on conflict (group_id, discord_id) do update set
      display_name = excluded.display_name,
      avatar = case when payload ? 'avatar' then excluded.avatar else public.ssbu_group_members.avatar end,
      active = excluded.active,
      -- a past-only person who joins the server becomes a regular member
      past_only = case when excluded.active then false else public.ssbu_group_members.past_only end,
      role = case when isowner and payload ? 'role' then excluded.role else public.ssbu_group_members.role end
    returning * into m;
  perform ssbu_private.drop_inactive_participants(gid);
  if not m.active then notify := ssbu_private.close_gaps(m.id); end if;
  return jsonb_build_object('saved', true, 'notify', notify);
end $$;

-- updates the saved name and avatar of people already in the group, without adding or removing
-- anyone
create function public.ssbu_members_sync(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid;
begin
  perform ssbu_private.require_admin(gid, actor);
  update public.ssbu_group_members m set display_name = x.display_name, avatar = x.avatar
    from jsonb_to_recordset(payload->'members') x(discord_id text, display_name text, avatar text)
    where m.group_id = gid and m.discord_id = x.discord_id
      and (m.display_name, m.avatar) is distinct from (x.display_name, x.avatar);
  return '{"saved":true}'::jsonb;
end $$;

-- claims the servers that weren't read from Discord in the last six hours, with their people.
-- claiming marks them as read, so many visits at once ask Discord only once
create function public.ssbu_claim_refresh() returns jsonb
language sql security definer set search_path = '' as $$
  with stale as (
    select id from public.ssbu_groups
      where refreshed_at is null or refreshed_at < now() - interval '6 hours'
      order by refreshed_at nulls first limit 5 for update skip locked
  ), claimed as (
    update public.ssbu_groups g set refreshed_at = now() from stale where g.id = stale.id returning g.id, g.guild_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'guild_id', c.guild_id,
    'people', (select coalesce(jsonb_agg(m.discord_id), '[]'::jsonb) from public.ssbu_group_members m
               where m.group_id = c.id and m.active))), '[]'::jsonb)
  from claimed c
$$;

-- saves what Discord says about a server and its people, without adding or removing anyone
create function public.ssbu_save_refresh(gid uuid, server jsonb, people jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.ssbu_groups g set name = server->>'name', icon = server->>'icon'
    where g.id = gid and (g.name, g.icon) is distinct from (server->>'name', server->>'icon');
  update public.ssbu_group_members m set display_name = x.display_name, avatar = x.avatar
    from jsonb_to_recordset(people) x(discord_id text, display_name text, avatar text)
    where m.group_id = gid and m.discord_id = x.discord_id
      and (m.display_name, m.avatar) is distinct from (x.display_name, x.avatar);
end $$;

-- adds someone who only appears in past years, reusing the record when the Discord ID is known
create function public.ssbu_past_member_add(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid; mid uuid; did text := nullif(payload->>'discord_id', '');
begin
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  if did is not null then
    select id into mid from public.ssbu_group_members where group_id = gid and discord_id = did;
    if mid is not null then return jsonb_build_object('id', mid, 'existing', true); end if;
  end if;
  insert into public.ssbu_group_members(group_id, discord_id, display_name, role, active, past_only)
    values (gid, did, payload->>'display_name', 'member', false, true) returning id into mid;
  return jsonb_build_object('id', mid, 'existing', false);
end $$;

-- keeps a new set of people apart, or replaces the people in the set called `id`
create function public.ssbu_apart_save(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid; sid uuid := (payload->>'id')::uuid; since timestamptz; n int;
begin
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  if sid is not null then
    select min(created_at) into since from ssbu_private.kept_apart where set_id = sid and group_id = gid;
    if since is null then raise exception 'These people aren''t kept apart anymore. Refresh the page'; end if;
    -- anyone who was removed from the server can't be picked, so keep them in case they come back
    delete from ssbu_private.kept_apart a using public.ssbu_group_members m
      where a.set_id = sid and m.id = a.member_id and m.active;
  end if;
  sid := coalesce(sid, gen_random_uuid());
  insert into ssbu_private.kept_apart(set_id, group_id, member_id, created_at)
    select distinct sid, gid, m.id, coalesce(since, now())
    from jsonb_array_elements_text(payload->'members') ids(id)
    join public.ssbu_group_members m on m.id = ids.id::uuid and m.group_id = gid and m.active;
  get diagnostics n = row_count;
  if n < 2 or n <> jsonb_array_length(payload->'members') then
    raise exception 'Pick at least two people from this server';
  end if;
  perform ssbu_private.reset_drafts(gid);
  return jsonb_build_object('id', sid);
end $$;

create function public.ssbu_apart_delete(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid;
begin
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  delete from ssbu_private.kept_apart where set_id = (payload->>'id')::uuid and group_id = gid;
  perform ssbu_private.reset_drafts(gid);
  return '{"deleted":true}'::jsonb;
end $$;

-- new exchanges go last in the group's order
create function public.ssbu_exchange_create(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid; new_id uuid;
begin
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  insert into public.ssbu_exchanges(group_id, name, budget, currency, mode, recent_count, opens_on, opens_at, place,
      sequence)
    values (gid, payload->>'name', (payload->>'budget')::numeric, coalesce(payload->>'currency', 'USD'),
      coalesce(payload->>'mode', 'strict'), coalesce((payload->>'recent_count')::int, 1),
      (payload->>'opens_on')::date, (payload->>'opens_at')::time, nullif(payload->>'place', ''),
      coalesce((select max(sequence) from public.ssbu_exchanges where group_id = gid), 0) + 1)
    returning id into new_id;
  return jsonb_build_object('id', new_id);
end $$;

-- a new repeat rule clears the current draw, since it was made under the old one. a new name or
-- budget leaves the draw alone
create function public.ssbu_exchange_settings(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; e public.ssbu_exchanges; new_rule boolean;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  -- take the same lock as drawing and locking in, so the rule can't change halfway through
  perform 1 from public.ssbu_groups where id = gid for update;
  select * into e from public.ssbu_exchanges where id = eid;
  if e.historical then raise exception 'Past years don''t have settings'; end if;
  new_rule := e.mode <> payload->>'mode'
    or (payload->>'mode' = 'recent' and e.recent_count <> (payload->>'recent_count')::int);
  if new_rule and e.status <> 'draft' then
    raise exception 'The repeat rule can''t change once matches are locked in';
  end if;
  update public.ssbu_exchanges set name = payload->>'name', budget = (payload->>'budget')::numeric,
      currency = payload->>'currency', mode = payload->>'mode', recent_count = (payload->>'recent_count')::int,
      revision = revision + case when new_rule then 1 else 0 end
    where id = eid;
  if new_rule then
    delete from ssbu_private.candidates where exchange_id = eid;
    delete from public.ssbu_draw_reports where exchange_id = eid;
  end if;
  return '{"saved":true}'::jsonb;
end $$;

-- the revision stays the same, since a new date doesn't affect a draw that's ready to lock in
create function public.ssbu_exchange_event(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid;
begin
  perform ssbu_private.require_admin(ssbu_private.exchange_group(eid), actor);
  update public.ssbu_exchanges set opens_on = (payload->>'opens_on')::date, opens_at = (payload->>'opens_at')::time,
      place = nullif(payload->>'place', '')
    where id = eid and not historical;
  if not found then raise exception 'Past years don''t have a date and place'; end if;
  return '{"saved":true}'::jsonb;
end $$;

-- replaces a draft's people and clears any draw made for the old list
create function public.ssbu_participants_set(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; e public.ssbu_exchanges;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  select * into e from public.ssbu_exchanges where id = eid;
  if e.status <> 'draft' or e.historical then raise exception 'Only live draft exchanges can change participants'; end if;
  delete from public.ssbu_exchange_participants where exchange_id = eid;
  insert into public.ssbu_exchange_participants(exchange_id, group_id, member_id)
    select eid, gid, m.id from jsonb_array_elements_text(payload->'members') ids(id)
    join public.ssbu_group_members m on m.id = ids.id::uuid
    where m.group_id = gid and m.active and not m.past_only;
  if (select count(*) from public.ssbu_exchange_participants where exchange_id = eid) <> jsonb_array_length(payload->'members') then
    raise exception 'Invalid or duplicate participant selection';
  end if;
  update public.ssbu_exchanges set revision = revision + 1 where id = eid;
  delete from ssbu_private.candidates where exchange_id = eid;
  delete from public.ssbu_draw_reports where exchange_id = eid;
  return '{"saved":true}'::jsonb;
end $$;

create function public.ssbu_history_import(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid; after_id uuid := nullif(payload->>'after', '')::uuid;
  new_id uuid; complete boolean;
begin
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  insert into public.ssbu_exchanges(group_id, name, status, historical, sequence)
    values (gid, payload->>'name', 'completed', true, ssbu_private.sequence_after(gid, after_id))
    returning id into new_id;
  complete := ssbu_private.write_history(new_id, gid, payload->'members', payload->'pairs');
  -- bump the group revision so any unlocked draw has to be redone
  update public.ssbu_groups set revision = revision + 1 where id = gid;
  return jsonb_build_object('id', new_id, 'complete', complete);
end $$;

-- replaces a past year's people and matches, keeping the old version in the audit table
create function public.ssbu_history_correct(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; e public.ssbu_exchanges; complete boolean;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  select * into e from public.ssbu_exchanges where id = eid;
  if not e.historical or coalesce((payload->>'acknowledge')::boolean, false) <> true then
    raise exception 'Only imported history can be corrected after acknowledgment';
  end if;
  insert into ssbu_private.history_audit(exchange_id, changed_by, previous_exchange, previous_pairs, previous_roster)
    values (eid, actor, to_jsonb(e),
      coalesce((select jsonb_agg(to_jsonb(h)) from public.ssbu_historical_assignments h where exchange_id = eid), '[]'),
      coalesce((select jsonb_agg(member_id) from public.ssbu_exchange_participants where exchange_id = eid), '[]'));
  delete from public.ssbu_historical_assignments where exchange_id = eid;
  delete from public.ssbu_exchange_participants where exchange_id = eid;
  update public.ssbu_exchanges set name = payload->>'name', revision = revision + 1 where id = eid;
  complete := ssbu_private.write_history(eid, gid, payload->'members', payload->'pairs');
  update public.ssbu_groups set revision = revision + 1 where id = gid;
  return jsonb_build_object('id', eid, 'complete', complete);
end $$;

-- returns a past year's known matches to an admin who chose to edit it, never a live exchange's
create function public.ssbu_history_matches(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid;
begin
  perform ssbu_private.require_admin(ssbu_private.exchange_group(eid), actor);
  if not (select historical from public.ssbu_exchanges where id = eid) then
    raise exception 'Only past years can be edited';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('giver', giver, 'recipient', recipient))
    from public.ssbu_historical_assignments where exchange_id = eid), '[]'::jsonb);
end $$;

-- returns the people, past matches and sets kept apart that the solver needs, with each past
-- exchange's order
create function public.ssbu_draw_context(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; e public.ssbu_exchanges;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  select * into e from public.ssbu_exchanges where id = eid;
  if e.status <> 'draft' or e.historical then raise exception 'Only live drafts can be drawn'; end if;
  return jsonb_build_object(
    'exchange', to_jsonb(e),
    'group_revision', (select revision from public.ssbu_groups where id = gid),
    'participants', coalesce((select jsonb_agg(member_id order by member_id)
      from public.ssbu_exchange_participants where exchange_id = eid), '[]'::jsonb),
    'apart', ssbu_private.apart_sets(gid),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('giver', h.giver, 'recipient', h.recipient, 'exchange', h.exchange_id,
        'order', hx.history_order))
      from (select exchange_id, group_id, giver, recipient from public.ssbu_historical_assignments
            union all select exchange_id, group_id, giver, recipient from public.ssbu_assignments) h
      join (select id, dense_rank() over (order by sequence, id) as history_order
            from public.ssbu_exchanges where group_id = gid) hx on hx.id = h.exchange_id
      where h.group_id = gid and h.exchange_id <> eid), '[]'::jsonb));
end $$;

-- re-checks a solver result and stores it as the draft's private candidate
create function public.ssbu_candidate_save(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; e public.ssbu_exchanges; g public.ssbu_groups; rep jsonb;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  select * into g from public.ssbu_groups where id = gid for update;
  select * into e from public.ssbu_exchanges where id = eid;
  -- reject a draw made before the people or the history changed
  if e.status <> 'draft' or e.revision <> (payload->>'revision')::int or g.revision <> (payload->>'group_revision')::int then
    raise exception 'Exchange or history changed. Generate again.';
  end if;
  rep := ssbu_private.validate_pairs(eid, payload->'pairs');
  if not (rep->>'valid')::boolean then raise exception 'Candidate failed database validation'; end if;
  if ssbu_private.hard_repeats(eid, payload->'pairs') > 0 then
    raise exception 'Candidate violates configured historical restrictions';
  end if;
  if ssbu_private.matches_apart(gid, payload->'pairs') then raise exception 'Candidate matches people who are kept apart'; end if;
  insert into ssbu_private.candidates(exchange_id, pairs, revision, group_revision)
    values (eid, payload->'pairs', e.revision, g.revision)
    on conflict (exchange_id) do update set pairs = excluded.pairs, revision = excluded.revision,
      group_revision = excluded.group_revision, created_at = now();
  insert into public.ssbu_draw_reports(exchange_id, report, optimal) values (eid, rep, (payload->>'optimal')::boolean)
    on conflict (exchange_id) do update set report = excluded.report, optimal = excluded.optimal, created_at = now();
  return jsonb_build_object('report', rep, 'optimal', (payload->>'optimal')::boolean);
end $$;

-- locks in exactly the candidate the admin reviewed, identified by its timestamp
create function public.ssbu_finalize_reviewed_draw(actor uuid, eid uuid, expected_candidate_at timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid; e public.ssbu_exchanges; g public.ssbu_groups; c ssbu_private.candidates; rep jsonb;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  select * into g from public.ssbu_groups where id = gid for update;
  select * into e from public.ssbu_exchanges where id = eid;
  select * into c from ssbu_private.candidates where exchange_id = eid;
  if c.exchange_id is null or expected_candidate_at is null or c.created_at <> expected_candidate_at then
    raise exception 'The candidate changed. Refresh the page and review it again';
  end if;
  if e.status <> 'draft' or c.revision <> e.revision or c.group_revision <> g.revision then
    raise exception 'Candidate is stale or exchange already finalized. Generate again.';
  end if;
  rep := ssbu_private.validate_pairs(eid, c.pairs);
  if not (rep->>'valid')::boolean then raise exception 'Draw validation failed'; end if;
  if ssbu_private.hard_repeats(eid, c.pairs) > 0 then raise exception 'Draw violates configured historical restrictions'; end if;
  if ssbu_private.matches_apart(gid, c.pairs) then raise exception 'Draw matches people who are kept apart'; end if;
  insert into public.ssbu_assignments(exchange_id, group_id, giver, recipient)
    select eid, gid, x.giver::uuid, x.recipient::uuid from jsonb_to_recordset(c.pairs) x(giver text, recipient text);
  update public.ssbu_exchanges set status = 'finalized', finalized_at = now(), revision = revision + 1 where id = eid;
  update public.ssbu_groups set revision = revision + 1 where id = gid;
  delete from ssbu_private.candidates where exchange_id = eid;
  return '{"finalized":true}'::jsonb;
end $$;

-- returns the full match list to the server only, which then reveals just the requested part
create function public.ssbu_review_chain(actor uuid, eid uuid, expected_candidate_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid; e public.ssbu_exchanges; g public.ssbu_groups; c ssbu_private.candidates; ownmid uuid; pairs jsonb;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  select * into g from public.ssbu_groups where id = gid for update;
  select * into e from public.ssbu_exchanges where id = eid;
  if e.historical then raise exception 'A live draw is required for chain inspection'; end if;
  if e.status = 'draft' then
    select * into c from ssbu_private.candidates where exchange_id = eid;
    if c.exchange_id is null then raise exception 'Generate a candidate before inspecting the chain'; end if;
    if expected_candidate_at is null or c.created_at <> expected_candidate_at
       or c.revision <> e.revision or c.group_revision <> g.revision then
      raise exception 'The candidate changed. Refresh the page and review it again';
    end if;
    pairs := c.pairs;
  else
    if expected_candidate_at is not null and expected_candidate_at is distinct from
       (select created_at from public.ssbu_draw_reports where exchange_id = eid) then
      raise exception 'The candidate changed. Refresh the page and review it again';
    end if;
    select jsonb_agg(jsonb_build_object('giver', giver, 'recipient', recipient)) into pairs
      from public.ssbu_assignments where exchange_id = eid;
  end if;
  select m.id into ownmid from public.ssbu_group_members m
    join public.ssbu_exchange_participants p on p.member_id = m.id and p.exchange_id = eid
    where m.group_id = gid and m.discord_id = ssbu_private.discord_id(actor) and m.active;
  return jsonb_build_object('own_member_id', ownmid, 'pairs', coalesce(pairs, '[]'::jsonb));
end $$;

-- returns only the giver of the one person asked about, and only once matches are locked in
create function public.ssbu_party_reveal(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; santa uuid;
begin
  perform ssbu_private.require_admin(ssbu_private.exchange_group(eid), actor);
  if coalesce((payload->>'acknowledge')::boolean, false) <> true then
    raise exception 'Confirm that everyone at the party can see the matches';
  end if;
  if not exists (select 1 from public.ssbu_exchanges
                 where id = eid and status in ('finalized', 'completed') and not historical) then
    raise exception 'Lock in the matches before the party';
  end if;
  select a.giver into santa from public.ssbu_assignments a
    where a.exchange_id = eid and a.recipient = (payload->>'member_id')::uuid;
  if santa is null then raise exception 'That person isn''t in this exchange' using errcode = '42501'; end if;
  return jsonb_build_object('giver', santa);
end $$;

create function public.ssbu_exchange_status(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; e public.ssbu_exchanges;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  select * into e from public.ssbu_exchanges where id = eid;
  if not (e.status = 'finalized' and payload->>'status' = 'completed') then
    raise exception 'Invalid exchange state transition';
  end if;
  update public.ssbu_exchanges set status = 'completed', revision = revision + 1 where id = eid;
  return '{"saved":true}'::jsonb;
end $$;

-- deletes an exchange and everything recorded for it after the exact name is typed
create function public.ssbu_delete_exchange(actor uuid, eid uuid, confirmation text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid; e public.ssbu_exchanges;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  select * into e from public.ssbu_exchanges where id = eid for update;
  if confirmation is distinct from e.name then raise exception 'Type the exact exchange name to confirm deletion'; end if;
  -- lock the delivery rows, then refuse while a DM is being sent
  perform 1 from public.ssbu_notification_deliveries where exchange_id = eid for update;
  if exists (select 1 from public.ssbu_notification_deliveries
             where exchange_id = eid and status = 'sending' and lease_until > clock_timestamp()) then
    raise exception 'Notifications are being delivered. Wait for the current batch to finish before deleting this exchange';
  end if;
  delete from ssbu_private.history_audit where exchange_id = eid;
  delete from public.ssbu_notification_deliveries where exchange_id = eid;
  delete from ssbu_private.candidates where exchange_id = eid;
  delete from public.ssbu_draw_reports where exchange_id = eid;
  delete from public.ssbu_historical_assignments where exchange_id = eid;
  delete from public.ssbu_assignments where exchange_id = eid;
  delete from public.ssbu_exchange_participants where exchange_id = eid;
  delete from public.ssbu_exchanges where id = eid;
  update public.ssbu_groups set revision = revision + 1 where id = gid;
  return jsonb_build_object('deleted', true, 'group_id', gid);
end $$;

-- queues one DM per giver; running twice adds nothing new
create function public.ssbu_notifications_queue(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; e public.ssbu_exchanges;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  select * into e from public.ssbu_exchanges where id = eid;
  if e.status not in ('finalized', 'completed') or e.historical then
    raise exception 'Finalize the exchange before sending notifications';
  end if;
  insert into public.ssbu_notification_deliveries(exchange_id, giver)
    select eid, giver from public.ssbu_assignments where exchange_id = eid on conflict do nothing;
  return '{"queued":true}'::jsonb;
end $$;

create function public.ssbu_notifications_retry(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid;
begin
  perform ssbu_private.require_admin(ssbu_private.exchange_group(eid), actor);
  if coalesce((payload->>'acknowledge')::boolean, false) <> true then
    raise exception 'Acknowledge that uncertain deliveries may duplicate a message';
  end if;
  update public.ssbu_notification_deliveries
    set status = 'pending', error_code = null, next_attempt_at = now(), lease_id = null, lease_until = null
    where exchange_id = eid and status = 'failed' and attempts < 10;
  return '{"queued":true}'::jsonb;
end $$;

create function public.ssbu_notifications_authorize(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid;
begin
  perform ssbu_private.require_admin(ssbu_private.exchange_group(eid), actor);
  return jsonb_build_object('exchange_id', eid);
end $$;

-- returns sending progress per giver, never who they are giving to
create function public.ssbu_delivery_progress(actor uuid, eid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform ssbu_private.require_admin(ssbu_private.exchange_group(eid), actor);
  select jsonb_build_object(
    'total', count(*),
    'pending', count(*) filter (where status = 'pending'),
    'sending', count(*) filter (where status = 'sending'),
    'sent', count(*) filter (where status = 'sent'),
    'failed', count(*) filter (where status = 'failed'),
    'next_attempt_at', case when count(*) filter (where status = 'pending' and next_attempt_at <= now()) > 0 then null
      else min(next_attempt_at) filter (where status = 'pending') end,
    'deliveries', coalesce(jsonb_agg(jsonb_build_object('id', id, 'giver', giver, 'status', status, 'attempts', attempts,
      'error_code', error_code, 'sent_at', sent_at, 'next_attempt_at', next_attempt_at) order by created_at, id), '[]'::jsonb))
    into result from public.ssbu_notification_deliveries where exchange_id = eid;
  return result;
end $$;

-- claims the next waiting DM with a two-minute lease and returns what the message needs
create function public.ssbu_claim_delivery(eid uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.ssbu_notification_deliveries; result jsonb;
begin
  -- an expired lease means the send may or may not have happened, so never resend it silently
  update public.ssbu_notification_deliveries set status = 'failed', error_code = 'uncertain_delivery',
      lease_id = null, lease_until = null
    where status = 'sending' and lease_until < now() and (eid is null or exchange_id = eid);
  select * into d from public.ssbu_notification_deliveries
    where status = 'pending' and next_attempt_at <= now() and attempts < 10 and (eid is null or exchange_id = eid)
    order by created_at for update skip locked limit 1;
  if not found then return null; end if;
  update public.ssbu_notification_deliveries
    set status = 'sending', attempts = attempts + 1, lease_id = gen_random_uuid(), lease_until = now() + interval '2 minutes'
    where id = d.id returning * into d;
  select jsonb_build_object(
      'delivery', to_jsonb(d),
      'exchange', jsonb_build_object('id', e.id, 'name', e.name, 'budget', e.budget, 'currency', e.currency),
      'giver_discord_id', g.discord_id,
      'recipient_discord_id', r.discord_id)
    into result
    from public.ssbu_assignments a
    join public.ssbu_exchanges e on e.id = a.exchange_id
    join public.ssbu_group_members g on g.id = a.giver
    join public.ssbu_group_members r on r.id = a.recipient
    where a.exchange_id = d.exchange_id and a.giver = d.giver;
  return result;
end $$;

-- saves a send result, but only for the worker that still holds the lease
create function public.ssbu_finish_delivery(did uuid, lease uuid, outcome jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare changed int;
begin
  update public.ssbu_notification_deliveries set
      status = outcome->>'status',
      message_id = outcome->>'message_id',
      channel_id = coalesce(outcome->>'channel_id', channel_id),
      error_code = outcome->>'error_code',
      next_attempt_at = now() + make_interval(secs => least(greatest(coalesce((outcome->>'retry_after')::int, 1), 1), 86400)),
      sent_at = case when outcome->>'status' = 'sent' then now() else null end,
      lease_id = null,
      lease_until = null
    where id = did and lease_id = lease and status = 'sending';
  get diagnostics changed = row_count;
  return changed = 1;
end $$;

-- claims the next unsent changes to the actor's wishlists, or to anyone's when actor is null. the
-- lease keeps two requests from sending the same DM
create function public.ssbu_claim_wishlist_news(actor uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n public.ssbu_wishlist_news; did text := ssbu_private.discord_id(actor);
begin
  select w.* into n from public.ssbu_wishlist_news w
    join public.ssbu_assignments a on a.exchange_id = w.exchange_id and a.giver = w.giver
    join public.ssbu_exchanges e on e.id = w.exchange_id
    join public.ssbu_group_members g on g.id = a.giver
    join public.ssbu_group_members r on r.id = a.recipient
    where w.version > w.sent_version and (w.lease_until is null or w.lease_until < now())
      and g.active and e.status = 'finalized' and (actor is null or r.discord_id = did)
    order by w.started_at for update of w skip locked limit 1;
  if not found then return null; end if;
  update public.ssbu_wishlist_news set lease_id = gen_random_uuid(), lease_until = now() + interval '1 minute'
    where exchange_id = n.exchange_id and giver = n.giver returning * into n;
  return (select jsonb_build_object(
      'giver', n.giver, 'lease_id', n.lease_id, 'version', n.version, 'message_id', n.message_id,
      'channel_id', coalesce(n.channel_id, d.channel_id),
      'before', n.before, 'now', ssbu_private.wishlist_items(a.recipient),
      'exchange', jsonb_build_object('id', e.id, 'name', e.name),
      'giver_discord_id', g.discord_id, 'recipient_discord_id', r.discord_id)
    from public.ssbu_assignments a
    join public.ssbu_exchanges e on e.id = a.exchange_id
    join public.ssbu_group_members g on g.id = a.giver
    join public.ssbu_group_members r on r.id = a.recipient
    left join public.ssbu_notification_deliveries d on d.exchange_id = a.exchange_id and d.giver = a.giver
    where a.exchange_id = n.exchange_id and a.giver = n.giver);
end $$;

-- saves which version the DM covers, but only for the request that still holds the lease
create function public.ssbu_finish_wishlist_news(eid uuid, santa uuid, lease uuid, outcome jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.ssbu_wishlist_news set sent_version = (outcome->>'version')::int,
      channel_id = coalesce(outcome->>'channel_id', channel_id), message_id = outcome->>'message_id',
      lease_id = null, lease_until = null
    where exchange_id = eid and giver = santa and lease_id = lease;
  return found;
end $$;

-- lists the exchange's people and whether each has added anything, never what they added
create function public.ssbu_wishlist_status(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; empty int; recent int;
begin
  perform ssbu_private.require_admin(ssbu_private.exchange_group(eid), actor);
  select count(*), count(r.key) into empty, recent
    from ssbu_private.empty_wishlists(eid) m
    left join ssbu_private.rate_limits r on r.key = ssbu_private.reminder_key(eid, m.id)
      and r.window_start > now() - interval '1 hour';
  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', m.id,
          'display_name', m.display_name,
          'avatar', ssbu_private.member_avatar(m),
          'has_wishes', exists (select 1 from public.ssbu_wishlist_items w where w.member_id = m.id))
        order by lower(m.display_name))
      from public.ssbu_exchange_participants p
      join public.ssbu_group_members m on m.id = p.member_id
      where p.exchange_id = eid), '[]'::jsonb),
    'reminded_recently', empty > 0 and recent = empty);
end $$;

-- returns who to DM and marks each of them as reminded, leaving out anyone reminded in the last
-- hour
create function public.ssbu_wishlist_reminder(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; e public.ssbu_exchanges; people jsonb;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  select * into e from public.ssbu_exchanges where id = eid;
  if e.historical or e.status = 'completed' then
    raise exception 'Reminders are only for exchanges that are still running';
  end if;
  if not exists (select 1 from ssbu_private.empty_wishlists(eid)) then
    raise exception 'Everyone has added something to their wishlist';
  end if;
  delete from ssbu_private.rate_limits
    where key like 'wishlist-reminder:%' and window_start < now() - interval '1 hour';
  -- the unique key stops two admins from reminding the same person at the same time
  with claimed as (
    insert into ssbu_private.rate_limits(key, window_start, attempts)
      select ssbu_private.reminder_key(eid, m.id), now(), 1 from ssbu_private.empty_wishlists(eid) m
      on conflict (key) do nothing returning key)
  select jsonb_agg(jsonb_build_object('id', m.id, 'discord_id', m.discord_id, 'display_name', m.display_name)
      order by lower(m.display_name))
    into people
    from ssbu_private.empty_wishlists(eid) m join claimed c on c.key = ssbu_private.reminder_key(eid, m.id);
  if people is null then raise exception 'A reminder was sent less than an hour ago. Try again later'; end if;
  return jsonb_build_object('people', people,
    'exchange', jsonb_build_object('id', e.id, 'name', e.name, 'group_id', gid));
end $$;

-- lets people the round never got to be reminded again right away
create function public.ssbu_wishlist_reminder_release(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid;
begin
  perform ssbu_private.require_admin(ssbu_private.exchange_group(eid), actor);
  delete from ssbu_private.rate_limits where key in (
    select ssbu_private.reminder_key(eid, ids.id::uuid) from jsonb_array_elements_text(payload->'members') ids(id));
  return '{"released":true}'::jsonb;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------------------------

-- policy predicates need to run as the signed-in user, every other helper stays private
revoke all on all functions in schema ssbu_private from public, anon, authenticated;
grant execute on function ssbu_private.discord_id(uuid), ssbu_private.is_owner(uuid),
  ssbu_private.is_member(uuid, uuid), ssbu_private.is_admin(uuid, uuid),
  ssbu_private.can_read_wishlist(uuid, uuid) to authenticated, service_role;

-- new functions are executable by everyone by default, so lock each one down to the server
do $$
declare fn regprocedure;
begin
  for fn in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'ssbu\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;

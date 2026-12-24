-- Description:  Lets admins keep people apart, such as a couple or siblings, so they never draw
--               each other whatever the exchange's repeat rule is.
-- Author:       Alex
-- Dependencies: 20261114000000_ssbu_schema.sql
-- Usage:        npx supabase db push

-- rows with the same set_id are people who never draw each other. only the server reads it, since
-- members have no reason to see who an admin keeps apart
-- keep this migration for existing installs, even though fresh installs already have these objects
create table if not exists ssbu_private.kept_apart (
  set_id uuid not null,
  group_id uuid not null,
  member_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (set_id, member_id),
  foreign key (member_id, group_id) references public.ssbu_group_members(id, group_id) on delete cascade
);
create index if not exists kept_apart_group_idx on ssbu_private.kept_apart(group_id);
create index if not exists kept_apart_member_idx on ssbu_private.kept_apart(member_id, group_id);
alter table ssbu_private.kept_apart enable row level security;
revoke all on ssbu_private.kept_apart from public, anon, authenticated;

-- returns a server's sets of people kept apart, oldest first
create or replace function ssbu_private.apart_sets(gid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.set_id, 'members', x.members) order by x.created_at, x.set_id), '[]'::jsonb)
  from (select set_id, min(created_at) as created_at, jsonb_agg(member_id order by member_id) as members
        from ssbu_private.kept_apart where group_id = gid group by set_id) x
$$;

-- checks if any match is between two people who are kept apart
create or replace function ssbu_private.matches_apart(gid uuid, pairs jsonb) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from jsonb_to_recordset(pairs) p(giver uuid, recipient uuid)
    join ssbu_private.kept_apart a on a.group_id = gid and a.member_id = p.giver
    join ssbu_private.kept_apart b on b.set_id = a.set_id and b.member_id = p.recipient)
$$;

-- throws away a server's draws that aren't locked in, so names have to be drawn again
create or replace function ssbu_private.reset_drafts(gid uuid) returns void
language plpgsql set search_path = '' as $$
declare drafts uuid[] := array(select id from public.ssbu_exchanges
  where group_id = gid and status = 'draft' and not historical);
begin
  delete from ssbu_private.candidates where exchange_id = any(drafts);
  delete from public.ssbu_draw_reports where exchange_id = any(drafts);
  -- a draw that's being made right now can't be saved either
  update public.ssbu_groups set revision = revision + 1 where id = gid;
end $$;

-- keeps a new set of people apart, or replaces the people in the set called `id`
create or replace function public.ssbu_apart_save(actor uuid, payload jsonb default '{}') returns jsonb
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

create or replace function public.ssbu_apart_delete(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid;
begin
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  delete from ssbu_private.kept_apart where set_id = (payload->>'id')::uuid and group_id = gid;
  perform ssbu_private.reset_drafts(gid);
  return '{"deleted":true}'::jsonb;
end $$;

-- admins also see which locked-in exchanges each person is in, since removing them changes a match
create or replace function public.ssbu_group(actor uuid, payload jsonb default '{}') returns jsonb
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

-- returns the people, past matches and sets kept apart that the solver needs, with each past
-- exchange's order
create or replace function public.ssbu_draw_context(actor uuid, payload jsonb default '{}') returns jsonb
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
create or replace function public.ssbu_candidate_save(actor uuid, payload jsonb default '{}') returns jsonb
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
create or replace function public.ssbu_finalize_reviewed_draw(actor uuid, eid uuid, expected_candidate_at timestamptz) returns jsonb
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

-- new functions are executable by everyone by default, so lock each one down to the server
revoke all on function ssbu_private.apart_sets(uuid), ssbu_private.matches_apart(uuid, jsonb),
  ssbu_private.reset_drafts(uuid), public.ssbu_apart_save(uuid, jsonb), public.ssbu_apart_delete(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.ssbu_apart_save(uuid, jsonb), public.ssbu_apart_delete(uuid, jsonb) to service_role;

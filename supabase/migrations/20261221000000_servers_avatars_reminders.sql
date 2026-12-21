-- Description:  Adds Discord avatars, one-step server adding, server removal, per-person reminder
--               limits and reading a past year's matches for editing. Also takes removed people out
--               of draws that aren't locked in.
-- Author:       Alex
-- Dependencies: 20261114000000_ssbu_schema.sql
-- Usage:        npx supabase db push

-- ---------------------------------------------------------------------------------------------
-- Avatars
-- ---------------------------------------------------------------------------------------------

-- only the path on Discord's image server is stored, so a saved value can't point anywhere else
alter table public.ssbu_profiles add column avatar text
  check (avatar ~ '^avatars/[0-9]{17,20}/(a_)?[0-9a-f]+$');
alter table public.ssbu_group_members add column avatar text
  check (avatar ~ '^(avatars/[0-9]{17,20}|guilds/[0-9]{17,20}/users/[0-9]{17,20}/avatars)/(a_)?[0-9a-f]+$');

-- falls back to the avatar from the person's own sign-in until the member list has been synced
create function ssbu_private.member_avatar(m public.ssbu_group_members) returns text
language sql stable set search_path = '' as $$
  select coalesce(m.avatar, (select p.avatar from public.ssbu_profiles p where p.discord_id = m.discord_id))
$$;

-- saves the cosmetic display name and avatar and returns the actor's groups and exchanges
create or replace function public.ssbu_context(actor uuid, payload jsonb default '{}') returns jsonb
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
        'id', g.id, 'name', g.name, 'guild_id', g.guild_id, 'admin', ssbu_private.is_admin(g.id, actor),
        'member_count', (select count(*) from public.ssbu_group_members m where m.group_id = g.id and m.active),
        'exchanges', coalesce((select jsonb_agg(to_jsonb(x) order by x.sequence desc)
                               from public.ssbu_exchanges x where x.group_id = g.id), '[]'::jsonb))
        order by g.name)
      from public.ssbu_groups g where ssbu_private.is_member(g.id, actor)), '[]'::jsonb));
end $$;

create or replace function public.ssbu_group(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid;
begin
  perform ssbu_private.require_member(gid, actor);
  return (select jsonb_build_object(
    'group', to_jsonb(g),
    'admin', ssbu_private.is_admin(gid, actor),
    'members', coalesce((select jsonb_agg(to_jsonb(m) || jsonb_build_object('avatar', ssbu_private.member_avatar(m))
                           order by m.past_only, not m.active, lower(m.display_name))
                         from public.ssbu_group_members m where m.group_id = gid), '[]'::jsonb),
    'exchanges', coalesce((select jsonb_agg(to_jsonb(x) order by x.sequence desc)
                           from public.ssbu_exchanges x where x.group_id = gid), '[]'::jsonb))
    from public.ssbu_groups g where g.id = gid);
end $$;

-- returns one exchange with only the actor's own match, and draw details for admins
create or replace function public.ssbu_exchange(actor uuid, payload jsonb default '{}') returns jsonb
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
      'wishlist', ssbu_private.wishlist_items(r.discord_id))
    into recipient
    from public.ssbu_assignments a join public.ssbu_group_members r on r.id = a.recipient
    where a.exchange_id = eid and a.giver = ownmid and e.status in ('finalized', 'completed');
  return jsonb_build_object(
    'exchange', to_jsonb(e),
    'group_name', (select name from public.ssbu_groups where id = gid),
    'admin', isadmin,
    'own_member_id', ownmid,
    'recipient', recipient,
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

-- updates the saved name and avatar of people already in the group, without adding or removing anyone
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

-- ---------------------------------------------------------------------------------------------
-- People and unlocked draws
-- ---------------------------------------------------------------------------------------------

-- takes removed people out of draws that aren't locked in, for one group or for all when gid is null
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

-- adds, removes or restores a server member, and only the owner can change roles
create or replace function public.ssbu_member_save(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid; isowner boolean;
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
      role = case when isowner and payload ? 'role' then excluded.role else public.ssbu_group_members.role end;
  perform ssbu_private.drop_inactive_participants(gid);
  return '{"saved":true}'::jsonb;
end $$;

-- fix drafts that already include someone who was removed
select ssbu_private.drop_inactive_participants(null);

-- ---------------------------------------------------------------------------------------------
-- Servers
-- ---------------------------------------------------------------------------------------------

-- adds a server with the owner as its first admin, or returns the existing one if it's already here
create or replace function public.ssbu_activate_group(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare did text; gid uuid;
begin
  did := ssbu_private.require_owner(actor);
  insert into public.ssbu_groups(name, guild_id, created_by)
    values (payload->>'name', payload->>'guild_id', actor)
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

-- ---------------------------------------------------------------------------------------------
-- Past years
-- ---------------------------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------------------------
-- Wishlist reminders, limited to one an hour for each person in an exchange
-- ---------------------------------------------------------------------------------------------

create function ssbu_private.reminder_key(eid uuid, mid uuid) returns text
language sql immutable set search_path = '' as $$
  select 'wishlist-reminder:' || eid || ':' || mid
$$;

-- lists the people in an exchange who can get a reminder: active, on Discord, with an empty wishlist
create function ssbu_private.empty_wishlists(eid uuid) returns setof public.ssbu_group_members
language sql stable set search_path = '' as $$
  select m.* from public.ssbu_exchange_participants p
  join public.ssbu_group_members m on m.id = p.member_id
  where p.exchange_id = eid and m.active and m.discord_id is not null
    and not exists (select 1 from public.ssbu_wishlist_items w where w.discord_id = m.discord_id)
$$;

-- lists the exchange's people and whether each has added anything, never what they added
create or replace function public.ssbu_wishlist_status(actor uuid, payload jsonb default '{}') returns jsonb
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
          'has_wishes', exists (select 1 from public.ssbu_wishlist_items w where w.discord_id = m.discord_id))
        order by lower(m.display_name))
      from public.ssbu_exchange_participants p
      join public.ssbu_group_members m on m.id = p.member_id
      where p.exchange_id = eid), '[]'::jsonb),
    'reminded_recently', empty > 0 and recent = empty);
end $$;

-- returns who to DM and marks each of them as reminded, leaving out anyone reminded in the last hour
create or replace function public.ssbu_wishlist_reminder(actor uuid, payload jsonb default '{}') returns jsonb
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
  return jsonb_build_object('exchange', jsonb_build_object('id', e.id, 'name', e.name), 'people', people);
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

revoke all on function ssbu_private.member_avatar(public.ssbu_group_members),
  ssbu_private.drop_inactive_participants(uuid), ssbu_private.reminder_key(uuid, uuid),
  ssbu_private.empty_wishlists(uuid) from public, anon, authenticated;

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

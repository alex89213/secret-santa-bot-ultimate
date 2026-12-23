-- Description:  Gives everyone a separate wishlist in each server, so two Santas in different
--               servers never shop from the same list. Wishes belong to a person's place in a server
--               instead of their Discord account.
-- Author:       Alex
-- Dependencies: 20261114000000_ssbu_schema.sql

-- ---------------------------------------------------------------------------------------------
-- Move the saved wishes
-- ---------------------------------------------------------------------------------------------

alter table public.ssbu_wishlist_items
  add column member_id uuid references public.ssbu_group_members(id) on delete cascade;

-- someone in several servers keeps the same wishes in each one. place 1 keeps the saved rows and
-- the other places get copies
create temporary table wish_places as
  select w.id as wish_id, m.id as member_id, gen_random_uuid() as copy_id,
    row_number() over (partition by w.id order by m.active desc, m.created_at, m.id) as place
  from public.ssbu_wishlist_items w join public.ssbu_group_members m on m.discord_id = w.discord_id;
update public.ssbu_wishlist_items w set member_id = p.member_id
  from wish_places p where p.wish_id = w.id and p.place = 1;
insert into public.ssbu_wishlist_items(id, discord_id, member_id, title, description, url, price, position,
    created_at, updated_at)
  select p.copy_id, w.discord_id, p.member_id, w.title, w.description, w.url, w.price, w.position,
    w.created_at, w.updated_at
  from wish_places p join public.ssbu_wishlist_items w on w.id = p.wish_id where p.place > 1;
-- a gift that was already picked should point at the copy in its own exchange's server
update public.ssbu_gift_plans g set wish_id = p.copy_id
  from wish_places p, public.ssbu_assignments a
  where p.wish_id = g.wish_id and p.place > 1 and a.exchange_id = g.exchange_id and a.giver = g.giver
    and a.recipient = p.member_id;
drop table wish_places;
-- wishes of someone who isn't in any server have no list to go on, and no Santa could see them
delete from public.ssbu_wishlist_items where member_id is null;

drop policy ssbu_wishlists_recipient on public.ssbu_wishlist_items;
drop function ssbu_private.can_read_wishlist(text, uuid);
drop function ssbu_private.require_wishlist_owner(uuid);
drop function ssbu_private.wishlist_items(text);
drop index public.ssbu_wishlist_position_idx;
alter table public.ssbu_wishlist_items alter column member_id set not null, drop column discord_id;
create index ssbu_wishlist_position_idx on public.ssbu_wishlist_items(member_id, position);

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------

-- people can read their own wishlists and the wishlist of whoever they are giving to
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
        and e.status in ('finalized', 'completed'))
$$;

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

create function ssbu_private.wishlist_items(mid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(w) - 'member_id' order by w.position, w.created_at, w.id), '[]'::jsonb)
  from public.ssbu_wishlist_items w where w.member_id = mid
$$;

create or replace function ssbu_private.empty_wishlists(eid uuid) returns setof public.ssbu_group_members
language sql stable set search_path = '' as $$
  select m.* from public.ssbu_exchange_participants p
  join public.ssbu_group_members m on m.id = p.member_id
  where p.exchange_id = eid and m.active and m.discord_id is not null
    and not exists (select 1 from public.ssbu_wishlist_items w where w.member_id = m.id)
$$;

-- policy predicates need to run as the signed-in user, every other helper stays private
revoke all on function ssbu_private.can_read_wishlist(uuid, uuid),
  ssbu_private.require_wishlist_owner(uuid, uuid), ssbu_private.wishlist_items(uuid)
  from public, anon, authenticated;
grant execute on function ssbu_private.can_read_wishlist(uuid, uuid) to authenticated, service_role;
create policy ssbu_wishlists_recipient on public.ssbu_wishlist_items for select to authenticated
  using (ssbu_private.can_read_wishlist(member_id, (select auth.uid())));

-- ---------------------------------------------------------------------------------------------
-- Operations
-- replacing a function keeps its grants, so these stay callable only by the service role
-- ---------------------------------------------------------------------------------------------

-- saves the cosmetic display name and avatar and returns the actor's groups and exchanges.
-- own_member_id is null for an owner who isn't in the server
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
        'own_member_id', (select m.id from public.ssbu_group_members m
                          where m.group_id = g.id and m.discord_id = did and m.active),
        'member_count', (select count(*) from public.ssbu_group_members m where m.group_id = g.id and m.active),
        'exchanges', coalesce((select jsonb_agg(to_jsonb(x) order by x.sequence desc)
                               from public.ssbu_exchanges x where x.group_id = g.id), '[]'::jsonb))
        order by g.name)
      from public.ssbu_groups g where ssbu_private.is_member(g.id, actor)), '[]'::jsonb));
end $$;

create or replace function public.ssbu_wishlist(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return ssbu_private.wishlist_items(
    ssbu_private.require_wishlist_owner((payload->>'group_id')::uuid, actor));
end $$;

-- updates an item when payload has an id, otherwise adds a new item at the end of the list
create or replace function public.ssbu_wishlist_save(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare mid uuid; changed int;
begin
  mid := ssbu_private.require_wishlist_owner((payload->>'group_id')::uuid, actor);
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

create or replace function public.ssbu_wishlist_delete(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare mid uuid;
begin
  mid := ssbu_private.require_wishlist_owner((payload->>'group_id')::uuid, actor);
  delete from public.ssbu_wishlist_items where id = (payload->>'id')::uuid and member_id = mid;
  return ssbu_private.wishlist_items(mid);
end $$;

-- `ids` must list every one of the person's items exactly once, in the new order
create or replace function public.ssbu_wishlist_reorder(actor uuid, payload jsonb default '{}') returns jsonb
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
  update public.ssbu_wishlist_items w set position = o.place, updated_at = now()
    from jsonb_array_elements_text(payload->'ids') with ordinality o(id, place)
    where w.id = o.id::uuid and w.member_id = mid;
  return ssbu_private.wishlist_items(mid);
end $$;

-- returns one exchange with only the actor's own match, plan and questions, and draw details for
-- admins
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
      'wishlist', ssbu_private.wishlist_items(r.id))
    into recipient
    from public.ssbu_assignments a join public.ssbu_group_members r on r.id = a.recipient
    where a.exchange_id = eid and a.giver = ownmid and e.status in ('finalized', 'completed');
  return jsonb_build_object(
    'exchange', to_jsonb(e),
    'group_name', (select name from public.ssbu_groups where id = gid),
    'admin', isadmin,
    'own_member_id', ownmid,
    'recipient', recipient,
    'plan', (select jsonb_build_object('wish_id', p.wish_id, 'picked', p.picked, 'wrapped', p.wrapped)
      from public.ssbu_gift_plans p where p.exchange_id = eid and p.giver = ownmid),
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

create or replace function public.ssbu_gift_plan_save(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.ssbu_assignments; wish uuid := (payload->>'wish_id')::uuid;
begin
  a := ssbu_private.own_match((payload->>'exchange_id')::uuid, actor);
  if wish is not null and not exists (
      select 1 from public.ssbu_wishlist_items w where w.id = wish and w.member_id = a.recipient) then
    raise exception 'That wish isn''t on the list anymore. Refresh the page';
  end if;
  insert into public.ssbu_gift_plans(exchange_id, giver, wish_id, picked, wrapped)
    values (a.exchange_id, a.giver, wish, (payload->>'picked')::boolean, (payload->>'wrapped')::boolean)
    on conflict (exchange_id, giver) do update set wish_id = excluded.wish_id, picked = excluded.picked,
      wrapped = excluded.wrapped;
  return '{"saved":true}'::jsonb;
end $$;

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
          'has_wishes', exists (select 1 from public.ssbu_wishlist_items w where w.member_id = m.id))
        order by lower(m.display_name))
      from public.ssbu_exchange_participants p
      join public.ssbu_group_members m on m.id = p.member_id
      where p.exchange_id = eid), '[]'::jsonb),
    'reminded_recently', empty > 0 and recent = empty);
end $$;

-- returns who to DM and marks each of them as reminded, leaving out anyone reminded in the last
-- hour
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
  return jsonb_build_object('people', people,
    'exchange', jsonb_build_object('id', e.id, 'name', e.name, 'group_id', gid));
end $$;

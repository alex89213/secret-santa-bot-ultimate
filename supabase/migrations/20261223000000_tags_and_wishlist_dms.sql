-- Description:  Adds server icons, DMs about wishlist changes and closing the gap when someone
--               leaves a locked-in exchange. Removes gift plans, and hides wishlists from a past
--               Santa.
-- Author:       Alex
-- Dependencies: 20261114000000_ssbu_schema.sql
-- Usage:        npx supabase db push

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

alter table public.ssbu_groups
  -- only the path on Discord's image server is stored, like avatars
  add column icon text check (icon ~ '^icons/[0-9]{17,20}/(a_)?[0-9a-f]+$'),
  -- when names and pictures were last read from Discord
  add column refreshed_at timestamptz;

-- the DM for a new match says that it replaces the old one
alter table public.ssbu_notification_deliveries add column changed boolean not null default false;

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
-- it says who has whom, so browsers can't read it
alter table public.ssbu_wishlist_news enable row level security;
revoke all on public.ssbu_wishlist_news from anon, authenticated;
grant all on public.ssbu_wishlist_news to service_role;

drop function public.ssbu_gift_plan_save(uuid, jsonb);
drop table public.ssbu_gift_plans;

-- ---------------------------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------------------------

-- people can read their own wishlists, and the wishlist of whoever they are giving to until the
-- exchange is done
create or replace function ssbu_private.can_read_wishlist(mid uuid, uid uuid) returns boolean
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
    'exchanges', coalesce((select jsonb_agg(to_jsonb(x) order by x.sequence desc)
                           from public.ssbu_exchanges x where x.group_id = gid), '[]'::jsonb))
    from public.ssbu_groups g where g.id = gid);
end $$;

-- returns one exchange with only the actor's own match and questions, and draw details for admins.
-- the match's wishlist is private again once the exchange is done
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

-- ---------------------------------------------------------------------------------------------
-- Telling a Santa about wishlist changes
-- ---------------------------------------------------------------------------------------------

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

-- updates an item when payload has an id, otherwise adds a new item at the end of the list
create or replace function public.ssbu_wishlist_save(actor uuid, payload jsonb default '{}') returns jsonb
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

create or replace function public.ssbu_wishlist_delete(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare mid uuid;
begin
  mid := ssbu_private.require_wishlist_owner((payload->>'group_id')::uuid, actor);
  perform ssbu_private.note_wishlist_change(mid);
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
  perform ssbu_private.note_wishlist_change(mid);
  update public.ssbu_wishlist_items w set position = o.place, updated_at = now()
    from jsonb_array_elements_text(payload->'ids') with ordinality o(id, place)
    where w.id = o.id::uuid and w.member_id = mid;
  return ssbu_private.wishlist_items(mid);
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

-- saves a question and returns what the server needs to DM the recipient
create or replace function public.ssbu_question_ask(actor uuid, payload jsonb default '{}') returns jsonb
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

-- ---------------------------------------------------------------------------------------------
-- Removing someone after matches are locked in
-- ---------------------------------------------------------------------------------------------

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

-- adds, removes or restores a server member, and only the owner can change roles. removing someone
-- also returns the exchanges with a new match to send
create or replace function public.ssbu_member_save(actor uuid, payload jsonb default '{}') returns jsonb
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

-- ---------------------------------------------------------------------------------------------
-- Keeping names and pictures current with Discord
-- ---------------------------------------------------------------------------------------------

-- adds a server with the owner as its first admin, or returns the existing one if it's already here
create or replace function public.ssbu_activate_group(actor uuid, payload jsonb default '{}') returns jsonb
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

-- ---------------------------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------------------------

revoke all on function ssbu_private.note_wishlist_change(uuid), ssbu_private.close_gaps(uuid)
  from public, anon, authenticated;
do $$
declare fn regprocedure;
begin
  foreach fn in array array['public.ssbu_claim_wishlist_news(uuid)'::regprocedure,
    'public.ssbu_finish_wishlist_news(uuid,uuid,uuid,jsonb)'::regprocedure,
    'public.ssbu_claim_refresh()'::regprocedure, 'public.ssbu_save_refresh(uuid,jsonb,jsonb)'::regprocedure] loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;

-- Description:  Keeps draw restrictions, member access, match notifications and prices consistent.
-- Author:       Alex
-- Dependencies: 20261114000000_ssbu_schema.sql, 20261224000000_keep_apart.sql
-- Usage:        npx supabase db push

-- existing completed exchanges must not have waiting match DMs
update public.ssbu_notification_deliveries d
  set status = 'failed', error_code = case when d.status = 'sending' then 'uncertain_delivery' else 'exchange_completed' end,
    lease_id = null, lease_until = null
  from public.ssbu_exchanges e where e.id = d.exchange_id and e.status = 'completed'
    and d.status in ('pending', 'sending');

-- takes a removed person out of the exchanges they're matched in. whoever had them now gives to the
-- person they had, unless that breaks a draw rule. returns the exchanges with a new DM to send
create or replace function ssbu_private.close_gaps(mid uuid) returns jsonb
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
    -- check only the new match, and don't say which rule or which people it affects
    pairs := jsonb_build_array(jsonb_build_object('giver', santa, 'recipient', target));
    if ssbu_private.matches_apart(e.group_id, pairs) or ssbu_private.hard_repeats(e.id, pairs) > 0 then
      raise exception '% would break a draw rule. Remove access without changing matches instead', e.name;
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
      insert into public.ssbu_notification_deliveries(exchange_id, giver, changed, status, error_code)
        select e.id, santa, told, case when m.active then 'pending' else 'failed' end,
          case when not m.active then 'member_inactive' end
        from public.ssbu_group_members m where m.id = santa;
      notify := notify || to_jsonb(e.id);
    end if;
    select jsonb_agg(jsonb_build_object('giver', giver, 'recipient', recipient)) into pairs
      from public.ssbu_assignments where exchange_id = e.id;
    update public.ssbu_draw_reports set report = ssbu_private.validate_pairs(e.id, pairs), optimal = false where exchange_id = e.id;
    update public.ssbu_exchanges set revision = revision + 1 where id = e.id;
    -- drafts have to be drawn again, since the matches they avoid have changed
    update public.ssbu_groups set revision = revision + 1 where id = e.group_id;
  end loop;
  return notify;
end $$;

-- adds, removes or restores a server member, and only the owner can change roles. removing someone
-- also returns the exchanges with a new match to send, unless `preserve_matches` is set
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
  if not m.active then
    if coalesce((payload->>'preserve_matches')::boolean, false) then
      -- suspend site access and future participation, without changing locked assignments
      -- don't interrupt a DM a worker has already claimed
      perform 1 from public.ssbu_notification_deliveries d
        join public.ssbu_exchanges e on e.id = d.exchange_id
        where d.giver = m.id and e.status = 'finalized' for update of d;
      if exists (select 1 from public.ssbu_notification_deliveries d
          join public.ssbu_exchanges e on e.id = d.exchange_id
          where d.giver = m.id and e.status = 'finalized'
            and d.status = 'sending' and d.lease_until > clock_timestamp()) then
        raise exception 'Matches are being sent right now. Try again in a minute';
      end if;
      update public.ssbu_notification_deliveries d
        set status = 'failed', error_code = case when d.status = 'sending' then 'uncertain_delivery'
          else 'member_inactive' end, lease_id = null, lease_until = null
        from public.ssbu_exchanges e where e.id = d.exchange_id and e.status = 'finalized'
          and d.giver = m.id and d.status in ('pending', 'sending');
    else
      notify := ssbu_private.close_gaps(m.id);
    end if;
  end if;
  return jsonb_build_object('saved', true, 'notify', notify);
end $$;

-- returns one exchange with only the actor's own match and questions, and draw details for admins.
-- once it's done, everyone gets who gave to whom, and the match's wishlist is private again
create or replace function public.ssbu_exchange(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; did text; e public.ssbu_exchanges;
  isadmin boolean; ownmid uuid; recipient jsonb; ready boolean;
begin
  gid := ssbu_private.exchange_group(eid);
  did := ssbu_private.require_member(gid, actor);
  select * into e from public.ssbu_exchanges where id = eid;
  isadmin := ssbu_private.is_admin(gid, actor);
  -- a candidate from before a change to the roster or history must not look ready to lock in
  ready := isadmin and e.status = 'draft' and exists (
    select 1 from ssbu_private.candidates c join public.ssbu_groups g on g.id = gid
    where c.exchange_id = eid and c.revision = e.revision and c.group_revision = g.revision);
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
    'validation', case when isadmin and (e.status <> 'draft' or ready) then
      (select to_jsonb(r) - 'exchange_id' from public.ssbu_draw_reports r where r.exchange_id = eid) end,
    'candidate_available', ready,
    'deliveries', case when isadmin then coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'giver', d.giver,
        'status', d.status, 'attempts', d.attempts, 'error_code', d.error_code, 'sent_at', d.sent_at)
        order by d.created_at, d.id)
      from public.ssbu_notification_deliveries d where d.exchange_id = eid), '[]'::jsonb) else '[]'::jsonb end);
end $$;

-- marks a locked-in exchange as done, and cancels its match DMs that weren't sent
create or replace function public.ssbu_exchange_status(actor uuid, payload jsonb default '{}') returns jsonb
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
  -- serialize with delivery claims. a DM already on its way can't be recalled
  perform 1 from public.ssbu_notification_deliveries where exchange_id = eid for update;
  if exists (select 1 from public.ssbu_notification_deliveries where exchange_id = eid
      and status = 'sending' and lease_until > clock_timestamp()) then
    raise exception 'Matches are being sent right now. Try again in a minute';
  end if;
  update public.ssbu_notification_deliveries set status = 'failed',
    error_code = case when status = 'sending' then 'uncertain_delivery' else 'exchange_completed' end,
    lease_id = null, lease_until = null
    where exchange_id = eid and status in ('pending', 'sending');
  update public.ssbu_exchanges set status = 'completed', revision = revision + 1 where id = eid;
  return '{"saved":true}'::jsonb;
end $$;

-- queues one DM per giver, and running it twice adds nothing new
create or replace function public.ssbu_notifications_queue(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid; e public.ssbu_exchanges;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  select * into e from public.ssbu_exchanges where id = eid;
  if e.status <> 'finalized' or e.historical then
    raise exception 'Only a locked-in, unfinished exchange can send matches';
  end if;
  insert into public.ssbu_notification_deliveries(exchange_id, giver, status, error_code)
    select eid, a.giver, case when m.active then 'pending' else 'failed' end,
      case when not m.active then 'member_inactive' end
    from public.ssbu_assignments a join public.ssbu_group_members m on m.id = a.giver
    where a.exchange_id = eid on conflict do nothing;
  return '{"queued":true}'::jsonb;
end $$;

-- puts failed DMs back in the queue with a fresh attempt limit, only for people with access
create or replace function public.ssbu_notifications_retry(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid := (payload->>'exchange_id')::uuid; gid uuid;
begin
  gid := ssbu_private.exchange_group(eid);
  perform ssbu_private.require_admin(gid, actor);
  perform 1 from public.ssbu_groups where id = gid for update;
  if not exists (select 1 from public.ssbu_exchanges where id = eid and status = 'finalized' and not historical) then
    raise exception 'Only a locked-in, unfinished exchange can send matches';
  end if;
  if coalesce((payload->>'acknowledge')::boolean, false) <> true then
    raise exception 'Acknowledge that uncertain deliveries may duplicate a message';
  end if;
  update public.ssbu_notification_deliveries
    set status = 'pending', attempts = 0, error_code = null, next_attempt_at = now(), lease_id = null, lease_until = null
    where exchange_id = eid and status = 'failed'
      and exists (select 1 from public.ssbu_group_members m
                  where m.id = giver and m.active);
  return '{"queued":true}'::jsonb;
end $$;

-- claims the next waiting DM with a two-minute lease and returns what the message needs
create or replace function public.ssbu_claim_delivery(eid uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.ssbu_notification_deliveries; result jsonb;
begin
  -- an expired lease means the send may or may not have happened, so never resend it silently
  update public.ssbu_notification_deliveries set status = 'failed', error_code = 'uncertain_delivery',
      lease_id = null, lease_until = null
    where status = 'sending' and lease_until < now() and (eid is null or exchange_id = eid);
  select * into d from public.ssbu_notification_deliveries
    where status = 'pending' and next_attempt_at <= now() and attempts < 10 and (eid is null or exchange_id = eid)
      and exists (select 1 from public.ssbu_exchanges e where e.id = exchange_id and e.status = 'finalized')
      and exists (select 1 from public.ssbu_group_members m where m.id = giver and m.active)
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

-- claims the next unsent changes to the actor's wishlists, or to anyone's when actor is null. the
-- lease keeps two requests from sending the same DM
create or replace function public.ssbu_claim_wishlist_news(actor uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n public.ssbu_wishlist_news; did text := ssbu_private.discord_id(actor);
begin
  select w.* into n from public.ssbu_wishlist_news w
    join public.ssbu_assignments a on a.exchange_id = w.exchange_id and a.giver = w.giver
    join public.ssbu_exchanges e on e.id = w.exchange_id
    join public.ssbu_group_members g on g.id = a.giver
    join public.ssbu_group_members r on r.id = a.recipient
    where w.version > w.sent_version and (w.lease_until is null or w.lease_until < now())
      and g.active and r.active and e.status = 'finalized' and (actor is null or r.discord_id = did)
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

-- older prices have no recorded currency. don't guess it from a later exchange
alter table public.ssbu_wishlist_items add column price_currency text
  check (price_currency is null or (price is not null and price_currency ~ '^[A-Z]{3}$'));

-- updates an item when payload has an id, otherwise adds a new item at the end of the list
create or replace function public.ssbu_wishlist_save(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare mid uuid; changed int;
begin
  mid := ssbu_private.require_wishlist_owner((payload->>'group_id')::uuid, actor);
  perform ssbu_private.note_wishlist_change(mid);
  if payload ? 'id' then
    update public.ssbu_wishlist_items set title = payload->>'title', description = coalesce(payload->>'description', ''),
      url = nullif(payload->>'url', ''), price = (payload->>'price')::numeric,
      price_currency = case when payload->>'price' is null then null
        when payload ? 'price_currency' then payload->>'price_currency' else price_currency end,
      updated_at = now()
      where id = (payload->>'id')::uuid and member_id = mid;
    get diagnostics changed = row_count;
    if changed <> 1 then raise exception 'Wishlist item not found' using errcode = '42501'; end if;
  else
    -- lock the person's place in the server so two adds can't take the same position
    perform 1 from public.ssbu_group_members where id = mid for update;
    if (select count(*) from public.ssbu_wishlist_items where member_id = mid) >= 100 then
      raise exception 'Wishlist limit reached';
    end if;
    insert into public.ssbu_wishlist_items(member_id, title, description, url, price, price_currency, position)
      values (mid, payload->>'title', coalesce(payload->>'description', ''), nullif(payload->>'url', ''),
        (payload->>'price')::numeric,
        case when payload->>'price' is not null then payload->>'price_currency' end,
        coalesce((select max(position) from public.ssbu_wishlist_items where member_id = mid), 0) + 1);
  end if;
  return ssbu_private.wishlist_items(mid);
end $$;

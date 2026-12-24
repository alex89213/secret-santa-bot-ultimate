-- Description:  Keeps locked matches immutable when a person loses access to the site.
-- Author:       Alex
-- Dependencies: 20261224140000_review_hardening.sql
-- Usage:        npx supabase db push

-- waiting DMs for people who lost access before this update can't be sent
update public.ssbu_notification_deliveries d set status = 'failed', error_code = 'member_inactive'
  from public.ssbu_group_members m, public.ssbu_exchanges e
  where m.id = d.giver and not m.active and e.id = d.exchange_id and e.status = 'finalized'
    and d.status = 'pending';

-- removing access takes people out of drafts, but never changes a locked circle
create or replace function public.ssbu_member_save(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid := (payload->>'group_id')::uuid; isowner boolean; m public.ssbu_group_members;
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
    -- removing access must not change a locked circle, even if a DM is in flight
    perform 1 from public.ssbu_notification_deliveries d
      join public.ssbu_exchanges e on e.id = d.exchange_id
      where d.giver = m.id and e.status = 'finalized' for update of d;
    update public.ssbu_notification_deliveries d
      set status = 'failed', error_code = case when d.status = 'sending' then 'uncertain_delivery'
        else 'member_inactive' end, lease_id = null, lease_until = null
      from public.ssbu_exchanges e where e.id = d.exchange_id and e.status = 'finalized'
        and d.giver = m.id and (d.status = 'pending' or
          (d.status = 'sending' and d.lease_until <= clock_timestamp()));
  end if;
  -- older versions of the site expect a list of changed matches, which is always empty
  return '{"saved":true,"notify":[]}'::jsonb;
end $$;

-- nothing calls this anymore. a locked circle is only removed by deleting its exchange
drop function ssbu_private.close_gaps(uuid);

-- saves a send result, but only for the worker that still holds the lease
create or replace function public.ssbu_finish_delivery(did uuid, lease uuid, outcome jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare changed int; accessible boolean;
begin
  -- lock the member before the delivery, in the same order as access removal. a DM already
  -- claimed may finish, but it must not be put back in the queue after access is removed
  select m.active into accessible from public.ssbu_notification_deliveries d
    join public.ssbu_group_members m on m.id = d.giver
    where d.id = did for share of m;
  if outcome->>'status' = 'pending' and not coalesce(accessible, false) then
    outcome := outcome || '{"status":"failed","error_code":"member_inactive"}'::jsonb;
  end if;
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

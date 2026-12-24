-- Description:  Shows everyone in the server who gave to whom once an exchange is marked done, with
--               the person's own matches from earlier years.
-- Author:       Alex
-- Dependencies: 20261114000000_ssbu_schema.sql
-- Usage:        npx supabase db push

-- returns just enough of a person to show their picture and name, or null when `mid` is null
create function ssbu_private.face(mid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('display_name', m.display_name, 'avatar', ssbu_private.member_avatar(m))
  from public.ssbu_group_members m where m.id = mid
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

-- returns one exchange with only the actor's own match and questions, and draw details for admins.
-- once it's done, everyone gets who gave to whom, and the match's wishlist is private again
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

revoke all on function ssbu_private.face(uuid), ssbu_private.recap(public.ssbu_exchanges, uuid)
  from public, anon, authenticated;

-- Description:  Lets admins change an exchange's name, budget and repeat rule after creating it.
-- Author:       Alex
-- Dependencies: 20261114000000_ssbu_schema.sql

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

-- new functions are executable by everyone by default, so lock this one down to the server
revoke all on function public.ssbu_exchange_settings(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ssbu_exchange_settings(uuid, jsonb) to service_role;

-- Description:  Lets an admin show who gave to one person at a time on the party page.
-- Author:       Alex
-- Dependencies: 20261221000000_servers_avatars_reminders.sql
-- Usage:        npx supabase db push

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
revoke all on function public.ssbu_party_reveal(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ssbu_party_reveal(uuid, jsonb) to service_role;

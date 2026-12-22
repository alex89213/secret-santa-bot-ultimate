-- Description:  Adds a date and place to exchanges, each giver's private gift plan, and anonymous
--               questions from a giver to the person they're giving to.
-- Author:       Alex
-- Dependencies: 20261221000000_servers_avatars_reminders.sql
-- Usage:        npx supabase db push

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

-- the date and time are what a wall clock at the party shows, so they have no time zone
alter table public.ssbu_exchanges
  add column opens_on date,
  add column opens_at time,
  add column place text check (length(place) between 1 and 100),
  add constraint ssbu_exchanges_time_needs_date check (opens_at is null or opens_on is not null);

-- what a giver has done so far, visible to nobody else
create table public.ssbu_gift_plans (
  exchange_id uuid not null,
  giver uuid not null,
  -- the wish they're getting, or null for a gift that isn't on the list
  wish_id uuid references public.ssbu_wishlist_items(id) on delete set null,
  picked boolean not null default false,
  wrapped boolean not null default false,
  primary key (exchange_id, giver),
  foreign key (exchange_id, giver)
    references public.ssbu_assignments(exchange_id, giver) on delete cascade
);
create index ssbu_gift_plans_wish_idx on public.ssbu_gift_plans(wish_id);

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

-- both tables can give away who has whom, so browsers can't read them, not even their own rows
alter table public.ssbu_gift_plans enable row level security;
alter table public.ssbu_questions enable row level security;
revoke all on public.ssbu_gift_plans, public.ssbu_questions from anon, authenticated;
grant all on public.ssbu_gift_plans, public.ssbu_questions to service_role;

-- ---------------------------------------------------------------------------------------------
-- Date and place
-- ---------------------------------------------------------------------------------------------

-- new exchanges go last in the group's order
create or replace function public.ssbu_exchange_create(actor uuid, payload jsonb default '{}') returns jsonb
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

-- ---------------------------------------------------------------------------------------------
-- A giver's own match
-- ---------------------------------------------------------------------------------------------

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

create function public.ssbu_gift_plan_save(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.ssbu_assignments; wish uuid := (payload->>'wish_id')::uuid;
begin
  a := ssbu_private.own_match((payload->>'exchange_id')::uuid, actor);
  if wish is not null and not exists (
      select 1 from public.ssbu_wishlist_items w join public.ssbu_group_members r on r.discord_id = w.discord_id
      where w.id = wish and r.id = a.recipient) then
    raise exception 'That wish isn''t on the list anymore. Refresh the page';
  end if;
  insert into public.ssbu_gift_plans(exchange_id, giver, wish_id, picked, wrapped)
    values (a.exchange_id, a.giver, wish, (payload->>'picked')::boolean, (payload->>'wrapped')::boolean)
    on conflict (exchange_id, giver) do update set wish_id = excluded.wish_id, picked = excluded.picked,
      wrapped = excluded.wrapped;
  return '{"saved":true}'::jsonb;
end $$;

-- returns one exchange with only the actor's own match, plan and questions, and draw details for admins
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

-- ---------------------------------------------------------------------------------------------
-- Questions
-- ---------------------------------------------------------------------------------------------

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
    'exchange', jsonb_build_object('id', e.id, 'name', e.name));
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

-- saves an answer and returns who to tell. the server must never pass that on to the person answering
create function ssbu_private.answer_question(did text, qid uuid, reply text) returns jsonb
language plpgsql set search_path = '' as $$
declare q public.ssbu_questions; e public.ssbu_exchanges; santa text;
begin
  -- the same message for a wrong id and someone else's question, so ids can't be probed
  select x.* into q from public.ssbu_questions x
    join public.ssbu_assignments a on a.exchange_id = x.exchange_id and a.giver = x.giver
    join public.ssbu_group_members r on r.id = a.recipient
    where x.id = qid and r.discord_id = did and r.active
    for update of x;
  if q.id is null then raise exception 'That question isn''t open anymore'; end if;
  select * into e from public.ssbu_exchanges where id = q.exchange_id;
  if e.status <> 'finalized' then raise exception 'That question isn''t open anymore'; end if;
  if q.answer is not null then raise exception 'You already answered this question'; end if;
  update public.ssbu_questions set answer = reply, answered_at = now() where id = qid;
  select m.discord_id into santa from public.ssbu_group_members m where m.id = q.giver and m.active;
  return jsonb_build_object('question', q.question, 'answer', reply, 'santa_discord_id', santa,
    'recipient_discord_id', did, 'exchange', jsonb_build_object('id', e.id, 'name', e.name));
end $$;

create function public.ssbu_question_answer(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return ssbu_private.answer_question(ssbu_private.require_actor(actor), (payload->>'question_id')::uuid,
    payload->>'answer');
end $$;

-- the next two are for buttons pressed in Discord, where the server has checked Discord's signature
-- and the person may never have signed in here

-- returns null when the question is closed or belongs to someone else
create function public.ssbu_discord_question(did text, qid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('question', q.question, 'answered', q.answer is not null)
  from public.ssbu_questions q
  join public.ssbu_assignments a on a.exchange_id = q.exchange_id and a.giver = q.giver
  join public.ssbu_group_members r on r.id = a.recipient
  join public.ssbu_exchanges e on e.id = q.exchange_id
  where q.id = qid and r.discord_id = did and r.active and e.status = 'finalized'
$$;

create function public.ssbu_discord_answer(did text, qid uuid, reply text) returns jsonb
language sql security definer set search_path = '' as $$
  select ssbu_private.answer_question(did, qid, reply)
$$;

-- ---------------------------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------------------------

revoke all on function ssbu_private.own_match(uuid, uuid), ssbu_private.answer_question(text, uuid, text)
  from public, anon, authenticated;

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

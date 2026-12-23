-- Description:  Removes answering questions from inside Discord. The site is the one place to answer.
-- Author:       Alex
-- Dependencies: 20261223000000_home_and_questions.sql
drop function public.ssbu_discord_question(text, uuid);
drop function public.ssbu_discord_answer(text, uuid, text);

-- the answer has one way in now, so it doesn't need a shared helper
create or replace function public.ssbu_question_answer(actor uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare did text; reply text := payload->>'answer'; q public.ssbu_questions; e public.ssbu_exchanges; santa text;
begin
  did := ssbu_private.require_actor(actor);
  -- the same message for a wrong id and someone else's question, so ids can't be probed
  select x.* into q from public.ssbu_questions x
    join public.ssbu_assignments a on a.exchange_id = x.exchange_id and a.giver = x.giver
    join public.ssbu_group_members r on r.id = a.recipient
    where x.id = (payload->>'question_id')::uuid and r.discord_id = did and r.active
    for update of x;
  if q.id is null then raise exception 'That question isn''t open anymore'; end if;
  select * into e from public.ssbu_exchanges where id = q.exchange_id;
  if e.status <> 'finalized' then raise exception 'That question isn''t open anymore'; end if;
  if q.answer is not null then raise exception 'You already answered this question'; end if;
  update public.ssbu_questions set answer = reply, answered_at = now() where id = q.id;
  select m.discord_id into santa from public.ssbu_group_members m where m.id = q.giver and m.active;
  return jsonb_build_object('question', q.question, 'answer', reply, 'santa_discord_id', santa,
    'recipient_discord_id', did, 'exchange', jsonb_build_object('id', e.id, 'name', e.name));
end $$;
drop function ssbu_private.answer_question(text, uuid, text);

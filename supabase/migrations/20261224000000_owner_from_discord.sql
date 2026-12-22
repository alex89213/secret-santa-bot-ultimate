-- Description:  Removes the setup secret's rate limit. The site's owner is now whoever owns the
--               Discord bot, checked by the server before it calls ssbu_claim_owner.
-- Author:       Alex
-- Dependencies: 20261114000000_ssbu_schema.sql
drop function public.ssbu_setup_attempt(uuid, jsonb);

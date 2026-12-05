-- Reader for the OpenRouter key, the fallback for speech when CAIMEX can't serve it.
-- The key itself lives in private.secrets under the name OPENROUTER_API_KEY and is only read by edge functions.
-- Insert it from the SQL editor, never from the repo:
--   insert into private.secrets (name, value) values ('OPENROUTER_API_KEY', '<key>');
create or replace function public.openrouter_key()
returns text
language sql
stable security definer
set search_path to 'private'
as $$ select value from private.secrets where name = 'OPENROUTER_API_KEY' $$;

revoke execute on function public.openrouter_key() from public, anon, authenticated;
grant execute on function public.openrouter_key() to service_role;

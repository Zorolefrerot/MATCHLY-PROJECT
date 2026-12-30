alter function public.create_family_invitation(uuid, text, text, integer) set search_path = public, extensions, pg_temp;
alter function public.get_family_invitation(text) set search_path = public, extensions, pg_temp;
alter function public.accept_family_invitation(text) set search_path = public, extensions, pg_temp;
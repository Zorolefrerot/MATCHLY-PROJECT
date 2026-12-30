alter table public.families drop column if exists invite_code;
drop function if exists public.join_family_by_code(text);
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, email, full_name, first_name, last_name, avatar_url)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''), coalesce(new.raw_user_meta_data ->> 'first_name', ''), coalesce(new.raw_user_meta_data ->> 'last_name', ''), new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;
do $$
declare table_name text;
begin
  foreach table_name in array array['profiles', 'families', 'conversations', 'tasks'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', table_name);
    execute format('create trigger set_updated_at before update on public.%I for each row execute procedure public.set_updated_at()', table_name);
  end loop;
end;
$$;
create or replace function public.create_family(p_family_name text, p_first_name text default '', p_last_name text default '')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare new_family uuid; new_conversation uuid;
begin
  if auth.uid() is null then raise exception 'Authentification requise'; end if;
  if char_length(trim(p_family_name)) < 2 then raise exception 'Nom de famille trop court'; end if;
  insert into public.families (name, owner_id) values (trim(p_family_name), auth.uid()) returning id into new_family;
  insert into public.family_members (family_id, user_id, role) values (new_family, auth.uid(), 'admin');
  update public.profiles set first_name = coalesce(nullif(p_first_name, ''), first_name), last_name = coalesce(nullif(p_last_name, ''), last_name), full_name = trim(concat_ws(' ', nullif(p_first_name, ''), nullif(p_last_name, ''))) where id = auth.uid();
  insert into public.roles (family_id, name, description, permissions) values
    (new_family, 'Administrateur', 'Gestion complète de la famille', '["members","invitations","places","events","audit"]'::jsonb),
    (new_family, 'Responsable', 'Gestion des événements et des membres', '["members","places","events"]'::jsonb),
    (new_family, 'Membre', 'Accès aux espaces partagés', '["messages","events","tasks"]'::jsonb),
    (new_family, 'Compte enfant', 'Accès adapté avec permissions parentales', '["messages","events"]'::jsonb);
  insert into public.permissions (family_id, key, description) values
    (new_family, 'messages', 'Envoyer et lire les messages familiaux'),
    (new_family, 'location', 'Partager sa position avec consentement'),
    (new_family, 'events', 'Créer des événements familiaux'),
    (new_family, 'audit', 'Consulter le journal d’audit');
  insert into public.conversations (family_id, type, name, created_by) values (new_family, 'family', 'Famille', auth.uid()) returning id into new_conversation;
  insert into public.conversation_members (conversation_id, user_id) values (new_conversation, auth.uid());
  insert into public.shopping_lists (family_id, name, created_by) values (new_family, 'Courses de la famille', auth.uid());
  insert into public.audit_logs (family_id, actor_id, action, entity_type, entity_id) values (new_family, auth.uid(), 'family.created', 'family', new_family::text);
  return new_family;
end;
$$;
create or replace function public.add_member_to_family_conversation(target_family uuid, target_user uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Authentification requise'; end if;
  if not exists (select 1 from public.family_members fm where fm.family_id = target_family and fm.user_id = target_user and fm.status = 'active') then raise exception 'Le membre cible doit être actif dans cette famille'; end if;
  if target_user = auth.uid() then
    if not public.is_family_member(target_family) then raise exception 'Membre de la famille requis'; end if;
  elsif not public.is_family_manager(target_family) then raise exception 'Rights manager required'; end if;
  insert into public.conversation_members (conversation_id, user_id)
  select c.id, target_user from public.conversations c where c.family_id = target_family and c.type = 'family' on conflict do nothing;
end;
$$;
create or replace function public.create_family_invitation(target_family uuid, invite_email text default null, invite_role text default 'member', valid_minutes integer default 10080)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare raw_token text; new_invitation uuid;
begin
  if not public.is_family_manager(target_family) then raise exception 'Rights manager required'; end if;
  if invite_role not in ('admin', 'manager', 'member', 'child') then raise exception 'Role invalide'; end if;
  if invite_role in ('admin', 'manager') and not public.is_family_admin(target_family) then raise exception 'Seul un administrateur peut attribuer ce rôle'; end if;
  if valid_minutes < 5 or valid_minutes > 10080 then raise exception 'Validité invalide'; end if;
  raw_token := encode(gen_random_bytes(32), 'hex');
  insert into public.invitations (family_id, email, token_hash, role, invited_by, expires_at) values (target_family, nullif(lower(trim(invite_email)), ''), encode(digest(raw_token, 'sha256'), 'hex'), invite_role, auth.uid(), now() + make_interval(mins => valid_minutes)) returning id into new_invitation;
  insert into public.audit_logs (family_id, actor_id, action, entity_type, entity_id) values (target_family, auth.uid(), 'invitation.created', 'invitation', new_invitation::text);
  return raw_token;
end;
$$;
create or replace function public.get_family_invitation(invite_token text)
returns table(family_name text, role text, expires_at timestamptz, valid boolean) language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if invite_token is null or char_length(invite_token) < 32 then return; end if;
  return query select f.name, i.role, i.expires_at, (i.accepted_at is null and i.expires_at > now()) from public.invitations i join public.families f on f.id = i.family_id where i.token_hash = encode(digest(invite_token, 'sha256'), 'hex');
end;
$$;
create or replace function public.accept_family_invitation(invite_token text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare invited public.invitations%rowtype; target_family uuid;
begin
  if auth.uid() is null then raise exception 'Authentification requise'; end if;
  if invite_token is null or char_length(invite_token) < 32 then raise exception 'Invitation invalide'; end if;
  select * into invited from public.invitations where token_hash = encode(digest(invite_token, 'sha256'), 'hex') for update;
  if invited.id is null or invited.accepted_at is not null or invited.expires_at <= now() then raise exception 'Invitation invalide ou expirée'; end if;
  if invited.email is not null and lower(invited.email) <> lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception 'Cette invitation est réservée à une autre adresse'; end if;
  target_family := invited.family_id;
  if exists (select 1 from public.family_members fm where fm.family_id = target_family and fm.user_id = auth.uid()) then raise exception 'Vous êtes déjà membre de cette famille'; end if;
  insert into public.family_members (family_id, user_id, role) values (target_family, auth.uid(), invited.role);
  update public.invitations set accepted_at = now() where id = invited.id;
  perform public.add_member_to_family_conversation(target_family, auth.uid());
  insert into public.audit_logs (family_id, actor_id, action, entity_type, entity_id) values (target_family, auth.uid(), 'member.joined', 'family_member', auth.uid()::text);
  return target_family;
end;
$$;
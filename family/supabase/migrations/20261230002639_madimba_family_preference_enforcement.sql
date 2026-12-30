create or replace function public.protect_family_member_fields()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.id <> old.id or new.family_id <> old.family_id or new.user_id <> old.user_id or new.joined_at <> old.joined_at then raise exception 'L’identité et l’ancienneté du membre sont immuables'; end if;
  if new.user_id = auth.uid() and (new.role <> old.role or new.status <> old.status) then raise exception 'Vous ne pouvez pas modifier votre propre rôle ou suspension'; end if;
  return new;
end;
$$;
create policy "family members update own last active" on public.family_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create or replace function public.create_private_conversation(other_user uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare target_family uuid; new_conversation uuid; existing_conversation uuid;
begin
  if auth.uid() is null or other_user = auth.uid() then raise exception 'Conversation invalide'; end if;
  select fm.family_id into target_family from public.family_members fm
  join public.family_members other on other.family_id = fm.family_id
  where fm.user_id = auth.uid() and other.user_id = other_user and fm.status = 'active' and other.status = 'active' limit 1;
  if target_family is null then raise exception 'Les membres ne partagent pas une famille'; end if;
  if exists (select 1 from public.profiles p where p.id = other_user and coalesce((p.privacy_settings ->> 'allow_messages')::boolean, true) = false) then raise exception 'Ce membre n’accepte pas les messages privés'; end if;
  select c.id into existing_conversation from public.conversations c
  where c.family_id = target_family and c.type = 'private'
    and exists (select 1 from public.conversation_members cm where cm.conversation_id = c.id and cm.user_id = auth.uid())
    and exists (select 1 from public.conversation_members cm where cm.conversation_id = c.id and cm.user_id = other_user)
    and (select count(*) from public.conversation_members cm where cm.conversation_id = c.id) = 2 limit 1;
  if existing_conversation is not null then return existing_conversation; end if;
  insert into public.conversations (family_id, type, created_by) values (target_family, 'private', auth.uid()) returning id into new_conversation;
  insert into public.conversation_members (conversation_id, user_id) values (new_conversation, auth.uid()), (new_conversation, other_user);
  return new_conversation;
end;
$$;
create or replace function public.enforce_notification_preferences()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare allowed boolean;
begin
  if new.type = 'message' then
    allowed := coalesce((select (p.notification_preferences ->> 'messages')::boolean from public.profiles p where p.id = new.user_id), true);
  elsif new.type = 'call' then
    allowed := coalesce((select (p.notification_preferences ->> 'calls')::boolean from public.profiles p where p.id = new.user_id), true);
  elsif new.type = 'sos' then
    allowed := coalesce((select (p.notification_preferences ->> 'sos')::boolean from public.profiles p where p.id = new.user_id), true);
  elsif new.type in ('event', 'presence') then
    allowed := coalesce((select (p.notification_preferences ->> 'events')::boolean from public.profiles p where p.id = new.user_id), true);
  else
    allowed := true;
  end if;
  if not allowed then return null; end if;
  return new;
end;
$$;
drop trigger if exists notifications_preferences on public.notifications;
create trigger notifications_preferences before insert on public.notifications for each row execute procedure public.enforce_notification_preferences();
revoke all on function public.enforce_notification_preferences() from public, anon, authenticated;
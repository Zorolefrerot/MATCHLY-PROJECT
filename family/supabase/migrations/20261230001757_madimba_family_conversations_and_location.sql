create or replace function public.can_view_location_share(target_share uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.location_shares ls
    where ls.id = target_share and (
      ls.user_id = auth.uid()
      or (ls.active and ls.expires_at > now() and (
        (ls.visible_to_all and public.is_family_member(ls.family_id))
        or exists (select 1 from public.location_share_recipients lsr where lsr.location_share_id = ls.id and lsr.user_id = auth.uid())
      ))
    )
  );
$$;
create or replace function public.create_private_conversation(other_user uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare target_family uuid; new_conversation uuid; existing_conversation uuid;
begin
  if auth.uid() is null or other_user = auth.uid() then raise exception 'Conversation invalide'; end if;
  select fm.family_id into target_family from public.family_members fm
  join public.family_members other on other.family_id = fm.family_id
  where fm.user_id = auth.uid() and other.user_id = other_user and fm.status = 'active' and other.status = 'active' limit 1;
  if target_family is null then raise exception 'Les membres ne partagent pas une famille'; end if;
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
create or replace function public.create_group_conversation(target_family uuid, group_name text, member_ids uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare new_conversation uuid; member uuid;
begin
  if not public.is_family_member(target_family) then raise exception 'Membre de la famille requis'; end if;
  if char_length(trim(group_name)) < 2 or char_length(trim(group_name)) > 100 then raise exception 'Nom de groupe invalide'; end if;
  insert into public.conversations (family_id, type, name, created_by) values (target_family, 'group', trim(group_name), auth.uid()) returning id into new_conversation;
  insert into public.conversation_members (conversation_id, user_id) values (new_conversation, auth.uid());
  foreach member in array coalesce(member_ids, '{}') loop
    if member is not null and exists (select 1 from public.family_members fm where fm.family_id = target_family and fm.user_id = member and fm.status = 'active') then
      insert into public.conversation_members (conversation_id, user_id) values (new_conversation, member) on conflict do nothing;
    end if;
  end loop;
  return new_conversation;
end;
$$;
create or replace function public.share_location(target_family uuid, lat double precision, lng double precision, accuracy_value double precision default null, duration_minutes integer default 60, all_family boolean default false, recipient_ids uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare new_share uuid; recipient uuid;
begin
  if not public.is_family_member(target_family) then raise exception 'Membre de la famille requis'; end if;
  if lat is null or lng is null or lat::text in ('NaN', 'Infinity', '-Infinity') or lng::text in ('NaN', 'Infinity', '-Infinity') then raise exception 'Coordonnées invalides'; end if;
  if lat < -90 or lat > 90 or lng < -180 or lng > 180 then raise exception 'Coordonnées invalides'; end if;
  if accuracy_value is not null and (accuracy_value < 0 or accuracy_value::text in ('NaN', 'Infinity', '-Infinity')) then raise exception 'Précision invalide'; end if;
  if duration_minutes < 5 or duration_minutes > 1440 then raise exception 'Durée de partage invalide'; end if;
  insert into public.location_shares (family_id, user_id, latitude, longitude, accuracy_m, active, visible_to_all, expires_at)
  values (target_family, auth.uid(), lat, lng, accuracy_value, true, all_family, now() + make_interval(mins => duration_minutes))
  on conflict (family_id, user_id) do update set latitude = excluded.latitude, longitude = excluded.longitude, accuracy_m = excluded.accuracy_m,
    active = true, visible_to_all = excluded.visible_to_all, shared_at = now(), expires_at = excluded.expires_at
  returning id into new_share;
  delete from public.location_share_recipients where location_share_id = new_share;
  foreach recipient in array coalesce(recipient_ids, '{}') loop
    if recipient <> auth.uid() and exists (select 1 from public.family_members fm where fm.family_id = target_family and fm.user_id = recipient and fm.status = 'active') then
      insert into public.location_share_recipients (location_share_id, user_id) values (new_share, recipient) on conflict do nothing;
    end if;
  end loop;
  insert into public.location_history (share_id, family_id, user_id, latitude, longitude, accuracy_m) values (new_share, target_family, auth.uid(), lat, lng, accuracy_value);
  insert into public.audit_logs (family_id, actor_id, action, entity_type, entity_id) values (target_family, auth.uid(), 'location.shared', 'location_share', new_share::text);
  return new_share;
end;
$$;
create or replace function public.stop_location_sharing(target_family uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_family_member(target_family) then raise exception 'Membre de la famille requis'; end if;
  update public.location_shares set active = false, expires_at = now() where family_id = target_family and user_id = auth.uid();
  delete from public.location_share_recipients lsr using public.location_shares ls where ls.id = lsr.location_share_id and ls.family_id = target_family and ls.user_id = auth.uid();
end;
$$;
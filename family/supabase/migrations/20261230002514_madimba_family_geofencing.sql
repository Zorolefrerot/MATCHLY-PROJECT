alter table public.geofence_events add column if not exists share_id uuid references public.location_shares(id) on delete cascade;
drop policy if exists "geofence readable by family" on public.geofence_events;
drop policy if exists "geofence owner insert" on public.geofence_events;
create policy "geofence visible when authorized" on public.geofence_events for select to authenticated using (auth.uid() = user_id or (share_id is not null and public.can_view_location_share(share_id)));
create or replace function public.share_location(target_family uuid, lat double precision, lng double precision, accuracy_value double precision default null, duration_minutes integer default 60, all_family boolean default false, recipient_ids uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  new_share uuid;
  recipient uuid;
  previous_place uuid;
  current_place uuid;
  current_kind text;
  place_row record;
  distance double precision;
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
  select ps.place_id into previous_place from public.presence_status ps where ps.family_id = target_family and ps.user_id = auth.uid();
  current_place := null;
  current_kind := null;
  for place_row in select fp.id, fp.kind, fp.latitude, fp.longitude, fp.radius_meters from public.family_places fp where fp.family_id = target_family and fp.latitude is not null and fp.longitude is not null loop
    distance := 6371000 * 2 * asin(sqrt(least(1,
      power(sin(radians(lat - place_row.latitude) / 2), 2) +
      cos(radians(place_row.latitude)) * cos(radians(lat)) * power(sin(radians(lng - place_row.longitude) / 2), 2)
    )));
    if distance <= place_row.radius_meters then
      current_place := place_row.id;
      current_kind := case when place_row.kind = 'other' then 'custom' else place_row.kind end;
      exit;
    end if;
  end loop;
  insert into public.presence_status (family_id, user_id, physical_status, internet_status, place_id, custom_place, updated_at)
  values (target_family, auth.uid(), coalesce(current_kind, case when previous_place is not null then 'away' else 'unknown' end), 'online', current_place, null, now())
  on conflict (family_id, user_id) do update set physical_status = excluded.physical_status, internet_status = 'online', place_id = excluded.place_id, custom_place = null, updated_at = now();
  if current_place is distinct from previous_place then
    if previous_place is not null and exists (select 1 from public.family_places fp where fp.id = previous_place) then
      insert into public.geofence_events (family_id, user_id, place_id, event_type, occurred_at, share_id) values (target_family, auth.uid(), previous_place, 'exit', now(), new_share);
    end if;
    if current_place is not null then
      insert into public.geofence_events (family_id, user_id, place_id, event_type, occurred_at, share_id) values (target_family, auth.uid(), current_place, 'enter', now(), new_share);
    end if;
    if current_place is not null or previous_place is not null then
      for recipient in select fm.user_id from public.family_members fm where fm.family_id = target_family and fm.user_id <> auth.uid() and fm.status = 'active' and (all_family or exists (select 1 from public.location_share_recipients lsr where lsr.location_share_id = new_share and lsr.user_id = fm.user_id)) loop
        insert into public.notifications (family_id, user_id, type, title, body, link, data) values
          (target_family, recipient, 'presence', 'Présence familiale', 'La présence d’un membre a changé sur un lieu familial.', '/map', jsonb_build_object('user_id', auth.uid(), 'share_id', new_share));
      end loop;
    end if;
  end if;
  insert into public.audit_logs (family_id, actor_id, action, entity_type, entity_id) values (target_family, auth.uid(), 'location.shared', 'location_share', new_share::text);
  return new_share;
end;
$$;
do $$ begin alter publication supabase_realtime add table public.geofence_events; exception when duplicate_object then null; end $$;
alter table public.geofence_events replica identity full;
grant execute on function public.share_location(uuid, double precision, double precision, double precision, integer, boolean, uuid[]) to authenticated;
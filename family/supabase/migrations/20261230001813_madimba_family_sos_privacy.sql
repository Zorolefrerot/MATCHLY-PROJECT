alter table public.emergency_alerts drop column if exists latitude, drop column if exists longitude, drop column if exists accuracy_m;
create table if not exists public.emergency_alert_locations (
  alert_id uuid primary key references public.emergency_alerts(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision,
  visible_to_family boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.emergency_alert_locations enable row level security;
create or replace function public.can_view_emergency_location(target_alert uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.emergency_alert_locations el
    where el.alert_id = target_alert and (
      el.user_id = auth.uid()
      or (el.visible_to_family and el.expires_at > now() and public.is_family_member(el.family_id))
    )
  );
$$;
drop function if exists public.trigger_sos(uuid, double precision, double precision, double precision);
create or replace function public.trigger_sos(target_family uuid, lat double precision default null, lng double precision default null, accuracy_value double precision default null, share_with_family boolean default false)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare new_alert uuid; recipient uuid;
begin
  if not public.is_family_member(target_family) then raise exception 'Membre de la famille requis'; end if;
  if (lat is null) <> (lng is null) then raise exception 'Position SOS invalide'; end if;
  if lat is not null and (lat::text in ('NaN', 'Infinity', '-Infinity') or lng::text in ('NaN', 'Infinity', '-Infinity') or lat < -90 or lat > 90 or lng < -180 or lng > 180) then raise exception 'Position SOS invalide'; end if;
  if share_with_family and lat is null then raise exception 'La position est requise pour partager la position SOS'; end if;
  insert into public.emergency_alerts (family_id, user_id) values (target_family, auth.uid()) returning id into new_alert;
  insert into public.emergency_alert_actions (alert_id, actor_id, action) values (new_alert, auth.uid(), 'triggered');
  if share_with_family then
    insert into public.emergency_alert_locations (alert_id, family_id, user_id, latitude, longitude, accuracy_m, visible_to_family, expires_at)
    values (new_alert, target_family, auth.uid(), lat, lng, accuracy_value, true, now() + interval '30 minutes');
  end if;
  for recipient in select user_id from public.family_members where family_id = target_family and user_id <> auth.uid() and status = 'active' loop
    insert into public.notifications (family_id, user_id, type, title, body, link, data) values
      (target_family, recipient, 'sos', 'Alerte SOS', 'Un membre de la famille a déclenché une alerte SOS.', '/map?sos=' || new_alert::text, jsonb_build_object('alert_id', new_alert));
  end loop;
  insert into public.audit_logs (family_id, actor_id, action, entity_type, entity_id) values (target_family, auth.uid(), 'sos.triggered', 'emergency_alert', new_alert::text);
  return new_alert;
end;
$$;
create or replace function public.resolve_emergency_alert(alert_id uuid, note text default '')
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare target_family uuid; target_user uuid;
begin
  select family_id, user_id into target_family, target_user from public.emergency_alerts where id = alert_id for update;
  if target_family is null or (auth.uid() <> target_user and not public.is_family_admin(target_family)) then raise exception 'Action non autorisée'; end if;
  update public.emergency_alerts set status = 'resolved', resolved_at = now(), resolution_note = note where id = alert_id;
  update public.emergency_alert_locations set visible_to_family = false, expires_at = now() where alert_id = resolve_emergency_alert.alert_id;
  insert into public.emergency_alert_actions (alert_id, actor_id, action, note) values (alert_id, auth.uid(), 'resolved', note);
end;
$$;
create or replace function public.prune_location_history()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare removed integer; sos_removed integer;
begin
  delete from public.location_history where recorded_at < now() - interval '30 days';
  get diagnostics removed = row_count;
  delete from public.emergency_alert_locations where expires_at < now() - interval '30 days';
  get diagnostics sos_removed = row_count;
  return removed + sos_removed;
end;
$$;
revoke all on function public.prune_location_history() from public, anon, authenticated;
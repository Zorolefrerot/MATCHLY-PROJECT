create or replace function public.resolve_emergency_alert(alert_id uuid, note text default '')
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare target_family uuid; target_user uuid;
begin
  select family_id, user_id into target_family, target_user from public.emergency_alerts where id = resolve_emergency_alert.alert_id for update;
  if target_family is null or (auth.uid() <> target_user and not public.is_family_admin(target_family)) then raise exception 'Action non autorisée'; end if;
  update public.emergency_alerts set status = 'resolved', resolved_at = now(), resolution_note = note where id = resolve_emergency_alert.alert_id;
  update public.emergency_alert_locations set visible_to_family = false, expires_at = now() where alert_id = resolve_emergency_alert.alert_id;
  insert into public.emergency_alert_actions (alert_id, actor_id, action, note) values (resolve_emergency_alert.alert_id, auth.uid(), 'resolved', note);
end;
$$;
grant execute on function public.resolve_emergency_alert(uuid, text) to authenticated;
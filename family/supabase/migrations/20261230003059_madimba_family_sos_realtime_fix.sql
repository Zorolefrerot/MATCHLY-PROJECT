-- Correctifs ciblés : confidentialité SOS et conversations temps réel.
create or replace function public.can_view_emergency_location(target_alert uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.emergency_alert_locations el
    join public.emergency_alerts ea on ea.id = el.alert_id
    where el.alert_id = target_alert and ea.status = 'active' and el.expires_at > now()
      and (el.user_id = auth.uid() or (el.visible_to_family and public.is_family_member(el.family_id)))
  );
$$;
create or replace function public.protect_emergency_alert_fields()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.family_id <> old.family_id or new.user_id <> old.user_id or new.triggered_at <> old.triggered_at then raise exception 'Les informations de l’alerte sont immuables'; end if;
  if old.status in ('resolved', 'cancelled') and new.status <> old.status then raise exception 'Une alerte traitée ne peut pas être rouverte'; end if;
  if old.status = 'active' and new.status in ('resolved', 'cancelled') then
    update public.emergency_alert_locations set visible_to_family = false, expires_at = now() where alert_id = old.id;
  end if;
  return new;
end;
$$;
create or replace function public.cancel_emergency_alert_target(target_alert uuid, note text default '')
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare target_family uuid; target_user uuid;
begin
  select family_id, user_id into target_family, target_user from public.emergency_alerts where id = target_alert for update;
  if target_family is null or (auth.uid() <> target_user and not public.is_family_admin(target_family)) then raise exception 'Action non autorisée'; end if;
  if not exists (select 1 from public.emergency_alerts where id = target_alert and status = 'active') then raise exception 'Alerte déjà traitée'; end if;
  update public.emergency_alerts set status = 'cancelled', resolved_at = now(), resolution_note = note where id = target_alert;
  insert into public.emergency_alert_actions (alert_id, actor_id, action, note) values (target_alert, auth.uid(), 'cancelled', note);
end;
$$;
create or replace function public.cancel_emergency_alert(target_alert uuid, note text default '')
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin perform public.cancel_emergency_alert_target(target_alert, note); end;
$$;
revoke all on function public.cancel_emergency_alert(uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_emergency_alert(uuid, text) to authenticated;
revoke all on function public.cancel_emergency_alert_target(uuid, text) from public, anon, authenticated;
revoke all on function public.resolve_emergency_alert(uuid, text) from public, anon, authenticated;
grant execute on function public.resolve_emergency_alert(uuid, text) to authenticated;
revoke all on function public.can_view_emergency_location(uuid) from public, anon, authenticated;
grant execute on function public.can_view_emergency_location(uuid) to authenticated;
do $$ begin alter publication supabase_realtime add table public.conversations; exception when duplicate_object then null; end $$;
alter table public.conversations replica identity full;
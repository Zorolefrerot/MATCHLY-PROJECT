create or replace function public.protect_emergency_alert_fields()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.family_id <> old.family_id or new.user_id <> old.user_id or new.triggered_at <> old.triggered_at then raise exception 'Les informations de l’alerte sont immuables'; end if;
  return new;
end;
$$;
drop trigger if exists protect_emergency_alert_fields on public.emergency_alerts;
create trigger protect_emergency_alert_fields before update on public.emergency_alerts for each row execute procedure public.protect_emergency_alert_fields();
create or replace function public.protect_emergency_location_fields()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.alert_id <> old.alert_id or new.family_id <> old.family_id or new.user_id <> old.user_id or new.latitude <> old.latitude or new.longitude <> old.longitude then raise exception 'La position SOS est immuable'; end if;
  return new;
end;
$$;
drop trigger if exists protect_emergency_location_fields on public.emergency_alert_locations;
create trigger protect_emergency_location_fields before update on public.emergency_alert_locations for each row execute procedure public.protect_emergency_location_fields();
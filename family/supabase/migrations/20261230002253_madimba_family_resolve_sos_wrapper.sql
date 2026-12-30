alter function public.resolve_emergency_alert(uuid, text) rename to resolve_emergency_alert_target;
revoke all on function public.resolve_emergency_alert_target(uuid, text) from public, anon, authenticated;
create function public.resolve_emergency_alert(alert_id uuid, note text default '')
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.resolve_emergency_alert_target(alert_id, note);
end;
$$;
grant execute on function public.resolve_emergency_alert(uuid, text) to authenticated;
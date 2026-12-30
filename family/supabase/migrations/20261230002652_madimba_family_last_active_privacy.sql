create or replace function public.enforce_last_active_privacy()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.last_active_at is not null and coalesce((select (p.privacy_settings ->> 'show_last_active')::boolean from public.profiles p where p.id = new.user_id), true) = false then
    new.last_active_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_last_active_privacy on public.family_members;
create trigger enforce_last_active_privacy before insert or update on public.family_members for each row execute procedure public.enforce_last_active_privacy();
create or replace function public.clear_last_active_on_privacy_change()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.privacy_settings ->> 'show_last_active' = 'false' and old.privacy_settings ->> 'show_last_active' is distinct from new.privacy_settings ->> 'show_last_active' then
    update public.family_members set last_active_at = null where user_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists clear_last_active_on_privacy_change on public.profiles;
create trigger clear_last_active_on_privacy_change after update on public.profiles for each row execute procedure public.clear_last_active_on_privacy_change();
revoke all on function public.enforce_last_active_privacy() from public, anon, authenticated;
revoke all on function public.clear_last_active_on_privacy_change() from public, anon, authenticated;
create or replace function public.can_view_location_share(target_share uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.location_shares ls
    where ls.id = target_share and (
      ls.user_id = auth.uid()
      or (ls.active and ls.expires_at > now() and public.is_family_member(ls.family_id) and (
        ls.visible_to_all or exists (select 1 from public.location_share_recipients lsr where lsr.location_share_id = ls.id and lsr.user_id = auth.uid())
      ))
    )
  );
$$;
create or replace function public.protect_family_member_fields()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.family_id <> old.family_id or new.user_id <> old.user_id then raise exception 'La famille et le membre sont immuables'; end if;
  if new.user_id = auth.uid() and (new.role <> old.role or new.status <> old.status) then raise exception 'Vous ne pouvez pas modifier votre propre rôle ou suspension'; end if;
  return new;
end;
$$;
drop trigger if exists protect_family_member_fields on public.family_members;
create trigger protect_family_member_fields before update on public.family_members for each row execute procedure public.protect_family_member_fields();
create or replace function public.protect_conversation_fields()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.family_id <> old.family_id or new.type <> old.type or new.created_by <> old.created_by then raise exception 'La famille, le type et le créateur sont immuables'; end if;
  return new;
end;
$$;
drop trigger if exists protect_conversation_fields on public.conversations;
create trigger protect_conversation_fields before update on public.conversations for each row execute procedure public.protect_conversation_fields();
create or replace function public.protect_conversation_member_fields()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.conversation_id <> old.conversation_id or new.user_id <> old.user_id or new.joined_at <> old.joined_at then raise exception 'L’appartenance à la conversation est immuable'; end if;
  return new;
end;
$$;
drop trigger if exists protect_conversation_member_fields on public.conversation_members;
create trigger protect_conversation_member_fields before update on public.conversation_members for each row execute procedure public.protect_conversation_member_fields();
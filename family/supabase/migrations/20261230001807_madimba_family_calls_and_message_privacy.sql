create or replace function public.create_call(target_family uuid, callee uuid, call_kind text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare new_call uuid;
begin
  if not public.is_family_member(target_family) or callee = auth.uid() then raise exception 'Appel invalide'; end if;
  if not exists (select 1 from public.family_members fm where fm.family_id = target_family and fm.user_id = callee and fm.status = 'active') then raise exception 'Destinataire introuvable'; end if;
  if call_kind not in ('voice', 'video') then raise exception 'Type d’appel invalide'; end if;
  insert into public.calls (family_id, caller_id, callee_id, kind) values (target_family, auth.uid(), callee, call_kind) returning id into new_call;
  insert into public.call_participants (call_id, user_id) values (new_call, auth.uid()), (new_call, callee);
  insert into public.notifications (family_id, user_id, type, title, body, link, data) values (target_family, callee, 'call', 'Appel entrant', case when call_kind = 'video' then 'Appel vidéo' else 'Appel vocal' end, '/calls', jsonb_build_object('call_id', new_call));
  return new_call;
end;
$$;
create or replace function public.protect_call_fields()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.family_id <> old.family_id or new.caller_id <> old.caller_id or new.callee_id <> old.callee_id or new.kind <> old.kind then raise exception 'Les participants et le type d’appel sont immuables'; end if;
  if old.status in ('ended', 'declined', 'cancelled', 'missed') and new.status <> old.status then raise exception 'Transition d’appel impossible'; end if;
  return new;
end;
$$;
drop trigger if exists protect_call_fields on public.calls;
create trigger protect_call_fields before update on public.calls for each row execute procedure public.protect_call_fields();
create or replace function public.protect_message_fields()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.conversation_id <> old.conversation_id or new.sender_id <> old.sender_id then raise exception 'La conversation et l’auteur du message sont immuables'; end if;
  return new;
end;
$$;
drop trigger if exists protect_message_fields on public.messages;
create trigger protect_message_fields before update on public.messages for each row execute procedure public.protect_message_fields();
create or replace function public.notify_new_message()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare target_family uuid; recipient uuid;
begin
  select family_id into target_family from public.conversations where id = new.conversation_id;
  for recipient in select cm.user_id from public.conversation_members cm where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id loop
    insert into public.notifications (family_id, user_id, type, title, body, link, data) values
      (target_family, recipient, 'message', 'Nouveau message', case when new.body = '' then 'Une nouvelle pièce jointe a été envoyée.' else left(new.body, 140) end, '/messages?conversation=' || new.conversation_id::text, jsonb_build_object('message_id', new.id, 'conversation_id', new.conversation_id));
  end loop;
  return new;
end;
$$;
drop trigger if exists messages_notify on public.messages;
create trigger messages_notify after insert on public.messages for each row execute procedure public.notify_new_message();
create or replace function public.prune_location_history()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare removed integer;
begin
  delete from public.location_history where recorded_at < now() - interval '30 days';
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function public.prune_location_history() from public, anon, authenticated;
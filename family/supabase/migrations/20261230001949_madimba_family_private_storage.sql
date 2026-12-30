create or replace function public.can_read_family_media(object_name text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare parsed_family uuid; parsed_user uuid;
begin
  begin
    parsed_family := (split_part(object_name, '/', 1))::uuid;
    parsed_user := (split_part(object_name, '/', 2))::uuid;
  exception when others then
    return false;
  end;
  if not public.is_family_member(parsed_family) then return false; end if;
  if exists (
    select 1 from public.message_attachments ma join public.messages m on m.id = ma.message_id
    where ma.storage_path = object_name and split_part(ma.storage_path, '/', 2) = m.sender_id::text
  ) then
    return exists (
      select 1 from public.message_attachments ma join public.messages m on m.id = ma.message_id
      join public.conversation_members cm on cm.conversation_id = m.conversation_id
      where ma.storage_path = object_name and split_part(ma.storage_path, '/', 2) = m.sender_id::text and cm.user_id = auth.uid()
    );
  end if;
  if exists (select 1 from public.expenses e where e.receipt_path = object_name) then
    return exists (
      select 1 from public.expenses e where e.receipt_path = object_name
      and (split_part(e.receipt_path, '/', 2) = e.created_by::text or split_part(e.receipt_path, '/', 2) = e.payer_id::text or split_part(e.receipt_path, '/', 2) = auth.uid()::text)
      and (e.created_by = auth.uid() or e.payer_id = auth.uid() or public.is_family_manager(e.family_id))
    );
  end if;
  return exists (select 1 from public.media_files mf where mf.storage_path = object_name and split_part(mf.storage_path, '/', 2) = mf.uploader_id::text)
    or exists (select 1 from public.family_posts fp where fp.media_path = object_name and split_part(fp.media_path, '/', 2) = fp.author_id::text)
    or exists (select 1 from public.profiles p where p.avatar_url = object_name and split_part(p.avatar_url, '/', 2) = p.id::text);
end;
$$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-media', 'family-media', false, 26214400, array['image/*', 'video/*', 'audio/*', 'application/pdf', 'text/plain'])
on conflict (id) do update set public = false, file_size_limit = 26214400, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "family media read" on storage.objects;
create policy "family media read" on storage.objects for select to authenticated using (bucket_id = 'family-media' and public.can_read_family_media(name));
drop policy if exists "family media insert" on storage.objects;
create policy "family media insert" on storage.objects for insert to authenticated with check (bucket_id = 'family-media' and public.is_family_media_owner(name));
drop policy if exists "family media update" on storage.objects;
create policy "family media update" on storage.objects for update to authenticated using (bucket_id = 'family-media' and public.is_family_media_owner(name)) with check (bucket_id = 'family-media' and public.is_family_media_owner(name));
drop policy if exists "family media delete" on storage.objects;
create policy "family media delete" on storage.objects for delete to authenticated using (bucket_id = 'family-media' and public.is_family_media_owner(name));
grant execute on function public.can_read_family_media(text) to authenticated;
grant execute on function public.is_family_media_owner(text) to authenticated;
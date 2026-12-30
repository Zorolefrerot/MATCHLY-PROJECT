-- Fonctions de contrôle : security definer évite les récursions RLS entre tables.
create or replace function public.is_family_member(target_family uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.family_members fm
    where fm.family_id = target_family and fm.user_id = auth.uid() and fm.status = 'active'
  );
$$;
create or replace function public.is_family_admin(target_family uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.family_members fm
    where fm.family_id = target_family and fm.user_id = auth.uid()
      and fm.status = 'active' and fm.role = 'admin'
  );
$$;
create or replace function public.is_family_manager(target_family uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.family_members fm
    where fm.family_id = target_family and fm.user_id = auth.uid()
      and fm.status = 'active' and fm.role in ('admin', 'manager')
  );
$$;
create or replace function public.is_profile_visible(target_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select target_user = auth.uid() or exists (
    select 1 from public.family_members viewer
    join public.family_members subject on subject.family_id = viewer.family_id
    where viewer.user_id = auth.uid() and viewer.status = 'active'
      and subject.user_id = target_user and subject.status = 'active'
  );
$$;
create or replace function public.is_conversation_member(target_conversation uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = target_conversation and cm.user_id = auth.uid()
  );
$$;
create or replace function public.can_access_message(target_message uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.messages m
    join public.conversation_members cm on cm.conversation_id = m.conversation_id
    where m.id = target_message and cm.user_id = auth.uid()
  );
$$;
create or replace function public.is_message_sender(target_message uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.messages m where m.id = target_message and m.sender_id = auth.uid());
$$;
create or replace function public.is_call_participant(target_call uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.call_participants cp
    where cp.call_id = target_call and cp.user_id = auth.uid()
  );
$$;
create or replace function public.can_view_location_share(target_share uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.location_shares ls
    where ls.id = target_share and ls.active and ls.expires_at > now() and (
      ls.user_id = auth.uid()
      or (ls.visible_to_all and public.is_family_member(ls.family_id))
      or exists (
        select 1 from public.location_share_recipients lsr
        where lsr.location_share_id = ls.id and lsr.user_id = auth.uid()
      )
    )
  );
$$;
create or replace function public.is_family_media_path(object_name text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare parsed_family uuid;
begin
  begin
    parsed_family := (split_part(object_name, '/', 1))::uuid;
  exception when others then
    return false;
  end;
  return public.is_family_member(parsed_family);
end;
$$;
create or replace function public.is_family_media_owner(object_name text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare parsed_family uuid; parsed_user uuid;
begin
  begin
    parsed_family := (split_part(object_name, '/', 1))::uuid;
    parsed_user := (split_part(object_name, '/', 2))::uuid;
  exception when others then
    return false;
  end;
  return parsed_user = auth.uid() and public.is_family_member(parsed_family);
end;
$$;
-- Activation de RLS sur toutes les tables.
alter table public.profiles enable row level security;
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.invitations enable row level security;
alter table public.devices enable row level security;
alter table public.family_places enable row level security;
alter table public.location_shares enable row level security;
alter table public.location_share_recipients enable row level security;
alter table public.location_history enable row level security;
alter table public.presence_status enable row level security;
alter table public.geofence_events enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_attachments enable row level security;
alter table public.message_reactions enable row level security;
alter table public.message_receipts enable row level security;
alter table public.calls enable row level security;
alter table public.call_participants enable row level security;
alter table public.call_signaling enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notifications enable row level security;
alter table public.emergency_alerts enable row level security;
alter table public.emergency_alert_actions enable row level security;
alter table public.family_events enable row level security;
alter table public.event_participants enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_participants enable row level security;
alter table public.shopping_lists enable row level security;
alter table public.shopping_items enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignments enable row level security;
alter table public.albums enable row level security;
alter table public.media_files enable row level security;
alter table public.family_posts enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_reactions enable row level security;
alter table public.reports enable row level security;
alter table public.audit_logs enable row level security;
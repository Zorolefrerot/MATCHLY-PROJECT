-- ============================================================
--  MATCHLY — Applications créées par les joueurs
--  Table du catalogue d'applications (mode « crée ta propre app »)
-- ============================================================

create table if not exists public.matchly_apps (
  id           uuid primary key default gen_random_uuid(),
  owner_id     text        not null,           -- empreinte SHA-256 du jeton (jamais le jeton)
  owner_label  text        not null,           -- pseudonyme public « Joueur-xxxxxx »
  slug         text        not null,
  title        text        not null,
  description  text        not null default '',
  icon         text        not null default 'crafting_table',
  visibility   text        not null default 'public' check (visibility in ('public', 'private')),
  code         text        not null default '',
  status       text        not null default 'draft'    check (status in ('draft', 'published')),
  version      integer     not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists matchly_apps_status_idx  on public.matchly_apps (status, updated_at desc);
create index if not exists matchly_apps_owner_idx   on public.matchly_apps (owner_id);
create index if not exists matchly_apps_slug_idx    on public.matchly_apps (slug);

-- Le catalogue public est lisible par tous (anon) …
alter table public.matchly_apps enable row level security;

create policy "matchly_apps_read_published"
  on public.matchly_apps for select
  to anon, authenticated
  using (status = 'published' or visibility = 'public');

-- … mais l'écriture passe uniquement par la clé de service (backend Render).
-- Aucune politique insert/update/delete n'est ouverte au client : le serveur
-- utilise SUPABASE_SECRET_KEY et vérifie l'empreinte du jeton avant toute écriture.

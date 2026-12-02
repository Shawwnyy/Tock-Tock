-- Tock Tock : sauvegarde en ligne des membres (facultative, activée par la personne elle-même).
-- À exécuter UNE fois : Supabase > SQL Editor > coller ce fichier > Run. Sans danger si on le relance (idempotent).
--
-- Principe : UNE ligne par membre, contenant sa sauvegarde (bilans, objectifs, réglages non sensibles).
-- Règles d'accès (RLS) : un membre connecté ne peut lire / écrire / effacer QUE sa propre ligne ; un visiteur ne voit rien.
-- Pas de chiffrement de bout en bout : la personne qui gère le projet Supabase peut techniquement lire cette table. Le texte des règles de l'appli le dit.

create table if not exists public.member_backups (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  data           jsonb       not null,
  checkins_count integer     not null default 0,
  consent_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint member_backups_size check (octet_length(data::text) <= 8000000)
);

comment on table public.member_backups is 'Sauvegarde en ligne facultative de Tock Tock : une ligne par membre, visible uniquement par lui (RLS).';

-- L'heure de modification est posée par le SERVEUR (on ne fait pas confiance à l'horloge du navigateur).
create or replace function public.member_backups_touch() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists member_backups_touch on public.member_backups;
create trigger member_backups_touch before insert or update on public.member_backups
  for each row execute function public.member_backups_touch();

alter table public.member_backups enable row level security;

drop policy if exists "membre : lit sa sauvegarde" on public.member_backups;
drop policy if exists "membre : crée sa sauvegarde" on public.member_backups;
drop policy if exists "membre : modifie sa sauvegarde" on public.member_backups;
drop policy if exists "membre : supprime sa sauvegarde" on public.member_backups;

create policy "membre : lit sa sauvegarde" on public.member_backups
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "membre : crée sa sauvegarde" on public.member_backups
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "membre : modifie sa sauvegarde" on public.member_backups
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "membre : supprime sa sauvegarde" on public.member_backups
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Droits explicites : aucun accès pour les visiteurs (anon), accès limité par les règles ci-dessus pour les membres.
revoke all on public.member_backups from anon, public;
grant select, insert, update, delete on public.member_backups to authenticated;

-- « Supprimer mon compte » : un membre peut supprimer SON compte (et, en cascade, sa sauvegarde). Personne d'autre.
create or replace function public.delete_my_account() returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'non connecté';
  end if;
  delete from auth.users where id = (select auth.uid());
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

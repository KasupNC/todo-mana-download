-- 0.4.5.4 : mise en forme des notes, catégories et criticité des tâches.
-- Les versions d'avant continuent de fonctionner : elles ignorent ces colonnes, et n'envoient jamais une ligne entière.
-- Ordre d'installation : cette migration, puis « sync-config.yaml » dans PowerSync, puis seulement l'application.
-- Dans l'autre sens, un appareil croirait ses catégories supprimées ailleurs.

-- Mêmes limites que TEXT_MAX dans src/coeur/cloud.ts. « body » garde le texte seul, « rich » la même chose avec sa mise en forme.
alter table public.notes add column rich text not null default '' check (length(rich) <= 1000000);
alter table public.tasks add column level text, add column categories text not null default '';
alter table public.steps add column categories text not null default '';

create table public.categories (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id text not null check (length(id) between 1 and 200),
  name text not null default '', color text not null default '', position double precision not null default 0,
  created_at text not null default '', updated_at text not null default '', primary key (user_id, id));

-- Les mêmes règles que les sept autres tables, avec le code du téléphone (voir 20261227000007).
alter table public.categories enable row level security;
revoke all on public.categories from public, anon, authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant all on public.categories to service_role;
create policy "voir ses lignes" on public.categories for select to authenticated using (user_id = (select prive.me()));
create policy "ajouter avec un abonnement" on public.categories for insert to authenticated with check (user_id = (select prive.me()) and (select prive.subscriber()));
create policy "modifier avec un abonnement" on public.categories for update to authenticated using (user_id = (select prive.me())) with check (user_id = (select prive.me()) and (select prive.subscriber()));
create policy "supprimer ses lignes" on public.categories for delete to authenticated using (user_id = (select prive.me()));

-- Comptées dans les 20 Mo de textes, comme le reste.
create trigger compter_ajouts after insert on public.categories referencing new table as new_rows for each statement execute function prive.count_text();
create trigger compter_changements after update on public.categories referencing old table as old_rows new table as new_rows for each statement execute function prive.count_text();
create trigger compter_retraits after delete on public.categories referencing old table as old_rows for each statement execute function prive.count_text();

-- PowerSync suit aussi cette table. Son rôle de lecture porte un nom propre à chaque projet (« powersync_… »).
alter publication powersync add table public.categories;
do $$ declare r text; begin
  for r in select rolname from pg_roles where rolname like 'powersync\_%' and rolreplication loop execute format('grant select on public.categories to %I', r); end loop;
end $$;

-- Les lignes ont trois colonnes de plus : leur taille est recomptée, sinon le total de chaque compte glisserait à la première modification.
update public.accounts a set text_bytes = coalesce((
  select sum(octet_length(x)) from (
    select l::text from public.list_groups l where l.user_id = a.user_id union all select l::text from public.lists l where l.user_id = a.user_id
    union all select l::text from public.tasks l where l.user_id = a.user_id union all select l::text from public.steps l where l.user_id = a.user_id
    union all select l::text from public.notes l where l.user_id = a.user_id union all select l::text from public.pins l where l.user_id = a.user_id
    union all select l::text from public.files l where l.user_id = a.user_id) t (x)), 0);

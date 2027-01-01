-- Base en ligne de Todo Mana.
--
-- Règles générales :
--  * chaque ligne appartient à une personne (user_id) et n'est visible que par elle ;
--  * écrire demande un abonnement actif, lire et supprimer ses propres données reste toujours possible ;
--  * les tables synchronisées reprennent celles de src/coeur/schema.ts (celles qui ne sont pas « local »).

-- ---------------------------------------------------------------- abonnements

-- Copie de ce que dit Paddle. Seul le message signé de Paddle (fonction « paddle-webhook ») l'écrit.
create table public.subscriptions (
  id text primary key,
  user_id uuid references auth.users (id) on delete set null,
  customer_id text,
  status text not null,
  plan text not null check (plan in ('mois', 'an', 'autre')),
  period_end timestamptz,
  cancel_at timestamptz,
  test boolean not null default true,
  occurred_at timestamptz not null,
  updated_at timestamptz not null default now()
);
create index on public.subscriptions (user_id);
alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from public, anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;
create policy "voir son abonnement" on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));

-- Réglages des fonctions (prix Paddle, mode test ou réel). Invisible depuis l'application.
create table public.app_config (key text primary key, value text not null);
alter table public.app_config enable row level security;
revoke all on public.app_config from public, anon, authenticated;
grant all on public.app_config to service_role;

create schema if not exists prive;
revoke all on schema prive from public;
grant usage on schema prive to authenticated, service_role;

-- « past_due » : un paiement a échoué, Paddle réessaie pendant quelques semaines. On ne coupe pas l'accès tout de suite.
create function prive.is_active(status text) returns boolean language sql immutable set search_path = '' as
$$ select status in ('active', 'trialing', 'past_due') $$;

create function prive.subscriber() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.subscriptions s where s.user_id = (select auth.uid()) and prive.is_active(s.status)) $$;
revoke all on function prive.is_active(text), prive.subscriber() from public;
grant execute on function prive.is_active(text), prive.subscriber() to authenticated, service_role;

-- État de l'abonnement de la personne connectée, pour l'application.
create function public.cloud_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('active', prive.is_active(s.status), 'status', s.status, 'plan', s.plan, 'period_end', s.period_end, 'cancel_at', s.cancel_at, 'test', s.test)
       from public.subscriptions s where s.user_id = (select auth.uid())
       order by prive.is_active(s.status) desc, s.occurred_at desc limit 1),
    jsonb_build_object('active', false))
$$;
revoke all on function public.cloud_status() from public, anon;
grant execute on function public.cloud_status() to authenticated;

-- Nombre d'abonnés affiché à tout le monde : seulement le total.
create function public.subscriber_count() returns integer language sql stable security definer set search_path = '' as
$$ select count(distinct user_id)::integer from public.subscriptions where user_id is not null and prive.is_active(status) $$;
revoke all on function public.subscriber_count() from public;
grant execute on function public.subscriber_count() to anon, authenticated, service_role;

-- Enregistre un message de Paddle. Les messages peuvent arriver deux fois ou dans le désordre : le plus récent gagne.
create function public.save_subscription(p_id text, p_user uuid, p_customer text, p_status text, p_plan text, p_period_end timestamptz, p_cancel_at timestamptz, p_test boolean, p_occurred_at timestamptz)
returns void language sql security definer set search_path = '' as $$
  insert into public.subscriptions as s (id, user_id, customer_id, status, plan, period_end, cancel_at, test, occurred_at)
  values (p_id, (select u.id from auth.users u where u.id = p_user), p_customer, p_status, p_plan, p_period_end, p_cancel_at, p_test, p_occurred_at)
  on conflict (id) do update set
    user_id = coalesce(excluded.user_id, s.user_id), customer_id = excluded.customer_id, status = excluded.status, plan = excluded.plan,
    period_end = excluded.period_end, cancel_at = excluded.cancel_at, test = excluded.test, occurred_at = excluded.occurred_at, updated_at = now()
  where s.occurred_at <= excluded.occurred_at
$$;
revoke all on function public.save_subscription(text, uuid, text, text, text, timestamptz, timestamptz, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.save_subscription(text, uuid, text, text, text, timestamptz, timestamptz, boolean, timestamptz) to service_role;

-- ---------------------------------------------------------------- données synchronisées

-- La clé réunit la personne et l'identifiant : deux personnes qui restaurent le même fichier de sauvegarde ne se gênent pas.
-- Limite de longueur : la même que TEXT_MAX dans src/coeur/cloud.ts, une ligne trop longue bloquerait la synchronisation.
-- Les dates restent du texte, comme dans l'application : elles suivent l'heure de l'appareil, sans fuseau.
create table public.list_groups (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id text not null check (length(id) between 1 and 200),
  name text not null default '', open boolean not null default true, position double precision not null default 0,
  created_at text not null default '', updated_at text not null default '', primary key (user_id, id));

create table public.lists (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id text not null check (length(id) between 1 and 200),
  name text not null default '', color text, emoji text not null default '', group_id text, background text, position double precision not null default 0,
  created_at text not null default '', updated_at text not null default '', primary key (user_id, id));

create table public.tasks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id text not null check (length(id) between 1 and 200),
  list_id text not null default 'tasks', title text not null default '', done boolean not null default false, done_at text, star boolean not null default false,
  my_day text, due text, reminder text, repeat text, repeat_day double precision, note text not null default '' check (length(note) <= 1000000), position double precision not null default 0,
  created_at text not null default '', updated_at text not null default '', primary key (user_id, id));

create table public.steps (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id text not null check (length(id) between 1 and 200),
  task_id text not null default '', text text not null default '', done boolean not null default false, position double precision not null default 0,
  created_at text not null default '', updated_at text not null default '', primary key (user_id, id));

create table public.notes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id text not null check (length(id) between 1 and 200),
  title text not null default '', body text not null default '' check (length(body) <= 1000000), position double precision not null default 0,
  created_at text not null default '', updated_at text not null default '', primary key (user_id, id));

create table public.pins (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id text not null check (length(id) between 1 and 200),
  kind text not null default 'text', ref text, text text not null default '' check (length(text) <= 1000000), color text not null default '', position double precision not null default 0,
  created_at text not null default '', updated_at text not null default '', primary key (user_id, id));

create table public.files (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id text not null check (length(id) between 1 and 200),
  kind text not null default '', task_id text, name text not null default '', mime text not null default '', size double precision not null default 0, tone text, position double precision not null default 0,
  created_at text not null default '', updated_at text not null default '', primary key (user_id, id));

do $$
declare t text;
begin
  foreach t in array array['list_groups', 'lists', 'tasks', 'steps', 'notes', 'pins', 'files'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy "voir ses lignes" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "ajouter avec un abonnement" on public.%I for insert to authenticated with check (user_id = (select auth.uid()) and (select prive.subscriber()))', t);
    -- L'abonnement est vérifié dans « with check » : un refus rend alors une erreur, au lieu de ne rien modifier en silence.
    execute format('create policy "modifier avec un abonnement" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and (select prive.subscriber()))', t);
    execute format('create policy "supprimer ses lignes" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Tables que PowerSync a le droit de suivre.
create publication powersync for table public.list_groups, public.lists, public.tasks, public.steps, public.notes, public.pins, public.files;

-- ---------------------------------------------------------------- images et fichiers joints

insert into storage.buckets (id, name, public, file_size_limit) values ('fichiers', 'fichiers', false, 52428800) on conflict (id) do nothing;
create policy "voir ses fichiers" on storage.objects for select to authenticated using (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "envoyer avec un abonnement" on storage.objects for insert to authenticated with check (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (select auth.uid())::text and (select prive.subscriber()));
create policy "supprimer ses fichiers" on storage.objects for delete to authenticated using (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------- feedback

-- Liste privée : écrite par la fonction « feedback », lue par l'équipe dans Supabase (Table Editor).
create table public.feedback (
  id text primary key check (length(id) between 1 and 200),
  received_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (length(kind) <= 40), part text not null check (length(part) <= 80), device text not null check (length(device) <= 40), importance text not null default '' check (length(importance) <= 40),
  message text not null check (length(message) between 1 and 4000), email text not null default '' check (length(email) <= 254), version text not null default '' check (length(version) <= 40),
  sender text not null default '', emailed_at timestamptz
);
create index on public.feedback (sender, received_at);
create index on public.feedback (user_id);
alter table public.feedback enable row level security;
revoke all on public.feedback from public, anon, authenticated;
grant all on public.feedback to service_role;

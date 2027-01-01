-- Appareils synchronisés, date de fin d'un abonnement terminé, et place limitée pour les fichiers.

-- ---------------------------------------------------------------- date de fin

-- Paddle efface la période et l'arrêt prévu une fois l'abonnement terminé : on garde la date de ce message.
alter table public.subscriptions add column ended_at timestamptz;

create or replace function public.save_subscription(p_id text, p_user uuid, p_customer text, p_status text, p_plan text, p_period_end timestamptz, p_cancel_at timestamptz, p_test boolean, p_occurred_at timestamptz)
returns void language sql security definer set search_path = '' as $$
  insert into public.subscriptions as s (id, user_id, customer_id, status, plan, period_end, cancel_at, ended_at, test, occurred_at)
  values (p_id, (select u.id from auth.users u where u.id = p_user), p_customer, p_status, p_plan, p_period_end, p_cancel_at, case when p_status = 'canceled' then p_occurred_at end, p_test, p_occurred_at)
  on conflict (id) do update set
    user_id = coalesce(excluded.user_id, s.user_id), customer_id = excluded.customer_id, status = excluded.status, plan = excluded.plan,
    period_end = excluded.period_end, cancel_at = excluded.cancel_at, ended_at = case when excluded.ended_at is not null then coalesce(s.ended_at, excluded.ended_at) end,
    test = excluded.test, occurred_at = excluded.occurred_at, updated_at = now()
  where s.occurred_at <= excluded.occurred_at
$$;

create or replace function public.cloud_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('active', prive.is_active(s.status), 'status', s.status, 'plan', s.plan, 'period_end', s.period_end, 'cancel_at', s.cancel_at, 'ended_at', s.ended_at, 'test', s.test)
       from public.subscriptions s where s.user_id = (select auth.uid())
       order by prive.is_active(s.status) desc, s.occurred_at desc limit 1),
    jsonb_build_object('active', false))
$$;

-- ---------------------------------------------------------------- appareils

-- Une ligne par appareil relié au compte. Retirer un appareil supprime sa ligne et sa session : il se déconnecte à son prochain contact.
-- « session_id » reste invisible depuis l'application : il ne sert qu'à fermer la session.
create table public.devices (
  user_id uuid not null references auth.users (id) on delete cascade, id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 60), system text not null check (system in ('windows', 'android')), version text not null default '' check (length(version) <= 40),
  created_at timestamptz not null default now(), last_sync timestamptz, session_id uuid, primary key (user_id, id));
alter table public.devices enable row level security;
revoke all on public.devices from public, anon, authenticated;
grant select (user_id, id, name, system, version, created_at, last_sync), update (name) on public.devices to authenticated;
grant all on public.devices to service_role;
create policy "voir ses appareils" on public.devices for select to authenticated using (user_id = (select auth.uid()));
create policy "renommer ses appareils" on public.devices for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- L'appareil se signale. Faux : la personne l'a retiré, il doit se déconnecter. « p_new » n'est vrai qu'après une connexion avec le mot de passe.
create function public.device_seen(p_id uuid, p_name text, p_system text, p_version text, p_synced boolean, p_new boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); s uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
begin
  update public.devices d set system = p_system, version = p_version, session_id = s, last_sync = case when p_synced then now() else d.last_sync end where d.user_id = me and d.id = p_id;
  if found then return true; end if;
  if not p_new then return false; end if;
  if not prive.subscriber() then raise exception 'sans abonnement' using errcode = '42501'; end if;
  if (select count(*) from public.devices d where d.user_id = me) >= 30 then raise exception 'trop d''appareils' using errcode = '54000'; end if;
  insert into public.devices (user_id, id, name, system, version, last_sync, session_id) values (me, p_id, left(btrim(p_name), 60), p_system, p_version, case when p_synced then now() end, s) on conflict do nothing;
  return true;
end $$;

create function public.remove_device(p_id uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); mine uuid := ((select auth.jwt()) ->> 'session_id')::uuid; s uuid;
begin
  delete from public.devices d where d.user_id = me and d.id = p_id returning d.session_id into s;
  if not found then return false; end if;
  -- Sans sa session, l'appareil ne peut plus renouveler son accès, même s'il ne demande rien à la base. La session de l'appareil qui demande reste ouverte.
  delete from auth.sessions a where a.id = s and a.user_id = me and a.id is distinct from mine;
  return true;
end $$;
revoke all on function public.device_seen(uuid, text, text, text, boolean, boolean), public.remove_device(uuid) from public, anon;
grant execute on function public.device_seen(uuid, text, text, text, boolean, boolean), public.remove_device(uuid) to authenticated;

-- ---------------------------------------------------------------- place pour les fichiers

-- 1 Mo par fichier, comme FILE_MAX dans src/coeur/cloud.ts, et 100 Mo par personne : la formule gratuite de Supabase n'a que 1 Go pour tout le monde.
update storage.buckets set file_size_limit = 1048576 where id = 'fichiers';
create function prive.room() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce(sum((o.metadata ->> 'size')::bigint), 0) < 104857600 from storage.objects o where o.bucket_id = 'fichiers' and (storage.foldername(o.name))[1] = (select auth.uid())::text $$;
revoke all on function prive.room() from public;
grant execute on function prive.room() to authenticated, service_role;
alter policy "envoyer avec un abonnement" on storage.objects with check (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (select auth.uid())::text and (select prive.subscriber()) and (select prive.room()));

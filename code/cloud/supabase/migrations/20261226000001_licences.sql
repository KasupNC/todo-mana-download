-- Licences, espace en ligne par compte, prix payé, fichiers effacés trente jours après la fin.

-- ---------------------------------------------------------------- nouvelles colonnes synchronisées

-- « place » : vide pour un fichier en ligne, sinon l'appareil qui le garde. Une version plus ancienne de l'application n'envoie pas ces colonnes : elles gardent leur valeur.
alter table public.files add column place text not null default '';
alter table public.pins add column title text not null default '';

-- ---------------------------------------------------------------- prix payé

-- Prix de l'abonnement en centimes, toutes taxes comprises, tel que Paddle l'annonce : il reste juste même si le tarif change plus tard.
alter table public.subscriptions add column amount bigint, add column currency text;
-- Jusqu'ici, un seul tarif a existé.
update public.subscriptions set amount = case plan when 'mois' then 399 else 1699 end, currency = 'EUR' where plan in ('mois', 'an');

drop function public.save_subscription(text, uuid, text, text, text, timestamptz, timestamptz, boolean, timestamptz);
create function public.save_subscription(p_id text, p_user uuid, p_customer text, p_status text, p_plan text, p_period_end timestamptz, p_cancel_at timestamptz, p_test boolean, p_occurred_at timestamptz, p_amount bigint default null, p_currency text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.subscriptions as s (id, user_id, customer_id, status, plan, period_end, cancel_at, ended_at, test, occurred_at, amount, currency)
  values (p_id, (select u.id from auth.users u where u.id = p_user), p_customer, p_status, p_plan, p_period_end, p_cancel_at, case when p_status = 'canceled' then p_occurred_at end, p_test, p_occurred_at, p_amount, p_currency)
  on conflict (id) do update set
    user_id = coalesce(excluded.user_id, s.user_id), customer_id = excluded.customer_id, status = excluded.status, plan = excluded.plan,
    period_end = excluded.period_end, cancel_at = excluded.cancel_at, ended_at = case when excluded.ended_at is not null then coalesce(s.ended_at, excluded.ended_at) end,
    test = excluded.test, occurred_at = excluded.occurred_at, amount = coalesce(excluded.amount, s.amount), currency = coalesce(excluded.currency, s.currency), updated_at = now()
  where s.occurred_at <= excluded.occurred_at
$$;
revoke all on function public.save_subscription(text, uuid, text, text, text, timestamptz, timestamptz, boolean, timestamptz, bigint, text) from public, anon, authenticated;
grant execute on function public.save_subscription(text, uuid, text, text, text, timestamptz, timestamptz, boolean, timestamptz, bigint, text) to service_role;

-- ---------------------------------------------------------------- licences et comptes

-- Une clé donnée par l'administrateur. Seule son empreinte est gardée : la clé entière n'est lisible qu'au moment où elle est créée.
create table public.licenses (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null unique, tail text not null check (tail ~ '^[2-9A-Z]{5}$'),
  note text not null default '' check (length(note) <= 200),
  -- Durée : un nombre de mois compté depuis l'activation, ou une date fixe, ou rien pour une licence à vie.
  months integer check (months between 1 and 1200), until timestamptz, check (months is null or until is null),
  activate_before timestamptz,
  -- Espace en ligne, en octets. Zéro : la licence ouvre les fonctions de l'application, sans la synchronisation.
  space bigint not null default 26214400 check (space between 0 and 1099511627776),
  created_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null, activated_at timestamptz, ends_at timestamptz, revoked_at timestamptz
);
create index on public.licenses (user_id);

-- Ce qui est propre à un compte. Une ligne n'existe que si elle sert.
create table public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  suspended_at timestamptz,
  space bigint check (space between 0 and 1099511627776), -- remplace l'espace de l'abonnement ou de la licence
  text_bytes bigint not null default 0
);
create table public.license_tries (user_id uuid not null references auth.users (id) on delete cascade, at timestamptz not null default now());
create index on public.license_tries (user_id, at);

do $$ declare t text; begin
  foreach t in array array['licenses', 'accounts', 'license_tries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Espace compris dans l'abonnement : 25 Mo, comme FILE_MAX dans src/coeur/cloud.ts, pour qu'un seul fichier puisse le remplir.
create function prive.offer_space() returns bigint language sql immutable set search_path = '' as $$ select 26214400::bigint $$;
create function prive.is_valid(l public.licenses) returns boolean language sql stable set search_path = '' as
$$ select l.activated_at is not null and l.revoked_at is null and (l.ends_at is null or l.ends_at > now()) $$;

-- Droits d'une personne, d'où qu'ils viennent. « entitled » : droit au service en ligne, même si le compte est suspendu. « sub_end », « lic_end » : fin la plus récente de chaque sorte.
create function prive.rights(p_user uuid) returns table (paid boolean, licensed boolean, entitled boolean, suspended boolean, space bigint, sub_end timestamptz, lic_end timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.paid, l.licensed, s.paid or l.space > 0, a.suspended_at is not null,
    case when a.suspended_at is null and (s.paid or l.space > 0) then coalesce(a.space, greatest(l.space, case when s.paid then prive.offer_space() end)) else 0 end,
    s.ended, l.ended
  from (select coalesce(bool_or(prive.is_active(x.status)), false) as paid, max(coalesce(x.ended_at, x.occurred_at)) filter (where not prive.is_active(x.status)) as ended from public.subscriptions x where x.user_id = p_user) s
  cross join (select coalesce(bool_or(prive.is_valid(x)), false) as licensed, coalesce(max(x.space) filter (where prive.is_valid(x)), 0) as space, max(least(x.ends_at, x.revoked_at)) filter (where not prive.is_valid(x)) as ended from public.licenses x where x.user_id = p_user) l
  left join public.accounts a on a.user_id = p_user
$$;
create or replace function prive.subscriber() returns boolean language sql stable security definer set search_path = '' as
$$ select r.entitled and not r.suspended from prive.rights((select auth.uid())) r $$;
revoke all on function prive.offer_space(), prive.is_valid(public.licenses), prive.rights(uuid) from public;
grant execute on function prive.offer_space(), prive.is_valid(public.licenses), prive.rights(uuid) to service_role;

-- Empreinte d'une clé, sans ses tirets ni son début « TM ».
create function prive.key_hash(p text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(right(regexp_replace(upper(p), '[^A-Z0-9]', '', 'g'), 20), 'UTF8')), 'hex') $$;

-- Crée une licence et rend sa clé, une seule fois. Réservée au programme d'administration.
create function public.create_license(p_note text default '', p_months integer default null, p_until timestamptz default null, p_activate_before timestamptz default null, p_space bigint default 26214400)
returns text language plpgsql security definer set search_path = '' as $$
-- Trente-deux signes, sans 0, 1, I ni O qui se confondent : cinq bits chacun, cent en tout.
declare b bytea := extensions.gen_random_bytes(20); k text := '';
begin
  for i in 0..19 loop k := k || substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', (get_byte(b, i) & 31) + 1, 1); end loop;
  insert into public.licenses (key_hash, tail, note, months, until, activate_before, space) values (prive.key_hash(k), right(k, 5), p_note, p_months, p_until, p_activate_before, p_space);
  return 'TM-' || substr(k, 1, 5) || '-' || substr(k, 6, 5) || '-' || substr(k, 11, 5) || '-' || substr(k, 16, 5);
end $$;

-- Active une clé pour la personne connectée. Rend « null » si c'est fait, sinon un code traduit dans src/coeur/cloud.ts.
create function public.redeem_license(p_key text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); l public.licenses; r record; until_now timestamptz;
begin
  if me is null then raise exception 'sans compte' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('licence:' || me, 0));
  select * into r from prive.rights(me);
  if r.suspended then return 'suspendu'; end if;
  if (select count(*) from public.license_tries t where t.user_id = me and t.at > now() - interval '1 hour') >= 10 then return 'cle_essais'; end if;
  select * into l from public.licenses x where x.key_hash = prive.key_hash(p_key) for update;
  if not found then
    delete from public.license_tries t where t.user_id = me and t.at < now() - interval '1 hour';
    insert into public.license_tries (user_id) values (me);
    return 'cle_inconnue';
  end if;
  if l.activated_at is not null and l.user_id is distinct from me then return 'cle_prise'; end if;
  if l.revoked_at is not null then return 'cle_arretee'; end if;
  if l.activated_at is not null then return case when prive.is_valid(l) then null else 'cle_finie' end; end if;
  if l.activate_before <= now() or l.until <= now() then return 'cle_tard'; end if;
  -- Une clé limitée prolonge celle qui court déjà, au lieu de la remplacer.
  select max(x.ends_at) into until_now from public.licenses x where x.user_id = me and prive.is_valid(x);
  l.ends_at := case when l.months is not null then greatest(now(), until_now) + make_interval(months => l.months) else l.until end;
  if exists (select 1 from public.licenses x where x.user_id = me and prive.is_valid(x) and x.space >= l.space and (x.ends_at is null or x.ends_at >= l.ends_at)) then return 'cle_inutile'; end if;
  update public.licenses x set user_id = me, activated_at = now(), ends_at = l.ends_at where x.id = l.id;
  return null;
end $$;
revoke all on function prive.key_hash(text), public.create_license(text, integer, timestamptz, timestamptz, bigint), public.redeem_license(text) from public, anon, authenticated;
grant execute on function public.create_license(text, integer, timestamptz, timestamptz, bigint) to service_role;
grant execute on function public.redeem_license(text) to authenticated;

-- ---------------------------------------------------------------- espace en ligne

create function prive.used(p_user uuid) returns bigint language sql stable security definer set search_path = '' as
$$ select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint from storage.objects o where o.bucket_id = 'fichiers' and o.name collate "C" >= p_user::text || '/' and o.name collate "C" < p_user::text || '0' $$;
revoke all on function prive.used(uuid) from public;
grant execute on function prive.used(uuid) to service_role;

-- Le nouveau fichier est compté : 25 Mo pile entrent dans un espace vide. Avant l'envoi, Supabase annonce sa taille dans « contentLength », puis donne la vraie dans « size ». Sans taille, il compte pour 25 Mo.
create function prive.room(metadata jsonb) returns boolean language sql stable security definer set search_path = '' as $$
  select prive.used((select auth.uid())) + coalesce((metadata ->> 'size')::bigint, (metadata ->> 'contentLength')::bigint, 26214400) <= (select r.space from prive.rights((select auth.uid())) r)
$$;
revoke all on function prive.room(jsonb) from public;
grant execute on function prive.room(jsonb) to authenticated, service_role;
alter policy "envoyer avec un abonnement" on storage.objects with check (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (select auth.uid())::text and (select prive.subscriber()) and prive.room(metadata));
drop function prive.room();
update storage.buckets set file_size_limit = 26214400 where id = 'fichiers';

-- Textes : 20 Mo par compte, comptés à chaque écriture. Le code 23514 fait garder la ligne sur l'appareil, sans bloquer les autres.
create function prive.count_text() returns trigger language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  if tg_op = 'DELETE' then
    for x in select o.user_id, sum(octet_length(o::text)) as n from old_rows o group by 1 loop update public.accounts a set text_bytes = greatest(0, a.text_bytes - x.n) where a.user_id = x.user_id; end loop;
    return null;
  end if;
  if tg_op = 'INSERT' then
    for x in select n.user_id, sum(octet_length(n::text)) as n from new_rows n group by 1 loop perform prive.add_text(x.user_id, x.n); end loop;
  else
    for x in select y.user_id, sum(y.n) as n from (select n.user_id, octet_length(n::text) as n from new_rows n union all select o.user_id, -octet_length(o::text) from old_rows o) y group by 1 loop perform prive.add_text(x.user_id, x.n); end loop;
  end if;
  return null;
end $$;
create function prive.add_text(p_user uuid, p_bytes bigint) returns void language plpgsql security definer set search_path = '' as $$
declare total bigint;
begin
  if p_bytes = 0 then return; end if;
  insert into public.accounts as a (user_id, text_bytes) values (p_user, greatest(0, p_bytes)) on conflict (user_id) do update set text_bytes = greatest(0, a.text_bytes + p_bytes) returning text_bytes into total;
  if p_bytes > 0 and total > 20971520 then raise exception 'textes : plus de place' using errcode = '23514'; end if;
end $$;
revoke all on function prive.count_text(), prive.add_text(uuid, bigint) from public;
do $$ declare t text; begin
  foreach t in array array['list_groups', 'lists', 'tasks', 'steps', 'notes', 'pins', 'files'] loop
    execute format('insert into public.accounts as a (user_id, text_bytes) select user_id, sum(octet_length(x::text)) from public.%I x group by 1 on conflict (user_id) do update set text_bytes = a.text_bytes + excluded.text_bytes', t);
    execute format('create trigger compter_ajouts after insert on public.%I referencing new table as new_rows for each statement execute function prive.count_text()', t);
    execute format('create trigger compter_changements after update on public.%I referencing old table as old_rows new table as new_rows for each statement execute function prive.count_text()', t);
    execute format('create trigger compter_retraits after delete on public.%I referencing old table as old_rows for each statement execute function prive.count_text()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- état du compte, pour l'application

create or replace function public.cloud_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r record; s public.subscriptions; l public.licenses; used bigint := prive.used(me); live boolean; out jsonb;
begin
  select * into r from prive.rights(me);
  live := (r.paid or r.licensed) and not r.suspended;
  out := jsonb_build_object('active', live, 'space', jsonb_build_object('used', used, 'total', r.space));
  if live then out := out || jsonb_build_object('cloud', r.entitled); end if;
  if r.suspended then out := out || jsonb_build_object('suspended', true); end if;
  select * into s from public.subscriptions x where x.user_id = me order by prive.is_active(x.status) desc, x.occurred_at desc limit 1;
  if found then out := out || jsonb_build_object('status', s.status, 'plan', s.plan, 'period_end', s.period_end, 'cancel_at', s.cancel_at, 'ended_at', s.ended_at, 'test', s.test, 'price', case when s.amount is not null then jsonb_build_object('amount', s.amount, 'currency', s.currency) end); end if;
  select * into l from public.licenses x where x.user_id = me and prive.is_valid(x) order by x.ends_at desc nulls first, x.space desc limit 1;
  if found then out := out || jsonb_build_object('license', jsonb_build_object('tail', l.tail, 'ends_at', l.ends_at)); end if;
  -- Sans droit en cours, « source » dit lequel s'est terminé en dernier.
  if r.paid then out := out || jsonb_build_object('source', 'abonnement');
  elsif r.licensed then out := out || jsonb_build_object('source', 'licence');
  elsif r.lic_end > r.sub_end or (r.sub_end is null and r.lic_end is not null) then out := out || jsonb_build_object('source', 'licence', 'ended_at', r.lic_end);
  elsif r.sub_end is not null then out := out || jsonb_build_object('source', 'abonnement'); end if;
  if not r.entitled and used > 0 then out := out || jsonb_build_object('files_until', greatest(r.sub_end, r.lic_end) + interval '30 days'); end if;
  return out;
end $$;

-- « Appareils illimités » : cent protègent le service d'un programme qui en inscrirait sans fin.
create or replace function public.device_seen(p_id uuid, p_name text, p_system text, p_version text, p_synced boolean, p_new boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); s uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
begin
  update public.devices d set system = p_system, version = p_version, session_id = s, last_sync = case when p_synced then now() else d.last_sync end where d.user_id = me and d.id = p_id;
  if found then return true; end if;
  if not p_new then return false; end if;
  if not prive.subscriber() then raise exception 'sans abonnement' using errcode = '42501'; end if;
  if (select count(*) from public.devices d where d.user_id = me) >= 100 then raise exception 'trop d''appareils' using errcode = '54000'; end if;
  insert into public.devices (user_id, id, name, system, version, last_sync, session_id) values (me, p_id, left(btrim(p_name), 60), p_system, p_version, case when p_synced then now() end, s) on conflict do nothing;
  return true;
end $$;

-- ---------------------------------------------------------------- fichiers effacés trente jours après la fin

-- Fichiers à effacer : droit terminé depuis trente jours, ou compte supprimé. Un compte sans aucune date de fin connue compte depuis son dernier envoi.
create function public.erasable_files(p_limit integer default 1000) returns setof text language sql stable security definer set search_path = '' as $$
  with owners as (select (storage.foldername(o.name))[1] as folder, max(o.created_at) as last from storage.objects o where o.bucket_id = 'fichiers' group by 1),
  over as (
    select w.folder from owners w left join auth.users u on u.id::text = w.folder left join lateral prive.rights(u.id) r on u.id is not null
    where u.id is null or (not r.entitled and coalesce(greatest(r.sub_end, r.lic_end), w.last) < now() - interval '30 days'))
  select o.name from storage.objects o join over v on (storage.foldername(o.name))[1] = v.folder where o.bucket_id = 'fichiers' limit p_limit
$$;
revoke all on function public.erasable_files(integer) from public, anon, authenticated;
grant execute on function public.erasable_files(integer) to service_role;

-- Supabase interdit d'effacer un fichier par la base : chaque nuit, elle appelle la fonction « menage », seulement s'il y a quelque chose à faire.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
insert into public.app_config (key, value) values ('menage_token', encode(extensions.gen_random_bytes(24), 'hex')) on conflict (key) do nothing;
create function prive.menage() returns bigint language plpgsql security definer set search_path = '' as $$
declare url text := (select value from public.app_config where key = 'functions_url'); token text := (select value from public.app_config where key = 'menage_token');
begin
  delete from public.license_tries where at < now() - interval '1 day';
  if url is null or not exists (select 1 from public.erasable_files(1)) then return null; end if;
  return net.http_post(url := url || '/menage', headers := jsonb_build_object('content-type', 'application/json', 'x-menage', token), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;
revoke all on function prive.menage() from public;
select cron.schedule('menage-des-fichiers', '23 14 * * *', 'select prive.menage()');

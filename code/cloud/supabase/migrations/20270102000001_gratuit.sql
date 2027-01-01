-- Todo Mana gratuit (décidé le 2027-01-02) : plus d'abonnement, d'essai ni de paiement.
-- Un compte a deux choix, éteints à l'inscription : « Sauvegarde en ligne », puis « Fonds d'écran et pièces jointes en ligne ».
-- Éteindre garde tout en ligne trente jours. Une clé de licence ne donne que de la place.

-- ---------------------------------------------------------------- réglages, changés depuis l'administration sans nouvelle version

-- Fermés au départ : l'administrateur ouvre quand les applications sont publiées. Refermer n'arrête rien pour ceux qui ont déjà activé.
-- « places » : nombre de sauvegardes activées au plus, absent = sans limite ; 25 au départ, pour rester dans l'offre gratuite de PowerSync (50 appareils connectés en même temps). « paused_at » : tout est arrêté depuis cette heure, absent = tout marche.
insert into public.app_config (key, value) values ('signup_open', 'false'), ('data_open', 'false'), ('files_open', 'false'), ('space', '5242880'), ('file_max', '1048576'), ('text_max', '5242880'), ('places', '25') on conflict (key) do nothing;
insert into public.app_config (key, value) values ('devices_max', '3') on conflict (key) do update set value = excluded.value;
create function prive.number(p_key text, p_default bigint) returns bigint language sql stable security definer set search_path = '' as
$$ select coalesce((select c.value::bigint from public.app_config c where c.key = p_key and c.value ~ '^\d{1,15}$'), p_default) $$;
create or replace function prive.devices_max() returns integer language sql stable security definer set search_path = '' as $$ select prive.number('devices_max', 3)::integer $$;
create function prive.paused() returns boolean language sql stable security definer set search_path = '' as $$ select prive.setting('paused_at') is not null $$;
update storage.buckets set file_size_limit = 1048576 where id = 'fichiers';

-- ---------------------------------------------------------------- les deux choix du compte

-- « …_on_at » : activé depuis. « …_off_at » : éteint depuis, et pas encore effacé.
alter table public.accounts add column data_on_at timestamptz, add column files_on_at timestamptz, add column data_off_at timestamptz, add column files_off_at timestamptz,
  add constraint choix_data check (data_on_at is null or data_off_at is null), add constraint choix_files check (files_on_at is null or files_off_at is null), add constraint fichiers_avec_sauvegarde check (files_on_at is null or data_on_at is not null);
-- Comptes de l'ancienne version : ce qui était ouvert le reste ; ce qui était fini garde ses trente jours à partir de maintenant.
insert into public.accounts as a (user_id, data_on_at, files_on_at, data_off_at, files_off_at)
  select u.id, case when r.entitled then now() end, case when r.entitled then now() end, case when not r.entitled then now() end, case when not r.entitled then now() end
  from auth.users u cross join lateral prive.rights(u.id) r where r.entitled or prive.used(u.id) + prive.text_used(u.id) > 0
  on conflict (user_id) do update set data_on_at = excluded.data_on_at, files_on_at = excluded.files_on_at, data_off_at = excluded.data_off_at, files_off_at = excluded.files_off_at;

-- Place pour les fichiers : la plus grande valeur entre celle de tout le monde, celle choisie pour ce compte et celle de sa clé.
create function prive.space(p_user uuid) returns bigint language sql stable security definer set search_path = '' as $$
  select greatest(prive.number('space', 5242880), (select a.space from public.accounts a where a.user_id = p_user), (select max(l.space) from public.licenses l where l.user_id = p_user and prive.is_valid(l)))
$$;
-- « data » et « files » : les choix de la personne. « live » : la sauvegarde marche en ce moment.
drop function prive.rights(uuid);
create function prive.rights(p_user uuid) returns table (data boolean, files boolean, suspended boolean, paused boolean, live boolean) language sql stable security definer set search_path = '' as $$
  select x.data, x.files, x.suspended, x.paused, x.data and not x.suspended and not x.paused
  from (select coalesce(a.data_on_at is not null, false) as data, coalesce(a.files_on_at is not null, false) as files, a.suspended_at is not null as suspended, prive.paused() as paused from (select 1) one left join public.accounts a on a.user_id = p_user) x
$$;

-- Qui peut écrire ses tâches et ses notes, et envoyer ses fichiers.
create function prive.may_save() returns boolean language plpgsql stable security definer set search_path = '' as $$
declare s uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
begin
  if s is not null and not exists (select 1 from auth.sessions x where x.id = s) then raise exception 'session fermée' using errcode = 'PT401'; end if;
  return (select r.live from prive.rights((select prive.me())) r);
end $$;
create function prive.may_send() returns boolean language sql stable security definer set search_path = '' as $$ select prive.may_save() and (select r.files from prive.rights((select prive.me())) r) $$;
do $$ declare t text; begin
  foreach t in array array['list_groups', 'lists', 'tasks', 'steps', 'notes', 'pins', 'files', 'categories'] loop
    execute format('alter policy "ajouter avec un abonnement" on public.%I with check (user_id = (select prive.me()) and (select prive.may_save()))', t);
    execute format('alter policy "modifier avec un abonnement" on public.%I using (user_id = (select prive.me())) with check (user_id = (select prive.me()) and (select prive.may_save()))', t);
    execute format('alter policy "ajouter avec un abonnement" on public.%I rename to "ajouter avec la sauvegarde"', t);
    execute format('alter policy "modifier avec un abonnement" on public.%I rename to "modifier avec la sauvegarde"', t);
  end loop;
end $$;
-- Les textes ne prennent plus la place des fichiers, et un fichier ne gêne jamais une tâche.
create or replace function prive.room(metadata jsonb) returns boolean language sql stable security definer set search_path = '' as $$
  select prive.used((select auth.uid())) + coalesce((metadata ->> 'size')::bigint, (metadata ->> 'contentLength')::bigint, prive.number('file_max', 1048576)) <= prive.space((select auth.uid()))
$$;
drop policy "envoyer avec un abonnement" on storage.objects;
create policy "envoyer ses fichiers" on storage.objects for insert to authenticated with check (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (select prive.me())::text and (select prive.may_send()) and prive.room(metadata));
create or replace function prive.add_text(p_user uuid, p_bytes bigint) returns void language plpgsql security definer set search_path = '' as $$
declare total bigint;
begin
  if p_bytes = 0 then return; end if;
  insert into public.accounts as a (user_id, text_bytes) values (p_user, greatest(0, p_bytes)) on conflict (user_id) do update set text_bytes = greatest(0, a.text_bytes + p_bytes) returning text_bytes into total;
  if p_bytes > 0 and total > prive.number('text_max', 5242880) then raise exception 'textes : plus de place' using errcode = '23514'; end if;
end $$;

-- Ce qui est proposé, lu avant même d'avoir un compte.
create function prive.free_place() returns boolean language sql stable security definer set search_path = '' as $$
  select prive.setting('places') is null or (select count(*) from public.accounts a where a.data_on_at is not null) < prive.number('places', 0)
$$;
create function public.service() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('signup', prive.setting('signup_open') is not distinct from 'true' and not prive.paused(), 'data', prive.setting('data_open') is not distinct from 'true' and prive.free_place() and not prive.paused(),
    'files', prive.setting('files_open') is not distinct from 'true' and not prive.paused(), 'paused', prive.paused(), 'space', prive.number('space', 5242880), 'file_max', prive.number('file_max', 1048576), 'devices', prive.devices_max())
$$;

-- Allume ou éteint « data » ou « files ». Rend « null » si c'est fait, sinon un mot. Éteindre est toujours possible.
-- Rallumer avant l'effacement reprend tout, même si les activations sont fermées ou complètes : la personne s'est peut-être trompée.
create function public.set_online(p_what text, p_on boolean) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); a public.accounts;
begin
  if me is null or prive.session_level(me) is null then raise exception 'sans compte' using errcode = '42501'; end if;
  if p_what is null or p_what not in ('data', 'files') or p_on is null then raise exception 'demande' using errcode = 'P0001'; end if;
  -- Une place se compte une seule fois, même si deux personnes activent ensemble.
  if p_on and p_what = 'data' then perform pg_advisory_xact_lock(hashtextextended('places', 0)); end if;
  insert into public.accounts (user_id) values (me) on conflict do nothing;
  select * into a from public.accounts x where x.user_id = me for update;
  if not p_on then
    update public.accounts x set files_on_at = null, files_off_at = case when x.files_on_at is not null then now() else x.files_off_at end,
      data_on_at = case when p_what = 'files' then x.data_on_at end, data_off_at = case when p_what = 'data' and x.data_on_at is not null then now() else x.data_off_at end where x.user_id = me;
    return null;
  end if;
  if a.suspended_at is not null then return 'suspendu'; end if;
  if prive.paused() then return 'pause'; end if;
  if not exists (select 1 from auth.users u where u.id = me and u.email_confirmed_at is not null) then return 'adresse'; end if;
  if p_what = 'data' then
    if a.data_on_at is not null then return null; end if;
    if a.data_off_at is null and prive.setting('data_open') is distinct from 'true' then return 'sauvegarde_fermee'; end if;
    if a.data_off_at is null and not prive.free_place() then return 'complet'; end if;
    update public.accounts x set data_on_at = now(), data_off_at = null where x.user_id = me;
  else
    if a.data_on_at is null then return 'sauvegarde_d_abord'; end if;
    if a.files_on_at is not null then return null; end if;
    if a.files_off_at is null and prive.setting('files_open') is distinct from 'true' then return 'fichiers_fermes'; end if;
    update public.accounts x set files_on_at = now(), files_off_at = null where x.user_id = me;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- appareils et clés

create or replace function public.device_join(p_id uuid, p_name text, p_system text, p_version text, p_new boolean) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); s uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
begin
  update public.devices d set system = p_system, version = p_version, session_id = s where d.user_id = me and d.id = p_id;
  if found then return 'ok'; end if;
  if not p_new then return 'retire'; end if;
  if not prive.may_save() then raise exception 'sauvegarde éteinte' using errcode = '42501'; end if;
  -- Deux appareils qui arrivent ensemble passent l'un après l'autre.
  perform pg_advisory_xact_lock(hashtextextended('appareils ' || me, 0));
  if (select count(*) from public.devices d where d.user_id = me) >= prive.devices_max() then return 'plein'; end if;
  insert into public.devices (user_id, id, name, system, version, session_id) values (me, p_id, left(btrim(p_name), 60), p_system, p_version, s) on conflict do nothing;
  return 'ok';
end $$;
-- Le signal régulier d'un appareil.
create or replace function public.device_seen(p_id uuid, p_name text, p_system text, p_version text, p_synced boolean, p_new boolean) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if public.device_join(p_id, p_name, p_system, p_version, p_new) <> 'ok' then return false; end if;
  if p_synced then update public.devices d set last_sync = now() where d.user_id = (select auth.uid()) and d.id = p_id; end if;
  return true;
end $$;
-- Une clé donne de la place, rien d'autre. Quand elle se termine, rien n'est effacé : seuls les nouveaux fichiers sont refusés tant que la place manque.
create or replace function public.redeem_license(p_key text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); l public.licenses; until_now timestamptz;
begin
  if me is null then raise exception 'sans compte' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('licence:' || me, 0));
  if exists (select 1 from public.accounts a where a.user_id = me and a.suspended_at is not null) then return 'suspendu'; end if;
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
  -- Une clé en mois prolonge celle qui court déjà, au lieu de la remplacer.
  select max(x.ends_at) into until_now from public.licenses x where x.user_id = me and prive.is_valid(x);
  l.ends_at := case when l.months is not null then greatest(now(), until_now) + make_interval(months => l.months) else l.until end;
  if exists (select 1 from public.licenses x where x.user_id = me and prive.is_valid(x) and x.space >= l.space and (x.ends_at is null or x.ends_at >= l.ends_at)) then return 'cle_inutile'; end if;
  update public.licenses x set user_id = me, activated_at = now(), ends_at = l.ends_at where x.id = l.id;
  return null;
end $$;

-- ---------------------------------------------------------------- effacement trente jours après

-- Un fichier en ligne est à effacer quand son compte n'existe plus, ou quand ses fichiers sont éteints depuis trente jours. Pendant une pause, rien ne s'efface.
create or replace function public.erasable_files(p_limit integer default 1000) returns setof text language sql stable security definer set search_path = '' as $$
  with owners as (select distinct (storage.foldername(o.name))[1] as folder from storage.objects o where o.bucket_id = 'fichiers'),
  over as (select w.folder from owners w left join auth.users u on u.id::text = w.folder left join public.accounts a on a.user_id = u.id
    where u.id is null or not prive.paused() and a.files_on_at is null and coalesce(a.files_off_at < now() - interval '30 days', true))
  select o.name from storage.objects o join over v on (storage.foldername(o.name))[1] = v.folder where o.bucket_id = 'fichiers' limit p_limit
$$;
-- Les textes. Le choix est relu compte verrouillé : rallumer à la dernière minute garde tout.
create or replace function prive.erase_due() returns integer language plpgsql security definer set search_path = '' as $$
declare who uuid; n integer := 0;
begin
  if prive.paused() then return 0; end if;
  for who in select a.user_id from public.accounts a where a.data_off_at < now() - interval '30 days' limit 200 loop
    perform 1 from public.accounts a where a.user_id = who and a.data_off_at < now() - interval '30 days' for update;
    if not found then continue; end if;
    perform prive.erase_online(who); update public.accounts a set text_bytes = 0, data_off_at = null where a.user_id = who; n := n + 1;
  end loop;
  update public.accounts a set files_off_at = null where a.files_off_at < now() - interval '30 days' and prive.used(a.user_id) = 0;
  return n;
end $$;

-- ---------------------------------------------------------------- comptes oubliés, et e-mails

-- Dernier signe d'une personne partie depuis deux ans, sinon « null ». Un compte suspendu reste : c'est à l'administrateur de décider.
create or replace function prive.idle_since(p_user uuid) returns timestamptz language sql stable security definer set search_path = '' as $$
  select x.at from (select greatest(u.created_at, u.last_sign_in_at, (select max(greatest(s.created_at, s.refreshed_at at time zone 'UTC')) from auth.sessions s where s.user_id = u.id), (select max(d.last_sync) from public.devices d where d.user_id = u.id)) as at from auth.users u where u.id = p_user and not prive.is_boss(u.id)) x
  where x.at < now() - interval '24 months' and not exists (select 1 from public.accounts a where a.user_id = p_user and a.suspended_at is not null)
$$;
-- Un seul avertissement reste : « inactif », trente jours avant la suppression d'un compte oublié.
delete from prive.mails where kind <> 'inactif';
alter table prive.mails drop constraint mails_kind_check, add constraint mails_kind_check check (kind = 'inactif');
-- Écrit depuis le site, sans application pour lire la réponse : elle part aussi par e-mail, si la personne en a laissé un.
alter table public.feedback add column lang text not null default 'fr' check (lang in ('fr', 'en', 'es'));
alter table public.support_replies add column mail_tried_at timestamptz, add column mailed_at timestamptz;

-- Les e-mails à envoyer maintenant, réservés pour une heure à celui qui les demande : la fonction en ligne « courrier ».
create or replace function public.mails_take(p_limit integer default 50) returns jsonb language plpgsql security definer set search_path = '' as $$
declare idle jsonb; answers jsonb; n integer := greatest(1, least(p_limit, 200));
begin
  perform pg_advisory_xact_lock(hashtextextended('courrier', 0));
  with taken as (
    update public.support_replies r set mail_tried_at = now() where r.id in (select x.id from public.support_replies x join public.feedback f on f.id = x.feedback_id
      where x.author = 'equipe' and x.mailed_at is null and x.at > now() - interval '3 days' and (x.mail_tried_at is null or x.mail_tried_at < now() - interval '55 minutes')
        and f.version = 'Site' and f.removed_at is null and f.email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' order by x.at limit n) returning r.*)
  select coalesce(jsonb_agg(jsonb_build_object('kind', 'reponse', 'id', t.id, 'email', f.email, 'lang', f.lang, 'text', t.text, 'message', f.message)), '[]') into answers from taken t join public.feedback f on f.id = t.feedback_id;
  with taken as (
    insert into prive.mails as m (user_id, kind, about) select u.id, 'inactif', x.at from auth.users u cross join lateral prive.idle_since(u.id) x (at) where x.at is not null and u.email <> '' and not prive.paused()
      and not exists (select 1 from prive.mails y where y.user_id = u.id and y.about = x.at and (y.sent_at is not null or y.tried_at > now() - interval '55 minutes')) limit n
    on conflict (user_id, kind, about) do update set tried_at = now(), tries = m.tries + 1 returning m.user_id, m.about)
  select coalesce(jsonb_agg(jsonb_build_object('kind', 'inactif', 'user', t.user_id, 'about', t.about, 'email', u.email, 'lang', coalesce(a.lang, 'fr'), 'zone', coalesce(a.zone, 'UTC'), 'erase_at', now() + interval '30 days')), '[]') into idle
    from taken t join auth.users u on u.id = t.user_id left join public.accounts a on a.user_id = t.user_id;
  return answers || idle;
end $$;
create function public.reply_mailed(p_id text) returns void language sql security definer set search_path = '' as $$ update public.support_replies r set mailed_at = now() where r.id = p_id $$;
create function prive.send_mails() returns void language plpgsql security definer set search_path = '' as $$
declare url text := prive.setting('functions_url');
begin
  if url is not null and prive.setting('mail_on') = 'true' then
    perform net.http_post(url := url || '/courrier', headers := jsonb_build_object('content-type', 'application/json', 'x-menage', prive.setting('menage_token')), body := '{}'::jsonb, timeout_milliseconds := 60000);
  end if;
end $$;
-- Une réponse à un message du site part tout de suite, sans attendre la tâche de chaque heure.
create function prive.reply_mail() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.author = 'equipe' and exists (select 1 from public.feedback f where f.id = new.feedback_id and f.version = 'Site' and f.email <> '') then perform prive.send_mails(); end if;
  return null;
end $$;
create trigger envoyer_reponse after insert on public.support_replies for each row execute function prive.reply_mail();

-- ---------------------------------------------------------------- une fois par heure

create or replace function prive.accounts_hourly() returns void language plpgsql security definer set search_path = '' as $$
declare who uuid; gone integer := 0;
begin
  delete from prive.account_tries t where t.at < now() - interval '1 hour';
  if not prive.paused() then
    -- Comptes oubliés : supprimés trente jours après l'avertissement, si la personne n'est pas revenue.
    for who in select m.user_id from prive.mails m where m.sent_at < now() - interval '30 days' and prive.idle_since(m.user_id) = m.about loop
      delete from auth.users u where u.id = who; gone := gone + 1;
    end loop;
    if gone > 0 then perform prive.note(gone || ' compte(s) supprimé(s) : aucune connexion depuis deux ans'); end if;
  end if;
  perform prive.erase_due(); perform prive.send_mails();
end $$;

-- ---------------------------------------------------------------- création de compte et suppression

-- L'adresse sans ce qui permet d'en écrire plusieurs pour une seule boîte : majuscules, « +mot », et les points de Gmail. Gardée une heure, contre les demandes en masse.
create function prive.mail_print(p_email text) returns text language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(case when x.host in ('gmail.com', 'googlemail.com') then replace(x.name, '.', '') || '@gmail.com' else x.name || '@' || x.host end, prive.setting('print_key'), 'sha256'), 'hex')
  from (select split_part(split_part(lower(btrim(p_email)), '@', 1), '+', 1) as name, split_part(lower(btrim(p_email)), '@', 2) as host) x
$$;
create or replace function public.account_try(p_sender text, p_email text) returns boolean language plpgsql security definer set search_path = '' as $$
declare mark text := prive.mail_print(p_email); ok boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('compte', 0));
  delete from prive.account_tries t where t.at < now() - interval '1 hour';
  select count(*) < 300 and count(*) filter (where t.sender = p_sender) < 10 and count(*) filter (where t.print = mark) < 4 into ok from prive.account_tries t;
  if ok then insert into prive.account_tries (sender, print) values (p_sender, mark); end if;
  return ok;
end $$;
-- Rend { done } quand c'est fait, { error } sinon. Demande une connexion de moins de dix minutes : l'application redonne le mot de passe, et le code du téléphone s'il y en a un.
create or replace function public.account_delete() returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); born timestamptz;
begin
  select x.created_at into born from auth.sessions x where x.id = ((select auth.jwt()) ->> 'session_id')::uuid and x.user_id = me;
  if me is null or born is null then raise exception 'sans compte' using errcode = '42501'; end if;
  if born < now() - interval '10 minutes' then return jsonb_build_object('error', 'reconnexion'); end if;
  if prive.is_boss(me) then return jsonb_build_object('error', 'administrateur'); end if;
  delete from auth.users u where u.id = me;
  perform prive.note('Un compte a été supprimé par la personne'); perform prive.menage();
  return jsonb_build_object('done', true);
end $$;

-- ---------------------------------------------------------------- état du compte

create or replace function public.cloud_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select prive.me()); r record; a public.accounts; l public.licenses; files bigint := prive.used(me); out jsonb;
begin
  select * into r from prive.rights(me); select * into a from public.accounts x where x.user_id = me;
  out := jsonb_build_object('active', r.live, 'now', now(), 'online', jsonb_build_object('data', r.data, 'files', r.files), 'devices_max', prive.devices_max(), 'file_max', prive.number('file_max', 1048576),
    'space', jsonb_build_object('files', files, 'text', coalesce(a.text_bytes, 0), 'total', prive.space(me), 'text_total', prive.number('text_max', 5242880)));
  if r.suspended then out := out || jsonb_build_object('suspended', true); end if;
  if r.paused then out := out || jsonb_build_object('paused', true); end if;
  if a.data_off_at is not null and files + a.text_bytes > 0 then out := out || jsonb_build_object('data_until', a.data_off_at + interval '30 days'); end if;
  if a.files_off_at is not null and files > 0 then out := out || jsonb_build_object('files_until', a.files_off_at + interval '30 days'); end if;
  select * into l from public.licenses x where x.user_id = me and prive.is_valid(x) order by x.space desc, x.ends_at desc nulls first limit 1;
  if found then out := out || jsonb_build_object('license', jsonb_build_object('tail', l.tail, 'ends_at', l.ends_at, 'space', l.space)); end if;
  return out || prive.two_step_state(me) || jsonb_build_object('epoch', prive.epoch(me));
end $$;

-- PowerSync ne voit que le jeton : sans le code du téléphone, ou sauvegarde éteinte, son destinataire change et PowerSync refuse la connexion au lieu de rendre une base vide.
-- « security definer » : Supabase appelle cette fonction avec un rôle qui ne voit pas « prive ». Une panne dans la lecture des droits ne doit empêcher personne de se connecter.
create or replace function public.jeton_de_connexion(event jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare who uuid := (event ->> 'user_id')::uuid; ok boolean := true;
begin
  if event -> 'claims' ->> 'aal' is distinct from 'aal2' and exists (select 1 from auth.mfa_factors f where f.user_id = who and f.status = 'verified') then
    return jsonb_set(event, '{claims,aud}', '"code_requis"');
  end if;
  begin select r.live or prive.is_boss(who) into ok from prive.rights(who) r; exception when others then ok := true; end;
  return case when ok then event else jsonb_set(event, '{claims,aud}', '"sans_droit"') end;
end $$;

-- ---------------------------------------------------------------- administration

-- Ce que prennent les fichiers de tous les comptes, en octets.
create function prive.files_bytes() returns bigint language sql stable security definer set search_path = '' as $$ select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint from storage.objects o where o.bucket_id = 'fichiers' $$;
create function public.admin_service() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return jsonb_build_object('signup', prive.setting('signup_open') is not distinct from 'true', 'data', prive.setting('data_open') is not distinct from 'true', 'files', prive.setting('files_open') is not distinct from 'true', 'paused', prive.paused(), 'paused_at', prive.setting('paused_at')::timestamptz,
    'space', prive.number('space', 5242880), 'file_max', prive.number('file_max', 1048576), 'text_max', prive.number('text_max', 5242880), 'devices', prive.devices_max(), 'places', case when prive.setting('places') is not null then prive.number('places', 0) end, 'files_total', prive.number('files_total_max', 838860800),
    'totals', (select jsonb_build_object('accounts', (select count(*) from auth.users u where not prive.is_boss(u.id)), 'data', count(a.data_on_at), 'files', count(a.files_on_at), 'bytes', prive.files_bytes()) from public.accounts a where not prive.is_boss(a.user_id)));
end $$;
-- Seulement les réglages à changer, par exemple { "data": false, "places": 40 }. Ne touche que la base : répond même si un autre service est en panne.
create function public.admin_service_set(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare x record; was text; since timestamptz; n bigint;
begin
  perform prive.need_admin();
  if jsonb_typeof(p) is distinct from 'object' or exists (select 1 from jsonb_object_keys(p) k where k not in ('signup', 'data', 'files', 'paused', 'space', 'file_max', 'text_max', 'devices', 'places', 'files_total')) then raise exception 'demande' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_each(p) e where e.key in ('signup', 'data', 'files', 'paused') and jsonb_typeof(e.value) <> 'boolean') then raise exception 'demande' using errcode = 'P0001'; end if;
  for x in select e.key, e.value from jsonb_each(p) e where e.key in ('space', 'file_max', 'text_max', 'devices', 'places', 'files_total') and not (e.key = 'places' and e.value = 'null') loop
    if jsonb_typeof(x.value) <> 'number' or x.value::text !~ '^\d{1,15}$' then raise exception 'nombre' using errcode = 'P0001'; end if;
    n := x.value::text::bigint;
    if not (case x.key when 'space' then n between 0 and 1073741824 when 'file_max' then n between 102400 and 52428800 when 'text_max' then n between 1048576 and 104857600 when 'devices' then n between 1 and 10 when 'files_total' then n between 104857600 and 1099511627776 else n between 0 and 1000000 end) then raise exception 'nombre' using errcode = 'P0001'; end if;
  end loop;
  for x in select v.key, v.value, v.line from (values
    ('signup_open', p ->> 'signup', case when (p ->> 'signup')::boolean then 'Inscriptions ouvertes' else 'Inscriptions fermées' end),
    ('data_open', p ->> 'data', case when (p ->> 'data')::boolean then 'Sauvegarde en ligne : activations ouvertes' else 'Sauvegarde en ligne : activations fermées' end),
    ('files_open', p ->> 'files', case when (p ->> 'files')::boolean then 'Fichiers en ligne : activations ouvertes' else 'Fichiers en ligne : activations fermées' end),
    ('space', p ->> 'space', 'Place pour les fichiers : ' || prive.megas((p ->> 'space')::bigint)), ('file_max', p ->> 'file_max', 'Taille d''un fichier : ' || prive.megas((p ->> 'file_max')::bigint)),
    ('text_max', p ->> 'text_max', 'Place pour les textes : ' || prive.megas((p ->> 'text_max')::bigint)), ('devices_max', p ->> 'devices', 'Appareils par compte : ' || (p ->> 'devices')), ('places', p ->> 'places', 'Sauvegardes activées au plus : ' || (p ->> 'places')),
    ('files_total_max', p ->> 'files_total', 'Place pour les fichiers de tous les comptes : ' || prive.megas((p ->> 'files_total')::bigint))) v (key, value, line) where v.value is not null loop
    if prive.setting(x.key) is distinct from x.value then
      insert into public.app_config (key, value) values (x.key, x.value) on conflict (key) do update set value = excluded.value; perform prive.note(x.line);
    end if;
  end loop;
  if p -> 'places' = 'null' then delete from public.app_config c where c.key = 'places'; if found then perform prive.note('Sauvegardes activées : sans limite'); end if; end if;
  if p ? 'file_max' then update storage.buckets b set file_size_limit = (p ->> 'file_max')::bigint where b.id = 'fichiers'; end if;
  was := prive.setting('paused_at');
  if (p ->> 'paused')::boolean and was is null then
    insert into public.app_config (key, value) values ('paused_at', now()::text); perform prive.note('Service en pause');
  elsif not (p ->> 'paused')::boolean and was is not null then
    -- Les trente jours n'ont pas couru pendant la pause.
    since := was::timestamptz; delete from public.app_config c where c.key = 'paused_at';
    update public.accounts a set data_off_at = a.data_off_at + (now() - greatest(since, a.data_off_at)), files_off_at = a.files_off_at + (now() - greatest(since, a.files_off_at)) where a.data_off_at is not null or a.files_off_at is not null;
    update prive.mails m set sent_at = m.sent_at + (now() - greatest(since, m.sent_at)) where m.sent_at is not null;
    perform prive.note('Service remis en marche');
  end if;
  return public.admin_service();
end $$;
drop function public.admin_user_delete(uuid, boolean);
create function public.admin_user_delete(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin(); perform prive.need_user(p_user);
  perform prive.note('Compte ' || prive.mail(p_user) || ' supprimé');
  delete from auth.users where id = p_user;
  perform prive.menage();
end $$;
create or replace function public.admin_user_space(p_user uuid, p_space bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin(); perform prive.need_user(p_user, true);
  insert into public.accounts as a (user_id, space) values (p_user, p_space) on conflict (user_id) do update set space = excluded.space;
  perform prive.note('Place en ligne de ' || prive.mail(p_user) || ' : ' || coalesce(prive.megas(p_space), 'celle de tout le monde'));
end $$;
create or replace function public.admin_users() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return (
    with files as (select (storage.foldername(o.name))[1] as folder, sum((o.metadata ->> 'size')::bigint)::bigint as n from storage.objects o where o.bucket_id = 'fichiers' group by 1)
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', u.id, 'email', u.email, 'created_at', u.created_at, 'admin', u.id = (select auth.uid()),
      'seen_at', greatest(u.last_sign_in_at, d.last), 'suspended_at', a.suspended_at,
      'data_on_at', a.data_on_at, 'files_on_at', a.files_on_at,
      'data_until', case when coalesce(f.n, 0) + a.text_bytes > 0 then a.data_off_at + interval '30 days' end, 'files_until', case when f.n > 0 then a.files_off_at + interval '30 days' end,
      'license', case when l.id is not null then jsonb_build_object('id', l.id, 'note', l.note, 'ends_at', l.ends_at, 'space', l.space) end,
      'space', jsonb_build_object('used', coalesce(f.n, 0) + coalesce(a.text_bytes, 0), 'files', coalesce(f.n, 0), 'text', coalesce(a.text_bytes, 0), 'total', prive.space(u.id), 'text_total', prive.number('text_max', 5242880), 'own', a.space),
      'two_step', case when m.since is not null then jsonb_build_object('since', m.since, 'rescue', prive.rescue_ok(u.id)) end,
      'devices', coalesce(d.list, '[]')) order by u.created_at desc), '[]')
    from auth.users u left join public.accounts a on a.user_id = u.id left join files f on f.folder = u.id::text
    left join lateral (select * from public.licenses x where x.user_id = u.id and prive.is_valid(x) order by x.space desc, x.ends_at desc nulls first limit 1) l on true
    left join lateral (select max(x.last_sync) as last, jsonb_agg(jsonb_build_object('name', x.name, 'system', x.system, 'version', x.version, 'last_sync', x.last_sync) order by x.last_sync desc nulls last) as list from public.devices x where x.user_id = u.id) d on true
    left join lateral (select min(x.created_at) as since from auth.mfa_factors x where x.user_id = u.id and x.status = 'verified') m on true);
end $$;
create or replace function public.admin_manual(p_name text, p_value text) returns void language plpgsql security definer set search_path = '' as $$
declare line text := case split_part(p_name, '_', 1) when 'supabase' then 'Chiffres de Supabase réglés' when 'powersync' then 'Chiffres de PowerSync réglés' when 'claude' then 'Chiffres de Claude réglés' else 'Taux et frais réglés' end;
begin
  perform prive.need_admin();
  if p_value is null then delete from prive.manual x where x.name = p_name; else insert into prive.manual (name, value) values (p_name, p_value) on conflict (name) do update set value = excluded.value, at = now(); end if;
  if not exists (select 1 from prive.admin_log l where l.text = line and (l.at at time zone 'Pacific/Noumea')::date = (now() at time zone 'Pacific/Noumea')::date) then perform prive.note(line); end if;
end $$;

-- ---------------------------------------------------------------- ce qui servait à vendre

drop function public.offre(), public.start_trial(text, text, text), public.account_keep(), public.subscriber_count(), public.checkout_state(uuid), public.checkout_save(uuid, text, text), public.server_note(text),
  public.admin_offer(), public.admin_offer_set(boolean, boolean, integer, integer), public.admin_trial_extend(uuid, integer), public.admin_trials(), public.admin_figures();
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'save_subscription' loop execute format('drop function %s', f); end loop;
end $$;
drop table prive.checkouts, prive.trials, prive.old_trials, public.refunds, public.payments, public.subscriptions;
drop function prive.watch_subscription(), prive.keep_print(), prive.keep_suspended(uuid), prive.trial_state(uuid), prive.trial_days(), prive.trial_print(text), prive.delete_at(uuid), prive.erase_at(uuid, timestamptz), prive.subscriber(), prive.offer_space(), prive.is_open(text), prive.is_active(text);
alter table public.accounts drop column entitled_at, drop column delete_asked_at;
delete from public.app_config where key in ('trial_open', 'sale_open', 'trial_days', 'product_id', 'price_mois', 'price_an', 'amount_price_mois', 'amount_price_an', 'webhook_id', 'webhook_secret', 'webhook_events', 'checkout_url', 'payments_cursor', 'setup_token', 'test');
delete from prive.manual where name like 'paddle%';

-- ---------------------------------------------------------------- droits

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'prive'::regnamespace and p.proname in ('number', 'paused', 'space', 'rights', 'free_place', 'send_mails', 'reply_mail', 'mail_print', 'files_bytes') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('set_online', 'admin_service', 'admin_service_set', 'admin_user_delete') loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function public.reply_mailed(text) from public, anon, authenticated; grant execute on function public.reply_mailed(text) to service_role;
revoke all on function prive.may_save(), prive.may_send() from public, anon; grant execute on function prive.may_save(), prive.may_send() to authenticated;
grant execute on function public.service() to anon, authenticated, service_role;

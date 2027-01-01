-- Renforcements avant que le code soit lisible par tous. Rien ici ne change ce que voit une personne qui utilise l'application normalement.

-- ---------------------------------------------------------------- session fermée

-- Un appareil retiré garde un jeton valable jusqu'à une heure. Avant, seules les écritures étaient refusées ; maintenant tout l'est, lecture comprise.
-- Le code du téléphone d'abord : relié depuis un autre appareil, il ferme les sessions, et c'est lui qu'il faut demander à la personne.
create or replace function prive.me() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); s uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
begin
  if (select auth.jwt()) ->> 'aal' is distinct from 'aal2' and exists (select 1 from auth.mfa_factors f where f.user_id = me and f.status = 'verified') then
    raise exception 'code_requis' using errcode = 'PT401';
  end if;
  if s is not null and not exists (select 1 from auth.sessions x where x.id = s) then raise exception 'session fermée' using errcode = 'PT401'; end if;
  return me;
end $$;
create or replace function prive.may_save() returns boolean language sql stable security definer set search_path = '' as $$ select r.live from prive.rights((select prive.me())) r $$;

-- Un appareil dont la session est fermée doit quand même apprendre s'il a été retiré. Il n'obtient que cette réponse, et rien n'est écrit.
create or replace function public.device_join(p_id uuid, p_name text, p_system text, p_version text, p_new boolean) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid; s uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
begin
  if s is not null and not p_new and not exists (select 1 from auth.sessions x where x.id = s) then
    return case when exists (select 1 from public.devices d where d.user_id = (select auth.uid()) and d.id = p_id) then 'ok' else 'retire' end;
  end if;
  me := prive.me();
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
create or replace function public.device_seen(p_id uuid, p_name text, p_system text, p_version text, p_synced boolean, p_new boolean) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if public.device_join(p_id, p_name, p_system, p_version, p_new) <> 'ok' then return false; end if;
  if p_synced then update public.devices d set last_sync = now() where d.user_id = (select auth.uid()) and d.id = p_id and d.session_id = ((select auth.jwt()) ->> 'session_id')::uuid and exists (select 1 from auth.sessions x where x.id = d.session_id); end if;
  return true;
end $$;

-- ---------------------------------------------------------------- fichiers

-- L'identifiant sert de nom de fichier sur les appareils : rien d'autre que des lettres, des chiffres et des tirets. Les lignes déjà là ne sont pas relues.
alter table public.files add constraint files_id_simple check (id ~ '^[A-Za-z0-9_-]{1,64}$') not valid;
-- Tous les fichiers de tous les comptes, en octets : au-delà, plus aucun envoi, et plus de nouvelle activation. À garder sous la limite de l'offre de Supabase.
insert into public.app_config (key, value) values ('files_total_max', '838860800') on conflict (key) do nothing;
create function prive.project_room(p_bytes bigint) returns boolean language sql stable security definer set search_path = '' as $$
  select prive.files_bytes() + p_bytes <= prive.number('files_total_max', 838860800)
$$;
-- Le nombre de fichiers est limité aussi : des fichiers vides ne prendraient aucune place.
create or replace function prive.room(metadata jsonb) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); size bigint := coalesce((metadata ->> 'size')::bigint, (metadata ->> 'contentLength')::bigint, prive.number('file_max', 1048576)); space bigint := prive.space(me);
begin
  return prive.used(me) + size <= space and prive.project_room(size)
    and (select count(*) from storage.objects o where o.bucket_id = 'fichiers' and o.name collate "C" >= me::text || '/' and o.name collate "C" < me::text || '0') < greatest(100, space / 4096);
end $$;
-- Seulement les deux sortes d'envoi dont la taille est vérifiée. Un lien d'envoi signé ne l'est qu'à sa création, sans connaître la taille.
drop policy "envoyer ses fichiers" on storage.objects;
create policy "envoyer ses fichiers" on storage.objects for insert to authenticated with check (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (select prive.me())::text and (select prive.may_send()) and prive.room(metadata)
  and regexp_replace((select storage.operation()), '^storage\.', '') in ('object.upload', 'tus.upload.create', 'tus.upload.part'));
create or replace function public.service() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('signup', prive.setting('signup_open') is not distinct from 'true' and not prive.paused(), 'data', prive.setting('data_open') is not distinct from 'true' and prive.free_place() and not prive.paused(),
    'files', prive.setting('files_open') is not distinct from 'true' and not prive.paused() and prive.project_room(0), 'paused', prive.paused(), 'space', prive.number('space', 5242880), 'file_max', prive.number('file_max', 1048576), 'devices', prive.devices_max())
$$;

-- ---------------------------------------------------------------- demandes en masse

-- Création de compte et mot de passe oublié se comptent à part : remplir l'un ne ferme pas l'autre. Rend « ok », « trop », « adresse » (cette boîte a déjà reçu ses quatre e-mails) ou « suspendu ».
alter table prive.account_tries add column what text not null default 'creer' check (what in ('creer', 'oublie'));
-- Empreintes des adresses dont le compte était suspendu quand il a été supprimé : elles ne recréent pas de compte pendant deux ans.
create table prive.suspended (print text primary key, at timestamptz not null default now());
alter table prive.suspended enable row level security;
drop function public.account_try(text, text);
create function public.account_try(p_sender text, p_email text, p_what text) returns text language plpgsql security definer set search_path = '' as $$
declare mark text := prive.mail_print(p_email); n record;
begin
  perform pg_advisory_xact_lock(hashtextextended('compte', 0));
  delete from prive.account_tries t where t.at < now() - interval '1 hour';
  if p_what = 'creer' and exists (select 1 from prive.suspended s where s.print = mark) then return 'suspendu'; end if;
  select count(*) filter (where t.what = p_what) as everyone, count(*) filter (where t.sender = p_sender) as sender, count(*) filter (where t.print = mark and t.what = p_what) as box into n from prive.account_tries t;
  if n.everyone >= 300 or n.sender >= 10 then return 'trop'; end if;
  insert into prive.account_tries (sender, print, what) values (p_sender, mark, p_what);
  return case when n.box >= 4 then 'adresse' else 'ok' end;
end $$;

-- Le « Support technique » : compter et enregistrer d'un seul geste, pour que des demandes simultanées ne passent pas toutes.
-- Rend « ok », « avis » (à signaler aussi par e-mail, vingt par jour au plus : ils partagent leur limite avec les e-mails des comptes), « deja » ou « trop ».
create function public.support_send(p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare tell boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('support', 0));
  if exists (select 1 from public.feedback f where f.id = p ->> 'id') then return 'deja'; end if;
  if (select count(*) filter (where f.sender = p ->> 'sender' and f.received_at > now() - interval '1 hour') >= 6 or count(*) >= 2000 from public.feedback f where f.received_at > now() - interval '1 day' and f.sender <> '') then return 'trop'; end if;
  tell := (select count(*) < 20 from public.feedback f where f.emailed_at > now() - interval '1 day');
  insert into public.feedback (id, kind, part, device, importance, message, email, version, lang, user_id, key_hash, sender, emailed_at)
    values (p ->> 'id', p ->> 'kind', p ->> 'part', p ->> 'device', p ->> 'importance', p ->> 'message', p ->> 'email', p ->> 'version', p ->> 'lang', (p ->> 'user_id')::uuid, p ->> 'key_hash', p ->> 'sender', case when tell then now() end);
  return case when tell then 'avis' else 'ok' end;
end $$;
-- La suite d'un échange. Rend « ok », « trop » ou « absent ».
create function public.support_follow(p_id text, p_keys text[], p_user uuid, p_reply text, p_text text, p_sender text) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('support', 0));
  if (select count(*) filter (where r.sender = p_sender and r.at > now() - interval '1 hour') >= 12 or count(*) >= 2000 from public.support_replies r where r.at > now() - interval '1 day' and r.sender <> '') then return 'trop'; end if;
  return case when public.support_answer(p_id, p_keys, p_user, p_reply, p_text, p_sender) then 'ok' else 'absent' end;
end $$;

-- ---------------------------------------------------------------- suppression d'un compte

-- L'adresse ne reste nulle part : ni dans le journal de l'administration, ni avec les messages au support. Celle d'un compte suspendu laisse seulement son empreinte.
create function prive.forget(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
declare mail text := (select u.email from auth.users u where u.id = p_user);
begin
  if coalesce(mail, '') = '' then return; end if;
  if exists (select 1 from public.accounts a where a.user_id = p_user and a.suspended_at is not null) then insert into prive.suspended (print) values (prive.mail_print(mail)) on conflict (print) do update set at = now(); end if;
  update prive.admin_log l set text = replace(l.text, mail, '[compte supprimé]') where strpos(l.text, mail) > 0;
  update public.feedback f set email = '' where f.user_id = p_user or lower(f.email) = lower(mail);
end $$;
create or replace function public.account_delete() returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); born timestamptz;
begin
  select x.created_at into born from auth.sessions x where x.id = ((select auth.jwt()) ->> 'session_id')::uuid and x.user_id = me;
  if me is null or born is null then raise exception 'sans compte' using errcode = '42501'; end if;
  if born < now() - interval '10 minutes' then return jsonb_build_object('error', 'reconnexion'); end if;
  if prive.is_boss(me) then return jsonb_build_object('error', 'administrateur'); end if;
  perform prive.forget(me); delete from auth.users u where u.id = me;
  perform prive.note('Un compte a été supprimé par la personne'); perform prive.menage();
  return jsonb_build_object('done', true);
end $$;
create or replace function public.admin_user_delete(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin(); perform prive.need_user(p_user);
  perform prive.forget(p_user); delete from auth.users where id = p_user;
  perform prive.note('Un compte a été supprimé depuis l’administration'); perform prive.menage();
end $$;
create or replace function prive.accounts_hourly() returns void language plpgsql security definer set search_path = '' as $$
declare who uuid; gone integer := 0;
begin
  delete from prive.account_tries t where t.at < now() - interval '1 hour';
  delete from prive.suspended s where s.at < now() - interval '24 months'; delete from prive.admin_log l where l.at < now() - interval '12 months';
  if not prive.paused() then
    -- Comptes oubliés : supprimés trente jours après l'avertissement, si la personne n'est pas revenue.
    for who in select m.user_id from prive.mails m where m.kind = 'inactif' and m.sent_at < now() - interval '30 days' and prive.idle_since(m.user_id) = m.about loop
      perform prive.forget(who); delete from auth.users u where u.id = who; gone := gone + 1;
    end loop;
    if gone > 0 then perform prive.note(gone || ' compte(s) supprimé(s) : aucune connexion depuis deux ans'); end if;
  end if;
  perform prive.erase_due(); perform prive.send_mails();
end $$;

-- ---------------------------------------------------------------- double authentification retirée : la personne est prévenue aussi par e-mail

alter table prive.mails drop constraint mails_kind_check, add constraint mails_kind_check check (kind in ('inactif', 'protection'));
create or replace function public.mails_take(p_limit integer default 50) returns jsonb language plpgsql security definer set search_path = '' as $$
declare people jsonb; answers jsonb; n integer := greatest(1, least(p_limit, 200));
begin
  perform pg_advisory_xact_lock(hashtextextended('courrier', 0));
  with taken as (
    update public.support_replies r set mail_tried_at = now() where r.id in (select x.id from public.support_replies x join public.feedback f on f.id = x.feedback_id
      where x.author = 'equipe' and x.mailed_at is null and x.at > now() - interval '3 days' and (x.mail_tried_at is null or x.mail_tried_at < now() - interval '55 minutes')
        and f.version = 'Site' and f.removed_at is null and f.email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' order by x.at limit n) returning r.*)
  select coalesce(jsonb_agg(jsonb_build_object('kind', 'reponse', 'id', t.id, 'email', f.email, 'lang', f.lang, 'text', t.text, 'message', f.message)), '[]') into answers from taken t join public.feedback f on f.id = t.feedback_id;
  with due as (
    select u.id, 'inactif' as kind, x.at as about from auth.users u cross join lateral prive.idle_since(u.id) x (at) where x.at is not null and u.email <> '' and not prive.paused()
    union all select t.user_id, 'protection', t.off_at from prive.two_step t join auth.users u on u.id = t.user_id where t.off_at > now() - interval '3 days' and u.email <> ''),
  taken as (
    insert into prive.mails as m (user_id, kind, about) select d.id, d.kind, d.about from due d
      where not exists (select 1 from prive.mails y where y.user_id = d.id and y.kind = d.kind and y.about = d.about and (y.sent_at is not null or y.tried_at > now() - interval '55 minutes')) order by d.kind desc, d.about limit n
    on conflict (user_id, kind, about) do update set tried_at = now(), tries = m.tries + 1 returning m.user_id, m.kind, m.about)
  select coalesce(jsonb_agg(jsonb_build_object('kind', t.kind, 'user', t.user_id, 'about', t.about, 'email', u.email, 'lang', coalesce(a.lang, 'fr'), 'zone', coalesce(a.zone, 'UTC'), 'erase_at', now() + interval '30 days')), '[]') into people
    from taken t join auth.users u on u.id = t.user_id left join public.accounts a on a.user_id = t.user_id;
  return answers || people;
end $$;
create function prive.protection_mail() returns trigger language plpgsql security definer set search_path = '' as $$ begin perform prive.send_mails(); return null; end $$;
create trigger prevenir after insert or update of off_at on prive.two_step for each row when (new.off_at is not null) execute function prive.protection_mail();

-- ---------------------------------------------------------------- droits

revoke all on function prive.project_room(bigint), prive.forget(uuid), prive.protection_mail() from public, anon, authenticated;
revoke all on prive.suspended from public, anon, authenticated;
revoke all on function public.account_try(text, text, text), public.support_send(jsonb), public.support_follow(text, text[], uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.account_try(text, text, text), public.support_send(jsonb), public.support_follow(text, text[], uuid, text, text, text) to service_role;

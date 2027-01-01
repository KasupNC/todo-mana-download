-- Sécurité du compte : double authentification facultative, et 2 Mo au plus par fichier en ligne.

-- ---------------------------------------------------------------- code du téléphone

-- Une personne qui a relié un téléphone doit donner son code à chaque connexion. Avec le mot de passe seul (« aal1 »), la base refuse tout.
-- Toujours une erreur, jamais une réponse vide : un appareil croirait que ses données ont été supprimées ailleurs et effacerait les siennes.
-- « PT401 » n'est pas un refus de la ligne : l'appareil garde son changement et ne le met pas de côté. Sans téléphone relié, rien ne change.
-- À utiliser partout à la place de auth.uid(), dans les règles comme dans les fonctions ouvertes à l'application.
create function prive.me() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if (select auth.jwt()) ->> 'aal' is distinct from 'aal2' and exists (select 1 from auth.mfa_factors f where f.user_id = me and f.status = 'verified') then
    raise exception 'code_requis' using errcode = 'PT401';
  end if;
  return me;
end $$;
revoke all on function prive.me() from public;
grant execute on function prive.me() to authenticated, service_role;

-- Dans la comparaison elle-même : la base l'évalue avant de chercher les lignes, donc aussi quand il n'y en a aucune.
do $$ declare t text; begin
  foreach t in array array['list_groups', 'lists', 'tasks', 'steps', 'notes', 'pins', 'files'] loop
    execute format('alter policy "voir ses lignes" on public.%I using (user_id = (select prive.me()))', t);
    execute format('alter policy "ajouter avec un abonnement" on public.%I with check (user_id = (select prive.me()) and (select prive.subscriber()))', t);
    execute format('alter policy "modifier avec un abonnement" on public.%I using (user_id = (select prive.me())) with check (user_id = (select prive.me()) and (select prive.subscriber()))', t);
    execute format('alter policy "supprimer ses lignes" on public.%I using (user_id = (select prive.me()))', t);
  end loop;
end $$;
alter policy "voir son abonnement" on public.subscriptions using (user_id = (select prive.me()));
alter policy "voir ses appareils" on public.devices using (user_id = (select prive.me()));
alter policy "renommer ses appareils" on public.devices using (user_id = (select prive.me())) with check (user_id = (select prive.me()));
alter policy "voir ses fichiers" on storage.objects using (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (select prive.me())::text);
alter policy "envoyer avec un abonnement" on storage.objects with check (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (select prive.me())::text and (select prive.subscriber()) and prive.room(metadata));
alter policy "supprimer ses fichiers" on storage.objects using (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (select prive.me())::text);

-- Les fonctions passent à côté de ces règles : chacune demande la même vérification. « device_seen » le fait par « device_join ».
create or replace function prive.subscriber() returns boolean language plpgsql stable security definer set search_path = '' as $$
declare s uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
begin
  if s is not null and not exists (select 1 from auth.sessions x where x.id = s) then raise exception 'session fermée' using errcode = 'PT401'; end if;
  return (select r.entitled and not r.suspended from prive.rights((select prive.me())) r);
end $$;

create or replace function public.cloud_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select prive.me()); r record; s public.subscriptions; l public.licenses; files bigint := prive.used(me); texts bigint := prive.text_used(me); live boolean; out jsonb;
begin
  select * into r from prive.rights(me);
  live := (r.paid or r.licensed) and not r.suspended;
  out := jsonb_build_object('active', live, 'space', jsonb_build_object('used', files + texts, 'total', r.space, 'text', texts), 'devices_max', prive.devices_max());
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
  if not r.entitled and files > 0 then out := out || jsonb_build_object('files_until', greatest(r.sub_end, r.lic_end) + interval '30 days'); end if;
  return out;
end $$;

create or replace function public.device_join(p_id uuid, p_name text, p_system text, p_version text, p_new boolean) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); s uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
begin
  update public.devices d set system = p_system, version = p_version, session_id = s where d.user_id = me and d.id = p_id;
  if found then return 'ok'; end if;
  if not p_new then return 'retire'; end if;
  if not prive.subscriber() then raise exception 'sans abonnement' using errcode = '42501'; end if;
  -- Deux appareils qui arrivent ensemble passent l'un après l'autre.
  perform pg_advisory_xact_lock(hashtextextended('appareils ' || me, 0));
  if (select count(*) from public.devices d where d.user_id = me) >= prive.devices_max() then return 'plein'; end if;
  insert into public.devices (user_id, id, name, system, version, session_id) values (me, p_id, left(btrim(p_name), 60), p_system, p_version, s) on conflict do nothing;
  return 'ok';
end $$;

create or replace function public.remove_device(p_id uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); mine uuid := ((select auth.jwt()) ->> 'session_id')::uuid; s uuid;
begin
  delete from public.devices d where d.user_id = me and d.id = p_id returning d.session_id into s;
  if not found then return false; end if;
  -- Sans sa session, l'appareil ne peut plus renouveler son accès, même s'il ne demande rien à la base. La session de l'appareil qui demande reste ouverte.
  delete from auth.sessions a where a.id = s and a.user_id = me and a.id is distinct from mine;
  return true;
end $$;

create or replace function public.remove_other_devices(p_id uuid) returns integer language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); mine uuid := ((select auth.jwt()) ->> 'session_id')::uuid; n integer;
begin
  if me is null or mine is null then raise exception 'sans compte' using errcode = '42501'; end if;
  delete from public.devices d where d.user_id = me and d.id is distinct from p_id;
  get diagnostics n = row_count;
  delete from auth.sessions a where a.user_id = me and a.id is distinct from mine;
  return n;
end $$;

create or replace function public.redeem_license(p_key text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); l public.licenses; r record; until_now timestamptz;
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

-- PowerSync ne voit que le jeton. Avec le mot de passe seul, le jeton d'un compte protégé change de destinataire : PowerSync, qui n'accepte que « authenticated », refuse la connexion au lieu de rendre une base vide.
-- À choisir dans Supabase : Authentication, Hooks, « Customize Access Token (JWT) Claims ».
create function public.jeton_de_connexion(event jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if event -> 'claims' ->> 'aal' is distinct from 'aal2' and exists (select 1 from auth.mfa_factors f where f.user_id = (event ->> 'user_id')::uuid and f.status = 'verified') then
    return jsonb_set(event, '{claims,aud}', '"code_requis"');
  end if;
  return event;
end $$;
revoke all on function public.jeton_de_connexion(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.jeton_de_connexion(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------- 2 Mo par fichier

-- Comme FILE_MAX dans src/coeur/cloud.ts. L'espace d'un compte reste de 25 Mo, et les fichiers plus gros déjà en ligne restent.
update storage.buckets set file_size_limit = 2097152 where id = 'fichiers';
-- Sans taille annoncée, un fichier compte pour le plus gros permis.
create or replace function prive.room(metadata jsonb) returns boolean language sql stable security definer set search_path = '' as $$
  select prive.used((select auth.uid())) + prive.text_used((select auth.uid())) + coalesce((metadata ->> 'size')::bigint, (metadata ->> 'contentLength')::bigint, 2097152) <= (select r.space from prive.rights((select auth.uid())) r)
$$;

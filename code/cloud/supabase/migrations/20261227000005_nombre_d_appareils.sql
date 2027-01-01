-- Nombre d'appareils synchronisés par compte, avec un abonnement comme avec une licence.

-- Réglable à tout moment, sans nouvelle version de l'application : ligne « devices_max » de app_config.
-- Baisser ce nombre ne déconnecte personne : seul un nouvel appareil est refusé.
insert into public.app_config (key, value) values ('devices_max', '2') on conflict (key) do nothing;
create function prive.devices_max() returns integer language sql stable security definer set search_path = '' as
$$ select coalesce((select c.value::integer from public.app_config c where c.key = 'devices_max' and c.value ~ '^\d{1,6}$'), 2) $$;
revoke all on function prive.devices_max() from public;
grant execute on function prive.devices_max() to service_role;

-- Un appareil retiré garde un code d'accès valable une heure au plus, mais plus de session : la base refuse aussitôt ce qu'il envoie.
-- « PT401 » n'est pas un refus de la ligne : l'appareil garde son changement et ne le met pas de côté.
create or replace function prive.subscriber() returns boolean language plpgsql stable security definer set search_path = '' as $$
declare s uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
begin
  if s is not null and not exists (select 1 from auth.sessions x where x.id = s) then raise exception 'session fermée' using errcode = 'PT401'; end if;
  return (select r.entitled and not r.suspended from prive.rights((select auth.uid())) r);
end $$;

-- Demande une place avant tout échange. « ok », « plein » : le compte a déjà tous ses appareils, « retire » : la personne a retiré celui-ci depuis un autre.
-- « p_new » n'est vrai qu'après une connexion avec le mot de passe.
create function public.device_join(p_id uuid, p_name text, p_system text, p_version text, p_new boolean) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); s uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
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
revoke all on function public.device_join(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.device_join(uuid, text, text, text, boolean) to authenticated;

-- Le signal régulier. Jusqu'à la 0.4.1.5, il inscrivait aussi l'appareil : un appareil de trop reçoit « faux » et se déconnecte, avec ses données.
create or replace function public.device_seen(p_id uuid, p_name text, p_system text, p_version text, p_synced boolean, p_new boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if public.device_join(p_id, p_name, p_system, p_version, p_new) <> 'ok' then return false; end if;
  if p_synced then update public.devices d set last_sync = now() where d.user_id = (select auth.uid()) and d.id = p_id; end if;
  return true;
end $$;

-- L'application affiche ce nombre.
create or replace function public.cloud_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r record; s public.subscriptions; l public.licenses; files bigint := prive.used(me); texts bigint := prive.text_used(me); live boolean; out jsonb;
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

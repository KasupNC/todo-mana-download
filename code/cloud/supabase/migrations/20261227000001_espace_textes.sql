-- L'espace d'un compte compte aussi ses textes, et tous les autres appareils peuvent être déconnectés d'un coup.

-- ---------------------------------------------------------------- textes comptés dans l'espace

-- « text_bytes » est déjà tenu à jour à chaque écriture (voir prive.count_text) : lire l'espace ne parcourt donc aucune tâche.
create function prive.text_used(p_user uuid) returns bigint language sql stable security definer set search_path = '' as
$$ select coalesce((select a.text_bytes from public.accounts a where a.user_id = p_user), 0) $$;
revoke all on function prive.text_used(uuid) from public;
grant execute on function prive.text_used(uuid) to service_role;

-- Un espace plein refuse seulement les nouveaux fichiers. Les tâches et les notes gardent leur propre limite de 20 Mo : une photo ne fait perdre aucun changement.
create or replace function prive.room(metadata jsonb) returns boolean language sql stable security definer set search_path = '' as $$
  select prive.used((select auth.uid())) + prive.text_used((select auth.uid())) + coalesce((metadata ->> 'size')::bigint, (metadata ->> 'contentLength')::bigint, 26214400) <= (select r.space from prive.rights((select auth.uid())) r)
$$;

create or replace function public.cloud_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r record; s public.subscriptions; l public.licenses; files bigint := prive.used(me); texts bigint := prive.text_used(me); live boolean; out jsonb;
begin
  select * into r from prive.rights(me);
  live := (r.paid or r.licensed) and not r.suspended;
  out := jsonb_build_object('active', live, 'space', jsonb_build_object('used', files + texts, 'total', r.space, 'text', texts));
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

-- ---------------------------------------------------------------- déconnecter les autres appareils

-- Ferme aussi les sessions qui ne sont dans aucune ligne, par exemple celles d'une ancienne installation. L'appareil qui demande reste connecté.
create function public.remove_other_devices(p_id uuid) returns integer language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); mine uuid := ((select auth.jwt()) ->> 'session_id')::uuid; n integer;
begin
  if me is null or mine is null then raise exception 'sans compte' using errcode = '42501'; end if;
  delete from public.devices d where d.user_id = me and d.id is distinct from p_id;
  get diagnostics n = row_count;
  delete from auth.sessions a where a.user_id = me and a.id is distinct from mine;
  return n;
end $$;
revoke all on function public.remove_other_devices(uuid) from public, anon;
grant execute on function public.remove_other_devices(uuid) to authenticated;

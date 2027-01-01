-- Effacer les données en ligne d'un compte sans que ses appareils prennent ce vide pour des suppressions.

-- « epoch » change à chaque effacement. Un appareil garde le numéro qu'il a connu : s'il diffère, il oublie sa copie du cloud et refait une première réunion,
-- qui renvoie tout ce qu'il a gardé (src/coeur/nuage.ts, « reunite »). Les versions d'avant ignorent ce numéro : aucune n'a eu la synchronisation en public.
alter table public.accounts add column epoch integer not null default 0;
create function prive.epoch(p_user uuid) returns integer language sql stable security definer set search_path = '' as
$$ select coalesce((select a.epoch from public.accounts a where a.user_id = p_user), 0) $$;

-- Tâches, listes, notes, pense-bêtes et lignes des fichiers. Le numéro et l'effacement sont dans la même transaction : aucun appareil ne voit l'un sans l'autre.
-- Les fichiers eux-mêmes sont effacés par la fonction « menage ». Personne n'appelle encore cette fonction.
create function prive.erase_online(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  insert into public.accounts as a (user_id, epoch) values (p_user, 1) on conflict (user_id) do update set epoch = a.epoch + 1;
  foreach t in array array['steps', 'files', 'pins', 'notes', 'tasks', 'lists', 'list_groups', 'categories'] loop execute format('delete from public.%I where user_id = $1', t) using p_user; end loop;
end $$;
revoke all on function prive.epoch(uuid), prive.erase_online(uuid) from public;

-- Comme dans 20261229000001, avec « epoch » à la fin.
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
  return out || prive.two_step_state(me) || jsonb_build_object('epoch', prive.epoch(me));
end $$;

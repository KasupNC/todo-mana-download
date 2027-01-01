-- Code de secours de la double authentification, à la place de la phrase secrète (2026-12-29).
-- Le serveur le tire au hasard et le montre une seule fois, après la vérification du premier code du téléphone. Une personne qui a perdu son téléphone s'en sert
-- elle-même, avec son mot de passe. L'administrateur garde son bouton pour qui a perdu les deux, et tape seulement son propre mot de passe.

-- La phrase secrète disparaît. Les applications qui la demandaient (Windows 0.4.4.3 à 0.4.5.4, Android 0.4.9.4 et 0.4.9.5) la cachent quand « cloud_status » ne donne plus « proof ».
drop function public.two_step_proof(text), public.admin_two_step_off(uuid, text, text);
alter table prive.two_step drop column proof, drop column proof_at, drop column tries, drop column tried_at, drop column wait_until,
  add column rescue text, add column rescue_at timestamptz,
  -- Retrait par la personne avec son code. « off_at » : retrait par l'administrateur.
  add column rescued_at timestamptz;

-- Majuscules, espaces et tirets ne comptent pas. Le code porte 79 bits de hasard : une empreinte simple suffit, et aucun compte des essais n'est nécessaire.
create function prive.rescue_print(p_user uuid, p_code text) returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_user || ':' || regexp_replace(upper(p_code), '[^A-Z0-9]', '', 'g'), 'UTF8')), 'hex')
$$;
create function prive.is_boss(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.administrateur a where a.user_id = p_user) $$;
-- Un code plus ancien que le téléphone vient d'une protection retirée depuis : il ne compte plus. Le compte administrateur n'en a jamais, il a sa propre procédure.
create function prive.rescue_ok(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not prive.is_boss(p_user) and exists (select 1 from prive.two_step t join auth.mfa_factors f on f.user_id = t.user_id and f.status = 'verified' and f.created_at <= t.rescue_at where t.user_id = p_user and t.rescue is not null)
$$;
-- Niveau de la session qui appelle, null si elle est fermée : son jeton reste lisible jusqu'à une heure après.
create function prive.session_level(p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select s.aal::text from auth.sessions s where s.user_id = p_user and s.id = ((select auth.jwt()) ->> 'session_id')::uuid
$$;
-- Ce que l'application montre. « rescue » : un code valable existe, null quand la question ne se pose pas. Les deux dates servent d'avis, tant que la protection n'est pas remise.
create function prive.two_step_state(p_user uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('rescue', case when p.on_ and not prive.is_boss(p_user) then prive.rescue_ok(p_user) end, 'two_step_off_at', case when not p.on_ then t.off_at end, 'two_step_rescued_at', case when not p.on_ then t.rescued_at end)
  from (select prive.two_step_on(p_user) as on_) p left join prive.two_step t on t.user_id = p_user
$$;

-- Tire un code et le rend, cette seule fois. L'appeler de nouveau remplace le précédent. Demande le code du téléphone, par prive.me().
create function public.two_step_rescue() returns text language plpgsql security definer set search_path = '' as $$
-- Trente et un signes, sans 0, 1, I, L ni O qui se confondent, comme le code de secours à l'ouverture de l'application.
declare me uuid := (select prive.me()); b bytea := extensions.gen_random_bytes(32); k text := '';
begin
  if me is null or prive.session_level(me) is null then raise exception 'sans compte' using errcode = '42501'; end if;
  if prive.is_boss(me) then raise exception 'administrateur' using errcode = 'P0001'; end if;
  if not prive.two_step_on(me) then raise exception 'sans_code' using errcode = 'P0001'; end if;
  -- prive.me() ne demande le code que si un téléphone est déjà vérifié. Le voici vérifié : le jeton et la session doivent l'avoir donné, même si cela vient d'arriver.
  if (select auth.jwt()) ->> 'aal' is distinct from 'aal2' or prive.session_level(me) is distinct from 'aal2' then raise exception 'code_requis' using errcode = 'PT401'; end if;
  for i in 0..15 loop
    k := k || case when i in (4, 8, 12) then '-' else '' end || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (get_byte(b, 2 * i) * 256 + get_byte(b, 2 * i + 1)) % 31 + 1, 1);
  end loop;
  insert into prive.two_step as t (user_id, rescue, rescue_at) values (me, prive.rescue_print(me, k), clock_timestamp())
    on conflict (user_id) do update set rescue = excluded.rescue, rescue_at = excluded.rescue_at, off_at = null, rescued_at = null;
  return k;
end $$;

-- Téléphone perdu : le code retire la double authentification. Rend « null » si c'est fait, sinon un mot.
-- Seule fonction de l'application, avec le support technique, à passer par auth.uid() et non par prive.me() : la personne n'a plus que son mot de passe.
create function public.two_step_rescue_use(p_code text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); h text;
begin
  if me is null or prive.session_level(me) is null then raise exception 'sans compte' using errcode = '42501'; end if;
  -- Deux appels envoyés ensemble : le second attend, puis ne trouve plus de code.
  select t.rescue into h from prive.two_step t where t.user_id = me for update;
  if not prive.rescue_ok(me) then return 'sans_secours'; end if;
  -- « is not true » : une valeur nulle, d'un côté ou de l'autre, est toujours refusée.
  if (prive.rescue_print(me, p_code) = h) is not true then return 'secours_faux'; end if;
  delete from auth.mfa_factors f where f.user_id = me;
  -- Les autres appareils se reconnectent, au cas où l'un d'eux serait le téléphone perdu.
  delete from auth.sessions s where s.user_id = me and s.id <> ((select auth.jwt()) ->> 'session_id')::uuid;
  update prive.two_step t set rescue = null, rescue_at = null, off_at = null, rescued_at = now() where t.user_id = me;
  perform prive.note('Double authentification retirée par ' || prive.mail(me) || ' avec son code de secours');
  return null;
end $$;

-- L'administrateur retire la protection d'une personne qui n'a plus ni téléphone ni code. Il tape son propre mot de passe (voir 20261228000001).
-- Un mot de passe faux rend un mot au lieu de lever une erreur, qui effacerait la ligne du journal. Les refus levés viennent donc avant tout essai.
create function public.admin_two_step_off(p_user uuid, p_password text) returns text language plpgsql security definer set search_path = '' as $$
declare no text;
begin
  perform prive.need_admin(); perform prive.need_user(p_user);
  -- Deux appels envoyés ensemble (un double clic) : le second attend, puis trouve la double authentification déjà retirée.
  perform 1 from public.administrateur for update;
  if not prive.two_step_on(p_user) then raise exception 'sans_code' using errcode = 'P0001'; end if;
  no := prive.password_check(p_password);
  if no is not null then return no; end if;
  delete from auth.mfa_factors f where f.user_id = p_user;
  delete from auth.sessions s where s.user_id = p_user;
  -- « off_at » avertit la personne à sa prochaine connexion.
  insert into prive.two_step as x (user_id, off_at) values (p_user, now())
    on conflict (user_id) do update set rescue = null, rescue_at = null, rescued_at = null, off_at = excluded.off_at;
  perform prive.note('Double authentification retirée pour ' || prive.mail(p_user));
  return null;
end $$;

-- Comme dans 20261227000008, avec « prive.two_step_state » à la fin.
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
  return out || prive.two_step_state(me);
end $$;

-- Comme dans 20261227000008, avec « rescue » à la place de la phrase.
create or replace function public.admin_users() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return (
    with files as (select (storage.foldername(o.name))[1] as folder, sum((o.metadata ->> 'size')::bigint)::bigint as n from storage.objects o where o.bucket_id = 'fichiers' group by 1)
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', u.id, 'email', u.email, 'created_at', u.created_at, 'admin', u.id = (select auth.uid()),
      'seen_at', greatest(u.last_sign_in_at, d.last), 'suspended_at', a.suspended_at,
      'sub', case when s.id is not null then jsonb_build_object('id', s.id, 'status', s.status, 'active', prive.is_active(s.status), 'plan', s.plan, 'amount', s.amount, 'currency', s.currency, 'started_at', s.started_at, 'period_end', s.period_end, 'cancel_at', s.cancel_at, 'ended_at', s.ended_at, 'customer_id', s.customer_id, 'test', s.test) end,
      'license', case when l.id is not null then jsonb_build_object('id', l.id, 'note', l.note, 'ends_at', l.ends_at) end,
      'space', jsonb_build_object('used', coalesce(f.n, 0) + coalesce(a.text_bytes, 0), 'text', coalesce(a.text_bytes, 0), 'total', r.space, 'own', a.space),
      'files_until', case when not r.entitled and f.n > 0 then greatest(r.sub_end, r.lic_end) + interval '30 days' end,
      'two_step', case when m.since is not null then jsonb_build_object('since', m.since, 'rescue', prive.rescue_ok(u.id)) end,
      'devices', coalesce(d.list, '[]')) order by u.created_at desc), '[]')
    from auth.users u cross join lateral prive.rights(u.id) r left join public.accounts a on a.user_id = u.id left join files f on f.folder = u.id::text
    left join lateral (select * from public.subscriptions x where x.user_id = u.id order by prive.is_active(x.status) desc, x.occurred_at desc limit 1) s on true
    left join lateral (select * from public.licenses x where x.user_id = u.id and prive.is_valid(x) order by x.ends_at desc nulls first, x.space desc limit 1) l on true
    left join lateral (select max(x.last_sync) as last, jsonb_agg(jsonb_build_object('name', x.name, 'system', x.system, 'version', x.version, 'last_sync', x.last_sync) order by x.last_sync desc nulls last) as list from public.devices x where x.user_id = u.id) d on true
    left join lateral (select min(x.created_at) as since from auth.mfa_factors x where x.user_id = u.id and x.status = 'verified') m on true);
end $$;

drop function prive.proof_ok(uuid), prive.proof_print(text), prive.plain(text);
revoke all on function prive.rescue_print(uuid, text), prive.is_boss(uuid), prive.rescue_ok(uuid), prive.session_level(uuid), prive.two_step_state(uuid) from public;
revoke all on function public.two_step_rescue(), public.two_step_rescue_use(text), public.admin_two_step_off(uuid, text) from public, anon;
grant execute on function public.two_step_rescue(), public.two_step_rescue_use(text), public.admin_two_step_off(uuid, text) to authenticated;

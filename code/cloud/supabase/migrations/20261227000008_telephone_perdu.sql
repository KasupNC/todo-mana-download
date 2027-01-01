-- Téléphone perdu : l'administrateur peut retirer la double authentification d'une personne, seulement si elle donne sa preuve d'identité.
-- La preuve est un texte que la personne seule connaît. Le serveur n'en garde que l'empreinte, et ne la rend à personne.

create table prive.two_step (
  user_id uuid primary key references auth.users (id) on delete cascade,
  proof text, proof_at timestamptz,
  -- Essais faux de l'administrateur. Cinq en moins de 24 heures : il attend 24 heures.
  tries integer not null default 0, tried_at timestamptz, wait_until timestamptz,
  off_at timestamptz
);
alter table prive.two_step enable row level security;
revoke all on prive.two_step from public, anon, authenticated;
grant all on prive.two_step to service_role;

-- Majuscules, accents, espaces et ponctuation ne comptent pas : la personne n'écrira pas sa phrase deux fois exactement pareil.
create function prive.plain(p text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(normalize(replace(replace(lower(coalesce(p, '')), 'œ', 'oe'), 'æ', 'ae'), nfkd), '[\u0300-\u036f]', '', 'g'), '[^[:alnum:]]', '', 'g')
$$;
-- bcrypt ne lit que 72 octets : il reçoit une empreinte de longueur fixe, donc la fin d'une longue phrase compte aussi.
create function prive.proof_print(p text) returns text language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(prive.plain(p), 'UTF8')), 'hex') $$;
create function prive.two_step_on(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified') $$;
-- Une preuve plus ancienne que le téléphone vient d'une protection retirée depuis, peut-être oubliée : elle ne compte plus, et l'application en demande une autre.
create function prive.proof_ok(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from prive.two_step t join auth.mfa_factors f on f.user_id = t.user_id and f.status = 'verified' and f.created_at <= t.proof_at where t.user_id = p_user and t.proof is not null)
$$;

-- Enregistre ou remplace la preuve. Rend « null » si c'est fait, sinon un mot. Avec le mot de passe seul, un compte protégé est refusé par prive.me().
create function public.two_step_proof(p_text text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); w text := prive.plain(p_text); u auth.users;
begin
  if me is null then raise exception 'sans compte' using errcode = '42501'; end if;
  if not exists (select 1 from auth.mfa_factors f where f.user_id = me) then return 'sans_code'; end if;
  if length(p_text) > 200 then return 'preuve_longue'; end if;
  if length(w) < 12 then return 'preuve_courte'; end if;
  select * into u from auth.users x where x.id = me;
  if (select count(distinct c) from regexp_split_to_table(w, '') c) < 5 or position(w in prive.plain(u.email)) > 0 then return 'preuve_simple'; end if;
  -- La personne donnera cette preuve à l'administrateur : ce ne doit jamais être son mot de passe.
  if u.encrypted_password <> '' and u.encrypted_password in (extensions.crypt(p_text, u.encrypted_password), extensions.crypt(btrim(p_text), u.encrypted_password)) then return 'preuve_mot_de_passe'; end if;
  insert into prive.two_step as t (user_id, proof, proof_at) values (me, extensions.crypt(prive.proof_print(p_text), extensions.gen_salt('bf', 10)), clock_timestamp())
    on conflict (user_id) do update set proof = excluded.proof, proof_at = excluded.proof_at, tries = 0, tried_at = null, wait_until = null, off_at = null;
  return null;
end $$;

-- Retire les téléphones et ferme toutes les sessions. Le mot de passe et les données restent. La preuve ne sert qu'une fois, puisqu'elle a été dite.
-- Un essai faux rend un mot au lieu de lever une erreur : une erreur annulerait aussi le compte des essais.
create function public.admin_two_step_off(p_user uuid, p_proof text) returns text language plpgsql security definer set search_path = '' as $$
declare t prive.two_step; n integer;
begin
  perform prive.need_admin(); perform prive.need_user(p_user);
  select * into t from prive.two_step x where x.user_id = p_user for update;
  if not prive.two_step_on(p_user) then raise exception 'sans_code' using errcode = 'P0001'; end if;
  if not prive.proof_ok(p_user) then raise exception 'sans_preuve' using errcode = 'P0001'; end if;
  if t.wait_until > now() then return 'attendre'; end if;
  if prive.plain(p_proof) = '' then return 'preuve_fausse'; end if;
  if extensions.crypt(prive.proof_print(p_proof), t.proof) is distinct from t.proof then
    n := case when t.tried_at > now() - interval '24 hours' then t.tries else 0 end + 1;
    update prive.two_step x set tries = case when n < 5 then n else 0 end, tried_at = now(), wait_until = case when n >= 5 then now() + interval '24 hours' end where x.user_id = p_user;
    perform prive.note('Preuve d''identité fausse pour ' || prive.mail(p_user));
    return case when n < 5 then 'preuve_fausse' else 'attendre' end;
  end if;
  delete from auth.mfa_factors f where f.user_id = p_user;
  delete from auth.sessions s where s.user_id = p_user;
  update prive.two_step x set proof = null, proof_at = null, tries = 0, tried_at = null, wait_until = null, off_at = now() where x.user_id = p_user;
  perform prive.note('Double authentification retirée pour ' || prive.mail(p_user));
  return null;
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
  -- « proof » : une preuve d'identité est enregistrée pour cette double authentification. « two_step_off_at » : l'administrateur l'a retirée, tant que la personne ne la remet pas.
  return out || jsonb_build_object('proof', prive.proof_ok(me), 'two_step_off_at', (select t.off_at from prive.two_step t where t.user_id = me and not prive.two_step_on(me)));
end $$;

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
      'two_step', case when m.since is not null then jsonb_build_object('since', m.since, 'proof', prive.proof_ok(u.id), 'wait_until', (select t.wait_until from prive.two_step t where t.user_id = u.id and t.wait_until > now())) end,
      'devices', coalesce(d.list, '[]')) order by u.created_at desc), '[]')
    from auth.users u cross join lateral prive.rights(u.id) r left join public.accounts a on a.user_id = u.id left join files f on f.folder = u.id::text
    left join lateral (select * from public.subscriptions x where x.user_id = u.id order by prive.is_active(x.status) desc, x.occurred_at desc limit 1) s on true
    left join lateral (select * from public.licenses x where x.user_id = u.id and prive.is_valid(x) order by x.ends_at desc nulls first, x.space desc limit 1) l on true
    left join lateral (select max(x.last_sync) as last, jsonb_agg(jsonb_build_object('name', x.name, 'system', x.system, 'version', x.version, 'last_sync', x.last_sync) order by x.last_sync desc nulls last) as list from public.devices x where x.user_id = u.id) d on true
    left join lateral (select min(x.created_at) as since from auth.mfa_factors x where x.user_id = u.id and x.status = 'verified') m on true);
end $$;

revoke all on function prive.plain(text), prive.proof_print(text), prive.two_step_on(uuid), prive.proof_ok(uuid) from public;
revoke all on function public.two_step_proof(text), public.admin_two_step_off(uuid, text) from public, anon;
grant execute on function public.two_step_proof(text), public.admin_two_step_off(uuid, text) to authenticated;

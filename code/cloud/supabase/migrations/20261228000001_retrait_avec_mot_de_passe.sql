-- Retirer la double authentification d'une personne : l'administrateur tape toujours son propre mot de passe, et choisit s'il demande la phrase secrète (2026-12-28).

-- Mots de passe faux, comptés à part des phrases fausses : cinq de suite, chacun à moins d'une heure du précédent, et il attend une heure.
-- Sans cette limite, un programme d'administration laissé ouvert permettrait de chercher le mot de passe.
-- C'est une séquence et non une table, car sa valeur survit à une transaction annulée. L'appelant peut faire échouer sa requête après la fonction
-- (une conversion dans l'adresse, « ?select=pgrst_scalar::int »), et une ligne de table reprendrait alors sa valeur d'avant l'essai.
-- Valeur : date du dernier essai en secondes, fois dix, plus le nombre d'erreurs. Une seule suffit, puisqu'il n'y a qu'un administrateur.
create sequence prive.password_tries;
revoke all on sequence prive.password_tries from public, anon, authenticated, service_role;

-- Compare avec le mot de passe du compte qui appelle. Rend « null » s'il est juste, sinon un mot. Un champ vide n'est pas un essai.
-- À appeler après avoir verrouillé la ligne de l'administrateur : deux essais envoyés ensemble passent alors l'un après l'autre.
create function prive.password_check(p_password text) returns text language plpgsql security definer set search_path = '' as $$
declare v bigint; n bigint; s bigint := floor(extract(epoch from clock_timestamp())); h text;
begin
  select x.last_value into v from prive.password_tries x;
  n := case when v / 10 > s - 3600 then v % 10 else 0 end;
  if n >= 5 then return 'attendre_mot_de_passe'; end if;
  if coalesce(p_password, '') = '' then return 'mot_de_passe'; end if;
  -- Compté avant de comparer : rien de ce qui suit ne peut l'effacer, sauf un mot de passe juste.
  perform setval('prive.password_tries', s * 10 + n + 1);
  select u.encrypted_password into h from auth.users u where u.id = (select auth.uid());
  if h <> '' and extensions.crypt(p_password, h) = h then perform setval('prive.password_tries', s * 10); return null; end if;
  perform prive.note('Mot de passe administrateur faux');
  return case when n < 4 then 'mot_de_passe' else 'attendre_mot_de_passe' end;
end $$;
revoke all on function prive.password_check(text) from public, anon, authenticated, service_role;

-- « two_step_proof » disait à l'administrateur si un texte est son mot de passe, sans rien compter : elle ne le dit plus. Sa phrase ne lui sert pas, puisque personne d'autre ne peut retirer sa protection.
-- Seule la condition sur « administrateur » est nouvelle.
create or replace function public.two_step_proof(p_text text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); w text := prive.plain(p_text); u auth.users;
begin
  if me is null then raise exception 'sans compte' using errcode = '42501'; end if;
  if not exists (select 1 from auth.mfa_factors f where f.user_id = me) then return 'sans_code'; end if;
  if length(p_text) > 200 then return 'preuve_longue'; end if;
  if length(w) < 12 then return 'preuve_courte'; end if;
  select * into u from auth.users x where x.id = me;
  if (select count(distinct c) from regexp_split_to_table(w, '') c) < 5 or position(w in prive.plain(u.email)) > 0 then return 'preuve_simple'; end if;
  -- La personne donnera cette preuve à l'administrateur : ce ne doit jamais être son mot de passe. Pour l'administrateur lui-même, rien n'est comparé.
  if not exists (select 1 from public.administrateur a where a.user_id = me) and u.encrypted_password <> '' and u.encrypted_password in (extensions.crypt(p_text, u.encrypted_password), extensions.crypt(btrim(p_text), u.encrypted_password)) then return 'preuve_mot_de_passe'; end if;
  insert into prive.two_step as t (user_id, proof, proof_at) values (me, extensions.crypt(prive.proof_print(p_text), extensions.gen_salt('bf', 10)), clock_timestamp())
    on conflict (user_id) do update set proof = excluded.proof, proof_at = excluded.proof_at, tries = 0, tried_at = null, wait_until = null, off_at = null;
  return null;
end $$;

-- L'ancienne fonction ne demandait pas le mot de passe : elle disparaît, pour qu'aucun retrait ne s'en passe.
drop function public.admin_two_step_off(uuid, text);

-- Retire les téléphones et ferme toutes les sessions. Le mot de passe et les données de la personne restent. La phrase ne sert qu'une fois, puisqu'elle a été dite.
-- « p_proof » null : l'administrateur choisit de ne pas la demander, même si la personne n'en a pas ou après cinq phrases fausses.
-- Un essai faux rend un mot au lieu de lever une erreur : une erreur annulerait aussi le compte des phrases fausses et le journal. Les refus levés viennent donc avant tout essai.
create function public.admin_two_step_off(p_user uuid, p_password text, p_proof text default null) returns text language plpgsql security definer set search_path = '' as $$
declare t prive.two_step; n integer; no text;
begin
  perform prive.need_admin(); perform prive.need_user(p_user);
  -- Deux appels envoyés ensemble (un double clic) : le second attend, puis trouve la double authentification déjà retirée.
  perform 1 from public.administrateur for update;
  if not prive.two_step_on(p_user) then raise exception 'sans_code' using errcode = 'P0001'; end if;
  if p_proof is not null and not prive.proof_ok(p_user) then raise exception 'sans_preuve' using errcode = 'P0001'; end if;
  no := prive.password_check(p_password);
  if no is not null then return no; end if;
  if p_proof is not null then
    select * into t from prive.two_step x where x.user_id = p_user for update;
    if t.wait_until > now() then return 'attendre'; end if;
    if prive.plain(p_proof) = '' then return 'preuve_fausse'; end if;
    if t.proof is null or extensions.crypt(prive.proof_print(p_proof), t.proof) is distinct from t.proof then
      n := case when t.tried_at > now() - interval '24 hours' then t.tries else 0 end + 1;
      update prive.two_step x set tries = case when n < 5 then n else 0 end, tried_at = now(), wait_until = case when n >= 5 then now() + interval '24 hours' end where x.user_id = p_user;
      perform prive.note('Preuve d''identité fausse pour ' || prive.mail(p_user));
      return case when n < 5 then 'preuve_fausse' else 'attendre' end;
    end if;
  end if;
  delete from auth.mfa_factors f where f.user_id = p_user;
  delete from auth.sessions s where s.user_id = p_user;
  -- « off_at » avertit la personne à sa prochaine connexion, même si elle n'avait jamais enregistré de phrase.
  insert into prive.two_step as x (user_id, off_at) values (p_user, now())
    on conflict (user_id) do update set proof = null, proof_at = null, tries = 0, tried_at = null, wait_until = null, off_at = excluded.off_at;
  perform prive.note('Double authentification retirée pour ' || prive.mail(p_user) || case when p_proof is null then ', sans phrase secrète' else ', phrase secrète vérifiée' end);
  return null;
end $$;
revoke all on function public.admin_two_step_off(uuid, text, text) from public, anon;
grant execute on function public.admin_two_step_off(uuid, text, text) to authenticated;

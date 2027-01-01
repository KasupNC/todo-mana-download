-- Essai gratuit de 7 jours sans carte, effacement des données 30 jours après la fin, suppression du compte par la personne, et e-mails.
-- Le prix reste celui de Paddle.

-- ---------------------------------------------------------------- réglages, changés depuis l'administration sans nouvelle version

-- Fermés au départ : les versions publiques sortent d'abord, puis l'administrateur ouvre. Refermer n'arrête rien de ce qui est en cours.
insert into public.app_config (key, value) values ('trial_open', 'false'), ('sale_open', 'false'), ('trial_days', '7'), ('print_key', encode(extensions.gen_random_bytes(32), 'hex')) on conflict (key) do nothing;
create function prive.setting(p_key text) returns text language sql stable security definer set search_path = '' as $$ select c.value from public.app_config c where c.key = p_key $$;
create function prive.trial_days() returns integer language sql stable security definer set search_path = '' as
$$ select coalesce((select c.value::integer from public.app_config c where c.key = 'trial_days' and c.value ~ '^\d{1,2}$'), 7) $$;

-- Ce qui est proposé, lu avant même d'avoir un compte.
create function public.offre() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('trial', coalesce(prive.setting('trial_open') = 'true', false), 'sale', coalesce(prive.setting('sale_open') = 'true', false), 'days', prive.trial_days(), 'devices', prive.devices_max())
$$;

-- ---------------------------------------------------------------- l'essai

-- Une ligne par personne, pour toujours : elle dit aussi que l'essai a déjà servi.
create table prive.trials (
  user_id uuid primary key references auth.users (id) on delete cascade,
  asked_at timestamptz not null default now(), started_at timestamptz, ends_at timestamptz not null,
  days integer not null check (days between 1 and 60),
  -- Empreinte de l'adresse, et version des conditions acceptées.
  print text not null, terms text not null default '' check (length(terms) <= 40)
);
create index on prive.trials (print);
-- Comptes supprimés : l'empreinte reste douze mois, sans l'adresse.
create table prive.old_trials (print text primary key, at timestamptz not null default now());
alter table prive.trials enable row level security; alter table prive.old_trials enable row level security;

-- L'adresse sans ce qui permet d'en écrire plusieurs pour une seule boîte : majuscules, « +mot », et les points de Gmail.
create function prive.trial_print(p_email text) returns text language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(case when x.host in ('gmail.com', 'googlemail.com') then replace(x.name, '.', '') || '@gmail.com' else x.name || '@' || x.host end, prive.setting('print_key'), 'sha256'), 'hex')
  from (select split_part(split_part(lower(btrim(p_email)), '@', 1), '+', 1) as name, split_part(lower(btrim(p_email)), '@', 2) as host) x
$$;
create function prive.keep_print() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into prive.old_trials as o (print) values (old.print) on conflict (print) do update set at = now();
  return null;
end $$;
create trigger garder_empreinte after delete on prive.trials for each row execute function prive.keep_print();

-- Droits, avec l'essai. « trial » : un essai court, même si la personne est aussi abonnée. « trial_end » : sa fin, passée ou à venir.
drop function prive.rights(uuid);
-- « entitled_at » : la dernière heure où l'accès était ouvert, notée par la tâche de chaque heure. Elle date la fin quand rien d'autre ne le fait, par exemple une licence dont l'administrateur retire l'espace.
alter table public.accounts add column entitled_at timestamptz;
-- Un abonnement en pause ne donne aucun droit, mais il existe toujours chez Paddle et peut reprendre : ni nouvel achat, ni suppression du compte, ni effacement.
create function prive.is_open(p_status text) returns boolean language sql immutable set search_path = '' as $$ select p_status in ('active', 'trialing', 'past_due', 'paused') $$;
-- « over_at » : la fin de l'accès, seule date qui compte pour prévenir et effacer. Null tant qu'il est ouvert ou en pause.
create function prive.rights(p_user uuid) returns table (paid boolean, licensed boolean, entitled boolean, suspended boolean, space bigint, sub_end timestamptz, lic_end timestamptz, trial boolean, trial_end timestamptz, over_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.paid, l.licensed, s.paid or l.space > 0 or t.live, a.suspended_at is not null,
    case when a.suspended_at is null and (s.paid or l.space > 0 or t.live) then coalesce(a.space, greatest(l.space, case when s.paid or t.live then prive.offer_space() end)) else 0 end,
    s.ended, l.ended, t.live, t.ends_at, case when not (s.paid or l.space > 0 or t.live or s.paused) then greatest(s.ended, l.ended, t.ends_at, a.entitled_at) end
  from (select coalesce(bool_or(prive.is_active(x.status)), false) as paid, coalesce(bool_or(x.status = 'paused'), false) as paused, max(coalesce(x.ended_at, x.occurred_at)) filter (where not prive.is_open(x.status)) as ended from public.subscriptions x where x.user_id = p_user) s
  cross join (select coalesce(bool_or(prive.is_valid(x)), false) as licensed, coalesce(max(x.space) filter (where prive.is_valid(x)), 0) as space, max(least(x.ends_at, x.revoked_at)) filter (where not prive.is_valid(x)) as ended from public.licenses x where x.user_id = p_user) l
  cross join (select coalesce(bool_or(x.ends_at > now()), false) as live, max(x.ends_at) as ends_at from prive.trials x where x.user_id = p_user) t
  left join public.accounts a on a.user_id = p_user
$$;

-- Pour l'application : « possible », « en_cours », « termine » ou « ferme ». Null : sans objet, la personne a déjà eu un abonnement ou une clé.
create function prive.trial_state(p_user uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when t.user_id is not null then jsonb_build_object('state', case when t.ends_at > now() then 'en_cours' else 'termine' end, 'started_at', t.started_at, 'ends_at', t.ends_at, 'days', t.days)
    when exists (select 1 from public.subscriptions s where s.user_id = p_user) or exists (select 1 from public.licenses l where l.user_id = p_user) then null
    else jsonb_build_object('state', case when prive.setting('trial_open') = 'true' then 'possible' else 'ferme' end, 'started_at', null, 'ends_at', null, 'days', prive.trial_days()) end
  from (select 1) one left join prive.trials t on t.user_id = p_user
$$;

-- Commence l'essai. Rend « null » si c'est fait, sinon un mot. Les jours partent à la première synchronisation réussie (device_seen), au plus tard 24 heures après.
create function public.start_trial(p_terms text default '', p_lang text default null, p_zone text default '') returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); u auth.users; mark text; n integer := prive.trial_days();
begin
  if me is null or prive.session_level(me) is null then raise exception 'sans compte' using errcode = '42501'; end if;
  select * into u from auth.users x where x.id = me;
  if u.email_confirmed_at is null then return 'adresse'; end if;
  mark := prive.trial_print(u.email);
  -- Deux demandes ensemble, du même compte ou de la même boîte, passent l'une après l'autre.
  perform pg_advisory_xact_lock(hashtextextended('essai ' || mark, 0));
  if exists (select 1 from prive.trials t where t.user_id = me and t.ends_at > now()) then return null; end if;
  if exists (select 1 from public.accounts a where a.user_id = me and a.suspended_at is not null) then return 'suspendu'; end if;
  if prive.trial_state(me) is null or prive.is_boss(me) or exists (select 1 from prive.trials t where t.user_id = me or t.print = mark) or exists (select 1 from prive.old_trials o where o.print = mark) then return 'essai_deja'; end if;
  if prive.setting('trial_open') is distinct from 'true' then return 'essai_ferme'; end if;
  insert into prive.trials (user_id, ends_at, days, print, terms) values (me, now() + make_interval(days => n + 1), n, mark, left(coalesce(p_terms, ''), 40));
  if p_lang is not null then perform prive.save_lang(me, p_lang, p_zone); end if;
  return null;
end $$;

-- Le signal régulier d'un appareil. Le premier échange réussi fait partir les jours d'essai.
create or replace function public.device_seen(p_id uuid, p_name text, p_system text, p_version text, p_synced boolean, p_new boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if public.device_join(p_id, p_name, p_system, p_version, p_new) <> 'ok' then return false; end if;
  if p_synced then
    update public.devices d set last_sync = now() where d.user_id = (select auth.uid()) and d.id = p_id;
    update prive.trials t set started_at = least(now(), t.asked_at + interval '1 day'), ends_at = least(now(), t.asked_at + interval '1 day') + make_interval(days => t.days) where t.user_id = (select auth.uid()) and t.started_at is null and t.ends_at > now();
  end if;
  return true;
end $$;

-- Comme dans 20261227000007. Les jours d'essai restants s'ajoutent à une clé en mois.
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
  -- Une clé en mois prolonge celle qui court déjà, ou l'essai gratuit, au lieu de les remplacer.
  select greatest(max(x.ends_at), case when r.trial then r.trial_end end) into until_now from public.licenses x where x.user_id = me and prive.is_valid(x);
  l.ends_at := case when l.months is not null then greatest(now(), until_now) + make_interval(months => l.months) else l.until end;
  if exists (select 1 from public.licenses x where x.user_id = me and prive.is_valid(x) and x.space >= l.space and (x.ends_at is null or x.ends_at >= l.ends_at)) then return 'cle_inutile'; end if;
  update public.licenses x set user_id = me, activated_at = now(), ends_at = l.ends_at where x.id = l.id;
  return null;
end $$;

-- ---------------------------------------------------------------- e-mails

-- Langue et fuseau horaire de la personne, pour écrire les dates des e-mails seulement.
alter table public.accounts add column lang text not null default 'fr' check (lang in ('fr', 'en', 'es')), add column zone text not null default 'UTC' check (length(zone) <= 60), add column delete_asked_at timestamptz;
create function prive.save_lang(p_user uuid, p_lang text, p_zone text) returns void language plpgsql security definer set search_path = '' as $$
declare l text := case when p_lang in ('fr', 'en', 'es') then p_lang end; z text := (select n.name from pg_catalog.pg_timezone_names n where n.name = p_zone and length(n.name) <= 60);
begin
  insert into public.accounts as a (user_id, lang, zone) values (p_user, coalesce(l, 'fr'), coalesce(z, 'UTC')) on conflict (user_id) do update set lang = coalesce(l, a.lang), zone = coalesce(z, a.zone);
end $$;
-- L'application change de langue.
create function public.set_lang(p_lang text, p_zone text default '') returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me());
begin
  if me is not null then perform prive.save_lang(me, p_lang, p_zone); end if;
end $$;

-- Un e-mail par personne, par sorte et par date concernée : « debut », « rappel » (2 jours avant la fin), « achat » (ce que la loi demande d'écrire), « effacement » (7 jours avant), « renouvellement » d'un abonnement annuel (de 45 à 31 jours avant, la loi demande au moins un mois) et « inactif » (30 jours avant la suppression d'un compte vide, sans connexion depuis deux ans). « sent_at » vide : en route, ou à réessayer.
create table prive.mails (user_id uuid not null references auth.users (id) on delete cascade, kind text not null check (kind in ('debut', 'rappel', 'achat', 'effacement', 'inactif', 'renouvellement')), about timestamptz not null, tried_at timestamptz not null default now(), tries integer not null default 1, sent_at timestamptz, primary key (user_id, kind, about));
alter table prive.mails enable row level security;

-- Jour de l'effacement en ligne. Sans l'e-mail d'avertissement, il recule : la personne a toujours sept jours pour réagir.
create function prive.erase_at(p_user uuid, p_end timestamptz) returns timestamptz language sql stable security definer set search_path = '' as $$
  select greatest(p_end + interval '30 days', coalesce((select m.sent_at from prive.mails m where m.user_id = p_user and m.kind = 'effacement' and m.about = p_end), now()) + interval '7 days') where p_end is not null
$$;

-- Dernier signe d'une personne. Rend « null » pour un compte qui sert, a des données, ou a un droit : il ne se supprime jamais tout seul.
create function prive.idle_since(p_user uuid) returns timestamptz language sql stable security definer set search_path = '' as $$
  select x.at from (select greatest(u.created_at, u.last_sign_in_at, (select max(greatest(s.created_at, s.refreshed_at at time zone 'UTC')) from auth.sessions s where s.user_id = u.id), (select max(d.last_sync) from public.devices d where d.user_id = u.id)) as at from auth.users u where u.id = p_user and not prive.is_boss(u.id)) x
  cross join lateral prive.rights(p_user) r
  where x.at < now() - interval '24 months' and not (r.paid or r.licensed or r.trial or r.suspended) and prive.used(p_user) + prive.text_used(p_user) = 0
$$;

-- Les e-mails à envoyer maintenant, réservés pour une heure à celui qui les demande : la fonction en ligne « courrier ».
create function public.mails_take(p_limit integer default 50) returns jsonb language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('courrier', 0));
  with due as (
    select t.user_id, 'debut'::text as kind, t.ends_at as about, t.ends_at, r.paid from prive.trials t cross join lateral prive.rights(t.user_id) r where t.started_at > now() - interval '2 days' and t.ends_at > now() and not r.paid
      and not exists (select 1 from prive.mails m where m.user_id = t.user_id and m.kind = 'debut' and m.sent_at is not null)
    union all
    select t.user_id, 'rappel', t.ends_at, t.ends_at, r.paid from prive.trials t cross join lateral prive.rights(t.user_id) r where t.started_at is not null and t.ends_at > now() and t.ends_at < now() + interval '2 days' and not r.licensed
      and not exists (select 1 from public.subscriptions s where s.user_id = t.user_id and s.status in ('active', 'past_due'))
    union all
    select a.user_id, 'effacement', r.over_at, r.over_at, false from public.accounts a cross join lateral prive.rights(a.user_id) r
      where r.over_at < now() - interval '23 days' and a.text_bytes + prive.used(a.user_id) > 0
    union all
    select s.user_id, 'achat', s.started_at, s.started_at, true from public.subscriptions s where s.user_id is not null and prive.is_active(s.status) and s.started_at > now() - interval '3 days'
    union all
    select s.user_id, 'renouvellement', s.period_end, s.period_end, true from public.subscriptions s where s.user_id is not null and s.status = 'active' and s.plan = 'an' and s.cancel_at is null and s.period_end between now() + interval '7 days' and now() + interval '45 days' and s.started_at < now() - interval '60 days'
    union all
    select u.id, 'inactif', x.at, x.at, false from auth.users u cross join lateral prive.idle_since(u.id) x (at) where x.at is not null),
  taken as (
    insert into prive.mails as m (user_id, kind, about) select d.user_id, d.kind, d.about from due d join auth.users u on u.id = d.user_id and u.email <> ''
      where not exists (select 1 from prive.mails x where x.user_id = d.user_id and x.kind = d.kind and x.about = d.about and (x.sent_at is not null or x.tried_at > now() - interval '55 minutes'))
      limit greatest(1, least(p_limit, 200))
    on conflict (user_id, kind, about) do update set tried_at = now(), tries = m.tries + 1 returning m.user_id, m.kind, m.about)
  select coalesce(jsonb_agg(jsonb_build_object('user', k.user_id, 'kind', k.kind, 'about', k.about, 'email', u.email, 'lang', coalesce(a.lang, 'fr'), 'zone', coalesce(a.zone, 'UTC'),
    -- Abonnement déjà pris pendant l'essai : l'e-mail annonce seulement son premier paiement.
    'sub', (select jsonb_build_object('plan', x.plan, 'amount', x.amount, 'currency', x.currency, 'at', x.period_end, 'trialing', x.status = 'trialing', 'ends', x.cancel_at) from public.subscriptions x where d.paid and x.user_id = k.user_id and prive.is_active(x.status) order by x.occurred_at desc limit 1), 'days', prive.trial_days(), 'devices', prive.devices_max(),
    'erase_at', case when k.kind = 'effacement' then prive.erase_at(k.user_id, k.about) when k.kind = 'inactif' then now() + interval '30 days' else k.about + interval '30 days' end)), '[]') into out
  from taken k join due d on d.user_id = k.user_id and d.kind = k.kind join auth.users u on u.id = k.user_id left join public.accounts a on a.user_id = k.user_id;
  return out;
end $$;
create function public.mail_sent(p_user uuid, p_kind text, p_about timestamptz) returns void language sql security definer set search_path = '' as $$ update prive.mails m set sent_at = now() where m.user_id = p_user and m.kind = p_kind and m.about = p_about and m.sent_at is null $$;

-- ---------------------------------------------------------------- effacement trente jours après la fin

create or replace function public.erasable_files(p_limit integer default 1000) returns setof text language sql stable security definer set search_path = '' as $$
  with owners as (select distinct (storage.foldername(o.name))[1] as folder from storage.objects o where o.bucket_id = 'fichiers'),
  over as (
    select w.folder from owners w left join auth.users u on u.id::text = w.folder left join lateral prive.rights(u.id) r on u.id is not null
    -- Sans date de fin connue, rien ne s'efface : la tâche de chaque heure en donne une à tout compte qui a eu un accès.
    where u.id is null or prive.erase_at(u.id, r.over_at) < now())
  select o.name from storage.objects o join over v on (storage.foldername(o.name))[1] = v.folder where o.bucket_id = 'fichiers' limit p_limit
$$;
-- Les textes. Le droit est relu compte verrouillé : un abonnement pris à la dernière minute garde tout.
create function prive.erase_due() returns integer language plpgsql security definer set search_path = '' as $$
declare who uuid; n integer := 0; r record;
begin
  for who in select a.user_id from public.accounts a cross join lateral prive.rights(a.user_id) x where a.text_bytes > 0 and prive.erase_at(a.user_id, x.over_at) < now() limit 200 loop
    perform 1 from public.accounts a where a.user_id = who for update;
    select * into r from prive.rights(who);
    if r.over_at is null or prive.erase_at(who, r.over_at) >= now() then continue; end if;
    perform prive.erase_online(who); update public.accounts a set text_bytes = 0 where a.user_id = who; n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- suppression du compte par la personne

-- Programmée : à la fin de la période payée. La date suit l'abonnement.
-- Un compte suspendu qui se supprime ne regagne pas un essai en se recréant.
create function prive.keep_suspended(p_user uuid) returns void language sql security definer set search_path = '' as $$
  insert into prive.old_trials as o (print) select prive.trial_print(u.email) from auth.users u join public.accounts a on a.user_id = u.id where u.id = p_user and a.suspended_at is not null on conflict (print) do update set at = now()
$$;
create function prive.delete_at(p_user uuid) returns timestamptz language sql stable security definer set search_path = '' as $$
  select max(s.cancel_at) from public.accounts a join public.subscriptions s on s.user_id = a.user_id and prive.is_open(s.status) where a.user_id = p_user and a.delete_asked_at is not null
$$;
-- Rend { done } quand c'est fait, { at } quand c'est programmé, { error } sinon. Demande une connexion de moins de dix minutes : l'application redonne le mot de passe, et le code du téléphone s'il y en a un.
create function public.account_delete() returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me()); born timestamptz;
begin
  select x.created_at into born from auth.sessions x where x.id = ((select auth.jwt()) ->> 'session_id')::uuid and x.user_id = me;
  if me is null or born is null then raise exception 'sans compte' using errcode = '42501'; end if;
  if born < now() - interval '10 minutes' then return jsonb_build_object('error', 'reconnexion'); end if;
  if prive.is_boss(me) then return jsonb_build_object('error', 'administrateur'); end if;
  perform 1 from public.subscriptions s where s.user_id = me for update;
  if exists (select 1 from public.subscriptions s where s.user_id = me and prive.is_open(s.status) and s.cancel_at is null) then return jsonb_build_object('error', 'abonne'); end if;
  -- Annulé avant le premier paiement : rien n'a été payé, rien n'est perdu.
  if exists (select 1 from public.subscriptions s where s.user_id = me and prive.is_open(s.status) and s.status <> 'trialing') then
    insert into public.accounts as a (user_id, delete_asked_at) values (me, now()) on conflict (user_id) do update set delete_asked_at = coalesce(a.delete_asked_at, now());
    return jsonb_build_object('at', prive.delete_at(me));
  end if;
  perform prive.keep_suspended(me);
  delete from auth.users u where u.id = me;
  perform prive.note('Un compte a été supprimé par la personne'); perform prive.menage();
  return jsonb_build_object('done', true);
end $$;
create function public.account_keep() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (select prive.me());
begin
  update public.accounts a set delete_asked_at = null where a.user_id = me;
end $$;

-- Un abonnement qui reprend annule la suppression demandée. Deux abonnements actifs pour une personne sont signalés dans le journal.
create function prive.watch_subscription() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null or not prive.is_active(new.status) then return null; end if;
  if new.cancel_at is null then update public.accounts a set delete_asked_at = null where a.user_id = new.user_id and a.delete_asked_at is not null; end if;
  if (tg_op = 'INSERT' or not prive.is_active(old.status)) and exists (select 1 from public.subscriptions s where s.user_id = new.user_id and s.id <> new.id and prive.is_active(s.status)) then
    perform prive.note('Deux abonnements actifs pour ' || prive.mail(new.user_id) || ' : en annuler un dans Paddle et le rembourser');
  end if;
  return null;
end $$;
create trigger suivre_abonnement after insert or update on public.subscriptions for each row execute function prive.watch_subscription();

-- ---------------------------------------------------------------- une fois par heure

-- Comptes à supprimer, données à effacer, puis e-mails à envoyer par la fonction en ligne « courrier ».
create function prive.accounts_hourly() returns void language plpgsql security definer set search_path = '' as $$
declare url text := prive.setting('functions_url'); who uuid; gone integer := 0;
begin
  insert into public.accounts as a (user_id, entitled_at) select w.id, now() from (select user_id from public.subscriptions union select user_id from public.licenses union select user_id from prive.trials) w (id) cross join lateral prive.rights(w.id) r where w.id is not null and r.entitled
    on conflict (user_id) do update set entitled_at = now();
  -- L'accès est revenu : un ancien avertissement ne vaut plus pour la prochaine fin.
  delete from prive.mails m where m.kind = 'effacement' and exists (select 1 from prive.rights(m.user_id) r where r.entitled);
  delete from prive.account_tries t where t.at < now() - interval '1 hour';
  for who in select a.user_id from public.accounts a where a.delete_asked_at is not null and not exists (select 1 from public.subscriptions s where s.user_id = a.user_id and prive.is_open(s.status)) loop
    delete from auth.users u where u.id = who; gone := gone + 1;
  end loop;
  -- Comptes vides : supprimés trente jours après l'avertissement, si la personne n'est pas revenue.
  for who in select m.user_id from prive.mails m where m.kind = 'inactif' and m.sent_at < now() - interval '30 days' and prive.idle_since(m.user_id) = m.about loop
    delete from auth.users u where u.id = who; gone := gone + 1;
  end loop;
  if gone > 0 then perform prive.note(gone || ' compte(s) supprimé(s) : demande programmée, ou compte vide depuis deux ans'); end if;
  perform prive.erase_due();
  delete from prive.old_trials o where o.at < now() - interval '12 months';
  if url is not null and prive.setting('mail_on') = 'true' then
    perform net.http_post(url := url || '/courrier', headers := jsonb_build_object('content-type', 'application/json', 'x-menage', prive.setting('menage_token')), body := '{}'::jsonb, timeout_milliseconds := 60000);
  end if;
end $$;
select cron.schedule('comptes', '11 * * * *', 'select prive.accounts_hourly()');

-- ---------------------------------------------------------------- état du compte

-- Comme dans 20270101000001, avec l'essai, l'effacement des données et la suppression programmée.
create or replace function public.cloud_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select prive.me()); r record; s public.subscriptions; l public.licenses; files bigint := prive.used(me); texts bigint := prive.text_used(me); live boolean; over timestamptz; last timestamptz; out jsonb;
begin
  select * into r from prive.rights(me);
  over := r.over_at; last := greatest(r.sub_end, r.lic_end, r.trial_end);
  live := (r.paid or r.licensed or r.trial) and not r.suspended;
  out := jsonb_build_object('active', live, 'space', jsonb_build_object('used', files + texts, 'total', r.space, 'text', texts), 'devices_max', prive.devices_max(), 'now', now(), 'trial', prive.trial_state(me));
  if live then out := out || jsonb_build_object('cloud', r.entitled); end if;
  if r.suspended then out := out || jsonb_build_object('suspended', true); end if;
  select * into s from public.subscriptions x where x.user_id = me order by prive.is_active(x.status) desc, x.occurred_at desc limit 1;
  if found then out := out || jsonb_build_object('status', s.status, 'plan', s.plan, 'period_end', s.period_end, 'cancel_at', s.cancel_at, 'ended_at', s.ended_at, 'test', s.test, 'price', case when s.amount is not null then jsonb_build_object('amount', s.amount, 'currency', s.currency) end); end if;
  select * into l from public.licenses x where x.user_id = me and prive.is_valid(x) order by x.ends_at desc nulls first, x.space desc limit 1;
  if found then out := out || jsonb_build_object('license', jsonb_build_object('tail', l.tail, 'ends_at', l.ends_at)); end if;
  -- Sans droit en cours, « source » dit lequel s'est terminé en dernier.
  if r.paid then out := out || jsonb_build_object('source', 'abonnement');
  elsif r.licensed then out := out || jsonb_build_object('source', 'licence');
  elsif r.trial then out := out || jsonb_build_object('source', 'essai');
  elsif last = r.sub_end or s.status = 'paused' then out := out || jsonb_build_object('source', 'abonnement');
  elsif last = r.lic_end then out := out || jsonb_build_object('source', 'licence', 'ended_at', r.lic_end);
  elsif last is not null then out := out || jsonb_build_object('source', 'essai', 'ended_at', last); end if;
  -- « files_until » : pour les versions d'avant l'essai gratuit.
  if not r.entitled and files > 0 then out := out || jsonb_build_object('files_until', prive.erase_at(me, over)); end if;
  if not r.entitled and files + texts > 0 then out := out || jsonb_build_object('data_until', prive.erase_at(me, over)); end if;
  out := out || jsonb_build_object('delete_at', prive.delete_at(me));
  return out || prive.two_step_state(me) || jsonb_build_object('epoch', prive.epoch(me));
end $$;

-- Les abonnés qui paient, sans ceux dont le premier paiement est encore à venir.
create or replace function public.subscriber_count() returns integer language sql stable security definer set search_path = '' as
$$ select count(distinct user_id)::integer from public.subscriptions where user_id is not null and status in ('active', 'past_due') $$;

-- PowerSync ne voit que le jeton : sans le code du téléphone, ou sans droit en cours, son destinataire change et PowerSync refuse la connexion au lieu de rendre une base vide.
-- « security definer » : Supabase appelle cette fonction avec un rôle qui ne voit pas « prive ». Une panne dans la lecture des droits ne doit empêcher personne de se connecter.
create or replace function public.jeton_de_connexion(event jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare who uuid := (event ->> 'user_id')::uuid; ok boolean := true;
begin
  if event -> 'claims' ->> 'aal' is distinct from 'aal2' and exists (select 1 from auth.mfa_factors f where f.user_id = who and f.status = 'verified') then
    return jsonb_set(event, '{claims,aud}', '"code_requis"');
  end if;
  begin select r.entitled and not r.suspended or prive.is_boss(who) into ok from prive.rights(who) r; exception when others then ok := true; end;
  return case when ok then event else jsonb_set(event, '{claims,aud}', '"sans_droit"') end;
end $$;

-- ---------------------------------------------------------------- paiement

-- Une seule page de paiement ouverte par personne : un deuxième clic reprend la même, et ne crée pas un deuxième abonnement.
create table prive.checkouts (user_id uuid primary key references auth.users (id) on delete cascade, transaction_id text not null, at timestamptz not null default now());
alter table prive.checkouts enable row level security;
create function public.checkout_state(p_user uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('sale', coalesce(prive.setting('sale_open') = 'true', false), 'trial_end', case when r.trial then r.trial_end end, 'suspended', r.suspended,
    'open', (select jsonb_build_object('transaction', c.transaction_id) from prive.checkouts c where c.user_id = p_user)) from prive.rights(p_user) r
$$;
-- Garde le paiement ouvert, et rend celui qui compte : si une autre demande vient d'en garder un, c'est le sien.
create function public.checkout_save(p_user uuid, p_transaction text, p_before text) returns text language plpgsql security definer set search_path = '' as $$
begin
  insert into prive.checkouts as c (user_id, transaction_id) values (p_user, p_transaction) on conflict (user_id) do update set transaction_id = excluded.transaction_id, at = now() where c.transaction_id = p_before;
  return (select c.transaction_id from prive.checkouts c where c.user_id = p_user);
end $$;

-- Une ligne dans le journal de l'administration, écrite par une fonction en ligne.
create function public.server_note(p_text text) returns void language sql security definer set search_path = '' as $$ select prive.note(left(p_text, 300)) $$;

-- ---------------------------------------------------------------- création de compte et mot de passe oublié

-- Une heure seulement, et sans adresse lisible : empreinte de l'appareil qui demande (elle change chaque jour) et empreinte de la boîte.
create table prive.account_tries (sender text not null, print text not null, at timestamptz not null default now());
create index on prive.account_tries (at); alter table prive.account_tries enable row level security;
-- Vrai si la demande peut passer : 10 par heure et par appareil, 4 par boîte, 300 pour tout le monde. Chaque demande peut coûter un e-mail.
create function public.account_try(p_sender text, p_email text) returns boolean language plpgsql security definer set search_path = '' as $$
declare mark text := prive.trial_print(p_email); ok boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('compte', 0));
  delete from prive.account_tries t where t.at < now() - interval '1 hour';
  select count(*) < 300 and count(*) filter (where t.sender = p_sender) < 10 and count(*) filter (where t.print = mark) < 4 into ok from prive.account_tries t;
  if ok then insert into prive.account_tries (sender, print) values (p_sender, mark); end if;
  return ok;
end $$;

-- ---------------------------------------------------------------- administration

create function public.admin_offer() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return jsonb_build_object('trial_open', prive.setting('trial_open') = 'true', 'sale_open', prive.setting('sale_open') = 'true', 'trial_days', prive.trial_days(), 'devices_max', prive.devices_max());
end $$;
-- Une valeur nulle ne change rien. Ne touche que la base : répond même si Paddle ou PowerSync est en panne.
create function public.admin_offer_set(p_trial_open boolean default null, p_sale_open boolean default null, p_trial_days integer default null, p_devices integer default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  perform prive.need_admin();
  if p_trial_days not between 1 and 60 or p_devices not between 1 and 10 then raise exception 'nombre' using errcode = 'P0001'; end if;
  for x in select * from (values ('trial_open', p_trial_open::text, case when p_trial_open then 'Nouveaux essais ouverts' else 'Nouveaux essais fermés' end), ('sale_open', p_sale_open::text, case when p_sale_open then 'Achats ouverts' else 'Achats fermés' end),
    ('trial_days', p_trial_days::text, 'Durée de l''essai : ' || p_trial_days || ' jours'), ('devices_max', p_devices::text, 'Appareils par compte : ' || p_devices)) v (key, value, line) where v.value is not null loop
    if prive.setting(x.key) is distinct from x.value then
      insert into public.app_config (key, value) values (x.key, x.value) on conflict (key) do update set value = excluded.value; perform prive.note(x.line);
    end if;
  end loop;
  return public.admin_offer();
end $$;
-- Ajoute des jours à un essai. Terminé, il repart de maintenant, même après l'effacement : les appareils renvoient alors leurs données. Sans essai, il en offre un.
create function public.admin_trial_extend(p_user uuid, p_days integer) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin(); perform prive.need_user(p_user);
  if p_days is null or p_days not between 1 and 60 then raise exception 'nombre' using errcode = 'P0001'; end if;
  insert into prive.trials as t (user_id, started_at, ends_at, days, print, terms) values (p_user, now(), now() + make_interval(days => p_days), p_days, prive.trial_print(prive.mail(p_user)), 'administrateur')
    on conflict (user_id) do update set started_at = coalesce(t.started_at, now()), ends_at = greatest(t.ends_at, now()) + make_interval(days => p_days);
  perform prive.note('Essai de ' || prive.mail(p_user) || ' : ' || p_days || case when p_days > 1 then ' jours de plus' else ' jour de plus' end);
end $$;
-- « ended » : terminés sans abonnement. « converted » : un abonnement a suivi, même plus tard.
create function public.admin_trials() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return (select jsonb_build_object('running', count(*) filter (where not x.won and x.ends_at > now()), 'ended', count(*) filter (where not x.won and x.ends_at <= now()), 'converted', count(*) filter (where x.won))
    from (select t.ends_at, exists (select 1 from public.subscriptions s where s.user_id = t.user_id and s.started_at >= t.asked_at) as won from prive.trials t) x);
end $$;
-- « p_lose » : l'administrateur a lu que la personne perd le temps déjà payé.
drop function public.admin_user_delete(uuid);
create function public.admin_user_delete(p_user uuid, p_lose boolean default false) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin(); perform prive.need_user(p_user);
  if exists (select 1 from public.subscriptions s where s.user_id = p_user and prive.is_open(s.status) and s.cancel_at is null) then raise exception 'abonne' using errcode = 'P0001'; end if;
  if not coalesce(p_lose, false) and exists (select 1 from public.subscriptions s where s.user_id = p_user and prive.is_open(s.status) and s.status <> 'trialing') then raise exception 'periode_payee' using errcode = 'P0001'; end if;
  perform prive.keep_suspended(p_user);
  perform prive.note('Compte ' || prive.mail(p_user) || ' supprimé');
  delete from auth.users where id = p_user;
  perform prive.menage();
end $$;

-- Comme dans 20261229000001, avec l'essai, l'effacement des données et la suppression programmée.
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
      'files_until', case when not r.entitled and f.n > 0 then prive.erase_at(u.id, r.over_at) end,
      'data_until', case when not r.entitled and coalesce(f.n, 0) + coalesce(a.text_bytes, 0) > 0 then prive.erase_at(u.id, r.over_at) end,
      'trial', case when t.user_id is not null then jsonb_build_object('asked_at', t.asked_at, 'started_at', t.started_at, 'ends_at', t.ends_at) end, 'delete_at', prive.delete_at(u.id),
      'two_step', case when m.since is not null then jsonb_build_object('since', m.since, 'rescue', prive.rescue_ok(u.id)) end,
      'devices', coalesce(d.list, '[]')) order by u.created_at desc), '[]')
    from auth.users u cross join lateral prive.rights(u.id) r left join public.accounts a on a.user_id = u.id left join prive.trials t on t.user_id = u.id left join files f on f.folder = u.id::text
    left join lateral (select * from public.subscriptions x where x.user_id = u.id order by prive.is_active(x.status) desc, x.occurred_at desc limit 1) s on true
    left join lateral (select * from public.licenses x where x.user_id = u.id and prive.is_valid(x) order by x.ends_at desc nulls first, x.space desc limit 1) l on true
    left join lateral (select max(x.last_sync) as last, jsonb_agg(jsonb_build_object('name', x.name, 'system', x.system, 'version', x.version, 'last_sync', x.last_sync) order by x.last_sync desc nulls last) as list from public.devices x where x.user_id = u.id) d on true
    left join lateral (select min(x.created_at) as since from auth.mfa_factors x where x.user_id = u.id and x.status = 'verified') m on true);
end $$;

-- ---------------------------------------------------------------- droits

revoke all on all tables in schema prive from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'prive'::regnamespace and p.proname in ('setting', 'trial_days', 'trial_print', 'keep_print', 'rights', 'trial_state', 'save_lang', 'erase_at', 'erase_due', 'idle_since', 'delete_at', 'watch_subscription', 'accounts_hourly', 'is_open', 'keep_suspended') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('start_trial', 'set_lang', 'account_delete', 'account_keep', 'admin_offer', 'admin_offer_set', 'admin_trial_extend', 'admin_trials', 'admin_user_delete') loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('mails_take', 'mail_sent', 'checkout_state', 'checkout_save', 'account_try', 'server_note') loop
    execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function public.offre() to anon, authenticated, service_role;

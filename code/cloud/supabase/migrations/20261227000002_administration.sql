-- Programme d'administration : un seul administrateur, licences, comptes, feedback, tickets et chiffres.
--
-- Règles :
--  * toutes les fonctions « admin_… » commencent par prive.need_admin() : le bon compte, un code de téléphone vérifié, une session encore ouverte ;
--  * elles ne rendent jamais le contenu des tâches, des notes ni des fichiers ;
--  * chaque changement est noté dans le journal, dans la même opération.
-- Refus : errcode 42501 et « reserve » sans les droits ; errcode P0001 et un mot (« absent », « abonne »…) pour le reste.

-- ---------------------------------------------------------------- qui est l'administrateur

-- Une seule ligne possible. Effacer cette ligne dans le tableau de bord Supabase (téléphone perdu, compte à changer) rouvre la première ouverture.
create table public.administrateur (
  seul boolean primary key default true check (seul),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  depuis timestamptz not null default now(),
  -- Téléphones acceptés. Supabase demande un code déjà accepté avant d'en ajouter un autre ; admin_me() tient cette liste à jour.
  factors uuid[] not null
);
-- Code de la première ouverture, valable une heure. Il n'est lisible que dans le tableau de bord Supabase : c'est la preuve d'être le propriétaire du projet.
create table public.activation (seul boolean primary key default true check (seul), code text not null, valable_jusqua timestamptz not null);
create table prive.admin_log (id bigint generated always as identity primary key, at timestamptz not null default now(), text text not null);
create table prive.manual (name text primary key check (length(name) between 1 and 60), value text not null check (length(value) <= 2000), at timestamptz not null default now());

create function prive.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.administrateur a join auth.sessions s on s.user_id = a.user_id
    where a.user_id = (select auth.uid()) and s.id = ((select auth.jwt()) ->> 'session_id')::uuid and s.aal = 'aal2' and (select auth.jwt()) ->> 'aal' = 'aal2'
      -- Si tous les téléphones acceptés ont été retirés, un nouveau téléphone ne suffit pas : il faut repasser par le code.
      and exists (select 1 from auth.mfa_factors f where f.user_id = a.user_id and f.status = 'verified' and f.id = any (a.factors)))
$$;
create function prive.need_admin() returns void language plpgsql stable security definer set search_path = '' as $$
begin if not prive.is_admin() then raise exception 'reserve' using errcode = '42501'; end if; end $$;
create function prive.note(p text) returns void language sql security definer set search_path = '' as $$ insert into prive.admin_log (text) values (left(p, 500)) $$;

create function public.admin_ready() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.administrateur) $$;

-- Prépare le code et dit où le lire, jamais le code lui-même. Appelable sans compte : tant qu'un code est valable, il ne change pas, donc personne ne peut gêner l'administrateur.
create function public.admin_code() returns jsonb language plpgsql security definer set search_path = '' as $$
declare b bytea := extensions.gen_random_bytes(20); k text := ''; t timestamptz;
begin
  if public.admin_ready() then return null; end if;
  for i in 0..19 loop k := k || case when i in (5, 10, 15) then '-' else '' end || substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', (get_byte(b, i) & 31) + 1, 1); end loop;
  insert into public.activation as c (code, valable_jusqua) values (k, now() + interval '1 hour')
    on conflict (seul) do update set code = excluded.code, valable_jusqua = excluded.valable_jusqua where c.valable_jusqua < now() + interval '5 minutes';
  select c.valable_jusqua into t from public.activation c;
  return jsonb_build_object('until', t, 'table', 'activation', 'table_id', 'public.activation'::regclass::oid::bigint);
end $$;

-- Dernière étape de la première ouverture. Rend « null » si c'est fait, sinon un mot.
create function public.admin_claim(p_code text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); ok uuid[];
begin
  if me is null then raise exception 'sans compte' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('administrateur', 0));
  if exists (select 1 from public.administrateur) then return 'deja_pris'; end if;
  if (select auth.jwt()) ->> 'aal' is distinct from 'aal2' then return 'sans_telephone'; end if;
  select array_agg(f.id) into ok from auth.mfa_factors f where f.user_id = me and f.status = 'verified';
  if ok is null then return 'sans_telephone'; end if;
  if not exists (select 1 from public.activation c where c.valable_jusqua > now() and replace(c.code, '-', '') = regexp_replace(upper(p_code), '[^A-Z0-9]', '', 'g')) then return 'code_faux'; end if;
  insert into public.administrateur (user_id, factors) values (me, ok);
  delete from public.activation where true;
  perform prive.note('Compte administrateur créé');
  return null;
end $$;

-- Effacer la ligne « administrateur » retire aussi les téléphones et ferme les sessions : la personne repart de zéro, avec le même mot de passe.
create function prive.admin_gone() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from auth.mfa_factors where user_id = old.user_id; delete from auth.sessions where user_id = old.user_id; return null; end $$;
create trigger administrateur_retire after delete on public.administrateur for each row execute function prive.admin_gone();

-- À l'ouverture du programme, et après l'ajout d'un deuxième téléphone : « oui », « a_activer » (personne n'est encore administrateur) ou « non ».
create function public.admin_me() returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); all_ok uuid[];
begin
  if not prive.is_admin() then return case when public.admin_ready() then 'non' else 'a_activer' end; end if;
  select array_agg(f.id) into all_ok from auth.mfa_factors f where f.user_id = me and f.status = 'verified';
  update public.administrateur set factors = all_ok where user_id = me and factors is distinct from all_ok;
  return 'oui';
end $$;

create function public.admin_log(p_limit integer default 50) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'text', l.text) order by l.id desc), '[]') from (select * from prive.admin_log order by id desc limit least(greatest(p_limit, 1), 1000)) l);
end $$;

-- ---------------------------------------------------------------- comptes

create function prive.mail(p_user uuid) returns text language sql stable security definer set search_path = '' as $$ select coalesce((select u.email from auth.users u where u.id = p_user), 'compte supprimé') $$;
create function prive.megas(n bigint) returns text language sql immutable set search_path = '' as $$ select replace(trim_scale(round(n / 1048576.0, 1))::text, '.', ',') || ' Mo' $$;

create function public.admin_users() returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
      'devices', coalesce(d.list, '[]')) order by u.created_at desc), '[]')
    from auth.users u cross join lateral prive.rights(u.id) r left join public.accounts a on a.user_id = u.id left join files f on f.folder = u.id::text
    left join lateral (select * from public.subscriptions x where x.user_id = u.id order by prive.is_active(x.status) desc, x.occurred_at desc limit 1) s on true
    left join lateral (select * from public.licenses x where x.user_id = u.id and prive.is_valid(x) order by x.ends_at desc nulls first, x.space desc limit 1) l on true
    left join lateral (select max(x.last_sync) as last, jsonb_agg(jsonb_build_object('name', x.name, 'system', x.system, 'version', x.version, 'last_sync', x.last_sync) order by x.last_sync desc nulls last) as list from public.devices x where x.user_id = u.id) d on true);
end $$;

create function prive.need_user(p_user uuid, p_self boolean default false) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users u where u.id = p_user) then raise exception 'absent' using errcode = 'P0001'; end if;
  if not p_self and p_user = (select auth.uid()) then raise exception 'soi_meme' using errcode = 'P0001'; end if;
end $$;
create function public.admin_user_space(p_user uuid, p_space bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin(); perform prive.need_user(p_user, true);
  insert into public.accounts as a (user_id, space) values (p_user, p_space) on conflict (user_id) do update set space = excluded.space;
  perform prive.note('Espace en ligne de ' || prive.mail(p_user) || ' : ' || coalesce(prive.megas(p_space), 'celui de son offre'));
end $$;
create function public.admin_user_suspend(p_user uuid, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin(); perform prive.need_user(p_user);
  insert into public.accounts as a (user_id, suspended_at) values (p_user, case when p_on then now() end) on conflict (user_id) do update set suspended_at = case when p_on then coalesce(a.suspended_at, now()) end;
  perform prive.note('Compte ' || prive.mail(p_user) || case when p_on then ' suspendu' else ' réactivé' end);
end $$;
-- Les données partent avec le compte ; ses fichiers en ligne sont effacés juste après par la fonction « menage ».
create function public.admin_user_delete(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin(); perform prive.need_user(p_user);
  if exists (select 1 from public.subscriptions s where s.user_id = p_user and prive.is_active(s.status) and s.cancel_at is null) then raise exception 'abonne' using errcode = 'P0001'; end if;
  perform prive.note('Compte ' || prive.mail(p_user) || ' supprimé');
  delete from auth.users where id = p_user;
  perform prive.menage();
end $$;

-- ---------------------------------------------------------------- licences

create function prive.span(l public.licenses) returns text language sql stable set search_path = '' as $$
  select case when l.activated_at is not null and l.ends_at is not null then 'jusqu''au ' || to_char(l.ends_at at time zone 'Pacific/Noumea', 'DD/MM/YYYY') when l.months is not null then l.months || ' mois' when l.until is not null then 'jusqu''au ' || to_char(l.until at time zone 'Pacific/Noumea', 'DD/MM/YYYY') else 'à vie' end
$$;
create function prive.key_name(l public.licenses) returns text language sql stable set search_path = '' as $$ select 'Clé …' || l.tail || case when l.note <> '' then ' (' || l.note || ')' else '' end $$;

create function public.admin_licenses() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'tail', l.tail, 'note', l.note, 'months', l.months, 'until', l.until, 'activate_before', l.activate_before, 'space', l.space, 'created_at', l.created_at,
    'user_id', l.user_id, 'email', u.email, 'activated_at', l.activated_at, 'ends_at', l.ends_at, 'revoked_at', l.revoked_at) order by l.created_at desc, l.note), '[]') from public.licenses l left join auth.users u on u.id = l.user_id);
end $$;
-- Rend les clés entières, une seule fois.
create function public.admin_license_create(p_note text, p_count integer default 1, p_months integer default null, p_until timestamptz default null, p_activate_before timestamptz default null, p_space bigint default 26214400) returns jsonb language plpgsql security definer set search_path = '' as $$
declare out jsonb := '[]'; note text := btrim(coalesce(p_note, ''));
begin
  perform prive.need_admin();
  if p_count is null or p_count not between 1 and 50 then raise exception 'nombre' using errcode = 'P0001'; end if;
  if p_until <= now() or p_activate_before <= now() then raise exception 'date' using errcode = 'P0001'; end if;
  for i in 1..p_count loop out := out || to_jsonb(public.create_license(left(note, 190) || case when p_count > 1 then ' ' || i else '' end, p_months, p_until, p_activate_before, p_space)); end loop;
  perform prive.note(case when p_count > 1 then p_count || ' clés créées' else 'Clé créée' end || case when note <> '' then ' pour ' || note else '' end);
  return out;
end $$;
create function prive.need_license(p_id uuid) returns public.licenses language plpgsql security definer set search_path = '' as $$
declare l public.licenses;
begin
  select * into l from public.licenses x where x.id = p_id for update;
  if not found then raise exception 'absent' using errcode = 'P0001'; end if;
  return l;
end $$;
-- « null » : à vie. Une licence finie repart d'aujourd'hui.
create function public.admin_license_extend(p_id uuid, p_months integer) returns void language plpgsql security definer set search_path = '' as $$
declare l public.licenses;
begin
  perform prive.need_admin(); l := prive.need_license(p_id);
  if l.revoked_at is not null then raise exception 'arretee' using errcode = 'P0001'; end if;
  if p_months is null then l.months := null; l.until := null; l.ends_at := null;
  elsif p_months not between 1 and 1200 then raise exception 'duree' using errcode = 'P0001';
  elsif l.activated_at is not null then
    if l.ends_at is null then raise exception 'a_vie' using errcode = 'P0001'; end if;
    l.ends_at := greatest(l.ends_at, now()) + make_interval(months => p_months);
    if l.until is not null then l.until := l.ends_at; end if;
  elsif l.months is not null then l.months := least(1200, l.months + p_months);
  elsif l.until is not null then l.until := greatest(l.until, now()) + make_interval(months => p_months);
  else raise exception 'a_vie' using errcode = 'P0001'; end if;
  update public.licenses x set months = l.months, until = l.until, ends_at = l.ends_at where x.id = p_id;
  perform prive.note(prive.key_name(l) || ' prolongée : ' || prive.span(l));
end $$;
create function public.admin_license_space(p_id uuid, p_space bigint) returns void language plpgsql security definer set search_path = '' as $$
declare l public.licenses;
begin
  perform prive.need_admin(); l := prive.need_license(p_id);
  update public.licenses x set space = p_space where x.id = p_id;
  perform prive.note(prive.key_name(l) || ' : espace en ligne de ' || prive.megas(p_space));
end $$;
create function public.admin_license_revoke(p_id uuid, p_on boolean default true) returns void language plpgsql security definer set search_path = '' as $$
declare l public.licenses;
begin
  perform prive.need_admin(); l := prive.need_license(p_id);
  update public.licenses x set revoked_at = case when p_on then coalesce(x.revoked_at, now()) end where x.id = p_id;
  perform prive.note(prive.key_name(l) || case when p_on then ' désactivée' else ' réactivée' end);
end $$;

-- ---------------------------------------------------------------- feedback et tickets

-- « steps » : [{ "text": "…", "done": false }]. Un numéro de ticket n'est jamais réutilisé.
create function prive.good_steps(p jsonb) returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 100 and not exists (
    select 1 from jsonb_array_elements(p) e where jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'text') is distinct from 'string' or length(e ->> 'text') > 500 or jsonb_typeof(e -> 'done') is distinct from 'boolean')
$$;
create table public.tickets (
  id integer generated always as identity primary key,
  title text not null check (length(btrim(title)) between 1 and 200),
  kind text not null check (kind in ('souci', 'idee', 'question', 'avis', 'interne')), priority smallint not null default 2 check (priority between 1 and 3),
  state text not null default 'afaire' check (state in ('afaire', 'encours', 'atester', 'termine')),
  due date, version text not null default '' check (length(version) <= 40), steps jsonb not null default '[]' check (prive.good_steps(steps)), note text not null default '' check (length(note) <= 8000),
  created_at timestamptz not null default now(), closed_at timestamptz
);
-- « ticket » : le message est suivi par un ticket ouvert.
alter table public.feedback add column state text not null default 'new' check (state in ('new', 'ticket', 'done')), add column note text not null default '' check (length(note) <= 4000), add column ticket_id integer references public.tickets (id) on delete set null;
create index on public.feedback (ticket_id);

create function public.admin_feedback() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'received_at', f.received_at, 'email', f.email, 'user_email', u.email, 'kind', f.kind, 'part', f.part, 'device', f.device, 'importance', f.importance, 'message', f.message, 'version', f.version,
    'state', f.state, 'note', f.note, 'ticket', f.ticket_id) order by f.received_at desc), '[]') from public.feedback f left join auth.users u on u.id = f.user_id);
end $$;
-- « null » : inchangé. L'état d'un message avec un ticket suit ce ticket.
create function public.admin_feedback_set(p_id text, p_state text default null, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare f public.feedback;
begin
  perform prive.need_admin();
  select * into f from public.feedback x where x.id = p_id for update;
  if not found then raise exception 'absent' using errcode = 'P0001'; end if;
  if p_state is distinct from f.state and (p_state = 'ticket' or f.ticket_id is not null) then raise exception 'ticket' using errcode = 'P0001'; end if;
  update public.feedback x set state = coalesce(p_state, x.state), note = coalesce(p_note, x.note) where x.id = p_id;
end $$;
create function public.admin_feedback_delete(p_id text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  delete from public.feedback f where f.id = p_id;
  if not found then raise exception 'absent' using errcode = 'P0001'; end if;
  perform prive.note('Message de Feedback supprimé');
end $$;

create function public.admin_tickets() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return (select coalesce(jsonb_agg(to_jsonb(t) || jsonb_build_object('feedback', (select coalesce(jsonb_agg(f.id order by f.received_at), '[]') from public.feedback f where f.ticket_id = t.id)) order by t.id desc), '[]') from public.tickets t);
end $$;
create function prive.need_ticket(p_id integer) returns public.tickets language plpgsql security definer set search_path = '' as $$
declare t public.tickets;
begin
  select * into t from public.tickets x where x.id = p_id for update;
  if not found then raise exception 'absent' using errcode = 'P0001'; end if;
  return t;
end $$;
create function prive.link(p_ticket integer, p_feedback text) returns void language plpgsql security definer set search_path = '' as $$
declare f public.feedback;
begin
  select * into f from public.feedback x where x.id = p_feedback for update;
  if not found then raise exception 'absent' using errcode = 'P0001'; end if;
  if f.ticket_id <> p_ticket then raise exception 'deja' using errcode = 'P0001'; end if;
  update public.feedback x set ticket_id = p_ticket, state = 'ticket' where x.id = p_feedback;
end $$;
create function public.admin_ticket_create(p_title text, p_kind text, p_steps jsonb default '[]', p_note text default '', p_feedback text default null) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform prive.need_admin();
  insert into public.tickets (title, kind, steps, note) values (btrim(p_title), p_kind, coalesce(p_steps, '[]'), coalesce(p_note, '')) returning id into n;
  if p_feedback is not null then perform prive.link(n, p_feedback); end if;
  perform prive.note('Ticket n° ' || n || ' créé : ' || btrim(p_title));
  return n;
end $$;
-- Terminer un ticket marque ses messages comme traités ; le rouvrir les remet en cours.
create function public.admin_ticket_set(p_id integer, p_change jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare t public.tickets; was boolean; ended boolean;
begin
  perform prive.need_admin(); t := prive.need_ticket(p_id); was := t.state = 'termine';
  if p_change - array['title', 'priority', 'state', 'due', 'version', 'steps', 'note'] <> '{}' then raise exception 'champ' using errcode = 'P0001'; end if;
  t := jsonb_populate_record(t, p_change); ended := t.state = 'termine';
  update public.tickets x set title = btrim(t.title), priority = t.priority, state = t.state, due = t.due, version = coalesce(t.version, ''), steps = t.steps, note = coalesce(t.note, ''), closed_at = case when ended then coalesce(x.closed_at, now()) end where x.id = p_id;
  if ended <> was then
    update public.feedback f set state = case when ended then 'done' else 'ticket' end where f.ticket_id = p_id;
    perform prive.note('Ticket n° ' || p_id || case when ended then ' terminé : ' else ' rouvert : ' end || t.title);
  end if;
end $$;
create function public.admin_ticket_link(p_id integer, p_feedback text) returns void language plpgsql security definer set search_path = '' as $$
declare t public.tickets;
begin
  perform prive.need_admin(); t := prive.need_ticket(p_id);
  if t.state = 'termine' then raise exception 'termine' using errcode = 'P0001'; end if;
  perform prive.link(p_id, p_feedback);
end $$;
create function public.admin_ticket_delete(p_id integer) returns void language plpgsql security definer set search_path = '' as $$
declare t public.tickets;
begin
  perform prive.need_admin(); t := prive.need_ticket(p_id);
  update public.feedback f set state = 'new', ticket_id = null where f.ticket_id = p_id;
  delete from public.tickets x where x.id = p_id;
  perform prive.note('Ticket n° ' || p_id || ' supprimé : ' || t.title);
end $$;

-- ---------------------------------------------------------------- chiffres

-- Appareils connectés en même temps : PowerSync ne donne pas ce chiffre à un programme. Un appareil ouvert se signale tous les quarts d'heure ; le plus haut de chaque jour est gardé.
create index on public.devices (last_sync);
create table prive.device_peaks (day date primary key, n integer not null);
create function prive.devices_now() returns integer language sql stable security definer set search_path = '' as $$ select count(*)::integer from public.devices d where d.last_sync > now() - interval '16 minutes' $$;
create function prive.peak() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into prive.device_peaks as p (day, n) values ((now() at time zone 'UTC')::date, prive.devices_now()) on conflict (day) do update set n = excluded.n where p.n < excluded.n;
  return null;
end $$;
create trigger plus_haut_du_jour after insert or update of last_sync on public.devices for each statement execute function prive.peak();

-- Début de chaque abonnement, pour compter les abonnés mois par mois.
alter table public.subscriptions add column started_at timestamptz;
update public.subscriptions set started_at = least(occurred_at, updated_at) where started_at is null;
drop function public.save_subscription(text, uuid, text, text, text, timestamptz, timestamptz, boolean, timestamptz, bigint, text);
create function public.save_subscription(p_id text, p_user uuid, p_customer text, p_status text, p_plan text, p_period_end timestamptz, p_cancel_at timestamptz, p_test boolean, p_occurred_at timestamptz, p_amount bigint default null, p_currency text default null, p_started_at timestamptz default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.subscriptions as s (id, user_id, customer_id, status, plan, period_end, cancel_at, ended_at, test, occurred_at, amount, currency, started_at)
  values (p_id, (select u.id from auth.users u where u.id = p_user), p_customer, p_status, p_plan, p_period_end, p_cancel_at, case when p_status = 'canceled' then p_occurred_at end, p_test, p_occurred_at, p_amount, p_currency, coalesce(p_started_at, p_occurred_at))
  on conflict (id) do update set
    user_id = coalesce(excluded.user_id, s.user_id), customer_id = excluded.customer_id, status = excluded.status, plan = excluded.plan,
    period_end = excluded.period_end, cancel_at = excluded.cancel_at, ended_at = case when excluded.ended_at is not null then coalesce(s.ended_at, excluded.ended_at) end,
    test = excluded.test, occurred_at = excluded.occurred_at, amount = coalesce(excluded.amount, s.amount), currency = coalesce(excluded.currency, s.currency), started_at = coalesce(p_started_at, s.started_at), updated_at = now()
  where s.occurred_at <= excluded.occurred_at
$$;
revoke all on function public.save_subscription(text, uuid, text, text, text, timestamptz, timestamptz, boolean, timestamptz, bigint, text, timestamptz) from public, anon, authenticated;
grant execute on function public.save_subscription(text, uuid, text, text, text, timestamptz, timestamptz, boolean, timestamptz, bigint, text, timestamptz) to service_role;

-- Copie des paiements et des remboursements de Paddle, en centimes, tenue à jour par la fonction « administration ».
create table public.payments (id text primary key, status text not null, billed_at timestamptz, updated_at timestamptz not null, customer_id text, subscription_id text, plan text not null, currency text not null, total bigint not null, tax bigint not null, fee bigint not null, net bigint not null);
create table public.refunds (id text primary key, transaction_id text not null, action text not null, status text not null, created_at timestamptz not null, currency text not null, total bigint not null, net bigint not null);
create index on public.payments (billed_at);

create function public.admin_services() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
begin
  perform prive.need_admin();
  return jsonb_build_object('read_at', now(),
    'supabase', jsonb_build_object('database', pg_database_size(current_database()), 'files', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint from storage.objects o), 'users', (select count(*) from auth.users),
      'active_month', (select count(*) from auth.users u where u.last_sign_in_at >= m or exists (select 1 from auth.sessions s where s.user_id = u.id and (s.created_at >= m or s.refreshed_at >= m at time zone 'UTC')))),
    'powersync', jsonb_build_object('devices_now', prive.devices_now(), 'devices_peak_month', greatest(prive.devices_now(), (select max(p.n) from prive.device_peaks p where p.day >= (m at time zone 'UTC')::date))),
    'manual', (select coalesce(jsonb_object_agg(x.name, jsonb_build_object('value', x.value, 'at', x.at)), '{}') from prive.manual x));
end $$;
-- Une valeur réglée à la main, quand un service ne donne pas le chiffre. Le journal n'en garde qu'une ligne par service et par jour.
create function public.admin_manual(p_name text, p_value text) returns void language plpgsql security definer set search_path = '' as $$
declare line text := case split_part(p_name, '_', 1) when 'supabase' then 'Chiffres de Supabase réglés' when 'powersync' then 'Chiffres de PowerSync réglés' when 'paddle' then 'Chiffres de Paddle réglés' when 'claude' then 'Chiffres de Claude réglés' else 'Taux et frais réglés' end;
begin
  perform prive.need_admin();
  if p_value is null then delete from prive.manual x where x.name = p_name; else insert into prive.manual (name, value) values (p_name, p_value) on conflict (name) do update set value = excluded.value, at = now(); end if;
  if not exists (select 1 from prive.admin_log l where l.text = line and (l.at at time zone 'Pacific/Noumea')::date = (now() at time zone 'Pacific/Noumea')::date) then perform prive.note(line); end if;
end $$;

-- Mois par mois, en temps universel comme Paddle : paiements reçus et abonnés à la fin du mois. Les autres monnaies que l'euro sont comptées à part.
create function public.admin_figures() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare first date; this date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  perform prive.need_admin();
  select date_trunc('month', least(min(p.billed_at), (select min(s.started_at) from public.subscriptions s), now()) at time zone 'UTC')::date into first from public.payments p where p.status in ('completed', 'paid');
  return jsonb_build_object(
    'months', (select jsonb_agg(jsonb_build_object('month', to_char(g, 'YYYY-MM'), 'paid', x.paid, 'vat', x.vat, 'fee', x.fee, 'net', x.net, 'count', x.n, 'an', x.an, 'mois', x.mois, 'refunds', y.paid, 'refunds_net', y.net) order by g)
      from generate_series(first, this, interval '1 month') g
      cross join lateral (select coalesce(sum(p.total), 0)::bigint as paid, coalesce(sum(p.tax), 0)::bigint as vat, coalesce(sum(p.fee), 0)::bigint as fee, coalesce(sum(p.net), 0)::bigint as net, count(*) as n, coalesce(sum(p.net) filter (where p.plan = 'an'), 0)::bigint as an, coalesce(sum(p.net) filter (where p.plan = 'mois'), 0)::bigint as mois
        from public.payments p where p.status in ('completed', 'paid') and p.currency = 'EUR' and p.billed_at >= g at time zone 'UTC' and p.billed_at < (g + interval '1 month') at time zone 'UTC') x
      cross join lateral (select coalesce(sum(r.total), 0)::bigint as paid, coalesce(sum(r.net), 0)::bigint as net from public.refunds r where r.status = 'approved' and r.action in ('refund', 'chargeback') and r.currency = 'EUR' and r.created_at >= g at time zone 'UTC' and r.created_at < (g + interval '1 month') at time zone 'UTC') y),
    'subscribers', (select jsonb_agg(jsonb_build_object('month', to_char(g, 'YYYY-MM'), 'an', x.an, 'mois', x.mois) order by g) from generate_series(first, this, interval '1 month') g
      cross join lateral (select count(*) filter (where s.plan = 'an') as an, count(*) filter (where s.plan <> 'an') as mois from public.subscriptions s where s.started_at < (g + interval '1 month') at time zone 'UTC' and (s.ended_at is null or s.ended_at >= (g + interval '1 month') at time zone 'UTC') and (prive.is_active(s.status) or s.ended_at is not null)) x),
    'this_month', jsonb_build_object('payments', (select count(*) from public.payments p where p.status in ('completed', 'paid') and p.billed_at >= this::timestamp at time zone 'UTC'), 'refused', (select count(*) from public.subscriptions s where s.status = 'past_due'),
      'refunds', (select count(*) from public.refunds r where r.action = 'refund' and r.status = 'approved' and r.created_at >= this::timestamp at time zone 'UTC'), 'disputes', (select count(*) from public.refunds r where r.action = 'chargeback' and r.created_at >= this::timestamp at time zone 'UTC')),
    'other_currency', (select count(*) from public.payments p where p.status in ('completed', 'paid') and p.currency <> 'EUR'),
    'last_event_at', (select max(s.updated_at) from public.subscriptions s));
end $$;

-- ---------------------------------------------------------------- droits

do $$ declare t text; f regprocedure; begin
  foreach t in array array['public.administrateur', 'public.activation', 'public.tickets', 'public.payments', 'public.refunds', 'prive.admin_log', 'prive.manual', 'prive.device_peaks'] loop
    execute format('alter table %s enable row level security', t); execute format('revoke all on %s from public, anon, authenticated', t); execute format('grant all on %s to service_role', t);
  end loop;
  -- Les fonctions du programme ne sont appelables qu'avec un compte ; elles vérifient ensuite que c'est le bon.
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%' loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'prive'::regnamespace and p.proname in ('is_admin', 'need_admin', 'note', 'admin_gone', 'mail', 'megas', 'need_user', 'span', 'key_name', 'need_license', 'need_ticket', 'link', 'good_steps', 'devices_now', 'peak') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.admin_ready(), public.admin_code() to anon;

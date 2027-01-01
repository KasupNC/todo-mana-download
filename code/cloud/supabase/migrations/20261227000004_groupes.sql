-- Groupes d'utilisateurs du programme d'administration : une association, une entreprise… Une personne peut être dans plusieurs groupes.
-- Un groupe sert seulement à ranger : il ne donne aucun droit, et les personnes ne le voient jamais.
create table prive.groups (
  id uuid primary key default gen_random_uuid(), name text not null check (length(name) between 1 and 80), kind text not null check (kind in ('association', 'entreprise', 'famille', 'autre')),
  note text not null default '' check (length(note) <= 2000), created_at timestamptz not null default now()
);
create unique index un_seul_groupe_par_nom on prive.groups (lower(name));
create table prive.group_members (group_id uuid not null references prive.groups (id) on delete cascade, user_id uuid not null references auth.users (id) on delete cascade, added_at timestamptz not null default now(), primary key (group_id, user_id));
create index on prive.group_members (user_id);

create function prive.need_group(p_id uuid) returns prive.groups language plpgsql security definer set search_path = '' as $$
declare g prive.groups;
begin
  select * into g from prive.groups x where x.id = p_id for update;
  if not found then raise exception 'absent' using errcode = 'P0001'; end if;
  return g;
end $$;
-- Refus : « nom » (déjà pris, majuscules ignorées) ou « champ » (nom vide ou trop long, genre inconnu, note trop longue).
create function prive.save_group(g prive.groups) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into prive.groups as x (id, name, kind, note) values (g.id, btrim(regexp_replace(g.name, '\s+', ' ', 'g')), g.kind, btrim(coalesce(g.note, '')))
    on conflict (id) do update set name = excluded.name, kind = excluded.kind, note = excluded.note;
exception when unique_violation then raise exception 'nom' using errcode = 'P0001'; when check_violation or not_null_violation then raise exception 'champ' using errcode = 'P0001';
end $$;
-- Un compte disparu entre-temps est ignoré, et ajouter deux fois ne fait rien.
create function prive.fill_group(p_id uuid, p_users uuid[]) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into prive.group_members (group_id, user_id) select p_id, u.id from auth.users u where u.id = any (p_users) on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
create function prive.persons(n integer, done text) returns text language sql immutable set search_path = '' as $$ select case when n > 1 then n || ' personnes ' || done || 'es' else n || ' personne ' || done || 'e' end $$;

create function public.admin_groups() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return (select coalesce(jsonb_agg(to_jsonb(g) || jsonb_build_object('members', (select coalesce(jsonb_agg(m.user_id order by m.added_at, m.user_id), '[]') from prive.group_members m where m.group_id = g.id)) order by lower(g.name)), '[]') from prive.groups g);
end $$;
create function public.admin_group_create(p_name text, p_kind text default 'autre', p_note text default '', p_users uuid[] default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare g prive.groups; n integer;
begin
  perform prive.need_admin();
  if (select count(*) from prive.groups) >= 200 then raise exception 'nombre' using errcode = 'P0001'; end if;
  g.id := gen_random_uuid(); g.name := p_name; g.kind := p_kind; g.note := p_note;
  perform prive.save_group(g); g := prive.need_group(g.id); n := prive.fill_group(g.id, p_users);
  perform prive.note('Groupe « ' || g.name || ' » créé' || case when n > 0 then ', ' || prive.persons(n, 'ajouté') else '' end);
  return g.id;
end $$;
create function public.admin_group_set(p_id uuid, p_change jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare g prive.groups; was text;
begin
  perform prive.need_admin(); g := prive.need_group(p_id); was := g.name;
  if jsonb_typeof(p_change) is distinct from 'object' or p_change - array['name', 'kind', 'note'] <> '{}' then raise exception 'champ' using errcode = 'P0001'; end if;
  perform prive.save_group(jsonb_populate_record(g, p_change)); g := prive.need_group(p_id);
  if g.name <> was then perform prive.note('Groupe « ' || was || ' » renommé « ' || g.name || ' »'); end if;
end $$;
create function public.admin_group_members(p_id uuid, p_add uuid[] default null, p_remove uuid[] default null) returns void language plpgsql security definer set search_path = '' as $$
declare g prive.groups; n integer;
begin
  perform prive.need_admin(); g := prive.need_group(p_id); n := prive.fill_group(p_id, p_add);
  if n > 0 then perform prive.note(prive.persons(n, 'ajouté') || ' au groupe « ' || g.name || ' »'); end if;
  delete from prive.group_members m where m.group_id = p_id and m.user_id = any (p_remove);
  get diagnostics n = row_count;
  if n > 0 then perform prive.note(prive.persons(n, 'retiré') || ' du groupe « ' || g.name || ' »'); end if;
end $$;
-- Les comptes restent : seul le rangement disparaît.
create function public.admin_group_delete(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare g prive.groups;
begin
  perform prive.need_admin(); g := prive.need_group(p_id);
  delete from prive.groups x where x.id = p_id;
  perform prive.note('Groupe « ' || g.name || ' » supprimé');
end $$;

-- Une clé par membre choisi, toutes ou aucune. Rendues entières une seule fois ; chacune s'active sur n'importe quel compte, comme les autres clés.
create function public.admin_group_licenses(p_id uuid, p_users uuid[], p_months integer default null, p_until timestamptz default null, p_activate_before timestamptz default null, p_space bigint default 26214400) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g prive.groups; u record; out jsonb := '[]'; n integer;
begin
  perform prive.need_admin(); g := prive.need_group(p_id);
  if p_until <= now() or p_activate_before <= now() then raise exception 'date' using errcode = 'P0001'; end if;
  select count(*) into n from prive.group_members m where m.group_id = p_id and m.user_id = any (p_users);
  if n not between 1 and 500 then raise exception 'nombre' using errcode = 'P0001'; end if;
  for u in select x.id, x.email from prive.group_members m join auth.users x on x.id = m.user_id where m.group_id = p_id and m.user_id = any (p_users) order by lower(x.email) loop
    out := out || jsonb_build_object('user_id', u.id, 'email', u.email, 'key', public.create_license(left(concat_ws(', ', g.name, u.email), 200), p_months, p_until, p_activate_before, p_space));
  end loop;
  perform prive.note(case when n > 1 then n || ' clés créées' else '1 clé créée' end || ' pour le groupe « ' || g.name || ' »');
  return out;
end $$;

do $$ declare t text; f regprocedure; begin
  foreach t in array array['prive.groups', 'prive.group_members'] loop
    execute format('alter table %s enable row level security', t); execute format('revoke all on %s from public, anon, authenticated', t); execute format('grant all on %s to service_role', t);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_group%' loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'prive'::regnamespace and p.proname in ('need_group', 'save_group', 'fill_group', 'persons') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

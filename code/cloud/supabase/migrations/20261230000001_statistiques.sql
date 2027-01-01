-- « Statistiques » de l'administration 0.1.7 (2026-12-30) : visites du site, compteurs de GitHub, santé du serveur.
-- Seulement des totaux par jour, déjà comptés par Cloudflare et GitHub : jamais une adresse Internet, un navigateur ni une empreinte. Un jour est un jour de Nouméa.

create table prive.stat_days (kind text check (kind in ('site', 'github')), day date, data jsonb not null, at timestamptz not null default now(), primary key (kind, day));
alter table prive.stat_days enable row level security;
revoke all on prive.stat_days from public, anon, authenticated;

create function prive.today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Pacific/Noumea')::date $$;
-- Les 400 derniers jours, du plus ancien au plus récent.
create function prive.stat_list(p_kind text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(d.data || jsonb_build_object('day', d.day, 'at', d.at) order by d.day), '[]') from prive.stat_days d where d.kind = p_kind and d.day > prive.today() - 400
$$;

-- Le site n'est jamais lu avant ce jour : celui où sa page Confidentialité l'annonce. Une date mal écrite ne vaut rien.
create function prive.site_since() returns date language sql stable security definer set search_path = '' as $$
  select x.value::date from public.app_config x where x.key = 'site_since' and pg_input_is_valid(x.value, 'date')
$$;
-- Pour les fonctions en ligne : enregistre les jours donnés, puis rend tout. Voir functions/_shared/site.ts.
create function public.stat_site(p_days jsonb default '[]') returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  insert into prive.stat_days as s (kind, day, data, at)
    select 'site', (x ->> 'day')::date, x - 'day' - 'at', (x ->> 'at')::timestamptz from jsonb_array_elements(p_days) x where (x ->> 'day')::date between prive.site_since() and prive.today()
    -- Deux lectures en même temps : la plus récente reste.
    on conflict (kind, day) do update set data = excluded.data, at = excluded.at where s.at <= excluded.at;
  return jsonb_build_object('since', prive.site_since(), 'days', prive.stat_list('site'));
end $$;

-- Le programme lit GitHub lui-même et donne quatre compteurs, toutes versions confondues. Un relevé par jour, le dernier reste.
create function public.admin_stats_github(p_windows integer, p_android integer, p_updates integer, p_checks integer) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  if (least(p_windows, p_android, p_updates, p_checks) >= 0 and greatest(p_windows, p_android, p_updates, p_checks) <= 1000000000 and num_nulls(p_windows, p_android, p_updates, p_checks) = 0) is not true then raise exception 'nombre' using errcode = '23514'; end if;
  insert into prive.stat_days (kind, day, data) values ('github', prive.today(), jsonb_build_object('windows', p_windows, 'android', p_android, 'updates', p_updates, 'checks', p_checks))
    on conflict (kind, day) do update set data = excluded.data, at = excluded.at;
  return prive.stat_list('github');
end $$;

-- Le ménage note l'heure à laquelle il ne restait plus rien à effacer (« menage_ok_at »). La fonction en ligne est appelée s'il y a des fichiers, ou le site à lire.
create or replace function prive.menage() returns bigint language plpgsql security definer set search_path = '' as $$
declare url text := (select value from public.app_config where key = 'functions_url'); token text := (select value from public.app_config where key = 'menage_token'); files boolean := exists (select 1 from public.erasable_files(1));
begin
  delete from public.license_tries where at < now() - interval '1 day';
  if not files then insert into public.app_config (key, value) values ('menage_ok_at', clock_timestamp()::text) on conflict (key) do update set value = excluded.value; end if;
  if url is null or not (files or coalesce(prive.site_since() <= prive.today(), false)) then return null; end if;
  return net.http_post(url := url || '/menage', headers := jsonb_build_object('content-type', 'application/json', 'x-menage', token), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;

-- Santé du serveur. « late » : ce qui aurait déjà dû être effacé ; une nuit manquée se voit après 26 heures.
create function public.admin_health() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare boss uuid := (select auth.uid()); files_ok timestamptz := (select x.value::timestamptz from public.app_config x where x.key = 'menage_ok_at');
begin
  perform prive.need_admin();
  return jsonb_build_object('read_at', now(), 'database', pg_database_size(current_database()), 'read_only', current_setting('default_transaction_read_only')::boolean,
    'jobs', (
      select jsonb_agg(jsonb_build_object('name', j.name, 'last_at', r.start_time,
        -- Une tâche encore en route ne dit rien. Les fichiers sont effacés par la fonction en ligne : le SQL réussi ne suffit pas.
        'ok', case when r.status = 'failed' then false when r.status is distinct from 'succeeded' then null when j.name = 'messages' then true
          when files_ok > r.start_time - interval '1 minute' then true when r.start_time > now() - interval '5 minutes' then null else false end,
        'ok_at', case when j.name = 'fichiers' then files_ok else (select max(d.end_time) from cron.job c join cron.job_run_details d on d.jobid = c.jobid where c.jobname = j.job and d.status = 'succeeded') end,
        'late', case when j.name = 'messages' then (select count(*) from public.feedback f where f.last_at < now() - interval '12 months' - interval '26 hours')
          when files_ok > now() - interval '26 hours' then 0 else (select count(*) from public.erasable_files(100000)) end) order by j.name)
      from (values ('fichiers', 'menage-des-fichiers'), ('messages', 'support-douze-mois')) j (name, job)
      left join lateral (select d.status, d.start_time from cron.job c join cron.job_run_details d on d.jobid = c.jobid where c.jobname = j.job order by d.runid desc limit 1) r on true),
    -- Dernier signe d'un utilisateur, administrateur exclu.
    'seen_at', greatest(
      (select max(f.received_at) from public.feedback f where f.user_id is distinct from boss),
      (select max(p.at) from public.support_replies p join public.feedback f on f.id = p.feedback_id where p.author = 'moi' and f.user_id is distinct from boss),
      (select max(u.last_sign_in_at) from auth.users u where u.id <> boss),
      (select max(greatest(s.created_at, s.refreshed_at at time zone 'UTC')) from auth.sessions s where s.user_id <> boss),
      (select max(d.last_sync) from public.devices d where d.user_id <> boss)));
end $$;

revoke all on function prive.today(), prive.stat_list(text), prive.site_since() from public;
revoke all on function public.stat_site(jsonb), public.admin_stats_github(integer, integer, integer, integer), public.admin_health() from public, anon, authenticated;
grant execute on function public.stat_site(jsonb) to service_role;
grant execute on function public.admin_stats_github(integer, integer, integer, integer), public.admin_health() to authenticated;
-- Un premier passage, pour que « menage_ok_at » soit connu avant la nuit prochaine.
select prive.menage();

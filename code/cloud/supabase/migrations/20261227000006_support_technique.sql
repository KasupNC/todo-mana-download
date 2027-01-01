-- Support technique : la personne revoit ses messages et lit les réponses, même sans compte.
--
-- Règles :
--  * chaque message a sa propre clé, tirée au sort sur l'appareil. Le serveur n'en garde que l'empreinte : elle suffit pour rendre l'échange à qui a la clé, pas pour la retrouver ;
--  * tout passe par la fonction en ligne « support ». Aucune table n'est lisible directement ;
--  * seul l'administrateur supprime un message (décidé le 2026-12-26). Il en reste une trace sans contenu, pour avertir la personne, qui peut la retirer ;
--  * un échange est effacé 12 mois après son dernier message (décidé le 2026-12-26), sans avertissement.

alter table public.feedback
  add column key_hash text check (key_hash ~ '^[0-9a-f]{64}$'),
  add column last_at timestamptz not null default now(),
  -- La personne a écrit à nouveau, et personne ne l'a encore lu. L'état d'un message avec un ticket suit ce ticket : il ne suffit pas à le dire.
  add column unread boolean not null default false,
  add column removed_at timestamptz,
  drop constraint feedback_message_check,
  add constraint feedback_message_check check (length(message) <= 4000 and (message <> '' or removed_at is not null));
update public.feedback set last_at = received_at;
create index on public.feedback (key_hash) where key_hash is not null;
create index on public.feedback (last_at);

create table public.support_replies (
  id text primary key check (length(id) between 1 and 200),
  feedback_id text not null references public.feedback (id) on delete cascade,
  author text not null check (author in ('equipe', 'moi')),
  text text not null check (length(text) <= 4000 and btrim(text) <> ''),
  at timestamptz not null default now(),
  sender text not null default ''
);
create index on public.support_replies (feedback_id, at);
create index on public.support_replies (sender, at);
alter table public.support_replies enable row level security;
revoke all on public.support_replies from public, anon, authenticated;
grant all on public.support_replies to service_role;

create function prive.replies(p_id text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'author', r.author, 'text', r.text, 'at', r.at) order by r.at, r.id), '[]') from public.support_replies r where r.feedback_id = p_id
$$;

-- ---------------------------------------------------------------- pour la fonction en ligne

-- Un échange appartient à qui a sa clé, ou au compte connecté quand il a été écrit.
create function prive.owns(f public.feedback, p_keys text[], p_user uuid) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(f.key_hash = any (p_keys), false) or coalesce(f.user_id = p_user, false)
$$;
create function public.support_read(p_keys text[], p_user uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (
    select * from public.feedback f where f.key_hash = any (p_keys)
    union select * from public.feedback f where f.user_id = p_user
  )
  select jsonb_build_object(
    'messages', coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'sent_at', m.received_at, 'kind', m.kind, 'part', m.part, 'device', m.device, 'importance', m.importance, 'message', m.message, 'replies', prive.replies(m.id)) order by m.received_at) filter (where m.removed_at is null), '[]'),
    'removed', coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'sent_at', m.received_at, 'kind', m.kind, 'part', m.part, 'at', m.removed_at) order by m.received_at) filter (where m.removed_at is not null), '[]')) from mine m
$$;
-- Rend faux si l'échange n'existe plus. Une réponse déjà reçue n'est pas ajoutée deux fois.
create function public.support_answer(p_id text, p_keys text[], p_user uuid, p_reply text, p_text text, p_sender text) returns boolean language plpgsql security definer set search_path = '' as $$
declare f public.feedback;
begin
  select * into f from public.feedback x where x.id = p_id and x.removed_at is null for update;
  if not found or not prive.owns(f, p_keys, p_user) then return false; end if;
  insert into public.support_replies (id, feedback_id, author, text, sender) values (p_reply, p_id, 'moi', p_text, p_sender) on conflict (id) do nothing;
  if found then update public.feedback x set last_at = now(), unread = true, state = case when x.ticket_id is null then 'new' else x.state end where x.id = p_id; end if;
  return true;
end $$;
create function public.support_dismiss(p_id text, p_keys text[], p_user uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.feedback f where f.id = p_id and f.removed_at is not null and prive.owns(f, p_keys, p_user)
$$;
revoke all on function public.support_read(text[], uuid), public.support_answer(text, text[], uuid, text, text, text), public.support_dismiss(text, text[], uuid) from public, anon, authenticated;
grant execute on function public.support_read(text[], uuid), public.support_answer(text, text[], uuid, text, text, text), public.support_dismiss(text, text[], uuid) to service_role;

-- ---------------------------------------------------------------- pour l'administrateur

-- « can_reply » : faux pour un ancien message sans clé ni compte, auquel seul un e-mail peut répondre.
create or replace function public.admin_feedback() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'received_at', f.received_at, 'email', f.email, 'user_email', u.email, 'kind', f.kind, 'part', f.part, 'device', f.device, 'importance', f.importance, 'message', f.message, 'version', f.version,
    'state', f.state, 'note', f.note, 'ticket', f.ticket_id, 'last_at', f.last_at, 'unread', f.unread, 'can_reply', f.key_hash is not null or f.user_id is not null, 'replies', prive.replies(f.id)) order by f.received_at desc), '[]')
    from public.feedback f left join auth.users u on u.id = f.user_id where f.removed_at is null);
end $$;
create function prive.need_message(p_id text) returns public.feedback language plpgsql security definer set search_path = '' as $$
declare f public.feedback;
begin
  select * into f from public.feedback x where x.id = p_id and x.removed_at is null for update;
  if not found then raise exception 'absent' using errcode = 'P0001'; end if;
  return f;
end $$;
create or replace function public.admin_feedback_set(p_id text, p_state text default null, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare f public.feedback;
begin
  perform prive.need_admin(); f := prive.need_message(p_id);
  if p_state is not null and p_state is distinct from f.state and (p_state = 'ticket' or f.ticket_id is not null) then raise exception 'ticket' using errcode = 'P0001'; end if;
  update public.feedback x set state = coalesce(p_state, x.state), note = coalesce(p_note, x.note), unread = x.unread and coalesce(p_state, '') <> 'done' where x.id = p_id;
end $$;
create or replace function prive.link(p_ticket integer, p_feedback text) returns void language plpgsql security definer set search_path = '' as $$
declare f public.feedback := prive.need_message(p_feedback);
begin
  if f.ticket_id <> p_ticket then raise exception 'deja' using errcode = 'P0001'; end if;
  update public.feedback x set ticket_id = p_ticket, state = 'ticket' where x.id = p_feedback;
end $$;
-- Le message d'un ticket a été lu : son état, lui, suit le ticket.
create function public.admin_feedback_read(p_id text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin(); perform prive.need_message(p_id);
  update public.feedback x set unread = false where x.id = p_id;
end $$;
-- Les textes, l'adresse e-mail et la note s'effacent tout de suite. Sans clé ni compte, personne ne pourrait voir l'avertissement : rien ne reste.
create or replace function public.admin_feedback_delete(p_id text) returns void language plpgsql security definer set search_path = '' as $$
declare f public.feedback;
begin
  perform prive.need_admin(); f := prive.need_message(p_id);
  if f.key_hash is null and f.user_id is null then delete from public.feedback x where x.id = p_id;
  else
    delete from public.support_replies r where r.feedback_id = p_id;
    update public.feedback x set message = '', email = '', note = '', device = '', importance = '', version = '', sender = '', ticket_id = null, state = 'done', unread = false, removed_at = now(), last_at = now() where x.id = p_id;
  end if;
  perform prive.note('Message du Support technique supprimé');
end $$;

create function prive.reply(f public.feedback, p_text text) returns text language plpgsql security definer set search_path = '' as $$
declare n text := gen_random_uuid()::text;
begin
  if f.key_hash is null and f.user_id is null then raise exception 'sans_reponse' using errcode = 'P0001'; end if;
  insert into public.support_replies (id, feedback_id, author, text) values (n, f.id, 'equipe', btrim(p_text));
  update public.feedback x set last_at = now(), unread = false, state = case when x.ticket_id is null then 'done' else x.state end where x.id = f.id;
  return n;
end $$;
-- Répondre marque le message comme traité, sauf s'il est suivi par un ticket.
create function public.admin_reply(p_id text, p_text text) returns text language plpgsql security definer set search_path = '' as $$
declare n text;
begin
  perform prive.need_admin(); n := prive.reply(prive.need_message(p_id), p_text);
  perform prive.note('Réponse envoyée à un message du Support technique');
  return n;
end $$;
-- La même réponse à toutes les personnes d'un ticket. Rend le nombre de réponses envoyées : celles qui n'ont ni clé ni compte sont laissées de côté.
create function public.admin_ticket_reply(p_id integer, p_text text) returns integer language plpgsql security definer set search_path = '' as $$
declare f public.feedback; n integer := 0;
begin
  perform prive.need_admin(); perform prive.need_ticket(p_id);
  for f in select * from public.feedback x where x.ticket_id = p_id and x.removed_at is null and (x.key_hash is not null or x.user_id is not null) order by x.received_at for update loop
    perform prive.reply(f, p_text); n := n + 1;
  end loop;
  if n > 0 then perform prive.note('Ticket n° ' || p_id || ' : réponse envoyée à ' || n || case when n = 1 then ' personne' else ' personnes' end); end if;
  return n;
end $$;
-- Seulement ses propres réponses. La personne voit le nouveau texte, sans nouvelle notification.
create function public.admin_reply_edit(p_reply text, p_text text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  update public.support_replies r set text = btrim(p_text) where r.id = p_reply and r.author = 'equipe';
  if not found then raise exception 'absent' using errcode = 'P0001'; end if;
end $$;
create function public.admin_reply_delete(p_reply text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.need_admin();
  delete from public.support_replies r where r.id = p_reply and r.author = 'equipe';
  if not found then raise exception 'absent' using errcode = 'P0001'; end if;
  perform prive.note('Réponse du Support technique supprimée');
end $$;

revoke all on function prive.replies(text), prive.owns(public.feedback, text[], uuid), prive.need_message(text), prive.reply(public.feedback, text) from public;
revoke all on function public.admin_feedback_read(text), public.admin_reply(text, text), public.admin_ticket_reply(integer, text), public.admin_reply_edit(text, text), public.admin_reply_delete(text) from public, anon, authenticated;
grant execute on function public.admin_feedback_read(text), public.admin_reply(text, text), public.admin_ticket_reply(integer, text), public.admin_reply_edit(text, text), public.admin_reply_delete(text) to authenticated;

-- ---------------------------------------------------------------- douze mois

create function prive.support_clean() returns void language sql security definer set search_path = '' as $$ delete from public.feedback f where f.last_at < now() - interval '12 months' $$;
revoke all on function prive.support_clean() from public;
select cron.schedule('support-douze-mois', '37 14 * * *', 'select prive.support_clean()');

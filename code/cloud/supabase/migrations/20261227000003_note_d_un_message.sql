-- La note d'un message reste modifiable quand un ticket le suit : seul un changement d'état passe par le ticket.
create or replace function public.admin_feedback_set(p_id text, p_state text default null, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare f public.feedback;
begin
  perform prive.need_admin();
  select * into f from public.feedback x where x.id = p_id for update;
  if not found then raise exception 'absent' using errcode = 'P0001'; end if;
  if p_state <> f.state and (p_state = 'ticket' or f.ticket_id is not null) then raise exception 'ticket' using errcode = 'P0001'; end if;
  update public.feedback x set state = coalesce(p_state, x.state), note = coalesce(p_note, x.note) where x.id = p_id;
end $$;

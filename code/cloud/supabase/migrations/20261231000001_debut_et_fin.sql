-- 0.4.9.2 : début et fin facultatifs d'une tâche, avec ou sans heure (src/coeur/horaire.ts). L'échéance reste le jour de la fin.
-- Les versions d'avant continuent de fonctionner : elles ignorent ces colonnes, et n'envoient jamais une ligne entière.
-- Ordre d'installation : cette migration, puis seulement l'application. « sync-config.yaml » ne change pas : il prend toutes les colonnes de « tasks ».
alter table public.tasks add column start_at text, add column end_at text;

-- Les lignes ont deux colonnes de plus : leur taille est recomptée, sinon le total de chaque compte glisserait à la première modification.
update public.accounts a set text_bytes = coalesce((
  select sum(octet_length(x)) from (
    select l::text from public.list_groups l where l.user_id = a.user_id union all select l::text from public.lists l where l.user_id = a.user_id
    union all select l::text from public.tasks l where l.user_id = a.user_id union all select l::text from public.steps l where l.user_id = a.user_id
    union all select l::text from public.notes l where l.user_id = a.user_id union all select l::text from public.pins l where l.user_id = a.user_id
    union all select l::text from public.files l where l.user_id = a.user_id union all select l::text from public.categories l where l.user_id = a.user_id) t (x)), 0);

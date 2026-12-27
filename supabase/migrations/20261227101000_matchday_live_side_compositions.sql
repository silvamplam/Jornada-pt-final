-- The live right-hand column is a publication in its own right. It must not
-- change the source story, the placement token or a historical snapshot.
create table public.matchday_live_side_compositions (
  matchday_id uuid primary key references public.matchday_editorial_desk_control(matchday_id) on delete cascade,
  article_id uuid not null references public.editorial_articles(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  details jsonb not null,
  related_one uuid references public.editorial_articles(id) on delete set null,
  related_two uuid references public.editorial_articles(id) on delete set null,
  constraint live_side_details check (
    jsonb_typeof(details) = 'object'
    and (jsonb_typeof(details -> 'extras') = 'array') is true
    and jsonb_array_length(details -> 'extras') <= 2
    and octet_length(details::text) <= 16384
  ),
  constraint live_side_distinct check (
    article_id <> related_one and article_id <> related_two and related_one <> related_two
  )
);
alter table public.matchday_live_side_compositions enable row level security;
revoke all on table public.matchday_live_side_compositions from public, anon, authenticated;
grant select, insert, update, delete on table public.matchday_live_side_compositions to service_role;
comment on table public.matchday_live_side_compositions is
  'Composição da direita da abertura viva, vinculada à jornada e ao artigo. Edição apenas pelo servidor da Mesa.';

-- Validate privileges and relationships in this transaction without touching a story.
do $$
begin
  if has_table_privilege('anon', 'public.matchday_live_side_compositions', 'SELECT')
    or has_table_privilege('authenticated', 'public.matchday_live_side_compositions', 'UPDATE')
    or not has_table_privilege('service_role', 'public.matchday_live_side_compositions', 'INSERT')
    or (select count(*) from pg_constraint where conrelid = 'public.matchday_live_side_compositions'::regclass
        and contype = 'f') <> 4 then
    raise exception 'Unexpected permissions or foreign keys on matchday_live_side_compositions';
  end if;
  perform c.matchday_id, s.revision, a.slug, a.status
    from public.matchday_editorial_desk_control c
    left join public.matchday_live_side_compositions s using (matchday_id)
    left join public.editorial_articles a on a.id = s.related_one
    where false;
end $$;
notify pgrst, 'reload schema';

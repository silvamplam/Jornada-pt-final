create table public.match_chronicles (
  match_id uuid primary key references public.matches(id) on delete cascade,
  article_id uuid not null unique references public.editorial_articles(id) on delete cascade
);

alter table public.match_chronicles enable row level security;
revoke all on table public.match_chronicles from public, anon, authenticated;
grant select, insert, update, delete on table public.match_chronicles to service_role;
comment on table public.match_chronicles is 'Editorial choice of the match report linked from each public match card, independent of article placement and publication round.';

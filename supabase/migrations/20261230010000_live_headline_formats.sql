-- Only the format is saved, never a club or a colour. Absence means Papel.
-- An editorial swap cannot transfer a preference to another article.
create table public.matchday_live_headline_formats (
  matchday_id uuid not null references public.matchday_editorial_desk_control(matchday_id) on delete cascade,
  article_id uuid not null references public.editorial_articles(id) on delete cascade,
  format text not null check (format in ('paper', 'fusion')),
  revision uuid not null default gen_random_uuid(),
  primary key (matchday_id, article_id)
);
create index matchday_live_headline_formats_article_idx
  on public.matchday_live_headline_formats(article_id);
alter table public.matchday_live_headline_formats enable row level security;
revoke all on public.matchday_live_headline_formats from public, anon, authenticated, service_role;
grant select, insert, update on public.matchday_live_headline_formats to service_role;
notify pgrst, 'reload schema';

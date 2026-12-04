-- Postcard Atlas — a meetup can link several postcards about it (#95).
--
-- A meetup used to link one card, in meetups.postcard_id. Sometimes several cards
-- were sent about the same meetup, so the links now live in their own table, one
-- row per card, like meetup_members. The cards already linked are copied over.
--
-- meetups.postcard_id stays (it holds data) and the app keeps it set to the first
-- linked card, so a page still running the old version shows that one.
--
-- Only an arrived, public card from your own group can be linked (postcard_feed,
-- postcard_is_public), so a meetup never gives a surprise away. The app also only
-- offers delivered cards.
--
-- ADDITIVE: one new table and its policies. Run on the live database before the
-- new app version. Safe to run more than once.

create table if not exists public.meetup_postcards (
  meetup_id uuid not null references public.meetups (id) on delete cascade,
  postcard_id uuid not null references public.postcards (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (meetup_id, postcard_id)
);

create index if not exists meetup_postcards_postcard_id_idx on public.meetup_postcards (postcard_id);

-- The cards already linked, one each
insert into public.meetup_postcards (meetup_id, postcard_id, created_at)
select m.id, m.postcard_id, m.created_at
from public.meetups m
where m.postcard_id is not null
on conflict do nothing;

alter table public.meetup_postcards enable row level security;

drop policy if exists "meetup postcards: group reads" on public.meetup_postcards;
create policy "meetup postcards: group reads" on public.meetup_postcards for select to authenticated
  using (public.meetup_in_my_group(meetup_id));

drop policy if exists "meetup postcards: group adds" on public.meetup_postcards;
create policy "meetup postcards: group adds" on public.meetup_postcards for insert to authenticated
  with check (public.meetup_in_my_group(meetup_id)
              and exists (select 1 from public.postcard_feed f where f.id = postcard_id)
              and public.postcard_is_public(postcard_id));

drop policy if exists "meetup postcards: group removes" on public.meetup_postcards;
create policy "meetup postcards: group removes" on public.meetup_postcards for delete to authenticated
  using (public.meetup_in_my_group(meetup_id));

grant select, insert, delete on public.meetup_postcards to authenticated;

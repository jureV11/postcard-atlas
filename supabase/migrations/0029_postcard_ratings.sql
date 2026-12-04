-- Postcard Atlas — rating postcards (the card mountain).
--
-- Everyone rates the group's postcards from 1 to 5 on three things about the card
-- itself: looks, originality and the stamp. A hand-delivered card never went
-- through the post, so it has no stamp: its stamp is left empty here and counts
-- as 0 in its score (to encourage posting). A card's place on the mountain is the
-- average of its ratings.
--
-- THE RULES (enforced here, not just in the page):
--   - Only a card that has arrived and is public can be rated, so a card in the
--     post (or a trip still being revealed) can't show up anywhere.
--   - You can't rate your own card.
--   - Nobody can read anyone else's rating, ever. A card's averages only come
--     out (postcard_rating_board) once everyone who can rate it has, so nobody
--     can tell who gave what, and nobody copies the group's score.
--
-- TWINS: someone may have sent the same card to several people (before ratings
-- existed). Its sender can mark a copy as the same card as another of theirs
-- (postcards.same_as). Only the original is rated and goes on the mountain; the
-- copy shows the original's score. Both must have arrived and be public, so a
-- link never gives a hidden card away.
--
-- ADDITIVE: one new table, one new column (empty for every existing card) and
-- four new functions. No data is changed.
-- Run on the live database after 0028. Safe to run more than once.

create table if not exists public.postcard_ratings (
  postcard_id uuid not null references public.postcards (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  looks smallint not null check (looks between 1 and 5),
  originality smallint not null check (originality between 1 and 5),
  stamp smallint check (stamp between 1 and 5), -- empty only for hand-delivered cards
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (postcard_id, member_id)
);

-- A copy of another card from the same sender (empty for nearly every card)
alter table public.postcards add column if not exists same_as uuid references public.postcards (id) on delete set null;

-- Can I give this rating? Arrived and public, in my group, not my own card, and a
-- stamp score exactly when the card went through the post.
create or replace function public.postcard_rating_allowed(p_id uuid, p_stamp smallint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((
    select p.status = 'received'
       and p.group_id = public.my_group_id()
       and p.sender_id is distinct from public.my_member_id()
       and p.same_as is null
       and (p_stamp is null) = coalesce(p.hand_delivered, false)
       and public.postcard_is_public(p.id)
    from postcards p
    where p.id = p_id
  ), false)
$$;

revoke execute on function public.postcard_rating_allowed(uuid, smallint) from public, anon;
grant execute on function public.postcard_rating_allowed(uuid, smallint) to authenticated;

alter table public.postcard_ratings enable row level security;

-- Your own ratings only: nobody else's, not even on your own card
drop policy if exists "postcard ratings: read your own" on public.postcard_ratings;
create policy "postcard ratings: read your own" on public.postcard_ratings for select to authenticated
  using (member_id = public.my_member_id());

drop policy if exists "postcard ratings: rate others' cards" on public.postcard_ratings;
create policy "postcard ratings: rate others' cards" on public.postcard_ratings for insert to authenticated
  with check (member_id = public.my_member_id() and public.postcard_rating_allowed(postcard_id, stamp));

drop policy if exists "postcard ratings: change your own" on public.postcard_ratings;
create policy "postcard ratings: change your own" on public.postcard_ratings for update to authenticated
  using (member_id = public.my_member_id())
  with check (member_id = public.my_member_id() and public.postcard_rating_allowed(postcard_id, stamp));

drop policy if exists "postcard ratings: take back your own" on public.postcard_ratings;
create policy "postcard ratings: take back your own" on public.postcard_ratings for delete to authenticated
  using (member_id = public.my_member_id());

grant select, insert, update, delete on public.postcard_ratings to authenticated;

-- Every rateable card in my group: how many of the people who can rate it have
-- (everyone still in the group except its sender), and its averages, but only
-- once that's all of them. Never who rated what.
create or replace function public.postcard_rating_board()
returns table (postcard_id uuid, rated integer, needed integer, looks numeric, originality numeric, stamp numeric)
language sql stable security definer set search_path = public
as $$
  with cards as (
    select p.id, p.sender_id
    from postcards p
    where p.group_id = public.my_group_id()
      and p.status = 'received'
      and p.same_as is null
      and public.postcard_is_public(p.id)
  ),
  tally as (
    select c.id,
      (select count(*) from members m
        where m.group_id = public.my_group_id() and m.left_at is null
          and m.id is distinct from c.sender_id)::integer as needed,
      (select count(*) from postcard_ratings r
        join members m on m.id = r.member_id and m.left_at is null
        where r.postcard_id = c.id)::integer as rated
    from cards c
  ),
  done as (
    select t.*, t.needed > 0 and t.rated >= t.needed as complete from tally t
  )
  select d.id, d.rated, d.needed,
    case when d.complete then (select avg(r.looks) from postcard_ratings r where r.postcard_id = d.id) end,
    case when d.complete then (select avg(r.originality) from postcard_ratings r where r.postcard_id = d.id) end,
    case when d.complete then (select avg(r.stamp) from postcard_ratings r where r.postcard_id = d.id) end
  from done d
$$;

revoke execute on function public.postcard_rating_board() from public, anon;
grant execute on function public.postcard_rating_board() to authenticated;

-- ─── Twins ───────────────────────────────────────────────────────────────────

-- Mark one of my cards as a copy of another of mine (or clear it with null).
-- Both arrived and public; the original can't be a copy itself, and a card that
-- has copies can't become one, so there are never chains.
create or replace function public.set_postcard_twin(p_id uuid, p_same_as uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := public.my_member_id();
begin
  if not exists (
    select 1 from postcards
    where id = p_id and sender_id = me and status = 'received' and public.postcard_is_public(id)
  ) then
    raise exception 'You can only link your own cards once they''ve arrived and been revealed' using errcode = '42501';
  end if;
  if p_same_as is not null then
    if p_same_as = p_id or not exists (
      select 1 from postcards
      where id = p_same_as and sender_id = me and status = 'received' and same_as is null
        and public.postcard_is_public(id)
    ) then
      raise exception 'That card can''t be the original' using errcode = '42501';
    end if;
    if exists (select 1 from postcards where same_as = p_id) then
      raise exception 'Other cards are already copies of this one' using errcode = '42501';
    end if;
  end if;
  update postcards set same_as = p_same_as where id = p_id;
end;
$$;

-- Which cards in my group are copies, and of which card (only public ones)
create or replace function public.postcard_twin_links()
returns table (postcard_id uuid, same_as uuid)
language sql stable security definer set search_path = public
as $$
  select p.id, p.same_as
  from postcards p
  where p.group_id = public.my_group_id()
    and p.same_as is not null
    and public.postcard_is_public(p.id)
    and public.postcard_is_public(p.same_as)
$$;

revoke execute on function public.set_postcard_twin(uuid, uuid) from public, anon;
revoke execute on function public.postcard_twin_links() from public, anon;
grant execute on function public.set_postcard_twin(uuid, uuid) to authenticated;
grant execute on function public.postcard_twin_links() to authenticated;

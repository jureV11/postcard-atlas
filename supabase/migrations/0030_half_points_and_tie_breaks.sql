-- Postcard Atlas — half points and tie-break votes for the card mountain.
--
-- 1. Ratings go from 1 to 5 in half points (1, 1.5, 2 … 5), picked with a slider.
--    The three score columns of postcard_ratings change from whole numbers to
--    numbers with one decimal; every existing rating keeps its value.
-- 2. When two cards on the mountain have the same score, everyone in the group
--    votes "which is better?" and the winner goes above. A vote is a row in
--    postcard_duel_votes for the pair (the smaller card id first). Like ratings,
--    nobody can read anyone else's vote, and a pair's tally only comes out
--    (postcard_duel_board) once everyone still in the group has voted.
-- 3. Locking: you can change or take back your rating until the card's score is
--    out (everyone has rated it), and change your tie-break vote until everyone
--    has voted. After that they're fixed, so a moving score can't give away who
--    changed what.
-- 4. Inbox: a card's sender hears when everyone has rated it (kind 'rating'), and
--    everyone hears when a newly finished card lands on the same score as another
--    one (kind 'tiebreak'), so they know to vote.
--
-- ADDITIVE: no data is removed. The score columns get a wider type (the two
-- policies that use them are re-created around that change), plus one new table
-- and six new functions, a trigger, and two more inbox message kinds. Run on the
-- live database after 0029. Safe to run more than once.

-- ─── Half points ─────────────────────────────────────────────────────────────

-- Postgres won't change a column's type while a policy uses it (the two others
-- are re-created further down with the lock)
drop policy if exists "postcard ratings: rate others' cards" on public.postcard_ratings;
drop policy if exists "postcard ratings: change your own" on public.postcard_ratings;
drop policy if exists "postcard ratings: take back your own" on public.postcard_ratings;

alter table public.postcard_ratings
  alter column looks type numeric(2,1),
  alter column originality type numeric(2,1),
  alter column stamp type numeric(2,1);

-- The 1–5 checks from 0029 still hold; add "whole or half points only"
alter table public.postcard_ratings drop constraint if exists postcard_ratings_half_points;
alter table public.postcard_ratings add constraint postcard_ratings_half_points check (
  looks * 2 = round(looks * 2)
  and originality * 2 = round(originality * 2)
  and (stamp is null or stamp * 2 = round(stamp * 2))
);

-- Same rule as 0029's postcard_rating_allowed(uuid, smallint), for the new type
create or replace function public.postcard_rating_allowed(p_id uuid, p_stamp numeric)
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

revoke execute on function public.postcard_rating_allowed(uuid, numeric) from public, anon;
grant execute on function public.postcard_rating_allowed(uuid, numeric) to authenticated;

-- Is this card's score out? Everyone still in the group except its sender has rated it.
create or replace function public.postcard_rating_locked(p_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((
    select needed > 0 and rated >= needed
    from (
      select
        (select count(*) from members m
          where m.group_id = p.group_id and m.left_at is null and m.id is distinct from p.sender_id) as needed,
        (select count(*) from postcard_ratings r
          join members m on m.id = r.member_id and m.left_at is null
          where r.postcard_id = p.id) as rated
      from postcards p
      where p.id = p_id
    ) t
  ), false)
$$;

revoke execute on function public.postcard_rating_locked(uuid) from public, anon;
grant execute on function public.postcard_rating_locked(uuid) to authenticated;

create policy "postcard ratings: rate others' cards" on public.postcard_ratings for insert to authenticated
  with check (member_id = public.my_member_id() and public.postcard_rating_allowed(postcard_id, stamp));

create policy "postcard ratings: change your own" on public.postcard_ratings for update to authenticated
  using (member_id = public.my_member_id() and not public.postcard_rating_locked(postcard_id))
  with check (member_id = public.my_member_id() and public.postcard_rating_allowed(postcard_id, stamp));

create policy "postcard ratings: take back your own" on public.postcard_ratings for delete to authenticated
  using (member_id = public.my_member_id() and not public.postcard_rating_locked(postcard_id));

-- ─── Tie-break votes ─────────────────────────────────────────────────────────

create table if not exists public.postcard_duel_votes (
  card_a uuid not null references public.postcards (id) on delete cascade,
  card_b uuid not null references public.postcards (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  winner uuid not null,
  created_at timestamptz not null default now(),
  primary key (card_a, card_b, member_id),
  check (card_a < card_b and (winner = card_a or winner = card_b))
);

-- Both cards arrived, public, in my group and not copies (twins). Anyone in the
-- group can vote, senders included.
create or replace function public.postcard_duel_allowed(p_a uuid, p_b uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p_a < p_b and (
    select count(*) from postcards p
    where p.id in (p_a, p_b)
      and p.group_id = public.my_group_id()
      and p.status = 'received'
      and p.same_as is null
      and public.postcard_is_public(p.id)
  ) = 2
$$;

revoke execute on function public.postcard_duel_allowed(uuid, uuid) from public, anon;
grant execute on function public.postcard_duel_allowed(uuid, uuid) to authenticated;

alter table public.postcard_duel_votes enable row level security;

drop policy if exists "duel votes: read your own" on public.postcard_duel_votes;
create policy "duel votes: read your own" on public.postcard_duel_votes for select to authenticated
  using (member_id = public.my_member_id());

drop policy if exists "duel votes: vote" on public.postcard_duel_votes;
create policy "duel votes: vote" on public.postcard_duel_votes for insert to authenticated
  with check (member_id = public.my_member_id() and public.postcard_duel_allowed(card_a, card_b));

-- Has everyone still in the group voted on this pair?
create or replace function public.postcard_duel_locked(p_a uuid, p_b uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select (select count(*) from postcard_duel_votes v
           join members m on m.id = v.member_id and m.left_at is null
           where v.card_a = p_a and v.card_b = p_b)
      >= (select count(*) from members where group_id = public.my_group_id() and left_at is null)
$$;

revoke execute on function public.postcard_duel_locked(uuid, uuid) from public, anon;
grant execute on function public.postcard_duel_locked(uuid, uuid) to authenticated;

drop policy if exists "duel votes: change your vote" on public.postcard_duel_votes;
create policy "duel votes: change your vote" on public.postcard_duel_votes for update to authenticated
  using (member_id = public.my_member_id() and not public.postcard_duel_locked(card_a, card_b))
  with check (member_id = public.my_member_id() and public.postcard_duel_allowed(card_a, card_b));

grant select, insert, update on public.postcard_duel_votes to authenticated;

-- Every pair someone in my group has voted on: how many have voted, out of
-- everyone still in the group, and the tally, but only once that's all of them.
create or replace function public.postcard_duel_board()
returns table (card_a uuid, card_b uuid, voted integer, needed integer, a_votes integer, b_votes integer)
language sql stable security definer set search_path = public
as $$
  with everyone as (
    select count(*)::integer as n from members where group_id = public.my_group_id() and left_at is null
  ),
  pairs as (
    select v.card_a, v.card_b,
      count(*)::integer as voted,
      count(*) filter (where v.winner = v.card_a)::integer as a_votes,
      count(*) filter (where v.winner = v.card_b)::integer as b_votes
    from postcard_duel_votes v
    join members m on m.id = v.member_id and m.left_at is null
    join postcards pa on pa.id = v.card_a and pa.group_id = public.my_group_id()
    group by v.card_a, v.card_b
  )
  select p.card_a, p.card_b, p.voted, e.n,
    case when p.voted >= e.n then p.a_votes end,
    case when p.voted >= e.n then p.b_votes end
  from pairs p, everyone e
$$;

revoke execute on function public.postcard_duel_board() from public, anon;
grant execute on function public.postcard_duel_board() to authenticated;

-- ─── Inbox: rating finished, tie-break started ───────────────────────────────

-- Add 'rating' and 'tiebreak' to the inbox's kinds (as 0024 did: replace every
-- check on inbox_messages that limits the kind; every existing message still fits)
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.inbox_messages'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.inbox_messages drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.inbox_messages add constraint inbox_messages_kind_check
  check (kind in ('arrived', 'achievement', 'meetup', 'comment', 'rating', 'tiebreak'));

-- When the rating that completes a card comes in: tell its sender the score, and
-- tell everyone about any other finished card on the same score (one decimal,
-- as the mountain shows it). A hand-delivered card's stamp counts as 0.
create or replace function public.inbox_rating_done()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  c record;
  v_needed integer;
  v_rated integer;
  v_score numeric;
  o record;
begin
  select p.id, p.group_id, p.sender_id, p.from_city, coalesce(p.hand_delivered, false) as hand_delivered
    into c from postcards p where p.id = new.postcard_id;
  if not found then return new; end if;

  select count(*) into v_needed from members m
    where m.group_id = c.group_id and m.left_at is null and m.id is distinct from c.sender_id;
  select count(*) into v_rated from postcard_ratings r
    join members m on m.id = r.member_id and m.left_at is null
    where r.postcard_id = c.id;
  -- Only the rating that finishes it
  if v_needed = 0 or v_rated <> v_needed then return new; end if;

  select round((avg(r.looks) + avg(r.originality) + case when c.hand_delivered then 0 else coalesce(avg(r.stamp), 0) end) / 3, 1)
    into v_score from postcard_ratings r where r.postcard_id = c.id;

  insert into inbox_messages (member_id, kind, title, body, link)
  select m.id, 'rating',
         'Your card from ' || coalesce(c.from_city, 'a trip') || ' has been rated',
         'Everyone has rated it: ' || v_score || ' out of 5. See where it landed on the card mountain.',
         '/postcards/' || c.id || '#rating'
  from members m
  where m.id = c.sender_id and m.left_at is null;

  -- Other finished cards in the group on the same score
  for o in
    select p.id, p.from_city
    from postcards p
    where p.group_id = c.group_id and p.id <> c.id
      and p.status = 'received' and p.same_as is null
      and public.postcard_is_public(p.id)
      and public.postcard_rating_locked(p.id)
      and (
        select round((avg(r.looks) + avg(r.originality)
                      + case when coalesce(p.hand_delivered, false) then 0 else coalesce(avg(r.stamp), 0) end) / 3, 1)
        from postcard_ratings r where r.postcard_id = p.id
      ) = v_score
  loop
    insert into inbox_messages (member_id, kind, title, body, link)
    select m.id, 'tiebreak',
           'Tie-break on the card mountain',
           'The cards from ' || coalesce(c.from_city, 'a trip') || ' and ' || coalesce(o.from_city, 'a trip') ||
             ' are both on ' || v_score || '. Which is better? Everyone gets a vote.',
           '/leaderboard/mountain'
    from members m
    where m.group_id = c.group_id and m.left_at is null;
  end loop;

  return new;
end;
$$;

drop trigger if exists inbox_rating_done on public.postcard_ratings;
create trigger inbox_rating_done after insert on public.postcard_ratings
  for each row execute function public.inbox_rating_done();

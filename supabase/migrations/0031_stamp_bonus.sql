-- Postcard Atlas — the stamp becomes a bonus on the card mountain.
--
-- A card's score used to be the average of looks, originality and stamp, with a
-- hand-delivered card's stamp counting as 0. Now it's the average of looks and
-- originality, plus a stamp bonus on top: a stamp rated 1 on average adds +0, one
-- rated 5 adds +0.5, in a straight line between ((stamp - 1) / 8). The stamp can
-- only add, never pull a card down. A hand-delivered card has no stamp, so no
-- bonus. The best score is 5.5.
--
-- The ratings themselves don't change: everyone still rates the stamp from 1 to
-- 5, and every existing rating keeps its value. The score is worked out in the
-- app (lib/ratings.ts) from postcard_rating_board's averages, so the only thing
-- here is the inbox trigger from 0030, which works out the same score to tell a
-- sender theirs and to spot ties. This is its 0030 definition with the new score.
--
-- ADDITIVE: replaces one function, nothing else. Run on the live database after
-- 0030. Safe to run more than once.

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

  select round((avg(r.looks) + avg(r.originality)) / 2
               + case when c.hand_delivered then 0 else coalesce((avg(r.stamp) - 1) / 8, 0) end, 1)
    into v_score from postcard_ratings r where r.postcard_id = c.id;

  insert into inbox_messages (member_id, kind, title, body, link)
  select m.id, 'rating',
         'Your card from ' || coalesce(c.from_city, 'a trip') || ' has been rated',
         'Everyone has rated it: ' || v_score || ' out of 5.5. See where it landed on the card mountain.',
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
        select round((avg(r.looks) + avg(r.originality)) / 2
                     + case when coalesce(p.hand_delivered, false) then 0 else coalesce((avg(r.stamp) - 1) / 8, 0) end, 1)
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

-- Postcard Atlas — cards wait for each other by city, not by trip.
--
-- Until now an arrived card stayed hidden from the group while any other card its
-- sender posted within 10 days was still in the post, wherever that one came from.
-- Now only cards from the same city hold each other back: same sender, same city,
-- posted within 10 days of each other.
--
-- "Same city" is the same country and either the same name or a spot within about
-- 5 km, so "Köln" and "Cologne" still count as one. When in doubt, it stays hidden.
--
-- Cards held back only by a card from another city go public as soon as this runs.
-- postcard_feed, photos, comments and ratings all ask this function, so they follow.
-- Safe to run more than once. Changes no data.

create or replace function public.postcard_is_public(p_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p.status in ('received', 'lost') and not exists (
    select 1 from postcards o
    where o.sender_id = p.sender_id
      and o.id <> p.id
      and o.status = 'in_transit'
      and abs(o.sent_on - p.sent_on) <= 10
      and o.from_country_code = p.from_country_code
      and (
        lower(trim(o.from_city)) = lower(trim(p.from_city))
        or (abs(o.from_lat - p.from_lat) <= 0.05 and abs(o.from_lng - p.from_lng) <= 0.05)
      )
  )
  from postcards p
  where p.id = p_id
$$;

revoke execute on function public.postcard_is_public(uuid) from public, anon;
grant execute on function public.postcard_is_public(uuid) to authenticated;

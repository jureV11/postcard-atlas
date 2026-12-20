-- Postcard Atlas — cards from one country, posted from another.
--
-- Sometimes a card can't be posted on the trip, so it goes in the post back home.
-- It's still from the place it was bought and written. The sender ticks "Sent from a
-- different country": its km and days count as usual, but it's left out of the fastest
-- and slowest cards, because the km and the days aren't the same journey.
--
-- ADDITIVE: one new column, one new function, and the feed view from 0019 with that
-- column added at the end (same rules for who sees what). No data is changed.
-- Run on the live database after 0034. Safe to run more than once.

alter table public.postcards
  add column if not exists posted_elsewhere boolean not null default false;

create or replace view public.postcard_feed as
select
  p.id, p.group_id, p.sender_id, p.recipient_id,
  p.from_city, p.from_country, p.from_country_code, p.from_lat, p.from_lng,
  p.sent_on, p.received_on, p.status, p.created_at,
  true as revealed,
  p.front_path, p.back_path, p.message, p.note,
  p.front_path is not null as has_front,
  p.back_path  is not null as has_back,
  p.message    is not null as has_message,
  v.is_public,
  p.recipient_address_id,
  a.address_line as to_address_line,
  a.city         as to_city,
  a.country      as to_country,
  a.country_code as to_country_code,
  a.lat          as to_lat,
  a.lng          as to_lng,
  p.lost_on,
  p.hand_delivered,
  p.posted_elsewhere
from public.postcards p
left join public.member_addresses a on a.id = p.recipient_address_id
cross join lateral (select public.postcard_is_public(p.id) as is_public) v
where p.group_id = public.my_group_id()
  and (
    p.sender_id = public.my_member_id()
    or (p.recipient_id = public.my_member_id() and p.status = 'received')
    or v.is_public
  );

-- Sender only: mark a card as posted from a different country (or take that back).
create or replace function public.set_posted_elsewhere(p_id uuid, p_value boolean)
returns void
language plpgsql volatile security definer set search_path = public
as $$
begin
  update postcards set posted_elsewhere = coalesce(p_value, false)
  where id = p_id and sender_id = my_member_id();
  if not found then
    raise exception 'Only the sender can change this';
  end if;
end;
$$;

revoke execute on function public.set_posted_elsewhere(uuid, boolean) from public, anon;
grant execute on function public.set_posted_elsewhere(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';

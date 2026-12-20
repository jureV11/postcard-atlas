-- Postcard Atlas — an inbox message for everyone when the group earns an achievement.
--
-- Group achievements are worked out by the app from arrived, public cards, like the
-- personal ones (0020). Now the database remembers which ones a group has, so a new
-- one can be announced once. The very first time, what the group already had is just
-- remembered (no flood of old news).
--
-- ADDITIVE: one new table and one new function. Messages use the existing
-- 'achievement' kind. Run on the live database after 0033. Safe to run more than once.

create table if not exists public.group_achievements (
  group_id uuid not null references public.groups (id) on delete cascade,
  achievement_id text not null,
  earned_at timestamptz not null default now(),
  primary key (group_id, achievement_id)
);

-- No policies or grants: only the function below touches it.
alter table public.group_achievements enable row level security;

-- Returns the ids that are new, so only the request that recorded them sends the
-- phone notifications, even when several people open the site at once.
create or replace function public.record_group_achievements(p_ids text[], p_names text[])
returns setof text
language plpgsql volatile security definer set search_path = public
as $$
declare
  my_group uuid := my_group_id();
  first_time boolean;
  v_new text[];
begin
  if my_group is null or p_ids is null then
    return;
  end if;
  first_time := not exists (select 1 from group_achievements where group_id = my_group);

  -- "_checked" marks that the first look happened, even with nothing earned yet
  with added as (
    insert into group_achievements (group_id, achievement_id)
    select my_group, n.id from unnest(p_ids || array['_checked']) as n(id)
    on conflict do nothing
    returning achievement_id
  )
  select array_agg(achievement_id) into v_new from added where achievement_id <> '_checked';

  if first_time or v_new is null then
    return;
  end if;

  insert into inbox_messages (member_id, kind, title, body, link)
  select m.id, 'achievement', 'Group achievement: ' || n.name,
         'We earned "' || n.name || '" together. Nice one, everyone!',
         -- Opens the Group page with this one highlighted
         '/group?achievement=' || n.id || '#unlocked'
  from unnest(p_ids, p_names) as n(id, name)
  cross join members m
  where n.id = any (v_new) and m.group_id = my_group and m.left_at is null;

  return query select unnest(v_new);
end;
$$;

revoke execute on function public.record_group_achievements(text[], text[]) from public, anon;
grant execute on function public.record_group_achievements(text[], text[]) to authenticated;

notify pgrst, 'reload schema';

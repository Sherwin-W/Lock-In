-- A bank of ready-made tasks, grouped by category, each tagged with the
-- hexagon pillar it grows. Hosts pick from it when creating a league or
-- adding a habit; any habit whose label matches a bank task (ignoring case)
-- gets that task's pillar, so the hexagon no longer has to guess.
--
-- Heart now also counts check-ins on Heart habits (texting a friend, group
-- activities), on top of high-fives and shared days.

create table public.task_bank (
  label text primary key check (char_length(label) between 1 and 40),
  category text not null check (category in ('body', 'mind', 'rest', 'craft', 'heart', 'together')),
  pillar text not null check (pillar in ('body', 'mind', 'rest', 'craft', 'heart')),
  position smallint not null
);
create unique index task_bank_label_ci on public.task_bank (lower(label));
alter table public.task_bank enable row level security;
revoke all on public.task_bank from public, anon, authenticated;

insert into public.task_bank (label, category, pillar, position) values
  ('Go to the gym', 'body', 'body', 1),
  ('Walk 10k steps', 'body', 'body', 2),
  ('Go for a run', 'body', 'body', 3),
  ('Walk outside 20 min', 'body', 'body', 4),
  ('Stretch 10 min', 'body', 'body', 5),
  ('Do 50 push-ups', 'body', 'body', 6),
  ('Drink 8 glasses of water', 'body', 'body', 7),
  ('Eat your vegetables', 'body', 'body', 8),
  ('Cook a healthy meal', 'body', 'body', 9),
  ('Home workout', 'body', 'body', 10),
  ('Go for a bike ride', 'body', 'body', 11),
  ('Go swimming', 'body', 'body', 12),
  ('Play a sport', 'body', 'body', 13),
  ('Do yoga', 'body', 'body', 14),
  ('Hit your protein goal', 'body', 'body', 15),
  ('Eat a piece of fruit', 'body', 'body', 16),
  ('No sugary drinks', 'body', 'body', 17),
  ('Go on a hike', 'body', 'body', 18),
  ('Plank 2 minutes', 'body', 'body', 19),
  ('Take the stairs', 'body', 'body', 20),
  ('Read 10 pages', 'mind', 'mind', 1),
  ('Study 30 min', 'mind', 'mind', 2),
  ('Journal', 'mind', 'mind', 3),
  ('Practice a language', 'mind', 'mind', 4),
  ('Meditate 10 min', 'mind', 'mind', 5),
  ('Write 3 gratitudes', 'mind', 'mind', 6),
  ('Listen to a podcast', 'mind', 'mind', 7),
  ('Learn something new', 'mind', 'mind', 8),
  ('Plan tomorrow', 'mind', 'mind', 9),
  ('Review flashcards', 'mind', 'mind', 10),
  ('Do a puzzle', 'mind', 'mind', 11),
  ('Chess puzzle', 'mind', 'mind', 12),
  ('Solve a coding problem', 'mind', 'mind', 13),
  ('Watch a documentary', 'mind', 'mind', 14),
  ('Read an article', 'mind', 'mind', 15),
  ('Learn 5 new words', 'mind', 'mind', 16),
  ('Finish your to-do list', 'mind', 'mind', 17),
  ('Phone-free hour', 'mind', 'mind', 18),
  ('Visit the library', 'mind', 'mind', 19),
  ('Take notes on what you learned', 'mind', 'mind', 20),
  ('Sleep 8 hours', 'rest', 'rest', 1),
  ('In bed by 11 pm', 'rest', 'rest', 2),
  ('Up by 7 am', 'rest', 'rest', 3),
  ('No screens before bed', 'rest', 'rest', 4),
  ('Take a nap', 'rest', 'rest', 5),
  ('Make your bed', 'rest', 'rest', 6),
  ('Tidy your room', 'rest', 'rest', 7),
  ('Morning sunlight', 'rest', 'rest', 8),
  ('Screen time under 3 hours', 'rest', 'rest', 9),
  ('Skincare routine', 'rest', 'rest', 10),
  ('Walk without your phone', 'rest', 'rest', 11),
  ('Read before bed', 'rest', 'rest', 12),
  ('Do laundry', 'rest', 'rest', 13),
  ('Clean the kitchen', 'rest', 'rest', 14),
  ('Sit outside in nature', 'rest', 'rest', 15),
  ('Breathing exercise', 'rest', 'rest', 16),
  ('No social media today', 'rest', 'rest', 17),
  ('Take a long shower or bath', 'rest', 'rest', 18),
  ('Meal prep', 'rest', 'rest', 19),
  ('Draw or sketch', 'craft', 'craft', 1),
  ('Practice an instrument', 'craft', 'craft', 2),
  ('Write 300 words', 'craft', 'craft', 3),
  ('Make a beat', 'craft', 'craft', 4),
  ('Take a great photo', 'craft', 'craft', 5),
  ('Code on a side project', 'craft', 'craft', 6),
  ('Cook a new recipe', 'craft', 'craft', 7),
  ('Paint', 'craft', 'craft', 8),
  ('Edit a video', 'craft', 'craft', 9),
  ('Practice a skill 30 min', 'craft', 'craft', 10),
  ('Knit, crochet or sew', 'craft', 'craft', 11),
  ('Build something', 'craft', 'craft', 12),
  ('Water your plants', 'craft', 'craft', 13),
  ('Design something', 'craft', 'craft', 14),
  ('Work on your portfolio', 'craft', 'craft', 15),
  ('Bake something', 'craft', 'craft', 16),
  ('Learn a song', 'craft', 'craft', 17),
  ('Deep work 1 hour', 'craft', 'craft', 18),
  ('Finish something you''ve avoided', 'craft', 'craft', 19),
  ('Practice dancing', 'craft', 'craft', 20),
  ('Text a friend', 'heart', 'heart', 1),
  ('Call family', 'heart', 'heart', 2),
  ('Hang out in person', 'heart', 'heart', 3),
  ('Compliment someone', 'heart', 'heart', 4),
  ('Share a meal with someone', 'heart', 'heart', 5),
  ('High-five a league mate', 'heart', 'heart', 6),
  ('Help someone out', 'heart', 'heart', 7),
  ('Send a thank-you', 'heart', 'heart', 8),
  ('Reconnect with an old friend', 'heart', 'heart', 9),
  ('Do a kind thing for a stranger', 'heart', 'heart', 10),
  ('Invite someone to work out', 'heart', 'heart', 11),
  ('Share a win in league chat', 'heart', 'heart', 12),
  ('Make weekend plans', 'heart', 'heart', 13),
  ('Cook for someone', 'heart', 'heart', 14),
  ('Play a game with friends', 'heart', 'heart', 15),
  ('Volunteer', 'heart', 'heart', 16),
  ('Write a handwritten note', 'heart', 'heart', 17),
  ('Go to a club or meetup', 'heart', 'heart', 18),
  ('Meet someone new', 'heart', 'heart', 19),
  ('Phone-free time with someone', 'heart', 'heart', 20),
  ('Have a video call with someone', 'heart', 'heart', 21),
  ('Group walk', 'together', 'heart', 1),
  ('Work out together', 'together', 'heart', 2),
  ('Cook dinner together', 'together', 'heart', 3),
  ('Study session', 'together', 'heart', 4),
  ('Group run', 'together', 'heart', 5),
  ('Game night', 'together', 'heart', 6),
  ('Try a new restaurant', 'together', 'heart', 7),
  ('Sunrise or sunset hike', 'together', 'heart', 8),
  ('Movie night', 'together', 'heart', 9),
  ('Pickup game', 'together', 'heart', 10),
  ('Volunteer together', 'together', 'heart', 11),
  ('Coffee catch-up', 'together', 'heart', 12),
  ('Farmers market', 'together', 'heart', 13),
  ('Picnic', 'together', 'heart', 14),
  ('Read the same chapter', 'together', 'heart', 15),
  ('Same workout challenge', 'together', 'heart', 16),
  ('Phone-free hangout', 'together', 'heart', 17),
  ('Explore somewhere new', 'together', 'heart', 18),
  ('Group stretch or yoga', 'together', 'heart', 19),
  ('Set next week''s goals together', 'together', 'heart', 20);

-- League-wide pillar for a habit: from the bank, otherwise unset (the app guesses).
alter table public.league_habits add column pillar text
  check (pillar is null or pillar in ('body', 'mind', 'rest', 'craft', 'heart'));

create function public.habit_bank_pillar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.pillar := (select b.pillar from public.task_bank b where lower(b.label) = lower(btrim(new.label)));
  return new;
end;
$$;
create trigger league_habits_bank_pillar before insert or update of label on public.league_habits
  for each row execute function public.habit_bank_pillar();
revoke all on function public.habit_bank_pillar() from public, anon, authenticated;

update public.league_habits h set pillar = b.pillar
from public.task_bank b where lower(b.label) = lower(btrim(h.label));

-- People can now move a habit to Heart too.
alter table public.habit_pillars drop constraint habit_pillars_pillar_check;
alter table public.habit_pillars add constraint habit_pillars_pillar_check
  check (pillar in ('body', 'mind', 'rest', 'craft', 'heart'));

create or replace function public.set_habit_pillar(p_habit_id uuid, p_pillar text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
begin
  if not exists (select 1 from public.league_habits h
                 join public.league_members m on m.league_id = h.league_id and m.user_id = v_uid
                 where h.id = p_habit_id) then
    raise exception 'invalid_habit';
  end if;
  if p_pillar is null then
    delete from public.habit_pillars where user_id = v_uid and habit_id = p_habit_id;
  elsif p_pillar in ('body', 'mind', 'rest', 'craft', 'heart') then
    insert into public.habit_pillars values (v_uid, p_habit_id, p_pillar)
    on conflict (user_id, habit_id) do update set pillar = excluded.pillar;
  else
    raise exception 'invalid_pillar';
  end if;
end;
$$;

-- The bank, in display order.
create function public.task_bank()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', b.label, 'category', b.category, 'pillar', b.pillar)
    order by array_position(array['body', 'mind', 'rest', 'craft', 'heart', 'together'], b.category), b.position), '[]'::jsonb)
  from public.task_bank b
$$;
revoke all on function public.task_bank() from public, anon, authenticated;
grant execute on function public.task_bank() to authenticated;

-- A habit's pillar: your own choice first, then the league's (from the bank).
create or replace function public.stats_for(p_league_id uuid, p_uid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := p_uid;
  v_tz text := public.member_league_tz(p_league_id, p_uid);
  v_today date := public.local_date(public.app_now(), v_tz);
  v_days date[];
  v_current int := 0;
  v_best int := 0;
  v_run int := 0;
  v_prev date;
  d date;
  v_rest_set date[];
begin
  -- Distinct days with at least one counting check-in, oldest first.
  select coalesce(array_agg(x.day order by x.day), '{}') into v_days from (
    select distinct c.checkin_date as day from public.checkins c
    where c.league_id = p_league_id and c.user_id = v_uid
      and exists (select 1 from public.checkin_state(c.id) s where s.counts)
  ) x;
  -- Rest days (up to today) bridge a streak without adding to it.
  select coalesce(array_agg(r.rest_date order by r.rest_date), '{}') into v_rest_set from public.rest_days r
  where r.league_id = p_league_id and r.user_id = v_uid and r.rest_date <= v_today
    and not (r.rest_date = any (v_days));
  for d in select x from unnest(v_days || v_rest_set) x order by x loop
    if d = any (v_rest_set) then
      v_run := case when v_prev is not null and d = v_prev + 1 then v_run else 0 end;
    else
      v_run := case when v_prev is not null and d = v_prev + 1 then v_run + 1 else 1 end;
    end if;
    v_best := greatest(v_best, v_run);
    v_prev := d;
  end loop;
  -- The current streak survives until today ends (yesterday still counts).
  if v_prev is not null and v_prev >= v_today - 1 then v_current := v_run; end if;

  return jsonb_build_object(
    'today', v_today,
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'habit_id', h.id, 'label', h.label, 'retired', h.retired_at is not null,
        'pillar', coalesce((select hp.pillar from public.habit_pillars hp where hp.user_id = v_uid and hp.habit_id = h.id), h.pillar), 'default_pillar', h.pillar,
        'total', (select count(*) from public.checkins c where c.habit_id = h.id and c.user_id = v_uid
                  and exists (select 1 from public.checkin_state(c.id) s where s.counts)),
        'week', (select count(*) from public.checkins c where c.habit_id = h.id and c.user_id = v_uid
                 and c.checkin_date >= public.week_start(v_today)
                 and exists (select 1 from public.checkin_state(c.id) s where s.counts))
      ) order by h.retired_at nulls first, h.position)
      from public.league_habits h where h.league_id = p_league_id), '[]'::jsonb),
    'total_points', (select count(*) from public.checkins c where c.league_id = p_league_id and c.user_id = v_uid
                     and exists (select 1 from public.checkin_state(c.id) s where s.counts)),
    'active_days', coalesce(array_length(v_days, 1), 0),
    'current_streak', v_current,
    'best_streak', v_best,
    'rest_today', exists (select 1 from public.rest_days r where r.league_id = p_league_id and r.user_id = v_uid and r.rest_date = v_today),
    'rest_left', 2 - (select count(*) from public.rest_days r where r.league_id = p_league_id and r.user_id = v_uid
                      and public.week_start(r.rest_date) = public.week_start(v_today)),
    'weeks_played', (select count(distinct public.week_start(x)) from unnest(v_days) x),
    'first_day', v_days[1],
    'cheers_sent', (select count(*) from public.league_cheers c where c.league_id = p_league_id and c.sender_id = v_uid),
    'cheers_received', (select count(*) from public.league_cheers c where c.league_id = p_league_id and c.recipient_id = v_uid),
    'shared_days', (select count(*) from unnest(v_days) x
                    where exists (select 1 from public.checkins c where c.league_id = p_league_id
                                  and c.user_id <> v_uid and c.checkin_date = x
                                  and exists (select 1 from public.checkin_state(c.id) s where s.counts)))
  );
end;
$$;


-- The garden mirrors the hexagon (src/features/app/stats/pillars.ts): social
-- habits are guessed as Heart, and Heart counts Heart habits too.
create or replace function public.guess_pillar(p_label text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_label ~* '\m(move|moving|gym|run|jog|walk|step|steps|workout|work out|exercise|stretch|yoga|sport|lift|swim|bike|cycle|hike|push.?ups?|train|cardio|dance|10k|pilates|climb)' then 'body'
    when p_label ~* '\m(sleep|wake|bed|early|meditat|breath|rest|nap|screen|phone|water|hydrat|calm|relax)' then 'rest'
    when p_label ~* '\m(read|study|learn|book|journal|language|duolingo|class|homework|lecture|podcast|news|pages?)' then 'mind'
    when p_label ~* '\m(friend|family|mom|dad|parents|call|text|message|hang out|together|group|volunteer|kind|thank|compliment|visit|date)' then 'heart'
    else 'craft'
  end
$$;

create or replace function public.pet_points(p_stats jsonb, p_pet text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_pet
    when 'grit' then (p_stats ->> 'active_days')::int
    else (select coalesce(sum((h ->> 'total')::int), 0)::int from jsonb_array_elements(p_stats -> 'habits') h
          where coalesce(h ->> 'pillar', public.guess_pillar(h ->> 'label')) = p_pet)
      + case when p_pet = 'heart'
          then (p_stats ->> 'cheers_sent')::int + (p_stats ->> 'cheers_received')::int + (p_stats ->> 'shared_days')::int else 0 end
  end
$$;

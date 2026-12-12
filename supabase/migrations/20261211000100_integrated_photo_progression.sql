-- Merge photo verification into the weekly experience. Existing wins remain intact.
-- Read-only weekly experience. Aggregates are visible only to league members.
-- Weekly aggregates stay member-only; photo evidence is shared through league_feed.
create or replace function public.league_week_on(p_league_id uuid, p_on date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text;
  v_start date := public.week_start(p_on);
  v_members jsonb;
  v_days jsonb;
  v_history jsonb;
begin
  select l.time_zone into v_tz from public.leagues l
  where l.id = p_league_id and public.is_league_member(l.id);
  if not found then raise exception 'not_a_member'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', s.user_id, 'display_name', s.display_name,
    'trust', coalesce((select t.trust from public.league_trust(p_league_id) t where t.user_id=s.user_id),0), 'points', s.points, 'rank', s.rank, 'is_me', s.user_id = v_uid,
    'today_points', (select count(*) from public.checkins c where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id
      and c.user_id = s.user_id and c.checkin_date = p_on),
    'active_days', (select count(distinct c.checkin_date) from public.checkins c
      where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id and c.user_id = s.user_id
      and c.checkin_date between v_start and v_start + 6)
  )), '[]'::jsonb) into v_members
  from public.standings_on(p_league_id, p_on) s;

  select jsonb_agg(jsonb_build_object(
    'date', v_start + d,
    'points', (select count(*) from public.checkins c where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id
      and c.user_id = v_uid and c.checkin_date = v_start + d),
    'participants', (select count(distinct c.user_id) from public.checkins c
      where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id and c.checkin_date = v_start + d)
  ) order by d) into v_days from generate_series(0, 6) d;

  select jsonb_agg(jsonb_build_object(
    'week_start', v_start - n * 7, 'week_end', v_start - n * 7 + 6,
    'points', (select count(*) from public.checkins c where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id
      and c.user_id = v_uid and c.checkin_date between v_start - n * 7 and v_start - n * 7 + 6),
    'active_days', (select count(distinct c.checkin_date) from public.checkins c
      where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id and c.user_id = v_uid
      and c.checkin_date between v_start - n * 7 and v_start - n * 7 + 6),
    'shared_days', (select count(*) from (
      select c.checkin_date from public.checkins c where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id
      and c.checkin_date between v_start - n * 7 and v_start - n * 7 + 6
      group by c.checkin_date having count(distinct c.user_id) >= 2
    ) shared)
  ) order by n) into v_history from generate_series(1, 4) n;

  return jsonb_build_object(
    'today', p_on, 'week_start', v_start, 'week_end', v_start + 6,
    'resets_at', (v_start + 7)::timestamp at time zone v_tz,
    'habit_count', (select count(*) from public.league_habits h where h.league_id = p_league_id),
    'members', v_members, 'days', v_days, 'history', v_history,
    'best_points', coalesce((select max(w.points) from (
      select count(*) as points from public.checkins c
      where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id and c.user_id = v_uid and c.checkin_date <= p_on
      group by public.week_start(c.checkin_date)
    ) w), 0)
  );
end;
$$;

create or replace function public.league_week(p_league_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_tz text;
begin
  perform public.require_user();
  select l.time_zone into v_tz from public.leagues l where l.id = p_league_id and public.is_league_member(l.id);
  if not found then raise exception 'not_a_member'; end if;
  return public.league_week_on(p_league_id, public.local_date(public.app_now(), v_tz)) ||
    jsonb_build_object('social', public.league_social(p_league_id));
end;
$$;

-- One transaction supplies checklist, ranks, history and review state.
create or replace function public.league_snapshot(p_league_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('today', public.league_today(p_league_id),
    'week', public.league_week(p_league_id), 'feed', public.league_feed(p_league_id));
$$;

-- Never retain the pre-photo endpoint: every new win requires proof.
drop function if exists public.set_checkin_snapshot(uuid,uuid,boolean);

create function public.submit_checkin_snapshot(p_league_id uuid, p_habit_id uuid,
  p_photo_path text, p_photo_hash text, p_taken_local timestamp, p_taken_offset_min integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.submit_checkin(p_league_id,p_habit_id,p_photo_path,p_photo_hash,p_taken_local,p_taken_offset_min);
  return public.league_snapshot(p_league_id);
end;
$$;
create function public.undo_checkin_snapshot(p_league_id uuid, p_habit_id uuid, p_date date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_result jsonb;
begin
  v_result := public.undo_checkin(p_league_id,p_habit_id,p_date);
  return public.league_snapshot(p_league_id) || jsonb_build_object('removed_paths',v_result->'removed_paths');
end;
$$;
revoke all on function public.submit_checkin_snapshot(uuid,uuid,text,text,timestamp,integer),
  public.undo_checkin_snapshot(uuid,uuid,date) from public,anon;
grant execute on function public.submit_checkin_snapshot(uuid,uuid,text,text,timestamp,integer),
  public.undo_checkin_snapshot(uuid,uuid,date) to authenticated;

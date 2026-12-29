-- Read-only weekly experience. Aggregates are visible only to league members.
-- Personal task history remains private; friends see counts, not task details.
create function public.league_week_on(p_league_id uuid, p_on date)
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
    'points', s.points, 'rank', s.rank, 'is_me', s.user_id = v_uid,
    'today_points', (select count(*) from public.checkins c where c.league_id = p_league_id
      and c.user_id = s.user_id and c.checkin_date = p_on),
    'active_days', (select count(distinct c.checkin_date) from public.checkins c
      where c.league_id = p_league_id and c.user_id = s.user_id
      and c.checkin_date between v_start and v_start + 6)
  )), '[]'::jsonb) into v_members
  from public.standings_on(p_league_id, p_on) s;

  select jsonb_agg(jsonb_build_object(
    'date', v_start + d,
    'points', (select count(*) from public.checkins c where c.league_id = p_league_id
      and c.user_id = v_uid and c.checkin_date = v_start + d),
    'participants', (select count(distinct c.user_id) from public.checkins c
      where c.league_id = p_league_id and c.checkin_date = v_start + d)
  ) order by d) into v_days from generate_series(0, 6) d;

  select jsonb_agg(jsonb_build_object(
    'week_start', v_start - n * 7, 'week_end', v_start - n * 7 + 6,
    'points', (select count(*) from public.checkins c where c.league_id = p_league_id
      and c.user_id = v_uid and c.checkin_date between v_start - n * 7 and v_start - n * 7 + 6),
    'active_days', (select count(distinct c.checkin_date) from public.checkins c
      where c.league_id = p_league_id and c.user_id = v_uid
      and c.checkin_date between v_start - n * 7 and v_start - n * 7 + 6),
    'shared_days', (select count(*) from (
      select c.checkin_date from public.checkins c where c.league_id = p_league_id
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
      where c.league_id = p_league_id and c.user_id = v_uid and c.checkin_date <= p_on
      group by public.week_start(c.checkin_date)
    ) w), 0)
  );
end;
$$;

create function public.league_week(p_league_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_tz text;
begin
  perform public.require_user();
  select l.time_zone into v_tz from public.leagues l
  where l.id = p_league_id and public.is_league_member(l.id);
  if not found then raise exception 'not_a_member'; end if;
  return public.league_week_on(p_league_id, public.local_date(now(), v_tz));
end;
$$;

revoke all on function public.league_week_on(uuid, date) from public, anon, authenticated;
revoke all on function public.league_week(uuid) from public, anon;
grant execute on function public.league_week(uuid) to authenticated;

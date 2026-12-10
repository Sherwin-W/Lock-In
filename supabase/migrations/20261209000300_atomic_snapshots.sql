-- Keep checklist, weekly LP and social state on the same transaction clock.
create function public.league_snapshot(p_league_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('today', public.league_today(p_league_id), 'week', public.league_week(p_league_id));
$$;
create function public.set_checkin_snapshot(p_league_id uuid, p_habit_id uuid, p_completed boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.set_checkin(p_league_id, p_habit_id, p_completed);
  return public.league_snapshot(p_league_id);
end;
$$;
revoke all on function public.league_snapshot(uuid), public.set_checkin_snapshot(uuid,uuid,boolean) from public, anon;
grant execute on function public.league_snapshot(uuid), public.set_checkin_snapshot(uuid,uuid,boolean) to authenticated;

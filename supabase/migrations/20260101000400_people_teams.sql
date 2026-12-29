-- Account recovery, team management, search and career statistics.

create or replace function public.create_recovery_code() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.require_me(); v text;
begin
  v := private.new_code('', 5) || '-' || private.new_code('', 5) || '-' || private.new_code('', 5) || '-' || private.new_code('', 5);
  -- Only the hash is stored; the code is shown once.
  insert into public.recovery_codes (profile_id, code_hash)
  values (v_me, sha256(convert_to(replace(v, '-', ''), 'utf8')))
  on conflict (profile_id) do update set code_hash = excluded.code_hash, created_at = now();
  return v;
end $$;

-- Moves a profile (and everything it owns) to the signed-in device. The code works once.
create or replace function public.recover_account(p_code text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_target uuid; v_current uuid := private.me(); v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Not signed in.' using errcode = '42501'; end if;
  delete from public.recovery_codes
    where code_hash = sha256(convert_to(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'utf8'))
    returning profile_id into v_target;
  if v_target is null then
    raise exception 'That recovery code is not valid or was already used.' using errcode = 'P0001', hint = 'BAD_CODE';
  end if;
  if v_target = v_current then return v_target; end if;
  if v_current is not null then
    if exists (select 1 from public.teams where owner_id = v_current)
       or exists (select 1 from public.matches where created_by = v_current)
       or exists (select 1 from public.tournaments where organizer_id = v_current) then
      raise exception 'This device already has a profile with teams, matches or tournaments. Recover on a device without one.'
        using errcode = 'P0001';
    end if;
    update public.profiles set user_id = null, is_searchable = false where id = v_current;
  end if;
  update public.profiles set user_id = v_uid where id = v_target;
  delete from public.push_tokens where profile_id = v_target;
  return v_target;
end $$;

create or replace function public.register_push_token(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.require_me();
begin
  if p_token !~ '^Expo(nent)?PushToken\[.+\]$' then raise exception 'Invalid push token.'; end if;
  insert into public.push_tokens (token, profile_id, platform) values (p_token, v_me, p_platform)
  on conflict (token) do update set profile_id = excluded.profile_id, platform = excluded.platform, updated_at = now();
end $$;

create or replace function public.remove_push_token(p_token text) returns void
language sql security definer set search_path = public, pg_temp as
$$ delete from public.push_tokens where token = p_token and profile_id = private.me() $$;

-- ---------------------------------------------------------------- teams
create or replace function private.manual_player(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v uuid; v_me uuid := private.require_me();
begin
  if char_length(btrim(coalesce(p ->> 'name', ''))) not between 2 and 60 then
    raise exception 'Player names need 2 to 60 characters.' using errcode = 'P0001';
  end if;
  insert into public.players (created_by, full_name, jersey_number, role, photo_url)
  values (v_me, btrim(p ->> 'name'), nullif(p ->> 'jersey_number', '')::int, coalesce(p ->> 'role', 'batter'), p ->> 'photo_url')
  returning id into v;
  return v;
end $$;

create or replace function public.add_team_player(
  p_team_id uuid, p_player_id uuid default null, p_manual jsonb default null,
  p_squad text default 'reserve', p_replace uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_player uuid := p_player_id; v_id uuid; v_old public.team_players; v_squad text := p_squad; v_profile uuid; v_team text;
begin
  if not private.can_manage_team(p_team_id) then raise exception 'Only the team owner or a manager can do that.' using errcode = '42501'; end if;
  if v_player is not null and exists (select 1 from public.team_players where team_id = p_team_id and player_id = v_player) then
    raise exception 'That player is already in this team.' using errcode = 'P0001', hint = 'DUPLICATE_PLAYER';
  end if;
  if p_replace is not null then
    delete from public.team_players where id = p_replace and team_id = p_team_id returning * into v_old;
    if v_old.id is null then raise exception 'The player to replace is no longer in this team.' using errcode = 'P0001'; end if;
    v_squad := v_old.squad;
  end if;
  if v_player is null then v_player := private.manual_player(p_manual); end if;
  insert into public.team_players (team_id, player_id, squad) values (p_team_id, v_player, v_squad) returning id into v_id;
  select profile_id into v_profile from public.players where id = v_player;
  if v_profile is not null and v_profile <> private.me() then
    select name into v_team from public.teams where id = p_team_id;
    perform private.notify(v_profile, 'team_invitation', 'You joined ' || v_team,
      'You were added to the squad. Open the team to see it, or leave if this was a mistake.', jsonb_build_object('team_id', p_team_id));
  end if;
  return v_id;
end $$;

create or replace function public.update_team_player(p_id uuid, p_patch jsonb, p_swap_with uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.team_players; v_swap public.team_players;
begin
  select * into v from public.team_players where id = p_id for update;
  if v.id is null then raise exception 'That player is no longer in this team.' using errcode = 'P0001'; end if;
  if not private.can_manage_team(v.team_id) then raise exception 'Only the team owner or a manager can do that.' using errcode = '42501'; end if;
  if p_patch ? 'is_manager' and not exists (select 1 from public.teams where id = v.team_id and owner_id = private.me()) then
    raise exception 'Only the team owner can choose managers.' using errcode = '42501';
  end if;
  if p_swap_with is not null then
    select * into v_swap from public.team_players where id = p_swap_with and team_id = v.team_id for update;
    if v_swap.id is null or v_swap.squad = v.squad then raise exception 'Pick one XI player and one reserve to swap.' using errcode = 'P0001'; end if;
    if v.squad = 'xi' then
      update public.team_players set squad = 'reserve' where id = v.id;
      update public.team_players set squad = 'xi' where id = v_swap.id;
    else
      update public.team_players set squad = 'reserve' where id = v_swap.id;
      update public.team_players set squad = 'xi' where id = v.id;
    end if;
    return;
  end if;
  -- One captain, vice-captain and keeper: giving someone the role takes it from the holder.
  if (p_patch ->> 'is_captain')::boolean then
    update public.team_players set is_captain = false where team_id = v.team_id and is_captain;
  end if;
  if (p_patch ->> 'is_vice_captain')::boolean then
    update public.team_players set is_vice_captain = false where team_id = v.team_id and is_vice_captain;
  end if;
  if (p_patch ->> 'is_keeper')::boolean then
    update public.team_players set is_keeper = false where team_id = v.team_id and is_keeper;
  end if;
  update public.team_players set
    squad = coalesce(p_patch ->> 'squad', squad),
    display_name = case when p_patch ? 'display_name' then nullif(btrim(p_patch ->> 'display_name'), '') else display_name end,
    jersey_number = case when p_patch ? 'jersey_number' then nullif(p_patch ->> 'jersey_number', '')::int else jersey_number end,
    role = case when p_patch ? 'role' then p_patch ->> 'role' else role end,
    is_captain = case when (p_patch ->> 'is_vice_captain')::boolean then false else coalesce((p_patch ->> 'is_captain')::boolean, is_captain) end,
    is_vice_captain = case when (p_patch ->> 'is_captain')::boolean then false else coalesce((p_patch ->> 'is_vice_captain')::boolean, is_vice_captain) end,
    is_keeper = coalesce((p_patch ->> 'is_keeper')::boolean, is_keeper),
    is_manager = coalesce((p_patch ->> 'is_manager')::boolean, is_manager)
  where id = p_id;
end $$;

create or replace function public.leave_team(p_team_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from public.team_players tp using public.players p
  where tp.team_id = p_team_id and p.id = tp.player_id and p.profile_id = private.me() $$;

create or replace function public.get_team(p_team_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select to_jsonb(t) || jsonb_build_object(
    'can_manage', private.can_manage_team(t.id),
    'is_owner', coalesce(t.owner_id = private.me(), false),
    'owner_name', (select full_name from public.profiles where id = t.owner_id),
    'players', coalesce((select jsonb_agg(jsonb_build_object(
        'id', tp.id, 'player_id', p.id, 'player_code', p.player_code, 'registered', p.profile_id is not null,
        'is_me', coalesce(p.profile_id = private.me(), false),
        'name', coalesce(tp.display_name, p.full_name), 'profile_name', p.full_name, 'photo_url', p.photo_url,
        'jersey_number', coalesce(tp.jersey_number, p.jersey_number), 'role', coalesce(tp.role, p.role),
        'squad', tp.squad, 'is_captain', tp.is_captain, 'is_vice_captain', tp.is_vice_captain,
        'is_keeper', tp.is_keeper, 'is_manager', tp.is_manager)
        order by tp.squad desc, tp.created_at, tp.id)
      from public.team_players tp join public.players p on p.id = tp.player_id where tp.team_id = t.id), '[]'::jsonb))
  from public.teams t where t.id = p_team_id $$;

create or replace function public.my_teams() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(t) || jsonb_build_object(
      'is_owner', t.owner_id = private.me() and t.owner_id is not null,
      'can_manage', private.can_manage_team(t.id),
      'player_count', (select count(*) from public.team_players where team_id = t.id),
      'xi_count', (select count(*) from public.team_players where team_id = t.id and squad = 'xi'))
      order by (t.owner_id = private.me()) desc nulls last, t.created_at), '[]'::jsonb)
  from public.teams t
  where t.owner_id = private.me()
     or exists (select 1 from public.team_players tp join public.players p on p.id = tp.player_id
                where tp.team_id = t.id and p.profile_id = private.me()) $$;

create or replace function public.get_team_stats(p_team_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with m as (
    select x.id, x.result_type, x.winner_side, case when x.team_a_id = p_team_id then 'a' else 'b' end as side
    from public.matches x where x.status = 'completed' and p_team_id in (x.team_a_id, x.team_b_id)
  ), who as (
    select mp.id, mp.player_id, mp.name, mp.photo_url, mp.match_id from public.match_players mp
    join m on m.id = mp.match_id and m.side = mp.side where mp.is_playing
  ), perf as (
    select who.player_id, max(who.name) as name, max(who.photo_url) as photo_url, count(distinct who.match_id) as matches,
      coalesce(sum((select sum(b.runs) from public.batting_stats b where b.match_player_id = who.id and not b.is_super_over)), 0) as runs,
      coalesce(sum((select sum(b.balls) from public.batting_stats b where b.match_player_id = who.id and not b.is_super_over)), 0) as balls,
      coalesce(sum((select sum(b.wickets) from public.bowling_stats b where b.match_player_id = who.id and not b.is_super_over)), 0) as wickets,
      coalesce(sum((select sum(f.catches + f.stumpings + f.run_outs) from public.fielding_stats f where f.match_player_id = who.id and not f.is_super_over)), 0) as dismissals
    from who where who.player_id is not null group by who.player_id
  )
  select jsonb_build_object(
    'matches', (select count(*) from m),
    'won', (select count(*) from m where winner_side = side),
    'lost', (select count(*) from m where winner_side is not null and winner_side <> side),
    'tied', (select count(*) from m where result_type = 'tie'),
    'no_result', (select count(*) from m where result_type = 'no_result'),
    'players', coalesce((select jsonb_agg(to_jsonb(perf) order by runs desc, wickets desc) from perf), '[]'::jsonb)) $$;

-- ---------------------------------------------------------------- search
create or replace function public.search_all(
  p_query text, p_kinds text[] default array['player','team','tournament'], p_limit int default 20, p_offset int default 0)
returns table (kind text, id uuid, code text, name text, subtitle text, image_url text, role text, jersey_number int, registered boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with q as (
    select btrim(p_query) as raw, upper(btrim(p_query)) as code,
      '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat,
      regexp_replace(upper(btrim(p_query)), '[^A-Z0-9-]', '?', 'g') || '%' as code_pat
  ), hits as (
    -- Hidden players are only found by their exact Player ID.
    select 'player' as kind, p.id, p.player_code as code, p.full_name as name, p.nickname as subtitle, p.photo_url as image_url,
      p.role, p.jersey_number, p.profile_id is not null as registered
    from public.players p, q
    where 'player' = any (p_kinds) and (p.player_code = q.code
      or ((p.is_searchable or p.created_by = private.me())
          and (p.full_name ilike q.pat or p.nickname ilike q.pat or p.player_code like q.code_pat)
          and (p.profile_id is not null or p.created_by = private.me())))
    union all
    select 'team', t.id, t.code, t.name, t.location, t.logo_url, null, null, true from public.teams t, q
    where 'team' = any (p_kinds) and (t.name ilike q.pat or t.code like q.code_pat)
    union all
    select 'tournament', t.id, t.code, t.name, t.venue, t.logo_url, null, null, true from public.tournaments t, q
    where 'tournament' = any (p_kinds) and (t.name ilike q.pat or t.code like q.code_pat)
  )
  select h.* from hits h, q where char_length(q.raw) >= 2 and private.me() is not null
  order by (h.code = q.code) desc, (lower(h.name) like lower(q.raw) || '%') desc, h.name, h.id
  limit least(p_limit, 50) offset greatest(p_offset, 0) $$;

-- ---------------------------------------------------------------- career statistics
-- Always derived from completed matches, so totals cannot drift from scorecards.
create or replace function private.player_stats(p_player uuid, p_tournament uuid default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with mp as (
    select x.id, x.match_id, x.side, m.winner_side, m.result_type, m.completed_at, m.player_of_match
    from public.match_players x join public.matches m on m.id = x.match_id
    where x.player_id = p_player and x.is_playing and m.status = 'completed'
      and (p_tournament is null or m.tournament_id = p_tournament)
  ), bat as (
    select b.* from public.batting_stats b join mp on mp.id = b.match_player_id where not b.is_super_over
  ), bowl as (
    select b.* from public.bowling_stats b join mp on mp.id = b.match_player_id where not b.is_super_over
  ), field as (
    select f.* from public.fielding_stats f join mp on mp.id = f.match_player_id where not f.is_super_over
  ), b as (
    select count(*) as innings, coalesce(sum(runs), 0) as runs, coalesce(sum(balls), 0) as balls,
      count(*) filter (where is_out) as outs, coalesce(max(runs), 0) as highest,
      coalesce(sum(fours), 0) as fours, coalesce(sum(sixes), 0) as sixes,
      count(*) filter (where runs between 50 and 99) as fifties, count(*) filter (where runs >= 100) as hundreds,
      count(*) filter (where runs = 0 and is_out) as ducks
    from bat
  ), w as (
    select count(*) as innings, coalesce(sum(legal_balls), 0) as balls, coalesce(sum(runs), 0) as runs,
      coalesce(sum(wickets), 0) as wickets, coalesce(sum(maidens), 0) as maidens,
      count(*) filter (where wickets >= 5) as five_wickets,
      count(*) filter (where wickets between 3 and 4) as three_wickets from bowl
  )
  select jsonb_build_object(
    'matches', (select count(*) from mp),
    'won', (select count(*) from mp where winner_side = side),
    'lost', (select count(*) from mp where winner_side is not null and winner_side <> side),
    'tied', (select count(*) from mp where result_type = 'tie'),
    'player_of_match', (select count(*) from mp where player_of_match = id),
    'batting', (select to_jsonb(b) || jsonb_build_object(
        'average', case when outs > 0 then round(runs::numeric / outs, 2) end,
        'strike_rate', case when balls > 0 then round(runs * 100.0 / balls, 2) end,
        'highest_not_out', coalesce((select bool_or(not is_out) from bat where bat.runs = b.highest), false)) from b),
    'bowling', (select to_jsonb(w) || jsonb_build_object(
        'economy', case when balls > 0 then round(runs * 6.0 / balls, 2) end,
        'average', case when wickets > 0 then round(runs::numeric / wickets, 2) end,
        'strike_rate', case when wickets > 0 then round(balls::numeric / wickets, 2) end,
        'best', (select jsonb_build_object('wickets', wickets, 'runs', runs) from bowl order by wickets desc, runs limit 1)) from w),
    'fielding', (select jsonb_build_object('catches', coalesce(sum(catches), 0), 'stumpings', coalesce(sum(stumpings), 0),
        'run_outs', coalesce(sum(run_outs), 0)) from field),
    'recent', coalesce((select jsonb_agg(r order by r.completed_at desc) from (
        select m.id as match_id, m.completed_at, m.team_a_name, m.team_b_name, mp.side, m.winner_side, m.result_text,
          (select sum(bat.runs) from bat where bat.match_player_id = mp.id) as runs,
          (select sum(bat.balls) from bat where bat.match_player_id = mp.id) as balls,
          (select bool_and(not bat.is_out) from bat where bat.match_player_id = mp.id) as not_out,
          (select sum(bowl.wickets) from bowl where bowl.match_player_id = mp.id) as wickets,
          (select sum(bowl.runs) from bowl where bowl.match_player_id = mp.id) as conceded,
          (select sum(bowl.legal_balls) from bowl where bowl.match_player_id = mp.id) as balls_bowled,
          (select sum(field.catches + field.stumpings + field.run_outs) from field where field.match_player_id = mp.id) as dismissals
        from mp join public.matches m on m.id = mp.match_id order by m.completed_at desc limit 10) r), '[]'::jsonb)) $$;

create or replace function public.get_player(p_player_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'player', to_jsonb(p) - 'created_by' - 'profile_id' || jsonb_build_object('registered', p.profile_id is not null),
    'is_me', coalesce(p.profile_id = private.me(), false),
    'stats', case when p.show_stats or p.profile_id = private.me() then private.player_stats(p.id) end,
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'name', t.name, 'logo_url', t.logo_url) order by t.name)
      from public.team_players tp join public.teams t on t.id = tp.team_id where tp.player_id = p.id), '[]'::jsonb),
    'tournaments', coalesce((select jsonb_agg(distinct jsonb_build_object('id', t.id, 'code', t.code, 'name', t.name,
        'logo_url', t.logo_url, 'status', t.status, 'start_date', t.start_date))
      from public.tournament_team_players x join public.tournament_teams tt on tt.id = x.tournament_team_id and tt.status = 'accepted'
      join public.tournaments t on t.id = tt.tournament_id where x.player_id = p.id), '[]'::jsonb))
  from public.players p where p.id = p_player_id and private.me() is not null $$;

create or replace function public.get_my_player_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as
$$ select id from public.players where profile_id = private.me() $$;

-- Tournament registration, fixtures, standings, knockout progression and leaderboards.

create or replace function private.copy_roster(p_tt uuid, p_team uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.tournament_team_players (tournament_team_id, player_id, name, jersey_number, role, is_captain, is_vice_captain, is_keeper)
  select p_tt, p.id, coalesce(tp.display_name, p.full_name), coalesce(tp.jersey_number, p.jersey_number), coalesce(tp.role, p.role),
    tp.is_captain, tp.is_vice_captain, tp.is_keeper
  from public.team_players tp join public.players p on p.id = tp.player_id where tp.team_id = p_team
  on conflict do nothing $$;

create or replace function private.open_tournament(p_tournament uuid) returns public.tournaments
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.tournaments;
begin
  select * into t from public.tournaments where id = p_tournament for update;
  if t.id is null then raise exception 'Tournament not found.' using errcode = 'P0001'; end if;
  if t.status <> 'draft' then raise exception 'Teams are locked once fixtures are published.' using errcode = 'P0001'; end if;
  return t;
end $$;

create or replace function private.accept_team(p_tt uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare tt public.tournament_teams; t public.tournaments;
begin
  select * into tt from public.tournament_teams where id = p_tt;
  t := private.open_tournament(tt.tournament_id);
  if (select count(*) from public.tournament_teams where tournament_id = t.id and status = 'accepted') >= t.team_count then
    raise exception 'This tournament already has % teams.', t.team_count using errcode = 'P0001', hint = 'TOURNAMENT_FULL'; end if;
  update public.tournament_teams set status = 'accepted' where id = p_tt;
  if tt.team_id is not null then perform private.copy_roster(p_tt, tt.team_id); end if;
  insert into public.tournament_standings (tournament_id, tournament_team_id) values (t.id, p_tt) on conflict do nothing;
end $$;

create or replace function public.add_tournament_team(p_tournament_id uuid, p_team_id uuid default null, p_name text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.require_me(); t public.tournaments; v_id uuid; v_name text := btrim(p_name); v_logo text; v_owner uuid;
begin
  if not private.is_organizer(p_tournament_id) then raise exception 'Only the organizer can add teams.' using errcode = '42501'; end if;
  t := private.open_tournament(p_tournament_id);
  if p_team_id is not null then
    select name, logo_url, owner_id into v_name, v_logo, v_owner from public.teams where id = p_team_id;
    if v_name is null then raise exception 'That team no longer exists.' using errcode = 'P0001'; end if;
  end if;
  if exists (select 1 from public.tournament_teams where tournament_id = t.id
      and (team_id = p_team_id or lower(btrim(name)) = lower(v_name))) then
    raise exception '% is already registered or invited.', v_name using errcode = 'P0001', hint = 'DUPLICATE_TEAM'; end if;
  insert into public.tournament_teams (tournament_id, team_id, name, logo_url, status)
  values (t.id, p_team_id, v_name, v_logo, 'invited') returning id into v_id;
  if v_owner is null or v_owner = v_me then
    perform private.accept_team(v_id);
  else
    -- Someone else's team has to agree first.
    insert into public.invitations (kind, from_profile, to_profile, tournament_id, tournament_team_id)
    values ('tournament_invite', v_me, v_owner, t.id, v_id);
    perform private.notify(v_owner, 'tournament_invitation', 'Invitation: ' || t.name,
      v_name || ' has been invited to play.', jsonb_build_object('tournament_id', t.id));
  end if;
  return v_id;
end $$;

create or replace function public.request_to_join(p_tournament_id uuid, p_team_id uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.require_me(); t public.tournaments; v_team public.teams; v_id uuid;
begin
  if not private.can_manage_team(p_team_id) then raise exception 'You can only enter your own teams.' using errcode = '42501'; end if;
  t := private.open_tournament(p_tournament_id);
  select * into v_team from public.teams where id = p_team_id;
  if exists (select 1 from public.tournament_teams where tournament_id = t.id
      and (team_id = p_team_id or lower(btrim(name)) = lower(btrim(v_team.name)))) then
    raise exception '% is already registered or invited.', v_team.name using errcode = 'P0001', hint = 'DUPLICATE_TEAM'; end if;
  insert into public.tournament_teams (tournament_id, team_id, name, logo_url, status)
  values (t.id, p_team_id, v_team.name, v_team.logo_url, 'requested') returning id into v_id;
  if t.organizer_id = v_me then perform private.accept_team(v_id);
  elsif t.organizer_id is null then raise exception 'This tournament has no organizer.' using errcode = 'P0001';
  else
    insert into public.invitations (kind, from_profile, to_profile, tournament_id, tournament_team_id)
    values ('tournament_request', v_me, t.organizer_id, t.id, v_id);
    perform private.notify(t.organizer_id, 'tournament_invitation', v_team.name || ' wants to join',
      'Review the request for ' || t.name || '.', jsonb_build_object('tournament_id', t.id));
  end if;
  return v_id;
end $$;

create or replace function public.respond_invitation(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.invitations; v_team text; v_name text;
begin
  select * into v from public.invitations where id = p_id and to_profile = private.me() for update;
  if v.id is null then raise exception 'Invitation not found.' using errcode = 'P0001'; end if;
  if v.status <> 'pending' then return; end if;
  select name into v_team from public.tournament_teams where id = v.tournament_team_id;
  select name into v_name from public.tournaments where id = v.tournament_id;
  if p_accept then
    update public.invitations set status = 'accepted' where id = p_id;
    perform private.accept_team(v.tournament_team_id);
  else
    -- Removing the entry (and its invitation) lets the team be invited again later.
    delete from public.tournament_teams where id = v.tournament_team_id;
  end if;
  perform private.notify(v.from_profile, 'tournament_invitation', v_name,
    v_team || case when p_accept then ' is in.' else ' was declined.' end, jsonb_build_object('tournament_id', v.tournament_id));
end $$;

create or replace function public.my_invitations() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'tournament_id', t.id, 'tournament_name', t.name,
      'team_name', tt.name, 'created_at', i.created_at) order by i.created_at desc), '[]'::jsonb)
  from public.invitations i join public.tournaments t on t.id = i.tournament_id
  join public.tournament_teams tt on tt.id = i.tournament_team_id
  where i.to_profile = private.me() and i.status = 'pending' $$;

create or replace function public.remove_tournament_team(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare tt public.tournament_teams;
begin
  select * into tt from public.tournament_teams where id = p_id;
  if tt.id is null then return; end if;
  if not (private.is_organizer(tt.tournament_id) or (tt.team_id is not null and private.can_manage_team(tt.team_id))) then
    raise exception 'Only the organizer can remove teams.' using errcode = '42501'; end if;
  perform private.open_tournament(tt.tournament_id);
  delete from public.tournament_teams where id = p_id;
end $$;

create or replace function public.set_tournament_players(p_tt_id uuid, p_players jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare tt public.tournament_teams; r jsonb; v uuid; v_keep uuid[] := '{}';
begin
  select * into tt from public.tournament_teams where id = p_tt_id for update;
  if tt.id is null or not (private.is_organizer(tt.tournament_id) or (tt.team_id is not null and private.can_manage_team(tt.team_id))) then
    raise exception 'Only the organizer or the team can change this squad.' using errcode = '42501'; end if;
  if jsonb_array_length(p_players) > 30 then raise exception 'A squad can have at most 30 players.' using errcode = 'P0001'; end if;
  for r in select * from jsonb_array_elements(p_players) loop
    v := nullif(r ->> 'player_id', '')::uuid;
    if v is null then v := private.manual_player(r); end if;
    if v = any (v_keep) then raise exception 'The same player was added twice.' using errcode = 'P0001', hint = 'DUPLICATE_PLAYER'; end if;
    v_keep := v_keep || v;
    insert into public.tournament_team_players (tournament_team_id, player_id, name, jersey_number, role, is_captain, is_vice_captain, is_keeper)
    values (p_tt_id, v, btrim(r ->> 'name'), nullif(r ->> 'jersey_number', '')::int, coalesce(r ->> 'role', 'batter'),
      coalesce((r ->> 'is_captain')::boolean, false), coalesce((r ->> 'is_vice_captain')::boolean, false), coalesce((r ->> 'is_keeper')::boolean, false))
    on conflict (tournament_team_id, player_id) do update set name = excluded.name, jersey_number = excluded.jersey_number, role = excluded.role,
      is_captain = excluded.is_captain, is_vice_captain = excluded.is_vice_captain, is_keeper = excluded.is_keeper;
  end loop;
  delete from public.tournament_team_players where tournament_team_id = p_tt_id and not player_id = any (v_keep);
end $$;

-- ---------------------------------------------------------------- fixtures
create or replace function private.check_fixture_teams(p_tournament uuid, p_ids uuid[]) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from unnest(p_ids) x where x is not null and not exists (
      select 1 from public.tournament_teams where id = x and tournament_id = p_tournament and status = 'accepted')) then
    raise exception 'Fixtures can only use teams accepted into this tournament.' using errcode = 'P0001'; end if;
end $$;

create or replace function private.notify_teams(p_tournament uuid, p_type text, p_title text, p_body text, p_only uuid[] default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in select distinct t.owner_id from public.tournament_teams tt join public.teams t on t.id = tt.team_id
    where tt.tournament_id = p_tournament and tt.status = 'accepted' and t.owner_id is not null and t.owner_id is distinct from private.me()
      and (p_only is null or tt.id = any (p_only)) loop
    perform private.notify(r.owner_id, p_type, p_title, p_body, jsonb_build_object('tournament_id', p_tournament));
  end loop;
end $$;

-- Replaces the whole schedule. Allowed until the first fixture has been started.
create or replace function public.save_fixtures(p_tournament_id uuid, p_fixtures jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.tournaments; r jsonb;
begin
  if not private.is_organizer(p_tournament_id) then raise exception 'Only the organizer can publish fixtures.' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament_id for update;
  if exists (select 1 from public.tournament_fixtures where tournament_id = t.id and (match_id is not null or status <> 'upcoming')) then
    raise exception 'Matches have already started, so the schedule cannot be regenerated.' using errcode = 'P0001'; end if;
  if (select count(*) from public.tournament_teams where tournament_id = t.id and status = 'accepted') < 2 then
    raise exception 'Add at least two teams first.' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_fixtures) > 1000 then raise exception 'Too many fixtures.' using errcode = 'P0001'; end if;
  delete from public.tournament_fixtures where tournament_id = t.id;
  for r in select * from jsonb_array_elements(p_fixtures) loop
    perform private.check_fixture_teams(t.id, array[nullif(r ->> 'home_id', '')::uuid, nullif(r ->> 'away_id', '')::uuid]);
    insert into public.tournament_fixtures (id, tournament_id, stage, round, label, position, home_id, away_id, home_seed, away_seed,
        next_fixture_id, next_slot, scheduled_at, venue)
    values ((r ->> 'id')::uuid, t.id, r ->> 'stage', (r ->> 'round')::int, r ->> 'label', coalesce((r ->> 'position')::int, 0),
      nullif(r ->> 'home_id', '')::uuid, nullif(r ->> 'away_id', '')::uuid, (r ->> 'home_seed')::int, (r ->> 'away_seed')::int,
      nullif(r ->> 'next_fixture_id', '')::uuid, r ->> 'next_slot', (r ->> 'scheduled_at')::timestamptz, coalesce(r ->> 'venue', t.venue));
  end loop;
  -- Outstanding invitations can no longer be accepted.
  delete from public.tournament_teams where tournament_id = t.id and status <> 'accepted';
  update public.tournaments set status = 'live' where id = t.id;
  perform private.notify_teams(t.id, 'fixture_update', t.name, 'The fixtures are out.');
end $$;

create or replace function public.reopen_tournament(p_tournament_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not private.is_organizer(p_tournament_id) then raise exception 'Only the organizer can do that.' using errcode = '42501'; end if;
  if exists (select 1 from public.tournament_fixtures where tournament_id = p_tournament_id and (match_id is not null or status <> 'upcoming')) then
    raise exception 'Matches have already started.' using errcode = 'P0001'; end if;
  delete from public.tournament_fixtures where tournament_id = p_tournament_id;
  update public.tournaments set status = 'draft' where id = p_tournament_id;
end $$;

create or replace function public.upsert_fixture(p_tournament_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.tournament_fixtures; v_id uuid := (p ->> 'id')::uuid; v_home uuid := nullif(p ->> 'home_id', '')::uuid; v_away uuid := nullif(p ->> 'away_id', '')::uuid; t public.tournaments;
begin
  if not private.is_organizer(p_tournament_id) then raise exception 'Only the organizer can edit fixtures.' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament_id for update;
  if t.status in ('completed','cancelled') then raise exception 'This tournament has finished.' using errcode = 'P0001'; end if;
  perform private.check_fixture_teams(t.id, array[v_home, v_away]);
  if v_home = v_away then raise exception 'A team cannot play itself.' using errcode = 'P0001'; end if;
  select * into v from public.tournament_fixtures where id = v_id for update;
  if v.id is not null then
    if v.tournament_id <> t.id then raise exception 'Fixture not found.' using errcode = 'P0001'; end if;
    if v.match_id is not null or v.status <> 'upcoming' then raise exception 'This fixture has already started.' using errcode = 'P0001'; end if;
    -- Teams in a bracket slot come from results, so only league pairings can be changed.
    update public.tournament_fixtures set
      home_id = case when stage = 'league' then coalesce(v_home, home_id) else home_id end,
      away_id = case when stage = 'league' then coalesce(v_away, away_id) else away_id end,
      scheduled_at = case when p ? 'scheduled_at' then (p ->> 'scheduled_at')::timestamptz else scheduled_at end,
      venue = case when p ? 'venue' then nullif(btrim(p ->> 'venue'), '') else venue end
    where id = v_id returning home_id, away_id into v_home, v_away;
  else
    if t.format = 'knockout' then raise exception 'Knockout brackets are generated, not added by hand.' using errcode = 'P0001'; end if;
    if v_home is null or v_away is null then raise exception 'Pick two teams.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.tournament_fixtures where tournament_id = t.id and stage = 'knockout' and status <> 'upcoming') then
      raise exception 'The knockout stage has started.' using errcode = 'P0001'; end if;
    insert into public.tournament_fixtures (id, tournament_id, stage, round, label, position, home_id, away_id, scheduled_at, venue)
    select v_id, t.id, 'league', greatest(coalesce(max(round), 1), 1), 'League match', coalesce(max(position), 0) + 1, v_home, v_away,
      (p ->> 'scheduled_at')::timestamptz, nullif(btrim(p ->> 'venue'), '')
    from public.tournament_fixtures where tournament_id = t.id and stage = 'league';
    update public.tournaments set status = 'live' where id = t.id;
    delete from public.tournament_teams where tournament_id = t.id and status <> 'accepted';
  end if;
  perform private.notify_teams(t.id, 'fixture_update', t.name, 'One of your fixtures was updated.', array[v_home, v_away]);
  return v_id;
end $$;

create or replace function public.delete_fixture(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.tournament_fixtures;
begin
  select * into v from public.tournament_fixtures where id = p_id for update;
  if v.id is null then return; end if;
  if not private.is_organizer(v.tournament_id) then raise exception 'Only the organizer can edit fixtures.' using errcode = '42501'; end if;
  if v.stage = 'knockout' or v.match_id is not null or v.status <> 'upcoming' then
    raise exception 'Only league fixtures that have not started can be deleted.' using errcode = 'P0001'; end if;
  delete from public.tournament_fixtures where id = p_id;
  perform private.progress_tournament(v.tournament_id);
end $$;

create or replace function private.recompute_standings(p_tournament uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  with fx as (
    select f.*, m.result_type, m.tt_a_id from public.tournament_fixtures f left join public.matches m on m.id = f.match_id
    where f.tournament_id = p_tournament and f.stage = 'league' and f.status = 'completed'
  ), res as (
    select tt.id as tt, count(fx.id) as played,
      count(*) filter (where fx.winner_id = tt.id) as won,
      count(*) filter (where fx.winner_id is not null and fx.winner_id <> tt.id) as lost,
      count(*) filter (where fx.id is not null and fx.winner_id is null and fx.result_type = 'tie') as tied,
      count(*) filter (where fx.id is not null and fx.winner_id is null and fx.result_type = 'no_result') as nr
    from public.tournament_teams tt left join fx on tt.id in (fx.home_id, fx.away_id)
    where tt.tournament_id = p_tournament and tt.status = 'accepted' group by tt.id
  ), inn as (
    -- A side bowled out is charged its full quota of overs.
    select case when i.batting_side = 'a' then fx.tt_a_id when fx.tt_a_id = fx.home_id then fx.away_id else fx.home_id end as bat,
      case when i.batting_side = 'b' then fx.tt_a_id when fx.tt_a_id = fx.home_id then fx.away_id else fx.home_id end as bowl,
      i.runs, case when i.end_reason = 'all_out' then i.max_overs * 6 else i.legal_balls end as balls
    from fx join public.innings i on i.match_id = fx.match_id and not i.is_super_over where fx.result_type <> 'no_result' and not fx.is_walkover
  ), nr as (
    select res.*, coalesce((select sum(runs) from inn where bat = tt), 0) as rf, coalesce((select sum(balls) from inn where bat = tt), 0) as bf,
      coalesce((select sum(runs) from inn where bowl = tt), 0) as ra, coalesce((select sum(balls) from inn where bowl = tt), 0) as ba from res
  ), tot as (
    select *, won * 2 + tied + nr as pts,
      round(case when bf > 0 then rf * 6.0 / bf else 0 end - case when ba > 0 then ra * 6.0 / ba else 0 end, 3) as rate from nr
  )
  insert into public.tournament_standings as s (tournament_id, tournament_team_id, played, won, lost, tied, no_result, points,
      runs_for, balls_for, runs_against, balls_against, nrr, rank, updated_at)
  select p_tournament, tot.tt, played, won, lost, tied, nr, pts, rf, bf, ra, ba, rate,
    row_number() over (order by pts desc, rate desc, won desc, tt.name), now()
  from tot join public.tournament_teams tt on tt.id = tot.tt
  on conflict (tournament_id, tournament_team_id) do update set played = excluded.played, won = excluded.won, lost = excluded.lost,
    tied = excluded.tied, no_result = excluded.no_result, points = excluded.points, runs_for = excluded.runs_for,
    balls_for = excluded.balls_for, runs_against = excluded.runs_against, balls_against = excluded.balls_against,
    nrr = excluded.nrr, rank = excluded.rank, updated_at = now() $$;

create or replace function private.tournament_leaders(p_tournament uuid) returns table (
  player_id uuid, name text, photo_url text, team_name text, matches bigint, runs bigint, balls bigint, outs bigint, highest int,
  fours bigint, sixes bigint, wickets bigint, conceded bigint, balls_bowled bigint, best_wickets int, best_runs int,
  dismissals bigint, keeper_dismissals bigint, points bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  with mp as (
    select x.*, case x.side when 'a' then m.team_a_name else m.team_b_name end as team from public.match_players x
    join public.matches m on m.id = x.match_id where m.tournament_id = p_tournament and m.status = 'completed' and x.is_playing and x.player_id is not null
  ), base as (select mp.player_id, max(mp.name) as name, max(mp.photo_url) as photo_url, max(mp.team) as team, count(*) as matches from mp group by 1),
  bat as (select mp.player_id, sum(b.runs) as runs, sum(b.balls) as balls, count(*) filter (where b.is_out) as outs, max(b.runs) as highest,
      sum(b.fours) as fours, sum(b.sixes) as sixes from public.batting_stats b join mp on mp.id = b.match_player_id where not b.is_super_over group by 1),
  bowl as (select mp.player_id, sum(b.wickets) as wickets, sum(b.runs) as conceded, sum(b.legal_balls) as balls, sum(b.maidens) as maidens,
      (array_agg(b.wickets order by b.wickets desc, b.runs))[1] as bw, (array_agg(b.runs order by b.wickets desc, b.runs))[1] as br
      from public.bowling_stats b join mp on mp.id = b.match_player_id where not b.is_super_over group by 1),
  field as (select mp.player_id, sum(f.catches + f.stumpings + f.run_outs) as total,
      sum(f.catches + f.stumpings) filter (where mp.is_keeper) as keeper
      from public.fielding_stats f join mp on mp.id = f.match_player_id where not f.is_super_over group by 1)
  select base.player_id, base.name, base.photo_url, base.team, base.matches, coalesce(bat.runs, 0), coalesce(bat.balls, 0), coalesce(bat.outs, 0),
    coalesce(bat.highest, 0), coalesce(bat.fours, 0), coalesce(bat.sixes, 0), coalesce(bowl.wickets, 0), coalesce(bowl.conceded, 0),
    coalesce(bowl.balls, 0), coalesce(bowl.bw, 0), coalesce(bowl.br, 0), coalesce(field.total, 0), coalesce(field.keeper, 0),
    coalesce(bat.runs, 0) + coalesce(bat.fours, 0) + 2 * coalesce(bat.sixes, 0) + 25 * coalesce(bowl.wickets, 0)
      + 10 * coalesce(bowl.maidens, 0) + 10 * coalesce(field.total, 0)
  from base left join bat using (player_id) left join bowl using (player_id) left join field using (player_id) $$;

-- Moves winners along the bracket, seeds the knockout stage and closes the tournament.
create or replace function private.progress_tournament(p_tournament uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.tournaments; v_final public.tournament_fixtures; v_win uuid; v_run uuid;
begin
  perform private.recompute_standings(p_tournament);
  update public.tournament_fixtures n set home_id = f.winner_id from public.tournament_fixtures f
    where f.tournament_id = p_tournament and f.next_fixture_id = n.id and f.next_slot = 'home' and f.winner_id is not null and n.home_id is distinct from f.winner_id;
  update public.tournament_fixtures n set away_id = f.winner_id from public.tournament_fixtures f
    where f.tournament_id = p_tournament and f.next_fixture_id = n.id and f.next_slot = 'away' and f.winner_id is not null and n.away_id is distinct from f.winner_id;
  if exists (select 1 from public.tournament_fixtures where tournament_id = p_tournament and stage = 'league')
     and not exists (select 1 from public.tournament_fixtures where tournament_id = p_tournament and stage = 'league' and status <> 'completed') then
    update public.tournament_fixtures f set
      home_id = coalesce((select tournament_team_id from public.tournament_standings s where s.tournament_id = p_tournament and s.rank = f.home_seed), home_id),
      away_id = coalesce((select tournament_team_id from public.tournament_standings s where s.tournament_id = p_tournament and s.rank = f.away_seed), away_id)
    where f.tournament_id = p_tournament and f.home_seed is not null and f.status = 'upcoming' and f.match_id is null;
  end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.status = 'live' and exists (select 1 from public.tournament_fixtures where tournament_id = t.id)
     and not exists (select 1 from public.tournament_fixtures where tournament_id = t.id and status <> 'completed') then
    select * into v_final from public.tournament_fixtures where tournament_id = t.id and stage = 'knockout' and next_fixture_id is null order by round desc limit 1;
    if v_final.id is not null then
      v_win := v_final.winner_id; v_run := case when v_final.home_id = v_win then v_final.away_id else v_final.home_id end;
    else
      select tournament_team_id into v_win from public.tournament_standings where tournament_id = t.id and rank = 1;
      select tournament_team_id into v_run from public.tournament_standings where tournament_id = t.id and rank = 2;
    end if;
    update public.tournaments set status = 'completed', winner_id = v_win, runner_up_id = v_run,
      player_of_tournament = (select l.player_id from private.tournament_leaders(t.id) l order by l.points desc, l.runs desc, l.name limit 1) where id = t.id;
    perform private.notify_teams(t.id, 'announcement', t.name,
      (select name from public.tournament_teams where id = v_win) || ' won the tournament.');
  end if;
end $$;

create or replace function private.match_to_fixture() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.tournament_id is null or new.status = old.status then return new; end if;
  if new.status in ('live','paused') then
    update public.tournament_fixtures set status = 'live' where match_id = new.id;
  elsif new.status = 'completed' then
    update public.tournament_fixtures set status = 'completed',
      winner_id = case new.winner_side when 'a' then new.tt_a_id when 'b' then new.tt_b_id end where match_id = new.id;
    perform private.progress_tournament(new.tournament_id);
  elsif new.status = 'cancelled' then
    -- The fixture goes back on the schedule and can be played again.
    update public.tournament_fixtures set status = 'upcoming', match_id = null where match_id = new.id;
  end if;
  return new;
end $$;
create trigger matches_fixture after update of status on public.matches for each row execute function private.match_to_fixture();

create or replace function public.award_fixture(p_id uuid, p_winner_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.tournament_fixtures;
begin
  select * into v from public.tournament_fixtures where id = p_id for update;
  if v.id is null or not private.is_organizer(v.tournament_id) then raise exception 'Only the organizer can award a fixture.' using errcode = '42501'; end if;
  if v.status <> 'upcoming' or v.match_id is not null then raise exception 'Cancel the match before awarding this fixture.' using errcode = 'P0001'; end if;
  if v.home_id is null or v.away_id is null or p_winner_id not in (v.home_id, v.away_id) then raise exception 'Pick one of the two teams.' using errcode = 'P0001'; end if;
  update public.tournament_fixtures set status = 'completed', winner_id = p_winner_id, is_walkover = true where id = p_id;
  perform private.progress_tournament(v.tournament_id);
end $$;

create or replace function public.announce(p_tournament_id uuid, p_message text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_name text;
begin
  if not private.is_organizer(p_tournament_id) then raise exception 'Only the organizer can post announcements.' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_message, ''))) not between 3 and 300 then raise exception 'Announcements need 3 to 300 characters.' using errcode = 'P0001'; end if;
  select name into v_name from public.tournaments where id = p_tournament_id;
  perform private.notify_teams(p_tournament_id, 'announcement', v_name, btrim(p_message));
end $$;

create or replace function public.get_tournament(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'tournament', to_jsonb(t), 'is_organizer', coalesce(t.organizer_id = private.me(), false),
    'player_of_tournament', (select jsonb_build_object('id', id, 'name', full_name, 'photo_url', photo_url) from public.players where id = t.player_of_tournament),
    'teams', coalesce((select jsonb_agg(to_jsonb(tt) || jsonb_build_object(
        'can_edit', private.is_organizer(t.id) or (tt.team_id is not null and private.can_manage_team(tt.team_id)),
        'code', (select code from public.teams where id = tt.team_id),
        'invitation_id', (select id from public.invitations i where i.tournament_team_id = tt.id and i.to_profile = private.me() and i.status = 'pending'),
        'players', coalesce((select jsonb_agg(jsonb_build_object('player_id', x.player_id, 'name', x.name, 'jersey_number', x.jersey_number, 'role', x.role,
            'photo_url', p.photo_url, 'is_captain', x.is_captain, 'is_vice_captain', x.is_vice_captain, 'is_keeper', x.is_keeper) order by x.created_at, x.id)
          from public.tournament_team_players x join public.players p on p.id = x.player_id where x.tournament_team_id = tt.id), '[]'::jsonb)) order by tt.created_at, tt.id)
      from public.tournament_teams tt where tt.tournament_id = t.id), '[]'::jsonb),
    'fixtures', coalesce((select jsonb_agg(to_jsonb(f) || jsonb_build_object('match', case when m.id is not null then jsonb_build_object(
          'status', m.status, 'result_text', m.result_text, 'score_a', m.score_a, 'wickets_a', m.wickets_a, 'balls_a', m.balls_a,
          'score_b', m.score_b, 'wickets_b', m.wickets_b, 'balls_b', m.balls_b) end) order by f.stage desc, f.round, f.position)
      from public.tournament_fixtures f left join public.matches m on m.id = f.match_id where f.tournament_id = t.id), '[]'::jsonb),
    'standings', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('name', tt.name, 'logo_url', tt.logo_url) order by nullif(s.rank, 0) nulls last, tt.name)
      from public.tournament_standings s join public.tournament_teams tt on tt.id = s.tournament_team_id where s.tournament_id = t.id), '[]'::jsonb))
  from public.tournaments t where t.id = p_id and private.me() is not null $$;

create or replace function public.get_tournament_leaders(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) from private.tournament_leaders(p_id) l where private.me() is not null $$;

create or replace function public.list_tournaments(p_scope text default 'mine', p_status text[] default null, p_query text default null,
  p_limit int default 20, p_offset int default 0) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select t.*, coalesce(t.organizer_id = private.me(), false) as is_organizer,
      (select count(*) from public.tournament_teams where tournament_id = t.id and status = 'accepted') as accepted_teams,
      (select name from public.tournament_teams where id = t.winner_id) as winner_name
    from public.tournaments t
    where private.me() is not null and (p_status is null or t.status = any (p_status))
      and (nullif(btrim(p_query), '') is null or t.code = upper(btrim(p_query)) or t.name ilike '%' || replace(replace(btrim(p_query), '%', '\%'), '_', '\_') || '%')
      and (p_scope = 'all' or t.organizer_id = private.me()
        or exists (select 1 from public.tournament_teams tt join public.teams tm on tm.id = tt.team_id where tt.tournament_id = t.id and tm.owner_id = private.me())
        or exists (select 1 from public.tournament_teams tt join public.tournament_team_players x on x.tournament_team_id = tt.id
          join public.players p on p.id = x.player_id where tt.tournament_id = t.id and tt.status = 'accepted' and p.profile_id = private.me()))
    order by case t.status when 'live' then 0 when 'draft' then 1 else 2 end, t.start_date desc, t.id
    limit least(p_limit, 50) offset greatest(p_offset, 0)) x $$;

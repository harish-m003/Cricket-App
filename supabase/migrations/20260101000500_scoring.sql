-- Match creation and transactional live scoring.

create or replace function private.add_match_side(p_match uuid, p_side text, p jsonb, p_count int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb; v_player uuid; i int := 0; v_row public.players; v_playing int := 0;
begin
  delete from public.match_players where match_id = p_match and side = p_side;
  if jsonb_array_length(coalesce(p, '[]'::jsonb)) > 30 then raise exception 'Too many players.' using errcode = 'P0001'; end if;
  for r in select * from jsonb_array_elements(coalesce(p, '[]'::jsonb)) loop
    v_player := nullif(r ->> 'player_id', '')::uuid;
    if v_player is null then v_player := private.manual_player(r); end if;
    select * into v_row from public.players where id = v_player;
    if v_row.id is null then raise exception 'A selected player no longer exists.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.match_players where match_id = p_match and player_id = v_player) then
      raise exception '% is selected for both teams.', v_row.full_name using errcode = 'P0001', hint = 'DUPLICATE_PLAYER';
    end if;
    insert into public.match_players (match_id, side, player_id, name, jersey_number, role, photo_url,
        is_captain, is_vice_captain, is_keeper, is_playing, position)
    values (p_match, p_side, v_player, coalesce(nullif(btrim(r ->> 'name'), ''), v_row.full_name),
      coalesce(nullif(r ->> 'jersey_number', '')::int, v_row.jersey_number), coalesce(r ->> 'role', v_row.role), v_row.photo_url,
      coalesce((r ->> 'is_captain')::boolean, false), coalesce((r ->> 'is_vice_captain')::boolean, false),
      coalesce((r ->> 'is_keeper')::boolean, false), coalesce((r ->> 'is_playing')::boolean, true), i);
    if coalesce((r ->> 'is_playing')::boolean, true) then v_playing := v_playing + 1; end if;
    i := i + 1;
  end loop;
  if v_playing > p_count then raise exception 'Pick no more than % playing players per side.', p_count using errcode = 'P0001'; end if;
end $$;

create or replace function public.create_match(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me uuid := private.require_me(); v_id uuid := (p ->> 'id')::uuid; v_format text := p ->> 'format';
  v_overs int; v_count int; v_type text := p ->> 'type';
  v_a uuid := nullif(p #>> '{side_a,team_id}', '')::uuid; v_b uuid := nullif(p #>> '{side_b,team_id}', '')::uuid;
  v_fx public.tournament_fixtures; v_t public.tournaments; v_tta public.tournament_teams; v_ttb public.tournament_teams;
  v_name_a text := btrim(p #>> '{side_a,name}'); v_name_b text := btrim(p #>> '{side_b,name}');
  v_logo_a text; v_logo_b text; r record;
begin
  -- A retried request returns the match it already created.
  if exists (select 1 from public.matches where id = v_id and created_by = v_me) then return v_id; end if;
  v_overs := case v_format when 't5' then 5 when 't10' then 10 when 't20' then 20 when 'odi' then 50 else (p ->> 'overs')::int end;
  v_count := case when v_format = 'custom' then coalesce((p ->> 'players_per_side')::int, 11) else 11 end;

  if nullif(p ->> 'fixture_id', '') is not null then
    select * into v_fx from public.tournament_fixtures where id = (p ->> 'fixture_id')::uuid for update;
    if v_fx.id is null or not private.is_organizer(v_fx.tournament_id) then
      raise exception 'Only the tournament organizer can start this fixture.' using errcode = '42501'; end if;
    if v_fx.match_id is not null then return v_fx.match_id; end if;
    if v_fx.status = 'completed' or v_fx.home_id is null or v_fx.away_id is null then
      raise exception 'This fixture is not ready to play.' using errcode = 'P0001'; end if;
    select * into v_t from public.tournaments where id = v_fx.tournament_id;
    select * into v_tta from public.tournament_teams where id = v_fx.home_id;
    select * into v_ttb from public.tournament_teams where id = v_fx.away_id;
    v_type := 'tournament'; v_overs := v_t.overs; v_count := v_t.players_per_side;
    v_format := case when v_count <> 11 then 'custom' when v_overs = 5 then 't5' when v_overs = 10 then 't10' when v_overs = 20 then 't20' when v_overs = 50 then 'odi' else 'custom' end;
    v_a := v_tta.team_id; v_b := v_ttb.team_id; v_name_a := v_tta.name; v_name_b := v_ttb.name;
    v_logo_a := v_tta.logo_url; v_logo_b := v_ttb.logo_url;
  else
    if v_type = 'tournament' then raise exception 'Start tournament matches from a fixture.' using errcode = 'P0001'; end if;
    if v_a is null or not private.can_manage_team(v_a) then
      raise exception 'Pick one of your own teams.' using errcode = '42501'; end if;
    select name, logo_url into v_name_a, v_logo_a from public.teams where id = v_a;
    if v_b is not null then
      select name, logo_url into v_name_b, v_logo_b from public.teams where id = v_b;
      if v_name_b is null then raise exception 'The opponent team no longer exists.' using errcode = 'P0001'; end if;
    end if;
  end if;
  if v_a = v_b then raise exception 'A team cannot play itself.' using errcode = 'P0001'; end if;

  insert into public.matches (id, created_by, type, format, overs, players_per_side, venue, scheduled_at,
      team_a_id, team_b_id, team_a_name, team_b_name, team_a_logo, team_b_logo, tournament_id, tt_a_id, tt_b_id)
  values (v_id, v_me, v_type, v_format, v_overs, v_count, nullif(btrim(p ->> 'venue'), ''), (p ->> 'scheduled_at')::timestamptz,
      v_a, v_b, v_name_a, v_name_b, v_logo_a, v_logo_b, v_fx.tournament_id, v_fx.home_id, v_fx.away_id);
  perform private.add_match_side(v_id, 'a', p #> '{side_a,players}', v_count);
  perform private.add_match_side(v_id, 'b', p #> '{side_b,players}', v_count);
  if v_fx.id is not null then update public.tournament_fixtures set match_id = v_id where id = v_fx.id; end if;

  for r in select distinct pr as profile from (
      select pl.profile_id as pr from public.match_players mp join public.players pl on pl.id = mp.player_id where mp.match_id = v_id
      union select owner_id from public.teams where id in (v_a, v_b)) s where pr is not null and pr <> v_me loop
    perform private.notify(r.profile, 'upcoming_match', v_name_a || ' v ' || v_name_b,
      'A match involving you has been scheduled.', jsonb_build_object('match_id', v_id));
  end loop;
  return v_id;
end $$;

create or replace function public.update_match(p_match_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.matches;
begin
  select * into v from public.matches where id = p_match_id for update;
  if v.id is null or not private.can_score(p_match_id) then raise exception 'Only the scorer can change this match.' using errcode = '42501'; end if;
  if v.status <> 'upcoming' then raise exception 'This match has already started.' using errcode = 'P0001'; end if;
  update public.matches set
    venue = case when p ? 'venue' then nullif(btrim(p ->> 'venue'), '') else venue end,
    scheduled_at = coalesce((p ->> 'scheduled_at')::timestamptz, scheduled_at), revision = revision + 1
  where id = p_match_id;
  if p ? 'side_a' then
    -- Clear both first, so a player can move between sides in one edit.
    delete from public.match_players where match_id = p_match_id and side = 'a';
  end if;
  if p ? 'side_b' then perform private.add_match_side(p_match_id, 'b', p -> 'side_b', v.players_per_side); end if;
  if p ? 'side_a' then perform private.add_match_side(p_match_id, 'a', p -> 'side_a', v.players_per_side); end if;
end $$;

create or replace function public.set_match_scorer(p_match_id uuid, p_player_id uuid, p_allowed boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_profile uuid;
begin
  if not exists (select 1 from public.matches where id = p_match_id and created_by = private.me()) then
    raise exception 'Only the match creator can choose scorers.' using errcode = '42501'; end if;
  select profile_id into v_profile from public.players where id = p_player_id;
  if v_profile is null then raise exception 'Only registered players can score.' using errcode = 'P0001'; end if;
  if p_allowed then insert into public.match_scorers values (p_match_id, v_profile) on conflict do nothing;
  else delete from public.match_scorers where match_id = p_match_id and profile_id = v_profile; end if;
end $$;

-- Rebuilds an innings and its player statistics from the event log.
create or replace function private.recompute_innings(p_innings uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.innings;
begin
  update public.innings i set runs = t.runs, wickets = t.wickets, legal_balls = t.legal, wides = t.wides,
    noballs = t.noballs, byes = t.byes, legbyes = t.legbyes
  from (select
      coalesce(sum(runs_bat + runs_extra + (delivery <> 'legal')::int) filter (where kind = 'ball'), 0) as runs,
      count(*) filter (where wicket_type is not null and wicket_type <> 'retired_hurt') as wickets,
      count(*) filter (where kind = 'ball' and delivery = 'legal') as legal,
      coalesce(sum(runs_extra + 1) filter (where delivery = 'wide'), 0) as wides,
      count(*) filter (where delivery = 'noball') as noballs,
      coalesce(sum(runs_extra) filter (where extra_kind = 'bye'), 0) as byes,
      coalesce(sum(runs_extra) filter (where extra_kind = 'legbye'), 0) as legbyes
    from public.ball_events where innings_id = p_innings) t
  where i.id = p_innings returning i.* into v;

  delete from public.batting_stats where innings_id = p_innings;
  delete from public.bowling_stats where innings_id = p_innings;
  delete from public.fielding_stats where innings_id = p_innings;

  insert into public.batting_stats (innings_id, match_player_id, match_id, player_id, position, runs, balls, fours, sixes,
      is_out, how_out, bowler_id, fielder_id, is_super_over)
  with came as (
    select id, min(ord) as ord from (
      select v.opening_striker as id, -1 as ord union all select v.opening_non_striker, 0
      union all select new_player_id, seq from public.ball_events where innings_id = p_innings and kind = 'batter_in') s group by id
  ), hit as (
    select striker_id, sum(runs_bat) as runs, count(*) filter (where delivery <> 'wide') as balls,
      count(*) filter (where runs_bat = 4 and is_boundary) as fours, count(*) filter (where runs_bat = 6 and is_boundary) as sixes
    from public.ball_events where innings_id = p_innings and kind = 'ball' group by striker_id
  ), gone as (
    select distinct on (dismissed_id) * from public.ball_events
    where innings_id = p_innings and dismissed_id is not null order by dismissed_id, seq desc
  )
  select p_innings, c.id, v.match_id, mp.player_id, row_number() over (order by c.ord),
    coalesce(h.runs, 0), coalesce(h.balls, 0), coalesce(h.fours, 0), coalesce(h.sixes, 0),
    coalesce(g.wicket_type <> 'retired_hurt', false),
    case when g.id is null then 'not_out'
      when g.wicket_type = 'retired_hurt' and exists (select 1 from public.ball_events r where r.innings_id = p_innings
        and r.kind = 'batter_in' and r.new_player_id = c.id and r.seq > g.seq) then 'not_out'
      else g.wicket_type end,
    case when g.wicket_type in ('bowled','caught','lbw','stumped','hit_wicket') then g.bowler_id end, g.fielder_id, v.is_super_over
  from came c join public.match_players mp on mp.id = c.id
  left join hit h on h.striker_id = c.id left join gone g on g.dismissed_id = c.id;

  insert into public.bowling_stats (innings_id, match_player_id, match_id, player_id, legal_balls, runs, wickets, maidens,
      wides, noballs, dots, is_super_over)
  with b as (
    select *, runs_bat + case delivery when 'wide' then 1 + runs_extra when 'noball' then 1 else 0 end as conceded
    from public.ball_events where innings_id = p_innings and kind = 'ball'
  ), maiden as (
    select (array_agg(bowler_id))[1] as bowler_id from b group by over_no
    having count(*) filter (where delivery = 'legal') = 6 and count(distinct bowler_id) = 1 and sum(conceded) = 0
  )
  select p_innings, b.bowler_id, v.match_id, mp.player_id, count(*) filter (where delivery = 'legal'), sum(conceded),
    count(*) filter (where wicket_type in ('bowled','caught','lbw','stumped','hit_wicket')),
    (select count(*) from maiden where maiden.bowler_id = b.bowler_id),
    coalesce(sum(runs_extra + 1) filter (where delivery = 'wide'), 0), count(*) filter (where delivery = 'noball'),
    count(*) filter (where delivery = 'legal' and conceded = 0), v.is_super_over
  from b join public.match_players mp on mp.id = b.bowler_id group by b.bowler_id, mp.player_id;

  insert into public.fielding_stats (innings_id, match_player_id, match_id, player_id, catches, stumpings, run_outs, is_super_over)
  select p_innings, e.fielder_id, v.match_id, mp.player_id, count(*) filter (where wicket_type = 'caught'),
    count(*) filter (where wicket_type = 'stumped'), count(*) filter (where wicket_type = 'run_out'), v.is_super_over
  from public.ball_events e join public.match_players mp on mp.id = e.fielder_id
  where e.innings_id = p_innings and wicket_type in ('caught','stumped','run_out') group by e.fielder_id, mp.player_id;

  if not v.is_super_over then
    if v.batting_side = 'a' then
      update public.matches set score_a = v.runs, wickets_a = v.wickets, balls_a = v.legal_balls where id = v.match_id;
    else
      update public.matches set score_b = v.runs, wickets_b = v.wickets, balls_b = v.legal_balls where id = v.match_id;
    end if;
  end if;
end $$;

create or replace function private.sync_conflict(p_why text) returns void language plpgsql as $$
begin
  raise exception 'The score on the server has changed: %', p_why using errcode = 'P0001', hint = 'SYNC_CONFLICT';
end $$;

create or replace function private.op_event(p_match public.matches, p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  i public.innings; e public.ball_events; v_legal int; v_over int; v_last int; v_out int; v_prev uuid; v_limit int; v_other text;
begin
  e := jsonb_populate_record(null::public.ball_events, p);
  if exists (select 1 from public.ball_events where id = e.id) then return e.innings_id; end if;
  select * into i from public.innings where id = e.innings_id and match_id = p_match.id for update;
  if i.id is null then perform private.sync_conflict('innings not found'); end if;
  if i.status <> 'live' then perform private.sync_conflict('the innings has ended'); end if;
  select coalesce(max(seq), 0) into v_last from public.ball_events where innings_id = i.id;
  if e.seq <> v_last + 1 then perform private.sync_conflict('another device has scored'); end if;

  v_other := case i.batting_side when 'a' then 'b' else 'a' end;
  if exists (select 1 from unnest(array[e.striker_id, e.non_striker_id, e.dismissed_id,
        case when e.kind = 'batter_in' then e.new_player_id end]) x
      where x is not null and not exists (select 1 from public.match_players mp
        where mp.id = x and mp.match_id = p_match.id and mp.side = i.batting_side and mp.is_playing))
    or exists (select 1 from unnest(array[e.bowler_id, case when e.kind = 'bowler' then e.new_player_id end]) x
      where x is not null and not exists (select 1 from public.match_players mp
        where mp.id = x and mp.match_id = p_match.id and mp.side = v_other and mp.is_playing))
    or (e.fielder_id is not null and not exists (select 1 from public.match_players mp
        where mp.id = e.fielder_id and mp.match_id = p_match.id and mp.side = v_other)) then
    raise exception 'That player is not in the right team for this event.' using errcode = 'P0001';
  end if;

  select count(*) filter (where kind = 'ball' and delivery = 'legal'),
         count(*) filter (where wicket_type is not null and wicket_type <> 'retired_hurt')
    into v_legal, v_out from public.ball_events where innings_id = i.id;
  v_limit := case when i.is_super_over then least(2, p_match.players_per_side - 1) else p_match.players_per_side - 1 end;
  v_over := v_legal / 6;

  if e.kind = 'ball' then
    if v_legal >= i.max_overs * 6 or v_out >= v_limit or (i.target is not null and i.runs >= i.target) then
      raise exception 'This innings is already complete.' using errcode = 'P0001';
    end if;
    if e.striker_id = e.non_striker_id then raise exception 'Striker and non-striker must differ.' using errcode = 'P0001'; end if;
    if e.dismissed_id is not null and e.dismissed_id not in (e.striker_id, e.non_striker_id) then
      raise exception 'Only a batter at the crease can be dismissed.' using errcode = 'P0001'; end if;
    if e.wicket_type in ('retired_hurt','retired_out') then
      raise exception 'Retirements are recorded between balls.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.ball_events where innings_id = i.id
        and dismissed_id in (e.striker_id, e.non_striker_id) and wicket_type <> 'retired_hurt') then
      raise exception 'A dismissed batter cannot bat again.' using errcode = 'P0001'; end if;
    if v_over > 0 then
      select bowler_id into v_prev from public.ball_events
        where innings_id = i.id and kind = 'ball' and over_no = v_over - 1 order by seq desc limit 1;
      if v_prev = e.bowler_id then raise exception 'A bowler cannot bowl two overs in a row.' using errcode = 'P0001'; end if;
    end if;
    e.over_no := v_over; e.ball_no := v_legal % 6 + 1;
  elsif e.kind = 'batter_in' then
    if exists (select 1 from public.ball_events where innings_id = i.id and dismissed_id = e.new_player_id
        and wicket_type <> 'retired_hurt') then
      raise exception 'A dismissed batter cannot bat again.' using errcode = 'P0001'; end if;
  elsif e.kind = 'retire' then
    if e.wicket_type is null or e.wicket_type not in ('retired_hurt','retired_out') then
      raise exception 'Invalid retirement.' using errcode = 'P0001'; end if;
  end if;

  insert into public.ball_events (id, match_id, innings_id, seq, kind, striker_id, non_striker_id, bowler_id, delivery,
      runs_bat, runs_extra, extra_kind, is_boundary, wicket_type, dismissed_id, fielder_id, new_player_id, on_strike,
      over_no, ball_no, scorer_id, created_at)
  values (e.id, p_match.id, i.id, e.seq, e.kind, e.striker_id, e.non_striker_id, e.bowler_id, e.delivery,
      coalesce(e.runs_bat, 0), coalesce(e.runs_extra, 0), e.extra_kind, coalesce(e.is_boundary, false), e.wicket_type,
      e.dismissed_id, e.fielder_id, e.new_player_id, e.on_strike, coalesce(e.over_no, v_over), coalesce(e.ball_no, v_legal % 6),
      private.me(), coalesce(e.created_at, now()));
  -- Keep the running total current so the target check holds within one batch.
  if e.kind = 'ball' then
    update public.innings set runs = runs + coalesce(e.runs_bat, 0) + coalesce(e.runs_extra, 0) + (e.delivery <> 'legal')::int where id = i.id;
  end if;
  return i.id;
end $$;

create or replace function private.op_start_innings(p_match public.matches, p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_prev public.innings; v_no int; v_side text; v_expected text; v_target int; v_super boolean; v_id uuid := (p ->> 'id')::uuid;
begin
  if exists (select 1 from public.innings where id = v_id) then return v_id; end if;
  select * into v_prev from public.innings where match_id = p_match.id order by number desc limit 1;
  v_no := coalesce(v_prev.number, 0) + 1;
  if (p ->> 'number')::int <> v_no then perform private.sync_conflict('innings already started'); end if;
  if v_prev.status = 'live' then raise exception 'Finish the current innings first.' using errcode = 'P0001'; end if;
  v_side := p ->> 'batting_side';
  v_super := v_no > 2;
  v_expected := case
    when v_no = 1 then case when p_match.toss_decision = 'bat' then p_match.toss_winner
                            when p_match.toss_winner = 'a' then 'b' else 'a' end
    when v_no % 2 = 0 then case v_prev.batting_side when 'a' then 'b' else 'a' end
    else v_prev.batting_side end; -- the side that batted last bats first in a Super Over
  if v_side is distinct from v_expected then raise exception 'The wrong team is batting.' using errcode = 'P0001'; end if;
  if v_super and v_no % 2 = 1 and (select count(distinct runs) from public.innings
      where match_id = p_match.id and number in (v_no - 1, v_no - 2)) <> 1 then
    raise exception 'A Super Over is only played after a tie.' using errcode = 'P0001'; end if;
  if v_no % 2 = 0 then v_target := v_prev.runs + 1; end if;
  if (select count(*) from public.match_players mp where mp.match_id = p_match.id and mp.is_playing
        and ((mp.side = v_side and mp.id in ((p ->> 'opening_striker')::uuid, (p ->> 'opening_non_striker')::uuid))
          or (mp.side <> v_side and mp.id = (p ->> 'opening_bowler')::uuid))) <> 3 then
    raise exception 'Pick two opening batters and an opening bowler from the right teams.' using errcode = 'P0001'; end if;
  insert into public.innings (id, match_id, number, batting_side, is_super_over, max_overs, target,
      opening_striker, opening_non_striker, opening_bowler)
  values (v_id, p_match.id, v_no, v_side, v_super, case when v_super then 1 else p_match.overs end, v_target,
      (p ->> 'opening_striker')::uuid, (p ->> 'opening_non_striker')::uuid, (p ->> 'opening_bowler')::uuid);
  return v_id;
end $$;

create or replace function private.finish_match(p_match_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m public.matches; i1 public.innings; i2 public.innings; s1 public.innings; s2 public.innings; v_n int;
  v_type text; v_winner text; v_text text; v_name text; v_left int; v_wkts int; v_balls int;
  v_abandon boolean := coalesce((p ->> 'abandoned')::boolean, false); r record;
begin
  select * into m from public.matches where id = p_match_id;
  select * into i1 from public.innings where match_id = m.id and number = 1;
  select * into i2 from public.innings where match_id = m.id and number = 2;
  select max(number) into v_n from public.innings where match_id = m.id;
  if v_abandon then
    if m.tournament_id is not null and exists (select 1 from public.tournament_fixtures where match_id = m.id and stage = 'knockout') then
      raise exception 'A knockout match needs a winner. Cancel it, then replay or award the fixture.' using errcode = 'P0001'; end if;
    v_type := 'no_result'; v_text := 'No result';
    update public.innings set status = 'completed', end_reason = 'abandoned' where match_id = m.id and status = 'live';
  else
    if i2.id is null or exists (select 1 from public.innings where match_id = m.id and status = 'live') then
      raise exception 'Both innings must be finished first.' using errcode = 'P0001'; end if;
    if i1.runs > i2.runs then
      v_type := 'runs'; v_winner := i1.batting_side; v_left := i1.runs - i2.runs;
    elsif i2.runs > i1.runs then
      v_type := 'wickets'; v_winner := i2.batting_side; v_left := m.players_per_side - 1 - i2.wickets;
      v_balls := i2.max_overs * 6 - i2.legal_balls;
    else
      v_type := 'tie'; v_text := 'Match tied';
      if v_n > 2 then
        if v_n % 2 = 1 then raise exception 'Finish the Super Over first.' using errcode = 'P0001'; end if;
        select * into s1 from public.innings where match_id = m.id and number = v_n - 1;
        select * into s2 from public.innings where match_id = m.id and number = v_n;
        if s1.runs <> s2.runs then
          v_type := 'super_over';
          v_winner := case when s1.runs > s2.runs then s1.batting_side else s2.batting_side end;
        end if;
      end if;
      if v_type = 'tie' and exists (select 1 from public.tournament_fixtures where match_id = m.id and stage = 'knockout') then
        raise exception 'A knockout match needs a winner. Play a Super Over.' using errcode = 'P0001', hint = 'NEEDS_WINNER'; end if;
    end if;
    v_name := case v_winner when 'a' then m.team_a_name when 'b' then m.team_b_name end;
    if v_type = 'runs' then v_text := format('%s won by %s run%s', v_name, v_left, case when v_left = 1 then '' else 's' end);
    elsif v_type = 'wickets' then
      v_text := format('%s won by %s wicket%s', v_name, v_left, case when v_left = 1 then '' else 's' end)
        || case when v_balls > 0 then format(' (%s ball%s left)', v_balls, case when v_balls = 1 then '' else 's' end) else '' end;
    elsif v_type = 'super_over' then v_text := format('Match tied, %s won the Super Over', v_name); end if;
  end if;
  update public.matches set status = 'completed', completed_at = now(), result_type = v_type, winner_side = v_winner, result_text = v_text,
    player_of_match = (select id from public.match_players where id = nullif(p ->> 'player_of_match', '')::uuid and match_id = m.id)
  where id = m.id;
  for r in select distinct pr as profile from (
      select pl.profile_id as pr from public.match_players mp join public.players pl on pl.id = mp.player_id where mp.match_id = m.id
      union select owner_id from public.teams where id in (m.team_a_id, m.team_b_id)) s where pr is not null loop
    perform private.notify(r.profile, 'match_result', m.team_a_name || ' v ' || m.team_b_name, v_text, jsonb_build_object('match_id', m.id));
  end loop;
end $$;

-- The only way to change a live score. All operations in the batch commit together or not at all,
-- each operation id is applied once, and the match row lock serialises concurrent scorers.
create or replace function public.apply_match_ops(p_match_id uuid, p_ops jsonb) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.matches; o jsonb; d jsonb; v_dirty uuid[] := '{}'; v_inn uuid; v_ids uuid[]; v_rev bigint; v_n int; v_side text; v_last int;
begin
  select * into m from public.matches where id = p_match_id for update;
  if m.id is null then raise exception 'Match not found.' using errcode = 'P0001'; end if;
  if not private.can_score(p_match_id) then raise exception 'Only an authorized scorer can score this match.' using errcode = '42501'; end if;
  if jsonb_array_length(p_ops) > 200 then raise exception 'Too many operations in one batch.' using errcode = 'P0001'; end if;

  for o in select * from jsonb_array_elements(p_ops) loop
    insert into private.match_ops (op_id, match_id) values ((o ->> 'op_id')::uuid, p_match_id) on conflict do nothing;
    if not found then continue; end if;
    d := o -> 'data';
    select * into m from public.matches where id = p_match_id;
    if m.status in ('completed','cancelled') then perform private.sync_conflict('the match is ' || m.status); end if;
    if m.status = 'upcoming' and o ->> 'type' not in ('start','cancel') then
      raise exception 'The match has not started.' using errcode = 'P0001'; end if;
    if m.status = 'paused' and o ->> 'type' not in ('resume','cancel','complete') then
      raise exception 'Resume the match first.' using errcode = 'P0001'; end if;

    case o ->> 'type'
    when 'start' then
      if m.status <> 'upcoming' then perform private.sync_conflict('the match has already started'); end if;
      foreach v_side in array array['a','b'] loop
        select count(*) into v_n from public.match_players where match_id = m.id and side = v_side and is_playing;
        if v_n <> m.players_per_side then
          raise exception '% needs exactly % playing players (has %).', case v_side when 'a' then m.team_a_name else m.team_b_name end,
            m.players_per_side, v_n using errcode = 'P0001', hint = 'XI_INCOMPLETE'; end if;
      end loop;
      update public.matches set status = 'live', started_at = now(), toss_winner = d ->> 'toss_winner', toss_decision = d ->> 'toss_decision' where id = m.id;
      if d ->> 'toss_winner' is null or d ->> 'toss_decision' is null then raise exception 'Record the toss first.' using errcode = 'P0001'; end if;
    when 'start_innings' then
      v_dirty := v_dirty || private.op_start_innings(m, d);
    when 'event' then
      v_inn := private.op_event(m, d);
      if not v_inn = any (v_dirty) then v_dirty := v_dirty || v_inn; end if;
    when 'undo' then
      v_inn := (d ->> 'innings_id')::uuid;
      select array_agg(x::uuid) into v_ids from jsonb_array_elements_text(d -> 'event_ids') x;
      if not exists (select 1 from public.innings where id = v_inn and match_id = m.id and status = 'live') then
        perform private.sync_conflict('the innings has ended'); end if;
      delete from public.ball_events where innings_id = v_inn and id = any (v_ids);
      get diagnostics v_n = row_count;
      select coalesce(max(seq), 0) into v_last from public.ball_events where innings_id = v_inn;
      if v_n <> cardinality(v_ids) or v_last <> (select count(*) from public.ball_events where innings_id = v_inn) then
        perform private.sync_conflict('only the latest ball can be undone'); end if;
      perform private.recompute_innings(v_inn);
    when 'end_innings' then
      v_inn := (d ->> 'innings_id')::uuid;
      update public.innings set status = 'completed', end_reason = d ->> 'reason' where id = v_inn and match_id = m.id and status = 'live';
      if not found then perform private.sync_conflict('the innings has ended'); end if;
      if not v_inn = any (v_dirty) then v_dirty := v_dirty || v_inn; end if;
    when 'pause' then update public.matches set status = 'paused' where id = m.id;
    when 'resume' then update public.matches set status = 'live' where id = m.id;
    when 'cancel' then update public.matches set status = 'cancelled', completed_at = now() where id = m.id;
    when 'complete' then
      foreach v_inn in array v_dirty loop perform private.recompute_innings(v_inn); end loop;
      v_dirty := '{}';
      perform private.finish_match(m.id, d);
    else raise exception 'Unknown operation.' using errcode = 'P0001';
    end case;
  end loop;

  foreach v_inn in array v_dirty loop perform private.recompute_innings(v_inn); end loop;
  update public.matches set revision = revision + 1 where id = p_match_id returning revision into v_rev;
  return v_rev;
end $$;

create or replace function public.get_match(p_match_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'match', to_jsonb(m), 'can_score', private.can_score(m.id), 'is_creator', coalesce(m.created_by = private.me(), false),
    'is_knockout', exists (select 1 from public.tournament_fixtures f where f.match_id = m.id and f.stage = 'knockout'),
    'tournament_name', (select name from public.tournaments where id = m.tournament_id),
    'scorers', coalesce((select jsonb_agg(p.id) from public.match_scorers s join public.players p on p.profile_id = s.profile_id where s.match_id = m.id), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(to_jsonb(mp) || jsonb_build_object('registered', pl.profile_id is not null) order by mp.side, mp.position)
      from public.match_players mp left join public.players pl on pl.id = mp.player_id where mp.match_id = m.id), '[]'::jsonb),
    'innings', coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object('events',
        coalesce((select jsonb_agg(to_jsonb(e) - 'scorer_id' order by e.seq) from public.ball_events e where e.innings_id = i.id), '[]'::jsonb)) order by i.number)
      from public.innings i where i.match_id = m.id), '[]'::jsonb))
  from public.matches m where m.id = p_match_id and private.me() is not null $$;

create or replace function public.list_matches(
  p_scope text default 'mine', p_status text[] default null, p_type text default null, p_query text default null,
  p_team uuid default null, p_tournament uuid default null, p_limit int default 20, p_offset int default 0)
returns setof public.matches
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select private.me() as id, (select id from public.players where profile_id = private.me()) as player)
  select m.* from public.matches m, me
  where me.id is not null
    and (p_status is null or m.status = any (p_status))
    and (p_type is null or m.type = p_type)
    and (p_team is null or p_team in (m.team_a_id, m.team_b_id))
    and (p_tournament is null or m.tournament_id = p_tournament)
    and (nullif(btrim(p_query), '') is null or m.code = upper(btrim(p_query))
      or concat_ws(' ', m.team_a_name, m.team_b_name, m.venue) ilike '%' || replace(replace(btrim(p_query), '%', '\%'), '_', '\_') || '%')
    and (p_scope = 'all' or m.created_by = me.id
      or exists (select 1 from public.match_scorers s where s.match_id = m.id and s.profile_id = me.id)
      or exists (select 1 from public.match_players mp where mp.match_id = m.id and mp.player_id = me.player)
      or exists (select 1 from public.teams t where t.owner_id = me.id and t.id in (m.team_a_id, m.team_b_id)))
  order by case m.status when 'live' then 0 when 'paused' then 1 when 'upcoming' then 2 else 3 end,
    case when m.status = 'upcoming' then m.scheduled_at end asc,
    coalesce(m.completed_at, m.scheduled_at) desc, m.id
  limit least(p_limit, 50) offset greatest(p_offset, 0) $$;

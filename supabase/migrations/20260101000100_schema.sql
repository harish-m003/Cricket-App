-- Tables, constraints and indexes.
create schema if not exists extensions;
create schema if not exists private;
create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------- people
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  -- Separate from the primary key so an account can move to another device.
  user_id uuid unique references auth.users(id) on delete set null,
  player_code text not null unique,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 60),
  nickname text check (char_length(nickname) <= 30),
  jersey_number int check (jersey_number between 0 and 999),
  photo_url text check (char_length(photo_url) <= 500),
  role text not null check (role in ('batter','bowler','all_rounder','wicketkeeper')),
  batting_style text check (batting_style in ('right','left')),
  bowling_style text check (char_length(bowling_style) <= 40),
  is_searchable boolean not null default true,
  show_stats boolean not null default true,
  notification_prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Everyone who can appear in a team: registered users and manually added people.
create table public.players (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  player_code text not null unique,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 60),
  nickname text,
  jersey_number int check (jersey_number between 0 and 999),
  photo_url text,
  role text not null default 'batter' check (role in ('batter','bowler','all_rounder','wicketkeeper')),
  batting_style text,
  bowling_style text,
  is_searchable boolean not null default true,
  show_stats boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index players_name_trgm on public.players using gin (full_name extensions.gin_trgm_ops);
create index players_nick_trgm on public.players using gin (nickname extensions.gin_trgm_ops);
create index players_created_by on public.players (created_by);

create table public.recovery_codes (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  code_hash bytea not null unique,
  created_at timestamptz not null default now()
);

create table public.push_tokens (
  token text primary key check (char_length(token) <= 200),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  platform text,
  updated_at timestamptz not null default now()
);
create index push_tokens_profile on public.push_tokens (profile_id);

-- ---------------------------------------------------------------- teams
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  code text not null unique,
  name text not null check (char_length(btrim(name)) between 2 and 50),
  logo_url text check (char_length(logo_url) <= 500),
  location text check (char_length(location) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index teams_owner on public.teams (owner_id);
create index teams_name_trgm on public.teams using gin (name extensions.gin_trgm_ops);

create table public.team_players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  squad text not null default 'reserve' check (squad in ('xi','reserve')),
  -- Team-specific overrides; the player's own profile is never touched.
  display_name text check (char_length(display_name) between 2 and 60),
  jersey_number int check (jersey_number between 0 and 999),
  role text check (role in ('batter','bowler','all_rounder','wicketkeeper')),
  is_captain boolean not null default false,
  is_vice_captain boolean not null default false,
  is_keeper boolean not null default false,
  is_manager boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, player_id),
  check (not (is_captain and is_vice_captain))
);
create index team_players_player on public.team_players (player_id);
create unique index team_one_captain on public.team_players (team_id) where is_captain;
create unique index team_one_vice on public.team_players (team_id) where is_vice_captain;
create unique index team_one_keeper on public.team_players (team_id) where is_keeper;

-- ---------------------------------------------------------------- tournaments
create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid references public.profiles(id) on delete set null,
  code text not null unique,
  name text not null check (char_length(btrim(name)) between 3 and 60),
  logo_url text check (char_length(logo_url) <= 500),
  organizer_name text not null check (char_length(organizer_name) between 2 and 60),
  venue text check (char_length(venue) <= 100),
  start_date date not null,
  end_date date not null,
  team_count int not null check (team_count between 2 and 32),
  overs int not null check (overs between 1 and 50),
  players_per_side int not null default 11 check (players_per_side between 2 and 11),
  format text not null check (format in ('league','knockout','league_knockout','round_robin')),
  legs int not null default 1 check (legs in (1, 2)),
  qualifiers int not null default 4 check (qualifiers in (2, 4, 8)),
  rules text check (char_length(rules) <= 4000),
  status text not null default 'draft' check (status in ('draft','live','completed','cancelled')),
  winner_id uuid,
  runner_up_id uuid,
  player_of_tournament uuid references public.players(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index tournaments_organizer on public.tournaments (organizer_id);
create index tournaments_name_trgm on public.tournaments using gin (name extensions.gin_trgm_ops);

create table public.tournament_teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 50),
  logo_url text,
  status text not null default 'accepted' check (status in ('invited','requested','accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tournament_id, team_id)
);
create unique index tournament_team_name on public.tournament_teams (tournament_id, lower(btrim(name)));
create index tournament_teams_team on public.tournament_teams (team_id);
alter table public.tournaments
  add foreign key (winner_id) references public.tournament_teams(id) on delete set null,
  add foreign key (runner_up_id) references public.tournament_teams(id) on delete set null;

create table public.tournament_team_players (
  id uuid primary key default gen_random_uuid(),
  tournament_team_id uuid not null references public.tournament_teams(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  jersey_number int,
  role text not null default 'batter',
  is_captain boolean not null default false,
  is_vice_captain boolean not null default false,
  is_keeper boolean not null default false,
  created_at timestamptz not null default now(),
  unique (tournament_team_id, player_id)
);
create index ttp_player on public.tournament_team_players (player_id);

-- ---------------------------------------------------------------- matches
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  type text not null check (type in ('friendly','practice','tournament')),
  format text not null check (format in ('t5','t10','t20','odi','custom')),
  overs int not null check (overs between 1 and 50),
  players_per_side int not null default 11 check (players_per_side between 2 and 11),
  venue text check (char_length(venue) <= 100),
  scheduled_at timestamptz not null,
  status text not null default 'upcoming'
    check (status in ('upcoming','live','paused','completed','cancelled')),
  -- Names and logos are snapshots, so history survives team deletion.
  team_a_id uuid references public.teams(id) on delete set null,
  team_b_id uuid references public.teams(id) on delete set null,
  team_a_name text not null check (char_length(btrim(team_a_name)) between 2 and 50),
  team_b_name text not null check (char_length(btrim(team_b_name)) between 2 and 50),
  team_a_logo text,
  team_b_logo text,
  tournament_id uuid references public.tournaments(id) on delete set null,
  tt_a_id uuid references public.tournament_teams(id) on delete set null,
  tt_b_id uuid references public.tournament_teams(id) on delete set null,
  toss_winner text check (toss_winner in ('a','b')),
  toss_decision text check (toss_decision in ('bat','bowl')),
  score_a int, wickets_a int, balls_a int,
  score_b int, wickets_b int, balls_b int,
  result_type text check (result_type in ('runs','wickets','super_over','tie','no_result','awarded')),
  winner_side text check (winner_side in ('a','b')),
  result_text text,
  player_of_match uuid,
  revision bigint not null default 0,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (team_a_id is null or team_a_id <> team_b_id)
);
create index matches_status_time on public.matches (status, scheduled_at desc);
create index matches_created_by on public.matches (created_by);
create index matches_team_a on public.matches (team_a_id);
create index matches_team_b on public.matches (team_b_id);
create index matches_tournament on public.matches (tournament_id);

create table public.match_scorers (
  match_id uuid not null references public.matches(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (match_id, profile_id)
);

create table public.match_players (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  side text not null check (side in ('a','b')),
  player_id uuid references public.players(id) on delete set null,
  name text not null,
  jersey_number int,
  role text not null default 'batter',
  photo_url text,
  is_captain boolean not null default false,
  is_vice_captain boolean not null default false,
  is_keeper boolean not null default false,
  is_playing boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (match_id, player_id)
);
create index match_players_player on public.match_players (player_id);
alter table public.matches
  add foreign key (player_of_match) references public.match_players(id) on delete set null;

create table public.innings (
  id uuid primary key,
  match_id uuid not null references public.matches(id) on delete cascade,
  number int not null check (number between 1 and 20),
  batting_side text not null check (batting_side in ('a','b')),
  is_super_over boolean not null default false,
  max_overs int not null check (max_overs between 1 and 50),
  target int,
  opening_striker uuid not null references public.match_players(id),
  opening_non_striker uuid not null references public.match_players(id),
  opening_bowler uuid not null references public.match_players(id),
  status text not null default 'live' check (status in ('live','completed')),
  end_reason text check (end_reason in ('all_out','overs','target','declared','abandoned')),
  runs int not null default 0,
  wickets int not null default 0,
  legal_balls int not null default 0,
  wides int not null default 0,
  noballs int not null default 0,
  byes int not null default 0,
  legbyes int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, number),
  check (opening_striker <> opening_non_striker)
);

-- Append-only log of an innings. Ids are generated on the scorer's device,
-- so resending the same event can never score it twice.
create table public.ball_events (
  id uuid primary key,
  match_id uuid not null references public.matches(id) on delete cascade,
  innings_id uuid not null references public.innings(id) on delete cascade,
  seq int not null check (seq > 0),
  kind text not null check (kind in ('ball','retire','batter_in','bowler','swap')),
  striker_id uuid references public.match_players(id),
  non_striker_id uuid references public.match_players(id),
  bowler_id uuid references public.match_players(id),
  delivery text check (delivery in ('legal','wide','noball')),
  runs_bat int not null default 0 check (runs_bat between 0 and 6),
  runs_extra int not null default 0 check (runs_extra between 0 and 6),
  extra_kind text check (extra_kind in ('bye','legbye')),
  is_boundary boolean not null default false,
  wicket_type text check (wicket_type in
    ('bowled','caught','lbw','run_out','stumped','hit_wicket','retired_hurt','retired_out')),
  dismissed_id uuid references public.match_players(id),
  fielder_id uuid references public.match_players(id),
  new_player_id uuid references public.match_players(id),
  on_strike boolean,
  over_no int,
  ball_no int,
  scorer_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (innings_id, seq),
  check (kind <> 'ball' or (delivery is not null and striker_id is not null
         and non_striker_id is not null and bowler_id is not null)),
  check ((wicket_type is null) = (dismissed_id is null)),
  check (kind not in ('batter_in','bowler') or new_player_id is not null),
  check (delivery is distinct from 'wide' or (runs_bat = 0 and extra_kind is null)),
  check (delivery is distinct from 'legal' or runs_extra = 0 or extra_kind is not null),
  check (extra_kind is null or runs_bat = 0),
  check (delivery is distinct from 'wide' or wicket_type is null
         or wicket_type in ('stumped','run_out','hit_wicket')),
  check (delivery is distinct from 'noball' or wicket_type is null or wicket_type = 'run_out')
);
create index ball_events_match on public.ball_events (match_id);

create table private.match_ops (
  op_id uuid primary key,
  match_id uuid not null references public.matches(id) on delete cascade,
  applied_at timestamptz not null default now()
);
create index match_ops_match on private.match_ops (match_id);

create table public.batting_stats (
  innings_id uuid not null references public.innings(id) on delete cascade,
  match_player_id uuid not null references public.match_players(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid references public.players(id) on delete set null,
  position int not null,
  runs int not null, balls int not null, fours int not null, sixes int not null,
  is_out boolean not null,
  how_out text not null,
  bowler_id uuid, fielder_id uuid,
  is_super_over boolean not null default false,
  primary key (innings_id, match_player_id)
);
create index batting_stats_player on public.batting_stats (player_id);
create index batting_stats_match on public.batting_stats (match_id);

create table public.bowling_stats (
  innings_id uuid not null references public.innings(id) on delete cascade,
  match_player_id uuid not null references public.match_players(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid references public.players(id) on delete set null,
  legal_balls int not null, runs int not null, wickets int not null,
  maidens int not null, wides int not null, noballs int not null, dots int not null,
  is_super_over boolean not null default false,
  primary key (innings_id, match_player_id)
);
create index bowling_stats_player on public.bowling_stats (player_id);
create index bowling_stats_match on public.bowling_stats (match_id);

create table public.fielding_stats (
  innings_id uuid not null references public.innings(id) on delete cascade,
  match_player_id uuid not null references public.match_players(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid references public.players(id) on delete set null,
  catches int not null, stumpings int not null, run_outs int not null,
  is_super_over boolean not null default false,
  primary key (innings_id, match_player_id)
);
create index fielding_stats_player on public.fielding_stats (player_id);
create index fielding_stats_match on public.fielding_stats (match_id);

create table public.tournament_fixtures (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  stage text not null check (stage in ('league','knockout')),
  round int not null check (round > 0),
  label text not null check (char_length(label) <= 40),
  position int not null default 0,
  home_id uuid references public.tournament_teams(id) on delete set null,
  away_id uuid references public.tournament_teams(id) on delete set null,
  home_seed int, away_seed int,
  next_fixture_id uuid references public.tournament_fixtures(id)
    on delete set null deferrable initially deferred,
  next_slot text check (next_slot in ('home','away')),
  scheduled_at timestamptz,
  venue text check (char_length(venue) <= 100),
  match_id uuid unique references public.matches(id) on delete set null,
  status text not null default 'upcoming' check (status in ('upcoming','live','completed')),
  winner_id uuid references public.tournament_teams(id) on delete set null,
  is_walkover boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (home_id is null or home_id <> away_id)
);
create index fixtures_tournament on public.tournament_fixtures (tournament_id, stage, round, position);

create table public.tournament_standings (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  tournament_team_id uuid not null references public.tournament_teams(id) on delete cascade,
  played int not null default 0, won int not null default 0, lost int not null default 0,
  tied int not null default 0, no_result int not null default 0, points int not null default 0,
  runs_for int not null default 0, balls_for int not null default 0,
  runs_against int not null default 0, balls_against int not null default 0,
  nrr numeric(8,3) not null default 0,
  rank int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (tournament_id, tournament_team_id)
);

-- ---------------------------------------------------------------- messages
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('tournament_invite','tournament_request')),
  from_profile uuid references public.profiles(id) on delete cascade,
  to_profile uuid not null references public.profiles(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  tournament_team_id uuid not null references public.tournament_teams(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tournament_team_id)
);
create index invitations_to on public.invitations (to_profile, status);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in
    ('upcoming_match','team_invitation','tournament_invitation','match_result','fixture_update','announcement')),
  title text not null,
  body text not null,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_inbox on public.notifications (profile_id, created_at desc);

-- Identity helpers, id generation, triggers and core limits.
create or replace function private.me() returns uuid
language sql stable security definer set search_path = public, pg_temp as
$$ select id from public.profiles where user_id = auth.uid() $$;

create or replace function private.require_me() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v uuid := private.me();
begin
  if v is null then raise exception 'Set up your player profile first.' using errcode = '42501'; end if;
  return v;
end $$;

-- Short ids people can read out loud: no 0/O, 1/I/L.
create or replace function private.new_code(p_prefix text, p_len int default 6) returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  bytes bytea := sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
  out text := '';
begin
  for i in 0 .. p_len - 1 loop
    out := out || substr(alphabet, get_byte(bytes, i) % 31 + 1, 1);
  end loop;
  return p_prefix || out;
end $$;

create or replace function private.assign_code() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v text; taken boolean;
begin
  loop
    v := private.new_code(tg_argv[0]);
    if tg_table_name = 'profiles' then
      select exists (select 1 from public.players where player_code = v)
          or exists (select 1 from public.profiles where player_code = v) into taken;
    elsif tg_table_name = 'players' then
      -- Rows mirrored from a profile keep that profile's Player ID.
      if new.profile_id is not null then return new; end if;
      select exists (select 1 from public.players where player_code = v)
          or exists (select 1 from public.profiles where player_code = v) into taken;
    else
      execute format('select exists (select 1 from public.%I where code = $1)', tg_table_name) into taken using v;
    end if;
    exit when not taken;
  end loop;
  if tg_table_name in ('profiles','players') then new.player_code := v; else new.code := v; end if;
  return new;
end $$;

create trigger profiles_code before insert on public.profiles for each row execute function private.assign_code('PL-');
create trigger players_code before insert on public.players for each row execute function private.assign_code('PL-');
create trigger teams_code before insert on public.teams for each row execute function private.assign_code('TM-');
create trigger matches_code before insert on public.matches for each row execute function private.assign_code('MT-');
create trigger tournaments_code before insert on public.tournaments for each row execute function private.assign_code('TR-');

create or replace function private.touch() returns trigger language plpgsql as
$$ begin new.updated_at := now(); return new; end $$;
do $$
declare t text;
begin
  foreach t in array array['profiles','players','teams','team_players','tournaments','tournament_teams',
    'matches','innings','tournament_fixtures','invitations'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.touch()', t || '_touch', t);
  end loop;
end $$;

-- A profile is mirrored into players, which is what teams and scorecards use.
create or replace function private.mirror_profile() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.players (profile_id, created_by, player_code, full_name, nickname, jersey_number,
      photo_url, role, batting_style, bowling_style, is_searchable, show_stats)
  values (new.id, new.id, new.player_code, btrim(new.full_name), new.nickname, new.jersey_number,
      new.photo_url, new.role, new.batting_style, new.bowling_style, new.is_searchable, new.show_stats)
  on conflict (profile_id) do update set
    full_name = excluded.full_name, nickname = excluded.nickname, jersey_number = excluded.jersey_number,
    photo_url = excluded.photo_url, role = excluded.role, batting_style = excluded.batting_style,
    bowling_style = excluded.bowling_style, is_searchable = excluded.is_searchable, show_stats = excluded.show_stats;
  return new;
end $$;
create trigger profiles_mirror after insert or update on public.profiles
  for each row execute function private.mirror_profile();

-- Maximum three teams. The lock stops two simultaneous requests both passing the count.
create or replace function private.limit_teams() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.owner_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('teams:' || new.owner_id::text, 0));
  if (select count(*) from public.teams where owner_id = new.owner_id) >= 3 then
    raise exception 'You can create a maximum of 3 teams.' using errcode = 'P0001', hint = 'TEAM_LIMIT';
  end if;
  return new;
end $$;
create trigger teams_limit before insert or update of owner_id on public.teams
  for each row execute function private.limit_teams();

create or replace function private.limit_squad() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('squad:' || new.team_id::text, 0));
  if new.squad = 'xi' and (select count(*) from public.team_players
      where team_id = new.team_id and squad = 'xi' and id <> new.id) >= 11 then
    raise exception 'The playing XI already has 11 players.' using errcode = 'P0001', hint = 'XI_FULL';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.team_players where team_id = new.team_id) >= 30 then
    raise exception 'A team can have at most 30 players.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger team_players_limit before insert or update of squad, team_id on public.team_players
  for each row execute function private.limit_squad();

-- ---------------------------------------------------------------- authorization
create or replace function private.can_manage_team(p_team uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.teams t where t.id = p_team and t.owner_id = private.me())
      or exists (select 1 from public.team_players tp join public.players p on p.id = tp.player_id
                 where tp.team_id = p_team and tp.is_manager and p.profile_id = private.me()) $$;

create or replace function private.is_organizer(p_tournament uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.tournaments where id = p_tournament and organizer_id = private.me()) $$;

create or replace function private.can_score(p_match uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.matches m where m.id = p_match and m.created_by = private.me())
      or exists (select 1 from public.match_scorers s where s.match_id = p_match and s.profile_id = private.me())
      or exists (select 1 from public.matches m join public.tournaments t on t.id = m.tournament_id
                 where m.id = p_match and t.organizer_id = private.me()) $$;

create or replace function private.notify(p_profile uuid, p_type text, p_title text, p_body text, p_data jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.notifications (profile_id, type, title, body, data)
  select p.id, p_type, p_title, p_body, coalesce(p_data, '{}'::jsonb) from public.profiles p
  where p.id = p_profile and coalesce((p.notification_prefs ->> p_type)::boolean, true) $$;

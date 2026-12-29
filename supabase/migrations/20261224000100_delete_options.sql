-- Deleting accounts, matches and tournaments for real, and leaving nothing dangling behind them.
-- Safe to run more than once.

-- Devices a profile has been moved from. Their photo folders and sign-ins belong to the same person.
create table if not exists private.former_users (
  user_id uuid primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade
);
create index if not exists former_users_profile on private.former_users (profile_id);
alter table private.former_users enable row level security;
revoke all on private.former_users from public, anon, authenticated;

-- ---------------------------------------------------------------- tidy up after a delete
-- People typed in by hand exist only for a team, a match or a tournament. Once nothing uses them, they go too.
create or replace function private.drop_unused_players(p_ids uuid[]) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from public.players p
  where p.id = any (p_ids) and p.profile_id is null
    and not exists (select 1 from public.team_players x where x.player_id = p.id)
    and not exists (select 1 from public.match_players x where x.player_id = p.id)
    and not exists (select 1 from public.tournament_team_players x where x.player_id = p.id) $$;

create or replace function private.after_roster_delete() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.drop_unused_players(array[old.player_id]);
  return null;
end $$;
drop trigger if exists team_players_cleanup on public.team_players;
create trigger team_players_cleanup after delete on public.team_players
  for each row execute function private.after_roster_delete();
drop trigger if exists tournament_players_cleanup on public.tournament_team_players;
create trigger tournament_players_cleanup after delete on public.tournament_team_players
  for each row execute function private.after_roster_delete();

-- Old scorecards keep a team's name, but not a link to a photo that no longer exists.
create or replace function private.sync_team_logo() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_logo text := case when tg_op = 'DELETE' then null else new.logo_url end;
begin
  update public.matches set team_a_logo = v_logo where team_a_id = old.id and team_a_logo is distinct from v_logo;
  update public.matches set team_b_logo = v_logo where team_b_id = old.id and team_b_logo is distinct from v_logo;
  update public.tournament_teams set logo_url = v_logo where team_id = old.id and logo_url is distinct from v_logo;
  if tg_op = 'DELETE' then
    delete from public.notifications where data ->> 'team_id' = old.id::text;
    return old;
  end if;
  return new;
end $$;
drop trigger if exists teams_logo_changed on public.teams;
create trigger teams_logo_changed after update of logo_url on public.teams
  for each row when (old.logo_url is distinct from new.logo_url) execute function private.sync_team_logo();
drop trigger if exists teams_deleted on public.teams;
create trigger teams_deleted before delete on public.teams for each row execute function private.sync_team_logo();

create or replace function private.sync_player_photo() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.match_players set photo_url = new.photo_url where player_id = new.id;
  return new;
end $$;
drop trigger if exists players_photo_changed on public.players;
create trigger players_photo_changed after update of photo_url on public.players
  for each row when (old.photo_url is distinct from new.photo_url) execute function private.sync_player_photo();

-- Notifications that would open something that is gone.
create or replace function private.drop_notifications() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.notifications where data ->> tg_argv[0] = old.id::text;
  return null;
end $$;
drop trigger if exists matches_deleted on public.matches;
create trigger matches_deleted after delete on public.matches for each row execute function private.drop_notifications('match_id');
drop trigger if exists tournaments_deleted on public.tournaments;
create trigger tournaments_deleted after delete on public.tournaments for each row execute function private.drop_notifications('tournament_id');
create index if not exists notifications_match on public.notifications ((data ->> 'match_id'));
create index if not exists notifications_team on public.notifications ((data ->> 'team_id'));
create index if not exists notifications_tournament on public.notifications ((data ->> 'tournament_id'));

-- ---------------------------------------------------------------- matches
create or replace function private.remove_match(p_match uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_players uuid[];
begin
  select array_agg(player_id) into v_players from public.match_players where match_id = p_match and player_id is not null;
  delete from public.matches where id = p_match; -- players, innings, balls and statistics go with it
  perform private.drop_unused_players(coalesce(v_players, '{}'));
end $$;

create or replace function public.delete_match(p_match_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match_id for update;
  if m.id is null then return; end if; -- already deleted
  if m.created_by is distinct from private.require_me() and not coalesce(private.is_organizer(m.tournament_id), false) then
    raise exception 'Only the person who created this match can delete it.' using errcode = '42501'; end if;
  if m.tournament_id is not null and m.status in ('live','paused','completed') then
    raise exception 'This match counts towards a tournament. Delete the tournament to remove it.' using errcode = 'P0001'; end if;
  perform private.remove_match(m.id);
end $$;

-- ---------------------------------------------------------------- tournaments
create or replace function private.remove_tournament(p_tournament uuid, p_all_matches boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v uuid;
begin
  -- Unfinished matches make no sense without the tournament. Finished ones are part of players' records.
  for v in select id from public.matches where tournament_id = p_tournament and (p_all_matches or status <> 'completed') loop
    perform private.remove_match(v);
  end loop;
  delete from public.tournaments where id = p_tournament;
end $$;

create or replace function public.delete_tournament(p_id uuid, p_delete_matches boolean default false) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from public.tournaments where id = p_id for update;
  if not found then return; end if;
  if not private.is_organizer(p_id) then raise exception 'Only the organizer can delete this tournament.' using errcode = '42501'; end if;
  perform private.remove_tournament(p_id, coalesce(p_delete_matches, false));
end $$;

-- ---------------------------------------------------------------- accounts
/* Removes a person completely. The exception is a finished match that other registered people played in
   or whose team belongs to someone else: that is their record too, so it stays with this person's name,
   number and photo taken out. */
create or replace function private.erase_profile(p_profile uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v uuid; v_player uuid;
begin
  select id into v_player from public.players where profile_id = p_profile;
  for v in select id from public.tournaments where organizer_id = p_profile loop
    perform private.remove_tournament(v, false);
  end loop;
  for v in select m.id from public.matches m where m.created_by = p_profile and not (m.status = 'completed' and (
      exists (select 1 from public.match_players mp join public.players p on p.id = mp.player_id
              where mp.match_id = m.id and mp.is_playing and p.profile_id is not null and p.profile_id <> p_profile)
      or exists (select 1 from public.teams t where t.id in (m.team_a_id, m.team_b_id) and t.owner_id <> p_profile))) loop
    perform private.remove_match(v);
  end loop;
  delete from public.teams where owner_id = p_profile;
  update public.match_players set name = 'Deleted player', jersey_number = null, photo_url = null where player_id = v_player;
  delete from public.players where id = v_player;
  perform private.drop_unused_players(array(select id from public.players where created_by = p_profile));
  delete from public.profiles where id = p_profile; -- inbox, invitations, recovery code and push tokens go with it
end $$;

create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.require_me(); v_users uuid[];
begin
  select array_agg(user_id) || auth.uid() into v_users from private.former_users where profile_id = v_me;
  perform private.erase_profile(v_me);
  delete from auth.users where id = any (coalesce(v_users, array[auth.uid()]));
end $$;

/** Photo folders to empty before deleting an account: this device's, and any it was recovered from. */
create or replace function public.my_media_folders() returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select array_agg(id::text) from (
    select auth.uid() as id where auth.uid() is not null
    union select user_id from private.former_users where profile_id = private.me()) s $$;

-- Recovering an account now remembers the old device, and removes the empty profile it replaces.
create or replace function public.recover_account(p_code text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_target uuid; v_current uuid := private.me(); v_uid uuid := auth.uid(); v_old uuid;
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
    perform private.erase_profile(v_current);
  end if;
  select user_id into v_old from public.profiles where id = v_target;
  if v_old is not null then
    insert into private.former_users (user_id, profile_id) values (v_old, v_target)
    on conflict (user_id) do update set profile_id = excluded.profile_id;
  end if;
  delete from private.former_users where user_id = v_uid;
  update public.profiles set user_id = v_uid where id = v_target;
  delete from public.push_tokens where profile_id = v_target;
  return v_target;
end $$;

-- ---------------------------------------------------------------- photos
create or replace function private.owns_folder(p_folder text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_folder = auth.uid()::text
      or exists (select 1 from private.former_users f where f.user_id::text = p_folder and f.profile_id = private.me()) $$;
drop policy if exists "media read own folder" on storage.objects;
create policy "media read own folder" on storage.objects for select to authenticated
  using (bucket_id = 'media' and private.owns_folder((storage.foldername(name))[1]));
drop policy if exists "media delete own folder" on storage.objects;
create policy "media delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and private.owns_folder((storage.foldername(name))[1]));

-- ---------------------------------------------------------------- permissions
-- New functions are callable by everyone unless told otherwise.
revoke execute on function
  private.drop_unused_players(uuid[]), private.after_roster_delete(), private.sync_team_logo(), private.sync_player_photo(),
  private.drop_notifications(), private.remove_match(uuid), private.remove_tournament(uuid, boolean), private.erase_profile(uuid),
  private.owns_folder(text), public.delete_match(uuid), public.delete_tournament(uuid, boolean), public.delete_account(),
  public.my_media_folders(), public.recover_account(text)
from public, anon, authenticated;
grant execute on function
  public.delete_match(uuid), public.delete_tournament(uuid, boolean), public.delete_account(), public.my_media_folders(),
  public.recover_account(text), private.owns_folder(text)
to authenticated;
-- Tell the API about the new functions straight away.
notify pgrst, 'reload schema';

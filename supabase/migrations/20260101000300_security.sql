-- Row Level Security. Anonymous sign-ins use the "authenticated" role;
-- the bare "anon" role (no session) gets nothing.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

grant usage on schema public, private to authenticated;
revoke all on all tables in schema private from anon, authenticated;
alter table private.match_ops enable row level security;

-- Sporting records are public to app users; nobody can write them directly.
do $$
declare t text;
begin
  foreach t in array array['teams','team_players','matches','match_players','match_scorers','innings','ball_events',
    'batting_stats','bowling_stats','fielding_stats','tournaments','tournament_teams',
    'tournament_team_players','tournament_fixtures','tournament_standings'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "read %1$s" on public.%1$I for select to authenticated using (true)', t);
  end loop;
end $$;

-- profiles: only your own row, only the editable columns.
grant select on public.profiles to authenticated;
grant insert (user_id, full_name, nickname, jersey_number, photo_url, role, batting_style, bowling_style) on public.profiles to authenticated;
grant update (full_name, nickname, jersey_number, photo_url, role, batting_style, bowling_style,
  is_searchable, show_stats, notification_prefs) on public.profiles to authenticated;
create policy "own profile read" on public.profiles for select to authenticated using (user_id = (select auth.uid()));
create policy "own profile create" on public.profiles for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- players: hidden players are visible only where they already appear in a team.
grant select on public.players to authenticated;
create policy "read players" on public.players for select to authenticated using (
  is_searchable or profile_id = (select private.me()) or created_by = (select private.me())
  or exists (select 1 from public.team_players tp where tp.player_id = players.id));

grant insert (id, owner_id, name, logo_url, location) on public.teams to authenticated;
grant update (name, logo_url, location) on public.teams to authenticated;
grant delete on public.teams to authenticated;
create policy "create own team" on public.teams for insert to authenticated with check (owner_id = (select private.me()));
create policy "edit managed team" on public.teams for update to authenticated
  using (private.can_manage_team(id)) with check (private.can_manage_team(id));
create policy "delete own team" on public.teams for delete to authenticated using (owner_id = (select private.me()));

grant delete on public.team_players to authenticated;
create policy "remove players" on public.team_players for delete to authenticated using (private.can_manage_team(team_id));

grant insert (id, organizer_id, name, logo_url, organizer_name, venue, start_date, end_date, team_count, overs,
  players_per_side, format, legs, qualifiers, rules) on public.tournaments to authenticated;
grant update (name, logo_url, organizer_name, venue, start_date, end_date, rules, player_of_tournament) on public.tournaments to authenticated;
grant delete on public.tournaments to authenticated;
create policy "create own tournament" on public.tournaments for insert to authenticated with check (organizer_id = (select private.me()));
create policy "edit own tournament" on public.tournaments for update to authenticated
  using (organizer_id = (select private.me())) with check (organizer_id = (select private.me()));
create policy "delete own tournament" on public.tournaments for delete to authenticated
  using (organizer_id = (select private.me()) and status = 'draft');

grant select on public.invitations to authenticated;
create policy "own invitations" on public.invitations for select to authenticated
  using ((select private.me()) in (to_profile, from_profile));

grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy "own notifications" on public.notifications for select to authenticated using (profile_id = (select private.me()));
create policy "mark own notifications" on public.notifications for update to authenticated
  using (profile_id = (select private.me())) with check (profile_id = (select private.me()));
create policy "delete own notifications" on public.notifications for delete to authenticated using (profile_id = (select private.me()));

-- push_tokens and recovery_codes have no policies: only the functions below touch them.

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Every user can only write inside a folder named after their own user id.
create policy "media upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media read own folder" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media update own folder" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------- realtime
-- Viewers watch one row (the match revision) and refetch, instead of streaming every table.
alter publication supabase_realtime add table public.matches, public.notifications;

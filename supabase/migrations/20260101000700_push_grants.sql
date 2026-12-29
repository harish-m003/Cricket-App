-- Push delivery and final function permissions.

-- Sends each new notification through Expo's push service using pg_net.
-- If pg_net is not available the in-app inbox still works.
do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net is not available: push delivery is disabled, the in-app inbox still works.';
end $$;

create or replace function private.push_notification() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v jsonb;
begin
  select jsonb_agg(jsonb_build_object('to', token, 'title', new.title, 'body', new.body,
      'data', new.data || jsonb_build_object('type', new.type), 'sound', 'default', 'channelId', 'default'))
    into v from public.push_tokens where profile_id = new.profile_id;
  if v is not null then
    execute 'select net.http_post(url := $1, body := $2, headers := $3)'
      using 'https://exp.host/--/api/v2/push/send', v, '{"Content-Type":"application/json"}'::jsonb;
  end if;
  return new;
exception when others then
  return new; -- a push failure must never roll back a score
end $$;
create trigger notifications_push after insert on public.notifications for each row execute function private.push_notification();

-- Functions are executable by everyone unless told otherwise.
revoke execute on all functions in schema public, private from public, anon, authenticated;
grant execute on function
  public.create_recovery_code(), public.recover_account(text),
  public.register_push_token(text, text), public.remove_push_token(text),
  public.add_team_player(uuid, uuid, jsonb, text, uuid), public.update_team_player(uuid, jsonb, uuid),
  public.leave_team(uuid), public.get_team(uuid), public.my_teams(), public.get_team_stats(uuid),
  public.search_all(text, text[], int, int), public.get_player(uuid), public.get_my_player_id(),
  public.create_match(jsonb), public.update_match(uuid, jsonb), public.set_match_scorer(uuid, uuid, boolean),
  public.apply_match_ops(uuid, jsonb), public.get_match(uuid),
  public.list_matches(text, text[], text, text, uuid, uuid, int, int),
  public.add_tournament_team(uuid, uuid, text), public.request_to_join(uuid, uuid),
  public.respond_invitation(uuid, boolean), public.my_invitations(), public.remove_tournament_team(uuid),
  public.set_tournament_players(uuid, jsonb), public.save_fixtures(uuid, jsonb), public.reopen_tournament(uuid),
  public.upsert_fixture(uuid, jsonb), public.delete_fixture(uuid), public.award_fixture(uuid, uuid),
  public.announce(uuid, text), public.get_tournament(uuid), public.get_tournament_leaders(uuid),
  public.list_tournaments(text, text[], text, int, int)
to authenticated;
-- Used inside row-level security policies.
grant execute on function private.me(), private.can_manage_team(uuid) to authenticated;

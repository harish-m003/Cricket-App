-- Optional demo data: four opponent teams with full squads. Safe to run more than once.
do $$
declare
  t record; v_team uuid; v_player uuid; i int;
  firsts text[] := array['Arjun','Kabir','Rohan','Dev','Ishaan','Vihaan','Nikhil','Samar','Yash','Aditya','Manav','Tarun','Karan'];
begin
  for t in select * from (values
      ('Demo Harbour Hawks','Mumbai', array['Naik','Shetty','Pawar','Kale','More','Sawant','Rane','Patil','Desai','Joshi','Kulkarni','Bhosle','Mane']),
      ('Demo Desert Kings','Jaipur', array['Rathore','Shekhawat','Meena','Saini','Chauhan','Bairwa','Gurjar','Sharma','Vyas','Soni','Jain','Purohit','Mathur']),
      ('Demo River Strikers','Kolkata', array['Ghosh','Dutta','Sen','Bose','Roy','Paul','Das','Mitra','Basu','Kar','Saha','Nandi','Dey']),
      ('Demo Hill Rangers','Shimla', array['Thakur','Negi','Verma','Katoch','Rana','Pathania','Guleria','Bisht','Chandel','Kanwar','Dogra','Sood','Mehta'])
    ) as v(name, location, surnames) loop
    if exists (select 1 from public.teams where name = t.name and owner_id is null) then continue; end if;
    insert into public.teams (name, location) values (t.name, t.location) returning id into v_team;
    for i in 1..13 loop
      insert into public.players (full_name, jersey_number, role)
      values (firsts[i] || ' ' || t.surnames[i], i * 7 % 100,
        case when i = 7 then 'wicketkeeper' when i <= 5 then 'batter' when i in (6, 8) then 'all_rounder' else 'bowler' end)
      returning id into v_player;
      insert into public.team_players (team_id, player_id, squad, is_captain, is_vice_captain, is_keeper)
      values (v_team, v_player, case when i <= 11 then 'xi' else 'reserve' end, i = 1, i = 2, i = 7);
    end loop;
  end loop;
end $$;

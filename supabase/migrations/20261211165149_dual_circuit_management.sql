update public.circuit_seasons set enabled=true where circuit='zz2' and season=2027;

alter table public.circuit_results drop constraint circuit_results_format_check;
alter table public.circuit_results add constraint circuit_results_format_check
  check (format in ('v3 Mixed','v3 Genders','v4','Gender Doubles','Mixed Doubles'));
drop index public.circuit_one_counted_result;
create unique index circuit_counted_result_per_category on public.circuit_results
  (import_id,player_id,(case when format in ('Gender Doubles','Mixed Doubles') then format else 'milp' end))
  where counted;

create function public.circuit_format_valid(circuit text, format text)
returns boolean language sql immutable set search_path='' as $$
  select case when circuit='zz2' then format in ('Gender Doubles','Mixed Doubles')
    else format in ('v3 Mixed','v3 Genders','v4') end;
$$;
revoke all on function public.circuit_format_valid(text,text) from public,anon,authenticated,service_role;

create or replace function public.circuit_scored_rows(p_import uuid)
returns table(team_index integer, slot integer, player_id uuid, player_name text, gender text, division text,
  format text, place integer, participating_teams integer, points integer, counted boolean)
language sql stable set search_path='' as $$
  with teams as (
    select x.team, (x.n-1)::int as idx, lower(btrim(x.team->>'division')) as division_key,
      case when e.circuit='zz2' then coalesce((i.review->((x.n-1)::text)->>'place')::int,(x.team->>'place')::int) else (x.team->>'place')::int end as place, i.review->((x.n-1)::text) as decision
    from public.circuit_imports i join public.circuit_events e on e.id=i.event_id cross join lateral jsonb_array_elements(i.teams) with ordinality x(team,n)
    where i.id=p_import and i.review->((x.n-1)::text)->'participated'='true'::jsonb
  ), divisions as (
    select division_key,count(*)::int as size from teams group by division_key
  ), scored as (
    select t.idx,(r.n-1)::int as slot,p.id,p.name,g.gender as circuit_gender,t.team->>'division' as division,
      t.decision->>'format' as format,t.place,d.size,
      100 + case when d.size < 4 then 0 when t.place=1 then 150 when t.place=2 then 100
        when t.place=3 then 75 when t.place=4 then 50 when t.place<=8 then 25 else 0 end as points
    from teams t join divisions d using (division_key)
    cross join lateral jsonb_array_elements_text(t.decision->'players') with ordinality r(player,n)
    join public.players p on p.id=r.player::uuid
    left join public.circuit_player_classifications g on g.player_id=p.id
  )
  select idx,slot,id,name,circuit_gender,division,format,place,size,points,
    row_number() over (partition by id, case when format in ('Gender Doubles','Mixed Doubles') then format else 'milp' end order by points desc,place,idx,slot)=1
  from scored;
$$;
revoke all on function public.circuit_scored_rows(uuid) from public,anon,authenticated,service_role;

create or replace function public.circuit_write(p_command text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := public.circuit_require(case when p_command in ('designate','publish','contribution','settings')
    then 'manage' else 'operate' end);
  circuit_id text := coalesce(p_data->>'circuit','milp');
  tour public.tournaments%rowtype;
  event public.circuit_events%rowtype;
  imported public.circuit_imports%rowtype;
  contribution public.circuit_contributions%rowtype;
  old_contribution jsonb;
  previous_gender text;
  player uuid;
  gender text;
  teams jsonb;
  reviewed_teams jsonb;
  csv text;
  team_count integer;
  row_item record;
  projected_rules jsonb;
  previous_rules jsonb;
begin
  if circuit_id not in ('milp','zz2') then raise exception 'Invalid circuit.'; end if;
  if p_command='settings' then
    if not coalesce((public.current_staff_access_context()->>'owner')::boolean,false)
    then raise exception using errcode='42501',message='The owner manages season settings.'; end if;
    projected_rules := p_data->'rules';
    if jsonb_typeof(projected_rules) is distinct from 'object' or length(projected_rules::text)>6000
      then raise exception 'Invalid draft rules.'; end if;
    select proposed_rules into previous_rules from public.circuit_seasons where circuit=circuit_id and season=2027 for update;
    update public.circuit_seasons set proposed_rules=projected_rules where circuit=circuit_id and season=2027;
    insert into public.circuit_audit(actor_id,action,detail)
      values(actor,'settings',jsonb_build_object('circuit',circuit_id,'before',previous_rules,'after',projected_rules));
    return '{}'::jsonb;
  end if;

  if p_command='designate' then
    select * into tour from public.tournaments where id=(p_data->>'tournament_id')::uuid for update;
    if not found or not coalesce(public.can_access_staff_tournament_facility(tour.facility_id),false)
      then raise exception using errcode='42501',message='Tournament is outside your facility access.'; end if;
    if (case when circuit_id='milp' then not tour.is_milp else tour.is_milp or not tour.is_zz2_circuit end) or tour.archived_at is not null or tour.status='cancelled'
      or extract(year from tour.start_date)<>2027 or extract(year from tour.end_date)<>2027
      then raise exception using message=case when circuit_id='milp' then 'Only eligible 2027 MiLP tournaments can be designated.' else 'Only eligible 2027 ZZ2 Circuit tournaments can be designated.' end; end if;
    insert into public.circuit_events(tournament_id,circuit,season,designated_by) values(tour.id,circuit_id,2027,actor)
      on conflict(circuit,season,tournament_id) do nothing returning * into event;
    if found then
      insert into public.circuit_audit(event_id,actor_id,action) values(event.id,actor,'designate');
    end if;
    return '{}'::jsonb;
  end if;

  select e.* into event from public.circuit_events e
    join public.circuit_seasons s using(circuit,season)
    where e.id=(p_data->>'event_id')::uuid and s.enabled and e.circuit=circuit_id and e.season=2027
    for update of e;
  if not found then raise exception 'Designate the tournament before entering results.'; end if;
  select * into tour from public.tournaments where id=event.tournament_id for share;
  if not coalesce(public.can_access_staff_tournament_facility(tour.facility_id),false)
    then raise exception using errcode='42501',message='Tournament is outside your facility access.'; end if;
  if (case when circuit_id='milp' then not tour.is_milp else tour.is_milp or not tour.is_zz2_circuit end) or tour.archived_at is not null or tour.status='cancelled'
    or extract(year from tour.start_date)<>event.season or extract(year from tour.end_date)<>event.season
    then raise exception 'This tournament is no longer eligible.'; end if;

  if p_command='import' then
    teams := p_data->'teams';
    csv := p_data->>'csv';
    reviewed_teams := coalesce(p_data->'review','{}');
    if coalesce(octet_length(csv),0) not between 1 and 512000 or jsonb_typeof(teams) is distinct from 'array'
      or jsonb_typeof(reviewed_teams) is distinct from 'object' or char_length(coalesce(p_data->>'filename','')) not between 1 and 240
      then raise exception 'Invalid standings file.'; end if;
    if jsonb_array_length(teams) not between 1 and 500 then raise exception 'Upload 1 to 500 team results.'; end if;
    if (select count(*) from jsonb_object_keys(reviewed_teams))<>jsonb_array_length(teams)
      then raise exception 'Invalid team review keys.'; end if;
    for row_item in select x.team,reviewed_teams->((x.n-1)::text) as decision
      from jsonb_array_elements(teams) with ordinality x(team,n) loop
      if coalesce(length(btrim(row_item.team->>'team')),0)=0 or coalesce(length(btrim(row_item.team->>'division')),0)=0
        or coalesce((row_item.team->>'place')::int,0) not between (case when circuit_id='zz2' then 0 else 1 end) and 500
        or not coalesce((row_item.team->>'date')::date between tour.start_date and tour.end_date,circuit_id='zz2')
        or jsonb_typeof(row_item.team->'players') is distinct from 'array'
        then raise exception 'The CSV results must match the selected tournament dates and contain complete team information.'; end if;
      if jsonb_array_length(row_item.team->'players') not between 1 and 6
        or exists(select 1 from jsonb_array_elements(row_item.team->'players') as p(value) where nullif(btrim(p.value->>'name'),'') is null)
        then raise exception 'The CSV contains an invalid roster.'; end if;
      if jsonb_typeof(row_item.decision->'players') is distinct from 'array'
        or coalesce(jsonb_typeof(row_item.decision->'participated'),'null')<>'null'
        or (row_item.decision->>'format' is not null and not public.circuit_format_valid(circuit_id,row_item.decision->>'format'))
        then raise exception 'Invalid initial review.'; end if;
      if jsonb_array_length(row_item.decision->'players')<>jsonb_array_length(row_item.team->'players')
        or exists(select 1 from jsonb_array_elements_text(row_item.decision->'players') p(id)
          where p.id is not null and not exists(select 1 from public.players where id=p.id::uuid))
        then raise exception 'Invalid directory player.'; end if;
    end loop;
    if exists(select 1 from jsonb_array_elements(teams) a(team)
      group by lower(btrim(a.team->>'division')),lower(btrim(a.team->>'team')) having count(*)>1)
      then raise exception 'Duplicate team result in the same division.'; end if;
    insert into public.circuit_imports(event_id,filename,original_csv,fingerprint,teams,review,created_by)
      values(event.id,p_data->>'filename',csv,encode(sha256(convert_to(csv,'UTF8')),'hex'),teams,reviewed_teams,actor)
      on conflict(event_id,fingerprint) do nothing returning * into imported;
    if found then
      insert into public.circuit_audit(event_id,actor_id,action,detail)
        values(event.id,actor,'import',jsonb_build_object('import_id',imported.id,'file',imported.filename));
    else
      select * into strict imported from public.circuit_imports
        where event_id=event.id and fingerprint=encode(sha256(convert_to(csv,'UTF8')),'hex');
    end if;
    return jsonb_build_object('import_id',imported.id);
  end if;

  if p_command='contribution' then
    if circuit_id='zz2' then raise exception 'ZZ2 has a fixed championship prize pool.'; end if;
    if not coalesce(p_data->>'status' in ('pending','approved'),false)
       or coalesce((p_data->>'cents')::integer,-1) not between 0 and 100000000
       or length(coalesce(p_data->>'notes',''))>2000 then raise exception 'Invalid prize contribution.'; end if;
    select * into contribution from public.circuit_contributions where event_id=event.id;
    if coalesce(contribution.revision,0) is distinct from (p_data->>'revision')::integer
      then raise exception 'This contribution changed. Reload before saving.'; end if;
    old_contribution := case when found then to_jsonb(contribution) end;
    insert into public.circuit_contributions(event_id,cents,notes,status,recorded_by,modified_by)
      values(event.id,(p_data->>'cents')::integer,nullif(p_data->>'notes',''),p_data->>'status',actor,actor)
      on conflict(event_id) do update set cents=excluded.cents,notes=excluded.notes,status=excluded.status,
        revision=public.circuit_contributions.revision+1,modified_by=actor,modified_at=now()
      returning * into contribution;
    insert into public.circuit_audit(event_id,actor_id,action,detail)
      values(event.id,actor,'contribution',jsonb_build_object('before',old_contribution,'after',to_jsonb(contribution)));
    return '{}'::jsonb;
  end if;

  select * into imported from public.circuit_imports
    where id=(p_data->>'import_id')::uuid and event_id=event.id for update;
  if not found or imported.status<>'draft' then raise exception 'Open a draft import to make changes.'; end if;
  if imported.revision is distinct from (p_data->>'revision')::integer
    then raise exception 'The draft changed. Reload before saving.'; end if;

  if p_command='gender' then
    player := (p_data->>'player_id')::uuid;
    gender := p_data->>'gender';
    if gender is not null and gender not in ('men','women') then raise exception 'Choose a valid championship classification.'; end if;
    if not exists(select 1 from jsonb_each(imported.review) j cross join lateral jsonb_array_elements_text(j.value->'players') v(id)
      where v.id=player::text) then raise exception 'Save the player match on this draft before updating their classification.'; end if;
    perform id from public.players where id=player for update;
    if not found then raise exception 'Player is no longer in the directory.'; end if;
    select c.gender into previous_gender from public.circuit_player_classifications c where c.player_id=player;
    if gender is null then
      delete from public.circuit_player_classifications where player_id=player;
    else
      insert into public.circuit_player_classifications(player_id,gender,verified_by) values(player,gender,actor)
        on conflict(player_id) do update set gender=excluded.gender,verified_by=actor,verified_at=now();
    end if;
    insert into public.circuit_audit(event_id,actor_id,action,detail)
      values(event.id,actor,'gender',jsonb_build_object('player_id',player,'before',previous_gender,'after',gender));
    return '{}'::jsonb;
  end if;

  if p_command not in ('review','publish') then raise exception 'Unsupported circuit operation.'; end if;
  reviewed_teams := case when p_command='review' then p_data->'review' else imported.review end;
  team_count := jsonb_array_length(imported.teams);
  if jsonb_typeof(reviewed_teams) is distinct from 'object' then raise exception 'Invalid review.'; end if;
  for row_item in select x.team,reviewed_teams->((x.n-1)::text) as decision from jsonb_array_elements(imported.teams) with ordinality x(team,n)
  loop
    if jsonb_typeof(row_item.decision->'players') is distinct from 'array'
      or (row_item.decision->>'format' is not null and not public.circuit_format_valid(circuit_id,row_item.decision->>'format'))
      or coalesce(jsonb_typeof(row_item.decision->'participated'),'null') not in ('boolean','null')
      then raise exception 'Invalid team review.'; end if;
    if jsonb_array_length(row_item.decision->'players')<>jsonb_array_length(row_item.team->'players')
      or exists(select 1 from jsonb_array_elements_text(row_item.decision->'players') p(id)
        where p.id is not null and not exists(select 1 from public.players where id=p.id::uuid))
      then raise exception 'Choose a directory player for each resolved roster slot.'; end if;
    if p_command='publish' then
      if (row_item.team->>'date')::date not between tour.start_date and tour.end_date
        then raise exception 'The tournament dates changed. Import a corrected file.'; end if;
      if row_item.decision->>'participated' is null or ((circuit_id='milp' or row_item.decision->'participated'='true'::jsonb) and row_item.decision->>'format' is null)
        then raise exception 'Verify the format and participation for every team.'; end if;
      if circuit_id='zz2' and row_item.decision->'participated'='true'::jsonb and (
        jsonb_array_length(row_item.decision->'players')<>2
        or coalesce((row_item.decision->>'place')::int,(row_item.team->>'place')::int,0) not between 1 and 500
        or (row_item.team->'partial'='true'::jsonb and row_item.decision->'complete' is distinct from 'true'::jsonb)
      ) then raise exception 'Verify full division coverage, two players and valid placements before publishing.'; end if;
      if row_item.decision->'participated'='true'::jsonb and exists(
        select 1 from jsonb_array_elements_text(row_item.decision->'players') p(id)
        left join public.circuit_player_classifications c on c.player_id=p.id::uuid where c.gender is null
      ) then raise exception 'Resolve and classify every participating player before publishing.'; end if;
    end if;
  end loop;
  if (select count(*) from jsonb_object_keys(reviewed_teams))<>team_count then raise exception 'Invalid team review keys.'; end if;

  if p_command='review' then
    update public.circuit_imports set review=reviewed_teams,revision=revision+1 where id=imported.id;
    insert into public.circuit_audit(event_id,actor_id,action,detail)
      values(event.id,actor,'review',jsonb_build_object('import_id',imported.id,'previous_revision',imported.revision,
        'before',imported.review,'after',reviewed_teams));
    return '{}'::jsonb;
  end if;

  if exists(select 1 from jsonb_array_elements(imported.teams) with ordinality x(team,n)
    where circuit_id='milp' or imported.review->((x.n-1)::text)->'participated'='true'::jsonb
    group by lower(btrim(x.team->>'division'))
    having count(distinct imported.review->((x.n-1)::text)->>'format')>1)
    then raise exception 'Use one format for all teams in the same division.'; end if;
  if exists(select 1 from public.circuit_scored_rows(imported.id)
    group by player_id,lower(btrim(division)) having count(*)>1)
    then raise exception 'A player is listed more than once in the same division.'; end if;

  if circuit_id='zz2' and exists(
    select 1 from public.circuit_scored_rows(imported.id) scored
    group by scored.team_index,scored.format
    having count(distinct scored.gender) <> (case when scored.format='Mixed Doubles' then 2 else 1 end)
  ) then raise exception 'Verify the doubles format and championship classification for each team.'; end if;

  -- Lock classifications through the snapshot and retain results from the previous publication.
  perform id from public.players where id in(
    select player_id from public.circuit_scored_rows(imported.id)) order by id for share;
  update public.circuit_imports set status='superseded' where event_id=event.id and status='published';
  insert into public.circuit_results select imported.id,r.* from public.circuit_scored_rows(imported.id) r;
  update public.circuit_imports set status='published',published_at=now(),published_by=actor,revision=revision+1
    where id=imported.id;
  insert into public.circuit_audit(event_id,actor_id,action,detail)
    values(event.id,actor,'publish',jsonb_build_object('import_id',imported.id));
  return '{}'::jsonb;
end;
$$;
revoke all on function public.circuit_write(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.circuit_write(text,jsonb) to authenticated;

create function public.circuit_staff_page(p_circuit text,p_import uuid default null,p_page int default 1,p_source boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid := public.circuit_require('view');
  access jsonb := public.current_staff_access_context();
  can_operate boolean := coalesce(access->'permissions'->>'publishing' in ('operate','manage'),false);
  can_manage boolean := coalesce(access->'permissions'->>'publishing'='manage',false);
  is_owner boolean := coalesce((access->>'owner')::boolean,false);
  details jsonb;
  page_offset bigint := (greatest(coalesce(p_page,1),1)::bigint-1)*20;
begin
  if p_import is not null then
    select jsonb_build_object('id',i.id,'circuit',e.circuit,'event_id',e.id,'name',t.name,'date',t.start_date,'status',i.status,
      'filename',i.filename,'teams',case when i.status='draft' then i.teams end,'review',case when i.status='draft' then i.review end,'revision',i.revision,
      'players',case when i.status='draft' then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'dupr_id',p.dupr_id,'circuit_gender',c.gender))
        from public.players p left join public.circuit_player_classifications c on c.player_id=p.id
        where p.id in (select v.id::uuid from jsonb_each(i.review) j
          cross join lateral jsonb_array_elements_text(j.value->'players') v(id))),'[]') end,
      'can_operate',can_operate,'can_manage',can_manage,
      'published_results',case when i.status<>'draft' then coalesce((
        select jsonb_agg(to_jsonb(r)-'import_id' order by r.division,r.place,r.player_name,r.team_index,r.slot)
        from (select * from public.circuit_results where import_id=i.id order by division,place,player_name,team_index,slot limit 21 offset page_offset) r),'[]') end,
      'original_csv',case when p_source then i.original_csv end)
    into details from public.circuit_imports i join public.circuit_events e on e.id=i.event_id
      join public.tournaments t on t.id=e.tournament_id
    where i.id=p_import and (p_circuit is null or e.circuit=p_circuit) and public.can_access_staff_tournament_facility(t.facility_id);
    return details;
  end if;

  return jsonb_build_object(
    'can_operate',can_operate,'can_manage',can_manage,'is_owner',is_owner,
    'season', (select jsonb_build_object('season',season,'starting_cents',starting_cents,
      'proposed_rules',case when is_owner then proposed_rules end) from public.circuit_seasons where circuit=p_circuit and season=2027),
    'tournaments',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'date',t.start_date,
      'status',t.status,'event_id',e.id,'eligible',(case when p_circuit='milp' then t.is_milp else not t.is_milp and t.is_zz2_circuit end) and t.status<>'cancelled' and t.archived_at is null
        and extract(year from t.start_date)=2027 and extract(year from t.end_date)=2027,
      'imports',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'filename',i.filename,'status',i.status,
        'created_at',i.created_at,'published_at',i.published_at) order by i.created_at desc)
        from public.circuit_imports i where i.event_id=e.id),'[]'),
      'contribution',case when can_manage then (select to_jsonb(c) from public.circuit_contributions c where c.event_id=e.id) end,
      'activity',case when can_manage then coalesce((select jsonb_agg(to_jsonb(a) order by a.id desc) from
        (select id,action,created_at,actor_id,case when action='review' then detail-'before'-'after' else detail end as detail from public.circuit_audit where event_id=e.id order by id desc limit 20) a),'[]') end
      ) order by t.start_date,t.name,t.id)
      from (select t.* from public.tournaments t
        where public.can_access_staff_tournament_facility(t.facility_id) and
          (exists(select 1 from public.circuit_events e where e.tournament_id=t.id and e.circuit=p_circuit and e.season=2027)
           or ((case when p_circuit='milp' then t.is_milp else not t.is_milp and t.is_zz2_circuit end)
               and extract(year from t.start_date)=2027 and t.archived_at is null))
        order by t.start_date,t.name,t.id limit 21 offset page_offset) t
      left join public.circuit_events e on e.tournament_id=t.id and e.circuit=p_circuit and e.season=2027),'[]'),
    'projected_cents',case when can_manage and p_circuit='milp' then (select s.starting_cents+coalesce(sum(c.cents) filter(
      where c.status='approved' or public.can_access_staff_tournament_facility(t.facility_id)),0)
      from public.circuit_seasons s left join public.circuit_events e using(circuit,season)
      left join public.tournaments t on t.id=e.tournament_id
      left join public.circuit_contributions c on c.event_id=e.id where s.circuit=p_circuit and s.season=2027 group by s.starting_cents) end
  );
end;
$$;
revoke all on function public.circuit_staff_page(text,uuid,int,boolean) from public,anon,authenticated,service_role;
grant execute on function public.circuit_staff_page(text,uuid,int,boolean) to authenticated;

create function public.circuit_public_standings(p_circuit text)
returns jsonb language sql stable set search_path='' as $$
  with season as (
    select * from public.circuit_seasons where circuit=p_circuit and season=2027 and enabled
  ), active as (
    select i.id,i.published_at,t.name,t.start_date
    from season s join public.circuit_events e using(circuit,season)
    join public.circuit_imports i on i.event_id=e.id and i.status='published'
    join public.tournaments t on t.id=e.tournament_id
  ), results as (
    select r.*,a.name as tournament,a.start_date as date,a.published_at
    from active a join public.circuit_results r on r.import_id=a.id
  ), scores as (
    select player_id,(array_agg(player_name order by published_at desc,player_name))[1] as name,
      (array_agg(gender order by published_at desc,import_id))[1] as gender,
      count(distinct import_id) filter(where counted) as tournaments,sum(points) filter(where counted) as points,
      count(*) filter(where counted and place=1) as gold,count(*) filter(where counted and place=2) as silver,
      count(*) filter(where counted and place=3) as bronze,
      jsonb_agg(jsonb_build_object('tournament',tournament,'date',date,'division',division,'format',format,
        'place',place,'points',points,'counted',counted) order by date desc,tournament,division,place) as results
    from results group by player_id having bool_or(counted)
  ), ranked as (
    select scores.*,rank() over(partition by gender order by points desc,case when p_circuit='zz2' then tournaments end desc,
      case when p_circuit='zz2' then gold end desc,case when p_circuit='zz2' then silver end desc,case when p_circuit='zz2' then bronze end desc) as rank from scores
  ), pool as (
    select s.starting_cents+coalesce(sum(c.cents),0) as current_cents,max(c.modified_at) as updated_at
    from season s left join public.circuit_events e using(circuit,season)
    left join public.circuit_contributions c on c.event_id=e.id and c.status='approved' and p_circuit='milp'
    group by s.starting_cents
  )
  select jsonb_build_object('season',s.season,'current_cents',pool.current_cents,
    'last_updated',greatest(pool.updated_at,(select max(published_at) from active)),
    'standings',coalesce((select jsonb_agg(to_jsonb(r)-'player_id' order by gender,rank,name,player_id) from ranked r),'[]'))
  from season s cross join pool;
$$;
revoke all on function public.circuit_public_standings(text) from public,anon,authenticated,service_role;
grant execute on function public.circuit_public_standings(text) to service_role;

create or replace function public.circuit_public_milp()
returns jsonb language sql stable set search_path='' as $$
  select public.circuit_public_standings('milp');
$$;

notify pgrst, 'reload schema';

-- Eligibility and consent stay in the existing session and queue functions.
-- A second qualifying session may leave both the rating and deadline unchanged.
do $migration$
declare
  venue text;
  original text;
  revised text;
  guard text := $old$ELSIF v_classification IS NOT NULL AND
       (v_renewal_advanced OR v_current_rating IS DISTINCT FROM v_player.club_rating
        OR v_action IN ('historical_transition', 'mandatory_renewal')) THEN$old$;
begin
  foreach venue in array array['public','pbk_poulsbo_rating'] loop
    original := pg_get_functiondef(format('%I.complete_club_rating_session(uuid)',venue)::regprocedure);
    revised := replace(original,guard,'ELSIF v_classification IS NOT NULL THEN');
    if original = revised then raise exception 'Review session eligibility for %',venue; end if;
    execute revised;

    original := pg_get_functiondef(format('%I.queue_club_rating_renewal_result(uuid,uuid,text,numeric)',venue)::regprocedure);
    revised := replace(original, 'Optional sessions can improve your official rating and preserve it if your scores are lower. Mandatory renewals may raise or lower your rating.',
      'Want to improve your rating? You can always book another Club Rating session. An optional session can raise your official rating, but a lower score will not bring it down. A mandatory renewal can raise or lower your rating.');
    if original = revised then raise exception 'Review rating template for %',venue; end if;
    revised := replace(revised, 'Your PBK Club Rating Renewal', 'Your PBK Club Rating Session Result');
    revised := replace(revised, 'Your Club Rating session is complete.', 'Your Club Rating session on %s is complete.');
    revised := replace(revised, $old$split_part(p.full_name, ' ', 1),$old$,
      format($new$split_part(p.full_name, ' ', 1), (select to_char(session_date, 'FMMonth FMDD, YYYY') from %I.club_rating_sessions where id=p_session_id),$new$,venue));
    if position('where id=p_session_id' in revised)=0 then raise exception 'Missing session date'; end if;
    execute revised;

    -- A late sixth game may establish a renewal after session close.
    original := pg_get_functiondef(format('%I.add_completed_club_rating_game(uuid,uuid,jsonb,uuid)',venue)::regprocedure);
    revised := replace(original, 'renewed_count := renewed_count + 1;',
      format($new$renewed_count := renewed_count + 1;
              perform %I.queue_club_rating_renewal_result(
                p_session_id, player_before.id, 'renewal_extended', player_before.club_rating
              );$new$, venue));
    if original = revised then raise exception 'Review late renewal for %', venue; end if;
    execute revised;
  end loop;
end
$migration$;

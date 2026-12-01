import "server-only";

import { getLeagueEventPrize } from "@/lib/server/league-event-prize";
import { supabaseAdmin } from "@/lib/supabase-admin";

type RoundRecord = {
  id: string;
  event_id: string;
  round_number: number;
  status: string;
};

type CourtRecord = {
  id: string;
  round_id: string;
  court_number: number;
  pairing_index: number | null;
  team_1_score: number | null;
  team_2_score: number | null;
  winner_team: number | null;
  complete: boolean;
  completed_at: string | null;
};

type EventPlayerRecord = {
  id: string;
  event_id: string;
  player_id: string;
  checked_in: boolean;
};

type CourtPlayerRecord = {
  court_id: string;
  event_player_id: string;
  slot_number: number;
  team_number: number | null;
};

type PlayerRecord = {
  id: string;
  name: string;
  dupr: number;
  dupr_id?: string | null;
};

type StandingRow = {
  playerId: string;
  name: string;
  dupr: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDifferential: number;
};

export class LeagueHistoryError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function getCompletedLeagueEvent(eventId: string, seasonId?: string) {
  const { roster, ...report } = await getSessionSnapshot(eventId, seasonId, true);
  void roster;
  return report;
}

export async function getSessionSnapshot(eventId: string, seasonId?: string, completedOnly = false) {
  const query = supabaseAdmin
    .from("league_events")
    .select("id, season_id, event_date, name, status, current_round, session_number, session_note")
    .eq("id", eventId);
  const { data: event, error: eventError } = await (
    seasonId ? query.eq("season_id", seasonId) : query
  ).single();
  if (eventError || !event) throw new LeagueHistoryError("The league event was not found.", 404);
  if (completedOnly && event.status !== "complete") throw new LeagueHistoryError("This league event is not complete yet.", 400);

  const [roundResult, rosterResult, seasonResult, prizeCents] = await Promise.all([
    supabaseAdmin.from("rounds").select("id, event_id, round_number, status")
      .eq("event_id", eventId).order("round_number"),
    supabaseAdmin.from("event_players").select("id, event_id, player_id, checked_in")
      .eq("event_id", eventId),
    supabaseAdmin.from("seasons").select("name, leagues(name)").eq("id", event.season_id).maybeSingle(),
    getLeagueEventPrize(eventId),
  ]);
  if (roundResult.error || rosterResult.error || seasonResult.error) {
    throw roundResult.error ?? rosterResult.error ?? seasonResult.error;
  }
  const rounds: RoundRecord[] = roundResult.data ?? [];
  const eventPlayers: EventPlayerRecord[] = rosterResult.data ?? [];
  const season = seasonResult.data as unknown as { name: string; leagues: { name: string } | null } | null;
  const roundIds = rounds.map((round) => round.id);
  const byes = roundIds.length
    ? await supabaseAdmin.from("round_byes").select("round_id, event_player_id, awarded_win").in("round_id", roundIds)
    : { data: [], error: null };
  if (byes.error) throw byes.error;

  let courts: CourtRecord[] = [];

  if (roundIds.length > 0) {
    const {
      data: courtData,
      error: courtsError,
    } = await supabaseAdmin
      .from("courts")
      .select(
        `
        id,
        round_id,
        court_number,
        pairing_index,
        team_1_score,
        team_2_score,
        winner_team,
        complete,
        completed_at
        `,
      )
      .in("round_id", roundIds);

    if (courtsError) {
      throw courtsError;
    }

    courts =
      (courtData ?? []) as CourtRecord[];
  }

  const playerIds = [
    ...new Set(
      eventPlayers.map(
        (eventPlayer) =>
          eventPlayer.player_id,
      ),
    ),
  ];

  let players: PlayerRecord[] = [];

  if (playerIds.length > 0) {
    const {
      data: playerData,
      error: playersError,
    } = await supabaseAdmin
      .from("players")
      .select(completedOnly ? "id, name, dupr" : "id, name, dupr, dupr_id")
      .in("id", playerIds);

    if (playersError) {
      throw playersError;
    }

    players =
      (playerData ?? []) as unknown as PlayerRecord[];
  }

  const courtIds = courts.map(
    (court) => court.id,
  );

  let courtPlayers: CourtPlayerRecord[] = [];

  if (courtIds.length > 0) {
    const {
      data: courtPlayerData,
      error: courtPlayersError,
    } = await supabaseAdmin
      .from("court_players")
      .select(
        "court_id, event_player_id, slot_number, team_number",
      )
      .in("court_id", courtIds);

    if (courtPlayersError) {
      throw courtPlayersError;
    }

    courtPlayers =
      (courtPlayerData ??
        []) as CourtPlayerRecord[];
  }

  const playerById = new Map(
    players.map((player) => [
      player.id,
      player,
    ]),
  );

  const eventPlayerById = new Map(
    eventPlayers.map((eventPlayer) => [
      eventPlayer.id,
      eventPlayer,
    ]),
  );

  const standingsByPlayerId =
    new Map<string, StandingRow>();

  eventPlayers.forEach((eventPlayer) => {
    const player = playerById.get(
      eventPlayer.player_id,
    );

    if (!player) {
      return;
    }

    standingsByPlayerId.set(player.id, {
      playerId: player.id,
      name: player.name,
      dupr: Number(player.dupr),
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      pointDifferential: 0,
    });
  });

  courts.forEach((court) => {
    if (
      !court.complete ||
      court.team_1_score === null ||
      court.team_2_score === null
    ) {
      return;
    }

    const team1Score = Number(
      court.team_1_score,
    );

    const team2Score = Number(
      court.team_2_score,
    );

    const winnerTeam =
      court.winner_team ??
      (team1Score > team2Score ? 1 : 2);

    const assignments =
      courtPlayers.filter(
        (courtPlayer) =>
          courtPlayer.court_id === court.id,
      );

    assignments.forEach((assignment) => {
      if (
        assignment.team_number !== 1 &&
        assignment.team_number !== 2
      ) {
        return;
      }

      const eventPlayer =
        eventPlayerById.get(
          assignment.event_player_id,
        );

      if (!eventPlayer) {
        return;
      }

      const standing =
        standingsByPlayerId.get(
          eventPlayer.player_id,
        );

      if (!standing) {
        return;
      }

      const isTeam1 =
        assignment.team_number === 1;

      const pointsFor = isTeam1
        ? team1Score
        : team2Score;

      const pointsAgainst = isTeam1
        ? team2Score
        : team1Score;

      const won =
        assignment.team_number ===
        winnerTeam;

      standing.gamesPlayed += 1;
      standing.wins += won ? 1 : 0;
      standing.losses += won ? 0 : 1;
      standing.pointsFor += pointsFor;
      standing.pointsAgainst +=
        pointsAgainst;
      standing.pointDifferential +=
        pointsFor - pointsAgainst;
    });
  });

  const standings = [
    ...standingsByPlayerId.values(),
  ]
    .sort((playerA, playerB) => {
      if (playerB.wins !== playerA.wins) {
        return playerB.wins - playerA.wins;
      }

      if (
        playerB.pointDifferential !==
        playerA.pointDifferential
      ) {
        return (
          playerB.pointDifferential -
          playerA.pointDifferential
        );
      }

      if (
        playerB.pointsFor !==
        playerA.pointsFor
      ) {
        return (
          playerB.pointsFor -
          playerA.pointsFor
        );
      }

      return playerA.name.localeCompare(
        playerB.name,
      );
    })
    .map((standing, index) => ({
      rank: index + 1,
      ...standing,
    }));

  const historyRounds = rounds.map(
    (round) => {
      const roundCourts = courts
        .filter(
          (court) =>
            court.round_id === round.id,
        )
        .sort(
          (courtA, courtB) =>
            courtA.court_number -
            courtB.court_number,
        )
        .map((court) => {
          const assignments =
            courtPlayers
              .filter(
                (courtPlayer) =>
                  courtPlayer.court_id ===
                  court.id,
              )
              .sort(
                (playerA, playerB) =>
                  playerA.slot_number -
                  playerB.slot_number,
              )
              .map((courtPlayer) => {
                const eventPlayer =
                  eventPlayerById.get(
                    courtPlayer.event_player_id,
                  );

                const player = eventPlayer
                  ? playerById.get(
                      eventPlayer.player_id,
                    )
                  : undefined;

                if (!player) {
                  throw new Error(
                    `A player assigned to Court ${court.court_number} could not be found.`,
                  );
                }

                return {
                  playerId: player.id,
                  name: player.name,
                  dupr: Number(player.dupr),
                  slotNumber:
                    courtPlayer.slot_number,
                  teamNumber:
                    courtPlayer.team_number,
                };
              });

          return {
            databaseCourtId: court.id,
            courtNumber:
              court.court_number,
            pairingIndex:
              court.pairing_index,
            team1Score:
              court.team_1_score,
            team2Score:
              court.team_2_score,
            winnerTeam:
              court.winner_team,
            complete:
              Boolean(court.complete),
            completedAt:
              court.completed_at,
            unpaired: assignments.filter(({ teamNumber }) => teamNumber !== 1 && teamNumber !== 2),
            team1: assignments.filter(
              (assignment) =>
                assignment.teamNumber === 1,
            ),
            team2: assignments.filter(
              (assignment) =>
                assignment.teamNumber === 2,
            ),
          };
        });

      return {
        id: round.id,
        roundNumber: round.round_number,
        status: round.status,
        courts: roundCourts,
        byes: (byes.data ?? []).filter(({ round_id }) => round_id === round.id).map((bye) => {
          const playerId = eventPlayerById.get(bye.event_player_id)?.player_id;
          return { name: (playerId && playerById.get(playerId)?.name) || "Unknown player", awardedWin: Boolean(bye.awarded_win) };
        }),
      };
    },
  );

  return {
    event: {
      id: event.id,
      seasonId: event.season_id,
      seasonName: season?.name ?? "Unassigned season",
      leagueName: season?.leagues?.name ?? "PBK Ladder League",
      sessionNumber: event.session_number,
      note: completedOnly ? null : event.session_note,
      currentRound: event.current_round,
      prizeCents,
      eventDate: event.event_date,
      name: event.name,
      status: event.status,
      roundCount: historyRounds.length,
      playerCount: eventPlayers.length,
    },
    roster: eventPlayers.flatMap((row) => {
      const player = playerById.get(row.player_id);
      return player ? [{ id: player.id, name: player.name, checkedIn: row.checked_in,
        dupr: Number(player.dupr), duprId: player.dupr_id ?? null }] : [];
    }),
    standings,
    rounds: historyRounds,
  };
}

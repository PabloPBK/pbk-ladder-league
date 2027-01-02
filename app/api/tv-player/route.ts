import { moneyBallAssignment } from "@/lib/data/tv-assignment";
import { publicMoneyBallData } from "@/lib/data/moneyball-tv";
import type { RoomState } from "@/lib/data/event-room";
import { NextRequest, NextResponse } from "next/server";
import { builtInTvMode, circuitTvAssignment, legacyCircuitTvSessionId } from "@/lib/data/tv-assignment";
import { getTVDatabase } from "@/lib/server/tv-database";
import { getLeagueTvOverride, tvPlayerRevision } from "@/lib/server/league-tv";
import { buildRoundOneCourtSlide, isLiveRosterSlideType, roundOneSlideType } from "@/lib/data/tv-roster-slides";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TVDatabase = ReturnType<typeof getTVDatabase>;

// Reuse signed URLs instead of creating new ones every 30 seconds.
// The Supabase Storage bucket remains private.
const MEDIA_BUCKET = "tv-media";
const SIGNED_URL_LIFETIME_SECONDS = 24 * 60 * 60;
const REFRESH_BUFFER_SECONDS = 60 * 60;

async function getCachedMediaUrl(
  db: TVDatabase,
  storagePath: string
): Promise<string> {
  const refreshBefore = new Date(
    Date.now() + REFRESH_BUFFER_SECONDS * 1000
  ).toISOString();

  const { data: cached, error: cacheError } = await db
    .from("tv_media_url_cache")
    .select("signed_url, expires_at")
    .eq("storage_path", storagePath)
    .gt("expires_at", refreshBefore)
    .maybeSingle();

  if (cacheError) {
    throw cacheError;
  }

  if (cached?.signed_url) {
    return cached.signed_url;
  }

  const { data, error } = await db.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(
      storagePath,
      SIGNED_URL_LIFETIME_SECONDS
    );

  if (error || !data?.signedUrl) {
    throw error ?? new Error("Unable to sign TV media");
  }

  const now = Date.now();

  const { error: saveError } = await db
    .from("tv_media_url_cache")
    .upsert(
      {
        storage_path: storagePath,
        signed_url: data.signedUrl,
        expires_at: new Date(
          now + SIGNED_URL_LIFETIME_SECONDS * 1000
        ).toISOString(),
        updated_at: new Date(now).toISOString(),
      },
      {
        onConflict: "storage_path",
      }
    );

  if (saveError) {
    throw saveError;
  }

  return data.signedUrl;
}

function isUUID(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

function jsonResponse(
  body: unknown,
  status: number = 200
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

type RosterPlayer = {
  id: string;
  full_name: string;
  dupr_doubles: number | null;
  dupr_singles: number | null;
  club_rating: number | null;
};

type RosterTeam = {
  id: string;
  player1_id: string;
  player2_id: string;
};

function getRating(
  player: RosterPlayer,
  method: string | null
): number | null {
  let value: number | null;

  switch (method) {
    case "dupr_singles":
      value = player.dupr_singles;
      break;

    case "club_rating":
      value = player.club_rating;
      break;

    default:
      value = player.dupr_doubles;
  }

  if (value === null || value === undefined) {
    return null;
  }

  const rating = Number(value);

  return Number.isFinite(rating) && rating > 0
    ? rating
    : null;
}

async function loadRosterData(
  db: TVDatabase,
  eventId: string,
  mediaType: string
) {
  const { data: event, error: eventError } = await db
    .from("roster_events")
    .select("id, name, event_type, rating_method")
    .eq("id", eventId)
    .maybeSingle();

  if (eventError) {
    throw eventError;
  }

  if (!event) {
    if (mediaType === roundOneSlideType) return null;
    return {
      event_name: "Event unavailable",
      rating_method: "dupr_doubles",
      entries: [],
    };
  }

  const { data: players, error: playersError } =
    await db
      .from("roster_players")
      .select(
        "id, full_name, dupr_doubles, dupr_singles, club_rating"
      )
      .eq("event_id", eventId);

  if (playersError) {
    throw playersError;
  }

  const rosterPlayers =
    (players ?? []) as RosterPlayer[];

  const { data: teams, error: teamsError } =
    await db
      .from("roster_teams")
      .select("id, player1_id, player2_id")
      .eq("event_id", eventId);

  if (teamsError) {
    throw teamsError;
  }

  const rosterTeams =
    (teams ?? []) as RosterTeam[];

  const playerMap = new Map(
    rosterPlayers.map((player) => [
      player.id,
      player,
    ])
  );

  if (mediaType === roundOneSlideType) {
    return buildRoundOneCourtSlide(event, rosterTeams, playerMap);
  }

  const assignedIds = new Set<string>();

  for (const team of rosterTeams) {
    assignedIds.add(team.player1_id);
    assignedIds.add(team.player2_id);
  }

  if (mediaType === "roster_teams") {
    const entries = rosterTeams
      .map((team) => {
        const player1 = playerMap.get(
          team.player1_id
        );

        const player2 = playerMap.get(
          team.player2_id
        );

        if (!player1 || !player2) {
          return null;
        }

        const rating1 = getRating(
          player1,
          event.rating_method
        );

        const rating2 = getRating(
          player2,
          event.rating_method
        );

        const combinedRating =
          rating1 !== null && rating2 !== null
            ? Number(
                (rating1 + rating2).toFixed(2)
              )
            : null;

        return {
          id: team.id,
          player1: player1.full_name,
          player2: player2.full_name,
          player1_rating: rating1,
          player2_rating: rating2,
          combined_rating: combinedRating,
        };
      })
      .filter((entry) => entry !== null)
      .sort((a, b) => {
        if (a.combined_rating === null) {
          return 1;
        }

        if (b.combined_rating === null) {
          return -1;
        }

        return (
          b.combined_rating -
          a.combined_rating
        );
      })
      .map((entry, index) => ({
        ...entry,
        rank: index + 1,
      }));

    return {
      event_name: event.name,
      rating_method: event.rating_method,
      entries,
    };
  }

  const entries = rosterPlayers
    .filter(
      (player) => !assignedIds.has(player.id)
    )
    .map((player) => ({
      id: player.id,
      name: player.full_name,
      rating: getRating(
        player,
        event.rating_method
      ),
    }))
    .sort((a, b) => {
      if (a.rating === null) {
        return 1;
      }

      if (b.rating === null) {
        return -1;
      }

      return b.rating - a.rating;
    })
    .map((entry, index) => ({
      ...entry,
      rank: index + 1,
    }));

  return {
    event_name: event.name,
    rating_method: event.rating_method,
    entries,
  };
}

export async function GET(
  request: NextRequest
) {
  try {
    const screenId =
      request.nextUrl.searchParams.get(
        "screen_id"
      );

    const displayToken =
      request.nextUrl.searchParams.get(
        "token"
      );

    const shortCode =
      request.nextUrl.searchParams.get(
        "short_code"
      );

    const db = getTVDatabase();

    let screen;

    if (shortCode !== null) {
      // Public, read-only TV display access.
      // Only active screens with registered
      // short codes are accessible.

      if (
        !/^tv[a-z0-9]{1,30}$/.test(shortCode)
      ) {
        return jsonResponse(
          {
            error: "Invalid TV address",
          },
          400
        );
      }

      const result = await db
        .from("tv_screens")
        .select(
          "id, name, is_active, presentation_id, display_mode, slide_duration, updated_at, assigned_content"
        )
        .eq("short_code", shortCode)
        .eq("is_active", true)
        .maybeSingle();

      if (result.error) {
        throw result.error;
      }

      screen = result.data;
    } else {
      // Preserve token-based TV access.

      if (
        !isUUID(screenId) ||
        !isUUID(displayToken)
      ) {
        return jsonResponse(
          {
            error:
              "Invalid TV display credentials",
          },
          400
        );
      }

      const result = await db
        .from("tv_screens")
        .select(
          "id, name, is_active, presentation_id, display_mode, slide_duration, updated_at, assigned_content"
        )
        .eq("id", screenId)
        .eq("display_token", displayToken)
        .maybeSingle();

      if (result.error) {
        throw result.error;
      }

      screen = result.data;
    }

    if (!screen || !screen.is_active) {
      return jsonResponse(
        {
          error: "TV display unavailable",
        },
        404
      );
    }

    const leagueSession = await getLeagueTvOverride(screen.id);
    const screenSettings = {
      id: screen.id,
      name: screen.name,
      revision: tvPlayerRevision(screen.updated_at ?? null, leagueSession, screen.display_mode),

      display_mode: screen.display_mode === "single" ? "single" : builtInTvMode(screen.display_mode) ?? "slideshow",

      slide_duration:
        typeof screen.slide_duration ===
          "number" &&
        screen.slide_duration >= 1
          ? screen.slide_duration
          : 10,
    };

    if (leagueSession) return jsonResponse({ screen: screenSettings, leagueSession, presentation: null, slides: [] });

    if (screen.display_mode === "moneyball_live") {
      const {eventId,standingsOnly}=moneyBallAssignment(screen.assigned_content);
      if (!isUUID(eventId)) return jsonResponse({screen:screenSettings,presentation:null,slides:[],moneyBallRoom:null});
      const [event,room,prizes]=await Promise.all([
        db.from("roster_events").select("id,name").eq("id",eventId).eq("event_type","partnered").maybeSingle(),
        db.from("roster_event_rooms").select("state").eq("event_id",eventId).maybeSingle(),
        db.from("roster_event_prizes").select("budget").eq("event_id",eventId).maybeSingle(),
      ]);
      if(event.error||room.error||prizes.error) throw event.error||room.error||prizes.error;
      const moneyBallRoom=event.data ? publicMoneyBallData(eventId,event.data.name,(room.data?.state??null) as RoomState|null,prizes.data?.budget) : null;
      return jsonResponse({screen:screenSettings,presentation:null,slides:[],moneyBallRoom:moneyBallRoom ? {...moneyBallRoom,standingsOnly} : null});
    }

    const display = circuitTvAssignment(screen.display_mode);
    if (display) {
      const { path, label, mode } = display;
      const usesEmbeddedDisplay = request.nextUrl.searchParams.get("embedded_display") === "1";
      return jsonResponse({
        screen: screenSettings,
        embeddedDisplay: { path, label },
        ...(usesEmbeddedDisplay ? {} : { leagueSession: {
          eventId: legacyCircuitTvSessionId(mode, screen.updated_at), mode: "standings",
        } }),
        presentation: null,
        slides: [],
      });
    }

    if (!screen.presentation_id) {
      return jsonResponse({
        screen: screenSettings,
        presentation: null,
        slides: [],
      });
    }

    const {
      data: presentation,
      error: presentationError,
    } = await db
      .from("tv_presentations")
      .select(
        "id, name, is_active, logo_storage_path"
      )
      .eq("id", screen.presentation_id)
      .maybeSingle();

    if (presentationError) {
      throw presentationError;
    }

    if (
      !presentation ||
      !presentation.is_active
    ) {
      return jsonResponse({
        screen: screenSettings,
        presentation: null,
        slides: [],
      });
    }

    // Reuse cached presentation logo URL.
    let logoUrl: string | null = null;

    if (presentation.logo_storage_path) {
      logoUrl = await getCachedMediaUrl(
        db,
        presentation.logo_storage_path
      );
    }

    const {
      data: slides,
      error: slidesError,
    } = await db
      .from("tv_slides")
      .select(
        "id, title, media_type, storage_path, roster_event_id, sort_order, duration_seconds"
      )
      .eq("presentation_id", presentation.id)
      .order("sort_order", {
        ascending: true,
      });

    if (slidesError) {
      throw slidesError;
    }

    const preparedSlides = await Promise.all(
      (slides ?? []).map(async (slide) => {
        const baseSlide = {
          id: slide.id,
          title: slide.title,
          media_type: slide.media_type,
          sort_order: slide.sort_order,

          duration_seconds:
            slide.duration_seconds ??
            screenSettings.slide_duration,
        };

        // Preserve live roster functionality.
        if (isLiveRosterSlideType(slide.media_type)) {
          if (slide.media_type === roundOneSlideType) {
            const assignments = isUUID(slide.roster_event_id)
              ? await loadRosterData(db, slide.roster_event_id, roundOneSlideType)
              : null;
            return { ...baseSlide, media_url: null, assignments };
          }

          if (
            !isUUID(slide.roster_event_id)
          ) {
            return {
              ...baseSlide,
              media_url: null,
              roster: {
                event_name:
                  "Event unavailable",
                rating_method:
                  "dupr_doubles",
                entries: [],
              },
            };
          }

          const roster =
            await loadRosterData(
              db,
              slide.roster_event_id,
              slide.media_type
            );

          return {
            ...baseSlide,
            media_url: null,
            roster,
          };
        }

        if (!slide.storage_path) {
          throw new Error(
            "Media slide is missing its storage path"
          );
        }

        // Images and videos reuse cached URLs.
        const mediaUrl =
          await getCachedMediaUrl(
            db,
            slide.storage_path
          );

        return {
          ...baseSlide,
          media_url: mediaUrl,
        };
      })
    );

    const rosterEventId = (slides ?? []).find(slide => isLiveRosterSlideType(slide.media_type) && slide.roster_event_id)?.roster_event_id;
    if (rosterEventId) {
      const {data:rosterEvent,error:rosterEventError} = await db.from("roster_events").select("logo_storage_path").eq("id",rosterEventId).maybeSingle();
      if (rosterEventError) throw rosterEventError;
      if (rosterEvent?.logo_storage_path) logoUrl = await getCachedMediaUrl(db,rosterEvent.logo_storage_path);
      else logoUrl = null;
    }

    return jsonResponse({
      screen: screenSettings,

      presentation: {
        id: presentation.id,
        name: presentation.name,
        logo_url: logoUrl,
      },

      slides: preparedSlides,
    });
  } catch (error) {
    console.error(
      "TV player API error:",
      error
    );

    return jsonResponse(
      {
        error:
          "Unable to load TV presentation",
      },
      500
    );
  }
}

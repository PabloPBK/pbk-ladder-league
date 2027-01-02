import { moneyBallContent } from "@/lib/data/tv-assignment";
import { NextRequest, NextResponse } from "next/server";
import { builtInTvMode } from "@/lib/data/tv-assignment";
import { createClient } from "@supabase/supabase-js";
import { requireFacilityAdmin } from "@/lib/server/require-facility-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getTVDatabase() {
  const url = process.env.TV_SUPABASE_URL;
  const key = process.env.TV_SUPABASE_SECRET_KEY;

  if (!url || !key) {
    throw new Error("TV_DATABASE_NOT_CONFIGURED");
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

function isUUID(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

function handleError(error: unknown) {
  const message =
    error instanceof Error ? error.message : "";

  if (message === "AUTH_REQUIRED") {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  if (message === "STAFF_ACCESS_DENIED" || message === "FACILITY_ADMIN_ACCESS_DENIED") {
    return NextResponse.json(
      { error: "Facility administrator access required" },
      { status: 403 }
    );
  }

  console.error("TV screens API error:", error);

  return NextResponse.json(
    { error: "Unable to process TV screens" },
    { status: 500 }
  );
}

// GET: Retrieve all TVs and available presentations.
export async function GET() {
  try {
    await requireFacilityAdmin("tv", "view");

    const db = getTVDatabase();

    const [screensResult, presentationsResult, eventsResult] =
      await Promise.all([
        db
          .from("tv_screens")
          .select(
            "id, name, location, display_mode, slide_duration, assigned_content, is_active, presentation_id, short_code"
          )
          .order("created_at", { ascending: true }),

        db
          .from("tv_presentations")
          .select("id, name, is_active")
          .order("name", { ascending: true }),
        db.from("roster_events").select("id, name, event_date").eq("event_type", "partnered").order("event_date", {ascending:false, nullsFirst:false}).order("created_at", {ascending:false}),
      ]);

    if (screensResult.error) {
      throw screensResult.error;
    }

    if (presentationsResult.error) {
      throw presentationsResult.error;
    }

    return NextResponse.json({
      screens: screensResult.data ?? [],
      presentations: presentationsResult.data ?? [],
      moneyBallEvents: eventsResult.data ?? [],
      moneyBallEventsUnavailable: !!eventsResult.error,
    });
  } catch (error) {
    return handleError(error);
  }
}

// PATCH: Assign a presentation to an existing TV.
export async function PATCH(request: NextRequest) {
  try {
    await requireFacilityAdmin("tv", "manage");

    const body = await request.json().catch(() => null);

    const screenId = body?.screen_id;
    const presentationId = body?.presentation_id;
    const specialMode = builtInTvMode(body?.display_mode);

    if (
      !isUUID(screenId) ||
      !(presentationId === null || isUUID(presentationId)) ||
      (body?.display_mode !== undefined && !specialMode && body.display_mode !== "slideshow") ||
      (specialMode && presentationId !== null)
    ) {
      return NextResponse.json(
        { error: "Invalid TV assignment details" },
        { status: 400 }
      );
    }

    const db = getTVDatabase();

    const eventId = body?.moneyball_event_id;
    if (specialMode === "moneyball_live") {
      if (!isUUID(eventId)) return NextResponse.json({error:"Select a Money Ball event."},{status:400});
      const {data,error} = await db.from("roster_events").select("id").eq("id",eventId).eq("event_type","partnered").maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({error:"Event not found."},{status:404});
    }

    // Verify the presentation exists before assigning it.
    if (presentationId !== null) {
      const { data: presentation, error: lookupError } =
        await db
          .from("tv_presentations")
          .select("id")
          .eq("id", presentationId)
          .maybeSingle();

      if (lookupError) throw lookupError;

      if (!presentation) {
        return NextResponse.json(
          { error: "Presentation not found" },
          { status: 404 }
        );
      }
    }

    // Update only the presentation assignment.
    // Existing TV settings remain unchanged.
    const { data: screen, error: updateError } = await db
      .from("tv_screens")
      .update({
        presentation_id: presentationId,
        ...(specialMode === "moneyball_live" ? {assigned_content: moneyBallContent(eventId, body.standings_only === true)} : {}),
        display_mode: specialMode ?? (body?.display_mode === "slideshow" ? "slideshow" : undefined),
        updated_at: new Date().toISOString(),
      })
      .eq("id", screenId)
      .select("id, name, presentation_id, display_mode, assigned_content")
      .maybeSingle();

    if (updateError) throw updateError;

    if (!screen) {
      return NextResponse.json(
        { error: "TV screen not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      screen,
    });
  } catch (error) {
    return handleError(error);
  }
}

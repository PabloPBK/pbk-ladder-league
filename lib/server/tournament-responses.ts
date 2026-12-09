import "server-only";
import { NextResponse } from "next/server";

export function tournamentFailure(error: unknown, operation: string) {
  const message = error instanceof Error ? error.message : "";
  if (message === "AUTH_REQUIRED") return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  if (message === "STAFF_ACCESS_DENIED" || (error as { code?: string } | null)?.code === "42501") {
    return NextResponse.json({ error: "Staff access to this tournament or facility is required." }, { status: 403 });
  }
  const databaseError = error as { code?: string; message?: string } | null;
  if (databaseError?.code === "PT409") {
    return NextResponse.json({ error: databaseError.message }, { status: 409 });
  }
  if (operation === "delete" && databaseError?.code === "23503") {
    return NextResponse.json({ error: "This tournament has linked records. Archive it to preserve them." }, { status: 409 });
  }
  console.error(`Tournament ${operation} failed:`, error);
  return NextResponse.json({ error: `Unable to ${operation} tournament.` }, { status: 500 });
}

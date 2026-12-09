import "server-only";
import { NextResponse } from "next/server";

export function tournamentFailure(error: unknown, operation: string) {
  const message = error instanceof Error ? error.message : "";
  if (message === "AUTH_REQUIRED") return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  if (message === "STAFF_ACCESS_DENIED" || (error as { code?: string } | null)?.code === "42501") {
    return NextResponse.json({ error: "Staff access to this tournament or facility is required." }, { status: 403 });
  }
  console.error(`Tournament ${operation} failed:`, error);
  return NextResponse.json({ error: `Unable to ${operation} tournament.` }, { status: 500 });
}

import { NextResponse } from "next/server";
import { publicMilpStandings } from "@/lib/server/circuit";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await publicMilpStandings(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("MiLP standings feed unavailable", error);
    return NextResponse.json({ error: "MiLP standings are temporarily unavailable." }, { status: 503 });
  }
}

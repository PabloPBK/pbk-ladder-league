import { NextResponse } from "next/server";
import { publicZz2Standings } from "@/lib/server/circuit";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await publicZz2Standings(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("ZZ2 standings feed unavailable", error);
    return NextResponse.json({ error: "ZZ2 standings are temporarily unavailable." }, { status: 503 });
  }
}

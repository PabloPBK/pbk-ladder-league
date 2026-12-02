import { getFacilityAdminApiDenial } from "@/lib/server/require-facility-admin";

export async function GET() {
  const denial = await getFacilityAdminApiDenial();
  return denial ?? new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
}

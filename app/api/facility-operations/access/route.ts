import { requireFacilityAdmin, facilityAdminApiDenial } from "@/lib/server/require-facility-admin";

export async function GET(request: Request) {
  const module = new URL(request.url).searchParams.get("module");
  try {
    await requireFacilityAdmin(module === "tv" || module === "open_play" ? module : undefined);
    return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return facilityAdminApiDenial(error);
  }
}

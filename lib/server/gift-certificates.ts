import "server-only";

import { giftCertificateFacility, giftCertificatePath, type GiftCertificate } from "@/lib/data/gift-certificates";
import { canUseStaffRoute } from "@/lib/data/staff-access-context";
import { staffRouteRule } from "@/lib/data/staff-route-access";
import { readStaffAccessContext, requireStaffUser } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function requireGiftCertificateAccess() {
  const user = await requireStaffUser();
  const context = await readStaffAccessContext();
  if (!context?.managed || !canUseStaffRoute(context, staffRouteRule(giftCertificatePath, "POST"))
      || (!context.owner && !context.facilities?.includes(giftCertificateFacility))) {
    throw new Error("STAFF_ACCESS_DENIED");
  }
  return user;
}

export function giftCertificateRecords(filter?: {
  column: "certificate_number" | "receipt_key" | "purchaser_key";
  value: number | string;
}) {
  const query = supabaseAdmin.from("facility_gift_certificates")
    .select("id,certificate_number,podplay_receipt,amount_cents,purchaser,recipient,issued_at")
    .eq("facility_code", giftCertificateFacility);
  if (filter) query.eq(filter.column, filter.value);
  return query
    .order("issued_at", { ascending: false })
    .order("certificate_number", { ascending: false })
    .limit(25)
    .returns<GiftCertificate[]>();
}

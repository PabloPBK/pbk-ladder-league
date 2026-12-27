import "server-only";

import { giftCertificateFacility, giftCertificatePath, type GiftCertificate, type GiftCertificateSummary, type GiftSalesEmployee, type HistoricalGiftCertificate, type GiftLookupRecord, type GiftRegisterRecord, mergeGiftRedemptionRegister, summarizeGiftCertificates } from "@/lib/data/gift-certificates";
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

export const giftVerificationColumns = "verification_status,verification_version,remaining_gift_cents";
export const historicalCreditColumn = "remaining_club_credit_cents";

export const giftSalesColumns = "id,certificate_number,podplay_receipt,amount_cents,purchaser,recipient,gift_message,issued_at," +
  "sold_by_employee_id,sold_by_name,entered_by_name,sale_date,sales_version," + giftVerificationColumns;

export async function giftCertificateRecords() {
  const records: GiftCertificate[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabaseAdmin.from("facility_gift_certificates")
      .select(giftSalesColumns)
      .eq("facility_code", giftCertificateFacility)
      .order("certificate_number", { ascending: false })
      .range(offset, offset + pageSize - 1)
      .returns<GiftCertificate[]>();
    if (error) throw error;
    records.push(...(data ?? []));
    if (!data || data.length < pageSize) return records;
  }
}

export async function giftSalesStaff(userId: string) {
  const [directory, profile] = await Promise.all([
    supabaseAdmin.from("communication_employees").select("id,display_name,staff_user_id")
      .eq("active", true).contains("facilities", [giftCertificateFacility]).order("display_name"),
    supabaseAdmin.from("staff_module_profiles").select("role").eq("user_id", userId).maybeSingle(),
  ]);
  if (directory.error || profile.error) throw directory.error ?? profile.error;
  const employees: GiftSalesEmployee[] = (directory.data ?? []).map(({ id, display_name }) => ({ id, display_name }));
  const current = directory.data?.find(row => row.staff_user_id === userId);
  const context = await readStaffAccessContext();
  return { employees, defaultSeller: current?.id ?? "", currentName: current?.display_name,
    canCorrect: !!context?.owner || ["full_admin", "shift_manager"].includes(profile.data?.role ?? "") };
}

export function historicalGiftCertificateRecords() {
  return supabaseAdmin.from("facility_gift_certificate_inventory")
    .select("certificate_number,purchaser,recorded_gift_cents,recorded_club_credit_cents,source_page,source_exception,notes,"
      + giftVerificationColumns + "," + historicalCreditColumn)
    .eq("facility_code", giftCertificateFacility)
    .order("certificate_number")
    .returns<HistoricalGiftCertificate[]>();
}

export async function giftLookupRecords(): Promise<GiftLookupRecord[]> {
  const result: GiftLookupRecord[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabaseAdmin.from("facility_gift_lookup").select("*")
      .eq("facility_code", giftCertificateFacility).order("certificate_number").order("kind").range(offset, offset + 499);
    if (error) throw error;
    result.push(...(data ?? []).map(row => ({ ...row, remaining_gift_cents: null } as GiftLookupRecord)));
    if (!data || data.length < 500) break;
  }
  const register: GiftRegisterRecord[] = [];
  for(let offset=0;;offset+=500){
    const {data,error}=await supabaseAdmin.from("facility_gift_redeemed_register").select("*")
      .eq("facility_code",giftCertificateFacility).order("certificate_reference").range(offset,offset+499).returns<GiftRegisterRecord[]>();
    if(error)throw error;
    register.push(...(data??[]));
    if(!data||data.length<500)break;
  }
  return mergeGiftRedemptionRegister(result,register);
}

export async function readGiftCertificateSummary(): Promise<GiftCertificateSummary> {
  return summarizeGiftCertificates(await giftLookupRecords());
}

export async function requireGiftManagement() {
  const user = await requireGiftCertificateAccess();
  if (!(await giftSalesStaff(user.id)).canCorrect) throw new Error("STAFF_ACCESS_DENIED");
  return user;
}

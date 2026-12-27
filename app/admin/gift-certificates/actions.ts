"use server";

import { revalidatePath } from "next/cache";
import { giftCertificateFacility, giftCertificatePath, giftTrainingReceipt, isGiftTrainingReceipt, giftCertificateInput, giftVerificationInput, type GiftCertificate, type GiftVerification } from "@/lib/data/gift-certificates";
import { giftSalesColumns, giftSalesStaff, giftVerificationColumns, historicalCreditColumn, requireGiftCertificateAccess } from "@/lib/server/gift-certificates";
import { supabaseAdmin } from "@/lib/supabase-admin";

type ActionError = { error: string };
type Issuance = { certificate: GiftCertificate } | { duplicate: true } | ActionError;

function giftCertificateError(error: unknown): ActionError {
  if (error instanceof Error && error.message === "AUTH_REQUIRED") return { error: "Sign in to continue." };
  if (error instanceof Error && error.message === "STAFF_ACCESS_DENIED") {
    return { error: "Your account doesn’t have access to Lynnwood gift certificates." };
  }
  console.error("Gift certificate operation failed", (error as { code?: string } | null)?.code ?? "unknown");
  return { error: "The gift certificate request could not be completed. Try again." };
}

export async function issueGiftCertificate(form: FormData, requestId: string, allowRepeat: boolean): Promise<Issuance> {
  try {
    const user = await requireGiftCertificateAccess();
    const input = giftCertificateInput(form);
    if (input.error) return { error: input.error };
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
      return { error: "Start a new certificate and try again." };
    }

    if (isGiftTrainingReceipt(input.receipt)) {
      return { certificate: { id: requestId, certificate_number: 0, podplay_receipt: giftTrainingReceipt,
        amount_cents: input.amountCents, purchaser: input.purchaser, recipient: input.recipient,
        gift_message: input.message, issued_at: new Date().toISOString(),
        verification_status: "void", verification_version: 0, remaining_gift_cents: 0 } };
    }
    const seller = form.get("soldBy");
    if (typeof seller !== "string" || !uuid.test(seller)) return { error: "Choose the employee who sold this certificate." };
    const staff = await giftSalesStaff(user.id);
    const { data, error } = await supabaseAdmin.rpc("issue_facility_gift_sale", {
      p_id: requestId,
      p_facility: giftCertificateFacility,
      p_receipt: input.receipt,
      p_amount_cents: input.amountCents,
      p_purchaser: input.purchaser,
      p_recipient: input.recipient,
      p_actor: user.id,
      p_allow_repeat: allowRepeat === true,
      p_message: input.message,
      p_seller: seller,
      p_entered_name: staff.currentName ?? user.email ?? "Staff account",
    });
    if (error) throw error;
    if (data?.status === "invalid_seller") return { error: "Choose an active Lynnwood employee." };
    if (data?.status === "duplicate") return { duplicate: true };
    if (data?.status === "conflict") return { error: "This request was already used. Search for the existing certificate or start a new one." };
    if (data?.status !== "issued" || !data.certificate) throw new Error("INVALID_ISSUANCE");
    const { id, certificate_number, podplay_receipt, amount_cents, purchaser, recipient, gift_message,
      issued_at, verification_status, verification_version, remaining_gift_cents,
      sold_by_employee_id, sold_by_name, entered_by_name, sale_date, sales_version } = data.certificate as GiftCertificate;
    revalidatePath(giftCertificatePath);
    return { certificate: { id, certificate_number, podplay_receipt, amount_cents, purchaser, recipient, gift_message,
      issued_at, verification_status, verification_version, remaining_gift_cents,
      sold_by_employee_id, sold_by_name, entered_by_name, sale_date, sales_version } };
  } catch (error) {
    return giftCertificateError(error);
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveGiftSaleCorrection(number: number, version: number, form: FormData):
  Promise<{ certificate: GiftCertificate } | ActionError> {
  try {
    const user = await requireGiftCertificateAccess();
    if (!(await giftSalesStaff(user.id)).canCorrect) throw new Error("STAFF_ACCESS_DENIED");
    const seller = String(form.get("soldBy") ?? "");
    const receipt = String(form.get("receipt") ?? "").trim();
    const date = String(form.get("saleDate") ?? "");
    if (!Number.isInteger(number) || number < 1 || number > 2147483647
      || !Number.isInteger(version) || version < 0 || version >= 2147483647) return { error: "Reload and try again." };
    if ((seller && !uuid.test(seller)) || receipt.length > 80 || /[\p{Cc}\p{Cf}]/u.test(receipt)
      || isGiftTrainingReceipt(receipt) || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) {
      return { error: "Check the salesperson, PodPlay receipt, and sale date." };
    }
    if (!seller && !receipt && !date) return { error: "Enter a value to update." };
    const { data, error } = await supabaseAdmin.rpc("correct_facility_gift_sale", {
      p_facility: giftCertificateFacility, p_number: number, p_version: version, p_actor: user.id,
      p_seller: seller || null, p_receipt: receipt || null, p_sale_date: date || null,
    });
    if (error) throw error;
    if (data !== "saved") return { error: data === "duplicate" ? "That receipt is already on another certificate."
      : data === "invalid_seller" ? "Choose an active Lynnwood employee." : "The sale changed. Reload and try again." };
    const record = await supabaseAdmin.from("facility_gift_certificates").select(giftSalesColumns)
      .eq("facility_code", giftCertificateFacility).eq("certificate_number", number).single();
    if (record.error) throw record.error;
    revalidatePath(giftCertificatePath);
    return { certificate: record.data as unknown as GiftCertificate };
  } catch (error) {
    return giftCertificateError(error);
  }
}

export async function saveGiftVerification(
  kind: "historical" | "issued", certificateNumber: number, version: number, form: FormData,
): Promise<{ verification: GiftVerification } | ActionError> {
  try {
    const user = await requireGiftCertificateAccess();
    if ((kind !== "historical" && kind !== "issued")
      || !Number.isInteger(certificateNumber) || certificateNumber < 1 || certificateNumber > 2147483647
      || !Number.isInteger(version) || version < 0 || version >= 2147483647) {
      return { error: "Reload the inventory and try again." };
    }
    const historical = kind === "historical";
    const input = giftVerificationInput(form, historical);
    if (input.error) return { error: input.error };

    const { data, error } = await supabaseAdmin
      .from(historical ? "facility_gift_certificate_inventory" : "facility_gift_certificates")
      .update({
        verification_status: input.status,
        verification_version: version + 1,
        remaining_gift_cents: input.giftCents,
        ...(historical ? { remaining_club_credit_cents: input.creditCents } : {}),
        verified_at: new Date().toISOString(),
        verified_by: user.id,
      })
      .eq("facility_code", giftCertificateFacility)
      .eq("certificate_number", certificateNumber)
      .eq("verification_version", version)
      .select(historical ? giftVerificationColumns + "," + historicalCreditColumn : giftVerificationColumns)
      .maybeSingle()
      .overrideTypes<GiftVerification | null, { merge: false }>();
    if (error) throw error;
    if (!data) return { error: "The record may have changed. Reload the inventory before saving again." };
    revalidatePath(giftCertificatePath);
    return { verification: data };
  } catch (error) {
    return giftCertificateError(error);
  }
}

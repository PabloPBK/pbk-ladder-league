"use server";

import { revalidatePath } from "next/cache";
import { giftCertificateFacility, giftCertificatePath, giftCertificateInput, giftVerificationInput, type GiftCertificate, type GiftVerification } from "@/lib/data/gift-certificates";
import { giftCertificateRecords, giftVerificationColumns, historicalCreditColumn, requireGiftCertificateAccess } from "@/lib/server/gift-certificates";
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

    if (input.receipt.toUpperCase() === "TRAINING-0000") {
      return { certificate: { id: requestId, certificate_number: 0, podplay_receipt: "TRAINING-0000",
        amount_cents: input.amountCents, purchaser: input.purchaser, recipient: input.recipient,
        gift_message: input.message, issued_at: new Date().toISOString(),
        verification_status: "void", verification_version: 0, remaining_gift_cents: 0 } };
    }
    const { data, error } = await supabaseAdmin.rpc("issue_facility_gift_certificate", {
      p_id: requestId,
      p_facility: giftCertificateFacility,
      p_receipt: input.receipt,
      p_amount_cents: input.amountCents,
      p_purchaser: input.purchaser,
      p_recipient: input.recipient,
      p_actor: user.id,
      p_allow_repeat: allowRepeat === true,
      p_message: input.message,
    });
    if (error) throw error;
    if (data?.status === "duplicate") return { duplicate: true };
    if (data?.status === "conflict") return { error: "This request was already used. Search for the existing certificate or start a new one." };
    if (data?.status !== "issued" || !data.certificate) throw new Error("INVALID_ISSUANCE");
    const { id, certificate_number, podplay_receipt, amount_cents, purchaser, recipient, gift_message,
      issued_at, verification_status, verification_version, remaining_gift_cents } = data.certificate as GiftCertificate;
    revalidatePath(giftCertificatePath);
    return { certificate: { id, certificate_number, podplay_receipt, amount_cents, purchaser, recipient, gift_message,
      issued_at, verification_status, verification_version, remaining_gift_cents } };
  } catch (error) {
    return giftCertificateError(error);
  }
}

export async function findGiftCertificates(query: string): Promise<{ records: GiftCertificate[] } | ActionError> {
  try {
    await requireGiftCertificateAccess();
    const term = String(query).trim().toLowerCase();
    if (term.length > 80) return { error: "Use a certificate number, receipt number, or full purchaser name." };
    if (!term) {
      const { data, error } = await giftCertificateRecords();
      if (error) throw error;
      return { records: data ?? [] };
    }

    const number = /^(?:gc-)?0*(\d{1,10})$/.exec(term);
    const searches = [
      giftCertificateRecords({ column: "receipt_key", value: term }),
      giftCertificateRecords({ column: "purchaser_key", value: term }),
    ];
    if (number && Number(number[1]) <= 2147483647) {
      searches.push(giftCertificateRecords({ column: "certificate_number", value: Number(number[1]) }));
    }
    const records = new Map<string, GiftCertificate>();
    for (const result of await Promise.all(searches)) {
      if (result.error) throw result.error;
      for (const certificate of result.data ?? []) records.set(certificate.id, certificate);
    }
    return { records: [...records.values()].sort((a, b) => b.certificate_number - a.certificate_number).slice(0, 25) };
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

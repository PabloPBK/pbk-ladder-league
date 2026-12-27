"use server";

import { revalidatePath } from "next/cache";
import { giftCertificateFacility, giftCertificatePath, giftTrainingReceipt, isGiftTrainingReceipt, giftCertificateInput, giftMatches, giftCertificateSearchNumber, type GiftCertificate, type GiftLookupRecord } from "@/lib/data/gift-certificates";
import { giftSalesColumns, giftSalesStaff, giftLookupRecords, requireGiftManagement, requireGiftCertificateAccess } from "@/lib/server/gift-certificates";
import { supabaseAdmin } from "@/lib/supabase-admin";
import type { GiftAccountantData, GiftAccountantHistoryValue } from "@/lib/data/gift-accountant-report";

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
    const organization=String(form.get("organization")??"").trim();
    if(organization.length>80 || /[\p{Cc}\p{Cf}]/u.test(organization)) return {error:"Enter a valid organization name."};
    const { data, error } = await supabaseAdmin.rpc("issue_facility_gift_sale_with_organization", {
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
      p_organization: organization || null,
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


export async function searchGiftCertificates(query: string): Promise<{ records: GiftLookupRecord[] } | ActionError> {
  try {
    await requireGiftCertificateAccess();
    if (typeof query !== "string" || !query.trim() || query.length > 80 || (query.trim().length < 3 && giftCertificateSearchNumber(query) === null)) return { error: "Enter a certificate number or search term." };
    return { records: (await giftLookupRecords()).filter(row => giftMatches(row, query)).slice(0, 100) };
  } catch (error) { return giftCertificateError(error); }
}

export async function managementGiftRecords(mode: "sales" | "reconciliation" | "inventory" | "review" | "redemptions"): Promise<{ records: GiftLookupRecord[] } | ActionError> {
  try {
    await requireGiftManagement();
    const records = await giftLookupRecords();
    if (mode === "redemptions") return { records: records.filter(row => row.verification_status === "redeemed" || row.historical_register).reverse() };
    if (mode === "sales") return { records };
    if (mode === "reconciliation") return { records: records.filter(row => row.verification_status === "pending") };
    if (mode === "review") return { records: records.filter(row => row.needs_review || row.redemption_state === "reserved") };
    if (mode === "inventory") return { records };
    return { error: "Invalid view." };
  } catch (error) { return giftCertificateError(error); }
}

export async function giftOperation(kind: "historical" | "issued", number: number, version: number,
  operation: "reserve" | "complete" | "release" | "recover_complete" | "verify" | "verify_redeemed" | "void",
  form: FormData, token: string | null = null): Promise<{ status: string; token?: string; amount_cents?: number } | ActionError> {
  try {
    if (!["historical","issued"].includes(kind) || !Number.isSafeInteger(number) || number < 1 || number > 2147483647 ||
      !Number.isSafeInteger(version) || version < 0 || !["reserve","complete","release","recover_complete","verify","verify_redeemed","void"].includes(operation))
      return { error: "Invalid certificate request." };
    const user = operation === "reserve" || operation === "complete" ? await requireGiftCertificateAccess() : await requireGiftManagement();
    const staff = await giftSalesStaff(user.id);
    const account = String(form.get("account") ?? "").trim();
    const reference = String(form.get("reference") ?? "").trim();
    const notes = String(form.get("notes") ?? "").trim();
    if (account.length > 200 || reference.length > 200 || notes.length > 2000 || (token && !uuid.test(token))) return { error: "Check the entered details." };
    if (form.get("confirm") !== "on") return { error: "Confirmation is required." };
    const { data, error } = await supabaseAdmin.rpc("gift_certificate_full_operation", {
      p_facility:giftCertificateFacility,p_kind:kind,p_number:number,p_actor:user.id,p_actor_name:staff.currentName ?? user.email ?? "Staff account",
      p_operation:operation,p_token:token,p_account:account,p_identity:form.get("identity")==="on",p_confirm:true,
      p_reference:reference,p_notes:notes,p_version:version,
    });
    if (error) throw error;
    if (!["reserved","completed","released","saved"].includes(data?.status)) return { error: "Certificate unavailable or changed. Search again; contact management if a transfer may have occurred." };
    revalidatePath(giftCertificatePath);
    return data;
  } catch (error) { return giftCertificateError(error); }
}

export async function correctHistoricalGiftDetails(number:number,version:number,form:FormData): Promise<{ status:string } | ActionError> {
  try {
    const user=await requireGiftManagement();
    if (!Number.isSafeInteger(number)||number<1||number>2147483647||!Number.isSafeInteger(version)||version<0) return {error:"Invalid certificate."};
    const field=(key:string)=>String(form.get(key)??"").trim();
    const evidence=field("evidence"), date=field("saleDate"), receipt=field("receipt");
    const values=["purchaser","recipient","organization","seller","entrant"].map(field);
    if (!evidence||evidence.length>2000||receipt.length>80||isGiftTrainingReceipt(receipt)
      || (date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))||values.some(v=>v.length>80||/[\p{Cc}\p{Cf}]/u.test(v))) return {error:"Check the correction and evidence."};
    const {data,error}=await supabaseAdmin.rpc("correct_historical_gift_details",{
      p_facility:giftCertificateFacility,p_number:number,p_version:version,p_actor:user.id,p_receipt:receipt||null,p_date:date||null,
      p_purchaser:values[0]||null,p_recipient:values[1]||null,p_organization:values[2]||null,p_seller:values[3]||null,p_entrant:values[4]||null,p_evidence:evidence
    });
    if(error)throw error;
    if(data!=="saved")return {error:"Record changed or locked; search again."};
    revalidatePath(giftCertificatePath); return {status:"saved"};
  } catch(error){return giftCertificateError(error);}
}

export async function giftManagementAudit(kind:"issued"|"historical",number:number):Promise<{ sales:Record<string,unknown>[]; redemptions:Record<string,unknown>[] } | ActionError>{
  try{
    await requireGiftManagement();
    if(!["issued","historical"].includes(kind)||!Number.isSafeInteger(number)||number<1||number>2147483647) return {error:"Invalid certificate."};
    const [sales,redemptions]=await Promise.all([
      supabaseAdmin.from("facility_gift_certificate_sales_audit").select("action,actor_user_id,previous,updated,created_at").eq("facility_code",giftCertificateFacility).eq("certificate_number",number).order("created_at",{ascending:false}),
      supabaseAdmin.from("facility_gift_redemptions").select("*").eq("facility_code",giftCertificateFacility).eq("kind",kind).eq("certificate_number",number).order("reserved_at",{ascending:false})
    ]);
    if(sales.error||redemptions.error)throw sales.error??redemptions.error;
    return {sales:sales.data??[],redemptions:redemptions.data??[]};
  }catch(error){return giftCertificateError(error);}
}

export async function saveGiftRedemptionHistory(kind:"historical"|"issued",number:number,verificationVersion:number,historyVersion:number,form:FormData):Promise<{status:string}|ActionError> {
  try {
    const user=await requireGiftManagement();
    if (!["historical","issued"].includes(kind) || !Number.isSafeInteger(number) || number<1 || number>2147483647 ||
      !Number.isSafeInteger(verificationVersion) || verificationVersion<0 || !Number.isSafeInteger(historyVersion) || historyVersion<0)
      return {error:"Invalid certificate. Search again."};
    const field=(key:string)=>String(form.get(key)??"").trim();
    const date=field("redemptionDate"),customer=field("customer"),employee=field("employee"),account=field("account"),
      reference=field("reference"),notes=field("notes");
    if ((date&&!/^\d{4}-\d{2}-\d{2}$/.test(date)) || customer.length>120 || employee.length>120 ||
      account.length>200 || reference.length>200 || notes.length>2000 ||
      [customer,employee,account,reference].some(v=>/[\p{Cc}\p{Cf}]/u.test(v))) return {error:"Check the optional redemption details."};
    const {data,error}=await supabaseAdmin.rpc("save_gift_redemption_history",{
      p_facility:giftCertificateFacility,p_kind:kind,p_number:number,p_actor:user.id,p_verification_version:verificationVersion,
      p_history_version:historyVersion,p_confirm_prior:form.get("confirmPrior")==="on",p_date:date||null,
      p_customer:customer||null,p_employee:employee||null,p_account:account||null,p_reference:reference||null,p_notes:notes||null
    });
    if(error)throw error;
    if(data!=="saved")return {error:"Certificate is unavailable or changed. Search again. A new or in-progress redemption cannot be edited as a historical record."};
    revalidatePath(giftCertificatePath);return {status:"saved"};
  }catch(error){return giftCertificateError(error);}
}

export async function saveGiftRegisterDetails(reference:string,version:number,form:FormData):Promise<{status:string}|ActionError>{
  try {
    const user=await requireGiftManagement();
    if(typeof reference!=="string"||!/^[1-9][0-9]{0,9}(\.[0-9]{1,3})?$/.test(reference)||!Number.isSafeInteger(version)||version<0)
      return {error:"Invalid historical certificate. Search again."};
    const field=(key:string)=>String(form.get(key)??"").trim();
    const amount=field("redeemedValue"),date=field("redemptionDate"),customer=field("customer"),employee=field("employee"),
      account=field("account"),transaction=field("reference"),notes=field("notes");
    const matched=/^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(amount);
    const cents=matched?Number(matched[1])*100+Number((matched[2]??"").padEnd(2,"0")):null;
    if((amount&&(!cents||cents<=0))||(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))||
      customer.length>120||employee.length>120||account.length>200||transaction.length>200||notes.length>2000)
      return {error:"Check the historical redemption details and value."};
    const {data,error}=await supabaseAdmin.rpc("save_gift_register_details",{p_facility:giftCertificateFacility,
      p_reference:reference,p_actor:user.id,p_version:version,p_value:cents,p_date:date||null,p_customer:customer||null,
      p_employee:employee||null,p_account:account||null,p_transaction:transaction||null,p_notes:notes||null,
      p_confirm_prior:form.get("confirmPrior")==="on"});
    if(error)throw error;
    if(data!=="saved")return {error:"The record changed, conflicts with an existing certificate, or needs management review. Search again."};
    revalidatePath(giftCertificatePath);return {status:"saved"};
  }catch(error){return giftCertificateError(error);}
}

export async function giftRegisterAudit(reference:string):Promise<{records:Record<string,unknown>[]}|ActionError>{
  try {
    await requireGiftManagement();
    if(typeof reference!=="string"||!/^[1-9][0-9]{0,9}(\.[0-9]{1,3})?$/.test(reference)) return {error:"Invalid certificate."};
    const {data,error}=await supabaseAdmin.from("facility_gift_register_audit").select("*")
      .eq("facility_code",giftCertificateFacility).eq("certificate_reference",reference).order("created_at",{ascending:false});
    if(error)throw error;
    return {records:data??[]};
  }catch(error){return giftCertificateError(error);}
}


export async function giftAccountantReportData():Promise<GiftAccountantData|ActionError>{
  try{
    await requireGiftManagement();
    const records=await giftLookupRecords();
    const historyValues:GiftAccountantHistoryValue[]=[];
    for(let offset=0;;offset+=500){
      const {data,error}=await supabaseAdmin.from("facility_gift_certificate_inventory")
        .select("certificate_number,recorded_gift_cents,recorded_club_credit_cents")
        .eq("facility_code",giftCertificateFacility).order("certificate_number").range(offset,offset+499).returns<GiftAccountantHistoryValue[]>();
      if(error)throw error;
      historyValues.push(...(data??[]));
      if(!data||data.length<500)break;
    }
    return {records,historyValues,generatedAt:new Date().toISOString()};
  }catch(error){return giftCertificateError(error);}
}

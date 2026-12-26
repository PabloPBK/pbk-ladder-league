import { notFound, redirect } from "next/navigation";
import { giftCertificatePath } from "@/lib/data/gift-certificates";
import { giftCertificateRecords, historicalGiftCertificateRecords, readGiftCertificateSummary, requireGiftCertificateAccess } from "@/lib/server/gift-certificates";
import { GiftCertificateWorkspace } from "./GiftCertificateWorkspace";

export const metadata = { title: "Gift Certificates | PBK Northwest" };

export default async function GiftCertificatesPage() {
  try {
    await requireGiftCertificateAccess();
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") {
      redirect("/login?next=" + encodeURIComponent(giftCertificatePath));
    }
    if (error instanceof Error && error.message === "STAFF_ACCESS_DENIED") notFound();
    throw error;
  }
  const [issued, historical, summary] = await Promise.all([
    giftCertificateRecords(), historicalGiftCertificateRecords(), readGiftCertificateSummary(),
  ]);
  if (issued.error || historical.error) throw issued.error ?? historical.error;
  return <GiftCertificateWorkspace initialRecords={issued.data ?? []} historicalRecords={historical.data ?? []} summary={summary} />;
}

import { notFound, redirect } from "next/navigation";
import { giftCertificatePath } from "@/lib/data/gift-certificates";
import { giftSalesStaff, readGiftCertificateSummary, requireGiftCertificateAccess } from "@/lib/server/gift-certificates";
import { GiftCertificateWorkspace } from "./GiftCertificateWorkspace";

export const metadata = { title: "Gift Certificates | PBK Northwest" };

export default async function GiftCertificatesPage() {
  let user;
  try {
    user = await requireGiftCertificateAccess();
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") {
      redirect("/login?next=" + encodeURIComponent(giftCertificatePath));
    }
    if (error instanceof Error && error.message === "STAFF_ACCESS_DENIED") notFound();
    throw error;
  }
  const staff = await giftSalesStaff(user.id);
  const summary = staff.canCorrect ? await readGiftCertificateSummary() : null;
  return <GiftCertificateWorkspace summary={summary} employees={staff.employees}
    defaultSeller={staff.defaultSeller} canCorrect={staff.canCorrect} />;
}

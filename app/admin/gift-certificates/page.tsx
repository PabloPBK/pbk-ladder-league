import { notFound, redirect } from "next/navigation";
import { giftCertificatePath } from "@/lib/data/gift-certificates";
import { giftCertificateRecords, requireGiftCertificateAccess } from "@/lib/server/gift-certificates";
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
  const { data, error } = await giftCertificateRecords();
  if (error) throw error;
  return <GiftCertificateWorkspace initialRecords={data ?? []} />;
}

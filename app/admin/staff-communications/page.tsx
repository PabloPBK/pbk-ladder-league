import { redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { requireStaffUser } from "@/lib/server/require-auth";

export const dynamic = "force-dynamic";

export default async function StaffCommunicationsPage() {
  try { await requireStaffUser(); } catch { redirect("/"); }
  return (
    <AppLayout title="Staff Communications" description="Internal communications for Pickleball Kingdom Northwest">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="rounded-xl border border-[#33465d] bg-[#19283d] p-5">
          <h2 className="text-xl font-bold">Staff Communications</h2>
          <p className="mt-2 text-sm text-[#b4c5db]">Initial release preview. Employee storage and message delivery are not enabled yet.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {["Inbox", "Sent messages", "Drafts", "Employee directory", "Acknowledgment reports", "Archive"].map(title => (
            <section key={title} className="rounded-xl border border-[#33465d] bg-[#19283d] p-5">
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-2 text-sm text-[#b4c5db]">Not enabled yet.</p>
            </section>
          ))}
        </div>
      </div>
    </AppLayout>
  );
}

import { redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { communicationsPath } from "@/lib/data/staff-communications";
import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { loadCommunicationsDirectory } from "@/lib/server/communications-directory";
import { EmployeeDirectory } from "./EmployeeDirectory";

export const dynamic = "force-dynamic";

const messagingSections = ["Inbox", "Sent messages", "Drafts", "Acknowledgment reports", "Archive"];

export default async function StaffCommunicationsPage() {
  let directory;
  let restricted = false;
  try {
    directory = await loadCommunicationsDirectory();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "AUTH_REQUIRED") redirect("/login?next=" + encodeURIComponent(communicationsPath));
    if (message === "STAFF_ACCESS_DENIED") redirect("/");
    restricted = message === "COMMUNICATIONS_OWNER_REQUIRED";
  }

  return (
    <AppLayout title="Staff Communications" description="Internal communications for Pickleball Kingdom Northwest">
      <div className="mx-auto max-w-5xl space-y-6">
        {directory ? <EmployeeDirectory {...directory} invitationsEnabled={staffLifecycleEnabled()} /> : (
          <section className="rounded-xl border border-pbk-line bg-pbk-panel p-5">
            <h2 className="font-semibold">Employee Directory</h2>
            <p className="mt-2 text-sm text-pbk-muted" role="status">
              {restricted ? "Only the owner can access the Employee Directory." : "The Employee Directory is temporarily unavailable."}
            </p>
          </section>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {messagingSections.map(title => (
            <section key={title} className="rounded-xl border border-pbk-line bg-pbk-panel p-5">
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-2 text-sm text-pbk-muted">Not enabled yet.</p>
            </section>
          ))}
        </div>
      </div>
    </AppLayout>
  );
}

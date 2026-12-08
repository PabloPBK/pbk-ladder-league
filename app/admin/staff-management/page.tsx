import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { listStaffDirectory } from "@/lib/server/staff-management";
import { StaffDirectory } from "./StaffDirectory";

export const dynamic = "force-dynamic";

export default async function StaffManagementPage() {
  let entries;
  try {
    entries = await listStaffDirectory();
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "AUTH_REQUIRED") redirect("/login?next=%2Fadmin%2Fstaff-management");
      if (["STAFF_MANAGEMENT_ACCESS_DENIED", "STAFF_ACCESS_DENIED"].includes(error.message)) notFound();
    }
    throw error;
  }

  return (
    <AppLayout title="Staff & Access Management" backLink={{ href: "/", label: "Operations Hub" }}
      description="Review the staff directory and the access already assigned in PBKNW.">
      <StaffDirectory entries={entries} />
    </AppLayout>
  );
}

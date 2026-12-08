import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { readMyStaffModulePermissions } from "@/lib/server/staff-module-access";
import { ModuleChecks } from "./ModuleChecks";

export const dynamic = "force-dynamic";

export default async function StaffAccessCheckPage() {
  if (!staffLifecycleEnabled()) notFound();
  let permissions;
  try {
    permissions = await readMyStaffModulePermissions();
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") redirect("/login?next=%2Fstaff-access-check");
    notFound();
  }
  return (
    <AppLayout title="Preview Module Access" backLink={{ href: "/", label: "Operations Hub" }}
      description="Check what this signed-in account can do in each module. These checks use the sandbox and leave operational records untouched.">
      <ModuleChecks permissions={permissions} />
    </AppLayout>
  );
}

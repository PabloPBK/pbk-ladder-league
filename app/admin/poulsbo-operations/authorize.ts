import { notFound } from "next/navigation";
import { staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { requireStaffUser } from "@/lib/server/require-auth";

export async function authorizeOperations(level: "view" | "operate" | "manage") {
  if (!staffFacilitiesEnabled()) notFound();
  await requireStaffUser({ modules: ["facility"], level }, "poulsbo");
}

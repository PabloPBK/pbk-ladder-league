import type { ReactNode } from "react";
import { requireFacilityAdminPage } from "@/lib/server/require-facility-admin";

export default async function TvAdminLayout({ children }: { children: ReactNode }) {
  await requireFacilityAdminPage("/admin/tv-manager/presentations");
  return children;
}

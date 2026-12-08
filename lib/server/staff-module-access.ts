import "server-only";

import { createClient } from "@/lib/supabase/server";
import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import type { StaffPermissionMap } from "@/lib/data/staff-module-access";

export async function readMyStaffModulePermissions() {
  if (!staffLifecycleEnabled()) throw new Error("NOT_AVAILABLE");
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error("AUTH_REQUIRED");
  const { data, error } = await supabase.rpc("current_staff_module_permissions");
  if (error) throw error;
  if (!data) throw new Error("STAFF_ACCESS_DENIED");
  return data as StaffPermissionMap;
}
